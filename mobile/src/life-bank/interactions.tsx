import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Switch, Text,
  TextInput, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from './icons';
import { amountNumber } from './overview';
import { useLifeBank } from './session';
import { corner, gap, motion, palette, typography } from './theme';
import { layout, overlay } from '@/theme/tokens';

const nativeDriver = Platform.OS !== 'web';
const easeOut = Easing.out(Easing.cubic);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function animate(value: Animated.Value, toValue: number, duration: number) {
  return Animated.timing(value, { toValue, duration, easing: easeOut, useNativeDriver: nativeDriver, isInteraction: false });
}

type PressProps = Omit<PressableProps, 'children' | 'style'> & PropsWithChildren<{ style?: StyleProp<ViewStyle> }>;

export function Press({ children, style, onPressIn, onPressOut, ...props }: PressProps) {
  const { reducedMotion } = useLifeBank();
  const [shade] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));
  const [focused, setFocused] = useState(false);
  const ripple = Platform.OS === 'android' && !reducedMotion;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      {...(!nativeDriver ? { dataSet: { lifeBankPress: 'true' } } : {})}
      android_ripple={ripple ? { color: '#211c141a', foreground: true } : undefined}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }}
      onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      onPressIn={event => {
        if (nativeDriver && !reducedMotion) animate(scale, 0.98, 95).start();
        if (!ripple) {
          shade.stopAnimation();
          shade.setValue(1);
        }
        onPressIn?.(event);
      }}
      onPressOut={event => {
        if (nativeDriver && !reducedMotion) {
          Animated.spring(scale, { toValue: 1, stiffness: 340, damping: 27, mass: 0.75,
            useNativeDriver: true, isInteraction: false }).start();
        }
        if (!ripple) animate(shade, 0, reducedMotion ? 0 : motion.press).start();
        onPressOut?.(event);
      }}
      style={[styles.press, style, nativeDriver && !reducedMotion && { transform: [{ scale }] }]}>
      {children}
      {!ripple && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade, { opacity: shade }]} />}
      {focused && Platform.OS === 'web' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.focus]} />}
    </AnimatedPressable>
  );
}

export function Action({ label, onPress, icon, kind = 'secondary', disabled = false }: {
  label: string; onPress: () => void; icon?: IconName; kind?: 'primary' | 'secondary' | 'text'; disabled?: boolean;
}) {
  const primary = kind === 'primary';
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityState={{ disabled }}
      style={[styles.action, primary && styles.primary, kind === 'secondary' && styles.secondary, disabled && styles.disabled]}>
      <Text style={[typography.strong, kind === 'text' && styles.goldText, primary && styles.whiteText]}>{label}</Text>
      {icon && <Icon name={icon} size={17} color={primary ? palette.surface : palette.goldInk} />}
    </Press>
  );
}

export function IconButton({ icon, label, onPress, disabled, busy, bordered = false }: {
  icon: IconName; label: string; onPress: () => void; disabled?: boolean; busy?: boolean; bordered?: boolean;
}) {
  return (
    <Press accessibilityLabel={label} accessibilityState={{ disabled, busy }} onPress={onPress} disabled={disabled}
      style={[styles.iconButton, bordered && styles.iconBorder]}>
      {busy ? <Pulse style={styles.iconPlaceholder} /> : <Icon name={icon} size={20} color={palette.goldInk} />}
    </Press>
  );
}

