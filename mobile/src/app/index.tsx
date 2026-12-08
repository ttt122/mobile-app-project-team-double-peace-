import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';

import { Action, Ring } from '@/life-bank/interactions';
import { Passbook, TransactionDetails, TransactionList } from '@/life-bank/ledger';
import { TimerDisplay, useMissionTimer } from '@/life-bank/mission-timer';
import { formatYen } from '@/life-bank/overview';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { QuestList } from '@/life-bank/quests';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import { useServiceQuery } from '@/life-bank/use-service-query';
import type { LifeBankService } from '@/services/life-bank';

export default function HomeScreen() {
  const { overview, setDemo, demo } = useLifeBank();
  const { run, busy } = useLifeBankProvider();
  const [selectedId, setSelectedId] = useState<number>();
  const selected = overview?.transactions.find(item => item.id === selectedId);
  const quests = overview?.quests ?? [];
  const active = quests.filter(quest => quest.status !== 'skipped');
  const completed = active.filter(quest => quest.status === 'done').length;
  const preview = active.slice(0, 2);

  return (
    <Page title="口座照会" home>
      {overview && <>
        <Passbook overview={overview} />
        <View style={styles.homeBody}>
          <Text style={styles.caption}>表示金額はアプリ内の架空資産です。換金できません。</Text>
          <View style={styles.section}>
            <SectionHeader title="最近の入出金" action={overview.transactions.length ? '明細を見る' : undefined}
              onPress={() => router.navigate('/bank')} />
            {overview.transactions.length > 0
              ? <TransactionList transactions={overview.transactions.slice(0, 3)} onSelect={item => setSelectedId(item.id)} />
              : <Text style={typography.muted}>ミッションを達成すると、ここに入金が記録されます。</Text>}
          </View>
          {!demo && <FirstStepCard />}
          <View style={styles.section}>
            <SectionHeader title="今日のミッション" action={active.length ? 'すべて見る' : undefined}
              onPress={() => router.navigate('/quests')} />
            {active.length ? <View style={styles.questPanel}>
              <View style={styles.progress}>
                <View style={styles.progressText}>
                  <Text style={typography.strong}>今日の進捗</Text>
                  <Text style={typography.small}>{active.length}件中{completed}件を達成</Text>
                </View>
                <Ring total={active.length} count={completed} />
              </View>
              <QuestList embedded quests={preview} onSelect={quest => router.navigate({
                pathname: '/quests', params: { quest: String(quest.id) },
              })} />
            </View> : <Empty icon="quests" title="今日のミッションはありません" description="登録されたミッションがここに表示されます。">
              {!demo && <>
                <Action label="目標を作成する" kind="primary" onPress={() => router.navigate('/more?section=new-goal')} icon="arrow" />
                <Action label="サンプルを見る" kind="text" onPress={() => setDemo(true)} />
              </>}
            </Empty>}
          </View>
          {!demo && overview.goals.some(goal => goal.status === 'active') &&
            <Action label="ミッションを追加" disabled={busy} onPress={() => { void run(api => api.addTasks()); }} />}
          {overview.goals.length > 0 && <SectionHeader title="目標別の進捗" action="目標を見る" onPress={() => router.navigate('/skills')} />}
        </View>
        {selected && <TransactionDetails transaction={selected} onClose={() => setSelectedId(undefined)} />}
      </>}
    </Page>
  );
}

const loadFirstStep = (api: LifeBankService) => api.getFirstStep();

function FirstStepCard() {
  const { run, busy } = useLifeBankProvider();
  const { overview } = useLifeBank();
  const timer = useMissionTimer();
  const { open, pending, snapshot: active } = timer;
  const result = useServiceQuery(loadFirstStep);
  if (active) return <View style={styles.first}>
    <Text style={typography.section}>はじめの一歩</Text>
    <Text style={typography.strong}>{timer.title}</Text>
    <TimerDisplay timer={active} requiredSeconds={active.totalSeconds} />
    <Action label={active.canComplete ? '達成を記録する' : 'タイマーを開く'} kind="primary"
      disabled={pending} onPress={open} />
  </View>;
  if (result.status === 'loading') return null;
  const step = 'value' in result ? result.value : null;
  if (!step) return <Action label="おすすめを再読み込み" onPress={result.retry} />;

  function begin() {
    if (!step) return;
    if (step.kind === 'empty') {
      if (step.action === 'add-missions') void run(api => api.addTasks());
      else router.navigate('/more?section=new-goal');
      return;
    }
    switch (step.action) {
      case 'resume-timer': open(); break;
      case 'start-timer': {
        const { id, title } = step.mission;
        timer.start(overview?.quests.find(quest => quest.id === id) ?? { id, title });
        break;
      }
      case 'update-health': router.navigate({ pathname: '/quests', params: { health: '1', quest: '' } }); break;
      case 'open-mission': router.navigate({ pathname: '/quests', params: { quest: String(step.mission.id), health: '' } }); break;
    }
  }

  const timedMission = step.kind === 'mission' && step.action === 'start-timer' ? step.mission : null;
  const label = step.kind === 'mission' ? timedMission ? `${timedMission.minutes}分間の計測を開始`
    : step.action === 'resume-timer' ? 'タイマーに戻る' : '今すぐ始める'
    : step.action === 'add-missions' ? 'ミッションを追加' : '目標を作成する';

  return (
    <View style={styles.first}>
      <Text style={typography.section}>はじめの一歩</Text>
      {step.kind === 'mission' && <>
        <Text style={typography.strong}>{step.mission.title}</Text>
        <Text style={typography.small}>
          {step.mission.completionType === 'distance' ? '距離ミッション ・ '
            : step.mission.completionType === 'instant' ? `目安 ${step.mission.minutes}分 ・ ` : ''}
          達成報酬 {formatYen(step.mission.reward)}
        </Text>
      </>}
      <Text style={typography.muted}>{step.reason}</Text>
      {timedMission && <TimerDisplay timer={null} requiredSeconds={timedMission.minutes * 60} />}
      <Action label={label} disabled={busy || pending} kind="primary" onPress={begin} />
    </View>
  );
}

const styles = StyleSheet.create({
  homeBody: { gap: gap(4), paddingHorizontal: gap(5), paddingTop: gap(3), paddingBottom: gap(8),
    backgroundColor: palette.surface },
  first: { gap: gap(2), padding: gap(4), borderWidth: 1, borderColor: palette.goldLine, backgroundColor: palette.surface, borderRadius: corner.panel },
  section: { gap: gap(2) },
  questPanel: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
    borderRadius: corner.panel, overflow: 'hidden' },
  progress: { flexDirection: 'row', gap: gap(3), alignItems: 'center', paddingHorizontal: gap(4), paddingVertical: gap(2) },
  progressText: { flex: 1, gap: 2 },
  caption: { ...typography.small, textAlign: 'center', fontSize: 11 },
});
