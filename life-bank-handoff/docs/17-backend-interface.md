# 17. バックエンド接続仕様（認証・Phase 1–6）

対象は外側の `mobile/`。フロントエンドからは `mobile/src/services/life-bank.ts` の `LifeBankService` を入口とし、開いたサービスインスタンスを画面間・バックグラウンド復帰時にも再利用する。既存のネイティブ側 `openLifeBank()` は DB を開いてサービスを返し、Web 側の同名関数は `null` を返す。タイマーのモーダル、表示更新、入金演出、モード選択と現行ナビゲーションからの Store・旧ランキング撤去はフロントエンド担当範囲。

Phase 4 の口座・スキル・ストアの接続は §8、Phase 5 の疑似ヘルス連携は §10 を参照。

## 1. 初期化とエラー

```ts
// mobile/src/services/life-bank.ts
createLifeBankService(
  database: Pick<SQLiteDatabase, 'withExclusiveTransactionAsync'>,
  clock?: () => Date,
  elapsedClock?: () => number,
): LifeBankService

// mobile/src/data/database.native.ts
getLifeBankDatabase(scope?: DataScope): Promise<SQLiteDatabase>

// mobile/src/data/schema.ts
migrateDatabase(db: SQLiteDatabase): Promise<void>
```

- `getLifeBankDatabase()` の省略時は既存の `life-bank.db`（ゲスト）を開く。認証利用者は UUID ごとの `life-bank-user-{uuid}.db` を開く。接続はファイル名ごとにキャッシュし、失敗時は再試行可能。独自 DB は先に `migrateDatabase` を呼ぶ。マイグレーションは WAL を設定し、v0〜v6のDBを現在のv7に移行する。v1からはミッションの完了方式を分類し、v2以降の各版から必要な項目のみ追加する。未対応の版はエラーになる。
- `clock` の既定値は `() => new Date()`。`elapsedClock` は本番で単調増加 `performance.now()`、時計を注入したテストではその時計の epoch ミリ秒が既定。日時フィールドは Unix epoch ミリ秒、日付文字列は端末ローカル時刻の `YYYY-MM-DD`。操作はインスタンス内で直列化し、DB 排他トランザクション失敗時はロールバック。
- 入力エラーは `LifeBankInputError extends Error`。`FocusTimerError`、`MissionCompletionError`、`StoreUnavailableError` の `code` は下記参照。`LifeBankScopeError.code='scope-inactive'` は旧アカウントのサービス無効化。コード型エラーの `message` はコードと同じで、画面文言はフロントエンドで決める。`null` や `false` は該当メソッドの通常結果。

## 2. アプリ向けサービス

```ts
type ProfileInput = { name: string; abilityNote: string; dailyMinutes: string };
type GoalInput = { title: string; category: string; deadline: string };
type QuestInput = { title: string; minutes: string; reward: string; goalId: number | null };
type GoalProgress = { total: number; done: number; earned: number; percent: number };
type Deposit = { amount: number; title: string };

type LifeBankState = {
  date: string;
  profile: Profile | Pick<Profile, 'name' | 'abilityNote' | 'dailyMinutes'>;
  goals: (Goal & { progress: GoalProgress })[];
  quests: Quest[];
  energyMode: EnergyMode;
  wallet: LedgerTotals;
  history: WalletTransaction[];
  todayIncome: number;
  completedToday: number;
  health: HealthSimInput;
};
```

| 呼び出し | 成功時・入力エラー |
|---|---|
| `load(): Promise<LifeBankState>` | 現在モードで当日分のない active 目標に生成し、最新状態を返す。プロフィール未保存時は `name=''`、`abilityNote=''`、`dailyMinutes=60`。目標は全状態、クエストは当日分のみ、それぞれ ID 昇順。目標進捗は全日付の `done/total`、達成報酬合計と整数%（四捨五入）。履歴は新しい順に最大200件。残高は台帳全件の合計。当日収入は正の取引、達成件数は `completedAt` を当日ローカル時刻で集計。`health` は §10 の当日取得規則に従う。 |
| `saveProfile(input: ProfileInput): Promise<void>` | 表示名40文字以内・能力メモ200文字以内（前後の空白を除く前に長さを確認し、保存時に trim）。利用可能分は `5..600` の整数文字列。範囲外は `LifeBankInputError`。既存の目標分解とクエストは保持。 |
| `createGoal(input: GoalInput): Promise<number>` | active 目標と初回バッチを同一トランザクションで作成し、目標 ID を返す。タイトルは trim 後1〜80文字。期限は trim 後に空文字または実在する `YYYY-MM-DD`。無効なら `LifeBankInputError`。未知カテゴリは `その他`。保存済みプロフィールの能力メモを分解 JSON に記録。 |
| `setGoalStatus(id: number, status: GoalStatus): Promise<void>` | 状態を変更する。該当 ID がなければ変更なし。再生成は後続操作の規則に従う。 |
| `removeGoal(id: number): Promise<void>` | 目標と紐づく全クエストを削除し、台帳を維持する。該当 ID がなければ変更なし。 |
| `createQuest(input: QuestInput): Promise<void>` | 当日クエストを `todo`、`kind='normal'`、`energy='any'` で作成する。タイトルは trim 後に必須、所要分 `1..480`・報酬 `10..100000` は整数文字列。`goalId` は `null` か実在する目標 ID。違反は `LifeBankInputError`。文字列の数値は前後の空白を許す。 |
| `startQuest(id: number): Promise<void>` | `todo` を `active` にする。それ以外・未存在なら変更なし。 |
| `skipQuest(id: number): Promise<void>` | `todo` / `active` を `skipped` にする。それ以外・未存在なら変更なし。台帳取引は発生しない。 |
| `completeQuest(id: number): Promise<Deposit \| null>` | `completionType='instant'` のみ直接達成可。`duration` は `MissionCompletionError.code='timer-required'`、`distance` は `distance-required`。`todo` / `active` を `done` にし、新規入金時のみ `{amount,title}`。未存在・終端状態・既存参照キーは `null`。状態と台帳は同一トランザクション、`refKey='quest:{id}:complete'`。 |
| `setEnergyMode(mode: EnergyMode): Promise<void>` | 当日クエストのある目標はスキップし、残りの active 目標にモードに応じたバッチを追加。成功後にインスタンスのモードを更新。型外の値は `LifeBankInputError`。 |
| `addTasks(): Promise<void>` | active 目標ごとに現在モードの新バッチを追加。既存行は維持し、1日の上限なし。 |

### エネルギーモード

`EnergyMode = 'low' | 'normal' | 'high' | 'focus' | 'rest'`。サービス初期値は `normal`。選択はサービスのメモリに保持し、`load`、`createGoal`、`addTasks` でも使用する。新規インスタンスでは初期値に戻り、保存済みクエストは残る。

- `low` は `energy='low'` のプールを使う。個々の時間は正本の固定値に従う。
- `normal` は45分未満で `high` を除外し、45分以上は全プールを使う。
- `high` と `focus` は同一の `high | normal` プールを使う。選定結果に `micro` がなければ、カテゴリ最初の `micro` をプール外から差し込むことがある。
- 上記4モードは1バッチ最大4件、予算 `max(10, dailyMinutes)`。差し込み時は必要に応じて末尾を外し、件数と予算を守る。日次シフトは `YYYYMMDD % 7` に、通常・追加生成では目標 ID、強制追加ではさらに既存件数を加える。目標作成直後のバッチに目標 ID は加えない。
- `rest` は各対象目標に固定2件（10分/¥50、3分/¥30）を追加する。選定予算・シフトを適用しない。両方とも `kind='micro'`、`energy='low'`。内容は `plans.json` の `nonPlansTemplates.rest` を使う。U-8 のタイトル分割は Web 実画面で未確認。

