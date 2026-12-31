-- 今回の計測で見つからなくなった「直さない」の記録を決める。write-outputs.mjs の staleRecords が画面ごとに流す
-- 入力(中身): 材料={開けない: 開けなかった部品の数, 画面: 画面のパス, 記録: 直さないと決めたずれの一覧の記録の配列, 今回: 今回の候補の指紋の配列}
-- 出す物: 位置=見つからなくなった記録の位置の配列。開けなかった部品がある画面では、見つからない理由が決まらないので 0 件
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置', json_group_array(r.key ORDER BY r.key) FROM ファイル f, json_each(f.中身, '$.記録') r
  WHERE f.名前 = '材料' AND f.中身 ->> '$.開けない' = 0 AND r.value ->> '$.画面のパス' = f.中身 ->> '$.画面'
    AND NOT EXISTS (SELECT 1 FROM json_each(f.中身, '$.今回') n WHERE n.value = r.value ->> '$.指紋');
