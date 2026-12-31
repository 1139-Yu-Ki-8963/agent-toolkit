-- 形のファイル(JSON Schema)の不備。確かめる.mjs の checkSchemaShape が流す。材料は {節: [{場所, 中}]}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 節は、形のファイルの中のオブジェクト。順は、たどった順。中の入れ子は空
CREATE VIEW 節(順, 場所, 中) AS
SELECT n.key, n.value ->> '$."場所"', n.value -> '$."中"' FROM ファイル f, json_each(f.中身, '$."節"') n WHERE f.名前 = '材料';
CREATE VIEW 見る(順, 場所, 中, 型が物, 型が字) AS
SELECT 順, iif(場所 = '', '/', 場所), 中,
  EXISTS(SELECT 1 FROM json_each(中) k, json_each(iif(k.type = 'array', k.value, json_array(k.value))) t WHERE k.key = 'type' AND k.type IN ('text', 'array') AND t.type = 'text' AND t.value = 'object')
    OR EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'properties' AND k.type IN ('object', 'array')),
  EXISTS(SELECT 1 FROM json_each(中) k, json_each(iif(k.type = 'array', k.value, json_array(k.value))) t WHERE k.key = 'type' AND k.type IN ('text', 'array') AND t.type = 'text' AND t.value = 'string')
FROM 節;
CREATE VIEW 不備(順, 番, 行) AS
SELECT 順, 1, 場所 || ': 形のファイルの ' || 場所 || ' が閉じていない。直し方: additionalProperties: false を足す' FROM 見る
  WHERE 型が物 AND NOT EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'additionalProperties' AND k.type = 'false')
UNION ALL
SELECT 順, 2, 場所 || ': 形のファイルの ' || 場所 || ' に必須がない。直し方: required に必須の欄の名前を並べる' FROM 見る
  WHERE 型が物 AND EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'properties' AND (k.type IN ('object', 'array', 'true') OR (k.type = 'text' AND k.value <> '') OR (k.type IN ('integer', 'real') AND k.value <> 0)))
    AND NOT EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'required' AND k.type = 'array')
UNION ALL
SELECT 順, 3, 場所 || ': 形のファイルの ' || 場所 || ' が空の文字列を許す。直し方: minLength: 1 か enum か pattern か const を足す' FROM 見る
  WHERE 型が字 AND NOT EXISTS(SELECT 1 FROM json_each(中) k WHERE (k.key = 'minLength' AND k.type IN ('integer', 'real') AND k.value >= 1)
    OR (k.key = 'enum' AND k.type = 'array') OR (k.key = 'pattern' AND k.type = 'text') OR k.key = 'const');
-- 材料が {読めない: Ajv の誤りの文} のときは、runShape の行(文)と終了コードも出す
CREATE VIEW 組めない(文) AS SELECT 中身 ->> '$."読めない"' FROM ファイル WHERE 名前 = '材料' AND 中身 -> '$."読めない"' IS NOT NULL;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(行 ORDER BY 順, 番) FROM 不備
UNION ALL SELECT '文', json_quote('/: 形のファイルを Ajv の厳密な検査で読めない(' || 文 || ')。直し方: 形のファイルの書き方を直す') FROM 組めない
UNION ALL SELECT '終了', '1' FROM 組めない;
