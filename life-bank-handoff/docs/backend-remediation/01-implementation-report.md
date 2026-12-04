# LIFE BANK バックエンド改修実装報告

2026-12-04 JST。対象は `origin/main=3fe22c5` を基点に作った隔離 worktree の未コミット差分 `feature/backend-auth-security-phase6`。元の作業ツリー `codex/life-bank-backend-phase5-6` にある `mobile/src/life-bank/page.tsx` の未コミット変更は触れていない。監査の元表は `docs/audit/01-master-implementation-matrix.md` に保存し、実装後判定を追補した。

## 監査で判明した原因と対応

| 原因 | 実装した修正 | 主なファイル |
|---|---|---|
| Supabase が `persistSession:false` / `autoRefreshToken:false`、画面だけが認証状態を保持 | SecureStore アダプタ、前景更新、復元・購読・失敗状態を持つ認証制御 | `mobile/src/lib/supabase.ts`、`src/services/auth.ts`、`src/services/auth-session.ts` |
| 固定 `life-bank.db` を guest と全アカウントが共有 | guest 旧 DB 保持、UUID 別 DB、切替時の旧サービス破棄・結果無効化 | `src/data/scope.ts`、`src/data/database.native.ts`、`src/data/database-gate.native.tsx`、`src/features/life-bank/*` |
| Phase 6 のサンプル投入・全消去がない | 目標0件限定 `seedDemo()`、現在の1領域だけの6表を原子的に消す `resetDemo()` | `src/services/life-bank.ts`、`src/data/repositories.ts` |
| 時間型が行ボタンから直接完了できる | `completion_type` v2 移行、`timer-required` / `distance-required`、単調時計の有効経過、2分120秒・¥30 | `src/data/completion.ts`、`src/data/schema.ts`、`src/services/life-bank.ts` |
| Store の新規購入と旧ランキング公開が残る | `buyItem` を `store-disabled`、旧ランキング読込・公開を `ranking-retired`。履歴読込と本人行撤回は維持 | `src/services/life-bank.ts`、`src/services/leaderboard.ts` |
| ホーム推薦が最新の行動条件に合わない | `getFirstStep()` が当日・有効目標・未ロック・最短所要分・アカウント領域を評価 | `src/services/plans.ts`、`src/services/life-bank.ts` |

`transactions` の全行合算、`ref_key` UNIQUE、ミッション状態と入金の同一排他トランザクション、既存 `Quest` 型・`quests` 表・`quest:{id}:complete`、健康の距離のみ判定、テンプレート報酬を再利用した。報酬値の不正な保存行は達成前に拒否する。Store の旧 `purchases` と負の支出明細は自動削除・返金しない。ランキング用リモート migration に触れていない。

## 完了方式と現在の機能

- `duration`: タイトルの明示時間または正本テンプレートの集中タイマー説明で分類。直接 `completeQuest` は拒否し、サービスの `startFocusTimer`→有効経過→`completeFocusTimer` で入金する。一時停止時間は加算しない。取消は試行 ID を無効化し、元ミッションを再挑戦可能なまま残す。
- `distance`: `createHealthQuest` と当日の `simulateHealth` の走行距離だけで判定。歩数・睡眠は保存/表示専用。1入力で複数の別行が到達し得る既存仕様。個別 `ref_key` の再入金はない。
- `instant`: イベント/マイクロの行を直接達成できる。`minutes` だけを時間型の根拠にしない。
- 2分経路: 別の `start2` 行に120有効秒のタイマーを要求し、¥30のみ入金。親の満額報酬も状態も変更しない。プロセス終了でタイマーは消え、未完了報酬は発生しない。
- 「はじめの一歩」: `getFirstStep` は次操作と表示用データを返すだけで入金しない。進行中タイマーを優先し、他は短い時間を先にする。

## ファイルと境界

コード変更は `mobile/src/lib/supabase.ts`、`src/services/{auth,auth-session,life-bank,plans,leaderboard}.ts`、`src/data/{scope,completion,database.native,database-gate.native,models,repositories,schema}.ts*`、`src/features/life-bank/{service.native,service,state}.ts*`、型互換の `src/life-bank/overview.ts`、既存/新規 `mobile/tests/*.test.cjs`、CSS 型宣言 `mobile/src/types/css.d.ts`。`src/features/life-bank/state.tsx` と `database-gate.native.tsx` は認証領域を安全に選ぶための最小 Provider/起動境界変更。画面のデザイン・ルート・ナビゲーションは変更していない。文書は `life-bank-handoff/docs/02,13–17`、`docs/audit/01–06`、`docs/backend-remediation/*`。

## 残る課題

Developer B のタイマー UI、認証画面購読、健康入力、seed/reset の2段階確認、推薦カード、利用者向けミッション表記、Store とランキング入口撤去は未実装。実 OAuth、SecureStore、端末の単調時計、iOS/Android の画面結合は未検証。2分派生の翌日再利用、疑似健康の複数報酬、ゲストデータ移転は `docs/16-known-issues.md` に記録した未決方針。詳細な関数・型・エラーは `docs/17-backend-interface.md`、担当分担は `03-frontend-integration-handoff.md`。
