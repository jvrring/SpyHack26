/**
 * The verdict: big stamped result, "Why?" evidence, and the Turn them action.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { Colors, Spacing } from '@/constants/theme';
import type { Verdict, VerdictKind } from '@/lib/types';

import { Button, Divider, Panel, Stamp, T } from './ui';

export const VERDICT_META: Record<VerdictKind, { color: string; stamp: string; glyph: string }> = {
  verified: { color: Colors.verified, stamp: 'Verified', glyph: '✓' },
  impostor: { color: Colors.impostor, stamp: 'Impostor', glyph: '✕' },
  suspicious: { color: Colors.suspicious, stamp: 'Suspicious', glyph: '!' },
  clear: { color: Colors.clear, stamp: 'No threat found', glyph: '–' },
};

function headline(v: Verdict): string {
  switch (v.kind) {
    case 'verified':
      return `Signed by ${v.signer?.name ?? 'a paired contact'}. Message unaltered.`;
    case 'impostor':
      return `Claims to be ${v.analysis?.matched_contact ?? 'a contact'}. No valid signature.`;
    case 'suspicious':
      return `Unknown sender. Risk ${v.analysis?.risk_score ?? '?'}/100.`;
    case 'clear':
      return 'Unsigned, but no manipulation tactics found.';
  }
}

export function VerdictCard({ verdict, onTurn }: { verdict: Verdict; onTurn?: () => void }) {
  const [open, setOpen] = useState(false);
  const meta = VERDICT_META[verdict.kind];
  const a = verdict.analysis;
  const canTurn = verdict.kind === 'impostor' || verdict.kind === 'suspicious';

  return (
    <Animated.View entering={FadeIn.duration(250)}>
      <Panel style={{ borderColor: meta.color }}>
        <Animated.View entering={ZoomIn.duration(350).delay(100)} style={styles.stampWrap}>
          <Stamp text={`${meta.glyph} ${meta.stamp}`} color={meta.color} size={26} rotate={-6} />
        </Animated.View>

        <T variant="type">{headline(verdict)}</T>

        {a && (
          <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8}>
            <T variant="label" color={meta.color}>
              {open ? '▾ Why?' : '▸ Why?'}
            </T>
          </Pressable>
        )}

        {a && open && (
          <View style={styles.why}>
            <T variant="small">{a.explanation}</T>
            <Divider />
            <Evidence label="Claimed identity" value={a.claimed_identity ?? '—'} />
            <Evidence label="Request" value={a.request_type} />
            <Evidence label="Tactics" value={a.tactics.join(', ') || '—'} />
            {a.urls.length > 0 && <Evidence label="Links" value={a.urls.join(', ')} />}
            {a.board_matches.length > 0 && <Evidence label="Threat Board" value={a.board_matches.join(', ')} />}
            <RiskBar score={a.risk_score} color={meta.color} />
          </View>
        )}

        {canTurn && onTurn && <Button title="Turn them →" onPress={onTurn} />}
      </Panel>
    </Animated.View>
  );
}

function Evidence({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.evidence}>
      <T variant="label" style={{ width: 120 }}>
        {label}
      </T>
      <T variant="small" color={Colors.text} style={{ flex: 1 }}>
        {value}
      </T>
    </View>
  );
}

function RiskBar({ score, color }: { score: number; color: string }) {
  return (
    <View style={{ gap: Spacing.one }}>
      <T variant="label">Risk score {score}/100</T>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${score}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stampWrap: { alignSelf: 'center', paddingVertical: Spacing.two },
  why: { gap: Spacing.two },
  evidence: { flexDirection: 'row', gap: Spacing.two },
  barTrack: { height: 6, backgroundColor: Colors.panelAlt },
  barFill: { height: 6 },
});
