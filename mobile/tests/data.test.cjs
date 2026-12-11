const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createRepositories } = require('../src/data/repositories.ts');

const { openDatabase } = require('./sqlite.cjs');

function deposit(id, amount) {
  return {
    refKey: `quest:${id}:complete`,
    type: 'deposit',
    amount,
    label: 'テストクエスト',
    category: '技術・キャリア',
    createdAt: 1796122020000 + id,
  };
}

test('migration creates the application tables and can run again without losing rows', async (t) => {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  const repositories = createRepositories(db);
  const tables = await db.getAllAsync(
    "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  assert.deepEqual(tables.map(({ name }) => name), [
    'coach_draft', 'goals', 'health_sim', 'membership', 'membership_changes', 'membership_months',
    'mission_activity', 'mission_timer', 'profile', 'purchases', 'quests', 'transactions',
  ]);
  assert.equal(await repositories.profile.get(), null);
  assert.equal(await repositories.health.get(), null);
  assert.deepEqual(await repositories.goals.list(), []);
  assert.deepEqual(await repositories.quests.listForDate('2026-12-01'), []);
  assert.deepEqual(await repositories.purchases.list(), []);
  assert.deepEqual(await repositories.transactions.getTotals(), {
    balance: 0, totalEarned: 0, totalSpent: 0,
  });

  await db.runAsync('INSERT INTO profile DEFAULT VALUES');
  await migrateDatabase(db);
  const profile = await repositories.profile.get();
  assert.equal(profile.id, 1);
  assert.equal(profile.dailyMinutes, 60);
  assert.ok(profile.createdAt > 0);
  await assert.rejects(db.runAsync('INSERT INTO profile (id) VALUES (2)'), /CHECK constraint/);
  assert.deepEqual(await db.getFirstAsync('PRAGMA user_version'), { user_version: 7 });
});

test('migration preserves v2 goals and deadlines when adding the optional start date', async (t) => {
  const db = openDatabase();
  t.after(() => db.close());
  await db.execAsync(`
    CREATE TABLE goals (id INTEGER PRIMARY KEY, title TEXT, category TEXT, deadline TEXT,
      status TEXT, breakdown TEXT, created_at INTEGER);
    CREATE TABLE quests (id INTEGER PRIMARY KEY, goal_id INTEGER, status TEXT, reward INTEGER, completed_at INTEGER);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY, amount INTEGER, ref_key TEXT, type TEXT, created_at INTEGER);
    INSERT INTO goals VALUES (42, '以前の目標', 'その他', '2026-12-31', 'active', '{}', 0);
    PRAGMA user_version = 2;
  `);
  await migrateDatabase(db);
  await migrateDatabase(db);
  const goal = await createRepositories(db).goals.find(42);
  assert.equal(goal.startDate, '');
  assert.equal(goal.deadline, '2026-12-31');
});

test('ref_key uniqueness prevents a second ledger entry after reopening the database', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'life-bank-test-'));
  let restarted;
  t.after(() => {
    restarted?.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const filename = join(directory, 'life-bank.db');
  const first = openDatabase(filename);
  try {
    await migrateDatabase(first);
    assert.equal(await createRepositories(first).transactions.append(deposit(1, 10)), true);
  } finally {
    first.close();
  }

  restarted = openDatabase(filename);
  await migrateDatabase(restarted);
  const ledger = createRepositories(restarted).transactions;
  assert.equal(await ledger.append(deposit(1, 999)), false);
  await assert.rejects(
    restarted.runAsync(
      "INSERT INTO transactions (ref_key, type, amount, label) VALUES (?, 'deposit', 20, 'duplicate')",
      'quest:1:complete',
    ),
    /UNIQUE constraint/,
  );
  assert.equal((await ledger.listRecent()).length, 1);
  assert.deepEqual(await ledger.getTotals(), { balance: 10, totalEarned: 10, totalSpent: 0 });
});

test('totals use the full ledger, including purchases and rows beyond visible history', async (t) => {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  const ledger = createRepositories(db).transactions;
  for (const [i, amount] of [10, 50, 200, 500].entries()) {
    assert.equal(await ledger.append(deposit(i + 1, amount)), true);
  }
  assert.deepEqual(await ledger.getTotals(), { balance: 760, totalEarned: 760, totalSpent: 0 });

  for (let id = 5; id <= 201; id++) {
    await ledger.append(deposit(id, 10));
  }
  await ledger.append({
    refKey: 'purchase:1',
    type: 'purchase',
    amount: -800,
    label: '観葉植物セット',
    createdAt: deposit(201, 10).createdAt,
  });
  const history = await ledger.listRecent();
  assert.equal(history.length, 200);
  assert.equal(history[0].refKey, 'purchase:1');
  assert.equal(history.at(-1).refKey, 'quest:3:complete');
  assert.deepEqual(await ledger.getTotals(), { balance: 1930, totalEarned: 2730, totalSpent: 800 });
  await assert.rejects(ledger.append(deposit(202, -10)), /CHECK constraint/);
  await assert.rejects(ledger.append(deposit(203, 1.5)), /CHECK constraint/);
});
