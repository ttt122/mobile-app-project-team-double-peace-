// Lucian UX/UI Prompt #052 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#052
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { MembershipTier } from '@/constants/membership';
import { Action } from './interactions';
import { useLifeBank } from './session';
import { gap, typography } from './theme';

type Material = { front: readonly [string, string, string, string]; back: readonly [string, string]; ink: string; rim: string };
const materials: Record<MembershipTier, Material> = {
  CLASSIC: { front: ['#ededee', '#ffffff', '#e5e6e8', '#fafafa'], back: ['#42444a', '#1e2026'], ink: '#272627', rim: '#c7c6c4' },
  SILVER: { front: ['#9aa1aa', '#f3f5f6', '#a8afb7', '#e2e6ec'], back: ['#454e59', '#252a35'], ink: '#21252a', rim: '#777f89' },
  GOLD: { front: ['#b69b63', '#f6e8bd', '#cdb276', '#eedeb4'], back: ['#504222', '#292114'], ink: '#3c2b11', rim: '#9f834b' },
  PLATINUM: { front: ['#303849', '#59677d', '#354153', '#535e6c'], back: ['#333e51', '#141821'], ink: '#f6f8fb', rim: '#8b98aa' },
  BLACK: { front: ['#101012', '#38332a', '#1b1b20', '#232326'], back: ['#26242a', '#101013'], ink: '#f2ddb1', rim: '#96784c' },
};
const reflections = ['#ffffff00', '#ffffff30', '#f7ccda58', '#b6e9ec66', '#cedbff55', '#ffffff00'] as const;
const mark = require('../../assets/images/life-bank-mark.png');

