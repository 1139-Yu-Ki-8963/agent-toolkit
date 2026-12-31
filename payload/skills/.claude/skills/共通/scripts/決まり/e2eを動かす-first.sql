-- 標準エラーの最初の空でない行
CREATE VIEW 出力(名前, 値) AS SELECT 'first', json_quote(coalesce((
  WITH RECURSIVE r(rest, line, n) AS (
    SELECT json_extract(中身, '$') || char(10), '', 0 FROM 値 WHERE 名前 = 'err'
    UNION ALL SELECT substr(rest, instr(rest, char(10)) + 1), substr(rest, 1, instr(rest, char(10)) - 1), n + 1 FROM r WHERE rest <> '')
  SELECT line FROM r WHERE line <> '' ORDER BY n LIMIT 1), '出力なし'));
