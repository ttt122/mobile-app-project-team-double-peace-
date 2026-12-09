const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const test = require('node:test');

const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService, LifeBankInputError } = require('../src/services/life-bank.ts');
const { aiQuestSlots, validateAiPlan, requestLocalAiPlan, requestLocalAiQuestion, LocalAiError } = require('../src/services/local-ai.ts');
const { getPlan, pickQuests, pickGoalQuests, isIndependentAiGoal } = require('../src/services/plans.ts');
const { dateIndex } = require('../src/services/date.ts');
const { openDatabase } = require('./sqlite.cjs');

const proposal = {
  successCriterion: '収支を記録できる家計アプリを完成させ、実際の1件を入力して集計を確認する',
  reviewAction: '毎週末に入力・集計の動作を確認し、未完成の箇所を翌週の小さな作業に分け直す',
  stages: ['家計アプリを公開する', '収支記録を完成する', '入力画面を作る', '入力と集計を実装する', '今週は入力画面を作る'],
  skills: ['画面設計', '入力処理', 'データ保存', '公開準備'],
  quests: [
    { role: 'start', title: '家計アプリの画面構成を開く', detail: '構成メモを開いて確認する', skill: '画面設計' },
    { role: 'action', title: '収支入力欄を1つ作る', detail: '金額を入力できる欄を作る', skill: '入力処理' },
    { role: 'focus', title: '30分間データ保存に集中する', detail: '保存処理を書いて動かす', skill: 'データ保存' },
    { role: 'small', title: '公開手順を1つ確認する', detail: '公開に必要な手順を調べる', skill: '公開準備' },
    { role: 'review', title: '今日の家計アプリ作業を1行記録する', detail: '次に直す箇所を書き残す', skill: '画面設計' },
    { role: 'plan', title: '明日の実装項目を決める', detail: '小さな作業を1つ選ぶ', skill: '入力処理' },
  ],
};

test('AI output is goal-defined, has bounded skills/actions, and cannot set economy fields', () => {
  assert.deepEqual(validateAiPlan(proposal), proposal);
  assert.throws(() => validateAiPlan({ ...proposal, quests: proposal.quests.slice(0, 3) }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, skills: ['重複', '重複', 'もう一つ'] }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: [{ ...proposal.quests[0], role: 'unknown' }, ...proposal.quests.slice(1)] }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: [{ ...proposal.quests[0], skill: '存在しない' }, ...proposal.quests.slice(1)] }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: [{ ...proposal.quests[0], role: 'focus' }, ...proposal.quests.slice(1)] }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: proposal.quests.map((quest, index) =>
    index === 2 ? { ...quest, title: 'データ保存を進める' } : quest) }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: proposal.quests.map((quest, index) =>
    index === 1 ? { ...quest, title: '5分入力する' } : quest) }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, stages: ['', ...proposal.stages.slice(1)] }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, successCriterion: '' }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, reviewAction: '' }), LocalAiError);
  assert.throws(() => validateAiPlan({ ...proposal, quests: proposal.quests.filter(quest => quest.role !== 'review') }), LocalAiError);
});

test('AI client accepts only a local server URL and requires the connection code', async () => {
  const input = { title: '家計アプリ', abilityNote: '', dailyMinutes: 45, deadline: '' };
  await assert.rejects(requestLocalAiPlan('https://example.com', 'code', input), LocalAiError);
  await assert.rejects(requestLocalAiPlan('http://192.168.1.2:8787', '', input), LocalAiError);
});

test('goal chat requests a question, carries answers into revisions, and keeps the plan contract', async (t) => {
  const requests = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push({ path: request.url, token: request.headers['x-life-bank-token'], data: JSON.parse(body) });
    const payload = request.url === '/plan' ? proposal : {
      question: '最初に使う場面は何ですか？', suggestions: ['毎日の買い物', '毎日の買い物'],
    };
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(payload));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const input = { title: '家計簿アプリ', abilityNote: '', dailyMinutes: 30, deadline: '' };
  const question = await requestLocalAiQuestion(url, 'test-code', input);
  assert.deepEqual(question.suggestions, ['毎日の買い物']);
  const revision = { ...input, startDate: '2026-12-10', deadline: '2026-12-31',
    conversation: [question.question, '毎日の買い物'], previousPlan: proposal };
  assert.deepEqual(await requestLocalAiPlan(url, 'test-code', revision), proposal);
  assert.deepEqual(requests, [
    { path: '/goal-question', token: 'test-code', data: input },
    { path: '/plan', token: 'test-code', data: revision },
  ]);
});

