-- 突き合わせのレポートの画面の値を作る。詳細設計と決定の記録の原文は、引用の場所.json の行の範囲で、元のファイルから切り出す
-- 表 入力(j) は記載の一覧.json。表 ファイル の名: 観点、判定、余分(基本設計に無い仕様.json)、引用、repo、feature、request、started、指定基本、指定詳細、指定決定
CREATE TABLE 準備 AS SELECT
  定め('e', '{"手順":[["&","g","&amp;"],["<","g","&lt;"],[">","g","&gt;"],["\"","g","&quot;"],["''","g","&#39;"]]}') AS a,
  定め('詰め', '{"手順":[["\\s+","g",""]]}') AS b, 定め('1行', '{"手順":[["\\n","g"," / "]]}') AS c;
CREATE TABLE 引 AS SELECT
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'repo'), '') AS repo, coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'feature'), '') AS feature,
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'request'), '') AS request, coalesce((SELECT 本文 FROM ファイル WHERE 名 = 'started'), '') AS started,
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = '指定基本'), '') AS 指定基本, coalesce((SELECT 本文 FROM ファイル WHERE 名 = '指定詳細'), '') AS 指定詳細,
  coalesce((SELECT 本文 FROM ファイル WHERE 名 = '指定決定'), '') AS 指定決定;
CREATE TABLE 読む(o, 名, ファイル名, 道, j);
INSERT INTO 読む SELECT n.o, n.名, n.ファイル名, coalesce(f.パス, ''), f.本文 FROM (SELECT 1 AS o, '観点' AS 名, '観点と資料の場所.json' AS ファイル名 UNION ALL SELECT 3, '判定', '判定の結果.json'
  UNION ALL SELECT 4, '余分', '基本設計に無い仕様.json' UNION ALL SELECT 5, '引用', '引用の場所.json') n LEFT JOIN ファイル f ON f.名 = n.名;
INSERT INTO 読む SELECT 2, '記載', '記載の一覧.json', (SELECT 本文 FROM ファイル WHERE 名 = '入力の道'), j FROM 入力;
CREATE TABLE 元 AS SELECT r.名, CAST(e.key AS INTEGER) AS i, e.value AS v FROM 読む r, json_each(CASE WHEN json_valid(r.j) AND json_type(r.j) = 'array' THEN r.j ELSE '[]' END) e;
CREATE TABLE 記載 AS SELECT i, v, coalesce(v ->> '$.id', 'undefined') || '' AS id FROM 元 WHERE 名 = '記載';
CREATE TABLE 余分 AS SELECT i, v, coalesce(v ->> '$.id', 'undefined') || '' AS id FROM 元 WHERE 名 = '余分';
CREATE TABLE 観点 AS SELECT id, v, i FROM (SELECT coalesce(v ->> '$.id', 'undefined') || '' AS id, v, i, row_number() OVER (PARTITION BY coalesce(v ->> '$.id', 'undefined') || '' ORDER BY i DESC) AS n FROM 元 WHERE 名 = '観点') WHERE n = 1;
CREATE TABLE 全観点 AS SELECT i, v FROM 元 WHERE 名 = '観点';
CREATE TABLE 判定 AS SELECT id, v FROM (SELECT coalesce(v ->> '$.id', 'undefined') || '' AS id, v, row_number() OVER (PARTITION BY coalesce(v ->> '$.id', 'undefined') || '' ORDER BY i DESC) AS n FROM 元 WHERE 名 = '判定') WHERE n = 1;

-- 引用の原文を切り出す
CREATE TABLE 引用0 AS SELECT i, v, coalesce(v ->> '$.owner', 'undefined') || '' AS owner, coalesce(v ->> '$.kind', 'undefined') || '' AS kind,
  CASE WHEN coalesce(v ->> '$.file', '') IN ('', 0) THEN NULL ELSE v ->> '$.file' END AS file,
  v ->> '$.start' AS s0, v ->> '$.end' AS e0 FROM 元 WHERE 名 = '引用' AND (v ->> '$.kind') IS NOT '読めない資料';
CREATE TABLE 引用1 AS SELECT *, CASE WHEN substr(file, 1, 1) = '/' THEN file ELSE 道((SELECT repo FROM 引), file) END AS 道,
  CASE WHEN typeof(s0) IN ('integer', 'real') THEN s0 WHEN regexp('^\s*\d+\s*$', s0) THEN CAST(s0 AS INTEGER) END AS s,
  CASE WHEN typeof(e0) IN ('integer', 'real') THEN e0 WHEN regexp('^\s*\d+\s*$', e0) THEN CAST(e0 AS INTEGER) END AS e FROM 引用0;
