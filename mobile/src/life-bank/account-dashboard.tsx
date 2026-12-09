import { useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useLifeBank as useAccountData } from '@/features/life-bank/state';
import type { MembershipSnapshot } from '@/services/membership';
import { Icon } from './icons';
import { Press } from './interactions';
import { Passbook } from './ledger';
import { MembershipCard } from './membership-card';
import { ProgressFill } from './motion';
import { formatYen, type Overview } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

function snap(page: number, reduced: boolean) {
  'worklet';
  return reduced ? page : withSpring(page, { stiffness: 300, damping: 28, mass: 0.85, overshootClamping: true });
}

export function AccountDashboard({ overview }: { overview: Overview }) {
  const { demo, reducedMotion } = useLifeBank();
  const { state } = useAccountData();
  const [cardVisible, setCardVisible] = useState(false);
  const [width, setWidth] = useState(0);
  const accountHeight = useSharedValue(0);
  const cardHeight = useSharedValue(0);
  const position = useSharedValue(0);
  const origin = useSharedValue(0);
  const target = useSharedValue(0);
  const membership = demo ? null : state?.membership;

  function selectCard(card: boolean) {
    setCardVisible(card);
    target.set(Number(card));
    position.set(snap(Number(card), reducedMotion));
  }

  const panConfig: Parameters<typeof usePanGesture>[0] = {
    enabled: width > 0,
    activeOffsetX: [-12, 12], failOffsetY: [-10, 10], maxPointers: 1,
    shouldCancelWhenOutside: false, cancelsJSResponder: true,
    onActivate: ({ translationX }) => {
      'worklet';
      cancelAnimation(position);
      origin.set(position.get() - translationX / width);
    },
    onUpdate: ({ translationX }) => {
      'worklet';
      if (!reducedMotion) position.set(Math.max(0, Math.min(1, origin.get() + translationX / width)));
    },
    onDeactivate: ({ canceled, translationX, velocityX }) => {
      'worklet';
      const projected = origin.get() + translationX / width + Math.max(-1500, Math.min(1500, velocityX)) * 0.17 / width;
      const page = canceled ? target.get() : Number(projected > 0.5);
      target.set(page);
      position.set(snap(page, reducedMotion));
      scheduleOnRN(setCardVisible, page === 1);
    },
  };
  const accountPan = usePanGesture(panConfig);
  const cardHeaderPan = usePanGesture(panConfig);
  const cardProgressPan = usePanGesture(panConfig);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (position.get() - 1) * width }] }));
  const frame = useAnimatedStyle(() => {
    const account = accountHeight.get();
    const card = cardHeight.get();
    if (!account || !card) return { height: undefined };
    return { height: account + (card - account) * position.get() };
  });

  function measure({ nativeEvent }: LayoutChangeEvent) { setWidth(nativeEvent.layout.width); }

  return (
    <View onLayout={measure}>
      <View style={styles.switcher}>
        <Press onPress={() => selectCard(true)} accessibilityRole="tab" accessibilityState={{ selected: cardVisible }}
          style={[styles.tab, cardVisible && styles.selected]}>
          <Icon name="card" size={16} color={cardVisible ? palette.goldInk : palette.muted} />
          <Text style={[typography.small, cardVisible && styles.selectedText]}>カード</Text>
        </Press>
        <Press onPress={() => selectCard(false)} accessibilityRole="tab" accessibilityState={{ selected: !cardVisible }}
          style={[styles.tab, !cardVisible && styles.selected]}>
          <Icon name="bank" size={16} color={cardVisible ? palette.muted : palette.goldInk} />
          <Text style={[typography.small, !cardVisible && styles.selectedText]}>人生口座</Text>
        </Press>
      </View>
      <Animated.View style={[styles.clip, frame]}>
        {width === 0 ? <Passbook overview={overview} /> :
          <Animated.View style={[styles.track, { width: width * 2 }, slide]}>
            <View collapsable={false} style={[styles.cardPage, { width }]}
              onLayout={event => cardHeight.set(event.nativeEvent.layout.height)}
              pointerEvents={cardVisible ? 'auto' : 'none'} aria-hidden={!cardVisible}
              accessibilityElementsHidden={!cardVisible} importantForAccessibility={cardVisible ? 'auto' : 'no-hide-descendants'}>
              <GestureDetector gesture={cardHeaderPan} touchAction="pan-y">
                <View collapsable={false} style={styles.heading}>
                  <Text accessibilityRole="header" style={typography.title}>Life Bank Card</Text>
                  <Text style={typography.small}>バーチャル会員証 · 決済利用不可</Text>
                </View>
              </GestureDetector>
              <MembershipCard tier={membership?.tier ?? 'CLASSIC'} memberSuffix={membership?.memberSuffix} name={demo ? '' : state?.profile.name ?? ''} />
              <GestureDetector gesture={cardProgressPan} touchAction="pan-y">
                <View collapsable={false}>
                  {membership ? <MembershipProgress membership={membership} /> :
                    <Text style={typography.small}>この表示ではカードの操作を試せます。ランクの記録は端末内のデータで確認できます。</Text>}
                </View>
              </GestureDetector>
            </View>
            <GestureDetector gesture={accountPan} touchAction="pan-y">
              <View collapsable={false} style={{ width }} onLayout={event => accountHeight.set(event.nativeEvent.layout.height)}
                pointerEvents={cardVisible ? 'none' : 'auto'} aria-hidden={cardVisible}
                accessibilityElementsHidden={cardVisible} importantForAccessibility={cardVisible ? 'no-hide-descendants' : 'auto'}>
                <Passbook overview={overview} />
              </View>
            </GestureDetector>
          </Animated.View>}
      </Animated.View>
    </View>
  );
}

