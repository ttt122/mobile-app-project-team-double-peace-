const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { buildBreakdown, getPlan, goalCategories, nextAction, pickQuests, resolveCategory } = require('../src/services/plans.ts');
const { createLifeBankService, LifeBankInputError } = require('../src/services/life-bank.ts');
const { dateIndex, localDate } = require('../src/services/date.ts');
const { openDatabase } = require('./sqlite.cjs');

const source = require('../../life-bank-handoff/samples/plans.json');
const rewardRules = require('../../life-bank-handoff/samples/reward-rules.json');
const today = new Date(2026, 11, 1, 12);
const example = { title: '小さなアプリをつくる', category: '技術・キャリア', deadline: '2026-12-31' };

async function setup(t, clock = () => today) {
  const database = openDatabase();
  t.after(() => database.close());
  await migrateDatabase(database);
  return { api: createLifeBankService(database, clock), database };
}

test('canonical JSON contains 39 distinct templates with complete definitions and documented rewards', () => {
  assert.deepEqual(new Set(Object.keys(source.categories)), new Set(goalCategories));
  assert.deepEqual(Object.keys(source.levelMapping).sort(), [
    ...Array.from({ length: 10 }, (_, i) => `LEVEL${i + 1}`), 'skills',
  ].sort());
  const identifiers = new Set();

  for (const category of goalCategories) {
    const plan = getPlan(category);
    assert.deepEqual(plan, source.categories[category]);
    assert.deepEqual(Object.keys(plan).sort(), ['domains', 'longTerm', 'midTerm', 'monthly', 'quests', 'shortTerm', 'weekly']);
    assert.equal(plan.domains.length, 5);
    assert.equal(new Set(plan.domains).size, 5);
    for (const value of [...plan.domains, plan.longTerm, plan.midTerm, plan.shortTerm, plan.monthly, plan.weekly]) {
      assert.equal(typeof value, 'string');
      assert.ok(value.trim());
    }
    const rules = rewardRules.categories[category];
    assert.deepEqual(plan.quests.map(({ reward }) => reward).sort((a, b) => a - b),
      rules.map(({ reward }) => reward).sort((a, b) => a - b));
    for (const { minutes, reward } of rules) {
      if (minutes !== null) assert.ok(plan.quests.some((quest) => quest.minutes === minutes && quest.reward === reward));
    }
    for (const quest of plan.quests) {
      assert.deepEqual(Object.keys(quest).sort(), ['detail', 'energy', 'kind', 'minutes', 'reward', 'skill', 'title']);
      assert.equal(typeof quest.title, 'string');
      assert.equal(typeof quest.detail, 'string');
      assert.ok(quest.title.trim() && quest.detail.trim());
      assert.ok(plan.domains.includes(quest.skill));
      assert.ok(['micro', 'normal'].includes(quest.kind));
      assert.ok(['low', 'normal', 'high'].includes(quest.energy));
      assert.ok(Number.isSafeInteger(quest.minutes) && quest.minutes > 0);
      assert.ok(Number.isSafeInteger(quest.reward) && quest.reward > 0);
      const id = JSON.stringify([category, quest.title]);
      assert.ok(!identifiers.has(id));
      identifiers.add(id);
    }
    assert.equal(plan.quests[0].kind, 'micro');
    assert.equal(plan.quests[0].minutes, 2);
    assert.equal(plan.quests[0].reward, 10);
  }
  assert.equal(identifiers.size, 39);
  assert.ok(getPlan('学習・資格').quests.some(({ minutes, reward }) => minutes === 60 && reward === 3000));
});