CREATE TABLE 引用2 AS SELECT *, CASE WHEN file IS NOT NULL AND 全文(道) IS NOT NULL THEN 分ける(全文(道), '\r?\n') END AS 行 FROM 引用1;
CREATE TABLE 引用3 AS SELECT i, v, owner, kind, file, 道,
  CASE WHEN 行 IS NULL THEN 'ファイル ' || coalesce(v ->> '$.file', CASE json_type(v, '$.file') WHEN 'null' THEN 'null' ELSE 'undefined' END) || ' がない'
    WHEN s IS NULL OR e IS NULL OR s <> CAST(s AS INTEGER) OR e <> CAST(e AS INTEGER) OR s < 1 OR e < s OR e > json_array_length(行)
      THEN '行の範囲 ' || coalesce(s0, 'undefined') || '〜' || coalesce(e0, 'undefined') || ' 行目がファイルの外にある' END AS 外,
  CASE WHEN 行 IS NOT NULL AND s >= 1 AND e >= s AND e <= json_array_length(行) THEN (SELECT group_concat(l.value, char(10) ORDER BY CAST(l.key AS INTEGER)) FROM json_each(行) l WHERE CAST(l.key AS INTEGER) BETWEEN s - 1 AND e - 1) END AS 字, s, e FROM 引用2;
CREATE TABLE 引用 AS SELECT i, v, owner, kind, file, 道,
  CASE WHEN 理由 = '' THEN '切り出せた' ELSE '判定できない' END AS state, 理由, CASE WHEN 理由 = '' THEN 字 ELSE '' END AS text FROM (
  SELECT *, coalesce(外, CASE WHEN coalesce(v ->> '$.phrase', '') IN ('', 0) OR instr(当て('詰め', 字), 当て('詰め', v ->> '$.phrase')) = 0
    THEN '突き合わせる語句「' || coalesce(v ->> '$.phrase', CASE json_type(v, '$.phrase') WHEN 'null' THEN 'null' ELSE 'undefined' END) || '」が ' || CAST(s AS INTEGER) || '〜' || CAST(e AS INTEGER) || ' 行目にない' ELSE '' END) AS 理由 FROM 引用3);
CREATE INDEX 引用の持ち主 ON 引用(owner, kind, i);

-- 場所の表示。出す物は、記載と引用の行を、同じ形の欄にしてから使う
CREATE TABLE 欠片(鍵 TEXT PRIMARY KEY, state TEXT, file TEXT, s TEXT, e TEXT, text TEXT);
INSERT INTO 欠片 SELECT 'q' || i, state, CASE WHEN coalesce(v ->> '$.file', '') IN ('', 0) THEN NULL ELSE v ->> '$.file' END,
  coalesce(v ->> '$.start', 'undefined'), coalesce(v ->> '$.end', 'undefined'), text FROM 引用;
INSERT INTO 欠片 SELECT 'i' || i, v ->> '$.state', CASE WHEN coalesce(v ->> '$.file', '') IN ('', 0) THEN NULL ELSE v ->> '$.file' END,
  coalesce(v ->> '$.start', 'undefined'), coalesce(v ->> '$.end', 'undefined'), coalesce(v ->> '$.text', '') FROM 記載;
CREATE VIEW 場所の字(鍵, place, shown, quoted, source) AS SELECT 鍵,
  CASE WHEN file IS NULL THEN 'なし' ELSE file || ' の ' || s || '〜' || e || ' 行目' END,
  CASE WHEN file IS NULL THEN 'なし' ELSE 名前(file) || ' の ' || s || '〜' || e || ' 行目' END,
  CASE WHEN file IS NULL THEN 'なし' ELSE file || ' の ' || s || '〜' || e || ' 行目' END || '「' || 当て('1行', text) || '」',
  CASE WHEN state IS NOT '切り出せた' THEN '' ELSE ' data-file="' || 当て('e', file) || '" data-start="' || 当て('e', s) || '" data-end="' || 当て('e', e) || '">' || 当て('e', text) END
  FROM 欠片;
CREATE TABLE 場所 AS SELECT * FROM 場所の字;
CREATE UNIQUE INDEX 場所の鍵 ON 場所(鍵);

-- 読めない資料と、観点に割り当てた読めない資料
CREATE TABLE 読めない AS SELECT i, v, v ->> '$.file' AS file, v ->> '$.side' AS side FROM 元 WHERE 名 = '引用' AND (v ->> '$.kind') IS '読めない資料';
CREATE TABLE 振り分け AS SELECT DISTINCT NFC(coalesce(e.value ->> '$.file', '')) AS file FROM 全観点, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k,
  json_each(coalesce(全観点.v -> k.p, '[]')) e WHERE json_type(e.value, '$.readable') = 'false';
CREATE TABLE 共通の妨げ AS SELECT i, file FROM (SELECT i, v, file, side, NFC(coalesce(file, '')) AS n, 名前(NFC(coalesce(file, ''))) AS b FROM 読めない)
  WHERE n NOT IN (SELECT file FROM 振り分け) AND ((side IS NOT '詳細設計' AND instr(NFC(CASE WHEN regexp('^.+\.[^.]*$', b) AND b <> '..' THEN 全部の語('^(.+)\.[^.]*$', b) ->> 0 ELSE b END), (SELECT NFC(feature) FROM 引)) > 0)
    OR (json_type(v, '$.specified') = 'true' AND side = '基本設計'));

