-- 目的: 画面の見た目の現状調査結果.json を、古い形か、形のファイルに合うか、引用の番号が引用の一覧と合うか、引用がプロジェクトのファイルのその行にあるかで確かめ、引用の文を元の場所に戻した形にする
-- 使い方: 決まりの「-- 先に:」で読む。値 調査結果(JSON の道。ないときは、値 元 か 結果 のフォルダの 画面の見た目の現状調査結果.json)、プロジェクト(引用の基準のフォルダ。ないか空のときは、引用を確かめない)、スキルのフォルダ(references/ の形のファイルを読む)
-- 出すもの: 1 行の表「調査」。中身(JSON。読めないときは NULL)、古い形({reason, next} か NULL)、形({code, lines}。古い形のときは NULL)、番号の外れと引用の外れ(文の配列)、戻した形(古いか、形か番号に外れるときは NULL)。止めるかは、読む側の決まりが決める
CREATE TABLE 調査の引 AS SELECT 道, 案件, スキル, 読み解く(全文(道)) j FROM (SELECT ifnull(max(iif(名前 = '調査結果', 値, NULL)), 道(ifnull(max(iif(名前 = '元', 値, NULL)), max(iif(名前 = '結果', nullif(値, ''), NULL))), '画面の見た目の現状調査結果.json')) 道, max(iif(名前 = 'プロジェクト', 値, NULL)) 案件, max(iif(名前 = 'スキルのフォルダ', 値, NULL)) スキル FROM 値);
CREATE TABLE 調査の古 AS SELECT group_concat(t, 'と、' ORDER BY i) 欠 FROM (
  SELECT 1 i, '欄「引用の一覧」' t FROM 調査の引 WHERE json_type(j) = 'object' AND json_type(j, '$.引用の一覧') IS NULL
  UNION ALL SELECT 2, '「調べた範囲」の「ファイル」の項目の欄「id」か「内容の番号」' FROM 調査の引 WHERE json_type(j) = 'object' AND json_type(j, '$.調べた範囲.ファイル') = 'array' AND EXISTS(SELECT 1 FROM json_each(j, '$.調べた範囲.ファイル') x WHERE x.type = 'object' AND (json_type(x.value, '$.id') IS NULL OR json_type(x.value, '$.内容の番号') IS NULL))
  UNION ALL SELECT 3, '「画面に出た部品」の「見た目の種類」の項目の欄「id」か「内容の番号」' FROM 調査の引 WHERE json_type(j) = 'object' AND json_type(j, '$.画面の測定.画面に出た部品') = 'array' AND EXISTS(SELECT 1 FROM json_each(j, '$.画面の測定.画面に出た部品') u, json_each(iif(u.type = 'object' AND json_type(u.value, '$.見た目の種類') = 'array', u.value -> '見た目の種類', '[]')) x WHERE x.type = 'object' AND (json_type(x.value, '$.id') IS NULL OR json_type(x.value, '$.内容の番号') IS NULL)));