test('previous category-based AI goals still use their saved copy', () => {
  const category = '技術・キャリア';
  const copies = getPlan(category).quests.map((quest, index) =>
    ({ title: `旧AIミッション${index + 1}`, detail: quest.detail }));
  const oldGoal = { category, breakdown: JSON.stringify({ generatedBy: 'MacのローカルAI', questCopy: copies }) };
  assert.equal(isIndependentAiGoal(oldGoal), false);
  assert.deepEqual(pickGoalQuests(oldGoal, 60, 3), pickQuests(category, 60, 3, 'normal', copies));
});

test('approved goal-specific plan persists independent skills and missions with fixed rewards and timer rules', async (t) => {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let date = new Date(2026, 11, 8, 12);
  const api = createLifeBankService(db, () => date);
  await api.saveProfile({ name: '利用者', abilityNote: '初心者', dailyMinutes: '60' });
  const dates = { startDate: '2026-12-10', deadline: '2027-01-05' };
  await assert.rejects(api.createGoalFromAiPlan({ title: '不正な期間', ...dates, startDate: '2027-01-06' }, proposal),
    LifeBankInputError);
  await assert.rejects(api.createGoalFromAiPlan({ title: '存在しない日', ...dates, startDate: '2026-12-32' }, proposal),
    LifeBankInputError);
  const id = await api.createGoalFromAiPlan({ title: '家計アプリを完成させる', ...dates }, proposal);
  let state = await api.load();
  const goal = state.goals.find((entry) => entry.id === id);
  assert.equal(state.goals.length, 1);
  assert.equal(goal.startDate, dates.startDate);
  assert.equal(goal.deadline, dates.deadline);
  const breakdown = JSON.parse(goal.breakdown);
  assert.equal(goal.category, 'その他'); // 旧DBの必須列。計画内容の選択には使わない。
  assert.equal(isIndependentAiGoal(goal), true);
  assert.equal(breakdown.generatedBy, 'MacのローカルAI');
  assert.equal(breakdown.successCriterion, proposal.successCriterion);
  assert.equal(breakdown.reviewAction, proposal.reviewAction);
  assert.deepEqual(breakdown.levels.slice(2, 7).map((entry) => entry.text), proposal.stages);
  assert.deepEqual(breakdown.skills.map((entry) => entry.name), proposal.skills);
  assert.ok(breakdown.skills.every((entry) => entry.requires === null));
  assert.deepEqual(breakdown.questTemplates.map(({ title }) => title), proposal.quests.map(({ title }) => title));
  for (const [index, quest] of breakdown.questTemplates.entries()) {
    const slot = aiQuestSlots[proposal.quests[index].role];
    assert.deepEqual({ minutes: quest.minutes, reward: quest.reward, kind: quest.kind,
      energy: quest.energy, completionType: quest.completionType },
      { minutes: slot.minutes, reward: slot.reward, kind: slot.kind,
        energy: slot.energy, completionType: slot.completionType });
  }
  const expected = pickGoalQuests(goal, 60, dateIndex(state.date));
  assert.deepEqual(state.quests.map(({ title, reward, minutes, skill, completionType }) =>
    ({ title, reward, minutes, skill, completionType })), expected.map(({ title, reward, minutes, skill, completionType }) =>
    ({ title, reward, minutes, skill, completionType })));
  assert.ok((await api.getGoalSkills(id)).skills.every(({ status }) => status !== 'locked'));
  assert.equal((await api.getFirstStep()).kind, 'mission');

  date = new Date(2026, 11, 9, 12);
  state = await api.load();
  assert.ok(state.quests.length > 0);
  assert.ok(state.quests.every(({ title }) => proposal.quests.some((quest) => quest.title === title)));
  await assert.rejects(api.createGoalFromAiPlan({ title: '不正', deadline: '' },
    { ...proposal, quests: [] }), LifeBankInputError);
  assert.equal((await api.load()).goals.length, 1);
});
