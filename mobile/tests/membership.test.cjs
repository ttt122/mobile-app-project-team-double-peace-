const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { createLifeBankService } = require('../src/services/life-bank.ts');
const { evaluateMembership, recordMembershipCompletion } = require('../src/services/membership.ts');
const { openDatabase } = require('./sqlite.cjs');

async function setup(t, date = '2026-12-10T01:00:00Z') {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let now = new Date(date);
  let elapsed = 0;
  let index = 0;
  const clock = () => now;
  const mono = () => elapsed;
  const api = createLifeBankService(db, clock, mono);

  async function mission({ minutes = 0, reward = 100 } = {}) {
    const title = minutes ? `${minutes}分間勉強する ${++index}` : `ノートを開く ${++index}`;
    await api.createQuest({ title, minutes: String(minutes || 1), reward: String(reward), goalId: null });
    const id = (await db.getFirstAsync('SELECT MAX(id) AS id FROM quests')).id;
    if (!minutes) return api.completeQuest(id);
    const timer = await api.startFocusTimer(id);
    elapsed += minutes * 60_000;
    return api.completeFocusTimer(timer.id);
  }

  return { db, api, clock, mono, mission, date: iso => { now = new Date(iso); },
    advance: ms => { elapsed += ms; }, read: async () => (await api.load()).membership };
}

test('T-40: exact mission and timer thresholds, BLACK maximum, and idempotent notification claim', async t => {
  const { api, mission, read, db } = await setup(t);
  const initial = await read();
  assert.equal(initial.tier, 'CLASSIC');
  assert.match(initial.memberSuffix, /^[0-9A-F]{4}$/);
  assert.equal((await read()).memberSuffix, initial.memberSuffix);
  assert.equal(initial.durationMs, 0);
  assert.equal(initial.monthly.deadline, '2026-12-31');
  assert.equal(initial.change, null);
  await mission({ minutes: 30 });
  for (let i = 0; i < 4; i += 1) await mission();
  assert.equal((await read()).tier, 'CLASSIC');
  await mission({ minutes: 30 });
  const silver = await read();
  assert.equal(silver.tier, 'SILVER');
  assert.equal(silver.durationMs, 60 * 60_000);
  assert.equal(silver.monthly.status, 'grace');
  assert.deepEqual(await Promise.all([api.claimMembershipChange(silver.change.id), api.claimMembershipChange(silver.change.id)]),
    [true, false]);
  assert.equal((await read()).change, null);
  await mission({ minutes: 60 });
  assert.equal((await read()).tier, 'SILVER');
  for (let i = 0; i < 3; i += 1) await mission();
  assert.equal((await read()).tier, 'GOLD');
  await mission({ minutes: 120 });
  for (let i = 0; i < 9; i += 1) await mission();
  assert.equal((await read()).tier, 'PLATINUM');
  await mission({ minutes: 160 });
  for (let i = 0; i < 10; i += 1) await mission();
  const black = await read();
  assert.equal(black.tier, 'BLACK');
  assert.equal(black.next, null);
  assert.equal(black.missions, 31);
  assert.equal(black.durationMs, 400 * 60_000);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS n FROM membership_changes')).n, 4);
});

test('T-40: an event promotes at most one tier even if past effort qualifies for several', async t => {
  const { db, mission, read } = await setup(t);
  for (let i = 0; i < 5; i += 1) await mission({ minutes: 80 });
  for (let i = 0; i < 25; i += 1) await mission();
  assert.equal((await read()).tier, 'BLACK');
  await db.runAsync('UPDATE membership SET tier = 0');
  assert.equal((await read()).tier, 'CLASSIC');
  await mission();
  assert.equal((await read()).tier, 'SILVER');
  assert.equal((await read()).tier, 'SILVER');
  await mission();
  assert.equal((await read()).tier, 'GOLD');
});

