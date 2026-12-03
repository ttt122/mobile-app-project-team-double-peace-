import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';

import { Action, Ring } from '@/life-bank/interactions';
import { Passbook, TransactionList } from '@/life-bank/ledger';
import { shortDate } from '@/life-bank/overview';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { QuestList } from '@/life-bank/quests';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import { nextAction } from '@/services/plans';

export default function HomeScreen() {
  const { overview, setDemo, demo } = useLifeBank();
  const { run, busy } = useLifeBankProvider();
  const date = overview ? new Date(`${overview.date}T12:00:00`) : null;
  const quests = overview?.quests ?? [];
  const active = quests.filter(quest => quest.status !== 'skipped');
  const completed = active.filter(quest => quest.status === 'done').length;
  const next = nextAction(quests);
  const preview = next ? [next, ...active.filter(quest => quest.id !== next.id)].slice(0, 2) : active.slice(0, 2);

  return (
    <Page title="通帳" description={date ? shortDate.format(date) : undefined}>
      {overview && <>
        <Passbook overview={overview} />
        <View style={styles.section}>
          <SectionHeader title="今日のクエスト" action={active.length ? 'すべて見る' : undefined}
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
          </View> : <Empty icon="quests" title="今日のクエストはありません" description="登録されたクエストがここに表示されます。">
            {!demo && <>
              <Action label="目標を作成する" kind="primary" onPress={() => router.navigate('/more')} icon="arrow" />
              <Action label="サンプルを見る" kind="text" onPress={() => setDemo(true)} />
            </>}
          </Empty>}
        </View>
        {!demo && overview.goals.some(goal => goal.status === 'active') &&
          <Action label="タスクを追加" disabled={busy} onPress={() => { void run(api => api.addTasks()); }} />}
        {overview.goals.length > 0 && <SectionHeader title="目標別の進捗" action="目標を見る" onPress={() => router.navigate('/skills')} />}
        {overview.transactions.length > 0 && (
          <View style={styles.section}>
            <SectionHeader title="最近の明細" action="すべて見る" onPress={() => router.navigate('/bank')} />
            <TransactionList transactions={overview.transactions.slice(0, 2)} />
          </View>
        )}
        <Text style={styles.caption}>表示金額はアプリ内の架空資産です。換金できません。</Text>
      </>}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: gap(2) },
  questPanel: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line,
    borderRadius: corner.panel, overflow: 'hidden' },
  progress: { flexDirection: 'row', gap: gap(3), alignItems: 'center', paddingHorizontal: gap(4), paddingVertical: gap(2) },
  progressText: { flex: 1, gap: 2 },
  caption: { ...typography.small, textAlign: 'center' },
});
