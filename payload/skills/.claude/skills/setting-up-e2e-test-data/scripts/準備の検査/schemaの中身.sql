-- schema.sql の「先に」: 確かめる JSON を、表「ファイル」の 中身 に入れる。引数の形の誤りと、読めないことの文は schema.sql が出す
INSERT INTO ファイル SELECT '中身', 道, 読み解く(全文(道)) FROM (SELECT a ->> '$[0]' AS 類, a ->> '$[1]' AS 道 FROM (SELECT 値 AS a FROM 値 WHERE 名前 = '引数'))
  WHERE 類 IN ('place', 'plan', 'matching') AND 読み解く(全文(道)) IS NOT NULL;
