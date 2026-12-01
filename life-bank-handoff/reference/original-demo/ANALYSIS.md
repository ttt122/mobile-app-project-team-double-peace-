# 現行デモ実測分析（引き継ぎ資料の唯一の正）

作成日: 2026-12-01。現行デモ（LIFE BANK デモ、ビルド 9289c7b1）の実装を実地検査した結果。
引き継ぎ資料の全ドキュメントは本ファイルの事実を正とし、推測で仕様を補完しない。
旧設計資料（~/workspace/life-bank/docs/）と現行デモの挙動が異なる場合は、再現目的では現行デモが優先され、差異は known-issues に記録する。

## 0. 最重要の事実

- 「AI目標分解」「報酬計算」は、実AI・LLM呼び出しでも計算式でも**ない**。サーバー側のカテゴリ別・決定論テンプレート（PLANS / buildBreakdown / pickQuests）と固定額テーブルが実体。例外のみ式あり（ヘルス km×¥500、2分スタート固定¥30、カスタムはユーザー入力）。
- 残高は保存列ではなく transactions.amount の合計で都度算出する台帳方式。
- 二重入金防止は transactions.ref_key の UNIQUE 制約＋completeQuest の done 早期リターン＋deposit の存在チェック。

## 1. 技術構成（現行デモ）

- クライアント: React 19.2.5、Tailwind CSS v4、@tanstack/react-query 5.100.10
- サーバー: Drizzle ORM 0.45.2 + SQLite、zod 4.4.3
- 本体幅 max-width 430px（スマホ幅固定）。外側背景 #e3e2d8（ダーク時は black）
- アイコンは画像ファイルなし（下部ナビはインラインSVG線画、ストア/サムネイルは絵文字）
- recharts は依存にあるが資産推移グラフは自前 div バーで描画（recharts 未使用）
- フォントは Web フォント読込なし、システムフォントのみ

## 2. 画面一覧

タブ型: home | quests | bank | skills | store | more。下部固定のピル型ナビ（grid 6列、選択中のみ gold-soft 背景）。
オーバーレイ2種: FocusTimer（モーダル）、DepositToast（3,400ms 自動消去、白ピル、緑円✓＋「N円 入金しました」＋タイトル）。
ローディング表示: 「LIFE BANK を読み込み中…」。エラー時: 再読み込みボタンのみ。

### SCR-01 通帳（home）
- 通帳カード: olive グラデーション linear-gradient(160deg, olive-1 → olive-2 55% → olive-3)。ピル「人生口座」、「通帳」「明細」ボタン、日付「YYYY.MM.DD 時点」、残高 42px 表示、今日の達成件数、累計獲得。その下に黒半透明ピルボタン「クエストを見る」「口座明細を見る」
- 重なる白シート（rounded-t 24px）: 3ボックス = 本日の収入 / 累計獲得 / 今日の達成
- エネルギーモード: 横スクロール radio 群＋説明文。切替時にクエスト再生成（force=false）を発火
- 次にやること（Next Action 1件）
- 今日のクエスト: 先頭3件プレビュー＋「すべてのクエストを見る（N件）」＋「＋ タスクを追加」
- 目標別口座: 目標カード（頭文字アイコン、done/total、期限、獲得額、%、ProgressBar、タップでスキルタブへ）
- 目標0件時: 空状態カード。全部達成時: 上限なし追加ボタンを表示

### SCR-02 クエスト（quests）
- ヘッダ: 現在のモード・件数＋「＋ タスクを追加」
- QuestRow 一覧。各行下に「今日はスキップ（ペナルティなし）」。末尾に「＋ タスクを追加（1日の上限なし）」
- カスタム追加フォーム: タスク名 / 所要分 / 報酬¥ / 目標 select
- ヘルスケア疑似セクション
- QuestRow: 左サムネイル h-14 w-11（分表示、done 時は緑✓）、分・skill・種別ラベル、タイトル 13px bold、detail 11px、目標名、右に +報酬円。未完了時のボタン: 開始する / タイマーを開く（navy ピル）、達成（gold-soft ピル）、2分（minutes>2 かつ kind≠start2 のときのみ）

