-- count-flows.mjs が、流れの表の形の確かめの結果か、JSON を読めなかった誤りで止めるかと、その理由、直し方、終了コードを決める
-- 入力(中身): 材料={形: {code, lines}}(確かめる.mjs の runShape の結果)か、{読めない: {種: 置き場|束|指摘, 名: ファイル名, 文: 誤りの e.message}}
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '流れの表.json', '流れの表.json が形のファイル 流れの表の形.schema.json に合わない' || char(10) || ifnull((SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(f.中身, '$.形.lines')), ''),
    '外れの行の欄を直してから、もう一度実行する', iif(中身 ->> '$.形.code' = 2, 2, 1) FROM ファイル f WHERE 名前 = '材料' AND 中身 ->> '$.形.code' <> 0
  UNION ALL SELECT 中身 ->> '$.読めない.名', (中身 ->> '$.読めない.名') || ' を読めない(' || (中身 ->> '$.読めない.文') || ')',
    CASE 中身 ->> '$.読めない.種' WHEN '置き場' THEN '読む範囲を確定する step を実行してから、もう一度実行する' WHEN '束' THEN (中身 ->> '$.読めない.名') || ' を書く step を実行してから、もう一度実行する' ELSE '指摘.json を書き直してから、もう一度実行する' END, 2
    FROM ファイル WHERE 名前 = '材料' AND json_type(中身, '$.読めない') = 'object';
