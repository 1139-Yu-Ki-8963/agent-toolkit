-- 先に: 直しの組.sql
-- 先に: 案.sql
-- 指摘の行の範囲の中に直す前の文があるのに直さない行を、書き換える前の中身で見つける。入力: 当て([{fi, 終了, 出力, 前, 後}])
CREATE TABLE 当て AS SELECT x.value ->> 'fi' AS fi, x.value ->> '終了' AS 終了, 読み解く(x.value ->> '出力') AS 出, x.value ->> '前' AS 前 FROM 入, json_each((SELECT 中身 FROM ファイル WHERE 名前 = '当て')) x WHERE 名 = '案';
CREATE TABLE 範囲 AS SELECT DISTINCT 直.fi, 直.n, p.value ->> 'line' AS a, p.value ->> 'line_end' AS z, (SELECT 刈る(group_concat(刈る(value), char(10) ORDER BY key)) FROM json_each(分ける(p.value ->> 'before', '\n'))) AS 前 FROM 選, json_each(j, '$.places') p JOIN 直 ON 直.n = CAST(p.key AS INTEGER);
CREATE TABLE 行 AS SELECT fi, x.key + 1 AS i, 刈る(x.value) AS l FROM 当て, json_each(分ける(前, '\r?\n')) x WHERE fi IN (SELECT fi FROM 範囲);
CREATE UNIQUE INDEX 行のi ON 行(fi, i);
CREATE TABLE 直した AS SELECT 当て.fi, x.value ->> 'line' AS a, (x.value ->> 'line') + json_array_length(分ける(刈る(before), '\n')) - 1 AS z FROM 当て, json_each(出, '$.edits') x JOIN 組 ON 組.fi = 当て.fi AND 組.k = x.key WHERE x.value ->> 'status' = '書く' AND 組.kind <> 'insert';
CREATE TABLE 残る AS SELECT r.fi, r.n, r.a, r.z, s.i AS s FROM (SELECT *, json_array_length(分ける(前, '\n')) AS k FROM 範囲) r JOIN 行 s ON s.fi = r.fi AND s.i BETWEEN r.a AND r.z
  WHERE s.i + k - 1 <= (SELECT max(i) FROM 行 WHERE fi = r.fi) AND instr(s.l, 分ける(前, '\n') ->> 0) > 0 AND instr((SELECT 刈る(group_concat(l, char(10) ORDER BY i)) FROM 行 w WHERE w.fi = r.fi AND w.i BETWEEN s.i AND s.i + k - 1), 前) > 0
    AND NOT EXISTS (SELECT 1 FROM 直した d WHERE d.fi = r.fi AND s.i <= d.z AND d.a <= s.i + k - 1);
CREATE TABLE 確かめられない AS SELECT path, 終了 FROM 頁 LEFT JOIN 当て USING (fi) WHERE fi IN (SELECT fi FROM 範囲) AND json_type(出, '$.edits') IS NULL ORDER BY fi LIMIT 1;
CREATE VIEW 問題 AS SELECT '画面のファイル' AS 場所, path || ' の直す行を確かめられない' AS 理由, 'もう一度返事をする' AS 直し方, 2 AS 終了 FROM 確かめられない;
CREATE TABLE 箇所 AS SELECT fi, n, a, z, json_group_array(s ORDER BY s) AS rest, group_concat(s, '、' ORDER BY s) AS 並び FROM 残る GROUP BY fi, n;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止め', json_object('終了', 2, '理由', path || ' の直す行を確かめられない(apply-fixes.js の終了コード ' || ifnull(終了, 'なし') || ')。', '次', 'step 3-2 から、もう一度返事をする。') FROM 確かめられない
  UNION ALL SELECT '残った箇所', json_quote(json_pretty(json_group_array(json_object('number', n, 'file', file, 'line', a, 'line_end', z, 'rest', json(rest)) ORDER BY fi, n), '  ')) FROM 箇所 JOIN 頁 USING (fi)
  UNION ALL SELECT '行', json_group_array('残る箇所: 指摘 ' || n || ' の範囲(' || a || '〜' || z || ' 行目)の ' || file || ' の ' || 並び || ' 行目にも同じ文があり、直しません' ORDER BY fi, n) FROM 箇所 JOIN 頁 USING (fi)
  UNION ALL SELECT '合格', json_quote('合格: 画面のファイル ' || (SELECT count(*) FROM 頁) || ' 件、直す指摘 ' || json_array_length(選.j, '$.fix') || ' 件(決められない ' || json_array_length(案.j, '$.unresolved') || ' 件)、直さない指摘 ' || json_array_length(案.j, '$.skip') || ' 件') FROM 案, 選
  UNION ALL SELECT '書き直した', json_quote('査読のあとに直しの組を書き直した指摘: ' || group_concat(n, '、' ORDER BY n)) FROM 書直 WHERE n NOT IN (SELECT n FROM 未決) HAVING count(*) > 0;
