-- 目的: build-choices.mjs が、前の決定の選択を初めの選択に使うかと、既にある決定の記録の外れで止めるときの文と、書いた 決定の選択.html が中身を持つかを受け取る
-- 入力: 前の選択(任意。中身は {行: 形の外れの行})、記録(任意。中身は {記録: 決定の記録の道, 行: 形の外れの行})、値 画面(任意。決定の選択.html の道)
-- 出す物: 前を使う(外れがない)、記録の止め(外れがあるときは {理由, 直し方}。文は 5 行目まで。ないときは null。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ)、画面がある(道に、大きさが 0 でない物がある)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '前を使う', iif(json_array_length(中身, '$.行') = 0, 'true', 'false') FROM ファイル WHERE 名前 = '前の選択'
  UNION ALL SELECT '記録の止め', iif(json_array_length(f.中身, '$.行') > 0, '{"理由":"既にある決定の記録 ' || substr(f.中身 -> '$.記録', 2, length(f.中身 -> '$.記録') - 2) || ' が、形のファイルと合わない('
    || ifnull((SELECT group_concat(substr(f.中身 -> ('$.行[' || e.key || ']'), 2, length(f.中身 -> ('$.行[' || e.key || ']')) - 2), '。' ORDER BY e.key) FROM json_each(f.中身, '$.行') e WHERE e.key < 5), '') || ')。","直し方":"前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。"}', 'null') FROM ファイル f WHERE f.名前 = '記録'
  UNION ALL SELECT '画面がある', iif(在るか(値) AND 大きさ(値) <> 0, 'true', 'false') FROM 値 WHERE 名前 = '画面';
