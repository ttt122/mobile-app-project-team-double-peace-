# 04 デザインシステム

- 文書種別：デザインシステム（現行デモの実測に基づく再現規約）
- 作成日：2026-12-01
- 唯一の正：`reference/original-demo/ANALYSIS.md` 第15節（theme.css、Tailwind v4）。機械可読な値は `reference/design-tokens.json` を参照。本書に無い数値は「現行デモの実測値なし（再現時に視覚確認で合わせる）」とし、推測で補完していない。
- 再現先：React Native / Expo。px は原則 dp として読み替える。

## 1. 基本方針

- **個々の画面で独自に配色・余白・角丸を設定せず、本書の共通トークンを必ず使う。** 画面側で色コードを直書きしない。RN ではトークンを 1 か所（例：`src/theme/tokens.ts`）に集約し、全コンポーネントがそこを参照する。
- デザインの参照元は BookBank（ayame-inc.jp/products/bookbank）の通帳ビュー / 口座一覧の構成（ゴールドグラデーション＋中央残高＋白シート、ドーナツグラフ、浮いたピル型タブバー）を参考に再構成したもの。ピクセル単位の対応は未検証であり、本書の実測トークンが正である。
- 本体幅は max-width 430px（スマホ幅固定）。外側背景はライト #e3e2d8 / ダーク black。アプリ内の背景トークン `--bg` とは別である点に注意する。

## 2. カラーパレット

### 2.1 ライトモード（実測・全変数）

| トークン | 値 | 主な用途（現行デモの実態） |
|---|---|---|
| --bg | #efeee8 | アプリ内背景 |
| --surface | #ffffff | カード・白シートの面 |
| --surface-2 | #f6f5ee | 副次の面 |
| --text | #1b1b16 | 本文 |
| --dim | #8b8b80 | 補足テキスト、未解放などのグレー表現 |
| --border | #e6e4d8 | 罫線 |
| --accent | #0b8a5f | 緑。達成・習得済み、入金の金額表示 |
| --gold | #9a8a56 | 基調色。価格、取り組み中、プログレスバー |
| --gold-soft | #efead6 | 淡い gold の面。選択中タブ背景、達成ボタン、入金アイコンの地 |
| --navy | #171713 | 濃色ピル（タイマーを開く）、「次はここ」 |
| --navy-2 | #26261f | navy の副次 |
| --olive-1 | #d9cea4 | 通帳カードのグラデーション（明） |
| --olive-2 | #a99b6b | 通帳カードのグラデーション（中、55% 地点） |
| --olive-3 | #857748 | 通帳カードのグラデーション（暗） |
| --danger | #b3261e | エラー、支出の金額表示（赤） |

### 2.2 ダークモード（実測分のみ）

prefers-color-scheme で自動的に切り替わる。実測されている変数は以下のみであり、surface-2 / dim / border / gold-soft / navy / navy-2 / danger のダーク値は**現行デモの実測値なし**（再現時はライト値との対応を見ながら視覚確認で合わせ、決めた値をトークンに追加して版管理する）。

| トークン | 値 |
|---|---|
| bg | #121210 |
| surface | #1e1e1a |
| text | #f2f1ea |
| accent | #3ec98f |
| gold | #c2b078 |
| olive-1 | #6b6040 |
| olive-2 | #574e33 |
| olive-3 | #453e29 |

### 2.3 ドーナツグラフの色（DONUT_COLORS、固定順）

`[#9a8a56, #12b76a, #2fb3a6, #d9cea4, #7a9e7e, #c2b078, #5b8def, #b5654d]`

分野の並び順にこの配列を先頭から割り当てる。画面側で独自色を足さない。

### 2.4 グラデーション

- 通帳カード：`linear-gradient(160deg, olive-1 → olive-2 55% → olive-3)`。RN では再現可能なグラデーション実装（例：expo-linear-gradient 等、既存環境にあるもの優先）で角度 160deg・中間点 55% を再現する。
- ドーナツグラフ：分野別に conic-gradient で描画。RN には conic-gradient が無いため、SVG の円弧セグメント等で等価に描く（描画手段は実装側の選択でよいが、色順・比率の意味は変えない）。

## 3. タイポグラフィ

- フォントは Web フォントを読まずシステムフォントのみ。
- `.font-display`（残高・タイマー・金額表示用）：'Hiragino Kaku Gothic ProN', 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', sans-serif。RN ではプラットフォームのシステムフォントで代替し、金額系はこの意図（視認性の高い表示用書体）を維持する。
- サイズトークン（font-size / line-height、px）：

| トークン | サイズ | 行間 | 実測された使用箇所 |
|---|---|---|---|
| xs | 12 | 16 | — |
| sm | 14 | 20 | — |
| base | 16 | 24 | — |
| lg | 18 | 28 | — |
| xl | 20 | 28 | — |
| 2xl | 24 | 32 | — |
| 3xl | 30 | 36 | ストア商品の絵文字アイコン（3xl） |
| 4xl | 36 | 40 | — |
| 5xl | 48 | 52 | — |

