-- 目的: 雛形の欄に入れる値がないときに、止める欄と文を決める(write-outputs.mjs が動かす)
-- 入力: 有る(雛形の欄の並びの順に、値があるかの真偽)。欄の名前は SQL に通さず、札(U+E000)を文に入れて返し、呼ぶ側が名前に戻す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める', coalesce((
  SELECT json_object('番号', s.key, '文', '雛形の {{' || char(57344) || '}} に入れる値がない')
  FROM ファイル f, json_each(f.中身, '$."有る"') s WHERE f.名前 = '入力' AND NOT s.value ORDER BY s.key LIMIT 1), 'null');
