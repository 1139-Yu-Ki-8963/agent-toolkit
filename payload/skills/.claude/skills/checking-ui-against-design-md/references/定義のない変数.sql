-- 案が使う CSS の変数のうち、変数の一覧にも案の中の定義にもない名前を、案ごとに出す。入力「案」は案の文の配列、「定義」は CSS の変数の一覧の名前の配列。merge-findings.js の undefinedVars が渡して流し、名前のある案を外す。結果は案の順の配列で、1 件はその案の定義のない名前(使う順、重なりなし)の配列
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('案'), ('定義');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 案 AS SELECT e.key AS i, e.value AS 文 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '案';
CREATE TABLE 定義 AS SELECT e.value AS 名 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '定義';
-- 案が変数を加えて使う直しを、定義のない変数としないため、案の中で「--名前:」と定義している名前を集める
CREATE TABLE 自分 AS SELECT a.i, n.value AS 名 FROM 案 a, json_each(全部の語('(?<![\w-])(--[A-Za-z0-9_-]+)\s*:', a.文)) n;
-- 案が使う CSS の変数の名前だけを取り出すため、var( のあとの名前を読む
CREATE TABLE 使う AS SELECT a.i, n.value AS 名, min(n.key) AS k FROM 案 a, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', a.文)) n GROUP BY a.i, n.value;
CREATE TABLE ない AS SELECT i, 名, k FROM 使う u WHERE 名 NOT IN (SELECT 名 FROM 定義) AND NOT EXISTS (SELECT 1 FROM 自分 o WHERE o.i = u.i AND o.名 = u.名);
CREATE INDEX ないの索引 ON ない(i);
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(json((SELECT json_group_array(名 ORDER BY k) FROM ない n WHERE n.i = a.i)) ORDER BY a.i) FROM 案 a);
