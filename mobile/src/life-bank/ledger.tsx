import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import type { WalletTransaction } from '@/data/models';
import { componentSizes } from '@/theme/tokens';
import { Icon } from './icons';
import { BottomSheet, Count, Press } from './interactions';
import { Reveal } from './motion';
import { amountNumber, formatYen, transactionDate, yenUnit, type Overview } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

export function Passbook({ overview }: { overview: Overview }) {
  const { balanceVisible, setBalanceVisible } = useLifeBank();
  const { totals, earnedToday } = overview;
  return (
    <Reveal style={styles.passbook}>
      <LinearGradient colors={['#c3b994', '#94865e', '#645b3d']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={styles.hero}>
        <View style={styles.heroTop}>
          <Text style={styles.heroDate}>{overview.date.replaceAll('-', '.')} 時点</Text>
          <Text accessibilityRole="header" style={styles.heroTitle}>口座照会</Text>
          <Press accessibilityLabel={balanceVisible ? '残高を隠す' : '残高を表示する'}
            onPress={() => setBalanceVisible(!balanceVisible)} style={styles.visibility}>
            <Icon name={balanceVisible ? 'eye' : 'eyeOff'} size={20} color="#ffffff" />
          </Press>
        </View>
        <View style={styles.accountPill}>
          <Icon name="bank" size={15} color="#ffffff" />
          <Text style={styles.accountPillText}>人生口座</Text>
        </View>
        <Text style={styles.balanceLabel}>現在の残高</Text>
        <View accessible accessibilityLabel={balanceVisible ? `残高 ${formatYen(totals.balance)}` : '残高は非表示'}
          style={styles.heroAmountRow}>
          {balanceVisible ? <Count value={totals.balance} style={styles.heroAmount} /> :
            <Text style={styles.heroAmount}>••••</Text>}
          <Text style={styles.heroUnit}>{yenUnit}</Text>
        </View>
        <Text style={styles.heroNote}>積み重ねた行動が、あなたの資産になる。</Text>
        <View style={styles.heroActions}>
          <Press style={styles.heroButton} onPress={() => router.navigate('/quests')}>
            <Icon name="quests" color="#ffffff" size={16} />
            <Text style={styles.heroButtonText}>ミッションを見る</Text>
          </Press>
          <Press style={styles.heroButton} onPress={() => router.navigate('/bank')}>
            <Icon name="history" color="#ffffff" size={16} />
            <Text style={styles.heroButtonText}>明細を見る</Text>
          </Press>
        </View>
      </LinearGradient>
      <View style={styles.summarySheet}>
        <View style={styles.sheetHandle} />
        <View style={styles.summaryHeading}>
          <Text style={styles.summaryTitle}>口座サマリー</Text>
          <Text style={styles.summaryPeriod}>本日時点</Text>
        </View>
        <View style={styles.summaryMetrics}>
          <View style={styles.summaryMetric}>
            <Text style={styles.summaryLabel}>本日の入金</Text>
            <Text style={styles.summaryValue}>{balanceVisible ? `+${amountNumber.format(earnedToday)}` : '••••'}<Text style={styles.summaryUnit}> 円</Text></Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryMetric}>
            <Text style={styles.summaryLabel}>累計入金</Text>
            <Text style={styles.summaryValue}>{balanceVisible ? amountNumber.format(totals.totalEarned) : '••••'}<Text style={styles.summaryUnit}> 円</Text></Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryMetric}>
            <Text style={styles.summaryLabel}>累計出金</Text>
            <Text style={styles.summaryValue}>{balanceVisible ? amountNumber.format(totals.totalSpent) : '••••'}<Text style={styles.summaryUnit}> 円</Text></Text>
          </View>
        </View>
      </View>
    </Reveal>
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
            <View style={[styles.transactionBadge, deposit ? styles.depositBadge : styles.withdrawBadge]}>
              <Icon name={deposit ? 'deposit' : 'withdraw'} color={deposit ? palette.success : palette.goldInk} size={18} />
              <Text style={[styles.transactionType, deposit ? styles.depositText : styles.withdrawText]}>{deposit ? '入金' : '出金'}</Text>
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
  passbook: { backgroundColor: palette.surface },
  hero: { paddingHorizontal: gap(5), paddingTop: gap(3), paddingBottom: gap(7), alignItems: 'center' },
  heroTop: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroDate: { color: '#ffffff', fontSize: 11, opacity: 0.9, width: 112 },
  heroTitle: { color: '#ffffff', fontSize: 14, fontWeight: '700', letterSpacing: 2 },
  visibility: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22,
    backgroundColor: '#ffffff25' },
  accountPill: { marginTop: gap(3), paddingHorizontal: gap(3), paddingVertical: gap(2), borderRadius: 100,
    flexDirection: 'row', alignItems: 'center', gap: gap(2), backgroundColor: '#ffffff2d', borderWidth: 1,
    borderColor: '#ffffff55' },
  accountPillText: { color: '#ffffff', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  balanceLabel: { color: '#ffffff', opacity: 0.9, marginTop: gap(3), fontSize: 13 },
  heroAmountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: gap(2), marginTop: gap(1) },
  heroAmount: { ...typography.number, color: '#ffffff', fontSize: componentSizes.balanceFontSize + 6,
    lineHeight: 60, letterSpacing: -2, fontWeight: '700' },
  heroUnit: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  heroNote: { color: '#ffffff', opacity: 0.88, fontSize: 11, marginTop: gap(1) },
  heroActions: { width: '100%', flexDirection: 'row', gap: gap(3), marginTop: gap(5) },
  heroButton: { flex: 1, minHeight: 42, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: gap(2), paddingHorizontal: gap(2), borderRadius: 100, backgroundColor: '#ffffff30', borderWidth: 1,
    borderColor: '#ffffff66' },
  heroButtonText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  summarySheet: { marginTop: -gap(6), backgroundColor: palette.surface, borderTopLeftRadius: gap(7),
    borderTopRightRadius: gap(7), paddingTop: gap(2), paddingHorizontal: gap(5), paddingBottom: gap(2) },
  sheetHandle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 4, backgroundColor: palette.line,
    marginBottom: gap(3) },
  summaryHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: gap(3) },
  summaryTitle: { ...typography.strong, fontSize: 15 },
  summaryPeriod: { ...typography.small, fontSize: 11 },
  summaryMetrics: { flexDirection: 'row', alignItems: 'stretch', gap: gap(2) },
  summaryMetric: { flex: 1, gap: gap(2) },
  summaryDivider: { width: 1, backgroundColor: palette.line },
  summaryLabel: { color: palette.muted, fontSize: 11 },
  summaryValue: { ...typography.number, fontSize: 17, fontWeight: '700' },
  summaryUnit: { color: palette.muted, fontSize: 11, fontWeight: '600' },
  metric: { flex: 1, gap: 2 },
  metricValue: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  metricUnit: { color: palette.muted, fontSize: 11, fontWeight: '600' },
  list: { backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1, borderRadius: corner.panel, overflow: 'hidden' },
  transactionRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', padding: gap(3), gap: gap(2), borderRadius: 0 },
  transactionDivider: { borderTopWidth: 1, borderColor: palette.line },
  transactionBadge: { width: 47, minHeight: 51, borderRadius: corner.control, alignItems: 'center', justifyContent: 'center', gap: 2 },
  depositBadge: { backgroundColor: palette.successSoft },
  withdrawBadge: { backgroundColor: palette.goldSoft },
  transactionType: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  withdrawText: { color: palette.goldInk },
  transactionCopy: { flex: 1, gap: 3 },
  transactionAmount: { fontSize: 15, lineHeight: 21, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  depositText: { color: palette.success },
  detail: { marginTop: gap(4), padding: gap(4), backgroundColor: palette.goldSoft, borderRadius: corner.control },
  detailAmount: { fontSize: 32, lineHeight: 42, fontWeight: '700' },
});
