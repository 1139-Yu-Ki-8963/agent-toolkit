-- 書き出す.mjs の「道具を消す」の合否。消せるのは、このスキルの中の .tools と .npm-cache だけ。材料は {道具: [{道, 名, 親}], スキル, 区切り}(親とスキルは実体の道。ないときは null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 外れ(番, 道) AS
SELECT t.key, t.value ->> '$."道"' FROM ファイル f, json_each(f.中身, '$."道具"') t
WHERE f.名前 = '材料' AND (t.value ->> '$."名"' NOT IN ('.tools', '.npm-cache')
  OR (t.value ->> '$."親"' IS NOT NULL AND t.value ->> '$."親"' IS NOT f.中身 ->> '$."スキル"'
    AND instr(t.value ->> '$."親"', coalesce(f.中身 ->> '$."スキル"', 'null') || (f.中身 ->> '$."区切り"')) IS NOT 1));
CREATE VIEW 出す物(名前, 中身) AS
SELECT '理由', json_quote(iif(count(*) > 0, '消せるのは、このスキルの中の .tools と .npm-cache だけで、' || group_concat(道, '、' ORDER BY 番) || ' は消さない', NULL)) FROM 外れ;