export function MembershipCard({ tier, name, memberSuffix }: { tier: MembershipTier; name: string; memberSuffix?: string }) {
  const { reducedMotion, haptics } = useLifeBank();
  const [back, setBack] = useState(false);
  const angle = useSharedValue(0);
  const target = useSharedValue(0);
  const origin = useSharedValue(0);
  const material = materials[tier];

  function faceChanged(isBack: boolean) {
    setBack(isBack);
    if (haptics) void Haptics.selectionAsync().catch(() => {});
  }

  function flip() {
  cancelAnimation(angle);

  const next = Math.round(angle.get() / 180) * 180 + 180;

  target.set(next);

  angle.set(
    reducedMotion
      ? next
      : withSpring(next, {
          duration: 750,
          dampingRatio: 0.86,
        })
  );

  faceChanged(Math.abs(next / 180) % 2 === 1);
}

  
const pan = usePanGesture({
  activeOffsetX: [-6, 6],
  failOffsetY: [-12, 12],
  maxPointers: 1,
  shouldCancelWhenOutside: false,
  cancelsJSResponder: true,

  onActivate: ({ translationX }) => {
    'worklet';
    cancelAnimation(angle);
    origin.set(angle.get() - translationX * 0.9);
  },

  onUpdate: ({ translationX }) => {
    'worklet';
    if (!reducedMotion) {
      angle.set(origin.get() + translationX * 0.9);
    }
  },

  onDeactivate: ({ canceled, translationX, velocityX }) => {
    'worklet';

    const settle = (currentAngle: number) => {
      'worklet';

      const next = Math.round(currentAngle / 180) * 180;

      const changed =
        Math.abs(next / 180) % 2 !==
        Math.abs(target.get() / 180) % 2;

      target.set(next);

      angle.set(
        reducedMotion
          ? next
          : withSpring(next, {
              duration: 650,
              dampingRatio: 0.86,
            })
      );

      if (changed) {
        scheduleOnRN(
          faceChanged,
          Math.abs(next / 180) % 2 === 1
        );
      }
    };

    if (canceled) {
      settle(angle.get());
      return;
    }

    if (reducedMotion) {
      settle(origin.get() + translationX * 0.9);
      return;
    }

    angle.set(origin.get() + translationX * 0.9);

    const velocity =
  Math.max(-1500, Math.min(1500, velocityX)) * 1.2;

    angle.set(
      withDecay(
        {
          velocity,
          deceleration: 0.9985,
        },
        (finished, current) => {
          'worklet';
          if (finished) {
            settle(
              typeof current === 'number'
                ? current
                : angle.get()
            );
          }
        }
      )
    );
  },
});


  const frontFace = useAnimatedStyle(() => ({
    transform: [{ perspective: 1100 }, { rotateY: `${angle.get()}deg` }],
    opacity: Math.cos(angle.get() * Math.PI / 180) >= 0 ? 1 : 0,
  }));
  const backFace = useAnimatedStyle(() => ({
    transform: [{ perspective: 1100 }, { rotateY: `${angle.get() + 180}deg` }],
    opacity: Math.cos(angle.get() * Math.PI / 180) < 0 ? 1 : 0,
  }));
  const sheen = useAnimatedStyle(() => ({
    transform: [{ translateX: reducedMotion ? 0 : Math.sin(angle.get() * Math.PI / 180) * 172 }],
    opacity: reducedMotion ? 0.25 : 0.38 + Math.abs(Math.sin(angle.get() * Math.PI / 180)) * 0.62,
  }));

  return (
    <View style={styles.group}>
      <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
        <Pressable collapsable={false} accessibilityRole="button"
          accessibilityLabel={`LIFE BANK ${tier}、${back ? '裏面' : '表面'}`}
          accessibilityHint="押すとカードが裏返ります" onPress={flip} style={styles.card}>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden
            style={StyleSheet.absoluteFill}>
            <Animated.View style={[styles.face, frontFace, { borderColor: material.rim }]}>
              <LinearGradient colors={material.front} locations={[0, 0.33, 0.68, 1]} end={{ x: 1, y: 0.88 }} style={StyleSheet.absoluteFill} />
              <View style={styles.grain}>{Array.from({ length: 32 }, (_, index) => <View key={index} style={styles.grainLine} />)}</View>
              <Animated.View style={[styles.sheen, sheen]}>
                <LinearGradient colors={reflections} locations={[0, 0.35, 0.45, 0.52, 0.60, 0.76]}
                  start={{ x: 0, y: 1 }} end={{ x: 1, y: 0.25 }} style={StyleSheet.absoluteFill} />
              </Animated.View>
              <View style={[styles.orbit, { borderColor: material.rim }]} />
              <View style={styles.faceContent}>
                <View style={styles.top}>
                  <View style={styles.brand}><Image source={mark} style={styles.mark} /><Text style={[styles.brandText, { color: material.ink }]}>LIFE BANK</Text></View>
                  <Text style={[styles.tier, { color: material.ink, borderColor: material.rim }]}>{tier}</Text>
                </View>
                <LinearGradient colors={['#f8e7ae', '#c5a05a', '#ecd698']} end={{ x: 1, y: 1 }} style={styles.chip}>
                  <View style={styles.chipTracks} /><View style={styles.chipCenter} />
                </LinearGradient>
                <View style={styles.cardBottom}>
                  <Text style={[styles.identifier, { color: material.ink }]}>LB · •••••• {memberSuffix ?? '••••'}</Text>
                  <View style={styles.top}>
                    <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.name, { color: material.ink }]}>{name || 'LIFE BANK MEMBER'}</Text>
                    <Text style={[styles.virtual, { color: material.ink }]}>VIRTUAL CARD</Text>
                  </View>
                </View>
              </View>
            </Animated.View>
            <Animated.View style={[styles.face, backFace, { borderColor: material.rim }]}>
              <LinearGradient colors={material.back} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <View style={styles.stripe} />
              <View style={styles.backCopy}>
                <LinearGradient colors={['#e8e7e4', '#fafaf9', '#d7d6d3']} style={styles.signature}>
                  <Text style={styles.signatureText} numberOfLines={1}>{name || 'LIFE BANK'}</Text>
                </LinearGradient>
                <Text style={styles.backTier}>{tier} MEMBERSHIP</Text>
                <Text style={styles.backNote}>ミッションの記録で育つ会員カード</Text>
                <Text style={styles.backNote}>バーチャル会員証・決済利用不可</Text>
              </View>
            </Animated.View>
          </View>
        </Pressable>
      </GestureDetector>
      <Action label={back ? 'カードの表面を表示' : 'カードの裏面を表示'} icon="refresh" onPress={flip} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { alignItems: 'center', gap: gap(3) },
  card: { width: '100%', maxWidth: 352, aspectRatio: 320 / 202, borderRadius: 20,
    boxShadow: '0 15px 26px -17px rgba(21,21,21,0.55)' },
  face: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden', overflow: 'hidden', borderRadius: 20, borderWidth: 1 },
  faceContent: { flex: 1, paddingHorizontal: gap(5), paddingVertical: gap(4), justifyContent: 'space-between' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap(2) },
  brand: { flexDirection: 'row', alignItems: 'center', gap: gap(2), flexShrink: 1 },
  mark: { width: 22, height: 22 },
  brandText: { fontSize: 14, letterSpacing: 2, fontWeight: '800' },
  tier: { fontSize: 10, fontWeight: '800', letterSpacing: 1, borderWidth: 1, borderRadius: 20, paddingVertical: 3, paddingHorizontal: 8 },
  grain: { ...StyleSheet.absoluteFill, justifyContent: 'space-evenly' },
  grainLine: { height: StyleSheet.hairlineWidth, backgroundColor: '#ffffff39' },
  orbit: { position: 'absolute', width: 267, height: 267, right: -97, bottom: -165, borderRadius: 134, borderWidth: 29, opacity: 0.23 },
  sheen: { position: 'absolute', left: '-42%', right: '-42%', top: 0, bottom: 0 },
  chip: { alignSelf: 'flex-start', width: 42, height: 31, borderWidth: 1, borderColor: '#927649', borderRadius: 7, justifyContent: 'center' },
  chipTracks: { height: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#74572f99' },
  chipCenter: { position: 'absolute', alignSelf: 'center', height: 17, width: 15, borderWidth: 1, borderRadius: 4,
    borderColor: '#74572f99', backgroundColor: '#dfc17a' },
  cardBottom: { gap: gap(1) },
  identifier: { fontSize: 14, fontWeight: '800', letterSpacing: 2.5 },
  name: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  virtual: { fontSize: 9, letterSpacing: 1.4, fontWeight: '700' },
  stripe: { height: '19%', marginTop: gap(4), backgroundColor: '#0f0f11', borderBlockColor: '#656267', borderTopWidth: 1, borderBottomWidth: 1 },
  backCopy: { flex: 1, gap: gap(1), paddingHorizontal: gap(5), paddingTop: gap(3), paddingBottom: gap(2) },
  signature: { justifyContent: 'center', borderRadius: 3, minHeight: 24, paddingHorizontal: gap(2), marginBottom: gap(1) },
  signatureText: { ...typography.small, color: '#302d26', fontStyle: 'italic' },
  backTier: { color: '#fff1cd', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  backNote: { color: '#eeeef0', fontSize: 11 },
});
