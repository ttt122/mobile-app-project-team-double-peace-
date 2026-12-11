import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import type { Quest } from '@/data/models';
import { Field } from '@/features/life-bank/ui';
import {
  attachCoachSteps, coachContextFromPlan, coachHorizonLabels, coachMissions, coachStageStart, mergeCoachRoadmap,
  moveCoachMission, readCoachMission, validateCoachPlan, type CoachHorizon, type CoachMilestone,
  type CoachMission, type CoachPlan, type CoachRequest, type CoachResult,
} from '@/services/coach';
import { isDateKey, localDate } from '@/services/date';

import { askCoach, CoachConnectionFields, useCoachConnection } from './coach-connection';
import { CoachMissionEditor } from './coach-mission-editor';
import { CoachMissionGuide } from './coach-mission';
import { CoachTimeline, type CoachScroll, type RoadmapStatus } from './coach-timeline';
import { Action, Press } from './interactions';
import { Icon } from './icons';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

const messages = {
  question: '次の質問を考えています', roadmap: '計画案を作成しています', steps: '詳細ロードマップを作成しています',
  milestone: '到達点の修正案を作成しています', step: 'ステップの修正案を作成しています', mission: 'ミッションを具体化しています',
};
type Change = { plan: CoachPlan; label: string; draft?: CoachMission };
type Generate = { request: CoachRequest; apply: (result: CoachResult) => void };
type Selection = { horizon?: CoachHorizon; step?: string; mission?: string };

