-- 決めた結果の trial の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 要る字(f TEXT, s TEXT, why TEXT);
INSERT INTO 要る字 VALUES ('e2e.config.ts', '../../e2e.config.ts', 'e2e/ の設定を読み込む行'), ('tests/auth.setup.e2e.ts', '../../../lib/auth.setup.e2e.ts', 'ログインの setup を読み込む行'), ('tests/試し-最初の画面.e2e.ts', 'ログインのあとの最初の画面を開ける', '題名「ログインのあとの最初の画面を開ける」のテスト'), ('tests/試し-最初の画面.e2e.ts', 'toHaveURL', '開いた画面の URL の確かめ');
INSERT INTO 候補 SELECT '中身の ' || f, why || 'がない', '「' || s || '」を持つ' || why || 'を書く' FROM 要る字 n, r WHERE instr((SELECT e.value FROM json_each(r.j, '$."中身"') e WHERE e.key = n.f), s) = 0;
CREATE VIEW 知らせ(文) AS SELECT '理由: 実行の方法の確認の決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、準備情報の ログイン.urls.homeUrl と lib/users.mjs の利用者を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
