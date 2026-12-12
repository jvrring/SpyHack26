import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Screen } from '@/components/screen';
import { Button, Chip, Input, Panel, T } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useStore } from '@/lib/store';
import { completePairing, createPairingPayload } from '@/lib/vault';

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Pairing failed. Check the code and try again.';
}

export default function PairScreen() {
  const { reloadContacts } = useStore();
  const [mode, setMode] = useState<'show' | 'paste'>('show');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [payload, setPayload] = useState<string | null>(null);
  const [theirCode, setTheirCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchMode(next: 'show' | 'paste') {
    if (busy || next === mode) return;
    setError(null);
    setMode(next);
  }

  async function createCode() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setPayload(await createPairingPayload(name, role));
    } catch (cause) {
      setPayload(null);
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    if (!payload) return;
    setError(null);
    try {
      if (!await Clipboard.setStringAsync(payload)) throw new Error('Could not copy the code.');
      setCopied(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (cause) {
      setCopied(false);
      setError(message(cause));
    }
  }

  async function complete() {
    setBusy(true);
    setError(null);
    try {
      await completePairing(theirCode.trim());
      if (!await reloadContacts()) {
        setError('Contact saved, but the vault could not be reloaded. Retry on Station.');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="BRUSH PASS" code="FILE 01 // PAIR A CONTACT" modal>
      <View style={styles.tabs}>
        <Chip label="My code" selected={mode === 'show'} onPress={() => switchMode('show')} />
        <Chip label="Their code" selected={mode === 'paste'} onPress={() => switchMode('paste')} />
      </View>

      {mode === 'show' ? (
        <Panel label="Your pairing code">
          <Input
            value={name}
            editable={!busy}
            onChangeText={(value) => {
              setName(value);
              setPayload(null);
              setCopied(false);
            }}
            placeholder="Your name (e.g. Margaret)"
          />
          <Input
            value={role}
            editable={!busy}
            onChangeText={(value) => {
              setRole(value);
              setPayload(null);
              setCopied(false);
            }}
            placeholder="Your role (e.g. Mum)"
          />
          <Button
            title={payload ? 'Refresh code' : 'Create code'}
            onPress={createCode}
            loading={busy}
            disabled={!name.trim() || !role.trim()}
          />
          {payload && (
            <>
              <View style={styles.qr}>
                <QRCode value={payload} size={220} color={Colors.bg} backgroundColor={Colors.text} quietZone={8} />
              </View>
              <T variant="small">Exchange codes in person. Each of you must paste the other person’s code under Their code.</T>
              <Button title={copied ? 'Copied' : 'Copy code'} variant="ghost" onPress={copyCode} />
            </>
          )}
        </Panel>
      ) : (
        <Panel label="Paste their code">
          <Input
            multiline
            value={theirCode}
            editable={!busy}
            onChangeText={setTheirCode}
            placeholder='{"v":1,"type":"tradecraft.pairing",…}'
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button title="Complete pairing" onPress={complete} loading={busy} disabled={!theirCode.trim()} />
        </Panel>
      )}

      {error && (
        <Panel label="Pairing failed" style={styles.error}>
          <T variant="small" color={Colors.impostor}>{error}</T>
        </Panel>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: Spacing.two },
  qr: {
    alignSelf: 'center',
    padding: Spacing.two,
    backgroundColor: Colors.text,
  },
  error: { borderColor: Colors.impostor },
});
