# LIFE BANK システム構成（アーキテクチャ）

- 文書種別：システム構成・React Native 実装設計（引き継ぎ資料 docs/06）
- 作成日：2026-12-01
- **正本**：現行デモの実測分析 `reference/original-demo/ANALYSIS.md`（以下 ANALYSIS）。本書の現行デモに関する記述はすべて ANALYSIS に基づく。旧設計資料（`~/workspace/life-bank/docs/09-10-system-and-db.md` 等）と現行デモの挙動が異なる場合は**現行デモが優先**され、差異は本書および `16-known-issues.md` に注記する。
- 対象読者：OpenAI Codex（再現実装担当）および Dabble Peace 開発者2名。

---

## 1. 再現の前提（必読）

| 項目 | 内容 |
|---|---|
| 再現対象 | 現行デモ（LIFE BANK デモ、ビルド 9289c7b1）の画面・機能・挙動 |
| 実装先 | 既存 GitHub リポジトリ `https://github.com/ttt122/mobile-app-project-team-dabble-peace-` の `mobile/`（Expo / React Native / TypeScript、Expo Router 前提） |
| 未確認事項 | **既存リポジトリの実ファイル構成・ライブラリバージョンは未確認**。Codex は実装開始前にローカルで `mobile/` の構成・`package.json` を確認し、設計書と矛盾する場合は既存環境を優先して安全側に倒すこと |
| 保存方針（デモ版） | **端末内保存を優先し、サーバーを導入しない**（利用者要件）。現行デモはサーバー＋SQLite 構成だが、RN 版デモでは同等のデータを端末内 DB に置く（第3章・第5章） |
| 将来移行 | 将来 Supabase 等へ移行できるよう、UI とデータアクセス（repository 層）を分離する。**repository 分離は必須仕様、移行先の選定は提案**（第6章） |

---

## 2. 現行デモの構成（実測）

ANALYSIS 第1節に基づく現行デモの実構成は以下の通り。

| 層 | 技術 | 備考 |
|---|---|---|
| クライアント | React 19.2.5、Tailwind CSS v4、@tanstack/react-query 5.100.10 | 本体幅 max-width 430px（スマホ幅固定）。外側背景 #e3e2d8（ダーク時 black） |
| サーバー | サーバーアクション 16件（ANALYSIS 第14節）、Drizzle ORM 0.45.2 | 検証に zod 4.4.3 |
| DB | SQLite（全6テーブル、ANALYSIS 第3節） | 詳細は `07-data-model.md` |
| フォント | Web フォント読込なし、システムフォントのみ | `.font-display` はシステムフォントスタック |
| アイコン・画像 | 画像ファイルなし。下部ナビはインライン SVG 線画、ストア／サムネイルは絵文字 | RN 版では絵文字をそのまま使わず、アイコンは線画 SVG に置き換える（第4章対応表） |
| グラフ | recharts は依存にあるが**未使用**。資産推移は自前 div バー、ドーナツは conic-gradient で描画 | RN 版は SVG 自前描画で再現する（第7章） |

### 2.1 現行デモの処理の流れ（概念図）

```mermaid
flowchart LR
    subgraph Web["現行デモ（Web）"]
        UIw["React 画面（6タブ）"]
        Act["サーバーアクション 16件"]
        DBw[("SQLite（Drizzle）<br/>6テーブル")]
        UIw -->|"react-query 経由"| Act
        Act --> DBw
        Act -->|"loadState で全状態を都度算出"| UIw
    end
```

現行デモの重要な性質（RN 版でも維持すること）：

- **状態はサーバー（＝データ層）が正**。クライアントは `getState` 相当で全状態を取得し、残高・進捗などの集計値はデータ層が都度算出して返す（保存列にしない）。
- **残高は台帳方式**：`transactions.amount` の合計で都度算出する（`07-data-model.md` の不変条件）。
- **入金は達成処理と同一トランザクション的処理**で行われ、`ref_key` の UNIQUE 制約で二重入金を防ぐ。

---

## 3. RN 版の推奨構成

### 3.1 全体構成図

