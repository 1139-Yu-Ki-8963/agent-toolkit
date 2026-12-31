-- 直す前と直した後の画面のファイルの中身の対ごとに、囲み(div、section、article)が持つ class の数の差と、囲みのほかが変わったかを出す
-- 入力: 対([{b: 直す前, a: 直した後}])。ほかの欄は、そのまま返す。出す物「結果」は、対の順に、欄「足」(持つ囲みが増えた class)、「消」(持つ囲みが減った class)、「入れ子」(同じ class の囲みの中にある囲みが増えた class)、「だけ」(囲みと class のほかが、空白を除いて同じか)を足した並び。「入れ子あり」は、そのうち「入れ子」がある物
-- 数え方: HTML の注記と JSX の {/* */} の中のタグを数えない。属性の値の引用符と { } の中の > で、タグを打ち切らない。閉じていないタグから後ろは読まない。余白の class(mt-10 など)は、囲みの役割を表さないので数えない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('対');
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
-- 逆向きの対は、p を -1 - p とする。改行の書き方の違いは、中身の違いとしない
CREATE TABLE 囲みの対 AS SELECT x.key AS p, x.value AS x, replace(replace(ifnull(x.value ->> 'b', ''), char(13, 10), char(10)), char(13), char(10)) AS b, replace(replace(ifnull(x.value ->> 'a', ''), char(13, 10), char(10)), char(13), char(10)) AS a FROM ファイル, json_each(中身) x WHERE 名前 = '対';
INSERT INTO 囲みの対 SELECT -1 - p, NULL, a, b FROM 囲みの対;
CREATE TABLE 囲みの字(s TEXT PRIMARY KEY);
INSERT INTO 囲みの字 SELECT b FROM 囲みの対 UNION SELECT a FROM 囲みの対;
-- 式の「波」は、入れ子を 20 段まで読む { } の式
CREATE TABLE 囲みの式 AS WITH RECURSIVE r(d, 波) AS (SELECT 0, '\{(?:' || '"(?:\\[\s\S]|[^"\\])*"|''(?:\\[\s\S]|[^''\\])*''|`(?:\\[\s\S]|[^`\\])*`|\/\*(?:(?!\*\/)[\s\S])*\*\/|\/\/[^\n]*\n|(?<=[{(,=:\[!&|?;]\s*)\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/|\/(?![*\/])(?!(?<=[{(,=:\[!&|?;]\s*\/)(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/)|[^{}"''`\/]' || ')*\}' UNION ALL SELECT d + 1, '\{(?:' || '"(?:\\[\s\S]|[^"\\])*"|''(?:\\[\s\S]|[^''\\])*''|`(?:\\[\s\S]|[^`\\])*`|\/\*(?:(?!\*\/)[\s\S])*\*\/|\/\/[^\n]*\n|(?<=[{(,=:\[!&|?;]\s*)\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/|\/(?![*\/])(?!(?<=[{(,=:\[!&|?;]\s*\/)(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/)|[^{}"''`\/]' || '|' || 波 || ')*\}' FROM r WHERE d < 20)
  SELECT replace('(<!--[\s\S]*?(?:-->|$)|\{\/\*[\s\S]*?(?:\*\/[^}]*(?:\}|$)|$)|(?:<\/?(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])(?![A-Za-z0-9:\-])|(?<![\w$)\]])<\/?[A-Za-z][A-Za-z0-9:\-]*(?![A-Za-z0-9:\-]))(?:\s|波|=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))[\s\S]|(?!\{)(?:(?!\/>)[^\s=>])+(?=[\s=>]|\/>|$)(?:=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))|(?!=)))*\/?>)|((?:<\/?(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])(?![A-Za-z0-9:\-])|(?<![\w$)\]])<\/?[A-Za-z][A-Za-z0-9:\-]*(?![A-Za-z0-9:\-]))[\s\S]*)', '波', 波) AS 語, replace('(波|=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))[\s\S]|(?!\{)(?:(?!\/>)[^\s=>])+(?=[\s=>]|\/>|$)(?:=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))|(?!=)))', '波', 波) AS 属 FROM r WHERE d = 20;
