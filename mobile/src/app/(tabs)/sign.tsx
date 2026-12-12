import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Screen } from '@/components/screen';
import { Button, Chip, Input, Panel, Stamp, T } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useStore } from '@/lib/store';
import { sign } from '@/lib/tradecraft.mock';

export default function SignScreen() {
  const { contacts } = useStore();
  const [contactId, setContactId] = useState<string | null>(contacts[0]?.id ?? null);
  const [text, setText] = useState('');
  const [signed, setSigned] = useState<string | null>(null);

  const contact = contacts.find((c) => c.id === contactId);

  async function signAndCopy() {
    if (!contact) return;
    const out = sign(text, contact);
    await Clipboard.setStringAsync(out);
    setSigned(out);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  return (
    <Screen title="INVISIBLE INK" code="FILE 03 // SIGN A MESSAGE">
      <Panel label="Recipient">
        <View style={styles.chips}>
          {contacts.map((c) => (
            <Chip
              key={c.id}
              label={`${c.name} · ${c.role}`}
              selected={c.id === contactId}
              onPress={() => {
                setContactId(c.id);
                setSigned(null);
              }}
            />
          ))}
        </View>
      </Panel>

      <Panel label="Message">
        <Input
          multiline
          value={text}
          onChangeText={(t) => {
            setText(t);
            setSigned(null);
          }}
          placeholder="Can you pick me up at 6?"
        />
        <Button title="Sign & copy" onPress={signAndCopy} disabled={!text.trim() || !contact} />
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