```mermaid
flowchart TD
    subgraph App["RN アプリ（Expo / TypeScript）— デモ版は端末内完結"]
        Screens["画面層（Expo Router）"]
        Components["共通 UI コンポーネント"]
        State["状態管理（取得・キャッシュ）"]
        Services["サービス層（ビジネスロジック）<br/>目標 / クエスト / 報酬 / 口座 / 疑似AI / 疑似ヘルス"]
        Repo["Repository 層（データアクセス抽象）"]
        LocalDB[("端末内 DB<br/>SQLite（expo-sqlite）")]
        Screens --> Components
        Screens --> State
        State --> Services
        Services --> Repo
        Repo --> LocalDB
    end
    subgraph Future["将来（デモ版では実装しない）"]
        API["外部 API（Supabase 等）"]
        LLM["実 AI API（目標分解）"]
        Health["HealthKit / Health Connect"]
    end
    Repo -.->|"実装差し替えで移行"| API
    Services -.->|"疑似AIサービスと同一 IF"| LLM
    Services -.->|"取得層の差し替え"| Health
```

### 3.2 Expo Router の画面構成（提案）

現行デモは単一画面＋下部タブ（home / quests / bank / skills / store / more）の構成である。RN 版では Expo Router のタブ構成に 1 対 1 で対応させる。

| Expo Router パス（提案） | 対応する現行画面 | 画面 ID |
|---|---|---|
| `app/(tabs)/index.tsx` | 通帳（home） | SCR-01 |
| `app/(tabs)/quests.tsx` | クエスト | SCR-02 |
| `app/(tabs)/bank.tsx` | 口座 | SCR-03 |
| `app/(tabs)/skills.tsx` | スキル | SCR-04 |
| `app/(tabs)/store.tsx` | ストア | SCR-05 |
| `app/(tabs)/more.tsx` | 設定 | SCR-06 |
| モーダル（Router の modal か画面内オーバーレイ） | FocusTimer オーバーレイ | `03-screen-specifications.md` 参照 |
| 画面内オーバーレイ | DepositToast | 同上 |

- 画面の詳細仕様は `03-screen-specifications.md` を正とする。本書は構成のみを定める。
- FocusTimer と DepositToast は現行デモでも画面遷移ではなくオーバーレイである。RN 版でも遷移にしないこと。

### 3.3 ディレクトリ構成（提案）

既存 `mobile/` の構成を尊重し、以下は**追加・整理の提案**である。既存構成と大きく異なる場合は、既存側に寄せて Codex が判断し、判断結果を報告すること。

```text
mobile/
├── app/                     # Expo Router 画面（上表）
├── components/              # 共通 UI（第3.4節）
├── constants/
│   ├── theme.ts             # デザイントークン（04-design-system.md / design-tokens.json と一致させる）
│   ├── plans.ts             # カテゴリ別テンプレート PLANS（08 の正本データ）
│   └── store-items.ts       # ストア商品 8 件
├── services/                # ビジネスロジック（純粋関数中心）
│   ├── goal-service.ts      # 目標 CRUD・状態変更
│   ├── decomposition-service.ts  # buildBreakdown 相当（疑似AI、08 参照）
│   ├── quest-service.ts     # pickQuests / generateTodayQuests / completeQuest 相当
│   ├── reward-service.ts    # 報酬テーブル参照・例外式（09 参照）
│   ├── wallet-service.ts    # 台帳・集計（10 参照）
│   └── health-service.ts    # 疑似ヘルス判定（11 参照）
├── repositories/            # データアクセス（UI・サービスは DB 実装を直接触らない）
│   ├── db.ts                # DB 初期化・マイグレーション
│   ├── profile-repository.ts
│   ├── goal-repository.ts
│   ├── quest-repository.ts
│   ├── transaction-repository.ts
│   ├── purchase-repository.ts
│   └── health-repository.ts
├── types/                   # 07-data-model.md の TypeScript 型定義
└── __tests__/               # 第8章のテスト構成
```

### 3.4 共通 UI コンポーネント（現行デモからの抽出）

現行デモの画面を構成する再利用部品。詳細な寸法・色は `04-design-system.md` を正とする。

