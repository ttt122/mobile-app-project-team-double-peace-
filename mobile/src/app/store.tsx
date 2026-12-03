import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { storeItems, type StoreItem, type StoreItemKey } from '@/constants/store-items';
import type { Purchase } from '@/data/models';
import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';
import { Icon, type IconName } from '@/life-bank/icons';
import { Action, BottomSheet, Press } from '@/life-bank/interactions';
import { Metric } from '@/life-bank/ledger';
import { amountNumber, formatYen, yenUnit } from '@/life-bank/overview';
import { Page, SectionHeader } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';

const icons: Record<StoreItemKey, IconName> = {
  'plant-set': 'leaf', 'business-suit': 'shirt', 'gold-theme': 'star', 'dream-office': 'desk',
  'ergonomic-chair': 'chair', 'compact-car': 'car', 'virtual-land': 'land', 'luxury-home': 'home',
};

export default function StoreScreen() {
  const { overview, demo, samplePurchases, purchaseSample } = useLifeBank();
  const { read, run, busy, state } = useLifeBankProvider();
  const [selected, setSelected] = useState<StoreItem>();
  const [nativePurchases, setNativePurchases] = useState<Purchase[]>([]);
  const [readError, setReadError] = useState(false);
  const [purchased, setPurchased] = useState(false);
  const purchases = demo ? samplePurchases : nativePurchases;
  const owned = new Map<string, { name: string; count: number }>();
  for (const { itemKey, name } of purchases) {
    owned.set(itemKey, { name, count: (owned.get(itemKey)?.count ?? 0) + 1 });
  }
  const balance = overview?.totals.balance;
  const shortfall = selected && balance !== undefined ? Math.max(0, selected.price - balance) : 0;

  useFocusEffect(useCallback(() => {
    if (demo || !state) return;
    let current = true;
    void read(api => api.getStore()).then(snapshot => {
      if (current && snapshot) {
        setNativePurchases(snapshot.purchases);
        setReadError(false);
      }
    }).catch(() => { if (current) setReadError(true); });
    return () => { current = false; };
  }, [demo, read, state]));

  function buy(item: StoreItem) {
    if (balance === undefined || balance < item.price || busy) return;
    if (demo) {
      setPurchased(purchaseSample(item));
      return;
    }
    void run(api => api.buyItem(item.itemKey), purchase => {
      setNativePurchases(previous => previous.some(row => row.id === purchase.id) ? previous : [...previous, purchase]);
      setPurchased(true);
    });
  }

  return (
    <>
      <Page title="ストア" description="アプリ内の仮想アイテム">
        {overview && <View style={styles.balance}><Metric label="残高" value={overview.totals.balance} /></View>}
        <View style={styles.section}>
          <SectionHeader title="アイテム一覧" />
          <View style={styles.list}>
            {storeItems.map((item, index) => <Press key={item.itemKey} onPress={() => { setPurchased(false); setSelected(item); }}
              style={[styles.row, index > 0 && styles.divider]}>
              <View style={styles.itemIcon}><Icon name={icons[item.itemKey]} size={21} color={palette.goldInk} /></View>
              <Text style={[typography.strong, styles.title]}>{item.name}</Text>
              <Text style={styles.price}>{amountNumber.format(item.price)}<Text style={typography.small}>{yenUnit}</Text></Text>
              <Icon name="chevron" size={14} color={palette.goldInk} />
            </Press>)}
          </View>
        </View>
        <View style={styles.section}>
          <SectionHeader title="所有アイテム" />
          {!demo && readError ? <Text accessibilityRole="alert" style={typography.muted}>所有アイテムを読み込めませんでした。</Text>
            : owned.size === 0 ? <Text style={typography.muted}>所有アイテムはありません。</Text>
              : Array.from(owned, ([key, { name, count }]) =>
                <Text key={key} style={typography.body}>{name} ×{count}</Text>)}
        </View>
      </Page>
      {selected && <BottomSheet title={selected.name} onClose={() => setSelected(undefined)}>
        <View style={styles.detail}>
          <Icon name={icons[selected.itemKey]} size={25} color={palette.goldInk} />
          <View style={styles.title}>
            <Text style={typography.small}>価格</Text>
            <Text style={[typography.section, styles.detailPrice]}>{formatYen(selected.price)}</Text>
          </View>
        </View>
        {purchased && <Text accessibilityLiveRegion="polite" style={typography.strong}>購入しました</Text>}
        {shortfall > 0 && <Text style={typography.muted}>残高不足です（あと{formatYen(shortfall)}必要です）。</Text>}
        <Action label="購入する" kind="primary" disabled={busy || balance === undefined || shortfall > 0}
          onPress={() => buy(selected)} />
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
