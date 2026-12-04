const assert = require('node:assert/strict');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { createLifeBankService, LifeBankInputError, MissionCompletionError } = require('../src/services/life-bank.ts');
const { openDatabase } = require('./sqlite.cjs');

async function setup(t) {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  return { db, api: createLifeBankService(db, () => new Date(2026, 11, 4, 12)), repo: createRepositories(db) };
}

test('invalid persisted rewards cannot produce a completion without a valid deposit', async (t) => {
  const { api, db, repo } = await setup(t);
  const { lastInsertRowId: id } = await repo.quests.create({ goalId: null, title: '壊れた行', detail: '',
    skill: '', kind: 'normal', energy: 'any', minutes: 1, reward: 0, questDate: '2026-12-04', createdAt: 1 });
  await assert.rejects(api.completeQuest(id), LifeBankInputError);
  assert.equal((await repo.quests.find(id)).status, 'todo');
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM transactions')).count, 0);
});

test('health input remains date-bound, self-reported, and one update may reward several distinct rows', async (t) => {
  const { api, repo } = await setup(t);
  await api.simulateHealth({ steps: 1, runKm: 2, sleepHours: 1 });
  const first = await api.createHealthQuest(1);
  const second = await api.createHealthQuest(1);
  await api.skipQuest(second);
  assert.equal((await api.load()).wallet.balance, 0); // Creation does not consume an older input.
  await assert.rejects(api.completeQuest(first), (error) =>
    error instanceof MissionCompletionError && error.code === 'distance-required');
  const result = await api.simulateHealth({ steps: 1, runKm: 2, sleepHours: 1 });
  assert.deepEqual(result.deposits.map((row) => row.questId), [first, second]);
  assert.equal((await api.load()).wallet.balance, 1000);
  assert.deepEqual((await api.simulateHealth({ steps: 2, runKm: 2, sleepHours: 2 })).deposits, []);
  assert.equal((await repo.quests.find(second)).status, 'done');
});

test('reset serializes with pending health rewards and leaves no partial ledger entries', async (t) => {
  const { api, db } = await setup(t);
  await api.createHealthQuest(1);
  const update = api.simulateHealth({ steps: 1, runKm: 1, sleepHours: 1 });
  const reset = api.resetDemo();
  await Promise.all([update, reset]);
  assert.equal((await api.load()).wallet.balance, 0);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM transactions')).count, 0);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM health_sim')).count, 0);
});
