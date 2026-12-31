-- 先に: adjust-common.sql
-- DB に入れる道の測るテストが失敗したときに、failure.json と probe.json(all-rejected は kit-rows.json も)から、合わせ方を決めて adjust.json に書く。AI は決めない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/adjust-decide.sql tmp:=<一時フォルダ>
-- not-shown: probe.json の rejected が真か、tries に shown が真の回がないときは、合わせ方がない。最初に出た回の way の中の何回目か p から、narrow = { tries: p と 3 の大きい方, waitMs: 5000 とその回の秒の 2 倍のミリ秒の大きい方, reopen: way が reopen か }
-- all-rejected: 採番なしの主キーは、型が文字の型なら mark、数の型なら max(表が子の表なら keys.child、親の表なら keys.parent)。値なしは fill に、ふだんの 1 行のその列の値(null でないとき)か、型ごとの決まった値(数 0、真偽 false、ほかは空の文字)を追加する。長さと、一意の重なりと、型を決められない主キーは、合わせ方がない
-- unknown-headings: 見出しのすべてが、probe.json の columns で holdsRowValue が false なら、adjust.json を書かずに、項目にしない見出しを書く step を示す
-- 終了: 0 は書いた・書く step を示した。7 は機械の合わせ方がない(「合わせ方がない: …」を 1 行ずつ。合わせられる分は書く)。2 は読めないファイル、tag の食い違い、引数の誤り
INSERT INTO 中止の語 VALUES ('合わせ方を決める');
INSERT INTO 読むもの VALUES (1, 'failure.json', 1), (2, 'probe.json', 1), (4, 'adjust.json', 0);
INSERT INTO 読むもの SELECT 3, 'kit-rows.json', 1 FROM 値 v WHERE v.名前 = 'tmp' AND CASE WHEN json_valid(全文(v.値 || '/failure.json')) THEN 全文(v.値 || '/failure.json') ->> '$.tag' END = 'all-rejected';
CREATE VIEW F AS SELECT (SELECT j FROM 本 WHERE 名 = 'failure.json') AS f, (SELECT j FROM 本 WHERE 名 = 'probe.json') AS p, (SELECT j FROM 本 WHERE 名 = 'kit-rows.json') AS k, (SELECT j FROM 本 WHERE 名 = 'adjust.json') AS a;
CREATE VIEW 種(tag) AS SELECT CASE WHEN json_type(f) = 'object' AND f ->> '$.tag' IN ('not-shown', 'all-rejected', 'unknown-headings') THEN f ->> '$.tag' END FROM F;
CREATE VIEW 外(順, 理由) AS
  SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない
  UNION ALL SELECT 10, 'failure.json の tag が not-shown、all-rejected、unknown-headings のどれでもない' FROM 種 WHERE tag IS NULL
  UNION ALL SELECT 11, 'probe.json の tag(' || CASE WHEN json_type(p) = 'object' THEN COALESCE(p ->> '$.tag', 'undefined') ELSE 'なし' END || ')が、failure.json の tag(' || tag || ')と違う' FROM F, 種 WHERE tag IS NOT NULL AND NOT COALESCE(json_type(p) = 'object' AND p ->> '$.tag' = tag, 0)
  UNION ALL SELECT 12, 'kit-rows.json の child.table がない' FROM F, 種 WHERE tag = 'all-rejected' AND NOT COALESCE(json_type(k) = 'object' AND json_type(k, '$.child') = 'object' AND json_type(k, '$.child.table') = 'text' AND 刈る(k ->> '$.child.table') <> '', 0);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '合わせ方', '合わせ方を決められない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 外 ORDER BY 順;
-- not-shown
CREATE VIEW 回(i, way, shown, s) AS SELECT j.key, j.value -> '$.way', json_type(j.value, '$.shown') = 'true', CASE WHEN json_type(j.value, '$.seconds') IN ('integer', 'real') AND j.value ->> '$.seconds' > 0 THEN j.value ->> '$.seconds' ELSE 0 END
  FROM F, json_each(F.p, '$.tries') j WHERE json_type(F.p, '$.tries') = 'array' AND j.type = 'object';
