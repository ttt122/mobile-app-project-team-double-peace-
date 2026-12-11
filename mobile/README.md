# DO PANK モバイル開発ガイド

プロダクトの概要とチームの同期手順は[リポジトリのREADME](../README.md)を参照してください。アプリの起動とテストはこの `mobile/` ディレクトリで行います。

## 起動とテスト

```sh
npm ci
npx expo start --go --host lan
```

| 操作 | コマンド |
| --- | --- |
| TypeScriptの型チェック | `npx tsc --noEmit` |
| lint | `npm run lint` |
| 自動テスト | `npm test` |
| iOS・Androidのバンドル確認 | `npx expo export --platform ios --platform android` |

アプリはゲストでも試せます。チームで設定済みのSupabase環境に接続してGoogleログインを試す場合は、`mobile/.env.local` に `EXPO_PUBLIC_SUPABASE_URL` と `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を設定し、Expoを再起動します。

## ローカルAIへの接続

MacでOllamaを起動し、`ollama list` に `qwen3.5:9b` が表示されることを確認します。モデルが手元にない場合は `ollama pull qwen3.5:9b` で取得します。Expoとは別のターミナルで `npm run local-ai` を実行し、表示された接続コードをアプリで使います。

| 環境 | AIサーバーURL |
| --- | --- |
| iOS・Android実機 | AIサーバーが表示した `Phone URL` |
| iOS Simulator | `http://127.0.0.1:8787` |
| Android Studioのエミュレーター | `http://10.0.2.2:8787` |

**目標 → 目標を追加** で目標と期間を入力し、AI接続のURLとコードを設定します。AIの質問に答え、週間ミッションまで確認したら **この計画を承認して保存** を押します。その他の段階の詳細は、到達点を開いたときに生成します。

### 接続できないとき

- **Expo Goでプロジェクトが開かない** — スマホとMacが同じWi-Fiに接続しているか確認します。iOSではExpo Goの「ローカルネットワーク」の許可も確認します。
- **アプリは開くがAIが応答しない** — MacでOllamaと `npm run local-ai` が起動中か確認し、サーバー画面の最新のURLと接続コードを入力します。
- **以前の画面が出る** — GitHubから最新の `main` を取得し、`npm ci` を実行したうえで `npx expo start --go --clear` で再起動します。

AIサーバーは信頼できるローカルネットワークで使用してください。モデル、質問の方針、計画の粒度を変えたいときは[AI目標コーチの実装・調整ガイド](../life-bank-handoff/docs/22-ai-goal-coach.md)を参照してください。

## 主なコードの場所

| 場所 | 内容 |
| --- | --- |
| `src/app/` | Expo Routerの画面とナビゲーション |
| `src/life-bank/` | 目標チャット、ロードマップ、ミッション、口座の画面部品 |
| `src/services/` | 計画・ミッション・タイマー・報酬の処理 |
| `src/data/` | SQLiteスキーマ、マイグレーション、データアクセス |
| `scripts/local-ai-server.cjs` | アプリとMacのOllamaをつなぐサーバー |
| `tests/` | 既存機能とAI目標コーチの自動テスト |