### SCR-03 口座（bank）
- 「口座一覧」カード: 分野別 conic-gradient ドーナツ（h-44 w-44）、中央に総資産・入金件数、2×2集計（本日 / 週間 / 月間 / 年間収入）、累計獲得・仮想ストア支出・1日の最高収入
- 資産推移: 直近14日の累積残高を自前 div バーチャートで表示
- 分野・目標別の獲得: transactions の amount>0 を category で集計、色ドット付き
- 入出金履歴: ↓入金（gold-soft）/ ↑支出、label、日時 M/D HH:mm、category、±金額（緑/赤）。getState は新しい順 200 件まで返す

### SCR-04 スキル（skills）
- 目標選択ピル群（横スクロール）
- 縦型線形ツリー: 円形ノード（番号/✓）＋接続線、状態バッジ、関連クエスト done/total、前提名、ProgressBar
- 「目標の10段階分解」LEVEL1〜10 カード。分解時に abilityNote の注記を表示

### SCR-05 ストア（store）
- 残高ピル、2列グリッドの商品カード（絵文字アイコン 3xl、名前、説明、価格 gold、所有中×N、購入する / 残高不足 disabled）、所有アイテム一覧

### SCR-06 設定（more）
- プロフィールフォーム: 名前 max40、能力 textarea max200、1日の使用可能分 5〜600
- 新規目標フォーム: タイトル max80、分野 select（6種）、期限 date（任意）、「目標を作成する」gold ボタン
- 「サンプルデータで試す」: 目標0件時のみ表示
- 目標管理: 達成にする / アーカイブ / 進行中に戻す / 削除（2段階確認）
- データ管理: リセット（2段階確認）

## 3. データモデル（現行デモ、Drizzle SQLite、全6テーブル）

- profile: id PK（固定1）, name TEXT='' , ability_note TEXT='', daily_minutes INT=60, created_at timestamp_ms
- goals: id AUTOINCREMENT, title NOT NULL, category='その他', deadline TEXT='', status enum active|done|archived='active', breakdown TEXT(JSON)='{}', created_at
- quests: id AI, goal_id NULL可（FKなし）, title, detail='', skill='', minutes INT=10, reward INT=100, kind enum normal|micro|start2|health|rest='normal', energy enum low|normal|high|any='any', target_km REAL NULL, status enum todo|active|done|skipped='todo', quest_date TEXT(YYYY-MM-DD) NOT NULL, created_at, completed_at NULL
- transactions: id AI, ref_key TEXT UNIQUE NOT NULL, type enum deposit|purchase, amount INT（入金+ / 購入-）, label, category='', created_at
- purchases: id AI, item_key, name, price, created_at
- health_sim: id PK（固定1）, steps INT=0, run_km REAL=0, sleep_hours REAL=0, sim_date TEXT='', updated_at

残高類は保存列なし。loadState が transactions 全件から都度算出: balance=Σamount、total_earned=Σ（正数）、total_spent=Σ|負数|。

## 4. 報酬（計算式なし・固定額テーブルが正）

カテゴリ別 PLANS.quests の reward をそのまま quests.reward にコピーし、completeQuest が同額を入金する。
共通パターン: 開始マイクロ2分=¥10（全カテゴリ共通）、5分 micro=¥30〜60、10分=¥100〜200、15分=¥150、30分=¥400〜500。

