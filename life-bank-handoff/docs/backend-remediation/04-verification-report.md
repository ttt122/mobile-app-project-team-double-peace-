# 自動検証・セキュリティ確認報告

2026-12-04 JST。実行場所は隔離 worktree `feature/backend-auth-security-phase6` の `mobile/`。テスト DB は Node のメモリ/一時 SQLite のみ。元アプリデータ、production Supabase、GitHub を変更していない。

## 実行コマンドと実測

| コマンド | 変更前 `origin/main=3fe22c5` | 実装後 |
|---|---|---|
| `npm test` | 36/36 合格 | **62/62 合格**、失敗0、skip0 |
| `./node_modules/.bin/tsc --noEmit` | CSS import の型宣言不足2件で失敗 | **成功**。`src/types/css.d.ts` で解消 |
| `npm run lint` | 成功 | **成功**、診断なし |
| `TZ=Asia/Tokyo npm test` | 未実行 | **62/62 合格** |
| `TZ=America/Los_Angeles node --test tests/phase5.test.cjs tests/phase6.test.cjs tests/first-step.test.cjs` | 未実行 | **18/18 合格** |
| `git diff --check` | 未実行 | **成功**、空白エラーなし |

Node 25.9.0 で `MODULE_TYPELESS_PACKAGE_JSON` 警告が出るがテスト失敗はない。Expo/Metro の推奨 Node 対象（22/24/26）外で `npm ci` 時の engine 警告もあったため、端末ビルドの合格には使わない。

## テスト別の判定

| 区分・docs/14 ID | 結果と証拠 | 残る検証 |
|---|---|---|
| 既存 core loop T-03〜T-20 | 合格。目標、分解、日次生成、台帳、進捗、二重入金、旧 Store 履歴を Node SQLite で回帰 | 最新画面の操作・演出 |
| 認証 T-33 | 合格。復元、失効/通信失敗状態、取消の状態不変、購読解除、古い応答の競合をモックで確認 | 実 Google OAuth/有効期限/Development Build。保存セッションの実端末再起動 |
| 利用者境界 T-34 | 合格。guest/A/B の別 DB、目標、残高、明細、購入、健康、再開、無効 UUID、旧サービス破棄 | iOS/Android の最新 UI 切替。SQLite ファイル保存時暗号化は実装していない |
| DB 移行・Phase 6 T-27/T-28/T-39 | 合格。v1→v2 既存行保存、seed 0件限定・並行無重複・途中失敗 rollback、reset 6表・他領域保護・再開・並行健康入金 | 実端末の旧 DB 移行、2段階確認と取消画面 |
| 報酬 T-12/T-14/T-16/T-35 | 合格。直接時間型/距離型拒否、1秒前拒否・満了時1回、停止時間除外、取消 ID 失効、2分120秒・¥30、親不変、異アカウント不可 | 端末の単調時計、背景復帰、タイマー UI 接続 |
| 健康 T-23〜T-26 | 合格。距離だけ判定、当日上書き/翌日ゼロ、複数対象、再入力時入金なし、無効値と途中失敗 rollback | 疑似入力画面、注意書き、端末の現地日付 |
| 推薦 T-20/T-36 | 合格。最短時間、目標/スキル/日付/状態除外、決定的同点順、進行中タイマー優先、空状態、領域別 DB | ホームカードと各 action の導線 |
| Store T-37 | 合格。新規購入拒否、過去の購入行/負の支出/残高は不変、同時拒否 | タブ/入口/購入 UI の撤去 |
| ランキング T-38 | 合格。読込・公開が Supabase 呼出し前に拒否 | 画面入口、リモート migration/RLS/既存公開行の確認 |
| TypeScript T-31、既存機能 T-32 | 成功。型/lint/全62テスト | Expo Go、Development Build、iOS/Android のビルド・操作 |

## `docs/15-acceptance-criteria.md` のバックエンド側

§1 の10段階では、目標作成、10段階分解、当日生成、開始、方式別完了条件、固定/例外報酬、台帳入金、履歴、全日付進捗、SQLite 再開の**サービス/データ層**を自動検証した。入金トースト、各画面の反映、物理端末での再起動は未検証。§5 の追加生成上限なし、モード変更時の既存行維持、再操作の二重入金なしは Node 試験済み。§6 の距離式、2分¥30、台帳合算と進捗式、期間集計のサービス値は試験済み。§8 の認証・時間型・2分・推薦・Store・ランキング・seed/reset はバックエンド片側のみ合格。全項目のアプリ受け入れ合格は宣言しない。

## 未実施・ブロック・安全確認

- iOS シミュレータ: `xcrun simctl list devices booted` は iOS 26.4/26.5 とも起動中0台。検証対象の開発ビルド `.app` は worktree にない。最新 UI の関連導線も未接続なのでシミュレータ smoke は実行していない。
- 物理端末: iPhone/Android を操作できず未実施。Expo Go の guest、Development Build の OAuth、背景復帰、日付跨ぎは再現手順を `03-frontend-integration-handoff.md` に記載。
- ライブ外部サービス: 有効な Supabase 接続/Google テストアカウントを使っていない。認証設定、Google redirect、RLS、ランキング migration 適用状態、既存公開行撤回は未検証。production 変更なし。
- セキュリティ: OAuth PKCE S256、Native SecureStore、認証状態の古い応答抑止、UUID ファイル名、切替時の世代無効化、旧サービス拒否、`ref_key` 一意/排他取引をコードとテストで確認。実端末の SecureStore 容量と盗難端末の暗号化強度までは証明していない。

画面結合、シミュレータ、実機の実測はそれぞれ **0/60**。現行 active MVP でも **0/50**。バックエンド実装率は 51/60、active MVP は47/50。これらはアプリ完成率ではない。詳細な分母は `docs/audit/06-progress-dashboard.md`。
