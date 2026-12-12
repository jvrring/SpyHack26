/**
 * Stand-in for Jarad's (P1) lib/tradecraft.ts so the UI can be built now.
 * Same function names as the DEVPLAN contract: delete this file and switch
 * imports to './tradecraft' once the real library is merged.
 *
 * NOT CRYPTOGRAPHY. Do not ship.
 */
import type { Contact } from './types';

const CODE_RE = /\s*— ✓TC ([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{2})\s*$/;

function fakeTag(text: string, contact: Contact): string {
  let h = 0;
  for (const ch of contact.id + text.trim()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const s = h.toString(36).toUpperCase().padStart(10, '0').slice(-10);
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 10)}`;
}

export function sign(text: string, contact: Contact): string {
  return `${text.trim()} — ✓TC ${fakeTag(text, contact)}`;
}

export function verify(
  text: string,
  contacts: Contact[],
): { valid: boolean; signer?: Contact; mode: 'code' | 'none' } {
  const m = text.match(CODE_RE);
  if (!m) return { valid: false, mode: 'none' };
  const body = text.replace(CODE_RE, '');
  const code = `${m[1]}-${m[2]}-${m[3]}`;
  const signer = contacts.find((c) => fakeTag(body, c) === code);
  return { valid: !!signer, signer, mode: 'code' };
}

const CHALLENGES = [
  'The swans fly south in winter.',
  'Is the bakery on Fleet Street still open?',
  'My aunt prefers the green umbrella.',
  'The tide is late this evening.',
];
const COUNTERSIGNS = [
  'Only the black ones.',
  'Only on Thursdays.',
  'She lost it in Vienna.',
  'The moon is to blame.',
];

export function bonafides(contact: Contact, date = new Date()) {
  let h = date.getHours();
  for (const ch of contact.id) h += ch.charCodeAt(0);
  return {
    challenge: CHALLENGES[h % CHALLENGES.length],
    countersign: COUNTERSIGNS[(h * 7) % COUNTERSIGNS.length],
  };
}
