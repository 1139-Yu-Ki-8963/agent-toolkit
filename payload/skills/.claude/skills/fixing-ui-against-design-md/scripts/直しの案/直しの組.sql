-- 直しの組を 1 行ずつの表にする。入力: 組([{path, file, edits: [直しの組]}])。改行は LF にそろえ、末尾に残った CR を除く
-- 表 組 の「中身」は、直しの組 1 つの中身の sha256。numbers は、同じ組にほかの番号が増えても値が変わらないように、入れない
CREATE TABLE 組 AS SELECT f.key AS fi, f.value ->> 'path' AS path, f.value ->> 'file' AS 先, CAST(e.key AS INTEGER) AS k, e.value -> 'numbers' AS numbers, ifnull(e.value ->> 'kind', 'replace') AS kind, ifnull(e.value ->> 'quote', '') AS quote,
    ifnull(e.value ->> 'occurrence', 1) AS occ, ifnull(e.value ->> 'before', '') AS before, ifnull(e.value ->> 'insert_after', '') AS ins, ifnull(e.value ->> 'after', '') AS after
  FROM ファイル, json_each(replace(replace(replace(replace(中身, '\\', char(57344)), '\r\n', '\n'), '\r"', '"'), char(57344), '\\')) f, json_each(f.value, '$.edits') e WHERE 名前 = '組';
ALTER TABLE 組 ADD COLUMN 中身 TEXT; UPDATE 組 SET 中身 = sha256(読み直す(json_array(kind, quote, occ, before, ins, after)));
CREATE TABLE 組の番号 AS SELECT DISTINCT fi, k, n.value AS n FROM 組, json_each(numbers) n;