CREATE TABLE 調査の形 AS SELECT CASE WHEN (SELECT 欠 FROM 調査の古) IS NULL AND ifnull(道, '') <> '' THEN 形の外れ(スキル || '/references/画面の見た目の現状調査結果.schema.json', 道) END 形 FROM 調査の引;
CREATE TABLE 調査の良 AS SELECT j FROM 調査の引, 調査の形 WHERE 形 ->> 'code' = 0;
-- 引用を番号で指す場所。引用の一覧の並びは、この順(値、CSS の変数、部品、外の読み込み、保留、測った画面の利用者の根拠)で決まる
CREATE TABLE 調査の所(番 INTEGER PRIMARY KEY, 類 INTEGER, a, b INTEGER, c INTEGER, o TEXT);
INSERT INTO 調査の所(類, a, b, c, o) SELECT 1, k.key, e.key, x.key, x.value FROM 調査の良, json_each(j, '$.値') k, json_each(k.value) e, json_each(e.value, '$.出現') x ORDER BY k.id, e.key, x.key;
INSERT INTO 調査の所(類, b, o) SELECT 2, x.key, x.value FROM 調査の良, json_each(j, '$.CSS変数') x ORDER BY x.key;
INSERT INTO 調査の所(類, b, c, o) SELECT 3, e.key, x.key, x.value FROM 調査の良, json_each(j, '$.部品') e, json_each(e.value, '$.出現') x ORDER BY e.key, x.key;
INSERT INTO 調査の所(類, b, o) SELECT 4, x.key, x.value FROM 調査の良, json_each(j, '$.外部.読み込み') x ORDER BY x.key;
INSERT INTO 調査の所(類, b, o) SELECT 5, x.key, x.value FROM 調査の良, json_each(j, '$.保留') x ORDER BY x.key;
INSERT INTO 調査の所(類, b, o) SELECT 6, x.key, x.value -> '$.利用者.根拠' FROM 調査の良, json_each(j, '$.画面の測定.測った画面') x WHERE json_type(x.value, '$.利用者.根拠') = 'object' ORDER BY x.key;
CREATE TABLE 調査の引用 AS SELECT id, f, n, q, min(k) OVER (PARTITION BY id) 初 FROM (SELECT key k, value ->> 'id' id, value ->> 'ファイル' f, value ->> '行' n, value ->> '引用' q, row_number() OVER (PARTITION BY value ->> 'id' ORDER BY key DESC) 後 FROM 調査の良, json_each(j, '$.引用の一覧')) WHERE 後 = 1;
UPDATE 調査の引用 SET 初 = (SELECT min(x.key) FROM 調査の良, json_each(j, '$.引用の一覧') x WHERE x.value ->> 'id' = 調査の引用.id) WHERE (SELECT count(*) FROM 調査の引用) < (SELECT json_array_length(j, '$.引用の一覧') FROM 調査の良);
CREATE UNIQUE INDEX 調査の引用の鍵 ON 調査の引用(id);
CREATE TABLE 調査の指 AS SELECT 番, i.key k, i.value id, f, n, q, first_value(f) OVER w 初f, first_value(n) OVER w 初n, lag(n) OVER w 前n FROM 調査の所, json_each(o, '$.引用の番号') i LEFT JOIN 調査の引用 u ON u.id = i.value WINDOW w AS (PARTITION BY 番 ORDER BY i.key);
CREATE INDEX 調査の指の鍵 ON 調査の指(番);
CREATE INDEX 調査の指の番号 ON 調査の指(id);
CREATE TABLE 調査の番外 AS SELECT 0 a, 番 b, '引用の番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(o, '$.引用の番号')) || 訳 t FROM (SELECT 番, o, CASE
    WHEN EXISTS(SELECT 1 FROM 調査の指 x WHERE x.番 = s.番 AND f IS NULL) THEN ' が、引用の一覧の id にない'
    WHEN EXISTS(SELECT 1 FROM 調査の指 x WHERE x.番 = s.番 AND k > 0 AND (f <> 初f OR n <= 前n)) THEN ' が、同じファイルの行の順に並ばない'
    WHEN 類 = 5 AND EXISTS(SELECT 1 FROM 調査の指 x WHERE x.番 = s.番 AND k = 0 AND (f <> o ->> 'ファイル' OR n <> o ->> '行')) THEN ' のファイルと行が、保留 ' || (o ->> '何が') || ' のファイルと行と違う' END 訳 FROM 調査の所 s) WHERE 訳 IS NOT NULL
  UNION ALL SELECT 1, 初, '引用の一覧の ' || id || ' を、どの項目も指さない' FROM 調査の引用 WHERE id NOT IN (SELECT id FROM 調査の指)
  UNION ALL SELECT 2, 0, '引用の一覧の id が重なる' FROM 調査の良 WHERE json_array_length(j, '$.引用の一覧') <> (SELECT count(*) FROM 調査の引用);
-- 引用がその行にあるか。空白の並びは 1 つにそろえて比べる。UTF-8 で外れた引用は、調べるスキルと同じく、Shift_JIS でも読んで見直す
CREATE TABLE 調査の引外 AS SELECT i, f, n, q, 種 FROM (SELECT *, CASE WHEN そろえ(q) = '' THEN 3 WHEN 全文(p) IS NULL THEN 4 WHEN n > 行の数(p) THEN 5 WHEN instr(そろえ(行の文(p, n)), そろえ(q)) = 0 THEN 6 END 種
  FROM (SELECT x.key i, x.value ->> 'ファイル' f, x.value ->> '行' n, x.value ->> '引用' q, CASE WHEN substr(x.value ->> 'ファイル', 1, 1) = '/' THEN x.value ->> 'ファイル' WHEN substr(つなぐ(案件, x.value ->> 'ファイル') || '/', 1, length(解く(案件)) + 1) = 解く(案件) || '/' THEN つなぐ(案件, x.value ->> 'ファイル') ELSE '' END p FROM 調査の良, 調査の引, json_each(調査の良.j, '$.引用の一覧') x WHERE ifnull(案件, '') <> '')) WHERE 種 IS NOT NULL;
