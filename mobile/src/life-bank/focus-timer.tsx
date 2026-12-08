import { createContext, useContext, useEffect, useReducer, useState, type PropsWithChildren } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';

import { componentSizes } from '@/theme/tokens';
import { readyCountdown, updateCountdown } from './countdown';
import { Icon } from './icons';
import { Action, BottomSheet, Press } from './interactions';
import { ProgressFill } from './motion';
import { corner, gap, palette, typography } from './theme';

const durations = [1, 5, 15, 25];
const statusText = { ready: '集中する時間', running: '計測中', paused: '一時停止中', finished: '設定時間が終了しました' };
const TimerContext = createContext<{ open: () => void; summary: string } | null>(null);

export function FocusTimerProvider({ children }: PropsWithChildren) {
  const [timer, dispatch] = useReducer(updateCountdown, 25, readyCountdown);
  const [visible, setVisible] = useState(false);
  const seconds = Math.ceil(timer.remainingMs / 1000);
  const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  const running = timer.phase === 'running';
  const adjustable = timer.phase === 'ready' || timer.phase === 'finished';

  useEffect(() => {
    if (timer.endsAt === null) return;
    const tick = () => dispatch({ type: 'tick', now: Date.now() });
    const interval = setInterval(tick, 1000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') tick(); });
    return () => { clearInterval(interval); listener.remove(); };
  }, [timer.endsAt]);

  const summary = timer.phase === 'ready' ? '' : timer.phase === 'finished' ? '計測終了' : `${statusText[timer.phase]} ${clock}`;

  return (
    <TimerContext.Provider value={{ open: () => setVisible(true), summary }}>
      {children}
      {visible && <BottomSheet title="練習用タイマー" onClose={() => setVisible(false)}>
        <ScrollView bounces={false} style={styles.scroll} contentContainerStyle={styles.sheet}>
          <View style={styles.display}>
            <Text accessibilityLiveRegion="polite" style={styles.status}>{statusText[timer.phase]}</Text>
            <Text style={styles.clock} numberOfLines={1} adjustsFontSizeToFit
              accessibilityLabel={`残り${Math.floor(seconds / 60)}分${seconds % 60}秒`}>{clock}</Text>
            <View style={styles.track}>
              <ProgressFill percent={100 * (1 - timer.remainingMs / (timer.minutes * 60_000))} style={styles.fill} />
            </View>
          </View>
          {adjustable && <View style={styles.choices}>
            {durations.map(minutes => <Press key={minutes} accessibilityState={{ selected: minutes === timer.minutes }}
              style={[styles.choice, minutes === timer.minutes && styles.chosen]}
              onPress={() => dispatch({ type: 'duration', minutes })}>
              <Text style={typography.strong}>{minutes}分</Text>
            </Press>)}
          </View>}
          {running ? <Action label="一時停止" kind="primary" onPress={() => dispatch({ type: 'pause', now: Date.now() })} /> :
            <Action label={timer.phase === 'paused' ? '再開' : timer.phase === 'finished' ? 'もう一度開始' : '開始'}
              kind="primary" onPress={() => dispatch({ type: 'start', now: Date.now() })} />}
          {timer.phase === 'paused' && <Action label="リセット" kind="text" onPress={() => dispatch({ type: 'reset' })} />}
        </ScrollView>
      </BottomSheet>}
    </TimerContext.Provider>
  );
}

export function TimerShortcut() {
  const timer = useContext(TimerContext);
  if (!timer) throw new Error('FocusTimerProvider is missing');
  return (
    <Press onPress={timer.open} style={styles.shortcut} accessibilityLabel={`練習用タイマー ${timer.summary}`.trim()}>
      <Icon name="clock" size={18} color={palette.goldInk} />
      <View style={styles.shortcutCopy}>
        <Text style={styles.shortcutText}>練習用タイマー</Text>
        {!!timer.summary && <Text style={[typography.small, typography.number]}>{timer.summary}</Text>}
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  shortcut: { flexGrow: 1, flexBasis: 0, minHeight: 52, flexDirection: 'row', gap: gap(2), alignItems: 'center',
    justifyContent: 'center', padding: gap(2), borderRadius: 0 },
  shortcutCopy: { flexShrink: 1 },
  shortcutText: { ...typography.strong, color: palette.goldInk },
  scroll: { flexGrow: 0 },
  sheet: { gap: gap(4) },
  display: { alignItems: 'center', backgroundColor: palette.background, borderRadius: corner.panel, padding: gap(5), gap: gap(2) },
  status: { ...typography.strong, color: palette.goldInk },
  clock: { ...typography.number, alignSelf: 'stretch', textAlign: 'center', fontSize: componentSizes.timerFontSize, fontWeight: '600' },
  track: { height: 4, width: '80%', backgroundColor: palette.line, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: palette.gold },
  choices: { flexDirection: 'row', gap: gap(2) },
  choice: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    borderColor: palette.line, borderRadius: corner.control },
  chosen: { backgroundColor: palette.goldSoft, borderColor: palette.gold },
});
