import type { SQLiteDatabase } from 'expo-sqlite';
import { membershipRules } from '../constants/membership.ts';

type Connection = Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>;

export type MembershipRow = {
  memberSuffix: string; tier: number; timezone: typeof membershipRules.timezone; monthCursor: number;
  graceMonth: number; recoveryCeiling: number; recoveryAfterId: number;
};
export type MembershipChangeRow = { id: number; fromTier: number; toTier: number; month: number };
export type MissionTimerRow = { key: string; questId: number; elapsedMs: number; paused: number; revision: number };

export function membershipRepository(db: Connection) {
  const qualifying = `FROM mission_activity a JOIN transactions t ON t.id = a.transaction_id
    WHERE a.voided = 0 AND t.type = 'deposit' AND t.amount > 0`;

  return {
    get: () => db.getFirstAsync<MembershipRow>(`SELECT substr(member_code, -4) AS memberSuffix, tier, timezone, month_cursor AS monthCursor,
      grace_month AS graceMonth, recovery_ceiling AS recoveryCeiling, recovery_after_id AS recoveryAfterId
      FROM membership WHERE id = 1`),
    save: (row: Omit<MembershipRow, 'memberSuffix'>) => db.runAsync(`INSERT INTO membership
      (id, member_code, tier, timezone, month_cursor, grace_month, recovery_ceiling, recovery_after_id)
      VALUES (1, upper(hex(randomblob(5))), ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET tier = excluded.tier,
      month_cursor = excluded.month_cursor, grace_month = excluded.grace_month,
      recovery_ceiling = excluded.recovery_ceiling, recovery_after_id = excluded.recovery_after_id`,
      row.tier, row.timezone, row.monthCursor, row.graceMonth, row.recoveryCeiling, row.recoveryAfterId),
    recordActivity: (ref: string, durationMs: number) => db.runAsync(`INSERT INTO mission_activity
      (transaction_id, duration_ms) SELECT id, ? FROM transactions WHERE ref_key = ?`, durationMs, ref),
    lifetime: async (through: number) => {
      const totals = await db.getFirstAsync<{ missions: number; durationMs: number }>(
        `SELECT COUNT(*) AS missions, COALESCE(SUM(a.duration_ms), 0) AS durationMs
         ${qualifying} AND t.created_at <= ?`, through);
      return totals ?? { missions: 0, durationMs: 0 };
    },
    monthTotals: async (start: number, end: number, afterId = 0) => {
      const totals = await db.getFirstAsync<{ missions: number; reward: number }>(
        `SELECT COUNT(*) AS missions, COALESCE(SUM(t.amount), 0) AS reward
         ${qualifying} AND t.created_at >= ? AND t.created_at < ? AND t.id > ?`, start, end, afterId);
      return totals ?? { missions: 0, reward: 0 };
    },
    watermark: async () => (await db.getFirstAsync<{ id: number }>(
      'SELECT COALESCE(MAX(id), 0) AS id FROM transactions'))?.id ?? 0,
    recordMonth: (month: number, from: number, to: number, earned: number, required: number) =>
      db.runAsync(`INSERT INTO membership_months
        (month, tier_before, tier_after, earned, required, rules_version) VALUES (?, ?, ?, ?, ?, ?)`,
        month, from, to, earned, required, membershipRules.version),
    recordChange: (from: number, to: number, month: number) => db.runAsync(`INSERT INTO membership_changes
      (tier_before, tier_after, month, rules_version) VALUES (?, ?, ?, ?)`, from, to, month, membershipRules.version),
    pendingChange: () => db.getFirstAsync<MembershipChangeRow>(`SELECT id, tier_before AS fromTier,
      tier_after AS toTier, month FROM membership_changes WHERE delivered = 0 ORDER BY id DESC LIMIT 1`),
    claimChange: async (id: number) => {
      const result = await db.runAsync('UPDATE membership_changes SET delivered = 1 WHERE id = ? AND delivered = 0', id);
      if (result.changes !== 1) return false;
      // For catch-up across several months, display the net rank's most recent change.
      await db.runAsync('UPDATE membership_changes SET delivered = 1 WHERE id < ? AND delivered = 0', id);
      return true;
    },
  };
}

export function missionTimerRepository(db: Connection) {
  return {
    get: () => db.getFirstAsync<MissionTimerRow>(`SELECT session_key AS key, quest_id AS questId,
      elapsed_ms AS elapsedMs, paused, revision FROM mission_timer WHERE id = 1`),
    start: (questId: number) => db.runAsync(`INSERT INTO mission_timer
      (id, session_key, quest_id, elapsed_ms, paused) VALUES (1, lower(hex(randomblob(16))), ?, 0, 0)`, questId),
    checkpoint: (key: string, elapsedMs: number, paused: boolean) => db.runAsync(`UPDATE mission_timer
      SET elapsed_ms = ?, paused = ?, revision = revision + 1 WHERE id = 1 AND session_key = ?`,
      elapsedMs, Number(paused), key),
    clear: (key: string) => db.runAsync('DELETE FROM mission_timer WHERE id = 1 AND session_key = ?', key),
  };
}