export function Count({ value, style }: { value: number; style?: StyleProp<TextStyle> }) {
  const { reducedMotion } = useLifeBank();
  const displayed = useRef(value);
  const [number, setNumber] = useState(value);

  useFocusEffect(useCallback(() => {
    const from = displayed.current;
    const duration = Math.abs(value - from) < 500 ? 420 : motion.count;
    if (reducedMotion || from === value) {
      displayed.current = value;
      setNumber(value);
      return;
    }
    const start = performance.now();
    let frame: number;
    function step() {
      const progress = Math.max(0, Math.min(1, (performance.now() - start) / duration));
      const next = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      displayed.current = next;
      setNumber(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion, value]));

  return <Text style={style} accessible={false} accessibilityElementsHidden importantForAccessibility="no">{amountNumber.format(number)}</Text>;
}

export function Ring({ count, total, size = 52 }: { count: number; total: number; size?: number }) {
  const { reducedMotion } = useLifeBank();
  const progress = total > 0 ? Math.min(1, count / total) : 0;
  const [value] = useState(() => new Animated.Value(progress));
  const half = size / 2;
  const width = size > 64 ? 6 : 4;

  useEffect(() => {
    const transition = animate(value, progress, reducedMotion ? 0 : motion.control);
    transition.start();
    return () => transition.stop();
  }, [progress, reducedMotion, value]);

  const first = value.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '180deg', '180deg'] });
  const second = value.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '0deg', '180deg'] });
  const disc = { width: size, height: size, borderRadius: half };
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="達成状況"
      accessibilityValue={{ text: `${total}件中${count}件を達成` }}
      style={[styles.ring, disc]}>
      <View style={[styles.mask, { left: half, width: half, height: size }]}>
        <Animated.View style={[styles.disc, disc, { left: -half, transform: [{ rotate: first }] }]}>
          <View style={[styles.arc, { width: half, height: size }]} />
        </Animated.View>
      </View>
      <View style={[styles.mask, { left: 0, width: half, height: size }]}>
        <Animated.View style={[styles.disc, disc, { transform: [{ rotate: second }] }]}>
          <View style={[styles.arc, { left: half, width: half, height: size }]} />
        </Animated.View>
      </View>
      <View style={[styles.ringCenter, { width: size - 2 * width, height: size - 2 * width, borderRadius: half }]}>
        {total > 0 && count === total ? <Icon name="check" size={18} color={palette.success} /> :
          <Text accessible={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55}
            maxFontSizeMultiplier={1.25} style={[typography.strong, styles.ringText]}>{count}/{total}</Text>}
      </View>
    </View>
  );
}

export function Pulse({ style }: { style: StyleProp<ViewStyle> }) {
  const { reducedMotion } = useLifeBank();
  const [value] = useState(() => new Animated.Value(0.72));

  useEffect(() => {
    if (reducedMotion) { value.setValue(1); return; }
    const pulse = Animated.loop(Animated.sequence([animate(value, 1, 640), animate(value, 0.52, 640)]));
    pulse.start();
    return () => pulse.stop();
  }, [reducedMotion, value]);

  return <Animated.View accessible={false} style={[styles.pulse, style, { opacity: value }]} />;
}

export function Toggle({ value, label, description, onChange }: {
  value: boolean; label: string; description?: string; onChange: (value: boolean) => void;
}) {
  // The native switch owns its transition and follows the system accessibility preferences.
  return (
    <View style={styles.toggleRow}>
      <View style={styles.grow}>
        <Text style={typography.strong}>{label}</Text>
        {description && <Text style={typography.small}>{description}</Text>}
      </View>
      <Switch accessibilityLabel={label} accessibilityHint={description} value={value} onValueChange={onChange}
        trackColor={{ false: '#cfcdc2', true: palette.success }} thumbColor={palette.surface}
        ios_backgroundColor="#cfcdc2" />
    </View>
  );
}

export function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { reducedMotion } = useLifeBank();
  const [focused, setFocused] = useState(false);
  const floating = focused || value.length > 0;
  const [opacity] = useState(() => new Animated.Value(floating ? 1 : 0));
  const label = '明細を検索';

  useEffect(() => {
    const transition = animate(opacity, floating ? 1 : 0, reducedMotion ? 0 : motion.press);
    transition.start();
    return () => transition.stop();
  }, [floating, opacity, reducedMotion]);

  return (
    <View style={[styles.field, focused && styles.fieldFocused]}>
      <Icon name="search" size={19} color={palette.goldInk} />
      <View style={styles.grow}>
        <Animated.Text accessible={false} accessibilityElementsHidden importantForAccessibility="no"
          style={[typography.small, styles.fieldLabel, { opacity,
            transform: [{ translateY: reducedMotion ? 0 : opacity.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }],
          }]}>{label}</Animated.Text>
        <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} value={value}
          onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          placeholder={floating ? undefined : label} placeholderTextColor={palette.muted} returnKeyType="search"
          style={[typography.body, styles.input, floating && styles.inputFloating]} />
      </View>
      {value.length > 0 && <IconButton icon="close" label="検索をクリア" onPress={() => onChange('')} />}
    </View>
  );
}

