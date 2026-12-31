-- 先に: adjust-common.sql
-- adjust.json、items.json の others、adapter-notes.json、kit-rows.json、kit-db.json、values.json から、合わせた所の 1 行ずつを draft.json の adjusted に書く
-- kit-db.json の一意の列のうち項目の列は、共通の部品が、重なる値の末尾を行ごとの番号に置き換えて入れるので、合わせた所に載せる。目印の列がなく、主キーの控えで点検用の行を見分けたときも、合わせた所に載せる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/adjust-summary.sql tmp:=<一時フォルダ>
-- 終了: 0 は書いた。2 は読めないファイルか引数の誤り
INSERT INTO 中止の語 VALUES ('合わせた所を書く');
INSERT INTO 読むもの VALUES (1, 'draft.json', 1), (2, 'adjust.json', 0), (3, 'items.json', 0), (4, 'adapter-notes.json', 0), (5, 'kit-rows.json', 0), (6, 'kit-db.json', 0), (7, 'values.json', 0);
CREATE VIEW J AS SELECT (SELECT j FROM 本 WHERE 名 = 'draft.json') AS d, (SELECT j FROM 本 WHERE 名 = 'adjust.json') AS a, (SELECT j FROM 本 WHERE 名 = 'items.json') AS it, (SELECT j FROM 本 WHERE 名 = 'adapter-notes.json') AS n,
  (SELECT j FROM 本 WHERE 名 = 'kit-rows.json') AS k, (SELECT j FROM 本 WHERE 名 = 'kit-db.json') AS db, (SELECT j FROM 本 WHERE 名 = 'values.json') AS v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '合わせた所', '合わせた所を下書きに書けない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2
  FROM (SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない UNION ALL SELECT 10, 'draft.json がオブジェクトでない' FROM J WHERE d IS NOT NULL AND json_type(d) <> 'object') ORDER BY 順;
CREATE VIEW 名(n) AS SELECT e.value ->> '$.name' FROM J, json_each(J.it, '$.items') e WHERE json_type(J.it, '$.items') = 'array' AND e.type = 'object';
CREATE VIEW 値の名(n) AS SELECT c.key FROM J, json_each(J.v, '$.sets') s, json_each(CASE WHEN s.type = 'array' THEN s.value ELSE '[]' END) r, json_each(CASE WHEN r.type = 'object' THEN r.value ELSE '{}' END) c WHERE json_type(J.v, '$.sets') = 'object';
CREATE VIEW 控え分け(yes) AS SELECT 1 FROM J WHERE json_type(k, '$.marks') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(J.k, '$.marks') m WHERE m.type = 'object' AND json_type(m.value, '$.name') = 'text' AND 刈る(m.value ->> '$.name') <> ''
  AND m.value ->> '$.name' NOT IN (SELECT n FROM 名 WHERE n IS NOT NULL UNION ALL SELECT n FROM 値の名));
CREATE VIEW 部(side, p, 呼) AS
  SELECT 'child', CASE WHEN json_type(k, '$.child') = 'object' THEN k -> '$.child' END, '子の表' FROM J
  UNION ALL SELECT 'parent', CASE WHEN json_type(k, '$.parent') = 'object' THEN k -> '$.parent' END, '親の表' FROM J;
CREATE VIEW 表名(side, t) AS SELECT side, CASE WHEN json_type(p, '$.table') = 'text' AND 刈る(p ->> '$.table') <> '' THEN p ->> '$.table' ELSE 呼 END FROM 部;
CREATE VIEW 主列(n) AS SELECT e.key FROM J, json_each(J.k, '$.columns') e WHERE json_type(J.k, '$.columns') = 'object' AND e.type = 'object' AND json_type(e.value, '$.primaryKey') = 'true';
CREATE VIEW 子列(n) AS SELECT e.key FROM J, json_each(J.k, '$.child.row') e WHERE json_type(J.k, '$.child') = 'object' AND json_type(J.k, '$.child.row') = 'object';
CREATE VIEW 鍵列(side, c, i) AS SELECT 部.side, e.key, e.id FROM 部, json_each(部.p, '$.row') e WHERE json_type(部.p, '$.row') = 'object'
  AND CASE WHEN 部.side = 'child' THEN e.key IN (SELECT n FROM 主列)
    ELSE COALESCE(部.p ->> '$.table', 'undefined') || '__' || e.key IN (SELECT n FROM 主列) OR (e.key NOT IN (SELECT n FROM 子列) AND e.key IN (SELECT n FROM 主列)) END;
CREATE VIEW 鍵(side, way, o) AS SELECT s.side, CASE J.a ->> ('$.keys.' || s.side) WHEN 'mark' THEN '目印と番号の文字' WHEN 'max' THEN '今ある最大の番号の次からの番号' END, s.o FROM J, (SELECT 'child' AS side, 1 AS o UNION ALL SELECT 'parent', 2) s WHERE json_type(J.a, '$.keys') = 'object';
CREATE VIEW 一意(o, i, side, c) AS
  SELECT 1, e.key, 'child', e.value ->> '$.column' FROM J, json_each(J.db, '$.child.unique') e WHERE json_type(J.db, '$.child') = 'object' AND json_type(J.db, '$.child.unique') = 'array' AND e.type = 'object' AND json_type(e.value, '$.column') = 'text' AND 刈る(e.value ->> '$.column') <> ''
  UNION ALL SELECT 2, e.key, 'parent', e.value ->> '$.column' FROM J, json_each(J.db, '$.parent.unique') e WHERE json_type(J.db, '$.parent') = 'object' AND json_type(J.db, '$.parent.unique') = 'array' AND e.type = 'object' AND json_type(e.value, '$.column') = 'text' AND 刈る(e.value ->> '$.column') <> '';
