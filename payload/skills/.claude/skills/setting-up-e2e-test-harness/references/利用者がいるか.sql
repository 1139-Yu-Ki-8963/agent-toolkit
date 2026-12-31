-- secrets/ の利用者がいるかを決める。test-env.mjs の userIn が judgeSync で読む
-- 入力: 利用者 = {ファイル, 値: [ID、ROLE、PASSWORD の順の状態]}。状態は「なし」「空」「あり」で、秘密の値は渡さない
-- users.env の利用者は 3 行に値がそろうとき、ほかのファイルは 1 行でもあるときに、いるとする
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('利用者');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'いる', (SELECT iif(f.中身 ->> '$."ファイル"' = 'users.env',
    NOT EXISTS (SELECT 1 FROM json_each(f.中身, '$."値"') WHERE value <> 'あり'),
    EXISTS (SELECT 1 FROM json_each(f.中身, '$."値"') WHERE value <> 'なし')) FROM ファイル f WHERE f.名前 = '利用者');
