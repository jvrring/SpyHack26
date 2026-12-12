# ✅ Tasks: 16:30 reconcile

Roles as originally defined in DEVPLAN:

| Person | Role | Works in |
|---|---|---|
| **Jarad** | P1 · Q (Crypto & Native) | `mobile/src/lib/` crypto + pairing. The native track is cut, so per DEVPLAN he **helps P4** with the screens that use his library. |
| **Charles** | P2 · Station Chief (Backend & Analysis) | `backend/` (everything except `handler/`), deployment, final README |
| **Zhang** | P3 · Handler (Double Agent & Intel) | `backend/app/handler/`, demo data, playing the scammer |
| **Ghiles** | P4 · Cover Story (App UI & Pitch) | `mobile/` screens, `api.ts`, slides, video |

**Most of the remaining work is in `mobile/`, and it's Ghiles's.** The backend is done. Charles and Zhang only have setup and demo-prep jobs left.

| Time | What |
|---|---|
| **16:40** | Charles posts the ngrok URL. Jarad pushes packages + the `checkMessage()` fix. |
| **17:00** | Demo path works on a phone (Ghiles's priority A list) |
| **17:15** | **FEATURE FREEZE.** Record the video. |
| **17:45** | **SUBMIT** |

---

## 🎨 Ghiles (P4): the mobile app

It's too much for one person by 17:15, so work **strictly in priority order**. Priority A is the demo. Anything in B or C that isn't done by 17:15 gets cut.

### Priority A: the demo path (16:35–17:05)

- [ ] **A1. `src/lib/api.ts`: replace the mocks with real fetches** (shapes are in the appendix below)
  - `const API = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')`
  - A small `request(path, init, timeoutMs)` helper with an `AbortController`. Use **30s** for `/ops` calls, because the LLM is slow.
  - Delete the mock `analyse()`, since Check uses Jarad's `checkMessage()`
  - Add: `startOp`, `getOp` (with the mapping below), `copilotReply`, `endOp`, `getDossier`, `getBoard`, `searchBoard`
  - In `types.ts`: widen `Intel['kind']` and `Bait['kind']` to `string`, and add a `Dossier` type
- [ ] **A2. Check screen** (once Jarad's `checkMessage()` fix lands)
  - Delete the local `checkMessage()` and the `tradecraft.mock` + `analyse` imports
  - Use `checkMessage(text, contacts)` from `@/lib/tradecraft` with the **vault contacts from the store** (Jarad's J3), through this adapter:
    ```ts
    const r = await checkMessage(text, contacts);
    const base = { id: `v${Date.now()}`, text, checkedAt: new Date().toISOString() };
    if (r.status === 'VERIFIED') return { ...base, kind: 'verified', signer: r.signer };
    if (r.status === 'UNCHECKED') return { ...base, kind: 'clear', analysis: {
      claimed_identity: null, matched_contact: null, request_type: 'unknown', tactics: [], urls: [],
      indicators: [], board_matches: [], risk_score: 0, explanation: "Couldn't reach the Station. Unverified." } };
    const a = r.analysis;
    return { ...base, kind: r.status.toLowerCase() as VerdictKind, analysis: {
      claimed_identity: a.claimed_identity ?? null,
      matched_contact: a.matched_contact ?? null,
      request_type: a.request_type ?? 'unknown',
      tactics: a.tactics ?? [], urls: a.urls ?? [], indicators: (a.indicators ?? []).map(String),
      board_matches: (a.board_matches ?? []).map((m: any) => `${m.campaign}: ${m.indicator}`),
      risk_score: a.risk_score, explanation: a.explanation } };
    ```
  - `checkMessage()` **throws** if the network fails, so catch it and show an error with a **Retry** button
- [ ] **A3. Turn them**
  - Default to **copilot**. Show an Email option (+ an email field) only if Zhang confirms email works.
  - `startOp({ mode, transcript: verdict.text, scammer_email, claimed_identity: verdict.analysis?.claimed_identity })`
  - Save `op_id` in the store as `currentOpId` → `router.navigate('/ops')`
  - If `email_error` comes back, show it and offer **Switch to copilot**
- [ ] **A4. Ops screen**
  - Poll `getOp(currentOpId)` every 2s instead of `'current'`. Keep the empty state if there's no operation.
  - **Copilot box:** a text input "Paste their reply" → `copilotReply(id, text)` → show `suggested_reply` + a **Copy** button (`expo-clipboard`)
  - **End operation** button → `endOp(id)` → `router.push('/dossier/' + dossier_id)`
  - Remove the hardcoded codename, or use the one from the mapping

### Priority B: finishes the story (17:05–17:15)

- [ ] **B1. Case file: new `src/app/dossier/[id].tsx`** (register it in `_layout.tsx` as a modal, like `pair`)
  - `getDossier(id)` → `summary`, `wanted[]`, `tactics[]`, `time_wasted_seconds`, `canary_hits`
  - Intel list: `display` + a grade `Stamp` (`reliability + credibility`) + `grade_label`. Tactic rows have an empty grade, so skip the stamp for those.
  - **Report to NCSC** buttons: `Linking.openURL('mailto:report@phishing.gov.uk')` and `Linking.openURL('sms:7726')`
  - Leave the timeline out if you're short on time. If you include it, render it as **plain text only** (it's the scammer's words).
- [ ] **B2. War Room on the real board**
  - `getBoard()` → campaigns: `name`, `reports`, `indicator_count` (instead of linked accounts), `last_seen` (can be `null`)
  - Live feed from `recent[]`: title = `indicator`, subtitle = `` `${campaign} · ${timeAgo(reported_at)}` ``
  - Remove the trend arrows. Counters: use `totals.campaigns` and `totals.reports`, or remove them.

### Priority C: only if everything above works

- [ ] **C1.** War Room search → `searchBoard(q)` on submit, listing `matches[]` as `campaign · indicator`
- [ ] **C2.** Bona fides responder side: a "Someone's challenging me" toggle that shows the counter-sign
- [ ] **C3.** UI_REVIEW cuts (labels, extra stamps, flavour text)

### Pitch (Ghiles owns the slides, per QUESTIONS.md)
- [ ] **17:15:** record the video with Jarad (both phones, 2–3 min)
- [ ] **17:15–17:35:** 5 slides: problem → insight → demo → tracks → roadmap

---

## 🔐 Jarad (P1): your library, wired into the app

Native track is **cut**. Per DEVPLAN ("drop this track and help P4"), these are the pieces of the app that are your library's job.

- [ ] **J1. Packages (by 16:35, before anything else in `mobile/`)**
  - `cd mobile && npx expo install @noble/curves @noble/hashes expo-crypto expo-secure-store react-native-qrcode-svg react-native-svg`
  - Commit `package.json` + `package-lock.json`. **Tell Ghiles to pull.**
- [ ] **J2. Fix `checkMessage()` in `src/lib/tradecraft.ts` (by 16:40)**
  - The backend sends `matched_contact` as `{name, role}`. Normalise it to the name **before** validating:
    `const matched = typeof analysis.matched_contact === 'object' ? analysis.matched_contact?.name ?? null : analysis.matched_contact;`
  - Timeout: 10000 → **20000**
  - Update the test for the object shape, then run `npx tsx --test tests/*.ts`
- [ ] **J3. Contacts from the vault (`src/lib/store.tsx`)**
  - Load `listContacts()` on start. Delete `mockContacts` / `mockVerdicts`.
  - Store contacts **with** `secret` (Check, Sign and Bona fides need it), plus a `reloadContacts()`
  - UI fields: `id = name + '|' + role`. Remove `pairedAt` from the Station row, or set it to now.
- [ ] **J4. Sign + Bona fides on the real library**
  - `sign.tsx`: `sign(text, contact.secret)` from `@/lib/tradecraft`
  - `bonafides.tsx`: `bonafides(contact.secret)`
- [ ] **J5. Pair screen (QR pairing is your item in DEVPLAN)**
  - **My code:** your own name + role → `createPairingPayload(name, role)` → show as a QR code **and** a **Copy code** button
  - **Their code:** paste box → `completePairing(text)` → `reloadContacts()` → `router.back()`
  - No camera, no sound
- [ ] **J6. Phone test (by 17:00)**
  - Two phones pair → sign → paste into iMessage **and** WhatsApp → copy back → Check → ✅
  - If the invisible ink is stripped, change the default mode to `'code'` and tell the team

---

## 🔧 Charles (P2): environment + docs

- [ ] **C1. One `backend/.env` (by 16:35)**
  ```
  DATABASE_URL=sqlite:///./tradecraft.sqlite3
  LLM_BASE_URL=http://<lm-studio-machine>:1234/v1
  LLM_MODEL=LiquidAI/LFM3-1.7B
  LLM_TIMEOUT_S=8
  LLM_MAX_TOKENS=300
  LLM_EXTRA_BODY={"chat_template_kwargs":{"enable_thinking":false}}
  PUBLIC_URL=https://<ngrok-url>
  DECOY_EMAIL=            # only if Zhang says email is on
  DECOY_APP_PASSWORD=
  DEMO_EMAIL_TO=
  ```
  - Check the LLM: `cd backend && python -m app.handler.llm`. If LM Studio rejects `LLM_EXTRA_BODY`, delete that line.
- [ ] **C2. Seed + run + expose (by 16:40)**
  - `cd backend && python -m app.handler.board --reset`
  - `uvicorn app.main:app --host 0.0.0.0 --port 8000`, then `ngrok http 8000`
  - Post the **HTTPS** URL. Ghiles and Jarad put it in `mobile/.env.local` as `EXPO_PUBLIC_API_URL`.
  - If ngrok restarts: update `PUBLIC_URL`, restart uvicorn, and tell the team
- [ ] **C3. Merge the env templates:** move the `LLM_*`, `PUBLIC_URL`, `OP_MAX_TURNS` and `EMAIL_POLL_S` lines from `handler/env.example` into `backend/.env.example`, and delete the `OPENROUTER_*` lines
- [ ] **C4. Keep the backend alive during the demo.** Watch the uvicorn logs while Ghiles and Jarad test, and fix any 4xx/5xx they hit.
- [ ] **C5. Docs (17:15–17:35)**
  - README: remove OpenRouter, change `cd app` to `cd mobile`, add the seed command, add names to the Team section
  - RUNNING.md: the backend section is real now, so update it

---

## 🕵️ Zhang (P3): double agent demo

- [ ] **Z1. Email or copilot? Decide by 16:40** and post it in Discord
  - Email only if Gmail works **now**: give Charles the 3 variables and do one round trip
  - Otherwise the demo uses **copilot**
- [ ] **Z2. Check the canary link** in `GET /ops/{id}` bait uses the ngrok URL (needs Charles's `PUBLIC_URL`), not `localhost`
- [ ] **Z3. Demo script data (by 17:00)**
  - The scam message (matches the seeded board):
    `Hi Mum, I've lost my phone so this is my new number. Can you send £200 to account number 63032239 today?`
  - 2–3 scammer replies for you to play, one asking the victim to click the link so the canary fires
  - Post them in Discord so Ghiles and Jarad can test with the same text
- [ ] **Z4. Re-seed before the video** (`python -m app.handler.board --reset`, with Charles) so the board is clean
- [ ] **Z5. Nice to have:** fix your standalone scripts (they crash on `board.py`'s `..analysis` import; run them as `python -m app.handler.<name>` from `backend/`)

---

## 🎬 17:00 checklist (on real phones)

- [ ] Two phones pair (QR or pasted code)
- [ ] Sign → paste into iMessage → copy back → **✅ VERIFIED**
- [ ] Zhang's "Hi Mum" message → **❌ IMPOSTOR**, and "Why?" shows the board match
- [ ] **Turn them** → the operation opens with the agent's first reply
- [ ] Scammer reply → copilot suggestion
- [ ] Scammer clicks the canary link → bait shows **Triggered**
- [ ] **End operation** → case file with grades
- [ ] War Room shows the "Hi Mum" campaign

## ✂️ If behind, cut in this order
1. Priority C
2. Email mode → copilot only
3. QR code → copy/paste code only
4. War Room → keep the mock screen and show the real board via the backend's `/docs` page in the video
5. Case file → show `/dossier/{id}` in `/docs` in the video

---

## 📎 Appendix: backend shapes for `api.ts` (checked against the running backend at 16:23)

**`POST /ops`** body `{ mode: 'copilot'|'email', transcript, scammer_email?, claimed_identity? }`
→ `{ op_id, status, mode, first_reply, used_fallback, email_sent, email_error }`

**`GET /ops/{id}`** → `{ op_id, status, mode, turns, started_at, dossier_id, canary_hits, messages[], bait[], intel[] }`
```ts
const toOperation = (o: any): Operation => ({
  id: o.op_id, status: o.status === 'active' ? 'active' : 'ended', mode: o.mode,
  started_at: o.started_at, codename: '',
  messages: o.messages.map((m: any, i: number) => ({
    id: String(i), from: m.role === 'agent' ? 'agent' : 'scammer', body: m.text, at: m.ts })),
  intel: o.intel.map((x: any) => ({
    id: String(x.id), kind: x.kind, value: x.display, grade: `${x.reliability}${x.credibility}`, at: x.first_seen })),
  bait: o.bait.map((b: any, i: number) => ({
    id: String(i), kind: b.kind, label: b.label, value: b.value,
    triggered: b.kind === 'canary' && o.canary_hits > 0 })),
});
```

**`POST /ops/{id}/copilot`** body `{ incoming }` → `{ suggested_reply, intel[], stop, stop_reason, used_fallback }`
(409 if the operation has ended or isn't in copilot mode)

**`POST /ops/{id}/end`** → `{ dossier_id, board }`

**`GET /dossier/{id}`** → `{ dossier_id, op_id, claimed_identity, mode, turns, time_wasted_seconds, summary, wanted[], tactics[], canary_hits, started_at, ended_at, intel[{ kind, display, count, source, reliability, credibility, grade_label, board_reports }], timeline[{ ts, role, text }] }`

**`GET /board`** → `{ campaigns[{ id, name, reports, report_count, indicator_count, top_indicators[], last_seen|null, live }], recent[{ id, campaign, indicator, reported_at }], totals{ campaigns, reports, indicators } }`

**`GET /board/search?q=`** → `{ matches[{ campaign, indicator, report_count, … }] }`

**`POST /analyse`** is called by Jarad's `checkMessage()`, not `api.ts`. `board_matches[]` = `{ id, campaign, indicator, reported_at }`.
