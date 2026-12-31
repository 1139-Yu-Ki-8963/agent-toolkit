-- 目的: 補った版を作る前に、元の結果と一時フォルダを読むかを決める。読まないときの理由は、決まり/補った版.sql が出す
-- 使い方: 測定の事実.mjs の「補う」が judgeSync で流す。値は、呼び出しの引数をそのまま渡す。出す物「読む」は、引数がそろい、結果のフォルダに補った版がまだないときに 1
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '読む', ifnull(v ->> '元', '') <> '' AND ifnull(v ->> '一時', '') <> '' AND ifnull(v ->> '結果', '') <> '' AND v ->> '日時' IS NOT NULL AND NOT 在るか(道(v ->> '結果', '画面の見た目の現状調査結果.json')) FROM (SELECT json_group_object(名前, 値) v FROM 値);
