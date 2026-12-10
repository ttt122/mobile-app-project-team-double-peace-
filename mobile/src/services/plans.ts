import source from '../../../life-bank-handoff/samples/plans.json' with { type: 'json' };
import type { Breakdown, EnergyMode, Goal, GoalCategory, Quest } from '../data/models';
import { deriveCompletionType } from '../data/completion.ts';
import { aiQuestSlots, type AiPlanDraft, type AiQuestRole } from './local-ai.ts';

export const goalCategories = [
  '技術・キャリア', '英語・語学', '健康・運動', '学習・資格', '創作・副業', 'その他',
] as const satisfies readonly GoalCategory[];

export type QuestTemplate = Pick<Quest, 'title' | 'detail' | 'skill' | 'minutes' | 'reward' | 'kind' | 'energy'>;
export type PlannedQuest = QuestTemplate & { completionType?: Quest['completionType'] };
export type Plan = {
  domains: readonly string[];
  longTerm: string;
  midTerm: string;
  shortTerm: string;
  monthly: string;
  weekly: string;
  quests: readonly QuestTemplate[];
};

const plans = source.categories as Record<GoalCategory, Plan>;
const restTemplates = source.nonPlansTemplates.rest as readonly QuestTemplate[];
const levelLabels = [
  '理想の人生', '人生の最終目標', '長期目標', '中期目標', '短期目標',
  '月間目標', '週間目標', '毎日の目標', 'マイクロクエスト', '行動開始の最小単位',
];

export function resolveCategory(category: string): GoalCategory {
  return goalCategories.find((value) => value === category) ?? 'その他';
}

export function getPlan(category: GoalCategory): Plan {
  return plans[category];
}

export function buildBreakdown(title: string, category: GoalCategory, abilityNote: string): Breakdown {
  const plan = getPlan(category);
  const texts = [
    source.levelMapping.LEVEL1.replace('{目標タイトル}', () => title),
    title, plan.longTerm, plan.midTerm, plan.shortTerm, plan.monthly, plan.weekly,
    '今日のクエストを1つ以上達成する',
    '2〜5分で終わる最小の行動から始める',
    plan.quests[0].title,
  ];
  return {
    levels: texts.map((text, index) => ({ level: index + 1, label: levelLabels[index], text })),
    skills: plan.domains.map((name, order) => ({ name, order, requires: plan.domains[order - 1] ?? '' })),
    abilityNote,
    generatedBy: '自動生成',
  };
}

export function buildAiBreakdown(title: string, abilityNote: string, draft: AiPlanDraft): Breakdown {
  const base = buildBreakdown(title, 'その他', abilityNote);
  draft.stages.forEach((text, index) => { base.levels[index + 2].text = text; });
  base.levels[9].text = draft.quests[0].title;
  base.skills = draft.skills.map((name, order) => ({ name, order, requires: null }));
  base.generatedBy = 'MacのローカルAI';
  base.successCriterion = draft.successCriterion;
  base.reviewAction = draft.reviewAction;
  base.questTemplates = draft.quests.map(({ role, title, detail, skill }) => ({
    role, title,
    detail, skill, minutes: aiQuestSlots[role].minutes, reward: aiQuestSlots[role].reward,
    kind: aiQuestSlots[role].kind, energy: aiQuestSlots[role].energy,
    completionType: aiQuestSlots[role].completionType,
  }));
  return base;
}

export function isIndependentAiGoal(goal: Pick<Goal, 'breakdown'>): boolean {
  try {
    const value: unknown = JSON.parse(goal.breakdown);
    return !!value && typeof value === 'object' && (('questTemplates' in value && Array.isArray(value.questTemplates))
      || ('coach' in value && !!value.coach && typeof value.coach === 'object' && 'version' in value.coach && value.coach.version === 1));
  } catch { return false; }
}

