import { Tabs } from 'expo-router/js-tabs';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/life-bank/icons';
import { Press } from '@/life-bank/interactions';
import { useLifeBank } from '@/life-bank/session';
import { gap, motion, palette } from '@/life-bank/theme';
import { layout } from '@/theme/tokens';

const tabs = [
  { name: 'index', label: '口座', icon: 'book' },
  { name: 'quests', label: 'クエスト', icon: 'quests' },
  { name: 'bank', label: '明細', icon: 'history' },
  { name: 'skills', label: '目標', icon: 'skills' },
  { name: 'store', label: 'ストア', icon: 'store' },
] as const satisfies readonly { name: string; label: string; icon: IconName }[];

export function LifeBankNavigation() {
  const { reducedMotion } = useLifeBank();
  const { bottom, left, right } = useSafeAreaInsets();

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        animation: reducedMotion ? 'none' : 'fade',
        transitionSpec: reducedMotion ? undefined : { animation: 'timing', config: { duration: motion.page } },
        sceneStyle: { backgroundColor: palette.background },
      }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <View style={[styles.bar, { paddingLeft: left, paddingRight: right }]}>
          <View accessibilityRole="tablist" style={[styles.items, { paddingBottom: Math.max(bottom, gap(2)) }]}>
            {tabs.map(tab => {
              const route = state.routes.find(item => item.name === tab.name);
              const selected = state.routes[state.index]?.name === tab.name;
              return (
                <Press
                  key={tab.name}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={tab.label}
                  style={[styles.tab, selected && styles.selected]}
                  onPress={() => {
                    if (!route) return;
                    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                    if (!selected && !event.defaultPrevented) navigateToTab(route.key);
                  }}>
                  <Icon name={tab.icon} size={21} color={selected ? palette.goldInk : palette.muted} />
                  <Text allowFontScaling maxFontSizeMultiplier={1.35} style={[styles.label, selected && styles.selectedLabel]}>{tab.label}</Text>
                </Press>
              );
            })}
          </View>
        </View>
      )}>
      {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
      <Tabs.Screen name="stocks" options={{ title: '株' }} />
      <Tabs.Screen name="more" options={{ title: '設定' }} />
      <Tabs.Screen name="auth-test" options={{ title: 'アカウント' }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: Platform.OS === 'web' ? layout.outerBackground.light : palette.surface },
  items: { flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: layout.maxWidth,
    backgroundColor: palette.surface, borderTopWidth: 1, borderColor: palette.line,
    paddingHorizontal: gap(2), paddingTop: gap(2), gap: 2 },
  tab: { flex: 1, minHeight: 50, borderRadius: gap(2), alignItems: 'center', justifyContent: 'center', paddingVertical: gap(1), gap: 3 },
  selected: { backgroundColor: palette.goldSoft },
  label: { color: palette.muted, fontSize: 10, fontWeight: '500', textAlign: 'center' },
  selectedLabel: { color: palette.goldInk, fontWeight: '700' },
});
