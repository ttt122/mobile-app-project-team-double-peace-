import { StyleSheet, View } from 'react-native';

import { useLifeBank } from '@/features/life-bank/state';
import { Card, Copy, Page, SectionTitle, styles as ui, usePalette, yen } from '@/features/life-bank/ui';

export default function BankScreen() {
  const palette = usePalette();
  const { state } = useLifeBank();
  if (!state) return null;

  return (
    <Page>
      <SectionTitle>口座</SectionTitle>
      <Card>
        <Copy muted>総資産</Copy>
        <Copy variant="4xl" style={ui.bold}>{yen(state.wallet.balance)}</Copy>
        <Copy variant="sm" muted>この口座は架空資産です。現実のお金には交換できません。</Copy>
      </Card>
      <SectionTitle>入出金履歴</SectionTitle>
      {state.history.length === 0 && <Card><Copy muted>入出金履歴はまだありません。</Copy></Card>}
      {state.history.map((entry) => {
        const date = new Date(entry.createdAt);
        const time = `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
        const deposit = entry.type === 'deposit';
        return (
          <Card key={entry.id} style={styles.entry}>
            <View style={{ flex: 1, gap: 3 }}>
              <Copy variant="sm" style={ui.bold}>{entry.label}</Copy>
              <Copy variant="xs" muted>{deposit ? '入金' : '出金'} ・ {time}{entry.category ? ` ・ ${entry.category}` : ''}</Copy>
            </View>
            <Copy style={{ fontWeight: '700', color: deposit ? palette.accent : palette.danger }}>
              {deposit ? '+' : '−'}{yen(Math.abs(entry.amount))}
            </Copy>
          </Card>
        );
      })}
    </Page>
  );
}

const styles = StyleSheet.create({ entry: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 } });
