"""
Case file builder. Fully deterministic: no LLM needed, so it never hangs or hallucinates.

Everything in the dossier comes from the database: messages, intel, canary hits, the
Threat Board. The UI must render message text as PLAIN TEXT (it is attacker-controlled).
"""
import json
from datetime import datetime, timezone

from sqlmodel import Session, select

from .grade import grade, label
from .models import CanaryHit, Dossier, Indicator, Intel, Message, Operation

# What each kind of indicator tells you the impostor was trying to get.
WANTED = {
    "account": "a bank transfer", "sortcode": "a bank transfer", "iban": "a bank transfer",
    "btc": "a cryptocurrency payment", "eth": "a cryptocurrency payment",
    "card": "card details", "url": "a click on a link", "phone": "a call or message to a number",
    "email": "contact by email",
}
TACTIC_TEXT = {
    "urgency": "pressure to act immediately", "secrecy": "asking the victim to keep it secret",
    "authority": "pretending to be an authority", "fear": "threats or fear",
    "payment_request": "a direct request for payment", "family_impersonation": "pretending to be a family member",
}


def _naive(dt: datetime) -> datetime:
    return dt.replace(tzinfo=None) if dt.tzinfo else dt


def _board_reports(session: Session, kind: str, value: str) -> int:
    row = session.exec(select(Indicator).where(Indicator.kind == kind, Indicator.value == value)).first()
    return row.report_count if row else 0


def build_dossier(session: Session, op: Operation) -> Dossier:
    messages = list(session.exec(select(Message).where(Message.op_id == op.id).order_by(Message.id)))
    intel_rows = list(session.exec(select(Intel).where(Intel.op_id == op.id).order_by(Intel.id)))
    hits = list(session.exec(select(CanaryHit).where(CanaryHit.op_id == op.id)))

    # time wasted = first message to last message
    wasted = 0
    if len(messages) >= 2:
        wasted = max(0, int((_naive(messages[-1].ts) - _naive(messages[0].ts)).total_seconds()))

    intel_out, wanted, tactics = [], [], []
    for row in intel_rows:
        board = 0 if row.source in ("rule", "canary") else _board_reports(session, row.kind, row.value)
        if row.kind == "tactic":
            # a behaviour we observed ourselves, not a claim by the impostor: no Admiralty grade
            rel, cred, glabel = "", "", "observed behaviour (not graded)"
        else:
            rel, cred = grade(row.source, row.count, board)
            glabel = label(rel, cred)
            row.reliability, row.credibility = rel, cred   # keep the stored grade in sync
            session.add(row)
        intel_out.append({
            "kind": row.kind, "display": row.display, "count": row.count, "source": row.source,
            "reliability": rel, "credibility": cred, "grade_label": glabel,
            "board_reports": board,
        })
        if row.kind == "tactic":
            tactics.append(row.value)
        elif row.kind in WANTED and WANTED[row.kind] not in wanted:
            wanted.append(WANTED[row.kind])

    summary = "No clear request was captured."
    if wanted:
        summary = "The impostor was trying to get " + ", ".join(wanted) + "."
    if tactics:
        summary += " Tactics used: " + ", ".join(TACTIC_TEXT.get(t, t) for t in tactics) + "."
    if hits:
        summary += f" A canary link was opened {len(hits)} time(s), confirming their infrastructure."

    body = {
        "op_id": op.id,
        "claimed_identity": op.claimed_identity,
        "mode": op.mode,
        "turns": op.turn_count,
        "time_wasted_seconds": wasted,
        "summary": summary,
        "wanted": wanted,
        "tactics": tactics,
        "intel": intel_out,
        "canary_hits": len(hits),
        "timeline": [{"ts": _naive(m.ts).isoformat(), "role": m.role, "text": m.text} for m in messages],
        "started_at": _naive(op.started_at).isoformat(),
        "ended_at": datetime.now(timezone.utc).replace(tzinfo=None).isoformat(),
    }
    dossier = Dossier(op_id=op.id, summary=summary, time_wasted_seconds=wasted,
                      body_json=json.dumps(body))
    session.add(dossier)
    session.commit()
    session.refresh(dossier)
    return dossier
