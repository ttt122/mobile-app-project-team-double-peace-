import { Image } from 'expo-image';
import { router, useFocusEffect, useIsFocused, useRoute } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef, type PropsWithChildren, type Ref } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
  type LayoutRectangle, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDockScroll } from './dock-scroll';
import { Icon, type IconName } from './icons';
import { Action, IconButton, Press, Pulse, Toast, type ToastMessage } from './interactions';
import { Reveal } from './motion';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';
import { layout } from '@/theme/tokens';

const brandMark = require('../../assets/images/life-bank-mark.png');

const menuItems = [
  { label: '設定', path: '/more', icon: 'settings' },
  { label: 'アカウント', path: '/auth-test', icon: 'account' },
] as const;

function PageHeader({ demo, refreshing, reload }: { demo: boolean; refreshing: boolean; reload: () => void }) {
  const { reducedMotion } = useLifeBank();
  const [expanded, setExpanded] = useState(false);
  const [actionsTop, setActionsTop] = useState(0);
  const [toggleLayout, setToggleLayout] = useState<LayoutRectangle | null>(null);
  const closeMenu = useCallback(() => setExpanded(false), []);
  useFocusEffect(useCallback(() => closeMenu, [closeMenu]));
  const menuOpen = expanded && toggleLayout !== null;
  const toggleTop = actionsTop + (toggleLayout?.y ?? 0);

  return (
    <>
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Image source={brandMark} contentFit="contain" accessible={false} style={styles.brandMark} />
          </View>
          <Text style={styles.brandText}>DO PANK</Text>
        </View>
        <View style={styles.headerActions} onLayout={event => setActionsTop(event.nativeEvent.layout.y)}>
          {demo ? (
            <Press onPress={() => { setExpanded(false); router.navigate('/more'); }}
              accessibilityLabel="サンプル表示の設定" style={styles.demoBadge}>
              <View style={styles.badgeDot} />
              <Text style={styles.badgeLabel}>サンプル表示</Text>
            </Press>
          ) : (
            <IconButton icon="refresh" bordered label="読み込み直す" onPress={reload} disabled={refreshing} busy={refreshing} />
          )}
          <Press accessibilityLabel="メニュー" accessibilityState={{ expanded: menuOpen }}
            onLayout={event => setToggleLayout(event.nativeEvent.layout)}
            onPress={() => setExpanded(true)} style={[styles.menuToggle, menuOpen && styles.hiddenToggle]}>
            <Icon name="menu" size={21} color={palette.goldInk} />
          </Press>
        </View>
      </View>
      {menuOpen && <Modal transparent visible onRequestClose={closeMenu}
        animationType={reducedMotion ? 'none' : 'fade'} statusBarTranslucent navigationBarTranslucent>
        <View style={styles.overlay} accessibilityViewIsModal onAccessibilityEscape={closeMenu}>
          <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={closeMenu} />
          <SafeAreaView style={styles.overlay} pointerEvents="box-none">
            <View pointerEvents="box-none" style={[styles.overlayFrame, { paddingTop: toggleTop + toggleLayout.height + gap(2) }]}>
              <Press accessibilityLabel="メニューを閉じる" accessibilityState={{ expanded: true }} onPress={closeMenu}
                style={[styles.menuToggle, styles.closeToggle, { top: toggleTop, width: toggleLayout.width, height: toggleLayout.height }]}>
                <Icon name="close" size={21} color={palette.goldInk} />
              </Press>
              <Reveal style={styles.menuPanel}>
                <ScrollView keyboardShouldPersistTaps="always" contentContainerStyle={styles.menuContent}>
                  {menuItems.map(item => (
                    <Press key={item.path} accessibilityLabel={item.label} style={styles.menuItem} onPress={() => {
                      closeMenu();
                      router.navigate(item.path);
                    }}>
                      <Icon name={item.icon} size={20} color={palette.goldInk} />
                      <Text style={[typography.strong, styles.menuLabel]}>{item.label}</Text>
                      <Icon name="chevron" size={15} color={palette.muted} />
                    </Press>
                  ))}
                </ScrollView>
              </Reveal>
            </View>
          </SafeAreaView>
        </View>
      </Modal>}
    </>
  );
}

