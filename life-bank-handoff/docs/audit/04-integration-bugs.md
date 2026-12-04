# LIFE BANK 実装ギャップ監査 04 — 接続不備と確認課題

確定はソースで追えた事実、未検証は端末・外部環境で確認できていないもの。担当 A はバックエンド、B はフロントエンド。最新 UI を含む `origin/main=3fe22c5` と Phase 5 の実コードを基準にした。

| ID | 種別・優先 | 接続経路と欠けた箇所 | 影響 | 修正担当・確認方法 |
|---|---|---|---|---|
| I01 | 確定・P0 | `origin/main:app/quests.tsx:43` → `TimerShortcut` → `focus-timer.tsx:33-57` → ローカル `updateCountdown`。クエスト ID は渡らず `LifeBankService.startFocusTimer:385` / `completeFocusTimer:405` は呼ばれない。 | 表示上のタイマーが終了しても quest は done にならず入金なし。 | B。行から対象 ID を渡し、サービスの snapshot を表示・停止・完了し、残高と履歴を再読込。T-12/T-13。 |
| I02 | 確定・P0 | `origin/main:focus-timer.tsx:35` は閉じると `visible=false` のみ。サービスの `discardFocusTimer` と未接続。画面の reducer 状態はモーダル外でも残る。 | 「閉じる＝破棄」という docs/15 §5 に一致しない。 | B。閉じる時にサービス破棄し、再開時は初期スナップショット。T-13。 |
| I03 | 確定・P1 | `app/more.tsx:97` → `auth-test.tsx:27` の `useState<User|null>` は `getSession` / 認証変更購読なし。`lib/supabase.ts:15-16` は永続化と自動更新を無効化。 | 起動・再訪でログイン UI が復元せず、セッション失効が画面へ反映されない。 | A が永続化/更新/購読契約、B が表示連携。Dev Build で再起動・期限切れ・ログアウト。 |
| I04 | 確定・P0 | `auth-test.tsx` のログイン状態と `features/life-bank/service.native.ts` → `database.native.ts:16` の固定 `life-bank.db` が独立。 | 別 Google アカウントでも同じローカル6表を見る構造。ユーザー固有と誤解すると情報混在。 | A がデータ境界/移行設計、B が切替時の再初期化。ゲスト→A→B→A の目標・残高・履歴を照合。 |
| I05 | 確定・P1 | `app/skills.tsx:19-49` は保存 JSON の levels のみ表示。`life-bank.ts:234` の `getGoalSkills(goalId)` は未呼出し。 | 習得/進行中/次/ロック状態と5スキルが表示されない。 | B。`GoalSkills` を読み、目標切替・達成後に再取得。T-07/T-18。 |
| I06 | 確定・P1 | `app/bank.tsx:33-51` は累計と履歴。`life-bank.ts:230` の `getBankSummary()` 未呼出し。 | 週/月/年、分野ドーナツ、14日推移、目標別獲得がない。 | B。集計を画面に接続し台帳手計算で検証。T-17。 |
| I07 | 確定・P1 | `app/store.tsx:34,94` は残高不足でボタン無効。`StoreBalanceError` の文言を利用者へ示す経路はない。 | T-22 の不足額が分からない。 | B。無効の理由と不足額を表示し、競合で不足した場合のサービスエラーも表示。T-22。 |
| I08 | 確定・P1 | `app/quests.tsx:62-67` の Toast は直接達成の callback でのみ設定。`features/life-bank/state.tsx:31,105` の共通 toast は描画箇所がない。 | タイマー・疑似ヘルスの入金演出が接続されていない。 | B。全入金経路を共通表示に流し、ゼロ入金なら通知なし。T-12/T-23/T-25。 |
| I09 | 確定・P1 | `services/life-bank.ts:343-376` の Phase 5 API に `app/quests.tsx` からの参照がない。 | 距離クエストを作れず、入力→自動達成→残高更新の流れが始まらない。 | B。入力、結果配列、再読込と注意書きを接続。T-23〜T-26。 |
| I10 | 確定・P1 | `life-bank/overview.ts:40` のメモリサンプルと `docs/02` F-21 の SQLite seed は別経路。`life-bank.ts` に seed なし。 | 目標0件の「サンプルデータで試す」は永続化されない。 | A が Phase 6 seed、B がボタン。T-27。 |
| I11 | 確定・P0 | 先のチーム決定はランキング撤去だが `app/stocks.tsx`、`services/leaderboard.ts`、`page.tsx` の入口が残る。 | 不要な架空資産の共有導線が利用者に見える。 | A/B。UI とサーバー側の既存データ・migration の扱いを決め、入口が消えたことを確認。 |
| I12 | 未検証・P1 | `features/life-bank/state.tsx:71-81` は操作成功 callback の後で `api.load()`。`store.tsx:54-57` は購入成功 callback で所有一覧を先に更新。 | その後の再読込に失敗した場合、表示の一部だけが新しい可能性。DB は購入済み。 | B。再読込失敗時に共通エラーと再試行を示す。通信/DB エラー注入で確認。 |
| I13 | 未決・P2 | `life-bank.ts:338` は直接達成を許す。タイマー必須化 A/B/C の決定記録は `docs/16` にない。 | 「時間型クエストは必ず経過後」の案を今の動作は満たさない。 | 開発者決定後、A が完了条件・エラー、B が行導線を揃える。決定前は現行デモの即時達成仕様。 |
| I14 | 未検証・P1 | `origin/main:focus-timer.tsx:22-27` は AppState 復帰で自前時計を更新し、サービスの注入時計/ID を見ない。 | バックグラウンド・日付跨ぎ・プロセス終了時の画面とサービスが一致する保証なし。 | B。接続後に iOS/Android で T-12/T-13 と known-issue #12 を実測。 |

