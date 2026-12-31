-- prepare-e2e-workspace.mjs の、記録を JSON として読めないかと、記録が記録の形に合わないかの合否と、止めるときの文と終了コードを決める
-- 入力(中身): 事実 = {bad: 記録の形の外れの文の並び, 記録: 今の記録, stage: 渡した工程, 道: 今の記録のパス}。記録の初めを確かめるときは bad だけ。今の記録を読めないときは {読めない: true, 道} だけ
-- 理由: 記録の初めは、かっこの中の文(直し方は使わない)。今の記録は、理由と直し方の全文
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE TABLE 引 AS SELECT 中身 AS d, 中身 ->> '$."道"' AS 道, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(中身, '$.bad') WHERE key < 3) AS 文 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 道 || ' を JSON として読めない。', 道 || ' を直すか別の場所に写してから、もう一度依頼する。', 1 FROM 引 WHERE json_type(d, '$."読めない"') IS 'true'
  UNION ALL
  SELECT '', CASE WHEN json_type(d, '$.stage') IS NULL THEN 文 ELSE 道 || ' が記録の形に合わない(' || CASE WHEN ifnull(文, '') <> '' THEN 文 ELSE '欄「工程」が ' || (d ->> '$.stage') || ' でない' END || ')。' END, 道 || ' を直すか別の場所に写してから、もう一度依頼する。', 1 FROM 引
  WHERE json_array_length(d, '$.bad') > 0 OR (json_type(d, '$.stage') IS NOT NULL AND (json_type(d, '$."記録"."工程"') IS NOT 'text' OR d ->> '$."記録"."工程"' <> d ->> '$.stage'));