- 技術・キャリア（8件）: VS Codeを眺める 2分 ¥10 / コードを1行書く 5分 ¥50 / 参考書を1ページ読む 5分 ¥30 / 問題を1問解く 15分 ¥150 / SQLのSELECT文を3つ書く 15分 ¥150 / 技術英語を10語覚える 10分 ¥100 / GitHubに投稿する 10分 ¥200 / 30分開発する ¥500
- 英語・語学（6件）: アプリを開く ¥10 / 単語を10個覚える ¥100 / 音声を5分聞く ¥60 / 音読10分 ¥120 / 記事15分 ¥150 / 模試30分 ¥400
- 健康・運動（6件）: 靴を履く ¥10 / ストレッチ5分 ¥50 / スクワット3分 ¥40 / ウォーク10分 ¥100 / 睡眠準備 ¥60 / ラン0.5km ¥250
- その他（6件）: 開く ¥10 / 5分 ¥50 / 学びを1行書く 3分 ¥40 / 次の一歩を決める ¥60 / 15分 ¥150 / 30分 ¥500
- 学習・資格（7件）: 参考書を開く ¥10 / 机を片付ける ¥50 / 単語 ¥100 / 復習 ¥120 / 問題5問 ¥150 / 30分勉強 ¥500 / 模試60分 ¥3,000（最大の外れ値）
- 創作・副業（6件）: ネタをメモする ¥10 / 反応データを見る ¥60 / ツール10分 ¥120 / 下書き ¥150 / 公開する ¥300 / 30分制作 ¥500

例外（式あり）:
- ヘルスクエスト: reward = Math.round(targetKm × 500)（1km = ¥500）
- 2分スタート: 固定 ¥30
- 休息クエスト: ¥50 / ¥30（第6節参照）
- カスタムクエスト: ユーザー入力。検証範囲 minutes 1〜480、reward 10〜100,000。運営側上限・逓減・ファーミング防止はカスタムには**無い**（現状）。テンプレート側は1バッチ最大4件だが、force 追加で無制限に同一テンプレートが再出現し、各行は独立クエストとして入金可能

## 5. 目標進捗の計算

サーバー loadState が目標ごとに**全日付**の quests を集計: total_quests=件数、done_quests=status='done' の件数、earned=done クエストの reward 合計（transactions ではなくクエスト側で算出）。表示% = total>0 ? Math.round(done/total×100) : 0。ProgressBar も同率。過去日の未完了も分母に入る（日次リセットではない）。スキル進捗も同様に skill 名一致クエストの done/total（全日付）。

## 6. 目標分解（buildBreakdown、実AIなし・決定論テンプレート）

入力: 目標タイトル、カテゴリ、profile.abilityNote のみ。
- LEVEL1 理想の人生 = 「{title}」を実現し、努力が資産と自信に変わる人生
- LEVEL2 人生の最終目標 = title そのまま
- LEVEL3〜7 = カテゴリ別 PLANS 固定文。技術・キャリアの例: L3 実務レベルの開発スキルと公開実績を持つ / L4 小さなアプリを1本完成させて公開する / L5 基礎文法と開発環境に慣れ毎日の学習習慣を作る / L6 学習単元を4つ終えミニ課題を2つ作る / L7 平日5日学習し週末に進捗をGitHubへ記録する
- LEVEL8 毎日の目標 = 固定「今日のクエストを1つ以上達成する」
- LEVEL9 マイクロクエスト = 固定「2〜5分で終わる最小の行動から始める」
- LEVEL10 行動開始の最小単位 = そのカテゴリの quests[0].title
- skills = カテゴリの domains 5件を order 0〜4、requires=直前の domain 名（線形鎖）
- abilityNote は breakdown JSON に保存・表示されるだけで、文面生成には未使用
- 生成物は goals.breakdown に JSON 文字列で保存。JSON 形式: levels[{level,label,text}], skills[{name,order,requires}], abilityNote, generatedBy（現行ソースは「自動生成」を書き込む。旧DBの「模擬AI（テンプレート分解エンジン）」表記は旧ビルド由来で、現行ソースが正）

