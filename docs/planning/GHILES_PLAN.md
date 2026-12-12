# Ghiles (P4): plan for several Claude Code terminals

Split of the Ghiles tasks in `NEWTASKS.md` so that several terminals can work at the same
time in the same checkout **without touching the same files**.

| Terminal | Tasks | Files it owns (and is the only one allowed to edit) | Start |
|---|---|---|---|
| **T1 · API** | A1 + `currentOpId` in the store | `mobile/src/lib/api.ts`, `mobile/src/lib/types.ts`, `mobile/src/lib/store.tsx` (only the op-id lines), new `mobile/tests/api.live.ts` | now |
| **T2 · Check + Turn** | A2 + A3 | `mobile/src/app/(tabs)/check.tsx`, `mobile/src/components/verdict-card.tsx`, new `mobile/src/lib/verdict.ts`, new `mobile/tests/verdict.test.ts` | now |
| **T3 · Ops** | A4 | `mobile/src/app/(tabs)/ops.tsx` | now |
| **T4 · War Room** | B2 + C1 | `mobile/src/app/(tabs)/warroom.tsx` | now |
| **T5 · Case file** | B1 | new `mobile/src/app/dossier/[id].tsx`, `mobile/src/app/_layout.tsx` | now |
| **T6 · Polish** | C2 + C3 | `bonafides.tsx` + whatever UI_REVIEW names | **only after** the 17:00 phone checklist passes and Jarad's J4 is in |

T1 to T5 can all start at once, because everyone codes against the **API contract** below.
Until T1 finishes, `tsc` will show errors in files that import from `api.ts`. That's expected.
Ignore errors in files you don't own.

Jarad owns `store.tsx` contacts (J3), `sign.tsx`, `bonafides.tsx` (J4), `pair.tsx` (J5) and
`tradecraft.ts`. **No terminal edits those**, apart from T1 adding `currentOpId` to the store.

---

## Shared rules (every terminal reads this)

1. Read `NEWTASKS.md` (your tasks + the appendix) and `mobile/AGENTS.md`. Expo SDK is **58**. Don't trust memory for Expo APIs.
2. Edit **only** the files in your row of the table. If you need something from another file, stop and say so. Don't work around it.
3. Don't install packages and don't commit. Ghiles commits after checking your work.
4. No new HTTP headers in `fetch` calls. The backend's CORS only allows `Content-Type` and `Idempotency-Key`, so anything else breaks the web build.
5. Show the scammer's words (messages, timeline) as plain `<T>` text only. Never render them as links or HTML.
6. When you're done, run from `mobile/`:
   - `npx tsc --noEmit 2>&1 | grep -E '<your files>'`: must be empty
   - `npx expo lint`: no new errors in your files
   - your terminal's tests (below)
   Then report: files changed, test output, and anything Ghiles must check by hand.

### Local backend for testing (Ghiles runs this once, in its own terminal)

It uses a throwaway database, so it never touches Charles's data. With no LLM configured
it uses fallback replies, which is fine for testing the app.

```bash
cd backend
DATABASE_URL=sqlite:///./devtest.sqlite3 .venv/bin/python -m app.handler.board --reset
DATABASE_URL=sqlite:///./devtest.sqlite3 .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8765
```

### One Expo web server for screen checks (Ghiles runs this once)

```bash
cd mobile
EXPO_PUBLIC_API_URL=http://localhost:8765 npx expo start --web --port 8082
```

