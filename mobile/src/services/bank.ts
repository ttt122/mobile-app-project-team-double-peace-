import type { Goal, LedgerTotals, WalletTransaction } from '../data/models';
import type { createRepositories } from '../data/repositories';
import { localDate } from './date.ts';

type Repositories = ReturnType<typeof createRepositories>;

export type IncomePeriod = 'day' | 'week' | 'month' | 'year';
export type IncomeBucket = { label: string; amount: number };
export type IncomeSeries = Record<IncomePeriod, IncomeBucket[]>;

export type BankSummary = LedgerTotals & {
  income: { today: number; week: number; month: number; year: number };
  incomeSeries: IncomeSeries;
  bestDayIncome: number;
  depositCount: number;
  assetSeries: { date: string; balance: number }[];
  earningsByCategory: { category: string; earned: number; depositCount: number }[];
  earningsByGoal: { goalId: number; title: string; category: Goal['category']; earned: number }[];
};

function makeIncomeSeries(now: Date, daily: Map<string, number>, hourly: Map<number, number>): IncomeSeries {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const hours = Array.from({ length: now.getHours() + 1 }, (_, hour) => ({
    label: `${hour}時`, amount: hourly.get(hour) ?? 0,
  }));
  daily.set(localDate(now), hours.reduce((sum, bucket) => sum + bucket.amount, 0));
  const dailyBucket = (date: Date): IncomeBucket => ({
    label: `${date.getMonth() + 1}/${date.getDate()}`, amount: daily.get(localDate(date)) ?? 0,
  });
  const week = Array.from({ length: now.getDay() + 1 }, (_, index) =>
    dailyBucket(new Date(year, month, day - now.getDay() + index)));
  const monthDays = Array.from({ length: day }, (_, index) => dailyBucket(new Date(year, month, index + 1)));
  const monthTotals = Array.from({ length: month + 1 }, (_, index) => ({ label: `${index + 1}月`, amount: 0 }));
  const yearPrefix = `${year}-`;
  const today = localDate(now);
  for (const [date, amount] of daily) {
    if (!date.startsWith(yearPrefix) || date > today) continue;
    const bucket = monthTotals[Number(date.slice(5, 7)) - 1];
    if (bucket) bucket.amount += amount;
  }
  return { day: hours, week, month: monthDays, year: monthTotals };
}

/** The sample view keeps its own ledger in memory. Live data uses the full SQLite ledger. */
export function getSampleIncomeSeries(transactions: WalletTransaction[], now: Date): IncomeSeries {
  const daily = new Map<string, number>();
  const hourly = new Map<number, number>();
  const today = localDate(now);
  for (const item of transactions) {
    if (item.type !== 'deposit' || item.amount <= 0 || item.createdAt > now.getTime()) continue;
    const date = new Date(item.createdAt);
    const key = localDate(date);
    daily.set(key, (daily.get(key) ?? 0) + item.amount);
    if (key === today) {
      const hour = date.getHours();
      hourly.set(hour, (hourly.get(hour) ?? 0) + item.amount);
    }
  }
  return makeIncomeSeries(now, daily, hourly);
}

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
  const hourly = await repo.transactions.getHourlyIncome(new Date(year, month, day).getTime(), now.getTime() + 1);
  const incomeSeries = makeIncomeSeries(now,
    new Map(daily.map(({ date, income }) => [date, income])),
    new Map(hourly.map(({ hour, income }) => [hour, income])),
  );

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
    ...wallet, income, incomeSeries, bestDayIncome, assetSeries, earningsByCategory, earningsByGoal,
    depositCount: earningsByCategory.reduce((count, row) => count + row.depositCount, 0),
  };
}
