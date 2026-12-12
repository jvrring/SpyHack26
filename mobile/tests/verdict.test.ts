import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toVerdict, type CheckResult } from '../src/lib/verdict';

const text = 'Hi Mum, new number, send £200 to 63032239';
const analysis = (extra: Record<string, unknown>) =>
  ({ status: 'IMPOSTOR', analysis: { risk_score: 90, explanation: 'why', ...extra } }) as unknown as CheckResult;

test('VERIFIED maps the signer to an app Contact without the secret', () => {
  const v = toVerdict({ status: 'VERIFIED', mode: 'ink', signer: { name: 'Jo', role: 'Son', secret: 'ab'.repeat(32) } }, text);
  assert.equal(v.kind, 'verified');
  assert.equal(v.text, text);
  assert.equal(v.analysis, undefined);
  assert.equal(v.signer?.id, 'Jo|Son');
  assert.equal(v.signer?.name, 'Jo');
  assert.equal(v.signer?.role, 'Son');
  assert.ok(!Number.isNaN(Date.parse(v.signer!.pairedAt)));
  assert.equal('secret' in v.signer!, false);
});

test('UNCHECKED → clear with an "unverified" explanation', () => {
  const v = toVerdict({ status: 'UNCHECKED' }, text);
  assert.equal(v.kind, 'clear');
  assert.equal(v.analysis?.risk_score, 0);
  assert.equal(v.analysis?.matched_contact, null);
  assert.match(v.analysis!.explanation, /Unverified/);
});

test('IMPOSTOR with matched_contact as a string', () => {
  const v = toVerdict(analysis({ matched_contact: 'Jo' }), text);
  assert.equal(v.kind, 'impostor');
  assert.equal(v.analysis?.matched_contact, 'Jo');
});

test('IMPOSTOR with matched_contact as an object {name, role}', () => {
  const v = toVerdict(analysis({ matched_contact: { name: 'Jo', role: 'Son' } }), text);
  assert.equal(v.kind, 'impostor');
  assert.equal(v.analysis?.matched_contact, 'Jo');
});

test('SUSPICIOUS and CLEAR keep their kind', () => {
  for (const status of ['SUSPICIOUS', 'CLEAR'] as const) {
    const v = toVerdict({ status, analysis: { risk_score: 10, explanation: '' } }, text);
    assert.equal(v.kind, status.toLowerCase());
  }
});

test('board_matches objects become "campaign: indicator" strings', () => {
  const v = toVerdict(
    analysis({
      board_matches: [
        { id: 1, campaign: "'Hi Mum' new-number scam", indicator: '63032239', reported_at: '2026-12-12T16:00:00Z' },
        'already a string',
      ],
    }),
    text,
  );
  assert.deepEqual(v.analysis?.board_matches, ["'Hi Mum' new-number scam: 63032239", 'already a string']);
});

test('missing optional fields fall back to defaults', () => {
  const v = toVerdict({ status: 'SUSPICIOUS', analysis: { risk_score: 70, explanation: 'x' } }, text);
  assert.deepEqual(v.analysis, {
    claimed_identity: null,
    matched_contact: null,
    request_type: 'unknown',
    tactics: [],
    urls: [],
    indicators: [],
    board_matches: [],
    risk_score: 70,
    explanation: 'x',
  });
});

test('indicators are stringified, objects use their display/value', () => {
  const v = toVerdict(analysis({ indicators: ['63032239', { kind: 'sort_code', display: '20-00-00' }, 42] }), text);
  assert.deepEqual(v.analysis?.indicators, ['63032239', '20-00-00', '42']);
});
