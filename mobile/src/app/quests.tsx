import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';
import { Card, Field, Action as Choice, styles as form } from '@/features/life-bank/ui';
import { GoalChatLauncher } from '@/life-bank/goal-chat';
import { HealthPanel } from '@/life-bank/health-panel';
import { Icon } from '@/life-bank/icons';
import { TimerProgressText, useMissionTimer } from '@/life-bank/mission-timer';
import { Action, Ring, type ToastMessage } from '@/life-bank/interactions';
import { ProgressFill, Reveal } from '@/life-bank/motion';
import { formatYen, type Overview } from '@/life-bank/overview';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { QuestDetails, QuestList } from '@/life-bank/quests';
import { useLifeBank } from '@/life-bank/session';
import { useServiceQuery } from '@/life-bank/use-service-query';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import type { LifeBankService } from '@/services/life-bank';

const loadFirstStep = (api: LifeBankService) => api.getFirstStep();
const initialPendingLimit = 4;

export default function QuestsScreen() {
  const { overview, demo } = useLifeBank();
  const { state, busy, run } = useLifeBankProvider();
  const timer = useMissionTimer();
  const { quest: questParam, health: healthParam } = useLocalSearchParams<{ quest?: string; health?: string }>();
  const [showForm, setShowForm] = useState(false);
  const [showAllPending, setShowAllPending] = useState(false);
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const quests = overview?.quests ?? [];
  const pending = quests.filter(quest => quest.status === 'todo' || quest.status === 'active');
  const completed = quests.filter(quest => quest.status === 'done');
  const skipped = quests.filter(quest => quest.status === 'skipped');
  const visibleGoals = overview?.goals.filter(goal => goal.status !== 'archived') ?? [];
  const firstStepQuery = useServiceQuery(loadFirstStep, !demo);
  const firstStep = firstStepQuery.status === 'ready' ? firstStepQuery.value : null;
  const recommendedId = firstStep?.kind === 'mission' ? firstStep.mission.id : undefined;
  const featured = demo ? pending[0] : pending.find(quest => quest.id === recommendedId);
  const orderedPending = featured ? [featured, ...pending.filter(quest => quest.id !== featured.id)] : pending;
  const visiblePending = showAllPending ? orderedPending : orderedPending.slice(0, initialPendingLimit);
  const extraPendingCount = Math.max(0, orderedPending.length - initialPendingLimit);
  const healthOpen = !demo && !!state && healthParam === '1';
  const selectedId = questParam ? Number(questParam) : undefined;
  const current = healthOpen ? undefined : quests.find(quest => quest.id === selectedId) ??
    (timer.snapshot && timer.activeMission?.id === selectedId ? timer.activeMission : undefined);
  const activeId = timer.originId ?? timer.snapshot?.questId;
  const activeMissingFromToday = !!timer.snapshot && !quests.some(quest => quest.id === activeId);

  function closeDetails() {
    router.setParams({ quest: '' });
  }

  function closeHealth() {
    router.setParams({ health: '' });
  }

  function openNext(questId?: number) {
    router.setParams({ health: '', quest: questId === undefined ? '' : String(questId) });
  }

  return (
    <>
      <Page title="ミッション" notice={{ message: current || healthOpen ? null : message, onDismiss: () => setMessage(null) }}>
        <Reveal style={styles.summary}>
          <View style={styles.copy}>
            <Text style={typography.section}>今日の進捗</Text>
            <Text style={typography.muted}>{completed.length}件 達成・{pending.length}件 残り</Text>
            <Text style={styles.encouragement}>{completed.length > 0
              ? pending.length > 0 ? 'いい調子。次の一歩も進めよう。' : '今日の分をやりきりました！'
              : 'まずはひとつ、できることから。'}</Text>
          </View>
          <Ring total={pending.length + completed.length} count={completed.length} size={68} />
        </Reveal>
        <Reveal style={styles.section}>
          <SectionHeader title="取り組むミッション" />
          {activeMissingFromToday && timer.snapshot && <View style={styles.activeTimer}>
            <View style={styles.activeHeading}>
              <Icon name="clock" size={18} color={palette.goldInk} />
              <Text style={styles.activeLabel}>はじめの一歩 ・ 続きから</Text>
            </View>
            <Text style={typography.strong}>{timer.title}</Text>
            <TimerProgressText timer={timer.snapshot} />
            <Action label="進行中のミッションを開く" kind="primary" onPress={() => {
              if (timer.activeMission && activeId !== undefined && activeId !== null) openNext(activeId);
              else timer.open();
            }} />
          </View>}
          {orderedPending.length > 0
            ? <>
                <QuestList quests={visiblePending} featuredId={featured?.id} onSelect={quest => openNext(quest.id)} />
                {extraPendingCount > 0 && <Action
                  label={showAllPending ? '折りたたむ' : `さらに表示（残り${extraPendingCount}件）`}
                  onPress={() => setShowAllPending(value => !value)} />}
              </>
            : !activeMissingFromToday && (completed.length > 0
              ? <Empty title="今日のミッションは達成済みです" description="おつかれさま！次のミッションも追加できます。" icon="check" />
              : <Empty title="取り組むミッションがありません" description="目標を作ると、ここに今日のミッションが並びます。" icon="quests">
                  {!demo && (overview?.goals.some(goal => goal.status === 'active')
                    ? <Action label="ミッションを追加" kind="primary" disabled={busy}
                        onPress={() => { void run(api => api.addTasks()); }} />
                    : <GoalChatLauncher label="目標を作る" />)}
                </Empty>)}
          {firstStepQuery.status === 'error' && !demo && <Action label="おすすめを再読み込み" onPress={firstStepQuery.retry} />}
        </Reveal>
        {completed.length > 0 && <Reveal style={styles.section}>
          <SectionHeader title="達成済み" />
          <QuestList quests={completed} onSelect={quest => openNext(quest.id)} />
        </Reveal>}
        {skipped.length > 0 && <Reveal style={styles.section}>
          <SectionHeader title="スキップ済み" />
          <QuestList quests={skipped} onSelect={quest => openNext(quest.id)} />
        </Reveal>}
        {visibleGoals.length > 0 && <Reveal style={styles.section}>
          <SectionHeader title="目標別の進捗" action="目標を見る" onPress={() => router.navigate('/skills')} />
          <View style={styles.goals}>
            {visibleGoals.map(goal => (
              <View key={goal.id} style={styles.goalRow}>
                <View style={styles.goalCopy}>
                  <Text style={typography.strong}>{goal.title}</Text>
                  <Text style={typography.small}>累計 {goal.progress.done}/{goal.progress.total} 件達成</Text>
                  <View accessible accessibilityRole="progressbar" accessibilityLabel={`${goal.title}の進捗`}
                    accessibilityValue={{ text: `${goal.progress.total}件中${goal.progress.done}件を達成` }} style={styles.goalTrack}>
                    <ProgressFill percent={goal.progress.percent} style={styles.goalFill} />
                  </View>
                </View>
                <Text style={styles.goalPercent}>{Math.max(0, Math.min(100, goal.progress.percent))}%</Text>
              </View>
            ))}
          </View>
        </Reveal>}
        {!demo && overview && <View style={styles.section}>
          {overview.goals.some(goal => goal.status === 'active') && (pending.length > 0 || completed.length > 0 || activeMissingFromToday) &&
            <Action label="ミッションを追加" kind="primary" disabled={busy}
              onPress={() => { void run(api => api.addTasks()); }} />}
          <Action label={showForm ? 'カスタムミッションを閉じる' : 'カスタムミッションを追加'} onPress={() => setShowForm(!showForm)} />
          {showForm && <CustomQuestForm goals={overview.goals} onSuccess={() => setShowForm(false)} />}
        </View>}
      </Page>
      {healthOpen && state && <HealthPanel key={state.date} health={state.health} onClose={closeHealth} onNext={openNext} />}
      {current && <QuestDetails key={`${demo}-${current.id}`} quest={current} onClose={closeDetails}
        onNext={openNext}
        onHealth={() => router.setParams({ quest: '', health: '1' })} onAwarded={amount => {
        setMessage({
          label: `+${formatYen(amount)}を獲得`,
          detail: demo ? 'サンプル通帳に反映しました。' : '通帳に反映しました。',
        });
      }} />}
    </>
  );
}