-- 仕様: 記載(g = 0)と、基本設計に無い仕様(g = 1)
CREATE TABLE 仕様の観点 AS
  SELECT 0 AS g, r.i, CAST(j.key AS INTEGER) AS k, coalesce(j.value, 'null') || '' AS vp FROM 記載 r, json_each(r.v, '$.viewpoints') j WHERE json_type(r.v, '$.viewpoints') = 'array'
  UNION ALL SELECT 0, i, 0, (v ->> '$.viewpoint') || '' FROM 記載 WHERE coalesce(json_type(v, '$.viewpoints'), '') <> 'array' AND coalesce(v ->> '$.viewpoint', '') NOT IN ('', 0)
  UNION ALL SELECT 1, x.i, CAST(j.key AS INTEGER), coalesce(j.value, 'null') || '' FROM 余分 x, json_each(x.v, '$.viewpoints') j WHERE json_type(x.v, '$.viewpoints') = 'array'
  UNION ALL SELECT 1, i, 0, coalesce(v ->> '$.viewpoint', 'undefined') || '' FROM 余分 WHERE coalesce(json_type(v, '$.viewpoints'), '') <> 'array' OR json_array_length(v, '$.viewpoints') = 0;
CREATE TABLE 名札 AS SELECT p.vp,
  CASE WHEN p.vp = '' THEN '観点なし' ELSE 成 || ' / ' || (分ける(element, ': ') ->> 0) END AS 札, CASE WHEN p.vp = '' THEN '観点なし' ELSE 成 END AS 成
  FROM (SELECT q.vp, CASE WHEN a.id IS NULL THEN ' / ' ELSE coalesce(a.v ->> '$.area', 'undefined') || ' / ' || coalesce(a.v ->> '$.deliverable', 'undefined') END AS 成,
    CASE WHEN a.id IS NULL THEN q.vp ELSE coalesce(a.v ->> '$.element', 'undefined') END AS element FROM (SELECT vp FROM 仕様の観点 UNION SELECT '') q LEFT JOIN 観点 a ON a.id = q.vp) p;
-- 観点ごとの、読めない基本設計の資料(観点の資料、共通の資料の順)
CREATE TABLE 妨げ AS SELECT vp, file, min(o) AS o FROM (
  SELECT p.vp, e.value ->> '$.file' AS file, CAST(e.key AS INTEGER) AS o FROM (SELECT DISTINCT vp FROM 仕様の観点 WHERE g = 1) p JOIN 観点 a ON a.id = p.vp, json_each(a.v, '$.basic') e WHERE json_type(e.value, '$.readable') = 'false'
  UNION ALL SELECT p.vp, c.file, 1000000 + c.i FROM (SELECT DISTINCT vp FROM 仕様の観点 WHERE g = 1) p, 共通の妨げ c) GROUP BY vp, file;

-- 記載ごとの判定。引用は、同じ場所のものを 1 つにする(順は先の行、中身は後の行)
CREATE TABLE 別の引用 AS SELECT owner, kind, min(i) AS o, max(i) AS i FROM 引用 WHERE kind IN ('詳細設計', '決定の記録')
  GROUP BY owner, kind, coalesce(v ->> '$.file', ''), coalesce(v ->> '$.start', ''), coalesce(v ->> '$.end', '');
CREATE TABLE 記載の引用 AS SELECT r.i AS r, d.kind, d.o, q.state, q.理由, q.i AS q FROM 記載 r JOIN 別の引用 d ON d.owner = r.id JOIN 引用 q ON q.i = d.i;
CREATE INDEX 記載の引用の順 ON 記載の引用(r, kind, o);
CREATE TABLE 判定0 AS SELECT r.i, r.v, r.id, h.v AS h, h.v ->> '$.verdict' AS verdict, h.v ->> '$.severity' AS severity,
  (SELECT '詳細設計の場所 ' || 場所.place || ' を切り出せない(' || q.理由 || ')' FROM 記載の引用 q JOIN 場所 ON 場所.鍵 = 'q' || q.q WHERE q.r = r.i AND q.kind = '詳細設計' AND q.state <> '切り出せた' ORDER BY q.o LIMIT 1) AS 壊れ
  FROM 記載 r LEFT JOIN 判定 h ON h.id = r.id;
CREATE TABLE 中止の行(o INTEGER, 理由 TEXT, 次 TEXT);
INSERT INTO 中止の行 SELECT -1, '引数が足りない(repo:=、feature:=、request:=、started:= を渡す)', '呼び出しの引数を直してから、もう一度実行する' FROM 引 WHERE repo = '' OR feature = '' OR request = '' OR started = '';
INSERT INTO 中止の行 SELECT o, CASE WHEN j IS NULL OR NOT json_valid(j) THEN ファイル名 || ' を読めない: ' || 道 ELSE ファイル名 || ' が配列でない' END, '一時フォルダのファイルを確かめてから、もう一度実行する'
  FROM 読む WHERE j IS NULL OR NOT json_valid(j) OR json_type(j) <> 'array';