- トークン外の実測サイズ：残高 42px、タイマー残り時間 60px、クエストタイトル 13px（bold）、クエスト detail 11px。これらは用途固定の値として扱い、勝手にトークンへ丸めない。
- 使用箇所以外のウェイト対応（どの要素が bold か等）の網羅的な実測値なし。

## 4. スペーシングと角丸

- 角丸：基本 `--radius` 20px。通帳カードに重なる白シートの上側は 24px。ピル型要素（ボタン、タブバー、バッジ、トースト）は完全なピル形状（数値トークンの実測値なし）。
- スペーシング：theme.css に専用スペーシングトークンの定義はない。現行デモの実測寸法は Tailwind v4 の標準スケール（4px 単位）と整合する（例：サムネイル h-14=56px / w-11=44px、ドーナツ h-44/w-44=176px）。RN 再現ではこの 4px 単位スケールを dp として用い、画面ごとの余白・要素間隔の個別値は**現行デモの実測値なし（再現時に視覚確認で合わせる）**。
- 影（box-shadow）の実測値なし。現行デモは影に頼らないフラットな面構成が中心であり、再現時に強い影を足さない。

## 5. コンポーネント規約

### 5.1 カード

- 面は --surface、角丸は基本 20px。通帳カードのみ olive グラデーションを用いる特別なカードであり、他のカードへグラデーションを流用しない。
- 白シート（SCR-01）：--surface の面が通帳カードに重なり、上側の角丸 24px。中に集計ボックス（本日の収入 / 累計獲得 / 今日の達成）を並べる。

### 5.2 ピルボタン（3 種を使い分ける）

| 種別 | 地 / 文字 | 用途（実測） |
|---|---|---|
| gold | gold 系のピル | 「目標を作成する」など主要アクション |
| navy | navy #171713 のピル、白文字想定 | 「タイマーを開く」 |
| gold-soft | gold-soft #efead6 のピル | 「達成」ボタン |

- その他：SCR-01 の通帳カード下には黒半透明のピルボタン（「クエストを見る」「口座明細を見る」）がある（透明度の実測値なし）。
- ボタンの高さ・横パディングの実測値なし（再現時に視覚確認で合わせる）。種別の割当（どの操作がどの色か）は画面仕様書の記述を正とし、画面側で入れ替えない。

### 5.3 QuestRow（クエスト行）

- 左サムネイル 56px × 44px：所要分を表示し、done 時は緑の ✓。
- テキスト：タイトル 13px bold、detail 11px、所要分・skill・種別ラベル、目標名。
- 右端に「+報酬円」。
- 未完了時のボタン群：「開始する」「タイマーを開く」（navy ピル）「達成」（gold-soft ピル）「2分」（minutes>2 かつ kind≠start2 のときのみ）。
- 行の下に「今日はスキップ（ペナルティなし）」。
- 詳細は `docs/03-screen-specifications.md` の SCR-02 を参照。

### 5.4 ProgressBar

- 目標カードとスキルツリーで進捗率を表示する。率はサーバー集計の done/total（全日付対象）であり、表示側で再計算しない。
- バーの色・高さの実測値なし（タイマーの経過バーは gold・1 秒 transition が実測。再現時に視覚確認で合わせる）。

### 5.5 ドーナツグラフ

- 176px × 176px。分野別比率を DONUT_COLORS の順で描く。中央に総資産と入金件数。

### 5.6 浮いたピル型タブバー（下部ナビ）

- 画面下部に固定されたピル型バー。grid 6 列で 6 タブ（home / quests / bank / skills / store / more）を等分する。
- 選択中タブのみ gold-soft 背景。アイコンはインライン SVG の線画（RN では SVG コンポーネントで線画を再現する。画像ファイルは存在しない）。
- バーの寸法・画面端からの浮き量の実測値なし（再現時に視覚確認で合わせる）。

### 5.7 モーダル

- 集中タイマー（OVL-01）が唯一のモーダル。残り時間 60px、経過プログレスバー gold（1 秒 transition）。寸法・余白の実測値なし。

### 5.8 トースト

- 入金トースト（OVL-02）：白いピル、緑の円に ✓、「{N}円 入金しました」＋タイトル。3,400ms で自動消去。

### 5.9 バッジ

- スキル状態バッジ：習得済み=緑（accent）、取り組み中=gold、次はここ=navy、未解放=グレー（dim 系）。導出条件は画面仕様書 SCR-04 のとおりで、表示専用の導出である。

## 6. アイコン方針

- 下部ナビのアイコンはインライン SVG の線画（画像アセットなし）。RN では同等の線画 SVG をコンポーネント化する。
- 絵文字の使用箇所：ストア商品のアイコン（3xl=30px）など一部に絵文字が使われている。現行デモの最終改修で「AI 感のある装飾や絵文字アイコンは数字・所要時間表示へ置換」された経緯があり、クエスト・スキル・目標まわりでは絵文字を使わないのが現行の状態である（ANALYSIS 第1節・改修履歴）。再現時に絵文字を増やさない。
- サムネイルは画像ではなく、所要分テキスト / 頭文字 / ✓ といった文字ベースの表現が中心。

## 7. アニメーション定義

