import * as Haptics from 'expo-haptics';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Fonts, Spacing } from '@/constants/theme';

const TABS: Record<string, { label: string; glyph: string }> = {
  index: { label: 'Station', glyph: '◉' },
  check: { label: 'Check', glyph: '⌕' },
  sign: { label: 'Sign', glyph: '✒' },
  ops: { label: 'Ops', glyph: '◎' },
  warroom: { label: 'War Room', glyph: '▦' },
};

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, Spacing.two) }]}>
      {state.routes.map((route, i) => {
        const meta = TABS[route.name];
        if (!meta) return null;
        const focused = state.index === i;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={() => {
              if (focused) return;
              Haptics.selectionAsync();
              navigateToTab(route.key);
            }}
            style={[styles.tab, focused && styles.tabFocused]}>
            <Text style={[styles.glyph, focused && { color: Colors.red }]}>{meta.glyph}</Text>
            <Text style={[styles.label, focused && { color: Colors.text }]} numberOfLines={1}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="check" />
      <Tabs.Screen name="sign" />
      <Tabs.Screen name="ops" />
      <Tabs.Screen name="warroom" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: Colors.panel,
    borderTopWidth: 1,
    borderTopColor: Colors.borderStrong,
    paddingTop: Spacing.two,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: Spacing.one,
    borderTopWidth: 2,
    borderTopColor: 'transparent',
    marginTop: -Spacing.two - 1,
    paddingTop: Spacing.two + 2,
  },
  tabFocused: { borderTopColor: Colors.red },
  glyph: { fontSize: 18, color: Colors.textFaint },
  label: {
    fontFamily: Fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: Colors.textFaint,
  },
});
