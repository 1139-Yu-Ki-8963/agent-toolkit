-- 準備情報の データ.db で、テスト用の DB に接続できる形かを決める。test-env.mjs の openTrialDb が judgeSync で読む
-- 入力: 接続 = {種類: db.kind の JSON の字, クライアント: 操作に渡す接続の欄がある種類か, 型: command を JSON として読んだ配列の要素の型(配列でないときは null), ファイル: sqlite の DB のファイルがあるか}
-- 出す物「結果」: project(接続しない)、配列、種類、ファイル、接続 のどれか
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('接続');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_quote(CASE
    WHEN f.中身 ->> '$."種類"' = '"project"' THEN 'project'
    WHEN f.中身 ->> '$."種類"' = '"sqlite"' THEN iif(f.中身 ->> '$."ファイル"', '接続', 'ファイル')
    WHEN NOT (f.中身 ->> '$."クライアント"') THEN '種類'
    WHEN ifnull(json_array_length(f.中身, '$."型"'), 0) = 0 OR EXISTS (SELECT 1 FROM json_each(f.中身, '$."型"') WHERE value <> 'string') THEN '配列'
    ELSE '接続' END) FROM ファイル f WHERE f.名前 = '接続');
