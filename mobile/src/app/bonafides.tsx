import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Screen } from '@/components/screen';
import { Button, Chip, Panel, T } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useStore } from '@/lib/store';
import { bonafides } from '@/lib/tradecraft';

export default function BonafidesScreen() {
  const { contacts } = useStore();
  const [contactId, setContactId] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const contact = contacts.find((c) => c.id === contactId) ?? contacts[0];
  const phrases = contact ? bonafides(contact.secret, now) : null;

  return (
    <Screen title="BONA FIDES" code="FILE 06 // CHALLENGE A CALLER" modal>
      <Panel label="Who claims to be calling?">
        {contacts.length === 0 ? (
          <>
            <T variant="small">No paired contacts yet. Pair someone before challenging a caller.</T>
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
                  setReveal(false);
                }}
              />
            ))}
          </View>
        )}
      </Panel>

      {phrases && contact && (
        <Animated.View entering={FadeIn} style={{ gap: Spacing.three }}>
          <Panel label="Say this">
            <T variant="type" style={styles.phrase}>
              “{phrases.challenge}”
            </T>
          </Panel>

          <Panel label={`${contact.name} must answer`}>
            {reveal ? (
              <T variant="type" style={styles.phrase} color={Colors.verified}>
                “{phrases.countersign}”
              </T>
            ) : (
              <Button title="Reveal counter-sign" variant="ghost" onPress={() => setReveal(true)} />
            )}
            <T variant="small">
              Phrases rotate every hour. A cloned voice has no way of knowing the answer.
            </T>
          </Panel>
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  phrase: { fontSize: 22, lineHeight: 30, textAlign: 'center' },
});
