import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useLifeBank as useService } from '@/features/life-bank/state';
import type { FirstStep, LifeBankState } from '@/services/life-bank';
import { nextAction } from '@/services/plans';
import { Icon } from './icons';
import { Action } from './interactions';
import { formatYen } from './overview';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

type Recommendation = Extract<FirstStep, { kind: 'mission' }>['mission'];

export function NextMissionCard({ preferredGoalId, onOpen }: {
  preferredGoalId?: number;
  onOpen: (questId?: number) => void;
}) {
  const { demo, overview } = useLifeBank();
  const { read, state, busy } = useService();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ state: LifeBankState; goalId?: number; attempt: number;
    step: FirstStep | null; failed: boolean }>();

  // This card is also used in the global timer sheet, outside the tab navigator.
  useEffect(() => {
    if (demo || busy || !state) return;
    let current = true;
    void read(api => api.getFirstStep(preferredGoalId)).then(
      step => { if (current) setResult({ state, goalId: preferredGoalId, attempt, step, failed: false }); },
      () => { if (current) setResult({ state, goalId: preferredGoalId, attempt, step: null, failed: true }); },
    );
    return () => { current = false; };
  }, [attempt, busy, demo, preferredGoalId, read, state]);

  const loaded = !busy && result !== undefined && result.state === state && result.goalId === preferredGoalId && result.attempt === attempt;
  let mission: Recommendation | undefined;
  if (demo && overview) {
    const goal = (id: number | null) => overview.goals.find(item => item.id === id);
    const choice = nextAction(overview.quests.filter(quest => quest.goalId === null ||
      goal(quest.goalId)?.status === 'active'), 'normal', preferredGoalId);
    if (choice) mission = { ...choice, goal: goal(choice.goalId) ?? null,
      category: goal(choice.goalId)?.category ?? 'その他' };
  } else if (loaded && result.step?.kind === 'mission') {
    mission = result.step.mission;
  }

  return <View style={styles.card}>
    <View style={styles.heading}>
      <Icon name="quests" color={palette.goldInk} size={20} />
      <Text style={styles.label}>次に取り組むミッション</Text>
    </View>
    {!demo && !loaded ? <Text style={typography.muted}>次のミッションを確認しています…</Text>
      : !demo && result?.failed ? <>
        <Text style={typography.muted}>次のミッションを取得できませんでした。</Text>
        <Action label="再読み込み" onPress={() => setAttempt(value => value + 1)} />
      </> : mission ? <>
        {!!mission.goal && <Text style={typography.small}>{mission.goal.title}</Text>}
        <Text style={typography.section}>{mission.title}</Text>
        <Text style={typography.body}>{mission.completionType === 'distance' ? '距離ミッション' : `目安 ${mission.minutes}分`} ・ +{formatYen(mission.reward)}</Text>
        <Action label="次のミッションへ" kind="primary" icon="arrow" onPress={() => onOpen(mission.id)} />
      </> : <>
        <Text style={typography.strong}>今すぐ取り組めるミッションはありません。</Text>
        <Text style={typography.muted}>おつかれさま！ミッション一覧から次の一歩を選べます。</Text>
        <Action label="ミッション一覧へ" icon="arrow" onPress={() => onOpen()} />
      </>}
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: gap(4), gap: gap(2), borderRadius: corner.panel, borderWidth: 1,
    borderColor: palette.goldLine, backgroundColor: palette.goldSoft },
  heading: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  label: { ...typography.strong, color: palette.goldInk, flex: 1 },
});
