const assert = require('node:assert/strict');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService, FocusTimerError } = require('../src/services/life-bank.ts');
const { getPlan, goalCategories, pickQuests } = require('../src/services/plans.ts');
const { openDatabase } = require('./sqlite.cjs');

async function setup(t) {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let time = new Date(2026, 11, 1, 23, 59, 0).getTime();
  const clock = () => new Date(time);
  return {
    db, clock, api: createLifeBankService(db, clock),
    advance: (ms) => { time += ms; },
  };
}

async function addQuest(api, title = '集中する', minutes = '5') {
  await api.createQuest({ title, minutes, reward: '500', goalId: null });
  return (await api.load()).quests.find((quest) => quest.title === title);
}

test('T-12: timer starts running and credits full reward once at the exact deadline', async (t) => {
  const { api, advance } = await setup(t);
  const quest = await addQuest(api, '短いクエスト', '1');
  const opened = await api.startFocusTimer(quest.id);
  assert.deepEqual(opened, {
    id: opened.id, questId: quest.id, mission: quest, status: 'running', totalSeconds: 60,
    elapsedSeconds: 0, remainingSeconds: 60, canComplete: false, canCompleteTwoMinute: false,
  });
  await assert.rejects(api.startFocusTimer(quest.id), { code: 'timer-open' });
  advance(59_999);
  assert.equal((await api.getFocusTimer()).remainingSeconds, 1);
  await assert.rejects(api.completeFocusTimer(opened.id), FocusTimerError);
  assert.equal((await api.load()).wallet.balance, 0);
  advance(1);
  const elapsed = await api.getFocusTimer();
  assert.equal(elapsed.status, 'elapsed');
  assert.equal(elapsed.remainingSeconds, 0);
  assert.equal(elapsed.canComplete, true);
  assert.deepEqual(await Promise.all([
    api.completeFocusTimer(opened.id), api.completeFocusTimer(opened.id),
  ]), [{ amount: 500, title: quest.title }, null]);
  const state = await api.load();
  assert.equal(state.date, '2026-12-02');
  assert.equal(state.wallet.balance, 500);
  assert.equal(state.todayIncome, 500);
  assert.equal(state.history.length, 1);
  assert.equal(await api.getFocusTimer(), null);
});

test('T-13 / #12: pause and resume preserve elapsed time, discard invalidates the handle', async (t) => {
  const { api, advance, db, clock } = await setup(t);
  const quest = await addQuest(api);
  const { id } = await api.startFocusTimer(quest.id);
  advance(31_000);
  assert.equal((await api.pauseFocusTimer(id)).elapsedSeconds, 31);
  advance(3_600_000);
  const paused = await api.getFocusTimer();
  assert.equal(paused.status, 'paused');
  assert.equal(paused.remainingSeconds, 269);
  assert.equal((await api.resumeFocusTimer(id)).remainingSeconds, 269);
  advance(10_000);
  assert.equal((await api.getFocusTimer()).elapsedSeconds, 41);
  advance(-5_000);
  assert.equal((await api.getFocusTimer()).elapsedSeconds, 41);
  advance(5_000);
  assert.equal((await api.getFocusTimer()).elapsedSeconds, 41);
  assert.equal(await api.discardFocusTimer(id), true);
  assert.equal(await api.getFocusTimer(), null);
  const reopened = await api.startFocusTimer(quest.id);
  assert.equal(reopened.elapsedSeconds, 0);
  assert.equal(await api.resumeFocusTimer(id), null);
  assert.equal(await api.discardFocusTimer(id), false);
  assert.equal(await api.completeFocusTimer(id), null);
  const restored = await createLifeBankService(db, clock).getFocusTimer();
  assert.equal(restored.status, 'paused');
  assert.equal(restored.elapsedSeconds, 0);
  assert.notEqual(restored.id, reopened.id);
  const state = await api.load();
  assert.equal(state.wallet.balance, 0);
  assert.deepEqual(state.history, []);
  assert.deepEqual(await db.getFirstAsync('SELECT status, completed_at FROM quests WHERE id = ?', quest.id),
    { status: 'todo', completed_at: null });
});

test('T-14 / #3: row path reuses the same derived quest across dates and pays it once', async (t) => {
  const { api, advance } = await setup(t);
  const quest = await addQuest(api);
  const short = await addQuest(api, '短い', '2');
  await assert.rejects(api.startTwoMinute(short.id), { code: 'quest-ineligible' });
  await assert.rejects(api.startTwoMinute(999), { code: 'quest-ineligible' });
  const [derived, duplicate] = await Promise.all([api.startTwoMinute(quest.id), api.startTwoMinute(quest.id)]);
  assert.equal(derived.id, duplicate.id);
  assert.notEqual(derived.id, quest.id);
  assert.equal(derived.title, `2分スタート:${quest.title}`);
  assert.equal(derived.kind, 'start2');
  assert.equal(derived.minutes, 2);
  assert.equal(derived.reward, 30);
  assert.equal(derived.status, 'todo');
  await assert.rejects(api.startTwoMinute(derived.id), { code: 'quest-ineligible' });
  advance(60_000);
  assert.equal((await api.startTwoMinute(quest.id)).id, derived.id);
  assert.equal((await api.load()).quests.length, 0);
  const { id } = await api.startFocusTimer(derived.id);
  advance(120_000);
  assert.equal((await api.getFocusTimer()).canCompleteTwoMinute, false);
  assert.deepEqual(await api.completeFocusTimer(id), { amount: 30, title: derived.title });
  assert.equal(await api.completeQuest(derived.id), null);
  await assert.rejects(api.startFocusTimer(derived.id), { code: 'quest-ineligible' });
  assert.equal((await api.load()).history[0].refKey, `quest:${derived.id}:complete`);
});

