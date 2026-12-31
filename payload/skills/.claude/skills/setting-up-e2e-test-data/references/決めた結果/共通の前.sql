-- 決めた結果の 10 の決まりが、前に流す。表「r」(結果の JSON)、「候補」(外れ)、「根拠」(引用を確かめる物)、「元」(元のテストケースの JSON の事実)を作る
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE r AS SELECT CASE WHEN json_type(中身) = 'object' THEN 中身 ELSE '{}' END AS j, 中身 AS all_ FROM ファイル WHERE 名前 = '結果';
CREATE TABLE repo AS SELECT 解く(値) AS p FROM 値 WHERE 名前 = 'リポジトリ';
CREATE TABLE 候補(場所 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 根拠(場所 TEXT, ev TEXT);
-- 決まり/元のテストケース.sql を先に流さない決まりでは、空の表になる
CREATE TABLE IF NOT EXISTS 事実(j TEXT);
CREATE TABLE IF NOT EXISTS 元の止め(理由 TEXT, 直し方 TEXT);
CREATE VIEW 元あり AS SELECT 1 AS x FROM 事実 WHERE json_type(j, '$.ids') = 'array';
CREATE VIEW ids AS SELECT e.key AS k, e.value AS id FROM 事実, json_each(j, '$.ids') e;
CREATE VIEW ids列 AS SELECT ifnull(group_concat(id, '、' ORDER BY k), '') AS s FROM ids;
CREATE VIEW 元の字 AS SELECT ifnull((SELECT j ->> '$.text' FROM 事実), '') AS s;
