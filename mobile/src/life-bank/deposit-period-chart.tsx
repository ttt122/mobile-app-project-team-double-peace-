// Lucian UX/UI Prompt #047 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#047
import { useEffect, useId, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import type { IncomeBucket, IncomePeriod, IncomeSeries } from '@/services/bank';
import { Count } from './interactions';
import { formatYen } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

const periods = [
  { key: 'day', label: '日', title: '今日の入金', granularity: '時間ごと' },
  { key: 'week', label: '週', title: '今週の入金', granularity: '日ごと・日曜始まり' },
  { key: 'month', label: '月', title: '今月の入金', granularity: '日ごと' },
  { key: 'year', label: '年', title: '今年の入金', granularity: '月ごと' },
] as const;
const web = Platform.OS === 'web';
const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
const curve = Easing.out(Easing.poly(4));
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const sampleCount = 61;
const baseline = 112;
const graphWidth = 318;

const chartInk = '#000000';

function chartPath(values: number[]) {
  'worklet';
  const step = graphWidth / (values.length - 1);
  return values.map((value, index) => `${index === 0 ? 'M' : 'L'}${(index * step).toFixed(2)},${value.toFixed(2)}`).join(' ');
}

export function DepositPeriodChart({ series }: { series: IncomeSeries }) {
  const { balanceVisible, reducedMotion } = useLifeBank();
  const [period, setPeriod] = useState<IncomePeriod>('month');
  const [focused, setFocused] = useState<IncomePeriod | null>(null);
  const selection = periods.findIndex(option => option.key === period);
  const option = periods[selection];
  const buttons = useRef(new Map<IncomePeriod, ComponentRef<typeof Pressable>>());
  const left = useSharedValue(selection);
  const right = useSharedValue(selection + 1);
  const previous = useRef(selection);

  useEffect(() => {
    const direction = selection - previous.current;
    previous.current = selection;
    if (reducedMotion || !direction) {
      left.set(selection);
      right.set(selection + 1);
      return;
    }
    const spring = { duration: 500, dampingRatio: 0.85, overshootClamping: true };
    left.set(direction > 0 ? withDelay(70, withSpring(selection, spring)) : withTiming(selection, { duration: 300, easing: ease }));
    right.set(direction > 0 ? withTiming(selection + 1, { duration: 300, easing: ease }) : withDelay(70, withSpring(selection + 1, spring)));
  }, [left, right, reducedMotion, selection]);

  const knob = useAnimatedStyle(() => ({
    left: `${left.get() * 25}%`,
    width: `${Math.max(0, right.get() - left.get()) * 25}%`,
  }));
  const buckets = series[period];
  const total = buckets.reduce((sum, bucket) => sum + bucket.amount, 0);

  return (
    <View style={styles.panel}>
      <View accessibilityRole="radiogroup" accessibilityLabel="入金の集計期間" style={styles.rail}>
        <View style={styles.options}>
          <Animated.View pointerEvents="none" style={[styles.knob, knob]} />
          {periods.map(({ key, label, title }, index) => (
            <Pressable key={key} ref={button => {
              if (button) buttons.current.set(key, button);
              else buttons.current.delete(key);
            }} accessibilityRole="radio" accessibilityLabel={title} aria-checked={key === period}
              tabIndex={web ? key === period ? 0 : -1 : undefined}
              onFocus={web ? () => setFocused(key) : undefined}
              onBlur={web ? () => setFocused(null) : undefined}
              onKeyDown={web ? event => {
                const arrow = event.nativeEvent.key;
                const offset = arrow === 'ArrowRight' || arrow === 'ArrowDown' ? 1
                  : arrow === 'ArrowLeft' || arrow === 'ArrowUp' ? -1 : 0;
                if (!offset) return;
                event.preventDefault();
                const next = periods[(index + offset + periods.length) % periods.length].key;
                setPeriod(next);
                buttons.current.get(next)?.focus();
              } : undefined}
              onPress={() => setPeriod(key)}
              style={[styles.option, focused === key && styles.focused]}>
              <Text style={styles.label}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.label}>{option.title}</Text>
        {balanceVisible && <Text style={styles.caption}>{option.granularity}</Text>}
      </View>
      <View accessible accessibilityLiveRegion="polite"
        accessibilityLabel={balanceVisible ? `${option.title}、${formatYen(total)}` : '入金額は非表示'}
        style={styles.amount}>
        {balanceVisible ? <Count value={total} style={styles.number} /> :
          <Text style={styles.number}>••••</Text>}
        <Text style={styles.label}>円</Text>
      </View>
      {balanceVisible && (total > 0 ? <DepositLine buckets={buckets} reducedMotion={reducedMotion} /> :
        <Text style={[styles.caption, styles.empty]}>この期間の入金はまだありません</Text>)}
    </View>
  );
}

function DepositLine({ buckets, reducedMotion }: {
  buckets: IncomeBucket[]; reducedMotion: boolean;
}) {
  const gradientId = useId().replace(/[^\w-]/g, '');
  const peak = buckets.reduce((best, bucket) => bucket.amount > best.amount ? bucket : best, buckets[0]);
  const scale = 10 ** Math.floor(Math.log10(peak.amount));
  const ceiling = Math.ceil(peak.amount / scale) * scale;
  const target = useMemo(() => Array.from({ length: sampleCount }, (_, index) => {
    // All periods use the same number of points so paths can animate between them.
    const position = index * (buckets.length - 1) / (sampleCount - 1);
    const before = Math.floor(position);
    const amount = buckets[before].amount + (buckets[Math.ceil(position)].amount - buckets[before].amount) * (position - before);
    return baseline - amount / ceiling * 102;
  }), [buckets, ceiling]);
  const heights = useSharedValue(target);
  useEffect(() => {
    heights.set(reducedMotion ? target : withTiming(target, { duration: 750, easing: curve }));
  }, [heights, reducedMotion, target]);
  const line = useAnimatedProps(() => ({ d: chartPath(heights.get()) }));
  const area = useAnimatedProps(() => ({ d: `${chartPath(heights.get())} L${graphWidth},${baseline} L0,${baseline} Z` }));
  const dot = useAnimatedProps(() => ({ cy: heights.get()[sampleCount - 1] }));
  const axisLabels = [0, Math.floor((buckets.length - 1) / 2), buckets.length - 1]
    .filter((index, position, indices) => indices.indexOf(index) === position);

  return (
    <View accessible accessibilityLabel={`各区間の入金。最大は ${peak.label} の ${formatYen(peak.amount)}`} style={styles.plot}>
      <View style={styles.verticalAxis} aria-hidden>
        <Text style={styles.axisLabel}>{formatYen(ceiling)}</Text>
        <Text style={styles.axisLabel}>0円</Text>
      </View>
      <View style={styles.plotBody} aria-hidden>
        <Svg width="100%" height={baseline + 6} viewBox={`0 0 ${graphWidth + 6} ${baseline + 6}`} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={palette.goldInk} stopOpacity={0.28} />
              <Stop offset="1" stopColor={palette.goldInk} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[10, 61, baseline].map(y => <Line key={y} x1={0} x2={graphWidth} y1={y} y2={y}
            stroke={palette.line} strokeDasharray={y === baseline ? undefined : '3 5'} />)}
          <AnimatedPath animatedProps={area} fill={`url(#${gradientId})`} />
          <AnimatedPath animatedProps={line} fill="none" stroke={palette.goldInk} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          <AnimatedCircle animatedProps={dot} cx={graphWidth} r={4} fill={palette.surface} stroke={palette.goldInk} strokeWidth={2} />
        </Svg>
        <View style={styles.horizontalAxis}>
          {axisLabels.map(index => <Text key={index} style={styles.axisLabel}>{buckets[index].label}</Text>)}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: gap(2), padding: gap(4), borderWidth: 1, borderRadius: corner.panel,
    backgroundColor: palette.surface, borderColor: palette.line },
  rail: { padding: gap(1), borderRadius: corner.control, backgroundColor: palette.secondary },
  options: { flexDirection: 'row' },
  option: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: corner.control },
  focused: { borderWidth: 1, borderColor: palette.goldInk },
  knob: { position: 'absolute', top: 0, bottom: 0, borderWidth: 1, borderRadius: corner.control,
    backgroundColor: palette.surface, borderColor: palette.goldLine, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' },
  heading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: gap(1), marginTop: gap(1) },
  amount: { flexDirection: 'row', alignItems: 'baseline', gap: gap(1) },
  label: { ...typography.strong, color: chartInk },
  caption: { ...typography.small, color: chartInk },
  number: { ...typography.number, color: chartInk, fontSize: 34, lineHeight: 42, fontWeight: '800', letterSpacing: -1.3 },
  plot: { flexDirection: 'row', gap: gap(2), marginTop: gap(1) },
  plotBody: { flex: 1 },
  verticalAxis: { height: baseline + 4, justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 3 },
  horizontalAxis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisLabel: { ...typography.small, color: chartInk, fontSize: 11, fontVariant: ['tabular-nums'] },
  empty: { paddingVertical: gap(2) },
});