## 3. タイマーと2分スタート

```ts
type TimerCompletion = 'full' | 'two-minute';
type FocusTimerSnapshot = {
  id: symbol;
  questId: number;
  status: 'running' | 'paused' | 'elapsed';
  totalSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  canComplete: boolean;
  canCompleteTwoMinute: boolean;
};
```

| 呼び出し | 成功時・入力エラー |
|---|---|
| `startFocusTimer(questId: number): Promise<FocusTimerSnapshot>` | その場で `running`、経過0秒として開始し、クエスト状態は維持する。セッションが既にあれば `timer-open`。クエスト未存在・終端状態・所要分が正の安全な整数でない場合は `quest-ineligible`。 |
| `getFocusTimer(): Promise<FocusTimerSnapshot \| null>` | 現在のセッションのスナップショット、なければ `null`。 |
| `pauseFocusTimer(id: symbol): Promise<FocusTimerSnapshot \| null>` | 現時点までの経過を保持して一時停止。同じ操作の再実行と終了済みカウントダウンは現状態を返す。ID 不一致やセッションなしは `null`。 |
| `resumeFocusTimer(id: symbol): Promise<FocusTimerSnapshot \| null>` | 停止中の経過を除き、保持した秒数から再開。同じ操作の再実行と終了済みカウントダウンは現状態を返す。ID 不一致やセッションなしは `null`。 |
| `discardFocusTimer(id: symbol): Promise<boolean>` | 一致するセッションを破棄して `true`。ID 不一致やセッションなしは `false`。クエスト、台帳は変更しない。行経路で作成済みの派生行は残る。 |
| `startTwoMinute(questId: number): Promise<Quest>` | 行の2分経路。元が `todo` / `active`、3分以上の整数分クエスト、`kind !== 'start2'` のとき派生行を取得または作成。判定は `minutes > 2`。条件外・未存在は `quest-ineligible`。戻った派生行の `id` で `startFocusTimer` を呼ぶ。 |
| `completeFocusTimer(id: symbol, completion?: TimerCompletion): Promise<Deposit \| null>` | `full`（既定）は `canComplete` が真になったら対象クエストを達成。`two-minute` は `canCompleteTwoMinute` が真になったら派生行のみを達成する。時間不足・経路不適合は `timer-ineligible`。ID 不一致、既に破棄・消費済み、元クエストが削除・終端状態、または入金済みの派生行では `null`。正常応答で一致するセッションは消費される。DB エラーではセッションを維持するため再試行できる。 |

- タイマーは1インスタンスにつき1件、メモリのみ。`id` はそのまま保持して渡す `symbol`。本番は単調増加時計を用いるため、端末の壁時計を進めても未経過時間は短縮されない。経過秒は切り捨て、残秒は切り上げ、合計は `quest.minutes × 60`。残り0秒で `status='elapsed'` と `canComplete=true`。経過を読むだけでは入金なし。`distance` 行で開始すると `quest-ineligible`。
- 元クエストが2分超かつ `start2` 以外の場合、120秒に達すると `canCompleteTwoMinute=true`。このオプションを表示するかはフロントエンドの状態。元タイマーの合計は維持する。条件を満たした時点で一時停止していても達成できる。
- 派生行は `title='2分スタート:{元タイトル}'`、`kind='start2'`、`minutes=2`、`reward=30`、`energy='any'`、`detail=''`。元の `goalId`・`skill` を引き継ぎ、`targetKm=null`、作成日の `todo` 行になる。同じ `kind` とタイトルの既存行は日付・目標・状態を問わず最小 ID を再利用する。過去行は今日の `load().quests` に含まれないので、行経路は `startTwoMinute` の戻り値を使う。返った行が `done` / `skipped` ならタイマーを開けない。
- 接続例。通常経路は `startFocusTimer(quest.id)` → `getFocusTimer()` → `completeFocusTimer(id)`。行の2分経路は `startTwoMinute(quest.id)` → `startFocusTimer(derived.id)` → `completeFocusTimer(id)`。タイマー内の2分経路は通常タイマーの同じ `id` で `completeFocusTimer(id, 'two-minute')`。行とタイマー内で同じ既存派生行が選ばれた場合、台帳は1回だけ¥30を記録する。
- **既知の問題 #12**。定期コールバックを前提にせず、稼働中の単調時計差を次の呼び出しで反映する。明示停止中は加算しない。バックグラウンドでは端末の単調時計が進んだ分だけ反映し、アプリ復帰時に `getFocusTimer()` を呼ぶ。スリープ中に時計が進むかは端末実測待ち。プロセス終了やインスタンス再生成ではセッションが消え、未完了の報酬は発生しない。端末ライフサイクル・表示は接続後に実測する。

## 4. 分解・選定・日付の補助関数

```ts
// mobile/src/services/plans.ts
const goalCategories: readonly ['技術・キャリア', '英語・語学', '健康・運動', '学習・資格', '創作・副業', 'その他'];
type QuestTemplate = Pick<Quest, 'title' | 'detail' | 'skill' | 'minutes' | 'reward' | 'kind' | 'energy'>;
type Plan = {
  domains: readonly string[];
  longTerm: string; midTerm: string; shortTerm: string; monthly: string; weekly: string;
  quests: readonly QuestTemplate[];
};
resolveCategory(category: string): GoalCategory
getPlan(category: GoalCategory): Plan
buildBreakdown(title: string, category: GoalCategory, abilityNote: string): Breakdown
pickQuests(category: GoalCategory, dailyMinutes: number, shift: number, mode?: EnergyMode): QuestTemplate[]
nextAction(quests: readonly Quest[], mode?: EnergyMode): Quest | undefined

// mobile/src/services/date.ts
localDate(date?: Date): string
dateIndex(date: string): number
```

`resolveCategory` は完全一致または `その他`。`getPlan` は正本データの参照を返すので読み取り専用。`buildBreakdown` は10段階と5スキルを返す。`pickQuests` は既存の固定テンプレートを選ぶ。`nextAction` は `todo` / `active` を所要分の短さ、active、現モードとの一致、ID 昇順で選ぶ同期補助関数。目標状態・前提・日付も検査する画面用 API は §13 の `getFirstStep()`。候補なしは `undefined`。`localDate` は端末ローカル日付、`dateIndex` は `YYYYMMDD % 7`。

## 5. データ型とリポジトリ

型の定義元は `mobile/src/data/models.ts`。`*At` は epoch ミリ秒、金額は整数の架空資産。

```ts
type GoalCategory = typeof goalCategories[number];
type GoalStatus = 'active' | 'done' | 'archived';
type QuestKind = 'normal' | 'micro' | 'start2' | 'health' | 'rest';
type QuestEnergy = 'low' | 'normal' | 'high' | 'any';
type QuestStatus = 'todo' | 'active' | 'done' | 'skipped';
type Profile = { id: 1; name: string; abilityNote: string; dailyMinutes: number; createdAt: number };
type Goal = {
  id: number; title: string; category: GoalCategory; deadline: string; status: GoalStatus;
  breakdown: string; createdAt: number;
};
type Breakdown = {
  levels: { level: number; label: string; text: string }[];
  skills: { name: string; order: number; requires: string | null }[];
  abilityNote: string; generatedBy: string;
};
type Quest = {
  id: number; goalId: number | null; title: string; detail: string; skill: string;
  minutes: number; reward: number; kind: QuestKind; energy: QuestEnergy;
  completionType: 'instant' | 'duration' | 'distance'; targetKm: number | null;
  status: QuestStatus; questDate: string; createdAt: number; completedAt: number | null;
};
type WalletTransaction = {
  id: number; refKey: string; type: 'deposit' | 'purchase'; amount: number;
  label: string; category: string; createdAt: number;
};
type LedgerTotals = { balance: number; totalEarned: number; totalSpent: number };
type Purchase = { id: number; itemKey: string; name: string; price: number; createdAt: number };
type HealthSim = { id: 1; steps: number; runKm: number; sleepHours: number; simDate: string; updatedAt: number };
```