Note: Jarad's `checkMessage()` **refuses non-HTTPS URLs**, so the Check screen can only reach the backend
via ngrok (Charles's URL in `.env.local`, or `ngrok http 8765`). Ops, Case file and War Room work over plain http.

---

## API contract (T1 implements it; everyone else codes against it)

`mobile/src/lib/types.ts` (additions and changes):

```ts
export type OpMode = 'copilot' | 'email';

// CHANGED: kind and grade widen to string. Operation gets 3 fields.
export type Intel = { id: string; kind: string; value: string; grade: string; at: string };
export type Bait  = { id: string; kind: string; label: string; value: string; triggered: boolean };
export type Operation = {
  id: string; codename: string; status: 'active' | 'ended'; mode: OpMode; started_at: string;
  turns: number; dossier_id: string | null; canary_hits: number;
  messages: OpMessage[]; bait: Bait[]; intel: Intel[];
};

export type StartOpResult = {
  op_id: string; status: string; mode: OpMode; first_reply: string;
  used_fallback: boolean; email_sent: boolean; email_error: string | null;
};
export type CopilotResult = {
  suggested_reply: string; intel: unknown[]; stop: boolean; stop_reason: string | null; used_fallback: boolean;
};
export type EndOpResult = { dossier_id: string; board: unknown };

export type DossierIntel = {
  kind: string; display: string; count: number; source: string;
  reliability: string; credibility: string; grade_label: string; board_reports: number;
};
export type Dossier = {
  dossier_id: string; op_id: string; claimed_identity: string | null; mode: OpMode; turns: number;
  time_wasted_seconds: number; summary: string; wanted: string[]; tactics: string[];
  canary_hits: number; started_at: string; ended_at: string;
  intel: DossierIntel[]; timeline: { ts: string; role: string; text: string }[];
};

export type BoardCampaign = {
  id: number; name: string; reports: number; report_count: number; indicator_count: number;
  top_indicators: { kind: string; value: string; report_count: number }[];
  last_seen: string | null; live: boolean;
};
export type BoardRecent = { id: number; campaign: string; indicator: string; reported_at: string };
export type Board = {
  campaigns: BoardCampaign[]; recent: BoardRecent[];
  totals: { campaigns: number; reports: number; indicators: number };
};
export type BoardMatch = { campaign: string; indicator: string; report_count: number; [k: string]: unknown };
```

The old `Campaign` and `FeedItem` types stay until T4 has stopped using them. Then T4 tells Ghiles, and T1 (or Ghiles) deletes them.

`mobile/src/lib/api.ts` exports:

```ts
export const API: string;                       // (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '')
export class ApiError extends Error { status?: number }
export function startOp(body: { mode: OpMode; transcript: string; scammer_email?: string;
                                claimed_identity?: string | null }): Promise<StartOpResult>;   // 30s
export function getOp(id: string): Promise<Operation>;                                         // 10s, uses toOperation
export function copilotReply(id: string, incoming: string): Promise<CopilotResult>;            // 30s; 409 → ApiError status 409
export function endOp(id: string): Promise<EndOpResult>;                                       // 30s
export function getDossier(id: string): Promise<Dossier>;
export function getBoard(): Promise<Board>;
export function searchBoard(q: string): Promise<{ matches: BoardMatch[] }>;
```

Every function **throws `ApiError`** on network failure, timeout (`AbortController`) or non-2xx.
The message must be readable for a user, e.g. `"Couldn't reach the Station (timeout)"`. Screens catch it and show it.

`mobile/src/lib/store.tsx` gets: `currentOpId: string | null` and `setCurrentOpId(id: string | null)`.

---

## T1 · API (A1)

**Prompt:**

> You are terminal T1 for Ghiles's mobile work. Read `GHILES_PLAN.md` (sections "Shared rules", "API contract" and "T1") and task A1 in `NEWTASKS.md`, including the appendix with the backend shapes and the `toOperation` mapping.
>
> Do this:
> 1. In `mobile/src/lib/types.ts`, apply the API contract types exactly. Keep `Campaign`/`FeedItem` for now. `Contact`, `Analysis`, `Verdict` stay as they are.
> 2. Rewrite `mobile/src/lib/api.ts` to the contract: a `request<T>(path, init, timeoutMs)` helper with `AbortController` that throws `ApiError` (network/timeout/non-2xx, keep the HTTP status). Delete the mock `analyse()` and the `./mock` import. Use the appendix's `toOperation` mapping, plus `turns`, `dossier_id`, `canary_hits`. `codename: ''`. Timeouts: 30s for POST `/ops*`, 10s otherwise. If `API` is empty, throw `ApiError("No Station URL set (EXPO_PUBLIC_API_URL)")`. Don't add custom headers. `searchBoard` must `encodeURIComponent` the query.
> 3. In `mobile/src/lib/store.tsx`, add **only** `currentOpId` + `setCurrentOpId` to the store. Don't touch the contacts or mocks (Jarad's J3 is rewriting those lines; keep your diff small so it merges).
> 4. Write `mobile/tests/api.live.ts` (node:test, run with tsx). It skips everything if `EXPO_PUBLIC_API_URL` is unset. Otherwise it runs: `startOp` with the "Hi Mum" message from NEWTASKS Z3 → `getOp` (assert the mapping: `messages[0].from` is a valid value, `intel`/`bait` are arrays, `status === 'active'`) → `copilotReply(id, "use sort code 20-00-00 and account 63032239")` returns a non-empty `suggested_reply` → `endOp` returns a `dossier_id` → `getDossier` has `summary` and `intel[]` → `copilotReply` on the ended op rejects with `ApiError` status 409 → `getBoard()` has `totals.campaigns > 0` → `searchBoard('63032239')` has ≥1 match. Also a test that a 1ms timeout rejects with `ApiError`.
>
> Test with the local backend from GHILES_PLAN.md running on port 8765:
> `cd mobile && EXPO_PUBLIC_API_URL=http://localhost:8765 npx tsx --test tests/api.live.ts`
> Also run `npx tsx --test tests/pairing.test.ts tests/tradecraft.test.ts` to check nothing else broke, then `npx tsc --noEmit 2>&1 | grep -E 'lib/(api|types|store)'`. That must be empty. Errors in check/ops/warroom are expected, because other terminals are fixing those.
> Report the test output and the final export list.

