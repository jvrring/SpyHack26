# Run from the folder containing handler/. Uses a fake LLM and an in-memory DB.
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine
from sqlmodel.pool import StaticPool
from handler import persona
from handler.routes import make_router

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
SQLModel.metadata.create_all(engine)
def get_session():
    with Session(engine) as s:
        yield s
app = FastAPI(); app.include_router(make_router(get_session))
c = TestClient(app)

persona.chat = lambda sys, usr: "Oh dear, which account should I use again?"

r = c.post("/ops", json={"mode": "copilot", "transcript":
    "URGENT Hi Mum, new number 07911 123456. Send 200 now to sort code 04-00-04 account number 12345678. Don't tell Dad."})
print("POST /ops ->", r.status_code, r.json()); op_id = r.json()["op_id"]

r = c.post(f"/ops/{op_id}/copilot", json={"incoming": "Please hurry, pay to bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"})
print("copilot ->", r.status_code, r.json()["suggested_reply"], "| new intel:", [i["kind"] for i in r.json()["intel"]])

state = c.get(f"/ops/{op_id}").json()
print("GET /ops ->", len(state["messages"]), "messages,", len(state["intel"]), "intel,", len(state["bait"]), "bait")
canary = [b["value"] for b in state["bait"] if b["kind"] == "canary"][0]
cid = canary.rsplit("/", 1)[1]

r = c.get(f"/c/{cid}", headers={"x-forwarded-for": "203.0.113.7", "user-agent": "Mozilla/5.0 test"})
print("canary hit ->", r.status_code, "| harmless page:", "unavailable" in r.text)
print("unknown canary ->", c.get("/c/nope").status_code)
print("canary hits recorded:", c.get(f"/ops/{op_id}").json()["canary_hits"])

did = c.post(f"/ops/{op_id}/end").json()["dossier_id"]
print("end twice gives same dossier ->", c.post(f"/ops/{op_id}/end").json()["dossier_id"] == did)
d = c.get(f"/dossier/{did}").json()
print("\nDOSSIER summary:", d["summary"])
print("turns:", d["turns"], "| canary hits:", d["canary_hits"])
for i in d["intel"]:
    print(f"  {i['kind']:<12} {i['display'][:40]:<42} {i['reliability']}{i['credibility']}  {i['grade_label']}")

print("\ncopilot on ended op ->", c.post(f"/ops/{op_id}/copilot", json={"incoming": "hi"}).status_code, "(expect 409)")
print("missing op ->", c.get("/ops/doesnotexist").status_code, "(expect 404)")
