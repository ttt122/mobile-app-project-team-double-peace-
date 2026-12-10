const assert = require('node:assert/strict');
const test = require('node:test');

const { deriveCompletionType } = require('../src/data/completion.ts');
const { migrateDatabase } = require('../src/data/schema.ts');
const { createLifeBankService, MissionCompletionError, FocusTimerError } = require('../src/services/life-bank.ts');
const { openDatabase } = require('./sqlite.cjs');

async function setup(t) {
  const db = openDatabase();
  t.after(() => db.close());
  await migrateDatabase(db);
  let wall = new Date(2026, 11, 4, 12);
  let elapsed = 0;
  const api = createLifeBankService(db, () => wall, () => elapsed);
  const controls = { setWall: (value) => { wall = value; }, advance: (ms) => { elapsed += ms; } };
  return { db, api, controls };
}

async function createTimed(api) {
  await api.createQuest({ title: '30分間勉強する', minutes: '30', reward: '500', goalId: null });
  return (await api.load()).quests.find((quest) => quest.title === '30分間勉強する');
}

test('completion type derives from the mission wording and preserves event and distance mechanisms', () => {
  assert.equal(deriveCompletionType('normal', '30分間勉強する', ''), 'duration');
  assert.equal(deriveCompletionType('micro', '英語の音声を5分聞く', ''), 'duration');
  assert.equal(deriveCompletionType('micro', 'VS Codeを開く', ''), 'instant');
  assert.equal(deriveCompletionType('normal', '作品を1つ公開する', ''), 'instant');
  assert.equal(deriveCompletionType('normal', '制作を始める', 'タイマーで集中セッションを記録する'), 'duration');
  assert.equal(deriveCompletionType('health', '1km走る', ''), 'distance');
  assert.equal(deriveCompletionType('start2', '2分スタート', ''), 'duration');
});

test('T-12/T-16: direct completion is blocked and full reward requires exact active duration', async (t) => {
  const { api, controls } = await setup(t);
  const mission = await createTimed(api);
  assert.equal(mission.completionType, 'duration');
  await assert.rejects(api.completeQuest(mission.id), (error) =>
    error instanceof MissionCompletionError && error.code === 'timer-required');
  const started = await api.startFocusTimer(mission.id);
  assert.equal((await api.load()).wallet.balance, 0);
  controls.setWall(new Date(2026, 11, 4, 13));
  await assert.rejects(api.completeFocusTimer(started.id), FocusTimerError);
  controls.advance(1_799_000);
  assert.equal((await api.getFocusTimer()).remainingSeconds, 1);
  await assert.rejects(api.completeFocusTimer(started.id), FocusTimerError);
  controls.advance(1_000);
  assert.equal((await api.getFocusTimer()).canComplete, true);
  assert.deepEqual(await api.completeFocusTimer(started.id), { title: mission.title, amount: 500 });
  assert.equal(await api.completeFocusTimer(started.id), null);
  assert.equal((await api.load()).wallet.balance, 500);
  assert.equal((await api.load()).history.length, 1);
});

test('T-13: multiple pauses exclude inactive time and cancellation invalidates stale handles', async (t) => {
  const { api, controls } = await setup(t);
  const mission = await createTimed(api);
  const first = await api.startFocusTimer(mission.id);
  controls.advance(60_000);
  await api.pauseFocusTimer(first.id);
  controls.advance(3_600_000);
  assert.equal((await api.getFocusTimer()).elapsedSeconds, 60);
  await api.resumeFocusTimer(first.id);
  controls.advance(30_000);
  await api.pauseFocusTimer(first.id);
  controls.advance(600_000);
  assert.equal((await api.getFocusTimer()).elapsedSeconds, 90);
  assert.equal(await api.discardFocusTimer(first.id), true);
  assert.equal(await api.completeFocusTimer(first.id), null);
  assert.equal((await api.load()).wallet.balance, 0);
  const restarted = await api.startFocusTimer(mission.id);
  assert.notEqual(restarted.id, first.id);
  assert.equal(restarted.elapsedSeconds, 0);
  assert.equal((await api.load()).quests.find((q) => q.id === mission.id).status, 'todo');
});

test('T-14: both two-minute paths need 120 active seconds and only pay the derived mission', async (t) => {
  const { api, controls } = await setup(t);
  const parent = await createTimed(api);
  const derived = await api.startTwoMinute(parent.id);
  assert.equal(derived.completionType, 'duration');
  await assert.rejects(api.completeQuest(derived.id), (error) => error.code === 'timer-required');
  const timer = await api.startFocusTimer(derived.id);
  controls.advance(119_000);
  await assert.rejects(api.completeFocusTimer(timer.id), FocusTimerError);
  controls.advance(1_000);
  assert.deepEqual(await api.completeFocusTimer(timer.id), { title: derived.title, amount: 30 });
  assert.equal((await api.load()).wallet.balance, 30);
  assert.equal((await api.load()).quests.find((q) => q.id === parent.id).status, 'todo');
  assert.equal(await api.completeQuest(derived.id), null);
});

test('in-timer two-minute completion cannot pay a parent reward or another account', async (t) => {
  const { api: a, controls } = await setup(t);
  const { api: b } = await setup(t);
  const parent = await createTimed(a);
  const timer = await a.startFocusTimer(parent.id);
  assert.equal(await b.completeFocusTimer(timer.id), null);
  controls.advance(119_000);
  await assert.rejects(a.completeFocusTimer(timer.id, 'two-minute'), FocusTimerError);
  controls.advance(1_000);
  assert.equal((await a.completeFocusTimer(timer.id, 'two-minute')).amount, 30);
  assert.equal((await a.load()).wallet.balance, 30);
  assert.equal((await b.load()).wallet.balance, 0);
  assert.equal((await a.load()).quests.find((q) => q.id === parent.id).status, 'todo');
});

test('v1 database migrates completion types without deleting existing account rows', async (t) => {
  const db = openDatabase();
  t.after(() => db.close());
  await db.execAsync(`
    CREATE TABLE quests (id INTEGER PRIMARY KEY, goal_id INTEGER, title TEXT, detail TEXT, kind TEXT, status TEXT, reward INTEGER, completed_at INTEGER);
    CREATE TABLE goals (id INTEGER PRIMARY KEY);
    CREATE TABLE profile (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY, amount INTEGER, ref_key TEXT, type TEXT, created_at INTEGER);
    INSERT INTO profile VALUES (1, 'legacy');
    INSERT INTO transactions (id, amount) VALUES (1, 80);
    INSERT INTO quests (id, title, detail, kind) VALUES (1, '30分間勉強する', '', 'normal');
    INSERT INTO quests (id, title, detail, kind) VALUES (2, 'VS Codeを開く', '', 'micro');
    INSERT INTO quests (id, title, detail, kind) VALUES (3, '1km走る', '', 'health');
    PRAGMA user_version = 1;
  `);
  await migrateDatabase(db);
  assert.deepEqual((await db.getAllAsync('SELECT completion_type AS type FROM quests ORDER BY id')).map((r) => r.type),
    ['duration', 'instant', 'distance']);
  assert.equal((await db.getFirstAsync('SELECT name FROM profile')).name, 'legacy');
  assert.equal((await db.getFirstAsync('SELECT amount FROM transactions')).amount, 80);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 6);
});
