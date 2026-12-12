# 🕵️ TRADECRAFT

> **Don't judge it. Verify it.**
> Phishing is impersonation. Cold War spies beat impersonation with recognition signals. Tradecraft brings them back, and anyone who can't give the counter-sign becomes our informant.

Built at **SpyHack 2026**: *A Blast From The Past [The Cold War]*
📱 iOS & Android · React Native (Expo)

---

## 🎯 The problem

Phishing works because we decide who to trust **by how things look and sound**. Generative AI has broken that: cloned voices, perfect emails and convincing "Hi Mum, new number" texts are now cheap to produce at scale. People can no longer judge trust by eye or ear.

The NCSC's research problem book (**CC4: "How do we make phishing a thing of the past?"**) argues that users can't reliably spot phishing, so the burden should move to computers. It asks what equivalent approaches to FIDO2-style authentication could protect against *other* kinds of phishing, such as payment and financial-detail theft, and how to handle AI-generated phishing and deepfakes.

## 💡 The idea

Cold War agents didn't decide who to trust by appearance. They used **recognition signals**, a challenge and response only the real contact knew. And when they caught an impostor, they **turned them** into a source.

Tradecraft does both:

1. **Proves who's real.** Your trusted contacts sign their messages with an invisible cryptographic signature. Share any suspicious message to Tradecraft and get a verdict in seconds. *"Claims to be your son. No valid signature. Impostor."*
2. **Turns impostors into intelligence.** An AI double agent strings the scammer along, deploys canary tokens and extracts their details. That intel goes to a shared Threat Board, so one person's scam attempt protects everyone.

---

## ✨ Features

### 🤝 Brush pass: pairing contacts
- Pair in person: each phone generates an **X25519 key pair**. The phones swap public keys and derive a shared secret (ECDH).
- **QR pairing:** scan each other's screens, and it's done in seconds.
- **Sound pairing (stretch goal):** the same handshake transmitted over **near-ultrasonic audio**. Hold the phones together and they chirp.
- Secrets are stored in the device's secure storage (Keychain / Keystore) and **never leave the phone**.

### ✒️ Invisible ink: signed messages
- Write a message in Tradecraft → **Sign & copy** → paste into iMessage, WhatsApp, SMS or email.
- The signature (a truncated HMAC over the normalised text + timestamp) is hidden inside the message using **zero-width Unicode characters**. It's invisible to the reader, but Tradecraft can read it.
- **Fallback:** if a channel strips zero-width characters, a visible short code is appended instead: `— ✓TC 4KQ9-X7MP-2H`
- Text is normalised before signing and checking (whitespace, smart quotes) so copying doesn't break valid signatures.
- Timestamped to stop someone resending an old genuine message (replay attacks).

### 📨 Intercept: checking a message
- **Paste to check** in the app (iOS + Android).
- **Share sheet:** long-press a message in iMessage, WhatsApp or SMS → Share → Tradecraft.
- **Automatic checks on Android:** with notification access, incoming messages are checked as they arrive, and impostors trigger an alert.

### 🧠 Assessment: the verdict engine
Three layers, in order:
1. **Signature check (on the device):** hidden or visible code found and valid for a paired contact → ✅ **VERIFIED** *("Signed by Jack. Message unaltered.")*
2. **Impersonation check:** an LLM works out who the message claims to be from and what it wants. It claims to be a paired contact but has no valid signature → ❌ **IMPOSTOR**
3. **Risk analysis** (unknown senders): manipulation tactics (urgency, authority, fear), link and lookalike-domain checks, and a lookup against known numbers, URLs and accounts on the Threat Board → ⚠️ **SUSPICIOUS** with a risk score
- Every verdict comes with a **"Why?"** section showing the evidence.
- Only the message text and contact *names or roles* are sent to the server for analysis, **never secrets**.

### 🗝️ Bona fides: challenge phrases for calls
- On a suspicious call, choose who the caller claims to be → the app shows a **challenge phrase** (*"The swans fly south in winter."*).
- The real contact's app shows the **counter-sign** (*"Only the black ones."*).
- Phrases are derived on the device from the shared secret and the current hour, so they rotate automatically.
- Defeats cloned voices: a deepfake has nothing to say back.

### 🕵️ Operation: the AI double agent
- One tap after an ❌ or ⚠️ verdict: **Turn them**.
- **Email mode:** the agent emails the scammer from a decoy address as a believable, slightly gullible victim.
- **Copilot mode** (messaging apps): the agent writes replies and you copy and send them.
- Deploys **canary tokens**: unique tracking links and fake card or bank details that log when the scammer uses them.
- **Live operation view:** the conversation, bait deployed, intel captured and time wasted.
- **Safety rules:** only engages with people who contacted the user first, never attacks anything, and never uses real personal data.

### 📁 Case file: dossiers
- An automatically generated report on each impostor: who they pretended to be, what they wanted, what they gave away.
- Each piece of intel graded with the **Admiralty code** (source reliability A–F × credibility 1–6).
- Share to the Threat Board (anonymised). One-tap links to report to NCSC's `report@phishing.gov.uk` or 7726.

### 🗺️ War Room: Threat Board
- A live feed of campaigns across all users (*"'Hi Mum' campaign: 312 reports, 6 linked mule accounts"*).
- Similar scams grouped together by script, infrastructure and indicators.
- Search: *"Is this number, URL or email a known impostor?"*
- Shared intel feeds straight back into the verdict engine, closing the intelligence cycle.

