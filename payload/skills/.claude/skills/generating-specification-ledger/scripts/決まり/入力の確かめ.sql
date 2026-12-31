-- 確定した入力の合否と、読み方の設定の扱い(step 3-2)。仕様台帳.mjs の check-inputs が、設定を読む前(段 1)と読んだ後(段 2)に流す
-- 入力: 引数(名前付きの引数の組。形が違うときは null)、事実(読める: 3 つのフォルダを読めるか、台帳の設定・台帳の前の回: 仕様管理のフォルダにあるか)、設定(段 2 だけ: 名、JSON の誤り、道、断りの理由(読み方の確かめが断ったときの理由)と元の道、今と同じ、今ある)、値の スキルのフォルダ
-- 出すもの: 決め(段 1 は 設定の元、前の回。段 2 は 書き込み と、上書きのときの終了 4)
-- 終了コード 127 は、前提ツール(Ajv 一式)を読めない。本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く。形のファイルを読めないときは 1 のまま
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '引数') AS a, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS f, (SELECT 中身 FROM ファイル WHERE 名前 = '設定') AS s, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/文書の読み方の設定.schema.json' AS 形,
  'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" check-inputs ' AS 頭;
CREATE TABLE 形の答 AS SELECT 形の外れ(形, s ->> '$."道"') AS r FROM a WHERE s ->> '$."道"' IS NOT NULL;
CREATE TABLE 形の外 AS SELECT e.key AS k, e.value AS 文 FROM 形の答, json_each(r, '$.lines') e WHERE r ->> '$.code' = 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, '入力を確かめるスクリプトの引数が、--docs、--code、--tests の組でない' AS 理由, 頭 || '--docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--ledger "<仕様管理のフォルダ>"] [--setting "<設定の値を書いたファイル>"] [--config "<設定のパス>"] [--prev "<前の回の spec.db>"] [--tmp "<一時フォルダのパス>"] の形で、もう一度実行する' AS 直し方, 2 AS 終了
    FROM a WHERE a = 'null' OR ifnull(a ->> '$."--docs"', '') = '' OR ifnull(a ->> '$."--code"', '') = '' OR ifnull(a ->> '$."--tests"', '') = ''
  UNION ALL SELECT 2 + n, 名, 名 || 'のフォルダ ' || (a ->> ('$."' || 欄 || '"')) || ' を読めない', 名 || 'のフォルダのパスを確かめてから、もう一度実行する', 1 FROM a, (SELECT 0 AS n, '設計の文書' AS 名, '--docs' AS 欄 UNION ALL SELECT 1, 'コード', '--code' UNION ALL SELECT 2, 'テスト', '--tests') WHERE NOT f ->> ('$."読める"[' || n || ']')
  UNION ALL SELECT 5, '--setting', '--setting を、仕様管理のフォルダ(--ledger)なしで受けた', 頭 || '... --ledger "<仕様管理のフォルダ>" --setting "<設定の値を書いたファイル>" の形で、もう一度実行する', 2 FROM a WHERE a -> '$."--setting"' IS NOT NULL AND ifnull(a ->> '$."--ledger"', '') = ''
  UNION ALL SELECT 6, '--setting', '--setting を、一時フォルダ(--tmp)なしで受けた', 頭 || '... --tmp "<一時フォルダのパス>" --ledger "<仕様管理のフォルダ>" --setting "<設定の値を書いたファイル>" の形で、もう一度実行する', 2 FROM a WHERE a -> '$."--setting"' IS NOT NULL AND ifnull(a ->> '$."--tmp"', '') = ''
  -- 形のファイルか Ajv を読めないときは、設定の値の誤りにしない
  UNION ALL SELECT 7, '形', '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')', iif(instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 'スキルを入れ直してから、もう一度実行する'), iif(instr(r ->> '$.lines', '(Ajv を入れていない)') + instr(r ->> '$.lines', ' から Ajv 一式を読めない(') > 0, 127, 1) FROM 形の答 WHERE r ->> '$.code' = 2
  UNION ALL SELECT 8, '設定', (s ->> '$."名"') || CASE WHEN s ->> '$."誤り"' IS NOT NULL THEN CASE WHEN s ->> '$."名"' GLOB '文書の*' THEN ' ' ELSE '' END || 'を JSON として読めない(' || (s ->> '$."誤り"') || ')' WHEN EXISTS (SELECT 1 FROM 形の外) THEN 'が形に合わない(' || (SELECT group_concat(文, '、' ORDER BY k) FROM 形の外) || ')' ELSE substr(s ->> '$."断りの理由"', length('文書の読み方の設定 ' || (s ->> '$."元の道"')) + 1) END, '依頼の文の設定の値を直して、もう一度実行する', 1 FROM a
    WHERE s ->> '$."誤り"' IS NOT NULL OR EXISTS (SELECT 1 FROM 形の外) OR s ->> '$."断りの理由"' IS NOT NULL
) ORDER BY o;
CREATE VIEW 出す物(名前, 中身) AS SELECT '決め', json_array(json_object(
  '設定の元', CASE WHEN a -> '$."--setting"' IS NOT NULL THEN a ->> '$."--setting"' WHEN a ->> '$."--config"' = 'なし' THEN NULL WHEN ifnull(a ->> '$."--config"', '') <> '' THEN a ->> '$."--config"' ELSE f ->> '$."台帳の設定"' END,
  '前の回', CASE WHEN a ->> '$."--prev"' = 'なし' THEN NULL WHEN ifnull(a ->> '$."--prev"', '') <> '' THEN a ->> '$."--prev"' ELSE f ->> '$."台帳の前の回"' END,
  '書き込み', CASE WHEN a -> '$."--setting"' IS NULL THEN 'なし' WHEN s ->> '$."今と同じ"' THEN '変更なし' WHEN s ->> '$."今ある"' THEN '上書き' ELSE '新規' END)) FROM a;
