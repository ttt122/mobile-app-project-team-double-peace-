# LIFE BANK 実装ギャップ監査 03 — バックエンド担当の残作業

担当は Developer A。以下は監査結果であり、関数の実装案は未確定契約として扱う。既存の確定済み関数は `docs/17-backend-interface.md` に記載されている。Phase 5 はリモート main にマージ済み。Phase 6 は未着手。

## A1 ローカルデータの利用者境界 — P0

- 欠けている処理。ログイン状態ごとの端末内目標・クエスト・台帳・購入・疑似ヘルスの隔離と、ゲストからログインした時のデータ帰属方針。現在は `mobile/src/data/database.native.ts:16` の固定 `life-bank.db` と、owner 列のない6表を全画面が使用する。Googleアカウントを切り替えても同じデータが表示される構造。
- 待つ画面。`app/auth-test.tsx`、`app/more.tsx`、全ローカル画面。候補ファイル `data/database.native.ts`、`data/schema.ts`、`data/repositories.ts`、`features/life-bank/service.native.ts`、`services/auth.ts`。既存データの移行とゲスト復帰を壊さない方式を先に決める。
- 必要契約。画面が現在のデータ領域を安全に選び直し、サービス状態を破棄・再生成できる公開 API。名前・引数・戻り値は設計時に `docs/17` に追加。別利用者のデータを誤表示しないこと、ログアウトしても元利用者のデータを勝手に消さないこと、切替失敗で半端な状態を残さないことを要件とする。
- テスト。ゲスト→A→B→A、再起動、オフライン、移行前 DB、切替競合。各領域の目標・残高・履歴が混ざらず、既存データが消えない。依存はアカウント帰属の開発者判断。

## A2 セッション永続化と自動更新 — P0

- 欠けている処理。`mobile/src/lib/supabase.ts:13-19` の `persistSession:false`、`autoRefreshToken:false`。 `auth-test.tsx:27` も起動時取得や状態監視を行わない。
- 候補ファイル `lib/supabase.ts`、`services/auth.ts`、必要なら認証状態サービス。Expo SDK 58 と Development Build の対応を調べ、端末で保護された保存先を使う。公開情報の URL / publishable key は環境変数のままとし、秘密鍵をアプリへ入れない。
- 必要契約。セッション取得、変更購読、ログイン/ログアウト、更新・失効時の UI 通知を `docs/17` に定義。既存 `signInWithGoogle(): Promise<User|null>`、`signOut(): Promise<void>` の呼び出し側を維持または移行手順を提示。
- テスト。PKCE 戻り、再起動復元、期限切れ更新、ログアウト、別アカウント、認証失敗。実 Supabase 設定・物理端末の OAuth 復帰は未検証。依存 A1 の境界設計。

## A3 Phase 6 サンプル投入 — P1

- 欠けている処理。`docs/02-feature-specifications.md` F-21 / T-27 の `seedDemo`。現在の `life-bank/overview.ts:40` は UI のメモリサンプルで SQLite に投入しない。
- 候補ファイル `services/life-bank.ts` または `services/seed.ts`、既存 `data/repositories.ts`。目標0件の確認と、プロフィール・分解・初回バッチの作成を同一排他トランザクションで行う。文言、45分、技術・キャリア、ローテーションは `reference/original-demo/ANALYSIS.md` §13 と `samples/goals.json` に従う。
- 契約案 `seedDemo(): Promise<{created:boolean}>`。**案であり未実装**。既存目標が1件でもあれば完全に無操作。UI は確定契約の文書化後に接続する。
- テスト。空状態で正本のプロフィール/目標/10段階/最大4件、2回目無操作、既存目標ありでプロフィールも不変、同時2回呼びで1セットのみ、途中エラーで全ロールバック。合格 T-27。

## A4 Phase 6 全データリセット — P1

- 欠けている処理。`docs/02-feature-specifications.md` F-22 / T-28 の6表全消去。UI の2段階確認は Developer B の担当。
- 候補ファイル `services/life-bank.ts`、`data/repositories.ts`。profile、goals、quests、transactions、purchases、health_sim を同一排他トランザクションで削除。関連するサービスのメモリ状態（タイマー、エネルギーモード）をどう戻すか文書化する。処理の途中失敗と同時操作から整合性を守る。
- 契約案 `resetDemo(): Promise<void>`。**案であり未実装**。確認ダイアログ自体をサービスに入れない。リセット後 `load()` が空状態、残高0、履歴0、所有0、疑似ヘルス0になることを要求。
- テスト。全6表、リセット再実行、部分失敗時ロールバック、生成・購入との同時操作、再起動後の空状態。UI の1段階目取消は B が検証。合格 T-28。

## A5 Phase 6 最終バックエンドゲート — P1