**How Ghiles checks it:** the live test passes against the local backend. Then `curl -s localhost:8765/board | head -c 200` should show the same data the test saw.

---

## T2 · Check + Turn them (A2 + A3)

**Prompt:**

> You are terminal T2 for Ghiles's mobile work. Read `GHILES_PLAN.md` (sections "Shared rules", "API contract" and "T2") and tasks A2 and A3 in `NEWTASKS.md`. T1 is writing `api.ts`/`types.ts`/`store.tsx` right now. Code against the contract and don't edit those files.
>
> Do this:
> 1. Create `mobile/src/lib/verdict.ts` exporting `toVerdict(r, text): Verdict` (from `@/lib/types`). It's the adapter in NEWTASKS A2 (VERIFIED / UNCHECKED / IMPOSTOR|SUSPICIOUS|CLEAR), where `r` is the return type of `checkMessage` from `@/lib/tradecraft`. For VERIFIED, map Jarad's contact to the app `Contact` shape: `{ id: name+'|'+role, name, role, pairedAt: new Date().toISOString() }`. If the backend sends `matched_contact` as an object `{name, role}`, normalise it to the name here as well (Jarad's J2 does this too, but don't depend on it).
> 2. In `mobile/src/app/(tabs)/check.tsx`: delete the local `checkMessage`, and the `analyse` and `tradecraft.mock` imports. Call `checkMessage(text, contacts)` from `@/lib/tradecraft`, then `toVerdict`. `checkMessage` throws on network failure: catch it, show the error in a Panel with a **Retry** button, and don't add a verdict.
> 3. Turn them (A3): `startOp({ mode, transcript: verdict.text, scammer_email, claimed_identity: verdict.analysis?.claimed_identity })` → `setCurrentOpId(op_id)` → `router.navigate('/ops')`. Mode defaults to `copilot`. Put the Email option behind `const EMAIL_ENABLED = false` at the top of the file. When it's true, show a Copilot/Email `Chip` choice and an email `Input`. If `email_error` comes back, show it with a **Switch to copilot** button that retries in copilot mode. If `startOp` throws, show the error. Never leave the button stuck in a loading state.
> 4. `verdict-card.tsx`: change it only if you really have to (e.g. `board_matches` display). Keep the `onTurn` API.
> 5. Contacts: use `contacts` from `useStore()`. If Jarad's J3 hasn't landed yet, the store contacts have no `secret` and `tsc` will complain about the `checkMessage` call. Leave that one error with a `// TODO(J3)` comment. Don't cast it away and don't edit the store.
>
> Tests: write `mobile/tests/verdict.test.ts` (node:test). Cover `toVerdict` for VERIFIED, UNCHECKED, IMPOSTOR with `matched_contact` as a string **and** as an object, `board_matches` objects → `"campaign: indicator"` strings, and missing optional fields → defaults. Run `cd mobile && npx tsx --test tests/verdict.test.ts tests/tradecraft.test.ts`, then `npx tsc --noEmit 2>&1 | grep -E 'check.tsx|verdict'`.
> Report what Ghiles must check by hand on the phone (see "How Ghiles checks it" in the plan).

