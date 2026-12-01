# 05 画面遷移図とユーザーフロー

- 文書種別：画面遷移図・ユーザーフロー（現行デモの実挙動の再現仕様）
- 作成日：2026-12-01
- 唯一の正：`reference/original-demo/ANALYSIS.md`。現行デモに存在しない画面（オンボーディング、ログイン等）は遷移図に含めない。旧設計資料（`~/workspace/life-bank/docs/08-screen-flow.md`）の S-01〜S-13 は将来構想であり、本書とは別物である。
- 画面ID は `docs/03-screen-specifications.md` と対応する（SCR-01〜06、OVL-01〜02）。

## 1. 全体遷移図

現行デモは下部固定のピル型タブバーで 6 画面を切り替えるタブ型であり、画面間の階層遷移はほぼ存在しない。モーダルとトーストがオーバーレイとして重なる。

```mermaid
flowchart TD
    LOAD["起動 / 読み込み中<br/>『LIFE BANK を読み込み中…』"] -->|getState 成功| HOME
    LOAD -->|読み込みエラー| ERR["再読み込みボタンのみ表示"]
    ERR -->|再読み込み| LOAD

    subgraph TABS["タブ画面（下部ピル型タブバーで相互に切替）"]
        HOME["SCR-01 通帳<br/>(home)"]
        QUESTS["SCR-02 クエスト<br/>(quests)"]
        BANK["SCR-03 口座<br/>(bank)"]
        SKILLS["SCR-04 スキル<br/>(skills)"]
        STORE["SCR-05 ストア<br/>(store)"]
        MORE["SCR-06 設定<br/>(more)"]
    end

    HOME -->|"クエストを見る / すべてのクエストを見る"| QUESTS
    HOME -->|"口座明細を見る"| BANK
    HOME -->|"目標カードをタップ"| SKILLS
    HOME -->|"クエスト行: タイマーを開く / 2分"| TIMER
    QUESTS -->|"タイマーを開く / 2分"| TIMER["OVL-01 集中タイマー"]
    TIMER -->|"完了して達成"| TOAST["OVL-02 入金トースト<br/>（3,400ms で自動消去）"]
    QUESTS -->|"達成ボタン"| TOAST
    QUESTS -->|"ヘルス疑似判定で達成"| TOAST
    STORE -->|"購入（支出のためトーストは出ない）"| STORE
```

補足：

- タブ間の移動はすべて下部タブバーでも可能。上図の矢印はタブバー以外に用意された導線のみを示す。
- OVL-02 は画面遷移を伴わず、表示中も背後の画面操作の可否は現行デモの実測値なし（再現時に視覚確認で合わせる）。

## 2. 初回起動 → 目標設定

現行デモにオンボーディングや初期設定ウィザードは存在しない。初回は空状態の通帳が開き、目標設定は SCR-06（設定）で行う。目標 0 件時はサンプルデータ投入も選べる。

```mermaid
flowchart TD
    A["アプリ起動"] --> B["getState 取得"]
    B --> C{"目標が 1 件以上ある？"}
    C -->|"ある"| D["SCR-01 通帳（通常表示）"]
    C -->|"ない"| E["SCR-01 通帳（目標別口座に空状態カード）"]
    E --> F["SCR-06 設定へ移動"]
    F --> G{"進め方"}
    G -->|"自分で作る"| H["新規目標フォームに入力"]
    G -->|"サンプルで試す"| I["『サンプルデータで試す』<br/>（目標 0 件時のみ表示）"]
    I --> J["seedDemo 実行"]
    H --> K["『目標を作成する』"]
```

手順：

1. アプリを起動すると「LIFE BANK を読み込み中…」が表示され、getState で全状態を取得する。
2. 目標が 0 件の場合、SCR-01 の目標別口座の位置に空状態カードが表示される。
3. ユーザーは下部タブバーから SCR-06（設定）を開く。
4. 自分で作る場合は新規目標フォーム（タイトル max 80 文字、分野 select 6 種、期限は任意）に入力する。サンプルで試す場合は「サンプルデータで試す」を押す（目標 0 件時のみ表示される）。
5. seedDemo を実行すると、profile（デモユーザー、能力メモ「プログラミング初学者。平日は大学の授業がある」、dailyMinutes=45）、目標（「世界で活躍するエンジニアになりたい」、技術・キャリア）、分解、今日のクエスト最大 4 件が一括で投入される。既存目標がある場合は created:false で何も起きない。

## 3. 目標設定 → 分解生成

