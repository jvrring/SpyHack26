/**
 * Adapter: Jarad's checkMessage() result (lib/tradecraft) → the app's Verdict (lib/types).
 * Type-only imports, so this file runs under plain node/tsx in tests.
 */
import type { checkMessage } from '@/lib/tradecraft';
import type { Verdict, VerdictKind } from '@/lib/types';

export type CheckResult = Awaited<ReturnType<typeof checkMessage>>;

/** The backend sends matched_contact as `{name, role}`; older code sends the name. */
function contactName(m: unknown): string | null {
  if (typeof m === 'string') return m.trim() || null;
  if (m && typeof m === 'object' && 'name' in m && typeof m.name === 'string') return m.name.trim() || null;
  return null;
}

function indicatorText(x: unknown): string {
  if (typeof x === 'string') return x;
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    const v = o.display ?? o.value ?? o.indicator;
    if (typeof v === 'string') return v;
  }
  return String(x);
}

function boardMatchText(m: unknown): string {
  if (typeof m === 'string') return m;
  if (m && typeof m === 'object') {
    const o = m as Record<string, unknown>;
    return `${o.campaign ?? '?'}: ${o.indicator ?? '?'}`;
  }
  return String(m);
}

export function toVerdict(r: CheckResult, text: string): Verdict {
  const base = { id: `v${Date.now()}`, text, checkedAt: new Date().toISOString() };

  if (r.status === 'VERIFIED') {
    const { name, role } = r.signer;
    return { ...base, kind: 'verified', signer: { id: `${name}|${role}`, name, role, pairedAt: new Date().toISOString() } };
  }

  if (r.status === 'UNCHECKED') {
    return {
      ...base,
      kind: 'clear',
      analysis: {
        claimed_identity: null,
        matched_contact: null,
        request_type: 'unknown',
        tactics: [],
        urls: [],
        indicators: [],
        board_matches: [],
        risk_score: 0,
        explanation: "Couldn't reach the Station. Unverified.",
      },
    };
  }

  const a = r.analysis;
  return {
    ...base,
    kind: r.status.toLowerCase() as VerdictKind,
    analysis: {
      claimed_identity: a.claimed_identity ?? null,
      matched_contact: contactName(a.matched_contact as unknown),
      request_type: a.request_type ?? 'unknown',
      tactics: a.tactics ?? [],
      urls: a.urls ?? [],
      indicators: (a.indicators ?? []).map(indicatorText),
      board_matches: (a.board_matches ?? []).map(boardMatchText),
      risk_score: Number.isFinite(a.risk_score) ? a.risk_score : 0,
      explanation: a.explanation ?? '',
    },
  };
}
