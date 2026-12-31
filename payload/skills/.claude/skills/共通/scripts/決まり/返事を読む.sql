-- 選ぶ画面の返事の文から、直す番号、直さない番号と理由、案、値、「全部」と「勧める案で」の印、読めない文を取り出す。parse-reply.js の collectAnswer が、judgeSync で動かす
-- 返事(中身)は {文: 返事の全文, 版: 今の一覧の版か空の字}。出す物の 答え は {fix: [番号], skip: [[番号, 理由]], plans: [[番号の字, 案]], values: [[番号の字, 値]], all, useRec, allPlan, bad: [文], stale}。並びは読んだ順
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 ->> '$."文"' AS 文, 中身 ->> '$."版"' AS 版 FROM ファイル WHERE 名前 = '返事';

-- 頭の行(結果のフォルダの行、画面のパスの行、一覧の版の行)を、行ごとに除く。パスと版の数字を番号として読まないため
CREATE TABLE 行1 AS SELECT e.key AS i, 分ける(e.value, '^(\s*["''`「]?(?:\/|\\\\|[A-Za-z]:[\\/]|~\/|\.{1,2}\/|[^\s、。()\d][^\s、。()]*\/).*?の(?:指摘|崩れ)を直して(?:。|$))') AS a
  FROM 元, json_each(分ける(replace(NFKC(CASE WHEN substr(文, 1, 1) = char(65279) THEN substr(文, 2) ELSE 文 END), char(13), ''), '\n')) e;
CREATE TABLE 行2 AS SELECT i, a ->> '$[1]' AS 頭, 分ける(CASE WHEN regexp('^\s*画面のパス\s*:.*$', s) THEN '' ELSE s END, '^\s*一覧の版\s*:\s*([^\s。、]*)。?') AS a
  FROM (SELECT i, a, CASE json_array_length(a) WHEN 1 THEN a ->> '$[0]' ELSE ifnull(a ->> '$[2]', '') END AS s FROM 行1);
CREATE TABLE 行 AS SELECT i, 頭, a ->> '$[1]' AS 版, CASE json_array_length(a) WHEN 1 THEN a ->> '$[0]' ELSE ifnull(a ->> '$[2]', '') END AS s FROM 行2;
CREATE TABLE 古い AS SELECT i, r.版 FROM 行 r, 元 WHERE r.版 IS NOT NULL AND NOT (regexp('^[0-9a-f]{12,64}$', r.版) AND substr(元.版, 1, length(r.版)) = r.版);
DELETE FROM 行 WHERE EXISTS (SELECT 1 FROM 古い);
CREATE TABLE 外れ(段, i, j, 文);
INSERT INTO 外れ SELECT 1, i, 0, 刈る(頭) || '(番号は、パスの行と分けて「1、3 を直して」の形で書く)' FROM 行
  WHERE regexp('の\s*\d[\d\s、,~〜-]*番?\s*の(?:指摘|崩れ)を直して', 頭) AND NOT EXISTS (SELECT 1 FROM 行 WHERE 版 IS NOT NULL);

-- 丸括弧の深さを、行ごとの差(和)と一番低い所(底)で持ち、理由が何行かに続くかを決める
CREATE TABLE 深 AS SELECT i, s, regexp('直さない\s*\(', s) AS 開く, regexp('^\s*\d[\d\s、,~〜-]*(?:を?\s*直|は?\s*案|は\s*(?:直さない|\d+\s*(?:文字)?\s*で))', s) AS 指示,
  ifnull((SELECT sum(iif(value = '(', 1, -1)) FROM json_each(全部の語('[()]', s))), 0) AS 和,
  min(0, ifnull((SELECT min(w) FROM (SELECT sum(iif(value = '(', 1, -1)) OVER (ORDER BY key) AS w FROM json_each(全部の語('[()]', s)))), 0)) AS 底,
  分ける(s, '^([^()]*直さない)\s*\((.*)\)\s*。?\s*$') AS m FROM 行;