`Goal.breakdown` は `Breakdown` の JSON 文字列。新規生成では最初の `requires` は空文字で、型上は旧データの `null` も扱う。`health` は ID 1 の疑似データ行を読み書きする。

`createRepositories(db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>)` は次のオブジェクトを返す。`RunResult` は `SQLiteRunResult`（`changes`, `lastInsertRowId`）。リポジトリはアプリ入力検証や複数操作のトランザクションを行わず、SQL エラーは reject する。フロントエンドの書き込みには `LifeBankService` を使う。

| グループ | メソッドと戻り値 |
|---|---|
| `profile` | `get(): Promise<Profile \| null>`、`save(input: Pick<Profile, 'name' \| 'abilityNote' \| 'dailyMinutes'>): Promise<RunResult>`（ID 1 の upsert）。 |
| `goals` | `list(): Promise<Goal[]>`（ID 順）、`find(id: number): Promise<Goal \| null>`、`create(input: Omit<Goal, 'id' \| 'status'>): Promise<RunResult>`（既定 active）、`setStatus(id: number, status: GoalStatus): Promise<RunResult>`、`remove(id: number): Promise<RunResult>`（目標行のみ）。 |
| `quests` | `listForDate(date: string): Promise<Quest[]>`（ID 順）、`find(id: number): Promise<Quest \| null>`、`findTwoMinute(title: string): Promise<Quest \| null>`、`create(input: Omit<Quest, 'id' \| 'status' \| 'completedAt' \| 'targetKm' \| 'completionType'> & { targetKm?: number \| null }): Promise<RunResult>`（todo、`completionType` は種別・タイトル・詳細から導出）、`setStatus(id: number, status: QuestStatus, completedAt?: number \| null): Promise<RunResult>`、`removeForGoal(id: number): Promise<RunResult>`、`getProgress()`、`countCompletedBetween(start,end)`。 |
| `transactions` | `append(input: Omit<WalletTransaction, 'id' \| 'category'> & { category?: string }): Promise<boolean>`（カテゴリ既定 `''`、一意キー衝突は `false`）、`listRecent(): Promise<WalletTransaction[]>`（作成日時・ID とも降順、最大200件）、`getTotals(): Promise<LedgerTotals>`（全台帳、支出合計は正の値。SQLite が集計行を返さない場合 `Error`）、`incomeBetween(start: number, end: number): Promise<number>`（`[start,end)` の正の金額のみ）。 |
| `purchases` | `list(): Promise<Purchase[]>`（ID 順）のみ。新規作成は一時停止。既存行は保持する。 |
| `health` | `get(): Promise<HealthSim \| null>`（ID 1）、`save(values: Omit<HealthSim, 'id'>): Promise<RunResult>`（ID 1 に全項目を上書き）。日付・値の検証は呼び出し元で行う。SQLite の失敗時は reject。 |

## 6. Phase 1–2 フロントエンドとの接点

- `mobile/src/features/life-bank/service.native.ts` と `service.ts` はネイティブ・Web の初期化境界。`state.tsx` はサービス、状態型、入力エラー、即時達成の戻り値を使用し、アプリの復帰時にも `load()` を呼ぶ。
- `mobile/src/app/_layout.tsx` は `mobile/src/data/database-gate.native.tsx` / `database-gate.tsx` と Provider を起動する。`index.tsx` は `nextAction`、`more.tsx` はドメイン型・`goalCategories` を直接参照する。`quests.tsx`、`bank.tsx` は Provider の状態と操作を使用し、`mobile/src/features/life-bank/quest-row.tsx` は `Quest` 型を使う。

## 7. 旧サンプルと `plans.json` の照合

旧サンプルは観測例・報酬概要。テンプレートの文言、全項目、ローテーション順は転記された `samples/plans.json` を使用する。

1. `goals.json` の技術・キャリア分解。LEVEL 1 の `「…」` → `『…』`、LEVEL 5 の `慣れ毎日` → `慣れ、毎日`、LEVEL 6 の `終えミニ` → `終え、ミニ`、LEVEL 7 の `学習し週末` → `学習し、週末`、LEVEL 10 の `VS Codeを眺める` → `VS Codeを開いて昨日のコードを眺める`。先頭スキルの `requires: null` → `''`。LEVEL 2–4 と8–9の生成文、技術カテゴリの5スキルの順は一致。LEVEL 8–9 の正本マッピングの括弧は注記。旧例が持つ具体的な目標・プロフィールはサンプル投入用データ。
2. `quests.json` の技術・キャリア8件。旧配列の1始まりの番号で正本順は `1,4,2,8,7,5,6,3`。タイトルが変わったのは旧1（VS Codeを開く）、2（コードを1行書いて実行）、4（プログラミング問題）、6（技術英語の単語）、7（GitHubにコードを投稿）、8（30分間アプリ開発）の6件。旧2・3の `kind` は `normal` → `micro`。旧4の `skill` は `開発実践` → `プログラミング基礎`。旧8件の `minutes` と `reward` は対応先と一致し、旧テンプレートの省略項目 `detail`・`energy` が正本に揃う。`questInstanceExample` の旧タイトル・`detail=''`・`energy='any'` は保存行の例であり、同じ開始テンプレートの正本は完全なタイトル・詳細・`energy='low'` を持つ。
3. `reward-rules.json` の全6カテゴリ。タイトルは略称を含む（金額表の `模試60分` → `模擬試験を1回分解く` など）。同じタスクで対応させると次の順になる。`null` は旧資料で未記載だった分数で、右列は旧配列順での正本値。

   | カテゴリ | 正本順（旧行番号） | 旧 `null` の分数を補完 |
   |---|---|---|
   | 技術・キャリア | 1,4,2,8,7,5,6,3 | なし |
   | 英語・語学 | 1,2,3,4,5,6 | 1→2分、2→10分 |
   | 健康・運動 | 1,4,2,3,6,5 | 1→2分、5→5分、6→5分 |
   | 学習・資格 | 1,2,5,3,6,4,7 | 1→2分、2→5分、3→10分、4→10分、5→15分 |
   | 創作・副業 | 1,3,6,4,2,5 | 1→2分、2→5分、4→15分、5→10分 |
   | その他 | 1,2,5,6,3,4 | 1→2分、4→5分 |

   旧資料記載済みの分数と固定額は一致（39件、模試60分/¥3,000を含む）。旧金額表にない `detail`、`skill`、`kind`、`energy` と、技術・キャリア以外の LEVEL 3〜7・スキル分野は正本を参照する。
4. `quests.json` の休息行は PLANS の39件とは別。旧1件目は全角コロン直後に空白があり、正本は空白なし。旧2件目は `kind` が省略され、正本は `micro`。旧両行で省略された `detail`・`energy` も正本にある。旧ヘルス例の `1km走る` は保存行の例で、正本の別経路メモは `ランニング {km}km（ヘルス疑似連携）`。ヘルス疑似作成は後続フェーズ。
5. `plans.json` の `nonPlansTemplates.start2.rule` は元タイトルとの対応を要約する。実際の派生タイトルと再利用キーは ANALYSIS 第8節と旧報酬ルールにもある `2分スタート:{元タイトル}` を使う。カスタムクエストの入力量・報酬範囲は同じ。ヘルス入力例と台帳サンプルは別のデータを示しており、カテゴリのテンプレートとは照合しない。

### 旧金額表と正本で異なるタイトル（正本順）

