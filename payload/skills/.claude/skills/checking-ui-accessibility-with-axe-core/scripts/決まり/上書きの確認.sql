-- 目的: 中身の違う同名のファイルがあり、上書きの許可がないときに、書かずに止めるかを決める(write-outputs.mjs が動かす)
-- 入力: 上書き(真偽)、状態(書くファイルごとの「新しく書いた」「変更なし」「上書きした」の並び)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 違い AS SELECT s.key AS 番号 FROM ファイル f, json_each(f.中身, '$."状態"') s
  WHERE f.名前 = '入力' AND s.value = '上書きした' AND NOT (f.中身 ->> '$."上書き"');
-- パスの字は SQL に通さず、番号ごとの札(私用領域の 1 字)を文に入れて返し、呼ぶ側がパスに戻す
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める', CASE WHEN EXISTS (SELECT 1 FROM 違い) THEN json_object(
  '終了', 4, '番号', json((SELECT json_group_array(番号 ORDER BY 番号) FROM 違い)),
  '理由', '出力先に中身の違う同名のファイルがある(' || (SELECT group_concat(char(57344 + 番号), '、' ORDER BY 番号) FROM 違い) || ')',
  '直し方', '上書きしてよいかを答える') ELSE 'null' END;
