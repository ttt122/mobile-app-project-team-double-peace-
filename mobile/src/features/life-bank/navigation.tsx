import { Tabs } from 'expo-router/js-tabs';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { animation, layout } from '@/theme/tokens';
import { useLifeBank } from './state';
import { Action, Copy, usePalette } from './ui';

const tabs = [
  { name: 'index', label: '通帳', icon: { ios: 'book.closed', android: 'book' } },
  { name: 'quests', label: 'クエスト', icon: { ios: 'checklist', android: 'checklist' } },
  { name: 'bank', label: '口座', icon: { ios: 'building.columns', android: 'account_balance' } },
  { name: 'more', label: '設定', icon: { ios: 'gearshape', android: 'settings' } },
] as const satisfies readonly { name: string; label: string; icon: SymbolViewProps['name'] }[];

export function LifeBankNavigation() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { state, status, toast, reload } = useLifeBank();
  const tabWidth = Math.min(width - 24, layout.maxWidth - 32);

  if (!state) {
    return (
      <View style={[styles.center, { backgroundColor: palette.bg }]}>
        {status === 'error' ? <Action label="再読み込み" onPress={reload} />
          : <Copy accessibilityLiveRegion="polite">{status === 'web'
            ? 'LIFE BANK は Expo Go（iOS・Android）で開いてください。'
            : 'LIFE BANK を読み込み中…'}</Copy>}
      </View>
    );
  }

  return (
    <>
      <Tabs screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.bg },
        tabBarActiveTintColor: palette.navy,
        tabBarInactiveTintColor: palette.text,
        tabBarActiveBackgroundColor: palette['gold-soft'],
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: { fontWeight: '700', fontSize: 11 },
        tabBarItemStyle: { borderRadius: 24, overflow: 'hidden', paddingVertical: 4 },
        tabBarStyle: [
          styles.tabs,
          { left: (width - tabWidth) / 2, width: tabWidth, bottom: Math.max(insets.bottom, 8) + 6,
            backgroundColor: palette.surface, borderColor: palette.border },
        ],
      }} safeAreaInsets={{ bottom: 0 }}>
        {tabs.map(({ name, label, icon }) => (
          <Tabs.Screen key={name} name={name} options={{
            title: label,
            tabBarAccessibilityLabel: label,
            tabBarIcon: ({ color }) => <SymbolView name={icon} size={18} tintColor={color} />,
          }} />
        ))}
        <Tabs.Screen name="explore" options={{ href: null }} />
      </Tabs>
      {toast && (
        <Animated.View key={toast.title + toast.amount} entering={FadeInDown.duration(animation.depositPopMs).reduceMotion(ReduceMotion.System)}
          accessibilityLiveRegion="polite" accessibilityRole="alert" pointerEvents="none"
          style={[styles.toast, { top: insets.top + 12, backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Copy style={{ color: palette.accent, fontWeight: '700' }}>✓</Copy>
          <View style={{ flexShrink: 1 }}>
            <Copy variant="sm" style={{ fontWeight: '700' }}>{toast.amount.toLocaleString('ja-JP')}円 入金しました</Copy>
            <Copy variant="xs" muted numberOfLines={1}>{toast.title}</Copy>
          </View>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  tabs: {
    position: 'absolute', borderRadius: 28, borderTopWidth: 1, borderWidth: 1,
    height: 60, padding: 5, elevation: 3,
  },
  toast: {
    position: 'absolute', alignSelf: 'center', maxWidth: '90%', zIndex: 5,
    flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 24, borderWidth: 1,
    paddingVertical: 10, paddingHorizontal: 16, elevation: 5,
  },
});
