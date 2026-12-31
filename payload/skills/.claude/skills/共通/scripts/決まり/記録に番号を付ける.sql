-- 目的: DESIGN.mdの決定の記録.json の項目(値、部品、画面に出た部品の見た目、Overview の文、出典、既にある DESIGN.md の出典、ルールの文書のトークン、規則、採らなかった決まり、入れなかった決まり)に、中身から作る番号(欄 識別)と、ほかの番号を持たない項目の通し番号(欄 番号)を付ける。何度流しても同じ結果になる
-- 使い方: 値 記録の字(記録の全文)か 記録(記録の道)を渡し、前の版の記録の欄「行」を補わないときは 値 行を補わない も渡す。出す物「番号を付けた記録」(組でない項目は、番号の欄だけの組)「止まる」(番号を付けられないときの文)「古い」(識別をどの項目も持たない前の版の記録か)「番号の外れ」(付いている番号が中身から作った番号と違う項目の文)を読む。record-ids.mjs が動かし、決まり/決定の記録の食い違い.sql などが先に流す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
-- 生の NUL を持つ字は、JSON でない(読み解く は、NUL の手前だけを受け取る)
CREATE TABLE 記 AS SELECT iif(instr(CAST(t AS BLOB), x'00'), NULL, 読み解く(t)) AS j FROM (SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '記録の字'), 全文((SELECT 値 FROM 値 WHERE 名前 = '記録'))) AS t);
-- NUL と片方だけのサロゲートは、SQL の字と関数を通すと別の字になるので、番号を付ける間は、記録にない私用領域の字(空の1、空の2)に替える。NUL は 空の1、サロゲートは 空の2 || 'udxxx' || 空の2
CREATE TABLE 空き AS WITH RECURSIVE c(n, 空, 数) AS (SELECT 57343, 0, 0 UNION ALL SELECT n + 1, instr(ifnull(j, ''), char(n + 1)) = 0, 数 + (instr(ifnull(j, ''), char(n + 1)) = 0) FROM c, 記 WHERE 数 < 2 AND n < 63743)
  SELECT char(n) AS 字, 数 AS 順 FROM c WHERE 空;