| 名前 | 時間 | 用途の実態 |
|---|---|---|
| lb-deposit-pop | 0.45s | 入金時のポップ演出 |
| lb-coin-rise | 0.5s | 入金時のコイン上昇演出 |
| lb-fade-up | 0.35s | 要素の出現 |
| lb-shine | 0.9s | 光沢演出 |
| lb-spin-slow | 26s | 低速回転（現行 UI の使用箇所は fade / pop / rise が中心） |

- イージングとキーフレームの詳細（開始・終了の transform / opacity 値）は現行デモの実測値なし。再現時は上記の時間だけを固定し、見た目の近さは視覚確認で合わせる。
- prefers-reduced-motion の場合は全アニメーションを無効化する。RN では OS の「視差効果を減らす」設定（AccessibilityInfo / Reanimated の useReducedMotion 等、既存環境で利用可能な手段）に従い、同様に無効化する。
- RN での実装対応方針：Reanimated 等の既存環境にあるアニメーション手段で上記の時間（ms）をそのまま使う。新規ライブラリの追加が必要な場合は、採用理由・Expo Go 互換性・費用を報告してから追加する。

## 8. ダークモード

- OS の配色設定（prefers-color-scheme）に追随し、アプリ内に手動切替はない。RN では useColorScheme 等で OS 設定に追随させる。
- ダークの実測変数は第 2.2 節の 8 変数のみ。未実測の変数は再現時に決めてトークンへ追加し、画面側で個別に決めない。

## 9. TypeScript デザイントークン例

現行デモの実測値を RN で使う形にした例。値の正は `reference/design-tokens.json`。

```ts
// src/theme/tokens.ts — 画面側で色・余白を直書きせず、必ずこのトークンを参照する
export const colors = {
  light: {
    background: "#efeee8", // --bg
    surface: "#ffffff",
    surface2: "#f6f5ee",
    text: "#1b1b16",
    dim: "#8b8b80",
    border: "#e6e4d8",
    accent: "#0b8a5f",
    gold: "#9a8a56",
    goldSoft: "#efead6",
    navy: "#171713",
    navy2: "#26261f",
    olive1: "#d9cea4",
    olive2: "#a99b6b",
    olive3: "#857748",
    danger: "#b3261e",
  },
  dark: {
    background: "#121210",
    surface: "#1e1e1a",
    text: "#f2f1ea",
    accent: "#3ec98f",
    gold: "#c2b078",
    olive1: "#6b6040",
    olive2: "#574e33",
    olive3: "#453e29",
    // surface2 / dim / border / goldSoft / navy / navy2 / danger のダーク値は
    // 現行デモの実測値なし。再現時に決めてここへ追加すること（画面側で決めない）。
  },
} as const;

export const donutColors = [
  "#9a8a56", "#12b76a", "#2fb3a6", "#d9cea4",
  "#7a9e7e", "#c2b078", "#5b8def", "#b5654d",
] as const;

export const typography = {
  fontFamilyDisplay:
    "'Hiragino Kaku Gothic ProN', 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', sans-serif",
  // RN ではシステムフォントに読み替える。サイズ/行間は px = dp。
  sizes: {
    xs: { fontSize: 12, lineHeight: 16 },
    sm: { fontSize: 14, lineHeight: 20 },
    base: { fontSize: 16, lineHeight: 24 },
    lg: { fontSize: 18, lineHeight: 28 },
    xl: { fontSize: 20, lineHeight: 28 },
    "2xl": { fontSize: 24, lineHeight: 32 },
    "3xl": { fontSize: 30, lineHeight: 36 },
    "4xl": { fontSize: 36, lineHeight: 40 },
    "5xl": { fontSize: 48, lineHeight: 52 },
  },
  // 用途固定の実測サイズ（トークンへ丸めない）
  balance: 42,
  timer: 60,
  questTitle: 13,
  questDetail: 11,
} as const;

export const spacing = {
  // 専用トークンは現行デモに存在しない。Tailwind 標準の 4px 単位スケールを dp として使う。
  unit: 4,
} as const;

export const radius = {
  base: 20,
  sheetTop: 24,
  pill: 9999, // ピル形状（数値トークンの実測値なし。完全なピルとして扱う）
} as const;

export const animation = {
  depositPopMs: 450, // lb-deposit-pop
  coinRiseMs: 500, // lb-coin-rise
  fadeUpMs: 350, // lb-fade-up
  shineMs: 900, // lb-shine
  spinSlowMs: 26000, // lb-spin-slow
  depositToastAutoDismissMs: 3400,
  // OS の reduced-motion 設定時は全て無効化する
} as const;
```

## 10. 実測値なし項目の一覧（本書分）

- ダークモードの surface-2 / dim / border / gold-soft / navy / navy-2 / danger
- スペーシングの画面別・要素間の個別値（専用トークン自体が存在しない）
- 影（box-shadow）の値
- ボタンの高さ・横パディング、タブバーの寸法・浮き量、モーダルとトーストの寸法・表示位置
- アニメーションのイージングとキーフレーム詳細（時間のみ実測）
- ProgressBar の色・高さ（タイマーの経過バーは gold が実測）
- フォントウェイトの要素別対応の網羅情報
