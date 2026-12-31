-- urls.sql の「先に」(決まり/画面を開く呼び出し.sql の前): lib/、cases/、work/.e2e/try-files/ のコードのファイルを、表 コード に入れる。順は、根の順とフォルダをたどる順
CREATE TABLE 材_引 AS SELECT nullif(a ->> '$[0]', '') AS 元, nullif(a ->> '$[1]', '') AS 情道, ifnull(a ->> '$[2]', '') AS 他 FROM (SELECT 値 AS a FROM 値 WHERE 名前 = '引数');
CREATE TABLE コード(f INTEGER PRIMARY KEY, 道 TEXT, 本文 TEXT);
INSERT INTO コード(道, 本文) SELECT 道, 全文(道) FROM (SELECT r.key AS r, r.value || '/' || f.value AS 道 FROM json_each('["lib","cases","work/.e2e/try-files"]') r, json_each(一覧(r.value, 1)) f)
  WHERE ファイルか(道) AND 大きさ(道) < 10000000 AND 道 REGEXP '\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$' ORDER BY r, replace(道, '/', char(1));
