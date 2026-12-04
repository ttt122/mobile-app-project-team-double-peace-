# LIFE BANK 実装ギャップ監査 01 — マスター表

監査日 2026-12-04 JST。対象は外側の `mobile/` と `life-bank-handoff/`。作業ツリーは `codex/life-bank-backend-phase5-6` の `a6c1d49` でクリーン。非破壊の `git fetch --prune origin` 後、`origin/main=3fe22c5` を確認した。PR #12 により Phase 5 は **リモート main にマージ済み**。ローカル `main=6948a0e` は古い。PR #11 の UI は `origin/main` にのみ含まれ、下表ではそれを最新 UI として扱う。作業ツリーは切り替えていない。リモート追跡ブランチに `origin/main` 未マージのコードは見つからなかった。リモート上の別開発者の未 push 作業は確認不能。

分類は A＝両層と結合検証が完了、B＝バックエンドあり・画面なし、C＝画面あり・必要なバックエンドなし、D＝両層あり・接続または検証が不足、E＝両層なし。**A は0件**。ソースから接続が読めるだけでは結合検証済みとしない。画面だけで完結する機能も、永続化・端末検証・接続を含む監査単位にしている。

表の `実` は必要な機能をコード上で実装、`一部` は部分実装、`無` はなし。検証欄の `S` はソース確認、`U` は単体テスト、`DB` は Node SQLite 結合テスト、`R` は過去の報告のみ。画面結合テスト `FI`、今回のシミュレータ実測 `Sim`、実機実測 `Dev` は全行で未実施。参照パスはリポジトリ直下からの相対パス。工数は1人の実装・自動検証のおおよその幅で、実機待ちとレビュー待ちは含まない。

表中の短いソース名は `mobile/src/` 以下のファイルを指す。`app/`、`life-bank/`、`services/`、`data/`、`features/life-bank/` を区別して記した。`origin/main:` の付いた箇所は現在の作業ツリーではなく、マージ済みのリモート main から `git show` で確認した行。

