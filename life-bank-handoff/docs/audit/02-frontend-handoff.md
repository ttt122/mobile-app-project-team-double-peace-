# LIFE BANK 実装ギャップ監査 02 — フロントエンド担当への引き継ぎ

基準は `origin/main=3fe22c5`。画面側の担当は Developer B。関数の正本は実コード `mobile/src/services/life-bank.ts` と `docs/17-backend-interface.md`。以下は現在の引数・戻り値を転記した。共通 `useLifeBank()`（`mobile/src/features/life-bank/state.tsx:112`）の `run(action, success?)` は成功後に `api.load()` を実行し、`busy` と共通エラーを管理する。個別画面に必要な入力状態や成功表示は画面で扱う。読み取り用 `read(query)` は結果または `null`、読み取り失敗は reject。

## F1 クエスト連動タイマーと2分スタート — P0

- 対象 `mobile/src/app/quests.tsx`、`mobile/src/life-bank/quests.tsx`、`origin/main:mobile/src/life-bank/focus-timer.tsx`。行に「タイマーを開く」と「2分」を設け、対象 `quest.id` をモーダルに渡す。最新の `FocusTimerProvider` は独立カウントダウンで、クエスト ID と入金処理を持たない。
- `startFocusTimer(questId: number): Promise<FocusTimerSnapshot>`。スナップショットは `{id: symbol, questId, status, totalSeconds, elapsedSeconds, remainingSeconds, canComplete, canCompleteTwoMinute}`。`getFocusTimer(): Promise<FocusTimerSnapshot | null>` を定期読取と復帰時更新に使う。`pauseFocusTimer(id)`、`resumeFocusTimer(id)` は `Promise<FocusTimerSnapshot | null>`、`discardFocusTimer(id)` は `Promise<boolean>`。閉じる際は破棄する。
- 行の2分経路は `startTwoMinute(questId: number): Promise<Quest>` を先に呼び、返された `Quest.id` で `startFocusTimer`。完了は `completeFocusTimer(id: symbol, completion?: 'full' | 'two-minute'): Promise<Deposit | null>`。`Deposit={amount:number,title:string}`。戻り値が非 null のとき入金表示し、`load()` で残高・履歴・進捗を更新する。完了前のボタンは `canComplete` が真になるまで無効。 `canCompleteTwoMinute` は別の派生完了経路。
- `FocusTimerError.code` は `timer-open`、`timer-ineligible`、`quest-ineligible`。二重タップ・バックグラウンド復帰・日付跨ぎを確認し、失敗時は操作を再試行できる状態にする。タイマーはサービスインスタンス内のメモリ状態であり、プロセス終了時の復元は現行契約にない。
- 合格 T-12〜T-14。未完了時に入金なし、完了後に報酬1回、2分経路は元クエストに触れず30円、閉じて破棄、一時停止中に時間が進まない。Expo Go 対応の既存 SQLite と React Native の範囲。最新 `origin/main` との統合後に実機で検証する。タイマー必須化は開発者決定待ち。

## F2 エネルギーモード選択 — P1

- 対象 `app/index.tsx` または `app/quests.tsx`。5種の選択 UI と説明を表示。`setEnergyMode(mode: 'low'|'normal'|'high'|'focus'|'rest'): Promise<void>` を `run` で呼び、`load().energyMode` とクエスト一覧を更新する。入力違反は `LifeBankInputError`。
- 切替中はボタンを無効にし、失敗時は直前の選択を維持。T-19 で既存当日クエストの ID・件数が減らないこと、次の追加バッチが選択モードになることを確認。モードは現行サービスのインスタンス内のみで、再起動後の保持を求めるなら A と契約変更が必要。Expo Go 対応。

## F3 口座分析 — P1

- 対象 `app/bank.tsx`。現画面は累計獲得/利用と最新200件の検索・フィルターのみ。`getBankSummary(): Promise<BankSummary>` を `read` で取得する。`BankSummary` は `balance,totalEarned,totalSpent,income:{today,week,month,year},bestDayIncome,depositCount,assetSeries:{date,balance}[14],earningsByCategory:{category,earned,depositCount}[],earningsByGoal:{goalId,title,category,earned}[]`。`getTransactionHistory(): Promise<WalletTransaction[]>` は新しい順・最大200件。
- 本日/週/月/年の2×2集計、分野ドーナツ、14日バー、分野・目標別獲得を表示。残高の正本は台帳。読み込み中、空台帳、読み取り失敗と再試行を用意し、`state` 更新とフォーカス時に再取得。T-17 と docs/15 §6 の手計算照合。既存ライブラリだけなら Expo Go 対応。

