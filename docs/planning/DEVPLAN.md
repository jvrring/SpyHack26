# 🕵️ TRADECRAFT: development plan

**Team:** 4 · **Now:** 12:30 · **Submission deadline: 18:00** · **Target to submit: 17:45**
**Stack:** Expo (React Native, TypeScript) app + FastAPI backend
**Rule:** a working end-to-end demo beats lots of half-finished features.

---

## 👥 Roles

| Person | Codename | Owns |
|---|---|---|
| **Jarad** | **Q** (Crypto & Native) | TypeScript crypto library (ink, codes, verify, bona fides), QR pairing, then the native Android track (share intent, auto-check, sound pairing stretch) |
| **Charles** | **Station Chief** (Backend & Analysis) | FastAPI, database, `/analyse` LLM verdicts, URL checks, board endpoints, deployment |
| **Zhang** | **Handler** (Double Agent & Intel) | AI persona, email operation loop, copilot, canary tokens, intel extraction, dossiers, board data + seeding |
| **Ghiles** | **Cover Story** (App UI & Pitch) | All Expo screens, Cold War theme, navigation, connecting to the API, demo script, slides, video |

---

## 🗓️ Timeline at a glance

| Time | Phase | Milestone |
|---|---|---|
| 12:30–13:00 | Setup (everyone) | Repo, API contract, keys, **ink test** |
| 13:00–15:00 | Core build | **M1 @ 15:00:** sign in app → paste into iMessage → paste back → ✅ / fake → ❌ |
| 15:00–16:45 | Features + integration | **M2 @ 16:45:** full loop including double agent, dossier and board |
| 16:45–17:15 | Polish + bug fixes | **FEATURE FREEZE @ 17:15** |
| 17:15–17:45 | Video, README, slides | **SUBMIT @ 17:45** (15-min buffer) |

---

## 🧩 12:30–13:00: setup (everyone)

- [ ] Repo: `/app` (Expo, TypeScript, Expo Router), `/backend` (FastAPI), README + DEVPLAN
- [ ] `npx create-expo-app app -t default`. Check **Expo Go runs on at least one iPhone and one Android phone**.
- [ ] `.env`: LLM API key, **decoy Gmail** (app password), ngrok set up
- [ ] Agree the **API contract** below
- [ ] **P1, by 12:50:** test zero-width characters surviving iMessage, WhatsApp, SMS, Gmail. Paste `a​b‌c⁠d`, copy it back, and check the length. **Decide: ink or visible code.**
- [ ] **P1:** check who has Android Studio installed (for the development build later) and whether anyone has a Mac with Xcode

### API contract (backend; it never sees secrets)

```
POST /analyse { text, contacts: [{name, role}] }
   → { claimed_identity, matched_contact?, request_type, tactics[],
       urls[], indicators[], risk_score, board_matches[], explanation }
POST /ops { analysis_id, mode: "email"|"copilot", scammer_email?, transcript }
   → { op_id }
GET  /ops/{id}          → { messages[], bait[], intel[], started_at, status }
POST /ops/{id}/copilot { incoming }  → { suggested_reply }
POST /ops/{id}/end      → { dossier_id }
GET  /dossier/{id}      → Dossier
GET  /board             → { campaigns[], recent[] }
GET  /board/search?q=   → { matches[] }
GET  /c/{canary_id}     → logs hit, returns harmless page
```

### On-device logic (app; P1's `lib/tradecraft.ts`)
```
generateIdentity()                → { publicKey, privateKey }  (X25519)
pairPayload() / completePair(qr)  → Contact { name, role, secret }
sign(text, contactSecret)         → signedText (ink or code)
verify(text, contacts[])          → { signer?: Contact, valid: bool, mode }
bonafides(secret, date)           → { challenge, countersign }
checkMessage(text)                → Verdict   // verify() then /analyse
```

**Verdict logic (in the app):**
1. `verify()` valid → ✅ VERIFIED (no network call needed)
2. else `/analyse` → `matched_contact` set → ❌ IMPOSTOR
3. else `risk_score ≥ 50` → ⚠️ SUSPICIOUS, otherwise CLEAR

---

## ⏱️ 13:00–15:00: core build (in parallel)

