import { StyleSheet, Text, View } from 'react-native';

import type { LifeBankService } from '@/services/life-bank';
import { Action } from './interactions';
import { Metric } from './ledger';
import { ProgressFill, Reveal } from './motion';
import { formatYen } from './overview';
import { SectionHeader } from './page';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';
import { useServiceQuery } from './use-service-query';

const loadSummary = (api: LifeBankService) => api.getBankSummary();

export function BankAnalytics() {
  const summary = useServiceQuery(loadSummary);
  const { balanceVisible } = useLifeBank();

  if (summary.status === 'loading') return <Text style={typography.muted}>口座の集計を読み込んでいます…</Text>;
  if (summary.status === 'error' || !summary.value) return <View style={styles.panel}>
    <Text style={typography.muted}>口座の集計を読み込めませんでした。</Text>
    <Action label="集計を再読み込み" onPress={summary.retry} />
  </View>;
  const { income, assetSeries, earningsByCategory, earningsByGoal, depositCount } = summary.value;
  const max = Math.max(1, ...assetSeries.map(item => Math.abs(item.balance)));

  return (
    <Reveal style={styles.panel}>
      <SectionHeader title="期間別の入金" />
      <View style={styles.row}><Metric label="本日" value={income.today} /><Metric label="今週" value={income.week} /></View>
      <View style={styles.row}><Metric label="今月" value={income.month} /><Metric label="今年" value={income.year} /></View>
      {balanceVisible && depositCount > 0 && <>
        <SectionHeader title="残高の推移（14日間）" />
        <View style={styles.chart}>
          {assetSeries.map(({ date, balance }) => <View key={date} accessible accessibilityLabel={`${date}、${formatYen(balance)}`} style={styles.column}>
            <View style={styles.above}>
              {balance >= 0 && <ProgressFill axis="height" percent={100 * balance / max} style={styles.bar} />}
            </View>
            <View style={styles.below}>
              {balance < 0 && <ProgressFill axis="height" percent={100 * Math.abs(balance) / max}
                style={[styles.bar, styles.negative]} />}
            </View>
          </View>)}
        </View>
        <View style={styles.entry}>
          <Text style={typography.small}>{assetSeries[0]?.date}</Text>
          <Text style={typography.small}>{assetSeries.at(-1)?.date}</Text>
        </View>
      </>}
      {earningsByCategory.length > 0 && <>
        <SectionHeader title="分野別の入金" />
        {earningsByCategory.map(category => <AmountRow key={category.category} label={category.category || 'その他'}
          amount={category.earned} visible={balanceVisible} />)}
      </>}
      {earningsByGoal.length > 0 && <>
        <SectionHeader title="目標別の入金" />
        {earningsByGoal.map(goal => <AmountRow key={goal.goalId} label={goal.title} amount={goal.earned} visible={balanceVisible} />)}
      </>}
    </Reveal>
  );
}

function AmountRow({ label, amount, visible }: { label: string; amount: number; visible: boolean }) {
  return (
    <View style={styles.entry}>
      <Text style={[typography.body, styles.copy]}>{label}</Text>
      <Text style={typography.strong}>{visible ? formatYen(amount) : '••••円'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1,
    borderRadius: corner.panel, padding: gap(4), gap: gap(2) },
  row: { flexDirection: 'row', gap: gap(2) },
  entry: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap(2) },
  copy: { flex: 1 },
  chart: { flexDirection: 'row', height: 100, gap: 3 },
  column: { flex: 1 },
  above: { flex: 1, justifyContent: 'flex-end', borderBottomColor: palette.line, borderBottomWidth: 1 },
  below: { flex: 1 },
  bar: { backgroundColor: palette.gold, minHeight: 1 },
  negative: { backgroundColor: palette.danger },
});
