import catalog from '../constants/coach-resources.json' with { type: 'json' };
import { deriveCompletionType } from '../data/completion.ts';
import { isDateKey } from './date.ts';
import { aiQuestRoles, aiQuestSlots, type AiQuestRole } from './local-ai.ts';

export const coachQuestionLimit = 5;
export const coachTopics = ['outcome', 'experience', 'method', 'tools', 'time', 'budget', 'constraints', 'language'] as const;
export type CoachTopic = typeof coachTopics[number];
export const coachHorizons = ['week', 'month', 'short', 'middle', 'long'] as const;
export type CoachHorizon = typeof coachHorizons[number];
export const coachHorizonLabels: Record<CoachHorizon, string> = {
  week: '週間目標', month: '月間目標', short: '短期目標', middle: '中期目標', long: '長期目標',
};
export const coachResources = catalog;

export type CoachQuestion = { topic: CoachTopic; question: string; choices: string[] };
export type CoachAnswer = { topic: CoachTopic; question: string; answer: string };
export type CoachContext = {
  title: string; start: string; deadline: string; dailyMinutes: number; answers: CoachAnswer[]; abilityNote?: string;
};
export type CoachCard = { title: string; description: string; doneWhen: string };
export type ProposedMilestone = CoachCard & { day: number; optional: boolean };
export type ProposedRoadmap = {
  summary: string; assumptions: string[]; success: string; review: string; milestones: ProposedMilestone[];
};
export type MissionContent = {
  title: string; objective: string; why: string; instructions: string[]; output: string; doneWhen: string;
  level: 'beginner' | 'intermediate' | 'advanced'; prerequisites: string; tools: string[]; next: string; tips?: string;
  role: AiQuestRole; minutes: number; resourceId: string; resourceFocus: string; learningPrompt: string;
};
export type CoachMission = MissionContent & { id: string; date: string; brokenResource?: boolean };
export type ProposedStep = CoachCard & { missions: MissionContent[] };
export type CoachStep = CoachCard & { id: string; missions: CoachMission[] };
export type CoachMilestone = CoachCard & { id: CoachHorizon; date: string; optional: boolean; steps: CoachStep[] };
export type CoachPlan = {
  version: 1; revision: number; start: string; deadline: string; dailyMinutes: number;
  summary: string; assumptions: string[]; success: string; review: string; milestones: CoachMilestone[]; answers: CoachAnswer[]; abilityNote?: string;
};

export type CoachRequest =
  | { op: 'question'; context: CoachContext }
  | { op: 'roadmap'; context: CoachContext; instruction?: string; current?: CoachCard[] }
  | { op: 'steps'; context: CoachContext; milestone: CoachCard; blockedTitles: string[]; startDay?: string; targetDay?: string; starter?: boolean; instruction?: string; current?: CoachCard[] }
  | { op: 'milestone' | 'step'; context: CoachContext; current: CoachCard; instruction: string }
  | { op: 'mission'; context: CoachContext; current: MissionContent; step: CoachCard; instruction: string };
export type CoachResult = CoachQuestion | { ready: true } | ProposedRoadmap | { steps: ProposedStep[] } | CoachCard | MissionContent;

export class CoachValidationError extends Error {}
const dayMs = 86_400_000;
const genericTitle = /^(プログラミングを学ぶ|英語を勉強する|英語学習|筋トレする|運動する|データベースを調べる|YouTubeを見る|バックエンドを練習する|ウェブサイトを作る|learn programming|study english|study databases|watch youtube)[。.!！]?$/iu;
const idPattern = /^[a-z0-9-]{1,64}$/;

