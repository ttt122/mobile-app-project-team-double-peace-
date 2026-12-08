import Constants from 'expo-constants';
import { useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { Action } from '@/life-bank/interactions';
import { Reveal } from '@/life-bank/motion';
import { Page } from '@/life-bank/page';
import { gap, palette, typography } from '@/life-bank/theme';
import { getAuthState, restoreAuthState, signInWithGoogle, signOut, subscribeAuthState } from '@/services/auth';

export default function AccountScreen() {
  const auth = useSyncExternalStore(subscribeAuthState, getAuthState, getAuthState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const supported = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';

  async function change(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch {
      setError('アカウントの操作を完了できませんでした。接続を確認して再試行してください。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="アカウント" showWithoutData>
      <Reveal style={styles.panel}>
        {auth.status === 'authenticated' ? <>
          <Text style={typography.section}>ログイン中</Text>
          {auth.user.email && <Text style={typography.body}>{auth.user.email}</Text>}
          <Action label="ログアウト" disabled={busy} onPress={() => { void change(signOut); }} />
        </> : auth.status === 'loading' ? (
          <Text accessibilityLiveRegion="polite" style={typography.muted}>ログイン状態を確認しています…</Text>
        ) : <>
          <Text style={typography.section}>ゲスト</Text>
          <Text style={typography.muted}>アカウントごとに、この端末内の目標・ミッション・口座を保存します。</Text>
          {auth.status === 'error' && <>
            <Text accessibilityRole="alert" style={styles.error}>{auth.error}</Text>
            <Action label="ログイン状態を再確認" disabled={busy} onPress={() => { void change(restoreAuthState); }} />
          </>}
          {supported ? <Action label={busy ? '処理中…' : 'Googleでログイン'} kind="primary"
            disabled={busy} onPress={() => { void change(signInWithGoogle); }} /> :
            <Text style={typography.muted}>Googleログインは開発ビルドでご利用ください。</Text>}
        </>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </Reveal>
    </Page>
  );
}

const styles = StyleSheet.create({
  panel: { gap: gap(3) },
  error: { ...typography.body, color: palette.danger },
});
