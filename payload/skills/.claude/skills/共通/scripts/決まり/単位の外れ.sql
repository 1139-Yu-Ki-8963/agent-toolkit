-- 目的: classify-values.mjs の値が、px、em、rem のほかの長さの単位を持つ数(0 を除く)を含むかを決める
-- 引数: 値:=<{"数":[[数の字, 単位の字]]} の JSON>。値から色の関数と # の色を除いた残りの、単位を持つ数
-- 出す物: 「外れ」= true か false
-- 単位の並びは classify-values.mjs の OTHER_UNITS と同じ。大文字と小文字は区別しない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('値');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', iif(EXISTS (
  SELECT 1 FROM ファイル f, json_each(f.中身, '$."数"') n
  WHERE f.名前 = '値' AND CAST(n.value ->> 0 AS REAL) <> 0
    AND lower(n.value ->> 1) REGEXP '^(?:pt|pc|mm|cm|in|q|%|[sld]?v(?:h|w|i|b|min|max)|ex|rex|ch|rch|cap|rcap|ic|ric|lh|rlh|cq(?:w|h|i|b|min|max))$'
), 'true', 'false');
