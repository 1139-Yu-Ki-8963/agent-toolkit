-- テストケースの JSON の引用を探す基準のフォルダを決める。JSON のフォルダから上へたどって、欄「テストベース」の字のファイルがすべてある最初のフォルダとし、なければ(欄の字が 0 件のときも)今のフォルダとする
-- 入力は 道(テストケースの JSON の道。値)と 中身(欄「テストベース」を持つ JSON)。出す物「基準」はフォルダの絶対パス。test-cases.mjs の linkProblems が流す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 底 AS SELECT b.value AS b FROM ファイル, json_each(CASE WHEN json_type(中身, '$."テストベース"') = 'array' THEN 中身 -> '$."テストベース"' ELSE '[]' END) b WHERE 名前 = '中身' AND b.type = 'text';
CREATE TABLE 上(n INTEGER, d TEXT);
INSERT INTO 上 WITH RECURSIVE u(n, d) AS (SELECT 0, 親(解く(値)) FROM 値 WHERE 名前 = '道' UNION ALL SELECT n + 1, 親(d) FROM u WHERE 親(d) <> d) SELECT n, d FROM u;
-- NUL の字を持つ名前のファイルはない。SQL の関数に渡すと字がそこで切れるので、先に外れにする
CREATE VIEW 出す物(名前, 中身) AS SELECT '基準', json_quote(coalesce((SELECT d FROM 上 WHERE EXISTS (SELECT 1 FROM 底) AND NOT EXISTS (SELECT 1 FROM 底 WHERE instr(CAST(b AS BLOB), x'00') > 0 OR NOT 在るか(つなぐ(上.d, b))) ORDER BY n LIMIT 1), 解く('.')));