---

## 🏆 Challenge mapping

| Track | How Tradecraft answers it |
|---|---|
| **Main: NCSC problem book, CC4 (phishing)** | Moves the work of spotting phishing from users to cryptography. Brings FIDO-style verification to people and requests, not just logins. Works on the channels scammers actually use. |
| **No Time To Lie** | A definite yes or no for claimed identities that holds up against deepfakes, plus an explained risk score for unknown senders. |
| **Intelligence Evolved** | The full intelligence cycle. **Direction:** a failed check sets the target. **Collection:** shared messages, plus the double agent and canary tokens. **Processing:** pulling out indicators. **Analysis:** grouping campaigns, Admiralty grades. **Dissemination:** the Threat Board and reports. **Feedback:** the board improves future verdicts. |

---

## 🏗️ Architecture

```
 iMessage / WhatsApp / SMS / Email
        │ share · paste · (Android) notification listener
        ▼
 ┌─────────────────────────────────┐
 │ Tradecraft app (Expo / RN)      │
 │ - Keys + secrets (SecureStore)  │
 │ - Sign / verify (on device)     │
 │ - Bona fides (on device)        │
 │ - Pairing (QR · sound stretch)  │
 │ - Verdict · Ops · Dossier ·     │
 │   War Room screens              │
 └──────────────┬──────────────────┘
                │ text + contact names only (no secrets)
                ▼
 ┌─────────────────────────────────┐
 │ FastAPI backend                 │
 │ - /analyse (LLM claim + tactics)│──► LLM API
 │ - Double agent (email loop)     │──► Decoy Gmail (IMAP/SMTP)
 │ - Canary endpoints              │
 │ - Threat Board · SQLite         │
 └─────────────────────────────────┘
```

**Tech stack:**
- **App:** Expo (React Native, TypeScript) · Expo Router · `@noble/hashes` + `@noble/curves` (crypto) · `expo-secure-store` · `expo-clipboard` · `expo-camera` (QR) · `expo-share-intent` + an Android notification-listener module (development build)
- **Backend:** Python 3.11 · FastAPI · SQLModel/SQLite · LLM API · IMAP/SMTP

## 🚀 Getting started

```bash
# backend
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp -n .env.example .env       # optional OPENROUTER_API_KEY for model-assisted analysis
uvicorn app.main:app --host 0.0.0.0 --reload
ngrok http 8000               # expose to phones

# app (core: Expo Go on iOS + Android)
cd app
npm install
EXPO_PUBLIC_API_URL=https://<ngrok-url> npx expo start   # scan QR with Expo Go

# app (native features: share sheet, Android auto-check)
npx expo run:android          # development build, needs Android Studio
```

Open [the local API docs](http://127.0.0.1:8000/docs) to try `POST /analyse`. For a phone on the same Wi-Fi, set `EXPO_PUBLIC_API_URL` to `http://<computer-LAN-IP>:8000`. The backend matches contacts and checks the board locally. When configured, OpenRouter receives the message text for classification. An empty key, provider error or timeout activates the rules-based classifier.

![Tradecraft API routes in the interactive documentation](docs/images/backend-api.png)

For **Turn them**, call `POST /ops` with the transcript, mode, analysis ID and optional sender email. Use the returned `op_id` to load `GET /ops/{id}`. The app can generate a UUID v4 for each start action and reuse it in the optional `Idempotency-Key` header when retrying. A retry returns the original operation. Reusing the key with a changed request returns HTTP 409. The source of the analysis ID is an [open contract question](question.md).

The backend currently persists the operation and opening transcript. Copilot replies and dossier summaries are placeholders for the Handler integration. The board and verdict engine both read `BoardReport` rows from the same SQLite database.

From `backend/` with the virtual environment active, run `python -m unittest discover -s tests` to check verdicts, board search and the operation lifecycle against a temporary database.

## 🔐 Security notes (honest limitations)

- Pairing secrets live only in each device's secure storage. Signing, checking and bona fides all happen on the device.
- Ink carries a 32-bit UTC minute and a 64-bit HMAC tag. The 10-character Base32 fallback fits only 50 bits: 12 minute bits and a weaker 38-bit tag. Verification reconstructs the nearest minute modulo 4096 and authenticates the full minute. Both formats accept ±24 hours, so a genuine message can be replayed within that window. Verify sensitive requests separately.
- Manual Check sends unverified text and contact names/roles to `/analyse` when configured. Valid messages and Android notification checks stay local. Notification checks only flag simple English identity claims, not every impersonation.
- Group chats need public-key signatures (longer codes). Not covered in this version.
- **iOS** doesn't let any app read iMessage or SMS, so iOS users share or paste messages. **Android** can check automatically via notification access.
- The double agent only engages with inbound scammers and never takes offensive action.

## 🗺️ Roadmap
- iOS keyboard extension: sign as you type, in any app
- iOS share extension (development build)
- Sound pairing on both platforms
- Organisation signing: banks and employers sign outgoing messages so customers can verify them without pairing
- On-device LLM analysis

## 👥 Team
- **P1:** Crypto & Native
- **P2:** Backend & Analysis
- **P3:** Double Agent & Intel
- **P4:** App UI & Pitch
