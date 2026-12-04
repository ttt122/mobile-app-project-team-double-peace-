import type { SQLiteDatabase } from 'expo-sqlite';

import { storeItems, type StoreItem } from '../constants/store-items.ts';
import type { EnergyMode, Goal, GoalStatus, HealthSim, Profile, Purchase, Quest } from '../data/models';
import { createRepositories } from '../data/repositories.ts';
import { getBankSummary } from './bank.ts';
import { dateIndex, localDate } from './date.ts';
import { reachedHealthQuests } from './health.ts';
import { buildBreakdown, pickQuests, resolveCategory } from './plans.ts';
import { getGoalSkills } from './skills.ts';

type Repositories = ReturnType<typeof createRepositories>;
type Database = Pick<SQLiteDatabase, 'withExclusiveTransactionAsync'>;
type DateProvider = () => Date;
export type ProfileInput = { name: string; abilityNote: string; dailyMinutes: string };
export type GoalInput = { title: string; category: string; deadline: string };
export type QuestInput = { title: string; minutes: string; reward: string; goalId: number | null };
export type GoalProgress = { total: number; done: number; earned: number; percent: number };
export type Deposit = { amount: number; title: string };
export type HealthSimInput = Pick<HealthSim, 'steps' | 'runKm' | 'sleepHours'>;
export type HealthSimResult = { health: HealthSimInput; deposits: (Deposit & { questId: number })[] };
export type StoreSnapshot = {
  balance: number;
  catalog: readonly StoreItem[];
  ownedCounts: Partial<Record<string, number>>;
  purchases: Purchase[];
};
export type TimerCompletion = 'full' | 'two-minute';
export type FocusTimerSnapshot = {
  id: symbol;
  questId: number;
  status: 'running' | 'paused' | 'elapsed';
  totalSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  canComplete: boolean;
  canCompleteTwoMinute: boolean;
};

type FocusTimer = {
  id: symbol;
  quest: Quest;
  paused: boolean;
  elapsedMs: number;
  observedAt: number;
};

export class LifeBankInputError extends Error {}
export class StoreBalanceError extends LifeBankInputError {
  readonly shortfall: number;

  constructor(shortfall: number) {
    super(`残高不足です（あと ¥${shortfall.toLocaleString('ja-JP')} 必要です）`);
    this.shortfall = shortfall;
  }
}

export class FocusTimerError extends LifeBankInputError {
  readonly code: 'timer-open' | 'timer-ineligible' | 'quest-ineligible';

  constructor(code: FocusTimerError['code']) {
    super(code);
    this.code = code;
  }
}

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

async function readHealthSim(repo: Repositories, date: string): Promise<HealthSimInput> {
  const saved = await repo.health.get();
  if (saved?.simDate !== date) return { steps: 0, runKm: 0, sleepHours: 0 };
  return { steps: saved.steps, runKm: saved.runKm, sleepHours: saved.sleepHours };
}

function validDeadline(value: string): boolean {
  if (value === '') return true;
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime())
    && date.toISOString().slice(0, 10) === value;
}

async function addBatch(
  repo: Repositories, goal: Pick<Goal, 'id' | 'category'>, dailyMinutes: number,
  date: string, timestamp: number, offset: number, mode: EnergyMode,
) {
  const templates = pickQuests(goal.category, dailyMinutes, dateIndex(date) + offset, mode);
  for (const template of templates) {
    await repo.quests.create({ ...template, goalId: goal.id, questDate: date, createdAt: timestamp });
  }
}

async function generateToday(
  repo: Repositories, goals: Goal[], dailyMinutes: number, now: Date, mode: EnergyMode, force = false,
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
    await addBatch(repo, goal, dailyMinutes, date, now.getTime(), goal.id + count, mode);
  }
}

function isOpenQuest(quest: Quest | null): quest is Quest {
  return quest?.status === 'todo' || quest?.status === 'active';
}

function canDeriveTwoMinute(quest: Quest): boolean {
  return quest.minutes > 2 && quest.kind !== 'start2';
}

async function deriveTwoMinute(repo: Repositories, quest: Quest, now: Date): Promise<Quest> {
  const title = `2分スタート:${quest.title}`;
  const existing = await repo.quests.findTwoMinute(title);
  if (existing) return existing;
  const { lastInsertRowId: id } = await repo.quests.create({
    title, goalId: quest.goalId, detail: '', skill: quest.skill, kind: 'start2', energy: 'any',
    minutes: 2, reward: 30, questDate: localDate(now), createdAt: now.getTime(),
  });
  const derived = await repo.quests.find(id);
  if (!derived) throw new Error('SQLite did not return the derived quest');
  return derived;
}

async function depositQuest(repo: Repositories, quest: Quest, now: Date): Promise<Deposit | null> {
  const goal = quest.goalId === null ? null : await repo.goals.find(quest.goalId);
  const createdAt = now.getTime();
  const deposited = await repo.transactions.append({
    refKey: `quest:${quest.id}:complete`, type: 'deposit', amount: quest.reward,
    label: quest.title, category: goal?.category, createdAt,
  });
  await repo.quests.setStatus(quest.id, 'done', createdAt);
  return deposited ? { amount: quest.reward, title: quest.title } : null;
}