-- 式の 2 つ目の組は、閉じていないタグから後ろ
CREATE TABLE 囲みの語 AS SELECT s, x.key AS k, x.value AS t, x.key % 3 = 1 AND x.value REGEXP '^<\/?(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])(?![A-Za-z0-9:\-])' AS 札 FROM 囲みの字, 囲みの式, json_each(分ける(s, 語)) x WHERE x.value IS NOT NULL;
CREATE TABLE 囲みの札 AS SELECT s, k, t, substr(t, 2, 1) = '/' AS 閉, substr(t, -2) = '/>' AS 自, lower(全部の語('^<\/?([A-Za-z]+)', t) ->> 0) AS 名 FROM 囲みの語 WHERE 札;
CREATE TABLE 囲みの属性 AS SELECT s, k, x.key AS i, x.value AS t, x.value REGEXP '^[cC][lL][aA][sS][sS](?:[nN][aA][mM][eE])?(?:=|$)' AS 級 FROM 囲みの札, 囲みの式, json_each(分ける(substr(t, 2 + 閉 + length(名)), 属)) x WHERE x.key % 2 = 1 AND substr(x.value, 1, 1) <> '=';
-- class の値は、最後の 1 つを読む。{ } の値は、中が文字列 1 つだけのときに読む
CREATE TABLE 囲みの級 AS SELECT s, k, min(x.key) AS i, x.value AS 名 FROM (SELECT s, k, max(i), CASE WHEN 値 GLOB '["'']*' THEN substr(値, 2, length(値) - 2) WHEN 値 GLOB '{*' THEN 分ける(値, '^\{\s*(["''`])((?:(?!\1)[\s\S])*)\1\s*\}$') ->> 2 ELSE 値 END AS 値 FROM (SELECT s, k, i, iif(instr(t, '='), substr(t, instr(t, '=') + 1), NULL) AS 値 FROM 囲みの属性 WHERE 級) GROUP BY s, k), json_each(分ける(ifnull(値, ''), '\s+')) x
  WHERE x.value <> '' AND NOT x.value REGEXP '^[mp][trblxy]?-\d+$' GROUP BY s, k, x.value;
CREATE INDEX 囲みの級のk ON 囲みの級(s, k);
CREATE INDEX 囲みの属性のk ON 囲みの属性(s, k);
CREATE TABLE 囲みの順 AS SELECT z.s, z.k, 閉, 自, 名, row_number() OVER (PARTITION BY z.s ORDER BY z.k) AS n, (SELECT json_group_array(c.名) FROM 囲みの級 c WHERE c.s = z.s AND c.k = z.k) AS 級 FROM 囲みの札 z;
CREATE UNIQUE INDEX 囲みの順のn ON 囲みの順(s, n);
-- 開いている囲みを積む。閉じるタグは、同じ名前の最も内側の囲みから後ろを下ろす
CREATE TABLE 囲みの積み AS WITH RECURSIVE r(s, n, 積) AS (SELECT s, 0, '[]' FROM 囲みの字 UNION ALL
  SELECT z.s, z.n, CASE WHEN 閉 THEN (SELECT json_group_array(json(x.value) ORDER BY x.key) FROM json_each(積) x WHERE x.key < ifnull((SELECT max(y.key) FROM json_each(積) y WHERE y.value ->> 0 = 名), json_array_length(積))) WHEN 自 THEN 積 ELSE json_insert(積, '$[#]', json_array(名, json(級))) END FROM r JOIN 囲みの順 z ON z.s = r.s AND z.n = r.n + 1) SELECT * FROM r;
CREATE UNIQUE INDEX 囲みの積みのn ON 囲みの積み(s, n);
CREATE TABLE 囲みの数 AS SELECT z.s, c.名, count(*) AS 総, sum(EXISTS (SELECT 1 FROM 囲みの積み u, json_each(積) o, json_each(o.value, '$[1]') m WHERE u.s = z.s AND u.n = z.n - 1 AND m.value = c.名)) AS 入, min(z.k * 100000 + c.i) AS 順 FROM 囲みの順 z JOIN 囲みの級 c ON c.s = z.s AND c.k = z.k WHERE NOT 閉 GROUP BY z.s, c.名;
CREATE UNIQUE INDEX 囲みの数の名 ON 囲みの数(s, 名);
CREATE TABLE 囲みの差 AS SELECT p, y.順, y.名, y.総 > ifnull(x.総, 0) AS 総, y.入 > ifnull(x.入, 0) AS 入 FROM 囲みの対 JOIN 囲みの数 y ON y.s = a LEFT JOIN 囲みの数 x ON x.s = b AND x.名 = y.名;
CREATE TABLE 囲みのほか AS SELECT s, (SELECT group_concat(value, '') FROM json_each(分ける(t, '\s+'))) AS 残 FROM (SELECT s, group_concat(iif(札, iif(t LIKE '</%', '', ifnull((SELECT group_concat(a.t, '') FROM 囲みの属性 a WHERE a.s = w.s AND a.k = w.k AND NOT 級), '')), t), '' ORDER BY k) AS t FROM 囲みの語 w GROUP BY s);
CREATE UNIQUE INDEX 囲みのほかのs ON 囲みのほか(s);
CREATE TABLE 結果 AS SELECT p, json_set(x, '$.足', json((SELECT json_group_array(名 ORDER BY 順) FROM 囲みの差 d WHERE d.p = t.p AND 総)), '$.消', json((SELECT json_group_array(名 ORDER BY 順) FROM 囲みの差 d WHERE d.p = -1 - t.p AND 総)), '$.入れ子', json((SELECT json_group_array(名 ORDER BY 順) FROM 囲みの差 d WHERE d.p = t.p AND 入)),
  '$.だけ', json(iif((SELECT 残 FROM 囲みのほか WHERE s = b) = (SELECT 残 FROM 囲みのほか WHERE s = a), 'true', 'false'))) AS j FROM 囲みの対 t WHERE p >= 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_group_array(json(j) ORDER BY p) FROM 結果 UNION ALL SELECT '入れ子あり', json_group_array(json(j) ORDER BY p) FROM 結果 WHERE j ->> '$.入れ子[0]' IS NOT NULL;
