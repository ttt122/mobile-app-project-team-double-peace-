import { useRef, type ComponentRef } from 'react';
import { Keyboard, StyleSheet, View, type TextInput } from 'react-native';

import { Copy, styles } from '@/features/life-bank/ui';
import { MotionInput } from '@/life-bank/motion';
import { gap, palette, typography } from '@/life-bank/theme';

export const emptyDeadline = { year: '', month: '', day: '' };
type DeadlineParts = typeof emptyDeadline;

const fields = [
  { key: 'year', label: '年', placeholder: 'YYYY', digits: 4 },
  { key: 'month', label: '月', placeholder: 'MM', digits: 2 },
  { key: 'day', label: '日', placeholder: 'DD', digits: 2 },
] as const;

export function formatGoalDeadline({ year, month, day }: DeadlineParts) {
  if (!year && !month && !day) return '';
  return [year, month && month.padStart(2, '0'), day && day.padStart(2, '0')].join('-');
}

export function GoalDeadline({ value, onChange }: {
  value: DeadlineParts; onChange: (parts: DeadlineParts) => void;
}) {
  const inputs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);

  function update(index: number, raw: string) {
    const text = raw.normalize('NFKC').trim();
    const pastedDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (pastedDate) {
      const [, year, month, day] = pastedDate;
      onChange({ year, month, day });
      return;
    }
    const { key, digits } = fields[index];
    const part = text.replace(/\D/g, '').slice(0, digits);
    if (part === value[key]) return;
    onChange({ ...value, [key]: part });
    if (part.length === digits) inputs.current[index + 1]?.focus();
  }

  return (
    <View style={styles.field}>
      <Copy style={styles.bold}>期限（任意）</Copy>
      <View style={dateStyles.row}>
        {fields.map(({ key, label, placeholder }, index) => (
          <View key={key} style={[dateStyles.part, key === 'year' && dateStyles.year]}>
            <MotionInput ref={input => { inputs.current[index] = input; }}
              accessibilityLabel={`期限の${label}`} placeholder={placeholder} placeholderTextColor={palette.muted}
              value={value[key]} onChangeText={text => update(index, text)}
              keyboardType="number-pad" inputMode="numeric" selectTextOnFocus
              returnKeyType={key === 'day' ? 'done' : 'next'} submitBehavior="submit"
              onSubmitEditing={() => key === 'day' ? Keyboard.dismiss() : inputs.current[index + 1]?.focus()}
              style={[typography.body, styles.input, dateStyles.input]} />
            <Copy>{label}</Copy>
          </View>
        ))}
      </View>
    </View>
  );
}

const dateStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: gap(2) },
  part: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: gap(1) },
  year: { flex: 1.5 },
  input: { flex: 1, minWidth: 0, paddingHorizontal: gap(1), textAlign: 'center', fontVariant: ['tabular-nums'] },
});
