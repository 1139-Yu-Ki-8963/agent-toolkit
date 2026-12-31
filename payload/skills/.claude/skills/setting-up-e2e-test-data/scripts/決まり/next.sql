-- 目的: next.mjs の 2 つの合否(追加する利用者の一覧の形と、突き合わせの比べた結果を記録するか)を決める
-- 入力: 材料(中身){段: '追加', 一覧: 配列か null(配列でない)} か {段: '比べた結果', 値}
-- 出す物: 段 '追加' は 残す(名前が空の字、0、false、null でない件の番号)。段 '比べた結果' は 記録(記録するか)
-- 名前に NUL の字があっても字が切れないように、値は JSON の書き方のまま比べる
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 事 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '値', '足りない値: 追加する利用者の一覧。渡し方: --set 追加する利用者の一覧=<値> を付けて、もう一度実行する。', '', 2 FROM 事 WHERE d ->> '$."段"' = '追加' AND json_type(d, '$."一覧"') IS NOT 'array';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '残す', (SELECT json_group_array(e.key ORDER BY e.key) FROM json_each(事.d, '$."一覧"') e WHERE 事.d -> e.fullkey NOT IN ('""', '0', 'false', 'null')) FROM 事 WHERE d ->> '$."段"' = '追加'
  -- 決まった語か、決まった語に添え書きが付いた値だけを記録する
  UNION ALL SELECT '記録', json(iif(d -> '$."値"' IN ('"同じ"', '"違う"', '"ない"') OR substr(d -> '$."値"', 1, 4) IN ('"同じ(', '"違う(') OR substr(d -> '$."値"', 1, 4) = '"ない(', 'true', 'false')) FROM 事 WHERE d ->> '$."段"' = '比べた結果';
