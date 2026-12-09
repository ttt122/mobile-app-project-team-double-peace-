import type { SQLiteDatabase } from 'expo-sqlite';
import sample from '../../../life-bank-handoff/samples/goals.json' with { type: 'json' };

import { storeItems, type StoreItem } from '../constants/store-items.ts';
import type { EnergyMode, Goal, GoalStatus, HealthSim, Profile, Purchase, Quest } from '../data/models';
import { createRepositories } from '../data/repositories.ts';
import { getBankSummary } from './bank.ts';
import { dateIndex, isDateKey, localDate, type GoalPeriod } from './date.ts';
import { reachedHealthQuests } from './health.ts';
import { buildAiBreakdown, buildBreakdown, isIndependentAiGoal, nextAction, pickGoalQuests, resolveCategory } from './plans.ts';
import { validateAiPlan, type AiPlanDraft } from './local-ai.ts';
import { getGoalSkills } from './skills.ts';

type Repositories = ReturnType<typeof createRepositories>;
type Database = Pick<SQLiteDatabase, 'withExclusiveTransactionAsync'>;
type DateProvider = () => Date;
export type ProfileInput = { name: string; abilityNote: string; dailyMinutes: string };
export type GoalInput = { title: string; category: string; deadline: string; startDate?: string };
export type QuestInput = { title: string; minutes: string; reward: string; goalId: number | null };
export type GoalProgress = { total: number; done: number; earned: number; percent: number };
export type Deposit = { amount: number; title: string };
export type HealthSimInput = Pick<HealthSim, 'steps' | 'runKm' | 'sleepHours'>;
export type HealthSimResult = { health: HealthSimInput; deposits: (Deposit & { questId: number })[] };
export type FirstStep =
  | { kind: 'empty'; action: 'create-goal' | 'add-missions'; reason: string }
  | { kind: 'mission'; mission: {
      id: number; title: string; goal: Pick<Goal, 'id' | 'title'> | null;
      category: Goal['category']; minutes: number; reward: number;
      completionType: Quest['completionType'];
    }; action: 'open-mission' | 'start-timer' | 'resume-timer' | 'update-health';
    canStartImmediately: boolean; reason: string };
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
export class LifeBankScopeError extends Error {
  readonly code = 'scope-inactive';
  constructor() { super('scope-inactive'); }
}
export class MissionCompletionError extends LifeBankInputError {
  readonly code: 'timer-required' | 'distance-required';
  constructor(code: MissionCompletionError['code']) { super(code); this.code = code; }
}
export class StoreBalanceError extends LifeBankInputError {
  readonly shortfall: number;

  constructor(shortfall: number) {
    super(`残高不足です（あと ¥${shortfall.toLocaleString('ja-JP')} 必要です）`);
    this.shortfall = shortfall;
  }
}
export class StoreUnavailableError extends LifeBankInputError {
  readonly code = 'store-disabled';
  constructor() { super('ストアは現在利用できません。'); }
}

