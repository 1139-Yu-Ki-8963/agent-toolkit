-- adjust-*.sql の共通。使う決まりは、表「読むもの」に、一時フォルダから読むファイルと、要るかと、中止の「理由」の頭を入れる
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読むもの(順 INTEGER, 名 TEXT, 要る INTEGER);
CREATE TABLE 中止の語(何 TEXT);
CREATE VIEW 一時(d) AS SELECT 値 FROM 値 WHERE 名前 = 'tmp' AND 値 <> '';
CREATE VIEW 道(順, 名, 要る, p) AS SELECT 順, 名, 要る, rtrim(d, '/') || '/' || 名 FROM 読むもの, 一時;
CREATE VIEW 本(名, j) AS SELECT 名, CASE WHEN json_valid(全文(p)) THEN json(全文(p)) END FROM 道 WHERE 在るか(p);
CREATE VIEW 読めない(順, 理由) AS
  SELECT 順, 名 || ' がない(' || p || ')' FROM 道 WHERE 要る AND NOT 在るか(p)
  UNION ALL SELECT 順, 名 || ' を JSON として読めない' FROM 道 WHERE 在るか(p) AND NOT COALESCE(json_valid(全文(p)), 0);
CREATE VIEW 呼び(順, 理由) AS SELECT 0, '引数が、' || 何 || 'の決まりの使い方に合わない' FROM 中止の語
  WHERE NOT EXISTS (SELECT 1 FROM 一時) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り' OR (名前 NOT GLOB '*[^-A-Za-z0-9_]*' AND 名前 <> 'tmp'));
