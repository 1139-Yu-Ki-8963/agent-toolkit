-- 案の組 1 つのつながりの案の合否。仕様台帳.mjs の check-link-proposals と collect-proposals が流す。欄の形と引用は、確かめる.mjs の 形 と つながり が確かめる
-- 値の 集める があるとき(collect-proposals)は、組がない、読めない、形の外れ、行、番号が組の記載にない、を順に見て、先頭の 3 件で止まる
-- 入力: 写(集めるときの、NUL と片方だけのサロゲートを替えた 案 v と、組の番号の一覧 上、下)、集める、組(組の番号、上、下、名指し。案の組の一覧にないときは null)、案(v を持つ組)、値の 引数(合うときは空)、組の番号、道(案のファイル)、案の誤り(JSON として読めないときの理由)、案はない、見せるだけ
-- 出すもの: 行(外れの文の配列)、表示(合うときの 1 行)
-- 終了コード 127 は、前提ツール(Ajv 一式)を読めない。本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く。形のファイルを読めないときは 1 のまま
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 中身 -> '$.v' FROM ファイル WHERE 名前 = '案') AS v, (SELECT 中身 FROM ファイル WHERE 名前 = '組') AS g, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '組の番号') AS 番, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '見せるだけ') AS 見, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '集める') AS 集;
CREATE TABLE 記 AS SELECT s.側, j.value -> '$.key' AS 鍵, j.value ->> '$.place' AS 所, 分ける(j.value ->> '$.place', ' (?=[0-9]+ 行$)') AS 割 FROM a, (SELECT '上' AS 側 UNION ALL SELECT '下') s, json_each(g, '$.' || s.側) j;
CREATE TABLE 名指 AS SELECT j.value -> '$.key' AS 鍵, j.value -> '$.ups' AS 上, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j.value, '$.ids')) AS 語, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j.value, '$.ups')) AS 上文 FROM a, json_each(g, '$."名指し"') j;
CREATE TABLE 案 AS SELECT row_number() OVER (ORDER BY j.key) - 1 AS i, j.value AS p, j.value -> '$."上流の番号"' AS u, j.value -> '$."下流の番号"' AS d FROM a, json_each(v, '$."つながりの案"') j WHERE json_type(v, '$."つながりの案"') = 'array' AND j.type = 'object';
CREATE TABLE 端 AS SELECT i, '上' AS 側, 2 AS o, u AS 鍵, p -> '$."上流の根拠のファイル"' AS f, p -> '$."上流の根拠の行"' AS l FROM 案 UNION ALL SELECT i, '下', 3, d, p -> '$."下流の根拠のファイル"', p -> '$."下流の根拠の行"' FROM 案;
CREATE TABLE 外れ AS
  SELECT 0 AS a, 0 AS i, 0 AS o, '案が組でない' AS 文 FROM a WHERE v IS NOT NULL AND json_type(v) <> 'object'
  UNION ALL SELECT 0, 0, 0, '欄「組の番号」が ' || (g ->> '$."組の番号"') || ' でない' FROM a WHERE json_type(v) = 'object' AND 表示(v -> '$."組の番号"') IS NOT 表示(g -> '$."組の番号"')
  -- 答え「決まらない」は、直して確かめ直す対象でなく、手順を中止する対象(終了コード 6)
  UNION ALL SELECT 1, n, 0, '決まらない問い[' || n || '] の番号 ' || 表示(p -> '$."番号"') || ' の' || 表示(p -> '$."問い"') || 'が「決まらない」' FROM (SELECT row_number() OVER (ORDER BY j.key) - 1 AS n, j.value AS p FROM a, json_each(v, '$."決まらない問い"') j WHERE json_type(v, '$."決まらない問い"') = 'array' AND j.type = 'object') WHERE p ->> '$."答え"' = '決まらない'
  UNION ALL SELECT 2, i, 1, 'つながりの案[' || i || '] の下流 ' || 表示(d) || ' の文は ' || 語 || ' を名指している。名指した上流(' || 上文 || ')とだけつなぐ' FROM 案 JOIN 名指 ON 鍵 = d WHERE NOT EXISTS (SELECT 1 FROM json_each(名指.上) x WHERE x.value = u ->> '$')
  UNION ALL SELECT 2, i, o, 'つながりの案[' || i || '] の根拠のファイルと行(' || 表示(f) || ' ' || 表示(l) || ' 行)が、番号 ' || 表示(端.鍵) || ' の組の記載の場所(' || 所 || ')と違う' FROM 端 JOIN 記 USING (側, 鍵)
    WHERE json_array_length(割) = 2 AND (f IS NOT 割 -> '$[0]' OR l IS NOT CAST(CAST(割 ->> '$[1]' AS INTEGER) AS TEXT))
  UNION ALL SELECT 2, i, 4, 'つながりの案[' || i || '] の上流の根拠の引用と下流の根拠の引用が、同じ語でない' FROM 案 WHERE p -> '$."上流の根拠の引用"' IS NOT p -> '$."下流の根拠の引用"'
  UNION ALL SELECT 2, i, 5, 'つながりの案[' || i || '] が、同じ組の案と重なる' FROM 案 x WHERE EXISTS (SELECT 1 FROM 案 y WHERE y.i < x.i AND y.u IS x.u AND y.d IS x.d)
  UNION ALL SELECT 3, min(i), 0, '下流 ' || 表示(d) || ' に ' || count(*) || ' 件の上流が当たる(5 件以上の上流が当たる案は、当たらない)' FROM 案 GROUP BY d HAVING count(*) >= 5;