分解は実 AI ではなく、サーバー側の決定論テンプレート（buildBreakdown）で即時に生成される。生成中の画面や承認ステップは存在しない。

```mermaid
flowchart TD
    A["SCR-06 新規目標フォーム"] -->|"『目標を作成する』"| B["createGoal"]
    B --> C["buildBreakdown<br/>入力: タイトル / カテゴリ / abilityNote"]
    C --> D["LEVEL1〜10 と skills 5 件を生成<br/>（L3〜L7 はカテゴリ別 PLANS の固定文）"]
    D --> E["goals.breakdown に JSON 保存"]
    E --> F["今日のクエストを生成<br/>（pickQuests、最大 4 件）"]
    F --> G["SCR-01 / SCR-02 にクエスト表示<br/>SCR-04 で分解結果を確認可能"]
```

手順：

1. SCR-06 の新規目標フォームで「目標を作成する」を押すと createGoal が呼ばれる。
2. buildBreakdown が目標タイトル、カテゴリ、profile の abilityNote を入力に分解を生成する。abilityNote は breakdown JSON に保存・表示されるだけで、文面生成には使われない（現行仕様）。
3. LEVEL1 は「『{title}』を実現し、努力が資産と自信に変わる人生」、LEVEL2 はタイトルそのまま、LEVEL3〜7 はカテゴリ別 PLANS の固定文、LEVEL8 は固定「今日のクエストを1つ以上達成する」、LEVEL9 は固定「2〜5分で終わる最小の行動から始める」、LEVEL10 はそのカテゴリの quests[0].title。skills はカテゴリの domains 5 件を線形鎖（requires=直前の domain 名）で生成する。未知カテゴリは「その他」にフォールバックする。
4. 生成物は goals.breakdown に JSON 文字列で保存され、続けて今日のクエストが生成される。

## 4. 計画の確認（スキル画面）

計画の確認は SCR-04 で行う。現行デモに計画の編集・承認フローは存在しない（分解結果は表示専用）。

```mermaid
flowchart TD
    A["SCR-01 目標カードをタップ<br/>または下部タブから SCR-04"] --> B["SCR-04 スキル"]
    B --> C["目標選択ピルで目標を切替"]
    C --> D["スキルツリー（縦型・線形）<br/>状態バッジ / 関連クエスト done・total / 前提名 / ProgressBar"]
    C --> E["『目標の10段階分解』<br/>LEVEL1〜10 カード＋abilityNote の注記"]
```

手順：

1. SCR-01 の目標カードをタップすると、その目標が選択された状態で SCR-04 が開く。下部タブから直接開くこともできる。
2. 目標選択ピル（横スクロール）で対象目標を切り替える。
3. スキルツリーで進捗を確認する。状態バッジはクライアント側の表示導出（習得済み=緑 / 取り組み中=gold / 次はここ=navy / 未解放=グレー）であり、未解放でもクエストの生成・達成はブロックされない。
4. 「目標の10段階分解」で LEVEL1〜10 の文面と、分解時に保存された abilityNote の注記を確認する。

## 5. クエスト生成

```mermaid
flowchart TD
    A{"生成のきっかけ"} -->|"目標の作成時"| B["createGoal 内で生成"]
    A -->|"エネルギーモード切替"| C["generateTodayQuests（force=false）"]
    A -->|"『＋ タスクを追加』"| D["generateTodayQuests（force=true）"]
    C --> E{"今日すでにクエストがある目標はスキップ"}
    D --> F["startOffset=既存件数で別バッチを常に追加"]
    B --> G["pickQuests"]
    E --> G
    F --> G
    G --> H["1 目標あたり最大 4 件<br/>予算 budget=max（10, dailyMinutes）分<br/>回転 shift=dayIndex＋startOffset でテンプレートをローテーション<br/>予算内で貪欲に詰め、micro が無ければ先頭に 1 件差し込む"]
    H --> I["SCR-01（先頭 3 件）/ SCR-02（一覧）に表示"]
```

手順：

1. 生成は 3 経路ある：目標作成時、エネルギーモード切替時（force=false）、「＋ タスクを追加」押下時（force=true）。
2. force=false では、今日すでにクエストがある目標はスキップされる。既存の今日のクエストが削除されることは決してない。
3. force=true では startOffset=既存件数としてローテーションをずらし、別バッチが常に追加される。1 日の上限はない。
4. pickQuests は 1 目標あたり最大 4 件を、予算（max(10, dailyMinutes) 分）の範囲でテンプレートから貪欲に選ぶ。回転 shift は dayIndex（YYYYMMDD 数値 % 7）＋ startOffset で、generateTodayQuests 経由ではさらに + goal.id が加わる。
5. rest モードの場合はカテゴリ無関係の固定 2 件（休息 10 分 ¥50 / 明日の一歩 3 分 ¥30）のみが生成される。focus モードはクライアント側で high に変換されてから送られる。

