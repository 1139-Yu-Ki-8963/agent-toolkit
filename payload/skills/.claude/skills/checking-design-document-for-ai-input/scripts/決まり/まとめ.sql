-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-html.sql
-- 点検の結果の HTML の原文、件数、まとめの値、点検した行、問題の文の形が、元の設計書と指摘から決まる値に合うかを確かめる。
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/check-html.sql html:="<点検の結果の HTML のパス>"
-- 先に: まとめ.sql/原文の確かめ.sql
-- 先に: まとめ.sql/原文.sql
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
-- ■ render-html.sql
-- 点検の結果の画面。表 入力(j) は点検の結果の JSON、表 原文(i, quote) は元の設計書から切り出した文(決まり/まとめ.sql/原文.sql)。ビュー 出力(json) の 1 行がひな形の値
CREATE TABLE J AS SELECT j FROM 入力;
CREATE TABLE G(分類 TEXT, o INTEGER, w INTEGER, k TEXT);
INSERT INTO G VALUES ('不足', 0, 1, 'k1'), ('曖昧', 1, 2, 'k2'), ('矛盾', 2, 0, 'k3'), ('推測依存', 3, 3, 'k4');
CREATE TABLE 観点 AS SELECT CAST(key AS INTEGER) AS o, value ->> 0 AS c, value ->> 1 AS v FROM json_each('[["不足","完全性"],["不足","条件の網羅性"],["不足","データ定義"],["不足","エラー仕様"],["不足","状態遷移"],["不足","処理順序"],["不足","追跡可能性"],["曖昧","一意性"],["曖昧","具体性"],["曖昧","条件と結果の対応"],["曖昧","境界値"],["曖昧","参照先"],["曖昧","用語統一"],["矛盾","整合性"],["推測依存","前提・制約"],["推測依存","知識依存性"],["推測依存","実装決定性"],["推測依存","テスト決定性"]]');
CREATE TABLE 対象 AS SELECT CAST(t.key AS INTEGER) AS o, t.value AS p FROM J, json_each(J.j, '$.targets') t;
CREATE TABLE 上流 AS SELECT CAST(t.key AS INTEGER) AS o, t.value AS p FROM J, json_each(J.j, '$.upstreams') t;
CREATE TABLE 項目 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS v, e.value ->> '$.name' AS name, e.value ->> '$.mark' AS mark FROM J, json_each(J.j, '$.items') e;
CREATE TABLE 指 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS v, e.value ->> '$.category' AS cat, coalesce(e.value ->> '$.viewpoint', 'undefined') AS vp,
  coalesce(e.value ->> '$.file', 'undefined') AS file, e.value ->> '$.line' AS line, CASE WHEN e.value ->> '$.line' IS NULL THEN 'なし(書かれていない)' ELSE (SELECT quote FROM 原文 WHERE 原文.i = CAST(e.key AS INTEGER)) END AS quote,
  CASE WHEN e.value ->> '$.line' IS NULL THEN coalesce(e.value ->> '$.file', 'undefined') || CASE WHEN e.value ->> '$.heading' = '設計書の全体' THEN ' の設計書の全体' ELSE ' の「' || coalesce(e.value ->> '$.heading', 'undefined') || '」' END
    ELSE coalesce(e.value ->> '$.file', 'undefined') || ' の「' || coalesce(e.value ->> '$.heading', 'undefined') || '」の ' || (e.value ->> '$.line') || ' 行目'
      || coalesce('(同じ文: ' || nullif((SELECT group_concat(coalesce(e.value ->> '$.file', 'undefined') || ' の ' || n.value || ' 行目', '、' ORDER BY n.key) FROM json_each(e.value, '$.otherLines') n), '') || ')', '') END AS place
  FROM J, json_each(J.j, '$.findings') e;

