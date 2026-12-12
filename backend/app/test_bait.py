# Run from backend/:  python -m app.test_bait
from sqlmodel import SQLModel, Session, create_engine, select
from app.handler import persona, bait
from app.handler.models import Operation, Bait
from app.handler.extract import luhn_ok

engine = create_engine("sqlite://"); SQLModel.metadata.create_all(engine)
with Session(engine) as s:
    op = Operation(mode="copilot"); s.add(op); s.commit(); s.refresh(op)
    rows = bait.create_bait(s, op, seed=42)
    for r in rows: print(r.kind, "|", r.label, "|", r.value)
    card = [r for r in rows if r.kind == "card"][0].value
    assert luhn_ok(card.replace(" ", "")), "card must be Luhn valid"
    canary = [r for r in rows if r.kind == "canary"][0].value
    print("persona:", op.persona_json)

    # an LLM reply that shares the bait account + canary link is allowed
    acct = [r for r in rows if r.kind == "account"][0].value
    persona.chat = lambda sys, usr: f"Is it account {acct}? My grandson sent me {canary} too."
    r = persona.next_turn(s, op, "Which account will you pay from?")
    print("shares bait ok ->", r["used_fallback"] is False, "|", r["reply"])

    # but a different number is rejected
    persona.chat = lambda sys, usr: "Yes my account is 11223344 and 55667788."
    r = persona.next_turn(s, op, "Send the details")
    print("foreign number blocked ->", r["used_fallback"] is True)

    # two operations get different bait
    op2 = Operation(mode="copilot"); s.add(op2); s.commit(); s.refresh(op2)
    rows2 = bait.create_bait(s, op2)
    print("unique per op ->", rows2[0].value != rows[0].value and rows2[3].canary_id != rows[3].canary_id)