export type ToastMessage = { label: string; detail?: string };

export function Toast({ message, onDismiss }: { message: ToastMessage | null; onDismiss: () => void }) {
  const { reducedMotion } = useLifeBank();
  const [appearing] = useState(() => new Animated.Value(0));
  const dismissRef = useRef(onDismiss);

  useEffect(() => { dismissRef.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    if (!message) return;
    appearing.setValue(0);
    animate(appearing, 1, reducedMotion ? 0 : motion.control).start();
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility([message.label, message.detail].filter(Boolean).join('。'));
    }
    const timer = setTimeout(() => dismissRef.current(), overlay.depositToastAutoDismissMs);
    return () => { clearTimeout(timer); appearing.stopAnimation(); };
  }, [message, appearing, reducedMotion]);

  if (!message) return null;
  return (
    <Animated.View accessibilityLiveRegion="polite" style={[styles.toast, {
      opacity: appearing,
      transform: [{ translateY: appearing.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
    }]}>
      <Icon name="check" color={palette.success} />
      <View style={styles.grow}>
        <Text style={typography.strong}>{message.label}</Text>
        {message.detail && <Text style={typography.small}>{message.detail}</Text>}
      </View>
      <IconButton icon="close" label="通知を閉じる" onPress={onDismiss} />
    </Animated.View>
  );
}

export function BottomSheet({ title, onClose, children }: PropsWithChildren<{ title: string; onClose: () => void }>) {
  const { reducedMotion } = useLifeBank();
  const { bottom } = useSafeAreaInsets();
  const [progress] = useState(() => new Animated.Value(0));
  const closing = useRef(false);

  useEffect(() => {
    const transition = animate(progress, 1, reducedMotion ? 0 : motion.page);
    transition.start();
    return () => transition.stop();
  }, [progress, reducedMotion]);

  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    if (reducedMotion) { onClose(); return; }
    animate(progress, 0, motion.control).start(onClose);
  }

  return (
    <Modal transparent visible onRequestClose={dismiss} animationType="none" statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={styles.modal}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]} />
        <Pressable accessible={false} importantForAccessibility="no" onPress={dismiss} style={StyleSheet.absoluteFill} />
        <Animated.View accessibilityViewIsModal style={[styles.sheet, {
          paddingBottom: Math.max(bottom, gap(4)) + gap(2),
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) }],
        }]}>
          <View style={styles.sheetHeader}>
            <Text accessibilityRole="header" style={[typography.section, styles.grow]}>{title}</Text>
            <IconButton icon="close" label="詳細を閉じる" onPress={dismiss} />
          </View>
          {children}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export function SwipeConfirm({ onConfirm, disabled = false }: { onConfirm: () => void; disabled?: boolean }) {
  const { reducedMotion } = useLifeBank();
  const [width, setWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(0));
  const distance = Math.max(0, width - 52);

  const drag = usePanGesture({
    enabled: !disabled && distance > 0,
    disableReanimated: true,
    activeOffsetX: 8,
    failOffsetY: [-16, 16],
    maxPointers: 1,
    onActivate: () => position.stopAnimation(),
    onUpdate: ({ translationX }) => position.setValue(Math.max(0, Math.min(distance, translationX))),
    onDeactivate: ({ canceled, translationX }) => {
      animate(position, 0, reducedMotion ? 0 : motion.press).start();
      if (!disabled && !canceled && translationX >= distance * 0.82) onConfirm();
    },
  });

  return (
    <View style={styles.confirmBlock}>
      <GestureDetector gesture={drag} touchAction="pan-y" userSelect="none">
        <View collapsable={false} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          testID="quest-swipe-track" onLayout={event => setWidth(event.nativeEvent.layout.width)} style={styles.swipeRail}>
          <View pointerEvents="none" style={styles.swipeContent}>
            <Text style={[typography.strong, styles.swipeLabel]}>スワイプして達成</Text>
            <Animated.View style={[styles.swipeThumb, { transform: [{ translateX: position }] }]}>
              <Icon name="arrow" color={palette.surface} />
            </Animated.View>
          </View>
        </View>
      </GestureDetector>
      <Action label="ボタンで達成する" onPress={onConfirm} kind="text" disabled={disabled} />
    </View>
  );
}

