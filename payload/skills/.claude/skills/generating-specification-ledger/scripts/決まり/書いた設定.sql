-- 仕様管理のフォルダに書いた 文書の読み方の設定.json が、一時フォルダの中のファイルと同じ中身かを確かめる(step 3-5)。一時フォルダにファイルがないときは合格
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '書いた設定を確かめるスクリプトの引数が、一時フォルダと仕様管理のフォルダの 2 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/書いた設定.sql" 一時:="<一時フォルダのパス>" 仕様管理:="<仕様管理のフォルダ>" の形で、もう一度実行する' FROM (VALUES ('一時'), ('仕様管理'));
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '仕様管理') AS 先;
CREATE VIEW 対 AS SELECT つなぐ(一時, '文書の読み方の設定.json') AS 元, rtrim(先, '/') || '/文書の読み方の設定.json' AS 書いた FROM 引数 WHERE 一時 <> '' AND 先 <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いた設定を確かめるスクリプトの引数が、一時フォルダと仕様管理のフォルダの 2 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/書いた設定.sql" 一時:="<一時フォルダのパス>" 仕様管理:="<仕様管理のフォルダ>" の形で、もう一度実行する', 2 FROM 引数 WHERE 一時 = '' OR 先 = ''
  UNION ALL SELECT 書いた, 書いた || ' が、書く中身と違う', '仕様管理のフォルダの権限を確かめてから、もう一度実行する', 1 FROM 対 WHERE 在るか(元) AND (ハッシュ(元) IS NULL OR ハッシュ(書いた) IS NOT ハッシュ(元));
