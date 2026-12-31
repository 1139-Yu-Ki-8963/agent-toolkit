-- output が work/results/ の下のパスで、.. と空白を持たないかを見る
CREATE VIEW 元 AS SELECT (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'o') AS o, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'results') AS r;
CREATE VIEW 出力(名前, 値) AS SELECT 'outputBad', CASE WHEN substr(o, 1, length(r)) <> r OR length(o) = length(r) OR regexp('\s', o) OR instr('/' || o || '/', '/../') > 0 THEN 'true' ELSE 'false' END FROM 元;
