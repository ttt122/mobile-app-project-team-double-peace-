import { StyleSheet } from 'react-native';

import { colors, fontSize, radius, spacing } from '@/theme/tokens';

const light = colors.light;
export const palette = {
  background: light.bg,
  secondary: light['surface-2'],
  surface: light.surface,
  platinum: light['surface-2'],
  line: light.border,
  ink: light.text,
  muted: light.dim,
  gold: light.gold,
  goldInk: light['gold-ink'],
  goldSoft: light['gold-soft'],
  goldLine: light['gold-line'],
  success: '#22634d',
  successSoft: '#e6f0e9',
  danger: light.danger,
  solid: light.navy,
  scrim: 'rgba(23, 23, 19, 0.32)',
};

export const gap = (units: number) => units * spacing.unit;
export const corner = { panel: radius.base - gap(1), sheet: radius.sheetTop, control: gap(3) };
export const motion = { press: 160, control: 210, page: 290, count: 620 };
export const typography = StyleSheet.create({
  title: { ...fontSize['3xl'], color: palette.ink, fontWeight: '700', letterSpacing: -0.7 },
  section: { ...fontSize.lg, color: palette.ink, fontWeight: '700' },
  body: { ...fontSize.sm, fontSize: 15, lineHeight: 22, color: palette.ink },
  strong: { ...fontSize.sm, fontSize: 15, lineHeight: 22, color: palette.ink, fontWeight: '700' },
  small: { ...fontSize.xs, fontSize: 13, lineHeight: 18, color: palette.muted },
  muted: { ...fontSize.sm, color: palette.muted },
  number: { color: palette.ink, fontVariant: ['tabular-nums'] },
});
