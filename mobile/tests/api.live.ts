/**
 * Live test of src/lib/api.ts against a running Station.
 *   cd mobile && EXPO_PUBLIC_API_URL=http://localhost:8765 npx tsx --test tests/api.live.ts
 * Skips everything when EXPO_PUBLIC_API_URL is unset.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  __request,
  ApiError,
  copilotReply,
  endOp,
  getBoard,
  getDossier,
  getOp,
  searchBoard,
  startOp,
} from '../src/lib/api';

const skip = process.env.EXPO_PUBLIC_API_URL ? false : 'EXPO_PUBLIC_API_URL is not set';

const HI_MUM =
  "Hi Mum, I've lost my phone so this is my new number. Can you send £200 to account number 63032239 today?";

describe('api.ts against the live Station', { skip }, () => {
  let opId = '';
  let dossierId = '';

  test('startOp creates a copilot operation', async () => {
    const r = await startOp({ mode: 'copilot', transcript: HI_MUM, claimed_identity: 'Son' });
    assert.equal(typeof r.op_id, 'string');
    assert.ok(r.op_id.length > 0);
    assert.equal(r.mode, 'copilot');
    assert.equal(typeof r.first_reply, 'string');
    opId = r.op_id;
  });

  test('getOp maps the backend shape to Operation', async () => {
    const op = await getOp(opId);
    assert.equal(op.id, opId);
    assert.equal(op.status, 'active');
    assert.equal(op.mode, 'copilot');
    assert.equal(op.codename, '');
    assert.equal(typeof op.turns, 'number');
    assert.equal(op.dossier_id, null);
    assert.equal(typeof op.canary_hits, 'number');
    assert.ok(op.messages.length > 0, 'expected the opening messages');
    assert.ok(['agent', 'scammer'].includes(op.messages[0].from));
    assert.equal(typeof op.messages[0].body, 'string');
    assert.ok(Array.isArray(op.intel));
    assert.ok(Array.isArray(op.bait));
    for (const b of op.bait) assert.equal(typeof b.triggered, 'boolean');
  });

  test('copilotReply returns a suggested reply', async () => {
    const r = await copilotReply(opId, 'use sort code 20-00-00 and account 63032239');
    assert.equal(typeof r.suggested_reply, 'string');
    assert.ok(r.suggested_reply.trim().length > 0);
  });

  test('endOp returns a dossier_id', async () => {
    const r = await endOp(opId);
    assert.equal(typeof r.dossier_id, 'string');
    assert.ok(r.dossier_id.length > 0);
    dossierId = r.dossier_id;
  });

  test('getDossier has a summary and intel[]', async () => {
    const d = await getDossier(dossierId);
    assert.equal(d.dossier_id, dossierId);
    assert.equal(typeof d.summary, 'string');
    assert.ok(Array.isArray(d.intel));
  });

  test('copilotReply on an ended op rejects with ApiError 409', async () => {
    await assert.rejects(copilotReply(opId, 'hello?'), (e: unknown) => {
      assert.ok(e instanceof ApiError, `expected ApiError, got ${String(e)}`);
      assert.equal((e as ApiError).status, 409);
      return true;
    });
  });

  test('getBoard has campaigns', async () => {
    const b = await getBoard();
    assert.ok(b.totals.campaigns > 0);
    assert.ok(Array.isArray(b.campaigns));
    assert.ok(Array.isArray(b.recent));
  });

  test('searchBoard finds the seeded account', async () => {
    const r = await searchBoard('63032239');
    assert.ok(r.matches.length >= 1);
  });

  test('a 1ms timeout rejects with ApiError', async () => {
    await assert.rejects(__request('/board', {}, 1), (e: unknown) => {
      assert.ok(e instanceof ApiError, `expected ApiError, got ${String(e)}`);
      assert.match((e as ApiError).message, /timeout/);
      return true;
    });
  });
});
