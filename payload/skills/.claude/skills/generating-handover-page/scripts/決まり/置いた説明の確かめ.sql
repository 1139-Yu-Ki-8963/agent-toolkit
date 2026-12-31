-- 一式のフォルダに置いた説明の HTML が、確かめに合格した HTML と同じ中身か。値: 元=<確かめた HTML> 一式=<一式のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('元'), ('一式');
CREATE TABLE 道(順 INTEGER, p TEXT);
INSERT INTO 道 SELECT 1, rtrim(値, '/') || '/これだけお読みください.html' FROM 値 WHERE 名前 = '一式';
INSERT INTO 道 SELECT 2, 値 FROM 値 WHERE 名前 = '元';
CREATE TABLE 読み AS SELECT 順, p, ハッシュ(p) h FROM 道;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT * FROM (SELECT '置いた説明の HTML の中身', p || ' を読めない(' || CASE WHEN NOT 在るか(p) THEN 'ENOENT' WHEN フォルダか(p) THEN 'EISDIR' ELSE 'EACCES' END || ')。',
  p || ' があるかと、読めるかを確かめてから、もう一度頼む。', 1 FROM 読み WHERE h IS NULL ORDER BY 順 LIMIT 1)
UNION ALL SELECT '置いた説明の HTML の中身', a.p || ' の中身が、確かめに合格した HTML と違う。', '一式のフォルダに書くほかの処理がないかを確かめてから、もう一度頼む。', 1
  FROM 読み a, 読み b WHERE a.順 = 1 AND b.順 = 2 AND a.h <> b.h;
CREATE VIEW 知らせ AS SELECT '置いた説明の HTML の中身: 合格' AS 文;
