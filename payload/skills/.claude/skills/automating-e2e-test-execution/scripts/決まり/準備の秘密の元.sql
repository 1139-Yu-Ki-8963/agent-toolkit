-- 目的: 決まり/秘密の値.sql が読む表 終_本(探さないテストケースの JSON)と 秘_探す先(探すファイル)を、準備の検査 9 の材料から作る。決まり/秘密.sql のあとに流す
CREATE TABLE 終_本 AS SELECT 中身 ->> '$."元の道"' AS p FROM ファイル WHERE 名前 = '秘の材料';
CREATE TABLE 秘_探す先 AS SELECT e.key AS 順, e.value AS 道 FROM ファイル, json_each(中身, '$."探す先"') e WHERE 名前 = '秘の材料';
