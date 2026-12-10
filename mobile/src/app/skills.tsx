import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Goal } from '@/data/models';
import { useLifeBank as useStore } from '@/features/life-bank/state';
import { useCoachScroll } from '@/life-bank/coach-timeline';
import { GoalChatPlan } from '@/life-bank/goal-chat-plan';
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
import { readSavedCoachPlan, type CoachPlan } from '@/services/coach';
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

  function openNext(questId?: number) {
    closeDetails();
    router.navigate({ pathname: '/quests', params: { quest: questId === undefined ? '' : String(questId), health: '' } });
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
      {selected && (readSavedCoachPlan(selected.breakdown) && !demo
        ? <CoachGoalDetails key={selected.id} goal={selected} onClose={closeDetails} onNext={openNext} />
        : <GoalDetails key={selected.id} goal={selected} demo={demo} onClose={closeDetails} onNext={openNext} />)}
    </>
  );
}

function CoachGoalDetails({ goal, onClose, onNext }: {
  goal: LifeBankState['goals'][number]; onClose: () => void; onNext: (questId?: number) => void;
}) {
  const load = useCallback((api: LifeBankService) => api.getCoachGoal(goal.id), [goal.id]);
  const progress = useServiceQuery(load);
  const { run, busy, error } = useStore();
  const [draft, setDraft] = useState<CoachPlan>();
  const [saved, setSaved] = useState<CoachPlan>();
  const scroll = useCoachScroll();
  const { ref, viewport, height } = scroll;
  const live = progress.status === 'ready' ? progress.value : null;
  const stored = live?.plan ?? readSavedCoachPlan(goal.breakdown);
  const plan = draft ?? (saved && saved.revision > (stored?.revision ?? 0) ? saved : stored);
  const [offset, setOffset] = useState(0);
  const period = goalPeriodLabel(goal);

  return <BottomSheet title={goal.title} onClose={onClose}>
    <Animated.ScrollView ref={ref} style={styles.sheetScroll} contentContainerStyle={styles.timeline}
      bounces={false} keyboardShouldPersistTaps="handled" onScroll={scroll.onScroll} scrollEventThrottle={16}
      onLayout={({ nativeEvent }) => viewport.set(nativeEvent.layout.height)}
      onContentSizeChange={(_width, h) => height.set(h)}>
      <View style={styles.summary}>
        <Text style={typography.strong}>{status[goal.status]}</Text>
        {!!period && <Text style={typography.body}>{period}</Text>}
        <MissionProgress progress={goal.progress} />
      </View>
      {(goal.status === 'done' || (goal.status === 'active' && goal.progress.done > 0)) &&
        <NextMissionCard preferredGoalId={goal.id} onOpen={onNext} />}
      {progress.status === 'error' && <Action label="進捗を再読み込み" onPress={progress.retry} />}
      {plan && <View onLayout={({ nativeEvent }) => setOffset(nativeEvent.layout.y)}>
        <GoalChatPlan title={goal.title} plan={plan} onChange={setDraft} scroll={scroll} parentOffset={offset}
          quests={live?.quests ?? []} timerQuestId={live?.timerQuestId} disabled={busy || !live}
          readOnly={goal.status !== 'active'} dirty={!!draft} onOpenQuest={onNext} saveFailed={error}
          onSave={() => {
            if (!draft || !live || busy) return;
            void run(api => api.saveCoachGoal(goal.id, draft.revision, draft), approved => {
              setSaved(approved);
              setDraft(undefined);
            });
          }} />
      </View>}
    </Animated.ScrollView>
  </BottomSheet>;
}

function GoalDetails({ goal, demo, onClose, onNext }: {
  goal: LifeBankState['goals'][number]; demo: boolean; onClose: () => void; onNext: (questId?: number) => void;
}) {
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