test('uses the selected canonical plan for 10 levels and a five-skill dependency chain', () => {
  assert.equal(resolveCategory('unknown'), 'その他');
  for (const category of goalCategories) {
    const plan = getPlan(category);
    const result = buildBreakdown('目標 $&', category, '能力メモ');
    assert.equal(result.levels.length, 10);
    assert.equal(result.levels[0].text, '『目標 $&』を実現し、努力が資産と自信に変わる人生');
    assert.deepEqual(result.levels.slice(2, 7).map(({ text }) => text),
      [plan.longTerm, plan.midTerm, plan.shortTerm, plan.monthly, plan.weekly]);
    assert.equal(result.levels[9].text, plan.quests[0].title);
    assert.deepEqual(result.skills.map(({ name, requires }) => [name, requires]),
      plan.domains.map((domain, index) => [domain, plan.domains[index - 1] ?? '']));
    assert.equal(result.abilityNote, '能力メモ');
    assert.equal(result.generatedBy, '自動生成');
  }
});

test('rotated batches retain exact rewards, include a micro-quest, and stay in budget', () => {
  for (const category of goalCategories) {
    for (const budget of [5, 10, 15, 44, 45, 60, 600]) {
      for (let shift = 0; shift < 16; shift++) {
        const selected = pickQuests(category, budget, shift);
        assert.ok(selected.length <= 4 && selected.some(({ kind }) => kind === 'micro'));
        assert.ok(selected.reduce((total, { minutes }) => total + minutes, 0) <= Math.max(budget, 10));
        for (const entry of selected) assert.ok(getPlan(category).quests.includes(entry));
        if (budget < 45) assert.ok(selected.every(({ energy }) => energy !== 'high'));
      }
    }
  }
  assert.notDeepEqual(pickQuests('技術・キャリア', 45, 0), pickQuests('技術・キャリア', 45, 1));
});

test('goal creation, direct completion, history, and multiple-goal progress stay isolated', async (t) => {
  let now = today;
  const { api } = await setup(t, () => now);
  await api.saveProfile({ name: 'テスト', abilityNote: '現在の能力', dailyMinutes: '45' });
  const first = await api.createGoal(example);
  const second = await api.createGoal({ ...example, title: '英語で会話する', category: '英語・語学' });
  const initial = await api.load();
  assert.equal(initial.profile.dailyMinutes, 45);
  assert.equal(initial.goals.length, 2);
  assert.equal(initial.goals[0].deadline, '2026-12-31');
  assert.equal(JSON.parse(initial.goals[0].breakdown).abilityNote, '現在の能力');
  const firstQuests = initial.quests.filter(({ goalId }) => goalId === first);
  assert.deepEqual(firstQuests.map(({ title }) => title), pickQuests(example.category, 45, dateIndex(localDate(now))).map(({ title }) => title));
  const action = nextAction(firstQuests);
  assert.equal(action.kind, 'micro');
  await api.startQuest(action.id);
  assert.equal((await api.load()).quests.find(({ id }) => id === action.id).status, 'active');
  const credits = await Promise.all([api.completeQuest(action.id), api.completeQuest(action.id)]);
  assert.deepEqual(credits, [{ amount: action.reward, title: action.title }, null]);
  const completed = await api.load();
  assert.equal(completed.wallet.balance, action.reward);
  assert.equal(completed.todayIncome, action.reward);
  assert.equal(completed.completedToday, 1);
  assert.equal(completed.history[0].refKey, `quest:${action.id}:complete`);
  assert.equal(completed.goals.find(({ id }) => id === second).progress.done, 0);
  now = new Date(2026, 11, 2, 12);
  const nextDay = await api.load();
  assert.equal(nextDay.todayIncome, 0);
  assert.equal(nextDay.completedToday, 0);
  const progress = nextDay.goals.find(({ id }) => id === first).progress;
  assert.equal(progress.done, 1);
  assert.equal(progress.earned, action.reward);
  assert.equal(progress.total, firstQuests.length + nextDay.quests.filter(({ goalId }) => goalId === first).length);
  assert.equal(progress.percent, Math.round(100 / progress.total));
});

