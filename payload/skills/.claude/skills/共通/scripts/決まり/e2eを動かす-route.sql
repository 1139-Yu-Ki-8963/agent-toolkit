-- 準備情報の下書き(login、stop)か、追加する利用者とデータの決定(ask)から、行き先を決める値を読む
CREATE VIEW d AS SELECT 中身 AS j FROM 値 WHERE 名前 = 'data';
-- 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける
CREATE VIEW 出力(名前, 値) AS
  SELECT 'cannot', CAST((SELECT count(*) FROM d, json_each(d.j, '$."追加するもの"') AS x WHERE x.type = 'object' AND json_extract(x.value, '$."手段"') = '追加できない') AS TEXT)
  UNION ALL SELECT 'eachRun', CASE WHEN (SELECT json_extract(j, '$.categories."環境".shape.shape.value') FROM d) = '実行のたびに立てて止める' THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'canAdd', CASE WHEN substr(coalesce((SELECT json_extract(j, '$.categories."アカウント".addMethod.value') FROM d), ''), 1, 8) = '追加できない: '
    OR coalesce((SELECT json_extract(j, '$.categories."アカウント".addMethod.value') FROM d), '') GLOB '足せない: *' THEN 'false' ELSE 'true' END;
