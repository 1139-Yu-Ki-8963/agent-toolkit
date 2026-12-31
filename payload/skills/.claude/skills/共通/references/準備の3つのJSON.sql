-- テストケースの場所、テストデータの計画、突き合わせの、行をまたぐ合否(形は同じ名前の .schema.json が決める)。setting-up-e2e-test-data の test-data.mjs が judgeSync で読む。人が打つときは、確かめる.mjs に渡す
CREATE TABLE 行 AS SELECT t.key AS 表, x.key AS i, x.value AS o
  FROM ファイル f, json_each(CASE WHEN json_type(f.中身) = 'object' THEN f.中身 ELSE '{}' END) t, json_each(CASE WHEN t.type = 'array' THEN t.value ELSE '[]' END) x WHERE f.名前 = '中身' AND x.type = 'object';
CREATE TABLE 外れ(場所 TEXT, 理由 TEXT);
INSERT INTO 外れ SELECT '(全体).' || a.表, 'ID ' || 表示(a.o -> '$.ID') || ' が重複している' FROM 行 a
  WHERE a.表 IN ('行', '保留にした行') AND EXISTS (SELECT 1 FROM 行 b WHERE b.表 = a.表 AND b.i < a.i AND ifnull(b.o -> '$.ID', 'u') = ifnull(a.o -> '$.ID', 'u'));
INSERT INTO 外れ SELECT '(全体).' || a.表 || '[' || a.i || '].ID', '行にない ID: ' || 表示(a.o -> '$.ID') FROM 行 a
  WHERE a.表 IN ('保留にした行', '作らない理由') AND EXISTS (SELECT 1 FROM ファイル WHERE json_type(中身, '$."行"') = 'array')
    AND NOT EXISTS (SELECT 1 FROM 行 b WHERE b.表 = '行' AND ifnull(b.o -> '$.ID', 'u') = ifnull(a.o -> '$.ID', 'u'));
INSERT INTO 外れ SELECT '(全体).テストケースの JSON', '絶対パスでない: ' || (中身 ->> '$."テストケースの JSON"') FROM ファイル
  WHERE json_type(中身, '$."テストケースの JSON"') = 'text' AND NOT 空か(中身 ->> '$."テストケースの JSON"') AND NOT (中身 ->> '$."テストケースの JSON"') REGEXP '^(/|[A-Za-z]:[\\/]|\\)';
-- 種類は、2 つ以上を「、」で並べる
CREATE TABLE 種類 AS SELECT a.i, p.key AS k, p.value AS v FROM 行 a, json_each(分ける(a.o ->> '$."種類"', '、')) p
  WHERE a.表 = '行' AND json_type(a.o, '$."種類"') = 'text' AND NOT 空か(a.o ->> '$."種類"');
INSERT INTO 外れ SELECT '(全体).行[' || i || '].種類', '決まった値(一致、値を決めていない、できない、不一致。2 つ以上は「、」で並べる)の外: ' || json_quote(v)
  FROM 種類 WHERE v NOT IN ('一致', '値を決めていない', 'できない', '不一致');
INSERT INTO 外れ SELECT '(全体).行[' || i || '].種類', '種類 ' || v || ' が重複している' FROM 種類 a WHERE EXISTS (SELECT 1 FROM 種類 b WHERE b.i = a.i AND b.k < a.k AND b.v = a.v);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, '値を直す', 1 FROM 外れ;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身');
