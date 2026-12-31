-- 画面の見た目の現状調査結果の、古い形の欄、引用の番号の外れ、引用の行の外れを決める。inventory-file.mjs が、judgeSync で動かす
-- データ(調査結果の中身)を渡すと、出す物の 欄(前の版の形が持たない欄の名前)を返す。引用も=1 の値を足すと、出す物の 外れ(引用の番号の外れ)も返す
-- 外れの行(つながりの確かめの外れの行の字の配列)を渡すと、出す物の 見直す(同じ並びで、Shift_JIS でも読んで見直す行は引用の一覧の何番目か、ほかは null)を返す
-- 行(外れの行と同じ並びの配列。見直す行は {引用, 行の文}、ほかは {})を渡すと、出す物の 残る(Shift_JIS で読んでも引用がない行と、見直さない行の番号)と 終了(残る行があれば 1、なければ 0)を返す。引用と行の文は、呼ぶ側が 1 符号単位ずつの 16 進にする
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 票 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = 'データ' AND json_type(中身) = 'object';

-- 前の版の形が持たない欄。番号のない項目は、欄 id と 内容の番号 のどちらかを持たないオブジェクト
CREATE VIEW ファイルの項目(v) AS SELECT CASE e.type WHEN 'object' THEN e.value END FROM 票, json_each(d, '$.調べた範囲.ファイル') e WHERE json_type(d, '$.調べた範囲.ファイル') = 'array';
CREATE VIEW 見た目の項目(v) AS SELECT CASE k.type WHEN 'object' THEN k.value END FROM 票, json_each(d, '$.画面の測定.画面に出た部品') u, json_each(CASE u.type WHEN 'object' THEN u.value ELSE '{}' END, '$.見た目の種類') k
  WHERE json_type(d, '$.画面の測定.画面に出た部品') = 'array' AND json_type(CASE u.type WHEN 'object' THEN u.value ELSE '{}' END, '$.見た目の種類') = 'array';
CREATE TABLE 欄(n INTEGER, 名 TEXT);
INSERT INTO 欄 SELECT 1, '欄「引用の一覧」' FROM 票 WHERE NOT EXISTS (SELECT 1 FROM json_each(d) WHERE key = '引用の一覧');
INSERT INTO 欄 SELECT 2, '「調べた範囲」の「ファイル」の項目の欄「id」か「内容の番号」' WHERE EXISTS (SELECT 1 FROM ファイルの項目 WHERE v IS NOT NULL AND (json_type(v, '$.id') IS NULL OR json_type(v, '$.内容の番号') IS NULL));
INSERT INTO 欄 SELECT 3, '「画面に出た部品」の「見た目の種類」の項目の欄「id」か「内容の番号」' WHERE EXISTS (SELECT 1 FROM 見た目の項目 WHERE v IS NOT NULL AND (json_type(v, '$.id') IS NULL OR json_type(v, '$.内容の番号') IS NULL));

-- 引用を指す場所を、引用の一覧の並びを決める順(値、CSS の変数、部品、外部の読み込み、保留、画面の利用者の根拠)で並べる
CREATE TABLE 対象 AS SELECT d FROM 票 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '引用も');
CREATE TABLE 場所(o TEXT, 保留 INTEGER);
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.値') k, json_each(k.value) e, json_each(e.value, '$.出現') p ORDER BY k.id, e.key, p.key;
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.CSS変数') p ORDER BY p.key;
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.部品') e, json_each(e.value, '$.出現') p ORDER BY e.key, p.key;
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.外部.読み込み') p ORDER BY p.key;
INSERT INTO 場所 SELECT p.value, 1 FROM 対象, json_each(d, '$.保留') p ORDER BY p.key;
INSERT INTO 場所 SELECT json_extract(p.value, '$.利用者.根拠'), 0 FROM 対象, json_each(d, '$.画面の測定.測った画面') p WHERE json_type(p.value, '$.利用者.根拠') = 'object' ORDER BY p.key;
CREATE TABLE 引用 AS SELECT key AS k, value ->> '$.id' AS id, value ->> '$.ファイル' AS f, value ->> '$.行' AS l FROM 対象, json_each(d, '$.引用の一覧');
-- 同じ id が 2 件以上あるときは、後の 1 件を引く
CREATE TABLE 引く AS SELECT id, f, l, max(k) AS k FROM 引用 GROUP BY id;
CREATE TABLE 指し AS SELECT s.rowid AS n, i.key AS i, i.value AS id, q.k IS NULL AS ない, q.f, q.l FROM 場所 s, json_each(s.o, '$.引用の番号') i LEFT JOIN 引く q ON q.id = i.value;
CREATE VIEW 番号の外れ(n, 文) AS SELECT s.rowid, '引用の番号 ' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(s.o, '$.引用の番号')), '') || CASE
  WHEN EXISTS (SELECT 1 FROM 指し x WHERE x.n = s.rowid AND x.ない) THEN ' が、引用の一覧の id にない'
  WHEN EXISTS (SELECT 1 FROM 指し a JOIN 指し b ON b.n = a.n AND b.i = a.i - 1, 指し z ON z.n = a.n AND z.i = 0 WHERE a.n = s.rowid AND (a.f IS NOT z.f OR a.l <= b.l)) THEN ' が、同じファイルの行の順に並ばない'
  WHEN s.保留 AND EXISTS (SELECT 1 FROM 指し z WHERE z.n = s.rowid AND z.i = 0 AND (z.f IS NOT s.o ->> '$.ファイル' OR z.l IS NOT s.o ->> '$.行')) THEN ' のファイルと行が、保留 ' || ifnull(s.o ->> '$.何が', 'undefined') || ' のファイルと行と違う'
END FROM 場所 s;
CREATE TABLE 外(g INTEGER, n INTEGER, 文 TEXT);
INSERT INTO 外 SELECT 1, n, 文 FROM 番号の外れ WHERE 文 IS NOT NULL;
INSERT INTO 外 SELECT 2, min(k), '引用の一覧の ' || id || ' を、どの項目も指さない' FROM 引用 WHERE id NOT IN (SELECT id FROM 指し) GROUP BY id;
INSERT INTO 外 SELECT 3, 0, '引用の一覧の id が重なる' WHERE (SELECT count(*) <> count(DISTINCT id) FROM 引用);

-- つながりの確かめの外れの行のうち、「/引用の一覧/<何番目か>/引用: 」で始まる行だけを見直す
CREATE VIEW 見直す(n, i) AS SELECT e.key, CASE WHEN e.value REGEXP '^/引用の一覧/[0-9]+/引用: ' THEN CAST(substr(e.value, length('/引用の一覧/') + 1) AS INTEGER) END
  FROM ファイル, json_each(中身) e WHERE 名前 = '外れの行';

-- つながりの確かめは UTF-8 だけを読むので、引用がないとした行を、呼ぶ側が Shift_JIS でも読んだ行の文で見直す
CREATE VIEW 残る(n) AS SELECT e.key FROM ファイル, json_each(中身) e WHERE 名前 = '行' AND (e.value ->> '$.行の文' IS NULL OR (e.value ->> '$.引用' <> '' AND instr(e.value ->> '$.行の文', e.value ->> '$.引用') = 0));

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '欄', json_group_array(名 ORDER BY n) FROM 欄
  UNION ALL SELECT '外れ', json_group_array(文 ORDER BY g, n) FROM 外
  UNION ALL SELECT '残る', json_group_array(n ORDER BY n) FROM 残る
  UNION ALL SELECT '終了', EXISTS (SELECT 1 FROM 残る)
  UNION ALL SELECT '見直す', json_group_array(i ORDER BY n) FROM 見直す;
