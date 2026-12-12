/**
 * Screen shell: black background, CRT scanlines, classified header, scrolling body.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';

import { Stamp, T } from './ui';

const LINE_GAP = 4;
const LINE_COUNT = 300; // enough to cover tall phones

export function Scanlines() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: LINE_COUNT }, (_, i) => (
        <View key={i} style={[styles.line, { top: i * LINE_GAP }]} />
      ))}
    </View>
  );
}

export function Screen({
  title,
  code,
  children,
  modal,
  scroll = true,
}: {
  title: string;
  code?: string; // small reference line under the title, e.g. "FILE 07 // CHECK"
  children: ReactNode;
  modal?: boolean;
  scroll?: boolean;
}) {
  const header = (
    <View style={styles.header}>
      <View style={styles.headerTop}>
        {code ? <T variant="label">{code}</T> : <View />}
        {modal ? (
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <T variant="label" color={Colors.red}>
              [ CLOSE ]
            </T>
          </Pressable>
        ) : (
          <Stamp text="Classified" size={11} rotate={4} />
        )}
      </View>
      <T variant="title">{title}</T>
      <View style={styles.rule} />
    </View>
  );

  return (
    <View style={styles.root}>
      <SafeAreaView edges={modal ? ['bottom'] : ['top']} style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.body, modal && { paddingTop: Spacing.four }]}
            keyboardShouldPersistTaps="handled">
            {header}
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.body, { flex: 1 }, modal && { paddingTop: Spacing.four }]}>
            {header}
            {children}
          </View>
        )}
      </SafeAreaView>
      <Scanlines />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  body: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  header: { gap: Spacing.two, marginBottom: Spacing.one },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rule: { height: 2, backgroundColor: Colors.red, marginTop: Spacing.one },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: Colors.scanline,
  },
});
