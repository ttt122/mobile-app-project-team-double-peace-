const assert = require('node:assert/strict');
const test = require('node:test');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService } = require('../src/services/life-bank.ts');
const { attachCoachSteps, coachHorizons, coachMissions, coachQuestionLimit, coachResourceFor,
  createCoachPlan, mergeCoachRoadmap, moveCoachMission, readCoachDraft, readCoachRequest, updateCoachAnswer,
  validateCoachPlan, validateCoachResponse } = require('../src/services/coach.ts');
const { coachPrompt } = require('../scripts/coach-prompts.cjs');
const { coachTimelineTip, coachTimelineUsesColumns } = require('../src/life-bank/coach-timeline-motion.ts');
const { openDatabase } = require('./sqlite.cjs');

const context = { title: '予約APIを作る', start: '2026-12-10', deadline: '2027-01-30', dailyMinutes: 30, answers: [] };
const milestone = { title: '予約APIの入出力を定義', description: '先に入力と応答のサンプルを用意', doneWhen: '予約の日付と人数のJSON例が揃う' };
const response = {
  summary: '予約の登録と確認を自力で実装する', assumptions: ['ローカルで試作する'],
  success: '登録APIと照会APIを実行して保存された予約を確認できる', review: '毎週、入力から保存までを検証する',
  milestones: [7, 30, 75, 150, 300].map((day, i) => ({
    ...milestone, day, title: ['HTTP入出力', '保存処理', '失敗処理', '結合テスト', '利用手順'][i], optional: i >= 3,
  })),
};
const task = {
  title: '予約リクエストのJSONを作成する', objective: '日時と人数の入力例を準備する', why: '実装とテストで共通の例を使える',
  instructions: ['予約日と人数を含む入力を記載する', '入力を保存してJSONパーサーで読み込む'],
  output: '入力例が保存されたrequest.json', doneWhen: '日付と人数がエラーなしで読み取れる',
  level: 'beginner', prerequisites: 'JSONを開けること', tools: ['エディタ'], next: '同じJSONをPOSTする',
  tips: '人数は文字列で囲まず数値で書く', role: 'small', minutes: 5, resourceId: 'mdn-http',
  resourceFocus: 'リクエストメッセージの例を見る', learningPrompt: '私はPythonを使います。予約JSONに必要なフィールドを、正答を先に示さず質問して確認してください。',
};
const laterTask = { ...task, role: 'focus', minutes: 30, title: '30分間予約のPOST処理を実装する' };
const question = { topic: 'method', question: '自力とAIのどちらを使いたいですか？', choices: ['公式資料から自力で実装', 'AIを使う'] };
const request = { op: 'steps', context, milestone, blockedTitles: [] };

function makePlan(ctx = context) {
  const base = createCoachPlan(ctx, validateCoachResponse({ op: 'roadmap', context: ctx }, response));
  const proposal = validateCoachResponse({ ...request, context: ctx }, {
    steps: [{ ...milestone, missions: [task, laterTask] }],
  });
  return attachCoachSteps(base, 'week', proposal.steps, ctx.start);
}

function setMission(plan, target, update) {
  return { ...plan, milestones: plan.milestones.map(milestone => ({ ...milestone, steps: milestone.steps.map(step => ({
    ...step, missions: step.missions.map(mission => mission.id === target ? { ...mission, ...update } : mission),
  })) })) };
}

test('adaptive questions use previous answers, reject repeated topics and text, and support correction and skipping', () => {
  const initial = validateCoachResponse({ op: 'question', context }, question);
  const answers = updateCoachAnswer([], initial, 'AIを使う');
  assert.equal(answers[0].answer, 'AIを使う');
  const afterAnswer = { op: 'question', context: { ...context, answers } };
  assert.match(coachPrompt(afterAnswer).prompt, /AIを使う/);
  assert.doesNotMatch(JSON.stringify(coachPrompt(afterAnswer).format), /"method"/);
  assert.throws(() => validateCoachResponse(afterAnswer, question), /繰り返せません/);
  assert.throws(() => validateCoachResponse(afterAnswer, { ...question, topic: 'tools' }), /繰り返せません/);
  assert.deepEqual(validateCoachResponse(afterAnswer, { ...question, topic: 'tools', question: 'どのAIを使えますか？' }).topic, 'tools');
  assert.deepEqual(updateCoachAnswer(answers, question, '公式資料だけ').map(answer => answer.answer), ['公式資料だけ']);
  assert.equal(updateCoachAnswer(answers, question, '')[0].answer, '');
  assert.equal(coachQuestionLimit, 5);
  assert.deepEqual(validateCoachResponse(afterAnswer, { ready: true }), { ready: true });
});

