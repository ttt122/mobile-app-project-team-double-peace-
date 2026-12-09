import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLifeBank as useAccountData } from '@/features/life-bank/state';
import { Toast, type ToastMessage } from './interactions';
import { useLifeBank } from './session';

export function MembershipNotice({ bottom }: { bottom: number }) {
  const { read, state } = useAccountData();
  const { demo, haptics } = useLifeBank();
  const change = state?.membership.change;
  const [notice, setNotice] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (demo || !change) return;
    void read(api => api.claimMembershipChange(change.id)).then(claimed => {
      // read() returns null if the underlying session changed.
      if (!claimed) return;
      if (change.promotion && haptics) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setNotice(change.promotion
        ? { label: `カードが${change.to}にアップグレードされました` }
        : { label: `カードランクが${change.to}に変わりました`,
          detail: '前月の維持条件に届きませんでした。再取得条件はカード画面で確認できます。' });
    }).catch(() => {});
  }, [change, demo, haptics, read]);

  if (!notice || demo) return null;
  return <View pointerEvents="box-none" style={[styles.overlay, { bottom }]}>
    <Toast message={notice} onDismiss={() => setNotice(null)} />
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, right: 0, zIndex: 12 },
});
