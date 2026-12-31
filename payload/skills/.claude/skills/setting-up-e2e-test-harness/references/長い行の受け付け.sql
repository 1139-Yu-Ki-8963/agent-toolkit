-- 1 万字の行を試せるかと、受け付けたかを決める。test-env.mjs の long-rows が judgeSync で読む
-- 入力: 事実 = {段, ...}。段ごとの事実と、出す物「合う」の意味
--   試す前: 形 = 段「形」の合否、DB = 接続できる DB があるか。行を試せる。試せないときは、出す物「理由」と「終了」(long-rows の終了コード)を返す
--   形: 値 = db.checkColumn の値(NUL と片方だけのサロゲートは、同じく「.」に当たる字に替える)。「<表>: <列>」の形
--   列: 列 = 列の名前の JSON の字、ある列 = 表の列の名前の JSON の字の配列(表がないときは空)。列がある
--   追加: 外れた数 = 追加に失敗した行の数。全部の行を受け付けた
--   残り: 前、後 = 試す前と試した行を消したあとの件数。同じ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 試せない(理由) AS SELECT CASE
    WHEN NOT (f.中身 ->> '$."形"') THEN 'データ.db.checkColumn の値が「<表>: <列>」の形でない'
    WHEN NOT (f.中身 ->> '$."DB"') THEN 'データ.db.kind が project で、接続の形が決まらないので、試していない(step 5-27 の準備の確かめが、同じ 1 万字の行を追加して確かめる)' END
  FROM ファイル f WHERE f.名前 = '事実' AND f.中身 ->> '$."段"' = '試す前';
CREATE VIEW 出す物(名前, 中身) AS SELECT '合う', (SELECT json(iif(CASE f.中身 ->> '$."段"'
    WHEN '試す前' THEN (SELECT 理由 FROM 試せない) IS NULL
    WHEN '形' THEN regexp('^(.+?)\s*[:：]\s*(.+)$', f.中身 ->> '$."値"')
    WHEN '列' THEN (f.中身 ->> '$."列"') IN (SELECT value FROM json_each(f.中身, '$."ある列"'))
    WHEN '追加' THEN (f.中身 ->> '$."外れた数"') = 0
    WHEN '残り' THEN (f.中身 -> '$."前"') IS (f.中身 -> '$."後"') END, 'true', 'false')) FROM ファイル f WHERE f.名前 = '事実')
  UNION ALL SELECT '理由', json_quote((SELECT 理由 FROM 試せない))
  UNION ALL SELECT '終了', iif((SELECT 理由 FROM 試せない) IS NULL, 'null', '5');