test('roadmap always has five chronological horizons and compresses to the user deadline', () => {
  const proposed = validateCoachResponse({ op: 'roadmap', context }, response);
  assert.equal(proposed.milestones.at(-1).day, 52);
  const roadmap = createCoachPlan(context, proposed);
  assert.deepEqual(roadmap.milestones.map(item => item.id), coachHorizons);
  assert.equal(roadmap.milestones.at(-1).date, context.deadline);
  assert.ok(roadmap.milestones.every(item => item.steps.length === 0));
  assert.throws(() => validateCoachPlan(roadmap), /週間/);
  assert.throws(() => validateCoachResponse({ op: 'roadmap', context }, { ...response, milestones: response.milestones.slice(1) }), /件数/);
  const short = { ...context, deadline: context.start, dailyMinutes: 5 };
  const compressed = createCoachPlan(short, validateCoachResponse({ op: 'roadmap', context: short }, response));
  assert.ok(compressed.milestones.every(item => item.date === short.start));
  const steps = validateCoachResponse({ ...request, context: short }, { steps: [{ ...milestone, missions: [task] }] });
  assert.equal(coachMissions(attachCoachSteps(compressed, 'week', steps.steps, short.start))[0].date, short.start);
});

test('specificity, mission roles, parent IDs, completion conditions and total daily time are validated', () => {
  const plan = makePlan();
  const [first, second] = coachMissions(plan);
  assert.equal(first.id, 'week-s1-m1');
  assert.equal(second.date, '2026-12-11');
  assert.deepEqual(validateCoachPlan(plan), plan);
  assert.throws(() => validateCoachResponse(request, { steps: [{ ...milestone, missions: [{ ...task, title: '英語を勉強する' }] }] }), /具体的/);
  assert.throws(() => validateCoachResponse(request, { steps: [{ ...milestone, missions: [task, task] }] }), /重複/);
  assert.throws(() => validateCoachResponse(request, { steps: [{ ...milestone, missions: [{ ...laterTask, minutes: 10 }] }] }), /30分/);
  assert.throws(() => validateCoachPlan(setMission(plan, first.id, { id: 'short-s1-m1' })), /関連付け/);
  assert.throws(() => validateCoachPlan(setMission(plan, second.id, { date: first.date })), /時間/);
  assert.throws(() => readCoachRequest({ ...request, context: { ...context, deadline: '2026-02-30' } }), /日付/);
});

test('short-stage requests reject excessive workload before saving and allow a practical mission without an AI prompt', () => {
  const sameDay = { ...request, starter: true, startDay: context.start, targetDay: context.start };
  assert.throws(() => validateCoachResponse(sameDay, { steps: [{ ...milestone, missions: [task, laterTask] }] }), /期間と1日の作業時間/);
  const fitness = { ...task, title: '家の周りを歩き、歩けた範囲をメモする', resourceId: '', learningPrompt: '' };
  const result = validateCoachResponse(sameDay, { steps: [{ ...milestone, missions: [fitness] }] });
  assert.equal(result.steps[0].missions[0].learningPrompt, '');
  assert.throws(() => validateCoachResponse(sameDay, { steps: [{ ...milestone, missions: [{ ...fitness, title: '家の周りを5分歩く' }] }] }), /数値と時間単位/);
});

test('resources cannot be forged, unavailable links use a search, and generated learning prompts are preserved', () => {
  assert.equal(coachResourceFor(task).source, 'MDN');
  assert.equal(coachResourceFor(task, true).verified, false);
  const result = validateCoachResponse({ op: 'mission', context, step: milestone, current: task, instruction: '教材を選ぶ' },
    { ...task, resourceId: 'https://unverified.example/path' });
  assert.equal(result.resourceId, '');
  assert.equal(new URL(coachResourceFor(result).url).hostname, 'www.google.com');
  assert.equal(new URL(coachResourceFor(result).url).searchParams.get('q'), task.title);
  assert.equal(result.learningPrompt, task.learningPrompt);
});

