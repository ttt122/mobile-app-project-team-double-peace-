import { BlurTargetView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router/js-tabs';
import { createRef, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { MembershipNotice } from '@/life-bank/membership-notice';
import { DockScrollContext } from '@/life-bank/dock-scroll';
import { useLifeBank } from '@/life-bank/session';
import { gap, motion, palette } from '@/life-bank/theme';
import { colors, layout } from '@/theme/tokens';

import { DockGlass, dockHeight, dockPath, edgeTabInset, sphereRise } from './navigation-glass';

const tabs = [
  { name: 'index', label: '口座', path: 'M19 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2 M3 8h16 M21 8h-6a4 4 0 0 0 0 8h6z M15 12h.01' },
  { name: 'quests', label: 'ミッション', path: 'M9 5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2 M10 3h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M9 14l2 2 4-4' },
  { name: 'bank', label: '明細', path: 'M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2z M9 10h6 M9 14h6' },
  { name: 'skills', label: '目標', path: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M12 7.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 1 0 0-9.4z M12 12h.01' },
] as const;

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
const android = Platform.OS === 'android';
const web = Platform.OS === 'web';

function snapToTab(index: number, reducedMotion: boolean) {
  'worklet';
  return reducedMotion ? index : withSpring(index, {
    stiffness: 340, damping: 32, mass: 0.82, overshootClamping: true,
  });
}

function tabBounce(reducedMotion: boolean) {
  return reducedMotion ? 0 : withDelay(65, withSequence(
    withTiming(1, { duration: 85 }),
    withSpring(0, { stiffness: 300, damping: 16, mass: 0.55 }),
  ));
}

export function LifeBankNavigation() {
  const { reducedMotion } = useLifeBank();
  const { bottom } = useSafeAreaInsets();
  const [hiddenRoute, setHiddenRoute] = useState<string | null>(null);
  const [blurTargets] = useState<Record<string, RefObject<ComponentRef<typeof View> | null>>>(() => Object.fromEntries(
    [...tabs.map(tab => tab.name), 'more', 'auth-test', 'explore'].map(name => [name, createRef<ComponentRef<typeof View>>()]),
  ));
  const bottomOffset = Math.max(bottom, gap(3)) + gap(1);
  const bottomPadding = bottomOffset + dockHeight - gap(2);
  const dockScroll = useMemo(() => ({
    bottomPadding,
    setHidden: (route: string, hidden: boolean) => {
      setHiddenRoute(current => hidden ? route : current === route ? null : current);
    },
  }), [bottomPadding]);

  return (
    <DockScrollContext.Provider value={dockScroll}>
      <GestureHandlerRootView style={styles.screen}>
        <Tabs
          backBehavior="history"
          screenLayout={({ children, route }) => android ? (
            <BlurTargetView ref={blurTargets[route.name]} style={styles.screen}>
              {children}
            </BlurTargetView>
          ) : (
            <View style={styles.screen}>{children}</View>
          )}
          screenOptions={{
            headerShown: false,
            animation: reducedMotion ? 'none' : 'fade',
            transitionSpec: reducedMotion ? undefined : { animation: 'timing', config: { duration: motion.page } },
            sceneStyleInterpolator: reducedMotion ? undefined : ({ current }) => ({
              sceneStyle: {
                opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
                transform: [{
                  translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-10, 0, 10] }),
                }],
              },
            }),
            sceneStyle: { backgroundColor: palette.background },
          }}
          tabBar={props => (
            <GlassTabBar {...props} bottomOffset={bottomOffset}
              hidden={hiddenRoute === props.state.routes[props.state.index]?.key}
              blurTarget={blurTargets[props.state.routes[props.state.index]?.name]} />
          )}>
          {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
          <Tabs.Screen name="more" options={{ title: '設定' }} />
          <Tabs.Screen name="auth-test" options={{ title: 'アカウント' }} />
          <Tabs.Screen name="explore" options={{ href: null }} />
        </Tabs>
        <MembershipNotice bottom={bottomOffset + dockHeight + sphereRise} />
      </GestureHandlerRootView>
    </DockScrollContext.Provider>
  );
}

function GlassTabBar({ state, emitter, navigateToTab, bottomOffset, blurTarget, hidden }: TabBarProps & {
  bottomOffset: number; blurTarget?: RefObject<ComponentRef<typeof View> | null>; hidden: boolean;
}) {
  const { haptics, reducedMotion } = useLifeBank();
  const { left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [webWidth, setWebWidth] = useState(0);
  const availableWidth = web ? webWidth : width - left - right;
  const dockWidth = Math.min(Math.round(availableWidth * 0.93), layout.maxWidth);
  const dark = useColorScheme() === 'dark';
  const activeName = state.routes[state.index]?.name;
  const activeIndex = tabs.findIndex(tab => tab.name === activeName);
  const tabSpacing = (dockWidth - edgeTabInset * 2) / (tabs.length - 1);
  const position = useSharedValue(Math.max(0, activeIndex));
  const iconPosition = useSharedValue(activeIndex);
  const iconBounce = useSharedValue(0);
  const previousIndex = useRef(activeIndex);
  const dragOrigin = useSharedValue<number | null>(null);
  const presence = useSharedValue(activeIndex < 0 ? 0 : 1);
  const visibility = useSharedValue(1);
  const dockVisibility = useAnimatedStyle(() => ({
    opacity: visibility.get(),
    transform: [{ translateY: (1 - visibility.get()) * (dockHeight + sphereRise + bottomOffset) }],
  }));
  const center = useDerivedValue(() => edgeTabInset + position.get() * tabSpacing);
  const path = useDerivedValue(() => dockPath(dockWidth, center.get(), presence.get()));

  useEffect(() => {
    dragOrigin.set(null);
    iconPosition.set(activeIndex);
    if (activeIndex >= 0) position.set(snapToTab(activeIndex, reducedMotion));
    const tabChanged = previousIndex.current !== activeIndex;
    previousIndex.current = activeIndex;
    iconBounce.set(activeIndex >= 0 && tabChanged ? tabBounce(reducedMotion) : 0);
    const visible = activeIndex >= 0 ? 1 : 0;
    presence.set(reducedMotion ? visible : withTiming(visible, { duration: motion.press }));
  }, [activeIndex, dragOrigin, iconBounce, iconPosition, position, presence, reducedMotion]);

  useEffect(() => {
    const next = hidden ? 0 : 1;
    visibility.set(reducedMotion ? next : withTiming(next, { duration: motion.control }));
  }, [hidden, reducedMotion, visibility]);

  function feedback() {
    if (!haptics || web) return;
    const effect = android
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Frequent_Tick)
      : Haptics.selectionAsync();
    void effect.catch(() => {});
  }

  function selectTab(index: number) {
    const route = state.routes.find(item => item.name === tabs[index]?.name);
    if (route) {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!event.defaultPrevented) {
        if (index === activeIndex) {
          iconBounce.set(tabBounce(reducedMotion));
        } else {
          feedback();
          navigateToTab(route.key);
        }
        return;
      }
    }
    iconPosition.set(activeIndex);
    if (activeIndex >= 0) position.set(snapToTab(activeIndex, reducedMotion));
  }

  function positionForDrag(origin: number, translationX: number) {
    'worklet';
    return Math.min(tabs.length - 1, Math.max(0, origin + translationX / tabSpacing));
  }

  const pan = usePanGesture({
    enabled: !hidden && activeIndex >= 0 && tabSpacing > 0,
    // Horizontal movement activates the drag, even after a stationary hold.
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    maxPointers: 1,
    shouldCancelWhenOutside: false,
    cancelsJSResponder: true,
    onActivate: ({ translationX }) => {
      cancelAnimation(position);
      iconBounce.set(0);
      const origin = position.get();
      dragOrigin.set(origin);
      const next = positionForDrag(origin, translationX);
      position.set(next);
      iconPosition.set(next);
    },
    onUpdate: ({ translationX }) => {
      const origin = dragOrigin.get();
      if (origin === null) return;
      const next = positionForDrag(origin, translationX);
      position.set(next);
      iconPosition.set(next);
    },
    onDeactivate: ({ canceled, translationX }) => {
      const origin = dragOrigin.get();
      if (origin === null) return;
      dragOrigin.set(null);
      const index = canceled ? activeIndex : Math.round(positionForDrag(origin, translationX));
      iconPosition.set(index);
      position.set(snapToTab(index, reducedMotion));
      if (index !== activeIndex) scheduleOnRN(selectTab, index);
    },
  });

  return (
    <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} aria-hidden={hidden} accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={[styles.overlay, { bottom: bottomOffset, left, right }, dockVisibility]}
      onLayout={web ? ({ nativeEvent }) => setWebWidth(nativeEvent.layout.width) : undefined}>
      {dockWidth > 0 && <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
        <View collapsable={false} style={[styles.dock, { width: dockWidth }]}>
          <View pointerEvents="none" style={styles.material}>
            <DockGlass width={dockWidth} dark={dark} path={path} center={center} presence={presence}
              iconPosition={iconPosition} iconBounce={iconBounce} tabs={tabs} tabSpacing={tabSpacing} blurTarget={blurTarget} />
          </View>
          <View pointerEvents="box-none" accessibilityRole="tablist" style={StyleSheet.absoluteFill}>
            {tabs.map((tab, index) => {
              const tabCenter = edgeTabInset + index * tabSpacing;
              const touchWidth = Math.max(48, tabSpacing);
              return (
                <Pressable
                  key={tab.name}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: index === activeIndex }}
                  accessibilityLabel={tab.label}
                  tabIndex={hidden ? -1 : 0}
                  testID={`life-bank-tab-${tab.name}`}
                  style={[styles.tab, {
                    left: tabCenter - touchWidth / 2, width: touchWidth,
                  }]}
                  onPress={() => selectTab(index)}
                >
                  <Text accessible={false} numberOfLines={1} adjustsFontSizeToFit
                    style={[styles.tabLabel, { color: index === activeIndex
                      ? dark ? colors.dark.gold : palette.goldInk
                      : dark ? colors.dark.text : palette.muted },
                    index === activeIndex && styles.selectedTabLabel]}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </GestureDetector>}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  overlay: { position: 'absolute', alignItems: 'center', zIndex: 1 },
  dock: { height: sphereRise + dockHeight },
  material: { position: 'absolute', top: sphereRise, left: 0, right: 0, bottom: 0 },
  tab: {
    position: 'absolute', top: 0, bottom: 0, minHeight: 48, borderRadius: 24,
  },
  tabLabel: { position: 'absolute', left: 0, right: 0, bottom: 4, fontSize: 11,
    lineHeight: 15, textAlign: 'center', fontWeight: '500' },
  selectedTabLabel: { fontWeight: '700' },
});
