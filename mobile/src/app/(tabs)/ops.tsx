import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Screen } from '@/components/screen';
import { Divider, Panel, Stamp, T } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { getOp } from '@/lib/api';
import { elapsed, timeAgo } from '@/lib/format';
import type { Operation } from '@/lib/types';

const POLL_MS = 2000;

export default function OpsScreen() {
  const [op, setOp] = useState<Operation | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Poll the operation every 2s (DEVPLAN), tick the timer every 1s.
  useEffect(() => {
    let alive = true;
    const load = () => getOp('current').then((o) => alive && setOp(o));
    load();
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);

  if (!op) {
    return (
      <Screen title="OPERATIONS" code="FILE 04 // DOUBLE AGENT">
        <T variant="small">No active operation. Turn an impostor from the Check tab.</T>
      </Screen>
    );
  }

  return (
    <Screen title="OPERATIONS" code="FILE 04 // DOUBLE AGENT">
      <Panel>
        <View style={styles.opHeader}>
          <View style={{ gap: 2, flex: 1 }}>
            <T variant="type">{op.codename}</T>
            <T variant="small">{`${op.mode.toUpperCase()} MODE · ${op.status.toUpperCase()}`}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="label">Time wasted</T>
            <T style={styles.timer}>{elapsed(op.started_at, now)}</T>
          </View>
        </View>
      </Panel>

      <Panel label="Intel captured" right={<T variant="label">{op.intel.length}</T>}>
        {op.intel.map((i, idx) => (
          <Animated.View key={i.id} entering={FadeInDown.delay(idx * 80)} style={styles.intel}>
            <Stamp text={i.grade} size={12} rotate={0} color={i.grade.startsWith('A') ? Colors.verified : Colors.suspicious} />
            <View style={{ flex: 1 }}>
              <T variant="label">{i.kind.replace('_', ' ')}</T>
              <T>{i.value}</T>
            </View>
            <T variant="small">{timeAgo(i.at)}</T>
          </Animated.View>
        ))}
      </Panel>

      <Panel label="Bait deployed">
        {op.bait.map((b, idx) => (
          <View key={b.id}>
            {idx > 0 && <Divider />}
            <View style={styles.bait}>
              <View style={{ flex: 1 }}>
                <T variant="label">{b.label}</T>
                <T>{b.value}</T>
              </View>
              <T variant="label" color={b.triggered ? Colors.red : Colors.textFaint}>
                {b.triggered ? '● Triggered' : '○ Waiting'}
              </T>
            </View>
          </View>
        ))}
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

const styles = StyleSheet.create({
  opHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  timer: { fontFamily: Fonts.monoBold, fontSize: 28, color: Colors.red },
  intel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  bait: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.one },
  msg: { padding: Spacing.three, gap: Spacing.one, borderLeftWidth: 2, backgroundColor: Colors.panelAlt },
  msgAgent: { borderLeftColor: Colors.verified, marginLeft: Spacing.four },
  msgScammer: { borderLeftColor: Colors.red, marginRight: Spacing.four },
});