- `npm test`、`./node_modules/.bin/tsc --noEmit`、`npm run lint` を Phase 6 統合後に再実行。`docs/14` の T-27/T-28 を追加し、T-03〜T-26 の既存テストとの回帰を確認。`docs/15` §1・§6 のうちサービス・台帳で検証できた項目を列挙し、画面/端末ゲートは B に引き渡す。
- `docs/17-backend-interface.md` に A3/A4 の確定シグネチャ、型、エラー、リセット後の状態を追加。Phase 5 の既存公開関数 `createHealthQuest`、`getHealthSim`、`simulateHealth` は残す。Phase 6 完了報告前に実コードと仕様を一致させる。

## A6 疑似ヘルス報酬の仕様・濫用リスク — P1 判断

- **確認済み挙動**。`services/health.ts:3-6` は当日の `status !== 'done'` の距離クエスト全件を、同じ `runKm` で判定する。`skipped` も含む。`life-bank.ts:343` は同一日に距離クエストを複数作成でき、`life-bank.ts:357` は入力の自己申告値を受け取る。個別クエストへの再入金は `ref_key` とトランザクションで防ぐ。
- **リスク**。一つの入力で複数の未達成クエストが入金され得る。入力を 200 km にすることも現在の検証範囲内。これは現行デモの再現と一致するため、監査だけで上限、1入力1クエスト制限、skipped 除外を加えない。経済ルールを変えるなら開発者の明示決定と docs/16 更新が必要。
- テストは `phase5.test.cjs:62,139,152` が既に対象を含む。UI 接続時に結果が複数件のとき表示が欠落しないことを B と確認。

## A7 ランキング撤去と社会機能への移行 — P0 / 別タスク

- 最新のチーム決定では総資産ランキングを撤去する。現在の `services/leaderboard.ts`、`supabase/migrations/20261203023702_asset_leaderboard.sql`、`docs/17` §9、画面 `app/stocks.tsx` が残る。DB migration が実環境へ適用済みかは未確認。破壊的な DB 変更は別レビュー対象。
- A はバックエンド API と移行済み DB の扱いを決め、B は画面と入口を撤去する。社会機能 S1〜S6 は別タスクで、認証永続化と所有者境界に依存する。フレンド・投稿には残高・金額を載せない。競合を避けるため `docs/17` の編集は Phase 6 → social の順に統合する。

## 確認済みのデータ整合性と未検証点

- 台帳 `transactions.ref_key` は UNIQUE（`data/schema.ts:44`）。`LifeBankService` は操作をインスタンス内で直列化し、書込は SQLite 排他トランザクション。複数回達成と購入のロールバックは Node SQLite テストで確認した。実端末の並行・プロセス再起動は画面側の最終ゲート待ち。
- Supabase ランキング migration は非公開スキーマ、RLS、公開 RPC の grant を定義している（`supabase/migrations/20261203023702_asset_leaderboard.sql:1-90`）。適用済み DB・実アカウント・RLS の接続試験は今回実施していない。端末内台帳残高をサーバーで検証する仕組みはない。
- 目標削除では関連クエストだけを削除し、取引履歴は保持する（`life-bank.ts:294`）。これは `docs/16` #11 に沿う。全リセットは別契約で、台帳も削除する。

## 2026-12-04 実装後の残作業判定

上の A1〜A7 は当初監査の履歴。A1/A2/A3/A4/A5 のコードと Node SQLite/モック試験は `feature/backend-auth-security-phase6` の未コミット差分で実装済み。A6 は自己申告値で複数行が達成される既存仕様を維持し、二重入金を回帰試験した。A7 は旧公開/取得 API を拒否し、既存本人行の撤回 API を残した。`docs/17` は更新済み。

| 順位 | 残るバックエンド課題 | 依存・確認方法 |
|---|---|---|
| P0 | 実 Supabase Google OAuth、SecureStore 復元・失効・切替を Development Build で検証 | 有効な設定とテストアカウント。画面側購読が必要 |
| P0 | ゲスト/A/B の最新画面で保存・再起動・切替・旧操作遮断を iOS/Android で確認 | B の接続後、端末テスト |
| P0 | 旧ランキングのリモート適用状態と本人行撤回の運用判断 | production を変更せず読み取り監査、別レビュー |
| P1 | 時間型の分類例外と cross-day 2分派生再利用の製品方針 | 開発者判断後に必要な移行/試験 |
| P2 | `expo-secure-store` に保存するセッション長の実機確認 | OAuth 実セッション。2KB 超なら安全な保存方式を再検討 |

Store 新規購入はバックエンドで停止し、旧 `purchases` と支出台帳は保持。UI 撤去は B の責任。詳細は `docs/backend-remediation/05-remaining-backend-backlog.md`。
