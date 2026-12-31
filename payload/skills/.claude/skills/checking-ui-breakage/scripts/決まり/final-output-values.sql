-- 最終出力の表の見分け方の山かっこの名前ごとの値を、点検の道と確定した入力の値から決め、「<名前>=<値>」の 8 行を出す。その点検の道で作らない値は「なし」
-- 使い方 1(step 8-10): node ../共通/scripts/shared/書き出す.mjs 決まり/final-output-values.sql 入力=<一時フォルダ>/confirmed-input.json tools:=<ツールのフォルダ>
-- 使い方 2(recheck.js): … tools:=<ツールのフォルダ> route:=<点検の道> [writeTo:= dataFile:= project:= reportDir:= component:= kitDir:= round:=]
-- 終了: 0 は出した。2 は中止か呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 入 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 欄(名, 鍵) AS VALUES ('route', '点検の道'), ('writeTo', '書く先のパス'), ('dataFile', 'ふだんのデータのファイルのパス'), ('project', 'プロジェクトの有無'), ('reportDir', 'レポートの置き場'), ('component', '部品の名前'), ('kitDir', '準備の一式のフォルダ');
-- 引数の値を先に使い、ないものは confirmed-input.json の欄、どちらにもなければ「なし」
CREATE VIEW 値の(名, v) AS SELECT 名, COALESCE((SELECT 値 FROM 値 WHERE 値.名前 = 欄.名),
    (SELECT CASE json_type(j, '$."' || 鍵 || '"') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(json_extract(j, '$."' || 鍵 || '"') AS TEXT) END FROM 入), 'なし') FROM 欄;
CREATE VIEW a AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = 'tools') AS tools,
  (SELECT v FROM 値の WHERE 名 = 'route') AS route, (SELECT v FROM 値の WHERE 名 = 'writeTo') AS writeTo, (SELECT v FROM 値の WHERE 名 = 'dataFile') AS dataFile,
  (SELECT v FROM 値の WHERE 名 = 'project') AS project, (SELECT v FROM 値の WHERE 名 = 'reportDir') AS reportDir, (SELECT v FROM 値の WHERE 名 = 'component') AS component,
  (SELECT v FROM 値の WHERE 名 = 'kitDir') AS kitDir, COALESCE(NULLIF((SELECT 値 FROM 値 WHERE 名前 = 'round'), ''), 'なし') AS round;
CREATE VIEW f AS SELECT a.*, 名前(dataFile) AS base FROM a;
CREATE VIEW g AS SELECT f.*, (SELECT j.value FROM json_each(分ける(base, '\.')) j ORDER BY CAST(j.key AS INTEGER) DESC LIMIT 1) AS ext,
  route = 'ブラウザ側' AND project <> 'プロジェクトがない' AS 取る FROM f;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '値', '最終出力の見分け方の値を決められない(' || 内 || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (
    SELECT 順, 内 FROM (
      SELECT 1 AS 順, '使い方: 入力=<confirmed-input.json> か route:=<点検の道> と、tools:=<ツールのフォルダのパス> の形でない' AS 内 FROM a
        WHERE tools IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('入力のパス', 'route')))
      UNION ALL SELECT 2, (SELECT 値 FROM 値 WHERE 名前 = '入力のパス') || ' を読めない(' || 値 || ')' FROM 値 WHERE 名前 = '入力の誤り'
      UNION ALL SELECT 3, '点検の道が ブラウザ側、API、DB のどれでもない: ' || route FROM a WHERE route NOT IN ('ブラウザ側', 'API', 'DB')
      UNION ALL SELECT 4, 'ツールのフォルダのパスが /.tools で終わらない: ' || tools FROM a WHERE NOT regexp('^.+/\.tools/?$', tools)
      UNION ALL SELECT 5, 'ふだんのデータのファイルから名前と拡張子を取れない: ' || dataFile FROM g WHERE 取る AND (dataFile IN ('なし', '') OR NOT regexp('^.+\.[^.]*$', base))
    ) ORDER BY 順 LIMIT 1);
CREATE VIEW 行(k, 文) AS
  SELECT 1, 'SKILL.md があるフォルダの実体=' || substr(tools, 1, length(tools) - iif(substr(tools, -1) = '/', 8, 7)) FROM g
  UNION ALL SELECT 2, '書く先のパス=' || iif(route = 'ブラウザ側', writeTo, 'なし') FROM g
  UNION ALL SELECT 3, 'ふだんのデータのファイルの名前=' || CASE WHEN route <> 'ブラウザ側' THEN 'なし' WHEN NOT 取る THEN component ELSE substr(base, 1, length(base) - length(ext) - 1) END FROM g
  UNION ALL SELECT 4, '拡張子=' || CASE WHEN route <> 'ブラウザ側' THEN 'なし' WHEN NOT 取る THEN 'js' ELSE ext END FROM g
  UNION ALL SELECT 5, 'レポートの置き場=' || reportDir FROM g
  UNION ALL SELECT 6, '部品の名前=' || component FROM g
  UNION ALL SELECT 7, '準備の一式のフォルダ=' || iif(route = 'DB', kitDir, 'なし') FROM g
  UNION ALL SELECT 8, '回=' || round FROM g;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY k) FROM 行);
