import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Screen } from '@/components/screen';
import { Button, Chip, Input, Panel, Stamp, T } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useStore } from '@/lib/store';
import { sign, type Mode } from '@/lib/tradecraft';

export default function SignScreen() {
  const { contacts } = useStore();
  const [contactId, setContactId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<Mode>('ink');
  const [signed, setSigned] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const contact = contacts.find((c) => c.id === contactId) ?? contacts[0];

  async function signAndCopy() {
    if (!contact) return;
    setSigned(null);
    setError(null);
    try {
      const out = sign(text, contact.secret, mode);
      if (!await Clipboard.setStringAsync(out)) throw new Error('Could not copy the message.');
      setSigned(out);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign and copy the message.');
    }
  }

  return (
    <Screen title="INVISIBLE INK" code="FILE 03 // SIGN A MESSAGE">
      <Panel label="Recipient">
        {contacts.length === 0 ? (
          <>
            <T variant="small">No paired contacts yet. Pair someone before signing a message.</T>
            <Button title="Pair a contact" variant="ghost" onPress={() => router.push('/pair')} />
          </>
        ) : (
          <View style={styles.chips}>
            {contacts.map((c) => (
              <Chip
                key={c.id}
                label={`${c.name} · ${c.role}`}
                selected={c.id === contact?.id}
                onPress={() => {
                  setContactId(c.id);
                  setError(null);
                  setSigned(null);
                }}
              />
            ))}
          </View>
        )}
      </Panel>

      <Panel label="Message">
        <Input
          multiline
          value={text}
          onChangeText={(t) => {
            setText(t);
            setError(null);
            setSigned(null);
          }}
          placeholder="Can you pick me up at 6?"
        />
        <View style={styles.chips}>
          {(['ink', 'code'] as const).map((m) => (
            <Chip
              key={m}
              label={m === 'ink' ? 'Invisible ink' : 'Visible code'}
              selected={m === mode}
              onPress={() => {
                setMode(m);
                setError(null);
                setSigned(null);
              }}
            />
          ))}
        </View>
        <T variant="small">Use a visible code if the channel removes invisible ink.</T>
        <Button title="Sign & copy" onPress={signAndCopy} disabled={!text.trim() || !contact} />
        {error && <T variant="small" color={Colors.impostor}>{error}</T>}
      </Panel>

      {signed && (
        <Animated.View entering={FadeIn.duration(250)}>
          <Panel label="Copied to clipboard" style={{ borderColor: Colors.verified }}>
            <Stamp text="Sealed" color={Colors.verified} />
            <T variant="small">Paste it into iMessage, WhatsApp, SMS or email. {contact?.name} can verify it.</T>
            <T selectable>{signed}</T>
          </Panel>
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
