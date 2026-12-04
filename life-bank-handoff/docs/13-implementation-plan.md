# 13. 実装計画（React Native / Expo への移植）

- 作成日: 2026-12-01
- 前提: 現行デモの実測分析 `reference/original-demo/ANALYSIS.md` が全資料の唯一の正。旧設計資料（`~/workspace/life-bank/docs/`）と現行デモの挙動が異なる場合は、再現目的では現行デモが優先される。
- 対象リポジトリ: https://github.com/ttt122/mobile-app-project-team-dabble-peace- （アプリは `mobile/`、Expo / React Native / TypeScript / Expo Router）
- 注意: 既存リポジトリの実ファイル構成・ライブラリバージョンは**未確認**。本書の構成は推奨案であり、Codex は着手前にローカルで既存環境を調査し、既存構成を上書きしないこと。

---

## 1. 実装方針

1. **再現が目的**。現行デモ（Web、React 19 + Tailwind + サーバー側 SQLite/Drizzle）の体験・数値・文言を、React Native アプリとして再現する。新機能の追加や仕様の改善は本計画の対象外（乖離の扱いは `16-known-issues.md` を参照）。
2. **移植で再利用できるもの**: 報酬固定額テーブル、分解テンプレート（PLANS 相当）、クエスト生成ロジック（pickQuests）、台帳方式と ref_key 冪等性、エネルギーモードの分岐、デザイントークンの値。これらはロジックとデータとして移植する。
3. **書き換えが必要なもの**: 画面描画（DOM/Tailwind → RN コンポーネント）、サーバーアクション（→ 端末内サービス層＋ローカル DB）、recharts 等の Web 専用描画（現行デモでも資産推移は自前 div バー。RN では View バーで再現する）。
4. **データ保存は端末内を基本**とする。外部サーバー・外部 DB は導入しない。UI とデータアクセス処理を分離し、将来 Supabase 等へ移行できる構造にする（リポジトリパターン）。
5. **疑似 AI 分解**: 実 AI API は使わない。カテゴリ別決定論テンプレート（`08-goal-decomposition-engine.md`）で実装し、将来実 API に差し替えられるようサービス境界を切る。
6. **疑似ヘルスケア**: 実 HealthKit / Health Connect には接続しない。手入力の疑似データで判定フローだけを再現し、疑似である旨の表示を維持する。ネイティブ機能が必要になった段階で Development Build へ移行する方針（本デモ範囲では Expo Go 前提）。

## 2. 推奨ディレクトリ構成（mobile/ 配下）

既存構成と大きく異なる場合は、既存構成に寄せることを優先し、差分と理由を報告すること。

```text
mobile/
├── app/                        # Expo Router（画面 = ルート）
│   ├── _layout.tsx             # タブナビゲーション（通帳/クエスト/口座/スキル/ストア/設定）
│   ├── index.tsx               # SCR-01 通帳（home）
│   ├── quests.tsx              # SCR-02 クエスト
│   ├── bank.tsx                # SCR-03 口座
│   ├── skills.tsx              # SCR-04 スキル
│   ├── store.tsx               # SCR-05 ストア
│   └── more.tsx                # SCR-06 設定
├── components/                 # 共通 UI（画面固有ロジックを持たない）
│   ├── PassbookCard.tsx        # 通帳カード（グラデーション＋残高）
│   ├── QuestRow.tsx
│   ├── ProgressBar.tsx
│   ├── FocusTimerModal.tsx     # 集中タイマー（モーダル）
│   ├── DepositToast.tsx        # 入金トースト
│   ├── DonutChart.tsx          # 分野別ドーナツ
│   └── AssetBars.tsx           # 資産推移バー
├── features/                   # 機能単位の画面寄りロジック（hooks 等）
├── services/                   # ビジネスロジック（UI 非依存・単体テスト対象）
│   ├── goalService.ts          # 目標 CRUD、状態変更、削除
│   ├── decompositionService.ts # 疑似AI分解（テンプレート生成、将来 API 差替点）
│   ├── questService.ts         # 生成（pickQuests 相当）、追加、開始、達成、スキップ、2分スタート
│   ├── rewardService.ts        # 固定額テーブルの参照、例外式（health / start2 / custom 検証）
│   ├── walletService.ts        # 台帳記録（冪等）、残高・集計の算出、購入
│   ├── healthService.ts        # 疑似ヘルス入力・距離判定（取得部と判定部を分離）
│   └── seedService.ts          # サンプルデータ投入、リセット
├── data/
│   ├── schema.ts               # ローカル DB スキーマ（07-data-model 準拠）
│   ├── database.ts             # DB 初期化・マイグレーション
│   └── repositories/           # UI/サービスと DB の境界（将来の外部 DB 移行点）
│       ├── goalRepository.ts
│       ├── questRepository.ts
│       ├── transactionRepository.ts
│       ├── purchaseRepository.ts
│       ├── profileRepository.ts
│       └── healthRepository.ts
├── constants/
│   ├── plans.ts                # カテゴリ別テンプレート（分解文・クエスト・報酬額）= 報酬テーブルの正本
│   ├── storeItems.ts           # ストア商品8件
│   └── energyModes.ts          # エネルギーモード定義
├── theme/
│   ├── tokens.ts               # デザイントークン（reference/design-tokens.json と一致させる）
│   └── theme.ts                # ライト/ダーク解決
├── utils/
│   └── date.ts                 # YYYY-MM-DD、日次集計境界など
└── __tests__/
    ├── rewardService.test.ts
    ├── walletService.test.ts   # 冪等性・残高整合
    ├── questService.test.ts    # 生成・ローテーション
    └── coreLoop.test.ts        # 結合: 目標→分解→クエスト→達成→入金→進捗
```