| カテゴリ | `reward-rules.json` | `plans.json` |
|---|---|---|
| 技術・キャリア | VS Codeを眺める | VS Codeを開いて昨日のコードを眺める |
| 技術・キャリア | 問題を1問解く | プログラミング問題を1問解く |
| 技術・キャリア | コードを1行書く | コードを1行書いて実行する |
| 技術・キャリア | 30分開発する | 30分間アプリ開発を行う |
| 技術・キャリア | GitHubに投稿する | GitHubにコードを投稿する |
| 技術・キャリア | 技術英語を10語覚える | 技術英語の単語を10個覚える |
| 英語・語学 | アプリを開く | 英単語アプリを開く |
| 英語・語学 | 単語を10個覚える | 英単語を10個覚える |
| 英語・語学 | 音声を5分聞く | 英語の音声を5分聞く |
| 英語・語学 | 音読10分 | 音読を10分行う |
| 英語・語学 | 記事15分 | 英語の記事を1本読む |
| 英語・語学 | 模試30分 | 模擬問題を1セット解く |
| 健康・運動 | 靴を履く | 運動靴を履いて外に出る |
| 健康・運動 | ウォーク10分 | 10分ウォーキングする |
| 健康・運動 | ストレッチ5分 | ストレッチを5分行う |
| 健康・運動 | スクワット3分 | スクワットを10回行う |
| 健康・運動 | ラン0.5km | ランニング 0.5km |
| 健康・運動 | 睡眠準備 | 就寝時刻を記録して早く寝る準備をする |
| 学習・資格 | 机を片付ける | 机を片付けて学習環境を整える |
| 学習・資格 | 問題5問 | 問題を5問解く |
| 学習・資格 | 単語 | 単語・用語を10個覚える |
| 学習・資格 | 30分勉強 | 30分間勉強する |
| 学習・資格 | 復習 | 昨日の間違いを復習する |
| 学習・資格 | 模試60分 | 模擬試験を1回分解く |
| 創作・副業 | ネタをメモする | ネタを1つメモする |
| 創作・副業 | ツール10分 | 制作ツールを10分触る |
| 創作・副業 | 30分制作 | 30分間制作に集中する |
| 創作・副業 | 下書き | 下書きを1つ進める |
| 創作・副業 | 反応データを見る | 過去の反応データを眺めて学びを1行書く |
| 創作・副業 | 公開する | 作品を1つ公開する |
| その他 | 開く | 目標に関する道具・資料を開く |
| その他 | 5分 | 5分だけ取り組む |
| その他 | 15分 | 15分間取り組む |
| その他 | 30分 | 30分間取り組む |
| その他 | 学びを1行書く | 今日の学びを1行書く |
| その他 | 次の一歩を決める | 次の小さな一歩を決める |

## 8. Phase 4 のアプリ向けサービス

すべて既存の `LifeBankService` インスタンスから呼ぶ。読み取りはクエスト生成を実行せず、`load()` の既存の応答形はそのまま。SQLite の失敗は従来どおり reject する。

### 8.1 口座集計・履歴

```ts
// 型は mobile/src/services/bank.ts
type BankSummary = LedgerTotals & {
  income: { today: number; week: number; month: number; year: number };
  incomeSeries: Record<'day' | 'week' | 'month' | 'year', { label: string; amount: number }[]>;
  bestDayIncome: number;
  depositCount: number;
  assetSeries: { date: string; balance: number }[];
  earningsByCategory: { category: string; earned: number; depositCount: number }[];
  earningsByGoal: { goalId: number; title: string; category: GoalCategory; earned: number }[];
};

getBankSummary(): Promise<BankSummary>
getTransactionHistory(): Promise<WalletTransaction[]>
```

- `balance` は全台帳の `SUM(amount)`、`totalEarned` は正の金額の合計、`totalSpent` は負の金額の絶対値合計。`depositCount` は正の取引の件数。`bestDayIncome` は全日付から正の金額の日別合計の最大値。台帳が空ならすべて0。
- `income` は正の取引のみ。ローカル時刻の暦日・日曜開始の暦週・暦月・暦年で集計する。週は日曜0時を含み、次の日曜0時を含まない。月・年も同じ半開区間。日曜開始は引き継ぎ資料の区切りを採用しており、Web デモの全ソースによる再照合は未実施。
- `incomeSeries` は入金グラフ用。端末のローカル時刻で、今日は時間別、今週（日曜始まり）と今月は日別、今年は月別。現在の区間まで順に返し、入金のない区間は0。取引履歴の取得上限・検索条件は集計に影響しない。出金と現在より後の記録は含めない。サンプル表示はメモリー内の台帳を `getSampleIncomeSeries(transactions: WalletTransaction[], now: Date): IncomeSeries` へ渡して同じ区切りで表示する。
- `assetSeries` は今日を含む14件を日付昇順で返す。初日の前までの取引を繰り越し、各日の終了時点までの入出金を含める。取引のない日も前日の値を持つ。時刻を変更して翌日以降の取引が存在する場合も、全台帳の残高には含み、今日までの系列には含めない。
- `earningsByCategory` は分野別の正の台帳取引合計。獲得額の降順、同額は SQLite の `category` 昇順。分野を持たない取引は `category: ''` のまま返す。`earningsByGoal` は現存する全目標を ID 順で返し、獲得額は全日付の done クエストの報酬合計。目標削除後も台帳と分野別集計は保持される。
- `getTransactionHistory()` は `createdAt` の降順、同時刻は ID の降順、最大200件。上限は口座集計に影響しない。

### 8.2 スキル状態と保存済み分解

```ts
// 型は mobile/src/services/skills.ts
type SkillStatus = 'mastered' | 'in-progress' | 'next' | 'locked';
type SkillProgress = Breakdown['skills'][number] & { status: SkillStatus; total: number; done: number };
type GoalSkills = { goalId: number; breakdown: Breakdown | null; skills: SkillProgress[] };

getGoalSkills(goalId: number): Promise<GoalSkills | null>
```

存在しない目標には `null` を返す。目標は存在するが分解が空・破損・型不明の場合は `{goalId, breakdown: null, skills: []}` を返す。通常は保存済み `Breakdown` と `order` 昇順の `skills` を返す。該当目標・同じ `skill` 名の全日付・全状態のクエストを `total`、`done` 状態のみを `done` に数える。

状態は次の順で判定する。

1. `total > 0 && done >= total` → `mastered`
2. `done > 0` → `in-progress`
3. 先頭スキル、または直前スキルが `mastered` → `next`
4. その他 → `locked`

`requires` は保存された参照情報。スキル状態は生成や達成を制限しない。

### 8.3 ストア — Temporarily removed from active MVP scope

```ts
// mobile/src/constants/store-items.ts
// storeItems は読み取り専用の8要素。StoreItem は各要素の型の共用体。
type StoreItem = (typeof storeItems)[number];
type StoreItemKey = StoreItem['itemKey'];

// mobile/src/services/life-bank.ts
type StoreSnapshot = {
  balance: number;
  catalog: readonly StoreItem[];
  ownedCounts: Partial<Record<string, number>>;
  purchases: Purchase[];
};

getStore(): Promise<StoreSnapshot>
buyItem(itemKey: string): Promise<Purchase>
```

| `itemKey` | `name` | `price` |
|---|---|---:|
| `plant-set` | 観葉植物セット | 800 |
| `business-suit` | アバター：ビジネススーツ | 1500 |
| `gold-theme` | ゴールドテーマ | 2000 |
| `dream-office` | 理想の仕事部屋 | 3000 |
| `ergonomic-chair` | エルゴノミクスチェア | 5000 |
| `compact-car` | コンパクトカー | 30000 |
| `virtual-land` | 仮想世界の土地 | 50000 |
| `luxury-home` | 高級住宅（仮想） | 100000 |

