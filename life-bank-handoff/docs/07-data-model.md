# LIFE BANK データモデル・データベース設計

- 文書種別：データモデル設計（引き継ぎ資料 docs/07）
- 作成日：2026-12-01
- **正本**：`reference/original-demo/ANALYSIS.md` 第3節（現行デモの全6テーブル実測）。旧設計資料（`~/workspace/life-bank/docs/09-10-system-and-db.md`）の17テーブル規模の設計とは異なる。**現行デモの6テーブルが再現の正**であり、旧設計のテーブルは将来候補として第5章で対応付ける。
- 保存方針（デモ版）：端末内 SQLite（`06-system-architecture.md` 第3.6節）。将来 Supabase 等へ移行できるよう repository 層で分離する（分離は必須、移行先は提案）。

---

## 1. 不変条件（最重要・変更禁止）

以下は現行デモから引き継ぐ設計原則であり、RN 版でも**絶対に変えない**こと（ANALYSIS 第17節）。

1. **台帳方式**：残高は保存列を持たない。`balance = Σ transactions.amount`、`total_earned = Σ（amount > 0）`、`total_spent = Σ|amount < 0|` を都度算出する。単一の残高カラムを直接増減する実装に変えてはならない。
2. **ref_key 冪等性**：`transactions.ref_key` は UNIQUE NOT NULL。入金は ref_key の存在チェック後にのみ挿入し、クエスト達成は `quest:{questId}:complete`、購入は `purchase:{purchaseId}` の形式を使う。二重入金はこの3層で防ぐ（done 早期リターン／存在チェック／UNIQUE 制約。詳細は `09-reward-engine.md` 第5章）。
3. **訂正は削除ではなく訂正取引**：誤った取引の修正は行を削除せず、相殺する取引を追加する（現行デモに訂正 UI はないが、データ原則として維持する）。
4. **目標進捗も保存しない**：進捗率・獲得額は quests から都度算出する（第4章）。導出可能な値を保存列にしない。
5. **再起動で消えない**：全データは端末内 DB に永続化する。メモリのみに置くのはタイマー進行など一時状態だけである。

---

## 2. 現行6テーブルの TypeScript 型定義

現行デモ（Drizzle SQLite）の実スキーマを TypeScript の interface として定義する。RN 版の SQLite スキーマはこれと等価にすること。型の表記：`number` = INTEGER、`number`（小数）= REAL、`string` = TEXT、時刻 = timestamp_ms（ミリ秒の数値）。

