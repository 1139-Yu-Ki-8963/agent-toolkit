-- 書いた場所の JSON を読み直した中身と、確かめの間に元の JSON が変わっていないかを決める。test-data.mjs の place が judgeSync で読む
-- 入力は 場所、書いた(読み直した中身)、期待、元、前(確かめの前の中身)、後。比べる中身の 4 つは JSON の字。外れがない欄は NULL
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('場所'), ('書いた'), ('期待'), ('元'), ('前'), ('後');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE v AS SELECT max(値) FILTER (WHERE 名前 = '場所') AS 場所, max(値) FILTER (WHERE 名前 = '書いた') AS 書いた,
  max(値) FILTER (WHERE 名前 = '期待') AS 期待, max(値) FILTER (WHERE 名前 = '元') AS 元,
  max(値) FILTER (WHERE 名前 = '前') AS 前, max(値) FILTER (WHERE 名前 = '後') AS 後 FROM 値;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '外れ', json_object(
    '中身', CASE WHEN 書いた IS NOT 期待 THEN 場所 || ': 中身が、元の JSON の絶対パスを持つ 1 欄の JSON でない' END,
    '元', CASE WHEN 前 IS NOT 後 THEN 元 || ': 確かめの間に、元の JSON が変わった' END) FROM v;
