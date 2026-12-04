# 認証と利用者別データ境界

2026-12-04 JST。実装は `mobile/src/services/auth-session.ts`、`auth.ts`、`lib/supabase.ts`、`data/scope.ts`、`data/database.native.ts`、`features/life-bank/state.tsx`。関数の厳密な型は `docs/17-backend-interface.md` §§11–12。

## 認証のライフサイクル

`createAuthController` が `loading` / `guest` / `authenticated` / `error` を一か所で管理する。`restoreAuthState()` は Supabase の保存セッションを取得し、`getUser()` で確認する。購読は `subscribeAuthState(listener)` が解除関数を返す。既存 `signInWithGoogle()` は S256 PKCE と既存 redirect `dabblepeace-lifebank://auth-test` を維持し、ブラウザ取消時は `null`。`signOut()` はローカルセッションを破棄し guest に戻す。`refreshAuthState()` と Supabase の変更イベントが更新・失効を伝える。復元/更新/ログアウトの遅い応答は新しい認証イベントを上書きしない。ログや文書に秘密トークンを出さない。

Native の Supabase client は既存 `expo-secure-store` へ保存し、`persistSession` と `autoRefreshToken` を有効化する。`AppState` が active で `startAutoRefresh`、非 active で `stopAutoRefresh`。Web 側は従来どおり永続保存なし。接続情報がない場合、復元は安全に guest へ進み、Google ログインには既存の接続情報エラーが返る。ゲストの SQLite 機能は Supabase を要しない。実セッションの保存容量、アプリ停止/再起動、失効動作は端末・ライブ接続で未検証。

## 所有者と移行

`userScope(id)` は UUID だけを受け、DB ファイル名にメールや表示名を使わない。guest は従来の `life-bank.db`、認証者は `life-bank-user-{uuid}.db`。各ファイルに同じ6表を持ち、v1→v2 はそのファイル内の `quests.completion_type` 追加/再分類のみ。旧 guest 行を自動移転・複製・削除しないため、ゲストとして再入場すると旧データに戻る。A→B→A でも A/B の目標、台帳、購入、疑似健康は別ファイルのまま。SQLite ファイルそのものは暗号化していない。端末 OS のアプリ領域の保護に依存する。

起動 `DatabaseGate` は認証復元後の領域 DB を開く。`LifeBankProvider` は変更イベントで旧 `LifeBankService` を `dispose()`、メモリの表示・通知・busy を消し、新領域を `load()`。`read` / `run` / `reload` は世代番号で旧非同期結果を破棄する。既に開始した古い DB 操作は旧ファイル内で完了し得るが、新領域には移らない。`LifeBankScopeError.code='scope-inactive'` は破棄済みサービスへの新操作に返る。失敗時は新領域の読み込みエラー表示と再試行に進む。認証確認に失敗した場合は `error` 状態を出し、保護された別ユーザー DB を表示せず guest の領域を開く。

## セキュリティ前提と未決事項

一時 SQLite と注入認証モックで guest/A/B、再開、無効 UUID、購読解除、古い応答を検証した。実 OAuth・失効したサーバー側セッション・端末間同期・Supabase RLS はテストしていない。ローカルファイル分離は同一端末内のアプリ UI からの誤表示を防ぐ境界であり、端末を取得した第三者に対する保存時暗号化ではない。`expo-secure-store` の実セッション長が端末上限を超えるかは live 接続で確認する。ゲストデータをログインした利用者へ譲渡する UX と方針、端末共有時の旧ユーザーファイル削除方針は製品判断待ち。現状は非破壊を優先して両方とも自動処理しない。