export function GoalChatPlan({ title, plan, onChange, onSave, scroll, quests, timerQuestId, readOnly, disabled, dirty = true,
  externalPending, onClose, onCorrect, saveFailed, parentOffset = 0, onWorking }: {
  title: string; plan: CoachPlan; onChange: (next: CoachPlan) => void; onSave: () => void; scroll: CoachScroll;
  quests?: Quest[]; timerQuestId?: number | null; readOnly?: boolean; disabled?: boolean; dirty?: boolean; onClose?: () => void;
  parentOffset?: number; onWorking?: (working: boolean) => void; externalPending?: boolean; onCorrect?: () => void; saveFailed?: string | null;
}) {
  const connection = useCoachConnection();
  const { reducedMotion } = useLifeBank();
  const [selection, setSelection] = useState<Selection>({});
  const [offset, setOffset] = useState(0);
  const [timelineOffset, setTimelineOffset] = useState(0);
  const [pending, setPending] = useState<CoachRequest['op']>();
  const [retry, setRetry] = useState<Generate>();
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(false);
  const [revision, setRevision] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [revisionDeadline, setRevisionDeadline] = useState(plan.deadline);
  const [revisionMinutes, setRevisionMinutes] = useState(String(plan.dailyMinutes));
  const [change, setChange] = useState<Change>();
  const [draft, setDraft] = useState<CoachMission>();
  const [adding, setAdding] = useState(false);
  const active = useRef<AbortController | null>(null);
  const positions = useRef([0, 0, 0, 0]);
  const goTo = useRef<number | null>(null);
  const wrapper = useRef(0);

  useEffect(() => () => { active.current?.abort(); onWorking?.(false); }, [onWorking]);

  const milestone = plan.milestones.find(item => item.id === selection.horizon);
  const step = milestone?.steps.find(item => item.id === selection.step);
  const mission = step?.missions.find(item => item.id === selection.mission);
  const depth = draft || mission ? 3 : step ? 2 : milestone ? 1 : 0;
  const today = localDate(new Date());
  const questByMission = new Map(quests?.map(quest => [quest.coachMissionId, quest]));
  const context = coachContextFromPlan(title, plan);
  const locked = (id: string) => {
    const row = questByMission.get(id);
    return !!row && (row.status !== 'todo' || row.id === timerQuestId);
  };
  const controlsDisabled = !!(disabled || pending || externalPending || change);
  const editable = !readOnly;
  const canApprove = !!plan.milestones[0].steps.length && !draft && !change;
  const firstOpen = plan.milestones.find(item => !item.optional && (!item.steps.length
    || item.steps.some(step => step.missions.some(item => questByMission.get(item.id)?.status !== 'done'))));
  const statuses = quests ? plan.milestones.map((item): RoadmapStatus => {
    const missions = item.steps.flatMap(step => step.missions);
    const done = missions.filter(mission => questByMission.get(mission.id)?.status === 'done').length;
    if (missions.length && done === missions.length) return '達成済み';
    if (missions.some(mission => {
      const quest = questByMission.get(mission.id);
      return mission.date < today && (quest?.status === 'todo' || quest?.status === 'active');
    })) return '期限超過';
    if (missions.length && missions.every(mission => {
      const status = questByMission.get(mission.id)?.status;
      return status === 'done' || status === 'skipped';
    })) return done ? '途中まで達成' : '予定のミッションなし';
    if (item.id === firstOpen?.id || done > 0) return '取り組み中';
    return '今後の予定';
  }) : undefined;

  function navigate(next: Selection, nextDepth: number) {
    positions.current[depth] = scroll.y.get();
    goTo.current = nextDepth < depth ? positions.current[nextDepth] : wrapper.current;
    setSelection(next);
    setError('');
    setRetry(undefined);
    setRevision(false);
    setChange(undefined);
    Keyboard.dismiss();
  }

  function restorePosition() {
    if (goTo.current === null) return;
    const y = goTo.current;
    goTo.current = null;
    // Let the new view finish layout before restoring the parent scroll position.
    setTimeout(() => scroll.ref.current?.scrollTo({ y, animated: !reducedMotion }), 0);
  }

  async function generate(job: Generate) {
    if (active.current) return;
    setError('');
    setRetry(undefined);
    Keyboard.dismiss();
    if (!connection.token.trim()) {
      setSettings(true);
      setRetry(job);
      setError('MacのAIサーバーに表示された接続コードを入力してください。');
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setPending(job.request.op);
    onWorking?.(true);
    try {
      const value = await askCoach(connection, job.request, controller.signal);
      if (!controller.signal.aborted) job.apply(value);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setRetry(job);
        setError(cause instanceof Error ? cause.message : 'AIの応答を確認できませんでした。');
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(undefined);
        onWorking?.(false);
      }
    }
  }

  function cancel() {
    active.current?.abort();
    active.current = null;
    setPending(undefined);
    onWorking?.(false);
  }

  function loadSteps(item: CoachMilestone, note?: string) {
    if (!editable || (!note && item.steps.length) || item.steps.length >= 5) return;
    const { steps, ...card } = item;
    void generate({ request: { op: 'steps', context, milestone: card, instruction: note, current: steps.length ? steps.map(({ title, description, doneWhen }) => ({ title, description, doneWhen })) : undefined,
      blockedTitles: coachMissions(plan).map(item => item.title),
      starter: item.id === 'week' && !item.steps.length, startDay: coachStageStart(plan, item.id, today), targetDay: item.date },
      apply: result => {
        if (!('steps' in result)) return;
        const proposed = attachCoachSteps(plan, item.id, result.steps, today, !!note);
        const next = validateCoachPlan(proposed, false);
        if (note) setChange({ plan: next, label: '詳細ロードマップの追加案' });
        else onChange(next);
      },
    });
  }

  function openMilestone(item: CoachMilestone) {
    navigate({ horizon: item.id }, 1);
    loadSteps(item);
  }

  function createDraft() {
    if (!step || !milestone) return;
    let number = 1;
    while (step.missions.some(item => item.id === `${step.id}-m${number}`)) number += 1;
    const date = today < plan.start ? plan.start : today > milestone.date ? milestone.date : today;
    setDraft({ id: `${step.id}-m${number}`, date, title: '', objective: '', why: '', instructions: ['', ''],
      doneWhen: '', level: 'beginner', minutes: 5, output: '', prerequisites: '', tools: [], next: '',
      role: 'small', resourceId: '', resourceFocus: '', learningPrompt: '' });
    setAdding(true);
  }

  function replaceMissions(next: CoachMission[]) {
    const milestones = plan.milestones.map(item => item.id === milestone?.id
      ? { ...item, steps: item.steps.map(item => item.id === step?.id ? { ...item, missions: next } : item) } : item);
    return validateCoachPlan({ ...plan, milestones });
  }

  function writeMission(value: CoachMission) {
    if (!step || locked(value.id)) return;
    try {
      const cleaned = { ...value, ...readCoachMission(value, plan.dailyMinutes) };
      const next = adding ? [...step.missions, cleaned] : step.missions.map(item => item.id === value.id ? cleaned : item);
      onChange(replaceMissions(next));
      setSelection(current => ({ ...current, mission: cleaned.id }));
      setDraft(undefined);
      setAdding(false);
      setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'ミッションを確認してください。'); }
  }

  function revise(note = instruction) {
    note = note.trim();
    if (!note || controlsDisabled) return;
    if (mission && step) {
      if (locked(mission.id)) return;
      void generate({ request: { op: 'mission', context, current: mission, step, instruction: note },
        apply: result => {
          if ('role' in result) {
            const proposal = { ...result, id: mission.id, date: mission.date, brokenResource: result.resourceId === mission.resourceId ? mission.brokenResource : false };
            setChange({ plan: replaceMissions(step.missions.map(item => item.id === mission.id ? proposal : item)),
              label: 'ミッションの変更案', draft: proposal });
          }
        },
      });
    } else if (step || milestone) {
      const item = step ?? milestone!;
      void generate({ request: { op: step ? 'step' : 'milestone', context, current: item, instruction: note },
        apply: result => {
          if ('description' in result && !('role' in result)) {
            const milestones = plan.milestones.map(card => card.id !== milestone?.id ? card : step
              ? { ...card, steps: card.steps.map(item => item.id === step.id ? { ...item, ...result } : item) }
              : { ...card, ...result });
            setChange({ plan: validateCoachPlan({ ...plan, milestones }), label: 'ステップ・到達点の変更案' });
          }
        },
      });
    } else {
      const deadline = revisionDeadline.trim();
      const dailyMinutes = Number(revisionMinutes);
      if ((deadline && (!isDateKey(deadline) || deadline < plan.start)) || !Number.isInteger(dailyMinutes) || dailyMinutes < 5 || dailyMinutes > 600) {
        setError('終了日と、1日の時間（5〜600分）を確認してください。');
        return;
      }
      const requestContext = { ...context, deadline, dailyMinutes };
      void generate({ request: { op: 'roadmap', context: requestContext, instruction: note, current: plan.milestones },
        apply: result => {
          if ('milestones' in result) setChange({ plan: mergeCoachRoadmap(plan, requestContext, result), label: 'ロードマップの変更案' });
        },
      });
    }
  }

  const row = mission && questByMission.get(mission.id);
  const canOpenQuest = row && (row.status === 'todo' || row.status === 'active') && row.questDate <= today && !readOnly;

  return <View style={styles.root} onLayout={({ nativeEvent }) => { wrapper.current = nativeEvent.layout.y + parentOffset; setOffset(nativeEvent.layout.y); }}>
    <View key={depth} style={styles.body} onLayout={restorePosition}>
      {!!depth && <Action label={depth === 1 ? '5段階のロードマップに戻る' : depth === 2 ? '到達点の詳細に戻る' : 'ミッション一覧に戻る'}
        kind="text" disabled={!!pending || !!change} onPress={() => {
          setDraft(undefined);
          setAdding(false);
          navigate(depth === 1 ? {} : depth === 2 ? { horizon: selection.horizon }
            : { horizon: selection.horizon, step: selection.step }, depth - 1);
        }} />}
      {draft ? <CoachMissionEditor value={draft} onChange={setDraft} onSave={writeMission} disabled={controlsDisabled} onCancel={() => {
        setDraft(undefined);
        setAdding(false);
        setError('');
      }} /> : mission ? <>
        <Text accessibilityRole="header" style={typography.section}>{mission.title}</Text>
        <Text style={typography.small}>{mission.date.replaceAll('-', '/')} ・ {row?.status === 'done' ? '達成済み'
          : row?.status === 'skipped' ? 'スキップ' : row?.status === 'active' ? '進行中' : mission.date < today ? '期限超過' : '予定'}</Text>
        <CoachMissionGuide key={mission.id} mission={mission} />
        {canOpenQuest && <Action label="今日のミッションで開く" kind="primary" onPress={() => {
          onClose?.();
          router.navigate({ pathname: '/quests', params: { quest: row.id } });
        }} />}
        {editable && !locked(mission.id) && <Action label="ミッションを編集" disabled={controlsDisabled}
          onPress={() => { setAdding(false); setDraft(mission); setRevision(false); }} />}
        {editable && !locked(mission.id) && step && step.missions.length > 1 &&
          <Action label="このミッションを計画案から外す" kind="text" disabled={controlsDisabled} onPress={() => {
            onChange(replaceMissions(step.missions.filter(item => item.id !== mission.id)));
            navigate({ horizon: selection.horizon, step: selection.step }, 2);
          }} />}
      </> : step ? <>
        <Text accessibilityRole="header" style={typography.section}>{step.title}</Text>
        <Text style={typography.body}>{step.description}</Text>
        <Text style={typography.small}>このステップの完了条件　{step.doneWhen}</Text>
        {step.missions.map((item, index) => <View key={item.id} style={styles.card}>
          <CoachRow title={item.title} description={`${item.date.slice(5).replace('-', '/')} ・ ${item.minutes}分`}
            onPress={() => navigate({ ...selection, mission: item.id }, 3)} disabled={controlsDisabled} />
          {editable && step.missions.length > 1 && <View style={styles.row}>
            {index > 0 && <Action label="順序を上へ" kind="text" disabled={controlsDisabled}
              onPress={() => onChange(replaceMissions(moveCoachMission(step.missions, index, -1)))} />}
            {index < step.missions.length - 1 && <Action label="順序を下へ" kind="text" disabled={controlsDisabled}
              onPress={() => onChange(replaceMissions(moveCoachMission(step.missions, index, 1)))} />}
          </View>}
        </View>)}
        {editable && step.missions.length < 8 && <Action label="ミッションを追加" onPress={createDraft} disabled={controlsDisabled} />}
      </> : milestone ? <>
        <Text style={typography.small}>{coachHorizonLabels[milestone.id]} ・ {milestone.date.replaceAll('-', '/')}まで</Text>
        <Text accessibilityRole="header" style={typography.section}>{milestone.title}</Text>
        <Text style={typography.body}>{milestone.description}</Text>
        <Text style={typography.small}>到達したと分かること　{milestone.doneWhen}</Text>
        {milestone.steps.map((item, index) => <View key={item.id} style={styles.card}>
          <Text style={typography.small}>ステップ {index + 1}</Text>
          <CoachRow title={item.title} description={item.description} disabled={controlsDisabled}
            onPress={() => navigate({ horizon: milestone.id, step: item.id }, 2)} />
        </View>)}
        {!milestone.steps.length && editable && !pending &&
          <Action label="詳細ロードマップを作る" disabled={controlsDisabled} onPress={() => loadSteps(milestone)} />}
      </> : <>
        <Text accessibilityRole="header" style={typography.section}>ゴールまでのロードマップ</Text>
        <Text style={typography.body}>{plan.summary}</Text>
        <Text style={typography.strong}>最終ゴール　{plan.success}</Text>
        {plan.assumptions.map(item => <Text key={item} style={typography.small}>計画上の仮定　{item}</Text>)}
        <View onLayout={({ nativeEvent }) => setTimelineOffset(nativeEvent.layout.y)}>
          <CoachTimeline milestones={plan.milestones} scroll={scroll} offset={parentOffset + offset + timelineOffset}
            statuses={statuses} onOpen={item => { if (!controlsDisabled) openMilestone(item); }} />
        </View>
        <Text style={typography.small}>振り返り　{plan.review}</Text>
        {!!onCorrect && <Action label="インタビューの回答を修正" kind="text" disabled={controlsDisabled} onPress={onCorrect} />}
      </>}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {!!saveFailed && <Text style={styles.error} accessibilityRole="alert">{saveFailed}</Text>}
      {!!pending && <View style={styles.card}>
        <Text accessibilityLiveRegion="polite" style={typography.body}>{messages[pending]}…</Text>
        <Action label="AIの生成を中止" kind="text" onPress={cancel} />
      </View>}
      {!!retry && !pending && <View style={styles.row}>
        <Action label="再試行する" onPress={() => { void generate(retry); }} />
        <Action label="AI接続を設定" kind="text" onPress={() => setSettings(value => !value)} />
      </View>}
      {settings && !externalPending && <CoachConnectionFields disabled={!!pending} onConnect={retry ? () => { void generate(retry); } : undefined} />}
      {editable && !draft && !change && (!mission || !locked(mission.id)) &&
        <Action label={revision ? '修正依頼を閉じる' : 'AIに修正を頼む'} kind="text" disabled={controlsDisabled}
          onPress={() => { setRevision(value => !value); setInstruction(''); setRevisionDeadline(plan.deadline); setRevisionMinutes(String(plan.dailyMinutes)); }} />}
      {revision && !change && !draft && <View style={styles.card}>
        {!depth && <>
          <Field label="終了日（YYYY-MM-DD、未定は空欄）" value={revisionDeadline} onChangeText={setRevisionDeadline}
            maxLength={10} editable={!controlsDisabled} />
          <Field label="1日に使える時間（分）" value={revisionMinutes} onChangeText={setRevisionMinutes}
            maxLength={3} inputMode="numeric" editable={!controlsDisabled} />
          <Text style={typography.small}>詳細を作成済みの段階とミッションは保持します。期間や時間を縮めるときは、先に予定を調整してください。</Text>
        </>}
        <Field label="どう変えたいですか？" value={instruction} onChangeText={setInstruction} maxLength={240}
          multiline placeholder="例：無料で使える教材を増やして" editable={!controlsDisabled} />
        {!!mission && <View style={styles.row}>
          {['もっとやさしく', '短い作業にする', '実践の練習を増やす', '学習プロンプトを改善'].map(note =>
            <Action key={note} label={note} kind="text" onPress={() => revise(note)} disabled={controlsDisabled} />)}
        </View>}
        {milestone && !step && milestone.steps.length > 0 && milestone.steps.length < 5 &&
          <Action label="詳細ステップの追加案を作る" onPress={() => loadSteps(milestone, instruction.trim())}
            disabled={controlsDisabled || !instruction.trim()} />}
        <Action label="変更案を作る" onPress={() => revise()} disabled={controlsDisabled || !instruction.trim()} />
      </View>}
      {change && <View style={styles.card}>
        <Text style={typography.section}>{change.label}</Text>
        {change.draft ? <CoachMissionGuide mission={change.draft} /> : <>
          {!depth && <Text style={typography.body}>{change.plan.summary}</Text>}
          {change.plan.milestones.filter(item => !selection.horizon || item.id === selection.horizon).map(item =>
            <View key={item.id} style={styles.card}>
              <Text style={typography.strong}>{item.title} ・ {item.date}</Text>
              <Text style={typography.small}>{item.description}</Text>
              {item.steps.filter(step => step.id === selection.step
                || (!!selection.horizon && !milestone?.steps.some(old => old.id === step.id))).map(step =>
                <Text key={step.id} style={typography.body}>{step.title}　{step.description}</Text>)}
            </View>)}
        </>}
        <Action label="この変更案を反映" kind="primary" onPress={() => {
          onChange(change.plan);
          setChange(undefined);
          setRevision(false);
        }} />
        <Action label="前の案を使う" kind="text" onPress={() => setChange(undefined)} />
      </View>}
      {editable && dirty && !draft && <Action label={quests ? '変更を承認して保存' : 'この計画を承認して保存'} kind="primary"
        onPress={onSave} disabled={controlsDisabled || !canApprove} />}
    </View>
  </View>;
}

function CoachRow({ title, description, disabled, onPress }: {
  title: string; description: string; disabled?: boolean; onPress: () => void;
}) {
  return <Press onPress={onPress} disabled={disabled} style={styles.link}>
    <View style={styles.fill}>
      <Text style={typography.strong}>{title}</Text>
      <Text style={typography.small}>{description}</Text>
    </View>
    <Icon name="chevron" color={palette.goldInk} size={14} />
  </Press>;
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  body: { gap: gap(3) },
  card: { gap: gap(2), padding: gap(3), borderWidth: 1, borderColor: palette.line,
    borderRadius: corner.panel, backgroundColor: palette.surface },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: gap(1) },
  link: { flexDirection: 'row', minHeight: 44, alignItems: 'center', justifyContent: 'space-between', gap: gap(2) },
  fill: { flex: 1, gap: gap(1) },
  error: { ...typography.body, color: palette.danger },
});
