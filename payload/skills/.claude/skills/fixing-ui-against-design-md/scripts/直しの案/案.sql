-- 直しの案、選んだ指摘、選んだ指摘の中身を表にする。入力: 案、選、中身、組
CREATE TABLE 要る入力(名前 TEXT); INSERT INTO 要る入力 VALUES ('案'), ('選'), ('中身'), ('組');
CREATE TABLE 入 AS SELECT 名前 AS 名, replace(replace(replace(replace(中身, '\\', char(57344)), '\r\n', '\n'), '\r"', '"'), char(57344), '\\') AS j FROM ファイル;
CREATE VIEW 案(j) AS SELECT j FROM 入 WHERE 名 = '案';
CREATE VIEW 選(j) AS SELECT j FROM 入 WHERE 名 = '選';
CREATE TABLE 直す AS SELECT DISTINCT n.value AS n FROM 選, json_each(j, '$.fix') n;
CREATE TABLE 未決 AS SELECT DISTINCT u.value ->> 'number' AS n FROM 案, json_each(j, '$.unresolved') u;
CREATE TABLE 頁 AS SELECT f.key AS fi, f.value ->> 'path' AS path, f.value ->> 'file' AS file, f.value ->> 'edits' AS 先, f.value -> 'fixes' AS fixes FROM 案, json_each(j, '$.files') f;
CREATE TABLE 直 AS SELECT fi, x.key AS i, x.value ->> 'number' AS n FROM 頁, json_each(fixes) x;
-- 指摘ごとの、選んだ案の後の文
CREATE TABLE 指摘 AS SELECT x.value ->> 'number' AS n, x.value AS x, x.value ->> 'kind' AS kind, x.value ->> 'rule_id' AS 規則, iif(x.value ->> 'weight' = '直す', 0, 1) AS 重さ, ifnull(x.value ->> 'fix_before', '') AS before,
    ifnull(iif(json_type(x.value, '$.fix_after') = 'array', x.value ->> ('$.fix_after[' || (ifnull(選.j ->> ('$.plans.' || json_quote((x.value ->> '$.number') || '')), 1) - 1) || ']'), x.value ->> 'fix_after'), '') AS after
  FROM 入, 選, json_each(入.j) x WHERE 名 = '中身' GROUP BY x.value ->> 'number' HAVING min(x.key) >= 0;
-- 選んだ案の変更のすべて(c = 0 は 1 件目の直し、1 からは 2 件目からの変更)
CREATE TABLE 変更 AS SELECT n, 0 AS c, x ->> 'file' AS file, before, ifnull(x ->> 'occurrence', 1) AS occ, after FROM 指摘 WHERE kind <> 'insert'
  UNION ALL SELECT CAST(m.key AS INTEGER), c.key + 1, c.value ->> 'file', c.value ->> 'before', ifnull(c.value ->> 'occurrence', 1), c.value ->> 'after' FROM 選, json_each(j, '$.changes') m, json_each(m.value) c;
-- 変更のファイルと、直しの案のファイル
CREATE TABLE 同じ AS SELECT file, min(fi) AS fi FROM (SELECT v.file, 頁.fi FROM (SELECT file FROM 変更 UNION SELECT x ->> 'file' FROM 指摘) v, 案, 頁 WHERE 頁.file = v.file OR つなぐ(案.j ->> 'project', v.file) = 頁.path) GROUP BY file;
-- 査読のあとに中身を変えた番号。番号を持つ直しの組の、ファイルと中身の並びを、1 回目の査読の前の並びと比べる
CREATE TABLE 書直 AS WITH 初(n, 値) AS (SELECT n.value, group_concat((f.value ->> 'path') || ' ' || (e.value ->> '中身'), ' ' ORDER BY f.value ->> 'path', e.value ->> '中身') FROM 入, json_each(j, '$.files') f, json_each(f.value, '$.edits') e, json_each(e.value, '$.numbers') n WHERE 名 = '最初' GROUP BY n.value),
  今(n, 値) AS (SELECT n, group_concat(path || ' ' || 中身, ' ' ORDER BY path, 中身) FROM 組 JOIN 組の番号 USING (fi, k) GROUP BY n)
  SELECT 直す.n FROM 直す LEFT JOIN 初 USING (n) LEFT JOIN 今 USING (n) WHERE 初.値 IS NOT 今.値 AND EXISTS (SELECT 1 FROM 入 WHERE 名 = '最初' AND json_type(j) = 'object');
