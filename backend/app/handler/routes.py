"""
Handler routes, matching the API contract in DEVPLAN:

  POST /ops                 { analysis_id?, mode, scammer_email?, transcript, claimed_identity? } -> { op_id, ... }
  GET  /ops/{id}            -> { messages[], bait[], intel[], started_at, status, ... }
  POST /ops/{id}/copilot    { incoming } -> { suggested_reply, intel[], used_fallback }
  POST /ops/{id}/end        -> { dossier_id }
  GET  /dossier/{id}        -> dossier JSON
  GET  /c/{canary_id}       logs the hit, returns a harmless page

  Board routes (GET /board, /board/search) are in board.make_board_router.
  Email mode: POST /ops sends the opening email; email_ops.start_email_loop(engine) answers replies.

Station Chief wires it into main.py with his own DB session dependency:

    from app.handler.routes import make_router
    app.include_router(make_router(get_session))

Why a factory: he owns the DB engine, so the session dependency is passed in.
"""
import json
from datetime import datetime, timezone
from typing import Callable, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from . import email_ops
from .bait import create_bait
from .board import file_operation
from .dossier import build_dossier
from .models import Bait, CanaryHit, Dossier, Intel, Message, Operation
from .persona import next_turn, upsert_intel

HARMLESS_PAGE = (
    "<!doctype html><html><head><meta charset='utf-8'><title>Document</title></head>"
    "<body style='font-family:sans-serif;padding:2rem'><h3>Document unavailable</h3>"
    "<p>This link has expired. Please ask the sender to share it again.</p></body></html>"
)


class OpCreate(BaseModel):
    analysis_id: Optional[str] = None
    mode: str = Field(default="copilot", pattern="^(email|copilot)$")
    scammer_email: Optional[str] = None
    claimed_identity: Optional[str] = None
    transcript: str = Field(min_length=1, max_length=4000)  # the original scam message


class CopilotIn(BaseModel):
    incoming: str = Field(min_length=1, max_length=4000)


def _intel_json(r: Intel) -> dict:
    return {"id": r.id, "kind": r.kind, "display": r.display, "source": r.source,
            "reliability": r.reliability, "credibility": r.credibility, "count": r.count,
            "first_seen": r.first_seen.isoformat()}


def _get_op(session: Session, op_id: str) -> Operation:
    op = session.get(Operation, op_id)
    if not op:
        raise HTTPException(404, "operation not found")
    return op


def make_router(get_session: Callable) -> APIRouter:
    router = APIRouter()

    @router.post("/ops")
    def create_op(body: OpCreate, session: Session = Depends(get_session)):
        if body.mode == "email" and not body.scammer_email:
            raise HTTPException(422, "email mode needs scammer_email")
        op = Operation(analysis_id=body.analysis_id, mode=body.mode,
                       scammer_email=body.scammer_email, claimed_identity=body.claimed_identity)
        session.add(op)
        session.commit()
        session.refresh(op)
        create_bait(session, op)
        # first turn: the agent replies to the original scam message
        first = next_turn(session, op, body.transcript)
        email_error = None
        if op.mode == "email":
            try:
                email_ops.start_email_op(session, op, first["reply"])
            except Exception as e:  # don't lose the op: the app can switch to copilot
                email_error = str(e)[:200]
        return {"op_id": op.id, "status": op.status, "mode": op.mode,
                "first_reply": first["reply"], "used_fallback": first["used_fallback"],
                "email_sent": op.mode == "email" and email_error is None and bool(first["reply"]),
                "email_error": email_error}

    @router.get("/ops/{op_id}")
    def get_op(op_id: str, session: Session = Depends(get_session)):
        op = _get_op(session, op_id)
        messages = session.exec(select(Message).where(Message.op_id == op.id).order_by(Message.id)).all()
        bait = session.exec(select(Bait).where(Bait.op_id == op.id)).all()
        intel = session.exec(select(Intel).where(Intel.op_id == op.id).order_by(Intel.id)).all()
        hits = session.exec(select(CanaryHit).where(CanaryHit.op_id == op.id)).all()
        return {
            "op_id": op.id, "status": op.status, "mode": op.mode, "turns": op.turn_count,
            "started_at": op.started_at.isoformat(), "dossier_id": op.dossier_id,
            "messages": [{"role": m.role, "text": m.text, "ts": m.ts.isoformat()} for m in messages],
            "bait": [{"kind": b.kind, "label": b.label, "value": b.value} for b in bait],
            "intel": [_intel_json(i) for i in intel],
            "canary_hits": len(hits),
        }

    @router.post("/ops/{op_id}/copilot")
    def copilot(op_id: str, body: CopilotIn, session: Session = Depends(get_session)):
        op = _get_op(session, op_id)
        if op.status != "active":
            raise HTTPException(409, f"operation is {op.status}")
        turn = next_turn(session, op, body.incoming)
        return {"suggested_reply": turn["reply"], "intel": turn["intel"],
                "stop": turn["stop"], "stop_reason": turn["stop_reason"],
                "used_fallback": turn["used_fallback"]}

    @router.post("/ops/{op_id}/end")
    def end_op(op_id: str, session: Session = Depends(get_session)):
        op = _get_op(session, op_id)
        if op.dossier_id:  # ending twice returns the same dossier
            return {"dossier_id": op.dossier_id}
        op.status = "ended"
        op.ended_at = datetime.now(timezone.utc)
        session.add(op)
        session.commit()
        dossier = build_dossier(session, op)   # before filing, so board counts are from OTHER reports
        op.dossier_id = dossier.id
        session.add(op)
        session.commit()
        board = None
        try:
            board = file_operation(session, op)
        except Exception:  # the board is a bonus: never fail the dossier because of it
            session.rollback()
        return {"dossier_id": dossier.id, "board": board}

    @router.get("/dossier/{dossier_id}")
    def get_dossier(dossier_id: str, session: Session = Depends(get_session)):
        d = session.get(Dossier, dossier_id)
        if not d:
            raise HTTPException(404, "dossier not found")
        return {"dossier_id": d.id, **json.loads(d.body_json)}

    @router.get("/c/{canary_id}", response_class=HTMLResponse)
    def canary(canary_id: str, request: Request, session: Session = Depends(get_session)):
        """Log the hit and return a harmless page. NOTHING is fetched or executed here."""
        bait = session.exec(select(Bait).where(Bait.canary_id == canary_id)).first()
        if bait:  # unknown ids get the same page but are not logged (no probing signal)
            forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
            ip = forwarded or (request.client.host if request.client else "")
            ua = request.headers.get("user-agent", "")[:200]
            session.add(CanaryHit(canary_id=canary_id, op_id=bait.op_id, ip=ip, user_agent=ua))
            if ip:
                row, _ = upsert_intel(session, bait.op_id, "canary_hit", ip,
                                      f"canary link opened from {ip}", source="canary",
                                      reliability="A", credibility="1")
                row.note = ua
                session.add(row)
            session.commit()
        return HTMLResponse(HARMLESS_PAGE)

    return router
