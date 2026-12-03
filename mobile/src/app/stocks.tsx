import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Action } from '@/life-bank/interactions';
import { formatYen } from '@/life-bank/overview';
import { Empty, Page, SectionHeader } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import {
  LeaderboardUnavailableError, loadAssetLeaderboard, publishAssetTotal, withdrawAssetTotal, type AssetRank,
} from '@/services/leaderboard';

const sampleRanks: readonly AssetRank[] = [
  24800, 21600, 18650, 16580, 14320, 12800, 11350, 9800, 8650, 7420,
  6150, 4980, 3850, 2670, 1240,
].map((totalAssets, index) => ({
  position: index + 1,
  participant: String(index + 1).padStart(2, '0'),
  totalAssets,
  isMe: false,
}));

type Board = { status: 'loading' | 'signed-out' | 'unavailable' | 'error' }
  | { status: 'ready'; entries: AssetRank[] };

export default function StocksScreen() {
  const { demo, overview } = useLifeBank();
  const [board, setBoard] = useState<Board>({ status: 'loading' });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();
  const actionInFlight = useRef(false);
  const activeRequest = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    if (demo) return;
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setBoard({ status: 'loading' });
    void loadAssetLeaderboard(request.signal).then(entries => {
      if (!request.signal.aborted) setBoard(entries === null ? { status: 'signed-out' } : { status: 'ready', entries });
    }).catch(error => {
      if (!request.signal.aborted) setBoard({ status: error instanceof LeaderboardUnavailableError ? 'unavailable' : 'error' });
    });
  }, [demo]);

  useFocusEffect(useCallback(() => {
    reload();
    return () => { activeRequest.current?.abort(); };
  }, [reload]));

  const current = board.status === 'ready' ? board.entries.find(row => row.isMe) : undefined;
  const localBalance = demo ? undefined : overview?.totals.balance;
  const hasLiveEntries = board.status === 'ready' && board.entries.length > 0;
  const showSample = demo || (board.status !== 'loading' && !hasLiveEntries);

  async function submit(amount: number | undefined) {
    if (demo || actionInFlight.current) return;
    actionInFlight.current = true;
    setSaving(true);
    setNotice(undefined);
    try {
      if (amount === undefined) await withdrawAssetTotal();
      else await publishAssetTotal(amount);
      setNotice({ text: amount === undefined ? 'ランキングへの参加を取り消しました。' : 'ランキングに残高を反映しました。', error: false });
      reload();
    } catch {
      setNotice({ text: '変更を保存できませんでした。ログイン状況と接続を確認してください。', error: true });
    } finally {
      actionInFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Page title="株" showWithoutData>
      <View style={styles.section}>
        <SectionHeader title="総資産ランキング" action={!demo && board.status === 'ready' ? '再読み込み' : undefined} onPress={reload} />
        <Text style={typography.muted}>アプリ内の架空資産を、残高の多い順に表示します。</Text>
        {demo ? null : board.status === 'loading' ? <Text accessibilityLiveRegion="polite" style={typography.muted}>ランキングを読み込み中…</Text>
          : board.status === 'signed-out' ? <Empty icon="stocks" title="ログインするとランキングを見られます">
            <Action label="ログイン画面へ" kind="primary" onPress={() => router.navigate('/auth-test')} />
          </Empty> : board.status === 'unavailable' ? <Empty icon="stocks" title="ランキングは準備中です">
            <Action label="再読み込み" onPress={reload} />
          </Empty> : board.status === 'error' ? <Empty icon="stocks" title="ランキングを読み込めませんでした">
            <Action label="再試行" onPress={reload} />
          </Empty> : board.status === 'ready' ? <>
            {board.entries.length ? <RankList entries={board.entries} /> : <Empty icon="stocks" title="参加者はまだいません" />}
            <View style={styles.participation}>
              <Text style={typography.strong}>{current ? `あなたは${current.position}位` : 'ランキングに参加する'}</Text>
              <Text style={typography.muted}>参加番号と反映した時点の残高が、ログインした利用者に表示されます。</Text>
              {localBalance !== undefined && <>
                <Text style={typography.body}>端末の総資産 {formatYen(localBalance)}</Text>
                <Action label={current ? '残高を反映する' : 'この残高で参加する'} kind="primary" disabled={saving}
                  onPress={() => { void submit(localBalance); }} />
              </>}
              {current && <Action label="参加を取り消す" kind="text" disabled={saving} onPress={() => { void submit(undefined); }} />}
            </View>
          </> : null}
        {!demo && notice && <Text accessibilityRole={notice.error ? 'alert' : undefined} accessibilityLiveRegion="polite"
          style={notice.error ? styles.error : typography.body}>{notice.text}</Text>}
        {showSample && <View style={styles.section}>
          <SectionHeader title="サンプルランキング" />
          <Text style={typography.small}>架空の参加者15人の表示例です。</Text>
          <RankList entries={sampleRanks} />
        </View>}
      </View>
    </Page>
  );
}

function RankList({ entries }: { entries: readonly AssetRank[] }) {
  return (
    <View style={styles.list}>
      {entries.map((entry, index) => (
        <View key={entry.participant} style={[styles.row, index > 0 && styles.divider, entry.isMe && styles.me]}>
          <Text style={styles.position}>{entry.position}位</Text>
          <Text style={[typography.body, styles.participant]}>{entry.isMe ? 'あなた' : `参加者 ${entry.participant}`}</Text>
          <Text style={[typography.strong, typography.number]}>{formatYen(entry.totalAssets)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: gap(3) },
  list: { overflow: 'hidden', borderRadius: corner.panel, borderColor: palette.line, borderWidth: 1, backgroundColor: palette.surface },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: gap(2), padding: gap(3) },
  divider: { borderTopWidth: 1, borderColor: palette.line },
  me: { backgroundColor: palette.goldSoft },
  position: { ...typography.strong, color: palette.goldInk, minWidth: 42 },
  participant: { flex: 1 },
  participation: { padding: gap(4), gap: gap(2), borderRadius: corner.panel, borderColor: palette.line, borderWidth: 1, backgroundColor: palette.surface },
  error: { ...typography.body, color: palette.danger },
});