| ID | 機能・要求 | Phase | FE | BE | 接続 | 分類 | 検証 | 根拠 | 残作業・担当 | 優先 | 依存 | 工数 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| M01 | Google サインイン、F-23外・チーム追加 | 認証 | 実 | 実 | 一部 | D | S | `app/auth-test.tsx:27` → `services/auth.ts:42` | Bが復帰・エラー導線、Aが実アカウント検証 | P1 | Dev Build | 0.5–2日 |
| M02 | OAuth によるアカウント作成 | 認証 | 一部 | 実 | 一部 | D | S | `auth.ts:49,103`、`app/auth-test.tsx:71` | A/Bで初回登録フローを実測 | P2 | M01 | 0.5–1日 |
| M03 | ログアウトと再ログイン | 認証 | 実 | 実 | 一部 | D | S | `auth-test.tsx:53` → `auth.ts:112` | A/Bで復帰と残存状態を検証 | P1 | M05 | 0.5–1日 |
| M04 | セッション永続化 | 認証 | 一部 | 無 | 無 | C | S | `lib/supabase.ts:15-17` は `false`、画面は `useState` | Aが安全な保存・復元、Bが起動時反映 | P0 | M01 | 1–2日 |
| M05 | トークン自動更新・認証状態監視 | 認証 | 一部 | 無 | 無 | C | S | `lib/supabase.ts:15`、`auth-test.tsx:27` | Aが更新・監視、Bが画面連携 | P0 | M04 | 1–2日 |
| M06 | アカウント切替 | 認証 | 一部 | 一部 | 一部 | D | S | `auth.ts:55` の選択プロンプト、`auth-test.tsx:27` | Aが切替時データ境界、Bが画面更新 | P0 | M07 | 1–2日 |
| M07 | ゲストと認証利用者のデータ分離 | 認証 | 一部 | 無 | 無 | C | S | `database.native.ts:16` は固定 DB、`schema.ts:7-70` に owner 列なし | Aが移行・隔離方針、Bが切替導線 | P0 | 設計判断 | 2–5日 |
| M08 | クラウド同期 | P2 | 無 | 無 | 無 | E | S | `docs/12-demo-scope.md:56`、ローカル DB のみ | A/B、MVP外か決定 | P3 | M07 | 5–10日 |
| M09 | プロフィール保存、F-01/T-05 | 2 | 実 | 実 | 接続 | D | S,DB,R | `app/more.tsx:17-30` → `life-bank.ts:260` | Bが再起動実測 | P1 | なし | 0.5–1日 |
| M10 | 目標作成・6分野、F-02/T-03 | 2 | 実 | 実 | 接続 | D | S,DB,R | `app/more.tsx:123-139` → `life-bank.ts:271` | Bが作成後と端末で確認 | P1 | なし | 0.5–1日 |
| M11 | 10段階分解、F-04/T-07 | 2 | 実 | 実 | 一部 | D | S,DB | `life-bank.ts:282`、`app/skills.tsx:56`、`more.tsx:34` | Bが表示と10段階を照合 | P1 | M10 | 0.5–1日 |
| M12 | スキル依存・状態、F-17/T-18 | 4 | 一部 | 実 | 無 | D | S,DB | `services/skills.ts:26`、`app/skills.tsx:19-49` | Bが `getGoalSkills` と状態バッジ接続 | P1 | M10 | 1–2日 |
| M13 | 全日付の目標進捗、F-15/T-18 | 2 | 実 | 実 | 接続 | D | S,DB,R | `life-bank.ts:212-220` → `app/index.tsx:62` | Bが表示値を台帳・クエストと照合 | P1 | M10 | 0.5–1日 |
| M14 | 目標内容・分解の編集、docs/12 P2 | P2 | 無 | 無 | 無 | E | S | `app/more.tsx:123-158` は新規/状態のみ | A/B、MVP外 | P3 | 仕様決定 | 2–4日 |
| M15 | 目標の達成・アーカイブ・復帰、F-03/T-06 | 2 | 実 | 実 | 接続 | D | S,DB | `app/more.tsx:153-155` → `life-bank.ts:291` | Bが各遷移を端末で検証 | P1 | M10 | 0.5–1日 |
| M16 | 目標削除と履歴維持、F-03/T-06 | 2 | 実 | 実 | 接続 | D | S,DB | `more.tsx:81-88` → `life-bank.ts:294` | Bが2段階取消・履歴維持を端末確認 | P1 | M10 | 0.5–1日 |
| M17 | 日次クエスト生成、F-05/T-08 | 2 | 実 | 実 | 接続 | D | S,DB,R | `life-bank.ts:102,208` → `state.tsx:48` | Bが生成数/予算を画面確認 | P1 | M10 | 0.5–1日 |
| M18 | カスタムクエスト、F-07/T-10 | 2 | 実 | 実 | 接続 | D | S,DB | `app/quests.tsx:72-93` → `life-bank.ts:315` | Bが境界入力とエラー確認 | P1 | なし | 0.5–1日 |
| M19 | クエスト開始、F-08/T-11 | 2 | 実 | 実 | 接続 | D | S,DB | `life-bank/quests.tsx:99` → `life-bank.ts:329` | Bが状態表示を端末確認 | P1 | M17 | 0.5日 |
| M20 | 即時達成、F-09/T-12 | 2 | 実 | 実 | 接続 | D | S,DB,R | `life-bank/quests.tsx:54` → `session.tsx:95` → `life-bank.ts:338` | Bが UI 操作/残高を端末確認 | P1 | M17 | 0.5–1日 |
| M21 | スキップ、F-10/T-15 | 2 | 実 | 実 | 接続 | D | S,DB | `life-bank/quests.tsx:102` → `life-bank.ts:333` | Bがペナルティなしを画面確認 | P1 | M17 | 0.5日 |
| M22 | 追加生成・上限なし、F-06/T-09 | 2 | 実 | 実 | 接続 | D | S,DB | `app/quests.tsx:55-58` → `life-bank.ts:310` | Bが複数回操作確認 | P1 | M17 | 0.5日 |
| M23 | 報酬固定額・例外式、F-09/T-08 | 2–5 | 実 | 実 | 接続 | D | S,U,DB | `services/plans.ts:51`、`life-bank.ts:349` | Bが表示額を正本と照合 | P1 | M17 | 0.5–1日 |
| M24 | 2分スタート、F-11/T-14 | 3 | 無 | 実 | 無 | B | S,DB | `life-bank.ts:379`、`life-bank/quests.tsx:95-105` | Bが行ボタンと派生タイマー接続 | P1 | M26 | 1–2日 |
| M25 | 5種エネルギーモード、F-13/T-19 | 3 | 無 | 実 | 無 | B | S,DB | `life-bank.ts:299`、画面に選択 UI なし | Bが選択 UI、切替後再読込 | P1 | M17 | 1–2日 |
| M26 | クエスト連動タイマー、F-12/T-12 | 3 | 一部 | 実 | 無 | D | S,DB,U | `origin/main:life-bank/focus-timer.tsx:14-58` は独立時計、`life-bank.ts:385` 未使用 | Bが questId と service snapshot 接続 | P0 | 安定 IF | 2–4日 |
| M27 | タイマー停止/再開/破棄、F-12/T-13 | 3 | 一部 | 実 | 無 | D | S,DB,U | `origin/main:focus-timer.tsx:52-55` と `life-bank.ts:397-403` | Bが service 操作と閉じる破棄を接続 | P0 | M26 | 1–2日 |
| M28 | タイマー完了・入金、F-12/T-12 | 3 | 無 | 実 | 無 | B | S,DB | `origin/main:focus-timer.tsx:45-57` に達成ボタンなし、`life-bank.ts:405` | Bが完了後の入金/更新/トースト接続 | P0 | M26 | 1–2日 |
| M29 | タイマー必須制限、開発者提案 | 未決 | 無 | 無 | 無 | E | S | `life-bank.ts:338` は直接達成可、`docs/16` に決定なし | A/Bが A/B/C の決定後に実装 | P2 | 開発者決定 | 1–3日 |
| M30 | Next Action、F-14/T-20 | 2 | 実 | 実 | 接続 | D | S,U | `services/plans.ts:90` → `app/index.tsx:23` | Bが並び・当日表示を確認 | P1 | M17 | 0.5日 |
| M31 | 難易度選択・追加、旧案 | P2 | 無 | 無 | 無 | E | S | `docs/12-demo-scope.md`、`Quest` に難易度なし | A/B、採用判断 | P3 | 仕様決定 | 2–4日 |
| M32 | 台帳残高、F-15/T-17 | 1–2 | 実 | 実 | 接続 | D | S,DB,R | `repositories.ts:113` → `state.tsx:48` → `ledger.tsx:13` | Bが実データと表示照合 | P1 | なし | 0.5日 |
| M33 | 入出金明細、F-16/T-17 | 2 | 実 | 実 | 接続 | D | S,DB,R | `app/bank.tsx:23-51`、`life-bank.ts:223` | Bが200件境界・検索確認 | P1 | M32 | 0.5–1日 |
| M34 | 二重入金・並行達成防止、T-16 | 1–2 | 実 | 実 | 接続 | D | S,DB | `schema.ts:44`、`life-bank.ts:141-149`、`life-bank.test.cjs:103` | A/Bが画面再操作と再起動を確認 | P0 | M20 | 0.5–1日 |
| M35 | 入金トースト・演出、OVL-02 | 2 | 実 | 実 | 一部 | D | S,R | `app/quests.tsx:62-67`、`interactions.tsx:211`。共有 `state.tsx:105` の toast は未描画 | Bがタイマー/疑似ヘルス含む全経路に統一 | P1 | M28/M42 | 1–2日 |
| M36 | 口座の期間・分野・推移グラフ、F-15 | 4 | 無 | 実 | 無 | B | S,DB | `services/bank.ts:16`、`app/bank.tsx:33-51` | Bが集計/ドーナツ/14日バー接続 | P1 | M32 | 2–4日 |
| M37 | 仮想支出と残高整合、F-18/T-21 | 4 | 実 | 実 | 接続 | D | S,DB,R | `app/store.tsx:54` → `life-bank.ts:244-257` | Bが購入後残高/明細を端末検証 | P1 | M32 | 0.5–1日 |
| M38 | 端末内永続化、T-29 | 1 | 実 | 実 | 接続 | D | S,DB,R | `database.native.ts:16`、`tests/life-bank.test.cjs:204` | Bが最新 UI で再起動確認 | P0 | M10/M20 | 0.5–1日 |
| M39 | 疑似ヘルス3項目の入力・注意書き、F-20 | 5 | 無 | 実 | 無 | B | S,DB | `life-bank.ts:20,357`、`app/quests.tsx` にフォームなし | Bが疑似表示/3入力/検証導線 | P1 | M42 | 1–2日 |
| M40 | 距離クエスト作成、F-19/T-23 | 5 | 無 | 実 | 無 | B | S,DB | `life-bank.ts:343`、`phase5.test.cjs:23` | Bが距離入力と作成ボタン | P1 | Phase 5 IF | 0.5–1日 |
| M41 | 距離のみの自動達成・入金、F-20/T-23-24 | 5 | 無 | 実 | 無 | B | S,DB | `services/health.ts:3`、`life-bank.ts:357-376` | Bが結果/残高/トースト接続 | P1 | M39/M40 | 1–2日 |
| M42 | 当日0表示・上書き、F-20/T-25 | 5 | 無 | 実 | 無 | B | S,DB | `life-bank.ts:79-83,226`、`phase5.test.cjs:87` | Bが日付跨ぎ UI 更新 | P1 | M39 | 0.5–1日 |
| M43 | ヘルス入力検証、T-26 | 5 | 無 | 実 | 無 | B | S,DB | `life-bank.ts:358-366`、`phase5.test.cjs:107` | Bが入力エラー表示 | P1 | M39 | 0.5日 |
| M44 | skipped の距離自動達成・再入金防止 | 5 | 無 | 実 | 無 | B | S,DB | `health.ts:5`、`phase5.test.cjs:62,139` | A/Bが仕様を UI に明記・確認 | P1 | M41 | 0.5–1日 |
| M45 | 実 HealthKit / Health Connect・権限 | P2 | 無 | 無 | 無 | E | S | `docs/11-health-integration.md:4`、実モジュールなし | A/B、MVP外の開発者判断 | P3 | Dev Build/権限設計 | 5–10日 |
| M46 | ストア8商品表示、F-18/T-21 | 4 | 実 | 実 | 接続 | D | S,DB | `app/store.tsx:65-74`、`constants/store-items.ts` | Bが価格/所有表示を照合 | P1 | M32 | 0.5日 |
| M47 | 購入・所有、F-18/T-21 | 4 | 実 | 実 | 接続 | D | S,DB,R | `store.tsx:36-57` → `life-bank.ts:236,244` | Bが複数回購入と再起動確認 | P1 | M32 | 0.5–1日 |
| M48 | 残高不足・ロールバック、F-18/T-22 | 4 | 一部 | 実 | 一部 | D | S,DB | `store.tsx:34,94` はボタン無効化、`life-bank.ts:247-257` | Bが不足文言の画面表示、Aが境界確認 | P1 | M47 | 0.5–1日 |
| M49 | 購入履歴・所有一覧、F-18 | 4 | 実 | 実 | 接続 | D | S,DB | `store.tsx:28-31,76-85`、`bank.tsx:49` | Bが一覧と明細を照合 | P1 | M47 | 0.5日 |
| M50 | インメモリ・サンプル表示 | 先行 UI | 実 | 無 | 無 | C | S | `life-bank/overview.ts:40-70`、`session.tsx:62-64` | A/Bが正式 seed との役割を決定 | P2 | M51 | 0.5–1日 |
| M51 | サンプルデータ投入、F-21/T-27 | 6 | 無 | 無 | 無 | E | S | `life-bank.ts:204-423` に seed なし | Aが目標0件限定サービス、Bがボタン | P1 | Phase 6 | A 1–2日、B 0.5日 |
| M52 | 全データリセット、F-22/T-28 | 6 | 無 | 無 | 無 | E | S | `life-bank.ts:204-423` に reset なし | Aが6表削除、Bが2段階確認 | P1 | Phase 6 | A 1–2日、B 0.5–1日 |
| M53 | 読込・エラー・空状態、T-01/T-26 | 1–6 | 実 | 実 | 一部 | D | S | `database-gate.native.tsx:9-43`、`page.tsx:62-91` | Bが全画面の復旧と再試行を検証 | P1 | 各画面 | 1–2日 |
| M54 | 5タブ＋右上メニュー、チーム決定/T-02 | UI | 実 | 実 | 一部 | D | S | `navigation.tsx:12-19,58-62`、`page.tsx:25-50` | Bが全経路・アクセシビリティ実測 | P1 | なし | 0.5–1日 |
| M55 | 残高非表示・触覚・動き低減 | UI | 一部 | 一部 | 一部 | D | S | `session.tsx:29-68,129-136`、`more.tsx:105-107` | Bが再起動時設定・端末挙動を検証 | P2 | 端末 | 1–2日 |
| M56 | iOS/Android レイアウトと再起動、T-30-32 | 6 | 一部 | 実 | 一部 | D | S,R | `MUSE_IMPLEMENTATION_REPORT.md:36-42` は過去環境の報告 | A/Bが最新 main の双方実機で実施 | P0 | UI統合 | 2–4日 |
| M57 | オンボーディング・換金不可案内、チーム追加 | UI | 一部 | 無 | 無 | C | S | `app/index.tsx:66` に換金不可案内、初回フローなし | Bが初回案内と一度だけ表示 | P2 | 保存方針 | 1–2日 |
| M58 | 朝のローカル通知、チーム追加 | UI | 無 | 無 | 無 | E | S | `package.json` に通知モジュールなし | Bが権限/予約、Aが要件確認 | P2 | Expo互換確認 | 1–2日 |
| M59 | 総資産ランキング撤去、最新チーム決定 | UI/BE | 無 | 無 | 無 | E | S | `app/stocks.tsx:18`、`services/leaderboard.ts:12` は残存 | Aがサービス/DB方針、Bが画面/入口撤去 | P0 | 社会機能 S0 | 0.5–2日 |
| M60 | フレンド・投稿、別タスク | 社会 | 無 | 無 | 無 | E | S | 現ブランチに social service/画面なし | A/B、別の順次作業 | P3 | social 仕様/認証 | 別見積 |

