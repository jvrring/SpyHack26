import json
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlmodel import Session, create_engine

from app import main
from app.handler import email_ops
from app.handler.board import seed_board
from app.handler.models import Campaign


class AnalysisTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        engine = create_engine(f"sqlite:///{tmp.name}/board.sqlite3",
                               connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        self.enterContext(patch.object(main, "engine", engine))
        self.chat = self.enterContext(patch('app.analysis.chat', return_value=None))
        self.enterContext(patch('app.handler.persona.chat', return_value=None))
        self.enterContext(patch('app.handler.email_ops.configured', return_value=False))
        self.client = self.enterContext(TestClient(main.app))
        self.engine = engine

    def analyse(self, text, contacts=None):
        response = self.client.post("/analyse", json={"text": text, "contacts": contacts or []})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_provider_timeout_still_flags_password_request(self):
        with patch('app.analysis.chat', side_effect=TimeoutError('fixture')):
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
        with patch('app.analysis.chat', return_value=json.dumps(claims)):
            result = self.analyse("Hi Mum, new number. Send £200 today.", [{"name": "Jack", "role": "son"}])
            self.assertEqual(result["tactics"], ["urgency", "new contact number"])
            self.assertEqual(result["risk_score"], 70)
            self.assertEqual(result["matched_contact"]["name"], "Jack")
            # A provider-only tactic must survive even when local rules see none.
            result = self.analyse("Can you help?")
            self.assertEqual(result["tactics"], ["urgency", "new contact number"])

    def test_seeded_new_number_message_matches_child_and_campaign(self):
        with Session(self.engine) as db:
            seed_board(db)
        text = ("Hi Mum, I've lost my phone so this is my new number. "
                "Can you send £200 to account number 63032239 today?")
        contact = {"name": "Jack", "role": "Son"}
        result = self.analyse(text, [contact])
        self.assertEqual(result["matched_contact"], contact)
        self.assertEqual(result["claimed_identity"], "child")
        self.assertIn("'Hi Mum' new-number scam", [m["campaign"] for m in result["board_matches"]])

    def test_model_echo_of_tactic_list_keeps_local_evidence(self):
        self.chat.return_value = ("claimed_identity: Moon Museum\nrequest_type: credentials\n"
                                  "tactics: urgency, fear, new contact number, authority, secrecy, reward")
        result = self.analyse("Send your password immediately.")
        self.assertEqual(result["claimed_identity"], "Moon Museum")
        self.assertEqual(result["tactics"], ["urgency"])

    def test_family_role_ambiguity(self):
        text = "Hi Mum, new number. Please send £200 today."
        contacts = [{"name": "Jack", "role": "son"}]
        self.assertEqual(self.analyse(text, contacts)["matched_contact"], contacts[0])
        contacts.append({"name": "Eve", "role": "daughter"})
        self.assertIsNone(self.analyse(text, contacts)["matched_contact"])

    def test_this_is_my_new_number_is_family_impersonation(self):
        text = ("Hi Mum, I've lost my phone so this is my new number. "
                "Can you send £200 to account number 63032239 today?")
        contacts = [{"name": "Sam", "role": "Son"}]
        result = self.analyse(text, contacts)
        self.assertEqual(result["claimed_identity"], "child")
        self.assertEqual(result["matched_contact"], contacts[0])
        # A real name after "this is" still counts as the claim.
        self.assertEqual(self.analyse("Hi, this is Sam, send £50 now", contacts)["claimed_identity"], "Sam")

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

    def test_handler_end_to_end(self):
        body = {'mode': 'copilot', 'transcript': 'Hi Mum, new number. Account number 63032239.'}
        started = self.client.post('/ops', json=body).json()
        path = '/ops/' + started['op_id']
        self.assertTrue(started['used_fallback'])
        op = self.client.get(path).json()
        self.assertTrue(any(i['kind'] == 'account' for i in op['intel']))
        self.assertTrue(self.client.post(path + '/copilot', json={'incoming': 'Can you help?'}).json()['suggested_reply'])
        cid = next(b['value'] for b in op['bait'] if b['kind'] == 'canary').rsplit('/', 1)[1]
        self.assertEqual(self.client.get('/c/' + cid).status_code, 200)
        dossier_id = self.client.post(path + '/end').json()['dossier_id']
        self.assertEqual(self.client.post(path + '/end').json()['dossier_id'], dossier_id)
        dossier = self.client.get('/dossier/' + dossier_id).json()
        self.assertEqual(dossier['canary_hits'], 1)
        self.assertTrue(dossier['intel'])
        self.assertEqual(self.client.get('/board').json()['campaigns'][0]['reports'], 1)
        hit = self.client.get('/board/search', params={'q': '63032239'}).json()['matches'][0]
        self.assertEqual(hit['id'], self.analyse(body['transcript'])['board_matches'][0]['id'])

    def test_email_loop_starts_and_stops_with_lifespan(self):
        with patch.object(main, 'start_email_loop', return_value=True) as start, patch.object(main, 'stop_email_loop') as stop:
            with TestClient(main.app):
                start.assert_called_once_with(self.engine)
            stop.assert_called_once_with()

    def test_email_demo_recipient_only(self):
        headers = {"Idempotency-Key": str(uuid4())}
        body = {"mode": "email", "transcript": "Hi Mum, new number.", "scammer_email": "other@example.org"}
        with patch.object(email_ops, 'configured', return_value=True), \
                patch.object(email_ops, 'DEMO_EMAIL_TO', 'teammate@example.org'), \
                patch.object(email_ops, 'send_email', return_value='<message@example.org>') as send:
            rejected = self.client.post('/ops', headers=headers, json=body)
            self.assertEqual(rejected.status_code, 422)
            good = {**body, 'scammer_email': 'teammate@example.org'}
            first = self.client.post('/ops', headers=headers, json=good)
            self.assertEqual(first.status_code, 200)
            again = self.client.post('/ops', headers=headers, json=good)
            self.assertEqual(again.json(), first.json())
            send.assert_called_once()

    def test_board_keeps_distinct_campaigns_with_same_name(self):
        with Session(self.engine) as db:
            db.add_all([Campaign(name="New", report_count=n) for n in (1, 2)])
            db.commit()
        board = self.client.get("/board").json()
        self.assertEqual([c["reports"] for c in board["campaigns"]], [2, 1])
        self.assertEqual(board["totals"]["reports"], 3)
