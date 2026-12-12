# Ghiles — connect the Expo Check screen

You can test Check from your own branch while Charles runs the backend on his Mac. The first milestone is to paste the unsigned “Hi Mum” message below into Check and see **IMPOSTOR**, with Jack named as the contact the sender claims to be.

## 1. Connect your phone

1. Ask Charles for the HTTPS forwarding URL. Open it with `/board` appended on your phone. Expect JSON.
2. Set `EXPO_PUBLIC_API_URL` in `mobile/.env.local` to that HTTPS URL without `/board`. Restart Expo.
3. For a browser-only check on Charles’s Wi-Fi, the last local [board address](http://10.105.94.79:8000/board) may work. The mobile library requires HTTPS.

## 2. Connect Check to the API

Run Jarad’s signature check on the phone first. If the signature is valid, show **VERIFIED** and finish. Otherwise, send the pasted text and each contact’s name and role to `POST /analyse`. Pairing secrets stay on the phone.

This example runs inside an async Expo button handler. It uses a sample contact so you can try it before pairing is ready.

```ts
const response = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/analyse`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    text: "Hi Mum, new number. Send £200 today.",
    contacts: [{ name: "Jack", role: "son" }],
  }),
});

if (!response.ok) throw new Error(`Check failed (HTTP ${response.status})`);
const result = await response.json();
```

For the actual screen, use the text from the paste box and the phone’s contact names and roles. Show a loading state while waiting. If the request fails, offer **Retry**.

| What comes back from the API | What Check should show |
| --- | --- |
| `matched_contact` contains a contact | **IMPOSTOR** — show the contact’s name |
| No match and `risk_score >= 50` | **SUSPICIOUS** |
| No match and `risk_score < 50` | **CLEAR** |

Use `result.explanation` for **Why?** The sample above should give `matched_contact.name === "Jack"` and `request_type === "payment"`. The exact score and wording can vary.

## 3. Wire “Turn them” after Check works

Send the original message as `transcript` and `mode: "copilot"` to `POST /ops`. The backend accepts requests without `analysis_id`. Use the returned `op_id` to open the Ops screen and load `GET /ops/{op_id}`. See [the API appendix](../NEWTASKS.md) for the response fields.