-- 中止は、キー、項目の有無、指摘ごとの分類と原文の順の、最初の 1 件
CREATE VIEW 中止(o, 理由) AS
  SELECT CAST(k.key AS INTEGER), (SELECT 本文 FROM ファイル WHERE 名 = '入力の道') || ' が、キー「' || k.value || '」を持たない' FROM J, json_each('["stage","targets","upstreams","items","findings","checked"]') k WHERE json_type(J.j, '$.' || k.value) IS NULL
  UNION ALL SELECT 100 + i, '項目「' || coalesce(name, 'undefined') || '」の有無「' || coalesce(mark, 'undefined') || '」が、○、△、×、判定できない のどれでもない' FROM 項目 WHERE mark IS NULL OR mark NOT IN ('○', '△', '×', '判定できない')
  UNION ALL SELECT 1000000 + i * 2, '指摘 ' || (i + 1) || ' の分類「' || coalesce(cat, 'undefined') || '」が、不足、曖昧、矛盾、推測依存 のどれでもない' FROM 指 WHERE cat IS NULL OR cat NOT IN (SELECT 分類 FROM G)
  UNION ALL SELECT 1000001 + i * 2, CASE WHEN 全文(file) IS NULL THEN file || ' を読めない(' || 読めない理由(file) || ')' ELSE '指摘 ' || (i + 1) || ' の原文を、' || file || ' の ' || line || ' 行目から切り出せない' END FROM 指 WHERE line IS NOT NULL AND coalesce(quote, '') = '';

-- 画面に出す文では、対象の設計書と上流の設計書と要件のフルパスを、ファイル名に置き換える。ファイル名が同じ 2 つ以上のファイルは、フルパスのままにする
CREATE TABLE パス AS SELECT o, p FROM 対象 UNION ALL SELECT 100000 + o, p FROM 上流;
CREATE TABLE 名の一覧 AS SELECT 名前(p) AS n, max(o) AS o FROM パス GROUP BY 実体(p);
CREATE TABLE 形 AS SELECT min(o) AS o, f FROM (
  SELECT p.o * 10 + x.k AS o, x.f FROM パス p, (SELECT 0 AS k, p AS f, o FROM パス UNION ALL SELECT 1, 絶対の道(p), o FROM パス UNION ALL SELECT 2, 実体(p), o FROM パス
    UNION ALL SELECT 3, 置換(絶対の道(p), '^/private(?=/)', '', ''), o FROM パス UNION ALL SELECT 4, 置換(実体(p), '^/private(?=/)', '', ''), o FROM パス) x WHERE x.o = p.o) GROUP BY f;
CREATE TABLE 短く AS SELECT json_group_array(json_array(f, 名前(f)) ORDER BY 字数(f) DESC, o) AS m FROM 形 WHERE (SELECT count(*) FROM 名の一覧 WHERE n = 名前(f)) = 1;
CREATE VIEW 文(s) AS
  SELECT coalesce(nullif(v ->> '$.missing', ''), 'なし') FROM 項目 UNION SELECT coalesce(nullif(v ->> '$.places', ''), 'なし') FROM 項目
  UNION SELECT place FROM 指 UNION SELECT coalesce(v ->> '$.problem', '') FROM 指 UNION SELECT p FROM 対象;
CREATE TABLE 出す AS SELECT s, 置換(esc(順に置換(s, (SELECT m FROM 短く))), '([0-9０-９]+(?:[-〜～][0-9０-９]+)?\s*行目)', 'g', '<span class="nw">$1</span>') AS d FROM 文;
CREATE UNIQUE INDEX 出す_s ON 出す(s);

CREATE TABLE 件 AS SELECT g.分類, g.o, (SELECT count(*) FROM 指 WHERE cat = g.分類) AS n FROM G g;
CREATE TABLE 上位 AS SELECT row_number() OVER (ORDER BY g.w, 指.i) AS r, 指.* FROM 指 JOIN G g ON g.分類 = 指.cat ORDER BY g.w, 指.i LIMIT 5;
CREATE VIEW 数 AS SELECT (SELECT count(*) FROM 指) AS 全, (SELECT count(*) FROM 上流) AS 上, (SELECT count(*) FROM 対象) AS 対;
CREATE VIEW 札 AS SELECT i, '<span class="cat ' || coalesce((SELECT k FROM G WHERE 分類 = cat), '') || '">' || esc(cat || '(' || vp || ')') || '</span>' AS s FROM 指;