test('T-41: JST month rollover, grace, exact maintenance and recovery with fresh rewards', async t => {
  const { db, mission, date, read } = await setup(t, '2027-01-31T14:59:59Z');
  for (let i = 0; i < 4; i += 1) await mission();
  await mission({ minutes: 60 });
  assert.equal((await read()).tier, 'SILVER');
  assert.equal((await read()).monthly.status, 'grace');
  date('2027-01-31T15:00:00Z');
  const feb = await read();
  assert.equal(feb.monthly.earned, 0);
  assert.equal(feb.monthly.deadline, '2027-02-28');
  await mission({ reward: 500 });
  assert.equal((await read()).monthly.status, 'met');
  date('2027-02-28T15:00:00Z');
  assert.equal((await read()).tier, 'SILVER');
  await mission({ reward: 499 });
  date('2027-03-31T15:00:00Z');
  const downgraded = await read();
  assert.equal(downgraded.tier, 'CLASSIC');
  assert.equal(downgraded.missions, 7);
  assert.equal(downgraded.recovery.required, 500);
  assert.equal(downgraded.change.promotion, false);
  await mission({ reward: 490 });
  assert.equal((await read()).tier, 'CLASSIC');
  assert.equal((await read()).recovery.earned, 490);
  await mission({ reward: 10 });
  assert.equal((await read()).tier, 'SILVER');
  assert.equal((await read()).monthly.status, 'grace');
  assert.deepEqual(await db.getAllAsync('SELECT earned, required FROM membership_months ORDER BY month'),
    [{ earned: 500, required: 0 }, { earned: 500, required: 500 }, { earned: 499, required: 500 }]);
});

test('T-41: catch-up evaluates each skipped month once in order, including year rollover and leap February', async t => {
  const { db, api, date, mission, read } = await setup(t, '2027-12-31T14:59:59Z');
  for (let i = 0; i < 10; i += 1) await mission({ minutes: i < 2 ? 60 : 0 });
  assert.equal((await read()).tier, 'GOLD');
  date('2027-12-31T15:00:00Z');
  assert.equal((await read()).tier, 'GOLD');
  date('2028-02-02T12:00:00Z');
  assert.equal((await read()).monthly.deadline, '2028-02-29');
  assert.equal((await read()).tier, 'SILVER');
  date('2028-04-02T12:00:00Z');
  const [a, b] = await Promise.all([read(), read()]);
  assert.equal(a.tier, 'CLASSIC');
  assert.equal(b.tier, 'CLASSIC');
  assert.deepEqual(await db.getAllAsync('SELECT tier_before AS before, tier_after AS after FROM membership_months ORDER BY month'),
    [{ before: 2, after: 2 }, { before: 2, after: 1 }, { before: 1, after: 0 }, { before: 0, after: 0 }]);
  assert.equal((await api.load()).wallet.balance, 1000);
  date('2028-02-02T12:00:00Z');
  assert.equal((await read()).tier, 'CLASSIC');
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS n FROM membership_months')).n, 4);
});

test('T-42: only valid mission rewards qualify, including after quest deletion; reset clears membership', async t => {
  const { db, api, mission, read, clock } = await setup(t);
  const repo = createRepositories(db);
  await mission({ reward: 200 });
  await mission({ reward: 250 });
  await db.runAsync('UPDATE mission_activity SET voided = 1 WHERE transaction_id = 2');
  await db.runAsync('DELETE FROM quests WHERE id = 1');
  await repo.transactions.append({ refKey: 'manual:42', type: 'deposit', amount: 800, label: '手動', createdAt: clock().getTime() });
  await repo.transactions.append({ refKey: 'purchase:42', type: 'purchase', amount: -50, label: '購入', createdAt: clock().getTime() });
  await api.createQuest({ title: '重複', minutes: '1', reward: '20', goalId: null });
  const duplicate = (await db.getFirstAsync('SELECT MAX(id) AS id FROM quests')).id;
  await repo.transactions.append({ refKey: `quest:${duplicate}:complete`, type: 'deposit', amount: 20, label: '重複', createdAt: clock().getTime() });
  assert.equal(await api.completeQuest(duplicate), null);
  assert.equal((await read()).missions, 1);
  assert.equal((await read()).monthly.earned, 200);
  assert.equal((await api.load()).wallet.balance, 1220);
  for (const invalid of [-1, 0.5, NaN, 36_000_001]) {
    const membership = await evaluateMembership(repo.membership, clock());
    await assert.rejects(recordMembershipCompletion(repo.membership, membership, 'manual:42', invalid, clock()), RangeError);
  }
  await api.resetDemo();
  assert.equal((await read()).missions, 0);
  assert.equal((await read()).tier, 'CLASSIC');
});