カテゴリ6種: 技術・キャリア / 英語・語学 / 健康・運動 / 学習・資格 / 創作・副業 / その他。未知カテゴリは「その他」にフォールバック。
domains 例: 技術=[プログラミング基礎, 開発実践, データベース, 英語・発信, ポートフォリオ]、健康=[有酸素運動, 筋力, 柔軟性, 睡眠, 栄養]、その他=[基礎づくり, 習慣化, 実践, 振り返り, 応用]。

注意: 全6カテゴリの L3〜L7 固定文と domains の完全な転記は、技術・キャリア以外は本検査で未取得。資料では構造と技術カテゴリの実例を正とし、他カテゴリの固定文は「現行ソース server/src/actions.ts の PLANS が正本、転記が必要」と明記すること（推測で書かない）。

## 7. クエスト生成（pickQuests / generateTodayQuests）

- 1目標あたり最大4件。予算 budget = max(10, dailyMinutes) 分
- 回転 shift = dayIndex + startOffset（dayIndex = YYYYMMDD 数値 % 7。generateTodayQuests では更に + goal.id。createGoal / seed では goal.id なし）でテンプレートをローテーションし、予算内で貪欲に詰める。micro が無ければ先頭に1件差し込み、slice(0,4)
- generateTodayQuests: force=false なら今日既にクエストがある目標をスキップ。force=true（「タスクを追加」）なら startOffset=既存件数で別バッチを常に追加（1日上限なし）
- Next Action 選定（クライアント）: todo/active から kind rank（micro/start2=0, normal=1, health=2）、同順位は minutes 昇順の先頭1件

## 8. 集中タイマー（FocusTimer）

- total = quest.minutes × 60 秒。開いた瞬間 running=true で1秒 interval カウントダウン。MM:SS を 60px 表示。経過率プログレスバー（gold、1秒 transition）。一時停止/再開トグル
- 「達成して報酬を受け取る」ボタンは remaining>0 の間 disabled（タイマー完了でのみ押下可）。ただし行の「達成」ボタンからはタイマーなしで即時完了可能
- 2分モード: 「2分だけやる」で twoMin=true（制限時間は元の total のまま短縮されない）。elapsed>=120秒で「2分達成で記録」が活性化し onFinish(quest, true) を呼ぶが、App.finishTimer は引数を区別せずそのクエストを**通常報酬で** completeQuest する（乖離、第12節）
- 別経路: 行の「2分」ボタンは startTwoMinute アクションで別クエストを新規作成（title='2分スタート:{元title}', minutes=2, reward=¥30, kind=start2、同タイトル既存があれば全日付横断で再利用）し、その複製でタイマーを開く
- 閉じるボタンは進捗破棄（サーバー保存なし、タイマーはメモリのみ）

## 9. エネルギーモード（5種、クライアント ENERGY_MODES）

- low「低エネルギー： 2〜5分の軽い行動だけ」→ サーバー pool = energy='low' のみ
- normal「通常： バランスの取れた提案」→ pool = energy≠'high'（ただし dailyMinutes>=45 なら high も含む）
- high「高エネルギー： 集中セッション中心」→ pool = high | normal
- focus「集中： 長めの没頭タスク」→ サーバーへ送る前に 'high' へ変換され high と完全同一
- rest「休息： 回復を優先する」→ カテゴリ無関係に固定2件のみ生成: 「休息を取る： 何もしない時間を10分確保する」10分 ¥50 kind=micro skill=休息 / 「明日の最初の一歩を1つだけ決める」3分 ¥30 skill=振り返り
- quests.energy の保存値は low|normal|high|any で、focus/rest はクエスト側に保存されない

## 10. スキルツリー解放条件（クライアント導出・表示のみ）

スキル順 idx について: (a) total>0 かつ done>=total → 「習得済み」緑 (b) done>0 → 「取り組み中」gold (c) idx=0 または直前スキルが total>0 かつ全 done → 「次はここ」navy (d) それ以外 → 「未解放」グレー。前提 requires は表示のみで、未解放スキルのクエスト生成・達成は実際にはブロックされない。

