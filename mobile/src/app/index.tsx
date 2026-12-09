import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AccountDashboard } from '@/life-bank/account-dashboard';
import { TransactionDetails, TransactionList } from '@/life-bank/ledger';
import { Page, SectionHeader } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { gap, palette, typography } from '@/life-bank/theme';

export default function HomeScreen() {
  const { overview } = useLifeBank();
  const [selectedId, setSelectedId] = useState<number>();
  const selected = overview?.transactions.find(item => item.id === selectedId);

  return (
    <Page title="口座照会" home>
      {overview && <>
        <AccountDashboard overview={overview} />
        <View style={styles.homeBody}>
          <View style={styles.section}>
            <SectionHeader title="最近の入出金" action={overview.transactions.length ? '明細を見る' : undefined}
              onPress={() => router.navigate('/bank')} />
            {overview.transactions.length > 0
              ? <TransactionList transactions={overview.transactions.slice(0, 3)} onSelect={item => setSelectedId(item.id)} />
              : <View style={styles.empty}>
                  <Text style={typography.strong}>入出金の記録はまだありません</Text>
                  <Text style={typography.small}>ミッションを達成すると、ここに入金が表示されます。</Text>
                </View>}
          </View>
        </View>
        {selected && <TransactionDetails transaction={selected} onClose={() => setSelectedId(undefined)} />}
      </>}
    </Page>
  );
}

const styles = StyleSheet.create({
  homeBody: { gap: gap(4), paddingHorizontal: gap(5), paddingTop: gap(5), paddingBottom: gap(8),
    backgroundColor: palette.surface },
  section: { gap: gap(3) },
  empty: { padding: gap(4), gap: gap(1), backgroundColor: palette.secondary, borderRadius: gap(4) },
});
