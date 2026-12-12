"""
Email transport for the double agent: decoy Gmail over SMTP (send) + IMAP (poll every 10s).

    start_email_op(session, op, first_reply)  -> sends the opening email (called by POST /ops)
    start_email_loop(engine)                  -> background thread: poll inbox, next_turn, reply

Station Chief, in main.py startup:
    from app.handler.email_ops import start_email_loop
    start_email_loop(engine)          # no-op (logs a line) if DECOY_EMAIL isn't set
  The engine must allow threads: create_engine(url, connect_args={"check_same_thread": False})

Safety:
  - Demo-only: mail is only ever sent to DEMO_EMAIL_TO, the consenting teammate. Nothing
    is ever sent to a third party. We only answer mail that belongs to an active email
    operation: it must be in reply to our thread (In-Reply-To/References) and come from
    the operation's scammer_email, which must be the demo recipient.
    Anything else in the inbox is ignored (left unread, never answered).
  - Message bodies are attacker-controlled: we only take text, strip quoted history and HTML,
    and hand it to next_turn, which treats it as untrusted data. We never open links or
    attachments.

Env vars:
  DECOY_EMAIL          the decoy Gmail address
  DECOY_APP_PASSWORD   a Gmail app password (Google account > Security > App passwords)
  DEMO_EMAIL_TO        the explicitly consenting test recipient (the teammate playing the scammer).
                       Mail is ONLY ever sent to this address; anything blank disables mail.
  IMAP_HOST            default imap.gmail.com
  SMTP_HOST            default smtp.gmail.com
  EMAIL_POLL_S         default 10
"""
import email
import email.policy
import html
import imaplib
import logging
import os
import re
import smtplib
import threading
import time
from email.message import EmailMessage
from email.utils import make_msgid, parseaddr
from typing import Optional

from sqlmodel import Session, select

from .models import Operation
from .persona import next_turn

log = logging.getLogger("handler.email")

DECOY_EMAIL = os.getenv("DECOY_EMAIL", "")
DECOY_APP_PASSWORD = os.getenv("DECOY_APP_PASSWORD", "")
DEMO_EMAIL_TO = os.getenv('DEMO_EMAIL_TO', '').strip()
IMAP_HOST = os.getenv("IMAP_HOST", "imap.gmail.com")
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
POLL_S = float(os.getenv("EMAIL_POLL_S", "10"))

LAST_ERROR = ""  # most recent loop error, shown by GET /ops/{id} debugging if needed


def configured() -> bool:
    return bool(DECOY_EMAIL and DECOY_APP_PASSWORD and DEMO_EMAIL_TO)


def is_demo_recipient(address: Optional[str]) -> bool:
    return bool(DEMO_EMAIL_TO and address and DEMO_EMAIL_TO.casefold() == address.casefold())


# Factories, so tests can swap in fakes without a network.
def _smtp():
    s = smtplib.SMTP_SSL(SMTP_HOST, 465, timeout=20)
    s.login(DECOY_EMAIL, DECOY_APP_PASSWORD)
    return s


def _imap():
    m = imaplib.IMAP4_SSL(IMAP_HOST, timeout=20)
    m.login(DECOY_EMAIL, DECOY_APP_PASSWORD)
    return m


# ------------------------------------------------------------------ send ---

def send_email(to: str, subject: str, body: str, in_reply_to: Optional[str] = None,
               references: Optional[str] = None) -> str:
    """Send a plain-text email from the decoy. Returns our Message-ID."""
    if not configured() or not is_demo_recipient(to):
        raise RuntimeError('Only the configured demo teammate may receive mail')
    msg = EmailMessage()
    msg["From"] = DECOY_EMAIL
    msg["To"] = DEMO_EMAIL_TO
    msg["Subject"] = subject
    msg_id = make_msgid(domain=(DECOY_EMAIL.split("@")[-1] or "localhost"))
    msg["Message-ID"] = msg_id
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
        msg["References"] = (references + " " + in_reply_to).strip() if references else in_reply_to
    msg.set_content(body)
    s = _smtp()
    try:
        s.send_message(msg)
    finally:
        try:
            s.quit()
        except Exception:
            pass
    return msg_id


def opening_subject(op: Operation) -> str:
    who = (op.claimed_identity or "").strip()
    return f"Re: {who}"[:120] if who else "Re: your message"


def start_email_op(session: Session, op: Operation, first_reply: Optional[str]) -> None:
    """Send the persona's first reply to the scammer and remember the thread. Raises on failure."""
    if not configured():
        raise RuntimeError("email not configured: set DECOY_EMAIL and DECOY_APP_PASSWORD")
    if not op.scammer_email:
        raise RuntimeError("email mode needs scammer_email")
    if not first_reply:
        return
    subject = opening_subject(op)
    msg_id = send_email(op.scammer_email, subject, first_reply)
    op.thread_subject = subject
    op.thread_message_id = msg_id
    session.add(op)
    session.commit()


# ------------------------------------------------------------- receive -----

_QUOTE_HEADER = re.compile(r"(?im)^\s*(on .{0,200}wrote:|-----\s*original message\s*-----|from:\s.+)$")


