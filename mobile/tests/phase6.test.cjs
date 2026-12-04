const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { databaseName, guestScope, userScope } = require('../src/data/scope.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { createLifeBankService } = require('../src/services/life-bank.ts');
const { buildBreakdown, pickQuests } = require('../src/services/plans.ts');
const { dateIndex } = require('../src/services/date.ts');
const { openDatabase } = require('./sqlite.cjs');
const sample = require('../../life-bank-handoff/samples/goals.json');

const now = new Date(2026, 11, 4, 12);
async function setup(t, filename = ':memory:') {
  const db = openDatabase(filename);
  t.after(() => db.close());
  await migrateDatabase(db);
  const api = createLifeBankService(db, () => now);
  return { db, api, repo: createRepositories(db) };
}

test('T-27: seed inserts the canonical profile, goal, decomposition and first batch atomically once', async (t) => {
  const { api, repo, db } = await setup(t);
  assert.deepEqual(await api.seedDemo(), { created: true });
  const state = await api.load();
  assert.deepEqual({ name: state.profile.name, dailyMinutes: state.profile.dailyMinutes,
    abilityNote: state.profile.abilityNote }, {
    name: sample.profile.name, dailyMinutes: 45, abilityNote: sample.profile.ability_note,
  });
  assert.equal(state.goals.length, 1);
  assert.equal(state.goals[0].title, sample.goal.title);
  assert.equal(state.goals[0].category, sample.goal.category);
  assert.deepEqual(JSON.parse(state.goals[0].breakdown),
    buildBreakdown(sample.goal.title, sample.goal.category, sample.profile.ability_note));
  assert.deepEqual(state.quests.map(({ title, reward }) => [title, reward]),
    pickQuests(sample.goal.category, 45, dateIndex(state.date)).map(({ title, reward }) => [title, reward]));
  assert.ok(state.quests.length > 0 && state.quests.length <= 4);
  assert.equal(state.wallet.balance, 0);
  assert.deepEqual(await api.getTransactionHistory(), []);
  assert.deepEqual(await api.seedDemo(), { created: false });
  assert.equal((await repo.goals.list()).length, 1);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM quests')).count, state.quests.length);
});

test('T-27: existing goals block seed and an existing profile is preserved', async (t) => {
  const { api, repo } = await setup(t);
  await api.saveProfile({ name: '本人', abilityNote: '既存メモ', dailyMinutes: '60' });
  await api.createGoal({ title: '本人の目標', category: 'その他', deadline: '' });
  const before = await api.load();
  assert.deepEqual(await api.seedDemo(), { created: false });
  assert.deepEqual(await api.load(), before);
  await repo.quests.removeForGoal(before.goals[0].id);
  await repo.goals.remove(before.goals[0].id);
  assert.deepEqual(await api.seedDemo(), { created: true });
  assert.equal((await api.load()).profile.name, '本人');
});

test('T-27: concurrent seed calls create one sample and failed insertion rolls back every row', async (t) => {
  const { api, db } = await setup(t);
  await db.execAsync(`CREATE TRIGGER fail_sample BEFORE INSERT ON quests
    BEGIN SELECT RAISE(ABORT, 'sample quest failure'); END;`);
  await assert.rejects(api.seedDemo(), /sample quest failure/);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM profile')).count, 0);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM goals')).count, 0);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM quests')).count, 0);
  await db.execAsync('DROP TRIGGER fail_sample');
  assert.deepEqual(await Promise.all([api.seedDemo(), api.seedDemo()]), [{ created: true }, { created: false }]);
});

