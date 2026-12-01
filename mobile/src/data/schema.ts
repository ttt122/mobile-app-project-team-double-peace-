import type { SQLiteDatabase } from 'expo-sqlite';

const SCHEMA_VERSION = 1;
const timestampDefault = "(CAST(unixepoch('subsec') * 1000 AS INTEGER))";

const schemaV1 = `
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

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL');
  await db.withExclusiveTransactionAsync(async (transaction) => {
    const version = await transaction.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (version?.user_version === SCHEMA_VERSION) return;
    if (version?.user_version !== 0) {
      throw new Error(`Unsupported LIFE BANK database version: ${version?.user_version}`);
    }
    await transaction.execAsync(schemaV1);
    await transaction.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}
