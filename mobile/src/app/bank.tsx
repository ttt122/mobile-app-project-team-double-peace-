import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BankAnalytics } from '@/life-bank/bank-summary';
import { DepositPeriodChart } from '@/life-bank/deposit-period-chart';
import { Action, Press, SearchField } from '@/life-bank/interactions';
import { Metric, TransactionDetails, TransactionList } from '@/life-bank/ledger';
import { Reveal } from '@/life-bank/motion';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import { useServiceQuery } from '@/life-bank/use-service-query';
import { getSampleIncomeSeries } from '@/services/bank';
import type { LifeBankService } from '@/services/life-bank';

const filters = [
  { key: 'all', label: 'すべて' },
  { key: 'deposit', label: '入金' },
  { key: 'purchase', label: '出金' },
] as const;

const loadSummary = (api: LifeBankService) => api.getBankSummary();

export default function BankScreen() {
  const { overview, demo } = useLifeBank();
  const summary = useServiceQuery(loadSummary, !demo);
  const sampleSeries = useMemo(() => demo && overview ? getSampleIncomeSeries(overview.transactions, new Date()) : null,
    [demo, overview]);
  const bankSummary = summary.status === 'ready' ? summary.value : null;
  const series = sampleSeries ?? bankSummary?.incomeSeries;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]['key']>('all');
  const [selectedId, setSelectedId] = useState<number>();
  const transactions = overview?.transactions ?? [];
  const selected = transactions.find(item => item.id === selectedId);
  const query = search.normalize('NFKC').trim().toLocaleLowerCase('ja-JP');
  const matching = transactions.filter(item =>
    (filter === 'all' || item.type === filter) &&
    `${item.label} ${item.category}`.normalize('NFKC').toLocaleLowerCase('ja-JP').includes(query)
  );

  return (
    <>
      <Page title="入出金明細">
        {overview && <>
          <Reveal style={styles.summary}>
            <Metric label="入金合計" value={overview.totals.totalEarned} />
            <View style={styles.divider} />
            <Metric label="出金合計" value={overview.totals.totalSpent} />
          </Reveal>
          {series ? <DepositPeriodChart series={series} /> : summary.status === 'loading' ?
            <Text style={typography.muted}>入金を集計しています…</Text> :
            <View style={styles.chartError}>
              <Text style={typography.muted}>入金の集計を読み込めませんでした。</Text>
              <Action label="集計を再読み込み" onPress={summary.retry} />
            </View>}
          <Reveal style={styles.listSection}>
            <SectionHeader title="取引履歴" />
            <SearchField value={search} onChange={setSearch} />
            <View style={styles.filters}>
              {filters.map(item => <Press key={item.key} onPress={() => setFilter(item.key)}
                accessibilityState={{ selected: item.key === filter }} style={[styles.filter, item.key === filter && styles.selected]}>
                <Text style={[typography.strong, item.key === filter && styles.activeText]}>{item.label}</Text>
              </Press>)}
            </View>
            {matching.length > 0 ? <TransactionList transactions={matching} onSelect={item => setSelectedId(item.id)} /> :
              <Empty title={transactions.length > 0 ? '条件に合う明細はありません' : '入出金の記録はまだありません'}
                icon="history" description={transactions.length > 0 ? '検索語や絞り込み条件を変えてください。' : undefined} />}
          </Reveal>
          {bankSummary && <BankAnalytics summary={bankSummary} />}
        </>}
      </Page>
      {selected && <TransactionDetails transaction={selected} onClose={() => setSelectedId(undefined)} />}
    </>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', padding: gap(5), gap: gap(4), backgroundColor: palette.goldSoft,
    borderColor: palette.goldLine, borderWidth: 1, borderRadius: corner.panel },
  divider: { width: 1, backgroundColor: palette.goldLine },
  chartError: { gap: gap(2) },
  listSection: { gap: gap(3) },
  filters: { flexDirection: 'row', padding: gap(1), backgroundColor: palette.platinum, borderRadius: corner.control, gap: gap(1) },
  filter: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: gap(1) },
  selected: { backgroundColor: palette.surface, borderColor: palette.goldLine, borderWidth: 1 },
  activeText: { color: palette.goldInk },
});
