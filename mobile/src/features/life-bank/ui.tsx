import type { PropsWithChildren } from 'react';
import { StyleSheet, Text, View, type TextInputProps, type TextProps } from 'react-native';

import { Press } from '@/life-bank/interactions';
import { MotionInput, Reveal } from '@/life-bank/motion';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import { fontSize } from '@/theme/tokens';

export function Copy({ variant = 'base', muted = false, style, ...props }: TextProps & {
  variant?: keyof typeof fontSize; muted?: boolean;
}) {
  return <Text style={[fontSize[variant], { color: muted ? palette.muted : palette.ink }, style]} {...props} />;
}

export function SectionTitle({ children }: PropsWithChildren) {
  return <Text accessibilityRole="header" style={typography.section}>{children}</Text>;
}

export function Card({ children }: PropsWithChildren) {
  return <Reveal style={styles.card}>{children}</Reveal>;
}

export function Action({ label, onPress, disabled = false, tone = 'soft', selected, compact = false }: {
  label: string; onPress: () => void; disabled?: boolean;
  tone?: 'gold' | 'dark' | 'soft' | 'outline'; selected?: boolean; compact?: boolean;
}) {
  const solid = tone === 'gold' || tone === 'dark';
  return (
    <Press accessibilityState={{ disabled, selected }} onPress={onPress} disabled={disabled}
      style={[styles.button, solid ? styles.solid : tone === 'outline' ? styles.outline : styles.soft,
        compact && styles.compact, disabled && styles.disabled]}>
      <Text style={[typography.strong, solid && styles.onSolid]}>{label}</Text>
    </Press>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={typography.strong}>{label}</Text>
      <MotionInput accessibilityLabel={label} placeholderTextColor={palette.muted}
        style={[typography.body, styles.input, props.multiline && styles.multiline, style]} {...props} />
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { padding: gap(4), gap: gap(3), borderRadius: corner.panel, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: gap(2), flexWrap: 'wrap' },
  bold: { fontWeight: '700' },
  button: { minHeight: 46, paddingHorizontal: gap(3), paddingVertical: gap(2), borderRadius: corner.control,
    borderWidth: 1, justifyContent: 'center', alignItems: 'center', alignSelf: 'flex-start' },
  compact: { minHeight: 44, paddingHorizontal: gap(2) },
  soft: { backgroundColor: palette.goldSoft, borderColor: palette.goldSoft },
  solid: { backgroundColor: palette.solid, borderColor: palette.solid },
  onSolid: { color: palette.surface },
  outline: { backgroundColor: palette.surface, borderColor: palette.goldLine },
  disabled: { opacity: 0.55 },
  field: { gap: gap(1) },
  input: { fontSize: 16, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.background,
    borderRadius: corner.control, paddingHorizontal: gap(3), paddingVertical: gap(2), minHeight: 48 },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
});