```ts
// プロフィール（単一行。id は常に 1）
export interface Profile {
  id: 1;
  name: string;            // 初期値 ''
  abilityNote: string;     // 初期値 ''（DB列名 ability_note）
  dailyMinutes: number;    // 初期値 60（DB列名 daily_minutes）
  createdAt: number;       // timestamp_ms
}

// 目標
export type GoalStatus = "active" | "done" | "archived";
export type GoalCategory =
  | "技術・キャリア" | "英語・語学" | "健康・運動"
  | "学習・資格" | "創作・副業" | "その他";

export interface Goal {
  id: number;              // AUTOINCREMENT
  title: string;           // NOT NULL
  category: GoalCategory;  // 初期値 'その他'
  deadline: string;        // 'YYYY-MM-DD' または ''（未設定）
  status: GoalStatus;      // 初期値 'active'
  breakdown: string;       // JSON 文字列（Breakdown 型を stringify したもの）。初期値 '{}'
  createdAt: number;       // timestamp_ms
}

// 目標分解の生成物（goals.breakdown の JSON 構造）
export interface BreakdownLevel {
  level: number;           // 1〜10
  label: string;           // 例: '理想の人生'、'人生の最終目標'、'毎日の目標' 等
  text: string;
}
export interface BreakdownSkill {
  name: string;
  order: number;           // 0〜4
  requires: string | null; // 直前のスキル名（線形鎖）。order=0 は null 相当
}
export interface Breakdown {
  levels: BreakdownLevel[];
  skills: BreakdownSkill[];
  abilityNote: string;
  generatedBy: string;     // 現行ソースは '自動生成' を書き込む（第7章の注記参照）
}

// クエスト（1日分が quest_date で区切られる）
export type QuestKind = "normal" | "micro" | "start2" | "health" | "rest";
export type QuestEnergy = "low" | "normal" | "high" | "any";
export type QuestStatus = "todo" | "active" | "done" | "skipped";

export interface Quest {
  id: number;                  // AUTOINCREMENT
  goalId: number | null;       // NULL 可。FK 制約なし（現行仕様）。ヘルスクエストは null
  title: string;
  detail: string;              // 初期値 ''
  skill: string;               // 初期値 ''（スキル名。文字列一致で進捗集計に使う）
  minutes: number;             // 初期値 10
  reward: number;              // 初期値 100（架空通貨の固定額。09 参照）
  kind: QuestKind;             // 初期値 'normal'
  energy: QuestEnergy;         // 初期値 'any'
  targetKm: number | null;     // kind='health' のときのみ値を持つ（REAL）
  status: QuestStatus;         // 初期値 'todo'
  questDate: string;           // 'YYYY-MM-DD' NOT NULL
  createdAt: number;           // timestamp_ms
  completedAt: number | null;  // 達成時に記録
}

// 取引（台帳の唯一の真実）
export type TransactionType = "deposit" | "purchase";
export interface WalletTransaction {
  id: number;              // AUTOINCREMENT
  refKey: string;          // UNIQUE NOT NULL。'quest:{questId}:complete' | 'purchase:{purchaseId}'
  type: TransactionType;
  amount: number;          // 入金は正、購入は負
  label: string;           // 表示名（クエスト名・商品名）
  category: string;        // 初期値 ''（分野別集計に使用）
  createdAt: number;       // timestamp_ms
}

// 購入記録
export interface Purchase {
  id: number;              // AUTOINCREMENT
  itemKey: string;
  name: string;
  price: number;
  createdAt: number;       // timestamp_ms
}

// ヘルスケア疑似データ（単一行。id は常に 1）
export interface HealthSim {
  id: 1;
  steps: number;           // 初期値 0
  runKm: number;           // 初期値 0（REAL）
  sleepHours: number;      // 初期値 0（REAL）
  simDate: string;         // 'YYYY-MM-DD'。当日でない場合は取得時に全て 0 として扱う
  updatedAt: number;       // timestamp_ms
}
```

---

## 3. テーブル詳細（フィールド・制約・更新/削除条件）

### 3.1 profile

| フィールド | 型 | 必須 | 初期値 | 制約・備考 |
|---|---|---|---|---|
| id | INTEGER PK | 必須 | 1 | 常に1行のみ（単一ユーザー前提） |
| name | TEXT | 任意 | `''` | 入力検証：最大40字（SCR-06） |
| ability_note | TEXT | 任意 | `''` | 最大200字。分解の入力として breakdown に保存されるが、現行デモでは文面生成には未使用（`08` 参照） |
| daily_minutes | INTEGER | 必須 | 60 | 入力検証：5〜600。クエスト生成の予算に使う |
| created_at | INTEGER（timestamp_ms） | 必須 | 作成時刻 | |

- 更新条件：設定画面のプロフィール保存（saveProfile）でのみ更新。
- 削除条件：resetDemo でのみ全削除される。

### 3.2 goals

| フィールド | 型 | 必須 | 初期値 | 制約・備考 |
|---|---|---|---|---|
| id | INTEGER PK AUTOINCREMENT | 必須 | — | |
| title | TEXT | **必須（NOT NULL）** | — | 入力検証：最大80字 |
| category | TEXT | 必須 | `'その他'` | 6種のいずれか。未知の値は 'その他' にフォールバック |
| deadline | TEXT | 任意 | `''` | 'YYYY-MM-DD' または空文字（未設定） |
| status | TEXT | 必須 | `'active'` | `active \| done \| archived` |
| breakdown | TEXT（JSON） | 必須 | `'{}'` | Breakdown 型の JSON 文字列。作成時に buildBreakdown で生成して保存 |
| created_at | INTEGER（timestamp_ms） | 必須 | 作成時刻 | |

- 更新条件：updateGoalStatus（status のみ変更）。**現行デモに目標タイトル等の編集機能はない**（要件 8.1 の「目標の編集」は未実装。`16-known-issues.md` 参照）。
- 削除条件：deleteGoal で行を削除し、**紐づく quests も削除する**。ただし **transactions は保持する**（銀行履歴として残すのが現行デモの意図的な仕様。ANALYSIS 第16節-11）。