| コンポーネント | 用途 | 出現画面 |
|---|---|---|
| `PassbookCard` | olive グラデーションの通帳カード（残高・日付・ピル） | SCR-01 |
| `Sheet` | 通帳カードに重なる白シート（rounded-t 24px） | SCR-01 |
| `QuestRow` | クエスト1行（サムネイル、タイトル、報酬、操作ボタン群） | SCR-01 / SCR-02 |
| `ProgressBar` | 進捗バー | SCR-01 / SCR-04 |
| `EnergyModeSelector` | エネルギーモードの横スクロール radio 群 | SCR-01 |
| `DonutChart` | 分野別ドーナツ（SVG 自前描画） | SCR-03 |
| `AssetBars` | 資産推移の自前バーチャート | SCR-03 |
| `SkillTree` | 縦型線形ツリー（円形ノード＋接続線） | SCR-04 |
| `StoreItemCard` | ストア商品カード（2列グリッド） | SCR-05 |
| `FocusTimerModal` | 集中タイマーのモーダル | オーバーレイ |
| `DepositToast` | 入金トースト（白ピル、3,400ms 自動消去） | オーバーレイ |
| `TabBar` | 浮いたピル型の下部ナビ（6タブ） | 全画面 |

### 3.5 状態管理

| 対象 | 方針 | 理由 |
|---|---|---|
| 永続データ（目標・クエスト・取引等） | 端末内 DB（SQLite）が正。画面は repository 経由でのみ読み書きする | 再起動で消えないこと（デモ完成条件）。将来のサーバー移行に備えた分離 |
| 画面表示用の状態 | DB から取得した状態をメモリに保持し、操作のたびに再取得（現行デモの `getState` 相当） | 現行デモと同じ「データ層が正、集計は都度算出」のモデルを維持する |
| 一時状態（タイマー進行、フォーム入力、選択中タブ等） | コンポーネント内 state のみ。DB に保存しない | 現行デモでもタイマーはメモリのみで、閉じると進捗は破棄される（ANALYSIS 第8節） |
| グローバル状態管理ライブラリ | **導入しない**（取得＋再取得の単純なモデルで足りる）。必要になった場合のみ検討 | 過剰な構成を避ける（利用者要件） |

### 3.6 ローカル保存：SQLite / AsyncStorage の使い分け（提案）

| データ | 保存先（提案） | 理由 |
|---|---|---|
| profile / goals / quests / transactions / purchases / health_sim | **SQLite** | 台帳方式・UNIQUE 制約（`ref_key`）・集計クエリが必要。整合性が要るデータは RDB に置く |
| UI の軽微な設定（選択中タブ、表示設定など DB スキーマにないもの） | AsyncStorage | 整合性要件がなく、キー・バリューで足りるものに限定する |
| タイマー進行 | 保存しない（メモリのみ） | 現行デモの挙動と一致させる。※旧設計資料はタイムスタンプ方式による永続化を提案していたが、現行デモはメモリのみであり、**デモ再現では現行デモを優先**する（差異は `16-known-issues.md` 記録対象） |

---

## 4. Web 版から RN 版への対応表（再利用可否）

| 現行デモの要素 | RN 版での扱い | 区分 |
|---|---|---|
| ビジネスロジック（PLANS テンプレート、`buildBreakdown`、`pickQuests`、報酬テーブル、集計ロジック） | TypeScript の純粋関数として**ほぼそのまま移植可能**。サービス層に配置 | 再利用可 |
| データ構造（6テーブル、JSON の breakdown 形式、`ref_key` 方式） | SQLite スキーマとして再現（`07-data-model.md`） | 再利用可 |
| デザイントークン（色・角丸・アニメーション定義） | `constants/theme.ts` と `design-tokens.json` に変換（値は `04-design-system.md` が正） | 変換して再利用 |
| サーバーアクション 16件 | サービス層＋repository 層の関数に置き換え（引数・戻り値・冪等性の仕様は維持） | 書き換え |
| React コンポーネント（画面 JSX） | React Native コンポーネントに書き換え。DOM / Tailwind のクラスは使えない | 書き換え |
| Tailwind CSS v4 | 使わない。StyleSheet またはトークン参照のスタイルに置き換える | 書き換え |
| conic-gradient ドーナツ、div バーチャート | react-native-svg 等による SVG 描画に置き換え | 書き換え |
| 絵文字アイコン（ストア商品・サムネイル） | 線画アイコンまたはテキスト表示に置き換え（現行デモの最終指示「AI感を消してスッキリ」に沿い、絵文字依存を避ける） | 書き換え |
| インライン SVG（下部ナビ） | react-native-svg のコンポーネントとして再実装 | 変換して再利用 |
| CSS アニメーション（lb-deposit-pop 等） | RN の Animated / Reanimated で等価に再現（時間・イージングは `04-design-system.md`） | 書き換え |
| react-query | 使わない（第3.5節の取得モデルに置き換え） | 不要 |
| recharts | 現行デモでも未使用。導入しない | 不要 |
| サーバー（Drizzle / サーバーアクション実行環境） | デモ版では導入しない | 不要 |

