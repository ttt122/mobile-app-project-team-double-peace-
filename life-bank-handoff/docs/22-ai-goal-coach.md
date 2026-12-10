# AI目標コーチの実装・検証ガイド

以前の目標チャットは、ExpoのモーダルからMacのNodeブリッジに最大1問を依頼し、Ollamaが段階・スキル・定型スロットのミッションをまとめて生成していた。ミッションの予定は保存時や当日の読み込みで既存の生成処理が作っていた。新しいチャットでは、利用者の回答と期限に沿って段階を分け、本人が承認した作業単位を日付付きで保存する。

## 使い方

1. MacにOllamaを用意する。Ollamaアプリが停止している場合は起動する。CLIだけを使う場合は `ollama serve` を別ターミナルで実行する。
2. リポジトリの `mobile/` で下のコマンドを実行する。iOS SimulatorとAndroidエミュレーターの既定値はそれぞれ `http://127.0.0.1:8787` と `http://10.0.2.2:8787`。Expo Goをスマホで使うときはMacと同じWi-Fiに接続する。
3. アプリの「目標」から「目標を追加」を開く。スマホではサーバーが表示した `Phone URL` を、すべての端末で `Connection code` を入力する。質問に回答し、必要なら「この質問を飛ばす」か「今の内容で計画を作る」を押す。
4. 5段階を確認する。週間詳細は自動で生成し、その他は到達点を最初に開いたときに生成する。到達点 → ステップ → ミッションを開くと、手順、教材、学習プロンプトを確認できる。
5. ミッションを編集・追加・並べ替えし、またはAIに修正案を出してもらう。「この計画を承認して保存」を押すと当日分がミッション画面に出る。後から目標を開き、詳細の追加や修正を承認できる。

```bash
cd mobile
npm ci
ollama pull qwen3.5:9b
npm run local-ai
```

別のターミナルで `cd mobile && npx expo start --go`。手元の端末で発行されたURLと接続コードを使う。以前のブリッジを起動済みの場合は、そのターミナルで停止してから最新コードで起動し直す。既存Development Buildにクリップボードのネイティブモジュールが入っていなければ、`npx expo run:ios` または `npx expo run:android` で再ビルドする。対応するExpo GoではSDKに同梱されている。

## 会話・生成・保存

- 質問は最大5問。コード側で回答済みの話題と同じ文面を除外する。質問を保留した話題も繰り返さない。タイトル・回答・プロフィールのメモと利用時間・期間を文脈にし、目標に応じて追加で経験、希望する方法、道具、予算、制約、教材の言語を確認する。チャットで選択肢と自由入力を使え、回答の修正は計画の再生成に反映する。
- 主計画は週間／月間／短期／中期／長期の5段階。各到達点に日付・目的・根拠を持たせ、期限が短い場合は期間に収める。週ごとの振り返り、本人の回答、AIの仮定は個別に保持する。AIが期間を超える日数を返した場合は日付を圧縮する。初回の週間ミッションは2〜10分の作業から始める。
- 詳細はその段階に必要な範囲を生成する。所要時間を日次枠内に収め、開始日と到達日を確認し、日付と一意の固定IDを付ける。2〜6手順、理由、道具、前提、成果物、判定方法、ヒントと次の行動を扱う。アプリ側でも入力・レスポンス・親子ID・生成物・保存案を検証する。不正な生成には1回だけ修正を依頼する。短い期限に埋められない場合は条件の調整や再試行が必要になる。
- 全体を見直しても作成済みのステップと個別編集は保持する。一つの到達点やステップの文面、未着手ミッションの作業内容は対象を選んで修正する。開いた段階の詳細生成をやり直す必要はなく、手動のミッション追加やAIの補足ステップを使える。完了・計測・開始・スキップ済みのミッションは保護する。期間・時間が既存の予定と矛盾する場合は、該当予定の日付や時間を先に調整する。並べ替えはロードマップ内の表示順に反映し、予定日は個別に編集する。
- 未承認の新規チャットは次の起動で復元できる。承認済みのロードマップ、生成済みの詳細、編集したミッションは端末SQLiteに保存する。既存目標に対する未承認の変更と生成中のHTTPリクエストは画面内のみ。接続情報はアプリの実行中だけ保持する。端末間のデータ同期は提供していない。
- 報酬・計測・通帳の履歴は既存の `quests` と `transactions` が正本。未来日のミッションは予定日から表示する。未完了のまま日付を過ぎた項目も表示する。集中のスロットは既存の30分タイマーで完了し、二重入金防止は既存の一意な `ref_key` を使う。

