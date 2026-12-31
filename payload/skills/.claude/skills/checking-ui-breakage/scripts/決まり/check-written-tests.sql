-- make-db-tests.js の --verify が、測る前に、work/worst-case/ のファイルが雛形から書いた中身のままかを確かめる決まり
-- 入力: 値 フォルダ、あるべき([{ 名, 字 }]。字は雛形から書いた中身。アダプタは直してよいので null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE あるべき AS SELECT v.key AS n, v.value ->> '$."名"' AS 名, v.value ->> '$."字"' AS 字, フォルダ, フォルダ || '/' || (v.value ->> '$."名"') AS p FROM (SELECT 値 AS フォルダ FROM 値 WHERE 名前 = 'フォルダ'), ファイル f, json_each(f.中身) v WHERE f.名前 = 'あるべき';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'work/worst-case', 理由, '書き直す', 1 FROM (
  SELECT 0 AS 順, n, 名 || iif(在るか(p), ': 雛形から書いた中身と違う', ': ファイルがない') AS 理由 FROM あるべき WHERE NOT 在るか(p) OR 字 IS NOT NULL AND 全文(p) IS NOT 字
  UNION ALL SELECT 1, l.key, l.value || ': 雛形にないテストのファイルがある(調べるために書いた一時のテストは、一時フォルダの probe/ に移す)' FROM (SELECT 値 AS d FROM 値 WHERE 名前 = 'フォルダ'), json_each(一覧(d, 0)) l WHERE regexp('\.e2e\.ts$', l.value) AND l.value NOT IN (SELECT 名 FROM あるべき) ORDER BY 1, 2);
