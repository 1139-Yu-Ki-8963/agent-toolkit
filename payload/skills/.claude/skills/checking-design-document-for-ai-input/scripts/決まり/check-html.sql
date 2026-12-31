-- 点検の結果の HTML の原文、件数、まとめの値、点検した行、問題の文の形が、元の設計書と指摘から決まる値に合うかを確かめる。
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/check-html.sql html:="<点検の結果の HTML のパス>"
-- 先に: 原文の確かめ.sql
-- 先に: 原文.sql
-- 読めない HTML は、空の字として読み進め、下の「問題」の「読めない」の行で止める
CREATE VIEW 本 AS SELECT coalesce(t, '') AS t FROM H;
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('html', '引数が html:=<点検の結果の HTML のパス> の形でない', '引数の形を直して、もう一度実行する。');
CREATE TABLE 指 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS v, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line FROM D, json_each(D.j, '$.findings') e;
CREATE TABLE パス AS SELECT CAST(t.key AS INTEGER) AS o, t.value AS p FROM D, json_each(D.j, '$.targets') t UNION ALL SELECT 100000 + CAST(t.key AS INTEGER), t.value FROM D, json_each(D.j, '$.upstreams') t;
CREATE TABLE パスの順 AS SELECT row_number() OVER (ORDER BY o) AS n, p, 逃がす(置換前) AS e FROM (SELECT o, p, CASE WHEN substr(p, 1, 2) = './' THEN substr(p, 3) ELSE p END AS 置換前 FROM パス);

