import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Chip, Divider, Panel, Stamp, T } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { getDossier } from '@/lib/api';
import type { Dossier, DossierIntel } from '@/lib/types';

/** Seconds → mm:ss, or h:mm:ss once past an hour. */
function duration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function kindLabel(kind: string): string {
  return kind.replace(/_/g, ' ');
}

function gradeColor(reliability: string): string {
  const r = reliability.trim().toUpperCase();
  return r === 'A' || r === 'B' ? Colors.verified : Colors.suspicious;
}

export default function CaseFileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showTranscript, setShowTranscript] = useState(false);

  // `attempt` bumps on Retry; the effect does the fetch so state is only set from async callbacks.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const fetchIt = id ? getDossier(id) : Promise.reject(new Error('No case file id.'));
    fetchIt
      .then((d) => {
        if (!cancelled) {
          setDossier(d);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  function retry() {
    setLoading(true);
    setError(null);
    setAttempt((n) => n + 1);
  }

  const code = dossier ? `FILE 07 // ${dossier.dossier_id.toUpperCase()}` : 'FILE 07';

  if (!dossier) {
    return (
      <Screen title="CASE FILE" code={code} modal>
        {loading ? (
          <Panel>
            <View style={styles.center}>
              <ActivityIndicator color={Colors.red} />
              <T variant="small">Pulling the file from the Station…</T>
            </View>
          </Panel>
        ) : (
          <Panel label="File unavailable">
            <T color={Colors.suspicious}>{error ?? 'Unknown error.'}</T>
            <Button title="Retry" onPress={retry} />
          </Panel>
        )}
      </Screen>
    );
  }

  const d = dossier;
  return (
    <Screen title="CASE FILE" code={code} modal>
      {/* Headline figures */}
      <Panel>
        <T variant="label">Time wasted</T>
        <T style={styles.big}>{duration(d.time_wasted_seconds)}</T>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <T variant="label">Turns</T>
            <T variant="type">{String(d.turns)}</T>
          </View>
          <View style={styles.stat}>
            <T variant="label">Canary hits</T>
            <T variant="type" color={d.canary_hits > 0 ? Colors.red : undefined}>
              {String(d.canary_hits)}
            </T>
          </View>
          {d.claimed_identity ? (
            <View style={styles.stat}>
              <T variant="label">Posed as</T>
              <T variant="type">{d.claimed_identity}</T>
            </View>
          ) : null}
        </View>
      </Panel>

      {/* Summary */}
      <Panel label="Summary">
        <T>{d.summary || 'No summary.'}</T>
        {d.wanted.length > 0 && (
          <View style={styles.group}>
            <T variant="label">They wanted</T>
            <View style={styles.chips}>
              {d.wanted.map((w, i) => (
                <Chip key={`w${i}`} label={w} />
              ))}
            </View>
          </View>
        )}
        {d.tactics.length > 0 && (
          <View style={styles.group}>
            <T variant="label">Tactics</T>
            <View style={styles.chips}>
              {d.tactics.map((t, i) => (
                <Chip key={`t${i}`} label={kindLabel(t)} />
              ))}
            </View>
          </View>
        )}
      </Panel>

      {/* Intel */}
      <Panel label="Intel" right={<T variant="small">{`${d.intel.length} items`}</T>}>
        {d.intel.length === 0 ? (
          <T variant="small">No intel recovered.</T>
        ) : (
          d.intel.map((item, i) => (
            <View key={`${item.kind}-${item.display}-${i}`} style={styles.group}>
              {i > 0 && <Divider />}
              <IntelRow item={item} />
            </View>
          ))
        )}
      </Panel>

      {/* Report */}
      <Panel label="Report to NCSC">
        <T variant="small">Pass the evidence on. It&apos;s free, and it helps get scam accounts and sites taken down.</T>
        <Button
          title="Forward to report@phishing.gov.uk"
          onPress={() => Linking.openURL('mailto:report@phishing.gov.uk')}
        />
        <Button title="Text 7726" variant="ghost" onPress={() => Linking.openURL('sms:7726')} />
      </Panel>

      {/* Transcript: the scammer's words, plain text only */}
      {d.timeline.length > 0 && (
        <Panel
          label="Transcript"
          right={
            <Pressable onPress={() => setShowTranscript((v) => !v)} hitSlop={12}>
              <T variant="label" color={Colors.red}>
                {showTranscript ? '[ HIDE ]' : `[ SHOW ${d.timeline.length} ]`}
              </T>
            </Pressable>
          }>
          {showTranscript &&
            d.timeline.map((m, i) => (
              <View key={`m${i}`} style={styles.msg}>
                <T variant="label" color={m.role === 'scammer' ? Colors.red : Colors.textDim}>
                  {m.role}
                </T>
                <T>{m.text}</T>
              </View>
            ))}
        </Panel>
      )}
    </Screen>
  );
}

function IntelRow({ item }: { item: DossierIntel }) {
  const graded = !!item.reliability?.trim() && !!item.credibility?.trim();
  const color = graded ? gradeColor(item.reliability) : Colors.textDim;
  const meta = [kindLabel(item.kind), `${item.count}×`];
  if (item.board_reports > 0) meta.push(`seen in ${item.board_reports} board reports`);

  return (
    <View style={styles.intel}>
      <View style={{ flex: 1, gap: 2 }}>
        <T>{item.kind === 'tactic' ? kindLabel(item.display) : item.display}</T>
        <T variant="small">{meta.join(' · ')}</T>
        {graded && item.grade_label ? (
          <T variant="small" color={color}>
            {item.grade_label}
          </T>
        ) : null}
      </View>
      {graded && <Stamp text={`${item.reliability}${item.credibility}`} color={color} rotate={-4} size={13} />}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.four },
  big: { fontFamily: Fonts.typewriter, fontSize: 48, color: Colors.red, letterSpacing: 3 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.four },
  stat: { gap: 2 },
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  intel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  msg: { gap: 2 },
});