function fail(message: string): never { throw new CoachValidationError(message); }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('AIの返答を読み取れません。');
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, label: string, optional = false): string {
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.trim().length > max) fail(`${label}を確認してください。`);
  return value.trim();
}
function list(value: unknown, min: number, max: number, label: string): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${label}の件数を確認してください。`);
  return value;
}
function texts(value: unknown, min: number, max: number, length: number, label: string) {
  const items = list(value, min, max, label).map(item => text(item, length, label));
  if (new Set(items.map(normalize)).size !== items.length) fail(`${label}に重複があります。`);
  return items;
}
function integer(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) fail(`${label}は${min}〜${max}で入力してください。`);
  return value;
}
function dateKey(value: unknown, optional = false) {
  const valueText = text(value, 10, '日付', optional);
  if (valueText && !isDateKey(valueText)) fail('有効な日付を指定してください。');
  return valueText;
}
function addDays(key: string, count: number) {
  return new Date(Date.parse(key) + dayMs * count).toISOString().slice(0, 10);
}
function normalize(value: string) {
  return value.normalize('NFKC').replace(/[\p{P}\p{Z}\s]/gu, '').toLowerCase();
}
function topic(value: unknown): CoachTopic {
  if (!coachTopics.includes(value as CoachTopic)) fail('質問の種類が不正です。');
  return value as CoachTopic;
}
export function coachQuestionTopics(answers: readonly CoachAnswer[]) {
  const known = new Set(answers.map(answer => answer.topic));
  return coachTopics.filter(item => !known.has(item));
}
export function updateCoachAnswer(answers: CoachAnswer[], question: CoachQuestion, answer: string) {
  const next = { topic: question.topic, question: question.question, answer: text(answer, 240, '回答', true) };
  const existing = answers.findIndex(item => item.topic === question.topic);
  return existing < 0 ? [...answers, next].slice(0, coachQuestionLimit)
    : answers.map((item, index) => index === existing ? next : item);
}
export function parseCoachContext(value: unknown): CoachContext {
  const ctx = object(value);
  const start = dateKey(ctx.start);
  const deadline = dateKey(ctx.deadline, true);
  if (deadline && deadline < start) fail('終了日は開始日以降にしてください。');
  const answers = list(ctx.answers, 0, coachQuestionLimit, '回答').map(item => {
    const row = object(item);
    return { topic: topic(row.topic), question: text(row.question, 160, '質問'), answer: text(row.answer, 240, '回答', true) };
  });
  if (new Set(answers.map(item => item.topic)).size !== answers.length) fail('同じ項目の回答が重複しています。');
  return { title: text(ctx.title, 80, '目標名'), start, deadline,
    dailyMinutes: integer(ctx.dailyMinutes, 5, 600, '1日の時間'), answers,
    abilityNote: ctx.abilityNote === undefined ? undefined : text(ctx.abilityNote, 200, 'プロフィールメモ', true) };
}
export function coachMaxDays(ctx: Pick<CoachContext, 'start' | 'deadline'>) {
  return ctx.deadline ? Math.max(1, Math.min(3650, (Date.parse(ctx.deadline) - Date.parse(ctx.start)) / dayMs + 1)) : 365;
}
function readCard(value: unknown): CoachCard {
  const row = object(value);
  return { title: text(row.title, 80, '見出し'), description: text(row.description, 200, '内容'),
    doneWhen: text(row.doneWhen, 160, '達成条件') };
}
export function readCoachMission(value: unknown, dailyMinutes: number): MissionContent {
  const row = object(value);
  const role = row.role as AiQuestRole;
  if (!aiQuestRoles.includes(role)) fail('ミッションの種類を選んでください。');
  const slot = aiQuestSlots[role];
  const title = text(row.title, 80, 'ミッション名');
  const objective = text(row.objective, 160, '目的');
  const instructions = texts(row.instructions, 2, 6, 160, '具体的な手順');
  const doneWhen = text(row.doneWhen, 160, '完了条件');
  const output = text(row.output, 160, '成果物');
  const minutes = integer(row.minutes, 2, Math.min(180, dailyMinutes), '所要時間');
  if (genericTitle.test(title) || normalize(title) === normalize(doneWhen)
      || instructions.some(item => genericTitle.test(item) || normalize(item).length < 5)) fail('ミッションの作業と完了条件を具体的にしてください。');
  if (deriveCompletionType(slot.kind, title, objective) !== slot.completionType
      || (role === 'focus' && (minutes !== slot.minutes || !/30分間/.test(title)))) {
    fail('集中ミッションは「30分間」と書き、所要時間を30分にしてください。他の種類はタイトルに「5分」などの数値と時間単位を書かず、手順欄に時間を書いてください。');
  }
  const level = row.level as MissionContent['level'];
  if (!['beginner', 'intermediate', 'advanced'].includes(level)) fail('難易度が不正です。');
  const id = text(row.resourceId, 40, '教材ID', true);
  const resourceId = coachResources.some(resource => resource.id === id) ? id : '';
  const focus = text(row.resourceFocus, 120, '教材の使い方', true);
  return {
    title, objective, role, minutes, level, instructions, doneWhen, output, resourceId,
    why: text(row.why, 160, '取り組む理由'), prerequisites: text(row.prerequisites, 160, '前提', true),
    tools: texts(row.tools, 0, 4, 45, '道具'), next: text(row.next, 160, '次の行動'),
    tips: row.tips === undefined ? '' : text(row.tips, 160, 'ヒント', true),
    resourceFocus: /https?:\/\//i.test(focus) ? '' : focus,
    learningPrompt: text(row.learningPrompt ?? '', 600, 'AI学習プロンプト', true),
  };
}

export function validateCoachResponse(req: CoachRequest, value: unknown): CoachResult {
  const row = object(value);
  switch (req.op) {
    case 'question': {
      if (row.ready === true || req.context.answers.length >= coachQuestionLimit) return { ready: true };
      const category = topic(row.topic);
      const question = text(row.question, 160, '質問');
      if (!coachQuestionTopics(req.context.answers).includes(category)
        || req.context.answers.some(item => normalize(item.question) === normalize(question))) fail('回答済みの質問は繰り返せません。');
      return { topic: category, question, choices: texts(row.choices, 2, 4, 48, '回答候補') };
    }
    case 'roadmap': {
      const milestones = list(row.milestones, 5, 5, 'ロードマップ').map(item => {
        const milestone = object(item);
        if (typeof milestone.optional !== 'boolean') fail('計画の必須・任意を確認してください。');
        return { ...readCard(item), day: integer(milestone.day, 1, 3650, '到達日'), optional: milestone.optional };
      });
      if (milestones.some((item, index) => index > 0 && item.day < milestones[index - 1].day)
          || new Set(milestones.map(item => normalize(item.title))).size !== 5 || milestones[0].optional) {
        fail('5段階の到達点を重複なく時系列に並べてください。');
      }
      const cap = coachMaxDays(req.context);
      const last = milestones.at(-1)!.day;
      if (last > cap) {
        const first = milestones[0].day;
        const week = Math.min(first, cap);
        for (const milestone of milestones) {
          const portion = last > first ? (milestone.day - first) / (last - first) : 0;
          milestone.day = week + Math.round(portion * (cap - week));
        }
      }
      return { summary: text(row.summary, 220, '目標の理解'), assumptions: texts(row.assumptions, 0, 4, 140, '仮定'),
        success: text(row.success, 160, '達成条件'), review: text(row.review, 160, '振り返り'), milestones };
    }
    case 'steps': {
      const seen = new Set(req.blockedTitles.map(normalize));
      const steps = list(row.steps, 1, 5, '詳細ステップ').map(item => {
        const step = object(item);
        const missions = list(step.missions, 1, 3, 'ミッション').map(value => {
          const mission = readCoachMission(value, req.context.dailyMinutes);
          const key = normalize(mission.title);
          if (seen.has(key)) fail('既存のミッションと重複しています。');
          seen.add(key);
          return mission;
        });
        return { ...readCard(step), missions };
      });
      if (req.startDay && req.targetDay) {
        const availableDays = coachMaxDays({ start: req.startDay, deadline: req.targetDay });
        let day = 1;
        let used = 0;
        for (const mission of steps.flatMap(step => step.missions)) {
          if (used + mission.minutes > req.context.dailyMinutes) {
            day += 1;
            used = 0;
          }
          used += mission.minutes;
        }
        if (day > availableDays) fail('期間と1日の作業時間に収まる数に減らしてください。');
      }
      if (req.starter && steps[0].missions[0].minutes > 10) fail('最初の作業は10分以内にしてください。');
      if (req.current && (steps.length + req.current.length > 5 || steps.some(step => req.current?.some(current => normalize(step.title) === normalize(current.title))))) {
        fail('既存のステップと重複させず、合計5件以内にしてください。');
      }
      if (new Set(steps.map(item => normalize(item.title))).size < steps.length) fail('ステップの見出しが重複しています。');
      return { steps };
    }
    case 'mission': return readCoachMission(row, req.context.dailyMinutes);
    case 'milestone':
    case 'step': return readCard(row);
  }
}

export function readCoachRequest(value: unknown): CoachRequest {
  const row = object(value);
  const context = parseCoachContext(row.context);
  switch (row.op) {
    case 'question': return { op: row.op, context };
    case 'roadmap': return { op: row.op, context,
      instruction: row.instruction === undefined ? undefined : text(row.instruction, 240, '修正内容'),
      current: row.current === undefined ? undefined : list(row.current, 5, 5, '段階').map(readCard) };
    case 'steps': return { op: row.op, context, milestone: readCard(row.milestone),
      instruction: row.instruction === undefined ? undefined : text(row.instruction, 240, '修正内容'),
      current: row.current === undefined ? undefined : list(row.current, 1, 4, '既存ステップ').map(readCard),
      starter: row.starter === true,
      startDay: row.startDay === undefined ? undefined : dateKey(row.startDay), targetDay: row.targetDay === undefined ? undefined : dateKey(row.targetDay),
      blockedTitles: texts(row.blockedTitles, 0, 75, 80, '既存ミッション') };
    case 'milestone':
    case 'step': return { op: row.op, context, current: readCard(row.current), instruction: text(row.instruction, 240, '修正内容') };
    case 'mission': return { op: row.op, context, current: readCoachMission(row.current, context.dailyMinutes),
      step: readCard(row.step), instruction: text(row.instruction, 240, '修正内容') };
    default: return fail('AIの操作が不正です。');
  }
}

export function createCoachPlan(context: CoachContext, draft: ProposedRoadmap): CoachPlan {
  return { version: 1, revision: 0, start: context.start, deadline: context.deadline, dailyMinutes: context.dailyMinutes,
    answers: context.answers, abilityNote: context.abilityNote, summary: draft.summary, assumptions: draft.assumptions, success: draft.success, review: draft.review,
    milestones: draft.milestones.map(({ day, ...rest }, index) => ({
      ...rest, id: coachHorizons[index], date: addDays(context.start, day - 1), steps: [],
    })),
  };
}

export function coachMissions(plan: CoachPlan) {
  return plan.milestones.flatMap(milestone => milestone.steps.flatMap(step => step.missions));
}

export function coachStageStart(plan: CoachPlan, id: CoachHorizon, today: string) {
  const index = coachHorizons.indexOf(id);
  const earliest = index > 0 ? addDays(plan.milestones[index - 1].date, 1) : plan.start;
  const date = today > earliest ? today : earliest;
  return date > plan.milestones[index].date ? plan.milestones[index].date : date;
}

export function attachCoachSteps(plan: CoachPlan, id: CoachHorizon, proposal: ProposedStep[], today: string, extend = false): CoachPlan {
  const index = coachHorizons.indexOf(id);
  const milestone = plan.milestones[index];
  if (!extend && milestone.steps.length) return plan;
  if (!proposal.length || proposal.length + milestone.steps.length > 5) fail('詳細ステップは1〜5件にしてください。');
  const totals = new Map<string, number>();
  for (const mission of coachMissions(plan)) totals.set(mission.date, (totals.get(mission.date) ?? 0) + mission.minutes);
  let date = coachStageStart(plan, id, today);
  const steps = proposal.map(({ missions, ...step }, i) => {
    const stepId = `${id}-s${milestone.steps.length + i + 1}`;
    return { ...step, id: stepId, missions: missions.map((mission, j) => {
      while ((totals.get(date) ?? 0) + mission.minutes > plan.dailyMinutes) {
        if (date === milestone.date) fail('この段階の期間内に収まりません。時間を分けた案を作り直してください。');
        date = addDays(date, 1);
      }
      totals.set(date, (totals.get(date) ?? 0) + mission.minutes);
      return { ...mission, id: `${stepId}-m${j + 1}`, date };
    }) };
  });
  return { ...plan, milestones: plan.milestones.map(item => item.id === id ? { ...item, steps: [...item.steps, ...steps] } : item) };
}

export function validateCoachPlan(value: unknown, requireActions = true): CoachPlan {
  const row = object(value);
  if (row.version !== 1) fail('ロードマップのバージョンを確認してください。');
  const start = dateKey(row.start);
  const deadline = dateKey(row.deadline, true);
  const dailyMinutes = integer(row.dailyMinutes, 5, 600, '1日の時間');
  const { answers, abilityNote } = parseCoachContext({ ...row, title: '目標', answers: row.answers ?? [] });
  if (deadline && deadline < start) fail('終了日を確認してください。');
  const ids = new Set<string>();
  const titles = new Set<string>();
  const totals = new Map<string, number>();
  const uniqueId = (item: unknown, prefix: string) => {
    if (typeof item !== 'string' || !idPattern.test(item) || !item.startsWith(prefix) || ids.has(item)) fail('項目の関連付けが不正です。');
    ids.add(item);
    return item;
  };
  const milestones = list(row.milestones, 5, 5, 'ロードマップ').map((item, index) => {
    const value = object(item);
    const id = coachHorizons[index];
    const date = dateKey(value.date);
    if (id !== value.id || date < start || (deadline && date > deadline) || typeof value.optional !== 'boolean') fail('到達点の日付か順序が不正です。');
    const steps = list(value.steps, 0, 5, '詳細ステップ').map(item => {
      const step = object(item);
      const stepId = uniqueId(step.id, `${id}-s`);
      const missions = list(step.missions, 1, 8, 'ミッション').map(item => {
        const input = object(item);
        const mission = readCoachMission(input, dailyMinutes);
        const missionDate = dateKey(input.date);
        if (missionDate < start || missionDate > date) fail('ミッションの日付を目標期間内にしてください。');
        const key = normalize(mission.title);
        if (titles.has(key)) fail('ミッション名の重複を解消してください。');
        titles.add(key);
        const total = (totals.get(missionDate) ?? 0) + mission.minutes;
        if (total > dailyMinutes) fail('同じ日に予定した作業が1日の時間を超えています。日付か所要時間を調整してください。');
        totals.set(missionDate, total);
        return { ...mission, id: uniqueId(input.id, `${stepId}-`), date: missionDate, ...(input.brokenResource === true ? { brokenResource: true } : {}) };
      });
      return { ...readCard(step), id: stepId, missions };
    });
    if (new Set(steps.map(item => normalize(item.title))).size !== steps.length) fail('同じ段階でステップの見出しが重複しています。');
    return { ...readCard(value), id, date, optional: value.optional, steps };
  });
  if (milestones[0].optional || (requireActions && !milestones[0].steps.length) || milestones.some((item, index) => index > 0 && item.date < milestones[index - 1].date)
    || new Set(milestones.map(item => normalize(item.title))).size !== 5 || titles.size > 75) fail('週間ミッションと5段階の日付を確認してください。');
  return { version: 1, start, deadline, dailyMinutes, milestones, answers, abilityNote, revision: integer(row.revision, 0, Number.MAX_SAFE_INTEGER, 'リビジョン'),
    summary: text(row.summary, 220, '目標の理解'), assumptions: texts(row.assumptions, 0, 4, 140, '仮定'),
    success: text(row.success, 160, '達成条件'), review: text(row.review, 160, '振り返り') };
}

export function readSavedCoachPlan(breakdown: string): CoachPlan | null {
  try {
    const value = JSON.parse(breakdown);
    return value?.coach ? validateCoachPlan(value.coach) : null;
  } catch {
    return null;
  }
}

export function coachResourceFor(mission: Pick<MissionContent, 'resourceId' | 'title' | 'resourceFocus'>, broken = false) {
  const resource = !broken && coachResources.find(item => item.id === mission.resourceId);
  return resource ? { ...resource, verified: true as const }
    : { title: '学習教材を検索', url: `https://www.google.com/search?q=${encodeURIComponent(mission.title)}`, verified: false as const };
}