CREATE VIEW 出た(i, way, s) AS SELECT i, way, s FROM 回 WHERE shown ORDER BY i LIMIT 1;
CREATE VIEW 絞り(narrow) AS SELECT json_object('tries', max((SELECT COUNT(*) FROM 回 WHERE 回.i <= 出た.i AND 回.way IS 出た.way), 3), 'waitMs', max(5000, CAST(round(s * 2000) AS INTEGER)), 'reopen', json(iif(way IS '"reopen"', 'true', 'false'))) FROM 出た, F, 種 WHERE tag = 'not-shown' AND json_type(p, '$.rejected') IS NOT 'true';
-- all-rejected
CREATE VIEW 列(i, tbl, col, why, type, side) AS
  SELECT j.key, j.value ->> '$.table', j.value ->> '$.column', j.value ->> '$.why', COALESCE(j.value ->> '$.type', ''),
    CASE WHEN j.value ->> '$.table' = F.k ->> '$.child.table' THEN 'child' WHEN json_type(F.k, '$.parent') = 'object' AND j.value ->> '$.table' = F.k ->> '$.parent.table' THEN 'parent' END
  FROM F, 種, json_each(F.p, '$.columns') j WHERE tag = 'all-rejected' AND json_type(F.p, '$.columns') = 'array';
CREATE VIEW 主(i, side, way) AS SELECT i, side, CASE WHEN regexp('uuid', lower(type)) THEN NULL WHEN regexp('char|text|clob|string|uuid', lower(type)) THEN 'mark' WHEN regexp('int|num|dec|real|float|double|serial', lower(type)) THEN 'max' END FROM 列 WHERE why = '採番なしの主キー';
CREATE VIEW 鍵(side, way, 順) AS SELECT side, (SELECT way FROM 主 z WHERE z.side = m.side AND z.way IS NOT NULL ORDER BY i DESC LIMIT 1), MIN(i) FROM 主 m WHERE side IS NOT NULL AND way IS NOT NULL GROUP BY side;
CREATE VIEW 埋(i, side, col, v) AS SELECT c.i, c.side, c.col, COALESCE(
    (SELECT CASE e.type WHEN 'text' THEN json_quote(e.value) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'object' THEN e.value WHEN 'array' THEN e.value ELSE F.k -> e.fullkey END FROM F, json_each(F.k, '$.' || c.side || '.row') e WHERE json_type(F.k, '$.' || c.side || '.row') = 'object' AND e.key = c.col AND e.type <> 'null'),
    CASE WHEN regexp('bool|bit', lower(c.type)) THEN 'false' WHEN regexp('int|num|dec|real|float|double|serial', lower(c.type)) THEN '0' ELSE '""' END)
  FROM 列 c WHERE c.why = '値なし' AND c.side IS NOT NULL;
CREATE VIEW 埋める(i, side, col, v) AS SELECT * FROM 埋 a WHERE NOT EXISTS (SELECT 1 FROM 埋 b WHERE b.side = a.side AND b.col IS a.col AND b.i > a.i);
-- unknown-headings
CREATE VIEW 見(i, h, j) AS SELECT j.key, j.value, F.f -> j.fullkey FROM F, 種, json_each(F.f, '$.detail.headings') j WHERE tag = 'unknown-headings' AND json_type(F.f, '$.detail.headings') = 'array';
CREATE VIEW 見の列(i, c) AS SELECT 見.i, (SELECT c.value FROM F, json_each(F.p, '$.columns') c WHERE json_type(F.p, '$.columns') = 'array' AND c.type = 'object' AND c.value -> '$.heading' IS 見.j ORDER BY c.key LIMIT 1) FROM 見;
CREATE VIEW 無(組, i, 文) AS
  SELECT 1, 0, 'DB が、調べる行を受け付けなかった(probe.json の rejected が真)' FROM F, 種 WHERE tag = 'not-shown' AND json_type(p, '$.rejected') = 'true'
  UNION ALL SELECT 1, 0, '絞り込みのやり直しと開き直しのどの回でも、行が出なかった(probe.json の tries に shown が真の回がない)' FROM F, 種 WHERE tag = 'not-shown' AND json_type(p, '$.rejected') IS NOT 'true' AND NOT EXISTS (SELECT 1 FROM 出た)
  UNION ALL SELECT 1, 0, 'probe.json の columns が空(DB が受け付けない列が見つからない)' FROM 種 WHERE tag = 'all-rejected' AND NOT EXISTS (SELECT 1 FROM 列)
  UNION ALL SELECT 2, i, COALESCE(tbl, 'undefined') || '.' || COALESCE(col, 'undefined') || '(' || COALESCE(why, 'undefined') || ')' FROM 列
    WHERE CASE WHEN why = '採番なしの主キー' THEN side IS NULL OR (SELECT way FROM 主 WHERE 主.i = 列.i) IS NULL WHEN why = '値なし' THEN side IS NULL ELSE 1 END
  UNION ALL SELECT 1, 0, 'failure.json の detail.headings が空' FROM 種 WHERE tag = 'unknown-headings' AND NOT EXISTS (SELECT 1 FROM 見)
  UNION ALL SELECT 2, 見.i, '「' || h || '」' || CASE WHEN c IS NULL THEN '(probe.json の columns にない見出し)' ELSE '(列の行の文字が、ふだんの 1 行の値を含む)' END FROM 見 JOIN 見の列 USING (i) WHERE c IS NULL OR json_type(c, '$.holdsRowValue') IS NOT 'false';
