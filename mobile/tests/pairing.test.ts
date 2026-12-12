import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completePair, generateIdentity, pairPayload, validateIdentity } from '../src/lib/pairing';

function deterministicRandomness(seed: number) {
  return (length: number) => {
    const bytes = new Uint8Array(length);
    for (let index = 0; index < length; index++) bytes[index] = (seed + index) % 256;
    return bytes;
  };
}

const alice = generateIdentity(deterministicRandomness(3));
const bob = generateIdentity(deterministicRandomness(71));
const carol = generateIdentity(deterministicRandomness(139));

test('pairing canonicalizes display labels and rejects hidden controls', () => {
  const payload = pairPayload(alice, { name: ' Ｊo ', role: 'old   friend' });
  assert.equal(completePair(payload, bob).name, 'Jo');
  assert.equal(completePair(payload, bob).role, 'old friend');
  assert.throws(() => pairPayload(alice, { name: 'Jo\u200b', role: 'sister' }), /control/);
});

test('generateIdentity creates deterministic 32-byte hex X25519 keys from injected randomness', () => {
  assert.deepEqual(generateIdentity(deterministicRandomness(3)), alice);
  assert.match(alice.privateKey, /^[0-9a-f]{64}$/);
  assert.match(alice.publicKey, /^[0-9a-f]{64}$/);
  assert.notEqual(alice.privateKey, alice.publicKey);
  assert.notEqual(alice.publicKey, bob.publicKey);
  assert.equal(alice.publicKey, '909705b0e7d1817db56cdcb89ba2fabad3e9a01b2c23bc73e3ec9d9a2ff9b827');
  assert.equal(bob.publicKey, 'eb048c490cce104c8b9db35b435bde05c74a86f3a2fc1c5b64d7d4222a5ffe3f');
  assert.deepEqual(validateIdentity(alice), alice);
});

test('generateIdentity rejects randomness sources that do not return 32 bytes', () => {
  assert.throws(() => generateIdentity(() => new Uint8Array(31)), /must return 32 bytes/);
});

test('pairPayload serializes only public pairing information', () => {
  const payload = pairPayload(alice, { name: 'Alice', role: 'case officer' });
  assert.deepEqual(JSON.parse(payload), {
    v: 1,
    type: 'tradecraft.pairing',
    name: 'Alice',
    role: 'case officer',
    pubkey: alice.publicKey,
  });
  assert.equal(payload.includes(alice.privateKey), false);
});

test('mutual QR pairing derives the same contact secret on both devices', () => {
  const alicePayload = pairPayload(alice, { name: 'Alice', role: 'case officer' });
  const bobPayload = pairPayload(bob, { name: 'Bob', role: 'runner' });

  const aliceStoresBob = completePair(bobPayload, alice);
  const bobStoresAlice = completePair(alicePayload, bob);

  assert.deepEqual({ name: aliceStoresBob.name, role: aliceStoresBob.role }, { name: 'Bob', role: 'runner' });
  assert.deepEqual({ name: bobStoresAlice.name, role: bobStoresAlice.role }, { name: 'Alice', role: 'case officer' });
  assert.equal(aliceStoresBob.secret, bobStoresAlice.secret);
  assert.equal(aliceStoresBob.secret, '5bd3b00c8c01e4dd62e70339dd7b941a3f3925c5ac25c6437e261804d356c595');
  assert.match(aliceStoresBob.secret, /^[0-9a-f]{64}$/);
});

test('pairing secrets are bound to both public keys', () => {
  const bobPayload = JSON.parse(pairPayload(bob, { name: 'Bob', role: 'runner' }));
  const bobSecret = completePair(bobPayload, alice).secret;
  const substituted = completePair({ ...bobPayload, pubkey: carol.publicKey }, alice).secret;
  assert.notEqual(substituted, bobSecret);
});

test('completePair accepts an already-decoded QR payload object', () => {
  const payload = JSON.parse(pairPayload(bob, { name: 'Bob', role: 'runner' }));
  assert.equal(completePair(payload, alice).secret, completePair(JSON.stringify(payload), alice).secret);
});

test('completePair rejects malformed, wrong-type, and self-pairing QR codes', () => {
  assert.throws(() => completePair('{not json', alice), /not valid JSON/);
  assert.throws(() => completePair(JSON.stringify({ type: 'other' }), alice), /not a Tradecraft pairing payload/);
  assert.throws(
    () => completePair(pairPayload(alice, { name: 'Alice', role: 'case officer' }), alice),
    /own pairing payload/,
  );
});

test('completePair rejects invalid keys and mismatched identities', () => {
  const payload = JSON.parse(pairPayload(bob, { name: 'Bob', role: 'runner' }));
  assert.throws(() => completePair({ ...payload, pubkey: '00' }, alice), /32-byte hexadecimal/);
  assert.throws(
    () => completePair(payload, { ...alice, publicKey: bob.publicKey }),
    /does not match its private key/,
  );
  assert.throws(
    () => completePair(payload, { ...alice, privateKey: 'not hex' }),
    /32-byte hexadecimal/,
  );
});

test('pairPayload rejects empty or oversized contact metadata', () => {
  assert.throws(() => pairPayload(alice, { name: '', role: 'runner' }), /name must not be empty/);
  assert.throws(() => pairPayload(alice, { name: 'Alice', role: ' ' }), /role must not be empty/);
  assert.throws(
    () => pairPayload(alice, { name: 'A'.repeat(121), role: 'runner' }),
    /at most 120 characters/,
  );
});

test('low-order peer public keys are rejected', () => {
  const payload = JSON.parse(pairPayload(bob, { name: 'Bob', role: 'runner' }));
  assert.throws(() => completePair({ ...payload, pubkey: '00'.repeat(32) }, alice));
});