CREATE TABLE 調査の別読み AS SELECT f, 分ける(字コードの全文(つなぐ(案件, f)), '\r?\n') t FROM (SELECT DISTINCT f FROM 調査の引外 WHERE 種 IN (3, 6)), 調査の引;
DELETE FROM 調査の引外 WHERE 種 IN (3, 6) AND instr((SELECT ifnull(t ->> (n - 1), '') FROM 調査の別読み y WHERE y.f = 調査の引外.f), q) > 0;
-- 引用の文を、番号が指す行から元の場所に戻す。間の行がないときは、空の行を入れる
CREATE TABLE 調査の戻 AS SELECT 番, 類, a, b, c, CASE WHEN f IS NULL THEN json_set(json_remove(o, '$.引用の番号'), '$.引用', '') ELSE json_set(json_remove(o, '$.引用の番号'), '$.ファイル', f, '$.行', n, '$.引用', t) END v
  FROM 調査の所 s LEFT JOIN (SELECT 番, max(初f) f, max(初n) n, group_concat(ifnull(replace(hex(zeroblob(n - 前n)), '00', char(10)), '') || q, '' ORDER BY k) t FROM 調査の指 GROUP BY 番) USING (番) WHERE NOT EXISTS(SELECT 1 FROM 調査の番外);
CREATE INDEX 調査の戻の鍵 ON 調査の戻(類, a, b);
CREATE TABLE 調査 AS SELECT 道, 調査の引.j 中身,
  (SELECT json_object('reason', iif(substr(スキル, 1, 1) = '/', 道, replace(道, char(92), '/')) || ' は、古い形の画面の見た目の現状調査結果である(' || 欠 || 'がない)。', 'next', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。') FROM 調査の古 WHERE 欠 IS NOT NULL) 古い形,
  形, (SELECT json_group_array(t ORDER BY a, b) FROM 調査の番外) 番号の外れ,
  (SELECT json_group_array('/引用の一覧/' || i || '/' || CASE 種 WHEN 3 THEN '引用: 引用の欄がないか、空。直し方: 行にある文を書く' WHEN 4 THEN 'ファイル: ファイル ' || f || ' がない。直し方: パスを直す' WHEN 5 THEN '行: ' || f || ' は ' || CAST(行の数(iif(substr(f, 1, 1) = '/', f, つなぐ(案件, f))) AS INTEGER) || ' 行で、' || n || ' 行がない。直し方: 行の番号を直す' ELSE '引用: ' || f || ' の ' || n || ' 行に引用がない。直し方: 行の番号か引用を直す' END ORDER BY i) FROM 調査の引外) 引用の外れ,
  (SELECT json_set(json_remove(j, '$.引用の一覧'),
      '$.値', json((SELECT json_group_object(key, json(w) ORDER BY id) FROM (SELECT k.key, k.id, (SELECT json_group_array(json_set(e.value, '$.出現', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 t WHERE 類 = 1 AND a = k.key AND b = e.key))) ORDER BY e.key) FROM json_each(k.value) e) w FROM json_each(j, '$.値') k))),
      '$.CSS変数', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 WHERE 類 = 2)),
      '$.部品', json((SELECT json_group_array(json_set(e.value, '$.出現', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 t WHERE 類 = 3 AND a IS NULL AND b = e.key))) ORDER BY e.key) FROM json_each(j, '$.部品') e)),
      '$.外部.読み込み', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 WHERE 類 = 4)),
      '$.保留', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 WHERE 類 = 5))) FROM 調査の良 WHERE NOT EXISTS(SELECT 1 FROM 調査の番外)) 戻した形 FROM 調査の引, 調査の形;
UPDATE 調査 SET 戻した形 = json_set(戻した形, '$.画面の測定.測った画面', json((SELECT json_group_array(iif(v IS NULL, json(e.value), json_set(e.value, '$.利用者.根拠', json(v))) ORDER BY e.key) FROM json_each(戻した形, '$.画面の測定.測った画面') e LEFT JOIN 調査の戻 ON 類 = 6 AND b = e.key))) WHERE json_type(戻した形, '$.画面の測定.測った画面') = 'array';