- `getStore()` は台帳残高、表順のカタログ、商品キーごとの所有数、購入行の一覧（ID 昇順）を同じトランザクションで読む。未購入キーは `ownedCounts[itemKey] ?? 0`。過去の購入行がカタログ外のキーを持つ場合も所有情報として返す。
- `buyItem(itemKey)` は互換 export として残るが常に `StoreUnavailableError extends LifeBankInputError`（`code='store-disabled'`、`message='ストアは現在利用できません。'`）で reject し、DB 書き込みは行わない。`StoreBalanceError` 型は過去の呼び出し元との互換性のため残るが、現在の `buyItem` からは発生しない。
- 既存 `purchases` 表と過去の支出取引は保持し、`getStore()` から読み取れる。残高は過去の支出を含む全台帳の合計。`purchases.create` リポジトリ操作は撤去。通常の `resetDemo()` だけが対象利用者の購入履歴を消す。画面の Store 入口は B が撤去する。
- 商品名・価格は ANALYSIS 第11節に従う。`plant-set` は旧台帳サンプルのキー、他のキーは未収録のため RN の接続契約として定義した。

### 8.4 Phase 4 の内部インターフェース

`getBankSummary(repo: ReturnType<typeof createRepositories>, now: Date): Promise<BankSummary>` と `getGoalSkills(repo: ReturnType<typeof createRepositories>, goalId: number): Promise<GoalSkills | null>` は、アプリ向けメソッドが既存トランザクション内で使う集計関数。フロントエンドは §8.1–8.3 のメソッドを使用する。

| リポジトリ | 追加メソッド |
|---|---|
| `transactions` | `getDailyTotals(): Promise<{date: string; income: number; net: number}[]>`（ローカル日付昇順、正の額合計と入出金の正味）、`getCategoryEarnings(): Promise<{category: string; earned: number; depositCount: number}[]>`（正の取引のみ、獲得額降順・カテゴリ昇順）。 |
| `quests` | `getSkillProgress(goalId: number): Promise<{skill: string; total: number; done: number}[]>`（当該目標の全日付、スキル名でグループ化、並び順未指定）。 |

既存の接続点は §6 を参照。口座分析・スキル画面の接続と Store 画面の撤去はフロントエンド担当範囲。

## 9. 総資産ランキング — 廃止移行中

- `loadAssetLeaderboard(signal?: AbortSignal): Promise<AssetRank[] | null>` と `publishAssetTotal(totalAssets: number): Promise<void>` は互換 export として残し、Supabase 呼び出し前に必ず `LeaderboardUnavailableError.code='ranking-retired'` で reject。新規閲覧・公開は停止。
- `withdrawAssetTotal(): Promise<void>` は過去に本人が掲載した行の取り消し用として維持し、Supabase の `withdraw_asset_total` RPC を呼ぶ。認証・通信・RPC エラーは reject。実環境では未確認。
- `supabase/migrations/20261203023702_asset_leaderboard.sql` は適用済みの可能性がある歴史的 migration。書き換え・自動削除はしない。既存 RLS は本人管理の政策だが、接続先への適用状況は未確認。画面 `app/stocks.tsx` とメニューの撤去は B。後日の表・RPC 撤去はデータ保持と利用者告知を検討した別 migration レビューで行う。

## 10. Phase 5 の疑似ヘルス連携

既存の `LifeBankService` インスタンスを使う。サービスの引数には数値を渡す。

```ts
// mobile/src/services/life-bank.ts
type HealthSimInput = { steps: number; runKm: number; sleepHours: number };
type HealthSimResult = {
  health: HealthSimInput;
  deposits: (Deposit & { questId: number })[];
};

getHealthSim(): Promise<HealthSimInput>
createHealthQuest(targetKm: number): Promise<number>
simulateHealth(input: HealthSimInput): Promise<HealthSimResult>
```

- `getHealthSim()` と `load().health` は、保存行の `simDate` が端末の当日と一致すれば3項目を返す。未保存または日付が異なる場合は `{ steps: 0, runKm: 0, sleepHours: 0 }`。`getHealthSim()` は読み取り専用で、クエスト生成も行わない。
- `createHealthQuest` は当日の `todo` クエストを作成し、その ID を返す。`targetKm` は有限の数値で 0.1〜50 km。報酬は `Math.round(targetKm * 500)`、所要分は `Math.max(5, Math.round(targetKm * 10))`。`kind='health'`、`goalId=null`、`energy='any'`、タイトルは `{targetKm}km走る`、`detail` と `skill` は空文字。作成した行は次の疑似データ更新で判定対象になる。
- `simulateHealth` は `steps` を 0〜200,000 の整数、`runKm` を 0〜200 km、`sleepHours` を 0〜24 時間の有限の数値として受け取る。ID 1 の保存行を当日の日付とともに上書きする。当日の `kind='health'`、`status !== 'done'`（`skipped` を含む）、`targetKm !== null` を満たす行のうち、`runKm >= targetKm` の行を達成する。歩数と睡眠は表示用。保存・達成・台帳入金は同一トランザクション。
- `health` は保存した値。`deposits` は新規入金分の `{ questId, amount, title }` をクエスト ID の昇順で返し、入金がなければ空配列。入金参照キーは `quest:{id}:complete`。既存キーのクエストは `done` へ更新でき、新規入金の一覧には加えない。更新後のクエスト一覧・残高は `load()` で取得できる。
- 距離型 `completionType='distance'` は `completeQuest` の直接達成とタイマー達成の対象外。`simulateHealth` の距離判定だけで入金し、同じ参照キーを使う。
- 数値の範囲外、数値以外、非有限値、整数でない歩数では `LifeBankInputError` を reject する。違反項目の日本語メッセージを `message` に持つ。SQLite の失敗時はロールバックし、元のエラーを reject する。
- 入力画面には「実際のヘルスアプリとは連携していません。手入力の疑似データです」と表示する。自動達成の入金演出には `deposits` を使う。

内部の `reachedHealthQuests(quests: readonly Quest[], runKm: number): Quest[]`（`mobile/src/services/health.ts`）は呼び出し元が渡す当日分の行を距離条件で絞り、入力順を維持する同期関数。型と検証済み距離を前提とし、入出力処理や入力エラー契約は持たない。手入力と SQLite 読み書きはこの判定関数の外で扱う。

内部の `readHealthSim(repo: ReturnType<typeof createRepositories>, date: string): Promise<HealthSimInput>` は `getHealthSim()` と `load()` の共通読み取り処理。呼び出し時点の端末ローカル日付を受け取り、SQLite の読み取り失敗時は reject する。

## 11. 認証の開始・復元・切替

型と公開関数は `mobile/src/services/auth.ts`、純粋な状態制御は `auth-session.ts`、Supabase 設定は `mobile/src/lib/supabase.ts`。

```ts
type AuthState =
  | { status: 'loading' | 'guest' | 'error'; user: null; error?: string }
  | { status: 'authenticated'; user: User; error?: never };

getAuthState(): AuthState
restoreAuthState(): Promise<AuthState>
refreshAuthState(): Promise<AuthState>
subscribeAuthState(listener: (state: AuthState) => void): () => void
signInWithGoogle(): Promise<User | null>
signOut(): Promise<void>
isSupabaseConfigured(): boolean
getSupabase(): SupabaseClient
```

