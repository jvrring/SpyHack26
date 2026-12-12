# 🏃 Running Tradecraft

How to run everything locally and on phones. The repo has two parts:

| Folder | What | Owner |
|---|---|---|
| `mobile/` | Expo app (React Native, TypeScript, Expo Router) | Ghiles (P4) |
| `backend/` | FastAPI, SQLite and Handler routes | Charles (P2) |

---

## 1. Prerequisites

- **Node.js 20+** and npm (`node -v`)
- **Expo Go** on your phone: [iOS App Store](https://apps.apple.com/app/expo-go/id982107779) / [Google Play](https://play.google.com/store/apps/details?id=host.exp.exponent)
  - Expo Go must support **SDK 58**. Update it if the app refuses to open the project.
- Phone and laptop on the **same Wi-Fi**. If the venue Wi-Fi blocks this, use a phone hotspot or `--tunnel` (below).
- For the backend: **Python 3.11+** and **ngrok**.
- Only for the native Android track: **Android Studio** with an SDK and an emulator or USB-debugging phone.

---

## 2. Mobile app (`mobile/`)

### First time

```bash
cd mobile
npm install
```

### Run it

```bash
cd mobile
npx expo start
```

Then:
- **Phone:** scan the QR code in the terminal (iOS: Camera app · Android: Expo Go app).
- **Android emulator:** press `a`.
- **Web (quick look only):** press `w`. Haptics and clipboard behave differently there.

If the phone can't reach your laptop (venue Wi-Fi, firewalls):

```bash
npx expo start --tunnel
```

Useful keys in the Expo terminal: `r` reload · `m` dev menu · `j` debugger. On the phone, **shake** to open the dev menu.

### Point it at the backend

Right now the app runs entirely on **mock data** (`src/lib/mock.ts`, `src/lib/api.ts`), so it works without a backend.

Once the backend is up, pass its URL in (Expo only exposes variables prefixed with `EXPO_PUBLIC_`):

```bash
EXPO_PUBLIC_API_URL=https://<ngrok-url> npx expo start
```

or put it in `mobile/.env`:

```
EXPO_PUBLIC_API_URL=https://<ngrok-url>
```

Restart `npx expo start` after changing `.env`.

### Before pushing

```bash
cd mobile
npx tsc --noEmit     # type check
npx expo lint        # lint
```

### Adding packages

Always use `npx expo install <package>`, **not** `npm install <package>`. It picks the version that matches our Expo SDK.

---

## 3. Backend

From the repo root, prepare the Python environment and seed an empty board.

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp -n .env.example .env
python -m app.handler.board
```

Set `LLM_BASE_URL` to the LM Studio server’s URL including `/v1` and set `LLM_MODEL` to its advertised model name. Test with `python -m app.handler.llm`. If the server rejects the optional settings, remove `LLM_EXTRA_BODY`. Leave the mailbox settings blank for copilot.

## 4. Run the demo

1. In a second terminal, run `ngrok http 8000`. Put its HTTPS forwarding URL in `backend/.env` as `PUBLIC_URL` and in `mobile/.env.local` as `EXPO_PUBLIC_API_URL`.
2. In the first terminal, run `uvicorn app.main:app --host 0.0.0.0 --port 8000`. Open the forwarding URL followed by `/docs` on the phone.
3. In a third terminal, open `mobile/`, run `npx expo start` and open the app in Expo Go.
4. If the forwarding URL changes, update both files and restart the backend and Expo.

---

## 5. Native Android build (Jarad's track only)

Needed for the share intent and notification auto-check, which **don't work in Expo Go**.

```bash
cd mobile
npx expo prebuild          # generates android/ (don't commit it unless agreed)
npx expo run:android       # builds and installs a development build
```

After that, start the dev server with `npx expo start --dev-client` and open the **Tradecraft** app on the phone instead of Expo Go.

---

## 🛠️ Troubleshooting

| Problem | Fix |
|---|---|
| "Project is incompatible with this version of Expo Go" | Update Expo Go from the app store |
| Phone stuck on "Opening project…" | Same Wi-Fi? Try `npx expo start --tunnel` |
| Weird cache errors after pulling | `npx expo start --clear` |
| Dependency version warnings | `npx expo install --fix` |
| App can't reach the backend | Check the ngrok URL is still alive (free URLs change on restart) and restart Expo with the new one |