export function Page({ title, description, children, showWithoutData = false, home = false, notice, scrollRef }: PropsWithChildren<{
  title: string; description?: string; showWithoutData?: boolean; home?: boolean;
  notice?: { message: ToastMessage | null; onDismiss: () => void };
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
}>) {
  const { demo, overview, refreshing, refresh, error } = useLifeBank();
  const dock = useDockScroll();
  const { key: routeKey } = useRoute();
  const focused = useIsFocused();
  const scroll = useRef({ last: 0, travel: 0, hidden: false });
  const reload = () => { void refresh(); };

  useFocusEffect(useCallback(() => {
    scroll.current = { last: 0, travel: 0, hidden: false };
    return () => dock?.setHidden(routeKey, false);
  }, [dock, routeKey]));

  function updateDock({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!dock || !focused) return;
    const bottom = Math.max(0, nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height);
    const y = Math.min(bottom, Math.max(0, nativeEvent.contentOffset.y));
    const state = scroll.current;
    const delta = y - state.last;
    state.last = y;
    const atEdge = y <= gap(2) || bottom - y <= gap(3);
    if (delta === 0 && !atEdge) return;
    if (atEdge) state.travel = 0;
    else state.travel = Math.sign(delta) === Math.sign(state.travel) ? state.travel + delta : delta;
    const hidden = atEdge || state.travel < -gap(4) ? false
      : state.travel > gap(6) || state.hidden;
    if (hidden !== state.hidden) {
      state.hidden = hidden;
      dock.setHidden(routeKey, hidden);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.frame} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <PageHeader demo={demo} refreshing={refreshing} reload={reload} />
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[styles.content, home && styles.homeContent,
            dock && { paddingBottom: (home ? 0 : gap(8)) + dock.bottomPadding }]}
          onScroll={updateDock}
          scrollEventThrottle={32}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={!demo && Platform.OS !== 'web' ? <RefreshControl
            refreshing={refreshing && Boolean(overview)}
            onRefresh={reload} colors={[palette.goldInk]} tintColor={palette.goldInk}
            progressBackgroundColor={palette.surface} /> : undefined}>
          {!home && <Reveal style={styles.pageTitle}>
            <Text accessibilityRole="header" style={typography.title}>{title}</Text>
            {description && <Text style={typography.small}>{description}</Text>}
          </Reveal>}
          {error && <Empty title="再読み込みが必要です" icon="refresh" description={error}>
            <Action label="再読み込み" icon="refresh" onPress={reload} disabled={refreshing} />
          </Empty>}
          {overview || showWithoutData ? children : !error && <Skeleton />}
        </ScrollView>
        {notice && <Toast {...notice} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function SectionHeader({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={[typography.section, styles.sectionTitle]}>{title}</Text>
      {action && onPress && <Press onPress={onPress} style={styles.sectionAction}>
        <Text style={styles.sectionLink}>{action}</Text><Icon name="chevron" size={15} color={palette.goldInk} />
      </Press>}
    </View>
  );
}

export function Empty({ title, description, icon, children }: PropsWithChildren<{
  title: string; description?: string; icon: IconName;
}>) {
  return (
    <Reveal style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={21} color={palette.goldInk} /></View>
      <View style={styles.emptyCopy}>
        <Text style={typography.strong}>{title}</Text>
        {description && <Text style={typography.small}>{description}</Text>}
      </View>
      {children && <View style={styles.emptyAction}>{children}</View>}
    </Reveal>
  );
}

function Skeleton() {
  return (
    <View accessible accessibilityLabel="読み込み中" accessibilityRole="progressbar" style={styles.skeleton}>
      <View style={styles.skeletonPanel}>
        <Pulse style={{ width: '30%', height: 12 }} />
        <Pulse style={{ width: '58%', height: 40 }} />
        <Pulse style={{ width: '72%', height: 14 }} />
      </View>
      <Pulse style={{ width: '38%', height: 20 }} />
      <View style={styles.skeletonPanel}>
        <Pulse style={{ width: '90%', height: 14 }} />
        <Pulse style={{ width: '70%', height: 14 }} />
        <Pulse style={{ width: '80%', height: 14 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Platform.OS === 'web' ? layout.outerBackground.light : palette.background },
  frame: { alignSelf: 'center', width: '100%', maxWidth: layout.maxWidth, flex: 1, backgroundColor: palette.background },
  header: {
    minHeight: 66, paddingHorizontal: gap(5), paddingVertical: gap(2), flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', borderBottomColor: palette.line, borderBottomWidth: 1,
    backgroundColor: palette.surface, gap: gap(2),
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: gap(2), flexShrink: 1 },
  brandIcon: { width: 34, height: 34, borderRadius: corner.control, borderWidth: 1, borderColor: palette.line,
    backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  brandMark: { width: 26, height: 26 },
  brandText: { color: palette.ink, fontSize: 15, fontWeight: '700', letterSpacing: 2.2, flexShrink: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: gap(1) },
  menuToggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderColor: palette.line, borderWidth: 1 },
  hiddenToggle: { opacity: 0 },
  overlay: { flex: 1 },
  overlayFrame: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: layout.maxWidth },
  closeToggle: { position: 'absolute', right: gap(5), backgroundColor: palette.surface },
  menuPanel: { flexGrow: 0, flexShrink: 1, alignSelf: 'flex-end', minWidth: 180, maxWidth: '90%', marginRight: gap(5),
    borderRadius: corner.control, borderColor: palette.line, borderWidth: 1, backgroundColor: palette.surface },
  menuContent: { padding: gap(1) },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: gap(2), padding: gap(2) },
  menuLabel: { flex: 1 },
  demoBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: gap(2) },
  badgeDot: { backgroundColor: palette.gold, width: 6, height: 6, borderRadius: 3 },
  badgeLabel: { ...typography.small, color: palette.goldInk, fontWeight: '600' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: gap(5), paddingTop: gap(5), paddingBottom: gap(8), gap: gap(5) },
  homeContent: { paddingHorizontal: 0, paddingTop: 0, gap: 0 },
  pageTitle: { gap: gap(1) },
  sectionHeader: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap(2) },
  sectionTitle: { flexShrink: 1 },
  sectionAction: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', minHeight: 44, gap: gap(1), paddingLeft: gap(2) },
  sectionLink: { color: palette.goldInk, fontSize: 13, fontWeight: '600' },
  empty: { gap: gap(3), padding: gap(4), backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: corner.panel },
  emptyIcon: { width: 40, height: 40, borderRadius: corner.control, backgroundColor: palette.goldSoft, alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { gap: gap(1) },
  emptyAction: { alignSelf: 'flex-start' },
  skeleton: { gap: gap(5) },
  skeletonPanel: { gap: gap(4), padding: gap(5), backgroundColor: palette.surface, borderRadius: corner.panel },
});
