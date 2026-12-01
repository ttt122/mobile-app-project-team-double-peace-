import type { Goal, LedgerTotals } from '../data/models';
import type { createRepositories } from '../data/repositories';
import { localDate } from './date.ts';

type Repositories = ReturnType<typeof createRepositories>;

export type BankSummary = LedgerTotals & {
  income: { today: number; week: number; month: number; year: number };
  bestDayIncome: number;
  depositCount: number;
  assetSeries: { date: string; balance: number }[];
  earningsByCategory: { category: string; earned: number; depositCount: number }[];
  earningsByGoal: { goalId: number; title: string; category: Goal['category']; earned: number }[];
};

export async function getBankSummary(repo: Repositories, now: Date): Promise<BankSummary> {
  const wallet = await repo.transactions.getTotals();
  const daily = await repo.transactions.getDailyTotals();
  const earningsByCategory = await repo.transactions.getCategoryEarnings();
  const goals = await repo.goals.list();
  const progress = new Map((await repo.quests.getProgress()).map(({ goalId, earned }) => [goalId, earned]));
  const earningsByGoal = goals.map(({ id, title, category }) => ({
    goalId: id, title, category, earned: progress.get(id) ?? 0,
  }));

  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const dateAt = (n: number) => localDate(new Date(year, month, n));
  const today = dateAt(day);
  const weekStart = dateAt(day - now.getDay());
  const weekEnd = dateAt(day - now.getDay() + 7);
  const monthStart = dateAt(1);
  const monthEnd = localDate(new Date(year, month + 1, 1));
  const yearStart = localDate(new Date(year, 0, 1));
  const yearEnd = localDate(new Date(year + 1, 0, 1));
  const seriesStart = dateAt(day - 13);

  const income = { today: 0, week: 0, month: 0, year: 0 };
  let bestDayIncome = 0;
  let balance = 0;
  const dailyNet = new Map<string, number>();
  for (const row of daily) {
    if (row.date === today) income.today += row.income;
    if (row.date >= weekStart && row.date < weekEnd) income.week += row.income;
    if (row.date >= monthStart && row.date < monthEnd) income.month += row.income;
    if (row.date >= yearStart && row.date < yearEnd) income.year += row.income;
    bestDayIncome = Math.max(bestDayIncome, row.income);
    if (row.date < seriesStart) balance += row.net;
    else dailyNet.set(row.date, row.net);
  }

  const assetSeries = Array.from({ length: 14 }, (_, i) => {
    const date = dateAt(day - 13 + i);
    balance += dailyNet.get(date) ?? 0;
    return { date, balance };
  });
  return {
    ...wallet, income, bestDayIncome, assetSeries, earningsByCategory, earningsByGoal,
    depositCount: earningsByCategory.reduce((count, row) => count + row.depositCount, 0),
  };
}
