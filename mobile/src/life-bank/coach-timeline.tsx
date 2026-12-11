// Lucian UX/UI Prompt #370 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#370
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ComponentRef, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, interpolateColor, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle,
  useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { coachHorizonLabels, type CoachMilestone } from '@/services/coach';

import { Icon } from './icons';
import { Press } from './interactions';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

export function useCoachScroll() {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const y = useSharedValue(0);
  const viewport = useSharedValue(0);
  const height = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({ onScroll: event => y.set(event.contentOffset.y) });
  return { ref, y, viewport, height, onScroll };
}

export type CoachScroll = ReturnType<typeof useCoachScroll>;
export type RoadmapStatus = '達成済み' | '取り組み中' | '今後の予定' | '期限超過' | '途中まで達成' | '予定のミッションなし';
const gutter = 26;
const glow = '#eab94d';
const dotOrigin = 26;

export function CoachTimeline({ milestones, scroll, offset = 0, onOpen, statuses }: {
  milestones: CoachMilestone[]; scroll: CoachScroll; offset?: number; onOpen: (milestone: CoachMilestone) => void;
  statuses?: RoadmapStatus[];
}) {
  const { reducedMotion } = useLifeBank();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const origin = useSharedValue(0);
  const length = useSharedValue(0);
  const { y, viewport, height } = scroll;
  const centered = width >= 292 && fontScale <= 1.25;
  const tip = useDerivedValue(() => {
    const total = length.get();
    const visible = viewport.get();
    const scrollMax = Math.max(0, height.get() - visible);
    const current = Math.max(0, y.get());
    const bottom = scrollMax > 0 && current >= scrollMax - 3;
    const progress = current + visible * 0.6 - origin.get();
    return reducedMotion || bottom ? total : Math.max(0, Math.min(total, progress));
  });
  const active = useAnimatedStyle(() => ({ height: tip.get() }));
  const tipStyle = useAnimatedStyle(() => ({ opacity: tip.get() > 0 ? 1 : 0, transform: [{ translateY: tip.get() }] }));

  return <View style={styles.timeline} onLayout={({ nativeEvent: { layout } }) => {
    origin.set(layout.y + offset);
    length.set(layout.height);
    setWidth(layout.width);
  }}>
    <View pointerEvents="none" accessible={false} style={[styles.track, { left: centered ? '50%' : 10 }]}>
      <Animated.View style={[styles.lineClip, active]}>
        <LinearGradient colors={['#a36e18', '#d5a442', '#edcc6d']} style={StyleSheet.absoluteFill} />
      </Animated.View>
      {!reducedMotion && <Animated.View style={[styles.tip, tipStyle]} />}
    </View>
    {milestones.map((milestone, index) => <TimelineCard key={milestone.id} item={milestone} index={index}
      tip={tip} onOpen={onOpen} status={statuses?.[index]} centered={centered} reducedMotion={reducedMotion} />)}
  </View>;
}

function TimelineCard({ item, tip, index, onOpen, status, centered, reducedMotion }: {
  item: CoachMilestone; tip: SharedValue<number>; index: number; onOpen: (milestone: CoachMilestone) => void;
  status?: RoadmapStatus; centered: boolean; reducedMotion: boolean;
}) {
  const left = centered && index % 2 === 0;
  const position = useSharedValue<number | null>(null);
  const lit = useSharedValue(0);
  const alpha = useSharedValue(0.8);
  const slide = useSharedValue(0);
  const dot = useSharedValue(1);
  useAnimatedReaction(() => {
    const location = position.get();
    return reducedMotion || (location !== null && tip.get() >= location);
  }, (on, previous) => {
    if (on === previous) return;
    const ms = reducedMotion ? 0 : 1;
    alpha.set(withTiming(on ? 1 : 0.8, { duration: ms * 400 }));
    slide.set(withTiming(on ? 0 : (left ? -10 : 10), { duration: ms * 600, easing: Easing.out(Easing.cubic) }));
    lit.set(withTiming(on ? 1 : 0, { duration: ms * 300 }));
    dot.set(reducedMotion ? 1 : withSpring(on ? 1.31 : 1, { duration: 450, dampingRatio: 0.7 }));
  });
  const cardMotion = useAnimatedStyle(() => ({ opacity: alpha.get(), transform: [{ translateX: slide.get() }] }));
  const dotMotion = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lit.get(), [0, 1], [palette.surface, glow]),
    borderColor: interpolateColor(lit.get(), [0, 1], [palette.goldLine, '#a36e18']),
    transform: [{ scale: dot.get() }],
  }));

  return <View style={[styles.row, centered ? left ? styles.left : styles.right : styles.stacked]}
    onLayout={({ nativeEvent }) => position.set(nativeEvent.layout.y + dotOrigin)}>
    <Animated.View pointerEvents="none" style={[styles.dot, { left: centered ? '50%' : 10 }, dotMotion]} />
    <Animated.View style={[centered ? styles.half : styles.full, cardMotion]}>
      <Press accessibilityLabel={[coachHorizonLabels[item.id], item.title, item.description, item.date, status].filter(Boolean).join('、')}
        style={styles.card} onPress={() => onOpen(item)}>
        <View style={styles.label}>
          <Text style={styles.horizon}>{coachHorizonLabels[item.id]}</Text>
          <Icon name="chevron" size={12} color={palette.goldInk} />
        </View>
        <Text style={typography.strong}>{item.title}</Text>
        <Text style={typography.small}>{item.description}</Text>
        <Text style={typography.small}>{item.date.replaceAll('-', '/')}まで{item.optional ? ' ・ 任意' : ''}</Text>
        {!!status && <Text style={[styles.horizon, status === '達成済み' && { color: palette.success },
          status === '期限超過' && { color: palette.danger }]}>{status}</Text>}
      </Press>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  timeline: { gap: gap(4), paddingVertical: gap(2) },
  track: { width: 3, top: 0, bottom: 0, position: 'absolute', marginLeft: -1.5, backgroundColor: palette.line, borderRadius: 2 },
  lineClip: { overflow: 'hidden', width: 3, borderRadius: 2 },
  tip: { position: 'absolute', top: -4, left: -3, width: 9, height: 9, borderRadius: 5,
    backgroundColor: glow, shadowColor: glow, shadowOpacity: 0.85, shadowRadius: 8, elevation: 3 },
  row: { width: '100%' },
  left: { alignItems: 'flex-start', paddingRight: gutter },
  right: { alignItems: 'flex-end', paddingLeft: gutter },
  stacked: { paddingLeft: gutter },
  half: { width: '50%' },
  full: { width: '100%' },
  dot: { position: 'absolute', top: dotOrigin - 5, width: 10, height: 10, borderRadius: 5,
    marginLeft: -5, borderWidth: 1, backgroundColor: palette.surface },
  card: { padding: gap(2), gap: gap(1), backgroundColor: palette.surface,
    borderColor: palette.goldLine, borderWidth: 1, borderRadius: corner.panel },
  label: { flexDirection: 'row', gap: gap(1), justifyContent: 'space-between', alignItems: 'center' },
  horizon: { ...typography.small, flexShrink: 1, color: palette.goldInk, fontWeight: '700' },
});
