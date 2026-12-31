-- 先に: つながりの準備.sql
-- 先に: シナリオの事実.sql
-- 先に: ../shared/シナリオ.sql
-- 先に: シナリオの外れの行.sql
-- 先に: 基本の経路の共通.sql
-- 結合か総合のテストケースの JSON で、すべてのテストケースが、元のシナリオの JSON(トップの欄 シナリオのファイル が指すファイル)の中のシナリオの ID と業務を持ち、すべてのシナリオがテストケースを持つかを確かめる
-- 件数と中身が章「テストケースの単位」に合うかも確かめる。単体の JSON は、シナリオを持たないことだけを確かめる。何も書かない
-- 呼び方: 書き出す.mjs 決まり/つながりと単位.sql --確かめ "シ=../../共通/references/シナリオの JSON の形.schema.json:決まり/形だけ.sql" 元=<テストケースの JSON> [シ=<シナリオの JSON>] [只:=<シナリオの ID をカンマで区切った並び>]
-- 終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE TABLE 単_元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '元'), 'null') AS j;
CREATE TABLE 単_今 AS SELECT json_type(j) IN ('object', 'array') AS 物, j ->> '$."工程"' AS 工程, ifnull(j -> '$."工程"', '') AS 工程の字,
  CASE WHEN json_type(j, '$."シナリオのファイル"') = 'text' AND j ->> '$."シナリオのファイル"' <> '' THEN j ->> '$."シナリオのファイル"' END AS シ名 FROM 単_元;
CREATE TABLE 単_道 AS SELECT CASE WHEN c.物 AND c.工程 IS NOT '単体' AND c.シ名 IS NOT NULL AND p.値 IS NOT NULL THEN つなぐ(親(解く(p.値)), c.シ名) END AS sp FROM 単_今 c LEFT JOIN 値 p ON p.名前 = '元のパス';
CREATE TABLE 単_シ AS SELECT CASE WHEN c.物 AND c.工程 IS NOT '単体' AND c.シ名 IS NOT NULL THEN (SELECT 中身 FROM ファイル WHERE 名前 = 'シ') END AS j FROM 単_今 c;
CREATE TABLE 単_場面 AS SELECT x.key AS i, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o, x.type NOT IN ('null', 'false') AS 有, CASE WHEN x.type = 'object' THEN x.value -> '$.ID' END AS id,
  CASE WHEN x.type = 'object' THEN x.value ->> '$.ID' END AS id字 FROM 単_シ s, json_each(CASE WHEN json_type(s.j, '$."シナリオ"') = 'array' THEN s.j -> '$."シナリオ"' ELSE '[]' END) x;
CREATE TABLE 単_件 AS SELECT x.key AS i, x.type IN ('object', 'array') AS 物, x.type = 'null' AS 空, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 単_元 e, json_each(CASE WHEN json_type(e.j, '$."テストケース"') = 'array' THEN e.j -> '$."テストケース"' ELSE '[]' END) x;
CREATE TABLE 単_一覧 AS SELECT i, 物, 空, o, o -> '$."シナリオ"' AS シj, CASE WHEN json_type(o, '$."シナリオ"') = 'text' AND o ->> '$."シナリオ"' <> '' THEN o ->> '$."シナリオ"' END AS シ字,
  CASE WHEN 空 THEN 'null' WHEN json_type(o, '$.ID') IS NULL THEN 'undefined' ELSE ifnull(字(o ->> '$.ID'), 'null') END AS 表示ID, o ->> '$.ID' AS ID値, o -> '$."対象"' AS 対j,
  ifnull(o ->> '$."対象"', CASE WHEN json_type(o, '$."対象"') IS NULL THEN 'undefined' ELSE 'null' END) AS 対字 FROM 単_件;
