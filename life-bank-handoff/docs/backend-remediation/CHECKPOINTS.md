# LIFE BANK バックエンド実装チェックポイント

## Stage 1 — 認証と利用者別データ境界（2026-12-04）

1. 変更: `mobile/src/lib/supabase.ts`、`src/services/auth*.ts`、`src/data/{scope,database.native,database-gate.native}.ts*`、`src/features/life-bank/{service.native,service,state}.ts*`、`src/services/life-bank.ts`、`mobile/tests/{auth-session,scope}.test.cjs`。SecureStore による Supabase セッション保存、前面時の自動更新、認証状態の復元・購読、UUID 別 DB、旧 `life-bank.db` のゲスト保持、切替時の旧サービス・UI キャッシュ無効化を実装。
2. 保留: 既存アカウント画面への認証購読表示、実 Google OAuth、実 Supabase、iOS/Android 実機での SecureStore 容量・復帰確認、React Provider の端末通し検証。ゲストの既存台帳を認証利用者へ自動移転しない。
3. 検証: `npm test` 41/41 成功（従来36件、追加5件）。認証の復元・失効・購読解除・古い応答、ゲスト/A/B の目標・台帳・購入・疑似健康の分離、再開を Node モックと一時 SQLite で確認。`npm run lint` 成功、`git diff --check` 成功。`tsc --noEmit` は作業開始前からある CSS import 型宣言2件で失敗（新規型エラーなし）。関連 ID: T-01、T-16、T-29、T-31、T-32。
4. 差異と判断: 旧仕様の単一 `life-bank.db` はゲスト専用として維持し、認証ユーザーの新 DB に自動で所有権を付けない。Supabase 公式 React Native 文書の保存・前景更新、Expo 公式 SecureStore 文書を参照。SQLite 内のアプリデータ自体は暗号化されない。
5. 未決定: ゲストデータの明示的な移転 UX とポリシー。SecureStore の大きいセッション値に対する実機挙動、接続先認証設定・RLS は実サービスで要確認。

## 承認済み P0 追加要件 — 時間型ミッションと Store 停止（2026-12-04）

1. 変更: `mobile/src/data/{completion,models,repositories,schema}.ts`、`src/services/life-bank.ts`、デモ型の `src/life-bank/overview.ts`、関連テスト。クエストに `completion_type` を追加し、v1 の既存行をタイトル・種別から非破壊判定して v2 へ移行。時間型の `completeQuest` は `timer-required`、距離型は `distance-required`。タイマーの本番経過時計に単調増加 `performance.now()` を使用。Store の `buyItem` は `store-disabled`、過去の購入一覧と支出台帳は保持。
2. 保留: タイマー UI 接続、取消の確認ダイアログ、Store 入口の画面撤去は B の担当。プロセス終了でメモリタイマーは破棄され、報酬は発生しない。2分派生の過去日再利用は docs/16 #3 の現行挙動を保持し、将来の方針判断待ち。
3. 検証: `node --test tests/{timer-mandatory,phase4,scope}.test.cjs` 15/15 成功。T-12/T-13/T-14/T-16、旧 DB 移行、Store 停止と旧データ維持を確認。最終全件・型・lint は後続 Stage と合わせて再実行する。
4. 差異と判断: 「時間が指定された行動」はタイトルの分・時間表記と正本テンプレートのタイマー説明から判定。`minutes` はイベント型では見積時間なので、それだけでは時間型にしない。追補の新決定が旧デモの即時達成・Store MVP 要件より優先する。既存 `Quest`、`completeQuest`、`quest:{id}:complete` は維持。
5. 未決定: 同じ疑似健康入力で複数行への入金、2分派生の翌日再作成、ゲストデータ移転。実機の単調時計・バックグラウンド計測は未検証。

## Stage 2 — Phase 6 サンプル投入と領域別リセット（2026-12-04）

1. 変更: `mobile/src/services/life-bank.ts` の `seedDemo(): Promise<{created:boolean}>` と `resetDemo(): Promise<void>`、`src/data/repositories.ts` の `clearAll()`、`mobile/tests/phase6.test.cjs`。`src/types/css.d.ts` は既存 CSS import の型宣言不足を解消。seed は目標0件でのみ profile（未設定時）・目標・分解・初回バッチを1排他トランザクションで作成。reset は当該 DB の6表だけを同一排他トランザクションで消し、成功時にタイマーとモードを初期化。
2. 保留: 投入・リセットの画面ボタンと2段階確認は B の担当。既存プロフィールがあるが目標0件の場合は安全のため上書きせず、その能力メモと時間を使う。実 DB を対象とするテストは実施せず、一時 SQLite のみ。
3. 検証: `node --test tests/phase6.test.cjs` 6/6 成功。T-27: 内容、二重投入、既存保護、同時呼び、途中失敗ロールバック。T-28: 6表、再開後空状態、失敗時ロールバック、他領域の保持。`tsc --noEmit` 成功（事前の CSS 宣言2件を上記ファイルで解消）。全件・lint は最終ゲートで再実行。
4. 差異と判断: `samples/goals.json` の旧分解文は正本 `plans.json` の現在文言と異なるため、サンプルのプロフィール・目標値を採り、分解は既存 `buildBreakdown`、ミッションは既存 `pickQuests` を使う。日次シフトも通常の目標作成と同じ。金銭台帳は seed で作らない。
5. 未決定: 既存プロフィールを保持したままサンプルを投入する画面説明。実機のリセット取消と再起動後表示は B の検証待ち。

