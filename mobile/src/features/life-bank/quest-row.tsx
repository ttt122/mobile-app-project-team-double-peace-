import { StyleSheet, View } from 'react-native';

import type { Quest } from '@/data/models';
import { componentSizes } from '@/theme/tokens';
import { useLifeBank } from './state';
import { Action, Card, Copy, styles as ui, usePalette, yen } from './ui';

export function QuestRow({ quest, goalTitle }: { quest: Quest; goalTitle?: string }) {
  const palette = usePalette();
  const { run, complete, busy } = useLifeBank();
  const { id, status } = quest;
  const open = status === 'todo' || status === 'active';

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.thumbnail, { backgroundColor: palette['surface-2'] }]}>
          <Copy variant="sm" style={{ color: status === 'done' ? palette.accent : palette.text, fontWeight: '700' }}>
            {status === 'done' ? '✓' : `${quest.minutes}分`}
          </Copy>
        </View>
        <View style={styles.details}>
          <Copy variant="xs" muted>{[quest.skill, quest.kind === 'micro' ? 'マイクロ' : null, goalTitle].filter(Boolean).join(' ・ ') || 'クエスト'}</Copy>
          <Copy variant="sm" style={{ fontWeight: '700', fontSize: componentSizes.questTitleFontSize }}>{quest.title}</Copy>
          {!!quest.detail && <Copy variant="xs" muted style={{ fontSize: componentSizes.questDetailFontSize }}>{quest.detail}</Copy>}
        </View>
        <Copy variant="sm" style={{ color: palette.accent, fontWeight: '700' }}>+{yen(quest.reward)}</Copy>
      </View>
      {open ? (
        <View style={ui.row}>
          {status === 'todo'
            ? <Action label="開始する" tone="dark" compact disabled={busy} onPress={() => { void run((api) => api.startQuest(id)); }} />
            : <Copy variant="sm" muted>進行中</Copy>}
          <Action label="達成" compact disabled={busy} onPress={() => complete(id)} />
          <Action label="今日はスキップ（ペナルティなし）" tone="outline" compact disabled={busy}
            onPress={() => { void run((api) => api.skipQuest(id)); }} />
        </View>
      ) : <Copy variant="xs" muted>{status === 'done' ? '達成済み' : '今日はスキップ済み'}</Copy>}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumbnail: { ...componentSizes.questThumbnail, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, gap: 2 },
});
