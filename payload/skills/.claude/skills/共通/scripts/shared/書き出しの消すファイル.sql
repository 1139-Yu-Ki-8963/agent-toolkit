-- 書き出す.mjs の「消す」の合否。消せるのは、決まりの「-- 消してよい:」の行が宣言したフォルダの直下の、名前が合う普通のファイルだけ
-- 材料は {宣言: [{値: [{型, 字, NUL}], 固定, フォルダ}], 消す: [{道, 型, 区切りで分けた物, 末尾が区切り, 合う: [{宣言, 親}], 親, 誤り, 有る, ファイル, リンク}]}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '材料';
-- 使える宣言: 置き換える値がどれも区切りを持たない 1 つの名前で、フォルダと、名前の決まった字がある
CREATE VIEW 使う宣言(番) AS
SELECT d.key FROM 材, json_each(j, '$."宣言"') d WHERE d.value ->> '$."固定"' AND d.value ->> '$."フォルダ"'
  AND NOT EXISTS(SELECT 1 FROM json_each(d.value, '$."値"') v
    WHERE v.value ->> '$."型"' <> 'string' OR v.value ->> '$."字"' IN ('', '.', '..') OR instr(v.value ->> '$."字"', '/') > 0 OR instr(v.value ->> '$."字"', '\') > 0 OR v.value ->> '$."NUL"');
CREATE VIEW 見る(番, m) AS SELECT m.key, m.value FROM 材, json_each(j, '$."消す"') m;
CREATE VIEW 合う(番, 親が合う) AS
SELECT x.番, a.value ->> '$."親"' IS NOT NULL AND a.value ->> '$."親"' IS x.m ->> '$."親"' FROM 見る x, json_each(x.m, '$."合う"') a WHERE a.value ->> '$."宣言"' IN (SELECT 番 FROM 使う宣言);
CREATE VIEW 外れ(番, 道, 実の道, 誤り, 訳) AS
SELECT 番, m ->> '$."道"', m ->> '$."実の道"', m ->> '$."誤り"', CASE
  WHEN m ->> '$."型"' <> 'string' OR m ->> '$."道"' = '' OR m ->> '$."末尾が区切り"'
    OR instr('/' || replace(m ->> '$."道"', '\', '/') || '/', '/../') > 0 THEN '道の形が違う'
  WHEN NOT EXISTS(SELECT 1 FROM 合う a WHERE a.番 = x.番) THEN '消してよいフォルダの直下の、決まった名前のファイルでない'
  WHEN m ->> '$."誤り"' IS NOT NULL THEN m ->> '$."誤り"'
  WHEN NOT m ->> '$."有る"' THEN NULL
  WHEN NOT m ->> '$."ファイル"' THEN iif(m ->> '$."リンク"', 'リンク', '普通のファイルでない')
  WHEN NOT EXISTS(SELECT 1 FROM 合う a WHERE a.番 = x.番 AND a.親が合う) THEN 'リンクをたどった先が、消してよいフォルダの外'
END FROM 見る x;
CREATE VIEW 初め(理由) AS
SELECT (m ->> '$."道"') || ' は消さない(決まりに、消してよいフォルダの宣言がない)' FROM 見る WHERE 番 = 0 AND NOT EXISTS(SELECT 1 FROM 使う宣言)
-- ファイルを調べられないとき(訳が誤りの符号)の文は、絶対の道を出す
UNION ALL SELECT * FROM (SELECT iif(訳 IS 誤り, 実の道, 道) || ' は消さない(' || 訳 || ')' FROM 外れ WHERE 訳 IS NOT NULL AND EXISTS(SELECT 1 FROM 使う宣言) ORDER BY 番 LIMIT 1);
CREATE VIEW 出す物(名前, 中身) AS
SELECT '理由', json_quote((SELECT 理由 FROM 初め))
UNION ALL SELECT '使う宣言', (SELECT json_group_array(番) FROM 使う宣言);
