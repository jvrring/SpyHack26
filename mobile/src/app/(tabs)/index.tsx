import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Divider, Panel, Row, T } from '@/components/ui';
import { VERDICT_META } from '@/components/verdict-card';
import { Colors, Spacing } from '@/constants/theme';
import { timeAgo } from '@/lib/format';
import { useStore } from '@/lib/store';

export default function StationScreen() {
  const { contacts, contactsError, reloadContacts, verdicts } = useStore();

  return (
    <Screen title="STATION" code="TRADECRAFT // HQ">
      <T variant="type" color={Colors.textDim}>
        Don&apos;t judge it. Verify it.
      </T>

      <View style={styles.actions}>
        <Button title="Check" onPress={() => router.navigate('/check')} style={styles.action} />
        <Button title="Sign" onPress={() => router.navigate('/sign')} style={styles.action} />
      </View>
      <View style={styles.actions}>
        <Button title="Pair" variant="ghost" onPress={() => router.push('/pair')} style={styles.action} />
        <Button title="Bona fides" variant="ghost" onPress={() => router.push('/bonafides')} style={styles.action} />
      </View>

      <Panel label={`Trusted contacts (${contacts.length})`}>
        {!contactsError && contacts.length === 0 && <T variant="small">Tap Pair to add your first trusted contact.</T>}
        {contactsError && (
          <>
            <T variant="small" color={Colors.impostor}>{contactsError}</T>
            <Button title="Retry" variant="ghost" onPress={reloadContacts} />
          </>
        )}
        {contacts.map((c, i) => (
          <View key={c.id}>
            {i > 0 && <Divider />}
            <Row
              title={c.name}
              subtitle={c.role}
              right={<T variant="label" color={Colors.verified}>Paired</T>}
            />
          </View>
        ))}
      </Panel>

      <Panel label="Recent intercepts">
        {verdicts.length === 0 && <T variant="small">Nothing checked yet.</T>}
        {verdicts.map((v, i) => {
          const meta = VERDICT_META[v.kind];
          return (
            <View key={v.id}>
              {i > 0 && <Divider />}
              <Row
                title={v.text}
                subtitle={timeAgo(v.checkedAt)}
                right={
                  <T variant="label" color={meta.color}>
                    {`${meta.glyph} ${meta.stamp}`}
                  </T>
                }
              />
            </View>
          );
        })}
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1 },
});
