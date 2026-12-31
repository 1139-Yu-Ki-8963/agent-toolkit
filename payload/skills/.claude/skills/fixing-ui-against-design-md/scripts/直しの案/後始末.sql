-- 同じ規則の別の指摘の案が、同じ前の文に後始末(catch か finally)を違う作りで足すので、書かなくてよい変更を、表 後始末でよい(n, c)にする。まとめた組.sql のあとに流す。表 足りない(n, c)の変更だけを見る
-- 使う案は、重さが「直す」の指摘、同じ重さなら番号の小さい指摘
CREATE TABLE 後候補 AS SELECT v.n, v.c, v.before AS cb, v.after AS ca, d.before AS db, d.after AS da, e.before AS eb, e.after AS ea FROM 足りない JOIN 変更 v USING (n, c) JOIN 指摘 mine ON mine.n = v.n
  JOIN 指摘 o ON o.n <> v.n AND o.規則 = mine.規則 AND o.n IN (SELECT n FROM 直す) AND o.n NOT IN (SELECT n FROM 未決) AND (o.重さ, o.n) < (mine.重さ, mine.n)
  JOIN 変更 d ON d.n = o.n AND d.file = v.file AND d.before = v.before AND d.occ = v.occ AND d.after <> v.after AND EXISTS (SELECT 1 FROM 書けた w WHERE w.n = d.n AND w.c = d.c)
  JOIN 同じ ON 同じ.file = v.file JOIN 組 e ON e.fi = 同じ.fi JOIN 組の番号 a ON a.fi = e.fi AND a.k = e.k AND a.n = v.n JOIN 組の番号 b ON b.fi = e.fi AND b.k = e.k AND b.n = o.n
  WHERE instr((SELECT f FROM 平 WHERE s = e.before), (SELECT f FROM 平 WHERE s = v.before)) > 0;