CREATE TABLE 単_只 AS SELECT e.key AS k, 刈る(e.value) AS id FROM 値 v, json_each(分ける(v.値, ',')) e WHERE v.名前 = '只' AND 刈る(e.value) <> '';
CREATE TABLE 単_対象 AS SELECT * FROM 単_場面 s WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '只') OR EXISTS (SELECT 1 FROM 単_只 o WHERE o.id = s.id字 AND json_type(s.o, '$.ID') = 'text');
CREATE TABLE 外れた行(g, i, j, k, 文);
INSERT INTO 外れた行 SELECT 10, 0, 0, 0, 'シナリオの JSON ' || d.sp || ' を読めない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')' FROM 単_道 d, 値 e WHERE d.sp IS NOT NULL AND e.名前 = 'シの誤り';
INSERT INTO 外れた行 SELECT 10, s.順, 0, 0, 'シナリオの JSON ' || d.sp || ' が形を満たさない: ' || s.行 FROM 単_道 d, シの文 s WHERE d.sp IS NOT NULL AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = 'シ');
INSERT INTO 外れた行 SELECT 0, 0, 0, 0, '(全体): オブジェクトでない' FROM 単_今 WHERE NOT 物;
INSERT INTO 外れた行 SELECT 20, -1, 0, 0, 'シナリオのファイル: 単体の JSON は、シナリオのファイルを持たない' FROM 単_元 e, 単_今 c WHERE c.工程 = '単体' AND json_type(e.j, '$."シナリオのファイル"') IS NOT NULL;
INSERT INTO 外れた行 SELECT 20, i, 0, 0, 'テストケース[' || i || '].シナリオ: 単体のテストケースは、シナリオを持たない' FROM 単_一覧, 単_今 c WHERE c.工程 = '単体' AND json_type(o, '$."シナリオ"') IS NOT NULL;
INSERT INTO 外れた行 SELECT 20, i, 1, 0, 'テストケース[' || i || '].業務: 単体のテストケースは、業務を持たない' FROM 単_一覧, 単_今 c WHERE c.工程 = '単体' AND json_type(o, '$."業務"') IS NOT NULL;
INSERT INTO 外れた行 SELECT 21, 0, 0, 0, 'シナリオのファイル: 結合と総合の JSON は、元のシナリオの JSON のファイル名を持つ' FROM 単_今 WHERE 物 AND 工程 IS NOT '単体' AND シ名 IS NULL;
CREATE VIEW 単_結合 AS SELECT * FROM 単_今 WHERE 物 AND 工程 IS NOT '単体' AND シ名 IS NOT NULL;
INSERT INTO 外れた行 SELECT 30, 0, 0, 0, 'シナリオのファイル ' || シ名 || ': シナリオを 1 件以上持つ JSON として読めない' FROM 単_結合 WHERE NOT EXISTS (SELECT 1 FROM 単_場面);
INSERT INTO 外れた行 SELECT 31, 0, 0, 0, 'シナリオのファイル ' || c.シ名 || ': 工程が「' || ifnull(s.j ->> '$."工程"', 'undefined') || '」で、テストケースの JSON の工程「' || ifnull(c.工程, 'undefined') || '」と違う'
  FROM 単_結合 c, 単_シ s WHERE s.j IS NOT NULL AND json_type(s.j) NOT IN ('null', 'false') AND ifnull(s.j -> '$."工程"', '') <> c.工程の字;
INSERT INTO 外れた行 SELECT 32, 0, 0, 0, '--only: シナリオの ID の並びが空。確かめるシナリオの ID をカンマで区切って渡す' FROM 単_結合 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '只') AND NOT EXISTS (SELECT 1 FROM 単_只);
INSERT INTO 外れた行 SELECT 33, o.k, 0, 0, '--only: シナリオの JSON ' || c.シ名 || ' にない ID: ' || o.id FROM 単_結合 c, 単_只 o WHERE NOT EXISTS (SELECT 1 FROM 単_場面 s WHERE s.id字 = o.id AND json_type(s.o, '$.ID') = 'text');
INSERT INTO 外れた行 SELECT 40, t.i, 0, 0, 'テストケース ' || t.表示ID || '.シナリオ: 欄がない' FROM 単_結合, 単_一覧 t WHERE t.シ字 IS NULL;
INSERT INTO 外れた行 SELECT 40, t.i, 0, 0, 'テストケース ' || t.表示ID || '.シナリオ: シナリオの JSON ' || c.シ名 || ' にない ID: ' || t.シ字 FROM 単_結合 c, 単_一覧 t WHERE t.シ字 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 単_場面 s WHERE s.id IS t.シj);
CREATE TABLE 単_相手 AS SELECT t.i, s.o AS s, t.o, t.表示ID, t.シ字 FROM 単_一覧 t JOIN 単_場面 s ON s.i = (SELECT min(x.i) FROM 単_場面 x WHERE x.id IS t.シj) WHERE t.シ字 IS NOT NULL;
INSERT INTO 外れた行 SELECT 40, i, 1, 0, 'テストケース ' || 表示ID || '.シナリオの識別: シナリオ ' || シ字 || ' の識別 ' || ifnull(s ->> '$."識別"', 'undefined') || ' と違う(' || ifnull(o -> '$."シナリオの識別"', 'undefined') || ')'
  FROM 単_相手, 単_結合 WHERE (o -> '$."シナリオの識別"') IS NOT (s -> '$."識別"');