export function readAiQuestTemplates(goal: Pick<Goal, 'breakdown'>): PlannedQuest[] | null {
  let value: unknown;
  try { value = JSON.parse(goal.breakdown); } catch { return null; }
  if (!value || typeof value !== 'object' || !('questTemplates' in value)) return null;
  const templates = value.questTemplates;
  if (!Array.isArray(templates) || templates.length < 4 || templates.length > 8
    || !templates.every((entry: unknown) => {
      if (!entry || typeof entry !== 'object' || !('role' in entry)
        || typeof entry.role !== 'string' || !(entry.role in aiQuestSlots)) return false;
      const slot = aiQuestSlots[entry.role as AiQuestRole];
      return 'title' in entry && typeof entry.title === 'string' && !!entry.title.trim()
        && 'detail' in entry && typeof entry.detail === 'string' && !!entry.detail.trim()
        && 'skill' in entry && typeof entry.skill === 'string' && !!entry.skill.trim()
        && 'minutes' in entry && entry.minutes === slot.minutes
        && 'reward' in entry && entry.reward === slot.reward
        && 'kind' in entry && entry.kind === slot.kind
        && 'energy' in entry && entry.energy === slot.energy
        && 'completionType' in entry && entry.completionType === slot.completionType;
    })) throw new Error('保存されたAI計画のミッションが不正です。');
  return templates as PlannedQuest[];
}

export function readAiQuestCopy(goal: Pick<Goal, 'category' | 'breakdown'>): { title: string; detail: string }[] | null {
  try {
    const value: unknown = JSON.parse(goal.breakdown);
    if (!value || typeof value !== 'object' || !('questCopy' in value)
      || !Array.isArray(value.questCopy) || value.questCopy.length !== getPlan(goal.category).quests.length
      || !value.questCopy.every((entry: unknown) => entry && typeof entry === 'object'
        && 'title' in entry && typeof entry.title === 'string' && entry.title.trim()
        && 'detail' in entry && typeof entry.detail === 'string' && entry.detail.trim())) return null;
    return value.questCopy;
  } catch { return null; }
}

export function pickQuests(
  category: GoalCategory, dailyMinutes: number, shift: number, mode: EnergyMode = 'normal',
  copies: { title: string; detail: string }[] | null = null,
): PlannedQuest[] {
  if (mode === 'rest') return restTemplates.map(({ title, detail, skill, minutes, reward, kind, energy }) =>
    ({ title, detail, skill, minutes, reward, kind, energy }));

  const base = getPlan(category).quests;
  const templates: readonly PlannedQuest[] = copies?.length === base.length
    ? base.map((quest, index) => ({ ...quest, ...copies[index],
      completionType: deriveCompletionType(quest.kind, quest.title, quest.detail) })) : base;
  return pickFromTemplates(templates, dailyMinutes, shift, mode);
}

export function pickGoalQuests(
  goal: Pick<Goal, 'category' | 'breakdown'>, dailyMinutes: number, shift: number, mode: EnergyMode = 'normal',
): PlannedQuest[] {
  if (mode === 'rest') return pickQuests(goal.category, dailyMinutes, shift, mode);
  const aiTemplates = readAiQuestTemplates(goal);
  if (aiTemplates) return pickFromTemplates(aiTemplates, dailyMinutes, shift, mode);
  return pickQuests(goal.category, dailyMinutes, shift, mode, readAiQuestCopy(goal));
}

function pickFromTemplates(
  templates: readonly PlannedQuest[], dailyMinutes: number, shift: number, mode: EnergyMode,
): PlannedQuest[] {
  const eligible = templates.filter(({ energy }) => {
    if (mode === 'low') return energy === 'low';
    if (mode === 'high' || mode === 'focus') return energy === 'high' || energy === 'normal';
    return dailyMinutes >= 45 || energy !== 'high';
  });
  const pool = eligible.length ? eligible : templates;
  const offset = shift % pool.length;
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)];
  const budget = Math.max(10, dailyMinutes);
  const selected: PlannedQuest[] = [];
  let remaining = budget;

  for (const quest of rotated) {
    if (quest.minutes > remaining) continue;
    selected.push(quest);
    remaining -= quest.minutes;
    if (selected.length === 4) break;
  }

  if (selected.some(({ kind }) => kind === 'micro')) return selected;

  // Keep both the micro-quest guarantee and the budget when the rotated selection is full.
  const micro = templates[0];
  while (selected.length === 4 || remaining < micro.minutes) {
    remaining += selected.pop()!.minutes;
  }
  return [micro, ...selected];
}

export function nextAction(quests: readonly Quest[], mode: EnergyMode = 'normal', preferredGoalId?: number): Quest | undefined {
  return quests.filter(({ status }) => status === 'todo' || status === 'active')
    .sort((a, b) => Number(b.goalId === preferredGoalId) - Number(a.goalId === preferredGoalId)
      || a.minutes - b.minutes
      || Number(b.status === 'active') - Number(a.status === 'active')
      || Number(b.energy === mode || b.energy === 'any') - Number(a.energy === mode || a.energy === 'any')
      || a.id - b.id)[0];
}
