-- 人の答えを反映する前に読む 承認の候補の一覧.json と 組の一覧.json の合否。仕様台帳.mjs の apply-answers が流す
-- 入力: 値の 種(「候補」か「組」)、道(読むファイル)、一時(一時フォルダ)、誤り(JSON として読めないときの理由。読めたときはない)、中身(読めたときの JSON)
-- 出すもの: 番号の外れ(組の一覧の候補の番号のうち、承認の候補の一覧にないものの文の配列。shared/つながり.sql が決める)
-- 終了コード 127 は、前提ツール(Ajv 一式)を読めない。本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く。形のファイルを読めないときは 1 のまま
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '種' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '一時');
CREATE TABLE a AS SELECT *, CASE WHEN v IS NOT NULL THEN 形の外れ(道(スキルのフォルダ(), 'references/' || CASE WHEN 組 THEN '組の一覧' ELSE '承認の候補の一覧' END || '.schema.json'), NULL, v) END AS r
  FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '種') = '組' AS 組, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '誤り') AS 誤, (SELECT 中身 FROM ファイル WHERE 名前 = '中身') AS v);
-- 組ごとの番号の配列を、1 件 1 番号の形に並べ直してから、つながりの決まりに渡す
CREATE TABLE 番 AS SELECT (SELECT json_group_array(json_object('候補の番号', n.value) ORDER BY g.key, n.key) FROM json_each(v, '$."組の一覧"') g, json_each(CASE WHEN g.type = 'object' AND json_type(g.value, '$."候補の番号"') = 'array' THEN g.value -> '$."候補の番号"' ELSE '[]' END) n) AS 件
  FROM a WHERE 組 AND json_type(v) = 'object' AND json_type(v, '$."組の一覧"') = 'array';
CREATE TABLE 外 AS SELECT p.key AS i, (p.value ->> '$."場所"') || ': ' || (p.value ->> '$."理由"') || '。直し方: ' || (p.value ->> '$."直し方"') AS 文
  FROM 番, json_each(決まりの結果(道(スキルのフォルダ(), 'scripts/shared/つながり.sql'), json_object('一覧', json_object('中身', json(全文(道(スキルのフォルダ(), 'references/組の一覧.つながり.json')))), '中身', json_object('中身', json_object('番号の一覧', json(件)))), (SELECT 値 FROM 値 WHERE 名前 = '一時')), '$."問題"') p;
CREATE TABLE 形 AS SELECT r ->> '$.code' AS c, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) AS 空白で, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')) AS 点で FROM a WHERE r IS NOT NULL;
-- 読めない、形を確かめられない、形に合わない、番号がない、の順に、初めに当たる 1 つを理由にする
CREATE TABLE 訳 AS SELECT o, 文 FROM (SELECT 0 AS o, 誤 AS 文 FROM a WHERE 誤 IS NOT NULL
  UNION ALL SELECT 1, '形の確かめを行えない(' || 空白で || ')' FROM 形 WHERE c = 2
  UNION ALL SELECT 2, CASE WHEN 組 THEN '形に合わない: ' ELSE '' END || 点で FROM 形, a WHERE c = 1
  UNION ALL SELECT 3, '承認の候補の一覧にない番号がある: ' || group_concat(文, '、' ORDER BY i) FROM 外 HAVING count(*) > 0) ORDER BY o LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
  CASE WHEN 組 THEN '組の一覧を読めない(' || (分ける(文, char(10)) ->> 0) || ')' WHEN o = 1 THEN 文 WHEN o = 0 THEN '承認の候補の一覧 ' || 道 || ' を読めない(' || 文 || ')' ELSE '承認の候補の一覧 ' || 道 || ' が形に合わない(' || 文 || ')' END,
  CASE WHEN o = 1 AND instr(文, '(Ajv を入れていない)') + instr(文, ' から Ajv 一式を読めない(') > 0 THEN 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)' WHEN 組 THEN '候補を組に分ける step を行ってから、もう一度実行する' WHEN o = 1 THEN 'スキルを入れ直してから、もう一度実行する' ELSE '承認の候補を集める step を行ってから、もう一度実行する' END, iif(o = 1 AND instr(文, '(Ajv を入れていない)') + instr(文, ' から Ajv 一式を読めない(') > 0, 127, 1) FROM a, 訳;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号の外れ', (SELECT json_group_array(文 ORDER BY i) FROM 外);