export class FocusTimerError extends LifeBankInputError {
  readonly code: 'timer-open' | 'timer-ineligible' | 'quest-ineligible' | 'timer-clock-unavailable';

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

function readGoalPeriod(input: Pick<GoalInput, 'startDate' | 'deadline'>): GoalPeriod {
  const startDate = input.startDate?.trim() ?? '';
  const deadline = input.deadline.trim();
  if ((startDate && !isDateKey(startDate)) || (deadline && !isDateKey(deadline))) {
    throw new LifeBankInputError('開始日と終了日は実在する日付を指定してください。');
  }
  if (startDate && deadline && startDate > deadline) {
    throw new LifeBankInputError('終了日は開始日以降に設定してください。');
  }
  return { startDate, deadline };
}

async function addBatch(
  repo: Repositories, goal: Pick<Goal, 'id' | 'category' | 'breakdown'>, dailyMinutes: number,
  date: string, timestamp: number, offset: number, mode: EnergyMode,
) {
  const templates = pickGoalQuests(goal, dailyMinutes, dateIndex(date) + offset, mode);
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

async function hasActiveGoal(repo: Repositories, quest: Quest): Promise<boolean> {
  return quest.goalId === null || (await repo.goals.find(quest.goalId))?.status === 'active';
}

function canDeriveTwoMinute(quest: Quest): boolean {
  return quest.minutes > 2 && quest.kind !== 'start2' && quest.completionType !== 'distance';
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
  if (!Number.isSafeInteger(quest.reward) || quest.reward <= 0) {
    throw new LifeBankInputError('報酬額が不正です。');
  }
  const goal = quest.goalId === null ? null : await repo.goals.find(quest.goalId);
  const createdAt = now.getTime();
  const deposited = await repo.transactions.append({
    refKey: `quest:${quest.id}:complete`, type: 'deposit', amount: quest.reward,
    label: quest.title, category: goal ? isIndependentAiGoal(goal) ? 'AI計画' : goal.category : '', createdAt,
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

const systemClock: DateProvider = () => new Date();
function monotonicClock(): number {
  const value = globalThis.performance?.now();
  if (value === undefined || !Number.isFinite(value)) throw new FocusTimerError('timer-clock-unavailable');
  return value;
}

export function createLifeBankService(
  database: Database, clock: DateProvider = systemClock,
  elapsedClock: () => number = clock === systemClock ? monotonicClock : () => clock().getTime(),
) {
  let pending: Promise<unknown> = Promise.resolve();
  let energyMode: EnergyMode = 'normal';
  let timer: FocusTimer | null = null;
  let disposed = false;

  function enqueue<T>(work: () => T | Promise<T>): Promise<T> {
    const next = pending.then(() => {
      if (disposed) throw new LifeBankScopeError();
      return work();
    });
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
      const now = elapsedClock();
      const snapshot = observeTimer(timer, now);
      if (snapshot.canComplete || timer.paused === paused) return snapshot;
      timer.paused = paused;
      if (!paused) timer.observedAt = Math.max(timer.observedAt, now);
      return observeTimer(timer, now);
    });
  }

  return {
    dispose: () => { disposed = true; timer = null; },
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

    getFirstStep: () => transact(async (repo, now): Promise<FirstStep> => {
      const goals = await repo.goals.list();
      const profile = (await repo.profile.get()) ?? defaultProfile;
      await generateToday(repo, goals, profile.dailyMinutes, now, energyMode);
      const goalById = new Map(goals.map((goal) => [goal.id, goal]));
      const date = localDate(now);
      const activeTimer = timer && await repo.quests.find(timer.quest.id);
      const candidates = activeTimer && isOpenQuest(activeTimer)
        ? [activeTimer]
        : await repo.quests.listForDate(date);
      const skillStatus = new Map<number, Map<string, string>>();
      const eligible: Quest[] = [];
      for (const quest of candidates) {
        if (!isOpenQuest(quest) || !Number.isSafeInteger(quest.minutes) || quest.minutes < 1
          || !Number.isSafeInteger(quest.reward) || quest.reward <= 0) continue;
        if (quest.completionType === 'distance' && (quest.targetKm === null || quest.kind !== 'health')) continue;
        if (quest.questDate !== date && quest.id !== activeTimer?.id) continue;
        if (quest.goalId !== null) {
          const goal = goalById.get(quest.goalId);
          if (goal?.status !== 'active') continue;
          if (quest.skill) {
            let statuses = skillStatus.get(goal.id);
            if (!statuses) {
              const skills = await getGoalSkills(repo, goal.id);
              statuses = new Map(skills?.skills.map((skill) => [skill.name, skill.status]));
              skillStatus.set(goal.id, statuses);
            }
            if (statuses.get(quest.skill) === 'locked' || !statuses.has(quest.skill)) continue;
          }
        }
        eligible.push(quest);
      }
      const chosen = nextAction(eligible, energyMode);
      if (!chosen) return {
        kind: 'empty', action: goals.some((goal) => goal.status === 'active') ? 'add-missions' : 'create-goal',
        reason: '今すぐ始められるミッションがありません。',
      };
      const goal = chosen.goalId === null ? null : goalById.get(chosen.goalId) ?? null;
      const active = chosen.id === activeTimer?.id;
      return {
        kind: 'mission',
        mission: { id: chosen.id, title: chosen.title,
          goal: goal ? { id: goal.id, title: goal.title } : null,
          category: goal?.category ?? (chosen.kind === 'health' ? '健康・運動' : 'その他'),
          minutes: chosen.minutes, reward: chosen.reward, completionType: chosen.completionType },
        action: active ? 'resume-timer' : chosen.completionType === 'duration' ? 'start-timer'
          : chosen.completionType === 'distance' ? 'update-health' : 'open-mission',
        canStartImmediately: !active,
        reason: active ? '進行中のタイマーがあります。' : '短い時間で始められます。',
      };
    }),

    getStore: () => transact(async (repo): Promise<StoreSnapshot> => {
      const { balance } = await repo.transactions.getTotals();
      const purchases = await repo.purchases.list();
      const counts = new Map<string, number>();
      for (const { itemKey } of purchases) counts.set(itemKey, (counts.get(itemKey) ?? 0) + 1);
      return { balance, catalog: storeItems, ownedCounts: Object.fromEntries(counts), purchases };
    }),

    buyItem: (_itemKey: string): Promise<Purchase> => enqueue(() => { throw new StoreUnavailableError(); }),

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
      const period = readGoalPeriod(input);
      const category = resolveCategory(input.category);
      const profile = (await repo.profile.get()) ?? defaultProfile;
      const breakdown = buildBreakdown(title, category, profile.abilityNote);
      const createdAt = now.getTime();
      const serialized = JSON.stringify(breakdown);
      const { lastInsertRowId: id } = await repo.goals.create({
        title, category, ...period, breakdown: serialized, createdAt,
      });
      await addBatch(repo, { id, category, breakdown: serialized }, profile.dailyMinutes, localDate(now), createdAt, 0, energyMode);
      return id;
    }),

    createGoalFromAiPlan: (input: Pick<GoalInput, 'title' | 'startDate' | 'deadline'>, proposal: AiPlanDraft) => transact(async (repo, now) => {
      const title = input.title.trim();
      if (!title || title.length > 80) throw new LifeBankInputError('目標タイトルを1〜80文字で入力してください。');
      const period = readGoalPeriod(input);
      const category = 'その他' as const; // 既存DBの必須列。生成内容には使用しない。
      let draft: AiPlanDraft;
      try { draft = validateAiPlan(proposal); }
      catch { throw new LifeBankInputError('AIの計画案を確認してから保存してください。'); }
      const profile = (await repo.profile.get()) ?? defaultProfile;
      const breakdown = JSON.stringify(buildAiBreakdown(title, profile.abilityNote, draft));
      const createdAt = now.getTime();
      const { lastInsertRowId: id } = await repo.goals.create({ title, category, ...period, breakdown, createdAt });
      await addBatch(repo, { id, category, breakdown }, profile.dailyMinutes, localDate(now), createdAt, 0, energyMode);
      return id;
    }),

    seedDemo: () => transact(async (repo, now): Promise<{ created: boolean }> => {
      if ((await repo.goals.list()).length > 0) return { created: false };
      const existingProfile = await repo.profile.get();
      if (!existingProfile) {
        await repo.profile.save({
          name: sample.profile.name, abilityNote: sample.profile.ability_note,
          dailyMinutes: sample.profile.daily_minutes,
        });
      }
      const profile = existingProfile ?? {
        name: sample.profile.name, abilityNote: sample.profile.ability_note,
        dailyMinutes: sample.profile.daily_minutes,
      };
      const category = resolveCategory(sample.goal.category);
      const breakdown = JSON.stringify(buildBreakdown(sample.goal.title, category, profile.abilityNote));
      const { lastInsertRowId: id } = await repo.goals.create({
        title: sample.goal.title, category, deadline: sample.goal.deadline,
        breakdown,
        createdAt: now.getTime(),
      });
      await addBatch(repo, { id, category, breakdown }, profile.dailyMinutes, localDate(now), now.getTime(), 0, 'normal');
      return { created: true };
    }),

    resetDemo: () => enqueue(async (): Promise<void> => {
      await inTransaction(async (repo) => { await repo.clearAll(); });
      timer = null;
      energyMode = 'normal';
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
      if (!isOpenQuest(quest) || !(await hasActiveGoal(repo, quest))) return null;
      if (quest.completionType === 'duration') throw new MissionCompletionError('timer-required');
      if (quest.completionType === 'distance') throw new MissionCompletionError('distance-required');
      return depositQuest(repo, quest, now);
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
      if (!isOpenQuest(quest) || !(await hasActiveGoal(repo, quest)) || !canDeriveTwoMinute(quest)) {
        throw new FocusTimerError('quest-ineligible');
      }
      return deriveTwoMinute(repo, quest, now);
    }),

    startFocusTimer: (questId: number) => enqueue(async () => {
      if (timer) throw new FocusTimerError('timer-open');
      const quest = await inTransaction(async (repo) => {
        const found = await repo.quests.find(questId);
        return found && await hasActiveGoal(repo, found) ? found : null;
      });
      if (!isOpenQuest(quest) || quest.completionType === 'distance'
        || !Number.isSafeInteger(quest.minutes) || quest.minutes < 1) {
        throw new FocusTimerError('quest-ineligible');
      }
      const now = elapsedClock();
      timer = { id: Symbol(), quest, paused: false, elapsedMs: 0, observedAt: now };
      return observeTimer(timer, now);
    }),

    getFocusTimer: () => enqueue(() => timer ? observeTimer(timer, elapsedClock()) : null),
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
      const snapshot = observeTimer(active, elapsedClock());
      const eligible = completion === 'full' ? snapshot.canComplete
        : completion === 'two-minute' && snapshot.canCompleteTwoMinute;
      if (!eligible) throw new FocusTimerError('timer-ineligible');

      const deposit = await inTransaction(async (repo, now) => {
        const quest = await repo.quests.find(active.quest.id);
        if (!isOpenQuest(quest) || !(await hasActiveGoal(repo, quest))) return null;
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