## 6. クエスト開始

```mermaid
flowchart TD
    A["SCR-01 / SCR-02 の QuestRow"] --> B{"開始方法"}
    B -->|"『開始する』"| C["startQuest<br/>status: todo → active"]
    B -->|"『タイマーを開く』"| D["OVL-01 が開く<br/>（開いた瞬間にカウントダウン開始）"]
    B -->|"『2分』（minutes>2 かつ kind≠start2 の行のみ）"| E["startTwoMinute で別クエストを作成<br/>（2分 / ¥30 / kind=start2）"]
    E --> D
    C --> F["SCR-01 の『次にやること』選定対象に残る<br/>（todo / active が対象）"]
```

手順：

1. 「開始する」を押すと startQuest が呼ばれ、クエストの status が todo → active になる。画面遷移は伴わない。
2. 「タイマーを開く」を押すと OVL-01 が当該クエストで開き、その瞬間からカウントダウンが始まる（第 11 節）。
3. 「2分」を押すと startTwoMinute が「2分スタート:{元title}」という別クエスト（minutes=2、reward=¥30、kind=start2）を作成し、その複製で OVL-01 が開く。同タイトルの既存があれば全日付横断で再利用される。
4. SCR-01 の「次にやること」（Next Action）は todo/active のクエストから、kind rank（micro/start2=0、normal=1、health=2）昇順、同順位は minutes 昇順で先頭 1 件が選ばれる。

## 7. クエスト達成 → 入金 → トースト

```mermaid
sequenceDiagram
    participant U as ユーザー
    participant C as クライアント
    participant S as サーバー
    U->>C: 「達成」を押す（または OVL-01 で完了）
    C->>S: completeQuest（questId）
    S->>S: 既に done なら deposited:0 / already_completed:true で即時リターン
    S->>S: status を done にし、deposit（ref_key='quest:{id}:complete' の存在チェック＋UNIQUE 制約）
    S-->>C: 入金額と最新状態
    C->>U: OVL-02 入金トースト（緑円✓＋『N円 入金しました』＋タイトル、3,400ms で自動消去）
    C->>U: 残高・本日の収入・目標進捗が更新された表示
```

手順：

1. ユーザーが QuestRow の「達成」を押す（タイマー経由の完了も同じ経路に合流する）。
2. completeQuest がクエストを done 化し、quests.reward と同額を deposit する。報酬は計算式ではなく固定額テーブル（PLANS の reward）のコピーである。
3. 二重入金は三重に防止される：completeQuest の done 早期リターン、deposit の ref_key 存在チェック、transactions.ref_key の UNIQUE 制約。
4. 入金が発生した場合のみ OVL-02 が表示される。既に done のクエストを再度「達成」しても入金もトーストも発生しない。
5. 残高は transactions.amount の合計で都度算出されるため、入金と同時に SCR-01 の残高・白シートの集計・SCR-03 の集計がすべて整合して更新される。

## 8. 口座の確認

```mermaid
flowchart TD
    A["下部タブ / SCR-01『口座明細を見る』"] --> B["SCR-03 口座"]
    B --> C["口座一覧カード<br/>ドーナツ（分野別）＋中央に総資産・入金件数"]
    B --> D["2×2 集計<br/>本日 / 週間 / 月間 / 年間収入"]
    B --> E["累計獲得 / 仮想ストア支出 / 1日の最高収入"]
    B --> F["資産推移<br/>直近 14 日の累積残高バー"]
    B --> G["分野・目標別の獲得"]
    B --> H["入出金履歴<br/>（新しい順、最大 200 件）"]
```

手順：

1. 下部タブの bank、または SCR-01 の「口座明細を見る」から SCR-03 を開く。
2. 口座一覧カードで総資産（= transactions 合計）と分野別ドーナツ、期間別の収入集計を確認する。
3. 資産推移は直近 14 日の累積残高を自前バーチャートで表示する。
4. 入出金履歴は ↓入金（gold-soft）/ ↑支出、label、日時（M/D HH:mm）、category、±金額（緑 / 赤）で表示され、getState が新しい順 200 件までを返す。

## 9. 目標進捗の確認

