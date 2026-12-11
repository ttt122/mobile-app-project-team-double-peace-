<p align="center">
  <img src="mobile/assets/images/life-bank-mark.png" alt="DO PANKの金色の銀行ロゴ" width="104">
</p>

<h1 align="center">DO PANK</h1>

<p align="center">目標を、今日できる一歩に。</p>

DO PANKは、やりたいことをAIと一緒に具体的なミッションへ落とし込み、達成した記録を通帳で振り返るiOS・Android向けのハッカソンアプリです。チーム Dabble Peace が開発しています。

## どんなアプリ？

1. **目標を決める** — 「英語でホテルのチェックインができるようになりたい」のように、やりたいことを自由に入力します。AIが経験や使える時間に合わせて質問します。
2. **今日の一歩を選ぶ** — 週間・月間・短期・中期・長期のロードマップから、作業手順と完了条件を確認します。ミッションは編集してから承認できます。
3. **取り組んだ分を振り返る** — ミッションの達成が架空の入金として記録され、口座・入出金明細・期間別グラフで確認できます。時間型ミッションは詳細画面のタイマーで取り組めます。

## Expo Goで試す

Node.js 22系（22.13以降）、npm、Expo Goを用意し、リポジトリのルートで実行します。

```sh
cd mobile
npm ci
npx expo start --go --host lan
```

実機で試すときは、スマホとMacを同じWi-Fiに接続し、ターミナルのQRコードからExpo Goで開きます。

### AIで目標を作る

MacでOllamaを起動し、別のターミナルからローカルAIサーバーを起動します。最初にモデルをダウンロードします。

```sh
cd mobile
ollama pull qwen3.5:9b
npm run local-ai
```

アプリの **目標 → 目標を追加** で、サーバーに表示された `Phone URL` と `Connection code` を入力します。AIはMacで実行され、生成に有料APIのキーは不要です。シミュレーターの接続先やトラブル時の確認方法は[モバイル開発ガイド](mobile/README.md)にまとめています。

## データと技術構成

- **アプリ** — Expo、React Native、Expo Router、TypeScript
- **保存** — SQLite。目標、ミッション、通帳は端末内に保存されます。設定済みの環境ではSupabaseでGoogleログインを利用できます。
- **AI** — Mac上のNode.jsサーバー経由でOllamaを呼び出します。承認済みのミッションはAIサーバーを停止した後も閲覧・達成できます。
- **デモの前提** — 通帳の金額は換金できないアプリ内資産です。ヘルスケアは疑似データで動作します。

## 開発チームへ

変更は作業ブランチからPRを作って `main` に取り込みます。最新の変更を取得するには、手元の作業を保存して `main` に切り替え、GitHub Desktopの **Pull origin** を押すか、リポジトリのルートで実行します。

```sh
node mobile/scripts/sync-main.cjs
```

同期コマンドは手元の `main` を早送りで更新します。未コミットの変更や手元だけのコミットを検出すると停止します。更新内容を作業ブランチにも取り込む場合は、そのブランチに切り替えて `git merge main` を実行します。

- [モバイル開発・テスト・トラブル対応](mobile/README.md)
- [AI目標コーチの実装・調整ガイド](life-bank-handoff/docs/22-ai-goal-coach.md)
- [バックエンド接続仕様](life-bank-handoff/docs/17-backend-interface.md)