test('T-28: reset clears all six tables, timer and energy; empty state survives reopening', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'life-bank-reset-'));
  const filename = join(directory, 'life-bank.db');
  const { api, db, repo } = await setup(t, filename);
  await api.seedDemo();
  await api.simulateHealth({ steps: 100, runKm: 1, sleepHours: 8 });
  const mission = (await api.load()).quests[0];
  await api.startFocusTimer(mission.id);
  await api.setEnergyMode('high');
  await repo.transactions.append({ refKey: 'legacy:deposit', type: 'deposit', amount: 800,
    label: '旧入金', createdAt: now.getTime() });
  await db.runAsync('INSERT INTO purchases (item_key, name, price, created_at) VALUES (?, ?, ?, ?)',
    'plant-set', '観葉植物セット', 800, now.getTime());
  await repo.transactions.append({ refKey: 'purchase:1', type: 'purchase', amount: -800,
    label: '観葉植物セット', createdAt: now.getTime() });
  await api.resetDemo();
  assert.equal(await api.getFocusTimer(), null);
  assert.deepEqual(await db.getAllAsync("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name IN ('profile','goals','quests','transactions','purchases','health_sim') ORDER BY name"),
    ['goals', 'health_sim', 'profile', 'purchases', 'quests', 'transactions'].map((name) => ({ name })));
  for (const table of ['profile', 'goals', 'quests', 'transactions', 'purchases', 'health_sim']) {
    assert.equal((await db.getFirstAsync(`SELECT COUNT(*) AS count FROM ${table}`)).count, 0);
  }
  assert.equal((await db.getFirstAsync("SELECT COUNT(*) AS count FROM sqlite_sequence WHERE name IN ('goals', 'quests', 'transactions', 'purchases')")).count, 0);
  const state = await api.load();
  assert.equal(state.goals.length, 0);
  assert.equal(state.quests.length, 0);
  assert.equal(state.wallet.balance, 0);
  assert.equal(state.history.length, 0);
  assert.equal(state.energyMode, 'normal');
  assert.deepEqual(state.health, { steps: 0, runKm: 0, sleepHours: 0 });
  assert.deepEqual((await api.getStore()).purchases, []);
  await api.resetDemo();
  const reopened = openDatabase(filename);
  t.after(() => reopened.close());
  await migrateDatabase(reopened);
  assert.equal((await createLifeBankService(reopened, () => now).load()).wallet.balance, 0);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
});

test('T-28: a failed reset rolls back data and leaves the timer available', async (t) => {
  const { api, db, repo } = await setup(t);
  await api.seedDemo();
  const mission = (await api.load()).quests[0];
  const timer = await api.startFocusTimer(mission.id);
  await repo.transactions.append({ refKey: 'existing', type: 'deposit', amount: 100,
    label: '既存', createdAt: now.getTime() });
  await db.execAsync(`CREATE TRIGGER fail_reset BEFORE DELETE ON transactions
    BEGIN SELECT RAISE(ABORT, 'reset failure'); END;`);
  await assert.rejects(api.resetDemo(), /reset failure/);
  assert.equal((await api.load()).goals.length, 1);
  assert.equal((await api.load()).wallet.balance, 100);
  assert.equal((await api.getFocusTimer()).id, timer.id);
  await db.execAsync('DROP TRIGGER fail_reset');
});

test('T-27/T-28: seed and reset affect only the selected account database', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'life-bank-scope-phase6-'));
  const guest = await setup(t, join(directory, databaseName(guestScope)));
  const a = await setup(t, join(directory, databaseName(userScope('11111111-1111-4111-8111-111111111111'))));
  const b = await setup(t, join(directory, databaseName(userScope('22222222-2222-4222-8222-222222222222'))));
  await guest.api.createGoal({ title: 'guest', category: 'その他', deadline: '' });
  assert.deepEqual(await a.api.seedDemo(), { created: true });
  await b.api.createGoal({ title: 'B', category: 'その他', deadline: '' });
  await a.api.resetDemo();
  assert.deepEqual((await guest.api.load()).goals.map((g) => g.title), ['guest']);
  assert.deepEqual((await b.api.load()).goals.map((g) => g.title), ['B']);
  assert.deepEqual((await a.api.load()).goals, []);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
});
