-- check-users-env の出力の利用者の数
CREATE VIEW 出力(名前, 値) AS SELECT 'users', CAST((SELECT count(*) FROM 値, json_each(json_extract(値.中身, '$'), '$.users') WHERE 名前 = 'out') AS TEXT);
