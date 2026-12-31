-- 画面の計測を終えたあとの合否を決める。measure-screens.mjs の judgeMeasured が judgeSync で動かす。入力: 画面(計測の結果の画面の一覧の パス、開けた、理由)
-- 終了: 8 は開けた画面が 1 つもない(問題の行)。出す物の 終了 は、6 が開けない画面がある、0 がすべて開けた。行 は、開けない画面を知らせる行
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
CREATE VIEW 開けない AS SELECT CAST(s.key AS INTEGER) AS n, s.value ->> '$.パス' AS パス, s.value ->> '$.理由' AS 理由
  FROM ファイル f, json_each(f.中身) s WHERE f.名前 = '画面' AND NOT (s.value ->> '$.開けた');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '画面',
  '開けた画面が 1 つもない(' || ifnull((SELECT group_concat(パス || ': ' || 理由, '。' ORDER BY n) FROM 開けない), '') || ')',
  'その画面を開ける利用者の名前か、画面のパスを書いて、もう一度依頼する', 8
  FROM ファイル WHERE 名前 = '画面' AND json_array_length(中身) = (SELECT count(*) FROM 開けない);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_group_array('測れなかった画面: ' || パス || '(' || 理由 || ')' ORDER BY n) FROM 開けない
  UNION ALL SELECT '終了', iif(EXISTS(SELECT 1 FROM 開けない), 6, 0);
