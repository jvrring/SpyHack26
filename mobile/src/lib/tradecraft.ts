import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { equalBytes } from '@noble/curves/utils.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import type { Contact } from './pairing';

export * from './pairing';

export type Mode = 'ink' | 'code';
export type Verification =
  | { valid: true; signer: Contact; mode: Mode }
  | { valid: false; mode: Mode | 'none' };

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ink = /\u2060[\u200b\u200c]{96}\u2060/g;
const code = /—\s*✓TC\s+[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{2}(?=\s|$)/g;
const windowMinutes = 1440;

export function stripSignature(text: string) {
  return text.replace(ink, '').replace(code, '').trim();
}

export function normalise(text: string) {
  return stripSignature(text.normalize('NFKC')).replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

function mac(secret: string, payload: string) {
  const key = hexToBytes(secret);
  if (key.length !== 32) throw new Error('Expected a 32-byte pairing secret');
  return hmac(sha256, key, utf8ToBytes(payload));
}

function minute(date: Date) {
  const value = Math.floor(date.getTime() / 60000);
  if (!(value >= 0 && value <= 0xffffffff)) throw new RangeError('Invalid timestamp');
  return value;
}

function signature(body: string, secret: string, time: number, mode: Mode) {
  const payload = `${body}|${time}`;
  if (mode === 'ink') {
    const tag = bytesToHex(mac(secret, payload).slice(0, 8));
    const bits = time.toString(2).padStart(32, '0') + BigInt('0x' + tag).toString(2).padStart(64, '0');
    return '\u2060' + bits.replaceAll('0', '\u200b').replaceAll('1', '\u200c') + '\u2060';
  }
  const tag = BigInt('0x' + bytesToHex(mac(secret, `${payload}|code`).slice(0, 5))) >> 2n;
  let packed = (BigInt(time % 4096) << 38n) | tag;
  let result = '';
  for (let index = 0; index < 10; index++) {
    result = alphabet[Number(packed & 31n)] + result;
    packed >>= 5n;
  }
  return `— ✓TC ${result.slice(0, 4)}-${result.slice(4, 8)}-${result.slice(8)}`;
}

export function sign(text: string, secret: string, mode: Mode = 'ink', date = new Date()) {
  const clean = stripSignature(text);
  const body = normalise(clean);
  if (!body) throw new Error('Enter a message to sign');
  const stamp = signature(body, secret, minute(date), mode);
  return mode === 'code' ? `${clean} ${stamp}` : clean.replace(/^\S+/, word => word + stamp);
}

export function verify(text: string, contacts: readonly Contact[], date = new Date()): Verification {
  const input = text.normalize('NFKC').trim();
  const hidden: string[] = input.match(ink) ?? [];
  const visible: string[] = input.match(code) ?? [];
  if (hidden.length + visible.length !== 1) return { valid: false, mode: 'none' };
  const now = minute(date);
  const mode = hidden.length ? 'ink' : 'code';
  let time: number;
  let stamp: string;
  if (mode === 'ink') {
    stamp = hidden[0];
    time = parseInt(stamp.slice(1, 33).replaceAll('\u200b', '0').replaceAll('\u200c', '1'), 2);
  } else {
    if (!input.endsWith(visible[0])) return { valid: false, mode };
    stamp = visible[0].replace(/—\s*✓TC\s+/, '— ✓TC ');
    const prefix = stamp.slice(6, 9).split('').reduce((value, digit) => value * 32 + alphabet.indexOf(digit), 0);
    const residue = prefix >> 3;
    time = residue + 4096 * Math.round((now - residue) / 4096);
  }
  const body = normalise(input);
  if (!body || time < 0 || Math.abs(now - time) > windowMinutes) return { valid: false, mode };
  for (const signer of contacts) {
    const expected = signature(body, signer.secret, time, mode);
    if (equalBytes(utf8ToBytes(stamp), utf8ToBytes(expected))) return { valid: true, signer, mode };
  }
  return { valid: false, mode };
}

const subjects = ['The swans', 'The couriers', 'The guards', 'The ravens', 'The pilots', 'The agents', 'The guests', 'The scouts', 'The sailors', 'The tourists'];
const actions = ['leave at dawn', 'wait by the pier', 'travel light', 'arrive tonight', 'head south', 'cross the river', 'know the route', 'meet at noon', 'take the train', 'return in winter'];
const places = ['The station', 'The café', 'The embassy', 'The hotel', 'The museum', 'The market', 'The library', 'The theatre', 'The bank', 'The gallery'];
const clues = ['opens late', 'is empty', 'has two doors', 'is under watch', 'closes at five', 'faces east', 'is across the square', 'has a red roof', 'is near the bridge', 'is closed on Sundays'];

function phrases(first: string[], second: string[]) {
  return first.flatMap(subject => second.map(ending => `${subject} ${ending}.`));
}

const challenges = phrases(subjects, actions);
const responses = phrases(places, clues);

export function bonafides(secret: string, date = new Date()) {
  const digest = mac(secret, `${Math.floor(minute(date) / 60)}|bonafides`);
  return {
    challenge: challenges[(digest[0] * 256 + digest[1]) % 100],
    countersign: responses[(digest[2] * 256 + digest[3]) % 100],
  };
}

export type Analysis = {
  analysis_id?: string | number;
  claimed_identity?: string | null;
  matched_contact?: string | null;
  request_type?: string;
  tactics?: string[];
  urls?: string[];
  indicators?: unknown[];
  board_matches?: unknown[];
  risk_score: number;
  explanation: string;
};
type BackendAnalysis = Omit<Analysis, 'matched_contact'> & {
  matched_contact?: string | { name?: string | null; role?: string | null } | null;
};

export type Verdict =
  | { status: 'VERIFIED'; signer: Pick<Contact, 'name' | 'role'>; mode: Mode }
  | { status: 'IMPOSTOR' | 'SUSPICIOUS' | 'CLEAR'; analysis: Analysis };

export async function checkMessage(text: string, contacts: readonly Contact[], api: string | null | undefined = process.env.EXPO_PUBLIC_API_URL): Promise<Verdict | { status: 'UNCHECKED' }> {
  const result = verify(text, contacts);
  if (result.valid) {
    const { name, role } = result.signer;
    return { status: 'VERIFIED', signer: { name, role }, mode: result.mode };
  }
  if (!api) {
    const body = normalise(text).toLowerCase();
    const claims = body.matchAll(/(?:^|[\s\p{P}])(?:it's|it is|i am|i'm|this is) (?:me[, ]+)?(?:your )?/gu);
    for (const claim of claims) {
      const tail = body.slice(claim.index + claim[0].length);
      const match = contacts.find(contact => [contact.name, contact.role].some(value => {
        const label = normalise(value).toLowerCase();
        return label && tail.startsWith(label) && (!tail[label.length] || /[\s\p{P}]/u.test(tail[label.length]));
      }));
      if (match) return { status: 'IMPOSTOR', analysis: { matched_contact: match.name, risk_score: 0, explanation: 'Unverified identity claim' } };
    }
    if (/^(?:hi|hey|hello) (?:mum|mom|dad)\b.{0,80}\bnew (?:phone |mobile )?number\b/.test(body)) {
      const child = contacts.find(contact => /^(?:child|son|daughter)$/i.test(contact.role));
      if (child) return { status: 'IMPOSTOR', analysis: { risk_score: 0, explanation: 'Unverified new-number claim from a supposed child.' } };
    }
    return { status: 'UNCHECKED' };
  }
  if (new URL(api).protocol !== 'https:') throw new Error('Analysis requires HTTPS');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${api.replace(/\/$/, '')}/analyse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ text: stripSignature(text), contacts: contacts.map(({ name, role }) => ({ name, role })) }),
    });
    if (!response.ok) throw new Error('Analysis unavailable');
    const rawAnalysis: unknown = await response.json();
    if (typeof rawAnalysis !== 'object' || rawAnalysis === null) throw new Error('Invalid analysis response');
    const analysis = rawAnalysis as BackendAnalysis;
    const matched = typeof analysis.matched_contact === 'object' ? analysis.matched_contact?.name ?? null : analysis.matched_contact;
    if (!Number.isFinite(analysis.risk_score) || analysis.risk_score < 0 || analysis.risk_score > 100 || typeof analysis.explanation !== 'string'
      || (analysis.matched_contact != null && (typeof matched !== 'string' || !matched.trim()))) {
      throw new Error('Invalid analysis response');
    }
    const normalisedAnalysis: Analysis = { ...analysis, matched_contact: matched ?? null };
    const status = matched ? 'IMPOSTOR' : analysis.risk_score >= 50 ? 'SUSPICIOUS' : 'CLEAR';
    return { status, analysis: normalisedAnalysis };
  } finally {
    clearTimeout(timeout);
  }
}
