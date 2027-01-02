-- 使い方: node 確かめる.mjs 判定.sql --終了 形=2 --終了 もと=2 形=<形のファイル(JSON Schema)> 結果=<AI の判定の JSON> [もと=<もとの一覧の JSON> 鍵:=<行を対にする欄の名前>]
-- AI の判定の JSON が、形のファイルに合うかの合否。一覧の判定では、もとの一覧の行が 1 回ずつあるかと、引用の欄(形のファイルの description が「引用」の欄)の文が、鍵が同じもとの行にあるかも確かめる。
-- 形のファイルは、登録データから作る形だけを読む(最上位は object か array、各行は object、欄は string か integer と enum、minLength)。ほかの書き方は、判定できない(終了コード 2)
-- 断るのは、確かめる.mjs の表「合格」のトリガー。比べる前に、空白の並びを 1 つにそろえる
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('形'), ('結果');
CREATE TABLE 定(s TEXT, d TEXT, dt TEXT, m TEXT, k TEXT);
INSERT INTO 定 SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '形'), (SELECT 中身 FROM ファイル WHERE 名前 = '結果'),
  json_type((SELECT 中身 FROM ファイル WHERE 名前 = '結果')), (SELECT 中身 FROM ファイル WHERE 名前 = 'もと'), (SELECT 値 FROM 値 WHERE 名前 = '鍵');
CREATE VIEW 一覧か AS SELECT s ->> '$.type' = 'array' AS a FROM 定;
CREATE VIEW 行の形(r) AS SELECT CASE WHEN a THEN ifnull(s -> '$.items', '{}') ELSE s END FROM 定, 一覧か;
CREATE VIEW 欄の形(欄, f) AS SELECT p.key, p.value FROM 行の形, json_each(ifnull(r -> '$.properties', '{}')) p;
-- 結果の行。一覧でない形では、全体が 1 行
CREATE VIEW 行(i, 場, j, t) AS
  SELECT e.key, '結果[' || e.key || ']', e.value, e.type FROM 定, 一覧か, json_each(CASE WHEN a AND dt = 'array' THEN d ELSE '[]' END) e
  UNION ALL SELECT 0, '結果', d, dt FROM 定, 一覧か WHERE NOT a;
CREATE VIEW 値の欄(i, 場, 欄, v, t) AS SELECT r.i, r.場, x.key, x.value, x.type FROM 行 r, json_each(CASE WHEN r.t = 'object' THEN r.j ELSE '{}' END) x;
CREATE VIEW 鍵値(側, i, k) AS
  SELECT '結果', r.i, ifnull(そろえ(CAST(x.v AS TEXT)), '') FROM 行 r LEFT JOIN 定 LEFT JOIN 値の欄 x ON x.i = r.i AND x.欄 = 定.k
  UNION ALL SELECT 'もと', e.key, ifnull(そろえ(CAST((SELECT y.value FROM json_each(CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END) y WHERE y.key = 定.k) AS TEXT)), '')
    FROM 定, 一覧か, json_each(CASE WHEN a AND json_type(m) = 'array' THEN m ELSE '[]' END) e;
CREATE VIEW もとの値(i, 欄, v) AS SELECT e.key, y.key, y.value FROM 定, json_each(CASE WHEN json_type(m) = 'array' THEN m ELSE '[]' END) e, json_each(CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END) y;
CREATE VIEW 引用値(i, 場, 欄, q, 生) AS SELECT v.i, v.場, v.欄, そろえ(CAST(v.v AS TEXT)), CAST(v.v AS TEXT) FROM 値の欄 v JOIN 欄の形 f ON f.欄 = v.欄 WHERE f.f ->> '$.description' = '引用';
-- 拠り所の引用(形のファイルの description が「拠り所の引用」の欄)。元のファイルの文は、引数 元:<元>:=<パス> で受け取る
CREATE VIEW 拠り所値(i, 場, 欄, q, 生, 元, 文, 要る) AS SELECT v.i, v.場, v.欄, そろえ(CAST(v.v AS TEXT)), CAST(v.v AS TEXT), f.f ->> '$.元',
    (SELECT 全文(x.値) FROM 値 x WHERE x.名前 = '元:' || (f.f ->> '$.元')),
    EXISTS (SELECT 1 FROM 値の欄 a, json_each(f.f -> '$.要る答え.値') w WHERE a.i = v.i AND a.欄 = f.f ->> '$.要る答え.欄' AND a.v = w.value)
  FROM 値の欄 v JOIN 欄の形 f ON f.欄 = v.欄 WHERE f.f ->> '$.description' = '拠り所の引用';