### 3.3 quests

| フィールド | 型 | 必須 | 初期値 | 制約・備考 |
|---|---|---|---|---|
| id | INTEGER PK AUTOINCREMENT | 必須 | — | |
| goal_id | INTEGER NULL | 任意 | NULL | **FK 制約なし**（現行仕様）。ヘルスクエスト（createHealthQuest）は null |
| title | TEXT | 必須 | — | |
| detail | TEXT | 任意 | `''` | |
| skill | TEXT | 任意 | `''` | スキル名との文字列一致でスキル進捗を集計する |
| minutes | INTEGER | 必須 | 10 | カスタム入力の検証範囲 1〜480 |
| reward | INTEGER | 必須 | 100 | 固定額テーブル由来（`09`）。カスタムは 10〜100,000 |
| kind | TEXT | 必須 | `'normal'` | `normal \| micro \| start2 \| health \| rest` |
| energy | TEXT | 必須 | `'any'` | `low \| normal \| high \| any`。focus / rest モードは保存値に現れない（`08` 参照） |
| target_km | REAL NULL | 任意 | NULL | kind='health' のみ |
| status | TEXT | 必須 | `'todo'` | `todo \| active \| done \| skipped` |
| quest_date | TEXT | **必須（NOT NULL）** | — | 'YYYY-MM-DD'。日次区切りの基準 |
| created_at | INTEGER（timestamp_ms） | 必須 | 作成時刻 | |
| completed_at | INTEGER NULL | 任意 | NULL | 達成時に記録 |

- 更新条件：startQuest（todo→active）、completeQuest（→done、completed_at 記録、同一処理で入金）、skipQuest（→skipped、ペナルティなし）。
- 削除条件：deleteGoal に伴う削除、resetDemo のみ。日付が変わっても過去日のクエストは削除されない（進捗の分母に残る。ANALYSIS 第5節）。

### 3.4 transactions

| フィールド | 型 | 必須 | 初期値 | 制約・備考 |
|---|---|---|---|---|
| id | INTEGER PK AUTOINCREMENT | 必須 | — | |
| ref_key | TEXT | **必須（UNIQUE NOT NULL）** | — | 冪等性の核。形式は第1章-2 |
| type | TEXT | 必須 | — | `deposit \| purchase` |
| amount | INTEGER | 必須 | — | 入金は正、購入は負 |
| label | TEXT | 必須 | — | 履歴の表示名 |
| category | TEXT | 任意 | `''` | 分野別集計（ドーナツ）に使用 |
| created_at | INTEGER（timestamp_ms） | 必須 | 作成時刻 | |

- 更新条件：**更新しない**。挿入のみ。訂正は相殺取引の追加で行う。
- 削除条件：resetDemo のみ（deleteGoal では削除しない）。
- 取得：getState は新しい順に最大200件を返す（`10-wallet-system.md`）。

### 3.5 purchases

| フィールド | 型 | 必須 | 初期値 | 制約・備考 |
|---|---|---|---|---|
| id | INTEGER PK AUTOINCREMENT | 必須 | — | |
| item_key | TEXT | 必須 | — | STORE_ITEMS のキー。同一商品の複数回購入可（一意制約なし） |
| name | TEXT | 必須 | — | 購入時点の商品名を保存 |
| price | INTEGER | 必須 | — | 購入時点の価格を保存 |
| created_at | INTEGER（timestamp_ms） | 必須 | 作成時刻 | |

- 対応する transactions 行は `ref_key = 'purchase:{id}'`、amount = −price で同時記録する。

### 3.6 health_sim

| フィールド | 型 | 必須 | 初期値 | 制約・備考 |
|---|---|---|---|---|
| id | INTEGER PK | 必須 | 1 | 常に1行のみ |
| steps | INTEGER | 必須 | 0 | 検証範囲 0〜200,000 整数。**判定には使わない（表示のみ）** |
| run_km | REAL | 必須 | 0 | 検証範囲 0〜200。**判定に使う唯一の指標** |
| sleep_hours | REAL | 必須 | 0 | 検証範囲 0〜24。**判定には使わない（表示のみ）** |
| sim_date | TEXT | 必須 | `''` | simulateHealth 実行日に上書き。取得時、sim_date ≠ 今日なら全値を 0 として返す（当日リセット） |
| updated_at | INTEGER（timestamp_ms） | 必須 | 更新時刻 | |

