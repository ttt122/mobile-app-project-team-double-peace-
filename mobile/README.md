# Welcome to your Expo app 👋

## LIFE BANK: MacのローカルAIをExpo Goで使う

有料AI APIは使いません。MacにインストールしたOllamaの `qwen3.5:9b` を、Mac上の小さなサーバー経由で呼びます。スマホ内ではモデルを実行しません。

1. MacでOllamaを起動し、`ollama list` で `qwen3.5:9b` があることを確認します。なければ `ollama pull qwen3.5:9b` を実行します。
2. この `mobile/` フォルダで `npm run local-ai` を実行します。画面に `Phone URL` と `Connection code` が表示されます。Macのスリープを避け、このターミナルを開いておきます。
3. 別のターミナルで `npx expo start --go --host lan` を実行し、Expo Goでアプリを開きます。iPhone/Android実機とMacは同じ信頼できるWi-Fiに接続します。iPhoneではExpo Goの「ローカルネットワーク」権限を許可します。
4. アプリの「目標」から「目標を追加」を開き、チャットに目標を入力します。カレンダーで開始日と終了日を選ぶか、「期間は未定」を選びます。「MacのAIサーバーURL」に `Phone URL`、「接続コード」に `Connection code` を入れます。iOSシミュレーターは `http://127.0.0.1:8787`、Androidエミュレーターは `http://10.0.2.2:8787` を使えます。
5. AIの質問に答えて計画案を確認します。チャットで修正を頼むか「案を編集」で変更してから、「このAI計画で目標を作成」で保存します。作成後の計画とミッションは端末内に保存され、Macを止めても閲覧・達成できます。

接続先の既定値は `EXPO_PUBLIC_LOCAL_AI_URL` で設定できますが、実機では `localhost` を使えません。AIサーバーは接続コードで保護し、Ollama自体はMacの `127.0.0.1:11434` のままにしてください。サーバーは信頼できるローカルネットワークだけで起動し、デモ終了後は停止してください。モデルを変える場合は `LOCAL_AI_MODEL=モデル名 npm run local-ai` を使います。

新規目標はAI案の確認・承認後に保存します。AIに送るのは入力した目標・開始日・終了日、会話、修正対象の計画案、保存済みの能力メモと利用可能時間です。AIが段階・スキル・4〜8件のミッションを目標ごとに提案し、報酬・所要時間・完了方式は固定の行動スロットから決まります。ローカルサーバーは入力を永続保存しません。

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## ローカルAIの計画

AIで新しい目標を作るときは、目標と任意の開始日・終了日を設定し、Mac上のOllamaが提案する達成の判定基準・5段階の道筋・ミッション・週次の振り返りを確認して保存します。計画案は編集できます。目標設定の考え方は [STUDY HACKER の記事](https://studyhacker.net/how-to-set-a-goal) を参考にしています。AIが期限内の達成を保証するものではありません。

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
