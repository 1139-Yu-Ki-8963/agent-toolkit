-- DB が project のときに、件数を数えるコマンドがあるかを決める。test-env.mjs の counter が judgeSync で読む
-- 入力: 数 = コマンドの数
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('数');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '受け取る', (SELECT json(iif(中身 ->> '$' > 0, 'true', 'false')) FROM ファイル WHERE 名前 = '数');
