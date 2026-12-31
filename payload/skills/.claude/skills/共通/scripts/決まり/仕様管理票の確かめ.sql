-- 仕様管理票の HTML が、決めた形(外のファイルを読まない、表の見出しと件数と機能の行が中の JSON と合う、表の外の文が題と 1 行だけ)かを確かめる。値「html」に全文を渡し、出す物に errors(外れの文の配列)、要確認、仕様 を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 票 AS SELECT 値 AS h FROM 値 WHERE 名前 = 'html';
CREATE TABLE 外(m TEXT);
CREATE TABLE 欄(k INTEGER, n TEXT);
INSERT INTO 欄 SELECT key, value FROM json_each('["基本設計","詳細設計","コード","単体テスト","結合テスト","総合テスト"]');
CREATE TABLE 切 AS SELECT
  coalesce(全部の語('<table id="main"[^>]*>([\s\S]*?)</table>', h) ->> 0, '') AS 表,
  coalesce(全部の語('<p class="so-sub" id="meta">([^<]*)</p>', h) ->> 0, '') AS 行1,
  全部の語('<script id="ledger-data" type="application/json">([\s\S]*?)</script>', h) ->> 0 AS v,
  coalesce(全部の語('<script[^>]*id="ledger-data"[^>]*>[\s\S]*?</script>', h) ->> 0, '') AS 埋 FROM 票;
CREATE TABLE 中 AS SELECT CASE WHEN json_valid(v) THEN v END AS d FROM 切;
CREATE TABLE 行 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$[0]' AS 番号, e.value ->> '$[1]' AS 機能, coalesce(json_type(e.value, '$[4]') = 'array', 0) AS 並, CASE WHEN json_type(e.value, '$[4]') = 'array' THEN e.value -> '$[4]' ELSE '[]' END AS a
  FROM 中, json_each(CASE WHEN json_type(d, '$.rows') = 'array' THEN d -> '$.rows' ELSE '[]' END) e;
CREATE TABLE 印 AS SELECT 行.i, CAST(x.key AS INTEGER) AS j, x.value AS v, x.type AS t FROM 行, json_each(行.a) x;
CREATE INDEX 印の位置 ON 印(i, j);
CREATE TABLE 要 AS SELECT DISTINCT i FROM 印 WHERE v BETWEEN 2 AND 4;

INSERT INTO 外 SELECT '外のファイルへの参照がある' FROM 票, 切 WHERE regexp('<script[^>]*\ssrc=|<link\s|<img\s|@import|url\(|https?://', CASE 埋 WHEN '' THEN h ELSE replace(h, 埋, '') END);
INSERT INTO 外 SELECT '詳細のモーダルの中身(JSON)が HTML の中にない' FROM 中
  WHERE d IS NULL OR coalesce(json_type(d, '$.rows'), '') <> 'array' OR coalesce(d ->> '$.detail', '') IN ('', 0) OR coalesce(d ->> '$.files', '') IN ('', 0);
CREATE TABLE 頭 AS SELECT 全部の語('<th[^>]*>(?:<span>)?([^<]+)', coalesce(全部の語('<tr>([\s\S]*?)</tr>', 表) ->> 0, '')) AS j FROM 切;
INSERT INTO 外 SELECT '表の見出しが 8 列(番号、機能 / 仕様、' || (SELECT group_concat(n, '、' ORDER BY k) FROM 欄) || ')でない: ' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j)), '')
  FROM 頭 WHERE j <> (SELECT json_group_array(n ORDER BY k) FROM (SELECT -2 AS k, '番号' AS n UNION ALL SELECT -1, '機能 / 仕様' UNION ALL SELECT k, n FROM 欄));
CREATE TABLE 件 AS SELECT regexp('^要確認 [0-9]+ 件\(仕様 [0-9]+ 件\)$', 行1) AS 形, CAST(全部の語('^要確認 ([0-9]+)', 行1) ->> 0 AS INTEGER) AS 要, CAST(全部の語('\(仕様 ([0-9]+)', 行1) ->> 0 AS INTEGER) AS 全, 行1 FROM 切;
INSERT INTO 外 SELECT '上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形でない: ' || 行1 FROM 件 WHERE NOT 形;
INSERT INTO 外 SELECT m FROM (
  SELECT i, -1 AS j, coalesce(番号, 'undefined') || ' の印が 6 列の 0 から 6 の整数でない' AS m FROM 行
    WHERE NOT 並 OR json_array_length(a) <> 6 OR EXISTS (SELECT 1 FROM 印 WHERE 印.i = 行.i AND (t NOT IN ('integer', 'real') OR v <> CAST(v AS INTEGER) OR v NOT BETWEEN 0 AND 6))
  UNION ALL SELECT 印.i, 印.j, 番号 || ' の ' || n || ' が空なのに、左の列に ✕ も対象外もない' FROM 印 JOIN 行 USING (i) JOIN 欄 ON 欄.k = 印.j
    WHERE v = 5 AND t IN ('integer', 'real') AND NOT EXISTS (SELECT 1 FROM 印 y WHERE y.i = 印.i AND y.j < 印.j AND (y.v BETWEEN 2 AND 4 OR y.v = 6))
) ORDER BY i, j;
CREATE VIEW 数(要, 全) AS SELECT (SELECT count(*) FROM 要), (SELECT count(*) FROM 行);
CREATE VIEW 行あり(x) AS SELECT 1 FROM 中 WHERE json_type(d, '$.rows') = 'array';
INSERT INTO 外 SELECT '上の 1 行の件数(' || 件.要 || '、' || 件.全 || ')が、表の要確認 ' || 数.要 || ' 件、仕様 ' || 数.全 || ' 件と違う' FROM 件, 数, 行あり WHERE 形 AND (件.要 <> 数.要 OR 件.全 <> 数.全);