| 呼び出し | 契約、エラー、更新 |
|---|---|
| `getAuthState()` | 現在のスナップショットを同期返却。起動直後は `loading`。トークンを返さない。 |
| `restoreAuthState()` | Supabase 設定なしなら `guest`。設定ありなら SecureStore のセッションを取得し、`getUser()` で検証。成功は `authenticated`、セッションなしは `guest`、検証・通信・保存失敗は `error` と一般化した日本語 `error`。重複実行は同じ進行中 Promise を共有し、古い結果は新しいアカウント状態を上書きしない。 |
| `refreshAuthState()` | Supabase `refreshSession()` を呼ぶ。成功は新しい user/guest、失敗は `error`。設定なしは guest。画面は `error` 時もゲストデータを利用できるが、認証利用者データを見せない。 |
| `subscribeAuthState(listener)` | 登録時に現在状態を1回通知。以後サインイン・サインアウト・トークン更新・利用者更新を通知。返した関数を画面アンマウントで必ず呼ぶ。コントローラの Supabase 購読は1本。 |
| `signInWithGoogle()` | 既存 `dabblepeace-lifebank://auth-test` と S256 PKCE を維持。成功時 User を返し認証状態を通知。ブラウザ取消は `null`、状態変更なし。OAuth、リダイレクト、交換の失敗は reject。認証コードやトークンをログに書かない。既存画面では Development Build 必要。 |
| `signOut()` | Supabase の local sign-out。成功時 guest を通知し、認証用セッションを外す。失敗は reject し、ローカル DB は削除しない。設定なしは guest。 |
| `isSupabaseConfigured()` / `getSupabase()` | 前者は公開 URL と publishable key の有無を返す。後者は設定がなければ `Error('Supabaseの接続情報がありません')`。ネイティブでは既存依存 `expo-secure-store` を保存先にして `persistSession=true`、`autoRefreshToken=true`、`flowType='pkce'`。AppState の前景で更新開始、背景で停止。Web はセッション保存なし。 |

端末の SecureStore は保存長に上限があり得る。保存失敗時に非暗号化ストレージへフォールバックしない。実 Google OAuth、保存済みセッションの実機再起動、期限切れ・通信切断、RLS は未検証。テスト `auth-session.test.cjs` はモックによる復元・失効・購読解除・古い応答を検証。ゲストのローカル機能は Expo Go 対応、現行 Google ログイン画面は Development Build 専用。

```ts
const unsubscribe = subscribeAuthState((auth) => {
  // status が authenticated なら auth.user.id が利用者の安定 ID。
  // guest/error なら guest データ領域を表示する。
});
await restoreAuthState();
// 画面破棄時: unsubscribe();
```

## 12. 利用者別の端末内データ領域

```ts
// mobile/src/data/scope.ts
type DataScope = { kind: 'guest' } | { kind: 'user'; userId: string };
guestScope: DataScope
userScope(userId: string): Extract<DataScope, {kind:'user'}>
scopeKey(scope: DataScope): string
databaseName(scope: DataScope): string

// mobile/src/features/life-bank/service.native.ts
openLifeBank(scope?: DataScope): Promise<LifeBankService>
// Web 側 service.ts は同じ引数を受け Promise<null>。

// mobile/src/services/life-bank.ts
dispose(): void
```

`userScope` は UUID 形式だけを受け、メールや表示名、パス断片では `Error('Invalid authenticated user identifier')`。`scopeKey` は `guest` または `user:{uuid}`。`databaseName` はゲストなら旧 `life-bank.db`、認証者なら `life-bank-user-{uuid}.db`。各ファイルは同じ6表と v2 schema を持つ。ゲストの旧データを自動でアカウントへ譲渡・複製・削除しない。`getLifeBankDatabase(scope)` と `openLifeBank(scope)` の省略はゲスト。画面が利用者 ID を直接入力する用途では使わず、`AuthState.user.id` から導出する。

`LifeBankProvider` は認証状態購読で領域変更を検知し、旧サービスを `dispose()`、表示 state・toast・busy を消してから新領域を `load()`。旧非同期結果を generation で破棄する。`dispose()` 後の新操作は `LifeBankScopeError.code='scope-inactive'`、既に進行中の DB 操作は旧ファイルで完了し得るが新ファイルへ書かない。DB 接続失敗は reject し、再試行可能。ログアウトはアカウント DB を消さず guest に戻す。`scope.test.cjs` は一時 DB による guest/A/B、再開、旧 DB 保持、無効 ID を確認。端末 UI の切替は未検証。

```ts
const auth = await restoreAuthState();
const scope = auth.status === 'authenticated' ? userScope(auth.user.id) : guestScope;
const api = await openLifeBank(scope);
const state = await api.load();
// 切替時: api.dispose(); その後に新スコープの openLifeBank(scope)
```

## 13. 時間型ミッションと「はじめの一歩」

`Quest.completionType` は内部 `Quest`・`quests` 表・既存 `quest:{id}:complete` を維持したまま追加した完了方式。`mobile/src/data/completion.ts` の `deriveCompletionType(kind,title,detail)` は `health`→`distance`、`start2`→`duration`、タイトルに数字＋「分・時間・minute・hour」等、または正本詳細のタイマー説明がある行→`duration`、それ以外→`instant`。`minutes` だけはイベントの見積時間なので時間型の根拠にしない。v1 既存行は移行時に再分類する。`micro` でも「5分聞く」のような明示時間は時間型。「VS Codeを開く」「作品を1つ公開する」は即時型。

`completeQuest` は時間型に `MissionCompletionError.code='timer-required'`、距離型に `distance-required` を返す。時間型を完了する唯一のサービス経路は `startFocusTimer(id)` → `getFocusTimer()` / `pauseFocusTimer(id)` / `resumeFocusTimer(id)` → `canComplete=true` の後に `completeFocusTimer(id)`。開始・停止・再開・読取では報酬なし。`discardFocusTimer(id)` は一致する試行を破棄して `true`、一致しなければ `false`。取消後の古い ID では完了不可。同じミッションを再試行すると0秒から始まる。画面は破棄前に「ミッションを中止しますか？」の確認を出し、続行を安全な既定にする。ダイアログを閉じるだけでは `discardFocusTimer` を呼ばない。取消後は `getFocusTimer()` と `load()` で更新する。

2分の行経路は `startTwoMinute(parentId)` の派生 ID でタイマーを開始し、120秒の有効経過後 `completeFocusTimer(id)`。タイマー内経路は親のタイマー ID で120秒後 `completeFocusTimer(id,'two-minute')`。どちらも派生 `start2` に¥30だけ入金し、元行は未完了。2分未満は `FocusTimerError.code='timer-ineligible'`。他のエラーは `timer-open`、`quest-ineligible`、`timer-clock-unavailable`。端末時計を進めても本番単調時計の有効経過は短縮されない。明示停止中は加算されず、背景中は単調時計が進んだ分だけ加算される。サービス再生成・プロセス終了後は v5 の保存地点から一時停止で復元する（§17）。確認できない経過時間を追加しない。テスト `timer-mandatory.test.cjs` は境界、取消、重複、別領域、v1 移行を注入時計で確認。

```ts
type FirstStep =
  | { kind: 'empty'; action: 'create-goal' | 'add-missions'; reason: string }
  | { kind: 'mission'; mission: {
      id: number; title: string; goal: Pick<Goal,'id'|'title'> | null;
      category: GoalCategory; minutes: number; reward: number;
      completionType: Quest['completionType'];
    }; action: 'open-mission' | 'start-timer' | 'resume-timer' | 'update-health';
    canStartImmediately: boolean; reason: string };

getFirstStep(): Promise<FirstStep>
```

`getFirstStep` は当日生成が必要なら `load()` と同じ規則で作成してから、今日の未完了・未スキップ行、active 目標、ロックされていないスキル、正当な完了方式を調べる。進行中のタイマーがある場合はそれを優先し `resume-timer`、`canStartImmediately=false`。他は所要分、active 状態、エネルギーモード一致、ID 昇順で安定選定。報酬額だけで順位を上げない。目標も対象行もなければ `empty` と次の操作。目標未設定なら `create-goal`、active 目標があれば `add-missions`。SQLite 失敗は reject。`first-step.test.cjs` が除外・安定順・取消/日付/健康方式を検証。

