"""
War Room / Threat Board: seed data, campaign clustering, board queries.

Pure Python, no LLM and no extra libraries, so it is fast and explainable:

  CLUSTERING RULES (in this order)
    1. Indicator match: if the report shares an indicator (phone, account, URL, wallet...)
       with a campaign, it joins that campaign. Same infrastructure = same crew.
    2. Text similarity: TF-IDF cosine between the report and each campaign's script.
       Best score >= SIMILARITY_THRESHOLD joins that campaign.
    3. Otherwise a new campaign is opened, named after the claimed identity.

Indicator values are normalised by extract.extract_all, the same code the double agent
uses, so a value seen in an operation matches the board exactly.

ALL SEED DATA IS SYNTHETIC: phones use Ofcom's drama range (07700 900xxx), domains end in
.example, sort codes use 00-9x, wallets are random strings. Nothing points at a real person.

Station Chief:
    from app.handler.board import make_board_router, board_matches
    app.include_router(make_board_router(get_session))   # GET /board, GET /board/search
    board_matches(session, text)                          # for /analyse's board_matches[]

Seed / reset:  cd backend && python -m app.handler.board --reset
               (run from backend/ so it writes the same tradecraft.sqlite3 that main.py uses)
"""
import math
import os
import random
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlmodel import Field, Session, SQLModel, delete, select

from ..analysis import PHONE, PHONE_SEPARATORS
from .extract import extract_all
from .models import Campaign, Indicator, Intel, Message, Operation, Report

SIMILARITY_THRESHOLD = 0.12
SCRIPT_TEXT_CAP = 20000          # chars of report text kept per campaign for similarity
BOARD_KINDS = {"url", "email", "phone", "sortcode", "account", "iban", "btc", "eth"}

STOPWORDS = set("""
a an and are as at be been but by can could do for from get got had has have hello hi how i i'm
if in is it it's its just me my need no not now of on or our please so that the their them then
there this to u up us was we what when which will with would you your yours dear thanks thank
""".split())


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _naive(dt: datetime) -> datetime:
    return dt.replace(tzinfo=None) if dt.tzinfo else dt


# ------------------------------------------------------------ similarity ---

def tokens(text: str) -> list[str]:
    words = re.findall(r"[a-z£][a-z'£]+", text.lower())
    return [w for w in words if w not in STOPWORDS and len(w) > 2]


def _idf(docs: list[Counter]) -> dict[str, float]:
    n = len(docs)
    df: Counter = Counter()
    for d in docs:
        df.update(d.keys())
    return {t: math.log((1 + n) / (1 + c)) + 0.1 for t, c in df.items()}


