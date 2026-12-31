-- ログのファイルの名前にするため、output の頭の work/results/ を外し、/ を - にする
CREATE VIEW 出力(名前, 値) AS SELECT 'name', json_quote(replace(substr((SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'o'), length((SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'results')) + 1), '/', '-'));
