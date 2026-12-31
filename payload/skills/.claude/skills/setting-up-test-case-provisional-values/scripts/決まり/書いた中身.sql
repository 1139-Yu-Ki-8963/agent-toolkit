-- 書く中身のフォルダの下のすべてのファイルが、出力先のフォルダの同じ相対パスのファイルと 1 字も違わないかを確かめる。入力は 中身(書く中身のフォルダ)と 先(出力先のフォルダ)
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/書いた中身.sql" 中身:="<書く中身のフォルダ>" 先:="<出力先のフォルダ>" の形で、もう一度実行する。' FROM (VALUES ('中身'), ('先'));
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '中身') AS d, (SELECT 値 FROM 値 WHERE 名前 = '先') AS o;
CREATE TABLE ファイルの対 AS SELECT replace(e.value, char(92), '/') AS rel FROM 引数, json_each(一覧(d, 1)) e
  WHERE d <> '' AND o <> '' AND NOT (フォルダか(つなぐ(d, e.value)) AND NOT リンクか(つなぐ(d, e.value)));
CREATE VIEW 違い AS SELECT rtrim(o, '/') || '/' || rel AS パス FROM ファイルの対, 引数 WHERE ハッシュ(つなぐ(d, rel)) IS NULL OR ハッシュ(つなぐ(o, rel)) IS NOT ハッシュ(つなぐ(d, rel)) ORDER BY rel;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 個でない。', (SELECT 直し方 FROM 要る入力 LIMIT 1), 2 FROM 引数 WHERE d = '' OR o = ''
  UNION ALL SELECT d, '書く中身のフォルダ ' || d || ' を読めない。', 'step 6-4 と step 7-1 が書く中身をこのフォルダに作ったかを確かめてから、もう一度実行する。', 2 FROM 引数 WHERE d <> '' AND o <> '' AND NOT フォルダか(d)
  UNION ALL SELECT o, group_concat(パス, '、') || ' が、書く中身のフォルダの中身と違うか、ない。', '書く中身のフォルダのファイルが、書く先に同じ中身で書かれているか(step 6-6 は、全文をそのまま書く)を確かめてから、もう一度実行する。', 1 FROM 違い, 引数 HAVING count(*) > 0;
