import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { WalletTransaction } from '@/data/models';
import { BottomSheet, Press, SearchField } from '@/life-bank/interactions';
import { Metric, TransactionList } from '@/life-bank/ledger';
import { amountNumber, transactionDate, yenUnit } from '@/life-bank/overview';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';

const filters = [
  { key: 'all', label: 'すべて' },
  { key: 'deposit', label: '獲得' },
  { key: 'purchase', label: '利用' },
] as const;

export default function BankScreen() {
  const { overview, balanceVisible } = useLifeBank();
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
          <View style={styles.summary}>
            <Metric label="累計獲得" value={overview.totals.totalEarned} />
            <View style={styles.divider} />
            <Metric label="累計利用" value={overview.totals.totalSpent} />
          </View>
          <View style={styles.listSection}>
            <SectionHeader title="履歴" />
            <SearchField value={search} onChange={setSearch} />
            <View style={styles.filters}>
              {filters.map(item => <Press key={item.key} onPress={() => setFilter(item.key)}
                accessibilityState={{ selected: item.key === filter }} style={[styles.filter, item.key === filter && styles.selected]}>
                <Text style={[typography.strong, item.key === filter && styles.activeText]}>{item.label}</Text>
              </Press>)}
            </View>
            {matching.length > 0 ? <TransactionList transactions={matching} onSelect={item => setSelectedId(item.id)} /> :
              <Empty title={transactions.length > 0 ? '条件に合う明細はありません' : '入出金の履歴はまだありません'}
                icon="history" description={transactions.length > 0 ? '検索語や絞り込み条件を変えてください。' : undefined} />}
          </View>
        </>}
      </Page>
      {selected && <BottomSheet title={selected.label} onClose={() => setSelectedId(undefined)}>
        <Text style={typography.muted}>{transactionDate.format(selected.createdAt)}{selected.category ? ` ・ ${selected.category}` : ''}</Text>
        <View style={styles.detail}>
          <Text style={typography.small}>{selected.type === 'deposit' ? '獲得額' : '利用額'}</Text>
          <Text style={[typography.number, styles.amount]}>
            {balanceVisible ? signedAmount(selected) : '••••'}<Text style={typography.small}>{yenUnit}</Text>
          </Text>
        </View>
      </BottomSheet>}
    </>
  );
}

function signedAmount(item: WalletTransaction) {
  return (item.type === 'deposit' ? '+' : '−') + amountNumber.format(Math.abs(item.amount));
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', padding: gap(5), gap: gap(4), backgroundColor: palette.goldSoft,
    borderColor: palette.goldLine, borderWidth: 1, borderRadius: corner.panel },
  divider: { width: 1, backgroundColor: palette.goldLine },
  listSection: { gap: gap(3) },
  filters: { flexDirection: 'row', padding: gap(1), backgroundColor: palette.platinum, borderRadius: corner.control, gap: gap(1) },
  filter: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: gap(1) },
  selected: { backgroundColor: palette.surface, borderColor: palette.goldLine, borderWidth: 1 },
  activeText: { color: palette.goldInk },
  detail: { marginTop: gap(4), padding: gap(4), backgroundColor: palette.goldSoft, borderRadius: corner.control },
  amount: { fontSize: 32, lineHeight: 42, fontWeight: '700' },
});
