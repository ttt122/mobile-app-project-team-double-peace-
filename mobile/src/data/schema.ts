import type { SQLiteDatabase } from 'expo-sqlite';
import { deriveCompletionType } from './completion.ts';
import type { QuestKind } from './models';
import { maxMissionActivityMs, membershipRules } from '../constants/membership.ts';

const SCHEMA_VERSION = 7;
const timestampDefault = "(CAST(unixepoch('subsec') * 1000 AS INTEGER))";

const schemaV3 = `
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    name TEXT NOT NULL DEFAULT '',
    ability_note TEXT NOT NULL DEFAULT '',
    daily_minutes INTEGER NOT NULL DEFAULT 60,
    created_at INTEGER NOT NULL DEFAULT ${timestampDefault}
  );

  CREATE TABLE goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'その他',
    start_date TEXT NOT NULL DEFAULT '',
    deadline TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'archived')),
    breakdown TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL DEFAULT ${timestampDefault}
  );

  CREATE TABLE quests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    goal_id INTEGER,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    skill TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 10,
    reward INTEGER NOT NULL DEFAULT 100,
    kind TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'micro', 'start2', 'health', 'rest')),
    completion_type TEXT NOT NULL DEFAULT 'instant' CHECK (completion_type IN ('instant', 'duration', 'distance')),
    energy TEXT NOT NULL DEFAULT 'any' CHECK (energy IN ('low', 'normal', 'high', 'any')),
    target_km REAL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'active', 'done', 'skipped')),
    quest_date TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT ${timestampDefault},
    completed_at INTEGER
  );

  CREATE TABLE transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref_key TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    label TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT ${timestampDefault},
    CHECK (
      typeof(amount) = 'integer' AND
      ((type = 'deposit' AND amount > 0) OR (type = 'purchase' AND amount < 0))
    )
  );

  CREATE TABLE purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_key TEXT NOT NULL,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT ${timestampDefault}
  );

  CREATE TABLE health_sim (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    steps INTEGER NOT NULL DEFAULT 0,
    run_km REAL NOT NULL DEFAULT 0,
    sleep_hours REAL NOT NULL DEFAULT 0,
    sim_date TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL DEFAULT ${timestampDefault}
  );
`;

const membershipSchema = `
  CREATE TABLE mission_activity (
    transaction_id INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
    duration_ms INTEGER NOT NULL CHECK (typeof(duration_ms) = 'integer' AND duration_ms BETWEEN 0 AND ${maxMissionActivityMs}),
    voided INTEGER NOT NULL DEFAULT 0 CHECK (voided IN (0, 1))
  );
  CREATE TABLE mission_timer (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    session_key TEXT NOT NULL,
    quest_id INTEGER NOT NULL,
    elapsed_ms INTEGER NOT NULL CHECK (typeof(elapsed_ms) = 'integer' AND elapsed_ms BETWEEN 0 AND ${maxMissionActivityMs}),
    paused INTEGER NOT NULL CHECK (paused IN (0, 1)),
    revision INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE membership (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    tier INTEGER NOT NULL CHECK (tier BETWEEN 0 AND 4),
    member_code TEXT NOT NULL,
    timezone TEXT NOT NULL CHECK (timezone = '${membershipRules.timezone}'),
    month_cursor INTEGER NOT NULL,
    grace_month INTEGER NOT NULL,
    recovery_ceiling INTEGER NOT NULL CHECK (recovery_ceiling BETWEEN 0 AND 4),
    recovery_after_id INTEGER NOT NULL
  );
  CREATE TABLE membership_months (
    month INTEGER PRIMARY KEY,
    tier_before INTEGER NOT NULL,
    tier_after INTEGER NOT NULL,
    earned INTEGER NOT NULL,
    required INTEGER NOT NULL,
    rules_version INTEGER NOT NULL
  );
  CREATE TABLE membership_changes (
    id INTEGER PRIMARY KEY,
    tier_before INTEGER NOT NULL,
    tier_after INTEGER NOT NULL,
    month INTEGER NOT NULL,
    rules_version INTEGER NOT NULL,
    delivered INTEGER NOT NULL DEFAULT 0 CHECK (delivered IN (0, 1))
  );
`;

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL');
  await db.withExclusiveTransactionAsync(async (transaction) => {
    const version = await transaction.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (version?.user_version === SCHEMA_VERSION) return;
    if (!version || ![0, 1, 2, 3, 4, 5, 6].includes(version.user_version)) {
      throw new Error(`Unsupported LIFE BANK database version: ${version?.user_version}`);
    }
    if (version.user_version === 0) {
      await transaction.execAsync(schemaV3);
    } else if (version.user_version < 3) {
      if (version.user_version === 1) {
        await transaction.execAsync(
          "ALTER TABLE quests ADD COLUMN completion_type TEXT NOT NULL DEFAULT 'instant' CHECK (completion_type IN ('instant', 'duration', 'distance'))",
        );
        const quests = await transaction.getAllAsync<{ id: number; kind: QuestKind; title: string; detail: string }>(
          'SELECT id, kind, title, detail FROM quests',
        );
        for (const quest of quests) {
          await transaction.runAsync('UPDATE quests SET completion_type = ? WHERE id = ?',
            deriveCompletionType(quest.kind, quest.title, quest.detail), quest.id);
        }
      }
      await transaction.execAsync("ALTER TABLE goals ADD COLUMN start_date TEXT NOT NULL DEFAULT ''");
    }
    if (version.user_version < 4) await transaction.execAsync(membershipSchema);
    if (version.user_version === 4) {
      await transaction.execAsync(`
        ALTER TABLE membership ADD COLUMN member_code TEXT NOT NULL DEFAULT '';
        UPDATE membership SET member_code = upper(hex(randomblob(5))) WHERE member_code = '';
      `);
    }
    if (version.user_version > 0 && version.user_version < 4) {
      // Legacy durations were never recorded. Only provable mission rewards qualify.
      await transaction.execAsync(`
        INSERT INTO mission_activity (transaction_id, duration_ms)
        SELECT t.id, 0 FROM transactions t
        JOIN quests q ON t.ref_key = 'quest:' || q.id || ':complete'
        WHERE q.status = 'done' AND t.type = 'deposit' AND t.amount > 0
          AND t.amount = q.reward AND t.created_at = q.completed_at
      `);
    }
    await transaction.execAsync(`
      CREATE TABLE IF NOT EXISTS coach_draft (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        payload TEXT NOT NULL
      );
    `);
    if (version.user_version < 6) await transaction.execAsync(`
      ALTER TABLE quests ADD COLUMN coach_mission_id TEXT;
      CREATE UNIQUE INDEX idx_quests_coach_mission ON quests(goal_id, coach_mission_id)
        WHERE coach_mission_id IS NOT NULL;
    `);
    await transaction.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}