function CustomQuestForm({ goals, onSuccess }: { goals: Overview['goals']; onSuccess: () => void }) {
  const { busy, run } = useLifeBankProvider();
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('');
  const [reward, setReward] = useState('');
  const [goalId, setGoalId] = useState<number | null>(null);

  return (
    <Card>
      <Field label="ミッション名" value={title} onChangeText={setTitle} />
      <Field label="所要時間（分）" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
      <Field label="報酬額（円）" value={reward} onChangeText={setReward} keyboardType="number-pad" />
      <Text style={typography.strong}>目標</Text>
      <View style={form.row}>
        <Choice label="目標なし" compact selected={goalId === null} tone={goalId === null ? 'soft' : 'outline'} onPress={() => setGoalId(null)} />
        {goals.map(goal => <Choice key={goal.id} label={goal.title} compact selected={goalId === goal.id}
          tone={goalId === goal.id ? 'soft' : 'outline'} onPress={() => setGoalId(goal.id)} />)}
      </View>
      <Action label="追加する" kind="primary" disabled={busy} onPress={() => {
        Keyboard.dismiss();
        void run(api => api.createQuest({ title, minutes, reward, goalId }), onSuccess);
      }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  activeTimer: { gap: gap(2), padding: gap(4), borderWidth: 1, borderColor: palette.goldLine,
    backgroundColor: palette.goldSoft, borderRadius: corner.panel },
  activeHeading: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  activeLabel: { ...typography.small, color: palette.goldInk, fontWeight: '700' },
  section: { gap: gap(3) },
  summary: { flexDirection: 'row', alignItems: 'center', gap: gap(4), backgroundColor: palette.surface, borderWidth: 1,
    borderColor: palette.goldLine, borderRadius: corner.panel, padding: gap(4) },
  copy: { flex: 1, gap: gap(1) },
  encouragement: { ...typography.small, color: palette.goldInk, marginTop: gap(1) },
  goals: { backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1,
    borderRadius: corner.panel, paddingHorizontal: gap(4) },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: gap(3), paddingVertical: gap(4),
    borderBottomWidth: 1, borderBottomColor: palette.line },
  goalCopy: { flex: 1, gap: gap(1) },
  goalTrack: { height: 6, backgroundColor: palette.secondary, borderRadius: 3, overflow: 'hidden', marginTop: gap(1) },
  goalFill: { height: '100%', backgroundColor: palette.gold, borderRadius: 3 },
  goalPercent: { ...typography.strong, color: palette.goldInk, fontVariant: ['tabular-nums'] },
});
