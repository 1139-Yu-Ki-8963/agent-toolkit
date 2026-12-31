-- 仕様管理のフォルダに書いた 4 つのファイルと、指摘の引用の合否。仕様台帳の検査.mjs の write-results --verify が流す
-- 入力: 引数({pos, named}。形が違うときは null)、指摘(spec.db から決め直した抜けとずれの一覧)、事実(票の外れ、要確認、仕様、記録(今の回の検査の結果)、sarif の誤り(JSON として読めないとき)、開けない、つながりの一覧と一覧の外れ)、値の dump、票、sarif(spec.db から作り直した字。ファイルがそろわないときは渡さない)、スキルのフォルダ
-- 終了コード 127 は、前提ツール(Ajv 一式)を読めない。本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く。形のファイルを読めないときは 1 のまま
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT q, j, 形, ifnull(json_array_length(q, '$.pos') = 1 AND q ->> '$.named."--docs"' <> '' AND q ->> '$.named."--code"' <> '' AND q ->> '$.named."--tests"' <> '', 0) AS 良, EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'dump') AS 済
  FROM (SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '引数') AS q, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/検査の指摘.schema.json' AS 形);
CREATE TABLE 道 AS SELECT column1 AS n, 道(q ->> '$.pos[0]', column2) AS p, 道(q ->> '$.pos[0]', 'spec.db') AS 台帳, column3 AS 元 FROM a, (VALUES (1, 'spec.db', NULL), (2, 'spec.sql', 'dump'), (3, '仕様管理票.html', '票'), (4, '検査の指摘.sarif.json', 'sarif')) WHERE 良;
CREATE TABLE 形の答 AS SELECT p, 読み解く(全文(p)) AS v, 形の外れ(形, p) AS r FROM a, 道 WHERE n = 4 AND 済 AND j ->> '$."sarif の誤り"' IS NULL;
-- 引用は、SARIF が形に合うときだけ確かめる。引用を 1 件も確かめないまま合格しないように、つながりの一覧が外れたら止まる
CREATE TABLE 一覧 AS SELECT v, l ->> '配列' AS 配列, l ->> 'ファイルの欄' AS f欄, l ->> '行の欄' AS n欄, l ->> '引用の欄' AS q欄, CASE WHEN 外 <> '[]' THEN (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(外)) WHEN 数 <> 1 OR l ->> '種類' <> '引用' THEN '/つながり: 種類が「引用」の 1 件でない' END AS 外れ
  FROM (SELECT v, j -> '$."一覧"."つながり"[0]' AS l, json_array_length(j, '$."一覧"."つながり"') AS 数, j -> '$."一覧の外れ"' AS 外 FROM a, 形の答 WHERE r ->> '$.code' = 0);
CREATE TABLE 結果 AS SELECT e.key AS k, e.value ->> '$.properties."番号"' AS 番, e.value ->> 'baselineState' IS 'absent' AS 前, e.value ->> '$.properties."引用の番号"' AS 元, 指す(e.value, f欄) AS f, 指す(e.value, n欄) ->> '$' AS n, 指す(e.value, q欄) ->> '$' AS q
  FROM (SELECT *, 指す(v, 配列) AS 件 FROM 一覧 WHERE 外れ IS NULL), json_each(iif(json_type(件) = 'array', 件, '[]')) e;
