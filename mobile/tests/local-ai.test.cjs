const assert = require('node:assert/strict');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService, LifeBankInputError } = require('../src/services/life-bank.ts');
const { getPlan, pickQuests } = require('../src/services/plans.ts');
const { deriveCompletionType } = require('../src/data/completion.ts');
const { validateAiPlan, requestLocalAiPlan, LocalAiError } = require('../src/services/local-ai.ts');
const { dateIndex } = require('../src/services/date.ts');
const { openDatabase } = require('./sqlite.cjs');

const category = '技術・キャリア';
const source = getPlan(category).quests;
const proposal = {
  stages: ['開発で自走する', 'アプリを公開する', '画面を完成する', '画面を2枚作る', '今週は画面を1枚作る'],
  quests: source.map((quest, index) => ({
    title: `家計アプリ向け${index + 1}：${quest.title}`,
    detail: `家計アプリ向け${index + 1}：${quest.detail}`,
  })),
};

test('AI proposal validation rejects incomplete or oversized model output', () => {
  assert.deepEqual(validateAiPlan(proposal, category), proposal);
  assert.throws(() => validateAiPlan({ ...proposal, quests: proposal.quests.slice(1) }, category), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, stages: ['', ...proposal.stages.slice(1)] }, category), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: [{ title: 'x'.repeat(81), detail: 'ok' }, ...proposal.quests.slice(1)] }, category), LocalAiError);
});

test('AI client accepts only a local server URL and requires the connection code', async () => {
  const input = { title: '家計アプリ', category, abilityNote: '', dailyMinutes: 45, deadline: '' };
  await assert.rejects(requestLocalAiPlan('https://example.com', 'code', input), LocalAiError);
  await assert.rejects(requestLocalAiPlan('http://192.168.1.2:8787', '', input), LocalAiError);
});

test('approved AI plan persists specific steps and mission copy while preserving fixed rewards and timer rules', async (t) => {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let date = new Date(2026, 11, 8, 12);
  const api = createLifeBankService(db, () => date);
  await api.saveProfile({ name: '利用者', abilityNote: '初心者', dailyMinutes: '60' });
  const id = await api.createGoalFromAiPlan({ title: '家計アプリを完成させる', category, deadline: '' }, proposal);
  let state = await api.load();
  const goal = state.goals.find((entry) => entry.id === id);
  const breakdown = JSON.parse(goal.breakdown);
  assert.equal(breakdown.generatedBy, 'MacのローカルAI');
  assert.deepEqual(breakdown.levels.slice(2, 7).map((entry) => entry.text), proposal.stages);
  assert.deepEqual(breakdown.questCopy, proposal.quests);
  const expected = pickQuests(category, 60, dateIndex(state.date), 'normal', proposal.quests);
  assert.deepEqual(state.quests.map(({ title, detail, reward, minutes }) =>
    ({ title, detail, reward, minutes })), expected.map(({ title, detail, reward, minutes }) =>
    ({ title, detail, reward, minutes })));
  for (const quest of state.quests) {
    const index = proposal.quests.findIndex(({ title }) => title === quest.title);
    assert.ok(index >= 0);
    assert.equal(quest.reward, source[index].reward);
    assert.equal(quest.minutes, source[index].minutes);
    assert.equal(quest.completionType,
      deriveCompletionType(source[index].kind, source[index].title, source[index].detail));
  }
  date = new Date(2026, 11, 9, 12);
  state = await api.load();
  assert.ok(state.quests.length > 0);
  assert.ok(state.quests.every(({ title }) => proposal.quests.some((quest) => quest.title === title)));
  await assert.rejects(api.createGoalFromAiPlan({ title: '不正', category, deadline: '' },
    { ...proposal, quests: [] }), LifeBankInputError);
  assert.equal((await api.load()).goals.length, 1);
});