詳細は `11-health-integration.md`。

---

## 4. 関係図と導出値

### 4.1 ER 図（現行6テーブル）

```mermaid
erDiagram
    profile {
        int id PK "常に1"
        text name
        text ability_note
        int daily_minutes
    }
    goals {
        int id PK
        text title
        text category
        text status
        text breakdown "JSON: Breakdown"
    }
    quests {
        int id PK
        int goal_id "FKなし・NULL可"
        text skill
        text quest_date
        text status
        int reward
    }
    transactions {
        int id PK
        text ref_key UK "冪等キー"
        text type
        int amount
        text category
    }
    purchases {
        int id PK
        text item_key
        int price
    }
    health_sim {
        int id PK "常に1"
        real run_km
        text sim_date
    }
    goals ||--o{ quests : "goal_id（論理的関連・FK制約なし）"
    quests ||--o| transactions : "達成時に ref_key=quest:{id}:complete で1件"
    purchases ||--|| transactions : "購入時に ref_key=purchase:{id} で1件"
    profile ||--o{ goals : "単一ユーザーの所有（列は持たない）"
```

### 4.2 関係の要点（目標・クエスト・達成・報酬・口座）

- **目標 → クエスト**：quests.goal_id で論理的に紐づく（DB の FK 制約はない）。1回の生成バッチで1目標あたり最大4件のクエストが生成される（force=true の追加生成により1日の合計件数に上限はない。`08`）。
- **クエスト → 達成 → 入金**：クエストの「達成」は独立テーブルを持たず、quests.status='done' ＋ completed_at で表現される。達成と同時に対応する transactions（deposit）が ref_key で1対1に記録される。**達成記録テーブルを別に作らない**ことが現行仕様である。
- **口座**：口座そのもののテーブルは存在しない。口座の状態（残高・累計）は transactions 全件からの導出値である。
- **スキル進捗**：quests.skill の文字列一致で集計する導出値。スキル自体は goals.breakdown 内の JSON にのみ存在する。

### 4.3 導出値の算出定義（loadState 相当）

| 導出値 | 算出方法 | 備考 |
|---|---|---|
| balance（現在残高） | Σ transactions.amount（全件） | 保存しない |
| total_earned（累計獲得） | Σ amount（amount > 0 の全件） | 保存しない |
| total_spent（累計支出） | Σ \|amount\|（amount < 0 の全件） | 保存しない |
| 目標の total_quests | その目標の quests 件数（**全日付**） | 過去日の未完了も分母に入る（日次リセットではない） |
| 目標の done_quests | 同上のうち status='done' の件数 | |
| 目標の earned | done クエストの reward 合計（**transactions ではなく quests 側で算出**） | 現行デモの実仕様。取引側の集計と一致しない場合があり得る点に注意 |
| 目標の進捗% | total > 0 ? round(done / total × 100) : 0 | |
| スキル進捗 | skill 名が一致するクエスト（全日付）の done / total | 解放状態の導出は `03-screen-specifications.md`（SCR-04） |
| 本日/週間/月間/年間収入、1日の最高収入 | transactions の created_at で期間集計 | 区切り定義は `10-wallet-system.md` |
| 資産推移 | 直近14日の各日終了時点の累積残高 | 同上 |

---

## 5. 要件候補エンティティとの対応付け

利用者要件（第10節）に挙げられた候補エンティティと、現行デモ6テーブルの対応を明記する。**「未実装（将来）」のものをデモ版 P0 に追加してはならない。**

