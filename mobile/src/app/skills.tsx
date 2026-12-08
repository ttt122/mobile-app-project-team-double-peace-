import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Goal } from '@/data/models';
import { Icon } from '@/life-bank/icons';
import { Action, BottomSheet, Press, Ring } from '@/life-bank/interactions';
import { Empty, Page } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import { useServiceQuery } from '@/life-bank/use-service-query';
import type { LifeBankService } from '@/services/life-bank';
import type { SkillStatus } from '@/services/skills';
import { isIndependentAiGoal } from '@/services/plans';

const status: Record<Goal['status'], string> = { active: '進行中', done: '達成済み', archived: 'アーカイブ済み' };

export default function GoalsScreen() {
  const { overview, demo } = useLifeBank();
  const [selectedId, setSelectedId] = useState<number>();
  const goals = overview?.goals ?? [];
  const selected = goals.find(goal => goal.id === selectedId);

  return (
    <>
      <Page title="目標">
        {!demo && <Action label={goals.length ? '目標を追加' : '目標を作成する'} kind="primary"
          onPress={() => router.navigate('/more?section=new-goal')} />}
        {goals.length === 0 ? <Empty icon="skills" title="登録された目標はありません" /> : goals.map(goal => (
            <Press key={goal.id} style={styles.goal} onPress={() => setSelectedId(goal.id)}>
              <View style={styles.copy}>
                <Text style={typography.small}>{isIndependentAiGoal(goal) ? 'AI計画' : goal.category} ・ {status[goal.status]}</Text>
                <Text style={typography.section}>{goal.title}</Text>
                <Text style={typography.small}>{goal.progress.total > 0 ? 'ミッションの達成状況' : 'ミッションはありません'}</Text>
              </View>
              {goal.progress.total > 0 && <Ring total={goal.progress.total} count={goal.progress.done} />}
              <Icon name="chevron" size={16} color={palette.goldInk} />
            </Press>
        ))}
      </Page>
      {selected && <GoalDetails key={selected.id} goal={selected} demo={demo} onClose={() => setSelectedId(undefined)} />}
    </>
  );
}

const skillStatus: Record<SkillStatus, string> = { mastered: '習得済み', 'in-progress': '進行中', next: '次に取り組む', locked: '前提スキルあり' };

function GoalDetails({ goal, demo, onClose }: { goal: Goal; demo: boolean; onClose: () => void }) {
  const load = useCallback((api: LifeBankService) => api.getGoalSkills(goal.id), [goal.id]);
  const result = useServiceQuery(load, !demo);
  const plan = result.status === 'ready' ? result.value : null;
  const levels = demo ? readLevels(goal.breakdown) : plan?.breakdown?.levels ?? [];

  return (
    <BottomSheet title={goal.title} onClose={onClose}>
        <ScrollView bounces={false} style={styles.sheetScroll} contentContainerStyle={styles.timeline}>
          <Text style={typography.muted}>{goal.deadline ? `期限 ${goal.deadline} ・ ` : ''}{status[goal.status]}</Text>
          {!demo && (result.status === 'loading' ?
            <Text style={typography.muted}>計画を読み込んでいます…</Text>
            : result.status === 'error' ?
              <Action label="計画を再読み込み" onPress={result.retry} />
              : !plan ? <Text style={typography.muted}>目標を取得できませんでした。</Text> : null)}
          {plan?.breakdown?.abilityNote && <Text style={typography.muted}>現在の能力　{plan.breakdown.abilityNote}</Text>}
          {!!plan?.skills.length && <>
            <Text style={typography.section}>スキルの進捗</Text>
            {plan.skills.map(skill => <View key={skill.name} style={styles.level}>
              <View style={styles.copy}>
                <Text style={typography.strong}>{skill.name}</Text>
                <Text style={typography.small}>{skillStatus[skill.status]} ・ {skill.done}/{skill.total} 達成</Text>
                {skill.requires && <Text style={typography.small}>前提：{skill.requires}</Text>}
              </View>
            </View>)}
            <Text style={typography.section}>目標の計画</Text>
          </>}
          {levels.length ? levels.map((level, index) => (
            <View key={index} style={styles.level}>
              <Text style={styles.levelNumber}>{String(index + 1).padStart(2, '0')}</Text>
              <View style={styles.copy}>
                <Text style={typography.strong}>{level.label}</Text>
                <Text style={typography.muted}>{level.text}</Text>
              </View>
            </View>
          )) : (demo || plan) && <Text style={typography.muted}>この目標のステップはありません。</Text>}
        </ScrollView>
    </BottomSheet>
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
