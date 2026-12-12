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

// ---- Operations ----

export type OpMode = 'copilot' | 'email';

export type OpMessage = {
  id: string;
  from: 'agent' | 'scammer';
  body: string;
  at: string;
};

/** grade = Admiralty code, reliability A–F + credibility 1–6, e.g. "B2" */
export type Intel = { id: string; kind: string; value: string; grade: string; at: string };
export type Bait = { id: string; kind: string; label: string; value: string; triggered: boolean };
export type Operation = {
  id: string;
  codename: string;
  status: 'active' | 'ended';
  mode: OpMode;
  started_at: string;
  turns: number;
  dossier_id: string | null;
  canary_hits: number;
  messages: OpMessage[];
  bait: Bait[];
  intel: Intel[];
};

/** POST /ops */
export type StartOpResult = {
  op_id: string;
  status: string;
  mode: OpMode;
  first_reply: string;
  used_fallback: boolean;
  email_sent: boolean;
  email_error: string | null;
};
/** POST /ops/{id}/copilot */
export type CopilotResult = {
  suggested_reply: string;
  intel: unknown[];
  stop: boolean;
  stop_reason: string | null;
  used_fallback: boolean;
};
/** POST /ops/{id}/end */
export type EndOpResult = { dossier_id: string; board: unknown };

// ---- Dossier ----

export type DossierIntel = {
  kind: string;
  display: string;
  count: number;
  source: string;
  reliability: string;
  credibility: string;
  grade_label: string;
  board_reports: number;
};
/** GET /dossier/{id} */
export type Dossier = {
  dossier_id: string;
  op_id: string;
  claimed_identity: string | null;
  mode: OpMode;
  turns: number;
  time_wasted_seconds: number;
  summary: string;
  wanted: string[];
  tactics: string[];
  canary_hits: number;
  started_at: string;
  ended_at: string;
  intel: DossierIntel[];
  timeline: { ts: string; role: string; text: string }[];
};

// ---- Board ----

export type BoardCampaign = {
  id: number;
  name: string;
  reports: number;
  report_count: number;
  indicator_count: number;
  top_indicators: { kind: string; value: string; report_count: number }[];
  last_seen: string | null;
  live: boolean;
};
export type BoardRecent = { id: number; campaign: string; indicator: string; reported_at: string };
/** GET /board */
export type Board = {
  campaigns: BoardCampaign[];
  recent: BoardRecent[];
  totals: { campaigns: number; reports: number; indicators: number };
};
/** GET /board/search?q= */
export type BoardMatch = { campaign: string; indicator: string; report_count: number; [k: string]: unknown };
