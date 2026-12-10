import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Quest } from '@/data/models';
import { useLifeBank as useService } from '@/features/life-bank/state';
import { FocusTimerError, type Deposit, type FocusTimerSnapshot, type LifeBankService, type TimerCompletion } from '@/services/life-bank';
import { componentSizes } from '@/theme/tokens';
import { Action, BottomSheet, SuccessMark } from './interactions';
import { ProgressFill } from './motion';
import { NextMissionCard } from './next-mission';
import { formatYen } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

type Mission = Pick<Quest, 'id' | 'title'>;
type TimerAction = (api: LifeBankService) => Promise<void>;
type MissionTimer = {
  start: (mission: Mission, twoMinute?: boolean) => void;
  startInline: (mission: Mission, twoMinute?: boolean) => void;
  open: () => void;
  active: boolean;
  pending: boolean;
  snapshot: FocusTimerSnapshot | null;
  originId: number | null;
  activeMission: Quest | null;
  title: string;
  error: string | null;
  deposit: Deposit | null;
  depositForId: number | null;
  sync: () => Promise<void>;
  pause: () => void;
  resume: () => void;
  finish: (completion: TimerCompletion, onAwarded?: (amount: number) => void) => void;
  discard: () => void;
};
const TimerContext = createContext<MissionTimer | null>(null);
const statusLabel = { running: '進行中', paused: '一時停止中', elapsed: '達成できます' };
const errorMessages = {
  'timer-open': '進行中のミッションを完了するか、中止してから始めてください。',
  'timer-ineligible': '達成に必要な時間がまだ経過していません。',
  'quest-ineligible': 'このミッションは開始できません。ミッション一覧をご確認ください。',
  'timer-clock-unavailable': 'タイマーを読み取れませんでした。もう一度お試しください。',
};

