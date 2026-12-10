const assert = require('node:assert/strict');
const test = require('node:test');

const { createRepositories } = require('../src/data/repositories.ts');
const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService, LifeBankInputError } = require('../src/services/life-bank.ts');
const { openDatabase } = require('./sqlite.cjs');

const sample = { steps: 8234, runKm: 1.2, sleepHours: 6.5 };
const zeros = { steps: 0, runKm: 0, sleepHours: 0 };
const today = '2026-12-01';

async function setup(t) {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let now = new Date(2026, 11, 1, 23, 59, 59, 999);
  const repo = createRepositories(db);
  const api = createLifeBankService(db, () => now);
  return { api, db, repo, now, setDate: (date) => { now = date; } };
}

test('T-23: simulated distance completes the example quest and credits its ledger reward', async (t) => {
  const { api, repo, now } = await setup(t);
  const id = await api.createHealthQuest(1);
  assert.deepEqual(await repo.quests.find(id), {
    id, goalId: null, title: '1km走る', detail: '', skill: '', minutes: 10, reward: 500,
    kind: 'health', completionType: 'distance', coachMissionId: null, energy: 'any', targetKm: 1, status: 'todo', questDate: today,
    createdAt: now.getTime(), completedAt: null,
  });
  assert.deepEqual(await api.simulateHealth(sample), {
    health: sample,
    deposits: [{ questId: id, title: '1km走る', amount: 500 }],
  });
  const state = await api.load();
  assert.deepEqual(state.health, sample);
  assert.equal(state.quests[0].status, 'done');
  assert.equal(state.quests[0].completedAt, now.getTime());
  assert.equal(state.wallet.balance, 500);
  assert.equal(state.todayIncome, 500);
  assert.equal(state.completedToday, 1);
  assert.deepEqual(state.history, [{
    id: 1, refKey: `quest:${id}:complete`, type: 'deposit', amount: 500, label: '1km走る',
    category: '', createdAt: now.getTime(),
  }]);
});

test('T-24 / T-25: increasing only steps and sleep leaves an unreached quest unpaid', async (t) => {
  const { api, repo, db, now } = await setup(t);
  const id = await api.createHealthQuest(2);
  assert.deepEqual((await api.simulateHealth(sample)).deposits, []);

  const updated = { ...sample, steps: 200_000, sleepHours: 24 };
  assert.deepEqual(await api.simulateHealth(updated), { health: updated, deposits: [] });
  assert.deepEqual(await api.getHealthSim(), updated);
  assert.deepEqual(await repo.health.get(), { id: 1, ...updated, simDate: today, updatedAt: now.getTime() });
  assert.deepEqual(await db.getFirstAsync('SELECT COUNT(*) AS count FROM health_sim'), { count: 1 });
  assert.equal((await repo.quests.find(id)).status, 'todo');
  assert.deepEqual(await api.getTransactionHistory(), []);
});

test('T-23 / T-25: only same-day health quests with a target are judged, including skipped quests', async (t) => {
  const { api, repo, now, setDate } = await setup(t);
  const previous = await api.createHealthQuest(0.1);
  setDate(new Date(now.getTime() + 1));
  const active = await api.createHealthQuest(1);
  await api.startQuest(active);
  const skipped = await api.createHealthQuest(1.2);
  await api.skipQuest(skipped);
  assert.equal(await api.completeQuest(skipped), null);
  const base = {
    goalId: null, title: 'Fixture', detail: '', skill: '', minutes: 5, reward: 25,
    energy: 'any', questDate: '2026-12-02', createdAt: now.getTime() + 1,
  };
  const noTarget = await repo.quests.create({ ...base, kind: 'health' });
  const otherKind = await repo.quests.create({ ...base, kind: 'normal', targetKm: 0.1 });
  const results = await Promise.all([api.simulateHealth(sample), api.simulateHealth(sample)]);
  assert.deepEqual(results.map(({ deposits }) => deposits.map(({ questId }) => questId)), [[active, skipped], []]);
  for (const id of [active, skipped]) assert.equal((await repo.quests.find(id)).status, 'done');
  for (const id of [previous, noTarget.lastInsertRowId, otherKind.lastInsertRowId]) {
    assert.equal((await repo.quests.find(id)).status, 'todo');
  }
  assert.equal((await api.getBankSummary()).balance, 1100);
  assert.equal((await api.getTransactionHistory()).length, 2);
});

