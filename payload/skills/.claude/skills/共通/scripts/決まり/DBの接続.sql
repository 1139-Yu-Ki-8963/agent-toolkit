-- 目的: 準備情報の データ.db の種類とコマンドから、表の一覧を取り直せるかを決める。e2e-code-scan.mjs の listTablesFromDb が、DB のコマンドを動かす前に流す
-- 入力: 接(中身 = { 種類: kind が文字列のときの字, 名: kind を字にしたもの, 欄: 種類に対応する接続の欄の名前, 型: コマンドを JSON として読んだ配列の要素の型 })
-- 出すもの: 結果。{ skip } は取り直さない理由、{ error } は取り直せない理由、空の {} は取り直す
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '接';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', CASE
    WHEN j ->> '$."種類"' IS 'project' THEN json_object('skip', 'データ.db.kind が project(プロジェクトが lib/data.ts を書く DB)で、接続の形が決まらない')
    WHEN j ->> '$."種類"' IS 'sqlite' THEN json_object()
    WHEN j ->> '$."欄"' IS NULL THEN json_object('error', 'データ.db.kind「' || (j ->> '$."名"') || '」が、sqlite、postgres、mysql、sqlserver、project のどれでもない')
    WHEN json_array_length(j, '$."型"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."型"') WHERE value <> 'string') THEN json_object()
    ELSE json_object('error', 'データ.db.command が、コマンドと引数の JSON の配列(' || (j ->> '$."名"') || ' のクライアント)でない')
  END FROM a;
