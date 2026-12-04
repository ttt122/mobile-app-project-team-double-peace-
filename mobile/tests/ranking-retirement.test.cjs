const assert = require('node:assert/strict');
const test = require('node:test');

const { LeaderboardUnavailableError, loadAssetLeaderboard, publishAssetTotal } =
  require('../src/services/leaderboard.ts');

test('retired ranking read and publish paths reject without contacting Supabase', async () => {
  for (const call of [() => loadAssetLeaderboard(), () => publishAssetTotal(500)]) {
    await assert.rejects(call(), (error) =>
      error instanceof LeaderboardUnavailableError && error.code === 'ranking-retired');
  }
});
