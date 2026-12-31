-- 違反が 0 件なら合格
CREATE VIEW 出力(名前, 値) AS SELECT 'passed', CASE WHEN json_array_length((SELECT 中身 FROM 値 WHERE 名前 = 'violations')) = 0 THEN 'true' ELSE 'false' END;
