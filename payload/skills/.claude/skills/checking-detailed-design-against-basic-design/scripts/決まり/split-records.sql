-- 基本設計の資料の見出しと空行を除くすべての行を、決まった区切りで記載に切り、見出しの範囲で観点を付けて、記載の場所.json に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/split-records.sql 一覧=<資料の一覧.json> 観点=<観点と資料の場所.json> 除外=<除いた資料.json> 形:=<形のファイル> 根:=<リポジトリのフォルダ> 作業:=<一時フォルダ> [確かめるだけ:=はい]
-- 終了: 0 は正常。1 は形のファイルか資料を読めないか、書けない。2 は呼び出しの誤りか、入力が決まりに合わない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
-- 何度も引く中間の結果は表にする(ビューのままだと、引くたびに計算し直して遅くなる)
CREATE VIEW 引数(形, 根, 作業) AS SELECT a.値, b.値, c.値 FROM 値 a, 値 b, 値 c WHERE a.名前 = '形' AND b.名前 = '根' AND c.名前 = '作業' AND a.値 <> '' AND b.値 <> '' AND c.値 <> '';
CREATE VIEW 配列(名前, 中身) AS SELECT 名前, 中身 FROM ファイル WHERE json_type(中身) = 'array';
-- 置き場の決め方の章で、2 つの言い方のうち先に出る行が決める
CREATE VIEW 形の行(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 引数, json_each(分ける(全文(引数.形), '\r?\n')) j WHERE 全文(引数.形) IS NOT NULL;
CREATE VIEW 決め方(m) AS SELECT iif(instr(s, '依頼で指定した資料'), 'specified', 'searched') FROM 形の行 a
  WHERE (instr(s, '依頼で指定した資料') OR instr(s, 'リポジトリから探した')) AND NOT regexp('^## ', s)
  AND (SELECT 刈る(h.s) FROM 形の行 h WHERE h.i < a.i AND regexp('^## ', h.s) ORDER BY h.i DESC LIMIT 1) = '## 置き場の決め方' ORDER BY i LIMIT 1;
CREATE VIEW 観点(vi, id, v) AS SELECT CAST(j.key AS INTEGER), CAST(j.value ->> 'id' AS TEXT), j.value FROM 配列, json_each(配列.中身) j WHERE 配列.名前 = '観点' AND j.value ->> 'scope' = '対象';
CREATE VIEW 基本(vi, ei, id, 表記, file, 見出し) AS SELECT v.vi, CAST(e.key AS INTEGER), v.id, e.value ->> 'file', NFC(COALESCE(e.value ->> 'file', '')), COALESCE(e.value ->> 'heading', '')
  FROM 観点 v, json_each(v.v, '$.basic') e WHERE json_type(e.value, '$.readable') IS NOT 'false';
CREATE VIEW 除く(file) AS SELECT NFC(COALESCE(j.value ->> 'file', '')) FROM 配列, json_each(配列.中身) j WHERE 配列.名前 = '除外';
CREATE TABLE 対象 AS WITH t(file, 道) AS ( SELECT file, つなぐ(根, file) FROM 引数, (
    SELECT NFC(COALESCE(j.value ->> 'file', '')) AS file FROM 配列, json_each(配列.中身) j, 決め方 WHERE m = 'specified' AND 配列.名前 = '一覧' AND j.value ->> 'side' = '基本設計' AND json_type(j.value, '$.readable') = 'true'
    UNION SELECT file FROM 基本, 決め方 WHERE m = 'searched')
  WHERE file NOT IN (SELECT file FROM 除く)) SELECT * FROM t;
-- 全文の分け方は 1 回だけ計算する(行ごとに呼ぶと、大きい資料で記憶が足りなくなる)
CREATE TABLE 行0 AS WITH t(file, i, n, s) AS (   WITH f AS MATERIALIZED (SELECT file, 分ける(全文(道), '\r?\n') AS a FROM 対象 WHERE ファイルか(道) AND 全文(道) IS NOT NULL)
  SELECT file, CAST(j.key AS INTEGER) + 1, json_array_length(a) - (json_array_length(a) > 1 AND a ->> '$[#-1]' = ''), j.value
  FROM f, json_each(a) j) SELECT * FROM t;
CREATE TABLE 行1 AS WITH t(file, i, n, s, t, 拡, 見, 芯0) AS ( SELECT file, i, n, s, 刈る(s),
  CASE WHEN regexp('[^/]\.(html|xml|json|yaml|yml)$', lower(file)) THEN 'line' WHEN regexp('[^/]\.(csv|tsv)$', lower(file)) THEN 'row' ELSE 'md' END,
  iif(regexp('^#{1,6}\s+', s), length(全部の語('^(#{1,6})\s', s) ->> 0), 0),
  iif(substr(刈る(s), 1, 1) = '|', substr(刈る(s), 2), 刈る(s))
  FROM 行0 WHERE i <= n) SELECT * FROM t;
CREATE TABLE 行2 AS WITH t(file, i, n, s, t, 拡, 段, 題, 芯) AS ( SELECT file, i, n, s, t, 拡, 見,
  iif(見, NFC(刈る(全部の語('^([\s\S]*?)(?:\s+#+\s*)?$', 全部の語('^#{1,6}\s+(.*)$', s) ->> 0) ->> 0)), NULL),
  iif(length(芯0) >= 2 AND substr(芯0, -1) = '|' AND substr(芯0, -2, 1) <> '\', substr(芯0, 1, length(芯0) - 1), 芯0)
  FROM 行1) SELECT * FROM t;
CREATE TABLE 行3 AS WITH t(file, i, n, s, t, 拡, 段, 題, 区切り, 数, 縦) AS ( SELECT file, i, n, s, t, 拡, 段, 題,
  regexp('(^|[^\\])\|', s) AND regexp('^\s*:?-+:?\s*(\|\s*:?-+:?\s*)*$', 芯),
  json_array_length(分ける(芯, '(?<!\\)\|')), regexp('(^|[^\\])\|', s) FROM 行2) SELECT * FROM t;
CREATE TABLE 行4 AS WITH t(file, i, n, s, t, 拡, 段, 題, 頭, 縦, 種) AS (   WITH w AS MATERIALIZED (SELECT * FROM 行3)
  SELECT a.file, a.i, a.n, a.s, a.t, a.拡, a.段, a.題,
  a.区切り = 0 AND COALESCE(b.区切り, 0) AND a.数 = b.数, a.縦,
  CASE WHEN a.t = '' THEN 'blank' WHEN a.段 OR regexp('^={1,6}\s+\S', a.s) THEN 'heading' WHEN regexp('^\s*(```|~~~)', a.s) THEN 'fence'
    WHEN substr(a.t, 1, 1) = '|' THEN iif(a.区切り OR COALESCE(b.区切り, 0), 'skip', 'row')
    WHEN regexp('^\s*([-*+]|\d+[.)])\s+', a.s) THEN 'item' ELSE 'text' END
  FROM w a LEFT JOIN w b ON b.file = a.file AND b.i = a.i + 1) SELECT * FROM t;
-- 1 行ずつ進め、囲みの中か、表の中か、前の記載の続きかを持つ。新は記載の始まり、続は前の記載の続き
CREATE TABLE 歩 AS WITH t(file, i, 中, 記, 新, 続) AS (   WITH RECURSIVE 元 AS MATERIALIZED (SELECT * FROM 行4 WHERE 拡 = 'md'),
  進(file, i, 中, 記, 新, 続) AS (
    SELECT file, 0, '', '', 0, 0 FROM 対象
    UNION ALL
    SELECT x.file, x.i,
      CASE WHEN p.中 = 'fence' THEN iif(x.種 = 'fence', '', 'fence') WHEN p.中 = 'sep' THEN 'table' WHEN p.中 = 'table' AND x.種 = 'text' AND x.縦 THEN 'table'
        WHEN x.種 = 'text' AND x.頭 THEN 'sep' WHEN x.種 = 'fence' THEN 'fence' ELSE '' END,
      CASE WHEN p.中 = 'fence' OR p.中 = 'sep' OR (p.中 = 'table' AND x.種 = 'text' AND x.縦) OR (x.種 = 'text' AND x.頭) THEN ''
        WHEN x.種 = 'item' OR (x.種 = 'text' AND p.記 = 'item' AND regexp('^\s', x.s)) THEN 'item' WHEN x.種 = 'text' THEN 'text' ELSE '' END,
      CASE WHEN p.中 = 'fence' OR p.中 = 'sep' THEN 0 WHEN p.中 = 'table' AND x.種 = 'text' AND x.縦 THEN 1 WHEN x.種 = 'text' AND x.頭 THEN 0
        WHEN x.種 IN ('row', 'fence', 'item') THEN 1 WHEN x.種 = 'text' THEN NOT (p.記 = 'text' OR (p.記 = 'item' AND regexp('^\s', x.s))) ELSE 0 END,
      CASE WHEN p.中 = 'fence' THEN 1 WHEN p.中 = 'sep' OR (x.種 = 'text' AND x.頭) THEN 0 WHEN p.中 = 'table' AND x.種 = 'text' AND x.縦 THEN 0
        WHEN x.種 = 'text' THEN p.記 = 'text' OR (p.記 = 'item' AND regexp('^\s', x.s)) ELSE 0 END
    FROM 進 p JOIN 元 x ON x.file = p.file AND x.i = p.i + 1)
  SELECT * FROM 進 WHERE i > 0) SELECT * FROM t;
CREATE TABLE 区間 AS WITH t(file, a, b) AS (   SELECT file, i, COALESCE(次 - 1, 末) FROM (SELECT file, i, 新, MIN(iif(続, NULL, i)) OVER (PARTITION BY file ORDER BY i ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS 次,
    MAX(i) OVER (PARTITION BY file) AS 末 FROM 歩) WHERE 新
  UNION ALL SELECT file, i, i FROM 行1 WHERE 拡 <> 'md' AND t <> '' AND NOT (拡 = 'row' AND i = 1)
    AND NOT (拡 = 'line' AND (regexp('^[\[\]{}(),;]*$', t) OR regexp('^<\/?[\w:-]+[^>]*>$', t) OR regexp('^<!--.*-->$', t)))) SELECT * FROM t;
-- 観点の見出し(# と前後の空白を除いた字)が当てる範囲。空の見出しは全体
CREATE TABLE 当て AS WITH t(vi, ei, id, 表記, file, 題, 持つ, a, b) AS (   WITH h AS MATERIALIZED (SELECT file, i, n, 段, 題 FROM 行2),
  q AS (SELECT *, NFC(刈る(全部の語('^(?:#{1,6}\s*)?([\s\S]*)$', 見出し) ->> 0)) AS 題 FROM 基本 WHERE file IN (SELECT file FROM 対象))
  SELECT q.vi, q.ei, q.id, q.表記, q.file, q.見出し, EXISTS (SELECT 1 FROM h WHERE h.file = q.file AND h.段), 1, (SELECT MAX(i) FROM h WHERE h.file = q.file) FROM q WHERE q.題 = ''
  UNION ALL SELECT q.vi, q.ei, q.id, q.表記, q.file, q.見出し, 0, h.i, COALESCE((SELECT MIN(k.i) - 1 FROM h k WHERE k.file = h.file AND k.i > h.i AND k.段 BETWEEN 1 AND h.段), h.n)
    FROM q LEFT JOIN h ON h.file = q.file AND h.段 AND h.題 = q.題 WHERE q.題 <> '') SELECT * FROM t;
CREATE VIEW 順(id, o) AS SELECT id, MAX(vi) FROM 観点 GROUP BY id;
CREATE TABLE 記載 AS WITH t(no, file, a, b, ids, 語) AS (   -- 記載の最初の行は空行でないので、突き合わせる語句は始まりの行から取る
  WITH c AS MATERIALIZED (SELECT DISTINCT id, file, a, b FROM 当て WHERE a IS NOT NULL), l AS MATERIALIZED (SELECT file, i, t FROM 行1), k AS MATERIALIZED (SELECT * FROM 区間), ord AS MATERIALIZED (SELECT * FROM 順)
  SELECT row_number() OVER (ORDER BY r.file, r.a), r.file, r.a, r.b,
    (SELECT json_group_array(d.id ORDER BY ord.o) FROM (SELECT DISTINCT c.id FROM c WHERE c.file = r.file AND c.a <= r.a AND r.a <= c.b) d JOIN ord ON ord.id = d.id),
    全部の語('^([\s\S]{0,60})', l.t) ->> 0
  FROM k r JOIN l ON l.file = r.file AND l.i = r.a) SELECT * FROM t;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS o, 0 AS p, 0 AS r, '引数' AS 場所, '使い方: 一覧=、観点=、除外=、形:=、根:=、作業:= が要る。' AS 理由, '引数を足して、もう一度実行する。' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 引数) OR (SELECT COUNT(*) FROM 値 WHERE 名前 IN ('一覧のパス', '観点のパス', '除外のパス')) < 3
  UNION ALL SELECT 1, 0, 0, 形, '形のファイルを読めない: ' || 形, '形のファイルのパスを確かめる。', 1 FROM 引数 WHERE 全文(形) IS NULL
  UNION ALL SELECT 2, 0, 0, 形, '形のファイルの置き場の決め方が「依頼で指定した資料」でも「リポジトリから探した」でもない: ' || 形, '形のファイルを直す。', 2 FROM 引数 WHERE NOT EXISTS (SELECT 1 FROM 決め方)
  UNION ALL SELECT 3, iif(名前 = '一覧の誤り', 0, iif(名前 = '観点の誤り', 1, 2)), 0, 値, '入力の JSON を読めない: ' || 値, '一時フォルダの JSON を確かめる。', 2 FROM 値 WHERE 名前 IN ('一覧の誤り', '観点の誤り', '除外の誤り')
  UNION ALL SELECT 3, iif(名前 = '一覧', 0, iif(名前 = '観点', 1, 2)), 1, 名前, 名前 || ' の JSON が配列でない。', '一時フォルダの JSON を確かめる。', 2 FROM ファイル WHERE 名前 IN ('一覧', '観点', '除外') AND json_type(中身) <> 'array'
  UNION ALL SELECT 4, 0, file, file, '基本設計の資料がない: ' || file, '資料の一覧と観点の資料のパスを確かめる。', 2 FROM 対象 WHERE NOT ファイルか(道)
  UNION ALL SELECT 4, 1, file, file, '基本設計の資料を読めない: ' || file, '読む権限を確かめる。', 1 FROM 対象 WHERE ファイルか(道) AND 全文(道) IS NULL
  UNION ALL SELECT 5, vi, ei, file, '観点 ' || id || ' の ' || 表記 || ' の見出しが空で、ファイルは見出しを持つ', '観点と資料の場所の見出しを直す。', 2 FROM 当て WHERE 持つ
  UNION ALL SELECT 5, vi, ei, file, '観点 ' || id || ' の見出し「' || 題 || '」が ' || 表記 || ' にない', '観点と資料の場所の見出しを直す。', 2 FROM 当て WHERE a IS NULL
  ) ORDER BY o, p, r;
CREATE TABLE 出力 AS WITH t(v, 全, 無) AS ( SELECT json_group_array(json_object('id', 'r' || no, 'viewpoint', COALESCE(ids ->> '$[0]', ''), 'viewpoints', json(ids), 'file', file, 'start', a, 'end', b, 'phrase', 語) ORDER BY no),
  COUNT(*), COALESCE(SUM(json_array_length(ids) = 0), 0) FROM 記載) SELECT * FROM t;
CREATE VIEW 確(だけ) AS SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '確かめるだけ' AND 値 <> '');
CREATE VIEW 出す物(名前, 中身) AS
  WITH o AS MATERIALIZED (SELECT * FROM 出力)
  SELECT '書く', json_array(json_object('先', 作業 || '/記載の場所.json', 'json', json(v), '形', '../references/記載の場所.schema.json')) FROM 引数, o, 確 WHERE NOT だけ
  UNION ALL SELECT '表示', json_array(iif(だけ, '確かめた: ', '書いた: ') || '基本設計の資料 ' || (SELECT COUNT(*) FROM 対象) || ' 本、記載 ' || 全 || ' 件(観点なし ' || 無 || ' 件)') FROM o, 確
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめる。', '終了', 1);