-- 正規表現の部品。字=文字列と正規表現(「//」をコメントの始まりと取り違えない)、中=つり合う括弧の中、項=「,」を持たない引数、矢=引数が 1 つ以下の矢印、波={ } の中
-- 入れ子の段の数に上限を置かないように、読む文にある入れ子の深さ(開きと閉じの差の、いちばん低い所からの高さ)だけ、部品を重ねる。.finally の書き換えは 1 つごとに 2 段を足す
CREATE TABLE 字 AS SELECT '"(?:[^"\\\n]|\\.)*"|''(?:[^''\\\n]|\\.)*''|`(?:[^`\\]|\\.)*`|(?<=(?:(?<![^\n])|=>|[=(,:[!&|?{};]|\breturn)[ \t]*)\/(?![\/*])(?:[^\/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/' AS t;
CREATE VIEW 高さ(s, 高) AS SELECT s, max(和 - 底) FROM (SELECT s, i, 和, min(和) OVER (PARTITION BY s ORDER BY i ROWS UNBOUNDED PRECEDING) AS 底 FROM (SELECT s, i, sum(d) OVER (PARTITION BY s ORDER BY i) AS 和 FROM (SELECT s, -1 AS i, 0 AS d FROM 数える文 UNION ALL SELECT s, b.key, iif(b.value IN ('(', '[', '{'), 1, -1) FROM 数える文, json_each(全部の語(種, s)) b))) GROUP BY s;
CREATE TABLE 数える文 AS WITH 元(s) AS (SELECT cb FROM 後候補 UNION SELECT ca FROM 後候補 UNION SELECT db FROM 後候補 UNION SELECT da FROM 後候補 UNION SELECT eb FROM 後候補 UNION SELECT ea FROM 後候補)
  SELECT (SELECT group_concat(value, '_' ORDER BY key) FROM json_each(分ける(s, t || '|\/\*[\s\S]*?\*\/|\/\/[^\n]*'))) AS s, '[(){}[\]]' AS 種 FROM 元, 字;
CREATE TABLE 深さ AS SELECT max(ifnull(max(高), 0) + 2 * (SELECT ifnull(max(json_array_length(分ける(s, '\.(?:finally|then)\b'))), 0) FROM 数える文), 2) AS 段 FROM 高さ;
CREATE TABLE 形 AS WITH RECURSIVE
  中(i, t) AS (SELECT 0, '(?:' || t || '|[^(){}[\]"''`])*' FROM 字 UNION ALL SELECT i + 1, '(?:' || 字.t || '|[^(){}[\]"''`]|[([{]' || 中.t || '[)\]}])*' FROM 中, 字, 深さ WHERE i < 段)
  SELECT 字.t AS 字, (SELECT t FROM 中 ORDER BY i DESC LIMIT 1) AS 中, '(?:' || 字.t || '|[^(){}[\]"''`,]|[([{]' || (SELECT t FROM 中 ORDER BY i DESC LIMIT 1 OFFSET 1) || '[)\]}])+' AS 項, '(?:async\s*)?(?:\(\s*([\w$]*)\s*(?::[^()]*)?\)|([\w$]+))\s*=>\s*' AS 矢 FROM 字;
-- コメントを空白 1 つに換え、{ } のない後始末(.finally(hide)、.finally(() => hide())、両方の処理で同じことをして値と誤りをそのまま渡す .then)を、{ } のある .finally に書き換える
CREATE TABLE 括 AS WITH 元(s) AS (SELECT cb FROM 後候補 UNION SELECT ca FROM 後候補 UNION SELECT db FROM 後候補 UNION SELECT da FROM 後候補 UNION SELECT eb FROM 後候補 UNION SELECT ea FROM 後候補),
  一(s, t) AS MATERIALIZED (SELECT s, (SELECT group_concat(iif(key % 2, ifnull(value, ' '), value), '' ORDER BY key) FROM json_each(分ける(s, '(' || 字 || ')|\/\*[\s\S]*?\*\/|\/\/[^\n]*'))) FROM 元, 形),
  二(s, u, t) AS MATERIALIZED (SELECT s, t, (SELECT group_concat(iif(key % 2, '.finally(() => { ' || value || '(); })', value), '' ORDER BY key) FROM json_each(分ける(t, '\.finally\s*\(\s*((?!(?:null|undefined)\s*,?\s*\))[A-Za-z_$][\w$]*(?:\??\.[\w$]+)*)\s*,?\s*\)'))) FROM 一),
  -- 8 つごとに、間、全体、引数の名前(2 つ)、中、引数の名前(2 つ)、中
  三(s, u, g, 間, 全, r, 値中, e, 誤中) AS MATERIALIZED (SELECT s, u, key / 8, max(value) FILTER (WHERE key % 8 = 0), max(value) FILTER (WHERE key % 8 = 1), max(value) FILTER (WHERE key % 8 IN (2, 3)), max(value) FILTER (WHERE key % 8 = 4), max(value) FILTER (WHERE key % 8 IN (5, 6)), max(value) FILTER (WHERE key % 8 = 7)
    FROM 二, 形, json_each(分ける(t, '(\.then\s*\(\s*' || 矢 || '\{(' || 中 || ')\}\s*,\s*' || 矢 || '\{(' || 中 || ')\}\s*,?\s*\))')) GROUP BY s, u, key / 8),
  四(s, u, g, 間, 全, a, b) AS MATERIALIZED (SELECT s, u, g, 間, 全, 分ける(値中, '(?<![^;}\n])\s*return\s+' || 逃がす(r) || '\s*;?\s*$'), 分ける(誤中, '(?<![^;}\n])\s*throw\s+' || 逃がす(e) || '\s*;?\s*$') FROM 三),
  五(s, u, t) AS MATERIALIZED (SELECT s, u, group_concat(間 || CASE WHEN 全 IS NULL THEN '' WHEN json_array_length(a) = 2 AND json_array_length(b) = 2 AND NOT 空か(a ->> 0) AND NOT (a ->> 0) || char(10) || (b ->> 0) REGEXP '(?:\b(?:if|for|while)\s*\([^;{}]*\)|\belse)\s*(?:\n|$)'
      AND replace(replace(replace(a ->> 0, ' ', ''), char(10), ''), ';', '') = replace(replace(replace(b ->> 0, ' ', ''), char(10), ''), ';', '') THEN '.finally(() => { ' || 刈る(a ->> 0) || ' })' ELSE 全 END, '' ORDER BY g) FROM 四 GROUP BY s, u)
  SELECT s, u, (SELECT group_concat(CASE key % 4 WHEN 0 THEN value WHEN 3 THEN '.finally(() => { ' || value || '; })' ELSE '' END, '' ORDER BY key) FROM json_each(分ける(t, '\.finally\s*\(\s*' || 矢 || '(?!\{)(' || 項 || '?)\s*,?\s*\)'))) AS t FROM 五, 形;
CREATE UNIQUE INDEX 括のs ON 括(s);
DELETE FROM 数える文; INSERT INTO 数える文 SELECT t, '[{}]' FROM 括 UNION SELECT u, '[{}]' FROM 括;
CREATE TABLE 波形 AS WITH RECURSIVE 波(i, t) AS (SELECT 0, '[^{}]*' UNION ALL SELECT i + 1, '(?:[^{}]|\{' || t || '\})*' FROM 波 WHERE i < (SELECT ifnull(max(高), 0) FROM 高さ)) SELECT t AS 波 FROM 波 ORDER BY i DESC LIMIT 1;
-- 後始末ごとの、種類、Promise の形か、受け取る値の名前、中の文。9 つごとに、間、開きの語 7 つ、中
CREATE TABLE 塊(t, i, 種, 約, 引, 中, 文 TEXT);
CREATE TABLE 塊元(t TEXT PRIMARY KEY);
CREATE VIEW 塊を読む AS SELECT t, i, coalesce(a1, a5, a7) AS 種, a1 IS NOT NULL AS 約, 全部の語('^\s*([\w$]*)', coalesce(a2, a3, a4, a6, '')) ->> 0 AS 引, 中, (SELECT group_concat(replace(replace(x.value, ' ', ''), char(9), ''), ';' ORDER BY x.key) FROM json_each(分ける(中, '[;\n]')) x WHERE NOT 空か(x.value)) AS 文
  FROM (SELECT 塊元.t, p.key / 9 AS i, max(value) FILTER (WHERE key % 9 = 1) AS a1, max(value) FILTER (WHERE key % 9 = 2) AS a2, max(value) FILTER (WHERE key % 9 = 3) AS a3, max(value) FILTER (WHERE key % 9 = 4) AS a4, max(value) FILTER (WHERE key % 9 = 5) AS a5, max(value) FILTER (WHERE key % 9 = 6) AS a6, max(value) FILTER (WHERE key % 9 = 7) AS a7, max(value) FILTER (WHERE key % 9 = 8) AS 中
    FROM 塊元, 波形, json_each(分ける(塊元.t, '(?:\.(catch|finally)\s*\(\s*(?:async\s*)?(?:function\s*[\w$]*\s*\(([^()]*)\)|\(([^()]*)\)\s*=>|([\w$]+)\s*=>)\s*|(?<![\w$.])(?:(catch)\s*(?:\(([^()]*)\))?|(finally))\s*)\{(?=(' || 波 || '))')) p GROUP BY 塊元.t, p.key / 9) WHERE 中 IS NOT NULL;
INSERT INTO 塊元 SELECT t FROM 括 UNION SELECT u FROM 括;
INSERT INTO 塊 SELECT * FROM 塊を読む;
-- 前の文 b から後の文 a で新しく足した catch。前の catch のどれかが同じ中身で後の文にないか、前の文に { } のない .catch( があるときは、決められないので空
CREATE TABLE 新 AS WITH 組み(b, a) AS (SELECT x.t, y.t FROM 後候補 JOIN 括 x ON x.s = cb JOIN 括 y ON y.s = ca UNION SELECT x.t, y.t FROM 後候補 JOIN 括 x ON x.s = eb JOIN 括 y ON y.s = ea),
  前(b, 文, 数) AS (SELECT b, ifnull(文, ''), count(*) FROM (SELECT DISTINCT b FROM 組み) JOIN 塊 ON t = b AND 種 = 'catch' GROUP BY b, ifnull(文, ''))
  SELECT * FROM (SELECT b, a, i, 引, 中, row_number() OVER (PARTITION BY b, a, ifnull(文, '') ORDER BY i) - ifnull((SELECT 数 FROM 前 WHERE 前.b = 組み.b AND 前.文 = ifnull(塊.文, '')), 0) AS 余 FROM 組み JOIN 塊 ON t = a AND 種 = 'catch') n
  WHERE 余 > 0 AND NOT EXISTS (SELECT 1 FROM 前 WHERE 前.b = n.b AND 数 > (SELECT count(*) FROM 塊 WHERE t = n.a AND 種 = 'catch' AND ifnull(塊.文, '') = 前.文))
    AND json_array_length(分ける(n.b, '\.catch\s*\(')) - 1 <= (SELECT count(*) FROM 塊 WHERE t = n.b AND 種 = 'catch' AND 約);
-- 新しい catch の、最後の投げ直し(throw e)を除いた中身。条件つきの投げ直しは残す
CREATE TABLE 除いた AS SELECT b, a, row_number() OVER (PARTITION BY b, a ORDER BY i DESC) AS 番, 中, 分ける(中, '(?<![^;{}\n])\s*throw\s+' || 逃がす(引) || '\s*;?\s*$') ->> 0 AS 残 FROM 新 WHERE 引 <> '';
CREATE TABLE 外した AS WITH RECURSIVE r(b, a, 番, t) AS (SELECT DISTINCT b, a, 0, a FROM 除いた UNION ALL SELECT r.b, r.a, d.番, iif(d.残 REGEXP '(?:\b(?:if|for|while)\s*\([^;{}]*\)|\belse)\s*$', t, replace(t, '{' || d.中, '{' || d.残)) FROM r JOIN 除いた d ON d.b = r.b AND d.a = r.a AND d.番 = r.番 + 1)
  SELECT b, a, t, max(番) AS 番 FROM r GROUP BY b, a;
-- 比べる文の組。書いた組の新しい catch が誤りを伝えずに終わるときは、投げ直しの有無で動きが変わるので、投げ直しを残す
CREATE TABLE 比べ AS SELECT DISTINCT n, c, qc.t AS cb, iif(EXISTS (SELECT 1 FROM 新 WHERE b = qe.t AND a = re.t AND NOT ifnull((SELECT 刈る(x.value) FROM json_each(分ける(中, '[;\n]')) x WHERE NOT 空か(x.value) ORDER BY x.key DESC LIMIT 1), '') REGEXP '^throw\b'), rc.t, ifnull((SELECT t FROM 外した WHERE b = qc.t AND a = rc.t), rc.t)) AS kin,
    qd.t AS db, rd.t AS da, qe.t AS eb, re.t AS ea, rc.t REGEXP '\.(?:catch|finally)\s*\(' AS 約
  FROM 後候補 h JOIN 括 qc ON qc.s = h.cb JOIN 括 rc ON rc.s = h.ca JOIN 括 qd ON qd.s = h.db JOIN 括 rd ON rd.s = h.da JOIN 括 qe ON qe.s = h.eb JOIN 括 re ON re.s = h.ea
  -- 直す前から { } のない後始末があるときに、{ } 付きに広げる直しは、元の文の数でも見る
  WHERE ((SELECT count(*) FROM 塊 WHERE t = rc.t) > (SELECT count(*) FROM 塊 WHERE t = qc.t) OR (SELECT count(*) FROM 塊 WHERE t = rc.u) > (SELECT count(*) FROM 塊 WHERE t = qc.u))
    AND ((SELECT count(*) FROM 塊 WHERE t = rd.t) > (SELECT count(*) FROM 塊 WHERE t = qd.t) OR (SELECT count(*) FROM 塊 WHERE t = rd.u) > (SELECT count(*) FROM 塊 WHERE t = qd.u));
DELETE FROM 塊元; DELETE FROM 塊; INSERT INTO 塊元 SELECT kin FROM 比べ UNION SELECT ea FROM 比べ; INSERT INTO 塊 SELECT * FROM 塊を読む;
-- 後始末がすることは、呼び出しと代入の文で決まる。「if (x) reset();」は、条件を除いた文で比べる
CREATE TABLE 文片 AS SELECT t, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(replace(replace(x.value, '''', '"'), '`', '"'), '\s+'))) AS l FROM 塊, json_each(分ける(中, '[;\n{}]')) x;
CREATE TABLE 丸形 AS WITH RECURSIVE 丸(i, t) AS (SELECT 0, '[^()]*' UNION ALL SELECT i + 1, '(?:[^()]|\(' || t || '\))*' FROM 丸 WHERE i < (SELECT ifnull(max(length(l) - length(replace(l, '(', ''))), 0) FROM 文片)) SELECT t AS 丸 FROM 丸 ORDER BY i DESC LIMIT 1;
CREATE TABLE 動作 AS SELECT DISTINCT t, l FROM (SELECT t, json_extract(分ける(l, '^(?:(?:if|for|while|switch)\(' || 丸 || '\))+'), '$[#-1]') AS l FROM 丸形, 文片)
  WHERE NOT l REGEXP '^(?:if|for|while|switch)\(' AND l REGEXP '^[\w$.?]+\(.*\)$|^[\w$.?[\]"]+(?:[\-+*\/%]|\|\||&&|\?\?)?=(?![=>])';
-- Promise の形のときだけ、関数の矢印を除いて比べる
UPDATE 比べ SET cb = replace(cb, '=>', ' '), db = replace(db, '=>', ' '), da = replace(da, '=>', ' '), eb = replace(eb, '=>', ' ') WHERE 約;
ALTER TABLE 比べ ADD COLUMN kp; ALTER TABLE 比べ ADD COLUMN ep; UPDATE 比べ SET kp = iif(約, replace(kin, '=>', ' '), kin), ep = iif(約, replace(ea, '=>', ' '), ea);
INSERT OR IGNORE INTO 文 SELECT cb FROM 比べ UNION SELECT kp FROM 比べ UNION SELECT db FROM 比べ UNION SELECT da FROM 比べ UNION SELECT eb FROM 比べ UNION SELECT ep FROM 比べ;
INSERT INTO 指定 SELECT * FROM 指定を読む; INSERT OR IGNORE INTO 対 SELECT cb, kp FROM 比べ UNION SELECT db, da FROM 比べ UNION SELECT eb, ep FROM 比べ;
DELETE FROM 差; INSERT INTO 差 SELECT * FROM 差を数える;
-- もう片方だけが変える指定が、書いた組にあり、後始末の動作がすべて、書いた組の後始末にある
CREATE TABLE 後始末でよい AS SELECT DISTINCT n, c FROM 比べ h WHERE NOT EXISTS (SELECT 1 FROM 動作 WHERE t = kin AND l NOT IN (SELECT l FROM 動作 WHERE t = ea))
  AND NOT EXISTS (SELECT 1 FROM 差 w WHERE w.a = cb AND w.b = kp AND w.d <> 0 AND w.u NOT IN ('try', 'catch', 'finally') AND NOT (約 AND w.u IN ('.catch', '.finally', 'function')) AND w.u NOT IN (SELECT 引 FROM 塊 WHERE t = kin)
    AND sign(ifnull((SELECT d FROM 差 g WHERE g.a = db AND g.b = da AND g.u = w.u), 0)) <> sign(w.d) AND NOT iif(w.d > 0, EXISTS (SELECT 1 FROM 指定 WHERE s = ep AND u = w.u), ifnull((SELECT d FROM 差 g WHERE g.a = eb AND g.b = ep AND g.u = w.u), 0) < 0));