CREATE VIEW まとめ AS SELECT
  '<p class="verdict" data-ok="' || CASE WHEN 全 THEN 'no' ELSE 'yes' END || '">このまま AI に渡せるか: <strong id="verdict">' || CASE WHEN 全 THEN '渡せない(指摘が ' || 全 || ' 件ある)' ELSE '渡せる' END || '</strong>'
    || CASE WHEN 上 THEN '' ELSE '(上流の設計書と要件がないので、設計書の間の矛盾と追跡可能性は判定できない)' END || '</p>'
  || '<h3>点検した設計書(' || 対 || ' 本)</h3><div class="wrap"><table class="t-files"><thead><tr><th>ファイル名</th><th>指摘の件数</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr><td>' || (SELECT d FROM 出す WHERE s = t.p) || '</td><td class="n">' || (SELECT count(*) FROM 指 WHERE v ->> '$.file' = t.p) || '</td></tr>', '' ORDER BY t.o) FROM 対象 t), '') || '</tbody></table></div>'
  || '<h3>渡す前に決めること(重い順の上から 5 件)</h3><div class="wrap"><table class="t-top click"><thead><tr><th>順位</th><th>場所</th><th>分類</th><th>AI が読むときの問題</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr class="top" tabindex="0" data-i="' || t.i || '"><td class="r">' || t.r || '</td><td class="sub">' || (SELECT d FROM 出す WHERE s = t.place) || '</td><td>' || (SELECT s FROM 札 WHERE 札.i = t.i) || '</td><td>' || (SELECT d FROM 出す WHERE s = coalesce(t.v ->> '$.problem', '')) || '</td></tr>', '' ORDER BY t.r) FROM 上位 t), '<tr><td colspan="4">なし</td></tr>')
  || '</tbody></table></div>' || CASE WHEN 全 > 5 THEN '<p class="sub">ほかに ' || (全 - 5) || ' 件あります。すべての指摘は「3. 指摘の一覧」にあります。</p>' ELSE '' END
  || '<h3>分類ごとの件数</h3><div class="wrap"><table class="t-sum"><thead><tr><th>分類</th><th>件数</th></tr></thead><tbody>'
  || (SELECT group_concat('<tr><td>' || 分類 || '</td><td class="n" data-c="' || 分類 || '">' || n || '</td></tr>', '' ORDER BY o) FROM 件) || '<tr class="total"><td>合計</td><td class="n" data-c="合計">' || 全 || '</td></tr></tbody></table></div>' AS s FROM 数;

CREATE VIEW 項目の画面 AS SELECT '<div class="wrap"><table class="t-items"><thead><tr><th>項目</th><th>有無</th><th>足りない要素</th><th>書かれている箇所</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr><td>' || esc(name) || '</td><td><span class="mark ' || CASE mark WHEN '○' THEN 'ok' WHEN '△' THEN 'part' WHEN '×' THEN 'no' ELSE 'na' END || '">' || esc(mark) || '</span></td><td>'
    || (SELECT d FROM 出す WHERE s = coalesce(nullif(v ->> '$.missing', ''), 'なし')) || '</td><td class="sub">' || (SELECT d FROM 出す WHERE s = coalesce(nullif(v ->> '$.places', ''), 'なし')) || '</td></tr>', '' ORDER BY i) FROM 項目), '') || '</tbody></table></div>' AS s;

