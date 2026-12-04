import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Quest } from '@/data/models';
import { useLifeBank as useService } from '@/features/life-bank/state';
import { FocusTimerError, type Deposit, type FocusTimerSnapshot, type LifeBankService, type TimerCompletion } from '@/services/life-bank';
import { componentSizes } from '@/theme/tokens';
import { TimerShortcut as FreeTimerShortcut } from './focus-timer';
import { Icon } from './icons';
import { Action, BottomSheet, Press, SuccessMark } from './interactions';
import { formatYen } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

type Mission = Pick<Quest, 'id' | 'title'>;
type TimerAction = (api: LifeBankService) => Promise<void>;
type MissionTimer = {
  start: (mission: Mission, twoMinute?: boolean) => void;
  open: () => void;
  active: boolean;
  pending: boolean;
};
const TimerContext = createContext<MissionTimer | null>(null);
const statusLabel = { running: '計測中', paused: '一時停止中', elapsed: '計測完了' };
const errorMessages = {
  'timer-open': '進行中のミッションを完了するか、中止してから始めてください。',
  'timer-ineligible': '達成に必要な時間がまだ経過していません。',
  'quest-ineligible': 'このミッションは開始できません。ミッション一覧をご確認ください。',
  'timer-clock-unavailable': 'タイマーを読み取れませんでした。もう一度お試しください。',
};