test('T-42: saved timer resumes from verified time after interrupted process and ignores wall-clock changes', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'life-bank-membership-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'life-bank.db');
  let db = openDatabase(filename);
  let date = new Date('2026-12-10T01:00:00Z');
  let elapsed = 0;
  const service = () => createLifeBankService(db, () => date, () => elapsed);
  await migrateDatabase(db);
  const first = service();
  await first.createQuest({ title: '2分間作業する', minutes: '2', reward: '100', goalId: null });
  const quest = (await first.load()).quests[0];
  const handle = await first.startFocusTimer(quest.id);
  elapsed = 42_000;
  await first.checkpointFocusTimer();
  first.dispose();
  db.close();

  db = openDatabase(filename);
  t.after(() => db.close());
  await migrateDatabase(db);
  elapsed = 0;
  date = new Date('2027-01-10T01:00:00Z');
  const reopened = service();
  const timer = await reopened.getFocusTimer();
  assert.equal(timer.status, 'paused');
  assert.equal(timer.elapsedSeconds, 42);
  assert.equal(timer.mission.title, quest.title);
  assert.equal(await reopened.completeFocusTimer(handle.id), null);
  elapsed += 80_000;
  await assert.rejects(reopened.completeFocusTimer(timer.id), { code: 'timer-ineligible' });
  await assert.rejects(reopened.startFocusTimer(quest.id), { code: 'timer-open' });
  await reopened.resumeFocusTimer(timer.id);
  elapsed += 78_000;
  const deposits = await Promise.all([reopened.completeFocusTimer(timer.id), reopened.completeFocusTimer(timer.id)]);
  assert.deepEqual(deposits, [{ title: quest.title, amount: 100 }, null]);
  assert.equal((await reopened.load()).membership.durationMs, 120_000);
  const anotherUser = openDatabase();
  t.after(() => anotherUser.close());
  await migrateDatabase(anotherUser);
  assert.equal((await createLifeBankService(anotherUser).load()).membership.durationMs, 0);
});

test('T-43: v3 migration recognizes backed rewards and preserves balance without inventing duration', async t => {
  const db = openDatabase();
  t.after(() => db.close());
  await db.execAsync(`
    CREATE TABLE quests (id INTEGER PRIMARY KEY, goal_id INTEGER, status TEXT, reward INTEGER, completed_at INTEGER);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY, ref_key TEXT, type TEXT, amount INTEGER, created_at INTEGER);
    INSERT INTO quests(id, status, reward, completed_at) VALUES (2, 'done', 500, 5000), (3, 'done', 700, 6000);
    INSERT INTO transactions VALUES (1, 'quest:2:complete', 'deposit', 500, 5000),
      (2, 'quest:3:complete', 'deposit', 1, 6000), (3, 'manual:1', 'deposit', 300, 5000);
    PRAGMA user_version = 3;
  `);
  await migrateDatabase(db);
  await migrateDatabase(db);
  assert.deepEqual(await db.getAllAsync('SELECT transaction_id, duration_ms FROM mission_activity'), [{ transaction_id: 1, duration_ms: 0 }]);
  assert.equal((await createRepositories(db).transactions.getTotals()).balance, 801);
});