test('force addition retains existing quests, custom tasks can be skipped, and goal deletion retains the ledger', async (t) => {
  const { api } = await setup(t);
  const id = await api.createGoal(example);
  const before = await api.load();
  await api.addTasks();
  await api.addTasks();
  await api.createQuest({ title: '自分のタスク', minutes: '3', reward: '25', goalId: id });
  const after = await api.load();
  assert.ok(after.quests.length > before.quests.length + 1);
  assert.ok(before.quests.every(({ id }) => after.quests.some((quest) => quest.id === id)));
  const custom = after.quests.find(({ title }) => title === '自分のタスク');
  await api.skipQuest(custom.id);
  assert.equal(await api.completeQuest(custom.id), null);
  assert.equal((await api.load()).wallet.balance, 0);
  const result = await api.completeQuest(after.quests[0].id);
  for (const status of ['done', 'active', 'archived']) {
    await api.setGoalStatus(id, status);
    assert.equal((await api.load()).goals[0].status, status);
  }
  await api.removeGoal(id);
  const deleted = await api.load();
  assert.equal(deleted.goals.length, 0);
  assert.equal(deleted.quests.length, 0);
  assert.equal(deleted.wallet.balance, result.amount);
});

test('invalid inputs leave the database unchanged', async (t) => {
  const { api } = await setup(t);
  await assert.rejects(api.createGoal({ ...example, title: ' ' }), LifeBankInputError);
  await assert.rejects(api.createGoal({ ...example, title: 'a'.repeat(81) }), LifeBankInputError);
  await assert.rejects(api.createGoal({ ...example, deadline: '2026-02-30' }), LifeBankInputError);
  await assert.rejects(api.saveProfile({ name: '', abilityNote: '', dailyMinutes: '601' }), LifeBankInputError);
  await assert.rejects(api.createQuest({ title: 'タスク', minutes: '0', reward: '100', goalId: null }), LifeBankInputError);
  await assert.rejects(api.createQuest({ title: 'タスク', minutes: '5', reward: '100', goalId: 100 }), LifeBankInputError);
  const state = await api.load();
  assert.deepEqual(state.goals, []);
  assert.deepEqual(state.quests, []);
  assert.equal(state.profile.dailyMinutes, 60);
});

test('write failures roll back both the goal batch and a partial quest completion', async (t) => {
  const { api, database } = await setup(t);
  await database.execAsync(`
    CREATE TRIGGER reject_quest BEFORE INSERT ON quests BEGIN
      SELECT RAISE(ABORT, 'test quest write failure');
    END;
  `);
  await assert.rejects(api.createGoal(example), /test quest write failure/);
  assert.equal((await api.load()).goals.length, 0);
  await database.execAsync('DROP TRIGGER reject_quest');

  await api.createGoal(example);
  const quest = (await api.load()).quests[0];
  await database.execAsync(`
    CREATE TRIGGER reject_completion BEFORE UPDATE ON quests WHEN NEW.status = 'done' BEGIN
      SELECT RAISE(ABORT, 'test completion write failure');
    END;
  `);
  await assert.rejects(api.completeQuest(quest.id), /test completion write failure/);
  const state = await api.load();
  assert.equal(state.wallet.balance, 0);
  assert.deepEqual(state.history, []);
  assert.equal(state.quests.find(({ id }) => id === quest.id).status, 'todo');
});

test('persisted goal, quest, and ledger survive reopening, with no duplicate completion', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'life-bank-core-'));
  const filename = join(directory, 'life-bank.db');
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const db = openDatabase(filename);
  let quest;
  try {
    await migrateDatabase(db);
    const api = createLifeBankService(db, () => today);
    await api.createGoal(example);
    quest = (await api.load()).quests[0];
    await api.completeQuest(quest.id);
  } finally { db.close(); }

  const reopened = openDatabase(filename);
  try {
    await migrateDatabase(reopened);
    const api = createLifeBankService(reopened, () => today);
    assert.equal(await api.completeQuest(quest.id), null);
    assert.equal((await createRepositories(reopened).quests.find(quest.id)).status, 'done');
    const state = await api.load();
    assert.equal(state.goals[0].title, example.title);
    assert.equal(state.wallet.balance, quest.reward);
    assert.equal(state.history.length, 1);
  } finally { reopened.close(); }
});
