# ✅ Tasks

Tick tasks off as they're done. UI review items are in [UI_REVIEW.md](UI_REVIEW.md).

**Decisions so far:**
- No accounts. Identity lives on the phone (key pair + name), plus a random install ID for the backend.
- Pairing is done with QR codes first then sound pariring (near-ultrasonic chirps).

---

## 📱 App (Ghiles)

- [ ] **Name screen on first launch**
  - "What do your contacts call you?" → saved on the phone
  - Shown once, before the tabs; skipped on later launches
  - That name goes into the pairing sound so the other phone knows who you are

## 📨 Intercept (Check screen)

- [ ] **Redesign Check around ways in** (Ghiles)
  - Options: **Paste** and **Share** (Share only once P1's native build exists, with Android share intent)
  - Should feel like a choice of sources, not a bare text box
- [ ] **Copied-message prompt** (Ghiles)
  - When Check opens and the clipboard has text, show "Check the message you just copied?" → one tap runs the check
  - Note: iOS shows a "pasted from…" banner when we read the clipboard

## 🐛 Bugs

- [ ] **Pair screen header overlaps the status bar** (Ghiles)
  - The [ CLOSE ] button and title sit under the phone's notification bar
  - Cause: `Screen` in `src/components/screen.tsx` drops the top safe-area inset for modals (`edges={['bottom']}`), assuming an iOS-style sheet. On Android (and full-screen modals) the screen starts at the very top.
  - Fix: keep the top inset for modals too. Also affects the Bona fides screen.

## 🔊 Sound pairing

- [ ] **Pairing screen redesign** (Ghiles)
  - Remove the QR "My code / Scan theirs" modes
  - Hold phones together → A chirps its name + public key → B hears it and chirps back automatically
  - Both phones show **3 matching code words** (e.g. FALCON · ORCHID · NINE) → both tap **Confirm**
  - Choose their role (Son, Mum…) → save the contact
  - Fake chirp until P1's sound code lands
- [ ] **Typed-code fallback** (Ghiles): if no chirp is heard within a few seconds, show a short code to read out and type in
- [ ] **Sound send/receive: `transmit()` / `listen()`** (Jarad, P1). ggwave in a WebView, or another approach that works in Expo Go.
- [ ] **Code words from the shared secret** (Jarad, P1), so both phones show the same words

## 🔑 Identity

- [ ] **Random install ID** generated on first launch and sent to the backend (links operations to this phone; Threat Board rate-limiting later)

## 📝 Docs

- [ ] Update README + DEVPLAN: sound is the main way to pair (not a stretch goal), QR removed, no accounts
- [ ] Update UI_REVIEW.md section 1 (Pair screen) to match