-- 機能の行(class が g の行)ごとの、名前、要確認の件数、6 つの欄の印の数
CREATE TABLE 群 AS SELECT CAST(e.key AS INTEGER) AS i,
  replace(replace(replace(replace(全部の語('<td></td><td>([\s\S]*?) 要確認 [0-9]+ 件</td>', e.value) ->> 0, '&amp;', '&'), '&lt;', '<'), '&gt;', '>'), '&quot;', '"') AS 名,
  CAST(全部の語(' 要確認 ([0-9]+) 件</td>', e.value) ->> 0 AS INTEGER) AS n,
  json_array_length(全部の語('<td class="m (?:ng|ok|na)">(?:✕|●|−|対象外|)</td>', coalesce(全部の語(' 要確認 [0-9]+ 件</td>([\s\S]*?)</tr>', e.value) ->> 0, ''))) AS 欄数
  FROM 切, 行あり, json_each(全部の語('<tr class="g"[^>]*><td></td><td>[\s\S]*? 要確認 [0-9]+ 件</td>[\s\S]*?</tr>', 表)) e;
CREATE TABLE 機能 AS SELECT 機能 AS 名, sum(i IN (SELECT i FROM 要)) AS n FROM 行 GROUP BY 機能;
CREATE INDEX 機能の名 ON 機能(名);
INSERT INTO 外 SELECT '機能の行が ' || (SELECT count(*) FROM 群) || ' 件で、機能の数 ' || (SELECT count(*) FROM 機能) || ' と違う' FROM 行あり WHERE (SELECT count(*) FROM 群) <> (SELECT count(*) FROM 機能);
INSERT INTO 外 SELECT '機能の行が、要確認の多い順でない' FROM (SELECT i, n, lag(n) OVER (ORDER BY i) AS 前 FROM 群) WHERE 前 < n ORDER BY i;
INSERT INTO 外 SELECT m FROM (
  SELECT i, 0 AS o, '機能「' || 名 || '」の要確認の件数が、表と違う' AS m FROM 群 WHERE NOT EXISTS (SELECT 1 FROM 機能 f WHERE f.名 = 群.名 AND f.n = 群.n)
  UNION ALL SELECT i, 1, '機能「' || 名 || '」の欄の印が 6 つでない' FROM 群 WHERE 欄数 <> 6
) ORDER BY i, o;

INSERT INTO 外 SELECT '検索欄の「探す」がない' FROM 票 WHERE NOT instr(h, 'placeholder="探す"');
INSERT INTO 外 SELECT '切り替えのボタンの JS がない' FROM 票 WHERE NOT instr(h, 'so-theme');
-- 表の外の文。style、script、table、dialog、最初の title の中身と、残りのタグと、続く空白を除く
CREATE TABLE 見1 AS SELECT (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(h, '<style>[\s\S]*?</style>'))), '<script[^>]*>[\s\S]*?</script>'))), '<table[\s\S]*?</table>'))), '<dialog[\s\S]*?</dialog>'))) AS s FROM 票;
CREATE TABLE 見2 AS SELECT CASE WHEN t IS NULL THEN s ELSE substr(s, 1, instr(s, t) - 1) || substr(s, instr(s, t) + length(t)) END AS s FROM (SELECT s, 全部の語('<title>[\s\S]*?</title>', s) ->> 0 AS t FROM 見1);
CREATE TABLE 見 AS SELECT 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(s, '<[^>]+>'))), '\s+')))) AS s FROM 見2;
INSERT INTO 外 SELECT '表の外の文が、題と上の 1 行だけでない: ' || substr(見.s, 1, 80) FROM 見, 切 WHERE 見.s IS NOT '仕様管理票 ' || 行1;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'errors', (SELECT json_group_array(m ORDER BY rowid) FROM 外)
  UNION ALL SELECT '要確認', 要 FROM 数
  UNION ALL SELECT '仕様', 全 FROM 数;
