-- 目的: この実行で書いたファイルの一覧の JSON が、空でない字の配列の形に合わないか JSON でないときに、write-prep-templates.mjs の readWritten を止めるかを決める
-- 入力: 値「形」(この実行で書いたファイル.schema.json の道)、「中身」(一覧の JSON の字。読めないときと JSON でないときは null の 4 字。先頭の BOM は除かないので、BOM を持つ一覧も null)。readWritten が流し、問題の理由と直し方を 2 行で出して、その終了コードで止まる。理由と直し方の {一覧} は、readWritten が一覧の道に置き換える
-- 出す物: 「確かめられない」は、形のファイルか Ajv 一式を読めないときの文(ほかは null)。readWritten は、この文の Error を投げる
-- 終了: 2 は一覧の JSON が形に合わない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('形'), ('中身');
CREATE TABLE 結果 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), NULL, (SELECT 値 FROM 値 WHERE 名前 = '中身')) AS 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '一覧の JSON', '{一覧} が、この実行で書いたファイルのパスの配列の JSON でない。', '{一覧} を消してから、もう一度依頼する。', 2 FROM 結果 WHERE 外れ ->> '$.code' = 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '確かめられない', json_quote(CASE WHEN 外れ ->> '$.code' = 2 THEN 外れ ->> '$.lines[0]' END) FROM 結果;
