-- SKILL.md の「e2e フォルダの置き場:」の表を、定義 assets/e2e-layout.json から作る。スキルを作る人だけが使う(スキルの step からは呼ばない)
-- 作る: node scripts/shared/書き出す.mjs tests/表/置き場の表.sql 定義=assets/e2e-layout.json スキル:=<スキルの名前>
-- 比べる: 上に 文書:=<SKILL.md のパス> を加える。終了コードは、0 が表を出したか表が合う、1 が表が定義と違う、2 が引数の誤りか読めない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('定義'), ('スキル');
CREATE TABLE a AS SELECT 中身 AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキル') AS s, (SELECT 値 FROM 値 WHERE 名前 = '文書') AS 道 FROM ファイル WHERE 名前 = '定義';
CREATE TABLE 定(n INTEGER PRIMARY KEY, 行 TEXT);
INSERT INTO 定(行) VALUES ('| 置き場 | 中身 | 持ち主 | このスキルの扱い |'), ('|---|---|---|---|');
INSERT INTO 定(行) SELECT '| `e2e/' || (p.value ->> '$.path') || '` | ' || (p.value ->> '$.what') || ' | ' || (p.value ->> '$.owner') || ' | ' || group_concat(v.value, '、' ORDER BY v.id) || ' |'
  FROM a, json_each(j, '$.places') p, json_each('{"create":"作る","read":"読む","rewrite":"書き換える","delete":"消す"}') v WHERE EXISTS (SELECT 1 FROM json_each(p.value, '$.' || v.key) WHERE value = s) GROUP BY p.key ORDER BY p.key;
-- 文書の表は、行「e2e フォルダの置き場:」のあとから、次の見出しの前まで
CREATE TABLE 字 AS SELECT key AS i, value AS 行 FROM a, json_each(分ける(全文(道), '\r?\n')) WHERE 道 IS NOT NULL;
CREATE TABLE 頭 AS SELECT min(i) AS i FROM 字 WHERE 刈る(行) = 'e2e フォルダの置き場:';
CREATE TABLE 今 AS SELECT row_number() OVER (ORDER BY 字.i) AS n, 行 FROM 字, 頭 WHERE 字.i > 頭.i AND 行 GLOB '|*' AND 字.i < ifnull((SELECT min(x.i) FROM 字 x WHERE x.i > 頭.i AND x.行 GLOB '#*'), 1e9);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT s, 'スキル ' || s || ' が、定義の skills にない', 'skills にあるスキルの名前(' || (SELECT group_concat(key, '、') FROM json_each(j, '$.skills')) || ')を渡す', 2 FROM a WHERE NOT EXISTS (SELECT 1 FROM json_each(j, '$.skills') WHERE key = s)
  UNION ALL SELECT 道, 道 || ' を読めない', 道 || ' があるか、読めるかを確かめてから、もう一度実行する', 2 FROM a WHERE 道 IS NOT NULL AND 全文(道) IS NULL
  UNION ALL SELECT 道, 道 || ' が「e2e フォルダの置き場:」の行を持たない', '全体像の「### 開始時の入力」の前に、その行と、文書:= を付けずに出した表を置く', 1 FROM a, 頭 WHERE 全文(道) IS NOT NULL AND i IS NULL
  UNION ALL SELECT 道, 道 || ' の置き場の表の ' || n || ' 行目が定義と違う(今: ' || ifnull(今.行, 'なし') || ' / 定義: ' || ifnull(定.行, 'なし') || ')', '文書:= を付けずに出した表に置き換える', 1 FROM a, 頭, (SELECT n FROM 定 UNION SELECT n FROM 今) LEFT JOIN 定 USING (n) LEFT JOIN 今 USING (n) WHERE 頭.i IS NOT NULL AND 今.行 IS NOT 定.行;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(行 ORDER BY n) FROM 定, a WHERE 道 IS NULL HAVING count(*) > 0;
