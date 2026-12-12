/**
 * Backend client. Every call returns mock data for now.
 * When the backend is up, set EXPO_PUBLIC_API_URL and replace each mock with a fetch.
 */
import { mockCampaigns, mockFeed, mockOperation } from './mock';
import type { Analysis, Campaign, Contact, FeedItem, Operation } from './types';

/** Only names and roles go to the server, never secrets. */
export type ContactRef = Pick<Contact, 'name' | 'role'>;

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST /analyse */
export async function analyse(text: string, contacts: ContactRef[]): Promise<Analysis> {
  await delay(900);
  const lower = text.toLowerCase();

  // Very rough mock: does the text claim to be one of our contacts?
  const claimsFamily = /\b(mum|mom|dad|new number)\b/.test(lower);
  const matched = claimsFamily
    ? (contacts.find((c) => ['son', 'daughter'].includes(c.role.toLowerCase())) ?? null)
    : (contacts.find((c) => lower.includes(c.name.toLowerCase())) ?? null);

  const urls = text.match(/\b[\w-]+\.(com|co|uk|net|org|info|xyz)[^\s]*/gi) ?? [];
  const tactics = [
    /urgent|asap|today|now/.test(lower) && 'urgency',
    /bank|hmrc|police|royal mail/.test(lower) && 'authority',
    /£|\$|pay|send|transfer/.test(lower) && 'payment request',
  ].filter(Boolean) as string[];

  const risk = Math.min(100, tactics.length * 25 + urls.length * 20 + (matched ? 30 : 0));

  return {
    claimed_identity: matched?.role ?? null,
    matched_contact: matched?.name ?? null,
    request_type: tactics.includes('payment request') ? 'payment' : 'other',
    tactics,
    urls,
    indicators: urls,
    risk_score: risk,
    board_matches: claimsFamily ? ['"Hi Mum" campaign'] : [],
    explanation: matched
      ? `Claims to be ${matched.name} (${matched.role}) but has no valid signature.`
      : tactics.length
        ? `Unknown sender using ${tactics.join(', ')}.`
        : 'No obvious manipulation tactics found.',
  };
}

/** POST /ops */
export async function startOp(_analysisText: string): Promise<{ op_id: string }> {
  await delay(500);
  return { op_id: mockOperation.id };
}

/** GET /ops/{id} */
export async function getOp(_id: string): Promise<Operation> {
  await delay(200);
  return mockOperation;
}

/** GET /board */
export async function getBoard(): Promise<{ campaigns: Campaign[]; recent: FeedItem[] }> {
  await delay(300);
  return { campaigns: mockCampaigns, recent: mockFeed };
}
