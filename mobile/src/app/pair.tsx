import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Chip, Input, Panel, T } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useStore } from '@/lib/store';

/**
 * Brush pass. QR display/scanning and the real key exchange come from P1's
 * lib/tradecraft.ts (pairPayload / completePair). For now: manual fallback.
 */
export default function PairScreen() {
  const { addContact } = useStore();
  const [mode, setMode] = useState<'show' | 'scan'>('show');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [code, setCode] = useState('');

  function complete() {
    addContact({ id: `c${Date.now()}`, name: name.trim(), role: role.trim(), pairedAt: new Date().toISOString() });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  }

  return (
    <Screen title="BRUSH PASS" code="FILE 01 // PAIR A CONTACT" modal>
      <View style={styles.tabs}>
        <Chip label="My code" selected={mode === 'show'} onPress={() => setMode('show')} />
        <Chip label="Scan theirs" selected={mode === 'scan'} onPress={() => setMode('scan')} />
      </View>

      {mode === 'show' ? (
        <Panel label="Show this to your contact">
          <View style={styles.qr}>
            <T variant="label">QR code here</T>
            <T variant="small">(waiting on pairPayload() from P1)</T>
          </View>
          <T variant="small">Meet in person. Each of you scans the other&apos;s code.</T>
        </Panel>
      ) : (
        <Panel label="Their details">
          <View style={styles.qr}>
            <T variant="label">Camera here</T>
            <T variant="small">(expo-camera + completePair())</T>
          </View>
          <Input value={code} onChangeText={setCode} placeholder="…or paste their pairing code" autoCapitalize="none" />
          <Input value={name} onChangeText={setName} placeholder="Name (e.g. Jack)" />
          <Input value={role} onChangeText={setRole} placeholder="Role (e.g. Son)" />
          <Button title="Complete pairing" onPress={complete} disabled={!name.trim() || !role.trim()} />
        </Panel>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: Spacing.two },
  qr: {
    aspectRatio: 1,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
});
