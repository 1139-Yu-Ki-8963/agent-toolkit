-- 目的: 画面の見た目の現状調査結果.json を読み書きするときに止めるかと、止める理由、種類、次にすること、呼んだスクリプトの終了コードを決める。inventory-file.mjs の oldFormStop、readInventory、writeInventory が流す
-- 入力: 材料(中身 = { 段, 道, 作り直し(次にすることの字), コード(形の確かめの終了コード), 読めた(古い形のとき。偽なら止めず、形の段が読めない理由を出す), 呼び元(読むスクリプトの名前。ないこともある), 行 })
--   段 が 古い形 のときの 行 はない欄の名前、形 と 書いた のときは形の確かめの外れの行、引用 のときは引用の番号の外れ(理由に並べるのは、古い形のほかは頭の 3 件)
-- 出すもの: 問題。場所 は止まりの種類(read、old、shape)、直し方 は次にすること、終了 は呼んだスクリプトの終了コード(呼び元 が 測定の事実 なら 1、ほかは 2)。止めないときは 0 行
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."道"' AS 道, 中身 ->> '$."作り直し"' AS 作り直し, 中身 ->> '$."コード"' AS コード, 中身 ->> '$."読めた"' AS 読めた,
  (SELECT count(*) FROM json_each(中身, '$."行"')) AS 数,
  (SELECT group_concat(coalesce(value, ''), 'と、' ORDER BY key) FROM json_each(中身, '$."行"')) AS 欄,
  coalesce((SELECT group_concat(coalesce(value, ''), '、' ORDER BY key) FROM json_each(中身, '$."行"') WHERE key < 3), '') AS 頭
  FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 止まり(場所, 理由, 直し方) AS
  SELECT 'old', 道 || ' は、古い形の画面の見た目の現状調査結果である(' || 欄 || 'がない)。', 作り直し FROM 材 WHERE 段 = '古い形' AND 読めた IS NOT 0 AND 数 > 0
  UNION ALL SELECT 'read', 道 || ' を確かめられない(' || 頭 || ')。', 作り直し FROM 材 WHERE 段 = '形' AND コード = 2
  UNION ALL SELECT 'shape', 道 || ' が形のファイルに合わない(' || 頭 || ')。', 作り直し FROM 材 WHERE 段 = '形' AND コード NOT IN (0, 2)
  UNION ALL SELECT 'shape', 道 || ' の引用の番号が、引用の一覧と合わない(' || 頭 || ')。', 作り直し FROM 材 WHERE 段 = '引用' AND 数 > 0
  UNION ALL SELECT CASE コード WHEN 2 THEN 'read' ELSE 'shape' END, '書いた ' || 道 || ' が形のファイルに合わない(' || 頭 || ')。',
    CASE WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', 頭) THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の step 1-2 から step 1-4)。' WHEN コード = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE '外れの行が挙げる欄の値を、その値の元の JSON で直してから、もう一度実行する。' END
    FROM 材 WHERE 段 = '書いた' AND コード <> 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, iif((SELECT 中身 ->> '$."呼び元"' FROM ファイル WHERE 名前 = '材料') IS '測定の事実', 1, 2) FROM 止まり;