### P1: Q
- [ ] `normalise()`: NFKC, smart quotes → plain, collapse whitespace, strip existing ink or codes
- [ ] `sign()`: HMAC-SHA256(secret, `normalised | minute_ts`) truncated to 64 bits (`@noble/hashes`)
- [ ] **Ink:** `ts(32 bits) + tag(64 bits)` → zero-width characters (`U+200B` = 0, `U+200C` = 1, framed by `U+2060`), inserted after the first word
- [ ] **Code fallback:** `— ✓TC XXXX-XXXX-XX` (base32)
- [ ] `verify()`: pull out the signature → try every contact's secret → ±24h window
- [ ] Identity + **QR pairing:** X25519 (`@noble/curves`), QR = `{name, pubkey}`, scanned both ways → ECDH → HKDF → secret stored in `expo-secure-store`
- [ ] `bonafides()`: HMAC(secret, hour) → indexes into two lists of 100 spy phrases
- [ ] Quick tests: round trip; survives copy-paste; one changed character → fails
- **Hand-off by 14:15:** `lib/tradecraft.ts` merged, so P4 can connect Sign, Check and Pair

### P2: Station Chief
- [ ] FastAPI + SQLModel + CORS. **Every endpoint returns mock JSON by 13:20** (so P4 is unblocked)
- [ ] `/analyse`: LLM structured JSON → claimed identity, fuzzy match against the given contact names and roles, request type, tactics
- [ ] URL extraction + **lookalike-domain check** (e.g. `hsbc-secure-login.com`, digit swaps, brand names in subdomains)
- [ ] Board lookup of extracted indicators → `board_matches`
- [ ] Run on `0.0.0.0` + ngrok. Share `EXPO_PUBLIC_API_URL` with the team **by 13:30**
- **M1 support:** `/analyse` returns real results by 14:30

### P3: Handler
- [ ] **Persona prompt:** a believable, slightly gullible victim. Stalls, asks naive questions, coaxes out details. **Safety rules:** no real data, no threats, no offensive actions.
- [ ] **Bait generator:** fake identity, Luhn-valid fake card numbers, fake sort codes, unique **canary links** `/c/{id}`
- [ ] **Email loop:** send from the decoy Gmail → IMAP poll every 10s → LLM writes the next reply → send
- [ ] **Intel extraction:** each scammer message → LLM JSON of indicators (account, sort code, URL, phone, wallet, email, script phrases) → `Intel` rows + Admiralty grade
- [ ] Canary endpoint logs hits as intel
- **Hand-off by 15:00:** an operation runs over email against a teammate playing the scammer

### P4: Cover Story
- [ ] Theme: red and black, monospace font (load with `expo-font`), "CLASSIFIED" stamps, scanline overlay
- [ ] Expo Router tabs: **Station · Check · Sign · Ops · War Room**, plus Pair and Bona fides screens
- [ ] Build against mock data:
  - **Station:** contacts, recent verdicts, quick actions
  - **Check:** paste box → animated verdict card (✅/⚠️/❌) + "Why?" + **Turn them** button
  - **Sign:** pick a contact → type → **Sign & copy**
  - **Pair:** show my QR / scan theirs
  - **Bona fides:** challenge + counter-sign screen
- [ ] Haptics on verdicts (`expo-haptics`)

### ✅ M1 @ 15:00
Two phones paired by QR → sign "Can you pick me up at 6?" → paste into iMessage → copy back → paste into Check → ✅ *Signed by Jack*. A fake "Hi Mum, new number…" → ❌ IMPOSTOR.

---

## ⏱️ 15:00–16:45: features + integration

### P1: native track (Android development build)
- [ ] `npx expo prebuild` + `npx expo run:android` (or an EAS development build). **If the build isn't working by 15:45, drop this track** and help P4 instead.
- [ ] **Share intent** (`expo-share-intent`): Share → Tradecraft → opens Check pre-filled
- [ ] **Android auto-check:** notification-listener module → run `checkMessage()` on incoming SMS/WhatsApp notifications → ❌ triggers a local alert (`expo-notifications`)
- [ ] **Stretch, sound pairing:** send the QR payload as audio (ggwave in a WebView, or a simple FSK tone encoder/decoder). Only attempt it if auto-check is finished.
- [ ] iOS share extension **only if** someone has a Mac + Xcode and time is left