CREATE TABLE 全 AS SELECT count(*) AS 数, group_concat(文, '、' ORDER BY a, i, o) AS 文, max(a = 1) AS 中止 FROM 外れ;
CREATE TABLE 写 AS SELECT 中身 AS w FROM ファイル WHERE 名前 = '写';
CREATE TABLE 形 AS SELECT r ->> '$.code' AS c, r -> '$.lines' AS lines FROM (SELECT 形の外れ(道(スキルのフォルダ(), 'references/つながりの案.schema.json'), NULL, w -> '$.v') AS r FROM 写) WHERE r IS NOT NULL;
CREATE TABLE 集外 AS
  SELECT 0 AS a, l.key AS i, l.value AS 文 FROM 形, json_each(lines) l WHERE c = 1
  UNION ALL SELECT 1, row_number() OVER (ORDER BY a, i, o), 文 FROM 外れ WHERE EXISTS (SELECT 1 FROM 写)
  UNION ALL SELECT s.a, j.key, 'つながりの案[' || j.key || '] の' || s.欄 || ' ' || 表示(CASE WHEN j.type = 'object' THEN j.value -> ('$."' || s.欄 || '"') END) || ' が、組の記載にない'
    FROM 写, (SELECT 2 AS a, '上流の番号' AS 欄, '上' AS 側 UNION ALL SELECT 3, '下流の番号', '下') s, json_each(w, '$.v."つながりの案"') j
    WHERE json_type(w, '$.v."つながりの案"') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(w, '$.' || s.側) k WHERE k.value IS CASE WHEN j.type = 'object' THEN CASE WHEN json_type(j.value, '$."' || s.欄 || '"') = 'text' THEN j.value ->> ('$."' || s.欄 || '"') END END);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '案を確かめるスクリプトの引数が、"<一時フォルダのパス>" と <組の番号>(か --show と <組の番号>)の形でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" check-link-proposals "<一時フォルダのパス>" [--show] <組の番号> の形で、もう一度実行する', 2 FROM a WHERE 番 = 'NaN'
  UNION ALL SELECT '組', '組の番号 ' || 番 || ' が、案の組の一覧にない', '案の組の一覧の組の番号で、もう一度実行する', 2 FROM a WHERE 番 <> 'NaN' AND g = 'null' AND NOT 集
  UNION ALL SELECT 道, 道 || ' がない', 'step 5-5 で組 ' || 番 || ' の案を ' || 道 || ' に書いてから、もう一度実行する', 2 FROM a WHERE NOT 見 AND NOT 集 AND g <> 'null' AND NOT 在るか(道)
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || 値 || ')', '案を JSON の形で書き直してから、もう一度実行する', 1 FROM a, 値 WHERE 名前 = '案の誤り' AND 在るか(道) AND NOT 見 AND NOT 集
  UNION ALL SELECT 道, 道 || CASE WHEN 中止 THEN ' が「決まらない」を持つ(' ELSE ' が組の記載と合わない(' END || 文 || ')', CASE WHEN 中止 THEN '組を分けるか、依頼の範囲を狭めてから、もう一度実行する' ELSE '外れた箇所を直せるときは、案を直してから、もう一度実行する。「決まらない」の値は、組を分けるか依頼の範囲を狭めてから、もう一度実行する' END, CASE WHEN 中止 THEN 6 ELSE 1 END FROM a, 全 WHERE 数 > 0 AND NOT 集
  UNION ALL SELECT 道, 道 || ' の組の番号 ' || 番 || ' が、案の組の一覧にない', 'もう一度実行する(つながりの案は、実行者が、案の組の一覧の番号で書き直す)', 1 FROM a WHERE 集 AND g = 'null'
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || 値 || ')', 'もう一度実行する(つながりの案は、実行者が、JSON の形で書き直す)', 1 FROM a, 値 WHERE 集 AND g <> 'null' AND 名前 = '案の誤り'
  UNION ALL SELECT 道, '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(lines)) || ')', iif(instr(lines, '(Ajv を入れていない)') + instr(lines, ' から Ajv 一式を読めない(') > 0, 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 'スキルを入れ直してから、もう一度実行する'), iif(instr(lines, '(Ajv を入れていない)') + instr(lines, ' から Ajv 一式を読めない(') > 0, 127, 1) FROM a, 形 WHERE c = 2
  UNION ALL SELECT 道, 道 || ' が形に合わない(' || (SELECT group_concat(文, '、' ORDER BY a, i) FROM (SELECT * FROM 集外 ORDER BY a, i LIMIT 3)) || ')', 'もう一度実行する(つながりの案は、実行者が書き直して確かめる)', 1 FROM a WHERE 集 AND EXISTS (SELECT 1 FROM 集外) AND NOT EXISTS (SELECT 1 FROM 形 WHERE c = 2);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(文 ORDER BY a, i, o) FROM 外れ) UNION ALL SELECT '表示', json_array(番 || '.json: 合う') FROM a
  -- 理由の字は、途中の NUL で切れないように、集めるときは JSON の字でも返す
  UNION ALL SELECT '理由', json_quote(理由) FROM a, 問題 WHERE 集;
