-- 一時フォルダの confirmed-input.json の点検の道(ブラウザ側、DB、API のどれか)を 1 行で出し、step が点検の道で行き先を分けられるようにする
-- 2 つ以上の step が使う理由: 引数の違い
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/read-route.sql 入力=<一時フォルダ>/confirmed-input.json
-- 終了: 0 は出した。2 は読めないか、点検の道が 3 つのどれでもないか、呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 入 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', '点検の道を読めない(' || 内 || ')。', '一時フォルダが消されていないかを確かめてから、もう一度実行する。', 2 FROM (
    SELECT (SELECT 値 FROM 値 WHERE 名前 = '入力のパス') || ' を読めない(' || e.値 || ')' AS 内 FROM 値 e WHERE e.名前 = '入力の誤り'
    UNION ALL SELECT 'confirmed-input.json の点検の道が「ブラウザ側」「DB」「API」のどれでもない(' || CASE WHEN json_type(v, '$."点検の道"') IS NULL THEN 'undefined' ELSE json_quote(v ->> '点検の道') END || ')' FROM 入 WHERE ifnull(v ->> '点検の道', '') NOT IN ('ブラウザ側', 'DB', 'API')
    UNION ALL SELECT '呼び出しの形が違う' WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '入力のパス'));
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_array(v ->> '点検の道') FROM 入);
