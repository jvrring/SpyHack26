import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Input, Panel, T } from '@/components/ui';
import { VerdictCard } from '@/components/verdict-card';
import { Colors, Spacing } from '@/constants/theme';
import { analyse, startOp } from '@/lib/api';
import { useStore } from '@/lib/store';
import { verify } from '@/lib/tradecraft.mock';
import type { Contact, Verdict, VerdictKind } from '@/lib/types';

const HAPTIC: Record<VerdictKind, Haptics.NotificationFeedbackType> = {
  verified: Haptics.NotificationFeedbackType.Success,
  impostor: Haptics.NotificationFeedbackType.Error,
  suspicious: Haptics.NotificationFeedbackType.Warning,
  clear: Haptics.NotificationFeedbackType.Success,
};

/** Verdict logic from DEVPLAN: signature → impersonation → risk. */
async function checkMessage(text: string, contacts: Contact[]): Promise<Verdict> {
  const base = { id: `v${Date.now()}`, text, checkedAt: new Date().toISOString() };

  const sig = verify(text, contacts);
  if (sig.valid) return { ...base, kind: 'verified', signer: sig.signer };

  const analysis = await analyse(text, contacts.map(({ name, role }) => ({ name, role })));
  if (analysis.matched_contact) return { ...base, kind: 'impostor', analysis };
  return { ...base, kind: analysis.risk_score >= 50 ? 'suspicious' : 'clear', analysis };
}

export default function CheckScreen() {
  const { contacts, addVerdict } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [turning, setTurning] = useState(false);

  async function paste() {
    const s = await Clipboard.getStringAsync();
    if (s) {
      setText(s);
      setVerdict(null);
    }
  }

  async function run() {
    setBusy(true);
    setVerdict(null);
    try {
      const v = await checkMessage(text, contacts);
      setVerdict(v);
      addVerdict(v);
      Haptics.notificationAsync(HAPTIC[v.kind]);
    } finally {
      setBusy(false);
    }
  }

  async function turn() {
    if (!verdict) return;
    setTurning(true);
    try {
      await startOp(verdict.text);
      router.navigate('/ops');
    } finally {
      setTurning(false);
    }
  }

  return (
    <Screen title="INTERCEPT" code="FILE 02 // CHECK A MESSAGE">
      <Panel label="Intercepted message" right={<Paste onPress={paste} />}>
        <Input
          multiline
          value={text}
          onChangeText={(t) => {
            setText(t);
            setVerdict(null);
          }}
          placeholder="Paste a message you've received…"
        />
        <Button title={busy ? 'Decrypting…' : 'Run check'} onPress={run} loading={busy} disabled={!text.trim()} />
      </Panel>

      {busy && (
        <View style={styles.busy}>
          <T variant="type" color={Colors.textDim}>
            Checking signatures… consulting the Station…
          </T>
        </View>
      )}

      {verdict && <VerdictCard verdict={verdict} onTurn={turning ? undefined : turn} />}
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
  busy: { alignItems: 'center', paddingVertical: Spacing.three },
});