INSERT INTO 外れた行 SELECT 40, i, 2, 0, 'テストケース ' || 表示ID || '.業務: ' || CASE WHEN json_type(o, '$."業務"') IS NOT 'text' OR o ->> '$."業務"' = '' THEN '欄がない(シナリオ ' || シ字 || ' の業務「' || ifnull(s ->> '$."業務"', 'undefined') || '」を写す)'
    ELSE '「' || (o ->> '$."業務"') || '」が、シナリオ ' || シ字 || ' の業務「' || ifnull(s ->> '$."業務"', 'undefined') || '」と違う' END
  FROM 単_相手, 単_結合 WHERE json_type(o, '$."業務"') IS NOT 'text' OR o ->> '$."業務"' = '' OR (o -> '$."業務"') IS NOT (s -> '$."業務"');
CREATE VIEW 単_本件 AS SELECT c.* FROM 単_結合 c WHERE EXISTS (SELECT 1 FROM 単_一覧);
INSERT INTO 外れた行 SELECT 50, s.i, 0, 0, 'シナリオ ' || ifnull(s.id字, 'undefined') || ': 属するテストケースが 0 件' FROM 単_本件, 単_対象 s WHERE s.有 AND NOT EXISTS (SELECT 1 FROM 単_相手 t WHERE t.s ->> '$.ID' IS s.id字);
CREATE TABLE 単_体 AS SELECT * FROM 単_一覧 WHERE 物;
INSERT INTO 外れた行 SELECT 60, i, 0, 0, 'テストケース ' || 表示ID || ': 決めごと「テストの種類」が「シナリオテストだけ」なので、インターフェーステストを作らない。欄「テストの種類」をシナリオテストにする'
  FROM 単_本件, 単_体, 経の決め k WHERE k.全 AND o ->> '$."テストの種類"' = 'インターフェーステスト';
CREATE TABLE 単_仮 AS SELECT ifnull(r.value ->> '$."テストベースのどこが読めなかったか"', '') || ' ' || ifnull(r.value ->> '$."仮に決めた中身"', '') AS 文
  FROM 単_元 e, json_each(CASE WHEN json_type(e.j, '$."節"."仮に決めた点"') = 'array' THEN e.j -> '$."節"."仮に決めた点"' ELSE '[]' END) r WHERE r.type = 'object';
CREATE TABLE 単_期待 AS SELECT t.i, x.key AS k, CASE WHEN x.type = 'object' THEN CASE json_type(x.value, '$."期待結果"') WHEN 'text' THEN x.value ->> '$."期待結果"' WHEN 'integer' THEN CASE WHEN x.value ->> '$."期待結果"' <> 0 THEN 字(x.value ->> '$."期待結果"') END WHEN 'true' THEN 'true' END END AS 文
  FROM 単_体 t, json_each(CASE WHEN json_type(t.o, '$."手順"') = 'array' THEN t.o -> '$."手順"' ELSE '[]' END) x;
