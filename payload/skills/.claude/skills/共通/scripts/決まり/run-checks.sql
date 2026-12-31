-- run-checks の行(決まり/e2eを動かす.json)が使う計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- 案 があるときは、書くファイルがあるか(write)と project。pkg があるときは、実行する scripts の名前(names)。
-- out(と err、notrun)があるときは、標準出力か標準エラーが 1 MiB を超えたか(over。超えたときは、移す前の spawnSync の既定の上限と同じく失敗にする)と、空でない行の最後の 20 行(tail)
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW 超え(x) AS SELECT EXISTS (SELECT 1 FROM v WHERE 名 IN ('out', 'err') AND length(CAST(j ->> '$' AS BLOB)) > 1048576);
CREATE VIEW 全部(t) AS SELECT ifnull((SELECT j ->> '$' FROM v WHERE 名 = 'out'), '') || ifnull((SELECT j ->> '$' FROM v WHERE 名 = 'err'), '')
  || CASE WHEN (SELECT x FROM 超え) THEN 'spawnSync npm ENOBUFS' ELSE ifnull((SELECT j ->> '$' FROM v WHERE 名 = 'notrun'), '') END;
-- 改行で分ける。JSON の字にしてから区切りに変える(字の \ は、いったん別の字にする)
CREATE VIEW 行(i, l) AS SELECT e.key, rtrim(e.value, char(13)) FROM 全部, json_each('[' || replace(replace(replace(json_quote(t), '\\', char(1)), '\n', '","'), char(1), '\\') || ']') e;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'write', CASE WHEN EXISTS (SELECT 1 FROM json_each(j, '$.files') f WHERE f.value ->> '$.status' = '書く') THEN 'true' ELSE 'false' END FROM v WHERE 名 = '案';
INSERT INTO 出力 SELECT 'project', json_quote(j ->> '$.project') FROM v WHERE 名 = '案';
INSERT INTO 出力 SELECT 'names', (SELECT json_group_array(value ORDER BY key) FROM json_each('["build","typecheck","test"]') WHERE json_type(v.j, '$.scripts.' || value) = 'text') FROM v WHERE 名 = 'pkg';
INSERT INTO 出力 SELECT 'over', CASE WHEN x THEN 'true' ELSE 'false' END FROM 超え WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'out');
INSERT INTO 出力 SELECT 'tail', json_quote(ifnull((SELECT group_concat(l, ' / ' ORDER BY i) FROM (SELECT i, l FROM 行 WHERE l REGEXP '\S' ORDER BY i DESC LIMIT 20)), '')) WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'out');
