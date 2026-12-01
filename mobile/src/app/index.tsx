import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { QuestRow } from '@/features/life-bank/quest-row';
import { useLifeBank } from '@/features/life-bank/state';
import { Action, Card, Copy, Page, SectionTitle, styles as ui, usePalette, yen } from '@/features/life-bank/ui';
import { nextAction } from '@/services/plans';
import { componentSizes, gradient, radius } from '@/theme/tokens';

export default function PassbookScreen() {
  const router = useRouter();
  const palette = usePalette();
  const { state, run, busy } = useLifeBank();
  if (!state) return null;

  const next = nextAction(state.quests);
  const goalTitle = (id: number | null) => state.goals.find((goal) => goal.id === id)?.title;
  const oliveGradient = `linear-gradient(${gradient.passbookCard.angle}deg, ${palette['olive-1']}, ${palette['olive-2']} 55%, ${palette['olive-3']})`;
  const stats = [
    { label: '本日の収入', value: yen(state.todayIncome) },
    { label: '累計獲得', value: yen(state.wallet.totalEarned) },
    { label: '今日の達成', value: `${state.completedToday}件` },
  ];

  return (
    <Page>
      <View style={[styles.passbook, { backgroundColor: palette['olive-2'], experimental_backgroundImage: oliveGradient }]}>
        <View style={styles.passbookTop}>
          <Copy variant="xs" style={styles.account}>人生口座</Copy>
          <Copy variant="sm" style={styles.onCard}>通帳</Copy>
        </View>
        <View style={styles.balanceGroup}>
          <Copy variant="xs" style={styles.onCard}>{state.date.replaceAll('-', '.')} 時点</Copy>
          <Copy style={styles.balance}>{yen(state.wallet.balance)}</Copy>
          <Copy variant="xs" style={styles.onCard}>今日の達成 {state.completedToday}件　累計獲得 {yen(state.wallet.totalEarned)}</Copy>
        </View>
        <View style={[ui.row, styles.links]}>
          <Action label="クエストを見る" tone="onGradient" compact onPress={() => router.navigate('/quests')} />
          <Action label="口座明細を見る" tone="onGradient" compact onPress={() => router.navigate('/bank')} />
        </View>
      </View>
      <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
        {stats.map(({ label, value }) => (
          <View key={label} style={[styles.stat, { backgroundColor: palette['surface-2'] }]}>
            <Copy variant="xs" muted>{label}</Copy>
            <Copy variant="sm" style={ui.bold}>{value}</Copy>
          </View>
        ))}
      </View>

      <SectionTitle>次にやること</SectionTitle>
      {next
        ? <QuestRow quest={next} goalTitle={goalTitle(next.goalId)} />
        : <Card><Copy muted>今すぐ取り組めるクエストはありません。</Copy>
          {state.goals.length === 0 && <Action label="目標を作成する" tone="gold" onPress={() => router.navigate('/more')} />}</Card>}

      {state.quests.length > 0 && (
        <>
          <SectionTitle>今日のクエスト</SectionTitle>
          {state.quests.slice(0, 3).map((quest) => <QuestRow key={quest.id} quest={quest} goalTitle={goalTitle(quest.goalId)} />)}
          <Action label={`すべてのクエストを見る（${state.quests.length}件）`} tone="outline" onPress={() => router.navigate('/quests')} />
        </>
      )}
      {state.goals.some(({ status }) => status === 'active') && (
        <Action label="＋ タスクを追加" tone="gold" disabled={busy} onPress={() => { void run((api) => api.addTasks()); }} />
      )}

      <SectionTitle>目標別口座</SectionTitle>
      {state.goals.length === 0 && <Card><Copy muted>目標がまだありません。</Copy></Card>}
      {state.goals.map((goal) => (
        <Pressable key={goal.id} accessibilityRole="button" accessibilityLabel={`${goal.title}の計画`}
          onPress={() => router.navigate({ pathname: '/more', params: { goalId: String(goal.id) } })}>
          <Card>
            <View style={styles.goalRow}>
              <View style={[styles.initial, { backgroundColor: palette['gold-soft'] }]}>
                <Copy style={{ color: palette.navy, fontWeight: '700' }}>{Array.from(goal.title)[0]}</Copy>
              </View>
              <View style={{ flex: 1 }}>
                <Copy style={ui.bold}>{goal.title}</Copy>
                <Copy variant="xs" muted>{goal.category}{goal.deadline ? ` ・ 期限 ${goal.deadline}` : ''}</Copy>
              </View>
              <Copy style={{ fontWeight: '700', color: palette.gold }}>{yen(goal.progress.earned)}</Copy>
            </View>
            <View style={[styles.track, { backgroundColor: palette['surface-2'] }]} accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: goal.progress.percent }}>
              <View style={{ width: `${goal.progress.percent}%`, height: '100%', backgroundColor: palette.gold }} />
            </View>
            <Copy variant="xs" muted>{goal.progress.done}/{goal.progress.total} 達成 ・ {goal.progress.percent}%</Copy>
          </Card>
        </Pressable>
      ))}
    </Page>
  );
}

const styles = StyleSheet.create({
  passbook: { borderRadius: radius.base, padding: 20, paddingBottom: 37, gap: 17, overflow: 'hidden', minHeight: 254 },
  passbookTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  account: { borderRadius: 40, backgroundColor: '#ffffff54', paddingHorizontal: 12, paddingVertical: 5, color: '#171713', fontWeight: '700' },
  balanceGroup: { gap: 3 },
  onCard: { color: '#171713', fontWeight: '600' },
  balance: { color: '#171713', fontSize: componentSizes.balanceFontSize, lineHeight: 53, fontWeight: '800', fontVariant: ['tabular-nums'] },
  links: { gap: 6 },
  sheet: { marginTop: -37, borderTopLeftRadius: radius.sheetTop, borderTopRightRadius: radius.sheetTop, borderBottomLeftRadius: radius.base, borderBottomRightRadius: radius.base, padding: 12, flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minHeight: 61, justifyContent: 'center', borderRadius: 11, padding: 8, gap: 3 },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  initial: { width: 38, height: 38, borderRadius: 19, justifyContent: 'center', alignItems: 'center' },
  track: { height: 7, borderRadius: 8, overflow: 'hidden' },
});
