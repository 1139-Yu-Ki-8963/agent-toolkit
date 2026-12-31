-- run.mjs の合否と止まる文を決める。問題 の 理由 が出す文、直し方 は、止まるときに次にすること
-- 入力: 段(値)、事実(中身)
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('段'), ('事実'));
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段') AS 段, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS d;
CREATE TABLE 形 AS SELECT e.key AS n, e.value ->> '$.text' AS 文, e.value ->> '$.rule' AS 決, e.value ->> '$.kind' AS 種, e.value -> '$.choices' AS 選 FROM 引, json_each(引.d, '$.errors') e;
CREATE TABLE 直し AS SELECT e.key AS i, d -> ('$.fixes[' || e.key || ']') AS f FROM 引, json_each(引.d, '$.fixes') e WHERE 段 = '直しの形';
CREATE TABLE 当 AS SELECT 直し.i, f, json_type(f, '$."直し"') AS 型, f ->> '$."直し"' AS 種, f -> '$."直し"' AS 種の字,
  (SELECT k.key FROM 引, json_each(引.d, '$.kinds') k WHERE k.value = f ->> '$."直し"' AND json_type(f, '$."直し"') = 'text') AS 番
  FROM 直し WHERE EXISTS (SELECT 1 FROM 形 WHERE instr(文, '/' || 直し.i || ':') = 1 OR instr(文, '/' || 直し.i || '/') = 1);
CREATE TABLE 欄の外れ AS SELECT 当.i, 形.n, 当.f, 当.種, 形.選, substr(文, length('/' || i || '/') + 1) AS 字 FROM 当 JOIN 形 ON (instr(文, '/' || i || ':') = 1 OR instr(文, '/' || i || '/') = 1)
  WHERE 番 IS NOT NULL AND instr(決, '#/items/oneOf/' || 番 || '/') = 1 AND instr(決, '/anyOf/0/') = 0 AND 形.種 IS NOT 'anyOf';
CREATE TABLE 欄 AS SELECT *, CASE WHEN instr(字, ': ') > 0 THEN substr(字, 1, instr(字, ': ') - 1) ELSE 字 END AS 鍵 FROM 欄の外れ;
CREATE TABLE 値の字 AS SELECT i, n, CASE e.type WHEN 'text' THEN e.value WHEN 'integer' THEN CAST(e.value AS TEXT) WHEN 'real' THEN CAST(e.value AS TEXT) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' WHEN 'object' THEN '[object Object]'
  WHEN 'array' THEN (SELECT ifnull(group_concat(ifnull(a.value, ''), ',' ORDER BY a.key), '') FROM json_each(e.value) a) END AS 値 FROM 欄, json_each(欄.f) e WHERE e.key = 欄.鍵;

CREATE TABLE 外れ(順 INTEGER, 次順 INTEGER, 文 TEXT, 次 TEXT);
INSERT INTO 外れ SELECT 0, 0, '定義のファイル名に、画面の名前「' || (d ->> '$.screen') || '」は使えない。直し方: 別のファイル名で、もう一度依頼する', '' FROM 引 WHERE 段 = '定義の前' AND d ->> '$.name' = d ->> '$.screen';
INSERT INTO 外れ SELECT 1, 0, '定義がすでにあるので、書き換えない: ' || (d ->> '$.defPath') || '。直し方: 別のパスで依頼するか、「直す」で依頼する', '' FROM 引 WHERE 段 = '定義の前' AND d ->> '$.name' <> d ->> '$.screen' AND d ->> '$.action' = '新しく作る' AND d ->> '$.exists';
INSERT INTO 外れ SELECT 0, 0, '直しがないか、JSON の配列でない', '「直し:」の後ろに JSON の配列を貼って、もう一度依頼する' FROM 引 WHERE 段 = '直しの字' AND json_type(d) IS NOT 'array';
INSERT INTO 外れ SELECT 0, 0, '直しが、1 件以上の JSON の配列でない。直し方: 確認の画面で「直し」を 1 件以上作って貼る', '' FROM 引 WHERE 段 = '直しの形' AND json_array_length(d, '$.fixes') = 0 AND EXISTS (SELECT 1 FROM 形);
INSERT INTO 外れ SELECT i, 0, '直しの ' || (i + 1) || ' 件目: 知らない直し「' || CASE WHEN 型 IS NULL THEN 'undefined' WHEN 型 = 'text' THEN 種 ELSE 種の字 END || '」。直し方: 次の直しから選ぶ: ' || (SELECT group_concat(k.value, '、' ORDER BY k.key) FROM 引, json_each(引.d, '$.kinds') k), '' FROM 当 WHERE 番 IS NULL;
INSERT INTO 外れ SELECT i, n, '直しの ' || (i + 1) || ' 件目の「' || 種 || '」: ' || CASE WHEN 選 IS NULL THEN 字
  ELSE 鍵 || '「' || ifnull((SELECT 値 FROM 値の字 v WHERE v.i = 欄.i AND v.n = 欄.n), 'undefined') || '」は選べない。直し方: 次の値から選ぶ: ' || (SELECT group_concat(c.value, '、' ORDER BY c.key) FROM json_each(欄.選) c) END, '' FROM 欄;