export function MissionTimerProvider({ children }: PropsWithChildren) {
  const { read, run, busy, status } = useService();
  const { overview, demo, notifyCompletion } = useLifeBank();
  const [timer, setTimer] = useState<FocusTimerSnapshot | null>(null);
  const [originId, setOriginId] = useState<number | null>(null);
  const [activeMission, setActiveMission] = useState<Quest | null>(null);
  const [title, setTitle] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [depositForId, setDepositForId] = useState<number | null>(null);
  const [completedGoalId, setCompletedGoalId] = useState<number>();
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
    if (demo || status !== 'ready') return;
    const initial = setTimeout(() => { void syncTimer(); }, 0);
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') void syncTimer();
      else if (state === 'background') void read(api => api.checkpointFocusTimer()).catch(() => {});
    });
    return () => { clearTimeout(initial); foreground.remove(); };
  }, [demo, read, status, syncTimer]);

  const running = timer?.status === 'running';
  useEffect(() => {
    if (!running || demo) return;
    const interval = setInterval(() => { if (AppState.currentState !== 'background') void syncTimer(); }, 1000);
    return () => clearInterval(interval);
  }, [demo, running, syncTimer]);

  function open() {
    setError(null);
    setDeposit(null);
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

  function begin(mission: Mission, twoMinute: boolean, showSheet: boolean) {
    if (demo || busy || locked.current) return;
    if (showSheet) setVisible(true);
    setDeposit(null);
    setDepositForId(null);
    void act(async api => {
      const active = await api.getFocusTimer();
      if (active) {
        setTimer(active);
        if (active.questId === mission.id && originId === null) setOriginId(mission.id);
        if (active.questId !== mission.id || twoMinute) setError(errorMessages['timer-open']);
        return;
      }
      const target = twoMinute ? await api.startTwoMinute(mission.id) : mission;
      const next = await api.startFocusTimer(target.id);
      setOriginId(mission.id);
      setActiveMission('completionType' in mission ? mission as Quest : null);
      setTitle(target.title);
      setTimer(next);
    });
  }

  function finish(completion: TimerCompletion, onAwarded?: (amount: number) => void) {
    if (!timer || !(completion === 'full' ? timer.canComplete : timer.canCompleteTwoMinute)) return;
    void act(async api => {
      const award = await api.completeFocusTimer(timer.id, completion);
      setTimer(await api.getFocusTimer());
      if (award) {
        setDeposit(award);
        const completedFullMission = completion === 'full' && (originId === null || timer.questId === originId);
        setDepositForId(completedFullMission ? null : originId ?? timer.questId);
        setCompletedGoalId(completedFullMission ? timer.mission.goalId ?? undefined : undefined);
        if (completedFullMission) {
          setActiveMission(current => current && current.id === originId ? { ...current, status: 'done' } : current);
        }
        notifyCompletion();
        if (completedFullMission) onAwarded?.(award.amount);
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
      setOriginId(null);
      setActiveMission(null);
      setDeposit(null);
      setDepositForId(null);
    });
  }

  function pause() {
    if (!timer) return;
    void act(async api => { setTimer(await api.pauseFocusTimer(timer.id)); });
  }

  function resume() {
    if (!timer) return;
    void act(async api => { setTimer(await api.resumeFocusTimer(timer.id)); });
  }

  const candidates = overview?.quests.filter(quest => quest.completionType === 'duration' &&
    (quest.status === 'todo' || quest.status === 'active')) ?? [];
  const missionTitle = overview?.quests.find(quest => quest.id === timer?.questId)?.title || timer?.mission.title || title || '進行中のミッション';
  const disabled = pending || busy;

  return (
    <TimerContext.Provider value={{
      start: (mission, twoMinute = false) => begin(mission, twoMinute, true),
      startInline: (mission, twoMinute = false) => begin(mission, twoMinute, false),
      open, pending: disabled, active: Boolean(timer), snapshot: timer, originId: originId ?? timer?.questId ?? null, activeMission: activeMission ?? timer?.mission ?? null,
      title: missionTitle, error,
      deposit, depositForId, sync: syncTimer, pause, resume, finish, discard,
    }}>
      {children}
      {visible && !demo && <BottomSheet title="集中タイマー" onClose={() => setVisible(false)}>
        <ScrollView bounces={false} style={styles.scroll} contentContainerStyle={styles.sheet}>
          {deposit && <View accessibilityLiveRegion="polite" style={styles.success}>
            <SuccessMark />
            <View style={styles.copy}>
              <Text style={typography.strong}>+{formatYen(deposit.amount)} を入金</Text>
              <Text style={typography.small}>{deposit.title}</Text>
            </View>
          </View>}
          {deposit && !timer && depositForId === null && <NextMissionCard preferredGoalId={completedGoalId}
            onOpen={questId => {
              setVisible(false);
              router.navigate({ pathname: '/quests', params: { quest: questId === undefined ? '' : String(questId), health: '' } });
            }} />}
          {error && <Text accessibilityRole="alert" style={[typography.body, styles.error]}>{error}</Text>}
          {timer ? <>
            <Text style={typography.section}>{missionTitle}</Text>
            <TimerDisplay timer={timer} requiredSeconds={timer.totalSeconds} />
            <TimerActions timer={timer} />
          </> : !deposit && <>
            {pending ? <Text style={typography.muted}>タイマーを確認しています…</Text> :
              <Text style={typography.muted}>{candidates.length ? '計測するミッションを選んでください。' : '計測できる時間型ミッションがありません。'}</Text>}
            {!pending && candidates.map(quest => <Action key={quest.id} label={quest.title} icon="clock"
              disabled={disabled} onPress={() => begin(quest, false, true)} />)}
          </>}
        </ScrollView>
      </BottomSheet>}
    </TimerContext.Provider>
  );
}

export function formatTimerSeconds(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return [minutes, seconds].map(value => String(value).padStart(2, '0')).join(':');
}

export function TimerProgressText({ timer }: { timer: FocusTimerSnapshot }) {
  const status = timer.canComplete ? '達成できます' : timer.status === 'paused' ? '一時停止中' : '進行中';
  return <View style={styles.progressCopy}>
    <Text style={typography.small}>{status}・{formatTimerSeconds(timer.elapsedSeconds)} / {formatTimerSeconds(timer.totalSeconds)}</Text>
    <Text style={typography.small}>残り{formatTimerSeconds(timer.remainingSeconds)}</Text>
  </View>;
}

export function TimerDisplay({ timer, requiredSeconds }: { timer: FocusTimerSnapshot | null; requiredSeconds: number }) {
  const total = timer?.totalSeconds ?? requiredSeconds;
  const elapsed = timer?.elapsedSeconds ?? 0;
  const remaining = timer?.remainingSeconds ?? requiredSeconds;
  const progress = total > 0 ? Math.min(100, Math.max(0, Math.floor(elapsed / total * 100))) : 0;
  return (
    <View style={styles.display}>
      <Text accessibilityLiveRegion="polite" style={typography.strong}>{timer ? statusLabel[timer.status] : '未開始'}</Text>
      <Text style={typography.small}>必要な時間 {formatTimerSeconds(total)}</Text>
      <Text accessibilityLabel={`残り${formatTimerSeconds(remaining)}`} numberOfLines={1} adjustsFontSizeToFit style={styles.clock}>
        {formatTimerSeconds(remaining)}
      </Text>
      <View accessible accessibilityRole="progressbar" accessibilityLabel="ミッションの計測進捗"
        accessibilityValue={{ min: 0, max: 100, now: progress }} style={styles.track}>
        <ProgressFill percent={progress} style={styles.fill} />
      </View>
      <Text style={typography.small}>経過 {formatTimerSeconds(elapsed)} / {formatTimerSeconds(total)} ・ {progress}%</Text>
      <Text style={typography.small}>残り {formatTimerSeconds(remaining)}</Text>
    </View>
  );
}

function TimerActions({ timer, onAwarded }: { timer: FocusTimerSnapshot; onAwarded?: (amount: number) => void }) {
  const control = useMissionTimer();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const disabled = control.pending;
  if (confirmDiscard) return <View accessibilityLiveRegion="polite" style={styles.sheet}>
    <Text style={typography.strong}>ミッションを中止しますか？</Text>
    <Text style={typography.muted}>ここで中止すると、今回の取り組みは達成として記録されず、報酬も獲得できません。</Text>
    <Action label="ミッションを続ける" kind="primary" disabled={disabled} onPress={() => setConfirmDiscard(false)} />
    <Action label="中止する" disabled={disabled} onPress={() => { control.discard(); setConfirmDiscard(false); }} />
  </View>;
  return <View style={styles.sheet}>
    {!timer.canComplete && <Action label={timer.status === 'paused' ? '再開' : '一時停止'} kind="primary"
      disabled={disabled} onPress={timer.status === 'paused' ? control.resume : control.pause} />}
    {timer.canComplete && <Action label="ミッション達成" kind="primary" disabled={disabled}
      onPress={() => control.finish('full', onAwarded)} />}
    {timer.totalSeconds > 120 && timer.canCompleteTwoMinute && <Action label="2分スタートの報酬を受け取る（30円）"
      disabled={disabled} onPress={() => control.finish('two-minute', onAwarded)} />}
    <Action label="中止" kind="text" disabled={disabled} onPress={() => setConfirmDiscard(true)} />
  </View>;
}

export function MissionTimerPanel({ mission, onAwarded }: { mission: Quest; onAwarded?: (amount: number) => void }) {
  const control = useMissionTimer();
  const { sync } = control;
  useEffect(() => { void sync(); }, [sync]);
  const active = control.snapshot;
  const linked = active && (active.questId === mission.id || control.originId === mission.id);
  const canTryTwoMinutes = mission.kind !== 'start2' && mission.minutes > 2;
  return <View style={styles.sheet}>
    <View style={styles.reward}>
      <Text style={typography.small}>達成報酬</Text>
      <Text style={typography.section}>{formatYen(linked && active.questId !== mission.id ? 30 : mission.reward)}</Text>
    </View>
    {!active && control.deposit && control.depositForId === mission.id &&
      <View accessibilityLiveRegion="polite" style={styles.success}>
        <SuccessMark />
        <View style={styles.copy}>
          <Text style={typography.strong}>2分スタートの報酬 +{formatYen(control.deposit.amount)} を入金</Text>
          <Text style={typography.small}>元のミッションは未達成です。</Text>
        </View>
      </View>}
    {control.error && <Text accessibilityRole="alert" style={[typography.body, styles.error]}>{control.error}</Text>}
    {linked ? <>
      {active.questId !== mission.id && <Text style={typography.strong}>まず2分だけ取り組む</Text>}
      <TimerDisplay timer={active} requiredSeconds={active.totalSeconds} />
      <TimerActions key={String(active.questId)} timer={active}
        onAwarded={active.questId === mission.id ? onAwarded : undefined} />
    </> : active ? <>
      <Text style={typography.muted}>別のミッションを計測中です。完了または中止してから開始してください。</Text>
      <Action label="進行中のタイマーを見る" onPress={control.open} />
    </> : <>
      <TimerDisplay timer={null} requiredSeconds={mission.minutes * 60} />
      <Action label={`${mission.minutes}分間の作業を開始する`} kind="primary" disabled={control.pending}
        onPress={() => control.startInline(mission)} />
      {canTryTwoMinutes && <Action label="まず2分だけ（30円）" disabled={control.pending}
        onPress={() => control.startInline(mission, true)} />}
    </>}
  </View>;
}

export function useMissionTimer() {
  const timer = useContext(TimerContext);
  if (!timer) throw new Error('MissionTimerProvider is missing');
  return timer;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  sheet: { gap: gap(3) },
  copy: { flex: 1, gap: gap(1) },
  error: { color: palette.danger },
  success: { flexDirection: 'row', gap: gap(3), alignItems: 'center', padding: gap(3), backgroundColor: palette.successSoft,
    borderRadius: corner.control },
  display: { alignItems: 'center', gap: gap(2), padding: gap(4), borderRadius: corner.panel, backgroundColor: palette.background },
  reward: { backgroundColor: palette.goldSoft, borderRadius: corner.control, padding: gap(3), gap: gap(1) },
  progressCopy: { gap: 2 },
  clock: { ...typography.number, alignSelf: 'stretch', textAlign: 'center', fontSize: componentSizes.timerFontSize, fontWeight: '600' },
  track: { height: 4, width: '80%', borderRadius: 2, overflow: 'hidden', backgroundColor: palette.line },
  fill: { height: '100%', backgroundColor: palette.gold },
});