CREATE UNIQUE INDEX i_深 ON 深(i);
-- 型は、前から続いていない行の扱い。足(文に分ける)、理(行の最後の「)」までが理由)、崩(終わりが決まらない)、開(次の行へ続く)。閉は、理由が閉じないまま次の指示が来た文
CREATE TABLE 行の型 AS SELECT *, 和 - 底 AS 次, CASE WHEN 開く AND (和 - 底 > 0 OR 底 < 0) AND json_array_length(m) > 1 THEN iif(regexp('\)\s*[。、]|直さない\s*\(', m ->> '$[2]'), '崩', '理') WHEN 和 - 底 > 0 THEN '開' ELSE '足' END AS 型 FROM 深;
CREATE UNIQUE INDEX i_行の型 ON 行の型(i);
CREATE TABLE 流れ AS WITH RECURSIVE f(i, 開, d, 閉, 種, 文, 理由) AS (
  SELECT -1, '', 0, NULL, NULL, NULL, NULL UNION ALL
  SELECT p.i, CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN iif((p.和 + max(f.d, -p.底)) > 0, f.開 || char(10) || p.s, '') WHEN p.型 = '開' THEN p.s ELSE '' END,
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN (p.和 + max(f.d, -p.底)) WHEN p.型 = '開' THEN p.次 ELSE 0 END, iif(f.開 <> '' AND NOT (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))), f.開, NULL),
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN iif((p.和 + max(f.d, -p.底)) = 0, '足', NULL) WHEN p.型 = '開' THEN NULL ELSE p.型 END,
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN f.開 || char(10) || p.s WHEN p.型 = '理' THEN p.m ->> '$[1]' ELSE p.s END, CASE WHEN NOT (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) AND p.型 = '理' THEN 刈る(p.m ->> '$[2]') END
  FROM f JOIN 行の型 p ON p.i = f.i + 1) SELECT * FROM f;
CREATE TABLE 出(i, 種, 文, 理由);
INSERT INTO 出 SELECT i, 種, 文, 理由 FROM 流れ WHERE 種 IS NOT NULL;
INSERT INTO 出 SELECT i + 0.5, iif(regexp('直さない\s*\(', 開), '崩', '足'), 開, NULL FROM (SELECT * FROM 流れ ORDER BY i DESC LIMIT 1) WHERE 開 <> '';
INSERT INTO 出 SELECT i - 0.5, '崩', 閉, NULL FROM 流れ WHERE 閉 IS NOT NULL;
INSERT INTO 外れ SELECT 2, i, 0, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(刈る(文), '\s+'))) || '(理由の丸括弧の対が合わない。理由の中の丸括弧を「」に替える)' FROM 出 WHERE 種 = '崩';

-- 「。」と改行で文に分ける(丸括弧の中では切らない)
CREATE TABLE 文章(段, id, s, 理由);
INSERT INTO 文章 WITH t AS (SELECT o.i, o.種, o.理由, e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (PARTITION BY o.i ORDER BY e.key) AS w
    FROM 出 o, json_each(全部の語('[()。\n]|[^()。\n]+', o.文)) e WHERE o.種 <> '崩'),
  u AS (SELECT *, w - min(0, min(w) OVER (PARTITION BY i ORDER BY k)) AS d FROM t),
  v AS (SELECT *, d = 0 AND c IN ('。', char(10)) AS 切る FROM u),
  g AS (SELECT *, sum(切る) OVER (PARTITION BY i ORDER BY k) AS n FROM v),
  h AS (SELECT i, 種, 理由, n, group_concat(c, '' ORDER BY k) AS s FROM g WHERE NOT 切る GROUP BY i, n)
  SELECT 1, row_number() OVER (ORDER BY i, n), 刈る(s), iif(種 = '理' AND n = max(n) OVER (PARTITION BY i), 理由, NULL) FROM h;

