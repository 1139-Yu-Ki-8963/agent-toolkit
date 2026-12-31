-- 目的: 点検用のデータのファイルを書く前に、values.json に sets があるかと、--name の変数の名前の形を確かめる(make-values.js が動かす)
-- 入力: sets(型だけを残した値)、形(--window、--module、--json)、名前(字でなければ null)。values.json を JSON として読めないときは、入力の代わりに 読みの誤り({文})
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT json_type(中身, '$."sets"') AS sets型, 中身 ->> '$."形"' AS 形, 中身 ->> '$."名前"' AS 名前 FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読み', 中身 ->> '$."文"', '', 2 FROM ファイル WHERE 名前 = '読みの誤り'
  UNION ALL
  SELECT 'sets', 'values.json に sets がない。make-values.js で values.json を作り直してください。', '', 2 FROM 元 WHERE sets型 IS NOT 'object'
  UNION ALL
  -- window. や export const の後に置ける名前だけを使うため。字数とバイト数が違う名前は、NUL か ASCII でない字を持つ
  SELECT 'name', 形 || ' は --name に、英数字と _ と $ でできた変数の名前を要る', '', 2 FROM 元
  WHERE 形 <> '--json' AND (名前 IS NULL OR 名前 = '' OR length(名前) <> length(CAST(名前 AS BLOB))
    OR 名前 GLOB '*[^A-Za-z0-9_$.]*' OR 名前 GLOB '[0-9.]*' OR 名前 GLOB '*.[0-9.]*' OR 名前 GLOB '*.');