```mermaid
flowchart TD
    A{"確認場所"} -->|"SCR-01 目標別口座"| B["目標カード<br/>done/total、期限、獲得額、%、ProgressBar"]
    A -->|"SCR-04 スキル"| C["スキルツリー<br/>スキル別 done/total と状態バッジ"]
    B -->|"カードをタップ"| C
```

手順：

1. SCR-01 の目標カードで、目標ごとの done/total、期限、その目標で獲得した金額、達成率 % と ProgressBar を確認する。
2. 進捗はサーバーが**全日付**のクエストを集計して算出する（total=全件数、done=status='done' の件数、earned=done クエストの reward 合計。% = total>0 ? round(done/total×100) : 0）。日次リセットではないため、過去日の未完了クエストも分母に入る（現行仕様。停滞して見えることがある点は known-issues 参照）。
3. 目標カードをタップすると SCR-04 でスキル単位の内訳を確認できる。スキル進捗も skill 名が一致するクエストの done/total（全日付）である。

## 10. 計画の変更（目標ステータス変更・削除）

計画の文面そのものを編集する機能は現行デモに存在しない。変更にあたる操作は SCR-06 の目標管理（ステータス変更と削除）と、プロフィール変更のみである。

```mermaid
flowchart TD
    A["SCR-06 設定"] --> B{"目標管理の操作"}
    B -->|"達成にする"| C["updateGoalStatus → status=done"]
    B -->|"アーカイブ"| D["updateGoalStatus → status=archived"]
    B -->|"進行中に戻す"| E["updateGoalStatus → status=active"]
    B -->|"削除（2 段階確認）"| F["deleteGoal<br/>目標とそのクエストを削除"]
    F --> G["transactions は保持される<br/>（残高・銀行履歴は変わらない）"]
    A --> H["プロフィール保存（saveProfile）<br/>名前 / 能力メモ / 1日の使用可能分"]
    A --> I["データリセット（2 段階確認）<br/>resetDemo で全テーブル削除"]
```

手順：

1. SCR-06 の目標管理で、各目標に「達成にする」「アーカイブ」「進行中に戻す」「削除」が用意されている。いずれも updateGoalStatus / deleteGoal を呼ぶ。
2. 削除は 2 段階確認のうえ deleteGoal が実行され、目標とそのクエストが削除される。transactions は銀行履歴として保持されるため、残高と SCR-03 の履歴は変わらない（設計上の意図）。
3. プロフィールの変更は saveProfile で保存される。1 日の使用可能分（dailyMinutes）は次回以降のクエスト生成の予算に影響する。abilityNote は分解の文面生成には使われないため、変更しても既存の分解は変わらない。
4. データ管理のリセットは 2 段階確認のうえ resetDemo が全テーブルを削除し、初期状態に戻る。

## 11. 集中タイマーの利用（2 経路を区別する）

OVL-01 の完了経路は 2 つあり、報酬の扱いが異なる。**タイマー内の 2 分完了は元クエストの満額が入金される**のが現行挙動であり、行ボタンの「2分」（¥30 の別クエスト経路）とは不整合である（ANALYSIS 第16節-1。再現時の扱いは known-issues に従うこと。本書は現行挙動をそのまま記録する）。

```mermaid
flowchart TD
    A["QuestRow『タイマーを開く』"] --> B["OVL-01 開く<br/>total = minutes × 60 秒<br/>開いた瞬間 running=true、1 秒 interval でカウントダウン"]
    B --> C{"ユーザーの操作"}
    C -->|"一時停止 / 再開"| B
    C -->|"閉じる"| D["進捗を破棄して元の画面へ<br/>（サーバー保存なし、タイマーはメモリのみ）"]
    C -->|"経路A: 最後まで完了"| E["『達成して報酬を受け取る』が活性化<br/>（remaining>0 の間は disabled）"]
    E -->|"押下"| F["completeQuest<br/>元クエストの通常報酬（満額）を入金"]
    C -->|"経路B: 『2分だけやる』"| G["twoMin=true<br/>（制限時間は元の total のまま短縮されない）"]
    G -->|"elapsed >= 120 秒"| H["『2分達成で記録』が活性化"]
    H -->|"押下: onFinish（quest, true）"| I["finishTimer は引数を区別せず<br/>元クエストを通常報酬（満額）で completeQuest"]
    F --> J["モーダルが閉じ、OVL-02 表示"]
    I --> J
```

手順（経路A：通常完了）：

