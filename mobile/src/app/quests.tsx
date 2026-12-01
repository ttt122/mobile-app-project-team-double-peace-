import { useState } from 'react';
import { View } from 'react-native';

import { QuestRow } from '@/features/life-bank/quest-row';
import { useLifeBank } from '@/features/life-bank/state';
import { Action, Card, Copy, Field, Page, SectionTitle, styles } from '@/features/life-bank/ui';

export default function QuestsScreen() {
  const { state, run, busy } = useLifeBank();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('');
  const [reward, setReward] = useState('');
  const [goalId, setGoalId] = useState<number | null>(null);
  if (!state) return null;

  return (
    <Page>
      <SectionTitle>クエスト</SectionTitle>
      <Copy variant="sm" muted>通常 ・ 今日のクエスト {state.quests.length}件</Copy>
      {state.quests.length === 0 && <Card><Copy muted>今日のクエストはまだありません。</Copy></Card>}
      {state.quests.map((quest) => (
        <QuestRow key={quest.id} quest={quest} goalTitle={state.goals.find((goal) => goal.id === quest.goalId)?.title} />
      ))}
      <Action label="＋ タスクを追加（1日の上限なし）" tone="gold" disabled={busy || !state.goals.some(({ status }) => status === 'active')}
        onPress={() => { void run((api) => api.addTasks()); }} />
      <Action label={showForm ? 'カスタムタスクを閉じる' : 'カスタムタスクを追加'} tone="outline" onPress={() => setShowForm(!showForm)} />
      {showForm && (
        <Card>
          <Field label="タスク名" value={title} onChangeText={setTitle} />
          <Field label="所要時間（分）" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
          <Field label="獲得額（円）" value={reward} onChangeText={setReward} keyboardType="number-pad" />
          <Copy variant="sm" style={styles.bold}>目標</Copy>
          <View style={styles.row}>
            <Action label="目標なし" compact selected={goalId === null} tone={goalId === null ? 'soft' : 'outline'} onPress={() => setGoalId(null)} />
            {state.goals.map((goal) => <Action key={goal.id} label={goal.title} compact selected={goalId === goal.id}
              tone={goalId === goal.id ? 'soft' : 'outline'} onPress={() => setGoalId(goal.id)} />)}
          </View>
          <Action label="追加する" tone="gold" disabled={busy} onPress={() => {
            void run((api) => api.createQuest({ title, minutes, reward, goalId }), () => {
              setTitle('');
              setMinutes('');
              setReward('');
              setShowForm(false);
            });
          }} />
        </Card>
      )}
    </Page>
  );
}