## Phase 5 の実行経路

現在の画面には開始点がない。サービス単体では `createHealthQuest(1)` が `quests` に `kind='health'`、`reward=500`、`targetKm=1` を作成する。`simulateHealth({steps:8234,runKm:1.2,sleepHours:6.5})` は `health_sim` を当日で上書きし、`reachedHealthQuests` が当日の対象行を返し、`depositQuest` が `quest:{id}:complete` を台帳へ記録して done にする。返値 `deposits` は新規入金のみ。再更新時は空配列で、`load().wallet` と `load().history` が画面に使える。Node SQLite テスト `phase5.test.cjs:23-164` はこの経路、日付跨ぎ、範囲外、ロールバックを確認した。実機 UI とアプリ再起動を含む全経路は未検証。

## 既存仕様上のリスク

- 同じ疑似走行距離で複数の当日クエストが完了する（`health.ts:5`）。これは今回のテストでも確認した現行仕様。個別の二重入金とは別問題。
- `skipped` の疑似ヘルスクエストが距離達成で done に変わる（`health.ts:5`）。これもデモ実測どおり。一般の `skipQuest` はペナルティなしで、画面からの直接達成は不可。
- `startTwoMinute` は日付を問わず同タイトルの派生クエストを再利用する（`life-bank.ts:128-136`）。`docs/16` #3 に記録済み。翌日の一覧に現れない可能性があるため、UI は返された ID を直接扱う。

## 2026-12-04 実装後の再判定

上表は監査当日の経路。現在 I03/I04 のサービス・DB 側、I10 の seed 側、I11 のランキングサービス側、I13 の時間型直接達成阻止は実装済み。I13 の製品判断は必須化で確定した。I01/I02/I05/I06/I08/I09/I10 の画面側、I11 の画面入口、I14 の実機経路は未解決。I07 の Store 購入 UI は現行 MVP から撤去対象であり、不足額表示の実装対象ではない。I12 は旧購入画面ではなく一般の `run` 成功後再読込の順序リスクとして残る。

新たな統合注意点: `completeQuest(duration)` は `timer-required`、`completeQuest(distance)` は `distance-required`。旧 UI がこの API を無条件に呼ぶと入金せずエラーになる。`Quest.completionType` で入口を分けること。`buyItem` は `store-disabled`、旧ランキング取得・公開は `ranking-retired`。独立画面タイマーの表示秒数は報酬判定に使用しない。