CREATE VIEW 指摘の画面 AS SELECT '<div class="wrap"><table class="t-finds click"><thead><tr><th>場所</th><th>原文</th><th>分類</th><th>AI が読むときの問題</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr class="f" tabindex="0" data-i="' || i || '" data-vp="' || esc(v ->> '$.viewpoint') || '"><td class="sub">' || (SELECT d FROM 出す WHERE s = place) || '</td><td class="q" data-i="' || i || '">'
    || CASE WHEN 置換(coalesce(quote, ''), '`', 'g', '') GLOB '|*' THEN (SELECT group_concat(esc(刈る(c.value)), '<span class="sep">｜</span>' ORDER BY c.key) FROM json_each(分割(置換(置換(quote, '`', 'g', ''), '^\||\|$', 'g', ''), '(?<!\\)\|')) c) ELSE esc(置換(quote, '`', 'g', '')) END
    || '</td><td class="c">' || (SELECT s FROM 札 WHERE 札.i = 指.i) || '</td><td class="p" data-i="' || i || '">' || (SELECT d FROM 出す WHERE s = coalesce(v ->> '$.problem', '')) || '</td></tr>', '' ORDER BY i) FROM 指),
    '<tr><td colspan="4">AI が推測せずに実装とテストまで進められない箇所は、見つかりませんでした。</td></tr>') || '</tbody></table></div>' AS s;

CREATE VIEW 条件の画面 AS SELECT '<div class="wrap"><table class="t-cond"><thead><tr><th>項目</th><th>値</th></tr></thead><tbody>'
  || '<tr><td>工程</td><td>' || esc((SELECT j ->> '$.stage' FROM J)) || '</td></tr>'
  || '<tr><td>対象の設計書</td><td>' || esc(coalesce((SELECT group_concat(p, '、' ORDER BY o) FROM 対象), 'なし')) || '</td></tr>'
  || '<tr><td>上流の設計書と要件</td><td>' || esc(coalesce((SELECT group_concat(p, '、' ORDER BY o) FROM 上流), 'なし')) || '</td></tr>'
  || CASE WHEN (SELECT 上 FROM 数) THEN '' ELSE '<tr><td>判定できないこと</td><td>上流の設計書と要件がないので、設計書の間の矛盾と追跡可能性は判定できない</td></tr>' END
  || '<tr><td>点検した日時</td><td>' || (SELECT 本文 FROM ファイル WHERE 名 = '時刻') || '</td></tr></tbody></table></div>' AS s;

CREATE VIEW 観点の札 AS SELECT o, c, v, CASE WHEN v = '追跡可能性' AND (SELECT 上 FROM 数) = 0 THEN '判定できない' ELSE (SELECT count(*) FROM 指 WHERE 指.v ->> '$.viewpoint' = 観点.v) || ' 件' END AS 件の字,
  (SELECT count(*) FROM 指 WHERE 指.v ->> '$.viewpoint' = 観点.v) AS n FROM 観点;
CREATE VIEW 観点のボタン AS SELECT group_concat('<button type="button" class="vp" data-vp="' || esc(v) || '" data-label="' || esc(c || '(' || v || ')') || '" data-count="' || 件の字 || '"><span>' || esc(c || '(' || v || ')') || '</span><span class="cnt' || CASE WHEN n > 0 THEN ' hit' ELSE '' END || '">' || 件の字 || '</span></button>', '' ORDER BY o) AS s FROM 観点の札;

CREATE VIEW 画面(o, id, 題, 本文) AS
  SELECT 0, 'sum', '1. まとめ', s FROM まとめ UNION ALL SELECT 1, 'items', '2. 工程の項目の有無', s FROM 項目の画面
  UNION ALL SELECT 2, 'finds', '3. 指摘の一覧', s FROM 指摘の画面 UNION ALL SELECT 3, 'cond', '4. 点検の条件', s FROM 条件の画面;