CREATE INDEX 結果の番 ON 結果(番, k);
-- 欄「引用の番号」を持つ結果の引用は、その番号の結果が持つ文にする
CREATE TABLE 引用 AS SELECT k, 番, 前, 元, iif(json_type(f) = 'text', f ->> '$', '') AS f, n, iif(元 IS NULL, q, (SELECT q FROM 結果 x WHERE x.番 = 結果.元 ORDER BY k DESC LIMIT 1)) AS q FROM 結果;
CREATE INDEX 引用の番 ON 引用(番, 前, k);
-- ファイルのパスは「指定されたフォルダの名前/中の相対パス」の形なので、先頭の名前が合うフォルダの親を、パスの起点にする
CREATE TABLE 起点 AS SELECT e.key AS o, 名前(e.value) || '/' AS 頭, 親(解く(e.value)) AS 親 FROM a, json_each(json_array(q ->> '$.named."--docs"', q ->> '$.named."--code"', q ->> '$.named."--tests"')) e WHERE 良;
-- 今の文書にない仕様、「同じ仕様か」の問い合わせ中の仕様、場所か引用を持たない指摘と、前の回だけの結果(absent)は、突き合わせる行がないので除く
CREATE TABLE 突 AS SELECT k, 番, f, n, q, iif(f <> '' AND n <> 0 AND そろえ(q) <> '', 1, 0) AS 有, (SELECT 道(親, f) FROM 起点 WHERE substr(f, 1, length(頭)) = 頭 AND 在るか(道(親, f)) ORDER BY o LIMIT 1) AS p
  FROM (SELECT x.key AS k, x.value ->> '番号' AS 番, y.f, y.n, y.q FROM 一覧, ファイル i, json_each(i.中身) x LEFT JOIN 引用 y ON y.k = (SELECT max(k) FROM 引用 z WHERE z.番 = x.value ->> '番号' AND z.前 = 0)
    WHERE 外れ IS NULL AND i.名前 = '指摘' AND NOT ifnull(x.value ->> '不在', 0) AND ifnull(x.value ->> 'file', '') <> '' AND ifnull(x.value ->> 'line', 0) <> 0 AND そろえ(x.value ->> 'quote') <> '');
-- 表の行はセルごとに、続きの行がある箇条書きは先頭の行の文と比べる
CREATE TABLE 片 AS SELECT k, 番, f, n, p, 行, row_number() OVER (PARTITION BY k ORDER BY c.key) - 1 AS i, c.value AS q
  FROM (SELECT *, 全部の語('^\s*(?:[-*+]|\d+[.)])\s+(.*)$', 行) ->> '$[0]' AS 本 FROM (SELECT *, ifnull(行の文(p, n), '') AS 行 FROM 突 WHERE 有 AND p IS NOT NULL)),
  json_each(CASE WHEN substr(刈る(行), 1, 1) = '|' THEN 分ける(q, ' \| ') WHEN instr(そろえ(行), そろえ(q)) = 0 AND そろえ(本) <> '' AND instr(そろえ(q), そろえ(本)) = 1 THEN json_array(本) ELSE json_array(q) END) c WHERE そろえ(c.value) <> '';
CREATE TABLE 件数 AS SELECT p, (SELECT count(*) FROM json_each(v, '$.runs[0].results') WHERE type <> 'object' OR value ->> 'baselineState' IS NOT 'absent') AS 数, (SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '指摘') AS 全, json_type(j, '$."記録"') = 'object' AS 記, j ->> '$."記録"."抜け"' AS 抜, j ->> '$."記録"."ずれ"' AS ず
  FROM a, 形の答 WHERE v ->> '$.version' = '2.1.0' AND json_type(v, '$.runs[0].results') = 'array';
