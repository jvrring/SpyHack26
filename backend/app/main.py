import os
from contextlib import asynccontextmanager
from typing import Annotated
from urllib.parse import urlsplit

from dotenv import load_dotenv
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import Field as InputField
from sqlalchemy import func, tuple_
from sqlmodel import Session, create_engine, select

load_dotenv()

from .handler.extract import extract_all
from .handler.models import Indicator
from .handler.routes import make_router
from .handler.board import BoardReport, make_board_router, match_phone_formats, recent_rows, shared_rows
from .handler.email_ops import start_email_loop, stop_email_loop
from .storage import initialise_database
from .analysis import (
    PHONE, PHONE_SEPARATORS, AnalysisRequest, Claims, Contact, claims_for, extract_indicators, match_contact,
)

engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./tradecraft.sqlite3"),
                       connect_args={"check_same_thread": False})


class AnalysisResult(Claims):
    matched_contact: Contact | None
    urls: list[str]
    indicators: list[str]
    risk_score: int = InputField(ge=0, le=100)
    board_matches: list[BoardReport]
    explanation: str


@asynccontextmanager
async def lifespan(app):
    initialise_database(engine)
    started = start_email_loop(engine)
    try:
        yield
    finally:
        if started:
            stop_email_loop()


app = FastAPI(title="Tradecraft", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type", "Idempotency-Key"])


def get_session():
    with Session(engine) as db:
        yield db


DB = Annotated[Session, Depends(get_session)]


def extracted_keys(text, urls, indicators):
    items = extract_all(text)
    keys = {(item["kind"], item["value"]) for item in items}
    # Handler also recognises compact mobiles and URLs with an explicit scheme.
    for url in urls:
        keys.update((i["kind"], i["value"]) for i in extract_all(url if "://" in url else "http://" + url))
    for number in indicators:
        if PHONE.fullmatch(number):
            compact = number.translate(str.maketrans("", "", PHONE_SEPARATORS))
            keys.update((i["kind"], i["value"]) for i in extract_all(compact) if i["kind"] == "phone")
    return keys, items


@app.post("/analyse", response_model=AnalysisResult)
async def analyse(payload: AnalysisRequest, db: DB):
    claims = await claims_for(payload.text)
    contact = match_contact(claims.claimed_identity, payload.contacts)
    urls, indicators, suspicious = extract_indicators(payload.text)
    condition = match_phone_formats(func.lower(BoardReport.indicator).in_(indicators), indicators)
    matches = db.exec(select(BoardReport).where(condition)
                      .order_by(BoardReport.id.desc()).limit(50)).all() if indicators else []
    keys, items = extracted_keys(payload.text, [*urls, *[v for v in indicators if v in {urlsplit(u if "://" in u else "//" + u).hostname for u in urls}]], indicators)
    shared = shared_rows(db, tuple_(Indicator.kind, Indicator.value).in_(keys)) if keys else []
    matches = recent_rows(shared, matches)
    indicators = list(dict.fromkeys(indicators + [i["display"] for i in items]))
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


app.include_router(make_router(get_session))
app.include_router(make_board_router(get_session))
