-- 指摘の場所(表 指摘: i, file, line, endLine, sentence。行と文の番号は JSON の字)の原文を、元の設計書から切り出す。画面の 決まり/render-html.sql と、確かめの 決まり/check-html.sql が使う
-- 表の行は行の全体。ほかは、箇条書きの記号を除いた行をつないで、括弧とかぎ括弧の外の「。」で分けた sentence 番目の文。切り出せないときは NULL
CREATE TABLE 切る AS SELECT i, file, CAST(line AS INTEGER) AS a,
  CASE WHEN coalesce(endLine, 'null') IN ('null', '0', 'false', '""') THEN CAST(line AS INTEGER) ELSE CAST(endLine AS INTEGER) END AS b,
  CASE WHEN coalesce(sentence, 'null') IN ('null', '0', 'false', '""') THEN 1 ELSE CAST(sentence AS REAL) END AS s,
  coalesce(line, 'null') AS line FROM 指摘;
CREATE TABLE 文書の行 AS SELECT f.file, CAST(j.key AS INTEGER) + 1 AS n, j.value AS s FROM (SELECT DISTINCT file FROM 切る WHERE line <> 'null') f, json_each(分ける(全文(f.file), '\r?\n')) j WHERE 全文(f.file) IS NOT NULL;
CREATE INDEX 文書の行_n ON 文書の行(file, n);
CREATE TABLE 範囲 AS SELECT i, file, a, b, s, (SELECT s FROM 文書の行 l WHERE l.file = 切る.file AND l.n = 切る.a) AS 先頭 FROM 切る
  WHERE line <> 'null' AND line NOT GLOB '*[^0-9]*' AND a >= 1 AND b >= a AND b <= (SELECT max(n) FROM 文書の行 l WHERE l.file = 切る.file);
CREATE TABLE つないだ AS SELECT i, s, coalesce((SELECT group_concat(刈る(substr(l.s, length(coalesce((全部の語('^\s*(?:[-*+]|\d+\.)\s+', l.s)) ->> 0, '')) + 1)), '' ORDER BY l.n) FROM 文書の行 l WHERE l.file = 範囲.file AND l.n BETWEEN 範囲.a AND 範囲.b), '') AS t
  FROM 範囲 WHERE NOT 先頭 REGEXP '^\s*\|';
CREATE TABLE 字の並び AS WITH RECURSIVE r(i, p, c, d, part) AS (
  SELECT i, 0, '', 0, 0 FROM つないだ
  UNION ALL SELECT r.i, r.p + 1, substr(t.t, r.p + 1, 1),
    CASE WHEN instr('（(「『【［[', substr(t.t, r.p + 1, 1)) THEN r.d + 1 WHEN instr('）)」』】］]', substr(t.t, r.p + 1, 1)) AND r.d > 0 THEN r.d - 1 ELSE r.d END,
    r.part + (r.c = '。' AND r.d = 0)
  FROM r JOIN つないだ t ON t.i = r.i WHERE r.p < length(t.t))
  SELECT i, part, p, c FROM r WHERE p > 0;
CREATE TABLE 原文 AS
  SELECT i, 刈る(先頭) AS quote FROM 範囲 WHERE 先頭 REGEXP '^\s*\|'
  UNION ALL SELECT w.i, 刈る(x.t) FROM つないだ w JOIN (SELECT i, part, group_concat(c, '' ORDER BY p) AS t FROM 字の並び GROUP BY i, part) x ON x.i = w.i AND x.part = w.s - 1 WHERE 刈る(x.t) <> '';
CREATE UNIQUE INDEX 原文_i ON 原文(i);
