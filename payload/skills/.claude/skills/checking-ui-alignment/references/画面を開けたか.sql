-- 利用者の順に画面を開くときの合否を決める。measure-screens.mjs の measureAll が judgeSync で動かす。入力: 画面 {残り: 時間の残り(ms)} か {開けた, 理由あり, 理由がある, 照合で外れた}
--   理由あり は計測の理由が空でないか、理由がある は null でないか。照合で外れた は、頼まれた画面か.sql が理由を返したか
-- 2 つ以上の step が使う理由: 引数の違い
-- 開く前は、残りが 10000 より少なければ開かず、その理由を返す。開いた後は、開けた画面に数えるかと、数えないときの理由の元(照合、計測、ないときの文)を返す
-- {終わり方} は、e2e が結果を書かずに終わったとき。開けなかった画面の結果(結果なし)を返す
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事実 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '画面';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '打ち切り', json_quote(iif(f ->> '$.残り' < 10000, '1 回の実行の時間の上限(9 分)を超えたので、開かなかった', NULL)) FROM 事実
  UNION ALL SELECT '開けた', iif(f ->> '$.開けた' AND NOT (f ->> '$.理由あり') AND NOT (f ->> '$.照合で外れた'), 'true', 'false') FROM 事実
  UNION ALL SELECT '元', json_quote(CASE WHEN f ->> '$.照合で外れた' THEN '照合' WHEN f ->> '$.理由がある' THEN '計測' ELSE '画面を開けなかった' END) FROM 事実
  UNION ALL SELECT '結果なし', json_object('開けた', json('false'), '理由', 'e2e の実行が、結果を書かずに終わった(' || (f ->> '$."終わり方"') || ')') FROM 事実 WHERE json_type(f, '$."終わり方"') IS NOT NULL;
