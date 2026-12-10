import type { SQLiteDatabase } from 'expo-sqlite';

import type { Goal, GoalStatus, HealthSim, LedgerTotals, Profile, Purchase, Quest, QuestStatus, WalletTransaction } from './models';
import { deriveCompletionType } from './completion.ts';
import { membershipRepository, missionTimerRepository } from './membership-repository.ts';

type QueryConnection = Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>;
type NewTransaction = Omit<WalletTransaction, 'id' | 'category'> & { category?: string };
type NewQuest = Omit<Quest, 'id' | 'status' | 'completedAt' | 'targetKm' | 'completionType'> & {
  targetKm?: number | null; completionType?: Quest['completionType'];
};
const questColumns = `id, goal_id AS goalId, title, detail, skill, minutes, reward, kind, energy,
  completion_type AS completionType, target_km AS targetKm, status, quest_date AS questDate,
  created_at AS createdAt, completed_at AS completedAt, coach_mission_id AS coachMissionId`;
const goalColumns = 'id, title, category, start_date AS startDate, deadline, status, breakdown, created_at AS createdAt';

export function createRepositories(db: QueryConnection) {
  return {
    membership: membershipRepository(db),
    missionTimer: missionTimerRepository(db),
    async clearAll(): Promise<void> {
      for (const table of ['coach_draft', 'mission_activity', 'mission_timer', 'membership_changes', 'membership_months',
        'membership', 'quests', 'goals', 'profile', 'transactions', 'purchases', 'health_sim']) {
        await db.runAsync(`DELETE FROM ${table}`);
      }
      await db.runAsync("DELETE FROM sqlite_sequence WHERE name IN ('goals', 'quests', 'transactions', 'purchases')");
    },
    coachDraft: {
      get: () => db.getFirstAsync<{ payload: string }>('SELECT payload FROM coach_draft WHERE id = 1'),
      put: (payload: string) => db.runAsync(
        'INSERT INTO coach_draft(id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload', payload,
      ),
      remove: () => db.runAsync('DELETE FROM coach_draft'),
    },
    profile: {
      get: () => db.getFirstAsync<Profile>(
        `SELECT id, name, ability_note AS abilityNote, daily_minutes AS dailyMinutes,
                created_at AS createdAt
         FROM profile WHERE id = 1`,
      ),
      save: ({ name, abilityNote, dailyMinutes }: Pick<Profile, 'name' | 'abilityNote' | 'dailyMinutes'>) =>
        db.runAsync(
          `INSERT INTO profile (id, name, ability_note, daily_minutes) VALUES (1, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, ability_note = excluded.ability_note,
             daily_minutes = excluded.daily_minutes`,
          name, abilityNote, dailyMinutes,
        ),
    },
    goals: {
      list: () => db.getAllAsync<Goal>(
        `SELECT ${goalColumns} FROM goals ORDER BY id`,
      ),
      find: (id: number) => db.getFirstAsync<Goal>(
        `SELECT ${goalColumns} FROM goals WHERE id = ?`, id,
      ),
      create: ({ title, category, startDate = '', deadline, breakdown, createdAt }:
        Omit<Goal, 'id' | 'status' | 'startDate'> & { startDate?: string }) =>
        db.runAsync(
          'INSERT INTO goals (title, category, start_date, deadline, breakdown, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          title, category, startDate, deadline, breakdown, createdAt,
        ),
      setCoachBreakdown: (id: number, deadline: string, breakdown: string) =>
        db.runAsync('UPDATE goals SET deadline = ?, breakdown = ? WHERE id = ?', deadline, breakdown, id),
      setStatus: (id: number, status: GoalStatus) =>
        db.runAsync('UPDATE goals SET status = ? WHERE id = ?', status, id),
      remove: (id: number) => db.runAsync('DELETE FROM goals WHERE id = ?', id),
    },
    quests: {
      listForDate: (date: string) => db.getAllAsync<Quest>(
        `SELECT ${questColumns} FROM quests WHERE (
          quest_date = ? OR (coach_mission_id IS NOT NULL AND quest_date < ? AND status IN ('todo', 'active'))
        ) AND (coach_mission_id IS NULL OR EXISTS (SELECT 1 FROM goals WHERE goals.id = quests.goal_id AND goals.status = 'active'))
        ORDER BY id`, date, date,
      ),
      listCoachForGoal: (id: number) => db.getAllAsync<Quest>(
        `SELECT ${questColumns} FROM quests WHERE goal_id = ? AND coach_mission_id IS NOT NULL ORDER BY id`, id,
      ),
      updateCoach: (id: number, quest: NewQuest) => db.runAsync(
        `UPDATE quests SET title = ?, detail = ?, skill = ?, minutes = ?, reward = ?, kind = ?, energy = ?,
          completion_type = ?, quest_date = ? WHERE id = ? AND status = 'todo' AND coach_mission_id IS NOT NULL`,
        quest.title, quest.detail, quest.skill, quest.minutes, quest.reward, quest.kind, quest.energy,
        quest.completionType ?? 'instant', quest.questDate, id,
      ),
      removeCoach: (id: number) => db.runAsync("DELETE FROM quests WHERE id = ? AND status = 'todo' AND coach_mission_id IS NOT NULL", id),
      find: (id: number) => db.getFirstAsync<Quest>(`SELECT ${questColumns} FROM quests WHERE id = ?`, id),
      findTwoMinute: (title: string) => db.getFirstAsync<Quest>(
        `SELECT ${questColumns} FROM quests WHERE kind = 'start2' AND title = ? ORDER BY id LIMIT 1`, title,
      ),
      create: ({ goalId, title, detail, skill, minutes, reward, kind, energy, targetKm = null, completionType, questDate, createdAt, coachMissionId = null }: NewQuest) =>
        db.runAsync(
          `INSERT INTO quests (goal_id, title, detail, skill, minutes, reward, kind, energy, completion_type, target_km, quest_date, created_at, coach_mission_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          goalId, title, detail, skill, minutes, reward, kind, energy,
          completionType ?? deriveCompletionType(kind, title, detail), targetKm, questDate, createdAt, coachMissionId,
        ),
      setStatus: (id: number, status: QuestStatus, completedAt: number | null = null) =>
        db.runAsync('UPDATE quests SET status = ?, completed_at = ? WHERE id = ?', status, completedAt, id),
      removeForGoal: (id: number) => db.runAsync('DELETE FROM quests WHERE goal_id = ?', id),
      getProgress: () => db.getAllAsync<{ goalId: number; total: number; done: number; earned: number }>(
        `SELECT goal_id AS goalId, COUNT(*) AS total, SUM(status = 'done') AS done,
                SUM(CASE WHEN status = 'done' THEN reward ELSE 0 END) AS earned
         FROM quests WHERE goal_id IS NOT NULL GROUP BY goal_id`,
      ),
      getSkillProgress: (goalId: number) => db.getAllAsync<{ skill: string; total: number; done: number }>(
        `SELECT skill, COUNT(*) AS total, SUM(status = 'done') AS done
         FROM quests WHERE goal_id = ? GROUP BY skill`, goalId,
      ),
      countCompletedBetween: async (start: number, end: number) => {
        const row = await db.getFirstAsync<{ count: number }>(
          "SELECT COUNT(*) AS count FROM quests WHERE status = 'done' AND completed_at >= ? AND completed_at < ?",
          start, end,
        );
        return row?.count ?? 0;
      },
    },
    transactions: {
      hasRef: async (refKey: string) => !!await db.getFirstAsync<{ id: number }>('SELECT id FROM transactions WHERE ref_key = ?', refKey),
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
      incomeBetween: async (start: number, end: number) => {
        const row = await db.getFirstAsync<{ income: number }>(
          'SELECT COALESCE(SUM(amount), 0) AS income FROM transactions WHERE amount > 0 AND created_at >= ? AND created_at < ?',
          start, end,
        );
        return row?.income ?? 0;
      },
      getDailyTotals: () => db.getAllAsync<{ date: string; income: number; net: number }>(
        `SELECT date(created_at / 1000.0, 'unixepoch', 'localtime') AS date,
                SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS income, SUM(amount) AS net
         FROM transactions GROUP BY date ORDER BY date`,
      ),
      getHourlyIncome: (start: number, end: number) => db.getAllAsync<{ hour: number; income: number }>(
        `SELECT CAST(strftime('%H', created_at / 1000.0, 'unixepoch', 'localtime') AS INTEGER) AS hour,
                SUM(amount) AS income FROM transactions
         WHERE type = 'deposit' AND amount > 0 AND created_at >= ? AND created_at < ?
         GROUP BY hour`, start, end,
      ),
      getCategoryEarnings: () => db.getAllAsync<{ category: string; earned: number; depositCount: number }>(
        `SELECT category, SUM(amount) AS earned, COUNT(*) AS depositCount
         FROM transactions WHERE amount > 0 GROUP BY category ORDER BY earned DESC, category`,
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
      save: ({ steps, runKm, sleepHours, simDate, updatedAt }: Omit<HealthSim, 'id'>) => db.runAsync(
        `INSERT INTO health_sim (id, steps, run_km, sleep_hours, sim_date, updated_at)
         VALUES (1, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET steps = excluded.steps, run_km = excluded.run_km,
           sleep_hours = excluded.sleep_hours, sim_date = excluded.sim_date, updated_at = excluded.updated_at`,
        steps, runKm, sleepHours, simDate, updatedAt,
      ),
    },
  };
}
