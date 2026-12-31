-- 一時のテストが書いた写真と撮影の記録から、撮れた写真と撮れなかった写真を分ける。見た目の差.mjs の collect が judgeSync で動かす
-- 入力: 指示(captures と outDir)、形:=<撮影の記録の形のファイル>。出す物: 写真(撮れた写真の id、repeat、file、stable、truncated)、失敗(id、repeat、message)、環境(最初に撮れた写真の記録の environment。ないときは null)。PNG の幅と高さと SHA-256 は呼ぶ側が読む
CREATE TABLE 要る入力 AS SELECT '指示' AS 名前 UNION ALL SELECT '形';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 写 AS SELECT CAST(c.key AS INTEGER) AS k, c.value ->> 'id' AS id, c.value ->> 'repeat' AS repeat, (c.value ->> 'id') || '.' || (c.value ->> 'repeat') AS 名, 道(中身 ->> '$.outDir', (c.value ->> 'id') || '.' || (c.value ->> 'repeat')) AS 基 FROM ファイル, json_each(中身, '$.captures') c WHERE 名前 = '指示';
-- 記録は、読む直前に形のファイルで確かめる
CREATE TABLE 読 AS SELECT *, CASE WHEN 在るか(基 || '.json') THEN 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), 基 || '.json') END AS 外れ FROM 写;
CREATE TABLE 記 AS SELECT *, CASE WHEN 外れ ->> 'code' = 0 THEN 読み直す(全文(基 || '.json')) END AS r FROM 読;
CREATE TABLE 分 AS SELECT *, CASE
  WHEN 外れ IS NULL THEN 'テストが結果を書かずに終わった(時間切れか、サーバーが起動しなかった)'
  WHEN r IS NULL THEN '撮影の記録が形に合わない(' || (外れ ->> '$.lines[0]') || ')'
  WHEN NOT (r ->> '$.ok') OR NOT 在るか(基 || '.png') THEN coalesce(nullif(r ->> '$.error', ''), '写真を書けなかった') END AS 撮れない FROM 記;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '写真', (SELECT json_group_array(json_object('id', id, 'repeat', repeat, 'file', 名 || '.png', 'stable', json(iif(ifnull(r ->> '$.stable', 0), 'true', 'false')), 'truncated', json(iif(ifnull(r ->> '$.truncated', 0), 'true', 'false'))) ORDER BY k) FROM 分 WHERE 撮れない IS NULL)
  -- 隠す箇所のセレクタに当たる要素がない写真は、撮れた写真にも入れる
  UNION ALL SELECT '失敗', (SELECT json_group_array(json_object('id', id, 'repeat', repeat, 'message', coalesce(撮れない, '隠す箇所のセレクタ ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.masksMissing')) || ' に当たる要素がない')) ORDER BY k) FROM 分 WHERE 撮れない IS NOT NULL OR json_array_length(r, '$.masksMissing') > 0)
  UNION ALL SELECT '環境', (SELECT r -> '$.environment' FROM 分 WHERE 撮れない IS NULL AND json_type(r, '$.environment') = 'object' ORDER BY k LIMIT 1);