## 11. 仮想ストア（STORE_ITEMS 8件）

クライアントとサーバーに二重定義（内容同一、順序のみ不同）。ガチャ/ランダムなし。
観葉植物セット ¥800 / アバター：ビジネススーツ ¥1,500 / ゴールドテーマ ¥2,000（見た目のみ、実際のテーマ変更処理なし） / 理想の仕事部屋 ¥3,000 / エルゴノミクスチェア ¥5,000 / コンパクトカー ¥30,000 / 仮想世界の土地 ¥50,000 / 高級住宅（仮想）¥100,000。
buyItem: 残高<価格なら Error「残高不足です（あと ¥X 必要です）」。成功時は purchases 挿入＋transactions に ref_key='purchase:{purchaseId}', amount=-price, type=purchase を記録。同一商品の複数回購入可（所有×N表示）。

## 12. ヘルスケア疑似連携（simulateHealth）

- 入力検証: steps 0〜200,000 整数、runKm 0〜200、sleepHours 0〜24
- health_sim 単一行（id=1）に sim_date=today で上書き保存。当日の kind='health' かつ status≠'done' かつ target_km NOT NULL のクエストについて、runKm>=targetKm のものだけを done 化し入金（ref_key='quest:{id}:complete' で再更新時の再入金なし）
- 歩数と睡眠は保存・表示のみで判定には一切使われない
- createHealthQuest: targetKm 0.1〜50、reward=round(km×500)、minutes=max(5, round(km×10))、goal_id=null
- getState は sim_date≠today の場合 health を全て0で返す
- 画面には「実際のヘルスアプリとは連携していません。手入力の疑似データです」と明示

## 13. サンプルデータ（seedDemo）

目標0件時のみ実行（既存目標があれば created:false）。profile=（デモユーザー, 「プログラミング初学者。平日は大学の授業がある」, dailyMinutes=45）。目標=（「世界で活躍するエンジニアになりたい」, 技術・キャリア, deadline='')＋通常の buildBreakdown。クエスト=pickQuests（技術， normal, 45, dayIndex）の最大4件。

## 14. アクション一覧（16件）

getState（全状態取得、transactions は新しい順200件まで）/ saveProfile / createGoal（作成＋分解） / updateGoalStatus（active|done|archived） / deleteGoal（クエストも削除、取引履歴は保持） / generateTodayQuests / addCustomQuest / startQuest（todo→active） / completeQuest（done化＋入金、既 done なら deposited:0 / already_completed:true） / skipQuest（ペナルティなし） / startTwoMinute / createHealthQuest / simulateHealth / buyItem / seedDemo / resetDemo（全テーブル削除）。
冪等性: deposit() は ref_key 既存チェック後に挿入し、ref_key に UNIQUE 制約。

## 15. デザイントークン（theme.css、Tailwind v4）

