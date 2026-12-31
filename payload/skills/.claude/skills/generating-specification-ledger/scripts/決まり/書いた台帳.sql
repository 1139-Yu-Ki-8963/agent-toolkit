-- 仕様管理のフォルダに書いたファイルの合否。仕様台帳.mjs の write-ledger --verify が流す
-- 入力: 事実(spec.db から作り直した dump と 票、票の外れ、件数、設定の誤り(JSON として読めないとき)、開けない。ファイルがそろわないときは空の組)、値の フォルダ(引数が 1 つでないときは渡さない)、スキルのフォルダ
-- 終了コード 127 は、前提ツール(Ajv 一式)を読めない。本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く。形のファイルを読めないときは 1 のまま
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS 場, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/文書の読み方の設定.schema.json' AS 形;
CREATE TABLE 道 AS SELECT column1 AS n, 道(場, column2) AS p FROM a, (VALUES (1, 'spec.db'), (2, 'spec.sql'), (3, '仕様管理票.html'), (4, '文書の読み方の設定.json')) WHERE 場 IS NOT NULL;
CREATE TABLE 設 AS SELECT p, 読み解く(全文(p)) AS v FROM 道 WHERE n = 4 AND 在るか(p) AND (SELECT json_type(j, '$.dump') FROM a) = 'text';
CREATE TABLE 形の答 AS SELECT p, 形の外れ(形, p) AS r FROM a, 設 WHERE v <> 'null';
CREATE TABLE 外れ AS SELECT n AS o, 0 AS i, p || ' がない' AS 文 FROM 道 WHERE n < 4 AND NOT 在るか(p)
  UNION ALL SELECT 4, 0, p || ' を開けない(' || (j ->> '$."開けない"') || ')' FROM a, 道 WHERE n = 1 AND j ->> '$."開けない"' IS NOT NULL
  UNION ALL SELECT 5, 0, p || ' が、' || (SELECT p FROM 道 WHERE n = 1) || ' の .dump の文字と違う' FROM a, 道 WHERE n = 2 AND 全文(p) <> j ->> '$.dump'
  UNION ALL SELECT 6, e.key, p || ': ' || e.value FROM a, 道, json_each(j, '$."票の外れ"') e WHERE n = 3
  -- 同じ spec.db なら同じ HTML になる。作り直した HTML と比べる
  UNION ALL SELECT 7, 0, p || ' が、' || (SELECT p FROM 道 WHERE n = 1) || ' から作り直した中身と違う' FROM a, 道 WHERE n = 3 AND 全文(p) <> j ->> '$."票"'
  -- 文書の読み方の設定.json は、依頼の文か前の回の設定があるときだけ書くので、あるときだけ形を確かめる
  UNION ALL SELECT 8, 0, p || ' を JSON として読めない(' || (j ->> '$."設定の誤り"') || ')' FROM a, 設 WHERE v IS NULL
  UNION ALL SELECT 8, e.key, p || e.value FROM 形の答, json_each(r, '$.lines') e WHERE r ->> '$.code' = 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" write-ledger --verify "<仕様管理のフォルダ>" の形で、もう一度実行する', 2 FROM a WHERE 場 IS NULL
  -- 形のファイルか Ajv を読めないときは、書いたファイルの外れにしない
  UNION ALL SELECT '形', '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')', iif(instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 'スキルを入れ直してから、もう一度実行する'), iif(instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 127, 1) FROM 形の答 WHERE r ->> '$.code' = 2
  UNION ALL SELECT 場, '書いたファイルが決まりに合わない(' || (SELECT group_concat(文, '、' ORDER BY o, i) FROM 外れ) || ')', '外れた箇所の前の step を、もう一度実行する', 1 FROM a WHERE EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('要確認の件数', j -> '$."要確認"', '仕様の件数', j -> '$."仕様"')) FROM a;
