import type { Breakdown, Goal } from '../data/models';
import type { createRepositories } from '../data/repositories.ts';
import { coachHorizonLabels, coachMissions, CoachValidationError, readSavedCoachPlan, validateCoachPlan,
  type CoachMission, type CoachPlan } from './coach.ts';
import { aiQuestSlots } from './local-ai.ts';

type Repository = ReturnType<typeof createRepositories>;

function breakdown(plan: CoachPlan): string {
  const value: Breakdown & { coach: CoachPlan } = {
    coach: plan, levels: plan.milestones.map((milestone, index) => ({
      level: index + 1, label: coachHorizonLabels[milestone.id], text: milestone.title,
    })).reverse(),
    skills: [], generatedBy: 'local-ai-coach', abilityNote: plan.abilityNote ?? '',
    successCriterion: plan.success, reviewAction: plan.review,
  };
  return JSON.stringify(value);
}

function quest(goalId: number, mission: CoachMission, createdAt: number) {
  const { reward, kind, energy, completionType } = aiQuestSlots[mission.role];
  return { goalId, title: mission.title, detail: mission.objective, skill: '', kind, reward, energy,
    completionType, coachMissionId: mission.id, minutes: mission.minutes, questDate: mission.date, createdAt };
}

export async function getCoachGoal(repo: Repository, id: number) {
  const goal = await repo.goals.find(id);
  const plan = goal && readSavedCoachPlan(goal.breakdown);
  if (!plan) return null;
  const quests = await repo.quests.listCoachForGoal(id);
  const timer = await repo.missionTimer.get();
  return { plan, quests, timerQuestId: timer?.questId ?? null };
}

export async function createCoachGoal(repo: Repository, title: string, proposal: CoachPlan, createdAt: number) {
  title = title.trim();
  if (!title || title.length > 80) throw new CoachValidationError('目標名を1〜80文字で入力してください。');
  const plan = { ...validateCoachPlan(proposal), revision: 1 };
  const { lastInsertRowId: id } = await repo.goals.create({
    title, category: 'その他', startDate: plan.start, deadline: plan.deadline, breakdown: breakdown(plan), createdAt,
  });
  for (const mission of coachMissions(plan)) await repo.quests.create(quest(id, mission, createdAt));
  await repo.coachDraft.remove();
  return id;
}

export async function saveCoachGoal(repo: Repository, goalId: number, expectedRevision: number, proposal: CoachPlan, createdAt: number) {
  const current = await getCoachGoal(repo, goalId);
  const goal: Goal | null = await repo.goals.find(goalId);
  if (!current || goal?.status !== 'active') throw new CoachValidationError('編集中の目標が見つかりません。');
  if (current.plan.revision !== expectedRevision) throw new CoachValidationError('別の編集が保存済みです。開き直してから編集してください。');
  const plan = { ...validateCoachPlan(proposal), revision: current.plan.revision + 1 };
  if (plan.start !== current.plan.start) throw new CoachValidationError('保存済みの開始日は変更できません。');
  const existing = new Map(coachMissions(current.plan).map(mission => [mission.id, mission]));
  const next = new Map(coachMissions(plan).map(mission => [mission.id, mission]));
  for (const row of current.quests) {
    if (!row.coachMissionId) continue;
    const mission = next.get(row.coachMissionId);
    if (mission && JSON.stringify(existing.get(mission.id)) === JSON.stringify(mission)) {
      next.delete(mission.id);
      continue;
    }
    if (row.status !== 'todo' || row.id === current.timerQuestId || await repo.transactions.hasRef(`quest:${row.id}:complete`)) {
      throw new CoachValidationError('開始・達成・スキップ済みのミッションは変更できません。');
    }
    if (mission) {
      await repo.quests.updateCoach(row.id, quest(goalId, mission, row.createdAt));
      next.delete(mission.id);
    } else await repo.quests.removeCoach(row.id);
  }
  for (const mission of next.values()) await repo.quests.create(quest(goalId, mission, createdAt));
  await repo.goals.setCoachBreakdown(goalId, plan.deadline, breakdown(plan));
  return plan;
}
