-- AI が書いた記入の JSON の確かめの共通(使う決まりが「-- 後に:」で流す)。形(references/<種類>.schema.json)、根拠(file と line の行に quote があるか)、決まらない(答えが「決まらない」か)の順で確かめ、外れた回数を <一時フォルダ>/attempts/<種類> に数える
-- 使う決まりが作る物: ビュー 記入(種類, 道, 基準, tmp)(0 行か 1 行。基準は根拠の相対パスの基準で、空は今のフォルダ)と、ビュー 追加の外れ(順, 道, 理由)(形が合ったあとの、その記入だけの確かめ。順は並べられる字)
-- ここが作る物: 表 外れ(n, 道, 理由)、表 決まらない(n, 道)、ビュー 判定(結果 = 合格、外れ、進展なし、決まらない)、確かめの行(n, 行)、確かめられない(理由)、回数を書く(j)、回数の道(p)
-- 根拠の形: { file, line(1 から), quote(その行の字そのまま) }。file、line、text の組は、ファイルとその行があるかだけを確かめ、file は作業フォルダからの相対パスとする
CREATE TABLE 記入の中身 AS SELECT 種類, 基準, tmp, 読み解く(全文(道)) AS j, json(形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 種類 || '.schema.json', 道)) AS 形 FROM 記入;
-- 準備の記入の根拠が secrets/ の下か .env のファイルのときは、ファイルを開かずに、それだけを外れにする(記入の中身を空にして、あとの確かめを止める)
CREATE TABLE 秘密の根拠 AS SELECT id, iif(fullkey = '$', '$', ltrim(substr(fullkey, 2), '.')) AS 道, value ->> '$.file' AS f FROM (SELECT t.id, t.fullkey, t.value FROM 記入の中身, json_tree(j) t WHERE 種類 IN ('kit', 'kit-db') AND t.type = 'object') WHERE json_type(value, '$.file') = 'text' AND regexp('(^|/)secrets/|(^|/)\.env[^/]*$|\.env$', replace(value ->> '$.file', '\', '/'));
UPDATE 記入の中身 SET j = 'null', 形 = '{"code":9}' WHERE EXISTS (SELECT 1 FROM 秘密の根拠);
CREATE VIEW 確かめられない(理由) AS SELECT 形 ->> '$.lines[0]' FROM 記入の中身 WHERE 形 ->> '$.code' = 2 AND j IS NOT NULL;
CREATE TABLE 形の行 AS SELECT j.key AS i, substr(j.value, 1, instr(j.value, ': ') - 1) AS 所, substr(j.value, instr(j.value, ': ') + 2) AS 理由
  FROM 記入の中身, json_each(形, '$.lines') j WHERE 形 ->> '$.code' = 1 AND NOT regexp('must match "(then|else)" schema', j.value);
-- 形の外れの場所(/items/0/draw)を、記入の JSON の道(items[0].draw)にする
CREATE VIEW 形の道(i, 道) AS SELECT f.i, COALESCE((SELECT ltrim(group_concat(CASE WHEN p.value GLOB '[0-9]*' AND NOT p.value GLOB '*[^0-9]*' THEN '[' || p.value || ']' ELSE '.' || replace(replace(p.value, '~1', '/'), '~0', '~') END, '' ORDER BY p.key), '.') FROM json_each(分ける(f.所, '/')) p WHERE p.key > 0 AND p.value <> ''), '$') FROM 形の行 f;
-- 共有の確かめの文を、この記入の文(欄「X」がない、など)にする。request と texts は、共有の文のまま使う。2 つ以上の型を持てる欄は、形のファイルが型を分けて書くので、持てる型を並べる
CREATE TABLE 持てる型(種類, 欄, 型);
INSERT INTO 持てる型 VALUES ('items', '\.(heading|limit)$', 'object か string'), ('items', '\.normalValue\.value$', 'string か number か boolean'), ('kit-db', '^(parent|login|filterColumn)$', 'string か object'),
  ('kit-db', '^login\.(value|lookup\.where\..+)$', 'string か number'), ('kit-db', '\.unique$', 'array か string'), ('kit-db', '\.maxLength$', 'integer か string');
CREATE VIEW 形の外れの文(i, 道, 理由) AS SELECT i, 道, CASE
  WHEN (SELECT 種類 FROM 記入の中身) IN ('request', 'texts') THEN CASE WHEN s LIKE 'must be >= %' THEN substr(s, 12) || ' 以上でない' || substr(理由, length(s) + 1) ELSE 理由 END
  WHEN s = '必須の欄がない' THEN '欄「' || k || '」がない'
  WHEN s = '形にない欄がある' THEN '決まっていない欄「' || k || '」がある'
  WHEN s LIKE '値の型が %' THEN '型が違う(期待: ' || COALESCE((SELECT 型 FROM 持てる型 t, 記入の中身 n WHERE t.種類 = n.種類 AND regexp(t.欄, 道)), substr(s, 6, length(s) - 9)) || ')'
  WHEN s LIKE '値が [%' THEN '選択肢(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(substr(s, 4, length(s) - 11))) || ')のどれでもない'
  WHEN s LIKE '値が "%' THEN '値は「' || (substr(s, 4, length(s) - 7) ->> '$') || '」だけ'
  WHEN s LIKE '文字列が %' THEN CAST(substr(s, 6) AS INTEGER) || ' 文字以上でない'
  WHEN s LIKE '配列の要素が %' THEN CAST(substr(s, 8) AS INTEGER) || ' 件以上でない'
  WHEN s LIKE '値が正規表現 %' THEN '決まった形(' || substr(s, 8, length(s) - 13) || ')でない'
  WHEN s = '値が空' THEN '決まった形(\S)でない'
  WHEN s LIKE 'must be >= %' THEN substr(s, 12) || ' 以上でない'
  WHEN s = 'must NOT be valid' THEN '使えない値'
  WHEN s LIKE 'must NOT have fewer than % properties' THEN '欄を ' || CAST(substr(s, 26) AS INTEGER) || ' 個以上持たない'
  WHEN s = 'boolean schema is false' THEN 'この欄は、ほかの欄と一緒に書けない'
  WHEN s = 'property name must be valid' THEN '欄の名前「' || ((SELECT json_group_array(e.key ORDER BY e.id) FROM 記入の中身, json_each(j, '$.' || 道) e WHERE regexp('[\s''"\\]|^$', e.key)) ->> ('$[' || (SELECT count(*) FROM 形の行 b WHERE b.i < a.i AND b.所 = a.所 AND b.理由 = a.理由) || ']')) || '」が決まった形でない'
  ELSE s END FROM (SELECT f.i, f.所, f.理由, d.道, substr(f.理由, 1, instr(f.理由, '。直し方') - 1) AS s, replace(replace(分ける(f.所, '/') ->> '$[#-1]', '~1', '/'), '~0', '~') AS k FROM 形の行 f JOIN 形の道 d USING (i)) a;
CREATE TABLE 木 AS SELECT t.id, CASE WHEN t.fullkey = '$' THEN '$' ELSE substr(t.fullkey, iif(substr(t.fullkey, 2, 1) = '.', 3, 2)) END AS 道, t.type, t.atom, iif(t.type = 'object', t.value, NULL) AS o FROM 記入の中身, json_tree(j) t WHERE 形 ->> '$.code' = 0;
CREATE TABLE 根拠 AS SELECT id, 道, o ->> '$.file' AS f, o ->> '$.line' AS n, CASE WHEN json_type(o, '$.quote') = 'text' THEN o ->> '$.quote' END AS q, つなぐ(基準, o ->> '$.file') AS p
  FROM 木, 記入の中身 WHERE type = 'object' AND json_type(o, '$.file') = 'text' AND json_type(o, '$.line') = 'integer' AND o ->> '$.line' >= 1 AND (json_type(o, '$.quote') = 'text' OR json_type(o, '$.text') = 'text');
CREATE VIEW 根拠の外れ(id, 道, 理由) AS SELECT id, 道, 理由 FROM (SELECT id, 道, CASE
  WHEN q IS NULL AND regexp('^(/|[A-Za-z]:)|(^|[\\/])\.\.([\\/]|$)', f) THEN 'file「' || f || '」が、作業フォルダからの相対パスでない(絶対パスと「..」は使えない)'
  WHEN 行の数(p) IS NULL THEN 'ファイル ' || f || ' を読めない'
  WHEN n > 行の数(p) THEN f || ' は ' || CAST(行の数(p) AS INTEGER) || ' 行までで、' || n || ' 行目がない'
  WHEN regexp('[\r\n]', q) THEN '引用が 2 行以上にまたがる(1 行の中の文字だけを書く)'
  WHEN instr(行の文(p, n), q) = 0 THEN f || ' の ' || n || ' 行目に引用「' || q || '」がない' END AS 理由 FROM 根拠) WHERE 理由 IS NOT NULL;
CREATE TABLE 外れ(n INTEGER PRIMARY KEY, 道 TEXT, 理由 TEXT);
INSERT INTO 外れ(道, 理由) SELECT 道, '根拠のファイル ' || f || ' が secrets/ の下か .env のファイル(秘密のファイルは開かず、根拠にしない)' FROM 秘密の根拠 ORDER BY id;
INSERT INTO 外れ(道, 理由) SELECT '$', 'JSON として読めない' || iif(種類 = 'texts', '', '(' || substr(行, instr(行, 'を読めない(') + 6, instr(行, ')。直し方: パスと') - instr(行, 'を読めない(') - 6) || ')') FROM (SELECT 種類, 形 ->> '$.lines[0]' AS 行 FROM 記入の中身 WHERE j IS NULL);
INSERT INTO 外れ(道, 理由) SELECT 道, 理由 FROM (SELECT * FROM 形の外れの文 UNION ALL SELECT i + 0.5, 道, '型が違う(期待: object)' FROM 形の外れの文 WHERE 理由 IN ('型が違う(期待: object か string)', '型が違う(期待: string か object)')) GROUP BY 道, 理由 ORDER BY min(i);
INSERT INTO 外れ(道, 理由) SELECT 道, 理由 FROM 根拠の外れ ORDER BY id;
INSERT INTO 外れ(道, 理由) SELECT 道, 理由 FROM 追加の外れ WHERE (SELECT 形 ->> '$.code' FROM 記入の中身) = 0 ORDER BY 順;
CREATE TABLE 決まらない(n INTEGER PRIMARY KEY, 道 TEXT);
INSERT INTO 決まらない(道) SELECT 道 FROM 木 WHERE type = 'text' AND atom = '決まらない' AND NOT EXISTS (SELECT 1 FROM 外れ) ORDER BY id;
-- 外れた回数。3 回目(2 回直しても外れた)は「進展なし」にする。合格したら、使う決まりが 回数の道 を消す
CREATE VIEW 回数の道(p) AS SELECT rtrim(tmp, '/') || '/attempts/' || 種類 FROM 記入の中身;
CREATE VIEW 回数(n) AS SELECT CAST(COALESCE(全文(p), '0') AS INTEGER) + 1 FROM 回数の道;
CREATE VIEW 判定(結果) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN iif(n >= 3, '進展なし', '外れ') WHEN EXISTS (SELECT 1 FROM 決まらない) THEN '決まらない' ELSE '合格' END FROM 回数;
CREATE VIEW 確かめの行(n, 行) AS SELECT n, '外れ: ' || 道 || ': ' || 理由 FROM 外れ UNION ALL SELECT n, '決まらない: ' || 道 FROM 決まらない
  UNION ALL SELECT 1000000, '進展なし: ' || 種類 || ' を 2 回直しても外れた' FROM 記入の中身, 判定 WHERE 結果 = '進展なし';
CREATE VIEW 回数を書く(j) AS SELECT json_object('先', p, '中身', n || char(10)) FROM 回数の道, 回数, 判定 WHERE 結果 IN ('外れ', '進展なし');
