import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Goal } from '@/data/models';
import { GoalChatLauncher } from '@/life-bank/goal-chat';
import { MissionProgress, PlanRoadmap, SkillRoadmap } from '@/life-bank/goal-roadmap';
import { Icon } from '@/life-bank/icons';
import { Action, BottomSheet, Press } from '@/life-bank/interactions';
import { Reveal } from '@/life-bank/motion';
import { NextMissionCard } from '@/life-bank/next-mission';
import { Empty, Page } from '@/life-bank/page';
import { useLifeBank } from '@/life-bank/session';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import { useServiceQuery } from '@/life-bank/use-service-query';
import { goalPeriodLabel } from '@/services/date';
import type { LifeBankService, LifeBankState } from '@/services/life-bank';
import { isIndependentAiGoal } from '@/services/plans';

const status: Record<Goal['status'], string> = { active: '進行中', done: '達成済み', archived: 'アーカイブ済み' };

export default function GoalsScreen() {
  const { overview, demo } = useLifeBank();
  const { goal: goalParam } = useLocalSearchParams<{ goal?: string }>();
  const goals = overview?.goals ?? [];
  const selected = goals.find(goal => goal.id === Number(goalParam));

  function closeDetails() {
    router.setParams({ goal: '' });
  }

  return (
    <>
      <Page title="目標">
        {!demo && overview && <GoalChatLauncher label={goals.length ? '目標を追加' : '目標を作成する'} />}
        {goals.length === 0 ? <Empty icon="skills" title="登録された目標はありません" /> : goals.map(goal => (
          <Reveal key={goal.id}>
            <Press style={styles.goal} onPress={() => router.setParams({ goal: String(goal.id) })}>
              <View style={styles.goalHeader}>
                <View style={styles.copy}>
                  <Text style={typography.small}>{isIndependentAiGoal(goal) ? 'AI計画' : goal.category} ・ {status[goal.status]}</Text>
                  <Text style={typography.section}>{goal.title}</Text>
                </View>
                <Icon name="chevron" size={16} color={palette.goldInk} />
              </View>
              <MissionProgress progress={goal.progress} />
            </Press>
          </Reveal>
        ))}
      </Page>
      {selected && <GoalDetails key={selected.id} goal={selected} demo={demo} onClose={closeDetails}
        onNext={questId => {
          closeDetails();
          router.navigate({ pathname: '/quests', params: { quest: questId === undefined ? '' : String(questId), health: '' } });
        }} />}
    </>
  );
}

function GoalDetails({ goal, demo, onClose, onNext }: { goal: LifeBankState['goals'][number]; demo: boolean;
  onClose: () => void; onNext: (questId?: number) => void }) {
  const load = useCallback((api: LifeBankService) => api.getGoalSkills(goal.id), [goal.id]);
  const result = useServiceQuery(load, !demo);
  const plan = result.status === 'ready' ? result.value : null;
  const breakdown = plan?.breakdown;
  const levels = demo ? readLevels(goal.breakdown) : breakdown?.levels ?? [];
  const period = goalPeriodLabel(goal);

  return (
    <BottomSheet title={goal.title} onClose={onClose}>
      <ScrollView bounces={false} style={styles.sheetScroll} contentContainerStyle={styles.timeline}>
        <View style={styles.summary}>
          <Text style={typography.strong}>{status[goal.status]}</Text>
          {!!period && <Text style={typography.body}>{period}</Text>}
          <MissionProgress progress={goal.progress} />
          {!!breakdown?.successCriterion && <View style={styles.note}>
            <Text style={typography.small}>達成の判定基準</Text>
            <Text style={typography.body}>{breakdown.successCriterion}</Text>
          </View>}
        </View>
        {(goal.status === 'done' || (goal.status === 'active' && goal.progress.done > 0)) &&
          <NextMissionCard preferredGoalId={goal.id} onOpen={onNext} />}
        {!demo && (result.status === 'loading' ?
          <Text style={typography.muted}>計画を読み込んでいます…</Text>
          : result.status === 'error' ?
            <Action label="計画を再読み込み" onPress={result.retry} />
            : !plan ? <Text style={typography.muted}>目標を取得できませんでした。</Text> : null)}
        {!!plan?.skills.length && <SkillRoadmap skills={plan.skills} active={goal.status === 'active'} />}
        {levels.length > 0 ? <PlanRoadmap levels={levels} />
          : (demo || plan) && <Text style={typography.muted}>この目標のステップはありません。</Text>}
        {!!breakdown?.abilityNote && <View style={styles.note}>
          <Text style={typography.strong}>現在の能力</Text>
          <Text style={typography.muted}>{breakdown.abilityNote}</Text>
        </View>}
        {!!breakdown?.reviewAction && <View style={styles.note}>
          <Text style={typography.strong}>週ごとの振り返り</Text>
          <Text style={typography.muted}>{breakdown.reviewAction}</Text>
        </View>}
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
  goal: { gap: gap(3), padding: gap(4), backgroundColor: palette.surface,
    borderColor: palette.line, borderWidth: 1, borderRadius: corner.panel },
  goalHeader: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  copy: { flex: 1, gap: gap(1) },
  sheetScroll: { flexGrow: 0 },
  timeline: { gap: gap(5), paddingBottom: gap(2) },
  summary: { gap: gap(3), padding: gap(3), borderWidth: 1, borderColor: palette.line,
    borderRadius: corner.panel, backgroundColor: palette.background },
  note: { gap: gap(1), borderTopWidth: 1, borderTopColor: palette.line, paddingTop: gap(2) },
});
