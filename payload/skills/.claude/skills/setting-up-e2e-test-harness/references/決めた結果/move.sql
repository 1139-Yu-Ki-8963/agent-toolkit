-- 決めた結果の move の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
-- 後に: 前の版がないの後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 前 AS SELECT 在るか(つなぐ(p, 'e2e/lib/data.ts')) AS 在る, p FROM repo;
CREATE TABLE 行 AS SELECT x.key AS i, x.value AS l FROM 前, json_each(分ける(全文(つなぐ(p, 'e2e/lib/data.ts')), '\r?\n')) x WHERE 在る;
CREATE TABLE 印 AS SELECT (SELECT min(i) FROM 行 WHERE 刈る(l) = '// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──') AS f, (SELECT min(i) FROM 行 WHERE 刈る(l) = '// ── 汎用の DB の操作、ここまで ──') AS t;
CREATE TABLE 欲 AS SELECT 分ける(l, '^export (?:async )?(?:function|const) ([\w$]+)') ->> '$[1]' AS n FROM 行, 印
  WHERE (f IS NULL OR i < f OR (t IS NOT NULL AND i > t)) AND l REGEXP '^export (?:async )?(?:function|const) [\w$]+';
DELETE FROM 欲 WHERE n IN ('addTestUsers', 'removeTestUsers');
CREATE TABLE 移 AS SELECT e.value AS n FROM r, json_each(r.j, '$."移す関数"') e;
CREATE TABLE 中 AS SELECT e.key AS f, e.value AS s, e.id AS o FROM r, json_each(r.j, '$."中身"') e;
CREATE TABLE app AS SELECT coalesce((SELECT s FROM 中 WHERE f = 'lib/services/app-data.ts'), CASE WHEN 在るか(つなぐ(p, 'e2e/lib/services/app-data.ts')) THEN 全文(つなぐ(p, 'e2e/lib/services/app-data.ts')) END, '') AS s FROM repo;
CREATE TABLE 持つ AS SELECT 分ける(x.value, '^export (?:async )?(?:function|const) ([\w$]+)') ->> '$[1]' AS n FROM app, json_each(分ける(app.s, '\r?\n')) x WHERE x.value REGEXP '^export (?:async )?(?:function|const) [\w$]+';
INSERT INTO 候補 SELECT '移す関数', '移す関数(' || ifnull((SELECT group_concat(n, '、') FROM 移), 'なし') || ')が、lib/data.ts の範囲の外の関数(' || ifnull((SELECT group_concat(n, '、' ORDER BY n) FROM 欲), 'なし') || ')と違う', '範囲の外の関数の名前を、すべて並べる' FROM 前 WHERE 在る AND (SELECT json_group_array(n ORDER BY n) FROM 欲) <> (SELECT json_group_array(n ORDER BY n) FROM 移);
INSERT INTO 候補 SELECT '中身', 'lib/services/app-data.ts が、移す関数 ' || n || ' を持たない', n || ' を export する全文を、中身の lib/services/app-data.ts に書く' FROM 欲 WHERE n NOT IN (SELECT n FROM 持つ) ORDER BY n;
INSERT INTO 候補 SELECT '中身', 'パス ' || f || ' が lib/ の外を指す', 'lib/ の下のパスにする' FROM 中 WHERE '/' || f || '/' GLOB '*/../*' ORDER BY o;
INSERT INTO 候補 SELECT '中身', f || ' が、前の版の利用者の関数の名前を持つ', 'addTestUsers を addUser に、removeTestUsers を removeUsers にする' FROM 中 WHERE s REGEXP '\b(?:addTestUsers|removeTestUsers)\b' ORDER BY o;
CREATE VIEW 知らせ(文) AS SELECT '理由: 前の版の data.ts の移し方が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、lib/data.ts と lib/services/app-data.tsを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題 WHERE 終了 = 1);