function MembershipProgress({ membership }: { membership: MembershipSnapshot }) {
  const { monthly, next, recovery, tier, durationMs, missions } = membership;
  const { balanceVisible } = useLifeBank();
  const amount = (value: number) => balanceVisible ? formatYen(value) : '••••円';
  const minutes = Math.floor(durationMs / 60_000);
  const seconds = Math.floor(durationMs / 1_000) % 60;
  const monthStatus = {
    none: '維持条件なし',
    grace: '昇格した月は維持条件の猶予期間です',
    met: '今月の維持条件を達成しました',
    'in-progress': `維持条件まであと ${amount(monthly.remaining)}`,
  }[monthly.status];

  return (
    <View style={styles.progress}>
      <View style={styles.panel}>
        <Text style={typography.small}>現在のカードランク</Text>
        <Text style={typography.section}>{tier}</Text>
        <Text style={[typography.strong, styles.subhead]}>{next ? `次のランク · ${next.name}` : '最高ランクに到達しました'}</Text>
        <Measure label="累計ミッション達成数" value={`${missions}${next ? ` / ${next.missions}` : ''}件`}
          progress={next ? missions / next.missions : undefined} />
        <Measure label="累計ミッション時間" value={`${minutes}分${String(seconds).padStart(2, '0')}秒${next ? ` / ${next.minutes}分` : ''}`}
          progress={next ? durationMs / (next.minutes * 60_000) : undefined} />
        {next && <Text style={typography.small}>
          残り {Math.max(0, next.missions - missions)}件・{Math.ceil(Math.max(0, next.minutes * 60_000 - durationMs) / 60_000)}分
        </Text>}
      </View>
      <View style={styles.panel}>
        <Text accessibilityRole="header" style={typography.section}>ランク維持</Text>
        <Measure label="今月の達成額" value={`${amount(monthly.earned)} / ${amount(monthly.required)}`}
          progress={monthly.required && balanceVisible ? monthly.earned / monthly.required : undefined} />
        <Text style={[typography.strong, monthly.status === 'met' && styles.met]}>{monthStatus}</Text>
        <Text style={typography.small}>期限 {monthly.deadline.replaceAll('-', '/')}（日本時間）</Text>
        {recovery && <View style={styles.recovery}>
          <Text style={typography.strong}>カードランクの再取得条件</Text>
          <Text style={typography.small}>今月、新たにミッションを達成し、対象報酬を {amount(recovery.required)} 貯める</Text>
          <Measure label={`再取得に向けた達成額（${recovery.freshMissions}件達成）`} value={amount(recovery.earned)}
            progress={balanceVisible ? recovery.earned / recovery.required : undefined} />
        </View>}
      </View>
    </View>
  );
}

function Measure({ label, value, progress }: { label: string; value: string; progress?: number }) {
  const fraction = progress === undefined ? undefined : Math.max(0, Math.min(1, progress));
  return (
    <View style={styles.measure}>
      <View style={styles.measureRow}>
        <Text style={[typography.small, styles.measureLabel]}>{label}</Text>
        <Text style={[typography.strong, styles.measureValue]}>{value}</Text>
      </View>
      {fraction !== undefined && <View accessibilityRole="progressbar" accessible
        accessibilityLabel={label} accessibilityValue={{ text: value }} style={styles.progressTrack}>
        <ProgressFill percent={fraction * 100} style={styles.fill} />
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  track: { flexDirection: 'row', alignItems: 'flex-start' },
  cardPage: { padding: gap(5), paddingTop: gap(4), gap: gap(4) },
  heading: { gap: gap(1) },
  switcher: { flexDirection: 'row', justifyContent: 'center', gap: gap(2), paddingVertical: gap(1) },
  tab: { minHeight: 44, paddingHorizontal: gap(3), gap: gap(1), borderRadius: corner.control,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: palette.goldSoft },
  selectedText: { color: palette.goldInk, fontWeight: '700' },
  progress: { gap: gap(3) },
  panel: { borderWidth: 1, borderColor: palette.line, borderRadius: corner.panel, padding: gap(4),
    backgroundColor: palette.surface, gap: gap(2) },
  subhead: { marginTop: gap(2) },
  measure: { gap: gap(1) },
  measureRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: gap(2) },
  measureLabel: { flexShrink: 1 },
  measureValue: { fontVariant: ['tabular-nums'] },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: palette.secondary, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: palette.gold },
  met: { color: palette.success },
  recovery: { borderTopWidth: 1, borderTopColor: palette.line, paddingTop: gap(3), marginTop: gap(2), gap: gap(2) },
});
