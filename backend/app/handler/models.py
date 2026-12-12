"""
Handler-owned tables (double agent, intel, dossiers, board data).

Agree with Station Chief (Charles):
  - he owns main.py and the DB engine; you import `SQLModel` metadata from here
    and call SQLModel.metadata.create_all(engine) once at startup
  - `Indicator` is the shared table his /analyse queries for `board_matches`
    (kind + value must be normalised the same way: see extract.py)
"""
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, SQLModel


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _id() -> str:
    return uuid.uuid4().hex[:12]


class Operation(SQLModel, table=True):
    """One double-agent engagement with one impostor."""
    id: str = Field(default_factory=_id, primary_key=True)
    analysis_id: Optional[str] = Field(default=None, index=True)
    mode: str = "email"                    # "email" | "copilot"
    status: str = "active"                 # "active" | "ended" | "stopped" (turn cap / agent stop)
    claimed_identity: Optional[str] = None  # e.g. "Mum's new number"
    scammer_email: Optional[str] = None
    thread_subject: Optional[str] = None
    thread_message_id: Optional[str] = None  # Message-ID of our first email, for IMAP thread matching
    persona_json: str = "{}"               # synthetic victim persona (see persona.DEFAULT_PERSONA)
    turn_count: int = 0
    started_at: datetime = Field(default_factory=_now)
    ended_at: Optional[datetime] = None
    dossier_id: Optional[str] = None


class Message(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    op_id: str = Field(index=True, foreign_key="operation.id")
    role: str                              # "scammer" | "agent"
    text: str
    channel: str = "email"                 # "email" | "copilot"
    ts: datetime = Field(default_factory=_now)


class Bait(SQLModel, table=True):
    """Fake details the persona may 'share'. All synthetic."""
    id: Optional[int] = Field(default=None, primary_key=True)
    op_id: str = Field(index=True, foreign_key="operation.id")
    kind: str                              # "card" | "sortcode" | "account" | "canary" | "identity"
    label: str = ""                        # human label shown to the persona, e.g. "debit card number"
    value: str                             # the fake value, or the full canary URL
    canary_id: Optional[str] = Field(default=None, index=True)


class Intel(SQLModel, table=True):
    """One piece of intelligence gathered in an operation."""
    id: Optional[int] = Field(default=None, primary_key=True)
    op_id: str = Field(index=True, foreign_key="operation.id")
    kind: str                              # url|email|phone|sortcode|account|iban|btc|eth|card|
                                           # script_phrase|tactic|claimed_identity|payment_method|canary_hit
    value: str                             # normalised (matches Indicator.value)
    display: str                           # defanged, safe to show in the UI
    source: str = "regex"                  # "regex" | "llm" | "canary"
    reliability: str = "E"                 # Admiralty A-F (source). Impostor = E/F, our canary = A
    credibility: str = "4"                 # Admiralty 1-6 (information)
    count: int = 1                         # times seen in this operation
    first_seen: datetime = Field(default_factory=_now)
    note: str = ""


class CanaryHit(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    canary_id: str = Field(index=True)
    op_id: Optional[str] = Field(default=None, index=True)
    ip: str = ""
    user_agent: str = ""
    ts: datetime = Field(default_factory=_now)


class Dossier(SQLModel, table=True):
    id: str = Field(default_factory=_id, primary_key=True)
    op_id: str = Field(index=True, foreign_key="operation.id")
    summary: str = ""                      # LLM: what they wanted
    time_wasted_seconds: int = 0
    body_json: str = "{}"                  # full dossier payload served by GET /dossier/{id}
    created_at: datetime = Field(default_factory=_now)


# ---- War Room ---------------------------------------------------------------

class Campaign(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str                              # "'Hi Mum' new-number scam"
    script_text: str = ""                  # concatenated report text, used for TF-IDF centroid
    report_count: int = 0
    created_at: datetime = Field(default_factory=_now)


class Report(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    campaign_id: Optional[int] = Field(default=None, index=True, foreign_key="campaign.id")
    op_id: Optional[str] = None            # None for seeded data
    text: str                              # anonymised scam text
    seeded: bool = False
    created_at: datetime = Field(default_factory=_now)


class Indicator(SQLModel, table=True):
    """Known-bad indicators across all reports. Queried by /analyse for board_matches."""
    id: Optional[int] = Field(default=None, primary_key=True)
    kind: str = Field(index=True)
    value: str = Field(index=True)         # normalised, same rules as extract.py
    campaign_id: Optional[int] = Field(default=None, index=True, foreign_key="campaign.id")
    report_count: int = 1
    first_seen: datetime = Field(default_factory=_now)
    last_seen: datetime = Field(default_factory=_now)