## F4 スキル状態と10段階表示 — P1

- 対象 `app/skills.tsx`。現状は `breakdown` JSON の `levels` だけ表示。`getGoalSkills(goalId: number): Promise<GoalSkills | null>` を `read` で呼ぶ。`GoalSkills={goalId,breakdown:Breakdown|null,skills:SkillProgress[]}`。各 `SkillProgress` は `{name,order,requires,status:'mastered'|'in-progress'|'next'|'locked',total,done}`。
- 目標選択、5スキルの順序と状態バッジ、10段階カード、`abilityNote` を画面表示。未存在 `null`、破損分解 `breakdown:null`、読み取り失敗を分ける。T-07/T-18、目標別切替で件数混線なし。Expo Go 対応。

## F5 疑似ヘルス入力と自動入金 — P1

- 対象 `app/quests.tsx` に疑似ヘルスセクション。入力欄は steps、runKm、sleepHours、作成欄 targetKm。常に「実際のヘルスアプリとは連携していません。手入力の疑似データです」と明示する。OS 健康権限の表示・要求は不要。
- `getHealthSim(): Promise<{steps:number,runKm:number,sleepHours:number}>` または `load().health` を初期値と日付復帰時更新に使う。`createHealthQuest(targetKm: number): Promise<number>` は新規クエスト ID。`simulateHealth(input: {steps:number,runKm:number,sleepHours:number}): Promise<{health:{steps,runKm,sleepHours},deposits:{questId,amount,title}[]}>`。数値変換前の空欄、非数値、NaN を明示処理し、`LifeBankInputError` のメッセージを表示。複数 `deposits` を各1回通知し、成功後 `run` の再読込でクエスト・残高・明細を更新する。
- T-23〜T-26。1 km/1.2 km で500円、2 km/1.2 km では0円、再更新で取引件数不変、翌日は表示0、歩数・睡眠のみ更新しても判定不変。skipped も当日距離で完了する現行実測仕様を画面説明・表示で混乱させない。Phase 5 は `origin/main` にマージ済み。Expo Go 対応。

## F6 サンプル投入とリセット — P1、バックエンド Phase 6 待ち

- 対象 `app/more.tsx`。現行の「サンプル表示」は `life-bank/overview.ts:40` のインメモリ表示で、正式なサンプル投入ではない。A の `seedDemo` / `resetDemo` 契約が `docs/17` に追加されてから接続。予想のシグネチャを画面に固定しない。
- 目標0件時のみサンプル投入ボタン。全リセットは2段階確認と取消。待機・成功後再読込・失敗時メッセージを用意。T-27/T-28、キャンセルでは全6表不変。Expo Go 対応。

## F7 認証 UI とアカウント境界 — P0

- 対象 `app/auth-test.tsx`、`app/more.tsx`。`signInWithGoogle(): Promise<User|null>`、`signOut(): Promise<void>` は `services/auth.ts:42,112`。現画面の `user` は一時的な `useState` で、再起動復元と token 更新がない。A が認証状態・データ隔離のサービス契約を定めた後、画面をその契約で更新する。
- ログインキャンセル、通信エラー、再起動、ログアウト、別アカウント切替、ゲスト復帰を検証。利用者の端末内目標/残高が別利用者に見えないことが合格。Google OAuth は現構成で Development Build が必要。ゲストの SQLite 機能は Expo Go 対応。

## F8 ストアと共通の入金表示の仕上げ — P1

- 対象 `app/store.tsx` と `life-bank/interactions.tsx`。`buyItem(itemKey: string): Promise<Purchase>`、`getStore(): Promise<StoreSnapshot>` は接続済み。`StoreBalanceError.shortfall` とメッセージ `残高不足です（あと ¥X 必要です）` を確認。画面の無効ボタンだけでは指定の不足エラーが読めないので、金額と理由を表示する。所有数は保存済み購入行から更新する。
- `app/quests.tsx:62` の入金通知は直接達成のみ。タイマー・疑似ヘルスからの `Deposit` も共通表示へ流す。重複操作で通知を再表示しない。T-12/T-21/T-22。Expo Go 対応。

## F9 初回案内、ナビ、アクセシビリティ、端末検証 — P1/P2

