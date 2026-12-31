-- 目的: scripts/merge-findings.js が流す決まり。レビュアーの指摘のうち、まとめから外す指摘を決める
-- 引数: 材料=<{規則: [今の DESIGN.md の規則の番号], 範囲の規則: [部品の規則の番号], 対象: [{規則, file, line, end}], 指摘: [{規則, file, line, end, 画面}]} の JSON>。規則の番号と file は、JSON の字にして渡す(一致だけを比べる)
-- 出す物: 結果(指摘の順に「残す」「ない規則」「対象の外」)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 材料 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 規則 AS SELECT value AS 番号 FROM 材料, json_each(材料.j, '$.規則');
CREATE TABLE 範囲の規則 AS SELECT value AS 番号 FROM 材料, json_each(材料.j, '$.範囲の規則');
CREATE TABLE 対象 AS SELECT e.value ->> '$.規則' AS 番号, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line, e.value ->> '$.end' AS 終 FROM 材料, json_each(材料.j, '$.対象') e;
CREATE TABLE 指摘 AS SELECT e.key AS 順, e.value ->> '$.規則' AS 番号, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line, e.value ->> '$.end' AS 終, e.value ->> '$.画面' AS 画面 FROM 材料, json_each(材料.j, '$.指摘') e;
CREATE INDEX 対象の索引 ON 対象(番号, file);
-- 部品の規則の指摘は、規則の対象の要素の行の範囲と重なる指摘だけを残す。画面の指摘は、対象を見ない
CREATE VIEW 判定 AS SELECT 順, CASE
    WHEN NOT EXISTS (SELECT 1 FROM 規則 r WHERE r.番号 = f.番号) THEN 'ない規則'
    WHEN NOT f.画面 AND EXISTS (SELECT 1 FROM 範囲の規則 r WHERE r.番号 = f.番号)
      AND NOT EXISTS (SELECT 1 FROM 対象 x WHERE x.番号 = f.番号 AND x.file = f.file AND f.line <= x.終 AND x.line <= f.終) THEN '対象の外'
    ELSE '残す' END AS 値 FROM 指摘 f;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(値 ORDER BY 順) FROM 判定);