CREATE VIEW 代わり AS SELECT (SELECT 字 FROM 空き WHERE 順 = 1) AS p, (SELECT 字 FROM 空き WHERE 順 = 2) AS q;
CREATE TABLE 代理 AS WITH RECURSIVE c(n) AS (SELECT 55296 FROM 記 WHERE instr(j, '\ud') UNION ALL SELECT n + 1 FROM c WHERE n < 57343) SELECT row_number() OVER (ORDER BY n) AS 順, printf('u%04x', n) AS 符 FROM c, 記 WHERE instr(j, '\' || printf('u%04x', n));
-- 字の「\\」は、逃がしの始まりと取り違えないように、先に別の字(JSON の字に生では現れない char(2))に退ける
CREATE TABLE 替えた記 AS WITH RECURSIVE r(x, c) AS (SELECT replace(replace(j, '\\', char(2)), '\u0000', p), 0 FROM 記, 代わり
    UNION ALL SELECT replace(x, '\' || 符, q || 符 || q), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり)
  SELECT replace(x, char(2), '\\') AS j FROM r ORDER BY c DESC LIMIT 1;
-- 頭は識別の接頭辞、字は通し番号の字(ないときは、人が読む番号を別に持つ項目)、欄は識別の材料
CREATE TABLE 並び(n INTEGER, 名 TEXT, 道 TEXT, 頭 TEXT, 字 TEXT, 欄 TEXT);
INSERT INTO 並び VALUES (1, '値', '$.値', 'dv-', NULL, '["$.トークンの名前"]'), (2, '部品', '$.部品', 'dp-', NULL, '["$.タグ","$.まとまりの内容の番号"]'), (3, '画面に出た部品の見た目', '$.画面に出た部品の見た目', 'dl-', NULL, '["$.使いみち"]'),
  (4, 'Overview の文', '$.プロジェクト."Overview の文"', 'o-', 'O', '["$.\"文書の id\"","$.ファイル","$.文"]'), (5, '出典', '$.出典', 's-', NULL, '["$.場所"]'), (6, '既にある DESIGN.md の出典', '$."既にある DESIGN.md".出典', 's-', NULL, '["$.場所"]'),
  (7, 'ルールの文書のトークン', '$.ルールの文書のトークン', 't-', 'T', '["$.トークンの名前","$.出典.\"文書の id\"","$.出典.ファイル","$.出典.文"]'), (8, '規則', '$.規則', 'r-', NULL, '["$.頭の語","$.出典.\"文書の id\"","$.出典.ファイル","$.出典.文"]'),
  (9, '入れなかった決まり', '$.入れなかった決まり', 'e-', 'E', '["$.\"文書の id\"","$.ファイル","$.文"]'), (10, NULL, NULL, 'j-', 'R', '["$.\"文書の id\"","$.ファイル","$.文"]');
-- 番号を付ける項目を、記録の中の順(n, i, k)に並べる。採らなかった決まりは、規則の n と、並び 10 の決め方を持つ。組でない項目は、欄を持たない組として数える(型に、元の型と値が残る)
CREATE TABLE 元の件 AS SELECT n, n AS 決, e.key AS i, -1 AS k, 名 || ' の ' || (e.key + 1) || ' 件目' AS 所, iif(e.type = 'object', e.value, '{}') AS o, e.type AS 型, e.value AS 値 FROM 替えた記, 並び, json_each(j, 道) e WHERE 道 IS NOT NULL AND json_type(j, 道) = 'array'
  UNION ALL SELECT 8, 10, r.i, x.key, '規則 の ' || (r.i + 1) || ' 件目の採らなかった決まり の ' || (x.key + 1) || ' 件目', iif(x.type = 'object', x.value, '{}'), x.type, x.value FROM (SELECT e.key AS i, e.value AS o FROM 替えた記, json_each(j, '$.規則') e WHERE json_type(j, '$.規則') = 'array' AND e.type = 'object') r, json_each(r.o, '$.採らなかった決まり') x WHERE json_type(r.o, '$.採らなかった決まり') = 'array';
-- 前の版の記録は、どの項目も識別を持たない。1 件でも識別を持つ記録の、番号が抜けた項目は、形のファイルが外れにする
CREATE TABLE 版 AS SELECT NOT EXISTS (SELECT 1 FROM 元の件 WHERE CASE WHEN 型 <> 'object' THEN 1 ELSE json_type(o, '$.識別') IS NOT NULL END) AS 古い;
-- 改行や字下げが違うだけの同じ文を、同じ番号にするため、NFC にして空白をそろえる。材料が同じ項目は、2 件目から、何件目かを材料の末尾に付ける
-- 材料の字は、JavaScript の String(値 ?? '') と同じ字にする。数と真偽は JSON の字のまま、組は [object Object]、配列は中の値を「,」でつなぐ
CREATE TABLE 欄の値 AS SELECT 件.n, 件.i, 件.k, 列.key AS 列, 件.o -> 列.value AS v FROM 元の件 件 JOIN 並び ON 並び.n = 決, json_each(欄) 列;
CREATE TABLE 欄の葉 AS WITH RECURSIVE r(n, i, k, 列, 順, v) AS (SELECT n, i, k, 列, '', v FROM 欄の値
    UNION ALL SELECT n, i, k, 列, 順 || printf('.%09d', e.key), r.v -> e.fullkey FROM r, json_each(iif(json_type(r.v) = 'array', r.v, '[]')) e)
  SELECT n, i, k, 列, 順, CASE ifnull(json_type(v), 'null') WHEN 'null' THEN '' WHEN 'object' THEN '[object Object]' WHEN 'text' THEN v ->> '$' WHEN 'array' THEN '' ELSE v END AS 字 FROM r WHERE ifnull(json_type(v), 'null') <> 'array' OR json_array_length(v) = 0;
CREATE TABLE 欄の字 AS SELECT n, i, k, 列, group_concat(字, ',' ORDER BY 順) AS 字 FROM 欄の葉 GROUP BY n, i, k, 列;
CREATE INDEX 欄の字の索引 ON 欄の字(n, i, k);
CREATE TABLE 材の件 AS SELECT n, i, k, 決, 所, o, 頭, 字, 材, row_number() OVER (PARTITION BY 決, 材 ORDER BY i, k) AS 何 FROM (
    SELECT 件.*, 頭, 字, (SELECT group_concat(そろえ(NFC(x.字)), char(10) ORDER BY x.列) FROM 欄の字 x WHERE x.n = 件.n AND x.i = 件.i AND x.k = 件.k) AS 材 FROM 元の件 件 JOIN 並び ON 並び.n = 決);
-- ハッシュに入れる字。UTF-8 にすると、片方だけのサロゲートは 1 つの U+FFFD になる。材料が同じかは、替えたままの字(違うサロゲートは違う字)で比べる
CREATE TABLE 文の件 AS SELECT n, i, k, (WITH RECURSIVE r(x, c) AS (SELECT 材 || iif(何 > 1, char(10) || 何, ''), 0 UNION ALL SELECT replace(x, q || 符 || q, char(65533)), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1) AS 文 FROM 材の件;
-- SQL の関数へ渡す字は NUL で切れるので、NUL を持つ材料だけは、SHA-256(FIPS 180-4)の先頭 8 バイトをここで計算する。窓は、これから使う 16 語の 16 進
CREATE TABLE 手計算 AS WITH RECURSIVE
  元(文, x, 長) AS (SELECT DISTINCT 文, hex(CAST(replace(文, p, char(0)) AS BLOB)), length(hex(CAST(replace(文, p, char(0)) AS BLOB))) / 2 FROM 文の件, 代わり WHERE instr(文, p)),
  詰(文, x) AS (SELECT 文, x || '80' || hex(zeroblob(((55 - 長) % 64 + 64) % 64)) || printf('%016X', 長 * 8) FROM 元),
  定(K) AS (SELECT '428a2f9871374491b5c0fbcfe9b5dba53956c25b59f111f1923f82a4ab1c5ed5d807aa9812835b01243185be550c7dc372be5d7480deb1fe9bdc06a7c19bf174e49b69c1efbe47860fc19dc6240ca1cc2de92c6f4a7484aa5cb0a9dc76f988da983e5152a831c66db00327c8bf597fc7c6e00bf3d5a7914706ca63511429296727b70a852e1b21384d2c6dfc53380d13650a7354766a0abb81c2c92e92722c85a2bfe8a1a81a664bc24b8b70c76c51a3d192e819d6990624f40e3585106aa07019a4c1161e376c082748774c34b0bcb5391c0cb34ed8aa4a5b9cca4f682e6ff3748f82ee78a5636f84c878148cc7020890befffaa4506cebbef9a3f7c67178f2'),
  算(文, x, 番, t, 窓, a, b, c, d, e, f, g, h, h0, h1, h2, h3, h4, h5, h6, h7) AS (
    SELECT 文, x, 0, 0, substr(x, 1, 128), 1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225, 1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225 FROM 詰
    UNION ALL
    SELECT 文, x, 番, t + 1, substr(窓, 9) || printf('%08X', ((('0x' || substr(窓, 1, 8)) ->> '$') + (('0x' || substr(窓, 73, 8)) ->> '$')
        + ((((((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) | ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295)) - (((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) & ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295))) | ((('0x' || substr(窓, 9, 8)) ->> '$') >> 3)) - (((((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) | ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295)) - (((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) & ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295))) & ((('0x' || substr(窓, 9, 8)) ->> '$') >> 3)))
        + ((((((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) | ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295)) - (((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) & ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295))) | ((('0x' || substr(窓, 113, 8)) ->> '$') >> 10)) - (((((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) | ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295)) - (((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) & ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295))) & ((('0x' || substr(窓, 113, 8)) ->> '$') >> 10)))) & 4294967295),
      ((h + (((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) | (((e >> 25) | (e << 7)) & 4294967295)) - ((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) & (((e >> 25) | (e << 7)) & 4294967295))) + ((e & f) | (~e & g)) + (('0x' || substr((SELECT K FROM 定), t * 8 + 1, 8)) ->> '$') + (('0x' || substr(窓, 1, 8)) ->> '$'))
        + (((((((a >> 2) | (a << 30)) & 4294967295) | (((a >> 13) | (a << 19)) & 4294967295)) - ((((a >> 2) | (a << 30)) & 4294967295) & (((a >> 13) | (a << 19)) & 4294967295))) | (((a >> 22) | (a << 10)) & 4294967295)) - ((((((a >> 2) | (a << 30)) & 4294967295) | (((a >> 13) | (a << 19)) & 4294967295)) - ((((a >> 2) | (a << 30)) & 4294967295) & (((a >> 13) | (a << 19)) & 4294967295))) & (((a >> 22) | (a << 10)) & 4294967295))) + ((a & b) | (a & c) | (b & c))) & 4294967295, a, b, c,
      (d + (h + (((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) | (((e >> 25) | (e << 7)) & 4294967295)) - ((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) & (((e >> 25) | (e << 7)) & 4294967295))) + ((e & f) | (~e & g)) + (('0x' || substr((SELECT K FROM 定), t * 8 + 1, 8)) ->> '$') + (('0x' || substr(窓, 1, 8)) ->> '$'))) & 4294967295, e, f, g, h0, h1, h2, h3, h4, h5, h6, h7 FROM 算 WHERE t < 64 AND length(窓) = 128
    UNION ALL
    SELECT 文, x, 番 + 1, 0, substr(x, (番 + 1) * 128 + 1, 128), (h0 + a) & 4294967295, (h1 + b) & 4294967295, (h2 + c) & 4294967295, (h3 + d) & 4294967295, (h4 + e) & 4294967295, (h5 + f) & 4294967295, (h6 + g) & 4294967295, (h7 + h) & 4294967295,
      (h0 + a) & 4294967295, (h1 + b) & 4294967295, (h2 + c) & 4294967295, (h3 + d) & 4294967295, (h4 + e) & 4294967295, (h5 + f) & 4294967295, (h6 + g) & 4294967295, (h7 + h) & 4294967295 FROM 算 WHERE t = 64)
  SELECT 文, printf('%08x%08x', h0, h1) AS 値 FROM 算 WHERE t = 0 AND 番 * 128 = length(x);
CREATE TABLE 番号の件 AS SELECT n, i, k, 所, o, 頭 || iif(instr(文, p), (SELECT 値 FROM 手計算 h WHERE h.文 = 文の件.文), substr(sha256(文), 1, 16)) AS 識別, 字 || printf('%03d', iif(決 = 10, row_number() OVER (PARTITION BY 決 ORDER BY i, k), i + 1)) AS 番号
  FROM 材の件 JOIN 文の件 USING (n, i, k), 代わり;
-- 番号を付けられない記録。JavaScript の TypeError の文と、付ける順(n, i, 段, k)で最初の 1 件。record-ids.mjs は投げ、決まり/決定の記録の食い違い.sql は食い違いにする
CREATE TABLE 停止 AS SELECT n, i, k, 文 FROM (
  SELECT n, i, k, iif(決 = 10, 1, 0) AS 段, 'Cannot destructure property ''識別'' of ''' || iif(決 = 8, 'r', 'x') || ''' as it is null.' AS 文 FROM 元の件 WHERE 型 = 'null'
  UNION ALL SELECT x.n, x.i, x.k, 2, 'Cannot convert object to primitive value' FROM 欄の葉 x WHERE x.字 = '[object Object]' AND EXISTS (SELECT 1 FROM 欄の値 v WHERE v.n = x.n AND v.i = x.i AND v.k = x.k AND v.列 = x.列 AND iif(x.順 = '', json_type(v.v, '$.toString') IS NOT NULL, instr(v.v, '"toString":')))
  UNION ALL SELECT n, i, k, 3, 'Cannot use ''in'' operator to search for ''採らなかった決まり'' in ' || CASE 型 WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'text' THEN 値 ELSE (SELECT j -> ('$.規則[' || i || ']') FROM 替えた記) END FROM 元の件 WHERE 決 = 8 AND 型 NOT IN ('object', 'array', 'null'))
  ORDER BY n, i, 段, k LIMIT 1;
-- 番号を付けられない記録は、JSON として読めない記録と同じに、この後の確かめに中身を渡さない
DELETE FROM 記 WHERE EXISTS (SELECT 1 FROM 停止);
-- 付いている番号は、JSON の字で比べる(NUL の後ろまで比べる)
CREATE VIEW 番号の外れ(n, i, k, l) AS SELECT n, i, k, 'JSON として読めない(' || (WITH RECURSIVE r(x, c) AS (SELECT replace(文, p, char(0)), 0 FROM 代わり UNION ALL SELECT replace(x, q || 符 || q, char(65533)), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1) || ')' FROM 停止
  UNION ALL SELECT n, i, k, 所 || CASE WHEN o -> '$.識別' IS NOT json_quote(識別) THEN 'の識別が、中身から作った識別 ' || 識別 ELSE 'の番号が、並びの順の番号 ' || 番号 END || ' と違う'
  FROM 番号の件 WHERE NOT EXISTS (SELECT 1 FROM 停止) AND json_type(o, '$.識別') IS NOT NULL AND (o -> '$.識別' IS NOT json_quote(識別) OR (番号 IS NOT NULL AND o -> '$.番号' IS NOT json_quote(番号)));
-- 識別と番号は、項目の先頭に置く。前の版の記録が持たない、Overview の文とトークンの出典の欄「行」は、行が分からないこと(null)で補う
CREATE TABLE 付けた件 AS SELECT n, i, k, '{"識別":"' || 識別 || '"' || ifnull(',"番号":"' || 番号 || '"', '') || iif(残 = '{}', '}', ',' || substr(残, 2)) AS o FROM (
  SELECT n, i, k, 識別, 番号, iif(番号 IS NULL, json_remove(o, '$.識別'), json_remove(o, '$.識別', '$.番号')) AS 残 FROM (
    SELECT n, i, k, 識別, 番号, CASE WHEN 補う AND n = 4 THEN json_insert(o, '$.行', NULL) WHEN 補う AND n = 7 AND json_type(o, '$.出典') = 'object' THEN json_insert(o, '$.出典.行', NULL) ELSE o END AS o FROM 番号の件, (SELECT 古い AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '行を補わない') AS 補う FROM 版)));
CREATE INDEX 付けた件の索引 ON 付けた件(n, i, k);
UPDATE 付けた件 AS r SET o = json_set(o, '$.採らなかった決まり', json((SELECT json_group_array(json(x.o) ORDER BY x.k) FROM 付けた件 x WHERE x.n = 8 AND x.i = r.i AND x.k >= 0))) WHERE n = 8 AND k = -1 AND json_type(o, '$.採らなかった決まり') IS NOT NULL;
CREATE VIEW 付けた並び AS SELECT n, 道, (SELECT json_group_array(json(o) ORDER BY i) FROM 付けた件 x WHERE x.n = 並び.n AND k = -1) AS l FROM 並び WHERE EXISTS (SELECT 1 FROM 付けた件 x WHERE x.n = 並び.n);
CREATE TABLE 付けた記録 AS WITH RECURSIVE 重ね(n, j) AS (SELECT 0, j FROM 替えた記 UNION ALL SELECT 重ね.n + 1, ifnull((SELECT json_replace(重ね.j, 道, json(l)) FROM 付けた並び x WHERE x.n = 重ね.n + 1), 重ね.j) FROM 重ね WHERE 重ね.n < 9) SELECT j FROM 重ね WHERE n = 9;
-- 替えた字を、元の逃がしの字に戻す
CREATE VIEW 戻した記録(j) AS WITH RECURSIVE r(x, c) AS (SELECT replace(j, p, '\u0000'), 0 FROM 付けた記録, 代わり UNION ALL SELECT replace(x, q || 符 || q, '\' || 符), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1;
CREATE VIEW 戻した停止(j) AS WITH RECURSIVE r(x, c) AS (SELECT replace(json_quote(文), p, '\u0000'), 0 FROM 停止, 代わり UNION ALL SELECT replace(x, q || 符 || q, '\' || 符), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号を付けた記録', j FROM 戻した記録 WHERE j IS NOT NULL
  UNION ALL SELECT '古い', iif(古い, 'true', 'false') FROM 版
  UNION ALL SELECT '止まる', j FROM 戻した停止 WHERE j IS NOT NULL
  UNION ALL SELECT '番号の外れ', (SELECT json_group_array(l ORDER BY n, i, k) FROM 番号の外れ);