-- 欄の中身。同じ番号が 2 つ以上あるときは、後の欄を使う。タグを除いて、文字参照を戻す
CREATE TABLE 欄 AS WITH c(cls) AS (VALUES ('q'), ('p'))
  SELECT cls, CAST(k.value AS INTEGER) AS i, replace(replace(replace(replace(coalesce((SELECT group_concat(x.value, '' ORDER BY x.key) FROM json_each(分ける(w.value, '<[^>]*>')) x), ''), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') AS t, k.key AS n
  FROM c, 本, json_each(全部の語('<td class="' || cls || '" data-i="(\d+)">[\s\S]*?</td>', 本.t)) k, json_each(全部の語('<td class="' || cls || '" data-i="\d+">([\s\S]*?)</td>', 本.t)) w WHERE w.key = k.key;
CREATE VIEW 欄の値 AS SELECT cls, i, t FROM 欄 a WHERE n = (SELECT max(n) FROM 欄 b WHERE b.cls = a.cls AND b.i = a.i);

-- 設計書で、章や表の行の番号として使われている記号
CREATE TABLE 設計書の行 AS SELECT p.o, l.value AS s FROM パス p, json_each(分ける(全文(p.p), '\r?\n')) l WHERE 全文(p.p) IS NOT NULL;
CREATE TABLE 記号 AS
  SELECT m.value AS s FROM パス p, json_each(全部の語('(?<![A-Za-z0-9_./-])[A-Za-z]{1,4}-?[0-9]+(?:\.[0-9]+)*(?![A-Za-z0-9_])', 全文(p.p))) m WHERE 全文(p.p) IS NOT NULL
  UNION SELECT m.value FROM (SELECT CASE WHEN s REGEXP '^\s*#+\s+(.*)$' THEN (全部の語('^\s*#+\s+(.*)$', s)) ->> 0
      ELSE coalesce((全部の語('^\s*\|\s*(#[0-9０-９]+)\s*\|', s)) ->> 0, (全部の語('^\s*(?:[-*+]|\d+\.)\s+(#[0-9０-９]+)(?![0-9０-９])', s)) ->> 0) END AS label FROM 設計書の行) x,
    json_each(全部の語('#[0-9０-９]+', x.label)) m WHERE x.label IS NOT NULL;

-- 指摘の文と、項目の書かれている箇所
CREATE TABLE 文 AS
  SELECT i * 10 + n.k AS o, '指摘 ' || (i + 1) || ' の「' || n.name || '」' AS 所, coalesce(v ->> n.path, '') AS s, n.k > 0 AS 記号も FROM 指, (SELECT 0 AS k, '場所' AS name, '$.place' AS path UNION ALL SELECT 1, 'AI が読むときの問題', '$.problem' UNION ALL SELECT 2, 'AI が推測すること', '$.guess' UNION ALL SELECT 3, '直し方の案', '$.fix') n
  UNION ALL SELECT 100000000 + CAST(e.key AS INTEGER), '項目「' || coalesce(e.value ->> '$.name', 'undefined') || '」の「書かれている箇所」', coalesce(e.value ->> '$.places', ''), 1 FROM D, json_each(D.j, '$.items') e;

-- ファイルのパスのない行の番号
CREATE TABLE 片 AS SELECT 文.o, CAST(x.key AS INTEGER) AS k, x.value AS t FROM 文, json_each(分ける(文.s, '([0-9０-９]+(?:[-〜～][0-9０-９]+)?\s*行目)')) x;
CREATE TABLE 行の番号 AS SELECT o, k, t, coalesce((SELECT group_concat(t, '' ORDER BY k) FROM 片 b WHERE b.o = a.o AND b.k < a.k), '') AS 前 FROM 片 a WHERE k % 2 = 1;
CREATE TABLE 裸 AS SELECT o, k, substr(前, max(1, length(前) - 5)) || t AS w FROM 行の番号 r
  WHERE NOT EXISTS (SELECT 1 FROM パスの順 p WHERE r.前 REGEXP '(?:^|[^\w./-])(?:\./)?' || p.e || '\s*の\s*(?:「(?:[^「」]|「[^「」]*」)*」\s*の\s*)?$');

-- 決まりどおりの場所の章の見出しを空にしてから、記号を探す
CREATE TABLE 見出しなし AS WITH RECURSIVE r(o, n, s) AS (
  SELECT o, 0, s FROM 文 WHERE 記号も
  UNION ALL SELECT r.o, p.n, (SELECT group_concat(CASE WHEN x.key % 2 = 1 THEN x.value || '「」' ELSE x.value END, '' ORDER BY x.key) FROM json_each(分ける(r.s, '((?:\./)?' || p.e || '\s*の\s*)「(?:[^「」]|「[^「」]*」)*」')) x) FROM r JOIN パスの順 p ON p.n = r.n + 1)
  SELECT o, s FROM r WHERE n = (SELECT count(*) FROM パスの順);
CREATE TABLE 参照 AS
  SELECT o, 0 AS g, m.key AS k, m.value AS w FROM 見出しなし, json_each(全部の語('§\s*[0-9０-９]+(?:\.[0-9]+)*', s)) m
  UNION ALL SELECT o, 1, m.key, m.value FROM 見出しなし, json_each(全部の語('#[0-9０-９]+', s)) m WHERE m.value IN (SELECT s FROM 記号)
  UNION ALL SELECT o, 2, m.key, m.value FROM 見出しなし, json_each(全部の語('(?<![A-Za-z0-9_./-])[A-Za-z]{1,4}-?[0-9]+(?:\.[0-9]+)*(?![A-Za-z0-9_])', s)) m WHERE m.value IN (SELECT s FROM 記号);

-- 点検した行
CREATE TABLE 対象 AS SELECT CAST(t.key AS INTEGER) AS o, t.value AS file,
  (SELECT c.value FROM D d2, json_each(d2.j, '$.checked') c WHERE c.value ->> '$.file' IS t.value ORDER BY CAST(c.key AS INTEGER) LIMIT 1) AS e FROM D, json_each(D.j, '$.targets') t;
CREATE TABLE 範囲の字 AS SELECT a.o, 刈る(x.value) AS s FROM 対象 a, json_each(分ける(coalesce(nullif(a.e ->> '$.lines', ''), ''), ',')) x WHERE a.e IS NOT NULL AND 刈る(x.value) <> '';
CREATE TABLE 範囲の数 AS SELECT o, s REGEXP '^\d+(?:-\d+)?$' AS よい, CAST(s AS INTEGER) AS a, CAST(CASE WHEN instr(s, '-') THEN substr(s, instr(s, '-') + 1) ELSE s END AS INTEGER) AS b FROM 範囲の字;
CREATE TABLE 形の悪い AS SELECT o FROM 対象 WHERE e IS NULL OR o IN (SELECT o FROM 範囲の数 WHERE NOT よい);
CREATE TABLE 記載 AS SELECT o, n FROM (SELECT a.o, CAST(l.key AS INTEGER) + 1 AS n, l.value AS s, l.value REGEXP '^\s*```' AS 囲い,
    sum(l.value REGEXP '^\s*```') OVER (PARTITION BY a.o ORDER BY CAST(l.key AS INTEGER)) AS 回 FROM 対象 a, json_each(分ける(全文(a.file), '\r?\n')) l WHERE 全文(a.file) IS NOT NULL)
  WHERE NOT 囲い AND 回 % 2 = 0 AND 刈る(s) <> '' AND NOT s REGEXP '^\s*#' AND NOT s REGEXP '^\s*\|[\s:|-]+\|\s*$';
CREATE TABLE 抜け AS SELECT r.o, r.n, row_number() OVER (PARTITION BY r.o ORDER BY r.n) AS k FROM 記載 r WHERE NOT EXISTS (SELECT 1 FROM 範囲の数 g WHERE g.o = r.o AND r.n BETWEEN g.a AND g.b);

CREATE TABLE 分類(o INTEGER, c TEXT, w INTEGER);
INSERT INTO 分類 VALUES (0, '不足', 1), (1, '曖昧', 2), (2, '矛盾', 0), (3, '推測依存', 3);
CREATE VIEW 件 AS SELECT o, c, (全部の語('<td class="n" data-c="' || c || '">(\d+)</td>', 本.t)) ->> 0 AS n, json_array_length(全部の語('<td class="c"><span class="cat [^"]*">' || c || '\(', 本.t)) AS 実 FROM 分類, 本;
CREATE VIEW 数 AS SELECT (SELECT count(*) FROM 指) AS 全, json_array_length(全部の語('<tr class="f" ', t)) AS 行, (全部の語('<td class="n" data-c="合計">(\d+)</td>', t)) ->> 0 AS 合計,
  (全部の語('<strong id="verdict">([\s\S]*?)</strong>', t)) ->> 0 AS 結論 FROM 本;
CREATE VIEW 上位 AS SELECT
  coalesce((SELECT group_concat(CAST(value AS INTEGER) + 1, '、' ORDER BY key) FROM json_each(全部の語('<tr class="top" [^>]*data-i="(\d+)"', t))), '') AS 出た,
  coalesce((SELECT group_concat(i + 1, '、' ORDER BY w, i) FROM (SELECT 指.i, coalesce(分類.w, -1) AS w FROM 指 LEFT JOIN 分類 ON 分類.c = 指.v ->> '$.category' ORDER BY w, 指.i LIMIT 5)), '') AS 決まり FROM 本;

CREATE VIEW 見つけた(o, m, 理由) AS
  SELECT 0, 0, 'HTML が、点検の結果のデータ(script id="data")を持たない' FROM D WHERE j IS NULL
  UNION ALL SELECT 1, (i * 100) * 100000, '指摘 ' || (i + 1) || ': ' || file || ' の ' || line || ' 行目を読めない' FROM 指 WHERE line IS NOT NULL AND i NOT IN (SELECT i FROM 原文)
  UNION ALL SELECT 1, i * 10000000 + 1, '指摘 ' || (i + 1) || ': 指摘の一覧に、原文の欄がない' FROM 指 WHERE i NOT IN (SELECT i FROM 欄の値 WHERE cls = 'q')
  UNION ALL SELECT 1, (指.i * 100 + 2) * 100000, '指摘 ' || (指.i + 1) || ': 原文が、元のファイルの文と一致しない(HTML「' || coalesce(v ->> '$.quote', 'undefined') || '」、元「' || w.q || '」)'
    FROM 指 JOIN (SELECT i, CASE WHEN line IS NULL THEN 'なし(書かれていない)' ELSE (SELECT quote FROM 原文 WHERE 原文.i = 指.i) END AS q FROM 指) w ON w.i = 指.i WHERE w.q IS NOT NULL AND v ->> '$.quote' IS NOT w.q
  UNION ALL SELECT 1, (i * 100 + 3) * 100000, '指摘 ' || (i + 1) || ': AI が読むときの問題が空' FROM (SELECT i, 刈る(coalesce((SELECT t FROM 欄の値 WHERE cls = 'p' AND 欄の値.i = 指.i), '')) AS p FROM 指) WHERE p = ''
  -- 括弧の外の「。」で分けた文のうち、「。」で終わる文が 2 つで、2 つ目が決まった形
  UNION ALL SELECT 1, (q.i * 100 + 3) * 100000, '指摘 ' || (q.i + 1) || ': AI が読むときの問題が、2 文目を「そのため、〜が 1 通りに決まらない。」とした 2 文でない' FROM 問題の文 q
    WHERE q.p <> '' AND NOT ((SELECT count(*) FROM 分けた文 s WHERE s.i = q.i AND s.t GLOB '*。') = 2
      AND (SELECT t FROM 分けた文 s WHERE s.i = q.i AND s.t GLOB '*。' ORDER BY part LIMIT 1 OFFSET 1) REGEXP '^そのため、[\s\S]*が ?1 ?通りに決まらない。$')
  UNION ALL SELECT 1, ((o / 10) * 100 + 10 + o % 10) * 100000 + k, 所 || 'に、ファイルのパスのない行の番号がある(「' || w || '」)' FROM 裸 JOIN 文 USING(o) WHERE o < 100000000
  UNION ALL SELECT 1, ((o / 10) * 100 + 20 + o % 10) * 100000 + g * 10000 + k, 所 || 'に、記号で場所を指す参照がある(「' || w || '」)' FROM 参照 JOIN 文 USING(o) WHERE o < 100000000
  UNION ALL SELECT 2, o * 100000 + k, 所 || 'に、ファイルのパスのない行の番号がある(「' || w || '」)' FROM 裸 JOIN 文 USING(o) WHERE o >= 100000000
  UNION ALL SELECT 3, o * 100000 + g * 10000 + k, 所 || 'に、記号で場所を指す参照がある(「' || w || '」)' FROM 参照 JOIN 文 USING(o) WHERE o >= 100000000
  UNION ALL SELECT 4, o * 10, file || ': 点検した行の番号の記録がないか、形が「3-5,8」の形でない' FROM 対象 WHERE o IN (SELECT o FROM 形の悪い)
  UNION ALL SELECT 4, o * 10 + 1, file || ' を読めない' FROM 対象 WHERE o NOT IN (SELECT o FROM 形の悪い) AND 全文(file) IS NULL
  UNION ALL SELECT 4, o * 10 + 2, file || ': 点検した記載の件数が ' || coalesce(e ->> '$.count', 'undefined') || ' 件で、元のファイルの記載の行の ' || (SELECT count(*) FROM 記載 WHERE 記載.o = 対象.o) || ' 件と合わない'
    FROM 対象 WHERE o NOT IN (SELECT o FROM 形の悪い) AND 全文(file) IS NOT NULL AND e ->> '$.count' IS NOT (SELECT count(*) FROM 記載 WHERE 記載.o = 対象.o)
  UNION ALL SELECT 4, o * 10 + 3, file || ': 記載の行 ' || (SELECT count(*) FROM 記載 WHERE 記載.o = 対象.o) || ' 行のうち、点検していない行が ' || (SELECT count(*) FROM 抜け WHERE 抜け.o = 対象.o) || ' 行ある('
      || (SELECT group_concat(n, '、' ORDER BY n) FROM 抜け WHERE 抜け.o = 対象.o AND k <= 20) || CASE WHEN (SELECT count(*) FROM 抜け WHERE 抜け.o = 対象.o) > 20 THEN '、…' ELSE '' END || ')'
    FROM 対象 WHERE o NOT IN (SELECT o FROM 形の悪い) AND 全文(file) IS NOT NULL AND o IN (SELECT o FROM 抜け)
  UNION ALL SELECT 5, 0, '指摘の一覧の行が ' || 行 || ' 行で、指摘の ' || 全 || ' 件と合わない' FROM 数, D WHERE j IS NOT NULL AND 行 <> 全
  UNION ALL SELECT 6, o, 'まとめの「' || c || '」が ' || coalesce(n, 'null') || ' 件で、指摘の一覧の ' || 実 || ' 件と合わない' FROM 件, D WHERE j IS NOT NULL AND CAST(n AS INTEGER) IS NOT 実
  UNION ALL SELECT 7, 0, 'まとめの合計が ' || coalesce(合計, 'null') || ' 件で、指摘の一覧の ' || 行 || ' 行と合わない' FROM 数, D WHERE j IS NOT NULL AND (CAST(合計 AS INTEGER) IS NOT 行 OR (SELECT sum(coalesce(CAST(n AS INTEGER), 0)) FROM 件) <> 行)
  UNION ALL SELECT 8, 0, 'まとめの「このまま AI に渡せるか」が「' || replace(replace(replace(replace(coalesce(結論, 'なし'), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') || '」で、指摘の ' || 全 || ' 件から決まる「' || 決 || '」と合わない'
    FROM (SELECT *, CASE WHEN 全 THEN '渡せない(指摘が ' || 全 || ' 件ある)' ELSE '渡せる' END AS 決 FROM 数), D WHERE j IS NOT NULL AND 結論 IS NOT 決
  UNION ALL SELECT 9, 0, 'まとめの「渡す前に決めること」が指摘 ' || coalesce(nullif(出た, ''), 'なし') || ' で、重い順の上から決まる指摘 ' || coalesce(nullif(決まり, ''), 'なし') || ' と合わない' FROM 上位, D WHERE j IS NOT NULL AND 出た <> 決まり
  UNION ALL SELECT 10, 0, 'HTML が、外のファイルか URL を読む' FROM H, D WHERE j IS NOT NULL AND (lower(t) REGEXP '<(?:script|img|iframe|link)[^>]+(?:src|href)\s*=\s*["'']?(?:https?:)?//'
    OR lower(t) REGEXP '@import|url\(\s*["'']?(?:https?:)?//' OR lower(t) REGEXP '<link\b');

CREATE TABLE 問題の文 AS SELECT i, 刈る(coalesce((SELECT t FROM 欄の値 WHERE cls = 'p' AND 欄の値.i = 指.i), '')) AS p FROM 指;
CREATE TABLE 分けた文 AS WITH RECURSIVE r(i, p, c, d, part) AS (
  SELECT i, 0, '', 0, 0 FROM 問題の文
  UNION ALL SELECT r.i, r.p + 1, substr(q.p, r.p + 1, 1),
    CASE WHEN instr('（(「『【［[', substr(q.p, r.p + 1, 1)) THEN r.d + 1 WHEN instr('）)」』】］]', substr(q.p, r.p + 1, 1)) AND r.d > 0 THEN r.d - 1 ELSE r.d END,
    r.part + (r.c = '。' AND r.d = 0)
  FROM r JOIN 問題の文 q ON q.i = r.i WHERE r.p < length(q.p))
  SELECT i, part, group_concat(c, '' ORDER BY p) AS t FROM r WHERE p > 0 GROUP BY i, part;

CREATE TABLE 順 AS SELECT 理由 FROM 見つけた ORDER BY o, m;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' を読めない', 'HTML のパスと読む権限を確かめてから、もう一度実行する。', 2 FROM H WHERE t IS NULL
  UNION ALL SELECT '引数', '引数が多い', '引数を html:=<点検の結果の HTML のパス> の 1 つにして、もう一度実行する。', 2 FROM 値 WHERE 名前 <> 'html'
  UNION ALL SELECT 道, 理由, 'HTML を作り直すか、点検の結果の JSON を直してから、もう一度確かめる', 1 FROM 順 CROSS JOIN H WHERE t IS NOT NULL;
