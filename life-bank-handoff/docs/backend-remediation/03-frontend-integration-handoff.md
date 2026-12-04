# Developer B 向けフロントエンド接続手順

2026-12-04 JST。以下は現行 `feature/backend-auth-security-phase6` の実装済み契約。詳細型、入力範囲、エラー、副作用、取引境界は `docs/17-backend-interface.md` を参照。画面の見た目は B の担当。ユーザー向け語は「ミッション」、内部名 `Quest`・`questId`・`/quests`・参照キーは維持する。

## 1. 起動、ログイン、利用者領域（P0）

`mobile/src/services/auth.ts`: `getAuthState(): AuthState`、`restoreAuthState(): Promise<AuthState>`、`refreshAuthState(): Promise<AuthState>`、`subscribeAuthState(listener): () => void`、`signInWithGoogle(): Promise<User|null>`、`signOut(): Promise<void>`。`AuthState.status` は `loading|guest|authenticated|error`。`mobile/src/features/life-bank/state.tsx` の `LifeBankProvider` は購読し、認証者 UUID に対応する DB を選び直す。`useLifeBank()` は `state/status/error/busy/toast/read/run/reload/complete`。失敗した復元・更新では旧認証者の DB を出さず guest へ移る。

```ts
useEffect(() => subscribeAuthState(setAuth), []);
// AuthState が loading の間は旧利用者データを表示しない。
const user = await signInWithGoogle();
if (user === null) return; // 取消。現在の表示を保持
await signOut(); // Provider が guest に戻る。旧ユーザー DB は消さない
```

`app/auth-test.tsx` の一時 `useState<User|null>` を上記購読へ置換。認証失敗は資格情報を表示・ログ出力せず一般文言と再試行を示す。ログアウト・A→B 切替時には画面個別の目標、残高、タイマー ID、入金トースト、購入履歴キャッシュをクリア。`LifeBankScopeError.code='scope-inactive'` は古い操作なので新領域の `reload()` を待つ。合格: guest→A→B→A→guest と再起動で混在なし、取消で現状態維持、通信失敗でも他人の DB 非表示。Expo Go の guest SQLite は維持、実 Google OAuth は Development Build で検証。

## 2. ミッション行と権威タイマー（P0）

`mobile/src/services/life-bank.ts` の `Quest.completionType='instant'|'duration'|'distance'` で行ボタンを分岐する。今の `session.complete()` を全行に使うと時間型 `MissionCompletionError.code='timer-required'`、距離型 `distance-required` になる。`completeQuest(id): Promise<Deposit|null>` は即時型に限る。`Deposit` 非 null のときだけ入金演出。`LifeBankInputError` は入力表示へ。

```ts
if (quest.completionType === 'duration') {
  const timer = await api.startFocusTimer(quest.id);
  setTimerId(timer.id); // symbol を文字列化しない。同じサービスインスタンスを使う
} else if (quest.completionType === 'distance') {
  openSimulatedHealthInput();
} else {
  const deposit = await api.completeQuest(quest.id);
  if (deposit) showDeposit(deposit);
}
await api.load();
```

`startFocusTimer(id)`、`getFocusTimer()`、`pauseFocusTimer(symbol)`、`resumeFocusTimer(symbol)`、`discardFocusTimer(symbol)`、`completeFocusTimer(symbol, 'full'|'two-minute'?)` を既存独立 `focus-timer.tsx` へ接続。画面のカウントダウンは表示であり、`snapshot.canComplete` / `canCompleteTwoMinute` が真の時だけ対応ボタンを有効にする。サービス自身も不足時間を `FocusTimerError.code='timer-ineligible'` で拒否する。`timer-open` は既存タイマーを `getFocusTimer` で再表示、`quest-ineligible` は一覧再読込、`timer-clock-unavailable` は再試行/エラー表示。前景復帰・日付跨ぎ後も `getFocusTimer()` を読み直す。プロセス終了時にタイマーは復元されない。

