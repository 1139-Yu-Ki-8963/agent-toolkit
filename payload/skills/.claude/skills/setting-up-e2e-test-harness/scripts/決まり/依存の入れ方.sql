-- 依存と e2e の入れ方の JSON(step 5-4)の合否。入力: 結果(decide-e2e-install.mjs が読んだ JSON の値)。形は references/依存と e2e の入れ方.schema.json。理由は、標準エラーに出す行の全文
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果');
CREATE TABLE r AS SELECT 中身 AS j, 形の外れ(道(スキルのフォルダ(), 'references/依存と e2e の入れ方.schema.json'), NULL, 中身) AS 形 FROM ファイル WHERE 名前 = '結果';
-- 形のファイルか Ajv 一式を読めないとき(形の code が 2)は、判定できないので、終了を 2 にして、その行だけを出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '形', (SELECT value FROM json_each(形, '$.lines') LIMIT 1), NULL, 2 FROM r WHERE 形 ->> 'code' = 2
  UNION ALL SELECT * FROM (SELECT '形', e.value, NULL, 1 FROM r, json_each(形, '$.lines') e WHERE 形 ->> 'code' <> 2 ORDER BY e.key)
  UNION ALL SELECT '/アプリの依存の入れ方', '欄「アプリの依存の入れ方」が「決まらない」。準備情報の 環境.facts の行「依存のパッケージの入れ方と、使う実行ファイルのパス」を確かめて決める。直し方: 入れるコマンドか「入れない」を書く。', '入れるコマンドか「入れない」を書く', 1
    FROM r WHERE 形 ->> 'code' <> 2 AND json_type(j) = 'object' AND j ->> 'アプリの依存の入れ方' = '決まらない';
-- 任意の入力 入れ方({app, removes, how})があるときの終了コード。0 は入れる前に聞く、5 は聞くものがない
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', iif(中身 ->> '$.app' IS NOT '入れない' OR 中身 ->> '$.removes' OR 中身 ->> '$.how' IN ('npm install', 'npm ci'), 0, 5) FROM ファイル WHERE 名前 = '入れ方';