## Stage 3 — 台帳・疑似健康・はじめの一歩（2026-12-04）

1. 変更: `mobile/src/services/life-bank.ts` の入金時報酬検証と `getFirstStep()`、`src/services/plans.ts` の決定的な最短時間優先選定、`mobile/tests/{integrity,first-step}.test.cjs`。現在日・有効目標・未達成・未スキップ・未ロック・完了方式を確認し、開いているタイマーを優先して返す。
2. 保留: ホーム画面の「はじめの一歩」カードは B の担当。疑似健康の自己申告・同一入力で複数入金・skipped 対象は承認済みデモ挙動として維持。活動を1件に制限する経済ポリシーは未決定。
3. 検証: `npm test` 61/61 成功、`tsc --noEmit` 成功、`npm run lint` 成功。T-16/T-20/T-23〜T-25/T-28 の回帰、旧健康値で新規行が即時達成しないこと、複数対象、無効報酬、reset 競合を確認。画面・端末の結合検証は未実施。
4. 差異と判断: 旧 `nextAction` は種類を優先したが、追補の最短所要時間優先に更新。スキルは従来どおり実行全体をブロックせず、推薦のみロック状態を除外。時間型は推薦で自動達成せずタイマー導線を返す。
5. 未決定: 疑似健康活動の報酬上限・消費距離、スキップ行の対象からの除外など。現行の報酬式は変更しない。

## Stage 4 — 総資産ランキングの安全な停止（2026-12-04）

1. 変更: `mobile/src/services/leaderboard.ts` の読込と新規公開を `ranking-retired` で停止し、既存公開関数の名前は保持。`withdrawAssetTotal()` は既掲載データを本人が取り消すため維持。`mobile/tests/ranking-retirement.test.cjs` を追加。
2. 保留: `app/stocks.tsx` とメニュー入口・サンプルランキングの撤去は B の担当。適用済みかもしれない `supabase/migrations/20261203023702_asset_leaderboard.sql` は変更しない。接続先の適用状況は未確認、破壊的な DB 後片付けは別レビュー。
3. 検証: ランキング読込と公開が Supabase に接続せず拒否する Node テストを含む全61件成功。TypeScript、lint 成功。実 Supabase の RLS/適用状況は未検証。
4. 差異と判断: 旧デモのランキングは最新の撤去決定により停止。本人の既存公開行を消すための取り消し API は残す。現行画面の import 互換性を維持。
5. 未決定: 既存参加者の告知と取り消し導線、リモート関数・表を後日削除する時期と migration 適用確認。

## Stage 5 — 最終検証・文書・フロント引き継ぎ（2026-12-04）

1. 変更: `docs/02-feature-specifications.md`、`docs/13-implementation-plan.md`、`docs/14-test-plan.md`、`docs/15-acceptance-criteria.md`、`docs/16-known-issues.md`、`docs/17-backend-interface.md`、`docs/audit/01–06` を現行判断に追補し、`docs/backend-remediation/01–05` の日本語報告を作成。`auth-session.ts` と `state.tsx` の古い非同期応答を追加抑止し、認証競合テストを1件追加。
2. 保留: B の画面導線・文言・Store/ランキング撤去、実 OAuth、Expo Go/Development Build、iOS/Android 端末通し操作。旧監査行は履歴として保存し、現行数値を追補した。
3. 検証: `npm test` 62/62、`TZ=Asia/Tokyo npm test` 62/62、`TZ=America/Los_Angeles` の健康/Phase 6/推薦18/18、`tsc --noEmit`、`npm run lint`、`git diff --check` 全成功。T-03〜T-28 と T-31〜T-39 のバックエンド/データ該当項目。シミュレータ起動中0台・ビルドなしのため UI smoke 未実施。`docs/15` のサービス側のみ合格、画面全体の合格は0/60。
4. 差異と判断: タイマー必須・Mission 名・Store 停止は後続の承認済み追補を優先。内部識別子と履歴台帳は維持。Store 購入機能は現行 active MVP 50件の分母から除き、ランキング撤去は P0 として含む。原監査60件も併記し進捗を水増ししない。
5. 未決定: ゲストデータ移転、疑似健康複数報酬、翌日2分派生、タイマー永続化、旧ランキングの remote cleanup。具体的な次作業と工数は `05-remaining-backend-backlog.md`。
