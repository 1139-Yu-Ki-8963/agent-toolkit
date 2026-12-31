-- step 3-2 の直しの案、選んだ指摘、直しの組を読み、形を確かめる。値: 一時(一時フォルダ)、参照(references/)
-- 問題の「理由」は、標準エラーに出す 1 行。出す物の「止め」({終了, 理由, 次})は、止まる理由の 1 つ目。ほかは、読んだ中身
CREATE TABLE 要る入力(名前 TEXT); INSERT INTO 要る入力 VALUES ('一時'), ('参照');
CREATE TABLE 読む物(順, 名, 形, 次, 要る);
INSERT INTO 読む物 VALUES (1, '直しの案', '直しの案', 'step 3-1 から', 1), (2, '選んだ指摘', '選んだ指摘', 'step 3-1 から', 1), (3, '直す前の文', '直す前の文', 'step 3-1 から', 0),
  (4, '選んだ指摘の中身', '選んだ指摘の中身', 'step 3-1 から', 0), (8, '査読/最初の直し', '最初の直し', 'step 3-2 から', 0);
CREATE VIEW 参照(r) AS SELECT 値 || '/' FROM 値 WHERE 名前 = '参照';
CREATE TABLE 読んだ AS SELECT x.*, 読み解く(全文(p)) AS j, CASE WHEN 読み解く(全文(p)) IS NOT NULL THEN 形の外れ(r || 形 || '.schema.json', p) END AS 外 FROM (SELECT 読む物.*, 道(値, 名 || '.json') AS p FROM 読む物, 値 WHERE 名前 = '一時') x, 参照 WHERE 要る OR 在るか(p);
CREATE TABLE 案の組 AS SELECT f.key AS fi, f.value ->> 'path' AS path, f.value ->> 'edits' AS p, 読み解く(全文(f.value ->> 'edits')) AS j,
    CASE WHEN 読み解く(全文(f.value ->> 'edits')) IS NOT NULL THEN 形の外れ(r || '直しの組.schema.json', f.value ->> 'edits') END AS 外
  FROM 読んだ, 参照, json_each(読んだ.j, '$.files') f WHERE 名 = '直しの案' AND json_type(読んだ.j, '$.files') = 'array' AND f.type = 'object' AND json_type(f.value, '$.edits') = 'text' AND NOT 空か(f.value ->> 'edits');
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除く
CREATE VIEW 外れ(順, 頭, l) AS WITH 全(順, 頭, l) AS (SELECT 順, '', value FROM 読んだ, json_each(外, '$.lines') UNION SELECT 7, 'files[' || fi || '].edits: 直しの組の json ' || p || ' の ', value FROM 案の組, json_each(外, '$.lines'))
  SELECT * FROM 全 a WHERE NOT l REGEXP 'must match "(?:then|else)" schema' OR NOT EXISTS (SELECT 1 FROM 全 b WHERE b.順 = a.順 AND b.頭 = a.頭 AND NOT b.l REGEXP 'must match "(?:then|else)" schema');
-- 「/files/0/status: 」を、直す欄を見つけやすい「files[0].status: 」にする
CREATE TABLE 行 AS SELECT DISTINCT iif(順 = 1, 7, 順) AS 順, 頭 || CASE WHEN 順 IN (1, 7) AND l GLOB '/*:*' THEN ifnull(nullif((SELECT group_concat(CASE WHEN k.value REGEXP '^\d+$' AND k.前 IS NOT 'looks' THEN '[' || k.value || ']' ELSE iif(k.key > 0, '.', '') || k.value END, '' ORDER BY k.key)
    FROM (SELECT key, value, lag(value) OVER (ORDER BY key) AS 前 FROM json_each(分ける(substr(l, 2, instr(l, ':') - 2), '/'))) k), ''), '直しの案.json の全体') || substr(l, instr(l, ':')) ELSE l END AS 行 FROM 外れ;
INSERT INTO 行 SELECT 7, k.value || ': 欄「' || k.value || '」がない(直し方: 欄「' || k.value || '」を配列にする(0 件のときは []))' FROM 読んだ, json_each('["skip","no_recommended","skip_rows"]') k WHERE 名 = '直しの案' AND json_type(j) IN ('object', 'array') AND json_type(j, '$.' || k.value) IS NULL;
INSERT INTO 行 SELECT 7, 'files[' || fi || '].edits: 直しの組の json ' || p || iif(在るか(p), ' を JSON として読めない(' || coalesce(JSONの誤り(p) || '。', '') || '直し方: 直しの組の配列を書く)', ' がない(直し方: 直しの組の json を書いたパスを書く)') FROM 案の組 WHERE j IS NULL;
CREATE TABLE 止(順, 終了, 理由, 次);
INSERT INTO 止 SELECT 順, 2, p || iif(在るか(p), ' を JSON として読めない' || coalesce('(' || JSONの誤り(p) || ')', '') || '。', ' がない。'), 次 || '、もう一度返事をする。' FROM 読んだ WHERE j IS NULL;
INSERT INTO 止 SELECT 順, 2, p || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || (SELECT count(*) || ' 件。' || min(l) FROM 外れ WHERE 外れ.順 = 読んだ.順) || ')。', 次 || '、もう一度返事をする。' FROM 読んだ WHERE 順 > 1 AND 外 ->> 'code' = 1;
INSERT INTO 止 SELECT iif(順 = 1, 5, 順), 127, p || ' の形の確かめを実行できない。', '理由の行が示す原因を除いてから、もう一度返事をする。' FROM (SELECT 順, p, 外 FROM 読んだ UNION ALL SELECT 6, p, 外 FROM 案の組) WHERE 外 ->> 'code' = 2;
INSERT INTO 止 SELECT 7, 1, '直しの案.json が確かめに合わない(' || count(*) || ' 件)。', '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。' FROM 行 WHERE 順 = 7 HAVING count(*) > 0;
CREATE VIEW 問題 AS SELECT '直しの案' AS 場所, 行 AS 理由, '行の直し方のとおりに直す' AS 直し方, (SELECT 終了 FROM 止 ORDER BY 順 LIMIT 1) AS 終了 FROM 行 WHERE 順 = (SELECT min(順) FROM 止);
CREATE VIEW 出す物(名前, 中身) AS SELECT 名, j FROM 読んだ
  UNION ALL SELECT '止め', (SELECT json_object('終了', 終了, '理由', 理由, '次', 次) FROM 止 ORDER BY 順 LIMIT 1) WHERE EXISTS (SELECT 1 FROM 止)
  UNION ALL SELECT '組', json_group_array(json_object('path', path, 'file', p, 'edits', json(j)) ORDER BY fi) FROM 案の組;