---

## 5. サービス層の責務（現行アクションとの対応）

現行デモのサーバーアクション 16件（ANALYSIS 第14節）は、RN 版では以下のサービス関数に対応する。**関数名は提案だが、引数・戻り値・副作用・冪等性の仕様は現行デモと同一にすること**（詳細は各エンジン仕様書）。

| 現行アクション | RN サービス | 仕様書 |
|---|---|---|
| getState | wallet/quest/goal サービスの集約取得 | `10-wallet-system.md` |
| saveProfile | goal-service（profile 管理） | `02-feature-specifications.md` |
| createGoal | goal-service ＋ decomposition-service | `08-goal-decomposition-engine.md` |
| updateGoalStatus / deleteGoal | goal-service | 同上 |
| generateTodayQuests | quest-service | 同上 |
| addCustomQuest | quest-service | `09-reward-engine.md` |
| startQuest / completeQuest / skipQuest | quest-service ＋ reward-service ＋ wallet-service | `09-reward-engine.md` |
| startTwoMinute | quest-service | 同上 |
| createHealthQuest / simulateHealth | health-service | `11-health-integration.md` |
| buyItem | wallet-service | `10-wallet-system.md` |
| seedDemo / resetDemo | 初期化ユーティリティ | `12-demo-scope.md` |

---

## 6. 将来の外部 API 接続点（提案・デモ版では実装しない）

| 接続点 | 分離方法 | 備考 |
|---|---|---|
| データ保存（Supabase 等） | repository 層の実装差し替えのみで移行できる構造にする。サービス層・画面は repository のインターフェースだけに依存する | 必須は「分離」まで。具体サービスの選定・料金は未確定（旧設計資料も未確定と明記） |
| 実 AI API（目標分解） | decomposition-service のインターフェース（入力：title/category/abilityNote、出力：Breakdown JSON）を固定し、内部実装をテンプレート→LLM に差し替え可能にする | 詳細は `08-goal-decomposition-engine.md` 第7章（将来設計） |
| ヘルスケア実連携 | health-service の「取得層」と「判定層」を分離し、取得層だけを HealthKit / Health Connect 実装に差し替える | 詳細は `11-health-integration.md`。実連携には Development Build が必要（Expo Go 不可） |
| 認証 | デモ版は認証なし（端末内単一ユーザー、profile id=1 固定が現行仕様）。将来はマネージド認証を repository／セッション層の外側に追加する | 旧設計資料はマネージド認証を推奨していたが、現行デモに認証は存在しない。デモ版 P0 には含めない（差異として注記） |

---

## 7. 使用ライブラリ（推奨・最小構成）

前提：既存リポジトリに既に入っているものはそれを使う。以下は**不足している場合の追加候補**であり、無条件の追加指示ではない。バージョンは Codex がローカル環境（Expo SDK バージョン）との互換を確認して決めること。

| ライブラリ | 用途 | 採用理由 | 代替候補 | Expo Go 互換 | 費用 |
|---|---|---|---|---|---|
| expo-router | 画面遷移・タブ | 既存環境の前提（利用者要件で指定） | React Navigation 手動構成 | ○（標準） | 無料 |
| expo-sqlite | 端末内 DB | 6テーブルの再現、UNIQUE 制約・集計クエリに必要 | AsyncStorage のみ（台帳・制約が再現できず不可）、WatermelonDB（過剰） | ○ | 無料 |
| @react-native-async-storage/async-storage | 軽微な UI 設定の保存 | SQLite に入れるほどでないキー・バリュー用 | expo-secure-store（秘匿情報用、デモでは不要） | ○ | 無料 |
| react-native-svg | ドーナツ・バー・線画アイコンの描画 | conic-gradient / div バーの置き換え先として標準的 | View の組み合わせのみ（ドーナツ再現が困難） | ○ | 無料 |
| react-native-reanimated | 入金アニメーション等の再現 | CSS アニメーション（lb-*）の等価再現 | RN 標準 Animated（単純な演出なら可。まず標準で試し、不足時のみ追加） | ○ | 無料 |