### P2
- [ ] `/board`, `/board/search` wired to the real database
- [ ] `/ops` started from the app's **Turn them** button (passes the transcript and scammer email)
- [ ] Error handling: an LLM timeout → falls back to a rules-based verdict, so the demo never hangs
- [ ] Help P3 with the email loop's reliability

### P3
- [ ] **Copilot mode:** `/ops/{id}/copilot`
- [ ] **Dossier:** LLM summary + intel table + timeline + time wasted + Admiralty grades
- [ ] **Board grouping:** keyword/LLM similarity to cluster campaigns
- [ ] **Seed data:** about 6 campaigns ("Hi Mum", parcel fee, HMRC refund, CEO payment, bank "safe account", crypto romance), about 200 reports, indicators

### P4
- [ ] **Ops** live view: chat timeline, bait deployed, intel cards appearing (poll every 2s), timer
- [ ] **Case file:** classified document style, redaction bars, grade badges, "Report to NCSC" button
- [ ] **War Room:** campaign cards, counters, search, a live feed
- [ ] Switch everything from mock data to the real API + P1's library

### ✅ M2 @ 16:45
Full loop: pair → sign → verify ✅ → fake → ❌ → **Turn them** → live operation over email → canary hit → dossier → board.

---

## ⏱️ 16:45–17:15: polish (FEATURE FREEZE at 17:15)
- Everyone: run the demo script 3× and fix **only** what breaks it
- P4: visual polish, loading states, sound effects (teleprinter clacks, stamp thud)
- P2: confirm the ngrok URL is stable and the phones reach it on the venue Wi-Fi (or a hotspot)
- P3: reset + reseed the database, prepare a fresh operation

## ⏱️ 17:15–17:45: submission
- [ ] **P4 + P1:** record the **demo video** (screen-record both phones, about 2–3 min)
- [ ] **P2:** final README (screenshots, how to run), push to the repo, check it's public or shared
- [ ] **P3:** pitch slides (5 max): problem → insight → demo → tracks → roadmap
- [ ] **17:45: SUBMIT.** Check the submission form's requirements (repo link, video, track selection: **Main + No Time To Lie + Intelligence Evolved**)

---

## 🎬 Demo script (about 3 min)

1. **Hook:** *"In 1999 the NSA banned Furbies, worried toys might be listening. Today the bigger threat is things pretending to be someone they're not."* + NCSC CC4.
2. **Brush pass:** two phones pair (QR, or a chirp if sound works).
3. **Invisible ink:** sign → paste into iMessage, it looks completely normal → share to Tradecraft → ✅ *Signed by Jack.*
4. **The attack:** "Hi Mum, new number, send £200" → ❌ IMPOSTOR + "Why?". *(On Android: it's flagged automatically as it arrives.)*
5. **Turn them:** the double agent emails the "scammer" (a teammate) live → they click a canary link → intel appears.
6. **Case file + War Room:** dossier with Admiralty grades → the campaign appears on the board.
7. **Close:** CC4 + No Time To Lie + Intelligence Evolved. *"Don't judge it. Verify it."*

---

## ⚠️ Risks & fallbacks

| Risk | Fallback | Decide by |
|---|---|---|
| Zero-width characters stripped | Visible short code | 12:50 |
| QR scanning flaky | Paste the pairing code manually | 14:15 |
| Android development build fails | Drop the native track; share and auto-check go in the pitch as roadmap | 15:45 |
| Gmail IMAP/SMTP blocked | Copilot mode only for the double agent | 14:30 |
| LLM slow or rate-limited | Rules-based verdict fallback + cached demo responses | 16:45 |
| Phones can't reach the backend | Phone hotspot + ngrok | 16:45 |
| Live demo fails | The recorded video | 17:30 |

## ✂️ Cut list (drop these first if behind)
1. Sound pairing
2. iOS share extension
3. Board clustering (rely on seed data)
4. Copilot mode
5. Android auto-check (keep share intent if possible)

## 🔄 Check-ins
5-minute stand-ups at **13:30 · 15:00 (M1) · 16:00 · 16:45 (M2) · 17:15 (freeze)**. Anyone blocked for more than 20 minutes says so at once.
