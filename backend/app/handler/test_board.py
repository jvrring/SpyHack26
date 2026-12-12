# Run from backend/app:  python handler/test_board.py   (in-memory DB, no LLM)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import time
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine
from sqlmodel.pool import StaticPool
from handler import persona
from handler.board import board_matches, classify, make_board_router, seed_board
from handler.routes import make_router

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
SQLModel.metadata.create_all(engine)
def get_session():
    with Session(engine) as s:
        yield s
app = FastAPI(); app.include_router(make_router(get_session)); app.include_router(make_board_router(get_session))
c = TestClient(app)
persona.chat = lambda *a, **k: "Oh dear, which account should I use again?"

t0 = time.time()
with Session(engine) as s:
    res = seed_board(s, n_reports=200)
    print(f"seeded in {time.time()-t0:.1f}s:", res["campaigns"], "campaigns,", res["reports"], "reports")
    assert seed_board(s)["seeded"] is False, "seeding twice must be a no-op"
    demo = res["demo_indicators"]
    for d in demo: print(f"  demo  {d['campaign']:<32} {d['kind']:<8} {d['value']}  ({d['report_count']} reports)")

    # text-only classification (no indicators): wording should pick the right campaign
    for text, want in [
        ("Hi Mum I dropped my phone in the bath, this is my new number, can you help with rent", "'Hi Mum'"),
        ("Your parcel is waiting at the depot, pay the small redelivery fee to reschedule", "Parcel"),
        ("HMRC says you are owed a tax refund, claim before it is cancelled", "HMRC"),
        ("Your account is compromised, move your savings to a safe account now", "safe account"),
    ]:
        camp, score, why = classify(s, text)
        ok = camp is not None and want in camp.name
        print(f"  classify {'OK ' if ok else 'BAD'} {score:.2f} {why:<16} -> {camp.name if camp else None}")
        assert ok

    m = board_matches(s, f"new number, ring me on {demo[0]['value'] if demo[0]['kind']=='phone' else '07700 900000'}")
    print("  board_matches:", [(x["type"], x.get("campaign")) for x in m])

b = c.get("/board").json()
print("GET /board ->", b["totals"], "| top:", b["campaigns"][0]["name"], b["campaigns"][0]["report_count"])
assert b["totals"]["reports"] == 200 and len(b["campaigns"]) == 6

hi_mum = next(d for d in demo if "Hi Mum" in d["campaign"])
q = hi_mum["value"]
r = c.get("/board/search", params={"q": q}).json()["matches"]
print("search", q, "->", [(x["match"], x["campaign"]) for x in r][:3])
assert r and r[0]["match"] == "exact"

# a live op reusing a known indicator joins that campaign, and gets board credibility in the dossier
op = c.post("/ops", json={"mode": "copilot", "claimed_identity": "Mum's new number",
    "transcript": f"Hi Mum it's me, new number. Send £300 to account number 55554444, call {q if hi_mum['kind']=='phone' else '07700 900111'}"}).json()
end = c.post(f"/ops/{op['op_id']}/end").json()
print("end ->", end["board"])
assert end["board"] and "Hi Mum" in end["board"]["campaign"]
d = c.get(f"/dossier/{end['dossier_id']}").json()
for i in d["intel"]:
    if i["kind"] != "tactic": print(f"  {i['kind']:<9} {i['display']:<20} board_reports={i['board_reports']:<3} {i['grade_label']}")
b2 = c.get("/board").json()
print("board after op ->", b2["totals"], "| recent[0] from op:", b2["recent"][0]["from_operation"])
assert b2["totals"]["reports"] == 201

# an op unlike anything seeded opens a new campaign
op2 = c.post("/ops", json={"mode": "copilot", "claimed_identity": "Netflix billing",
    "transcript": "Your streaming subscription payment failed, update billing to keep watching"}).json()
print("unrelated op ->", c.post(f"/ops/{op2['op_id']}/end").json()["board"])
print("email mode without scammer_email ->", c.post("/ops", json={"mode": "email", "transcript": "hi"}).status_code, "(expect 422)")
print("ALL BOARD TESTS PASSED")