## 特に重要な判定

- `origin/main` のタイマーは `FocusTimerProvider` が独立状態で秒数を保持する。クエスト ID を渡さず、`LifeBankService.startFocusTimer`、`completeFocusTimer` に到達しない。タイマーの表示・一時停止が動くことと、クエスト報酬が発生することは別である。
- `Phase 5` は PR #12 でリモート main へマージ済み。入力・判定・保存の Node SQLite テストは合格。画面入力と端末確認は未着手。
- 認証の `persistSession: false`、`autoRefreshToken: false` と固定名 `life-bank.db` はコード上で確認した。ログイン切替後のローカル6表は同じものを参照する。ユーザー固有のデータとして扱う前に境界設計が必要。
- ランキングは現在存在するが、先のチーム判断では撤去対象。ランキング用 Supabase migration の接続先適用状態は監査していない。
- `docs/15` の6タブ、ピル UI などと現在の5タブ画面には意図的なチーム変更がある。受け入れ基準側の更新と、変更の承認記録が必要。
- `mobile/src/components/` の `app-tabs`、`hint-row`、`themed-*`、`ui/collapsible`、`web-badge` と `mobile/src/hooks/` は現在の LIFE BANK 画面から参照されない先行 Expo 部品。`app/explore.tsx` は `/quests` へリダイレクトする。これらの存在を現行画面機能の実装数には加えていない。
- `life-bank-handoff/docs/18` 以降と `CODEX_SOCIAL_PROMPT.md` は現在取得できるリポジトリには存在しない。社会機能の詳細な仕様・工数は別タスク資料の提供またはマージ後に再監査する。

