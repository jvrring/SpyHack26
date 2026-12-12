# Run from backend/:  python -m app.handler.test_email
from email.message import EmailMessage
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine, select
from sqlmodel.pool import StaticPool
from app.handler import email_ops, persona
from app.handler.models import Message
from app.handler.routes import make_router

email_ops.DECOY_EMAIL, email_ops.DECOY_APP_PASSWORD = "decoy@example.com", "x"
email_ops.DEMO_EMAIL_TO = "jack.scam@evil.example"   # the only address mail may go to
SENT = []
class FakeSMTP:
    def send_message(self, m): SENT.append(m)
    def quit(self): pass
INBOX = {}   # num -> [raw bytes, seen]
class FakeIMAP:
    def select(self, box): return "OK", [b"1"]
    def search(self, _c, crit): return "OK", [b" ".join(k for k, v in INBOX.items() if not v[1])]
    def fetch(self, num, _q): return "OK", [(b"hdr", INBOX[num][0])]
    def store(self, num, _f, _flag): INBOX[num][1] = True
    def logout(self): pass
email_ops._smtp, email_ops._imap = FakeSMTP, FakeIMAP
persona.chat = lambda *a, **k: "Oh dear, which account should I use again?"

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
SQLModel.metadata.create_all(engine)
def get_session():
    with Session(engine) as s: yield s
app = FastAPI(); app.include_router(make_router(get_session)); c = TestClient(app)

def deliver(frm, body, in_reply_to=None, html=False, subject="Re: Mum"):
    m = EmailMessage(); m["From"] = frm; m["To"] = "decoy@example.com"; m["Subject"] = subject
    m["Message-ID"] = f"<scam{len(INBOX)}@evil.example>"
    if in_reply_to: m["In-Reply-To"] = in_reply_to
    if html: m.set_content("<p>" + body + "</p><script>alert(1)</script>", subtype="html")
    else: m.set_content(body)
    INBOX[str(len(INBOX) + 1).encode()] = [m.as_bytes(), False]

r = c.post("/ops", json={"mode": "email", "scammer_email": "Jack.Scam@evil.example",
    "claimed_identity": "Mum", "transcript": "Hi Mum new number, send £200"}).json()
print("POST /ops ->", {k: r[k] for k in ("mode", "email_sent", "email_error")})
assert r["email_sent"] and len(SENT) == 1
first = SENT[0]; print("  opening email:", first["To"], "|", first["Subject"], "|", first.get_content().strip())

# 1) threaded reply with quoted history -> answered, threaded, quote stripped
deliver("Jack <jack.scam@evil.example>",
        "Mum just pay sort code 04-00-04 account number 12345678 now\n\nOn Sat, Dec 12 decoy wrote:\n> old stuff 99999999",
        in_reply_to=first["Message-ID"])
# 2) stranger -> ignored and left unread (never answered)
deliver("random@spam.example", "Buy cheap watches")
# 3) html-only reply in the thread -> html stripped
deliver("jack.scam@evil.example", "use bitcoin bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq",
        in_reply_to=first["Message-ID"], html=True)
# 4) the scammer, but NOT in our thread -> ignored (no unthreaded auto-replies)
deliver("jack.scam@evil.example", "new topic, unthreaded")

res = email_ops.poll_once(engine)
print("poll ->", res)
assert len(res) == 2 and all(x["replied"] for x in res)
seen = {k: v[1] for k, v in INBOX.items()}
print("  marked read:", seen)
assert seen == {b"1": True, b"2": False, b"3": True, b"4": False}, "only handled mail is marked read"
assert len(SENT) == 3
print("  reply threading:", SENT[1]["In-Reply-To"], "| subject:", SENT[1]["Subject"])
assert SENT[1]["In-Reply-To"] == "<scam0@evil.example>" and first["Message-ID"] in SENT[1]["References"]
assert email_ops.poll_once(engine) == [], "no double replies"

with Session(engine) as s:
    texts = [m.text for m in s.exec(select(Message).where(Message.role == "scammer"))]
print("  stored scammer texts:", texts)
assert "99999999" not in texts[1] and "<script>" not in texts[2] and "alert" not in texts[2]
state = c.get(f"/ops/{r['op_id']}").json()
print("  intel:", sorted({i["kind"] for i in state["intel"]}))
assert {"sortcode", "account", "btc"} <= {i["kind"] for i in state["intel"]}

# email mode when SMTP fails: op still created, error reported
email_ops._smtp = lambda: (_ for _ in ()).throw(OSError("smtp down"))
r2 = c.post("/ops", json={"mode": "email", "scammer_email": "jack.scam@evil.example", "transcript": "hi"}).json()
print("SMTP down ->", r2["email_sent"], r2["email_error"], "| op kept:", bool(r2["op_id"]))
print("ALL EMAIL TESTS PASSED")