状態管理は、まず React の標準機能（Context + hooks）で足りる範囲に留める。大規模な状態管理ライブラリは、既存環境に既にある場合のみ使う。

## 3. 実装順序（フェーズ）

### Phase 0: 既存環境調査と方針確認

- `mobile/` の実ファイル構成、`package.json` の依存とバージョン、既存画面・既存設定を確認する。
- Expo Go で起動できることを確認する（`npx expo start` 相当）。
- 本引き継ぎ資料（特に ANALYSIS、07-data-model、09-reward-engine）と既存環境の矛盾点を洗い出し、判断を報告する（§5 の手順）。
- 作業用ブランチを切る（例: `feature/life-bank-demo`）。`main` へ直接コミットしない。

**完成条件**: 既存環境の調査結果（構成・バージョン・既存資産）が報告され、矛盾点への判断が明記されている。既存ファイルを調査なしに上書きしていない。

### Phase 1: 土台（デザイントークン・データ層）

- `theme/tokens.ts` を design-tokens.json の値で実装する（色・フォントサイズ・角丸・アニメーション）。
- ローカル DB とスキーマ（profile / goals / quests / transactions / purchases / health_sim）を実装する。transactions.ref_key に UNIQUE 制約を張る。
- リポジトリ層と、残高算出（台帳合計）の基盤を実装する。

**完成条件**: 空の状態でアプリが起動し、DB が初期化される。台帳への記録と残高算出の単体テストが通る。再起動してもデータが保持される。

### Phase 2: コア循環（P0 の心臓部）

実装順序は循環の順に固定する。

1. 目標作成（タイトル・カテゴリ・期限・現在の能力・1日の使用可能分）
2. 疑似 AI 分解（buildBreakdown 相当。LEVEL1〜10＋skills 線形鎖を goals.breakdown に JSON 保存）
3. クエスト生成（pickQuests 相当。予算・ローテーション・micro 差し込み・最大4件/目標）
4. クエスト一覧と Next Action 表示
5. 開始（todo→active）
6. 達成（completeQuest 相当。done 化＋台帳入金＋DepositToast）
7. 入金履歴（口座画面の履歴表示）
8. 目標進捗の更新（全日付 done/total、獲得額）

**完成条件**: `15-acceptance-criteria.md` の P0 10ステップが一貫して動作する。二重入金防止（同じクエストの再達成で入金が増えない）が実機/エミュレータで確認できる。

### Phase 3: タイマー・2分スタート・エネルギーモード（バックエンド担当範囲）

- FocusTimer の状態と操作（開始、秒単位の残時間、一時停止・再開・破棄、達成可否、達成時の入金）をサービスで提供する。
- 行の「2分」ボタン経路（start2 クエストを別途作成し ¥30 固定）。
- エネルギーモード5種（low / normal / high / focus→high / rest 固定2件）。切替時に force=false で再生成し、既存の今日のクエストを削除しない。

**完成条件**: `14-test-plan.md` の T-12〜T-14 と T-19 のサービス層検証が通り、`17-backend-interface.md` に接続仕様と未検証の端末挙動を記載する。タイマー内2分完了の扱いは `16-known-issues.md` に従う。画面への接続、実機 UI 検証、最終6タブ構成はフロントエンド担当者が行う。

### Phase 4: 口座集計・スキル・ストア

- 口座画面: 分野別ドーナツ（conic-gradient 相当の描画）、2×2集計（本日/週間/月間/年間）、累計獲得・仮想ストア支出・1日の最高収入、資産推移（直近14日の累積残高バー）。
- スキル画面: 目標選択、線形ツリー（状態バッジは表示導出のみ）、10段階分解カード、abilityNote 注記。
- ストア: 商品8件、購入（残高不足エラー文言を含む）、所有×N 表示、所有一覧。

