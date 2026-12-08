import { BlurTargetView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router/js-tabs';
import { createRef, useEffect, useState, type ComponentProps, type ComponentRef, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import { useDerivedValue, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLifeBank } from '@/life-bank/session';
import { gap, motion, palette } from '@/life-bank/theme';
import { layout } from '@/theme/tokens';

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

export function LifeBankNavigation() {
  const { reducedMotion } = useLifeBank();
  const { bottom } = useSafeAreaInsets();
  const [blurTargets] = useState<Record<string, RefObject<ComponentRef<typeof View> | null>>>(() => Object.fromEntries(
    [...tabs.map(tab => tab.name), 'more', 'auth-test', 'explore'].map(name => [name, createRef<ComponentRef<typeof View>>()]),
  ));
  const bottomOffset = Math.max(bottom, gap(3)) + gap(1);
  // Let the glass sample the last strip of scroll content, with clearance for the sphere.
  const screenPadding = bottomOffset + dockHeight - gap(2);

  return (
    <Tabs
      backBehavior="history"
      screenLayout={({ children, route }) => android ? (
        <BlurTargetView ref={blurTargets[route.name]} style={[styles.screen, { paddingBottom: screenPadding }]}>
          {children}
        </BlurTargetView>
      ) : (
        <View style={[styles.screen, { paddingBottom: screenPadding }]}>{children}</View>
      )}
      screenOptions={{
        headerShown: false,
        animation: reducedMotion ? 'none' : 'fade',
        transitionSpec: reducedMotion ? undefined : { animation: 'timing', config: { duration: motion.page } },
        sceneStyle: { backgroundColor: palette.background },
      }}
      tabBar={props => (
        <GlassTabBar {...props} bottomOffset={bottomOffset} blurTarget={blurTargets[props.state.routes[props.state.index]?.name]} />
      )}>
      {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
      <Tabs.Screen name="more" options={{ title: '設定' }} />
      <Tabs.Screen name="auth-test" options={{ title: 'アカウント' }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
    </Tabs>
  );
}

function GlassTabBar({ state, emitter, navigateToTab, bottomOffset, blurTarget }: TabBarProps & {
  bottomOffset: number; blurTarget?: RefObject<ComponentRef<typeof View> | null>;
}) {
  const { haptics, reducedMotion } = useLifeBank();
  const { left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dockWidth = Math.min(Math.round((width - left - right) * 0.93), layout.maxWidth);
  const dark = useColorScheme() === 'dark';
  const activeName = state.routes[state.index]?.name;
  const activeIndex = tabs.findIndex(tab => tab.name === activeName);
  const tabSpacing = (dockWidth - edgeTabInset * 2) / (tabs.length - 1);
  const position = useSharedValue(Math.max(0, activeIndex));
  const presence = useSharedValue(activeIndex < 0 ? 0 : 1);
  const center = useDerivedValue(() => edgeTabInset + position.get() * tabSpacing);
  const path = useDerivedValue(() => dockPath(dockWidth, center.get(), presence.get()));

  useEffect(() => {
    if (activeIndex >= 0) {
      position.set(reducedMotion ? activeIndex : withSpring(activeIndex, {
        stiffness: 340, damping: 32, mass: 0.82, overshootClamping: true,
      }));
    }
    const visible = activeIndex >= 0 ? 1 : 0;
    presence.set(reducedMotion ? visible : withTiming(visible, { duration: motion.press }));
  }, [activeIndex, position, presence, reducedMotion]);

  function feedback() {
    if (!haptics || web) return;
    const effect = android
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Frequent_Tick)
      : Haptics.selectionAsync();
    void effect.catch(() => {});
  }

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { bottom: bottomOffset, left, right }]}>
      <View pointerEvents="box-none" style={[styles.dock, { width: dockWidth }]}>
        <View pointerEvents="none" style={styles.material}>
          <DockGlass width={dockWidth} dark={dark} path={path} center={center} presence={presence}
            icon={tabs[activeIndex]?.path} tabs={tabs} tabSpacing={tabSpacing} blurTarget={blurTarget} />
        </View>
        <View pointerEvents="box-none" accessibilityRole="tablist" style={StyleSheet.absoluteFill}>
          {tabs.map((tab, index) => {
            const route = state.routes.find(item => item.name === tab.name);
            const selected = index === activeIndex;
            const tabCenter = edgeTabInset + index * tabSpacing;
            const touchWidth = Math.max(48, tabSpacing);
            return (
              <Pressable
                key={tab.name}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={tab.label}
                testID={`life-bank-tab-${tab.name}`}
                style={[styles.tab, {
                  left: tabCenter - touchWidth / 2, width: touchWidth,
                }]}
                onPress={() => {
                  if (!route) return;
                  const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!selected && !event.defaultPrevented) {
                    feedback();
                    navigateToTab(route.key);
                  }
                }}
              />
            );
          })}
        </View>
      </View>
    </View>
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
});
