import { isRunningInExpoGo } from 'expo';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Chip, Input, Panel, T } from '@/components/ui';
import { VerdictCard } from '@/components/verdict-card';
import { Colors, Spacing } from '@/constants/theme';
import { startOp } from '@/lib/api';
import { useStore } from '@/lib/store';
import { checkMessage } from '@/lib/tradecraft';
import type { OpMode, Verdict, VerdictKind } from '@/lib/types';
import { useSharedMessage } from '@/lib/useSharedMessage';
import { toVerdict } from '@/lib/verdict';

/** Flip to true once Zhang confirms the email agent works end to end. */
const EMAIL_ENABLED = false;

const NATIVE_ANDROID = Platform.OS === 'android' && !isRunningInExpoGo();

const HAPTIC: Record<VerdictKind, Haptics.NotificationFeedbackType> = {
  verified: Haptics.NotificationFeedbackType.Success,
  impostor: Haptics.NotificationFeedbackType.Error,
  suspicious: Haptics.NotificationFeedbackType.Warning,
  clear: Haptics.NotificationFeedbackType.Success,
};

function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : String(e);
}

export default function CheckScreen() {
  const { contacts, addVerdict, setCurrentOpId } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const [mode, setMode] = useState<OpMode>('copilot');
  const [email, setEmail] = useState('');
  const [turning, setTurning] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  useSharedMessage(useCallback((shared: string) => {
    setText(shared);
    setVerdict(null);
    setCheckError(null);
    setTurnError(null);
    setEmailError(null);
  }, []));

  async function openAlertSettings() {
    setAlertsError(null);
    try {
      await (await import('@/lib/alerts')).configureAlerts();
    } catch (e) {
      setAlertsError(errorText(e));
    }
  }

  function reset() {
    setVerdict(null);
    setCheckError(null);
    setTurnError(null);
    setEmailError(null);
  }

  async function paste() {
    const s = await Clipboard.getStringAsync();
    if (s) {
      setText(s);
      reset();
    }
  }

  async function run() {
    if (busy) return;
    setBusy(true);
    reset();
    try {
      // TODO(J3): store contacts gain `secret` once Jarad's vault contacts land; until then tsc flags this call.
      const r = await checkMessage(text, contacts);
      const v = toVerdict(r, text);
      setVerdict(v);
      addVerdict(v);
      Haptics.notificationAsync(HAPTIC[v.kind]);
    } catch (e) {
      setCheckError(`Couldn't reach the Station: ${errorText(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function turn(m: OpMode) {
    if (!verdict || turning) return;
    const scammerEmail = email.trim();
    setTurnError(null);
    setEmailError(null);
    if (m === 'email' && !scammerEmail) {
      setTurnError("Enter the scammer's email address first.");
      return;
    }
    setTurning(true);
    try {
      const res = await startOp({
        mode: m,
        transcript: verdict.text,
        scammer_email: m === 'email' ? scammerEmail : undefined,
        claimed_identity: verdict.analysis?.claimed_identity ?? null,
      });
      if (res.email_error) {
        setEmailError(res.email_error);
        return;
      }
      setCurrentOpId(res.op_id);
      router.navigate('/ops');
    } catch (e) {
      setTurnError(errorText(e));
    } finally {
      setTurning(false);
    }
  }

  function switchToCopilot() {
    setMode('copilot');
    turn('copilot');
  }

  const canTurn = verdict?.kind === 'impostor' || verdict?.kind === 'suspicious';

  return (
    <Screen title="INTERCEPT" code="FILE 02 // CHECK A MESSAGE">
      <Panel label="Intercepted message" right={<Paste onPress={paste} />}>
        <Input
          multiline
          value={text}
          onChangeText={(t) => {
            setText(t);
            reset();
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

      {checkError && (
        <Panel label="Check failed" style={{ borderColor: Colors.suspicious }}>
          <T variant="small" color={Colors.text}>
            {checkError}
          </T>
          <Button title="Retry" onPress={run} loading={busy} />
        </Panel>
      )}

      {verdict && canTurn && EMAIL_ENABLED && (
        <Panel label="How to turn them">
          <View style={styles.chips}>
            <Chip label="Copilot" selected={mode === 'copilot'} onPress={() => setMode('copilot')} />
            <Chip label="Email" selected={mode === 'email'} onPress={() => setMode('email')} />
          </View>
          {mode === 'email' && (
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder="Scammer's email address"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          )}
        </Panel>
      )}

      {verdict && <VerdictCard verdict={verdict} onTurn={turning ? undefined : () => turn(mode)} />}

      {turning && (
        <View style={styles.busy}>
          <T variant="type" color={Colors.textDim}>
            Briefing the double agent…
          </T>
        </View>
      )}

      {emailError && (
        <Panel label="Email failed" style={{ borderColor: Colors.suspicious }}>
          <T variant="small" color={Colors.text}>
            {emailError}
          </T>
          <Button title="Switch to copilot" onPress={switchToCopilot} loading={turning} />
        </Panel>
      )}

      {turnError && (
        <Panel label="Couldn't start the operation" style={{ borderColor: Colors.suspicious }}>
          <T variant="small" color={Colors.text}>
            {turnError}
          </T>
        </Panel>
      )}

      {NATIVE_ANDROID && (
        <Panel label="Auto-check">
          <T variant="small">
            Optional: grant notification access to check WhatsApp and SMS identity claims locally. Revoke access in
            Android settings to stop.
          </T>
          <Button title="Notification settings" variant="ghost" onPress={openAlertSettings} />
          {alertsError && <T variant="small" color={Colors.impostor}>{alertsError}</T>}
        </Panel>
      )}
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
  chips: { flexDirection: 'row', gap: Spacing.two },
});