**追加しないもの**：状態管理ライブラリ（Redux / Zustand 等）、グラフライブラリ（recharts 系）、UI キット全般。現行デモの規模では過剰であり、デザイン再現の自由度も下げる。

---

## 8. エラーハンドリング

現行デモの実態と RN 版の再現方針：

| 場面 | 現行デモ（実測） | RN 版の方針 |
|---|---|---|
| 初期読み込み | 「LIFE BANK を読み込み中…」を表示 | 同等のローディング表示を出す |
| 読み込みエラー | 再読み込みボタンのみ（最小限。ANALYSIS 第16節-10） | 現行踏襲を基本とする。エラー文言の改善は P1 以降の提案として分離 |
| 残高不足（ストア購入） | Error「残高不足です（あと ¥X 必要です）」を返し、購入ボタンは disabled／エラー表示 | 文言をそのまま維持（`10-wallet-system.md`） |
| 入力検証 | サーバー側 zod で範囲検証（例：カスタムクエスト minutes 1〜480、reward 10〜100,000） | サービス層で同等の範囲検証を行い、範囲外は保存しない |
| 二重完了 | エラーにせず `deposited: 0 / already_completed: true` を返す冪等な応答 | 同一仕様を維持（`09-reward-engine.md`） |
| 取引の整合性 | 台帳方式＋`ref_key` UNIQUE で構造的に防止 | 同一（`07-data-model.md` の不変条件） |

方針：エラーで画面を空白にしない。現行デモに存在しない高度なエラー基盤（自動リトライ、オフラインキュー等）はデモ版 P0 に**含めない**（旧設計資料のオフライン同期設計は将来設計であり、現行デモには未実装。差異として注記する）。

---

## 9. テスト構成

詳細は `14-test-plan.md` / `15-acceptance-criteria.md` を正とする。構成上の要点のみ示す。

| レイヤ | 対象 | 例 |
|---|---|---|
| 単体テスト | サービス層の純粋関数 | `buildBreakdown` の出力構造、`pickQuests` の予算・ローテーション、報酬テーブルの参照、台帳集計（残高＝Σamount） |
| 冪等性テスト | repository ＋ wallet | 同一クエストの completeQuest を2回呼んでも入金が1件だけであること、`ref_key` 重複が制約で拒否されること |
| 結合テスト | 画面操作→DB→再取得 | 目標作成→クエスト生成→達成→残高・履歴・進捗の一致、再起動後のデータ保持 |
| 型チェック | 全体 | TypeScript の型エラーがないこと |

---

## 10. 旧設計資料との主な差異（デモ優先で処理したもの）

| 論点 | 旧設計資料（09-10 等） | 現行デモ（正） | 本書の扱い |
|---|---|---|---|
| バックエンド | マネージド BaaS＋サーバー API 前提 | Web サーバー＋SQLite。ただし RN 版デモは利用者要件で端末内保存 | RN 版は端末内保存を正とし、BaaS は将来の移行先として提案に格下げ |
| 認証 | マネージド認証を推奨、ゲスト引き継ぎ設計あり | 認証なし（profile id=1 固定） | デモ版 P0 から除外 |
| 残高 | スナップショット列＋整合性チェックジョブ | 保存列なし、取引合計で都度算出 | デモ方式（都度算出）を不変条件として採用 |
| タイマー | タイムスタンプ方式で永続化 | メモリのみ、閉じると破棄 | デモ方式を採用 |
| オフライン同期 | 保留キュー＋再送設計 | 未実装（単一環境で完結） | デモ版 P0 に含めない |
| テーブル数 | 17テーブル規模 | 6テーブル | 6テーブルを正とし、残りは将来候補として `07-data-model.md` で対応付け |

---

## 11. 未確定事項

- 既存リポジトリ `mobile/` の実ファイル構成・Expo SDK・ライブラリバージョン（Codex がローカル確認する前提）。
- ディレクトリ構成・ファイル名は提案であり、既存構成との最終的な擦り合わせは Codex の調査報告を待つ。
- ダークモード：現行デモには `prefers-color-scheme` によるダークトークンが存在するが、実表示は未検証（ANALYSIS 第18節）。RN 版での対応範囲は `04-design-system.md` の定義に従う。