-- 定義の形の外れのうち、言う物。型: 直しを当てる前に止める型の外れ。欄: 定義の確かめが外れを出したときは、形にない欄だけ
INSERT INTO 外れ SELECT n, 0, 文, '' FROM 形, 引 WHERE (段 = '型の外れ' AND d ->> '$.isObject' AND 種 = 'type') OR (段 = '欄の外れ' AND (d ->> '$.checked' = 0 OR 種 = 'additionalProperties'));
INSERT INTO 外れ SELECT 0, 0, '中身の違う確認の画面がすでにあるので、書き換えない: ' || (d ->> '$.screen') || '。直し方: この画面を移すか、別のフォルダのパスで、もう一度依頼する', '' FROM 引 WHERE 段 = '画面' AND d ->> '$.differs';
-- 言葉の一覧が古いかの知らせ。読めないときは、比べていないことだけを言う
INSERT INTO 外れ SELECT -1, 0, '確かめていない: 隣のシナリオのスキルの値を読めないので、言葉の一覧と比べていない(' || (p.value ->> '$."理由"') || ')', '' FROM 引, json_each(引.d, '$."問題"') p WHERE 段 = '古さ' AND p.value ->> '$."終了"' = 2 ORDER BY p.key LIMIT 1;
INSERT INTO 外れ SELECT k.key, 0, k.value, '' FROM 引, json_each(引.d, '$."知らせ"') k WHERE 段 = '古さ' AND NOT EXISTS (SELECT 1 FROM 外れ);
INSERT INTO 外れ SELECT 0, 0, '引数', '' FROM 引 WHERE 段 = '引数' AND (NOT EXISTS (SELECT 1 FROM json_each(d, '$.actions') a WHERE a.value = d ->> '$.args[0]')
  OR ifnull(d ->> '$.args[1]', '') = ''
  OR CASE WHEN d ->> '$.args[0]' = '直す' THEN d ->> '$.args[2]' IS NOT '--fixes' OR ifnull(d ->> '$.args[3]', '') = '' OR json_array_length(d, '$.args') > 4 ELSE json_array_length(d, '$.args') > 2 END);

-- スキルが持つ assets の JSON が形に合わないとき。文は {name, 文: [外れの文の hex]} で受けて、理由は hex で返す
INSERT INTO 外れ SELECT 0, 0, hex('assets/' || (d ->> '$.name') || '.json が形に合わない(') || (SELECT group_concat(t.value, hex(' / ') ORDER BY t.key) FROM json_each(引.d, '$."文"') t) || hex(')'), 'スキルを入れ直して、もう一度依頼する' FROM 引 WHERE 段 = '資料の形' AND json_array_length(d, '$."文"') > 0;
-- 定義を読んで JSON にできないとき。誤りは、読むときの誤りの文の hex。理由は hex で返す
INSERT INTO 外れ SELECT 0, 0, hex('定義を JSON として読めない: ') || (d ->> '$."誤り"'), '別のパスで「新しく作る」を依頼する' FROM 引 WHERE 段 = '定義の字';
-- 定義を読めないときは、終了コード 2 で止める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, 次, iif((SELECT 段 FROM 引) = '定義の字', 2, 1) FROM 外れ ORDER BY 順, 次順;
