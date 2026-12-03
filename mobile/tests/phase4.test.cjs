const assert = require('node:assert/strict');
const test = require('node:test');

const { storeItems } = require('../src/constants/store-items.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService, LifeBankInputError, StoreBalanceError } = require('../src/services/life-bank.ts');
const { buildBreakdown } = require('../src/services/plans.ts');
const { openDatabase } = require('./sqlite.cjs');

const tech = '技術・キャリア';
const language = '英語・語学';

async function setup(t) {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let now = new Date(2026, 1, 1, 12);
  const repo = createRepositories(db);
  const api = createLifeBankService(db, () => now);
  return { api, db, repo, now, setDate: (date) => { now = date; } };
}

function ledgerRow(repo, id, amount, createdAt, category = '') {
  return repo.transactions.append({
    refKey: amount > 0 ? `quest:${id}:complete` : `purchase:${id}`,
    type: amount > 0 ? 'deposit' : 'purchase', amount, category, label: `Fixture ${id}`, createdAt,
  });
}

async function assertLedgerBalance(api, db, expected) {
  const row = await db.getFirstAsync('SELECT COALESCE(SUM(amount), 0) AS balance FROM transactions');
  assert.equal(row.balance, expected);
  assert.equal((await api.getBankSummary()).balance, expected);
  assert.equal((await api.getStore()).balance, expected);
  assert.equal((await api.load()).wallet.balance, expected);
}

test('T-17: hand-calculated earnings, calendar boundaries and 14 daily closing balances', async (t) => {
  const { api, repo, db, setDate } = await setup(t);
  const blank = await api.getBankSummary();
  assert.deepEqual(blank.income, { today: 0, week: 0, month: 0, year: 0 });
  assert.equal(blank.bestDayIncome, 0);
  assert.equal(blank.assetSeries.length, 14);
  assert.ok(blank.assetSeries.every(({ balance }) => balance === 0));

  const entries = [
    [1000, new Date(2025, 11, 31, 23, 59, 59, 999), tech],
    [100, new Date(2026, 0, 1), language],
    [200, new Date(2026, 0, 18, 23, 59, 59, 999), ''],
    [300, new Date(2026, 0, 19), tech],
    [400, new Date(2026, 0, 25, 9), tech],
    [-800, new Date(2026, 0, 26, 9), ''],
    [500, new Date(2026, 0, 31, 23, 59, 59, 999), language],
    [600, new Date(2026, 1, 1), tech],
    [700, new Date(2026, 1, 1, 10), language],
    [-800, new Date(2026, 1, 1, 11), ''],
  ];
  for (const [index, [amount, date, category]] of entries.entries()) {
    await ledgerRow(repo, index + 1, amount, date.getTime(), category);
  }

  const summary = await api.getBankSummary();
  assert.deepEqual(summary.income, { today: 1300, week: 1300, month: 1300, year: 2800 });
  assert.equal(summary.bestDayIncome, 1300);
  assert.equal(summary.totalEarned, 3800);
  assert.equal(summary.totalSpent, 1600);
  assert.equal(summary.depositCount, 8);
  assert.deepEqual(summary.earningsByCategory, [
    { category: tech, earned: 2300, depositCount: 4 },
    { category: language, earned: 1300, depositCount: 3 },
    { category: '', earned: 200, depositCount: 1 },
  ]);
  assert.deepEqual(summary.assetSeries.map(({ date }) => date), [
    '2026-01-19', '2026-01-20', '2026-01-21', '2026-01-22', '2026-01-23', '2026-01-24', '2026-01-25',
    '2026-01-26', '2026-01-27', '2026-01-28', '2026-01-29', '2026-01-30', '2026-01-31', '2026-02-01',
  ]);
  assert.deepEqual(summary.assetSeries.map(({ balance }) => balance), [
    1600, 1600, 1600, 1600, 1600, 1600, 2000, 1200, 1200, 1200, 1200, 1200, 1700, 2200,
  ]);
  await assertLedgerBalance(api, db, 2200);

  const monday = new Date(2026, 1, 2);
  await ledgerRow(repo, 11, 50, monday.getTime(), tech);
  setDate(monday);
  assert.deepEqual((await api.getBankSummary()).income, { today: 50, week: 1350, month: 1350, year: 2850 });
  await assertLedgerBalance(api, db, 2250);
});

test('T-17: history caps at 200 in timestamp and ID order, with older rows still counted', async (t) => {
  const { api, repo, now } = await setup(t);
  await ledgerRow(repo, 1, 1000, new Date(2020, 0, 1).getTime());
  for (let id = 2; id <= 202; id++) await ledgerRow(repo, id, 10, now.getTime());
  const history = await api.getTransactionHistory();
  assert.equal(history.length, 200);
  assert.deepEqual(history.map(({ id }) => id), Array.from({ length: 200 }, (_, i) => 202 - i));
  assert.equal((await api.getBankSummary()).balance, 3010);
});

test('T-17: a local day bordering a DST change keeps its midnight boundaries', async (t) => {
  const { api, repo, setDate } = await setup(t);
  const today = new Date(2026, 2, 8, 23, 30);
  setDate(today);
  await ledgerRow(repo, 1, 500, new Date(2026, 2, 7, 23, 59, 59, 999).getTime());
  await ledgerRow(repo, 2, 100, new Date(2026, 2, 8).getTime());
  await ledgerRow(repo, 3, 200, new Date(2026, 2, 8, 23, 29, 59, 999).getTime());
  const summary = await api.getBankSummary();
  assert.deepEqual(summary.income, { today: 300, week: 300, month: 800, year: 800 });
  assert.equal(summary.bestDayIncome, 500);
  assert.deepEqual(summary.assetSeries.slice(-2), [
    { date: '2026-03-07', balance: 500 }, { date: '2026-03-08', balance: 800 },
  ]);
});

test('T-18: goal earnings use done quests across dates, and category earnings survive deletion', async (t) => {
  const { api, repo, now } = await setup(t);
  const first = await api.createGoal({ title: '開発目標', category: tech, deadline: '' });
  const second = await api.createGoal({ title: '英語目標', category: language, deadline: '' });
  const row = await repo.quests.create({
    title: '前日のタスク', detail: '', skill: '', reward: 75, minutes: 5, energy: 'any', kind: 'normal',
    questDate: '2026-01-31', createdAt: now.getTime(), goalId: first,
  });
  await api.completeQuest(row.lastInsertRowId);
  assert.deepEqual((await api.getBankSummary()).earningsByGoal, [
    { goalId: first, title: '開発目標', category: tech, earned: 75 },
    { goalId: second, title: '英語目標', category: language, earned: 0 },
  ]);
  await api.removeGoal(first);
  const summary = await api.getBankSummary();
  assert.deepEqual(summary.earningsByGoal.map(({ goalId }) => goalId), [second]);
  assert.deepEqual(summary.earningsByCategory, [{ category: tech, earned: 75, depositCount: 1 }]);
  assert.equal(summary.balance, 75);
});

test('T-07 / T-18: saved skill breakdown and statuses derive from all dated quests for that goal', async (t) => {
  const { api, repo, now } = await setup(t);
  const breakdown = buildBreakdown('計画', tech, '保存した能力メモ');
  breakdown.skills[0].requires = null;
  const { lastInsertRowId: goalId } = await repo.goals.create({
    title: '計画', category: tech, deadline: '', breakdown: JSON.stringify(breakdown), createdAt: now.getTime(),
  });
  const initial = await api.getGoalSkills(goalId);
  assert.deepEqual(initial.breakdown, breakdown);
  assert.deepEqual(initial.skills.map(({ status }) => status), ['next', 'locked', 'locked', 'locked', 'locked']);

  async function quest(skill, status, date, owner = goalId) {
    const { lastInsertRowId: id } = await repo.quests.create({
      goalId: owner, title: skill, detail: '', skill, minutes: 5, reward: 25, energy: 'any', kind: 'normal',
      questDate: date, createdAt: now.getTime(),
    });
    await repo.quests.setStatus(id, status);
    return id;
  }
  const [first, , third, fourth] = breakdown.skills.map(({ name }) => name);
  await quest(first, 'done', '2026-01-25');
  await quest(first, 'done', '2026-01-26');
  await quest(first, 'todo', '2026-02-01', null);
  await quest(fourth, 'done', '2026-01-20');
  await quest(fourth, 'skipped', '2026-01-21');
  const locked = await quest(third, 'todo', '2026-01-30');
  const snapshot = await api.getGoalSkills(goalId);
  assert.deepEqual(snapshot.skills.map(({ total, done, status }) => [total, done, status]), [
    [2, 2, 'mastered'], [0, 0, 'next'], [1, 0, 'locked'], [2, 1, 'in-progress'], [0, 0, 'locked'],
  ]);
  assert.equal((await api.completeQuest(locked)).amount, 25);
  assert.equal((await api.getGoalSkills(goalId)).skills[2].status, 'mastered');
  assert.equal(await api.getGoalSkills(999), null);
  const malformed = await repo.goals.create({
    title: '旧データ', category: tech, deadline: '', breakdown: '{}', createdAt: now.getTime(),
  });
  assert.deepEqual(await api.getGoalSkills(malformed.lastInsertRowId), {
    goalId: malformed.lastInsertRowId, breakdown: null, skills: [],
  });
});

test('T-21 / T-22: fixed catalog, exact shortfall, repeat purchases and matching ledger balance', async (t) => {
  const { api, db, repo, now } = await setup(t);
  assert.deepEqual(storeItems.map(({ name, price }) => [name, price]), [
    ['観葉植物セット', 800], ['アバター：ビジネススーツ', 1500], ['ゴールドテーマ', 2000], ['理想の仕事部屋', 3000],
    ['エルゴノミクスチェア', 5000], ['コンパクトカー', 30000], ['仮想世界の土地', 50000], ['高級住宅（仮想）', 100000],
  ]);
  assert.equal(new Set(storeItems.map(({ itemKey }) => itemKey)).size, 8);
  assert.ok(Object.isFrozen(storeItems) && storeItems.every(Object.isFrozen));
  await assert.rejects(api.buyItem('missing'), LifeBankInputError);
  for (const [id, amount] of [10, 50, 200, 500].entries()) await ledgerRow(repo, id + 1, amount, now.getTime());
  await assertLedgerBalance(api, db, 760);
  const before = await api.getTransactionHistory();
  await assert.rejects(api.buyItem('plant-set'), (error) => error instanceof StoreBalanceError
    && error.message === '残高不足です（あと ¥40 必要です）' && error.shortfall === 40);
  assert.deepEqual(await api.getTransactionHistory(), before);
  assert.deepEqual((await api.getStore()).purchases, []);

  await ledgerRow(repo, 5, 840, now.getTime());
  const first = await api.buyItem('plant-set');
  await assertLedgerBalance(api, db, 800);
  const second = await api.buyItem('plant-set');
  await assertLedgerBalance(api, db, 0);
  assert.equal((await api.getBankSummary()).totalSpent, 1600);
  assert.notEqual(first.id, second.id);
  const store = await api.getStore();
  assert.deepEqual(store.purchases, [first, second]);
  assert.deepEqual(store.ownedCounts, { 'plant-set': 2 });
  assert.deepEqual((await api.getTransactionHistory()).slice(0, 2).map(({ refKey, type, amount, label, category }) =>
    ({ refKey, type, amount, label, category })), [second, first].map(({ id }) => ({
    refKey: `purchase:${id}`, type: 'purchase', amount: -800, label: '観葉植物セット', category: '',
  })));
  await assert.rejects(api.buyItem('luxury-home'), { message: '残高不足です（あと ¥100,000 必要です）' });
});

test('T-21 / T-22: ledger failure rolls back ownership and competing purchases cannot overspend', async (t) => {
  const { api, repo, db, now } = await setup(t);
  await ledgerRow(repo, 1, 800, now.getTime());
  await db.execAsync(`CREATE TRIGGER reject_purchase BEFORE INSERT ON transactions WHEN NEW.type = 'purchase'
    BEGIN SELECT RAISE(ABORT, 'test ledger write failure'); END;`);
  await assert.rejects(api.buyItem('plant-set'), /test ledger write failure/);
  assert.deepEqual((await api.getStore()).purchases, []);
  await assertLedgerBalance(api, db, 800);
  await db.execAsync('DROP TRIGGER reject_purchase');

  const results = await Promise.allSettled([api.buyItem('plant-set'), api.buyItem('plant-set')]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  assert.equal(results[1].reason.shortfall, 800);
  assert.equal((await api.getStore()).ownedCounts['plant-set'], 1);
  await assertLedgerBalance(api, db, 0);
});