```ts
const step = await api.getFirstStep();
if (step.kind === 'mission' && step.action === 'start-timer') {
  const snapshot = await api.startFocusTimer(step.mission.id);
  // snapshot.id を保持し、完了まで completeFocusTimer を呼ばない。
}
```

## 14. Phase 6 の保存サンプルと領域別リセット

```ts
// mobile/src/services/life-bank.ts の LifeBankService
seedDemo(): Promise<{ created: boolean }>
resetDemo(): Promise<void>
```

`seedDemo` は現在の領域で目標が1件でもあれば完全な無操作で `{created:false}`。0件なら `samples/goals.json` の表示名・能力メモ・45分を未設定プロフィールにのみ保存し、同ファイルの目標を作る。既存プロフィールがあれば上書きせず、その能力メモと利用可能時間を使う。分解文・初回ミッションは最新正本 `plans.json` と同じ `buildBreakdown` / `pickQuests`、当日シフト・通常モードで生成。プロフィール・目標・行は1排他トランザクションで、二重呼びと途中失敗は重複・部分保存なし。金銭台帳は作らない。成功時は `{created:true}` を返し、画面は `load()` で再取得する。入力引数なし。SQLite 失敗は元のエラーで reject。

`resetDemo` は現在のサービスが開いた **1領域だけ** の `profile`、`goals`、`quests`、`transactions`、`purchases`、`health_sim` と v5 のランク・計測5表、当該 AUTOINCREMENT 採番履歴を1排他トランザクションで削除する。成功後にメモリタイマーを破棄し、エネルギーモードを `normal` に戻す。失敗はロールバックし、タイマーも維持。認証セッションと他領域の DB は変更しない。引数なし・戻り値なし。画面側は必ず2段階確認の最終確認後だけ呼び、取消時は呼ばない。完了後 `load()` すると目標・ミッション・履歴・所有が空、残高と疑似健康が0。テスト `phase6.test.cjs` は T-27/T-28 の正本内容、同時実行、ロールバック、再開、領域分離を検証。

```ts
const result = await api.seedDemo();
if (result.created) await api.load(); // 成功した領域の表示を更新する。
// 2段階確認が両方確定した後だけ:
await api.resetDemo();
const empty = await api.load();
```

## 15. 画面との接続順と互換性

1. 起動時 `restoreAuthState()` の結果が `loading` 以外になるまで認証利用者の旧 state を表示しない。`LifeBankProvider` はその処理を実装済み。`auth-test.tsx` は一時 `useState` を `subscribeAuthState` に置換する必要がある。Google ログイン取消 `null` は現在の表示を保つ。
2. ログイン、ログアウト、A→B 切替では Provider が領域を変更する。個別画面で保持した目標・残高・購入・トースト・タイマー表示の state も利用者変更時に破棄する。`read` / `run` は旧世代結果を画面へ戻さない。成功 callback は再読込前に呼ばれるため、再読込失敗と DB 操作成功を区別する。
3. ミッション行は `quest.completionType` で分岐。`duration`→サービスタイマー、`distance`→疑似健康入力、`instant`→既存の直接達成。タイマー内2分完了も120秒のサービス判定が必須。独立 `focus-timer.tsx` のローカル時計を入金判定に使わない。取消は確認後に `discardFocusTimer(id)`。
4. ホームは `getFirstStep()` の結果を「はじめの一歩」に表示し、「今すぐ始める」を `action` に合わせて接続。推薦だけでは自動入金しない。状態変更・日付復帰・領域切替の後に再取得する。空結果は `create-goal` / `add-missions` の導線を使う。
5. Store タブ・入口・購入ボタンと旧ランキング画面・入口は B が撤去する。互換 export は残るが新規購入・ランキング公開は拒否。過去の支出は口座明細と残高に残る。旧ランキングの本人取り消しが必要なら `withdrawAssetTotal()` を利用者に明示した導線で扱う。
6. `getBankSummary()`、`getGoalSkills()`、`getHealthSim()`、`simulateHealth()`、`setEnergyMode()` と入金 `Deposit` は既存 §2・§8・§10 の契約を使用。疑似健康の複数 `deposits` を欠落させない。ゲストのこれら SQLite 機能は Expo Go 対応。Google OAuth は現行 Development Build、実機接続は未検証。

内部 TypeScript 名 `Quest`、表 `quests`、経路 `/quests`、公開関数 `createQuest` / `completeQuest`、参照キー `quest:{id}:complete` は互換性のため維持する。利用者向け表記は B が「ミッション」に置換する。内部リポジトリ `clearAll()` は `resetDemo` の排他トランザクション内専用、`createAuthController(getClient)` は `auth.ts` の状態制御と Node モックテスト用で画面から呼ばない。

## 16. MacローカルAIの目標起点デモ経路（2026-12-08 更新）

有料APIを使わず、`mobile/scripts/local-ai-server.cjs`（`npm run local-ai`）が同じMacのOllama `127.0.0.1:11434` にだけ問い合わせる。Expo Goからは同一LANのMacの `Phone URL` と起動時に表示される `Connection code` を使う。新規目標画面では分野選択を表示せず、入力した目標からAIが段階・スキル・ミッションを独自に構成する。既存のカテゴリ別 `createGoal` は既存データと内部互換のため維持するが、新規目標画面からは呼ばない。ネットワークが必要なのは案の生成時だけで、保存後の日次ミッション生成は端末内で実行する。

```ts
type AiPlanRequest = { title: string; abilityNote: string; dailyMinutes: number; deadline: string };
type AiQuestRole = 'start' | 'small' | 'action' | 'focus' | 'review' | 'plan';
type AiPlanDraft = {
  successCriterion: string; reviewAction: string;
  stages: string[]; skills: string[];
  quests: { role: AiQuestRole; title: string; detail: string; skill: string }[];
};
requestLocalAiPlan(endpoint: string, token: string, input: AiPlanRequest): Promise<AiPlanDraft>;
validateAiPlan(value: unknown): AiPlanDraft;
api.createGoalFromAiPlan(input: Pick<GoalInput, 'title' | 'deadline'>, proposal: AiPlanDraft): Promise<number>;
pickGoalQuests(goal: Pick<Goal, 'category' | 'breakdown'>, dailyMinutes: number, shift: number,
  mode?: EnergyMode): PlannedQuest[];
```

`requestLocalAiPlan` は `POST {endpoint}/plan` を120秒で中断する。ローカルIP/`.local` のHTTP(S)ルートURLと接続コードが必須。`LocalAiError` はURL不正・コード欠落・接続/時間切れ・HTTPエラー・JSON項目数/文字数違反を示し、画面はメッセージを表示して再生成へ誘導する。`stages` は長期・中期・短期・月間・週間の5文（各1〜160文字）、`skills` は3〜6件の重複しない名前（各1〜40文字）。`quests` は4〜8件で、各title 1〜80文字・detail 1〜200文字、skillはskillsのどれかに一致。最初のroleはmicro型（start/small/review）。focus型のtitleには「30分間」が必須で、他型に「○分間」は使えない。ミッション名の重複は拒否。アプリはAI案を保存前に表示・編集し、明示承認後だけ `createGoalFromAiPlan` を呼ぶ。案は承認前にはDBに保存されず、アプリ再起動で消える。