## 教材と学習プロンプト

モデルには確認済みのカタログIDと対象分野を渡す。生成物がURLを返す場合でも教材リンクとして採用するのはカタログ登録済みのURLだけ。適合する教材がない、教材を外した、またはリンクを開けない場合はミッション名で検索できる。リンクの到達性をモデルに推測させず、アプリ内で無制限な検索を実行しない。自由入力の学習プロンプトは生成・編集・コピーできる。外部AIへのボタンはサービスのトップページを開き、プロンプトは利用者自身が貼り付ける。

確認済みの例は [MDN HTTPの概要](https://developer.mozilla.org/ja/docs/Web/HTTP/Guides/Overview)、[Python HTTPサーバー](https://docs.python.org/ja/3/library/http.server.html)、[Python sqlite3](https://docs.python.org/ja/3/library/sqlite3.html)、[British Councilの無料教材](https://learnenglish.britishcouncil.org/free-resources)、[Khan Academy Math](https://www.khanacademy.org/math)。登録日と分野、言語はカタログを参照。リンク公開状況の定期監視と一般Web検索による動的収集は含まれない。

## UI

`mobile/src/life-bank/coach-timeline.tsx` は Lucian UX/UI Prompt #370の配色と動きの考え方をネイティブに移植した。白い角丸カードが中央線の左右に並び、表示領域の約60%を基準に金の線・先端・丸印が反応する。画面最下端では到達済みの表示領域を補う。上に戻ると装飾も戻る。カード400 ms／移動600 ms／丸印450 ms、モーション削減設定では即時表示。本文は常に読み上げ・操作でき、狭い幅や大きい文字では一列に切り替わる。画面のScrollViewを使い、詳細を戻ると元のスクロール位置を復元する。計画の進捗ラベルはSQLiteのミッション状態から算出する。

## 挙動を自分で調整する

| 調整したいもの | ファイルと入口 |
| --- | --- |
| 質問の方針、5段階の生成内容、詳細の粒度、教材や学習プロンプトの書き方 | `mobile/scripts/coach-prompts.cjs` の `coachPrompt`。操作ごとの `task`、共通の `advice`、`format` と `tokens` |
| 質問数、話題、生成物の制約、期間の計算 | `mobile/src/services/coach.ts` の `coachQuestionLimit`、`coachTopics`、`validateCoachResponse`、`attachCoachSteps`、`validateCoachPlan` |
| 認証・生成モデル・試行回数・時間 | `mobile/scripts/local-ai-server.cjs` の `generateCoach`。`LOCAL_AI_MODEL`、`LOCAL_AI_HOST`、`LOCAL_AI_PORT`、`LOCAL_AI_TOKEN`、`OLLAMA_URL`、`LOCAL_AI_COACH_TIMEOUT_MS` |
| 教材の追加・差し替え | `mobile/src/constants/coach-resources.json`。実際の出典を開き、固定ID・タイトル・出典・言語・URL・確認日・対象分野を登録する |
| 質問の流れ、手動編集、動き | `mobile/src/life-bank/goal-chat.tsx`、`goal-chat-plan.tsx`、`coach-mission-editor.tsx`、`coach-timeline.tsx` |
| 予定・報酬・版管理 | `mobile/src/services/coach-goal.ts`、`mobile/src/data/repositories.ts`、`mobile/src/data/schema.ts`。報酬と完了方式のスロットは `mobile/src/constants/ai-quest-slots.json` |

構造を変えるときは、サーバーのスキーマとTypeScriptの検証、UIと移行テストを一緒に更新する。Macブリッジを再起動し、Expoをリロードして確認する。Ollamaが構造化出力に未対応の場合、スキーマをプロンプトで渡して同じ検証を通す。対象の1回の生成は最大110秒。応答時間はモデル、Macの性能、詳細の量に依存する。キャッシュ代わりに承認時に詳細を保存するため、再閲覧時に生成費用は発生しない。ローカルOllamaにAPI従量料金はない。

## 変更ファイル

- 起動・依存関係 — `mobile/package.json`、`package-lock.json`。ブリッジ — `mobile/scripts/local-ai-server.cjs`、`coach-prompts.cjs`。
- 画面 — `mobile/src/app/skills.tsx`、`mobile/src/life-bank/goal-chat.tsx`、`goal-chat-plan.tsx`、`coach-connection.tsx`、`coach-timeline.tsx`、`coach-timeline-motion.ts`、`coach-mission.tsx`、`coach-mission-editor.tsx`、`quests.tsx`。
- 検証・永続化 — `mobile/src/services/coach.ts`、`coach-goal.ts`、`life-bank.ts`、`local-ai.ts`、`plans.ts`、`mobile/src/data/models.ts`、`repositories.ts`、`schema.ts`、`mobile/src/features/life-bank/state.tsx`、`mobile/src/constants/coach-resources.json`。
- テスト — `mobile/tests/coach.test.cjs`、`coach-bridge.test.cjs`、`data.test.cjs`、`membership.test.cjs`、`phase5.test.cjs`、`timer-mandatory.test.cjs`。
- 接続仕様 — `life-bank-handoff/docs/17-backend-interface.md` §18。

## 確認コマンド

```bash
cd mobile
npx tsc --noEmit
npm run lint
npm test
```

## 動作確認の記録（2026-12-10 JST）

MacのOllama `qwen3.5:9b` で、質問、5段階の計画、週間の作業を生成した。下の所要時間は各HTTPリクエストの実測。モデルの負荷と生成内容によって変動する。

| 入力と条件 | 生成された最初の作業・成果物の例 | 質問／計画／週の詳細 |
| --- | --- | --- |
| 自力で予約サイトのバックエンドを作る。Pythonの文法は理解済み | PythonのHTTPサーバーを起動し、ブラウザ表示とアクセスログで確認。次にSQLiteへの保存を確認 | 2.3秒／14.8秒／48.0秒 |
| AIで予約サイトを作る。自分でレビュー・テストする | 予約画面の構成とAIへの指示書を作る。続いてHTMLの動作と修正依頼を記録 | 1.7秒／17.5秒／32.0秒 |
| 英語でホテルのチェックイン。2週間・無料・スマホのみ | チェックインする際の表現5つをメモし、発音練習と聞き返す会話を試す | 2.2秒／19.2秒／35.2秒 |
| 機材・ジャンプなしで運動を続けたい | 歩けた範囲を記録し、平日に実施できる曜日を選ぶ | 1.7秒／13.1秒／25.7秒 |

旧来の「バックエンドの基礎を学ぶ」のような見出しだけでは、終わりの判断が利用者任せになる。実際の生成例では、サーバーの動作をブラウザとログで確認し、次にSQLiteで指定したデータが保存されたことを調べるという順序になった。AI併用の場合は要件素材と指示から着手し、生成コードをレビューする作業を別に設けた。回答の修正と手動編集の保持は自動テストで確認した。

AndroidエミュレーターのExpo Goは、制御したAI応答で質問、5段階、週間詳細、ステップ、ミッション編集、アプリの再読み込み後の下書き復元、明示承認、当日のミッション詳細まで確認した。iOS SimulatorはExpo Goのアプリ起動、目標画面、AIチャットへの遷移、既存の下書き復元を確認した。iOSとAndroid向けのExpoエクスポートも成功。実機、iOSでの承認以降の操作、スクロール時の光の往復、文字サイズ拡大時の一列表示とモーション縮小設定の端末上での表示、Development Buildでの実機操作は手動確認が残る。

自動テストは既存のミッションタイマー、報酬の一意性、認証分離、会員カードを含む。追加分は生成バリデーション、期間圧縮、教材の出典、下書きと承認、再起動、アカウント分離、旧DBの移行、編集時の保護、ブリッジの認証とタイムアウト、取消、最大再試行回数、タイムラインの上下スクロール・画面幅・モーション縮小の計算を対象にした。

### 最新 main との統合確認

作業中に `origin/main` が `2a6deec`（PR #29）へ進んだため、そのコミットから `feature/adaptive-goal-coach-on-main` を作成し、元の `feature/adaptive-goal-coach` の作業を保ったまま取り込んだ。目標のディープリンク、当日のミッションの案内、おすすめ対象の選択はPR #29の経路と共用する。統合版のAndroidで、目標の詳細から当日のミッションを開いて達成し、通帳に50円を記録できた。統合後の型チェック・lint・89テスト・両プラットフォームのExpoエクスポートが成功した。

共有するときはこの作業ツリーから変更ファイルを確認し、専用ブランチに公開する。

```bash
git status --short --branch
git add -- mobile life-bank-handoff/docs/17-backend-interface.md life-bank-handoff/docs/22-ai-goal-coach.md
git diff --cached --stat
git commit -m "Add the adaptive AI goal coach"
git push -u origin feature/adaptive-goal-coach-on-main
gh pr create --base main --head feature/adaptive-goal-coach-on-main --fill
```
