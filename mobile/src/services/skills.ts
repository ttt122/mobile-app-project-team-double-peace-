import type { Breakdown } from '../data/models';
import type { createRepositories } from '../data/repositories';

type Repositories = ReturnType<typeof createRepositories>;
type Skill = Breakdown['skills'][number];
export type SkillStatus = 'mastered' | 'in-progress' | 'next' | 'locked';
export type SkillProgress = Skill & { status: SkillStatus; total: number; done: number };
export type GoalSkills = { goalId: number; breakdown: Breakdown | null; skills: SkillProgress[] };

function parseBreakdown(json: string): Breakdown | null {
  let value: Partial<Breakdown> | null;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!value || typeof value.abilityNote !== 'string' || typeof value.generatedBy !== 'string'
    || !Array.isArray(value.levels) || !Array.isArray(value.skills)
    || !value.levels.every((entry) => entry && Number.isInteger(entry.level)
      && typeof entry.label === 'string' && typeof entry.text === 'string')
    || !value.skills.every((entry) => entry && Number.isInteger(entry.order) && typeof entry.name === 'string'
      && (typeof entry.requires === 'string' || entry.requires === null))) return null;
  return value as Breakdown;
}

export async function getGoalSkills(repo: Repositories, goalId: number): Promise<GoalSkills | null> {
  const goal = await repo.goals.find(goalId);
  if (!goal) return null;
  const breakdown = parseBreakdown(goal.breakdown);
  if (!breakdown) return { goalId, breakdown: null, skills: [] };

  const counts = new Map((await repo.quests.getSkillProgress(goalId)).map(({ skill, total, done }) =>
    [skill, { total, done }],
  ));
  let previousMastered = true;
  const skills = [...breakdown.skills].sort((a, b) => a.order - b.order).map((skill): SkillProgress => {
    const { done, total } = counts.get(skill.name) ?? { done: 0, total: 0 };
    const mastered = total > 0 && done >= total;
    const status = mastered ? 'mastered' : done > 0 ? 'in-progress'
      : breakdown.questTemplates ? 'next' : previousMastered ? 'next' : 'locked';
    previousMastered = mastered;
    return { ...skill, done, total, status };
  });
  return { goalId, breakdown, skills };
}
