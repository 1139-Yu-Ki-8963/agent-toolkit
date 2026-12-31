-- 目的: プロジェクトの lib/data.ts が、表の一覧を取り直す部品 listColumns を持つかを決める。e2e-code-scan.mjs の listTablesFromDb が、lib/data.ts を読み込んだあとに流す
-- 入力: 部品(中身 = { 道: lib/data.ts の道, 型: listColumns の typeof })
-- 出すもの: 結果。{ error } は取り直せない理由、空の {} は取り直す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', CASE
    WHEN 中身 ->> '$."型"' IS 'function' THEN json_object()
    ELSE json_object('error', (中身 ->> '$."道"') || ' が、listColumns を export しない')
  END FROM ファイル WHERE 名前 = '部品';