export function SuccessMark() {
  const { reducedMotion } = useLifeBank();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const transition = animate(progress, 1, reducedMotion ? 0 : motion.control);
    transition.start();
    return () => transition.stop();
  }, [progress, reducedMotion]);
  return (
    <Animated.View accessible={false} style={[styles.successMark, {
      opacity: progress,
      transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
    }]}>
      <Icon name="check" size={21} color={palette.success} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  press: { overflow: 'hidden', borderRadius: corner.control },
  shade: { backgroundColor: '#6956311c' },
  focus: { borderWidth: 2, borderColor: palette.goldInk, borderRadius: corner.control },
  action: { minHeight: 46, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: gap(2), paddingHorizontal: gap(3), paddingVertical: gap(2) },
  primary: { backgroundColor: palette.solid },
  secondary: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.goldLine },
  disabled: { opacity: 0.55 },
  whiteText: { color: palette.surface, textAlign: 'center' },
  goldText: { color: palette.goldInk, textAlign: 'center' },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  iconBorder: { borderColor: palette.line, borderWidth: 1, backgroundColor: palette.surface },
  iconPlaceholder: { width: 18, height: 18, borderRadius: 9 },
  ring: { alignItems: 'center', justifyContent: 'center', backgroundColor: palette.platinum },
  ringCenter: { backgroundColor: palette.surface, justifyContent: 'center', alignItems: 'center' },
  ringText: { fontVariant: ['tabular-nums'] },
  mask: { position: 'absolute', top: 0, overflow: 'hidden' },
  disc: { position: 'absolute', top: 0, overflow: 'hidden' },
  arc: { position: 'absolute', top: 0, backgroundColor: palette.gold },
  pulse: { backgroundColor: palette.line, borderRadius: corner.control },
  grow: { flex: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 68, gap: gap(4), paddingVertical: gap(2) },
  field: { minHeight: 58, borderWidth: 1, borderColor: palette.line, borderRadius: corner.control, flexDirection: 'row',
    gap: gap(2), alignItems: 'center', paddingLeft: gap(3), paddingRight: gap(1), backgroundColor: palette.surface },
  fieldFocused: { borderColor: palette.goldInk },
  fieldLabel: { position: 'absolute', top: 4 },
  input: { minHeight: 52, padding: 0, paddingRight: gap(2) },
  inputFloating: { paddingTop: gap(4) },
  toast: { position: 'absolute', left: gap(4), right: gap(4), bottom: gap(3), alignSelf: 'center', maxWidth: layout.maxWidth - gap(8),
    flexDirection: 'row', alignItems: 'center', gap: gap(2), paddingLeft: gap(3), paddingVertical: gap(1), backgroundColor: palette.surface,
    borderColor: palette.goldLine, borderWidth: 1, borderRadius: corner.panel },
  modal: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { backgroundColor: palette.scrim },
  sheet: { width: '100%', maxWidth: layout.maxWidth, maxHeight: '88%', borderTopLeftRadius: corner.sheet, borderTopRightRadius: corner.sheet,
    backgroundColor: palette.surface, paddingHorizontal: gap(5), paddingTop: gap(3) },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: gap(2), marginBottom: gap(2) },
  confirmBlock: { gap: gap(1), marginTop: gap(5) },
  swipeRail: { height: 52, borderRadius: corner.control, backgroundColor: palette.goldSoft },
  swipeContent: { flex: 1, justifyContent: 'center', paddingHorizontal: 52 },
  swipeLabel: { color: palette.goldInk, textAlign: 'center' },
  swipeThumb: { position: 'absolute', width: 44, height: 44, left: 4, top: 4, borderRadius: corner.control,
    backgroundColor: palette.solid, justifyContent: 'center', alignItems: 'center' },
  successMark: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.successSoft, alignItems: 'center', justifyContent: 'center' },
});