`successCriterion` は利用者が達成を判断するための数値・成果物・状態、`reviewAction` は週次で何を確認し未達時にどう調整するかの提案で、各1〜160文字。AI案には `review` role のミッションが最低1件必要。各ミッションのタイトル・説明を既存の `deriveCompletionType` で判定し、role固定の完了方式と矛盾すれば拒否する。画面で両文を編集でき、保存後は `Breakdown.successCriterion?` / `Breakdown.reviewAction?` として表示する。旧目標では両項目が存在しない。[STUDY HACKER の目標設定記事](https://studyhacker.net/how-to-set-a-goal) を参考に、本人は目標と任意の期限を決め、AIは到達の証拠・逆算した段階・最初の小さな一歩・週次の見直しを提案する。動機や価値判断をAIが創作しない。期限なしの場合は日付を創作せず、期限ありの場合も達成保証はしない。

Mac側のOllamaがJSON形式を崩した場合は、同じ入力で温度0の再生成を1回だけ行う。120秒のアプリ側制限内に収まらなければ `LocalAiError` を表示する。ローカルモデルの意味的な正確さや段階順序は機械判定できないため、利用者が承認前に確認する。

`createGoalFromAiPlan` は `createGoal` と同じタイトル・期限検証を行い、案を再検証する。無効なら `LifeBankInputError`、DB失敗は元エラーでreject。承認済みの5文は `breakdown.levels[2..6]`、技能は `breakdown.skills`（前提なし）、ミッションは `breakdown.questTemplates` に保存し、`generatedBy='MacのローカルAI'`。DB必須列の `category` は互換値 `その他` とするが、AIへの入力にも計画・ミッションの選定にも使わない。目標一覧では `AI計画` と表示する。報酬・分数・kind・energy・完了方式は `mobile/src/constants/ai-quest-slots.json` の固定表からのみ決まり、AIが選ぶのはroleと文面・対応スキル・件数・順序。focus roleは30分タイマー必須。最初の当日バッチを同一トランザクションで作成し、翌日以降は保存済みテンプレートと既存の予算・ローテーション規則を使う。休息モードは従来の休息テンプレートを使う。旧AI目標の `questCopy` 形式も引き続き読み取る。ログアウト/利用者切替時に旧利用者の案を承認しない。

実機のHTTP接続はiOS/Androidとネットワーク設定に依存するため端末確認が必要。接続コードはローカルデモ用であり、公開サーバーの認証方式ではない。

## 17. バーチャル会員ランクと計測（SQLite v5）

`load()` の `membership: MembershipSnapshot` は、現在ランク、架空会員番号の末尾4文字、次ランクと必要件数・分数、累計達成数・計測時間（ms）、当月獲得報酬・維持額・不足額・期限（YYYY-MM-DD）、維持状態、再取得条件、未通知の最新ランク変更を返す。ランクと会員証に決済機能はない。しきい値は `mobile/src/constants/membership.ts` に集約し、適用したルールの版を月次評価と変更履歴に保存する。

- 成功したミッション報酬の一意な台帳行と `mission_activity` を同じ排他トランザクションで記録する。重複、手動入金、出金、無効化した記録を除外する。現行 v5 に取消・返金操作はないが、将来の無効化は `voided` で除外できる。移行後に目標を削除しても、確定済み報酬の記録は維持する。
- v1〜v3 の履歴は、完了済みミッションと台帳の参照キー・報酬額・記録時刻が一致する行を引き継ぐ。削除済み等で照合できない古い行はランクに算入せず、残高と明細には残す。既存計測時間の補完はしない。ランク導入時は CLASSIC から開始し、導入前の月を遡って降格しない。
- JST の各月をアプリの読込・復帰・完了イベント時に評価し、`membership_months` の月キーで重複を防ぐ。昇格月は猶予とし、最初の義務は翌月から発生する。評価前に何か月空いても古い月から処理する。降格後は次ランクの累計条件に加え、その月の新しい完了と、その報酬による次ランクの維持額が必要になる。
- `claimMembershipChange(id: number): Promise<boolean>` は通知を一度だけ取得する。同一IDの再取得は `false`。まとめて月次評価した場合は最新の通知を表示し、古い通知は履歴に残す。
- `getFocusTimer(): Promise<FocusTimerSnapshot | null>` はアクティブなミッション本体を `mission: Quest` として返す。永続化用の `mission_timer` は利用者のDBにつき1行。プロセス内では従来の単調時計を使用し、読取時は約5秒間隔で経過を記録する。`checkpointFocusTimer(): Promise<void>` はバックグラウンド移行に使用する即時保存。プロセス終了からの復帰では有効な保存地点の時間を一時停止で復元し、完了済みの計測は達成待ちで復元する。プロセス不在時間は加算しない。既存の2分派生経路は120秒だけを記録する。
- SQLite失敗は reject。明示的なリセットは選択中の利用者のランク・履歴・計測のみを従来の6表とともに初期化する。認証・他領域・クラウド同期設定はそのまま。

## 18. AI目標コーチ（SQLite v7）

```ts
// mobile/src/services/life-bank.ts
getCoachDraft(): Promise<CoachDraft | null>;
saveCoachDraft(draft: CoachDraft | null): Promise<void>;
getCoachGoal(id: number): Promise<{
  plan: CoachPlan;
  quests: Quest[];
  timerQuestId: number | null;
} | null>;
createCoachGoal(title: string, plan: CoachPlan): Promise<number>;
saveCoachGoal(id: number, expectedRevision: number, plan: CoachPlan): Promise<CoachPlan>;

// mobile/src/services/coach.ts
type CoachDraft = {
  context: CoachContext;
  periodChosen: boolean;
  messages: { role: 'ai' | 'user'; text: string }[];
  question?: CoachQuestion;
  plan?: CoachPlan;
};
type CoachContext = {
  title: string; start: string; deadline: string; dailyMinutes: number;
  answers: { topic: CoachTopic; question: string; answer: string }[];
  abilityNote?: string;
};
```

- `CoachPlan` は形式バージョン `1`、保存時のリビジョン、開始日・期限・1日の分数、回答・プロフィールメモ、要約・仮定・達成条件・振り返り、週間／月間／短期／中期／長期の到達点を持つ。各到達点は期日と任意区分、0〜5ステップを持つ。保存には週間ステップが1件以上必要。各ステップは1〜8ミッションを持つ。
- 予定ミッションの詳細は `goals.breakdown.coach` に保存し、状態と報酬は `Quest` が持つ。`Quest.coachMissionId` は `string | null`（旧呼び出し元は省略可）で目標内の固定ID。詳細の目安時間は2〜180分かつ日次枠以内。集中のスロットは30分タイマー固定。報酬、種別、強度は `ai-quest-slots.json` から算出する。
- `getCoachDraft` はアカウントDB内に1件。`saveCoachDraft(null)` で破棄。初回承認では目標・予定ミッション保存と下書き削除を一つのトランザクションで実行する。フルリセットで下書きも削除する。
- `saveCoachGoal` は更新対象を安定IDで比較する。別のリビジョンが先に保存された場合や開始済み・達成済み・スキップ済み・タイマー計測中の変更は `CoachValidationError`。未着手行の修正は既存のSQLite IDを使う。未完了の期限超過ミッションは目標が進行中の間、当日の一覧から開ける。
- `POST /coach` は従来と同じ `X-Life-Bank-Token` を使用する。本文は `CoachRequest`、成功時は `CoachResult`。操作は `question`（質問または `{ready:true}`）、`roadmap`（5段階）、`steps`（ステップとミッション）、`milestone`／`step`（指定カードの文面）、`mission`（指定ミッション）。不正入力・検証失敗・Ollamaの失敗は422、接続コード違いは401、待機時間超過は504。応答を受ける側でも同じバリデーターを通す。
- v6で `quests.coach_mission_id` と目標内の部分ユニークインデックスを追加。v7で `coach_draft` を追加。v0〜v6からマイグレーション可能。旧版のバイナリに戻す場合は、新版を起動する前に作成したDBのバックアップを使う。旧コードによるスキーマのダウングレードは提供していない。

操作手順と設定箇所は [AI目標コーチ実装・検証ガイド](22-ai-goal-coach.md) を参照。
