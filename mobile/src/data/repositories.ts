import type { SQLiteDatabase } from 'expo-sqlite';

import type { Goal, HealthSim, LedgerTotals, Profile, Purchase, Quest, WalletTransaction } from './models';

type QueryConnection = Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>;
type NewTransaction = Omit<WalletTransaction, 'id' | 'category'> & { category?: string };

export function createRepositories(db: QueryConnection) {
  return {
    profile: {
      get: () => db.getFirstAsync<Profile>(
        `SELECT id, name, ability_note AS abilityNote, daily_minutes AS dailyMinutes,
                created_at AS createdAt
         FROM profile WHERE id = 1`,
      ),
    },
    goals: {
      list: () => db.getAllAsync<Goal>(
        'SELECT id, title, category, deadline, status, breakdown, created_at AS createdAt FROM goals ORDER BY id',
      ),
    },
    quests: {
      listForDate: (date: string) => db.getAllAsync<Quest>(
        `SELECT id, goal_id AS goalId, title, detail, skill, minutes, reward, kind, energy,
                target_km AS targetKm, status, quest_date AS questDate, created_at AS createdAt,
                completed_at AS completedAt
         FROM quests WHERE quest_date = ? ORDER BY id`,
        date,
      ),
    },
    transactions: {
      async append({ refKey, type, amount, label, category = '', createdAt }: NewTransaction): Promise<boolean> {
        const result = await db.runAsync(
          `INSERT INTO transactions (ref_key, type, amount, label, category, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(ref_key) DO NOTHING`,
          refKey,
          type,
          amount,
          label,
          category,
          createdAt,
        );
        return result.changes === 1;
      },
      listRecent: () => db.getAllAsync<WalletTransaction>(
        `SELECT id, ref_key AS refKey, type, amount, label, category, created_at AS createdAt
         FROM transactions ORDER BY created_at DESC, id DESC LIMIT 200`,
      ),
      async getTotals(): Promise<LedgerTotals> {
        const totals = await db.getFirstAsync<LedgerTotals>(
          `SELECT COALESCE(SUM(amount), 0) AS balance,
                  COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS totalEarned,
                  COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS totalSpent
           FROM transactions`,
        );
        if (!totals) throw new Error('SQLite did not return ledger totals');
        return totals;
      },
    },
    purchases: {
      list: () => db.getAllAsync<Purchase>(
        'SELECT id, item_key AS itemKey, name, price, created_at AS createdAt FROM purchases ORDER BY id',
      ),
    },
    health: {
      get: () => db.getFirstAsync<HealthSim>(
        `SELECT id, steps, run_km AS runKm, sleep_hours AS sleepHours,
                sim_date AS simDate, updated_at AS updatedAt
         FROM health_sim WHERE id = 1`,
      ),
    },
  };
}
