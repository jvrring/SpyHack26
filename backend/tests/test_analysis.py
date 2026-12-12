import json
import os
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient
from sqlmodel import Session, create_engine

from app import main


class AnalysisTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        engine = create_engine(f"sqlite:///{tmp.name}/board.sqlite3",
                               connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        self.enterContext(patch.object(main, "engine", engine))
        self.enterContext(patch.dict(os.environ, OPENROUTER_API_KEY=""))
        self.client = self.enterContext(TestClient(main.app))
        self.engine = engine

    def analyse(self, text, contacts=None):
        response = self.client.post("/analyse", json={"text": text, "contacts": contacts or []})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_provider_timeout_still_flags_password_request(self):
        with patch.dict(os.environ, OPENROUTER_API_KEY="fixture"), patch(
            "httpx.AsyncClient.post", side_effect=httpx.ReadTimeout("fixture")
        ):
            result = self.analyse("Kindly disclose the password for your exhibit account.")
        self.assertEqual(result["request_type"], "credentials")
        self.assertGreaterEqual(result["risk_score"], 50)

    def test_password_reminder(self):
        for text in ("Never share your password.", "Your bank will never ask you to share your password."):
            with self.subTest(text=text):
                result = self.analyse(text)
                self.assertEqual(result["request_type"], "unknown")
                self.assertEqual(result["risk_score"], 0)
        result = self.analyse("Never share your password. Now send me your PIN.")
        self.assertEqual(result["request_type"], "credentials")

    def test_ordinary_update(self):
        result = self.analyse("It's raining today.")
        self.assertIsNone(result["claimed_identity"])
        self.assertEqual(result["tactics"], [])
        self.assertEqual(result["risk_score"], 0)
        self.assertEqual(self.analyse("It's Jack.")["claimed_identity"], "Jack")

    def test_repeated_model_tactics_score_once(self):
        claims = {"claimed_identity": "child", "request_type": "payment", "tactics": [
            "urgency", "new contact number", "Providing a new phone number",
            "Demanding immediate payment of £200",
        ]}
        reply = httpx.Response(200, request=httpx.Request("POST", "https://example.org"),
                               json={"choices": [{"message": {"content": json.dumps(claims)}}]})
        with patch.dict(os.environ, OPENROUTER_API_KEY="fixture"), patch(
            "httpx.AsyncClient.post", return_value=reply
        ):
            result = self.analyse("Hi Mum, new number. Send £200 today.", [{"name": "Jack", "role": "son"}])
            self.assertEqual(result["tactics"], ["urgency", "new contact number"])
            self.assertEqual(result["risk_score"], 70)
            self.assertEqual(result["matched_contact"]["name"], "Jack")
            # A provider-only tactic must survive even when local rules see none.
            result = self.analyse("Can you help?")
            self.assertEqual(result["tactics"], ["urgency", "new contact number"])

    def test_family_role_ambiguity(self):
        text = "Hi Mum, new number. Please send £200 today."
        contacts = [{"name": "Jack", "role": "son"}]
        self.assertEqual(self.analyse(text, contacts)["matched_contact"], contacts[0])
        contacts.append({"name": "Eve", "role": "daughter"})
        self.assertIsNone(self.analyse(text, contacts)["matched_contact"])

    def test_role_alias_typo_and_ambiguity(self):
        contacts = [{"name": "Ava", "role": "Manager"}]
        for claim in ("boss", "managr"):
            with self.subTest(claim=claim):
                self.assertEqual(self.analyse(f"This is your {claim}.", contacts)["matched_contact"], contacts[0])
        contacts.append({"name": "Kim", "role": "Supervisor"})
        self.assertIsNone(self.analyse("This is your boss.", contacts)["matched_contact"])

    def test_board_domain_matches_link_with_path(self):
        with Session(self.engine) as db:
            db.add(main.BoardReport(campaign="Parcel", indicator="TRACK.EXAMPLE.ORG"))
            db.commit()
        result = self.analyse("See https://track.example.org/package/42")
        self.assertEqual([r["campaign"] for r in result["board_matches"]], ["Parcel"])
        self.assertGreaterEqual(result["risk_score"], 50)
        self.assertEqual(self.client.get("/board").json()["campaigns"], [{"name": "Parcel", "reports": 1}])
        search = self.client.get("/board/search", params={"q": "track.example.org"}).json()
        self.assertEqual(search["matches"], result["board_matches"])

    def test_board_matches_phone_formatting_in_both_directions(self):
        cases = [
            ("07700 900123", "07700900123"),
            ("07700900124", "(07700) 900-124"),
            ("+44 7700 900125", "+44\u202f7700-900125"),
        ]
        with Session(self.engine) as db:
            db.add_all([main.BoardReport(campaign="Phone", indicator=stored) for stored, _ in cases])
            db.commit()
        for stored, incoming in cases:
            with self.subTest(incoming=incoming):
                report = self.analyse(f"Call {incoming}.")
                found = self.client.get("/board/search", params={"q": incoming}).json()
                for matches in (report["board_matches"], found["matches"]):
                    self.assertEqual([row["indicator"] for row in matches], [stored])
                self.assertGreaterEqual(report["risk_score"], 50)
        self.assertEqual(self.analyse("Call 07700 900129.")["board_matches"], [])

    def test_start_retry_and_dossier(self):
        headers = {"Idempotency-Key": str(uuid4())}
        body = {"analysis_id": "fixture", "transcript": "Hi Mum", "mode": "email",
                "scammer_email": "teammate@example.org"}
        response = self.client.post("/ops", headers=headers, json=body)
        self.assertEqual(response.status_code, 200)
        op_id = response.json()["op_id"]
        self.assertEqual(self.client.post("/ops", headers=headers, json=body).json(), response.json())

        conflict = self.client.post("/ops", headers=headers, json={**body, "transcript": "Different"})
        self.assertEqual(conflict.status_code, 409)
        op = self.client.get(f"/ops/{op_id}").json()
        self.assertEqual(op["messages"][0]["text"], body["transcript"])
        self.assertEqual(op["status"], "active")
        dossier_id = self.client.post(f"/ops/{op_id}/end").json()["dossier_id"]
        self.assertEqual(self.client.get(f"/dossier/{dossier_id}").json()["op_id"], op_id)
        self.assertEqual(self.client.get(f"/ops/{op_id}").json()["status"], "ended")
        self.assertEqual(self.client.post("/ops", headers=headers, json=body).json(), response.json())

    def test_email_and_lookalike_host(self):
        result = self.analyse("From jane.smith@example.org. Visit https://hsbc.com.example.org.")
        self.assertEqual(result["urls"], ["https://hsbc.com.example.org"])
        self.assertIn("jane.smith@example.org", result["indicators"])
        self.assertGreaterEqual(result["risk_score"], 50)
        self.assertLess(self.analyse("Visit https://online.hsbc.co.uk")["risk_score"], 50)
        self.assertGreaterEqual(self.analyse("Visit https://royalma1l.example.org")["risk_score"], 50)
