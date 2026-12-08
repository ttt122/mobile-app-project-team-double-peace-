import type { PropsWithChildren } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Breakdown } from '@/data/models';
import { Icon } from '@/life-bank/icons';
import { ProgressFill, Reveal } from '@/life-bank/motion';
import { corner, gap, palette, typography } from '@/life-bank/theme';
import type { GoalProgress } from '@/services/life-bank';
import type { SkillProgress, SkillStatus } from '@/services/skills';

const skillStatus: Record<SkillStatus, string> = {
  mastered: '習得済み',
  'in-progress': '進行中',
  next: '未着手',
  locked: '前提スキルあり',
};

export function MissionProgress({ progress }: { progress: GoalProgress }) {
  const { done, percent, total } = progress;
  if (!total) return <Text style={typography.small}>ミッションはまだありません</Text>;

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="ミッションの進捗"
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${total}件中${done}件を達成`}
      style={styles.progress}>
      <View style={styles.progressLabels}>
        <Text style={[typography.small, styles.progressCount]}>{total}件中{done}件を達成</Text>
        <Text style={[typography.strong, typography.number]}>{percent}%</Text>
      </View>
      <View style={styles.track}>
        <ProgressFill percent={percent} style={[styles.fill, done === total && styles.fillComplete]} />
      </View>
    </View>
  );
}

function RoadmapStep({ last, complete = false, current = false, children }: PropsWithChildren<{
  last: boolean; complete?: boolean; current?: boolean;
}>) {
  return (
    <View style={styles.step}>
      <View style={styles.rail} accessible={false}>
        <View style={[styles.marker, complete && styles.markerComplete, current && styles.markerCurrent]}>
          {complete ? <Icon name="check" size={13} color={palette.success} />
            : <View style={[styles.dot, current && styles.dotCurrent]} />}
        </View>
        {!last && <View style={[styles.connector, complete && styles.connectorComplete]} />}
      </View>
      <View style={[styles.stepContent, current && styles.stepCurrent]}>{children}</View>
    </View>
  );
}

export function SkillRoadmap({ skills, active }: { skills: SkillProgress[]; active: boolean }) {
  const currentSkill = active
    ? skills.find(skill => skill.status === 'in-progress')
      ?? skills.find(skill => skill.status === 'next' && skill.total > 0)
      ?? skills.find(skill => skill.status === 'next')
    : undefined;

  return (
    <Reveal style={styles.section}>
      <Text accessibilityRole="header" style={typography.section}>スキルロードマップ</Text>
      <View>
        {skills.map((skill, index) => {
          const current = skill === currentSkill;
          const complete = skill.status === 'mastered';
          return (
            <RoadmapStep key={skill.name} last={index === skills.length - 1} complete={complete} current={current}>
              <Text style={[typography.small, complete && styles.statusComplete, current && styles.statusCurrent]}>
                {current ? (skill.status === 'in-progress' ? '取り組み中' : '次に取り組む') : skillStatus[skill.status]}
              </Text>
              <Text style={typography.strong}>{skill.name}</Text>
              <Text style={typography.small}>
                {skill.total > 0 ? `${skill.total}件中${skill.done}件を達成` : 'ミッションはまだありません'}
              </Text>
              {!!skill.requires && <Text style={typography.small}>前提スキル　{skill.requires}</Text>}
            </RoadmapStep>
          );
        })}
      </View>
    </Reveal>
  );
}

export function PlanRoadmap({ levels }: { levels: Pick<Breakdown['levels'][number], 'label' | 'text'>[] }) {
  const steps = [...levels].reverse();
  return (
    <Reveal style={styles.section}>
      <Text accessibilityRole="header" style={typography.section}>目標までの道のり</Text>
      <View>
        {steps.map((step, index) => (
          <RoadmapStep key={index} last={index === steps.length - 1}>
            <Text style={typography.strong}>{step.label}</Text>
            <Text style={typography.muted}>{step.text}</Text>
          </RoadmapStep>
        ))}
      </View>
    </Reveal>
  );
}

const styles = StyleSheet.create({
  progress: { gap: gap(1) },
  progressLabels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap(2) },
  progressCount: { flexShrink: 1 },
  track: { backgroundColor: palette.platinum, borderRadius: gap(1), height: gap(1) + 2, overflow: 'hidden' },
  fill: { backgroundColor: palette.gold, borderRadius: gap(1), height: '100%' },
  fillComplete: { backgroundColor: palette.success },
  section: { gap: gap(3) },
  step: { flexDirection: 'row', gap: gap(2) },
  rail: { width: gap(6), alignItems: 'center' },
  marker: { width: gap(6), height: gap(6), borderRadius: gap(3), borderWidth: 1, borderColor: palette.line,
    justifyContent: 'center', alignItems: 'center', backgroundColor: palette.surface },
  markerComplete: { backgroundColor: palette.successSoft, borderColor: palette.successSoft },
  markerCurrent: { backgroundColor: palette.goldSoft, borderColor: palette.gold },
  dot: { width: gap(1) + 2, height: gap(1) + 2, borderRadius: gap(1), backgroundColor: palette.goldLine },
  dotCurrent: { backgroundColor: palette.goldInk },
  connector: { flex: 1, width: 2, backgroundColor: palette.line },
  connectorComplete: { backgroundColor: palette.successSoft },
  stepContent: { flex: 1, gap: gap(1), marginBottom: gap(2), paddingVertical: gap(2), paddingHorizontal: gap(3),
    borderWidth: 1, borderColor: palette.line, borderRadius: corner.control },
  stepCurrent: { backgroundColor: palette.goldSoft, borderColor: palette.goldLine },
  statusComplete: { color: palette.success, fontWeight: '700' },
  statusCurrent: { color: palette.goldInk, fontWeight: '700' },
});
