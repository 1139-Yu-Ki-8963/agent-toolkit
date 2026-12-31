-- 仕分けの表の、ID ごとの同じ回の行の分類のすべてが、アプリの不具合か保留の ID を except に集める。
-- 同じ回の行は、ID の最後の行と、その行の原因が「役割 <役割>: 」で始まるときは、直前に続く違う役割の同じ ID の役割の行
CREATE VIEW 表 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'sort') AS t;
CREATE VIEW 列 AS SELECT (SELECT key FROM 表, json_each(t, '$.cols') WHERE value = 'ID') AS sid, (SELECT key FROM 表, json_each(t, '$.cols') WHERE value = '分類') AS scl, (SELECT key FROM 表, json_each(t, '$.cols') WHERE value = '原因') AS swhy;
CREATE VIEW 行 AS SELECT r.key AS n, json_extract(r.value, '$[' || sid || ']') AS id, json_extract(r.value, '$[' || scl || ']') AS cls,
  取り出し(CAST(coalesce(json_extract(r.value, '$[' || swhy || ']'), '') AS TEXT), '^役割 ([^:]+):') AS role FROM 表, 列, json_each(t, '$.rows') AS r;
CREATE VIEW 回 AS
  WITH RECURSIVE g(id, n, roles) AS (
    SELECT h.id, h.n, char(31) || coalesce(h.role, '') || char(31) FROM 行 h WHERE h.n = (SELECT max(n) FROM 行 x WHERE x.id IS h.id)
    UNION ALL SELECT g.id, p.n, g.roles || p.role || char(31) FROM g JOIN 行 c ON c.n = g.n JOIN 行 p ON p.n = g.n - 1
      WHERE p.id IS g.id AND p.role IS NOT NULL AND instr(g.roles, char(31) || p.role || char(31)) = 0
        AND (SELECT role FROM 行 l WHERE l.n = (SELECT max(n) FROM 行 x WHERE x.id IS g.id)) IS NOT NULL)
  SELECT g.id, 行.cls FROM g JOIN 行 USING (n);
CREATE VIEW 出力(名前, 値) AS
  SELECT 'sortBad', CASE WHEN EXISTS(SELECT 1 FROM 行 WHERE id IS '' OR cls IS '') THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'except', (SELECT json_group_array(id) FROM (SELECT id FROM 回 GROUP BY id HAVING min(regexp('^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$', coalesce(cls, ''))) = 1));
