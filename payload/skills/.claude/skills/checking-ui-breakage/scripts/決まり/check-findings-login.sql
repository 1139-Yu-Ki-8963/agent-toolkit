-- findings-list.js が、ログインの値の根拠の行を確かめる決まり
-- 入力: 値 段と、事実(段ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
--   値の位置: 位置([根拠の行の中の、ログインの値の位置。行にない値は null])
--   材料なし: 欄なし。一覧に点検の材料を残せないときの理由を返す
--   根拠の行: ファイル(根拠のファイル)、根拠(前の点検の行の sha256)、行([今のファイルの行の sha256])。出す物「行」は、根拠と同じ最初の行の番号(0 から)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 当たる行(k) AS SELECT min(l.key) FROM 事, json_each(j, '$."行"') l WHERE 段 = '根拠の行' AND l.value IS (j ->> '$."根拠"');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 段, 'ログインの値が、根拠の 1 行の中にない', '', 2 FROM 事 WHERE 段 = '材料なし' OR 段 = '値の位置' AND EXISTS (SELECT 1 FROM json_each(j, '$."位置"') p WHERE p.type = 'null')
  UNION ALL SELECT 段, 'ログインの値の根拠の行が、前の点検から変わった(' || (j ->> '$."ファイル"') || ')', '', 2 FROM 事, 当たる行 WHERE 段 = '根拠の行' AND k IS NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', k FROM 当たる行 WHERE k IS NOT NULL;