フォント .font-display（残高・タイマー・金額用）= 'Hiragino Kaku Gothic ProN', 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', sans-serif。
文字サイズ: xs 12/16, sm 14/20, base 16/24, lg 18/28, xl 20/28, 2xl 24/32, 3xl 30/36, 4xl 36/40, 5xl 48/52。
ライト: --bg #efeee8, --surface #ffffff, --surface-2 #f6f5ee, --text #1b1b16, --dim #8b8b80, --border #e6e4d8, --accent #0b8a5f, --gold #9a8a56, --gold-soft #efead6, --navy #171713, --navy-2 #26261f, --olive-1 #d9cea4, --olive-2 #a99b6b, --olive-3 #857748, --danger #b3261e, --radius 20px。
ダーク（prefers-color-scheme）: bg #121210, surface #1e1e1a, text #f2f1ea, accent #3ec98f, gold #c2b078, olive-1/2/3 #6b6040/#574e33/#453e29 等。
DONUT_COLORS = [#9a8a56, #12b76a, #2fb3a6, #d9cea4, #7a9e7e, #c2b078, #5b8def, #b5654d]。
角丸の実例: 通帳カード下の白シート rounded-t 24px、全体の基本 radius 20px。
アニメーション: lb-deposit-pop 0.45s、lb-coin-rise 0.5s、lb-fade-up 0.35s、lb-shine 0.9s、lb-spin-slow 26s（現行UIの使用箇所は fade/pop/rise 中心）。prefers-reduced-motion で無効化。
デザインの参照元: BookBank（ayame-inc.jp/products/bookbank）の通帳ビュー/口座一覧の構成（ゴールドグラデーション＋中央残高＋白シート、ドーナツグラフ、浮いたピル型タブバー）を参考に再構成したもの。ピクセル単位の対応は未検証。

## 16. 仕様と実装の乖離・既知の問題（known-issues の素材）

1. タイマー内2分完了が元クエストの満額入金になる（行ボタンの¥30経路と不整合）。FocusTimer の onFinish が種別を区別しない実装上の帰結と推定され、設計意図ではない可能性が高い
2. スキル解放は表示導出のみで、クエスト生成・達成をブロックしない
3. startTwoMinute の既存チェックが quest_date を絞らないため、過去日の2分クエストが返り今日のリストに出ない可能性がある（コードからの推論、実操作未検証）
4. カスタムクエストにファーミング防止がない（上限・逓減なし）。テンプレートも force 追加で無制限に再出現し各行入金可能
5. ストア「ゴールドテーマ」は購入しても実際のテーマ変更処理がない（ラベルのみ）
6. 進捗の分母に過去日の未完了クエストが入るため、進捗が停滞して見えることがある
7. focus モードは high と同一（クライアントで変換）
8. ヘルス疑似の歩数・睡眠は表示のみで判定に使われない
9. generatedBy 表記が旧DBと現行ソースで異なる（現行ソース「自動生成」が正）
10. 読み込みエラー時の表示は再読み込みボタンのみで最小限
11. deleteGoal はクエストを削除するが transactions は保持する（銀行履歴として残る、設計上の意図）
12. タイマーを開いたまま日付を跨ぐ場合やバックグラウンド遷移時の interval 継続など、長時間タイマーの実機挙動は未検証

## 17. 再現で保持すべき原則

- 台帳方式（残高=取引合計）を単一列の残高更新に変えない。ref_key 方式（quest:{id}:complete / purchase:{id}）を維持
- 報酬固定額テーブルと具体額（1km=¥500、2分スタート¥30、模試¥3,000 等）を勝手に平準化・式化しない。変更する場合は版を分けて明記
- 疑似である旨の表示（ヘルスケア疑似データの注意書き、実 HealthKit / Health Connect 未接続）を維持し、接続済みと誤認させない
- エネルギーモード切替で既存の今日のクエストを削除しない（force=false は既存がある目標をスキップ）
- 1日上限なし・追加バッチのローテーション仕様を維持
- 架空資産の換金不可、ガチャなし、スキップ/休息にペナルティなし、を維持

## 18. 未確認事項（推測で埋めない）

- 対象 GitHub リポジトリ（Expo / React Native 既存環境 mobile/）の実ファイル構成・ライブラリバージョンは未確認。Codex がローカルで確認する前提を資料に明記する
- BookBank 参考画像と現行 UI のピクセル単位の対応は未検証
- ダークモードの実表示、システムフォントの端末差は未確認
- 全カテゴリの L3〜L7 固定文・domains の完全転記は未取得（第6節の注意参照）
- 現行デモのソースコード一式は、ホスト型 Web アプリの実行環境からはファイル一式として取り出せない。本資料群はその代替として、実測に基づく再現仕様・疑似コード・デザイントークン・サンプル JSON を提供する（original-demo/ に理由を明記）