test('T-25: rollover displays zeros and the next update replaces the singleton row', async (t) => {
  const { api, db, repo, now, setDate } = await setup(t);
  assert.deepEqual(await api.getHealthSim(), zeros);
  await api.simulateHealth(sample);
  const nextDay = new Date(now.getTime() + 1);
  setDate(nextDay);
  const id = await api.createHealthQuest(1);
  const state = await api.load();
  assert.equal(state.date, '2026-12-02');
  assert.deepEqual(state.health, zeros);
  assert.deepEqual(await api.getHealthSim(), zeros);
  assert.equal(state.quests.find((quest) => quest.id === id).status, 'todo');
  assert.equal((await repo.health.get()).simDate, today);
  assert.deepEqual(await api.getTransactionHistory(), []);

  await api.simulateHealth(zeros);
  assert.deepEqual(await repo.health.get(), { id: 1, ...zeros, simDate: state.date, updatedAt: nextDay.getTime() });
  assert.deepEqual(await db.getFirstAsync('SELECT COUNT(*) AS count FROM health_sim'), { count: 1 });
});

test('T-26: validates numeric bounds without changing stored health, quests, or ledger on invalid input', async (t) => {
  const { api, repo } = await setup(t);
  await api.simulateHealth(zeros);
  await api.simulateHealth({ steps: 200_000, runKm: 200, sleepHours: 24 });
  const saved = await repo.health.get();
  for (const [field, invalid] of [
    ['steps', [-1, 200_001, 1.5, '1']], ['runKm', [-1, 201, '1', NaN, Infinity]],
    ['sleepHours', [-1, 25, '1', NaN, Infinity]],
  ]) {
    for (const value of invalid) await assert.rejects(api.simulateHealth({ ...sample, [field]: value }), LifeBankInputError);
  }
  for (const target of [0, 0.099, 50.01, '1', NaN, Infinity]) {
    await assert.rejects(api.createHealthQuest(target), LifeBankInputError);
  }
  assert.deepEqual(await repo.health.get(), saved);
  assert.deepEqual(await repo.quests.listForDate(today), []);
  assert.deepEqual(await api.getTransactionHistory(), []);
});

test('T-23: quest creation applies the five-minute minimum and rounds duration and reward', async (t) => {
  const { api, repo } = await setup(t);
  await api.simulateHealth({ ...zeros, runKm: 200 });
  for (const [target, minutes, reward] of [[0.1, 5, 50], [1.251, 13, 626], [50, 500, 25_000]]) {
    const quest = await repo.quests.find(await api.createHealthQuest(target));
    assert.deepEqual(
      [quest.targetKm, quest.minutes, quest.reward, quest.goalId, quest.status],
      [target, minutes, reward, null, 'todo'],
    );
  }
  assert.deepEqual(await api.getTransactionHistory(), []);
});

test('T-25: an existing completion ref_key prevents a second credit for an eligible quest', async (t) => {
  const { api, repo, now } = await setup(t);
  const id = await api.createHealthQuest(1);
  const entry = {
    refKey: `quest:${id}:complete`, type: 'deposit', amount: 500, label: '1km走る', createdAt: now.getTime(),
  };
  await repo.transactions.append(entry);
  assert.deepEqual((await api.simulateHealth(sample)).deposits, []);
  assert.equal((await repo.quests.find(id)).status, 'done');
  assert.equal((await api.getBankSummary()).balance, 500);
  assert.equal((await api.getTransactionHistory()).length, 1);
});

test('T-23 / T-25: a failed automatic completion rolls back the input and all credits before retry', async (t) => {
  const { api, db, repo } = await setup(t);
  await api.simulateHealth(zeros);
  const first = await api.createHealthQuest(1);
  const second = await api.createHealthQuest(1.2);
  await db.execAsync(`CREATE TRIGGER reject_health_completion BEFORE UPDATE OF status ON quests
    WHEN NEW.id = ${second} AND NEW.status = 'done'
    BEGIN SELECT RAISE(ABORT, 'test health completion failure'); END;`);
  await assert.rejects(api.simulateHealth(sample), /test health completion failure/);
  assert.deepEqual(await api.getHealthSim(), zeros);
  assert.deepEqual(await api.getTransactionHistory(), []);
  for (const id of [first, second]) assert.equal((await repo.quests.find(id)).status, 'todo');
  await db.execAsync('DROP TRIGGER reject_health_completion');
  assert.deepEqual((await api.simulateHealth(sample)).deposits.map(({ questId }) => questId), [first, second]);
});
