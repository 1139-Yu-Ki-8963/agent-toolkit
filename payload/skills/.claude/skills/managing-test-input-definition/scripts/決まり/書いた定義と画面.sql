-- 目的: run.mjs が書いたあとに、定義と確認の画面があり、定義が JSON として読めて形に合うかを確かめる
-- 使い方(2 つとも実行する。形の外れと読めないときは決まりが動かないので、ファイルの有無は 1 つめで見る):
--   node ../共通/scripts/shared/確かめる.mjs 決まり/書いた定義と画面.sql 定義の道:=<定義のパス>
--   node ../共通/scripts/shared/確かめる.mjs 決まり/書いた定義と画面.sql --形 定義=<形のファイル> 定義の道:=<定義のパス> 定義=<定義のパス>
-- 画面の名前は definition.mjs の SCREEN_NAME と同じ字にする
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('定義の道', '引数の定義のファイルがない', 'もう一度依頼する');
CREATE TABLE 道 AS SELECT 値 AS def, CASE 親(値) WHEN '.' THEN '' ELSE rtrim(親(値), '/') || '/' END || '入力の定義を確かめる.html' AS screen FROM 値 WHERE 名前 = '定義の道';
CREATE TABLE 外れ AS
  SELECT 1 順, def || '(検査: ファイルがあるか)' 文 FROM 道 WHERE def <> '' AND NOT 在るか(def)
  UNION ALL SELECT 1, def || '(検査: JSON として読めるか。' || 字のJSONの誤り(ltrim(全文(def), char(65279))) || ')' FROM 道 WHERE def <> '' AND 全文(def) IS NOT NULL AND 字のJSONの誤り(ltrim(全文(def), char(65279))) IS NOT NULL
  UNION ALL SELECT 2, screen || '(検査: ファイルがあるか)' FROM 道 WHERE def <> '' AND NOT 在るか(screen)
  UNION ALL SELECT 2, screen || '(検査: 空でないか)' FROM 道 WHERE def <> '' AND 在るか(screen) AND 大きさ(screen) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の定義のファイルが空', 'もう一度依頼する', 2 FROM 道 WHERE def = ''
  UNION ALL SELECT (SELECT def FROM 道), '書いたファイルが確かめに合わない: ' || (SELECT group_concat(文, '、') FROM (SELECT 文 FROM 外れ ORDER BY 順)),
    '挙がったファイルと定義のフォルダを確かめて、もう一度依頼する', 1 WHERE EXISTS(SELECT 1 FROM 外れ);