INSERT INTO 中止の行 SELECT 10 + i, '引用の場所.json の読めない資料 ' || coalesce(file, 'undefined') || ' の side が基本設計、詳細設計、共通のどれでもない: ' || coalesce(side, 'undefined'), '引用の場所.json を直してから、もう一度実行する'
  FROM 読めない WHERE side IS NULL OR side NOT IN ('基本設計', '詳細設計', '共通');
INSERT INTO 中止の行 SELECT 1000000 + i, '判定の結果.json の' || CASE WHEN verdict IN ('不一致', '判定できない', '一致') THEN '重さの値が重大、中、軽にない: ' || coalesce(severity, 'undefined') ELSE '判定の値が 3 つの区分にない: ' || coalesce(verdict, 'undefined') END,
  '判定の結果.json を直してから、もう一度実行する' FROM 判定0 WHERE (v ->> '$.state') IS '切り出せた' AND h IS NOT NULL
    AND (verdict IS NULL OR verdict NOT IN ('不一致', '判定できない', '一致') OR (verdict = '不一致' AND (severity IS NULL OR severity NOT IN ('重大', '中', '軽'))));
INSERT INTO 中止の行 SELECT 2000000 + i, 道 || ' を読めない(' || 読めない理由(道) || ')', 'ファイルを読む権限を確かめてから、もう一度実行する' FROM 引用 WHERE file IS NOT NULL AND 読めない理由(道) NOT IN ('ENOENT', 'EISDIR', 'ENOTDIR');

CREATE TABLE 仕様(g INTEGER, i INTEGER, id TEXT, verdict TEXT, severity TEXT, kind TEXT, reason TEXT, basic TEXT, blocked INTEGER, 成 TEXT);
INSERT INTO 仕様 SELECT 0, i, v ->> '$.id', verdict, CASE WHEN verdict = '不一致' THEN severity ELSE 'なし' END,
  CASE WHEN verdict = '不一致' THEN CASE WHEN EXISTS (SELECT 1 FROM 記載の引用 q WHERE q.r = 判定0.i AND q.kind = '詳細設計') THEN '内容が違う' ELSE '詳細設計に無い' END END,
  coalesce(h ->> '$.reason', CASE json_type(h, '$.reason') WHEN 'null' THEN 'null' ELSE 'undefined' END) || CASE WHEN verdict = '不一致' THEN coalesce((SELECT group_concat('(決定の記録の場所 ' || 場所.place || ' を切り出せない: ' || q.理由 || ')', '' ORDER BY q.o)
    FROM 記載の引用 q JOIN 場所 ON 場所.鍵 = 'q' || q.q WHERE q.r = 判定0.i AND q.kind = '決定の記録' AND q.state <> '切り出せた'), '') ELSE '' END,
  'i' || i, 0, NULL FROM 判定0 WHERE (v ->> '$.state') IS '切り出せた' AND h IS NOT NULL AND 壊れ IS NULL;
INSERT INTO 仕様 SELECT 0, i, v ->> '$.id', '判定できない', 'なし', NULL,
  CASE WHEN (v ->> '$.state') IS NOT '切り出せた' THEN coalesce(v ->> '$.reason', '') WHEN h IS NULL THEN '判定の結果がない' ELSE 壊れ END, 'i' || i, 0, NULL
  FROM 判定0 WHERE (v ->> '$.state') IS NOT '切り出せた' OR h IS NULL OR 壊れ IS NOT NULL;
