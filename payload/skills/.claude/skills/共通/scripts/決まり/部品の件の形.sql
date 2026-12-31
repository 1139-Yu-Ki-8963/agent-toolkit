-- 準備情報の欄「プロジェクトが持つ部品」の件が、形(スキルの references/準備情報.schema.json)に合うかの合否。入力: 準備情報(確かめる値)。ほかの欄の外れ(前の版の形で、足りない欄がある)は出さない。理由は、外れの 1 行の全文
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報');
CREATE TABLE r AS SELECT 形の外れ(道(スキルのフォルダ(), 'references/準備情報.schema.json'), NULL, 中身) AS 形 FROM ファイル WHERE 名前 = '準備情報';
-- 形のファイルか Ajv 一式を読めないとき(code が 2)は、判定できないので、終了を 2 にする。形のファイルの不備(外れの場所を持たない)は、全部を出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT * FROM (
  SELECT '形', l.value, NULL, iif(形 ->> 'code' = 2, 2, 1) FROM r, json_each(形, '$.lines') l
  WHERE 形 ->> 'code' = 2 OR json_type(形, '$.errors') IS NULL
    OR instr((形 ->> ('$.errors[' || l.key || '].instancePath')) || '/', '/プロジェクトが持つ部品/') = 1
  ORDER BY l.key);
