import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Screen } from '@/components/screen';
import { Button, Divider, Input, Panel, Stamp, T } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { ApiError, copilotReply, endOp, getOp } from '@/lib/api';
import { elapsed, timeAgo } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { CopilotResult, Operation } from '@/lib/types';

const POLL_MS = 2000;

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export default function OpsScreen() {
  const { currentOpId } = useStore();
  const [op, setOp] = useState<Operation | null>(null);
  const [lost, setLost] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Copilot box
  const [incoming, setIncoming] = useState('');
  const [sending, setSending] = useState(false);
  const [suggestion, setSuggestion] = useState<CopilotResult | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // End operation
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  // A new operation was turned: drop everything from the previous one (reset during render).
  const [shownOpId, setShownOpId] = useState(currentOpId);
  if (shownOpId !== currentOpId) {
    setShownOpId(currentOpId);
    setOp(null);
    setLost(false);
    setIncoming('');
    setSuggestion(null);
    setCopilotError(null);
    setEndError(null);
  }

  // Poll the operation every 2s until it has ended. Restarts when the op id changes.
  useEffect(() => {
    if (!currentOpId) return;

    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const o = await getOp(currentOpId);
        if (!alive) return;
        setOp(o);
        setLost(false);
        if (o.status === 'ended') return; // stop polling
      } catch {
        if (!alive) return;
        setLost(true); // keep the last good state on screen
      }
      timer = setTimeout(load, POLL_MS);
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [currentOpId]);

  // Tick the time-wasted timer only while the operation is active, so it freezes once ended.
  const active = op?.status === 'active';
  useEffect(() => {
    if (!active) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [active]);

  /** Fetch the op once, outside the poll loop (e.g. straight after a copilot reply). */
  async function refresh(id: string) {
    try {
      const o = await getOp(id);
      if (o.id === currentOpId) setOp(o);
    } catch {
      // the poll loop will report lost contact
    }
  }

  async function paste() {
    const s = await Clipboard.getStringAsync();
    if (s) setIncoming(s);
  }

  async function sendReply() {
    if (!op || !incoming.trim()) return;
    setSending(true);
    setCopilotError(null);
    setCopied(false);
    try {
      const r = await copilotReply(op.id, incoming.trim());
      setSuggestion(r);
      setIncoming('');
      refresh(op.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setCopilotError('This operation has ended. No more replies can be suggested.');
        refresh(op.id);
      } else {
        setCopilotError(errorText(e));
      }
    } finally {
      setSending(false);
    }
  }

  async function copySuggestion() {
    if (!suggestion) return;
    await Clipboard.setStringAsync(suggestion.suggested_reply);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function endOperation() {
    if (!op) return;
    setEnding(true);
    setEndError(null);
    try {
      const { dossier_id } = await endOp(op.id);
      refresh(op.id);
      router.push(`/dossier/${dossier_id}`);
    } catch (e) {
      setEndError(errorText(e));
    } finally {
      setEnding(false);
    }
  }

  if (!currentOpId) {
    return (
      <Screen title="OPERATIONS" code="FILE 04 // DOUBLE AGENT">
        <T variant="small">No active operation. Turn an impostor from the Check tab.</T>
      </Screen>
    );
  }

  if (!op) {
    return (
      <Screen title="OPERATIONS" code="FILE 04 // DOUBLE AGENT">
        <T variant="small">
          {lost ? 'Lost contact with the Station. Retrying…' : 'Contacting the Station…'}
        </T>
      </Screen>
    );
  }

  const title = op.codename || `OPERATION ${op.id.slice(0, 6).toUpperCase()}`;

  return (
    <Screen title="OPERATIONS" code="FILE 04 // DOUBLE AGENT">
      {lost && (
        <T variant="small" color={Colors.suspicious}>
          Lost contact with the Station. Retrying…
        </T>
      )}

      <Panel>
        <View style={styles.opHeader}>
          <View style={{ gap: 2, flex: 1 }}>
            <T variant="type">{title}</T>
            <T variant="small">{`${op.mode.toUpperCase()} MODE · ${op.status.toUpperCase()} · ${op.turns} TURNS`}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="label">Time wasted</T>
            <T style={[styles.timer, !active && { color: Colors.textDim }]}>{elapsed(op.started_at, now)}</T>
          </View>
        </View>
      </Panel>

      {op.mode === 'copilot' && active && (
        <Panel label="Paste their reply" right={<Paste onPress={paste} />}>
          <Input
            multiline
            value={incoming}
            onChangeText={setIncoming}
            placeholder="Paste the scammer's latest message…"
          />
          <Button
            title={sending ? 'Drafting reply…' : 'Suggest a reply'}
            onPress={sendReply}
            loading={sending}
            disabled={!incoming.trim()}
          />
          {copilotError && <T variant="small" color={Colors.red}>{copilotError}</T>}
        </Panel>
      )}

      {op.mode === 'copilot' && !active && copilotError && (
        <T variant="small" color={Colors.red}>{copilotError}</T>
      )}

      {suggestion && (
        <Panel label="Suggested reply">
          <T variant="type" selectable>{suggestion.suggested_reply}</T>
          <Button title={copied ? 'Copied' : 'Copy'} variant="ghost" onPress={copySuggestion} />
          {suggestion.stop && (
            <T variant="small" color={Colors.suspicious}>
              {`Stop here: ${suggestion.stop_reason ?? 'the agent recommends ending the operation.'}`}
            </T>
          )}
        </Panel>
      )}

      {active ? (
        <View style={{ gap: Spacing.two }}>
          <Button title={ending ? 'Ending…' : 'End operation'} variant="ghost" onPress={endOperation} loading={ending} />
          {endError && <T variant="small" color={Colors.red}>{endError}</T>}
        </View>
      ) : op.dossier_id ? (
        <Button title="Open case file" onPress={() => router.push(`/dossier/${op.dossier_id}`)} />
      ) : null}

      <Panel label="Intel captured" right={<T variant="label">{op.intel.length}</T>}>
        {op.intel.length === 0 && <T variant="small">Nothing yet.</T>}
        {op.intel.map((i, idx) => (
          <Animated.View key={i.id} entering={FadeInDown.delay(idx * 80)} style={styles.intel}>
            <Stamp text={i.grade} size={12} rotate={0} color={/^[AB]/.test(i.grade) ? Colors.verified : Colors.suspicious} />
            <View style={{ flex: 1 }}>
              <T variant="label">{i.kind.replace(/_/g, ' ')}</T>
              <T>{i.value}</T>
            </View>
            <T variant="small">{timeAgo(i.at)}</T>
          </Animated.View>
        ))}
      </Panel>

      <Panel label="Bait deployed" right={op.canary_hits > 0 ? <T variant="label" color={Colors.red}>{`${op.canary_hits} hits`}</T> : undefined}>
        {op.bait.map((b, idx) => {
          const hot = b.kind === 'canary' && b.triggered;
          return (
            <View key={b.id}>
              {idx > 0 && <Divider />}
              <View style={[styles.bait, hot && styles.baitHot]}>
                <View style={{ flex: 1 }}>
                  <T variant="label" color={hot ? Colors.red : undefined}>{b.label}</T>
                  <T selectable>{b.value}</T>
                </View>
                {hot ? (
                  <Stamp text="● Triggered" size={12} rotate={-4} color={Colors.red} />
                ) : (
                  <T variant="label" color={b.triggered ? Colors.red : Colors.textFaint}>
                    {b.triggered ? '● Triggered' : '○ Waiting'}
                  </T>
                )}
              </View>
            </View>
          );
        })}
      </Panel>

      <Panel label="Transcript">
        {op.messages.map((m) => {
          const agent = m.from === 'agent';
          return (
            <View key={m.id} style={[styles.msg, agent ? styles.msgAgent : styles.msgScammer]}>
              <T variant="label" color={agent ? Colors.verified : Colors.red}>
                {agent ? 'Our agent' : 'Target'} · {timeAgo(m.at)}
              </T>
              <T variant="type">{m.body}</T>
            </View>
          );
        })}
      </Panel>
    </Screen>
  );
}

function Paste({ onPress }: { onPress: () => void }) {
  return (
    <T variant="label" color={Colors.red} onPress={onPress} suppressHighlighting>
      [ PASTE ]
    </T>
  );
}

const styles = StyleSheet.create({
  opHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  timer: { fontFamily: Fonts.monoBold, fontSize: 28, color: Colors.red },
  intel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  bait: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.one },
  baitHot: {
    paddingHorizontal: Spacing.two,
    borderLeftWidth: 3,
    borderLeftColor: Colors.red,
    backgroundColor: Colors.panelAlt,
  },
  msg: { padding: Spacing.three, gap: Spacing.one, borderLeftWidth: 2, backgroundColor: Colors.panelAlt },
  msgAgent: { borderLeftColor: Colors.verified, marginLeft: Spacing.four },
  msgScammer: { borderLeftColor: Colors.red, marginRight: Spacing.four },
});
