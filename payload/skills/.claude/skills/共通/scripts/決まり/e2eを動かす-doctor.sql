-- e2e の doctor --json の出力を読む。出力: 読めた、bad(ブラウザの確かめが fail か warn)、cmd(ブラウザを入れる npx のコマンド)
CREATE VIEW 本文 AS SELECT CASE WHEN instr(t, '{') > 0 THEN substr(t, instr(t, '{')) END AS j FROM (SELECT json_extract(中身, '$') AS t FROM 値 WHERE 名前 = 'out');
CREATE VIEW 報告 AS SELECT CASE WHEN json_valid(j) THEN j ELSE '{}' END AS j, coalesce(json_valid(j), 0) AS ok FROM 本文;
CREATE VIEW 項目 AS SELECT c.key AS n, json_extract(c.value, '$.status') AS status, json_extract(c.value, '$.message') AS message
  FROM 報告, json_each(報告.j, '$.checks') AS c WHERE c.type = 'object' AND json_extract(c.value, '$.id') = 'browser';
CREATE VIEW 出力(名前, 値) AS
  SELECT '読めた', CASE WHEN ok THEN 'true' ELSE 'false' END FROM 報告
  UNION ALL SELECT 'bad', CASE WHEN EXISTS(SELECT 1 FROM 項目 WHERE status IN ('fail', 'warn')) THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'cmd', json_quote((SELECT 取り出し(message, 'run "(npx [^"]+)"') FROM 項目 WHERE regexp('run "(npx [^"]+)"', coalesce(message, '')) ORDER BY n LIMIT 1));