1. 「タイマーを開く」で OVL-01 が開き、total = quest.minutes × 60 秒のカウントダウンが即時開始する。残り時間は MM:SS で 60px 表示され、経過率プログレスバー（gold、1 秒 transition）が進む。
2. 一時停止 / 再開はトグルで切り替える。
3. 「達成して報酬を受け取る」は remaining>0 の間 disabled で、タイマーが完了して初めて押せる。押下で completeQuest が呼ばれ、通常報酬が入金されて OVL-02 が表示される。
4. なお QuestRow の「達成」ボタンからは、タイマーを使わずに即時完了できる（併存する別経路）。

手順（経路B：タイマー内 2 分）：

1. OVL-01 内で「2分だけやる」を選ぶと twoMin=true になる。制限時間は元の total のままで、2 分に短縮はされない。
2. 経過 120 秒で「2分達成で記録」が活性化する。
3. 押下すると onFinish(quest, true) が呼ばれるが、App.finishTimer は引数を区別しないため、元クエストが**通常報酬（満額）**で completeQuest される。これが現行挙動である。
4. 対して行ボタンの「2分」は startTwoMinute で ¥30 の別クエストを作る経路であり、両者は別物として区別する（第 6 節参照）。

## 12. 架空資産の使用（ストア購入）

```mermaid
flowchart TD
    A["SCR-05 ストア"] --> B["残高ピルで残高を確認"]
    B --> C{"商品カードの『購入する』"}
    C -->|"残高不足"| D["ボタンが disabled<br/>（押せる状態でも buyItem が<br/>『残高不足です（あと ¥X 必要です）』を返す）"]
    C -->|"残高が足りる"| E["buyItem"]
    E --> F["purchases に挿入"]
    F --> G["transactions に記録<br/>ref_key='purchase:{purchaseId}'、amount=-price、type=purchase"]
    G --> H["残高（台帳合計）が減り<br/>『所有中×N』と所有アイテム一覧が更新される"]
```

手順：

1. SCR-05 で残高ピルと 2 列グリッドの商品カード（固定 8 件）を見る。残高不足の商品は購入ボタンが disabled になる。
2. 「購入する」で buyItem が呼ばれ、purchases への挿入と transactions への支出記録（amount=-price）が行われる。残高は台帳合計のため自動的に減る。
3. 同一商品は複数回購入でき、「所有中×N」と所有アイテム一覧に反映される。
4. 購入は支出のため OVL-02（入金トースト）は表示されない。
5. 「ゴールドテーマ」（¥2,000）は購入しても実際のテーマ変更処理がない（ラベルのみ。現行仕様）。

## 13. ヘルスケア疑似判定

実 HealthKit / Health Connect には接続していない。手入力の疑似データで、距離クエストの達成判定と入金の流れだけを再現する。

```mermaid
flowchart TD
    A["SCR-02 ヘルスケア疑似セクション"] --> B["歩数 / 走行距離 / 睡眠時間を手入力"]
    B --> C{"事前準備（任意）"}
    C -->|"距離クエストの作成"| D["createHealthQuest<br/>targetKm 0.1〜50、reward=round（km×500）<br/>minutes=max（5, round（km×10））、goal_id=null"]
    D --> E["simulateHealth を実行"]
    C -->|"既存のヘルスクエストがある"| E
    E --> F["入力検証: steps 0〜200,000 整数<br/>runKm 0〜200、sleepHours 0〜24"]
    F --> G["health_sim（id=1）に sim_date=今日で上書き保存"]
    G --> H{"当日の kind='health' かつ status≠'done'<br/>かつ target_km NOT NULL の各クエスト"}
    H -->|"runKm >= targetKm"| I["done 化し入金<br/>（ref_key により再更新時の再入金なし）"]
    H -->|"runKm < targetKm"| J["未達成のまま"]
    I --> K["OVL-02 表示"]
```

手順：

1. SCR-02 のヘルスケア疑似セクションで歩数・走行距離（km）・睡眠時間を手入力する。画面には「実際のヘルスアプリとは連携していません。手入力の疑似データです」と明示されている（再現時も維持する）。
2. 距離クエストがない場合は createHealthQuest で作成する（reward は 1km = ¥500 の式で算出される数少ない例外）。
3. simulateHealth を実行すると、入力が検証され、health_sim の単一行が今日の日付で上書き保存される。
4. 当日の未完了ヘルスクエストについて、runKm >= targetKm のものだけが done 化し入金される。再度更新しても ref_key により再入金は起きない。
5. 歩数と睡眠は保存・表示のみで、判定には一切使われない。getState は sim_date が今日でない場合、health をすべて 0 で返す。