CREATE TABLE 外れ AS SELECT n AS o, 0 AS i, 0 AS i2, p || ' がない' AS 文 FROM 道 WHERE NOT 在るか(p)
  UNION ALL SELECT 5, 0, 0, p || ' を開けない(' || (j ->> '$."開けない"') || ')' FROM a, 道 WHERE n = 1 AND j ->> '$."開けない"' IS NOT NULL
  UNION ALL SELECT 7, 0, 0, p || ' の今の回に、検査の結果がない' FROM a, 道 WHERE n = 1 AND 済 AND json_type(j, '$."記録"') = 'null'
  UNION ALL SELECT 8, e.key, 0, p || ': ' || e.value FROM a, 道, json_each(j, '$."票の外れ"') e WHERE n = 3
  -- 同じ spec.db なら同じ字になる。作り直した字と比べる
  UNION ALL SELECT CASE n WHEN 2 THEN 6 WHEN 3 THEN 9 ELSE 16 END, 0, 0, p || ' が、' || 台帳 || iif(n = 2, ' の .dump の文字と違う', ' から作り直した中身と違う') FROM a, 道 JOIN 値 ON 名前 = 元 WHERE 全文(p) <> 値 AND (n < 4 OR j ->> '$."sarif の誤り"' IS NULL)
  UNION ALL SELECT 10, 0, 0, p || ' を JSON として読めない(' || (j ->> '$."sarif の誤り"') || ')' FROM a, 道 WHERE n = 4 AND j ->> '$."sarif の誤り"' IS NOT NULL
  UNION ALL SELECT 11, e.key, 0, p || e.value FROM 形の答, json_each(r, '$.lines') e WHERE r ->> '$.code' = 1
  UNION ALL SELECT 12, k, 0, '指摘 ' || 番 || ' の欄「引用の番号」が指す ' || 元 || ' が、引用の文を持たない' FROM 引用 WHERE 元 IS NOT NULL AND ifnull(q, '') = ''
  UNION ALL SELECT 13, k, 0, '指摘 ' || 番 || iif(有, ' のファイル ' || f || ' が、指定されたフォルダにない', ' のファイル、行、引用のどれかが、検査の指摘.sarif.json の、つながりの一覧の場所にない') FROM 突 WHERE NOT 有 OR p IS NULL
  UNION ALL SELECT 13, k, i, '指摘 ' || 番 || ' の引用(/runs/0/results/' || i || '/' || 欄の道(iif(多, n欄, q欄)) || ': ' || f || iif(多, ' は ' || 字(行の数(p)) || ' 行で、' || 字(n) || ' 行がない。直し方: 行の番号を直す)', ' の ' || 字(n) || ' 行に引用がない。直し方: 行の番号か引用を直す)')
    FROM (SELECT *, n > 行の数(p) AS 多 FROM 片), 一覧 WHERE 多 OR instr(そろえ(行), そろえ(q)) = 0
  UNION ALL SELECT 14, 0, 0, p || ' が SARIF 2.1.0 の形(version と runs[0].results)でない' FROM 形の答 WHERE v ->> '$.version' IS NOT '2.1.0' OR json_type(v, '$.runs[0].results') IS NOT 'array'
  UNION ALL SELECT 15, c.column1, 0, p || ' の results の件数 ' || 数 || iif(c.column1, ' が、spec.db から決め直した抜けとずれの合計 ' || 全 || ' 件と違う', ' が、検査の結果の抜け ' || ifnull(抜, 'undefined') || ' 件とずれ ' || ifnull(ず, 'undefined') || ' 件の合計と違う(absent の結果を除いて数えた)')
    FROM 件数, (VALUES (0), (1)) c WHERE iif(c.column1, 数 <> 全, 記 AND 数 IS NOT 抜 + ず);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の 3 つのフォルダでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" write-results --verify "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダのパス>" --code "<コードのフォルダのパス>" --tests "<テストのフォルダのパス>" の形で、もう一度実行する', 2 FROM a WHERE NOT 良
  -- 形のファイルか Ajv を読めないときは、書いたファイルの外れにしない
  UNION ALL SELECT '形', '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')', iif(instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 'スキルを入れ直してから、もう一度実行する'), iif(instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 127, 1) FROM 形の答 WHERE r ->> '$.code' = 2
  UNION ALL SELECT 'つながりの一覧', 'references/検査の指摘.つながり.json の形の確かめに外れた(' || 外れ || ')', iif(instr(外れ, '(Ajv を入れていない)') + instr(外れ, ' から Ajv 一式を読めない(') > 0, 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 'スキルを入れ直してから、もう一度実行する'), iif(instr(外れ, '(Ajv を入れていない)') + instr(外れ, ' から Ajv 一式を読めない(') > 0, 127, 1) FROM 一覧 WHERE 外れ IS NOT NULL
  UNION ALL SELECT '書いたファイル', '書いたファイルが決めた形に合わない(' || (SELECT group_concat(文, '、' ORDER BY o, i, i2) FROM 外れ) || ')', '外れた箇所が指すファイルを確かめ、疎通、抜け、ずれを決める step から、もう一度実行する', 1 WHERE EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('要確認の件数', j -> '$."要確認"', '仕様の件数', j -> '$."仕様"')) FROM a;
