import { useRef, useState } from 'react';

import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Quest } from '@/data/models';
import { coachMissions, readSavedCoachPlan } from '@/services/coach';
import { CoachMissionGuide } from './coach-mission';
import { Icon } from './icons';
import { Action, BottomSheet, Press, Pulse, SuccessMark, SwipeConfirm } from './interactions';
import { amountNumber, formatYen, yenUnit } from './overview';
import { MissionTimerPanel, TimerProgressText, useMissionTimer } from './mission-timer';
import { NextMissionCard } from './next-mission';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

const statusLabels: Record<Quest['status'], string> = {
  todo: '未着手', active: '進行中', done: '達成済み', skipped: 'スキップ',
};

export function QuestList({ quests, onSelect, embedded = false, featuredId }: {
  quests: Quest[]; onSelect: (quest: Quest) => void; embedded?: boolean; featuredId?: number;
}) {
  const timer = useMissionTimer();
  const activeId = timer.activeMission?.completionType === 'instant' && timer.snapshot?.questId !== timer.originId
    ? timer.snapshot?.questId : timer.originId ?? timer.snapshot?.questId;
  return (
    <View style={embedded ? undefined : styles.list}>
      {quests.map((quest, index) => {
        const done = quest.status === 'done';
        const featured = quest.id === featuredId;
        const progress = !done && quest.completionType === 'duration' && quest.id === activeId
          ? timer.snapshot : null;
        return (
          <Press key={quest.id} style={[styles.row, featured && styles.featuredRow, (embedded || index > 0) && styles.divider]} onPress={() => onSelect(quest)}
            accessibilityLabel={`${featured ? 'はじめの一歩、' : ''}${quest.title}、${quest.minutes}分、${formatYen(quest.reward)}、${progress
              ? `${progress.status === 'paused' ? '一時停止中' : progress.canComplete ? '達成できます' : '進行中'}、経過${progress.elapsedSeconds}秒、残り${progress.remainingSeconds}秒`
              : statusLabels[quest.status]}`}>
            <View style={[styles.questIcon, done && styles.questDone, featured && styles.featuredIcon]}>
              <Icon name={done ? 'check' : quest.completionType === 'duration' ? 'clock'
                : quest.completionType === 'distance' ? 'run' : 'quests'}
                color={done ? palette.success : palette.goldInk} size={20} />
            </View>
            <View style={styles.copy}>
              {featured && <View style={styles.featuredLabel}>
                <Icon name="star" size={13} color={palette.goldInk} />
                <Text style={styles.featuredText}>はじめの一歩</Text>
              </View>}
              <Text style={styles.questTitle}>{quest.title}</Text>
              {progress ? <TimerProgressText timer={progress} /> :
                <Text style={typography.small}>{quest.completionType === 'distance' ? `距離 ${quest.targetKm} km`
                  : quest.completionType === 'duration' ? `${quest.minutes}分タイマー` : `目安 ${quest.minutes}分`}
                  {quest.skill ? ` ・ ${quest.skill}` : ''}{quest.status === 'active' ? ' ・ 進行中' : ''}</Text>}
            </View>
            <Text style={[typography.number, styles.reward]}>+{amountNumber.format(quest.reward)}<Text style={styles.unit}>{yenUnit}</Text></Text>
            <Icon name="chevron" size={14} color={palette.goldInk} />
          </Press>
        );
      })}
    </View>
  );
}

