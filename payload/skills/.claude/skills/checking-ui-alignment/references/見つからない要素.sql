-- 記入した要素のうち、画面に見つからないと出す物を決める。build-candidates.mjs の unseenOf が judgeSync で動かす。入力: 状態 {列: [[測った状態ごとの、見つからないセレクタの JSON の字]]}
-- 開いた部品の中の要素は、部品を開いた状態でだけ見つかるので、どの状態でも見つからないものだけを出す。出す物の 番号 は、最初の状態の列の中の番号
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '状態' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', json_group_array(n) FROM (
  SELECT a.key AS n FROM ファイル f, json_each(f.中身, '$.列[0]') a WHERE f.名前 = '状態' AND NOT EXISTS(
    SELECT 1 FROM json_each(f.中身, '$.列') s WHERE s.key > 0 AND NOT EXISTS(SELECT 1 FROM json_each(s.value) x WHERE x.value IS a.value))
  ORDER BY a.key);
