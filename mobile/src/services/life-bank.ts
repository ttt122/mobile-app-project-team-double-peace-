import type { SQLiteDatabase } from 'expo-sqlite';

import type { Goal, GoalStatus, Profile } from '../data/models';
import { createRepositories } from '../data/repositories.ts';
import { dateIndex, localDate } from './date.ts';
import { buildBreakdown, pickQuests, resolveCategory } from './plans.ts';

type Repositories = ReturnType<typeof createRepositories>;
type Database = Pick<SQLiteDatabase, 'withExclusiveTransactionAsync'>;
type DateProvider = () => Date;
type ProfileInput = { name: string; abilityNote: string; dailyMinutes: string };
type GoalInput = { title: string; category: string; deadline: string };
type QuestInput = { title: string; minutes: string; reward: string; goalId: number | null };
type GoalProgress = { total: number; done: number; earned: number; percent: number };

export class LifeBankInputError extends Error {}

const defaultProfile: Pick<Profile, 'name' | 'abilityNote' | 'dailyMinutes'> = {
  name: '', abilityNote: '', dailyMinutes: 60,
};

function wholeNumber(value: string, min: number, max: number, label: string): number {
  const number = Number(value.trim());
  if (!/^\d+$/.test(value.trim()) || !Number.isInteger(number) || number < min || number > max) {
    throw new LifeBankInputError(`${label}は${min}〜${max}の整数で入力してください。`);
  }
  return number;
}

function validDeadline(value: string): boolean {
  if (value === '') return true;
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime())
    && date.toISOString().slice(0, 10) === value;
}

async function addBatch(
  repo: Repositories, goal: Pick<Goal, 'id' | 'category'>, dailyMinutes: number,
  date: string, timestamp: number, offset: number,
) {
  const templates = pickQuests(goal.category, dailyMinutes, dateIndex(date) + offset);
  for (const template of templates) {
    await repo.quests.create({ ...template, goalId: goal.id, questDate: date, createdAt: timestamp });
  }
}

async function generateToday(
  repo: Repositories, goals: Goal[], dailyMinutes: number, now: Date, force = false,
) {
  const date = localDate(now);
  const today = await repo.quests.listForDate(date);
  const counts = new Map<number, number>();
  for (const { goalId } of today) {
    if (goalId !== null) counts.set(goalId, (counts.get(goalId) ?? 0) + 1);
  }

  for (const goal of goals) {
    if (goal.status !== 'active') continue;
    const count = counts.get(goal.id) ?? 0;
    if (count && !force) continue;
    await addBatch(repo, goal, dailyMinutes, date, now.getTime(), goal.id + count);
  }
}

