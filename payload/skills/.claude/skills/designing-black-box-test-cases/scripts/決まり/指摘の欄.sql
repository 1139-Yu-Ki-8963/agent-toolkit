-- テストケースの JSON(部分の JSON も可)の 節.テストベースへの指摘 の 1 件ごとの 問題、直し方の案、影響が、4 つの条件を満たすかを確かめる(step 6-2)。入力は 材料(JSON のパス)
-- 条件は、a. 末尾(末尾の空白を除く)が「。」。b. 「<」と「>」で囲んだ空欄がない(「<」の直後が空白、数字、「/」のもの、半角だけのもの、「 か 」を持つもの、<パスワードの字> は空欄としない)。
-- c. 「。」で区切り空白を除いた隣り合う 2 文が同じでない。d. 影響が、「」の引用のほかに、部品を画面の上の位置で指す語句を持たない。指摘の名前は、欄 key か、指摘-<番号>
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('材料', '失敗: 引数が 1 個でない。', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/指摘の欄.sql" 材料:="<JSON のパス>" の形で実行する。');
CREATE TABLE 読み AS SELECT 値 AS パス, CASE WHEN json_valid(全文(値)) THEN 全文(値) END AS j FROM 値 WHERE 名前 = '材料';
CREATE TABLE 一覧表 AS SELECT パス, j, CASE WHEN json_type(j) = 'object' AND ifnull(json_type(j, '$."節"'), 'object') = 'object' THEN ifnull(j -> '$."節"."テストベースへの指摘"', '[]') END AS l FROM 読み;
CREATE TABLE 行 AS SELECT e.key + 1 AS n, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o, e.type AS 型 FROM 一覧表, json_each(CASE WHEN json_type(l) = 'array' THEN l ELSE '[]' END) e;
CREATE TABLE 名 AS SELECT n, o, 型, CASE WHEN json_type(o, '$.key') = 'text' AND o ->> '$.key' <> '' THEN o ->> '$.key' WHEN json_type(o, '$."番号"') = 'integer' THEN '指摘-' || (o ->> '$."番号"') END AS k FROM 行;
CREATE TABLE 欄の名前(順 INTEGER, 欄 TEXT);
INSERT INTO 欄の名前 VALUES(1, '問題'), (2, '直し方の案'), (3, '影響');
CREATE TABLE 欄 AS SELECT n, k, 順, 欄, o ->> ('$."' || 欄 || '"') AS t FROM 名, 欄の名前 WHERE k IS NOT NULL AND json_type(o, '$."' || 欄 || '"') = 'text';
CREATE TABLE 失敗(文 TEXT);
INSERT INTO 失敗 SELECT パス || ' を JSON として読めない' FROM 読み WHERE j IS NULL;
INSERT INTO 失敗 SELECT パス || ' が JSON のオブジェクトでない' FROM 読み WHERE json_type(j) <> 'object';
INSERT INTO 失敗 SELECT パス || ' の 節 がオブジェクトでない' FROM 読み WHERE json_type(j) = 'object' AND ifnull(json_type(j, '$."節"'), 'object') <> 'object';
INSERT INTO 失敗 SELECT パス || ' の 節.テストベースへの指摘 が配列でない' FROM 一覧表 WHERE l IS NOT NULL AND json_type(l) <> 'array';
INSERT INTO 失敗 SELECT パス || ' の 節.テストベースへの指摘 の ' || n || ' 件目' || CASE WHEN 型 <> 'object' THEN ' がオブジェクトでない' ELSE ' が key か 番号 を持たない' END FROM 名, 読み WHERE 型 <> 'object' OR k IS NULL;
INSERT INTO 失敗 SELECT パス || ' の 節.テストベースへの指摘 の ' || n || ' 件目(' || k || ')の ' || 欄 || ' が文字でない' FROM 名, 欄の名前, 読み WHERE 型 = 'object' AND k IS NOT NULL AND ifnull(json_type(o, '$."' || 欄 || '"'), '') <> 'text';
CREATE TABLE 文 AS SELECT n, 順, p.key AS i, p.value AS s, (SELECT ifnull(group_concat(x.value, ''), '') FROM json_each(分ける(p.value, '\s')) x) AS 詰め FROM 欄, json_each(分ける(t, '。')) p;
CREATE TABLE 違反(n INTEGER, 順 INTEGER, 条件順 INTEGER, k TEXT, 欄 TEXT, 条件 TEXT, 文 TEXT);
INSERT INTO 違反 SELECT n, 順, 1, k, 欄, '末尾が「。」で終わらない', ifnull((SELECT s FROM 文 WHERE 文.n = 欄.n AND 文.順 = 欄.順 AND 詰め <> '' ORDER BY i DESC LIMIT 1), t) FROM 欄 WHERE NOT t REGEXP '。\s*$';
INSERT INTO 違反 SELECT n, 順, 2, k, 欄, '空欄 ' || m.value || ' が残っている', ifnull((SELECT s || '>' FROM 文 WHERE 0), ifnull((SELECT s FROM 文 WHERE 文.n = 欄.n AND 文.順 = 欄.順 AND instr(s, m.value) > 0 ORDER BY i LIMIT 1), m.value))
  FROM 欄, json_each(全部の語('<(?![\s0-9/])[^<>\n]*>', t)) m WHERE m.value <> '<パスワードの字>' AND instr(m.value, ' か ') = 0 AND NOT m.value REGEXP '^<[A-Za-z][\x20-\x7e]*>$';
INSERT INTO 違反 SELECT n, 順, 3, k, 欄, '隣り合う 2 文が同じ', 詰め FROM (SELECT 欄.n, 欄.順, k, 欄, 詰め, lag(詰め) OVER (PARTITION BY 欄.n, 欄.順 ORDER BY i) AS 前 FROM 欄 JOIN 文 ON 文.n = 欄.n AND 文.順 = 欄.順 WHERE 詰め <> '') WHERE 詰め = 前;
CREATE TABLE 引用なし AS SELECT n, 順, i, s, (SELECT ifnull(group_concat(x.value, ''), '') FROM json_each(分ける(s, '「[^「」]*」')) x) AS 外 FROM 文;
INSERT INTO 違反 SELECT DISTINCT n, 順, 4, k, 欄, '部品を画面の上の位置「' || m.value || '」で指す', ifnull((SELECT s FROM 引用なし q WHERE q.n = 欄.n AND q.順 = 欄.順 AND instr(外, m.value) > 0 ORDER BY i LIMIT 1), t)
  FROM 欄, json_each(全部の語('(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)', (SELECT ifnull(group_concat(x.value, ''), '') FROM json_each(分ける(t, '「[^「」]*」')) x))) m WHERE 欄 = '影響';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '材料', '失敗: ' || 文, 'JSON のパスと中身の形を直して、もう一度実行する。', 2 FROM 失敗
  UNION ALL SELECT * FROM (SELECT k, '違反: ' || k || ' の ' || 欄 || ': ' || 条件 || ': 「' || substr(刈る(文), 1, 40) || '」', '指摘の材料の JSON の該当の欄を直して、もう一度実行する。', 1 FROM 違反 WHERE NOT EXISTS (SELECT 1 FROM 失敗) ORDER BY n, 順, 条件順);
CREATE VIEW 知らせ AS SELECT '問題なし: 指摘 ' || (SELECT count(*) FROM 行) || ' 件の問題、直し方の案、影響が、4 つの条件を満たす' AS 文 WHERE NOT EXISTS (SELECT 1 FROM 問題);
