-- スクリプトが結果のフォルダに直接書いた .gitignore と報告の HTML があり、空でなく、HTML が最後まで書かれていること。値: 結果=<結果のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('結果');
CREATE TABLE 道 AS SELECT n.column1 順, n.column2 name, rtrim(値, '/') || '/' || n.column2 p FROM 値, (VALUES (1, '.gitignore'), (2, '画面の見た目の現状調査結果.html')) n WHERE 名前 = '結果';
CREATE TABLE 中 AS SELECT 順, name, p, CASE WHEN ファイルか(p) THEN 刈る(coalesce(全文(p), '')) END body FROM 道;
CREATE TABLE 外れ AS SELECT 順, CASE WHEN body IS NULL THEN p || ' がない' WHEN body = '' THEN p || ' が空である' ELSE p || ' が、最後の </html> まで書かれていない' END t
  FROM 中 WHERE body IS NULL OR body = '' OR (順 = 2 AND substr(body, -7) <> '</html>');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '結果のフォルダに書いたファイルが、確かめに外れた(' || group_concat(t, '。') || ')。', '結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。', 1
  FROM (SELECT t FROM 外れ ORDER BY 順) HAVING count(*) > 0;
CREATE VIEW 知らせ AS SELECT '確かめた: ' || p AS 文 FROM 道 WHERE 順 = 2;
