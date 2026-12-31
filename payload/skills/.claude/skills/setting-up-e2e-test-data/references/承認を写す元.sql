-- 前の突き合わせの提案のうち、承認を写す元にする行の番号(0 始まり)を出す。test-data.mjs の matching が読む
-- 入力: 元(元のテストケースの JSON の中身)、前(前の突き合わせの写しの中身)
-- 写す元にする行: 元の文が、元の JSON の同じ ID の行にあり(<パスワードの字> は空でない字の並びに当たる)、画面の URL を決めていない提案は、元の JSON でまだ URL が決まっていない
-- 先に: ../../共通/scripts/準備の検査/表の形.sql
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元'), ('前');
INSERT INTO 表の件 SELECT 'ケース', x.key, x.value, 'ケース' FROM ファイル f, json_each(iif(json_type(f.中身, '$."テストケース"') = 'array', f.中身 -> '$."テストケース"', '[]')) x WHERE f.名前 = '元' AND x.type = 'object';
INSERT INTO ファイル(名前, パス, 中身) SELECT 'ケース', '', json_object('行', json((SELECT ifnull(json_group_array(json(行) ORDER BY k), '[]') FROM 表の行 WHERE 名前 = 'ケース')));
-- 前の提案。ID と元の文は字にし、根拠は、ないときと null のときに空とする
CREATE TABLE 前の案 AS SELECT x.key AS i, 表示(x.value -> '$.ID') AS id, 表示(x.value -> '$."元の文"') AS 文, iif(ifnull(json_type(x.value, '$."根拠"'), 'null') = 'null', '', 表示(x.value -> '$."根拠"')) AS 根拠
  FROM ファイル f, json_each(iif(json_type(f.中身, '$."テストケースの修正の提案"') = 'array', f.中身 -> '$."テストケースの修正の提案"', '[]')) x WHERE f.名前 = '前' AND x.type IN ('object', 'array');
-- 同じ ID の最初の行と、その行の字
CREATE TABLE 当たる行 AS SELECT a.i, a.文, a.根拠, s.k, s.字 AS 全, b.前提, b.手順, b.準備, b.種 FROM 前の案 a JOIN 元の字 s ON s.名前 = 'ケース' AND s.k = (SELECT min(k) FROM 元の字 m WHERE m.名前 = 'ケース' AND m.id = a.id) JOIN 始まり b ON b.k = s.k;
-- 元の文の、正規表現の記号をただの字にし、<パスワードの字> を任意の字の並びにした形
CREATE VIEW 文の形 AS SELECT i, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(文, char(92), char(92, 92)), '.', '\.'), '*', '\*'), '+', '\+'), '?', '\?'), '^', '\^'), '$', '\$'), '{', '\{'), '}', '\}'), '(', '\('), ')', '\)'), '|', '\|'), '[', '\['), ']', '\]'), '<パスワードの字>', '.+?') AS 形 FROM 当たる行;
-- 画面の括弧の中(元の文の名前の画面の「(」から最初の「)」の前まで)
CREATE VIEW 括弧の中 AS SELECT i, iif(at = 0, NULL, iif(instr(後, ')') > 0, substr(後, 1, instr(後, ')') - 1), 後)) AS 中 FROM (SELECT i, instr(全, '画面: ' || 文 || '(') AS at, substr(全, instr(全, '画面: ' || 文 || '(') + length('画面: ' || 文 || '(')) AS 後 FROM 当たる行);
-- URL が決まった提案(画面の URL を決めていない提案だけ)
CREATE VIEW 決まった AS SELECT r.i FROM 当たる行 r JOIN 括弧の中 p USING (i) WHERE r.文 <> '' AND instr(r.根拠, 'テストケースが画面の URL を決めていない') = 1 AND CASE
    WHEN r.種 = 'external' THEN NOT EXISTS (SELECT 1 FROM (SELECT value FROM json_each(全部の語('「([^」]*)」', r.手順)) UNION ALL SELECT value FROM json_each(全部の語('URL: ([^。]*)。', r.準備))) WHERE regexp('仮-\d+|<決める値', value))
    WHEN r.種 = 'url' AND regexp('^テストケースが画面の URL を決めていない[(（]外部[::]', r.根拠) THEN NOT regexp('仮-\d+|<決める値', ifnull(全部の語('画面: ([^。]+)。', r.前提) ->> 0, ''))
    ELSE p.中 IS NOT NULL AND regexp('^(https?://|/)', 刈る(p.中)) AND NOT regexp('仮-\d+|<決める値', p.中) END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '写す元', ifnull((SELECT json_group_array(r.i ORDER BY r.i) FROM 当たる行 r JOIN 文の形 f USING (i) WHERE regexp(f.形, r.全) AND r.i NOT IN (SELECT i FROM 決まった)), '[]');
