import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/life-bank/icons';
import { BottomSheet, Press } from '@/life-bank/interactions';
import { Metric } from '@/life-bank/ledger';
import { amountNumber } from '@/life-bank/overview';
import { Page, SectionHeader } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';

const catalogue = [
  { name: '観葉植物セット', price: 800, icon: 'leaf' },
  { name: 'アバター：ビジネススーツ', price: 1500, icon: 'shirt' },
  { name: 'ゴールドテーマ', price: 2000, icon: 'star' },
  { name: '理想の仕事部屋', price: 3000, icon: 'desk' },
  { name: 'エルゴノミクスチェア', price: 5000, icon: 'chair' },
  { name: 'コンパクトカー', price: 30000, icon: 'car' },
  { name: '仮想世界の土地', price: 50000, icon: 'land' },
  { name: '高級住宅（仮想）', price: 100000, icon: 'home' },
] as const satisfies readonly { name: string; price: number; icon: IconName }[];

export default function StoreScreen() {
  const { overview } = useLifeBank();
  const [selected, setSelected] = useState<(typeof catalogue)[number]>();
  return (
    <>
      <Page title="ストア" description="アプリ内の仮想アイテム">
        {overview && <View style={styles.balance}><Metric label="口座残高" value={overview.totals.balance} /></View>}
        <View style={styles.section}>
          <SectionHeader title="アイテム一覧" />
          <View style={styles.list}>
            {catalogue.map((item, index) => <Press key={item.name} onPress={() => setSelected(item)}
              style={[styles.row, index > 0 && styles.divider]}>
              <View style={styles.itemIcon}><Icon name={item.icon} size={21} color={palette.goldInk} /></View>
              <Text style={[typography.strong, styles.title]}>{item.name}</Text>
              <Text style={styles.price}>{amountNumber.format(item.price)}<Text style={typography.small}> 円</Text></Text>
              <Icon name="chevron" size={14} color={palette.goldInk} />
            </Press>)}
          </View>
        </View>
      </Page>
      {selected && <BottomSheet title={selected.name} onClose={() => setSelected(undefined)}>
        <View style={styles.detail}>
          <Icon name={selected.icon} size={25} color={palette.goldInk} />
          <View style={styles.title}>
            <Text style={typography.small}>価格（アプリ内通貨）</Text>
            <Text style={[typography.section, styles.detailPrice]}>{amountNumber.format(selected.price)} 円</Text>
          </View>
        </View>
        <Text style={typography.muted}>現在はアイテムの詳細を確認できます。</Text>
      </BottomSheet>}
    </>
  );
}

const styles = StyleSheet.create({
  balance: { padding: gap(4), backgroundColor: palette.goldSoft, borderWidth: 1, borderColor: palette.goldLine, borderRadius: corner.panel },
  section: { gap: gap(2) },
  list: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: corner.panel, overflow: 'hidden' },
  row: { minHeight: 66, flexDirection: 'row', alignItems: 'center', padding: gap(3), gap: gap(2), borderRadius: 0 },
  divider: { borderTopWidth: 1, borderTopColor: palette.line },
  itemIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.goldSoft, borderRadius: corner.control },
  title: { flex: 1 },
  price: { ...typography.number, color: palette.goldInk, fontWeight: '700', fontSize: 14, flexShrink: 1, textAlign: 'right' },
  detail: { marginBottom: gap(3), flexDirection: 'row', alignItems: 'center', gap: gap(3), backgroundColor: palette.goldSoft, padding: gap(4), borderRadius: corner.control },
  detailPrice: { fontVariant: ['tabular-nums'] },
});