export function coachContextFromPlan(title: string, plan: CoachPlan): CoachContext {
  return { title, start: plan.start, deadline: plan.deadline, dailyMinutes: plan.dailyMinutes,
    answers: plan.answers, abilityNote: plan.abilityNote };
}

export function mergeCoachRoadmap(current: CoachPlan, context: CoachContext, draft: ProposedRoadmap): CoachPlan {
  const fresh = createCoachPlan(context, draft);
  // Keep the user-approved details, including dates and titles, for every materialized stage.
  const milestones = fresh.milestones.map((item, index) => {
    const saved = current.milestones[index];
    return saved.steps.length ? saved : item;
  });
  for (let i = 0; i < milestones.length; i++) {
    if (milestones[i].steps.length) continue;
    const before = milestones.slice(0, i).findLast(item => item.steps.length)?.date ?? fresh.start;
    const after = milestones.slice(i + 1).find(item => item.steps.length)?.date ?? (fresh.deadline || milestones[i].date);
    const date = [before, milestones[i].date, after].sort()[1];
    milestones[i] = { ...milestones[i], date };
  }
  const next = { ...fresh, milestones, revision: current.revision };
  return validateCoachPlan(next, false);
}

export function moveCoachMission(missions: CoachMission[], index: number, direction: -1 | 1) {
  const other = index + direction;
  if (index < 0 || index >= missions.length || other < 0 || other >= missions.length) return missions;
  const next = [...missions];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

export type CoachDraft = {
  context: CoachContext;
  periodChosen: boolean;
  messages: { role: 'ai' | 'user'; text: string }[];
  question?: CoachQuestion;
  plan?: CoachPlan;
};

export function readCoachDraft(value: unknown): CoachDraft {
  const row = object(value);
  const context = parseCoachContext(row.context);
  const messages = list(row.messages, 0, 40, '会話').map((item): CoachDraft['messages'][number] => {
    const entry = object(item);
    if (entry.role !== 'ai' && entry.role !== 'user') fail('会話の送信元が不正です。');
    return { role: entry.role, text: text(entry.text, 240, 'メッセージ') };
  });
  const saved = row.question === undefined ? undefined : object(row.question);
  const question = saved && { topic: topic(saved.topic), question: text(saved.question, 160, '質問'),
    choices: texts(saved.choices, 2, 4, 48, '回答候補') };
  return { context, messages, periodChosen: row.periodChosen === true,
    question: question && !context.answers.some(item => item.topic === question.topic) ? question : undefined,
    plan: row.plan === undefined ? undefined : validateCoachPlan(row.plan, false) };
}