-- 基本設計に無い仕様
CREATE TABLE 余分の引用 AS SELECT x.i, q.i AS q, q.state, q.理由 FROM 余分 x LEFT JOIN 引用 q ON q.i = (SELECT min(i) FROM 引用 y WHERE y.owner = x.id AND y.kind = '基本設計に無い仕様');
CREATE TABLE 全体 AS SELECT i, NOT EXISTS (SELECT 1 FROM 仕様の観点 p WHERE p.g = 1 AND p.i = x.i AND NOT EXISTS (SELECT 1 FROM 妨げ b WHERE b.vp = p.vp)) AS whole FROM 余分 x;
CREATE TABLE 全体の妨げ AS SELECT i, group_concat(coalesce(file, ''), '、' ORDER BY o) AS 並び FROM (SELECT w.i, b.file, min(p.k * 10000000 + b.o) AS o FROM 全体 w JOIN 仕様の観点 p ON p.g = 1 AND p.i = w.i JOIN 妨げ b ON b.vp = p.vp WHERE w.whole GROUP BY w.i, b.file) GROUP BY i;
INSERT INTO 仕様 SELECT 1, x.i, x.v ->> '$.id', NULL, 'なし', '基本設計に無い',
  CASE WHEN w.whole THEN '基本設計の資料 ' || coalesce((SELECT 並び FROM 全体の妨げ t WHERE t.i = x.i), '') || ' を読めないので、基本設計に元の記載があるかを確かめられない。' ELSE '' END
  || coalesce(x.v ->> '$.searched', CASE json_type(x.v, '$.searched') WHEN 'null' THEN 'null' ELSE 'undefined' END)
  || CASE WHEN q.q IS NULL THEN '(詳細設計の場所がない)' WHEN q.state <> '切り出せた' THEN '(詳細設計の原文を切り出せない: ' || q.理由 || ')' ELSE '' END
  || CASE WHEN w.whole THEN '' ELSE coalesce((SELECT group_concat('(観点 ' || n.札 || ' の基本設計の資料 ' || (SELECT group_concat(coalesce(file, ''), '、' ORDER BY o) FROM 妨げ b WHERE b.vp = p.vp) || ' を読めないので、その観点では基本設計に元の記載があるかを確かめられない)', '' ORDER BY p.k)
      FROM 仕様の観点 p JOIN 名札 n ON n.vp = p.vp WHERE p.g = 1 AND p.i = x.i AND EXISTS (SELECT 1 FROM 妨げ b WHERE b.vp = p.vp)), '') END,
  NULL, w.whole, NULL FROM 余分 x JOIN 全体 w ON w.i = x.i JOIN 余分の引用 q ON q.i = x.i;
UPDATE 仕様 SET 成 = (SELECT n.成 FROM 名札 n WHERE n.vp = coalesce((SELECT vp FROM 仕様の観点 p WHERE p.g = 仕様.g AND p.i = 仕様.i AND p.k = 0), ''));
CREATE TABLE 札の並び AS SELECT s.g, s.i, coalesce((SELECT group_concat(n.札, '、' ORDER BY p.k) FROM 仕様の観点 p JOIN 名札 n ON n.vp = p.vp WHERE p.g = s.g AND p.i = s.i), '観点なし') AS 札 FROM 仕様 s;
CREATE UNIQUE INDEX 札の並びの鍵 ON 札の並び(g, i);

-- 仕様ごとの、詳細設計と決定の記録の欄
CREATE TABLE 欄(g INTEGER, i INTEGER, kind TEXT, o INTEGER, 鍵 TEXT);
INSERT INTO 欄 SELECT 0, q.r, q.kind, q.o, 'q' || q.q FROM 記載の引用 q JOIN 仕様 s ON s.g = 0 AND s.i = q.r
  WHERE s.verdict <> '判定できない' AND (q.kind = '詳細設計' OR (s.verdict = '不一致' AND q.state = '切り出せた'));
INSERT INTO 欄 SELECT 1, i, '詳細設計', 0, 'q' || q FROM 余分の引用 WHERE state = '切り出せた';
INSERT INTO 欄 SELECT 1, x.i, '決定の記録', q.i, 'q' || q.i FROM 余分 x JOIN 引用 q ON q.owner = x.id AND q.kind = '決定の記録' AND q.state = '切り出せた';
CREATE INDEX 欄の順 ON 欄(g, i, kind, o);

CREATE TABLE 差分 AS SELECT row_number() OVER (ORDER BY CASE WHEN g = 1 THEN 3 ELSE CASE severity WHEN '重大' THEN 0 WHEN '中' THEN 1 ELSE 2 END END, i) AS n, * FROM 仕様
  WHERE (g = 0 AND verdict = '不一致') OR (g = 1 AND NOT blocked);
CREATE TABLE 不明 AS SELECT * FROM 仕様 WHERE (g = 0 AND verdict = '判定できない') OR (g = 1 AND blocked);
CREATE TABLE 数 AS SELECT (SELECT count(*) FROM 仕様 WHERE g = 0) AS 仕様, (SELECT count(*) FROM 仕様 WHERE g = 0 AND verdict = '一致') AS 一致, (SELECT count(*) FROM 差分 WHERE g = 0) AS 記載の差,
  (SELECT count(*) FROM 不明 WHERE g = 0) AS 記載の不明, (SELECT count(*) FROM 仕様 WHERE g = 1) AS 余分, (SELECT count(*) FROM 差分 WHERE g = 1) AS 余分の差, (SELECT count(*) FROM 不明 WHERE g = 1) AS 余分の不明,
  (SELECT count(*) FROM 差分) AS 差, (SELECT count(*) FROM 不明) AS 不明, (SELECT count(*) FROM 差分 d WHERE EXISTS (SELECT 1 FROM 欄 r WHERE r.g = d.g AND r.i = d.i AND r.kind = '決定の記録')) AS 記録あり;

CREATE TABLE 側 AS SELECT d.n, r.kind, r.o, '<div class="side"><span class="where">' || r.kind || ' ' || 当て('e', p.shown) || '</span><pre class="source" data-kind="' || r.kind || '"' || CASE WHEN p.source = '' THEN '>' ELSE p.source END || '</pre></div>' AS s, p.quoted, p.source <> '' AS 切れた
  FROM 差分 d JOIN 欄 r ON r.g = d.g AND r.i = d.i JOIN 場所 p ON p.鍵 = r.鍵;
