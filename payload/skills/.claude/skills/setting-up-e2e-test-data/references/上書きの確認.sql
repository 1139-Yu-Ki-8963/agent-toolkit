-- 上書きの前にユーザーに聞くファイルを決める。test-data.mjs の finish-try と matching が judgeSync で読む
-- 入力: 比べ = {比べた: [{パス, 結果}], 聞かない: [--written のパス], 聞かず: 聞かずに進めるか}。パスは JSON の字(SQL で字が変わらないように)
-- 聞くのは、中身が違い、--written で渡されていないファイル。出す物「聞く」は、比べた の番号(0 始まり)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('比べ');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '聞く', (SELECT json_group_array(c.key ORDER BY c.key) FROM ファイル f, json_each(f.中身, '$."比べた"') c
  WHERE f.名前 = '比べ' AND NOT (f.中身 ->> '$."聞かず"') AND c.value ->> '$."結果"' = '違う'
    AND c.value ->> '$."パス"' NOT IN (SELECT value FROM json_each(f.中身, '$."聞かない"')));
