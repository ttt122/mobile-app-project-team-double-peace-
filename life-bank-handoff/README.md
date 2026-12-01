# LIFE BANK — Codex 開発引き継ぎ資料パッケージ

- 対象プロダクト：LIFE BANK（仮称）／開発チーム Dabble Peace（開発者2名）
- 対象リポジトリ：https://github.com/ttt122/mobile-app-project-team-dabble-peace- （アプリは `mobile/` ディレクトリ）
- 技術前提：React Native / Expo / TypeScript / Expo Router（既存環境を活用する。新規リポジトリ作成・環境の全面変更は前提にしない）
- 作成日：2026-12-01

## この資料の目的

現在完成している簡易アプリ（Webデモ）を基準として、その設計・機能・操作性・デザインを、Codex が迷わず再現できる粒度で引き継ぐための資料一式である。新機能の考案が目的ではない。**現行デモの体験を1対1で再現することが最優先**であり、追加提案は各資料内で「提案」として分離され、必須仕様には混ざっていない。

## 正式仕様の優先順位（矛盾した場合の解決規則）

1. **現行デモの実挙動** — `reference/original-demo/ANALYSIS.md`（実測分析）が全資料の唯一の正。
2. **本引き継ぎ資料**（本パッケージの docs/ 各文書）。
3. **旧設計資料**（`~/workspace/life-bank/docs/` 等の過去の企画・設計文書。背景理解用であり、現行デモと異なる場合はデモが優先）。

設計書と既存リポジトリ環境の間に矛盾がある場合は、既存環境を実際に確認し、安全な対応方法を選ぶこと（`AGENTS.md` 参照）。

## 構成一覧

| ファイル | 役割 |
|---|---|
| `README.md`（本書） | パッケージの入口。構成・優先順位・読み順 |
| `AGENTS.md` | Codex の恒常作業ルール（リポジトリで作業する際の禁止事項・ブランチ運用・報告形式） |
| `CODEX_PROMPT.md` | Codex へそのまま送信できる英語の実装プロンプト |
| `HANDOFF_SUMMARY.md` | 引き継ぎ概要。現行デモの実体と、再現で保持すべき原則の要約 |
| `docs/01-product-requirements.md` | PRD（理念・課題・価値・差別化・評価指標・検証仮説・中心循環の対応表） |
| `docs/02-feature-specifications.md` | 全機能の詳細設計（機能ID単位） |
| `docs/03-screen-specifications.md` | 全画面の詳細設計（画面ID単位、デザイン数値含む） |
| `docs/04-design-system.md` | デザインシステム（カラー・タイポグラフィ・コンポーネント規格） |
| `docs/05-user-flows.md` | 画面遷移図・ユーザーフロー（Mermaid） |
| `docs/06-system-architecture.md` | React Native 実装設計（構成・サービス分離・ライブラリ選定） |
| `docs/07-data-model.md` | データモデル（TypeScript 型定義・制約・関係） |
| `docs/08-goal-decomposition-engine.md` | 目標分解エンジン仕様（テンプレート方式と将来の AI API 接続点） |
| `docs/09-reward-engine.md` | 報酬仕様（固定額テーブル・例外の式・重複入金防止） |
| `docs/10-wallet-system.md` | 架空銀行口座仕様（台帳方式・集計・整合性） |
| `docs/11-health-integration.md` | ヘルスケア疑似連携仕様と実連携への分離設計 |
| `docs/12-demo-scope.md` | デモ版実装範囲（P0〜P3 分類、疑似/実働の区別表） |
| `docs/13-implementation-plan.md` | 実装計画・実装順序 |
| `docs/14-test-plan.md` | テスト計画（事前条件・手順・期待結果・合格基準） |
| `docs/15-acceptance-criteria.md` | 完成条件・UI チェックリスト |
| `docs/16-known-issues.md` | 仕様と実装の乖離・既知の問題・未確定事項 |
| `reference/original-demo/ANALYSIS.md` | **現行デモの実測分析（唯一の正）** |
| `reference/original-demo/README.md` | ソース一式を取り出せない理由と代替資料の案内、Web→RN 移植の再利用区分 |
| `reference/screenshots/README.md` | スクリーンショット撮影チェックリスト（画面ID対応） |
| `reference/assets/README.md` | 素材の実態（画像素材なし、絵文字アイコン一覧） |
| `reference/design-tokens.json` | デザイントークン（JSON） |
| `samples/*.json` | サンプルデータ（目標・クエスト・報酬ルール・取引・ヘルス） |

## Codex の読み順

1. `AGENTS.md`（作業ルールと禁止事項を最初に把握する）
2. `HANDOFF_SUMMARY.md`（全体像と「実体はAIではない」等の最重要事実）
3. `reference/original-demo/ANALYSIS.md`（現行デモの実測仕様を通読する）
4. `docs/12-demo-scope.md`（何を作り、何を作らないか）
5. `docs/01-product-requirements.md` → `docs/02-feature-specifications.md` → `docs/03-screen-specifications.md` / `docs/04-design-system.md`
6. 実装系：`docs/06-system-architecture.md` → `docs/07-data-model.md` → `docs/08`〜`docs/11`
7. `docs/13-implementation-plan.md` の順序で実装し、`docs/14-test-plan.md` / `docs/15-acceptance-criteria.md` で自己検証する
8. 判断に迷う点は `docs/16-known-issues.md` の「再現時の扱い」を確認する。それでも不明な点は推測で確定せず、開発者に確認する

## 現行デモのソース一式について

現行デモはホスト型 Web アプリの実行環境で動作しており、**ソースコード一式をファイルとして取り出すことはできない**。理由と代替資料の詳細は `reference/original-demo/README.md` に記す。要点は以下のとおり。

- 代替として、実測に基づく再現仕様（`ANALYSIS.md`）、画面仕様（`docs/03`）、デザインシステムとトークン（`docs/04`、`reference/design-tokens.json`）、サンプルデータ（`samples/`）、各エンジンの処理仕様（`docs/08`〜`docs/11`）を提供する。
- スクリーンショットは未収録である。撮影手順とチェックリストを `reference/screenshots/README.md` に用意したので、必要に応じて現行デモを開いて撮影し、画面IDと対応づけること。

## 全資料共通の禁止事項（要約）

- 有料 API の使用、実際の個人情報・健康データの収集、アプリの外部公開、本番環境へのデプロイは行わない。
- GitHub への自動 push、`main` ブランチへの自動 merge は行わない。作業は開発用ブランチで行い、変更内容とテスト結果を報告する。
- 既存ファイルや設定を調査せずに上書きしない。
- 設計書にない仕様を推測で確定しない。未確定事項は `docs/16-known-issues.md` に集約されている。

## 未確認事項（最初に把握すべきもの）

- 対象リポジトリの実ファイル構成・ライブラリバージョンは**未確認**である。Codex がローカル環境で確認してから実装すること。
- 現行デモの全6カテゴリ分の分解固定文（LEVEL3〜7）とスキル分野（domains）の完全な転記は未取得である。正本は現行デモの実装（ANALYSIS 第6節参照）であり、資料に推測で書かれていない。
