-- 目的: build-design-md.mjs の build が、決定の記録の項目どうしの食い違いを決める。型を崩した記録でも build を直に呼んだときの合否と文が変わらないように、記録の字ではなく、decision-record.mjs の buildProblems が型をそろえた材料(ファイル「材料」)を読む。同じ値かは「鍵」の字で比べる。字は、NUL と片方だけのサロゲートを私用領域の字に替えた物を受け取る
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 出典 AS SELECT value ->> '鍵' AS 鍵, value ->> '状態' AS 状態 FROM 材, json_each(j, '$.出典');
CREATE TABLE 規則 AS SELECT key AS i, value ->> 'id' AS 塊, value ->> '見出し' AS 見出し, value ->> '見出しの字' AS 見出しの字, value ->> '頭' AS 頭,
    value ->> '出典鍵' AS 出典鍵, value ->> '出典' AS 出典, value -> '採らなかった' AS 外した, value -> '最大' AS 最大, value -> '既にある' AS 既, value ->> '由来' AS 由来, value ->> '由来の字' AS 由来の字 FROM 材, json_each(j, '$.規則');
CREATE TABLE 決定 AS SELECT key AS i, value ->> '鍵' AS 鍵, value ->> '字' AS 字 FROM 材, json_each(j, '$.決定');
CREATE TABLE 使いみち AS SELECT key AS i, value ->> '鍵' AS 鍵, value ->> '字' AS 字 FROM 材, json_each(j, '$.使いみち');
CREATE VIEW 食い違い(段, a, b, c, l) AS
  SELECT 0, 0, 0, 0, 'JSON として読めない(' || (j ->> '$."読み"."誤り"') || ')' FROM 材 WHERE j ->> '$."読み"."誤り"' IS NOT NULL
  UNION ALL SELECT 0, 0, 0, 0, '決定の記録が、JSON の組(オブジェクト)でない' FROM 材 WHERE j ->> '$."読み"."誤り"' IS NULL AND NOT j ->> '$."読み"."組"'
  UNION ALL SELECT 1, i, 0, 0, '規則 ' || 塊 || ' の見出し「' || 見出し || '」が、頭の語と番号から作る見出しと違う' FROM 規則 WHERE 見出しの字 IS NOT 塊
  -- 番号は、識別を持つ項目(「識別がある」が真)だけを確かめる。「番号を比べる」は、通し番号を持つ項目だけが真
  UNION ALL SELECT 2, key, 0, 0, (value ->> '所') || CASE WHEN value ->> '識別' IS NOT value ->> '正しい識別' THEN 'の識別が、中身から作った識別 ' || (value ->> '正しい識別') ELSE 'の番号が、並びの順の番号 ' || (value ->> '正しい番号') END || ' と違う'
    FROM 材, json_each(j, '$.番号') WHERE value ->> '識別がある' AND (value ->> '識別' IS NOT value ->> '正しい識別' OR (value ->> '番号を比べる' AND value ->> '番号' IS NOT value ->> '正しい番号'))
  UNION ALL SELECT 3, 0, 0, 0, '状態が「決定の記録」の出典が、ちょうど 1 件でない' WHERE (SELECT count(*) FROM 出典 WHERE 状態 = '決定の記録') <> 1
  UNION ALL SELECT 4, 0, 0, 0, '出典の番号が重なっている' WHERE (SELECT count(*) <> count(DISTINCT 鍵) FROM 出典)
  UNION ALL SELECT 5, i, 0, 0, '規則の見出し ' || 塊 || ' が重なっている' FROM 規則 r WHERE EXISTS (SELECT 1 FROM 規則 q WHERE q.塊 = r.塊 AND q.i < r.i)
  UNION ALL SELECT 5, i, 1, 0, '規則 ' || 塊 || ' の出典 ' || 出典 || ' が、項目「出典」にない' FROM 規則 WHERE 出典鍵 NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 5, i, 2, x.key, '規則 ' || 塊 || ' の採らなかった決まりの出典 ' || (x.value ->> '出典') || ' が、項目「出典」にない' FROM 規則, json_each(外した) x WHERE x.value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  -- 最大と番号は、数どうしか字どうしの組。比べられない値は null で、外れにしない
  UNION ALL SELECT 5, i, 3, 0, '規則 ' || 塊 || ' の番号が、項目「規則の番号の最大」の ' || 頭 || ' の最大 ' || (最大 ->> '$."字"') || ' より大きい' FROM 規則 WHERE 最大 ->> '$."左"' < 最大 ->> '$."右"'
  UNION ALL SELECT 5, i, 4, 0, '規則 ' || 塊 || ' の番号が、既にある DESIGN.md の最大 ' || (既 ->> '$."字"') || ' 以下なのに、由来が「既にある規則」でない' FROM 規則 WHERE 既 ->> '$."左"' >= 既 ->> '$."右"' AND NOT 由来の字 REGEXP '^(?:既にある規則|部品の決定|画面の見た目の決定)'
  UNION ALL SELECT 6, key, 0, 0, 'ルールの文書のトークン ' || (value ->> '名') || ' の出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$.トークン') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 7, key, 0, 0, 'Overview の文の出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$.Overview') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 8, key, 0, 0, '入れなかった決まりの出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$."入れなかった"') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 9, key, 0, 0, '雛形の出典 ' || (value ->> '出典') || ' が、項目「出典」にない' FROM 材, json_each(j, '$.雛形') WHERE value ->> '出典鍵' NOT IN (SELECT 鍵 FROM 出典)
  UNION ALL SELECT 10, i, 0, 0, '決定の番号 ' || 字 || ' が重なっている' FROM (SELECT *, row_number() OVER (PARTITION BY 鍵 ORDER BY i) AS 何 FROM 決定) WHERE 何 = 2
  UNION ALL SELECT 11, key, 0, 0, '部品の決定 ' || (value ->> '決定') || ' の作りの名前「' || (value ->> '名') || '」が、タグと種類の属性とクラスから作る名前「' || (value ->> '正しい名') || '」と違う' FROM 材, json_each(j, '$.作り') WHERE value ->> '名の字' IS NOT value ->> '正しい名'
  -- 使う作りがある部品の決定と、画面に出た見た目の決定は、対応する規則を 1 件ずつ持つ
  UNION ALL SELECT 12, i, 0, 0, '部品の決定 ' || 字 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (
      SELECT key AS i, value ->> '字' AS 字, (SELECT count(*) FROM 規則 WHERE 頭 = 'Components' AND 由来 = '部品の決定 ' || (d.value ->> '字')) AS n FROM 材, json_each(j, '$."部品"') d
        WHERE EXISTS (SELECT 1 FROM json_each(d.value, '$."作り"') b WHERE b.value ->> '区分' IS NOT '使わない' AND NOT b.value ->> '移った')) WHERE n <> 1
  UNION ALL SELECT 13, i, 0, 0, '画面に出た見た目の決定の使いみち「' || 字 || '」が重なっている' FROM (SELECT *, row_number() OVER (PARTITION BY 鍵 ORDER BY i) AS 何 FROM 使いみち) WHERE 何 = 2
  UNION ALL SELECT 14, i, 0, 0, '画面に出た見た目の決定 ' || 字 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (
      SELECT key AS i, value AS 字, (SELECT count(*) FROM 規則 WHERE 頭 = 'Components' AND 由来 = '画面の見た目の決定 ' || d.value) AS n FROM 材, json_each(j, '$."見た目"') d) WHERE n <> 1
  -- ルールの文書の文は、どれか 1 か所にだけある。行がない文と、由来が部品の決定か画面の見た目の決定の規則の文は、比べない
  UNION ALL SELECT 15, i, 0, 0, '文「' || 文 || '」(' || 場 || ':' || 行 || ')が、' || 先 || 'と' || 所 || 'の 2 か所にある(1 か所にする)' FROM (
      SELECT key AS i, value ->> '文' AS 文, value ->> '場' AS 場, value ->> '行' AS 行, value ->> '所' AS 所, row_number() OVER w AS 何, first_value(value ->> '所') OVER w AS 先
      FROM 材, json_each(j, '$."文"') WHERE value ->> '行' IS NOT NULL AND NOT ifnull(value ->> '由来', '') REGEXP '^(?:部品の決定|画面の見た目の決定)' WINDOW w AS (PARTITION BY value ->> '鍵' ORDER BY key)) WHERE 何 > 1;
-- 字にできない値は、比べる文と、使う作りがある部品の決定の番号のときだけ、呼ぶ側が誤りにする
CREATE VIEW 出す物(名前, 中身) AS SELECT '食い違い', (SELECT json_group_array(l ORDER BY 段, a, b, c) FROM 食い違い)
  UNION ALL SELECT '読めない', (SELECT json_group_array(l) FROM 食い違い WHERE 段 = 0)
  UNION ALL SELECT '字にできない', json_quote((SELECT m FROM (
      SELECT value ->> '字にできない' AS m FROM 材, json_each(j, '$."文"') WHERE value ->> '行' IS NULL AND value ->> '字にできない' IS NOT NULL AND NOT ifnull(value ->> '由来', '') REGEXP '^(?:部品の決定|画面の見た目の決定)'
      UNION ALL SELECT d.value ->> '$."字"."字にできない"' FROM 材, json_each(j, '$."部品"') d WHERE json_type(d.value, '$."字"') = 'object'
        AND EXISTS (SELECT 1 FROM json_each(d.value, '$."作り"') b WHERE b.value ->> '区分' IS NOT '使わない' AND NOT b.value ->> '移った')) LIMIT 1));