| 候補エンティティ | 現行デモでの対応 | 区分 |
|---|---|---|
| User | profile（id=1 固定の単一ユーザー） | 対応する（簡略形） |
| UserPreferences | profile の一部（daily_minutes）＋ 画面内一時状態（エネルギーモード等は未保存） | 一部内包される |
| LifeGoal | goals | 対応する |
| GoalNode | goals.breakdown 内の levels（JSON、独立テーブルではない） | 内包される |
| Milestone | 対応物なし（分解の L3〜L7 が概念的に近いが、達成管理の対象ではない） | 未実装（将来） |
| Quest | quests | 対応する |
| QuestCompletion | 独立テーブルなし。quests.status / completed_at ＋ transactions で表現 | 内包される |
| RewardRule | テーブルなし。コード内固定テーブル PLANS が実体（`09`） | 内包される（コード定数） |
| Wallet | テーブルなし。transactions からの導出 | 内包される（導出） |
| WalletTransaction | transactions | 対応する |
| FocusSession | 対応物なし（タイマーはメモリのみ、実績を保存しない） | 未実装（現行デモの仕様として確定。旧設計資料の focus_sessions は将来案） |
| HealthActivity | health_sim（疑似データの単一行） | 対応する（疑似形） |
| DailyPlan | 対応物なし（クエストは quest_date で日次管理されるが、計画エンティティはない） | 未実装（将来） |
| PlanRevision | 対応物なし（分解は作成時に1回生成され、版管理しない） | 未実装（将来） |
| VirtualItem | コード内定数 STORE_ITEMS（8件、テーブルなし） | 内包される（コード定数） |
| Inventory | purchases（所有記録） | 対応する |
| NotificationSettings | 対応物なし（現行デモに通知機能自体がない） | 未実装（将来） |

### 5.1 デモ版 P0 で必要なもの

- 現行6テーブル（profile / goals / quests / transactions / purchases / health_sim）のみ。これで現行デモの全機能が再現できる。
- コード定数：PLANS（報酬・分解テンプレート）、STORE_ITEMS（商品8件）。

### 5.2 将来のもの（デモ版では作らない）

- Milestone の達成管理、DailyPlan、PlanRevision、FocusSession の永続化、NotificationSettings、認証つき User は、正式版・将来フェーズの検討事項である。先行して空テーブルを作らない（保守コストのみが発生する）。

---

## 6. 保存方法と移行分離

| 項目 | デモ版（必須） | 将来（提案） |
|---|---|---|
| 保存先 | 端末内 SQLite（expo-sqlite） | Supabase 等の外部 DB |
| アクセス経路 | 画面・サービス → repository 層 → SQLite | repository の実装差し替えのみ |
| マイグレーション | DB 初期化時に6テーブルを作成。スキーマ変更時は版番号で管理 | 移行時に同スキーマをサーバー側へ複製 |
| バックアップ | デモ版では対象外 | 正式版で要検討（旧設計資料は復旧テストの実施を推奨） |

サンプルデータの JSON 形式は `samples/`（goals.json / quests.json / reward-rules.json / wallet-transactions.json / health-activities.json）を参照すること。本書の型定義と矛盾する場合は本書を正とし、サンプル側を修正対象とする。

---

## 7. 注記：generatedBy の表記

- 現行ソースは breakdown の `generatedBy` に **「自動生成」** と書き込む。
- 旧 DB・旧ビルドには「模擬AI（テンプレート分解エンジン）」という表記が残っている場合があるが、これは旧ビルド由来であり、**現行ソースの「自動生成」が正**（ANALYSIS 第6節）。
- RN 版では現行ソースに合わせ「自動生成」とする。なお最終指示により画面上の AI 的表記は削られているため、generatedBy は内部データとして保持し、画面表示には使わない。

---

## 8. 旧設計資料との主な差異（デモ優先で処理したもの）

| 論点 | 旧設計資料（09-10） | 現行デモ（正） |
|---|---|---|
| テーブル構成 | users / goals（隣接リストツリー）/ quests / quest_completions / accounts / bank_transactions 等 17テーブル | 6テーブル。目標ツリーは breakdown JSON、達成は quests の列、口座は導出 |
| 残高 | accounts.balance_snapshot（表示用複製）＋日次整合性チェック | 保存列なし、都度算出のみ |
| 冪等キー | (user_id, quest_id, date) 由来のキー | ref_key（`quest:{id}:complete` 形式）の UNIQUE |
| 報酬ルール | reward_rules テーブル＋変更履歴テーブル | コード内定数 PLANS。変更履歴なし |
| 主キー | UUID | INTEGER AUTOINCREMENT（profile / health_sim は固定1） |

---

## 9. 未確定事項

- RN 版 SQLite での timestamp の保持形式（現行デモは timestamp_ms。等価であれば形式は問わないが、期間集計の区切り定義は `10-wallet-system.md` に従う）。
- 既存リポジトリに既存の DB / スキーマがあるかどうかは未確認（Codex がローカル確認する前提）。