DELETE FROM 単_期待 WHERE 文 IS NULL OR 文 = '';
CREATE INDEX 単_期待の索引 ON 単_期待(i);
CREATE TABLE 単_持ち AS SELECT s.i AS si, t.i AS ti, t.ID値 AS ID, t.o, t.対字 FROM 単_対象 s JOIN 単_体 t ON t.シj IS s.id WHERE s.有;
CREATE INDEX 単_持ちの索引 ON 単_持ち(si);
CREATE TABLE 単_束 AS SELECT si, count(*) AS n, group_concat(ifnull(ID, ''), '、' ORDER BY ti) AS ids FROM 単_持ち GROUP BY si;
CREATE VIEW 単_段 AS SELECT s.i AS si, ifnull(s.id字, 'undefined') AS sid, s.o AS s, b.n, b.ids, c.工程 FROM 単_本件 c, 単_対象 s JOIN 単_束 b ON b.si = s.i;
INSERT INTO 外れた行 SELECT 70, si, 0, 0, 'テストケース ' || ids || ': シナリオ ' || sid || ' のテストケースが ' || n || ' 件。総合は 1 シナリオに 1 件にまとめる' FROM 単_段 WHERE 工程 = '総合' AND n <> 1;
INSERT INTO 外れた行 SELECT 70, d.si, 1, q.key, 'テストケース ' || d.ids || ': 条件「' || ifnull(q.value ->> '$."名前"', 'undefined') || '」の値「' || ifnull(q.value ->> '$."値"', 'undefined') || '」の言葉を持つ期待結果がない。条件の値で変わる値の期待結果を書くか、資料に無いときは ' || d.sid || ' と「' || ifnull(q.value ->> '$."名前"', 'undefined') || '」を持つ仮に決めた点を置く'
  FROM 単_段 d, json_each(CASE WHEN json_type(d.s, '$."条件"') = 'array' THEN d.s -> '$."条件"' ELSE '[]' END) q WHERE d.工程 = '総合'
    AND NOT EXISTS (SELECT 1 FROM 単_持ち m JOIN 単_期待 x ON x.i = m.ti WHERE m.si = d.si AND instr(x.文, ifnull(字(q.value ->> '$."値"'), 'undefined')) > 0)
    AND NOT EXISTS (SELECT 1 FROM 単_仮 r WHERE r.文 REGEXP (d.sid || '(?!\d)') AND instr(r.文, '「' || ifnull(q.value ->> '$."名前"', 'undefined') || '」') > 0);
CREATE TABLE 単_割り AS SELECT r.value ->> '$.ID' AS id, r.value -> '$."テストする対象"' AS 対象 FROM 経路の結果 k, json_each(k.j, '$."シナリオ"') r;
CREATE TABLE 単_内 AS SELECT d.*, (SELECT a.対象 FROM 単_割り a WHERE a.id IS d.s ->> '$.ID') AS 要 FROM 単_段 d WHERE d.工程 IS NOT '総合' AND d.s ->> '$."区分"' = '内部結合';
INSERT INTO 外れた行 SELECT 70, d.si, 0, w.key, 'テストケース ' || d.ids || ': シナリオ ' || d.sid || ' の「' || w.value || '」を対象にするテストケースが ' || (SELECT count(*) FROM 単_持ち m WHERE m.si = d.si AND json_type(m.o, '$."対象"') = 'text' AND m.対字 = w.value) || ' 件。欄「対象」をこの字にして 1 件にする'
  FROM 単_内 d, json_each(d.要) w WHERE (SELECT count(*) FROM 単_持ち m WHERE m.si = d.si AND json_type(m.o, '$."対象"') = 'text' AND m.対字 = w.value) <> 1;
INSERT INTO 外れた行 SELECT 70, d.si, 1, m.ti, 'テストケース ' || ifnull(m.ID, 'undefined') || ': 対象「' || m.対字 || '」は、シナリオ ' || d.sid || ' でテストケースにする段でない。このテストケースを消し、済んでいる段は事前のデータに書く(テストケースにする対象: ' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(d.要)), '') || ')'
  FROM 単_内 d JOIN 単_持ち m ON m.si = d.si WHERE NOT (json_type(m.o, '$."対象"') IS 'text' AND EXISTS (SELECT 1 FROM json_each(d.要) w WHERE w.value = m.対字));
CREATE VIEW 単_外 AS SELECT * FROM 単_段 WHERE 工程 IS NOT '総合' AND s ->> '$."区分"' = '外部結合';
CREATE VIEW 単_正常 AS SELECT * FROM 単_持ち WHERE substr(対字, 1, 6) <> '失敗の扱い：';
CREATE VIEW 単_外の数 AS SELECT d.*, (SELECT count(*) FROM 単_正常 m WHERE m.si = d.si) AS 正, d.n - (SELECT count(*) FROM 単_正常 m WHERE m.si = d.si) AS 失 FROM 単_外 d;
INSERT INTO 外れた行 SELECT 70, si, 0, 0, 'テストケース ' || ids || ': シナリオ ' || sid || ' の正常のテストケースが ' || 正 || ' 件。外部結合は連携 1 本に 1 件にする' FROM 単_外の数 WHERE 正 <> 1;
INSERT INTO 外れた行 SELECT 70, si, 1, 0, 'テストケース ' || ids || ': シナリオ ' || sid || ' の失敗の扱いのテストケースが ' || 失 || ' 件。1 件にまとめる' FROM 単_外の数 WHERE 失 > 1;
INSERT INTO 外れた行 SELECT 70, si, 2, 0, 'テストケース ' || ids || ': 失敗の扱いのテストケースがない。対象を「失敗の扱い：<流れ>」にした 1 件を作るか、資料に無いときは ' || sid || ' と「失敗の扱い」を持つ仮に決めた点を置く'
  FROM 単_外の数 d WHERE 失 = 0 AND NOT EXISTS (SELECT 1 FROM 単_仮 r WHERE r.文 REGEXP (d.sid || '(?!\d)') AND instr(r.文, '「失敗の扱い」') > 0);