-- 案、値、「決めて…案 N」、「勧める案で」を、この順に取り出して文から除く。前の 2 つと、「直さない」のある文では、丸括弧の外だけを見る
CREATE TABLE 規則(段, 幅, re);
INSERT INTO 規則 VALUES (1, 3, '(\d+)\s*は?\s*案\s*(\d+)'), (2, 3, '(\d+)\s*は\s*(\d+)\s*(?:文字)?\s*で'), (3, 2, '決めて[^\d。]*?案\s*(\d+)\s*で?'), (4, 2, '((?:決めて[^。]*?)?(?:勧める|おすすめ|お勧め|推奨)\s*の?\s*案\s*で?)');
CREATE VIEW 塊(段, id, g, 中, s) AS WITH t AS (SELECT m.段, m.id, e.key AS k, e.value AS c, m.段 > 2 AND instr(m.s, '直さない') = 0 AS 全体, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (PARTITION BY m.段, m.id ORDER BY e.key) AS w
    FROM 文章 m, json_each(全部の語('[()]|[^()]+', s)) e),
  u AS (SELECT *, w - min(0, min(w) OVER (PARTITION BY 段, id ORDER BY k)) AS d FROM t),
  v AS (SELECT *, ifnull(lag(d) OVER (PARTITION BY 段, id ORDER BY k), 0) AS 前 FROM u),
  x AS (SELECT *, NOT 全体 AND (前 > 0 OR c = '(') AS 中, iif(全体, 0, sum(前 = 0 AND c = '(') OVER (PARTITION BY 段, id ORDER BY k)) AS g FROM v)
  SELECT 段, id, g, 中, group_concat(c, '' ORDER BY k) FROM x GROUP BY 段, id, g, 中;
CREATE TABLE 片(段, id, g, 中, k, 幅, v);
CREATE VIEW 次の片 AS SELECT b.段, b.id, b.g, b.中, e.key AS k, r.幅, e.value AS v FROM 塊 b JOIN 規則 r ON r.段 = b.段, json_each(iif(b.中, json_array(b.s), 分ける(b.s, r.re))) e;
CREATE VIEW 次の文 AS SELECT 段, id, ifnull((SELECT group_concat(v, '' ORDER BY g, 中 DESC, k) FROM 片 p WHERE p.段 = m.段 AND p.id = m.id AND p.k % p.幅 = 0), '') AS s, 理由 FROM 文章 m;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 1; INSERT INTO 文章 SELECT 2, id, s, 理由 FROM 次の文 WHERE 段 = 1;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 2; INSERT INTO 文章 SELECT 3, id, s, 理由 FROM 次の文 WHERE 段 = 2;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 3; INSERT INTO 文章 SELECT 4, id, s, 理由 FROM 次の文 WHERE 段 = 3;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 4; INSERT INTO 文章 SELECT 5, id, s, 理由 FROM 次の文 WHERE 段 = 4;
CREATE TABLE 組 AS SELECT a.段, a.id, a.g, a.k, a.v AS n, b.v AS x FROM 片 a LEFT JOIN 片 b ON b.段 = a.段 AND b.id = a.id AND b.g = a.g AND b.中 = 0 AND b.k = a.k + 1 WHERE a.中 = 0 AND a.k % a.幅 = 1;

-- 「直さない」のある文を、前の部分と理由に分ける
CREATE TABLE 残り AS SELECT id, s, 理由, instr(s, '直さない') AS p, iif(instr(s, '直さない'), substr(s, 1, instr(s, '直さない') - 1), s) AS 前 FROM 文章 WHERE 段 = 5;
UPDATE 残り SET 理由 = ifnull((WITH t AS (SELECT e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (ORDER BY e.key) AS w FROM json_each(全部の語('[()]|[^()]+', substr(s, p + 4))) e WHERE regexp('^\s*\(', substr(s, p + 4))),
    z AS (SELECT min(k) AS 末 FROM t WHERE w = 0 AND c = ')')
  SELECT 刈る(ifnull(group_concat(c, '' ORDER BY k) FILTER (WHERE k < 末 AND k > (SELECT min(k) FROM t WHERE c = '(')), '')) FROM t, z WHERE 末 IS NOT NULL), '') WHERE p > 0 AND 理由 IS NULL;