export function MissionTimerProvider({ children }: PropsWithChildren) {
  const { read, run, busy } = useService();
  const { overview, demo, notifyCompletion } = useLifeBank();
  const [timer, setTimer] = useState<FocusTimerSnapshot | null>(null);
  const [title, setTitle] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const version = useRef(0);
  const locked = useRef(false);

  const syncTimer = useCallback(async () => {
    if (locked.current) return;
    const request = version.current;
    try {
      const next = await read(api => api.getFocusTimer());
      if (request === version.current) setTimer(next);
    } catch {
      if (request === version.current) setError('残り時間を読み取れませんでした。');
    }
  }, [read]);

  useEffect(() => {
    if (demo) return;
    const initial = setTimeout(() => { void syncTimer(); }, 0);
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') void syncTimer(); });
    return () => { clearTimeout(initial); foreground.remove(); };
  }, [demo, syncTimer]);

  const running = timer?.status === 'running';
  useEffect(() => {
    if (!running || demo) return;
    const interval = setInterval(() => { if (AppState.currentState !== 'background') void syncTimer(); }, 1000);
    return () => clearInterval(interval);
  }, [demo, running, syncTimer]);

  function open() {
    setError(null);
    setDeposit(null);
    setConfirmDiscard(false);
    setVisible(true);
    void syncTimer();
  }

  async function act(action: TimerAction) {
    if (busy || locked.current) return;
    version.current += 1;
    locked.current = true;
    setPending(true);
    setError(null);
    try {
      await run(async api => {
        try {
          await action(api);
        } catch (cause) {
          if (cause instanceof FocusTimerError) {
            setError(errorMessages[cause.code]);
            if (cause.code === 'timer-open') setTimer(await api.getFocusTimer());
          } else {
            setError('タイマーの操作を完了できませんでした。もう一度お試しください。');
            throw cause;
          }
        }
      });
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  function start(mission: Mission, twoMinute = false) {
    if (demo || busy || locked.current) return;
    setVisible(true);
    setDeposit(null);
    setConfirmDiscard(false);
    void act(async api => {
      const active = await api.getFocusTimer();
      if (active) {
        setTimer(active);
        if (active.questId !== mission.id || twoMinute) setError(errorMessages['timer-open']);
        return;
      }
      const target = twoMinute ? await api.startTwoMinute(mission.id) : mission;
      const next = await api.startFocusTimer(target.id);
      setTitle(target.title);
      setTimer(next);
    });
  }

  function finish(completion: TimerCompletion) {
    if (!timer || !(completion === 'full' ? timer.canComplete : timer.canCompleteTwoMinute)) return;
    void act(async api => {
      const award = await api.completeFocusTimer(timer.id, completion);
      setTimer(await api.getFocusTimer());
      if (award) {
        setDeposit(award);
        notifyCompletion();
      } else {
        setError('このミッションに新しい入金はありません。');
      }
    });
  }

  function discard() {
    if (!timer) return;
    void act(async api => {
      await api.discardFocusTimer(timer.id);
      setTimer(await api.getFocusTimer());
      setTitle('');
      setConfirmDiscard(false);
    });
  }

  const candidates = overview?.quests.filter(quest => quest.completionType === 'duration' &&
    (quest.status === 'todo' || quest.status === 'active')) ?? [];
  const missionTitle = overview?.quests.find(quest => quest.id === timer?.questId)?.title || title || '進行中のミッション';
  const disabled = pending || busy;

  return (
    <TimerContext.Provider value={{ start, open, pending: disabled, active: Boolean(timer) }}>
      {children}
      {visible && !demo && <BottomSheet title="集中タイマー" onClose={() => { setVisible(false); setConfirmDiscard(false); }}>
        <ScrollView bounces={false} style={styles.scroll} contentContainerStyle={styles.sheet}>
          {deposit && <View accessibilityLiveRegion="polite" style={styles.success}>
            <SuccessMark />
            <View style={styles.copy}>
              <Text style={typography.strong}>+{formatYen(deposit.amount)} を入金</Text>
              <Text style={typography.small}>{deposit.title}</Text>
            </View>
          </View>}
          {error && <Text accessibilityRole="alert" style={[typography.body, styles.error]}>{error}</Text>}
          {timer ? <>
            <Text style={typography.section}>{missionTitle}</Text>
            <TimerDisplay timer={timer} />
            {confirmDiscard ? <View accessibilityLiveRegion="polite" style={styles.sheet}>
              <Text style={typography.strong}>ミッションを中止しますか？</Text>
              <Text style={typography.muted}>経過時間はリセットされ、報酬は発生しません。</Text>
              <Action label="ミッションを続ける" kind="primary" disabled={disabled} onPress={() => setConfirmDiscard(false)} />
              <Action label="中止する" disabled={disabled} onPress={discard} />
            </View> : <>
              {timer.status !== 'elapsed' && <Action label={running ? '一時停止' : '再開'} kind="primary"
                disabled={disabled} onPress={() => { void act(async api => {
                  setTimer(await (running ? api.pauseFocusTimer(timer.id) : api.resumeFocusTimer(timer.id)));
                }); }} />}
              <Action label="ミッションを達成する" kind={running ? 'secondary' : 'primary'}
                disabled={disabled || !timer.canComplete} onPress={() => finish('full')} />
              {timer.totalSeconds > 120 && <Action label="2分スタートの報酬を受け取る（30円）"
                disabled={disabled || !timer.canCompleteTwoMinute} onPress={() => finish('two-minute')} />}
              <Action label="ミッションを中止" kind="text" disabled={disabled} onPress={() => setConfirmDiscard(true)} />
            </>}
          </> : !deposit && <>
            {pending ? <Text style={typography.muted}>タイマーを確認しています…</Text> :
              <Text style={typography.muted}>{candidates.length ? '計測するミッションを選んでください。' : '計測できる時間型ミッションがありません。'}</Text>}
            {!pending && candidates.map(quest => <Action key={quest.id} label={quest.title} icon="clock"
              disabled={disabled} onPress={() => start(quest)} />)}
          </>}
        </ScrollView>
      </BottomSheet>}
    </TimerContext.Provider>
  );
}

function TimerDisplay({ timer }: { timer: FocusTimerSnapshot }) {
  const minutes = Math.floor(timer.remainingSeconds / 60);
  const seconds = timer.remainingSeconds % 60;
  const time = [minutes, seconds].map(value => String(value).padStart(2, '0')).join(':');
  return (
    <View style={styles.display}>
      <Text accessibilityLiveRegion="polite" style={typography.strong}>{statusLabel[timer.status]}</Text>
      <Text accessibilityLabel={`残り${minutes}分${seconds}秒`} numberOfLines={1} adjustsFontSizeToFit style={styles.clock}>{time}</Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${100 * timer.elapsedSeconds / timer.totalSeconds}%` }]} />
      </View>
    </View>
  );
}

export function useMissionTimer() {
  const timer = useContext(TimerContext);
  if (!timer) throw new Error('MissionTimerProvider is missing');
  return timer;
}

export function MissionTimerShortcut() {
  const { demo } = useLifeBank();
  const timer = useMissionTimer();
  if (demo) return <FreeTimerShortcut />;
  return (
    <Press onPress={timer.open} style={styles.shortcut}>
      <Icon name="clock" size={18} color={palette.goldInk} />
      <Text style={styles.shortcutText}>{timer.active ? '計測中のタイマー' : '集中タイマー'}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  shortcut: { flex: 1, minHeight: 52, flexDirection: 'row', justifyContent: 'center',
    alignItems: 'center', padding: gap(2), gap: gap(2), borderRadius: 0 },
  shortcutText: { ...typography.strong, color: palette.goldInk, flexShrink: 1 },
  scroll: { flexGrow: 0 },
  sheet: { gap: gap(3) },
  copy: { flex: 1, gap: gap(1) },
  error: { color: palette.danger },
  success: { flexDirection: 'row', gap: gap(3), alignItems: 'center', padding: gap(3), backgroundColor: palette.successSoft,
    borderRadius: corner.control },
  display: { alignItems: 'center', gap: gap(2), padding: gap(4), borderRadius: corner.panel, backgroundColor: palette.background },
  clock: { ...typography.number, alignSelf: 'stretch', textAlign: 'center', fontSize: componentSizes.timerFontSize, fontWeight: '600' },
  track: { height: 4, width: '80%', borderRadius: 2, overflow: 'hidden', backgroundColor: palette.line },
  fill: { height: '100%', backgroundColor: palette.gold },
});
