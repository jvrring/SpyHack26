import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completePair, generateIdentity, pairPayload } from '../src/lib/pairing';
import { bonafides, checkMessage, normalise, sign, verify } from '../src/lib/tradecraft';

const friend = { name: 'Jo', role: 'sister', secret: '12'.repeat(32) };
const other = { ...friend, name: 'Bob', secret: 'ef'.repeat(32) };
const at = (offset: number) => new Date((4096 * 7000 + offset) * 60000);
const message = '“It’s   £５”\ntoday';

for (const mode of ['ink', 'code'] as const) {
  test(`${mode}: copy, re-sign, tamper and time window`, () => {
    const signed = sign(message, friend.secret, mode, at(-1));
    if (mode === 'ink') assert.match(signed, /^“It’s\u2060[\u200b\u200c]{96}\u2060 /);
    else assert.match(signed, / — ✓TC \w{4}-\w{4}-\w{2}$/);
    assert.equal(normalise(signed), `"It's £5" today`);
    const copied = ` ${signed.replace('’', "'").replace('   ', '\n')} `;
    for (const offset of [-1441, 0, 1439]) {
      assert.deepEqual(verify(copied, [other, friend], at(offset)), { valid: true, mode, signer: friend });
    }
    for (const offset of [-1442, 1440, 4095]) assert.equal(verify(signed, [friend], at(offset)).valid, false);
    assert.equal(verify(signed, [other], at(0)).valid, false);
    assert.equal(verify(signed.replace('today', 'today!'), [friend], at(0)).valid, false);
    assert.equal(verify(signed + signed, [friend], at(0)).valid, false);
    assert.equal(sign(signed, friend.secret, mode, at(-1)), signed);
  });
}

test('two paired identities complete a local sign and check round trip without exposing secrets', async () => {
  const aliceIdentity = generateIdentity(length => new Uint8Array(length).fill(3));
  const bobIdentity = generateIdentity(length => new Uint8Array(length).fill(71));
  const alicePayload = pairPayload(aliceIdentity, { name: 'Alice', role: 'case officer' });
  const bobPayload = pairPayload(bobIdentity, { name: 'Bob', role: 'runner' });
  const aliceStoresBob = completePair(bobPayload, aliceIdentity);
  const bobStoresAlice = completePair(alicePayload, bobIdentity);

  const signed = sign('Meet me at six', bobStoresAlice.secret);
  const verdict = await checkMessage(signed, [aliceStoresBob], null);

  assert.deepEqual(verdict, { status: 'VERIFIED', mode: 'ink', signer: { name: 'Bob', role: 'runner' } });
});

test('phrases use the UTC hour and shared secret', () => {
  const start = new Date('2026-01-01T00:00Z');
  const pair = bonafides(friend.secret, start);
  assert.deepEqual(pair, bonafides(friend.secret, new Date('2026-01-01T00:59Z')));
  assert.notDeepEqual(pair, bonafides(friend.secret, new Date('2026-01-01T01:00Z')));
  assert.notDeepEqual(pair, bonafides(other.secret, start));
});

test('verified stays offline; only names, roles and text reach analysis', async context => {
  let analysis: unknown;
  const request = context.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://example.test/analyse');
    assert.deepEqual(JSON.parse(String(options.body)), { text: 'hello', contacts: [{ name: 'Jo', role: 'sister' }] });
    return Response.json(analysis);
  });
  const check = (text: string) => checkMessage(text, [friend], 'https://example.test/');
  assert.equal((await checkMessage('Hi, it’s your sister!', [friend], null)).status, 'IMPOSTOR');
  assert.equal((await checkMessage('This is John', [friend], null)).status, 'UNCHECKED');
  for (const text of ["Hey, it's urgent! This is Jo", 'Urgent: this is Jo: send £200', 'It’s me, Jo']) {
    assert.equal((await checkMessage(text, [friend], '')).status, 'IMPOSTOR');
  }
  assert.equal((await checkMessage('Hi Mum, new number, send £200', [{ ...friend, role: 'son' }], null)).status, 'IMPOSTOR');
  await assert.rejects(checkMessage('hello', [friend], 'http://example.test'), /HTTPS/);
  assert.equal((await check(sign('hello', friend.secret))).status, 'VERIFIED');
  assert.equal(request.mock.callCount(), 0);
  for (const [matched_contact, risk_score, status] of [
    ['Jo', 0, 'IMPOSTOR'],
    [{ name: 'Jo', role: 'sister' }, 0, 'IMPOSTOR'],
    [null, 50, 'SUSPICIOUS'],
    [null, 49, 'CLEAR'],
  ] as const) {
    analysis = { matched_contact, risk_score, explanation: 'test' };
    const verdict = await check(sign('hello', other.secret));
    assert.equal(verdict.status, status);
    if ('analysis' in verdict) {
      assert.equal(verdict.analysis.matched_contact, matched_contact ? 'Jo' : null);
    }
  }
  analysis = {};
  await assert.rejects(check('hello'), /Invalid analysis/);
  for (const matched_contact of ['  ', { role: 'sister' }, { name: null }, []]) {
    analysis = { risk_score: 10, explanation: 'test', matched_contact };
    await assert.rejects(check('hello'), /Invalid analysis/);
  }
});