CREATE VIEW 親の短い名(s) AS SELECT (SELECT value FROM json_each(分ける(db ->> '$.parent.table', '\.')) ORDER BY key DESC LIMIT 1) FROM J;
CREATE VIEW 行(組, i, t) AS
  SELECT 1, 0, '点検用の行の見分け方: 目印を入れられる文字の列が、すべて項目の列か、ないので、入れた行の主キーを控え(work/worst-case/inserted-keys.json)に書いて点検用の行を見分け、その主キーで消した' FROM 控え分け
  UNION ALL SELECT 2, 0, '絞り込みのやり直し: ' || COALESCE(a ->> '$.narrow.tries', 'undefined') || ' 回まで、1 回 ' || 字(round(COALESCE(a ->> '$.narrow.waitMs', 0) / 100.0) / 10) || ' 秒待つ(' || iif(COALESCE(a ->> '$.narrow.reopen', 0) IN (0, ''), '開き直さない', '開き直す') || ')' FROM J WHERE json_type(a, '$.narrow') = 'object'
  UNION ALL SELECT 3, o, '主キーの値の作り方: ' || t || COALESCE('.' || (SELECT c FROM 鍵列 x WHERE x.side = 鍵.side ORDER BY i LIMIT 1), ' の主キー') || ' は' || way FROM 鍵 JOIN 表名 USING (side) WHERE way IS NOT NULL
  UNION ALL SELECT 4, e.key, '値なしの列に入れた値: ' || (SELECT t FROM 表名 WHERE side = iif(e.value ->> '$.side' IS 'child', 'child', 'parent')) || '.' || COALESCE(e.value ->> '$.column', iif(json_type(e.value, '$.column') = 'null', 'null', 'undefined')) FROM J, json_each(J.a, '$.fill') e WHERE json_type(J.a, '$.fill') = 'array' AND e.type = 'object'
  UNION ALL SELECT 5, o * 1000000 + i, '一意の項目の列の値: ' || COALESCE(J.db ->> ('$.' || side || '.table'), 'undefined') || '.' || c || ' は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた' FROM 一意, J
    WHERE CASE WHEN side = 'parent' AND c IN (SELECT n FROM 子列) THEN (SELECT COALESCE(s, 'undefined') FROM 親の短い名) || '__' || c ELSE c END IN (SELECT n FROM 名 WHERE n IS NOT NULL)
  UNION ALL SELECT 6, e.key, '項目にしない見出し: 「' || COALESCE(e.value ->> '$.text', iif(json_type(e.value, '$.text') = 'null', 'null', 'undefined')) || '」(' || COALESCE(e.value ->> '$.reason', iif(json_type(e.value, '$.reason') = 'null', 'null', 'undefined')) || ')' FROM J, json_each(J.it, '$.others') e WHERE json_type(J.it, '$.others') = 'array' AND e.type = 'object'
  UNION ALL SELECT 7, e.key, '記入で合わせた所: ' || COALESCE(e.value ->> '$.file', iif(json_type(e.value, '$.file') = 'null', 'null', 'undefined')) || ' の ' || COALESCE(e.value ->> '$.path', iif(json_type(e.value, '$.path') = 'null', 'null', 'undefined')) || '(' || (SELECT CASE WHEN w = '' OR substr(w, -1) = '。' THEN w ELSE w || '。' END FROM (SELECT 刈る(COALESCE(e.value ->> '$.what', iif(json_type(e.value, '$.what') = 'null', 'null', 'undefined'))) AS w)) || COALESCE(e.value ->> '$.why', iif(json_type(e.value, '$.why') = 'null', 'null', 'undefined')) || ')' FROM J, json_each(J.n, '$.fills') e WHERE json_type(J.n, '$.fills') = 'array' AND e.type = 'object'
  UNION ALL SELECT 8, e.key, 'アダプタで合わせた所: ' || COALESCE(e.value ->> '$.name', iif(json_type(e.value, '$.name') = 'null', 'null', 'undefined')) || '(' || (SELECT CASE WHEN w = '' OR substr(w, -1) = '。' THEN w ELSE w || '。' END FROM (SELECT 刈る(COALESCE(e.value ->> '$.what', iif(json_type(e.value, '$.what') = 'null', 'null', 'undefined'))) AS w)) || COALESCE(e.value ->> '$.why', iif(json_type(e.value, '$.why') = 'null', 'null', 'undefined')) || ')' FROM J, json_each(J.n, '$.hooks') e WHERE json_type(J.n, '$.hooks') = 'array' AND e.type = 'object'
  UNION ALL SELECT 9, e.key, 'アダプタの前に調べたこと: ' || COALESCE(e.value ->> '$.found', iif(json_type(e.value, '$.found') = 'null', 'null', 'undefined')) FROM J, json_each(J.n, '$.checks') e WHERE json_type(J.n, '$.checks') = 'array' AND e.type = 'object';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT rtrim(d, '/') FROM 一時) || '/draft.json', 'json', json(json_set(J.d, '$.adjusted', json((SELECT json_group_array(t ORDER BY 組, i) FROM 行)))))) FROM J
  UNION ALL SELECT '書けない', json_object('理由', '合わせた所を下書きに書けない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT rtrim(d, '/') FROM 一時) || '/draft.json(合わせた所 ' || (SELECT COUNT(*) FROM 行) || ' 件)');