def body_text(msg: email.message.Message) -> str:
    """Plain text of an email, without quoted history. Never touches attachments."""
    part = None
    if msg.is_multipart():
        for p in msg.walk():
            if p.get_content_disposition() == "attachment":
                continue
            if p.get_content_type() == "text/plain":
                part = p
                break
        if part is None:
            for p in msg.walk():
                if p.get_content_type() == "text/html" and p.get_content_disposition() != "attachment":
                    part = p
                    break
    else:
        part = msg
    if part is None:
        return ""
    try:
        text = part.get_content() if hasattr(part, "get_content") else part.get_payload(decode=True).decode("utf-8", "replace")
    except Exception:
        raw = part.get_payload(decode=True) or b""
        text = raw.decode("utf-8", "replace")
    if part.get_content_type() == "text/html":
        text = re.sub(r"(?is)<(script|style).*?</\1>", " ", text)
        text = re.sub(r"(?i)<br\s*/?>|</p>|</div>", "\n", text)
        text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    m = _QUOTE_HEADER.search(text)
    if m:
        text = text[: m.start()]
    lines = [ln for ln in text.splitlines() if not ln.lstrip().startswith(">")]
    return "\n".join(lines).strip()[:4000]


def _ids(header: Optional[str]) -> list[str]:
    return re.findall(r"<[^>]+>", header or "")


def match_operation(session: Session, sender: str, refs: list[str]) -> Optional[Operation]:
    """Only a known active email thread whose sender matches: no unthreaded auto-replies."""
    active = list(session.exec(select(Operation).where(Operation.mode == "email",
                                                       Operation.status == "active")))
    for op in active:
        if op.thread_message_id and op.thread_message_id in refs:
            # thread matches, but if we know the scammer's address it must match too
            if not op.scammer_email or op.scammer_email.lower() == sender:
                return op
    return None


def handle_message(session: Session, raw: bytes) -> Optional[dict]:
    """Process one raw email. Returns a small result dict, or None if it was ignored."""
    msg = email.message_from_bytes(raw, policy=email.policy.default)
    sender = parseaddr(str(msg.get("From", "")))[1].lower()
    if not sender or sender == DECOY_EMAIL.lower() or not is_demo_recipient(sender):
        return None
    their_id = str(msg.get("Message-ID", "")).strip() or None
    refs = _ids(str(msg.get("In-Reply-To", ""))) + _ids(str(msg.get("References", "")))
    op = match_operation(session, sender, refs)
    if op is None:
        return None
    text = body_text(msg)
    if not text:
        return {"op_id": op.id, "replied": False, "reason": "empty body"}

    turn = next_turn(session, op, text)
    if not turn["reply"]:
        return {"op_id": op.id, "replied": False, "reason": turn["stop_reason"]}
    subject = str(msg.get("Subject", "")) or op.thread_subject or opening_subject(op)
    if not subject.lower().startswith("re:"):
        subject = "Re: " + subject
    send_email(op.scammer_email or sender, subject[:120], turn["reply"],
               in_reply_to=their_id, references=" ".join(dict.fromkeys(refs)) or None)
    return {"op_id": op.id, "replied": True, "used_fallback": turn["used_fallback"]}


def poll_once(engine) -> list[dict]:
    """Fetch unread mail, handle each message, mark it read. Returns per-message results."""
    results = []
    m = _imap()
    try:
        m.select("INBOX")
        typ, data = m.search(None, "UNSEEN")
        if typ != "OK":
            return results
        for num in (data[0] or b"").split():
            typ, parts = m.fetch(num, "(BODY.PEEK[])")
            if typ != "OK" or not parts or not isinstance(parts[0], tuple):
                continue
            try:
                with Session(engine) as session:
                    res = handle_message(session, parts[0][1])
                if res:
                    results.append(res)
                    # mark handled mail read so we never answer the same mail twice;
                    # unrelated mail is left unread and untouched
                    m.store(num, "+FLAGS", "\\Seen")
            except Exception as e:  # one bad email must not stop the loop
                log.exception("email handling failed: %s", e)
    finally:
        try:
            m.logout()
        except Exception:
            pass
    return results


# ---------------------------------------------------------------- loop -----

_thread: Optional[threading.Thread] = None
_stop = threading.Event()


def start_email_loop(engine) -> bool:
    """Start the background poller once. Returns False if email isn't configured."""
    global _thread
    if not configured():
        log.warning("email loop not started: DECOY_EMAIL / DECOY_APP_PASSWORD / DEMO_EMAIL_TO not all set (copilot mode still works)")
        return False
    if _thread and _thread.is_alive():
        return True
    _stop.clear()

    def run():
        global LAST_ERROR
        while not _stop.is_set():
            try:
                for r in poll_once(engine):
                    log.info("email op %s: %s", r.get("op_id"), r)
                LAST_ERROR = ""
            except Exception as e:  # network blips: log and try again next tick
                LAST_ERROR = repr(e)
                log.warning("email poll failed: %r", e)
            _stop.wait(POLL_S)

    _thread = threading.Thread(target=run, name="handler-email-loop", daemon=True)
    _thread.start()
    log.info("email loop started for the configured demo mailbox, polling every %ss", POLL_S)
    return True


def stop_email_loop() -> None:
    _stop.set()