CREATE VIEW 出力 AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 中止) THEN json_object('中止', json_object('理由', (SELECT 理由 FROM 中止 ORDER BY o LIMIT 1))) ELSE json_object(
  '件数', (SELECT 全 FROM 数),
  'nav', (SELECT group_concat('<button type="button" class="scr" data-v="' || id || '"' || CASE WHEN o THEN '' ELSE ' aria-current="true"' END || '>' || 題 || '</button>'
      || CASE WHEN id = 'finds' THEN '<button type="button" class="vpt" aria-expanded="false" aria-controls="vps">観点で絞る(18)</button><div class="vps" id="vps">' || (SELECT s FROM 観点のボタン) || '</div>' ELSE '' END, '' ORDER BY o) FROM 画面),
  'main', (SELECT group_concat('<section id="' || id || '"' || CASE WHEN o THEN ' hidden' ELSE '' END || '><h2>' || 題 || '</h2>' || 本文 || CASE WHEN id = 'finds' THEN '<p class="empty" id="empty" hidden></p>' ELSE '' END || '</section>', '' ORDER BY o) FROM 画面),
  'd', json_object('stage', json((SELECT j -> '$.stage' FROM J)), 'targets', json((SELECT j -> '$.targets' FROM J)), 'upstreams', json((SELECT j -> '$.upstreams' FROM J)), 'checked', json((SELECT j -> '$.checked' FROM J)),
    'items', json((SELECT json_group_array(json(CASE WHEN json_type(v, '$.name') IS NULL THEN json_object('places', coalesce(nullif(v ->> '$.places', ''), 'なし')) ELSE json_object('name', json(v -> '$.name'), 'places', coalesce(nullif(v ->> '$.places', ''), 'なし')) END) ORDER BY i) FROM 項目)),
    'total', (SELECT 全 FROM 数),
    'counts', json((SELECT json_group_object(分類, n ORDER BY o) FROM 件)),
    'findings', json((SELECT json_group_array(json(json_remove(json_object(
        'file', json(coalesce(v -> '$.file', 'null')), 'line', json(coalesce(v -> '$.line', 'null')),
        'endLine', json(CASE WHEN coalesce(v -> '$.endLine', 'null') IN ('null', '0', 'false', '""') THEN 'null' ELSE v -> '$.endLine' END),
        'sentence', json(CASE WHEN coalesce(v -> '$.sentence', 'null') IN ('null', '0', 'false', '""') THEN '1' ELSE v -> '$.sentence' END),
        'quote', quote, 'problem', json(coalesce(v -> '$.problem', 'null')), 'guess', json(coalesce(v -> '$.guess', 'null')), 'fix', json(coalesce(v -> '$.fix', 'null')),
        'place', place, 'category', cat, 'label', cat || '(' || vp || ')'),
      CASE WHEN json_type(v, '$.file') IS NULL THEN '$.file' ELSE '$.__' END, CASE WHEN json_type(v, '$.problem') IS NULL THEN '$.problem' ELSE '$.__' END,
      CASE WHEN json_type(v, '$.guess') IS NULL THEN '$.guess' ELSE '$.__' END, CASE WHEN json_type(v, '$.fix') IS NULL THEN '$.fix' ELSE '$.__' END)) ORDER BY i) FROM 指)))
) END AS json;
-- ■ 原文.sql
-- 指摘の場所(表 指摘: i, file, line, endLine, sentence。行と文の番号は JSON の字)の原文を、元の設計書から切り出す。画面の 決まり/まとめ.sql/render-html.sql と、確かめの 決まり/まとめ.sql/check-html.sql が使う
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
-- ■ 原文の指摘.sql
-- 画面の側: 指摘の場所を、決まり/まとめ.sql/原文.sql が読む表に入れる
CREATE TABLE 指摘 AS SELECT CAST(f.key AS INTEGER) AS i, f.value ->> '$.file' AS file, f.value -> '$.line' AS line, f.value -> '$.endLine' AS endLine, f.value -> '$.sentence' AS sentence
  FROM 入力, json_each(入力.j, '$.findings') f;
-- ■ 原文の確かめ.sql
-- 確かめの側: HTML に埋めた点検の結果を D(j) に取り出し、指摘の場所を、決まり/まとめ.sql/原文.sql が読む表に入れる
CREATE TABLE H AS SELECT v.値 AS 道, 全文(v.値) AS t FROM 値 v WHERE v.名前 = 'html';
CREATE TABLE D AS SELECT (全部の語('<script id="data" type="application/json">([\s\S]*?)</script>', t)) ->> 0 AS j FROM H WHERE t IS NOT NULL;
CREATE TABLE 指摘 AS SELECT CAST(f.key AS INTEGER) AS i, f.value ->> '$.file' AS file, f.value -> '$.line' AS line, f.value -> '$.endLine' AS endLine, f.value -> '$.sentence' AS sentence
  FROM D, json_each(D.j, '$.findings') f;
