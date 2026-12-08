import source from '../../../life-bank-handoff/samples/plans.json' with { type: 'json' };
import type { Breakdown, EnergyMode, Goal, GoalCategory, Quest } from '../data/models';
import { deriveCompletionType } from '../data/completion.ts';
import type { AiPlanDraft } from './local-ai.ts';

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

export function buildAiBreakdown(title: string, category: GoalCategory, abilityNote: string, draft: AiPlanDraft): Breakdown {
  const base = buildBreakdown(title, category, abilityNote);
  draft.stages.forEach((text, index) => { base.levels[index + 2].text = text; });
  base.levels[9].text = draft.quests[0].title;
  base.generatedBy = 'MacのローカルAI';
  base.questCopy = draft.quests;
  return base;
}

export function readAiQuestCopy(goal: Pick<Goal, 'category' | 'breakdown'>): AiPlanDraft['quests'] | null {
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
  copies: AiPlanDraft['quests'] | null = null,
): PlannedQuest[] {
  if (mode === 'rest') return restTemplates.map(({ title, detail, skill, minutes, reward, kind, energy }) =>
    ({ title, detail, skill, minutes, reward, kind, energy }));

  const base = getPlan(category).quests;
  const templates: readonly PlannedQuest[] = copies?.length === base.length
    ? base.map((quest, index) => ({ ...quest, ...copies[index],
      completionType: deriveCompletionType(quest.kind, quest.title, quest.detail) })) : base;
  const pool = templates.filter(({ energy }) => {
    if (mode === 'low') return energy === 'low';
    if (mode === 'high' || mode === 'focus') return energy === 'high' || energy === 'normal';
    return dailyMinutes >= 45 || energy !== 'high';
  });
  const offset = shift % pool.length;
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)];
  const budget = Math.max(10, dailyMinutes);
  const selected: QuestTemplate[] = [];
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

export function nextAction(quests: readonly Quest[], mode: EnergyMode = 'normal'): Quest | undefined {
  return quests.filter(({ status }) => status === 'todo' || status === 'active')
    .sort((a, b) => a.minutes - b.minutes
      || Number(b.status === 'active') - Number(a.status === 'active')
      || Number(b.energy === mode || b.energy === 'any') - Number(a.energy === mode || a.energy === 'any')
      || a.id - b.id)[0];
}
