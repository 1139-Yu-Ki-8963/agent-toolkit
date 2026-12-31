-- 先に: ../../../共通/scripts/決まり/記録に番号を付ける.sql
-- 先に: ../../../共通/scripts/決まり/決定の記録の食い違い.sql
-- 目的: ルールの文書の文のうち、決定の記録の文(規則の出典、採らなかった決まり、入れなかった決まり)にない物を、項目どうしの食い違いと一緒に出す。決まり/check-decision-record.sql が、形の合う記録にだけ使う
-- 使い方: 値 記録の字(記録の全文)と、ファイル 文書([{場所, 文, 候補, 振り分けた番号}])を渡す
DROP VIEW 出す物;
-- 引用と文を比べる形にする。コードの外のタグを外し、空白をそろえ、行の頭の箇条書きの記号を除く(引)。さらに、強調とコードの記号を除く(素)
CREATE TABLE 字の件 AS SELECT DISTINCT 文 AS s FROM 場所
  UNION SELECT e.value ->> 'text' FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.文') e WHERE f.名前 = '文書'
  UNION SELECT e.value ->> 'text' FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.候補') e WHERE f.名前 = '文書';
CREATE TABLE そろえた字 AS SELECT s, 引, 刈る((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(引, '\*\*|__|`')))) AS 素 FROM (
  SELECT s, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(t, '^(?:[-*+]|\d+\.) '))) AS 引 FROM (
    SELECT s, 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける((
      SELECT group_concat(iif(p.key % 2, p.value, (SELECT group_concat(q.value, '' ORDER BY q.key) FROM json_each(分ける(p.value, '<[/!]?[A-Za-z][^<>]*>')) q)), '' ORDER BY p.key) FROM json_each(分ける(s, '(`[^`]*`)')) p), '\s+')))) AS t FROM 字の件));
CREATE UNIQUE INDEX そろえた字の鍵 ON そろえた字(s);
CREATE TABLE 引用の文 AS SELECT DISTINCT 素 FROM 場所 JOIN そろえた字 ON s = 文 WHERE 素 <> '';
-- 引用は中心の 1 文を写すため、引用が行の一部か、行が引用の一部なら、引用にある行とする
CREATE TABLE 引用にない文 AS SELECT d.key AS a, e.key AS b, e.value AS o FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.文') e JOIN そろえた字 t ON t.s = e.value ->> 'text'
  WHERE f.名前 = '文書' AND NOT EXISTS (SELECT 1 FROM 引用の文 q WHERE instr(t.素, q.素) OR instr(q.素, t.素));
-- 振り分けた文(規則か入れなかった決まり)は、すべて記録の文書の id と行にある
CREATE TABLE 振り分けて消えた文 AS SELECT d.key AS a, n.key AS b, c.value AS o FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.振り分けた番号') n
  JOIN json_each(d.value, '$.候補') c ON c.key = (SELECT max(k.key) FROM json_each(d.value, '$.候補') k WHERE k.value ->> '番号' = n.value) JOIN そろえた字 t ON t.s = c.value ->> 'text'
  JOIN (SELECT 場所, id, min(i) FROM 出典 GROUP BY 場所) s ON s.場所 = d.value ->> '場所'
  WHERE f.名前 = '文書' AND s.id || ' ' || (c.value ->> '記録のファイル') || ' ' || (c.value ->> 'line') || ' ' || (SELECT group_concat(value, '') FROM json_each(分ける((SELECT group_concat(value, '') FROM json_each(分ける(t.引, '^\s*(?:[-*+]|\d+\.)\s+'))), '\s+'))) NOT IN (SELECT 鍵 FROM 場所 WHERE 行 IS NOT NULL);
CREATE VIEW 記録にない(段, a, b, l) AS
  SELECT 0, a, b, (o ->> 'file') || ':' || (o ->> 'line') || ' 「' || (o ->> 'text') || '」' FROM 引用にない文
  UNION ALL SELECT 1, a, b, (o ->> 'file') || ':' || (o ->> 'line') || ' 「' || (o ->> 'text') || '」(規則か入れなかった決まりに振り分けたのに、記録の文にない)' FROM 振り分けて消えた文;
-- 直す所は、同じ文を 1 つにして、10 件まで挙げる
CREATE VIEW 直す文(i, l) AS SELECT min(a * 1000000 + b) AS i, '文「' || (o ->> 'text') || '」' AS l FROM 引用にない文 GROUP BY 2 ORDER BY 1 LIMIT 10;
CREATE VIEW 出す物(名前, 中身) AS SELECT '食い違い', (SELECT json_group_array(l ORDER BY 段, a, b, c) FROM 食い違い)
  UNION ALL SELECT '記録にない', (SELECT json_group_array(l ORDER BY 段, a, b) FROM 記録にない)
  UNION ALL SELECT '直す文', (SELECT json_group_array(l ORDER BY i) FROM 直す文);
