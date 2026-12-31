-- 目的: 仕様台帳.mjs の find-unlinked-groups と decide-ask-mode が書いた直後の JSON のファイルが、形のファイルに合うかを決める
-- 入力: 値の 名(形の名前。references/<名>.schema.json と、理由の文に使う)、道(確かめるファイル)、次(外れたときに次にすること)、中身(書いたファイルから読み直した JSON。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替える)
-- 終了コード: 1 は、形に合わないか、形のファイルを読めない。127 は、前提ツール(Ajv 一式)を読めない(本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '名' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '次');
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '名') AS 名, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '次') AS 次;
CREATE TABLE 見 AS SELECT 形の外れ(道(スキルのフォルダ(), 'references/' || 名 || '.schema.json'), NULL, (SELECT 中身 FROM ファイル WHERE 名前 = '中身')) AS r FROM a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
  CASE WHEN r ->> '$.code' = 2 THEN '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')' ELSE 名 || 'が形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')) || ')' END,
  CASE WHEN r ->> '$.code' <> 2 THEN 次 WHEN instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0 THEN 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)' ELSE 'スキルを入れ直してから、もう一度実行する' END, iif(r ->> '$.code' = 2 AND instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 127, 1) FROM a, 見 WHERE r ->> '$.code' <> 0;
