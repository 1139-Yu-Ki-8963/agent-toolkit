-- 既にある DESIGN.md が、この決定の記録から作った物かを決める(出典に、場所が決定の記録の出典の場所で、version が決定の記録の sha256 の行がある)。build-design-md.mjs の build が渡す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
SELECT '作成済み', iif(EXISTS (SELECT 1 FROM json_each(中身, '$."出典"') e
  WHERE e.value ->> '$.location' = 中身 ->> '$."場所"' AND e.value ->> '$.version' = 中身 ->> '$."sha"'), 'true', 'false')
FROM ファイル WHERE 名前 = '事実';
