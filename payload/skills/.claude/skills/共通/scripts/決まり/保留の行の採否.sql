-- 欄「保留にした行」の行のうち、保留にする行の番号を決める(test-cases.mjs の heldMap)。ID と理由がどちらも空でない行で、同じ ID は先の行だけ
-- 入力: 行 の欄「行」は [{ID, 理由}] の配列。ID は刈った ID の hex、理由 は理由が空でないか(0 か 1)
-- 出す物: 行(保留にする行の番号の配列)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."ID"' AS id, e.value ->> '$."理由"' AS 理 FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '行';
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_group_array(i ORDER BY i) FROM (SELECT min(i) AS i FROM 事 WHERE id <> '' AND 理 GROUP BY id);
