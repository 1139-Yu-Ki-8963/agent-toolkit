-- 決めた結果の browsers の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 置 AS SELECT r.j ->> '$."置き場"' AS p, r.j ->> '$."引用"' AS q FROM r;
INSERT INTO 候補 SELECT '引用', '置き場と引用が食い違う', '置き場が「示さない」のときだけ、引用を「なし」にする' FROM 置 WHERE (p = '示さない') <> (q = 'なし');
INSERT INTO 候補 SELECT '置き場', p || ' が、あるフォルダの絶対パスでない', '文書か依頼の文が示す置き場の絶対パスにするか、ないときは「示さない」にする' FROM 置 WHERE p <> '示さない' AND NOT (CASE WHEN substr(p, 1, 1) = '/' THEN 在るか(p) ELSE 0 END);
CREATE VIEW 知らせ(文) AS SELECT '理由: ブラウザの置き場が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、アプリの標準の文書か依頼の文の、ブラウザの置き場を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
