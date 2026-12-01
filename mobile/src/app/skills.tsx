import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Goal } from '@/data/models';
import { Icon } from '@/life-bank/icons';
import { Action, BottomSheet, Press, Ring } from '@/life-bank/interactions';
import { Empty, Page } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';

const status: Record<Goal['status'], string> = { active: '進行中', done: '達成済み', archived: 'アーカイブ済み' };

export default function GoalsScreen() {
  const { overview, demo } = useLifeBank();
  const [selectedId, setSelectedId] = useState<number>();
  const goals = overview?.goals ?? [];
  const selected = goals.find(goal => goal.id === selectedId);
  const levels = selected ? readLevels(selected.breakdown) : [];

  return (
    <>
      <Page title="目標">
        {goals.length === 0 ? <Empty icon="skills" title="登録された目標はありません">
          {!demo && <Action label="目標を作成する" kind="primary" onPress={() => router.navigate('/more')} />}
        </Empty> : goals.map(goal => (
            <Press key={goal.id} style={styles.goal} onPress={() => setSelectedId(goal.id)}>
              <View style={styles.copy}>
                <Text style={typography.small}>{goal.category} ・ {status[goal.status]}</Text>
                <Text style={typography.section}>{goal.title}</Text>
                <Text style={typography.small}>{goal.progress.total > 0 ? 'クエストの達成状況' : 'クエストはありません'}</Text>
              </View>
              {goal.progress.total > 0 && <Ring total={goal.progress.total} count={goal.progress.done} />}
              <Icon name="chevron" size={16} color={palette.goldInk} />
            </Press>
        ))}
      </Page>
      {selected && <BottomSheet title={selected.title} onClose={() => setSelectedId(undefined)}>
        <ScrollView bounces={false} style={styles.sheetScroll} contentContainerStyle={styles.timeline}>
          <Text style={typography.muted}>{selected.deadline ? `期限 ${selected.deadline} ・ ` : ''}{status[selected.status]}</Text>
          {levels.length ? levels.map((level, index) => (
            <View key={index} style={styles.level}>
              <Text style={styles.levelNumber}>{String(index + 1).padStart(2, '0')}</Text>
              <View style={styles.copy}>
                <Text style={typography.strong}>{level.label}</Text>
                <Text style={typography.muted}>{level.text}</Text>
              </View>
            </View>
          )) : <Text style={typography.muted}>この目標のステップはありません。</Text>}
        </ScrollView>
      </BottomSheet>}
    </>
  );
}

function readLevels(breakdown: string): { label: string; text: string }[] {
  try {
    const value: unknown = JSON.parse(breakdown);
    if (!value || typeof value !== 'object' || !('levels' in value) || !Array.isArray(value.levels)) return [];
    return value.levels.filter((item: unknown): item is { label: string; text: string } =>
      item !== null && typeof item === 'object' && 'label' in item && 'text' in item &&
      typeof item.label === 'string' && typeof item.text === 'string');
  } catch {
    return [];
  }
}

const styles = StyleSheet.create({
  goal: { flexDirection: 'row', alignItems: 'center', gap: gap(2), padding: gap(4), backgroundColor: palette.surface,
    borderColor: palette.line, borderWidth: 1, borderRadius: corner.panel },
  copy: { flex: 1, gap: gap(1) },
  sheetScroll: { flexGrow: 0 },
  timeline: { gap: gap(3), paddingBottom: gap(1) },
  level: { flexDirection: 'row', gap: gap(3), paddingVertical: gap(3), borderTopWidth: 1, borderTopColor: palette.line },
  levelNumber: { ...typography.small, color: palette.goldInk, fontWeight: '700', paddingTop: 2 },
});
