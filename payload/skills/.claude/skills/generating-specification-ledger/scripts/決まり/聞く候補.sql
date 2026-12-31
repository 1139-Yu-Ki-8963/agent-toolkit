-- 目的: 待ちの行と、承認したあとに中身が変わった承認のうち、人に聞く候補を決める(仕様台帳.mjs の collectCandidates が使う)
-- 入力: 材料(中身は {対象外: 読んだファイルがない工程の列, 待ち: [{後回し: 今は決めないと答えた行か, 元: その行が聞き直しの答えのときの元の字か null, 種類, 列: [列, 上流の工程]}], 聞き直し: [{元: 元の字, 列: 関わる工程の列}]})
-- 出す物: 待ち(候補にする行の場所の配列)と、聞き直し(同じ)
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元の材 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 対象外 AS SELECT e.value AS c FROM 元の材, json_each(d, '$."対象外"') e;
-- 今は決めないと答えた聞き直しの元
CREATE TABLE 後回し AS SELECT e.value ->> '$."元"' AS 字 FROM 元の材, json_each(d, '$."待ち"') e WHERE e.value ->> '$."後回し"' AND e.value ->> '$."元"' <> '';
CREATE INDEX 後回しの字 ON 後回し(字);
-- 「同じ仕様か」は工程の抜けではないので、対象外の列でも聞く
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '待ち', (SELECT json_group_array(k ORDER BY k) FROM (SELECT e.key AS k FROM 元の材, json_each(d, '$."待ち"') e WHERE NOT e.value ->> '$."後回し"'
    AND (e.value ->> '$."種類"' IS '同じ仕様か' OR NOT EXISTS (SELECT 1 FROM json_each(e.value, '$."列"') c WHERE c.type = 'text' AND c.value IN (SELECT c FROM 対象外)))))
  UNION ALL SELECT '聞き直し', (SELECT json_group_array(k ORDER BY k) FROM (SELECT e.key AS k FROM 元の材, json_each(d, '$."聞き直し"') e
    WHERE NOT EXISTS (SELECT 1 FROM 後回し WHERE 字 = e.value ->> '$."元"')
      AND NOT EXISTS (SELECT 1 FROM json_each(e.value, '$."列"') c WHERE c.type = 'text' AND c.value IN (SELECT c FROM 対象外))));
