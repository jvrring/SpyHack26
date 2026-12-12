# 🏃 Running Tradecraft

How to run everything locally and on phones. The repo has two parts:

| Folder | What | Owner |
|---|---|---|
| `mobile/` | Expo app (React Native, TypeScript, Expo Router) | Ghiles (P4) |
| `backend/` | FastAPI server, **not created yet** | Charles (P2) |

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

## 3. Backend (`backend/`): to be confirmed by Charles

> ⚠️ Placeholder until the backend exists. Commands follow the README plan.

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # LLM key, decoy Gmail creds, PUBLIC_URL
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Expose it to the phones in a second terminal:

```bash
ngrok http 8000
```

Share the `https://….ngrok-free.app` URL with the team as `EXPO_PUBLIC_API_URL`.

Check it's alive: open `https://<ngrok-url>/docs` in a phone browser.

---

## 4. Running the whole thing (demo setup)

1. **Terminal 1:** start the backend (`uvicorn …`)
2. **Terminal 2:** `ngrok http 8000` → copy the URL
3. **Terminal 3:** `cd mobile && EXPO_PUBLIC_API_URL=<ngrok-url> npx expo start`
4. Open the app on **both demo phones** via Expo Go.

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
