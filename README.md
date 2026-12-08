# mobile-app-project-team-double-peace-
Cross-platform mobile application

## チームの変更を取り込む

変更は作業ブランチからプルリクエストを作り、共有の `main` にマージします。
他のメンバーは手元の作業を保存して `main` に切り替え、リポジトリのルートで同期コマンドを実行します。

```sh
node mobile/scripts/sync-main.cjs
```

同期コマンドは GitHub の `main` を取得し、手元の `main` を早送りで更新します。
未コミットの変更や、手元の `main` にしかないコミットがある場合は停止します。
作業ブランチにも同期済みの内容を入れる場合は、そのブランチに切り替えてから `git merge main` を実行してください。

同期コマンドを初めて取得するときは、GitHub Desktop で `main` を選び、**Fetch origin**、**Pull origin** の順に実行できます。
ターミナルでは次の2行で同じ更新ができます。

```sh
git fetch --no-write-fetch-head origin refs/heads/main:refs/remotes/origin/main
git merge --ff-only refs/remotes/origin/main
```
