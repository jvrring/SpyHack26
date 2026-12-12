/**
 * Backend (Station) client. Shapes: NEWTASKS.md appendix / GHILES_PLAN.md "API contract".
 * Every function throws ApiError on network failure, timeout or a non-2xx response.
 * No custom headers: the backend's CORS only allows Content-Type and Idempotency-Key.
 */
import type {
  Board,
  BoardMatch,
  CopilotResult,
  Dossier,
  EndOpResult,
  OpMode,
  Operation,
  StartOpResult,
} from './types';

export const API: string = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const SLOW = 30_000; // POST /ops*: the LLM is slow
const FAST = 10_000;

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = FAST): Promise<T> {
  if (!API) throw new ApiError('No Station URL set (EXPO_PUBLIC_API_URL)');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(API + path, { ...init, signal: controller.signal });
  } catch {
    const timedOut = controller.signal.aborted;
    throw new ApiError(timedOut ? "Couldn't reach the Station (timeout)" : "Couldn't reach the Station (network error)");
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') detail = body.detail;
    } catch {
      // body wasn't JSON; fall back to the status line
    }
    throw new ApiError(`Station error ${res.status}${detail ? `: ${detail}` : ''}`, res.status);
  }

  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError('The Station sent an unreadable reply', res.status);
  }
}

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const toOperation = (o: any): Operation => ({
  id: o.op_id,
  status: o.status === 'active' ? 'active' : 'ended',
  mode: o.mode,
  started_at: o.started_at,
  codename: '',
  turns: o.turns ?? 0,
  dossier_id: o.dossier_id ?? null,
  canary_hits: o.canary_hits ?? 0,
  messages: (o.messages ?? []).map((m: any, i: number) => ({
    id: String(i),
    from: m.role === 'agent' ? 'agent' : 'scammer',
    body: m.text,
    at: m.ts,
  })),
  intel: (o.intel ?? []).map((x: any) => ({
    id: String(x.id),
    kind: x.kind,
    value: x.display,
    grade: `${x.reliability}${x.credibility}`,
    at: x.first_seen,
  })),
  bait: (o.bait ?? []).map((b: any, i: number) => ({
    id: String(i),
    kind: b.kind,
    label: b.label,
    value: b.value,
    triggered: b.kind === 'canary' && (o.canary_hits ?? 0) > 0,
  })),
});

/** POST /ops */
export function startOp(body: {
  mode: OpMode;
  transcript: string;
  scammer_email?: string;
  claimed_identity?: string | null;
}): Promise<StartOpResult> {
  return request<StartOpResult>('/ops', post(body), SLOW);
}

/** GET /ops/{id} */
export async function getOp(id: string): Promise<Operation> {
  return toOperation(await request<any>(`/ops/${encodeURIComponent(id)}`));
}

/** POST /ops/{id}/copilot. 409 (ApiError.status) if the op has ended or isn't in copilot mode. */
export function copilotReply(id: string, incoming: string): Promise<CopilotResult> {
  return request<CopilotResult>(`/ops/${encodeURIComponent(id)}/copilot`, post({ incoming }), SLOW);
}

/** POST /ops/{id}/end */
export function endOp(id: string): Promise<EndOpResult> {
  return request<EndOpResult>(`/ops/${encodeURIComponent(id)}/end`, { method: 'POST' }, SLOW);
}

/** GET /dossier/{id} */
export function getDossier(id: string): Promise<Dossier> {
  return request<Dossier>(`/dossier/${encodeURIComponent(id)}`);
}

/** GET /board */
export function getBoard(): Promise<Board> {
  return request<Board>('/board');
}

/** GET /board/search?q= */
export function searchBoard(q: string): Promise<{ matches: BoardMatch[] }> {
  return request<{ matches: BoardMatch[] }>(`/board/search?q=${encodeURIComponent(q)}`);
}

/** Test hook only: lets tests drive the timeout path. Not for screens. */
export const __request = request;
