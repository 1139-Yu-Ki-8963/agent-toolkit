-- 崩れの一覧の版の字を作る。版は一覧の字の sha256(16 進 64 桁)。parse-reply.js の breakListVersion が、欄「組み込み」を除いた一覧の字を渡して、judgeSync で動かす
-- 値「一覧」は、欄を除いた一覧の JSON の字。出す物の 版 は、版の字
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('一覧');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '版', json_quote(sha256(値)) FROM 値 WHERE 名前 = '一覧';
