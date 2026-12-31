-- 目的: 覆うべきものの行ごとに、覆うシナリオがあるか(網羅の ○ と ×)を決める。write-scenarios-json.js が流す
-- 引数: 数=<行の順の、覆うシナリオの数の配列の JSON>
-- 出す物: 結果(行の順の真偽)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('数');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(json(iif(e.value > 0, 'true', 'false')) ORDER BY e.key) FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '数');
