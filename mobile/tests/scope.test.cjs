const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');

const { databaseName, guestScope, scopeKey, userScope } = require('../src/data/scope.ts');
const { migrateDatabase } = require('../src/data/schema.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { createLifeBankService, LifeBankScopeError } = require('../src/services/life-bank.ts');
const { openDatabase } = require('./sqlite.cjs');

const userA = userScope('11111111-1111-4111-8111-111111111111');
const userB = userScope('22222222-2222-4222-8222-222222222222');
const now = () => new Date(2026, 11, 4, 12);

test('guest legacy database and two account databases retain separate goals, ledger, purchases and health', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'life-bank-scope-'));
  async function open(scope) {
    const db = openDatabase(join(directory, databaseName(scope)));
    await migrateDatabase(db);
    return { db, api: createLifeBankService(db, now) };
  }

  const guest = await open(guestScope);
  const a = await open(userA);
  const b = await open(userB);
  t.after(() => { guest.db.close(); a.db.close(); b.db.close(); });
  assert.equal(databaseName(guestScope), 'life-bank.db');
  assert.notEqual(scopeKey(userA), scopeKey(userB));
  await guest.api.createGoal({ title: 'guest goal', category: 'その他', deadline: '' });
  await a.api.createGoal({ title: 'A goal', category: 'その他', deadline: '' });
  await b.api.createGoal({ title: 'B goal', category: 'その他', deadline: '' });
  await a.api.simulateHealth({ steps: 100, runKm: 1, sleepHours: 8 });
  await b.api.simulateHealth({ steps: 20, runKm: 2, sleepHours: 6 });
  await a.api.createHealthQuest(1);
  const aHealth = await a.api.simulateHealth({ steps: 100, runKm: 1, sleepHours: 8 });
  assert.equal(aHealth.deposits.length, 1);
  assert.equal((await a.api.load()).wallet.balance, 500);
  assert.equal((await b.api.load()).wallet.balance, 0);
  assert.equal((await guest.api.load()).wallet.balance, 0);
  await a.api.createQuest({ title: 'A instant', minutes: '1', reward: '300', goalId: null });
  const aQuest = (await a.api.load()).quests.find((q) => q.title === 'A instant');
  await a.api.completeQuest(aQuest.id);
  const aRepo = createRepositories(a.db);
  await a.db.runAsync('INSERT INTO purchases (item_key, name, price, created_at) VALUES (?, ?, ?, ?)',
    'plant-set', '観葉植物セット', 800, now().getTime());
  await aRepo.transactions.append({ refKey: 'purchase:1', type: 'purchase', amount: -800,
    label: '観葉植物セット', createdAt: now().getTime() });
  const aState = await a.api.load();
  assert.equal(aState.goals.length, 1);
  assert.equal(aState.health.runKm, 1);
  assert.ok(aState.history.length >= 2);
  assert.equal((await a.api.getStore()).purchases.length, 1);
  assert.equal((await b.api.getStore()).purchases.length, 0);
  assert.equal((await guest.api.getStore()).purchases.length, 0);
  assert.deepEqual((await b.api.load()).goals.map((g) => g.title), ['B goal']);
  assert.deepEqual((await guest.api.load()).goals.map((g) => g.title), ['guest goal']);
  assert.equal((await b.api.load()).health.runKm, 2);

  const reopened = await open(userA);
  t.after(() => reopened.db.close());
  assert.deepEqual((await reopened.api.load()).goals.map((g) => g.title), ['A goal']);
  assert.equal((await reopened.api.getStore()).purchases.length, 1);
  assert.equal((await reopened.api.load()).wallet.balance, aState.wallet.balance);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
});

test('account identifiers cannot escape the database directory and disposed services reject new work', async (t) => {
  assert.throws(() => userScope('../guest.db'));
  assert.throws(() => userScope('somebody@example.com'));
  assert.equal(databaseName(userScope(userA.userId.toUpperCase())), databaseName(userA));
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  const api = createLifeBankService(db, now);
  api.dispose();
  await assert.rejects(api.createGoal({ title: 'late', category: 'その他', deadline: '' }), LifeBankScopeError);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM goals')).count, 0);
});
