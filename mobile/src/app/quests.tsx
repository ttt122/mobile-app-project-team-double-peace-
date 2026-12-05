import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import type { EnergyMode } from '@/data/models';
import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';
import { Card, Field, Action as Choice, styles as form } from '@/features/life-bank/ui';
import { HealthPanel } from '@/life-bank/health-panel';
import { MissionTimerShortcut, TimerProgressText, useMissionTimer } from '@/life-bank/mission-timer';
import { Action, Ring, type ToastMessage } from '@/life-bank/interactions';
import { formatYen, type Overview } from '@/life-bank/overview';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { QuestDetails, QuestList } from '@/life-bank/quests';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';

const energyModes: readonly { id: EnergyMode; label: string }[] = [
  { id: 'low', label: '軽め' }, { id: 'normal', label: '標準' }, { id: 'high', label: 'しっかり' },
  { id: 'focus', label: '集中' }, { id: 'rest', label: '休息' },
];

export default function QuestsScreen() {
  const { overview, demo } = useLifeBank();
  const { state, busy, run } = useLifeBankProvider();
  const timer = useMissionTimer();
  const { quest: questParam, health: healthParam } = useLocalSearchParams<{ quest?: string; health?: string }>();
  const [selected, setSelected] = useState<number>();
  const [showForm, setShowForm] = useState(false);
  const [showHealth, setShowHealth] = useState(false);
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const quests = overview?.quests ?? [];
  const pending = quests.filter(quest => quest.status === 'todo' || quest.status === 'active');
  const completed = quests.filter(quest => quest.status === 'done');
  const skipped = quests.filter(quest => quest.status === 'skipped');
  const healthOpen = !demo && !!state && (showHealth || healthParam === '1');
  const selectedId = selected ?? Number(questParam);
  const current = healthOpen ? undefined : quests.find(quest => quest.id === selectedId) ??
    (timer.snapshot && timer.activeMission?.id === selectedId ? timer.activeMission : undefined);
  const activeId = timer.originId ?? timer.snapshot?.questId;
  const activeMissingFromToday = !!timer.snapshot && !quests.some(quest => quest.id === activeId);

  function closeDetails() {
    if (questParam) router.setParams({ quest: '' });
    setSelected(undefined);
  }

  function closeHealth() {
    if (healthParam) router.setParams({ health: '' });
    setShowHealth(false);
  }

  return (
    <>
      <Page title="ミッション" notice={{ message: current || healthOpen ? null : message, onDismiss: () => setMessage(null) }}>
        <View style={styles.summary}>
          <View style={styles.copy}>
            <Text style={typography.section}>今日の進捗</Text>
            <Text style={typography.muted}>{completed.length}件 達成・{pending.length}件 残り</Text>
          </View>
          <Ring total={pending.length + completed.length} count={completed.length} size={68} />
        </View>
        <View style={styles.timer}><MissionTimerShortcut /></View>
        {activeMissingFromToday && timer.snapshot && <View style={styles.activeTimer}>
          <Text style={typography.strong}>{timer.title}</Text>
          <TimerProgressText timer={timer.snapshot} />
          <Action label="進行中のミッションを開く" kind="primary" onPress={() => {
            if (timer.activeMission && activeId !== undefined) setSelected(activeId);
            else timer.open();
          }} />
        </View>}
        {!demo && state && <Action label="疑似ヘルスケア" onPress={() => { closeDetails(); setShowHealth(true); }} />}
        {!demo && state && <View style={styles.section}>
          <SectionHeader title="エネルギーモード" />
          <Text style={typography.small}>次に追加するミッションに反映します。</Text>
          <View style={form.row}>
            {energyModes.map(mode => <Choice key={mode.id} label={mode.label} compact disabled={busy}
              selected={state.energyMode === mode.id} tone={state.energyMode === mode.id ? 'soft' : 'outline'}
              onPress={() => { void run(api => api.setEnergyMode(mode.id)); }} />)}
          </View>
        </View>}
        {quests.length === 0 && <Empty title="今日のミッションはありません" icon="quests" />}
        {pending.length > 0 && <View style={styles.section}>
          <SectionHeader title="取り組むミッション" />
          <QuestList quests={pending} onSelect={quest => setSelected(quest.id)} />
        </View>}
        {completed.length > 0 && <View style={styles.section}>
          <SectionHeader title="達成済み" />
          <QuestList quests={completed} onSelect={quest => setSelected(quest.id)} />
        </View>}
        {skipped.length > 0 && <View style={styles.section}>
          <SectionHeader title="スキップ済み" />
          <QuestList quests={skipped} onSelect={quest => setSelected(quest.id)} />
        </View>}
        {!demo && overview && <View style={styles.section}>
          <Action label="ミッションを追加" kind="primary" disabled={busy || !overview.goals.some(goal => goal.status === 'active')}
            onPress={() => { void run(api => api.addTasks()); }} />
          <Action label={showForm ? 'カスタムミッションを閉じる' : 'カスタムミッションを追加'} onPress={() => setShowForm(!showForm)} />
          {showForm && <CustomQuestForm goals={overview.goals} onSuccess={() => setShowForm(false)} />}
        </View>}
      </Page>
      {healthOpen && state && <HealthPanel key={state.date} health={state.health} onClose={closeHealth} />}
      {current && <QuestDetails key={`${demo}-${current.id}`} quest={current} onClose={closeDetails}
        onHealth={() => { closeDetails(); setShowHealth(true); }} onAwarded={amount => {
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
    backgroundColor: palette.surface, borderRadius: corner.panel },
  timer: { flexDirection: 'row', backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.goldLine, borderRadius: corner.control, overflow: 'hidden' },
  section: { gap: gap(2) },
  summary: { flexDirection: 'row', alignItems: 'center', gap: gap(4), backgroundColor: palette.surface, borderWidth: 1,
    borderColor: palette.line, borderRadius: corner.panel, padding: gap(4) },
  copy: { flex: 1, gap: gap(1) },
});
