const assert = require('node:assert/strict');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createRepositories } = require('../src/data/repositories.ts');
const { createLifeBankService } = require('../src/services/life-bank.ts');
const { buildBreakdown } = require('../src/services/plans.ts');
const { openDatabase } = require('./sqlite.cjs');

async function setup(t) {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let now = new Date(2026, 11, 4, 12);
  let elapsed = 0;
  const api = createLifeBankService(db, () => now, () => elapsed);
  return { api, repo: createRepositories(db), advance: (ms) => { elapsed += ms; },
    setDate: (date) => { now = date; } };
}

async function custom(api, title, minutes = 5, reward = 100) {
  await api.createQuest({ title, minutes: String(minutes), reward: String(reward), goalId: null });
  return (await api.load()).quests.find((quest) => quest.title === title);
}

test('First Step selects the shortest eligible mission, deterministically, without using reward', async (t) => {
  const { api } = await setup(t);
  assert.deepEqual(await api.getFirstStep(), { kind: 'empty', action: 'create-goal',
    reason: '今すぐ始められるミッションがありません。' });
  const long = await custom(api, '長い行動', 20, 10000);
  const first = await custom(api, '短い行動A', 2, 10);
  await custom(api, '短い行動B', 2, 1000);
  const recommended = await api.getFirstStep();
  assert.equal(recommended.kind, 'mission');
  assert.equal(recommended.mission.id, first.id);
  assert.equal(recommended.action, 'open-mission');
  assert.equal(recommended.canStartImmediately, true);
  assert.equal(recommended.mission.reward, 10);
  await api.completeQuest(first.id);
  assert.notEqual((await api.getFirstStep()).mission.id, first.id);
  const second = (await api.load()).quests.find((q) => q.title === '短い行動B');
  await api.skipQuest(second.id);
  assert.equal((await api.getFirstStep()).mission.id, long.id);
  await api.completeQuest(long.id);
  assert.equal((await api.getFirstStep()).kind, 'empty');
});

test('First Step excludes archived goals, locked skills and previous-day missions', async (t) => {
  const { api, repo } = await setup(t);
  const breakdown = buildBreakdown('本人の目標', '技術・キャリア', '');
  const goal = await repo.goals.create({ title: '本人の目標', category: '技術・キャリア', deadline: '',
    breakdown: JSON.stringify(breakdown), createdAt: Date.now() });
  const goalId = goal.lastInsertRowId;
  await repo.quests.create({ title: '未解放スキル', detail: '', skill: '開発実践', kind: 'normal',
    energy: 'any', minutes: 1, reward: 100, goalId, questDate: '2026-12-04', createdAt: Date.now() });
  await repo.quests.create({ title: '前日の行動', detail: '', skill: '', kind: 'normal',
    energy: 'any', minutes: 1, reward: 100, goalId: null, questDate: '2026-12-03', createdAt: Date.now() });
  const eligible = await custom(api, '今日の行動', 5);
  assert.equal((await api.getFirstStep()).mission.id, eligible.id);
  await api.setGoalStatus(goalId, 'archived');
  assert.equal((await api.getFirstStep()).mission.id, eligible.id);
  await api.skipQuest(eligible.id);
  assert.equal((await api.getFirstStep()).kind, 'empty');
});

test('First Step preserves an active timer and recomputes after cancellation and date change', async (t) => {
  const { api, setDate } = await setup(t);
  const duration = await custom(api, '10分間勉強する', 10);
  const quick = await custom(api, '本を開く', 2);
  assert.equal((await api.getFirstStep()).mission.id, quick.id);
  const timer = await api.startFocusTimer(duration.id);
  const active = await api.getFirstStep();
  assert.equal(active.mission.id, duration.id);
  assert.equal(active.action, 'resume-timer');
  assert.equal(active.canStartImmediately, false);
  setDate(new Date(2026, 11, 5, 12));
  assert.equal((await api.getFirstStep()).mission.id, duration.id);
  await api.discardFocusTimer(timer.id);
  assert.equal((await api.getFirstStep()).kind, 'empty');
});

test('Next mission prefers the same active goal and falls back after goal completion', async (t) => {
  const { api, repo } = await setup(t);
  async function goal(title) {
    const created = await repo.goals.create({ title, category: '技術・キャリア', deadline: '',
      breakdown: JSON.stringify(buildBreakdown(title, '技術・キャリア', '')), createdAt: Date.now() });
    return created.lastInsertRowId;
  }
  const firstGoal = await goal('目標A');
  const nextGoal = await goal('目標B');
  async function mission(goalId, title, minutes) {
    return (await repo.quests.create({ title, detail: '', skill: '', kind: 'normal', energy: 'any',
      minutes, reward: 100, goalId, questDate: '2026-12-04', createdAt: Date.now() })).lastInsertRowId;
  }
  const completed = await mission(firstGoal, '達成した行動', 1);
  const sameGoal = await mission(firstGoal, '同じ目標の次の行動', 10);
  const otherGoal = await mission(nextGoal, '次の目標の行動', 2);
  await api.completeQuest(completed);
  assert.equal((await api.getFirstStep()).mission.id, otherGoal);
  assert.equal((await api.getFirstStep(firstGoal)).mission.id, sameGoal);
  await api.setGoalStatus(firstGoal, 'done');
  assert.equal((await api.getFirstStep(firstGoal)).mission.id, otherGoal);
  await api.setGoalStatus(nextGoal, 'done');
  assert.equal((await api.getFirstStep(firstGoal)).kind, 'empty');
});

test('First Step provides the distance action for a health mission', async (t) => {
  const { api } = await setup(t);
  const id = await api.createHealthQuest(0.1);
  const step = await api.getFirstStep();
  assert.equal(step.mission.id, id);
  assert.equal(step.mission.completionType, 'distance');
  assert.equal(step.action, 'update-health');
});
