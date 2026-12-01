import type { ComponentRef, PropsWithChildren, Ref } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { colors, fontSize, layout, radius } from '@/theme/tokens';
import { useLifeBank } from './state';

export function usePalette() {
  return useColorScheme() === 'dark'
    ? { ...colors.light, ...colors.dark, dim: '#b9b8ad', border: '#3d3c33', 'surface-2': '#25241e' }
    : colors.light;
}

export function Copy({ variant = 'base', muted = false, style, ...props }: TextProps & {
  variant?: keyof typeof fontSize; muted?: boolean;
}) {
  const palette = usePalette();
  return <Text style={[fontSize[variant], { color: muted ? palette.dim : palette.text }, style]} {...props} />;
}

export function Page({ children, scrollRef }: PropsWithChildren<{ scrollRef?: Ref<ComponentRef<typeof ScrollView>> }>) {
  const palette = usePalette();
  const { top, bottom } = useSafeAreaInsets();
  const { error, reload } = useLifeBank();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.page, { paddingTop: top + 14, paddingBottom: bottom + 94 }]}
        showsVerticalScrollIndicator={false}
      >
        {error && <Card><Copy accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Copy>
          <Action label="再読み込み" onPress={reload} /></Card>}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  const palette = usePalette();
  return <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }, style]}>{children}</View>;
}

export function SectionTitle({ children }: PropsWithChildren) {
  return <Copy accessibilityRole="header" variant="lg" style={styles.bold}>{children}</Copy>;
}

export function Action({ label, onPress, disabled = false, tone = 'soft', selected, compact = false }: {
  label: string; onPress: () => void; disabled?: boolean;
  tone?: 'gold' | 'dark' | 'soft' | 'outline' | 'onGradient'; selected?: boolean; compact?: boolean;
}) {
  const palette = usePalette();
  const backgrounds = {
    gold: palette.gold, dark: palette.navy, soft: palette['gold-soft'],
    outline: palette.surface, onGradient: '#17171375',
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, compact && styles.compact,
        { backgroundColor: backgrounds[tone], borderColor: tone === 'outline' ? palette.border : 'transparent' },
        { opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
      ]}
    >
      <Copy variant="sm" style={[styles.bold, { color: tone === 'dark' || tone === 'onGradient' ? '#fff' : tone === 'outline' ? palette.text : '#171713' }]}>
        {label}
      </Copy>
    </Pressable>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const palette = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Copy variant="sm" style={styles.bold}>{label}</Copy>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.dim}
        style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette['surface-2'] }, style]}
        {...props}
      />
    </View>
  );
}

export const yen = (amount: number) => `¥${amount.toLocaleString('ja-JP')}`;

export const styles = StyleSheet.create({
  page: {
    width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center',
    paddingHorizontal: 16, gap: 16,
  },
  card: { padding: 16, gap: 12, borderRadius: radius.base, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bold: { fontWeight: '700' },
  button: { minHeight: 44, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 30, borderWidth: 1, justifyContent: 'center', alignItems: 'center', alignSelf: 'flex-start' },
  compact: { minHeight: 40, paddingHorizontal: 11, paddingVertical: 8 },
  input: { fontSize: 16, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, minHeight: 48 },
});
