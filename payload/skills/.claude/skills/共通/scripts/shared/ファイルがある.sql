-- 使い方: node 確かめる.mjs ファイルがある.sql ファイル:=<確かめるファイルのパス>
-- check-file-exists.mjs の置き換え(setting-up-e2e-test-data と setting-up-e2e-test-harness で同じ)。入力: ファイル:=<パス>。ファイルは開かない
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'ファイルのパスがない', 'ファイル:=<ファイルのパス> を渡す', 2 WHERE ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ファイル'), '') = ''
  UNION ALL SELECT 値, 'ない', 'パスを確かめる', 1 FROM 値 WHERE 名前 = 'ファイル' AND 値 <> '' AND NOT 在るか(値);
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('ファイル');