**How Ghiles checks it** (phone + Expo Go, `.env.local` = an HTTPS ngrok URL):
- Paste the "Hi Mum" message → **IMPOSTOR**. "Why?" shows `'Hi Mum' new-number scam: 63032239` (or similar).
- Set `EXPO_PUBLIC_API_URL=https://example.invalid` and restart Expo → Check shows the error + Retry, no crash.
- Turn them → lands on the Ops tab with the agent's first reply visible (needs T3).

---

## T3 · Ops screen (A4)

**Prompt:**

> You are terminal T3 for Ghiles's mobile work. Read `GHILES_PLAN.md` (sections "Shared rules", "API contract" and "T3") and task A4 in `NEWTASKS.md`. Edit only `mobile/src/app/(tabs)/ops.tsx`. T1 is writing `api.ts`/`types.ts`/`store.tsx` (adding `currentOpId`) right now: code against the contract.
>
> Do this:
> 1. Read `currentOpId` from `useStore()`. If it's null, keep the existing empty state. Otherwise poll `getOp(currentOpId)` every 2s (restart the effect when the id changes). Stop polling once `status === 'ended'`. If a poll throws, keep showing the last good state plus a small "Lost contact with the Station. Retrying…" line. Don't blank the screen.
> 2. Header: no hardcoded codename. Show `OPERATION ${op.id.slice(0, 6).toUpperCase()}` when `op.codename` is empty. Keep the time-wasted timer, and freeze it once the operation has ended.
> 3. **Copilot box** (only when `op.mode === 'copilot'` and the operation is active): `Input` "Paste their reply" with a `[ PASTE ]` shortcut like check.tsx uses → `copilotReply(op.id, text)` → show `suggested_reply` in a Panel with a **Copy** button (`expo-clipboard` `setStringAsync`, plus a "Copied" confirmation). Clear the input on success. If `stop` is true, show `stop_reason`. A 409 `ApiError` means the operation has ended, so say that. Refresh the op straight after a reply, so the transcript updates.
> 4. **End operation** button (with loading state) → `endOp(op.id)` → `router.push('/dossier/' + dossier_id)`. If the op has already ended and has `dossier_id`, show **Open case file** instead.
> 5. Bait: show triggered state from the mapping. The canary row should look clearly different when `triggered`.
>
> Tests: until T2 lands, test by temporarily setting an op id. Create one with
> `curl -s -X POST localhost:8765/ops -H 'content-type: application/json' -d '{"mode":"copilot","transcript":"Hi Mum, new number, send £200 to 63032239"}'`,
> temporarily hardcode the fallback `currentOpId ?? '<that id>'` and check it in the Expo web server from the plan (port 8082) → Ops tab. **Remove the hardcode before you finish.** Run `npx tsc --noEmit 2>&1 | grep ops.tsx` (an error about the `/dossier/...` route not existing yet is fine until T5 lands) and `npx expo lint`.

