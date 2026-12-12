/**
 * App-side types. Shapes follow the API contract in DEVPLAN.md.
 * Shapes marked "TBD" are open questions (see QUESTIONS.md) and may change.
 */

export type Contact = {
  id: string;
  name: string;
  role: string; // e.g. "Son", "Mum", "Boss"
  secret: string;
};

export type PublicContact = Pick<Contact, 'name' | 'role'>;

export type VerdictKind = 'verified' | 'impostor' | 'suspicious' | 'clear';

/** POST /analyse response */
export type Analysis = {
  claimed_identity: string | null;
  matched_contact: string | null;
  request_type: string;
  tactics: string[];
  urls: string[];
  indicators: string[];
  risk_score: number; // 0–100
  board_matches: string[];
  explanation: string;
};

export type Verdict = {
  id: string;
  kind: VerdictKind;
  text: string;
  checkedAt: string; // ISO date
  signer?: PublicContact;
  analysis?: Analysis;
};

// ---- Operations (TBD: shapes not yet agreed) ----

export type OpMessage = {
  id: string;
  from: 'agent' | 'scammer';
  body: string;
  at: string;
};

export type Bait = {
  id: string;
  kind: 'card' | 'bank' | 'canary_link' | 'identity';
  label: string;
  value: string;
  triggered: boolean;
};

/** Admiralty code: reliability A–F × credibility 1–6 */
export type AdmiraltyGrade = `${'A' | 'B' | 'C' | 'D' | 'E' | 'F'}${1 | 2 | 3 | 4 | 5 | 6}`;

export type Intel = {
  id: string;
  kind: 'account' | 'sort_code' | 'url' | 'phone' | 'wallet' | 'email' | 'phrase' | 'canary_hit';
  value: string;
  grade: AdmiraltyGrade;
  at: string;
};

export type Operation = {
  id: string;
  codename: string;
  status: 'active' | 'ended';
  mode: 'email' | 'copilot';
  started_at: string;
  messages: OpMessage[];
  bait: Bait[];
  intel: Intel[];
};

// ---- Board (TBD) ----

export type Campaign = {
  id: string;
  name: string;
  reports: number;
  linked_accounts: number;
  last_seen: string;
  trend: 'up' | 'down' | 'flat';
};

export type FeedItem = {
  id: string;
  campaign: string;
  summary: string;
  at: string;
};
