const { spawnSync } = require('node:child_process');

const upstream = 'refs/remotes/origin/main';

function git(args, capture = false) {
  const result = spawnSync('git', args, {
    encoding: 'utf8',
    stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} に失敗しました。`);
  return capture ? result.stdout.trim() : '';
}

function checkWorkingTree() {
  if (git(['branch', '--show-current'], true) !== 'main') {
    throw new Error('同期するには、作業を保存してから main に切り替えてください。');
  }
  if (git(['status', '--porcelain', '--untracked-files=all'], true)) {
    throw new Error('未保存の変更があります。コミットまたは退避してから再実行してください。');
  }
}

try {
  checkWorkingTree();
  git(['fetch', '--no-tags', '--no-write-fetch-head', 'origin', `refs/heads/main:${upstream}`]);
  checkWorkingTree();

  const localOnly = git(['rev-list', '--count', `${upstream}..HEAD`], true);
  if (localOnly !== '0') {
    throw new Error('手元の main に共有版にないコミットがあります。履歴を確認してから再実行してください。');
  }

  git(['merge', '--ff-only', upstream]);
  console.log(`main の同期が完了しました（${git(['rev-parse', '--short', 'HEAD'], true)}）。`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