**完成条件**: 集計値が台帳と一致する（手計算との照合テスト合格）。ストア購入で残高と履歴が一致する。

### Phase 5: ヘルス疑似連携

- 疑似データ入力（steps / runKm / sleepHours、検証範囲は ANALYSIS 第12節）。
- 距離判定のみで health クエストを done 化し入金（再更新で再入金なし）。
- 当日リセット（sim_date が当日でない場合は全て0として表示）。
- 「実際のヘルスアプリとは連携していません。手入力の疑似データです」の表示を維持する。
- createHealthQuest（targetKm 0.1〜50、reward=round(km×500)、minutes=max(5, round(km×10))、goal_id=null）。

**完成条件**: `14-test-plan.md` のヘルス系テスト（到達/未到達/再更新）が合格する。

### Phase 6: 仕上げ

- サンプルデータ投入（目標0件時のみ）とリセット（2段階確認）。
- 空状態・エラー表示・読み込み表示の整備。
- iOS / Android 両方でのレイアウト確認、TypeScript 型エラー解消。
- `14-test-plan.md` の全項目実施と、`15-acceptance-criteria.md` の最終ゲート判定。

**完成条件**: テスト計画の必須項目がすべて合格し、受け入れ基準の最終ゲートを通過する。報告形式（変更ファイル・テスト結果・未解決事項）が揃っている。

## 4. ライブラリ選定の考え方

- 既存環境に既にあるライブラリを優先する。新規追加は最小限にし、追加時は「採用理由・代替候補・Expo Go 互換性・費用（原則無料）」を報告する。
- ローカル DB は Expo Go で動作する範囲の選択肢（例: expo-sqlite）を第一候補とするが、既存環境の実態が優先される。
- 有料 API・有料サービスは導入しない（AGENTS.md の禁止事項）。

## 5. 設計書と既存環境が矛盾した場合の判断手順

1. 矛盾点を具体的に特定する（対象ファイル、設計書の該当節、既存環境の実態）。
2. 優先順位を適用する: **実在する既存環境の動作・設定 > 引き継ぎ資料 > 旧設計資料**。ただしプロダクトの根幹（台帳方式、ref_key 冪等性、報酬固定額、疑似表示、罰なし）については既存環境側に合わせず、開発者に確認する。
3. 安全側の対応を選ぶ（既存ファイルの上書き・削除を避け、追加で解決できる方法を優先）。
4. 採った判断と理由を作業報告に明記する。判断できない事項は推測で確定せず、未確定事項として報告する。

## 6. 対象外（本計画で実装しない）

- 実 AI API による分解、実 HealthKit / Health Connect 連携、ユーザー認証、サーバー同期、フレンド機能、通知の実送信、ストア公開・本番デプロイ。
- 報酬の逓減・上限などのファーミング防止の新規導入（現行デモに存在しない。必要なら別途設計として提案のみ行い、承認なしに必須仕様へ組み込まない）。

## 7. 2026-12-04 の実装優先順位（上記の歴史的計画を更新）

この節は最新の開発者承認に基づく。旧「認証は対象外」「Store は必須」「6タブ」は現行 MVP に適用しない。技術的な内部名 `Quest` は互換性のため保持し、表示名だけ「ミッション」に変更する。

| 優先 | Backend A | Frontend B / 検証 |
|---|---|---|
| P0 | SecureStore による認証復元・利用者別 DB、時間型の直接達成拒否と単調時計タイマー、取消・2分入金、Store 新規購入停止、ランキング新規閲覧/公開停止 | アカウント画面購読、ミッション行→タイマー、停止/再開/取消確認、Store・ランキング入口撤去、iOS/Android・Dev Build 検証 |
| P1 | Phase 6 seed/reset、はじめの一歩推薦、台帳・健康の回帰テスト、正確なサービス契約 | サンプル投入・2段階 reset、はじめの一歩カード、疑似健康/口座/スキルの既存サービス接続、用語置換 |
| P2 | ゲスト移転などの未決ポリシーを別設計。実健康 API や報酬上限は承認前に実装しない | 端末品質、旧デモとの差異を受け入れ基準で記録 |

Backend の本作業は `feature/backend-auth-security-phase6` の非コミット変更。段階別の実装とテストは `docs/backend-remediation/CHECKPOINTS.md` を参照。`docs/17-backend-interface.md` は現行の正確な契約、`docs/14-test-plan.md` の T-33〜T-39 は追加ゲート。Store とランキングのリモート・履歴データは破壊しない。