**How Ghiles checks it:**
- Ops tab with no operation shows the empty state.
- After Turn them: the first agent reply appears within 2s.
- Paste a scammer reply → suggestion + Copy works. The transcript and intel update (e.g. sort code `20-00-00` appears with a grade).
- Open the canary URL from the bait list in a browser → within 2s the bait shows **● Triggered**.
- End operation → navigates to the case file (needs T5).
- Stop the backend for a moment → the "Retrying" line appears, no crash. Start it again → it recovers.

---

## T4 · War Room (B2 + C1)

**Prompt:**

> You are terminal T4 for Ghiles's mobile work. Read `GHILES_PLAN.md` (sections "Shared rules", "API contract" and "T4") and tasks B2 and C1 in `NEWTASKS.md`. Edit only `mobile/src/app/(tabs)/warroom.tsx`. T1 is writing `api.ts`/`types.ts` right now: code against the contract (`Board`, `BoardCampaign`, `BoardRecent`, `BoardMatch`, `getBoard`, `searchBoard`).
>
> Do this:
> 1. `getBoard()` on mount **and** each time the tab gets focus (`useFocusEffect` from `expo-router`; check the SDK 58 docs), so a newly ended operation shows up. Loading and error states (error + Retry).
> 2. Counters: Campaigns = `totals.campaigns`, Reports = `totals.reports`, Indicators = `totals.indicators`.
> 3. Campaign rows: title `name`. Subtitle: `` `${reports} reports · ${indicator_count} indicators · ${last_seen ? timeAgo(last_seen) : 'no recent activity'}` ``. Remove the trend arrows and `TREND`. If `live` is true, show a small red `● LIVE` on the right.
> 4. Live feed from `recent[]`: title `indicator`, subtitle `` `${campaign} · ${timeAgo(reported_at)}` ``. Show the first ~10.
> 5. C1 search: the input searches the server on submit (`onSubmitEditing`, `returnKeyType="search"`) → `searchBoard(q)`. Show a "Search results" Panel listing `matches[]` as `campaign · indicator` (+ `report_count` reports), or "No match on the board." Clearing the input hides the results. The campaign list is no longer filtered client-side.
> 6. When you're done, tell Ghiles the old `Campaign`/`FeedItem` types and `mockCampaigns`/`mockFeed` are unused, so they can be deleted. Don't delete them yourself.
>
> Tests: with the local backend + Expo web from the plan, open War Room. Check the counters match `curl -s localhost:8765/board | python3 -c 'import sys,json;print(json.load(sys.stdin)["totals"])'`. Search `63032239` → the 'Hi Mum' campaign. Search `zzzz` → no match. Then `npx tsc --noEmit 2>&1 | grep warroom` and `npx expo lint`.

**How Ghiles checks it:** counters match the curl output. The 'Hi Mum' campaign is listed. Search for the account number finds it. After ending an operation and coming back to the tab, the report count went up.

---

## T5 · Case file (B1)

**Prompt:**

