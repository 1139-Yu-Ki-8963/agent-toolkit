-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 最終報告.sql
-- 終わり方が「修正まで」のときの最終報告。使い方: node ../共通/scripts/shared/書き出す.mjs ../references/まとめ.sql/最終報告.sql --確かめ 記入=../references/最終報告の記入.schema.json:../references/まとめ.sql/確かめるだけ.sql 記入=<記入のパス>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記入';
CREATE VIEW 番 AS SELECT a.key AS 組, x.key AS k, iif(x.type = 'object', x.value ->> '番号', NULL) AS n FROM 記, json_each('["直した指摘","残った指摘","人が決める件"]') a, json_each(記.v, '$."' || a.value || '"') x;
CREATE VIEW 重なり AS SELECT n FROM 番 b WHERE EXISTS (SELECT 1 FROM 番 p WHERE p.n = b.n AND (p.組, p.k) < (b.組, b.k)) ORDER BY 組, k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '最終報告の記入のパス 1 つを渡していないか、ファイルを読めない' || ifnull('(' || (SELECT 値 FROM 値 WHERE 名前 = '記入の誤り') || ')', '') AS 理由, '最終報告の記入を書いてから、もう一度実行する。' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 記) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 1, '記入', '最終報告の記入が形に合わない(' || (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '記入の外れ') || ')。', '上の欄を直してから、もう一度実行する。', 1
    WHERE EXISTS (SELECT 1 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '記入の外れ')
  UNION ALL SELECT 2, '番号', '番号 ' || (SELECT group_concat(n, '、') FROM 重なり) || ' が、直した指摘、残った指摘、人が決める件の 2 つ以上にある。', '1 つの番号を 1 つの欄だけに書いてから、もう一度実行する。', 1 WHERE EXISTS (SELECT 1 FROM 重なり)
) ORDER BY 順;
CREATE TABLE 章(順 INTEGER, 欄 TEXT, 形 TEXT);
INSERT INTO 章 VALUES (1, '直した指摘', '- {番号}. {題}(調べ直しの結果: {調べ直しの結果})'), (2, '残った指摘', '- {番号}. {題}。理由: {理由}'), (3, '新しく出た指摘', '- {番号}. {題}。理由: {理由}'),
  (4, '人が決める件', '- {番号}. {題}。理由: {理由}'), (5, '写真で確かめていない画面', '- {画面}。理由: {理由}'), (6, '調べていない基準', '- {基準}。続けて調べるときの頼み方: {頼み方}'), (7, 'レポート', '- {名前}: {パス}');
CREATE VIEW 行(順, k, 文) AS
  SELECT 0, 0, '**修正の最終報告**' UNION ALL SELECT 0, 1, '調べた基準: ' || (v ->> '調べた基準') FROM 記
  UNION ALL SELECT 順, -1, iif(欄 = '新しく出た指摘', '調べ直しで新しく出た指摘', 欄) || ': ' || iif(json_array_length(v, '$."' || 欄 || '"') > 0, json_array_length(v, '$."' || 欄 || '"') || ' 件', 'なし') FROM 章, 記
  UNION ALL SELECT 順, x.key, replace(replace(replace(replace(replace(replace(replace(replace(replace(形, '{番号}', ifnull(iif(x.type = 'object', x.value ->> '番号', NULL), '')), '{題}', ifnull(iif(x.type = 'object', x.value ->> '題', NULL), '')), '{調べ直しの結果}', ifnull(iif(x.type = 'object', x.value ->> '調べ直しの結果', NULL), '')), '{理由}', ifnull(iif(x.type = 'object', x.value ->> '理由', NULL), '')), '{画面}', ifnull(iif(x.type = 'object', x.value ->> '画面', NULL), '')), '{基準}', ifnull(iif(x.type = 'object', x.value ->> '基準', NULL), '')), '{頼み方}', ifnull(iif(x.type = 'object', x.value ->> '頼み方', NULL), '')), '{名前}', ifnull(iif(x.type = 'object', x.value ->> '名前', NULL), '')), '{パス}', ifnull(iif(x.type = 'object', x.value ->> 'パス', NULL), ''))
    FROM 章, 記, json_each(記.v, '$."' || 章.欄 || '"') x;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文) FROM (SELECT 文 FROM 行 ORDER BY 順, k));
-- ■ 準備の3つのJSON.sql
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
-- ■ 確かめるだけ.sql
-- 書き出す.mjs の --確かめ で、形の外れだけを調べる決まり
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
