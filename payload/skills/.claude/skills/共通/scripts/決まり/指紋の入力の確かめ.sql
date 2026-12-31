-- 目的: fingerprint.mjs の compare が読む前の回と今の回の SARIF、直さない記録の入力で止まるときの、止める文と終了コードを決める。ファイルごとに流し、問題は 順 の小さい物から並べる(呼ぶ側は 1 件目で止める)
-- 入力「材料」: {段: 読む, 名, 道, 誤り(読むときに投げられた文)} か {段: sarif, 名(前の回 か 今の回), 道, 中身} か {段: 記録, 道, 中身}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."名"' AS 名, 中身 ->> '$."道"' AS 道, 中身 ->> '$."誤り"' AS 誤り, coalesce(中身 -> '$."中身"', 'null') AS j FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 指摘の行 AS SELECT r.key AS ri, s.key AS i, CASE WHEN s.type = 'object' THEN json_type(s.value, '$.partialFingerprints."fileQuote/v1"') IS 'text' AND s.value ->> '$.partialFingerprints."fileQuote/v1"' <> '' ELSE 0 END AS 指紋あり
  FROM 材, json_each(j, '$.runs') AS r, json_each(CASE WHEN r.type = 'object' AND json_type(r.value, '$.results') IS 'array' THEN r.value -> '$.results' ELSE '[]' END) AS s
  WHERE 段 = 'sarif' AND json_type(j, '$.runs') IS 'array';
CREATE VIEW 記録の行 AS SELECT e.key AS i, f.順 AS f, f.欄, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS 行
  FROM 材, json_each(j, '$."記録"') AS e, (SELECT 0 AS 順, '指紋' AS 欄 UNION ALL SELECT 1, '理由' UNION ALL SELECT 2, '決めた日') AS f
  WHERE 段 = '記録' AND json_type(j, '$."記録"') IS 'array';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, '', 終了 FROM (
  SELECT 0 AS 順, 0 AS a, 0 AS b, 名 || ' ' || 道 || ' を読めない(' || 誤り || ')。直し方: パスと JSON の書き方を確かめる' AS 文, 2 AS 終了 FROM 材 WHERE 段 = '読む'
  UNION ALL SELECT 1, 0, 0, '/version: ' || 名 || 'の SARIF ' || 道 || ' の version が "2.1.0" でない。直し方: SARIF 2.1.0 の形で出す', 2 FROM 材 WHERE 段 = 'sarif' AND NOT (json_type(j, '$.version') IS 'text' AND j ->> '$.version' IS '2.1.0')
  UNION ALL SELECT 2, 0, 0, '/runs: ' || 名 || 'の SARIF ' || 道 || ' に runs の配列がない。直し方: runs を足す', 1 FROM 材 WHERE 段 = 'sarif' AND json_type(j, '$.runs') IS NOT 'array'
  UNION ALL SELECT 3, ri, i, '/runs/' || ri || '/results/' || i || '/partialFingerprints/fileQuote~1v1: ' || 名 || 'の SARIF ' || 道 || ' の指摘に指紋がない。直し方: 指紋を fingerprint.mjs make で作って足す', 1 FROM 指摘の行, 材 WHERE NOT 指紋あり
  UNION ALL SELECT 4, 0, 0, '/記録: 直さない記録 ' || 道 || ' に記録の配列がない。直し方: { "記録": [] } の形にする', 1 FROM 材 WHERE 段 = '記録' AND json_type(j, '$."記録"') IS NOT 'array'
  UNION ALL SELECT 5, i, f, '/記録/' || i || '/' || 欄 || ': 直さない記録の欄がないか、空。直し方: 欄を足す', 1 FROM 記録の行 WHERE NOT (json_type(行, '$."' || 欄 || '"') IS 'text' AND 行 ->> ('$."' || 欄 || '"') <> '')
  -- 記録の日付の書き方が 1 つにそろうように、YYYY-MM-DD の形だけを受ける
  UNION ALL SELECT 5, i, 3, '/記録/' || i || '/決めた日: 日付が YYYY-MM-DD の形でない。直し方: 値を直す', 1 FROM 記録の行 WHERE f = 2 AND NOT (行 ->> '$."決めた日"' GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
) ORDER BY 順, a, b;