> You are terminal T5 for Ghiles's mobile work. Read `GHILES_PLAN.md` (sections "Shared rules", "API contract" and "T5") and task B1 in `NEWTASKS.md`. Create `mobile/src/app/dossier/[id].tsx` and register it in `mobile/src/app/_layout.tsx` as a modal, like `pair` (`<Stack.Screen name="dossier/[id]" options={{ presentation: 'modal' }} />`). Edit nothing else. Look at `src/app/pair.tsx` and `src/components/ui.tsx` for the house style (`Screen` with `modal`, `Panel`, `Stamp`, `T`, `Button`, `Divider`), and `src/lib/format.ts` for helpers.
>
> Do this:
> 1. `useLocalSearchParams<{ id: string }>()` → `getDossier(id)`. Loading state, and an error state with Retry.
> 2. Header: title "CASE FILE", code `` `FILE 07 // ${dossier_id.toUpperCase()}` ``. A big "Time wasted" figure from `time_wasted_seconds` (mm:ss or h:mm:ss; write a small local formatter), turns, and canary hits.
> 3. Summary panel: `summary`, then "They wanted" (`wanted[]`) and "Tactics" (`tactics[]`) as `Chip`s or short lists.
> 4. Intel panel: one row per `intel[]` item: `display`, `kind` label, `count`× and, if `board_reports > 0`, "seen in N board reports". Grade: a `Stamp` with `reliability + credibility` + `grade_label` text, **only if** reliability and credibility are both non-empty (tactic rows have no grade). Colour: verified-green for A/B, suspicious for the rest.
> 5. **Report to NCSC** panel: two buttons: "Forward to report@phishing.gov.uk" → `Linking.openURL('mailto:report@phishing.gov.uk')`, "Text 7726" → `Linking.openURL('sms:7726')` (Linking from `expo-linking` or react-native, whichever the codebase already uses).
> 6. Timeline: include it in a collapsible "Transcript" panel, collapsed by default, as **plain `<T>` text only** (the scammer's words).
>
> Tests: create a dossier against the local backend:
> ```
> OP=$(curl -s -X POST localhost:8765/ops -H 'content-type: application/json' -d '{"mode":"copilot","transcript":"Hi Mum, new number, send £200 to 63032239"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["op_id"])')
> curl -s -X POST localhost:8765/ops/$OP/copilot -H 'content-type: application/json' -d '{"incoming":"sort code 20-00-00 please, or pay at hxxp://bad.example"}' >/dev/null
> curl -s -X POST localhost:8765/ops/$OP/end
> ```
> then open `http://localhost:8082/dossier/<dossier_id>` in the Expo web server from the plan. Also try a bogus id → error state. Then `npx tsc --noEmit 2>&1 | grep -E 'dossier|_layout'` and `npx expo lint`.

**How Ghiles checks it:** End operation on the Ops tab opens the case file as a modal. Grades show on account/sort code rows, but not on tactic rows. The NCSC buttons open Mail and Messages on the phone.

---

## T6 · Polish (C2 + C3). Only once the 17:00 checklist passes

**Prompt:**

> You are terminal T6 for Ghiles's mobile work. Read `GHILES_PLAN.md` "Shared rules", NEWTASKS C2/C3 and `UI_REVIEW.md`. First confirm with `git log` that Jarad's J4 (`bonafides.tsx` on the real `bonafides(contact.secret)`) has landed. If it hasn't, stop and say so.
> 1. C2: in `mobile/src/app/bonafides.tsx`, add a "Someone's challenging me" toggle (two `Chip`s: "I'm challenging them" / "They're challenging me"). In responder mode, show the expected **challenge** they'll say and the **countersign** you answer with, for the selected contact.
> 2. C3: make only the UI_REVIEW "➕ extra / fluff" cuts that are pure copy/label/stamp changes. Nothing that changes behaviour. List each cut before you make it and keep each one small.
> Test: `npx tsc --noEmit`, `npx expo lint`, `npx tsx --test tests/pairing.test.ts tests/tradecraft.test.ts`. Then on two paired phones, the challenge phrase shown on phone A's challenger view matches phone B's responder view.

---

## Order and integration

1. **Now:** start the local backend + Expo web server, then T1–T5 in parallel.
2. **As each one finishes:** read its diff (`git diff -- <its files>`), run its tests, and commit just its files, e.g.
   `git add mobile/src/lib/api.ts mobile/src/lib/types.ts mobile/src/lib/store.tsx mobile/tests/api.live.ts && git commit -m "A1: real API client"`.
   Commit T1 first, so the others' `tsc` goes green.
3. **Pull Jarad's J1/J2/J3** when he posts them (`git pull`). If `store.tsx` conflicts, keep both his contacts changes and T1's `currentOpId`.
4. **Full `tsc` gate:** `cd mobile && npx tsc --noEmit && npx expo lint && npx tsx --test tests/*.ts`
   (the `api.live.ts` tests skip themselves without the env var).
5. **17:00 checklist** from NEWTASKS on real phones, pointed at Charles's ngrok URL.
6. Feature freeze at 17:15. T6 only if step 5 is green before then.