CREATE INDEX 側の順 ON 側(n, kind, o);
CREATE TABLE 箱 AS SELECT d.n, d.g, d.severity, '<article class="diff" data-id="' || 当て('e', d.id) || '" data-items="' || 当て('e', d.id) || '" data-kind="' || d.kind || '" data-severity="' || d.severity || '">'
  || '<div class="tags">' || CASE WHEN d.severity = 'なし' THEN '' ELSE '<span class="tag sev">' || d.severity || '</span>' END || '<span class="tag kind">' || d.kind || '</span>'
  || CASE WHEN EXISTS (SELECT 1 FROM 側 WHERE 側.n = d.n AND kind = '決定の記録') THEN '<span class="tag note">決定の記録あり</span>' ELSE '' END
  || '<span class="viewpoint">' || 当て('e', (SELECT 札 FROM 札の並び a WHERE a.g = d.g AND a.i = d.i)) || '</span></div>'
  || '<div class="pair"><div class="side"><span class="where">基本設計 ' || 当て('e', coalesce(b.shown, 'なし')) || '</span><pre class="source" data-kind="基本設計"' || CASE WHEN coalesce(b.source, '') = '' THEN '>' ELSE b.source END || '</pre></div>'
  || coalesce((SELECT group_concat(s, '' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '詳細設計'), '<div class="side"><span class="where">詳細設計 なし</span><pre class="source" data-kind="詳細設計"></pre></div>')
  || coalesce((SELECT group_concat(s, '' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '決定の記録'), '') || '</div>'
  || '<p class="reason">理由: ' || 当て('e', d.reason) || '</p></article>' AS s,
  '- 番号: ' || d.n || char(10) || '  種類: ' || d.kind || char(10) || '  重さ: ' || d.severity || char(10) || '  観点: ' || (SELECT 札 FROM 札の並び a WHERE a.g = d.g AND a.i = d.i) || char(10)
  || '  基本設計: ' || CASE WHEN d.g = 0 AND b.source <> '' THEN b.quoted ELSE 'なし' END || char(10)
  || '  詳細設計: ' || coalesce((SELECT group_concat(quoted, '、' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '詳細設計' AND 切れた), 'なし') || char(10)
  || '  決定の記録: ' || coalesce((SELECT group_concat(quoted, '、' ORDER BY o) FROM 側 WHERE 側.n = d.n AND kind = '決定の記録'), 'なし') || char(10)
  || '  理由: ' || d.reason AS 材
  FROM 差分 d LEFT JOIN 場所 b ON b.鍵 = d.basic;

CREATE VIEW まとまり(o, 名, html) AS SELECT o, 名, CASE WHEN (SELECT count(*) FROM 箱 WHERE CASE WHEN g = 1 THEN '基本設計に無い' ELSE severity END = 名) THEN
  '<details class="group" data-group="' || 名 || '"' || CASE WHEN (名 = '基本設計に無い' AND (SELECT 記載の差 FROM 数) = 0)
    OR 名 = (SELECT severity FROM 箱 WHERE g = 0 ORDER BY n LIMIT 1) THEN ' open' ELSE '' END || '><summary>' || 名 || '(' || (SELECT count(*) FROM 箱 WHERE CASE WHEN g = 1 THEN '基本設計に無い' ELSE severity END = 名) || ' 件)</summary>'
  || (SELECT group_concat(s, '' ORDER BY n) FROM 箱 WHERE CASE WHEN g = 1 THEN '基本設計に無い' ELSE severity END = 名) || '</details>' ELSE '' END
  FROM (SELECT 0 AS o, '重大' AS 名 UNION ALL SELECT 1, '中' UNION ALL SELECT 2, '軽' UNION ALL SELECT 3, '基本設計に無い');
CREATE VIEW 不明の行(g, i, s) AS SELECT s.g, s.i, '<article class="unknown" data-id="' || 当て('e', s.id) || '" data-items="' || 当て('e', s.id) || '" data-kind="' || CASE s.g WHEN 0 THEN '基本設計' ELSE '詳細設計にだけある仕様' END || '"><div class="tags"><span class="viewpoint">'
  || 当て('e', (SELECT 札 FROM 札の並び a WHERE a.g = s.g AND a.i = s.i)) || '</span></div><span class="where">' || CASE s.g WHEN 0 THEN '基本設計' ELSE '詳細設計' END || ' ' || 当て('e', coalesce(p.shown, 'なし'))
  || '</span><pre class="source" data-kind="' || CASE s.g WHEN 0 THEN '基本設計' ELSE '詳細設計' END || '"' || CASE WHEN coalesce(p.source, '') = '' THEN '>' ELSE p.source END || '</pre><p class="reason">理由: ' || 当て('e', s.reason) || '</p></article>'
  FROM 不明 s LEFT JOIN 場所 p ON p.鍵 = CASE s.g WHEN 0 THEN s.basic ELSE (SELECT 鍵 FROM 欄 r WHERE r.g = 1 AND r.i = s.i AND r.kind = '詳細設計') END;

-- 工程成果物ごとの件数
CREATE TABLE 成果物 AS SELECT 成, row_number() OVER (ORDER BY min(g * 10000000 + i)) AS o FROM 仕様 GROUP BY 成;
CREATE TABLE 件数 AS SELECT a.o, a.成, (SELECT count(*) FROM 仕様 s WHERE s.g = 0 AND s.成 = a.成) AS a, (SELECT count(*) FROM 仕様 s WHERE s.g = 0 AND s.verdict = '一致' AND s.成 = a.成) AS b,
  (SELECT count(*) FROM 差分 d WHERE d.成 = a.成) AS c, (SELECT count(*) FROM 不明 u WHERE u.成 = a.成) AS d FROM 成果物 a;

-- インプットの資料の一覧(出た順で、同じ名前は 1 つ)
CREATE TABLE 資料0(別 TEXT, o INTEGER, file TEXT);
INSERT INTO 資料0 SELECT CASE k.p WHEN '$.basic' THEN '基本設計' ELSE '詳細設計' END, v.i * 10000 + CAST(e.key AS INTEGER), e.value ->> '$.file'
  FROM 全観点 v, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k, json_each(coalesce(v.v -> k.p, '[]')) e WHERE coalesce(json_type(e.value, '$.readable'), '') <> 'false';
INSERT INTO 資料0 SELECT '基本設計', 1000000000000 + i, v ->> '$.file' FROM 記載;
INSERT INTO 資料0 SELECT '決定の記録', d.n * 10000000 + r.o, q.v ->> '$.file' FROM 差分 d JOIN 欄 r ON r.g = d.g AND r.i = d.i AND r.kind = '決定の記録' JOIN 引用 q ON 'q' || q.i = r.鍵;
INSERT INTO 資料0 SELECT '読めない', v.i * 10000 + (k.p = '$.detailed') * 1000 + CAST(e.key AS INTEGER), e.value ->> '$.file'
  FROM 全観点 v, (SELECT '$.basic' AS p UNION ALL SELECT '$.detailed') k, json_each(coalesce(v.v -> k.p, '[]')) e WHERE json_type(e.value, '$.readable') = 'false';
INSERT INTO 資料0 SELECT '読めない', 1000000000000 + i, file FROM 読めない;
CREATE TABLE 資料 AS SELECT 別, file, min(o) AS o FROM 資料0 GROUP BY 別, file;
CREATE TABLE 指定 AS SELECT 指定基本 <> '' OR 指定詳細 <> '' OR 指定決定 <> '' AS 有る FROM 引;
CREATE VIEW 資料の箱(o, html) AS SELECT n.o, '<div class="box"><h3>' || n.題 || '(' || (SELECT count(*) FROM 資料 WHERE 別 = n.別) || ')</h3><details class="full"><summary>詳しい記録</summary><ul class="files" data-kind="' || n.別 || '" data-count="' || (SELECT count(*) FROM 資料 WHERE 別 = n.別) || '">'
  || coalesce((SELECT group_concat('<li>' || 当て('e', file) || '</li>', '' ORDER BY 資料.o) FROM 資料 WHERE 別 = n.別),
    '<li>' || CASE WHEN n.別 = '決定の記録' AND (SELECT 有る FROM 指定) AND (SELECT 指定決定 FROM 引) = '' THEN '依頼で指定していないので、読んでいない' ELSE 'なし' END || '</li>') || '</ul></details></div>'
  FROM (SELECT 0 AS o, '基本設計としてインプットした資料' AS 題, '基本設計' AS 別 UNION ALL SELECT 1, '詳細設計としてインプットした資料', '詳細設計' UNION ALL SELECT 2, '決定の記録', '決定の記録' UNION ALL SELECT 3, '読めなかった資料', '読めない') n;

CREATE VIEW 札の値(o, kind, value, text, note, tone) AS
  SELECT 0, '結果', 差 + 不明, CASE WHEN 差 = 0 AND 不明 = 0 THEN '完全一致' ELSE '不一致 ' || 差 || ' 件' || CASE WHEN 差 = 0 THEN '(確かめられない ' || 不明 || ' 件)' ELSE '' END END,
    '基本設計の仕様 ' || 仕様 || ' 件: 一致 ' || 一致 || ' 件、不一致 ' || 記載の差 || ' 件、確かめられない ' || 記載の不明 || ' 件。ほかに、詳細設計にだけある仕様 ' || 余分 || ' 件: 基本設計に無い ' || 余分の差 || ' 件、確かめられない ' || 余分の不明 || ' 件', CASE WHEN 差 OR 不明 THEN 'ng' ELSE 'ok' END FROM 数
  UNION ALL SELECT 1, '一致', 一致, 一致 || ' 件', '確かめられない ' || 不明 || ' 件は別に数える', 'ok' FROM 数
  UNION ALL SELECT 2, '不一致', 差, 差 || ' 件', (SELECT group_concat(k.kind || ' ' || (SELECT count(*) FROM 差分 d WHERE d.kind = k.kind) || ' 件', '、' ORDER BY k.o) FROM (SELECT 0 AS o, '詳細設計に無い' AS kind UNION ALL SELECT 1, '内容が違う' UNION ALL SELECT 2, '基本設計に無い') k)
    || '。決定の記録あり ' || 記録あり || ' 件(種類を問わない)', CASE WHEN 差 THEN 'ng' ELSE 'ok' END FROM 数;

CREATE VIEW 出力 AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 中止の行) THEN (SELECT json_object('中止', json_object('理由', 理由, '次', 次)) FROM 中止の行 ORDER BY o LIMIT 1) ELSE (SELECT json_object(
  'feature', 当て('e', feature), 'request', 当て('e', request),
  '条件', (SELECT group_concat('<div class="meta"><span>' || k || '</span><span>' || 当て('e', v) || '</span></div>', '' ORDER BY o) FROM (
    SELECT 0 AS o, 'ユーザーが指定した機能' AS k, feature AS v UNION ALL SELECT 1, '調べたリポジトリ', repo
    UNION ALL SELECT 2, '突き合わせた日時', CASE WHEN regexp('^\d{4}-\d{2}-\d{2}-\d{4}$', started) THEN substr(started, 1, 10) || ' ' || substr(started, 12, 2) || ':' || substr(started, 14, 2) ELSE started END
    UNION ALL SELECT 3, '依頼で指定した資料', CASE WHEN (SELECT 有る FROM 指定) THEN '基本設計: ' || coalesce(nullif(指定基本, ''), 'なし(依頼で指定していないので、読んでいない)') || ' / 詳細設計: ' || coalesce(nullif(指定詳細, ''), 'なし(依頼で指定していないので、読んでいない)')
      || ' / 決定の記録: ' || coalesce(nullif(指定決定, ''), 'なし(依頼で指定していないので、読んでいない)') ELSE 'なし(リポジトリから資料を探した)' END)),
  '資料', (SELECT group_concat(html, '' ORDER BY o) FROM 資料の箱),
  'cards', (SELECT group_concat('<div class="card ' || tone || '"><span class="label">' || kind || '</span><span class="value" data-kind="' || kind || '" data-value="' || value || '">' || text || '</span><span class="note">' || note || '</span></div>', '' ORDER BY o) FROM 札の値),
  '件数の表', '<div class="scroll"><table><thead><tr><th>工程成果物</th><th>基本設計の仕様</th><th>一致</th><th>不一致</th><th>確かめられない</th></tr></thead><tbody>'
    || coalesce((SELECT group_concat('<tr class="count" data-name="' || 当て('e', 成) || '" data-values="' || a || ',' || b || ',' || c || ',' || d || '"><td>' || 当て('e', 成) || '</td><td>' || a || '</td><td>' || b || '</td><td>' || c || '</td><td>' || d || '</td></tr>', '' ORDER BY o) FROM 件数), '')
    || (SELECT '<tr class="total" data-values="' || a || ',' || b || ',' || c || ',' || d || '"><td>合計</td><td>' || a || '</td><td>' || b || '</td><td>' || c || '</td><td>' || d || '</td></tr></tbody></table></div>'
      FROM (SELECT coalesce(sum(a), 0) AS a, coalesce(sum(b), 0) AS b, coalesce(sum(c), 0) AS c, coalesce(sum(d), 0) AS d FROM 件数)),
  '差分の一覧', CASE WHEN (SELECT 差 FROM 数) THEN (SELECT group_concat(html, '' ORDER BY o) FROM まとまり) ELSE '<p>差分はない。</p>' END,
  '不明', CASE WHEN (SELECT 不明 FROM 数) THEN '<details class="group" data-group="確かめられない"><summary>' || (SELECT 不明 FROM 数) || ' 件</summary>' || (SELECT group_concat(s, '' ORDER BY g, i) FROM 不明の行) || '</details>' ELSE '<p>なし</p>' END,
  '材料の字', 当て('e', '機能: ' || feature || char(10) || '基本設計の資料: ' || coalesce((SELECT nullif(group_concat(coalesce(file, ''), '、' ORDER BY o), '') FROM 資料 WHERE 別 = '基本設計'), 'なし') || char(10)
    || '詳細設計の資料: ' || coalesce((SELECT nullif(group_concat(coalesce(file, ''), '、' ORDER BY o), '') FROM 資料 WHERE 別 = '詳細設計'), 'なし') || char(10) || char(10)
    || coalesce((SELECT group_concat(材, char(10) ORDER BY n) FROM 箱), '差分はない'))
) FROM 引) END AS json;
