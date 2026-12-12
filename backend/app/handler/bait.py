"""
Bait generator: everything the double agent may 'share' is made up here.

All data is SYNTHETIC. Nothing is taken from the user or from any real person.
  - Card numbers are random, Luhn-valid, and not tied to any real account.
  - Sort codes use the 00-xx-xx range; account numbers are random 8 digits.
  - Each operation gets its own unique values and its own canary link, so if a
    scammer reuses a detail later you can tie it back to the operation.

Usage (from the /ops route):
    op = Operation(...); session.add(op); session.commit()
    create_bait(session, op)
"""
import json
import os
import random
import uuid

from sqlmodel import Session

from .extract import luhn_ok
from .models import Bait, Operation

PUBLIC_URL = os.getenv("PUBLIC_URL", "http://localhost:8000").rstrip("/")

FIRST = ["Margaret", "Dorothy", "Brenda", "Susan", "Patricia", "Gillian", "Maureen", "Joan",
         "Harold", "Raymond", "Dennis", "Colin", "Trevor", "Gordon", "Malcolm", "Keith"]
LAST = ["Ellison", "Hartley", "Whitcombe", "Pemberton", "Ashworth", "Fenwick", "Thornley",
        "Marsden", "Holloway", "Parkin", "Beverley", "Standish"]
CITIES = ["Leeds", "Sheffield", "Stockport", "Preston", "Derby", "Lincoln", "Bolton", "York"]
TONES = [
    "polite, a little flustered, slow with technology, writes short sentences",
    "chatty, easily distracted, mentions the grandchildren, worried about doing it wrong",
    "trusting, apologetic, asks lots of questions, types slowly",
]


def make_fake_card(rng: random.Random) -> str:
    """16-digit, Luhn-valid, random. Not linked to any real account."""
    body = "400000" + "".join(str(rng.randint(0, 9)) for _ in range(9))
    for check in range(10):
        candidate = body + str(check)
        if luhn_ok(candidate):
            return candidate
    raise RuntimeError("unreachable: a Luhn check digit always exists")


def format_card(card: str) -> str:
    return " ".join(card[i:i + 4] for i in range(0, 16, 4))


def make_persona(rng: random.Random) -> dict:
    age = rng.randint(64, 79)
    return {
        "name": f"{rng.choice(FIRST)} {rng.choice(LAST)}",
        "age": age,
        "city": rng.choice(CITIES),
        "tone": rng.choice(TONES),
        "bank": "a high street bank (never name a real one)",
    }


def create_bait(session: Session, op: Operation, seed: int | None = None) -> list[Bait]:
    """
    Create the persona + bait rows for an operation, and store the persona on the op.
    Pass `seed` for a repeatable demo.
    """
    rng = random.Random(seed)
    persona = make_persona(rng)
    op.persona_json = json.dumps(persona)
    session.add(op)

    canary_id = uuid.uuid4().hex[:10]
    card = make_fake_card(rng)
    sort = f"00-{rng.randint(0, 99):02d}-{rng.randint(0, 99):02d}"
    account = "".join(str(rng.randint(0, 9)) for _ in range(8))

    rows = [
        Bait(op_id=op.id, kind="card", label="debit card number", value=format_card(card)),
        Bait(op_id=op.id, kind="sortcode", label="sort code", value=sort),
        Bait(op_id=op.id, kind="account", label="bank account number", value=account),
        Bait(op_id=op.id, kind="canary", label="link my grandson sent me",
             value=f"{PUBLIC_URL}/c/{canary_id}", canary_id=canary_id),
    ]
    for r in rows:
        session.add(r)
    session.commit()
    return rows


if __name__ == "__main__":
    # python -m handler.bait   -> prints a sample persona and bait set
    rng = random.Random()
    print(make_persona(rng))
    c = make_fake_card(rng)
    print("card:", format_card(c), "| luhn ok:", luhn_ok(c))