CREATE VIEW 決めた(順, 名, v) AS
  SELECT 1, 'narrow', narrow FROM 絞り
  UNION ALL SELECT 2, 'keys', (SELECT json_group_object(side, way ORDER BY 順) FROM 鍵) WHERE EXISTS (SELECT 1 FROM 鍵)
  UNION ALL SELECT 3, 'fill', (SELECT json_group_array(json_object('side', side, 'column', col, 'value', json(v)) ORDER BY i) FROM 埋める) WHERE EXISTS (SELECT 1 FROM 埋める);
CREATE VIEW 前(a) AS SELECT CASE WHEN json_type(a) = 'object' THEN a ELSE '{}' END FROM F;
CREATE VIEW 鍵の重ね(k, v, 順) AS
  SELECT key, value, ord FROM (
    SELECT j.key AS key, COALESCE((SELECT way FROM 鍵 WHERE side = j.key), j.value) AS value, j.id AS ord FROM 前, json_each(前.a, '$.keys') j WHERE json_type(前.a, '$.keys') = 'object'
    UNION ALL SELECT side, way, 1000000000 + 順 FROM 鍵 WHERE NOT EXISTS (SELECT 1 FROM 前, json_each(前.a, '$.keys') j WHERE json_type(前.a, '$.keys') = 'object' AND j.key = 鍵.side));
CREATE VIEW 埋めの重ね(順, x) AS
  SELECT j.key, CASE j.type WHEN 'text' THEN json_quote(j.value) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' ELSE j.value END FROM 前, json_each(前.a, '$.fill') j
    WHERE json_type(前.a, '$.fill') = 'array' AND NOT (j.type = 'object' AND EXISTS (SELECT 1 FROM 埋める n WHERE n.side = json_extract(j.value, '$.side') AND n.col IS json_extract(j.value, '$.column')))
  UNION ALL SELECT 1000000000 + i, json_object('side', side, 'column', col, 'value', json(v)) FROM 埋める;
CREATE VIEW 重ね1(a) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 絞り) THEN json_set(a, '$.narrow', json((SELECT narrow FROM 絞り))) ELSE a END FROM 前;
CREATE VIEW 重ね2(a) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 鍵) THEN json_set(a, '$.keys', json((SELECT json_group_object(k, v ORDER BY 順) FROM 鍵の重ね))) ELSE a END FROM 重ね1;
CREATE VIEW 重ね3(a) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 埋める) THEN json_set(a, '$.fill', json((SELECT json_group_array(json(x) ORDER BY 順) FROM 埋めの重ね))) ELSE a END FROM 重ね2;
CREATE VIEW 行(組, i, 文) AS
  SELECT 0, 0, '書いた: ' || (SELECT rtrim(d, '/') FROM 一時) || '/adjust.json(' || (SELECT group_concat(名, '、' ORDER BY 順) FROM 決めた) || ')' WHERE EXISTS (SELECT 1 FROM 決めた)
  UNION ALL SELECT 組, i, '合わせ方がない: ' || 文 FROM 無
  UNION ALL SELECT 3, 0, '書く: 項目にしない見出し ' || (SELECT group_concat('「' || h || '」', '、' ORDER BY i) FROM 見) || '(step 6-2)' FROM 種 WHERE tag = 'unknown-headings' AND NOT EXISTS (SELECT 1 FROM 無);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT rtrim(d, '/') FROM 一時) || '/adjust.json', 'json', json((SELECT a FROM 重ね3)))) WHERE EXISTS (SELECT 1 FROM 決めた)
  UNION ALL SELECT '書けない', json_object('理由', '合わせ方を決められない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', (SELECT json_group_array(文 ORDER BY 組, i) FROM 行)
  UNION ALL SELECT '終了', 7 WHERE EXISTS (SELECT 1 FROM 無);
