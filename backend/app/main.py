import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field as InputField, UUID4
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Field, Session, SQLModel, create_engine, select

from .analysis import AnalysisRequest, Claims, Contact, claims_for, extract_indicators, match_contact

load_dotenv()
engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./tradecraft.sqlite3"),
                       connect_args={"check_same_thread": False})


def timestamp():
    return datetime.now(timezone.utc).isoformat()


class BoardReport(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    campaign: str = Field(index=True)
    indicator: str = Field(index=True)
    reported_at: str = Field(default_factory=timestamp)


class CampaignCount(BaseModel):
    name: str
    reports: int


class Board(BaseModel):
    campaigns: list[CampaignCount]
    recent: list[BoardReport]


class BoardSearch(BaseModel):
    matches: list[BoardReport]


class AnalysisResult(Claims):
    matched_contact: Contact | None
    urls: list[str]
    indicators: list[str]
    risk_score: int = InputField(ge=0, le=100)
    board_matches: list[BoardReport]
    explanation: str


class Operation(SQLModel, table=True):
    id: str = Field(default_factory=lambda: uuid4().hex, primary_key=True)
    analysis_id: str
    mode: str
    transcript: str
    scammer_email: str | None
    started_at: str = Field(default_factory=timestamp)
    status: str = "active"


class StartOp(BaseModel):
    analysis_id: str = InputField(min_length=1, max_length=128)
    mode: Literal["email", "copilot"]
    scammer_email: str | None = InputField(default=None, max_length=320)
    transcript: str = InputField(max_length=16000)


class Incoming(BaseModel):
    incoming: str = InputField(min_length=1, max_length=16000)


class StartedOperation(BaseModel):
    op_id: str


@asynccontextmanager
async def lifespan(app):
    SQLModel.metadata.create_all(engine)
    yield


app = FastAPI(title="Tradecraft", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type", "Idempotency-Key"])


def session():
    with Session(engine) as db:
        yield db


DB = Annotated[Session, Depends(session)]


@app.post("/analyse", response_model=AnalysisResult)
async def analyse(payload: AnalysisRequest, db: DB):
    claims = await claims_for(payload.text)
    contact = match_contact(claims.claimed_identity, payload.contacts)
    urls, indicators, suspicious = extract_indicators(payload.text)
    matches = db.exec(select(BoardReport).where(func.lower(BoardReport.indicator).in_(indicators))
                      .order_by(BoardReport.id.desc()).limit(50)).all() if indicators else []
    reasons = []
    if contact:
        reasons.append(f"The sender claims to be {contact.name}.")
    if claims.request_type != "unknown":
        reasons.append(f"Request type: {claims.request_type}.")
    if claims.tactics:
        reasons.append("Tactics: " + ", ".join(claims.tactics) + ".")
    if suspicious:
        reasons.append("Possible lookalike domain: " + ", ".join(suspicious) + ".")
    if matches:
        reasons.append("An indicator appears on the Threat Board.")
    request_risk = {"payment": 30, "credentials": 50}.get(claims.request_type, 0)
    score = min(100, 20 * len(claims.tactics) + request_risk
                + 50 * bool(suspicious) + 50 * bool(matches))
    return {**claims.model_dump(), "matched_contact": contact, "urls": urls, "indicators": indicators,
            "risk_score": score, "board_matches": matches,
            "explanation": " ".join(reasons) or "No risk indicators detected."}


@app.get("/board", response_model=Board)
def board(db: DB):
    counts = db.exec(select(BoardReport.campaign, func.count(BoardReport.id))
                     .group_by(BoardReport.campaign).order_by(func.count(BoardReport.id).desc(),
                                                              BoardReport.campaign)).all()
    return {"campaigns": [{"name": name, "reports": count} for name, count in counts],
            "recent": db.exec(select(BoardReport).order_by(BoardReport.reported_at.desc(),
                                                           BoardReport.id.desc()).limit(50)).all()}


@app.get("/board/search", response_model=BoardSearch)
def search(db: DB, q: str = Query(min_length=1, max_length=512)):
    query = q.strip().casefold()
    if not query:
        return {"matches": []}
    matches = db.exec(select(BoardReport).where(
        func.lower(BoardReport.indicator).contains(query, autoescape=True) |
        func.lower(BoardReport.campaign).contains(query, autoescape=True)
    ).order_by(BoardReport.id.desc()).limit(50)).all()
    return {"matches": matches}


def get_operation(id: str, db: Session):
    op = db.get(Operation, id)
    if op is None:
        raise HTTPException(404, "Unknown operation")
    return op


@app.post("/ops", response_model=StartedOperation)
def start_op(payload: StartOp, db: DB, idempotency_key: Annotated[UUID4 | None, Header()] = None):
    fields = payload.model_dump()
    op_id = (idempotency_key or uuid4()).hex
    op = Operation(id=op_id, **fields)
    db.add(op)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.get(Operation, op_id)
        if not idempotency_key or existing is None:
            raise
        if any(getattr(existing, name) != value for name, value in fields.items()):
            raise HTTPException(409, "Idempotency key already used for another request")
    return {"op_id": op_id}


@app.get("/ops/{id}")
def get_op(id: str, db: DB):
    op = get_operation(id, db)
    return {"messages": [{"role": "incoming", "text": op.transcript}], "bait": [], "intel": [],
            "started_at": op.started_at, "status": op.status}


@app.post("/ops/{id}/copilot")
def copilot(id: str, payload: Incoming, db: DB):
    op = get_operation(id, db)
    if op.status != "active" or op.mode != "copilot":
        raise HTTPException(409, "Requires an active copilot operation")
    return {"suggested_reply": "Could you explain what you need me to do?"}


@app.post("/ops/{id}/end")
def end_op(id: str, db: DB):
    op = get_operation(id, db)
    op.status = "ended"
    db.add(op)
    db.commit()
    return {"dossier_id": op.id}


@app.get("/dossier/{id}")
def dossier(id: str, db: DB):
    op = get_operation(id, db)
    if op.status != "ended":
        raise HTTPException(404, "Dossier available when operation ends")
    return {"id": id, "op_id": id, "summary": "Operation ended.", "intel": [],
            "timeline": [{"text": op.transcript, "at": op.started_at}]}


@app.get("/c/{canary_id}", response_class=PlainTextResponse)
def canary(canary_id: str):
    return "Thank you."