function observeTimer(timer: FocusTimer, now: number): FocusTimerSnapshot {
  const totalMs = timer.quest.minutes * 60_000;
  if (!timer.paused) {
    timer.elapsedMs = Math.min(totalMs, timer.elapsedMs + Math.max(0, now - timer.observedAt));
    timer.observedAt = Math.max(timer.observedAt, now);
  }
  const canComplete = timer.elapsedMs === totalMs;
  return {
    id: timer.id, questId: timer.quest.id,
    status: canComplete ? 'elapsed' : timer.paused ? 'paused' : 'running',
    totalSeconds: totalMs / 1_000,
    elapsedSeconds: Math.floor(timer.elapsedMs / 1_000),
    remainingSeconds: Math.ceil((totalMs - timer.elapsedMs) / 1_000),
    canComplete, canCompleteTwoMinute: canDeriveTwoMinute(timer.quest) && timer.elapsedMs >= 120_000,
  };
}

export function createLifeBankService(database: Database, clock: DateProvider = () => new Date()) {
  let pending: Promise<unknown> = Promise.resolve();
  let energyMode: EnergyMode = 'normal';
  let timer: FocusTimer | null = null;

  function enqueue<T>(work: () => T | Promise<T>): Promise<T> {
    const next = pending.then(work);
    pending = next.catch(() => {});
    return next;
  }

  async function inTransaction<T>(work: (repo: Repositories, now: Date) => Promise<T>): Promise<T> {
    let result!: T;
    await database.withExclusiveTransactionAsync(async (connection) => {
      result = await work(createRepositories(connection), clock());
    });
    return result;
  }

  function transact<T>(work: (repo: Repositories, now: Date) => Promise<T>): Promise<T> {
    return enqueue(() => inTransaction(work));
  }

  function changePause(id: symbol, paused: boolean): Promise<FocusTimerSnapshot | null> {
    return enqueue(() => {
      if (!timer || timer.id !== id) return null;
      const now = clock().getTime();
      const snapshot = observeTimer(timer, now);
      if (snapshot.canComplete || timer.paused === paused) return snapshot;
      timer.paused = paused;
      if (!paused) timer.observedAt = Math.max(timer.observedAt, now);
      return observeTimer(timer, now);
    });
  }

  return {
    load: () => transact(async (repo, now) => {
      const profile = (await repo.profile.get()) ?? defaultProfile;
      const goals = await repo.goals.list();
      await generateToday(repo, goals, profile.dailyMinutes, now, energyMode);
      const date = localDate(now);
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      const quests = await repo.quests.listForDate(date);
      const progress = new Map<number, GoalProgress>(
        (await repo.quests.getProgress()).map(({ goalId, total, done, earned }) =>
          [goalId, { total, done, earned, percent: Math.round(done / total * 100) }]),
      );
      return {
        date, profile, quests, energyMode,
        goals: goals.map((goal) => ({
          ...goal, progress: progress.get(goal.id) ?? { total: 0, done: 0, earned: 0, percent: 0 },
        })),
        wallet: await repo.transactions.getTotals(),
        history: await repo.transactions.listRecent(),
        todayIncome: await repo.transactions.incomeBetween(start, end),
        completedToday: await repo.quests.countCompletedBetween(start, end),
        health: await readHealthSim(repo, date),
      };
    }),

    getBankSummary: () => transact(getBankSummary),

    getTransactionHistory: () => transact((repo) => repo.transactions.listRecent()),

    getGoalSkills: (goalId: number) => transact((repo) => getGoalSkills(repo, goalId)),

    getStore: () => transact(async (repo): Promise<StoreSnapshot> => {
      const { balance } = await repo.transactions.getTotals();
      const purchases = await repo.purchases.list();
      const counts = new Map<string, number>();
      for (const { itemKey } of purchases) counts.set(itemKey, (counts.get(itemKey) ?? 0) + 1);
      return { balance, catalog: storeItems, ownedCounts: Object.fromEntries(counts), purchases };
    }),

    buyItem: (itemKey: string) => transact(async (repo, now): Promise<Purchase> => {
      const item = storeItems.find((entry) => entry.itemKey === itemKey);
      if (!item) throw new LifeBankInputError('商品が見つかりません。');
      const { balance } = await repo.transactions.getTotals();
      if (balance < item.price) throw new StoreBalanceError(item.price - balance);

      const purchase = { ...item, createdAt: now.getTime() };
      const { lastInsertRowId: id } = await repo.purchases.create(purchase);
      const recorded = await repo.transactions.append({
        refKey: `purchase:${id}`, type: 'purchase', amount: -item.price,
        label: item.name, createdAt: purchase.createdAt,
      });
      if (!recorded) throw new Error(`Purchase ledger entry already exists: ${id}`);
      return { id, ...purchase };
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
      await addBatch(repo, { id, category }, profile.dailyMinutes, localDate(now), createdAt, 0, energyMode);
      return id;
    }),

    setGoalStatus: (id: number, status: GoalStatus) =>
      transact(async (repo) => { await repo.goals.setStatus(id, status); }),

    removeGoal: (id: number) => transact(async (repo) => {
      await repo.quests.removeForGoal(id);
      await repo.goals.remove(id);
    }),

    setEnergyMode: (mode: EnergyMode) => enqueue(async () => {
      if (!['low', 'normal', 'high', 'focus', 'rest'].includes(mode)) {
        throw new LifeBankInputError('Unknown energy mode');
      }
      await inTransaction(async (repo, now) => {
        const profile = (await repo.profile.get()) ?? defaultProfile;
        await generateToday(repo, await repo.goals.list(), profile.dailyMinutes, now, mode);
      });
      energyMode = mode;
    }),

    addTasks: () => transact(async (repo, now) => {
      const profile = (await repo.profile.get()) ?? defaultProfile;
      await generateToday(repo, await repo.goals.list(), profile.dailyMinutes, now, energyMode, true);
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
      return isOpenQuest(quest) ? depositQuest(repo, quest, now) : null;
    }),

    createHealthQuest: (targetKm: number) => transact(async (repo, now) => {
      if (!Number.isFinite(targetKm) || targetKm < 0.1 || targetKm > 50) {
        throw new LifeBankInputError('目標距離は0.1〜50kmで入力してください。');
      }
      const { lastInsertRowId } = await repo.quests.create({
        title: `${targetKm}km走る`, detail: '', skill: '', kind: 'health', energy: 'any', goalId: null,
        minutes: Math.max(5, Math.round(targetKm * 10)), reward: Math.round(targetKm * 500), targetKm,
        questDate: localDate(now), createdAt: now.getTime(),
      });
      return lastInsertRowId;
    }),

    getHealthSim: () => transact((repo, now) => readHealthSim(repo, localDate(now))),

    simulateHealth: (input: HealthSimInput) => transact(async (repo, now): Promise<HealthSimResult> => {
      const { steps, runKm, sleepHours } = input;
      if (!Number.isInteger(steps) || steps < 0 || steps > 200_000) {
        throw new LifeBankInputError('歩数は0〜200,000の整数で入力してください。');
      }
      if (!Number.isFinite(runKm) || runKm < 0 || runKm > 200) {
        throw new LifeBankInputError('走行距離は0〜200kmで入力してください。');
      }
      if (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24) {
        throw new LifeBankInputError('睡眠時間は0〜24時間で入力してください。');
      }
      const date = localDate(now);
      const health = { steps, runKm, sleepHours };
      await repo.health.save({ ...health, simDate: date, updatedAt: now.getTime() });
      const deposits: HealthSimResult['deposits'] = [];
      for (const quest of reachedHealthQuests(await repo.quests.listForDate(date), runKm)) {
        const deposit = await depositQuest(repo, quest, now);
        if (deposit) deposits.push({ ...deposit, questId: quest.id });
      }
      return { health, deposits };
    }),

    startTwoMinute: (questId: number) => transact(async (repo, now) => {
      const quest = await repo.quests.find(questId);
      if (!isOpenQuest(quest) || !canDeriveTwoMinute(quest)) throw new FocusTimerError('quest-ineligible');
      return deriveTwoMinute(repo, quest, now);
    }),

    startFocusTimer: (questId: number) => enqueue(async () => {
      if (timer) throw new FocusTimerError('timer-open');
      const quest = await inTransaction((repo) => repo.quests.find(questId));
      if (!isOpenQuest(quest) || !Number.isSafeInteger(quest.minutes) || quest.minutes < 1) {
        throw new FocusTimerError('quest-ineligible');
      }
      const now = clock().getTime();
      timer = { id: Symbol(), quest, paused: false, elapsedMs: 0, observedAt: now };
      return observeTimer(timer, now);
    }),

    getFocusTimer: () => enqueue(() => timer ? observeTimer(timer, clock().getTime()) : null),
    pauseFocusTimer: (id: symbol) => changePause(id, true),
    resumeFocusTimer: (id: symbol) => changePause(id, false),
    discardFocusTimer: (id: symbol) => enqueue(() => {
      if (!timer || timer.id !== id) return false;
      timer = null;
      return true;
    }),

    completeFocusTimer: (id: symbol, completion: TimerCompletion = 'full') => enqueue(async () => {
      const active = timer;
      if (!active || active.id !== id) return null;
      const snapshot = observeTimer(active, clock().getTime());
      const eligible = completion === 'full' ? snapshot.canComplete
        : completion === 'two-minute' && snapshot.canCompleteTwoMinute;
      if (!eligible) throw new FocusTimerError('timer-ineligible');

      const deposit = await inTransaction(async (repo, now) => {
        const quest = await repo.quests.find(active.quest.id);
        if (!isOpenQuest(quest)) return null;
        if (completion === 'full') return depositQuest(repo, quest, now);
        const derived = await deriveTwoMinute(repo, quest, now);
        return isOpenQuest(derived) ? depositQuest(repo, derived, now) : null;
      });
      timer = null;
      return deposit;
    }),
  };
}

export type LifeBankService = ReturnType<typeof createLifeBankService>;
export type LifeBankState = Awaited<ReturnType<LifeBankService['load']>>;
