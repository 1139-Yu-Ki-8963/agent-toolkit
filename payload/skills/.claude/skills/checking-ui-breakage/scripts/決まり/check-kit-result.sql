-- make-db-tests.js が、kit.json と kit-db.json の 決まり/check-facts.sql の結果を合わせて、この段の終了コードと出す行を決める決まり
-- 入力: 結果([{ code, out }]。kit、kit-db の順の終了コードと標準出力)、値 頭(調べて合わせるに回すときの頭の行)
-- 出す物: 終わる({ code, lines, stopped }。外れも決まらないもないときは出さない)。code 7 は調べて合わせるに回す。直せる外れと進展がないときは 0(進展がないときは stopped が真)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 回 AS SELECT e.key AS k, e.value ->> '$.code' AS code, e.value ->> '$.out' AS out FROM ファイル, json_each(中身) e WHERE 名前 = '結果';
CREATE TABLE 全行 AS SELECT k, l.key AS n, l.value AS 行 FROM 回, json_each(分ける(out, '\n')) l WHERE l.value <> '';
-- 外れがあるときは、「決まらない:」の行を出さずに、外れを先に直させる
CREATE TABLE 見方 AS SELECT
  EXISTS (SELECT 1 FROM 全行 WHERE substr(行, 1, 4) = '外れ: ') AS 外,
  EXISTS (SELECT 1 FROM 回, (SELECT char(10) AS c UNION ALL SELECT char(13) UNION ALL SELECT char(8232) UNION ALL SELECT char(8233)) WHERE substr(out, 1, 6) = '進展なし: ' OR instr(out, c || '進展なし: ')) AS 止,
  COALESCE((SELECT code FROM 回 WHERE code <> 0 ORDER BY k LIMIT 1), 0) AS 初;
CREATE VIEW 終了(code) AS SELECT iif(外, iif(止, 6, 1), 初) FROM 見方;
CREATE VIEW 残り(順, 行) AS SELECT row_number() OVER (ORDER BY k, n), 行 FROM 全行, 見方 WHERE NOT (外 AND substr(行, 1, 7) = '決まらない: ');
-- 「決まらない」の欄だけのときは、実行者が準備情報とコードから決められなかった事実なので、中止せずに、調べて合わせるに回す
CREATE VIEW 回し(する) AS SELECT 1 FROM 終了 WHERE code = 6 AND NOT EXISTS (SELECT 1 FROM 残り WHERE substr(行, 1, 7) <> '決まらない: ');
CREATE VIEW 回す行(順, 行) AS
  SELECT -1, 値 FROM 値 WHERE 名前 = '頭'
  UNION ALL SELECT 0, '理由: 準備の記入(kit.json か kit-db.json)に、事実が決まらない欄がある(' || COALESCE((SELECT group_concat(substr(行, 8), '、' ORDER BY 順) FROM 残り), '') || ')'
  UNION ALL SELECT 順, 行 FROM 残り;
CREATE VIEW 出す物(名前, 中身) AS SELECT '終わる', CASE
  WHEN EXISTS (SELECT 1 FROM 回し) THEN json_object('code', 7, 'lines', json((SELECT json_group_array(行 ORDER BY 順) FROM 回す行)))
  ELSE json_object('code', 0, 'lines', json((SELECT json_group_array(行 ORDER BY 順) FROM 残り)), 'stopped', json(iif(code = 6, 'true', 'false'))) END
  FROM 終了 WHERE code <> 0;