-- 番号を読む所: 直すと直さないのどちらの番号か
CREATE TABLE 読む AS SELECT id, 1 AS 直す, iif(p, substr(前, 1, length(前) - length(後)), s) AS s FROM (SELECT *, (SELECT value FROM json_each(分ける(前, '直')) ORDER BY key DESC LIMIT 1) AS 後 FROM 残り) WHERE p OR regexp('直', s) OR regexp('^[\d\s、,~〜-]+$', s)
  UNION ALL SELECT id, 0, (SELECT value FROM json_each(分ける(前, '直')) ORDER BY key DESC LIMIT 1) FROM 残り WHERE p;
-- 「1〜3」は、間の番号に広げる
CREATE TABLE 番号 AS WITH RECURSIVE a AS (SELECT y.id, y.直す, e.key AS k, 数(e.value) AS n, 数(分ける(y.s, '(\d+)(?:\s*[~〜-]\s*(\d+))?') ->> ('$[' || (e.key + 1) || ']')) AS m FROM 読む y, json_each(分ける(y.s, '(\d+)(?:\s*[~〜-]\s*(\d+))?')) e WHERE e.key % 3 = 1),
  b(id, 直す, k, n, m) AS (SELECT id, 直す, k, n, ifnull(m, n) FROM a WHERE m IS NULL OR m >= n UNION ALL SELECT id, 直す, k, n + 1, m FROM b WHERE n < m) SELECT * FROM b;
INSERT INTO 外れ SELECT 3, id, 0, s FROM 残り WHERE p = 0 AND NOT regexp('直', s) AND NOT regexp('^[\d\s、,~〜-]+$', s) AND regexp('\d', s);
CREATE VIEW 全部か(v) AS SELECT EXISTS (SELECT 1 FROM 残り WHERE regexp('全部|すべて|全て', 前) AND regexp('直', s));
CREATE VIEW 直す番号(id, 段, g, k, n) AS SELECT id, 段, g, k, 数(n) FROM 組 WHERE 段 < 3 UNION ALL SELECT id, 9, k, n, n FROM 番号 WHERE 直す;
INSERT INTO 外れ SELECT 4, 0, 0, 刈る(文) FROM 元 WHERE NOT EXISTS (SELECT 1 FROM 古い) AND NOT (SELECT v FROM 全部か) AND NOT EXISTS (SELECT 1 FROM 直す番号) AND NOT EXISTS (SELECT 1 FROM 番号) AND NOT EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object(
  'fix', json((SELECT json_group_array(n ORDER BY id, 段, g, k) FROM 直す番号)),
  'skip', json((SELECT json_group_array(json_array(b.n, r.理由) ORDER BY b.id, b.k, b.n) FROM 番号 b JOIN 残り r USING (id) WHERE NOT b.直す)),
  'plans', json((SELECT json_group_array(json_array(n, 数(x)) ORDER BY id, g, k) FROM 組 WHERE 段 = 1)),
  'values', json((SELECT json_group_array(json_array(n, 数(x)) ORDER BY id, g, k) FROM 組 WHERE 段 = 2)),
  'all', json(iif((SELECT v FROM 全部か), 'true', 'false')), 'useRec', json(iif(EXISTS (SELECT 1 FROM 組 WHERE 段 = 4), 'true', 'false')),
  'allPlan', (SELECT 数(n) FROM 組 WHERE 段 = 3 ORDER BY id DESC, g DESC, k DESC LIMIT 1),
  'bad', json((SELECT json_group_array(文 ORDER BY 段, i, j) FROM 外れ)),
  'stale', ifnull((SELECT '貼られた文の「一覧の版: ' || group_concat(版, '、' ORDER BY i) || '」が、今の一覧の版 ' || (SELECT substr(版, 1, 12) FROM 元) || ' と合わないので、この文を使わない' FROM 古い HAVING count(*) > 0), ''));