test('#1: in-timer two-minute completion leaves the original reward and status untouched', async (t) => {
  const { api, advance, db } = await setup(t);
  const quest = await addQuest(api);
  const { id } = await api.startFocusTimer(quest.id);
  advance(119_999);
  await assert.rejects(api.completeFocusTimer(id, 'two-minute'), { code: 'timer-ineligible' });
  assert.equal((await api.load()).wallet.balance, 0);
  advance(1);
  const timer = await api.getFocusTimer();
  assert.equal(timer.totalSeconds, 300);
  assert.equal(timer.remainingSeconds, 180);
  assert.equal(timer.canComplete, false);
  assert.equal(timer.canCompleteTwoMinute, true);
  const result = await api.completeFocusTimer(id, 'two-minute');
  assert.deepEqual(result, { amount: 30, title: `2分スタート:${quest.title}` });
  const derived = await api.startTwoMinute(quest.id);
  assert.equal(derived.status, 'done');
  assert.equal((await api.load()).history[0].refKey, `quest:${derived.id}:complete`);
  assert.equal((await db.getFirstAsync('SELECT status FROM quests WHERE id = ?', quest.id)).status, 'todo');
  const second = await api.startFocusTimer(quest.id);
  advance(120_000);
  assert.equal(await api.completeFocusTimer(second.id, 'two-minute'), null);
  assert.equal((await api.load()).wallet.balance, 30);
});

test('timer completion rolls back the derived quest and deposit and allows retry', async (t) => {
  const { api, advance, db } = await setup(t);
  const quest = await addQuest(api);
  const { id } = await api.startFocusTimer(quest.id);
  advance(120_000);
  await db.execAsync(`CREATE TRIGGER reject_finish BEFORE UPDATE ON quests WHEN NEW.status = 'done'
    BEGIN SELECT RAISE(ABORT, 'test write failure'); END;`);
  await assert.rejects(api.completeFocusTimer(id, 'two-minute'), /test write failure/);
  assert.equal((await db.getFirstAsync("SELECT COUNT(*) AS count FROM quests WHERE kind = 'start2'")).count, 0);
  assert.equal((await api.load()).wallet.balance, 0);
  assert.equal((await api.getFocusTimer()).id, id);
  await db.execAsync('DROP TRIGGER reject_finish');
  assert.equal((await api.completeFocusTimer(id, 'two-minute')).amount, 30);
});

test('a quest skipped while its timer runs cannot credit either reward', async (t) => {
  const { api, advance } = await setup(t);
  const quest = await addQuest(api);
  const { id } = await api.startFocusTimer(quest.id);
  await api.skipQuest(quest.id);
  advance(300_000);
  assert.equal(await api.completeFocusTimer(id, 'two-minute'), null);
  assert.equal(await api.completeFocusTimer(id), null);
  assert.equal((await api.load()).wallet.balance, 0);
});

test('T-19: five mode pools, budget, canonical rewards and fixed rest batch', () => {
  for (const category of goalCategories) {
    const plan = getPlan(category);
    for (let shift = 0; shift < plan.quests.length; shift++) {
      assert.ok(pickQuests(category, 60, shift, 'low').every(({ energy }) => energy === 'low'));
      assert.ok(pickQuests(category, 44, shift, 'normal').every(({ energy }) => energy !== 'high'));
      for (const budget of [5, 60]) {
        const high = pickQuests(category, budget, shift, 'high');
        assert.deepEqual(high, pickQuests(category, budget, shift, 'focus'));
        assert.ok(high.every((quest) => quest.energy !== 'low' || quest === plan.quests[0]));
        assert.ok(high.length <= 4 && high.some(({ kind }) => kind === 'micro'));
        assert.ok(high.reduce((sum, { minutes }) => sum + minutes, 0) <= Math.max(10, budget));
      }
    }
    assert.deepEqual(pickQuests(category, 5, 9, 'rest').map(({ minutes, reward, kind, energy }) =>
      [minutes, reward, kind, energy]), [[10, 50, 'micro', 'low'], [3, 30, 'micro', 'low']]);
  }
  assert.ok(pickQuests('学習・資格', 60, 4, 'normal').some(({ energy }) => energy === 'high'));
});

test('T-19: switch preserves today, while forced additions and future batches use selected mode', async (t) => {
  const { api, advance, db, clock } = await setup(t);
  const input = { title: 'テスト目標', category: '技術・キャリア', deadline: '' };
  const goalId = await api.createGoal(input);
  const initial = (await api.load()).quests;
  for (const mode of ['low', 'normal', 'high', 'focus', 'rest']) {
    await api.setEnergyMode(mode);
    const state = await api.load();
    assert.equal(state.energyMode, mode);
    assert.deepEqual(state.quests, initial);
  }
  const newGoalId = await api.createGoal({ ...input, title: '休息バッチ' });
  assert.deepEqual((await api.load()).quests.filter((quest) => quest.goalId === newGoalId).map(({ reward }) => reward), [50, 30]);
  await api.addTasks();
  await api.addTasks();
  assert.deepEqual((await api.load()).quests.filter((quest) => quest.goalId === goalId)
    .slice(initial.length).map(({ reward }) => reward), [50, 30, 50, 30]);
  advance(60_000);
  await api.setEnergyMode('low');
  const nextDay = await api.load();
  assert.equal(nextDay.date, '2026-12-02');
  assert.ok(nextDay.quests.length > 0 && nextDay.quests.every(({ energy }) => energy === 'low'));
  assert.equal((await createLifeBankService(db, clock).load()).energyMode, 'normal');
});