def _cosine(a: Counter, b: Counter, idf: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(a[t] * b[t] * idf.get(t, 1.0) ** 2 for t in a.keys() & b.keys())
    na = math.sqrt(sum((v * idf.get(t, 1.0)) ** 2 for t, v in a.items()))
    nb = math.sqrt(sum((v * idf.get(t, 1.0)) ** 2 for t, v in b.items()))
    return dot / (na * nb) if na and nb else 0.0


def classify(session: Session, text: str, indicators: Optional[list[dict]] = None) -> tuple[Optional[Campaign], float, str]:
    """Return (campaign or None, score, reason). Does not write anything."""
    indicators = indicators if indicators is not None else extract_all(text)
    for item in indicators:
        if item["kind"] not in BOARD_KINDS:
            continue
        row = session.exec(select(Indicator).where(
            Indicator.kind == item["kind"], Indicator.value == item["value"],
            Indicator.campaign_id.is_not(None))).first()
        if row:
            return session.get(Campaign, row.campaign_id), 1.0, f"shared indicator: {item['kind']}"

    campaigns = list(session.exec(select(Campaign)))
    if not campaigns:
        return None, 0.0, "no campaigns yet"
    docs = [Counter(tokens(c.script_text)) for c in campaigns]
    idf = _idf(docs)
    q = Counter(tokens(text))
    scored = sorted(((_cosine(q, d, idf), c) for d, c in zip(docs, campaigns)),
                    key=lambda x: x[0], reverse=True)
    best_score, best = scored[0]
    if best_score >= SIMILARITY_THRESHOLD:
        return best, round(best_score, 3), "similar wording"
    return None, round(best_score, 3), "no close match"


# ------------------------------------------------------------- writing -----

def _upsert_indicator(session: Session, kind: str, value: str, campaign_id: Optional[int],
                      when: Optional[datetime] = None) -> Indicator:
    when = when or _now()
    row = session.exec(select(Indicator).where(Indicator.kind == kind, Indicator.value == value)).first()
    if row:
        row.report_count += 1
        row.last_seen = when
        if row.campaign_id is None:
            row.campaign_id = campaign_id
    else:
        row = Indicator(kind=kind, value=value, campaign_id=campaign_id,
                        first_seen=when, last_seen=when)
    session.add(row)
    return row


def add_report(session: Session, text: str, *, op_id: Optional[str] = None,
               claimed_identity: Optional[str] = None, extra_indicators: Optional[list[dict]] = None,
               seeded: bool = False, when: Optional[datetime] = None) -> tuple[Report, Campaign, str]:
    """Cluster a report onto the board, creating a campaign if nothing matches. Commits."""
    when = when or _now()
    found = {(i["kind"], i["value"]): i for i in extract_all(text) + (extra_indicators or [])
             if i["kind"] in BOARD_KINDS}
    indicators = list(found.values())

    campaign, _score, reason = classify(session, text, indicators)
    if campaign is None:
        name = f"New: {claimed_identity}" if claimed_identity else "New: unclassified impostor"
        campaign = Campaign(name=name[:80], created_at=when)
        session.add(campaign)
        session.flush()
        reason = "opened new campaign"

    campaign.report_count += 1
    campaign.script_text = (campaign.script_text + "\n" + text)[-SCRIPT_TEXT_CAP:]
    session.add(campaign)
    report = Report(campaign_id=campaign.id, op_id=op_id, text=text[:2000], seeded=seeded, created_at=when)
    session.add(report)
    for item in indicators:
        _upsert_indicator(session, item["kind"], item["value"], campaign.id, when)
    session.commit()
    session.refresh(report)
    session.refresh(campaign)
    return report, campaign, reason


def file_operation(session: Session, op: Operation) -> Optional[dict]:
    """Put an ended operation on the board: scammer messages + intel become one report."""
    if session.exec(select(Report).where(Report.op_id == op.id)).first():
        return None  # already filed
    texts = [m.text for m in session.exec(
        select(Message).where(Message.op_id == op.id, Message.role == "scammer").order_by(Message.id))]
    if not texts:
        return None
    intel = [{"kind": i.kind, "value": i.value} for i in session.exec(
        select(Intel).where(Intel.op_id == op.id)) if i.kind in BOARD_KINDS]
    report, campaign, reason = add_report(session, "\n".join(texts), op_id=op.id,
                                          claimed_identity=op.claimed_identity, extra_indicators=intel)
    return {"campaign_id": campaign.id, "campaign": campaign.name, "reason": reason, "report_id": report.id}



# ---------------------------------------------------- legacy P2 board rows --

def timestamp():
    return datetime.now(timezone.utc).isoformat()


class BoardReport(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    campaign: str = Field(index=True)
    indicator: str = Field(index=True)
    reported_at: str = Field(default_factory=timestamp)


def match_phone_formats(condition, indicators):
    strip_format = str.maketrans("", "", PHONE_SEPARATORS)
    numbers = {value.translate(strip_format) for value in indicators if PHONE.fullmatch(value)}
    if not numbers:
        return condition
    stored = BoardReport.indicator
    for separator in PHONE_SEPARATORS:
        stored = func.replace(stored, separator, "")
    return condition | stored.in_(numbers)


def shared_rows(db, condition=None):
    rows = select(Indicator, Campaign.name).outerjoin(Campaign, Campaign.id == Indicator.campaign_id)
    if condition is not None:
        rows = rows.where(condition)
    return [BoardReport(id=item.id, campaign=name or "Unassigned",
                        indicator="•••• " + item.value[-4:] if item.kind == "card" else item.value,
                        reported_at=item.last_seen.isoformat())
            for item, name in db.exec(rows.order_by(Indicator.last_seen.desc(), Indicator.id.desc()).limit(50))]


def recent_rows(shared, legacy):
    return sorted([*shared, *legacy], key=lambda row: row.reported_at, reverse=True)[:50]


# -------------------------------------------------------------- reading ----

def _campaign_json(session: Session, c: Campaign, top: int = 5) -> dict:
    inds = list(session.exec(select(Indicator).where(Indicator.campaign_id == c.id)
                             .order_by(Indicator.report_count.desc())))
    last = session.exec(select(Report).where(Report.campaign_id == c.id)
                        .order_by(Report.created_at.desc())).first()
    return {
        "id": c.id, "name": c.name, "report_count": c.report_count,
        "indicator_count": len(inds),
        "top_indicators": [{"kind": i.kind, "value": _display(i), "report_count": i.report_count}
                           for i in inds[:top]],
        "last_seen": _naive(last.created_at).isoformat() if last else None,
        "live": bool(last and last.op_id),   # has at least one report from a real operation
    }


def _display(i: Indicator) -> str:
    """Defanged form for the UI (same rules as extract.py's display)."""
    if i.kind == "url":
        return ("hxxp://" + i.value).replace(".", "[.]")
    if i.kind == "email":
        return i.value.replace(".", "[.]").replace("@", "[@]")
    return i.value


def board_summary(session: Session, recent: int = 20) -> dict:
    campaigns = sorted(session.exec(select(Campaign)), key=lambda c: c.report_count, reverse=True)
    reports = list(session.exec(select(Report).order_by(Report.created_at.desc()).limit(recent)))
    names = {c.id: c.name for c in campaigns}
    return {
        "campaigns": [_campaign_json(session, c) for c in campaigns],
        "recent": [{"id": r.id, "campaign_id": r.campaign_id, "campaign": names.get(r.campaign_id),
                    "text": r.text[:200], "from_operation": bool(r.op_id),
                    "created_at": _naive(r.created_at).isoformat()} for r in reports],
        "totals": {"campaigns": len(campaigns), "reports": sum(c.report_count for c in campaigns),
                   "indicators": len(session.exec(select(Indicator.id)).all())},
    }


def board_search(session: Session, q: str) -> list[dict]:
    """Exact indicator match first (normalised), then substring over indicators and campaign names."""
    q = q.strip()[:200]
    if not q:
        return []
    out, seen = [], set()
    names = {c.id: c.name for c in session.exec(select(Campaign))}

    def add_ind(i: Indicator, match: str):
        if ("ind", i.id) in seen:
            return
        seen.add(("ind", i.id))
        masked = "•••• " + i.value[-4:] if i.kind == "card" else i.value
        display = masked if i.kind == "card" else _display(i)
        out.append({"type": "indicator", "match": match, "kind": i.kind, "value": display,
                    "id": i.id, "indicator": masked, "reported_at": i.last_seen.isoformat(),
                    "report_count": i.report_count, "campaign_id": i.campaign_id,
                    "campaign": names.get(i.campaign_id)})

    for item in extract_all(q):
        for i in session.exec(select(Indicator).where(Indicator.kind == item["kind"],
                                                      Indicator.value == item["value"])):
            add_ind(i, "exact")
    needle = re.sub(r"[\s\-]", "", q.lower()).replace("[.]", ".")
    if len(needle) >= 4:
        for i in session.exec(select(Indicator)):
            hay = re.sub(r"[\s\-]", "", i.value.lower())
            if needle == hay:
                add_ind(i, "exact")
        for i in session.exec(select(Indicator)):
            if needle in re.sub(r"[\s\-]", "", i.value.lower()):
                add_ind(i, "partial")
    for c in session.exec(select(Campaign)):
        if q.lower() in c.name.lower():
            out.append({"type": "campaign", "match": "name", "campaign_id": c.id,
                        "campaign": c.name, "report_count": c.report_count})
    return out[:50]


def board_matches(session: Session, text: str) -> list[dict]:
    """For /analyse: known indicators in this text, plus the campaign it most resembles."""
    out = []
    for item in extract_all(text):
        if item["kind"] not in BOARD_KINDS:
            continue
        row = session.exec(select(Indicator).where(Indicator.kind == item["kind"],
                                                   Indicator.value == item["value"])).first()
        if row:
            c = session.get(Campaign, row.campaign_id) if row.campaign_id else None
            out.append({"type": "indicator", "kind": row.kind, "value": item["display"],
                        "report_count": row.report_count, "campaign_id": row.campaign_id,
                        "campaign": c.name if c else None})
    campaign, score, reason = classify(session, text)
    if campaign and not any(m.get("campaign_id") == campaign.id for m in out):
        out.append({"type": "campaign", "campaign_id": campaign.id, "campaign": campaign.name,
                    "report_count": campaign.report_count, "score": score, "reason": reason})
    return out


# -------------------------------------------------------------- routes -----

def make_board_router(get_session: Callable) -> APIRouter:
    router = APIRouter()

    @router.get("/board")
    def get_board(session: Session = Depends(get_session)):
        result = board_summary(session, recent=0)
        campaigns = result["campaigns"]
        by_name = {}
        for campaign in campaigns:
            campaign["reports"] = campaign["report_count"]
            by_name.setdefault(campaign["name"], campaign)
        counts = session.exec(select(BoardReport.campaign, func.count(BoardReport.id))
                              .group_by(BoardReport.campaign)).all()
        for name, count in counts:
            if name in by_name:
                by_name[name]["reports"] += count
                by_name[name]["report_count"] += count
            else:
                campaigns.append({"name": name, "reports": count})
        campaigns.sort(key=lambda c: (-c["reports"], c["name"]))
        result["totals"].update(campaigns=len(campaigns), reports=sum(c["reports"] for c in campaigns))
        # The public feed shows indicators, never full conversation text.
        legacy = session.exec(select(BoardReport).order_by(BoardReport.reported_at.desc(), BoardReport.id.desc()).limit(50)).all()
        result['recent'] = recent_rows(shared_rows(session), legacy)
        return result

    @router.get("/board/search")
    def search_board(session: Session = Depends(get_session), q: str = Query(min_length=1, max_length=512)):
        query = q.strip().casefold()
        if not query:
            return {'matches': []}
        condition = (func.lower(BoardReport.indicator).contains(query, autoescape=True) | func.lower(BoardReport.campaign).contains(query, autoescape=True))
        legacy = session.exec(select(BoardReport).where(match_phone_formats(condition, [query])).order_by(BoardReport.id.desc()).limit(50)).all()
        return {'matches': (board_search(session, q) + list(legacy))[:50]}

    return router


# ---------------------------------------------------------------- seed -----

SEED_CAMPAIGNS = [
    {
        "name": "'Hi Mum' new-number scam",
        "templates": [
            "Hi Mum it's me, I've lost my phone so this is my new number {phone}. Can you save it?",
            "Hi Mum, broke my phone, using a friend's. I need to pay a bill today, can you send £{amt} to sort code {sort} account number {acct}? I'll pay you back tomorrow",
            "Mum it's me, new number. Bit of an emergency, rent is due, can you transfer £{amt} to sort code {sort} account {acct}? Please don't tell Dad",
            "Hi Dad, this is my new number {phone}. My banking app is locked, can you help me pay £{amt} urgently?",
            "Hey Mum new phone who dis lol. Seriously though I need £{amt} for a bill, account number {acct} sort code {sort}",
        ],
        "pool": 6,
    },
    {
        "name": "Parcel redelivery fee",
        "templates": [
            "Your parcel could not be delivered due to an unpaid fee of £1.45. Reschedule at https://{domain}/track",
            "We missed you today. Your package is held at our depot. Pay the redelivery charge at https://{domain}/pay within 24 hours",
            "PARCEL: delivery attempt failed. Confirm your address and pay £2.99 at https://{domain}/redeliver or it will be returned",
            "Final notice: your parcel will be returned to sender. Update details at https://{domain}",
        ],
        "pool": 5,
    },
    {
        "name": "HMRC tax refund",
        "templates": [
            "HMRC: you are eligible for a tax refund of £{amt}. Claim it at https://{domain}/refund",
            "Tax rebate notice: £{amt} is owed to you. Submit your card details at https://{domain} to receive it today",
            "This is HMRC. There is a warrant for unpaid tax. Call {phone} immediately to avoid arrest",
            "HMRC refund pending. Verify your identity at https://{domain}/verify within 48 hours or the refund is cancelled",
        ],
        "pool": 4,
    },
    {
        "name": "CEO urgent payment",
        "templates": [
            "Are you at your desk? I need you to process an urgent payment to a new supplier today. Keep this between us, I'm in a meeting. Email me back at {email}",
            "Quick favour, I need £{amt} sent to sort code {sort} account {acct} before 3pm for an acquisition. Confidential, don't call, I'm in meetings all day",
            "It's the director. Please buy gift cards worth £{amt} for a client and send me the codes at {email}. Urgent",
            "Need a wire to our new supplier, account number {acct} sort code {sort}. Do it now and confirm to {email}",
        ],
        "pool": 4,
    },
    {
        "name": "Bank 'safe account' transfer",
        "templates": [
            "This is the fraud team at your bank. Your account has been compromised. Move your money to a safe account: sort code {sort} account {acct}",
            "Unauthorised payment detected on your account. Call our fraud department on {phone} now. Do not speak to branch staff, they may be involved",
            "Your bank account will be frozen today. To protect your savings transfer them to the safe account {acct}, sort code {sort}",
            "Fraud alert: a new device logged into your account. If this wasn't you call {phone} immediately",
        ],
        "pool": 5,
    },
    {
        "name": "Crypto romance investment",
        "templates": [
            "I've been making so much from this crypto platform my uncle showed me. Start with just £{amt}, send bitcoin to {btc} and I'll set it up for you darling",
            "I miss you. When we meet I want us to have a future together. Invest with me at https://{domain} and we'll double it in a week",
            "My love, the withdrawal fee is £{amt}. Send it in ETH to {eth} and your profits unlock today",
            "Trust me, it's guaranteed returns. Deposit to {btc} and message me on {phone}",
        ],
        "pool": 4,
    },
]

DOMAIN_WORDS = {
    "Parcel redelivery fee": ["parcel-redeliver", "track-my-parcel-uk", "delivery-fee-pay", "missed-parcel", "depot-redelivery"],
    "HMRC tax refund": ["tax-refund-claim", "gov-rebate-portal", "refund-verify-uk", "taxreturn-online"],
    "Crypto romance investment": ["quantum-yield-trade", "coin-future-invest", "goldenbit-returns", "lunar-crypto-earn"],
}
BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"


def _fake_values(rng: random.Random, name: str, n: int) -> dict:
    words = DOMAIN_WORDS.get(name, ["secure-verify"])
    return {
        "phone": [f"07700 900{rng.randint(0, 999):03d}" for _ in range(n)],
        "sort": [f"00-9{rng.randint(0, 9)}-{rng.randint(0, 99):02d}" for _ in range(n)],
        "acct": ["".join(str(rng.randint(0, 9)) for _ in range(8)) for _ in range(n)],
        "domain": [f"{rng.choice(words)}{rng.randint(1, 99)}.example" for _ in range(n)],
        "email": [f"{rng.choice(['director', 'ceo.office', 'm.harrington', 'finance.lead'])}{rng.randint(1, 99)}@mail-direct.example" for _ in range(n)],
        "btc": ["bc1q" + "".join(rng.choice(BECH32) for _ in range(38)) for _ in range(n)],
        "eth": ["0x" + "".join(rng.choice("0123456789abcdef") for _ in range(40)) for _ in range(n)],
    }


def reset_board(session: Session) -> None:
    for model in (Report, Indicator, Campaign):
        session.exec(delete(model))
    session.commit()


def seed_board(session: Session, n_reports: int = 200, seed: int = 26, reset: bool = False) -> dict:
    """
    Seed ~6 campaigns and n_reports reports over the last 30 days. Idempotent unless reset=True.
    Campaign sizes are skewed (some much bigger than others) so the board looks real.
    """
    if reset:
        reset_board(session)
    elif session.exec(select(Campaign)).first():
        return {"seeded": False, "reason": "board already has campaigns (pass reset=True)"}

    rng = random.Random(seed)
    now = _now()
    weights = [0.30, 0.22, 0.16, 0.08, 0.14, 0.10]
    campaigns = []
    for spec in SEED_CAMPAIGNS:
        c = Campaign(name=spec["name"], created_at=now - timedelta(days=30))
        session.add(c)
        campaigns.append((spec, c, _fake_values(rng, spec["name"], spec["pool"])))
    session.commit()

    # Pick which seeded reports go in, oldest first, so last_seen and "recent" make sense.
    plan = sorted(((now - timedelta(minutes=rng.randint(10, 30 * 24 * 60)),
                    rng.choices(campaigns, weights=weights)[0]) for _ in range(n_reports)),
                  key=lambda x: x[0])
    for when, (spec, c, vals) in plan:
        # skew indicator reuse: the first value in each pool is the crew's "main" one
        pick = lambda k: vals[k][min(int(rng.expovariate(1.2)), len(vals[k]) - 1)]
        text = rng.choice(spec["templates"]).format(
            phone=pick("phone"), sort=pick("sort"), acct=pick("acct"), domain=pick("domain"),
            email=pick("email"), btc=pick("btc"), eth=pick("eth"),
            amt=rng.choice([150, 200, 250, 300, 450, 600, 850, 1200]))
        # seeded reports go straight to their known campaign (no clustering guesswork)
        c.report_count += 1
        c.script_text = (c.script_text + "\n" + text)[-SCRIPT_TEXT_CAP:]
        session.add(Report(campaign_id=c.id, text=text, seeded=True, created_at=when))
        for item in extract_all(text):
            if item["kind"] in BOARD_KINDS:
                _upsert_indicator(session, item["kind"], item["value"], c.id, when)
        session.add(c)
        session.commit()

    return {"seeded": True, "campaigns": len(campaigns), "reports": n_reports,
            "demo_indicators": demo_indicators(session)}


def demo_indicators(session: Session) -> list[dict]:
    """The most-reported indicator per campaign: give these to the teammate playing the scammer."""
    out = []
    for c in session.exec(select(Campaign)):
        top = session.exec(select(Indicator).where(Indicator.campaign_id == c.id)
                           .order_by(Indicator.report_count.desc())).first()
        if top:
            out.append({"campaign": c.name, "kind": top.kind, "value": top.value,
                        "report_count": top.report_count})
    return out


if __name__ == "__main__":
    import argparse
    import json
    from sqlmodel import create_engine

    p = argparse.ArgumentParser(description="Seed the Threat Board")
    p.add_argument("--reset", action="store_true", help="delete campaigns/reports/indicators first")
    p.add_argument("--reports", type=int, default=200)
    p.add_argument("--db", default=os.getenv("DATABASE_URL", "sqlite:///./tradecraft.sqlite3"))  # same as main.py
    args = p.parse_args()
    engine = create_engine(args.db)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        print(json.dumps(seed_board(s, n_reports=args.reports, reset=args.reset), indent=2))
