# 🔍 UI review: app vs README

Each part of the `mobile/` app compared with the feature list in README.md. We'll go through these one by one.

**Key:** ✅ matches the README · ➕ extra (not in the README, possible fluff) · ❌ missing or different

---

## 1. Brush pass → Pair screen (`src/app/pair.tsx`)
- ✅ "My code" and "Scan theirs" modes, matching QR pairing in both directions
- ✅ Typing in a name and role (the analysis needs names or roles; the DEVPLAN has a manual-code fallback)
- ❌ The QR code and camera are empty boxes until Jarad's (P1) pairing code lands. No sound pairing (a stretch goal anyway).
- ❌ Contacts are kept in memory only, not in `expo-secure-store`

## 2. Invisible ink → Sign tab (`src/app/(tabs)/sign.tsx`)
- ✅ Pick a contact → type → **Sign & copy**
- ➕ The green "Sealed" stamp and the panel showing the signed text afterwards. A plain "Copied" message would do.
- ❌ The mock adds a visible `✓TC` code. The real invisible ink, text normalisation and timestamps come from P1's library.

## 3. Intercept + Assessment → Check tab (`src/app/(tabs)/check.tsx`)
The closest match to the README.
- ✅ Paste to check
- ✅ Three checks in order (signature → impostor → risk score) giving ✅ / ❌ / ⚠️
- ✅ "Why?" section with evidence (claimed identity, request, tactics, links, Threat Board matches, risk score)
- ✅ **Turn them** after ❌ or ⚠️
- ➕ A fourth result, "No threat found", for low-risk unsigned messages (from the DEVPLAN, not the README)
- ➕ Flavour text while checking ("Checking signatures… consulting the Station…")
- ❌ Share sheet and Android auto-checking are missing (native features, P1's track)
- ❌ **Turn them** doesn't ask for the scammer's email, which email mode needs

## 4. Bona fides screen (`src/app/bonafides.tsx`)
- ✅ Pick who the caller claims to be → see the challenge phrase
- ❌ **Mismatch:** in the README, the *real contact's own phone* shows the counter-sign. The screen only covers the person issuing the challenge (who can reveal the expected answer). The other side is missing: "someone is challenging me, show me what to say back."

## 5. Operation → Ops tab (`src/app/(tabs)/ops.tsx`)
- ✅ Live view: conversation, bait deployed, intel captured, time wasted
- ✅ Admiralty grades on the intel
- ➕ Made-up codename ("OPERATION NIGHTJAR") and the email/active status line
- ❌ **Copilot mode** is missing (a suggested reply with a copy button)
- ❌ No **End operation** button leading to the case file
- ❌ No list of operations: it always shows the single mock one

## 6. Case file → **missing entirely**
- ❌ Dossier: who they pretended to be, what they wanted, what they gave away
- ❌ Admiralty grade on each item
- ❌ "Share to the Threat Board"
- ❌ "Report to NCSC" (`report@phishing.gov.uk` / 7726)

The biggest gap against the README.

## 7. War Room tab (`src/app/(tabs)/warroom.tsx`)
- ✅ Campaign cards with report and linked-account counts
- ✅ Live feed
- ➕ The three summary counters at the top
- ➕ The up/down trend arrows
- ❌ **Search behaves differently:** the README is about checking whether a number, URL or email is a known impostor (`/board/search`). The app only filters campaign names on the phone.

## 8. Station tab, home (`src/app/(tabs)/index.tsx`)
- ➕ **None of this screen is in the README.** It comes from the DEVPLAN (contacts, recent checks, quick actions).
- ➕ The Check and Sign buttons repeat the tabs right below them: pure fluff
- ✅ (useful) The contacts list and recent checks. The Pair and Bona fides buttons are the only way into those screens.

## 9. Theme, every screen (`src/components/screen.tsx`, `ui.tsx`)
- ➕ Scanlines, "CLASSIFIED" stamps, "FILE 0X // …" labels and typewriter headings are decoration. The DEVPLAN asks for the theme, but the file labels and the stamp on every header are where the clutter builds up.

---

## ✂️ Proposed cuts
- [ ] Station: remove the Check and Sign buttons
- [ ] Remove the "FILE 0X // …" labels
- [ ] Keep the "CLASSIFIED" stamp on one or two screens only
- [ ] War Room: remove the counters and trend arrows
- [ ] Check: remove the flavour text while checking
- [ ] Sign: remove the "Sealed" stamp
- [ ] Ops: remove the codename

## 🧩 Gaps to fill (in priority order)
- [ ] 1. Case file screen
- [ ] 2. Bona fides: the responder side (show the counter-sign)
- [ ] 3. War Room: indicator search (number / URL / email)
- [ ] 4. Turn them: ask for the scammer's email
- [ ] 5. Ops: copilot mode
- [ ] 6. Ops: End operation → case file
