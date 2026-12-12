/**
 * Tradecraft UI kit: text, panels, buttons, stamps, chips.
 */
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';

// ---------- Text ----------

type Variant = 'title' | 'heading' | 'body' | 'label' | 'small' | 'type';

export function T({
  variant = 'body',
  color,
  style,
  ...props
}: TextProps & { variant?: Variant; color?: string }) {
  return <Text {...props} style={[textStyles[variant], color ? { color } : null, style]} />;
}

const textStyles = StyleSheet.create({
  title: { fontFamily: Fonts.typewriter, fontSize: 30, color: Colors.text, letterSpacing: 2 },
  heading: { fontFamily: Fonts.monoBold, fontSize: 13, color: Colors.red, letterSpacing: 2, textTransform: 'uppercase' },
  body: { fontFamily: Fonts.mono, fontSize: 15, color: Colors.text, lineHeight: 22 },
  label: { fontFamily: Fonts.monoMedium, fontSize: 12, color: Colors.textDim, letterSpacing: 1.5, textTransform: 'uppercase' },
  small: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.textDim, lineHeight: 17 },
  type: { fontFamily: Fonts.typewriter, fontSize: 17, color: Colors.text, lineHeight: 24 },
});

// ---------- Panel ----------

export function Panel({
  label,
  right,
  children,
  style,
}: {
  label?: string;
  right?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.panel, style]}>
      {(label || right) && (
        <View style={styles.panelHeader}>
          {label ? <T variant="heading">{`// ${label}`}</T> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

// ---------- Button ----------

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isPrimary = variant === 'primary';
  return (
    <Pressable
      disabled={disabled || loading}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? styles.buttonPrimary : styles.buttonGhost,
        (disabled || loading) && { opacity: 0.4 },
        pressed && { opacity: 0.7 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={Colors.text} />
      ) : (
        <Text style={[styles.buttonText, !isPrimary && { color: Colors.red }]}>{title}</Text>
      )}
    </Pressable>
  );
}

// ---------- Stamp ----------

export function Stamp({
  text,
  color = Colors.red,
  rotate = -8,
  size = 14,
  style,
}: {
  text: string;
  color?: string;
  rotate?: number;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.stamp, { borderColor: color, transform: [{ rotate: `${rotate}deg` }] }, style]}>
      <Text style={[styles.stampText, { color, fontSize: size }]}>{text}</Text>
    </View>
  );
}

// ---------- Chip ----------

export function Chip({
  label,
  selected,
  onPress,
  color = Colors.red,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { borderColor: selected ? color : Colors.border }, selected && { backgroundColor: color }]}>
      <Text style={[styles.chipText, selected && { color: Colors.bg }]}>{label}</Text>
    </Pressable>
  );
}

// ---------- Input ----------

export function Input(props: TextInputProps & { style?: StyleProp<TextStyle> }) {
  return (
    <TextInput
      placeholderTextColor={Colors.textFaint}
      selectionColor={Colors.red}
      {...props}
      style={[styles.input, props.multiline && { minHeight: 120, textAlignVertical: 'top' }, props.style]}
    />
  );
}

// ---------- Row (list item) ----------

export function Row({
  title,
  subtitle,
  right,
  onPress,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T numberOfLines={1}>{title}</T>
        {subtitle ? (
          <T variant="small" numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  button: {
    paddingVertical: 14,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  buttonPrimary: { backgroundColor: Colors.red, borderColor: Colors.red },
  buttonGhost: { backgroundColor: 'transparent', borderColor: Colors.red },
  buttonText: { fontFamily: Fonts.monoBold, fontSize: 14, color: Colors.text, letterSpacing: 2, textTransform: 'uppercase' },
  stamp: { borderWidth: 2, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start', borderRadius: Radius.sm },
  stampText: { fontFamily: Fonts.typewriter, letterSpacing: 3, textTransform: 'uppercase' },
  chip: { borderWidth: 1, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: 12 },
  chipText: { fontFamily: Fonts.monoMedium, fontSize: 13, color: Colors.text, letterSpacing: 1 },
  input: {
    fontFamily: Fonts.mono,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.three,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  divider: { height: 1, backgroundColor: Colors.border },
});