INSERT INTO 外れた行 SELECT 70, d.si, 3, w.key, 'テストケース ' || d.ids || ': 「' || w.value || ': 」で始まる期待結果がない。期待結果を書くか、資料に無いときは ' || d.sid || ' と「' || w.value || '」を持つ仮に決めた点を置く'
  FROM 単_外の数 d, json_each('["きっかけ","渡すデータ","連携先の更新"]') w WHERE d.正 > 0
    AND NOT EXISTS (SELECT 1 FROM 単_正常 m JOIN 単_期待 x ON x.i = m.ti WHERE m.si = d.si AND 全部の語('^(?:画面の外:\s*)?(きっかけ|渡すデータ|連携先の更新): ', x.文) ->> 0 = w.value)
    AND NOT EXISTS (SELECT 1 FROM 単_仮 r WHERE r.文 REGEXP (d.sid || '(?!\d)') AND instr(r.文, '「' || w.value || '」') > 0);
CREATE TABLE 単_同じ AS SELECT i, group_concat(文, char(10) ORDER BY 文) AS 鍵の文 FROM (SELECT DISTINCT i, 文 FROM 単_期待) GROUP BY i;
CREATE TABLE 単_初 AS SELECT 鍵の文, min(i) AS i FROM 単_同じ GROUP BY 鍵の文;
INSERT INTO 外れた行 SELECT 80, a.i, 0, 0, 'テストケース ' || ifnull(t.ID値, 'undefined') || ': 期待結果の文が、別のシナリオのテストケース ' || ifnull((SELECT x.ID値 FROM 単_同じ g JOIN 単_体 x ON x.i = g.i WHERE g.鍵の文 = a.鍵の文 AND g.i < a.i AND x.シj IS f.シj ORDER BY g.i DESC LIMIT 1), 'undefined') || ' と全部同じ。そのシナリオで違う値を期待結果に書くか、同じことを確かめるならまとめ方を直す'
  FROM 単_本件, 単_同じ a JOIN 単_初 p ON p.鍵の文 = a.鍵の文 JOIN 単_体 t ON t.i = a.i JOIN 単_体 f ON f.i = p.i WHERE t.シj IS NOT f.シj;
CREATE VIEW 単_文(順, 文) AS SELECT row_number() OVER (ORDER BY g, i, j, k), 文 FROM 外れた行;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<テストケースの JSON のパス> [シ=<シナリオの JSON のパス>] [只:=<シナリオの ID の並び>] の形でない(結合と総合は、シ= に、テストケースの JSON の欄「シナリオのファイル」が指すファイルを渡す)' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
      OR EXISTS (SELECT 1 FROM 単_道 d WHERE d.sp IS NOT NULL AND d.sp IS NOT (SELECT 解く(値) FROM 値 WHERE 名前 = 'シのパス'))
  UNION ALL SELECT 2, p.値, p.値 || ' を JSON として読めない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '元の誤り' AND p.名前 = '元のパス'
  UNION ALL SELECT 3, p.値, 'テストケースとシナリオのつながりに外れが ' || (SELECT count(*) FROM 単_文) || ' 件ある' || char(10) || (SELECT group_concat(文, char(10) ORDER BY 順) FROM 単_文), '上の行の箇所を直してから、もう一度実行する', 1 FROM 値 p WHERE p.名前 = '元のパス' AND EXISTS (SELECT 1 FROM 単_文)
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || (SELECT 値 FROM 値 WHERE 名前 = '元のパス'))
  UNION ALL SELECT '行', (SELECT json_group_array(文) FROM (SELECT 文 FROM 単_文 ORDER BY 順));