「中止」はまず「ミッションを中止しますか？」と「ミッションを続ける」/「中止する」の確認を表示。中止を選んだ場合だけ `discardFocusTimer(id)`。ダイアログを閉じる、続けるを選ぶ場合は何もしない。取消後 `getFocusTimer()` と `load()` を再取得し、元行を再挑戦可能にする。2分の行経路は `startTwoMinute(parentId)` の返した派生 `Quest.id` で `startFocusTimer`、120有効秒後 `completeFocusTimer(timer.id)`。タイマー内2分経路は元 timer ID に `completeFocusTimer(timer.id,'two-minute')`。両方とも派生行に¥30のみ、親は未完了。合格: 1秒前は不可、ちょうど満了で1回のみ入金、停止中は進まず、中止は0円、古い ID は無効、再試行は全時間から。

## 3. ホーム「はじめの一歩」（P1）

`getFirstStep(): Promise<FirstStep>` は `kind:'empty'|'mission'`。mission には `id/title/goal/category/minutes/reward/completionType`、`action` と `canStartImmediately`、`reason`。ホーム口座概要の下などに「はじめの一歩」、タイトル、所要分、架空報酬、「今すぐ始める」を実データから表示。`start-timer` は上の権威タイマー、`resume-timer` は既存タイマー、`update-health` は疑似健康入力、`open-mission` は当該行を開く。`empty` は `create-goal` または `add-missions` へ誘導。推薦しただけで完了/入金しない。完了、取消、スキップ、新規生成、目標/モード/アカウント/日付変更後に再取得。合格: 最短の実行可能行、完了・スキップ・ロック・非 active 目標を除外、同条件で安定、active timer を優先。

## 4. 疑似健康・入金通知（P1）

`createHealthQuest(targetKm: number): Promise<number>` は 0.1–50 km、`getHealthSim(): Promise<HealthSimInput>`、`simulateHealth({steps,runKm,sleepHours}): Promise<{health,deposits}>`。入力範囲は歩数0–200,000の整数、距離0–200、睡眠0–24。距離だけで当日の別ミッションを自動達成し、`deposits` は **配列**。表示には「疑似入力」を明記する。結果を各件通知し、残高・履歴・進捗を `load()` で更新。再入力の空配列では入金演出を出さない。翌日は健康表示が0。既存 `skipped` が距離達成で入金され得るデモ仕様を維持。合格 T-23〜T-26、日付跨ぎ、複数対象。

## 5. サンプル・全リセット（P1）

`seedDemo(): Promise<{created:boolean}>` は目標0件の時だけサンプルを同一領域に保存。`created:false` なら上書きなし。`resetDemo(): Promise<void>` は現在の1領域の6表とメモリタイマー/モードをリセット。B が **2段階確認** の最終肯定でのみ呼ぶ。取消時は呼ばない。成功後 `reload()`、画面独自キャッシュ・タイマーを消す。失敗は DB 取引がロールバックされるので再試行を示す。合格 T-27/T-28、A のリセットで B/guest は残る。

## 6. 既存分析・モード・撤去（P0/P1）

`getBankSummary()` は期間収入・分野・目標・14日推移、`getGoalSkills(goalId)` はスキル進行、`setEnergyMode(mode)` は `'low'|'normal'|'high'|'focus'|'rest'`。`read`/`run` を通じて画面へ接続し、更新後 `reload()`。`addTasks()` は回数上限なし。`run` の成功 callback は再読込より前に動くため、表示更新に失敗した場合の再試行 UI を残す。

Store は **Temporarily removed from active MVP scope**。タブ、メニュー、購入ボタン、宣伝、オンボーディングのリンクを撤去。`buyItem` は互換 export だが `StoreUnavailableError.code='store-disabled'`。旧購入・支出は残高/明細に含む。旧ランキングも画面・入口を撤去し、`loadAssetLeaderboard` / `publishAssetTotal` の `LeaderboardUnavailableError.code='ranking-retired'` を通常表示に流さない。`withdrawAssetTotal()` は本人の旧公開行を明示的に撤回する時だけ使う。リモート表や migration は B の画面変更では触らない。

## 画面結合ゲート

最新 UI で iOS と Android の画面操作を記録する。guest/A/B 切替、再起動、OAuth 取消・失効、直接達成拒否、時間型の経過/停止/取消、2分満了、距離入力、seed/reset の取消と成功、Store/ランキング入口の消滅、全入金経路の台帳と表示一致を確認。Node テストの成功を実機合格へ流用しない。