## 2026-12-04 実装後の差分判定（上の60行は監査当日の履歴）

基準は `origin/main=3fe22c5` から作った `feature/backend-auth-security-phase6` の未コミット変更。新しい承認済み要件により M20/M29/M30 と Store/ランキングの意味が変わるため、上の歴史的行は残し、現在判定をここに記録する。`Quest` 等の内部名は維持、利用者向け「ミッション」は新要件 N1 として60件の外で管理する。T-33〜T-39 は追加テスト。

| ID | 現在の FE / BE / 接続 | 現在分類 | 自動検証 | 現在の残作業 |
|---|---|---|---|---|
| M01/M03 | 実 / 実 / 一部 | D | 認証モック U | B が画面購読、A/B が実 OAuth・ログアウトを Dev Build で確認 |
| M04/M05 | 一部 / 実 / 一部 | D | `auth-session.test.cjs` U | B が再起動・失効表示、A が実 SecureStore の端末検証 |
| M06/M07 | 一部 / 実 / 一部 | D | `auth-session.test.cjs` U、`scope.test.cjs` DB | B が A/B/guest 画面切替、A/B が端末で混線なしを確認 |
| M20 | 一部 / 実 / 一部 | D | `timer-mandatory.test.cjs` DB | 即時型のみ直接達成。B が時間型・距離型の行導線を分岐 |
| M26/M27/M28 | 一部または無 / 実 / 無 | D/B（旧行に準拠） | `timer-mandatory.test.cjs` DB | B が独立タイマー UI をサービスへ接続、取消確認と入金表示 |
| M29 | 無 / 実 / 無 | B | `timer-mandatory.test.cjs` DB | タイマー必須は承認済み。B が UI 経路を塞ぐ |
| M30 | 一部 / 実 / 一部 | D | `first-step.test.cjs` DB | B が「はじめの一歩」見出し・ボタン・空状態を接続 |
| M34/M38 | 実 / 実 / 接続 | D | `integrity.test.cjs`、`scope.test.cjs` DB | 最新画面と実機再起動・二重操作の検証 |
| M37/M46〜M49 | 旧 Store UI は残存 / 新規購入停止 / 旧 UI 経路は遮断 | 歴史的 D。M37 の旧支出整合は現行対象、M46〜M49 の購入機能は対象外 | `phase4.test.cjs` DB | B が Store 入口・購入 UI 撤去。旧購入/支出は保存 |
| M41〜M44 | 旧行どおり | B | `phase5.test.cjs`、`integrity.test.cjs` DB | B が疑似健康 UI を接続。複数報酬等は現行仕様 |
| M51/M52 | 無 / 実 / 無 | B | `phase6.test.cjs` DB | B が seed ボタン・reset 2段階確認 |
| M53 | 実 / 実 / 一部 | D | `scope.test.cjs` DB | 認証切替とエラー復旧の画面実測 |
| M59 | 無 / 実 / 無 | B | `ranking-retirement.test.cjs` U | B が画面/入口撤去、リモート DB 整理は別レビュー |

上表以外の監査行は現行コード上の実装分類を変更していない。M08/M14/M31/M45/M58/M60 は将来・別スコープ。Store の M46〜M49 は現在の active MVP の進捗分母から除く。M59 のランキング撤去は P0 ゲートとして active に残す。元の60行と当時の判定は削除しない。最新の分子/分母は `06-progress-dashboard.md` の追補。画面結合・物理端末の合格数は依然0。
