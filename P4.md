# P4 handoff

Keep your app. P1's code is in `mobile/src/lib/`.

Run this in `mobile/`:

```sh
npx expo install @noble/curves@2 @noble/hashes@2 expo-crypto expo-secure-store
```

Use `vault.ts` for pairing and contacts. Replace `tradecraft.mock` with `tradecraft` for signing and checks.

- Pair: Show `await createPairingPayload(name, role)` as a QR code. Both phones scan and call `await completePairing(qr)`.
- Sign: Call `sign(text, contact.secret)`.
- Check: Call `await checkMessage(text, await listContacts())`. Show `UNCHECKED` as unverified.
- Call: Use `bonafides(contact.secret)`.

Get `contact` from `await getContact(name, role)`. Never log or upload the secret.