-- 引用は、元の文章の 1 行か 1 文の全体と合うときだけ通す。前後と間の空白、文の終わりの句点の有無の違いは許し、句点だけの引用は合わない
-- 表「元の文」は、元の文章ごとの、行、行の中の文、行をつないだときの文。芯は、空白をそろえて、終わりの句点を除いた字
CREATE TABLE 元の文(元 TEXT, 芯 TEXT, PRIMARY KEY (元, 芯)) WITHOUT ROWID;
INSERT OR IGNORE INTO 元の文 WITH 文章(元) AS MATERIALIZED (SELECT CAST(v AS TEXT) FROM もとの値 WHERE v IS NOT NULL UNION SELECT 文 FROM 拠り所値 WHERE 文 IS NOT NULL),
  行ごと(元, 番, 行) AS MATERIALIZED (SELECT 元, l.key, l.value FROM 文章, json_each(分ける(元, '\r?\n')) l),
  つなぎ(元, 行) AS (SELECT 元, (SELECT group_concat(字, '') FROM (SELECT 刈る(行) AS 字 FROM 行ごと r WHERE r.元 = 文章.元 ORDER BY 番)) FROM 文章),
  候補(元, 文) AS (SELECT 元, 行 FROM 行ごと UNION ALL SELECT x.元, s.value FROM (SELECT 元, 行 FROM 行ごと UNION ALL SELECT 元, 行 FROM つなぎ) x, json_each(分ける(x.行, '(?<=[。！？])')) s)
  SELECT 元, trim(rtrim(そろえ(文), '。')) FROM 候補 WHERE trim(rtrim(そろえ(文), '。')) <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場 || '.' || 欄, 'この答えでは引用が要るが、引用が空', '「' || 元 || '」のファイルの 1 文か 1 行の全体を、そのまま書き写す', 1 FROM 拠り所値 WHERE q = '' AND 要る
  UNION ALL SELECT 場 || '.' || 欄, '引用「' || q || '」が、「' || 元 || '」のファイルにない(1 文か 1 行の全体と合わない)', 'ファイルの 1 文か 1 行の全体を、そのまま書き写す', 1 FROM 拠り所値 WHERE q <> '' AND 文 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 元の文 g WHERE g.元 = 文 AND g.芯 = trim(rtrim(q, '。')))
  UNION ALL SELECT '引数', '引用の元「' || (f ->> '$.元') || '」のファイルがないか、読めない', '元:<入力の名前>:=<パス> を渡す', 2 FROM 欄の形 WHERE f ->> '$.description' = '拠り所の引用'
    AND NOT EXISTS (SELECT 1 FROM 値 x WHERE x.名前 = '元:' || (f ->> '$.元') AND 全文(x.値) IS NOT NULL)
  UNION ALL
  SELECT '形', '形のファイルの書き方「' || x.key || '」は、この確かめで読めない', 'スキルを入れ直す', 2 FROM 定, json_each(s) x WHERE x.key NOT IN ('type', 'items', 'required', 'additionalProperties', 'properties')
  UNION ALL SELECT '形', '形のファイルの書き方「' || x.key || '」は、この確かめで読めない', 'スキルを入れ直す', 2 FROM 行の形, 一覧か, json_each(r) x WHERE a AND x.key NOT IN ('type', 'required', 'additionalProperties', 'properties')
  UNION ALL SELECT '形.' || f.欄, '形のファイルの書き方「' || x.key || '」は、この確かめで読めない', 'スキルを入れ直す', 2 FROM 欄の形 f, json_each(f.f) x WHERE x.key NOT IN ('type', 'enum', 'minLength', 'description', '元', '要る答え')
  UNION ALL SELECT '形', '形のファイルの最上位と行の type が、object か array でない', 'スキルを入れ直す', 2 FROM 定, 行の形 WHERE ifnull(s ->> '$.type', '') NOT IN ('object', 'array') OR ifnull(r ->> '$.type', '') <> 'object'
  UNION ALL SELECT '形.' || 欄, '欄の type が string か integer でない', 'スキルを入れ直す', 2 FROM 欄の形 WHERE ifnull(f ->> '$.type', '') NOT IN ('string', 'integer')
  UNION ALL SELECT '引数', '一覧の判定に要る もと と 鍵 がない', 'もと=<もとの一覧> と 鍵:=<欄の名前> を渡す', 2 FROM 定, 一覧か WHERE a AND (m IS NULL OR ifnull(k, '') = '')
  UNION ALL SELECT 'もと', 'もとの一覧が、一覧でない', '前の step の結果のファイルを確かめる', 2 FROM 定, 一覧か WHERE a AND m IS NOT NULL AND json_type(m) <> 'array'
  UNION ALL SELECT '結果', '型が array でない', '判定の一覧を書く', 1 FROM 定, 一覧か WHERE a AND dt <> 'array'
  UNION ALL SELECT 場, '型が object でない', '欄を持つ形で書く', 1 FROM 行 WHERE t <> 'object'
  UNION ALL SELECT r.場 || '.' || q.value, '必須の欄がない', '欄を足す', 1 FROM 行 r, 行の形, json_each(ifnull(行の形.r -> '$.required', '[]')) q
    WHERE r.t = 'object' AND NOT EXISTS (SELECT 1 FROM 値の欄 v WHERE v.i = r.i AND v.欄 = q.value)
  UNION ALL SELECT v.場 || '.' || v.欄, '形にない欄', '欄を消す', 1 FROM 値の欄 v, 行の形 WHERE 行の形.r ->> '$.additionalProperties' = 0 AND v.欄 NOT IN (SELECT 欄 FROM 欄の形)
  UNION ALL SELECT v.場 || '.' || v.欄, '型が ' || (f.f ->> '$.type') || ' でない', '値を直す', 1 FROM 値の欄 v JOIN 欄の形 f ON f.欄 = v.欄
    WHERE v.t <> CASE f.f ->> '$.type' WHEN 'string' THEN 'text' ELSE 'integer' END
  UNION ALL SELECT v.場 || '.' || v.欄, '決まった値(' || (SELECT group_concat(value, '、') FROM json_each(f.f -> '$.enum')) || ')のどれでもない', '決まった値のどれかにする', 1 FROM 値の欄 v JOIN 欄の形 f ON f.欄 = v.欄
    WHERE json_type(f.f, '$.enum') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(f.f -> '$.enum') e WHERE e.value = v.v)
  UNION ALL SELECT v.場 || '.' || v.欄, '空の文字列', '値を書く', 1 FROM 値の欄 v JOIN 欄の形 f ON f.欄 = v.欄 WHERE v.t = 'text' AND length(v.v) < ifnull(f.f ->> '$.minLength', 0)
  UNION ALL SELECT 'もと[' || i || ']', '欄「' || (SELECT k FROM 定) || '」のない行がある', '前の step の結果のファイルを確かめる', 1 FROM 鍵値, 定, 一覧か WHERE a AND 側 = 'もと' AND 鍵値.k = ''
  UNION ALL SELECT '結果', 'もとの一覧の ' || 定.k || '=' || x.k || ' の行がない', 'もとの一覧の行を、1 件ずつすべて書く', 1 FROM 定, (SELECT DISTINCT k FROM 鍵値 WHERE 側 = 'もと' AND k <> '') x, 一覧か
    WHERE a AND dt = 'array' AND NOT EXISTS (SELECT 1 FROM 鍵値 y WHERE y.側 = '結果' AND y.k = x.k)
  UNION ALL SELECT '結果', 定.k || '=' || x.k || ' は、もとの一覧にない', 'もとの一覧の値を書き写す', 1 FROM 定, (SELECT DISTINCT k FROM 鍵値 WHERE 側 = '結果') x, 一覧か
    WHERE a AND json_type(m) = 'array' AND NOT EXISTS (SELECT 1 FROM 鍵値 y WHERE y.側 = 'もと' AND y.k = x.k)
  UNION ALL SELECT '結果', 定.k || '=' || x.k || ' が 2 回以上ある', '1 行にする', 1 FROM 定, (SELECT k FROM 鍵値 WHERE 側 = '結果' AND k <> '' GROUP BY k HAVING count(*) > 1) x, 一覧か WHERE a
  UNION ALL SELECT q.場 || '.' || q.欄, CASE WHEN q.q = '' THEN '引用が空' ELSE '引用「' || q.q || '」が、もとの行にない(1 文か 1 行の全体と合わない)' END, 'もとの行の 1 文か 1 行の全体を、そのまま書き写す', 1
    FROM 引用値 q, 定, 一覧か WHERE a AND json_type(m) = 'array' AND (q.q = '' OR NOT EXISTS (
      SELECT 1 FROM 鍵値 me JOIN 鍵値 s ON s.側 = 'もと' AND s.k = me.k JOIN もとの値 o ON o.i = s.i WHERE me.側 = '結果' AND me.i = q.i
        AND CASE WHEN q.欄 = 定.k THEN o.欄 = q.欄 AND そろえ(CAST(o.v AS TEXT)) = q.q ELSE EXISTS (SELECT 1 FROM 元の文 g WHERE g.元 = CAST(o.v AS TEXT) AND g.芯 = trim(rtrim(q.q, '。'))) END));