- 現行は下部5項目＋右上メニュー。チーム決定のナビを `docs/15` の旧6タブ表と調整し、全導線を iOS と Android で検証する。設定の残高非表示、触覚、動き低減は現状メモリ状態。継続が要件なら保存方法を決める。
- 初回案内には架空資産が換金できない旨と目標作成への導線を入れ、一度だけ表示する。朝の通知はチーム追加の別項目。通知権限は機能を使う時に要求し、拒否時もアプリを利用可能にする。通知ライブラリの導入が必要な場合は Expo SDK 58 との互換性を確認し、バックエンド担当と依存変更を調整する。
- T-01/T-02/T-29〜T-32 と docs/15。端末・OS・結果を項目ごとに記録する。旧画面のスクリーンショットや過去の報告だけで最新 UI の合格にはしない。

## F10 ランキング撤去と社会機能の順序 — P0 / 別タスク

- 最新チーム決定では総資産ランキングを撤去する。画面 `app/stocks.tsx`、メニュー `life-bank/page.tsx:20`、ナビ `navigation.tsx:59` とサンプル生成 `life-bank/sample-ranking.ts` の参照を整理する。A がバックエンド側のランキング契約と DB の扱いを決める。編集競合のため `docs/17` は A の Phase 6 と社会機能の作業順を調整する。
- フレンド・投稿は別タスク。現リポジトリに UI・サービスはない。ソーシャル画面に残高・金額を表示しないという既存依頼を維持する。

## 画面からデータまでの確認経路

| 操作 | 現在の到達点 | 完了判定に必要な画面反映 |
|---|---|---|
| 目標作成 | `more.tsx:131` → `state.run` → `life-bank.ts:271` → `repositories.goals.create` / `quests.create` → `load` | 新目標・分解・クエスト・進捗 |
| 直接達成 | `quests.tsx:62` → `life-bank/quests.tsx:54` → `session.complete` → `life-bank.ts:338` → `transactions.append` と `quests.setStatus` → `run/load` | トースト・残高・履歴・目標進捗 |
| 購入 | `store.tsx:94` → `buyItem(itemKey)` → 購入行と負の台帳行 → `run/load` | 残高・所有数・明細 |
| 疑似ヘルス | 入力画面なし → `simulateHealth` は待機中 | 作成・更新・達成結果・入金通知・残高・再起動保持 |
| タイマー | 独立 `focus-timer.tsx` → ローカル reducer のみ | クエスト ID → service → 経過/完了 → 台帳 → UI |

## 2026-12-04 実装後の差分引き継ぎ

上記 F1〜F10 と経路表は監査時点の履歴であり、旧 Store 購入経路や「タイマー必須化は未決」は現在の指示ではない。現行契約の正本は `docs/17-backend-interface.md` §§11〜15 と `docs/backend-remediation/03-frontend-integration-handoff.md`。

- F1: `Quest.completionType` が `duration` の行は `completeQuest` を呼ばず `startFocusTimer` へ進める。`distance` は `simulateHealth`、`instant` のみ直接達成。時間型の直接呼出しは `timer-required`、距離型は `distance-required`。取消確認後だけ `discardFocusTimer(id)`、2分も120有効秒が必須。
- F2/F3: 起動時 `restoreAuthState` と `subscribeAuthState` を利用し、認証状態から表示を作る。Provider は guest/A/B ごとの DB を選ぶ。画面独自 state は切替時に消す。旧ゲスト DB はゲストに残す。
- F4/F5: `seedDemo(): Promise<{created:boolean}>`、`resetDemo(): Promise<void>` が実装済み。前者は目標0件限定。後者は最終確認後のみ呼ぶ。
- F6: `getFirstStep()` をホーム「はじめの一歩」に接続。`action` に応じて即時型・タイマー・健康入力・空状態を分岐する。
- F7: 画面のクエスト表記をミッションへ変更。内部 `Quest`/`quests`/`/quests` は維持。
- F8: Store は現行 MVP 対象外。`buyItem` は `store-disabled` を返す。Store のタブ・入口・購入 UI を撤去し、旧購入と負の台帳行は保持する。
- F10: 旧ランキングの取得・公開は `ranking-retired`。画面と入口を撤去する。本人の既存公開行の削除は `withdrawAssetTotal()` の明示操作が必要。

画面連動、iOS/Android、実 OAuth は未実施。旧 F1 の「閉じる際は破棄」は、確認ダイアログで中止を選んだ場合に限る。単にダイアログを閉じた場合には破棄しない。
