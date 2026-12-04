import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { WalletTransaction } from '@/data/models';
import { componentSizes } from '@/theme/tokens';
import { MissionTimerShortcut } from './mission-timer';
import { Icon } from './icons';
import { BottomSheet, Count, IconButton, Press } from './interactions';
import { amountNumber, formatYen, transactionDate, yenUnit, type Overview } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

export function Passbook({ overview }: { overview: Overview }) {
  const { balanceVisible, setBalanceVisible } = useLifeBank();
  const { totals, earnedToday } = overview;
  return (
    <View style={styles.passbook}>
      <View style={styles.balancePanel}>
        <View style={styles.balanceRow}>
          <View style={styles.labelGroup}>
            <View style={styles.seal}><Icon name="bank" size={20} color={palette.goldInk} /></View>
            <View>
              <Text style={styles.accountLabel}>人生口座</Text>
              <Text style={typography.small}>アプリ内通貨</Text>
            </View>
          </View>
          <IconButton icon={balanceVisible ? 'eye' : 'eyeOff'}
            label={balanceVisible ? '残高を隠す' : '残高を表示する'} onPress={() => setBalanceVisible(!balanceVisible)} />
        </View>
        <Text style={typography.muted}>現在の残高</Text>
        <View accessible accessibilityLabel={balanceVisible ? `残高 ${formatYen(totals.balance)}` : '残高は非表示'}
          style={styles.amountRow}>
          {balanceVisible ? <Count value={totals.balance} style={[typography.number, styles.amount]} /> :
            <Text style={[typography.number, styles.amount]}>••••</Text>}
          <Text style={styles.unit}>{yenUnit}</Text>
        </View>
      </View>
      <View style={styles.metrics}>
        <Metric label="本日の入金" value={earnedToday} prefix="+" />
        <View style={styles.metricsDivider} />
        <Metric label="累計入金額" value={totals.totalEarned} />
      </View>
      <View style={styles.actions}>
        <Press style={styles.detailsButton} onPress={() => router.navigate('/bank')}>
          <Icon name="history" color={palette.goldInk} size={18} />
          <Text style={styles.detailsLabel}>入出金明細</Text>
        </Press>
        <View style={styles.metricsDivider} />
        <MissionTimerShortcut />
      </View>
    </View>
  );
}

export function Metric({ label, value, prefix = '' }: { label: string; value: number; prefix?: string }) {
  const { balanceVisible } = useLifeBank();
  return (
    <View style={styles.metric}>
      <Text style={typography.small}>{label}</Text>
      <Text style={[typography.number, styles.metricValue]}>
        {balanceVisible ? prefix + amountNumber.format(value) : '••••'}<Text style={styles.metricUnit}>{yenUnit}</Text>
      </Text>
    </View>
  );
}

function signedAmount(item: WalletTransaction) {
  return (item.type === 'deposit' ? '+' : '−') + amountNumber.format(Math.abs(item.amount));
}

export function TransactionDetails({ transaction, onClose }: { transaction: WalletTransaction; onClose: () => void }) {
  const { balanceVisible } = useLifeBank();
  return (
    <BottomSheet title={transaction.label} onClose={onClose}>
      <Text style={typography.muted}>{transactionDate.format(transaction.createdAt)}{transaction.category ? ` ・ ${transaction.category}` : ''}</Text>
      <View style={styles.detail}>
        <Text style={typography.small}>{transaction.type === 'deposit' ? '入金額' : '出金額'}</Text>
        <Text style={[typography.number, styles.detailAmount]}>
          {balanceVisible ? signedAmount(transaction) : '••••'}<Text style={typography.small}>{yenUnit}</Text>
        </Text>
      </View>
    </BottomSheet>
  );
}

export function TransactionList({ transactions, onSelect }: {
  transactions: WalletTransaction[];
  onSelect?: (transaction: WalletTransaction) => void;
}) {
  const { balanceVisible } = useLifeBank();
  return (
    <View style={styles.list}>
      {transactions.map((transaction, index) => {
        const deposit = transaction.type === 'deposit';
        const secondary = [transactionDate.format(transaction.createdAt), transaction.category].filter(Boolean).join(' ・ ');
        const amount = signedAmount(transaction);
        const content = (
          <>
            <View style={[styles.transactionIcon, deposit && styles.depositIcon]}>
              <Icon name={deposit ? 'in' : 'out'} color={deposit ? palette.success : palette.goldInk} size={17} />
            </View>
            <View style={styles.transactionCopy}>
              <Text style={typography.strong}>{transaction.label}</Text>
              <Text style={typography.small}>{secondary}</Text>
            </View>
            <Text style={[typography.number, styles.transactionAmount, deposit && styles.depositText]}>
              {balanceVisible ? amount : '••••'}<Text style={styles.metricUnit}>{yenUnit}</Text>
            </Text>
            {onSelect && <Icon name="chevron" size={14} color={palette.goldInk} />}
          </>
        );
        const style = [styles.transactionRow, index > 0 && styles.transactionDivider];
        return onSelect ? (
          <Press key={transaction.id} style={style} onPress={() => onSelect(transaction)}>{content}</Press>
        ) : (
          <View key={transaction.id} style={style}>{content}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  passbook: { backgroundColor: palette.surface, borderRadius: corner.panel, borderWidth: 1, borderColor: palette.goldLine,
    borderTopWidth: 3, borderTopColor: palette.gold, overflow: 'hidden' },
  balancePanel: { paddingHorizontal: gap(5), paddingTop: gap(3), paddingBottom: gap(4) },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: gap(5) },
  labelGroup: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  seal: { width: 38, height: 38, backgroundColor: palette.goldSoft, alignItems: 'center', justifyContent: 'center', borderRadius: corner.control },
  accountLabel: { ...typography.strong, letterSpacing: 1 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: gap(2) },
  amount: { fontSize: componentSizes.balanceFontSize, lineHeight: 51, letterSpacing: -1.7, fontWeight: '700' },
  unit: { ...typography.body, fontWeight: '600', color: palette.goldInk },
  metrics: { flexDirection: 'row', backgroundColor: palette.background, borderTopWidth: 1, borderColor: palette.line,
    paddingHorizontal: gap(5), paddingVertical: gap(3), gap: gap(4) },
  metricsDivider: { width: 1, backgroundColor: palette.goldLine },
  metric: { flex: 1, gap: 2 },
  metricValue: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  metricUnit: { color: palette.muted, fontSize: 11, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, borderColor: palette.line },
  detailsButton: { flex: 1, minHeight: 52, padding: gap(2), flexDirection: 'row', gap: gap(2),
    alignItems: 'center', justifyContent: 'center', borderRadius: 0 },
  detailsLabel: { ...typography.strong, color: palette.goldInk },
  list: { backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1, borderRadius: corner.panel, overflow: 'hidden' },
  transactionRow: { minHeight: 67, flexDirection: 'row', alignItems: 'center', padding: gap(3), gap: gap(2), borderRadius: 0 },
  transactionDivider: { borderTopWidth: 1, borderColor: palette.line },
  transactionIcon: { width: 36, height: 36, borderRadius: corner.control, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.goldSoft },
  depositIcon: { backgroundColor: palette.successSoft },
  transactionCopy: { flex: 1 },
  transactionAmount: { fontSize: 15, lineHeight: 21, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  depositText: { color: palette.success },
  detail: { marginTop: gap(4), padding: gap(4), backgroundColor: palette.goldSoft, borderRadius: corner.control },
  detailAmount: { fontSize: 32, lineHeight: 42, fontWeight: '700' },
});