export function QuestDetails({ quest, onClose, onAwarded, onHealth, onNext }: {
  quest: Quest; onClose: () => void; onAwarded: (amount: number) => void;
  onHealth: () => void; onNext: (questId?: number) => void;
}) {
  const { demo, complete, overview } = useLifeBank();
  const goal = quest.coachMissionId && overview?.goals.find(item => item.id === quest.goalId);
  const plan = goal && readSavedCoachPlan(goal.breakdown);
  const guide = plan && coachMissions(plan).find(item => item.id === quest.coachMissionId);
  const { run, busy, error } = useLifeBankProvider();
  const timer = useMissionTimer();
  const [guideOpen, setGuideOpen] = useState(false);
  const [confirmed, setConfirmed] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmationInFlight = useRef(false);
  const open = quest.status === 'todo' || quest.status === 'active';
  const instant = quest.completionType === 'instant';
  const distance = quest.completionType === 'distance';
  const duration = quest.completionType === 'duration' && !demo;
  const canTryTwoMinutes = !demo && instant && quest.kind !== 'start2' && quest.minutes > 2;
  const timingThisMission = duration && timer.snapshot &&
    (timer.snapshot.questId === quest.id || timer.originId === quest.id);

  async function confirm() {
    if ((!instant && !demo) || busy || confirmationInFlight.current) return;
    confirmationInFlight.current = true;
    setConfirming(true);
    try {
      await complete(quest.id, amount => {
        setConfirmed(amount);
        onAwarded(amount);
      });
    } finally {
      confirmationInFlight.current = false;
      setConfirming(false);
    }
  }

  return (
    <BottomSheet title={quest.title} onClose={onClose}>
      <ScrollView bounces={false} style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
        <View style={styles.sheetMeta}>
          <Icon name="clock" size={17} color={palette.goldInk} />
          <Text style={typography.small}>{quest.completionType === 'distance' ? `${quest.targetKm} km` : `${quest.minutes}分`}{quest.skill ? ` ・ ${quest.skill}` : ''}{quest.status === 'active' ? ' ・ 進行中' : ''}</Text>
        </View>
        {!!quest.detail && <Text style={typography.body}>{quest.detail}</Text>}
        {guide && <View style={styles.guide}>
          <Action label={guideOpen ? '作業手順と教材を閉じる' : '作業手順と教材を見る'}
            onPress={() => setGuideOpen(open => !open)} />
          {guideOpen && <CoachMissionGuide mission={guide} />}
        </View>}
        {!duration && <View style={styles.rewardPanel}>
          <Text style={typography.small}>{confirmed !== null || quest.status === 'done' ? '獲得額' : '達成報酬'}</Text>
          <Text style={[typography.number, styles.sheetReward]}>{amountNumber.format(quest.reward)}<Text style={styles.unit}>{yenUnit}</Text></Text>
        </View>}
        {!demo && error && <Text accessibilityRole="alert" style={[typography.body, styles.error]}>{error}</Text>}
        {confirmed !== null ? (
          <View accessibilityLiveRegion="polite" style={styles.completed}>
            <SuccessMark />
            <View style={styles.copy}>
              <Text style={typography.strong}>ミッション達成</Text>
              <Text style={typography.small}>{demo ? 'サンプル通帳' : '通帳'}に{formatYen(confirmed)}を記録しました。</Text>
            </View>
          </View>
        ) : open ? (
          <>
            {confirming && busy ? (
              <View style={styles.completed} accessibilityLiveRegion="polite">
                <Pulse style={styles.loadingMark} />
                <Text style={typography.muted}>達成を記録しています…</Text>
              </View>
            ) : demo || instant ? <SwipeConfirm onConfirm={confirm} disabled={busy} /> : distance ? (
              <Action label="走行距離を入力する" kind="primary" disabled={busy} onPress={onHealth} />
            ) : (
              <MissionTimerPanel mission={quest} onAwarded={amount => { setConfirmed(amount); onAwarded(amount); }} />
            )}
            {!demo && (
              <View style={styles.actions}>
                {canTryTwoMinutes && <Action label="まず2分だけ（30円）" disabled={busy || timer.pending}
                  onPress={() => { onClose(); timer.start(quest, true); }} />}
                {instant && quest.status === 'todo' && <Action label="開始する" kind="secondary" disabled={busy}
                  onPress={() => { void run(api => api.startQuest(quest.id)); }} />}
                {!timingThisMission && <Action label="今日はスキップ" kind="text" disabled={busy}
                  onPress={() => { void run(api => api.skipQuest(quest.id), onClose); }} />
                }
              </View>
            )}
          </>
        ) : <Text style={typography.muted}>{statusLabels[quest.status]}</Text>}
        {quest.status === 'done' && <NextMissionCard preferredGoalId={quest.goalId ?? undefined} onOpen={onNext} />}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  guide: { gap: gap(2) },
  list: { backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1, borderRadius: corner.panel, overflow: 'hidden' },
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', padding: gap(3), gap: gap(3), borderRadius: 0 },
  featuredRow: { backgroundColor: palette.goldSoft },
  divider: { borderTopWidth: 1, borderColor: palette.line },
  questIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.goldSoft },
  questDone: { backgroundColor: palette.successSoft },
  featuredIcon: { backgroundColor: palette.surface },
  featuredLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  featuredText: { ...typography.small, color: palette.goldInk, fontWeight: '700' },
  questTitle: { ...typography.strong, fontSize: 15, lineHeight: 21 },
  copy: { flex: 1, gap: 3 },
  reward: { color: palette.goldInk, fontWeight: '700', fontSize: 14, flexShrink: 1, textAlign: 'right' },
  unit: { ...typography.small, fontWeight: '600' },
  sheetScroll: { flexGrow: 0 },
  sheetContent: { paddingBottom: gap(1), gap: gap(3) },
  sheetMeta: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  rewardPanel: { backgroundColor: palette.goldSoft, borderRadius: corner.control, padding: gap(4), gap: 2 },
  sheetReward: { fontSize: 30, fontWeight: '700' },
  error: { color: palette.danger },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: gap(2) },
  loadingMark: { width: 34, height: 34 },
  completed: { flexDirection: 'row', alignItems: 'center', gap: gap(3), marginTop: gap(2) },
});
