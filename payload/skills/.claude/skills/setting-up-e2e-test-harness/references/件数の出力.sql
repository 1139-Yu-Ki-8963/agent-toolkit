-- 件数を数えるコマンドの結果を、件数として受け取るかを決める。test-env.mjs の counter が judgeSync で読む
-- 入力: 結果 = {終了コード, 出力: 前後の空白を除いた標準出力の JSON の字。終了コードが 0 でないときは null}
-- 見出しや単位の付いた出力を、件数と読み違えないように、終了コード 0 で、数だけの出力に限る
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '受け取る', (SELECT coalesce(f.中身 ->> '$."終了コード"' = 0 AND regexp('^"\d+"$', f.中身 ->> '$."出力"'), 0) FROM ファイル f WHERE f.名前 = '結果');
