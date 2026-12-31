-- 目的: measure-screens.mjs が、画面を 1 つも測れなかったときに止まるかと、止まる文と、終了コードを決める
-- 入力: 中身の 測定({測った画面の数, 測れなかった画面: [{画面のパス, 理由}]})
-- 終了コード: 1 は、1 つの画面も測れなかった
CREATE TABLE 要る入力 AS SELECT '測定' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '測定', '1 つの画面も測れなかった(' || ifnull((SELECT group_concat((value ->> '$."画面のパス"') || ': ' || (value ->> '$."理由"'), '。' ORDER BY key) FROM json_each(中身, '$."測れなかった画面"')), '') || ')。',
    '理由の画面と利用者を確かめ(sandbox がポートを開けないときは、sandbox の外で実行する)、もう一度依頼する。', 1
  FROM ファイル WHERE 名前 = '測定' AND 中身 ->> '$."測った画面の数"' = 0;
