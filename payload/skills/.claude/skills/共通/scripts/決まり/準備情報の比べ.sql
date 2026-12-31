-- 目的: 下書きから作る準備情報.json と HTML を、今のファイルと比べて、「同じ」「違う」「ない」を決める
-- 入力: ファイル「材料」(中身)。{"json": {"道", "ある", "組": [番号を補った今の値の字, 番号を補った下書きの値の字] か null(今のファイルを読めない)}, "html": {"道", "今": 今のファイルの字か null(ない), "作る": 作る字}}
-- 出す物: 「行」= ["<結果>: <道>"](準備情報.json、HTML の順)
-- 字は -> で JSON の字のまま比べる。->> で取り出すと、NUL の後ろが切れて、違う字が同じになるため
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 比べ(順, 結果, 道) AS
  SELECT 1, CASE WHEN NOT j ->> '$.json."ある"' THEN 'ない' WHEN j -> '$.json."組"[0]' = j -> '$.json."組"[1]' THEN '同じ' ELSE '違う' END, j -> '$.json."道"' FROM 材
  UNION ALL SELECT 2, CASE WHEN j -> '$.html."今"' = 'null' THEN 'ない' WHEN j -> '$.html."今"' = j -> '$.html."作る"' THEN '同じ' ELSE '違う' END, j -> '$.html."道"' FROM 材;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json('"' || 結果 || ': ' || substr(道, 2, length(道) - 2) || '"') ORDER BY 順) FROM 比べ);