test('reordering and AI roadmap revisions preserve manual edits and stable associations', () => {
  const initial = makePlan();
  const first = coachMissions(initial)[0];
  const edited = validateCoachPlan(setMission(initial, first.id, { learningPrompt: '自分で書いた学習プロンプト' }));
  const next = mergeCoachRoadmap(edited, context, validateCoachResponse({ op: 'roadmap', context }, response));
  assert.equal(coachMissions(next)[0].learningPrompt, '自分で書いた学習プロンプト');
  assert.deepEqual(next.milestones[0], edited.milestones[0]);
  assert.equal(moveCoachMission(coachMissions(next), 0, 1)[1].id, first.id);
});

test('draft and approved plans survive reopening, with account isolation and one ledger entry', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'do-pank-coach-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'account-a.db');
  const now = new Date(2026, 11, 10, 12);
  let db = openDatabase(filename);
  await migrateDatabase(db);
  let service = createLifeBankService(db, () => now);
  const plan = makePlan();
  const draft = readCoachDraft({ context, periodChosen: true, messages: [{ role: 'user', text: context.title }], plan });
  await service.saveCoachDraft(draft);
  assert.equal((await service.load()).goals.length, 0);
  db.close();
  db = openDatabase(filename);
  t.after(() => db.close());
  await migrateDatabase(db);
  service = createLifeBankService(db, () => now);
  assert.deepEqual(await service.getCoachDraft(), draft);
  const secondDb = openDatabase(join(directory, 'account-b.db'));
  t.after(() => secondDb.close());
  await migrateDatabase(secondDb);
  const other = createLifeBankService(secondDb, () => now);
  assert.equal(await other.getCoachDraft(), null);
  const id = await service.createCoachGoal(context.title, plan);
  assert.equal(await service.getCoachDraft(), null);
  assert.equal(await other.getCoachGoal(id), null);
  const { plan: saved, quests } = await service.getCoachGoal(id);
  assert.equal(saved.revision, 1);
  assert.equal(quests.length, 2);
  const today = await service.load();
  assert.deepEqual(today.quests.map(item => item.id), [quests[0].id]);
  assert.equal((await service.completeQuest(quests[0].id)).amount, 50);
  assert.equal(await service.completeQuest(quests[0].id), null);
  assert.equal((await service.load()).wallet.balance, 50);
  const edited = setMission(saved, quests[1].coachMissionId, { objective: 'POSTの失敗ケースも実装する' });
  const next = await service.saveCoachGoal(id, 1, edited);
  assert.equal(next.revision, 2);
  await assert.rejects(service.saveCoachGoal(id, 1, edited), /別の編集/);
  await assert.rejects(service.saveCoachGoal(id, 2, setMission(next, quests[0].coachMissionId, { title: '既存の完了を編集する' })), /変更できません/);
  assert.equal((await service.getCoachGoal(id)).quests[1].id, quests[1].id);
  now.setDate(12);
  const overdue = (await service.load()).quests;
  assert.deepEqual(overdue.map(item => item.id), [quests[1].id]);
  await assert.rejects(service.completeQuest(quests[1].id), /timer-required/);
  assert.equal((await service.load()).wallet.balance, 50);
});

test('interim schema v6 upgrades to v7 without touching existing plans, rows or balances', async t => {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  const service = createLifeBankService(db, () => new Date(2026, 11, 10, 12));
  const id = await service.createCoachGoal(context.title, makePlan());
  await db.execAsync('DROP TABLE coach_draft; PRAGMA user_version = 6;');
  const before = await service.getCoachGoal(id);
  await migrateDatabase(db);
  assert.deepEqual(await service.getCoachGoal(id), before);
  assert.equal(await service.getCoachDraft(), null);
});


test('timeline illumination reverses with scrolling and adapts to reduced motion and narrow layouts', () => {
  const screen = { length: 720, viewport: 400, contentHeight: 1020, origin: 180, reducedMotion: false };
  assert.equal(coachTimelineTip({ ...screen, scrollY: 0 }), 60);
  assert.equal(coachTimelineTip({ ...screen, scrollY: 300 }), 360);
  assert.equal(coachTimelineTip({ ...screen, scrollY: 100 }), 160);
  assert.equal(coachTimelineTip({ ...screen, scrollY: 619 }), 720);
  assert.equal(coachTimelineTip({ ...screen, length: 110, viewport: 400, contentHeight: 340, scrollY: 0 }), 110);
  assert.equal(coachTimelineTip({ ...screen, reducedMotion: true, scrollY: 0 }), 720);
  assert.equal(coachTimelineUsesColumns(280, 1), false);
  assert.equal(coachTimelineUsesColumns(370, 1.5), false);
  assert.equal(coachTimelineUsesColumns(370, 1), true);
});