export function createLifeBankService(database: Database, clock: DateProvider = () => new Date()) {
  // Exclusive SQLite transactions use different connections. Serialize writes and reads
  // from this service so two UI actions can never race for the same wallet entry.
  let pending: Promise<unknown> = Promise.resolve();

  function transact<T>(work: (repo: Repositories, now: Date) => Promise<T>): Promise<T> {
    const next = pending.then(async () => {
      let result!: T;
      await database.withExclusiveTransactionAsync(async (connection) => {
        result = await work(createRepositories(connection), clock());
      });
      return result;
    });
    pending = next.catch(() => {});
    return next;
  }

  return {
    load: () => transact(async (repo, now) => {
      const profile = (await repo.profile.get()) ?? defaultProfile;
      const goals = await repo.goals.list();
      await generateToday(repo, goals, profile.dailyMinutes, now);
      const date = localDate(now);
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      const quests = await repo.quests.listForDate(date);
      const progress = new Map<number, GoalProgress>(
        (await repo.quests.getProgress()).map(({ goalId, total, done, earned }) =>
          [goalId, { total, done, earned, percent: Math.round(done / total * 100) }]),
      );
      return {
        date, profile, quests,
        goals: goals.map((goal) => ({
          ...goal, progress: progress.get(goal.id) ?? { total: 0, done: 0, earned: 0, percent: 0 },
        })),
        wallet: await repo.transactions.getTotals(),
        history: await repo.transactions.listRecent(),
        todayIncome: await repo.transactions.incomeBetween(start, end),
        completedToday: await repo.quests.countCompletedBetween(start, end),
      };
    }),

    saveProfile: (input: ProfileInput) => transact(async (repo) => {
      if (input.name.length > 40 || input.abilityNote.length > 200) {
        throw new LifeBankInputError('名前は40文字、現在の能力は200文字まで入力できます。');
      }
      await repo.profile.save({
        name: input.name.trim(),
        abilityNote: input.abilityNote.trim(),
        dailyMinutes: wholeNumber(input.dailyMinutes, 5, 600, '1日に使える時間'),
      });
    }),

    createGoal: (input: GoalInput) => transact(async (repo, now) => {
      const title = input.title.trim();
      if (!title || title.length > 80) {
        throw new LifeBankInputError('目標タイトルを1〜80文字で入力してください。');
      }
      const deadline = input.deadline.trim();
      if (!validDeadline(deadline)) {
        throw new LifeBankInputError('期限は実在する日付を YYYY-MM-DD の形式で入力してください。');
      }
      const category = resolveCategory(input.category);
      const profile = (await repo.profile.get()) ?? defaultProfile;
      const breakdown = buildBreakdown(title, category, profile.abilityNote);
      const createdAt = now.getTime();
      const { lastInsertRowId: id } = await repo.goals.create({
        title, category, deadline, breakdown: JSON.stringify(breakdown), createdAt,
      });
      await addBatch(repo, { id, category }, profile.dailyMinutes, localDate(now), createdAt, 0);
      return id;
    }),

    setGoalStatus: (id: number, status: GoalStatus) =>
      transact(async (repo) => { await repo.goals.setStatus(id, status); }),

    removeGoal: (id: number) => transact(async (repo) => {
      await repo.quests.removeForGoal(id);
      await repo.goals.remove(id);
    }),

    addTasks: () => transact(async (repo, now) => {
      const profile = (await repo.profile.get()) ?? defaultProfile;
      await generateToday(repo, await repo.goals.list(), profile.dailyMinutes, now, true);
    }),

    createQuest: (input: QuestInput) => transact(async (repo, now) => {
      const title = input.title.trim();
      if (!title) throw new LifeBankInputError('タスク名を入力してください。');
      const minutes = wholeNumber(input.minutes, 1, 480, '所要時間');
      const reward = wholeNumber(input.reward, 10, 100000, '獲得額');
      if (input.goalId !== null && !(await repo.goals.find(input.goalId))) {
        throw new LifeBankInputError('目標を選び直してください。');
      }
      await repo.quests.create({
        title, minutes, reward, goalId: input.goalId, skill: '', detail: '自分で追加したクエスト',
        kind: 'normal', energy: 'any', questDate: localDate(now), createdAt: now.getTime(),
      });
    }),

    startQuest: (id: number) => transact(async (repo) => {
      if ((await repo.quests.find(id))?.status === 'todo') await repo.quests.setStatus(id, 'active');
    }),

    skipQuest: (id: number) => transact(async (repo) => {
      const quest = await repo.quests.find(id);
      if (quest?.status === 'todo' || quest?.status === 'active') await repo.quests.setStatus(id, 'skipped');
    }),

    completeQuest: (id: number) => transact(async (repo, now) => {
      const quest = await repo.quests.find(id);
      if (!quest || quest.status === 'done' || quest.status === 'skipped') return null;
      const goal = quest.goalId === null ? null : await repo.goals.find(quest.goalId);
      const createdAt = now.getTime();
      const deposited = await repo.transactions.append({
        refKey: `quest:${id}:complete`, type: 'deposit', amount: quest.reward,
        label: quest.title, category: goal?.category, createdAt,
      });
      await repo.quests.setStatus(id, 'done', createdAt);
      return deposited ? { amount: quest.reward, title: quest.title } : null;
    }),
  };
}

export type LifeBankService = ReturnType<typeof createLifeBankService>;
export type LifeBankState = Awaited<ReturnType<LifeBankService['load']>>;
