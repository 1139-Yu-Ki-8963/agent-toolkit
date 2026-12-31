-- 行ごとの種類と扱いの決定から、試しを書く行と、中身のない行を読む
CREATE VIEW d AS SELECT 中身 AS j FROM 値 WHERE 名前 = 'd';
CREATE VIEW 行 AS SELECT x.key AS n, json_extract(x.value, '$.ID') AS id, json_type(x.value, '$."試しのファイルの中身"') AS kind, json_extract(x.value, '$."試しのファイルの中身"') AS body
  FROM d, json_each(CASE WHEN json_type(d.j, '$."行"') = 'array' THEN json_extract(d.j, '$."行"') ELSE '[]' END) AS x
  WHERE x.type = 'object' AND json_type(x.value, '$."試しを書く"') = 'true';
CREATE VIEW 出力(名前, 値) AS
  SELECT 'hasRows', CASE WHEN (SELECT json_type(j, '$."行"') FROM d) = 'array' THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'noBody', json_quote(coalesce((SELECT group_concat(coalesce(id, ''), '、') FROM (SELECT id FROM 行 WHERE kind IS NOT 'text' OR body = '' ORDER BY n)), ''))
  UNION ALL SELECT 'rows', (SELECT json_group_array(json_object('ID', id, 'body', body)) FROM (SELECT id, body FROM 行 ORDER BY n));
