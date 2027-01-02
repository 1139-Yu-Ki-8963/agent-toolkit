-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ つながりと単位.sql
-- 先に: まとめ.sql/つながりの準備.sql
-- 先に: まとめ.sql/シナリオの事実.sql
-- 先に: ../shared/まとめ.sql/シナリオ.sql
-- 先に: まとめ.sql/シナリオの外れの行.sql
-- 先に: まとめ.sql/基本の経路の共通.sql
-- 結合か総合のテストケースの JSON で、すべてのテストケースが、元のシナリオの JSON(トップの欄 シナリオのファイル が指すファイル)の中のシナリオの ID と業務を持ち、すべてのシナリオがテストケースを持つかを確かめる
-- 件数と中身が章「テストケースの単位」に合うかも確かめる。単体の JSON は、シナリオを持たないことだけを確かめる。何も書かない
-- 呼び方: 書き出す.mjs 決まり/まとめ.sql/つながりと単位.sql --確かめ "シ=../../共通/references/シナリオの JSON の形.schema.json:決まり/まとめ.sql/形だけ.sql" 元=<テストケースの JSON> [シ=<シナリオの JSON>] [只:=<シナリオの ID をカンマで区切った並び>]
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
INSERT INTO 外れた行 SELECT 70, d.si, 1, m.ti, 'テストケース ' || ifnull(m.ID, 'undefined') || ': 対象「' || m.対字 || '」は、シナリオ ' || d.sid || ' でテストケースにする業務の手順でない。このテストケースを消し、済んでいる業務の手順は事前のデータに書く(テストケースにする対象: ' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(d.要)), '') || ')'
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
-- ■ つながりの準備.sql
-- まとめ.sql/つながりと単位.sql の前に流す。まとめ.sql/シナリオの事実.sql の対象をファイル「シ」(シナリオの JSON)にし、まとめ.sql/基本の経路の共通.sql が読む 経路元 を作る
CREATE TABLE 呼び(名 TEXT);
INSERT INTO 呼び VALUES ('シ');
CREATE TABLE 経路元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = 'シ'), '{}') AS j;
-- ■ シナリオの部分.sql
-- 先に: まとめ.sql/シナリオの事実.sql
-- 先に: ../shared/まとめ.sql/シナリオ.sql
-- 先に: まとめ.sql/シナリオの外れの行.sql
-- シナリオの JSON から、write-test-cases-json.js に渡す部分の JSON を 1 つ書く
-- 部分は、工程、テストベース(業務の資料)、シナリオのファイル、シナリオの JSON が持つ節を持ち、テストケース、確かめる範囲、テスト環境、節(網羅、トレーサビリティ、テスト技法の選定、テストしない範囲)を持たない
-- 節「今回の状態」は欄「調べた候補」だけを持つ(値は 選び方)。節「業務の資料への指摘」の行は、節「テストベースへの指摘」の行にし、欄「番号」を key(「新-<1000 + 番号>」)と same(前の回の同じファイル、行、問題の指摘の番号。ないときは 0)に替える
-- ほかの欄の「指摘-<番号>」も「新-<1000 + 番号>」にする。節「読んだ範囲」の「見出しの分け方」は節「見出しの分け方」にし、ファイルごとに行の順にそろえて、行の範囲は写さない。識別、引用、指摘の識別コードは写さない
-- 呼び方: 書き出す.mjs 決まり/まとめ.sql/シナリオの部分.sql --確かめ "元=../../共通/references/シナリオの JSON の形.schema.json:決まり/まとめ.sql/形だけ.sql" 元=<シナリオの JSON> 部分:=<部分の JSON を書くパス> 選び方:=<調べた候補の選び方> [前=<前の回のテストケースの JSON>]
-- 終了は 0(書けた)、1(外れがあるか、書けない)、2(引数の誤り)
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE TABLE 部の生 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '元'), '{}') AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> 部分:=<部分の JSON を書くパス> 選び方:=<候補がない|依頼の文面で指定した|前の回の選択を引き継いだ|決まりを持つ候補のすべて|すべての候補> [前=<前の回のテストケースの JSON のパス>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元のパス') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '部分') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
      OR ifnull((SELECT 値 FROM 値 WHERE 名前 = '選び方'), '') NOT IN ('候補がない', '依頼の文面で指定した', '前の回の選択を引き継いだ', '決まりを持つ候補のすべて', 'すべての候補')
      OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '前のパス' AND 値 = '')
  UNION ALL SELECT 2, p.値, p.値 || ' を JSON として読めない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '元の誤り' AND p.名前 = '元のパス'
  UNION ALL SELECT 3, p.値, p.値 || ' の節「読んだ範囲」の欄「見出しの分け方」に、行の範囲がない(古い版で作ったシナリオの JSON)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1
    FROM 値 p, 部の生 g WHERE p.名前 = '元のパス' AND json_type(g.j, '$."節"."読んだ範囲"."見出しの分け方"') = 'array'
      AND EXISTS (SELECT 1 FROM json_each(g.j, '$."節"."読んだ範囲"."見出しの分け方"') r WHERE NOT CASE WHEN r.type = 'object' THEN json_type(r.value, '$."行の範囲"') IS 'text' AND r.value ->> '$."行の範囲"' <> '' ELSE 0 END)
  UNION ALL SELECT 4, p.値, p.値 || ' が、シナリオの JSON の形から外れている(' || s.行 || ')', 'designing-business-flow-test-scenarios で JSON を作り直してから、もう一度実行する', 1 FROM 値 p, シの文 s WHERE p.名前 = '元のパス' AND s.順 = 1
  UNION ALL SELECT 5, p.値, p.値 || ' を JSON として読めない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', '前の回のテストケースの JSON のパスを確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '前の誤り' AND p.名前 = '前のパス'
) ORDER BY 順;
-- 指摘の行。番号を key と same に替える
CREATE TABLE 部の指摘 AS SELECT x.key AS i, json_remove(x.value, '$."番号"') AS 残り, '新-' || (1000 + CAST(x.value ->> '$."番号"' AS INTEGER)) AS 鍵の番号,
  ifnull((SELECT CASE WHEN json_type(p.value, '$."番号"') = 'integer' THEN p.value ->> '$."番号"' ELSE 0 END FROM ファイル f, json_each(CASE WHEN json_type(f.中身, '$."節"."テストベースへの指摘"') = 'array' THEN f.中身 -> '$."節"."テストベースへの指摘"' ELSE '[]' END) p
    WHERE f.名前 = '前' AND p.type = 'object' AND (p.value -> '$."ファイル"') IS (x.value -> '$."ファイル"') AND (p.value -> '$."行"') IS (x.value -> '$."行"') AND (p.value -> '$."問題"') IS (x.value -> '$."問題"') ORDER BY p.key LIMIT 1), 0) AS 同
  FROM 元中身 d, json_each(CASE WHEN json_type(d.j, '$."節"."業務の資料への指摘"') = 'array' THEN d.j -> '$."節"."業務の資料への指摘"' ELSE '[]' END) x;
CREATE TABLE 部の見出し AS SELECT x.key AS i, x.value AS v, x.value ->> '$."ファイル"' AS f, CAST(ifnull(x.value ->> '$."行の範囲"', '') AS INTEGER) AS 始
  FROM 元中身 d, json_each(CASE WHEN json_type(d.j, '$."節"."読んだ範囲"."見出しの分け方"') = 'array' THEN d.j -> '$."節"."読んだ範囲"."見出しの分け方"' ELSE '[]' END) x;
CREATE TABLE 部の箱 AS SELECT json_object('仮', json(ifnull(d.j -> '$."節"."仮に決めた点"', '[]')), '足りない', json(ifnull(d.j -> '$."節"."足りない箇所"', '[]')),
  '指摘行', json((SELECT json_group_array(json(残り)) FROM (SELECT 残り FROM 部の指摘 ORDER BY i))), '候補', json(ifnull(d.j -> '$."節"."読んだ範囲"."候補"', '[]')),
  '見出し', json((SELECT json_group_array(json(v)) FROM (SELECT json_remove(h.v, '$."行の範囲"') AS v FROM 部の見出し h ORDER BY (SELECT min(g.i) FROM 部の見出し g WHERE g.f IS h.f), h.始, h.i)))) AS j FROM 元中身 d;
-- 写さない欄を消してから、「指摘-<番号>」を置き換える
CREATE TABLE 部の消し AS SELECT row_number() OVER () AS n, fullkey AS 道 FROM 部の箱 b, json_tree(b.j) t WHERE t.key IN ('識別', '引用', '指紋');
CREATE TABLE 部の抜き AS WITH RECURSIVE r(n, j) AS (SELECT 0, j FROM 部の箱 UNION ALL SELECT r.n + 1, json_remove(r.j, k.道) FROM r JOIN 部の消し k ON k.n = r.n + 1) SELECT j FROM r ORDER BY n DESC LIMIT 1;
CREATE TABLE 部の替え AS SELECT row_number() OVER () AS n, 道, 新 FROM (
  SELECT t.fullkey AS 道, t.value AS 旧, CASE WHEN (rtrim(t.fullkey, '0123456789[]') GLOB '*."指摘"' OR rtrim(t.fullkey, '0123456789[]') GLOB '*.指摘') AND t.value REGEXP '^指摘-\d+$' THEN '新-' || (1000 + CAST(substr(t.value, 4) AS INTEGER))
      ELSE (SELECT group_concat(CASE WHEN p.key % 2 THEN '指摘-新-' || (1000 + CAST(p.value AS INTEGER)) ELSE p.value END, '' ORDER BY p.key) FROM json_each(分ける(t.value, '指摘-(\d+)')) p) END AS 新
  FROM 部の抜き b, json_tree(b.j) t WHERE t.type = 'text') WHERE 新 IS NOT 旧;
CREATE TABLE 部の後 AS WITH RECURSIVE r(n, j) AS (SELECT 0, j FROM 部の抜き UNION ALL SELECT r.n + 1, json_set(r.j, k.道, k.新) FROM r JOIN 部の替え k ON k.n = r.n + 1) SELECT j FROM r ORDER BY n DESC LIMIT 1;
CREATE VIEW 部の指摘行(j) AS SELECT json_group_array(json(v)) FROM (
  SELECT '{"key":' || json_quote(i.鍵の番号) || ',"same":' || i.同 || CASE WHEN w.value = '{}' THEN '}' ELSE ',' || substr(w.value, 2) END AS v
  FROM 部の後 b, json_each(b.j, '$."指摘行"') w JOIN 部の指摘 i ON i.i = w.key ORDER BY w.key);
CREATE VIEW 部分の中身(j) AS SELECT json_object('工程', d.j ->> '$."工程"', 'テストベース', json(ifnull(d.j -> '$."業務の資料"', '[]')), 'シナリオのファイル', 名前(ifnull((SELECT 値 FROM 値 WHERE 名前 = '元のパス'), '')),
  '節', json_object('今回の状態', json_object('調べた候補', (SELECT 値 FROM 値 WHERE 名前 = '選び方')), '仮に決めた点', json(b.j -> '$."仮"'), '足りない箇所', json(b.j -> '$."足りない"'),
    'テストベースへの指摘', json((SELECT j FROM 部の指摘行)), '読んだ範囲', json_object('ファイル', json(ifnull(d.j -> '$."節"."読んだ範囲"."ファイル"', '[]')), '候補', json(b.j -> '$."候補"')), '見出しの分け方', json(b.j -> '$."見出し"'))) FROM 元中身 d, 部の後 b;
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '部分'), 'json', json((SELECT j FROM 部分の中身))))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない({コード})', '次', '書く先のフォルダの権限を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT 値 FROM 値 WHERE 名前 = '部分') || '(シナリオ ' || (SELECT CASE WHEN json_type(j, '$."シナリオ"') = 'array' THEN json_array_length(j, '$."シナリオ"') ELSE 0 END FROM 元中身) || ' 件)');
-- ■ チャットの報告.sql
-- 先に: まとめ.sql/置き場の共通.sql
-- 書いたテストケースの JSON(と前の回の JSON)から、チャットの報告の文面を assets/手順の進め方/チャットの報告の表示.md の形で出す(step 8-1)。何も書かない
-- 入力は 元=<テストケースの JSON> HTML:=<テスト仕様書の HTML のパス> 確かめ:=<HTML の確かめの結果の 1 行> [前=<前の回の JSON>] [JSON変更なし:=はい] [HTML変更なし:=はい] [補足:=<選び方の補足>] [作業:=<作業フォルダ>] [読まなかった1:=<パス> 読まなかった2:=<パス> ...]
-- 終了は 0、1(JSON に報告に要る欄がない)、2(引数か JSON の誤り)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = 'HTML') AS html, (SELECT 値 FROM 値 WHERE 名前 = '確かめ') AS chk,
  (SELECT 値 FROM 値 WHERE 名前 = '前のパス') AS prevp, ifnull((SELECT 値 FROM 値 WHERE 名前 = '補足'), '') AS note, ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.') AS root,
  EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'JSON変更なし') AS 同じJ, EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'HTML変更なし') AS 同じH;
CREATE VIEW c AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '元') AS j;
CREATE VIEW p AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '前') AS j;
CREATE VIEW s AS SELECT j -> '$."節"' AS s, j -> '$."節"."今回の状態"' AS st, j ->> '$."工程"' AS 工程, ifnull(j ->> '$."シナリオのファイル"', '') AS シ FROM c;
CREATE VIEW シ AS SELECT 道, CASE WHEN 道 IS NULL THEN NULL ELSE 読み解く(全文(道)) END AS j FROM (SELECT CASE WHEN s.シ <> '' THEN つなぐ(親(解く(v.src)), s.シ) END AS 道 FROM v, s);
INSERT INTO 置き場元 SELECT j -> '$."確定した置き場"', (SELECT root FROM v), NULL FROM シ WHERE json_type(j, '$."確定した置き場"') = 'array';
CREATE VIEW 指摘 AS SELECT e.value ->> '$."種類"' AS 種類, e.value ->> '$."番号"' AS 番号 FROM s, json_each(s.s, '$."テストベースへの指摘"') e;
CREATE VIEW 網羅 AS SELECT e.key AS i, e.value AS r, e.value ->> '$."網羅"' AS 丸, ifnull(e.value ->> '$."確かめていない理由"', '') AS 理由 FROM s, json_each(s.s, '$."網羅"') e;
-- 読んだ範囲
CREATE VIEW 開いた行(ファイル, n, b) AS WITH RECURSIVE r(ファイル, n, b) AS (
  SELECT ファイル, CAST(行の範囲 AS INTEGER), CAST(CASE WHEN instr(行の範囲, '-') THEN substr(行の範囲, instr(行の範囲, '-') + 1) ELSE 行の範囲 END AS INTEGER) FROM 見出しの結果
    WHERE ファイル NOT IN (SELECT 値 FROM 値 WHERE 名前 GLOB '読まなかった*')
  UNION SELECT ファイル, n + 1, b FROM r WHERE n < b)
  SELECT * FROM r;
CREATE VIEW 読んだ AS SELECT CASE WHEN s.シ = '' THEN
    '読んだファイル ' || json_array_length(s.s, '$."読んだ範囲"."ファイル"') || ' 件、' || (SELECT ifnull(sum(e.value ->> '$."行の数"'), 0) FROM json_each(s.s, '$."読んだ範囲"."ファイル"') e) || ' 行。読むと決めた設計書 ' || json_array_length(c.j, '$."テストベース"') || ' 件'
  ELSE '読んだファイル ' || (SELECT count(DISTINCT ファイル) FROM 開いた行) || ' 件、' || (SELECT count(*) FROM (SELECT DISTINCT ファイル, n FROM 開いた行)) || ' 行。読むと決めた設計書 ' || (SELECT count(DISTINCT ファイル) FROM 見出しの結果 WHERE 種類 = '詳細設計') || ' 件' END AS 文 FROM s, c;
-- 前の回との差
CREATE VIEW 追加 AS SELECT e.key AS i, e.value AS id FROM s, json_each(s.st, '$."追加したテストケース"') e;
CREATE VIEW 消し AS SELECT e.key AS i, e.value AS id FROM s, json_each(s.st, '$."消したテストケース"') e;
CREATE VIEW 変え AS SELECT e.key AS i, CASE e.type WHEN 'object' THEN e.value ->> '$."ID"' ELSE e.value END AS id,
    CASE e.type WHEN 'object' THEN (e.value ->> '$."ID"') || '(' || ifnull((SELECT group_concat(f.value, '、' ORDER BY f.key) FROM json_each(CASE ifnull(json_type(e.value, '$."欄"'), json_type(e.value, '$."作り直した欄"')) WHEN 'array' THEN e.value -> ('$."' || CASE WHEN json_type(e.value, '$."欄"') IS NOT NULL THEN '欄' ELSE '作り直した欄' END || '"') ELSE json_array(coalesce(e.value ->> '$."欄"', e.value ->> '$."作り直した欄"')) END) f WHERE f.value IS NOT NULL), '') || ')' ELSE e.value END AS 文
  FROM s, json_each(s.st, '$."中身が変わったテストケース"') e;
CREATE VIEW 見出し番(回, i, f, h, k, n) AS SELECT 回, e.key, e.value ->> '$."ファイル"', e.value ->> '$."見出し"', e.value ->> '$."分け方"',
    row_number() OVER (PARTITION BY 回, e.value ->> '$."ファイル"', e.value ->> '$."見出し"' ORDER BY e.key)
  FROM (SELECT '今' AS 回, j FROM c UNION ALL SELECT '前', j FROM p), json_each(j, '$."節"."見出しの分け方"') e;
CREATE VIEW 移った AS SELECT CASE WHEN v.prevp IS NULL THEN 'なし(この工程の 1 回目)'
    WHEN ifnull(json_array_length(p.j, '$."節"."見出しの分け方"'), 0) = 0 THEN 'なし(前の回の JSON の `節.見出しの分け方` が空)'
    ELSE ifnull((SELECT group_concat(n.f || ' の ' || n.h || CASE WHEN EXISTS (SELECT 1 FROM 見出し番 m WHERE m.回 = '今' AND m.f = n.f AND m.h = n.h AND m.n > 1) THEN 'の ' || n.n || ' 個目' ELSE '' END || '(' || b.k || ' → ' || n.k || ')', '、' ORDER BY n.i)
      FROM 見出し番 n JOIN 見出し番 b ON b.回 = '前' AND b.f = n.f AND b.h = n.h AND b.n = n.n WHERE n.回 = '今' AND b.k IS NOT n.k), 'なし') END AS 文 FROM v, p;
-- 結合のテストの種類
CREATE VIEW 種類の行 AS SELECT l.key AS n, l.value AS 行 FROM json_each(分ける(全文(つなぐ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 'references/テストの種類.md')), '\n')) l;
CREATE VIEW 結合の種類 AS SELECT n, 刈る(分ける(行, '\|') ->> 1) AS 名 FROM (
  SELECT n, 行, row_number() OVER (ORDER BY n) AS k FROM 種類の行, (SELECT n AS a FROM 種類の行 WHERE 行 = '## 結合' ORDER BY n LIMIT 1)
    WHERE n > a AND n < ifnull((SELECT min(x.n) FROM 種類の行 x WHERE x.n > a AND substr(x.行, 1, 3) = '## '), 1000000000) AND substr(行, 1, 1) = '|') WHERE k > 2;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<テストケースの JSON のパス> HTML:=<テスト仕様書の HTML のパス> 確かめ:=<HTML の確かめの結果の 1 行> の形でない' AS 理由, 'スキルの手順の誤りとして、チャットで AI に伝える' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR html IS NULL OR chk IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' を JSON として読めない', 'パスを確かめてから、もう一度実行する', 2 FROM v WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り')
  UNION ALL SELECT 3, prevp, prevp || ' を JSON として読めない', 'パスを確かめてから、もう一度実行する', 2 FROM v WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '前の誤り')
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(節 の 今回の状態、テストベースへの指摘、網羅、読んだ範囲の候補、仮に決めた点、足りない箇所)がそろっていない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, c
    WHERE ifnull(json_type(j, '$."節"."今回の状態"'), '') <> 'object' OR ifnull(json_type(j, '$."節"."テストベースへの指摘"'), '') <> 'array' OR ifnull(json_type(j, '$."節"."網羅"'), '') <> 'array'
      OR ifnull(json_type(j, '$."節"."読んだ範囲"."候補"'), '') <> 'array' OR ifnull(json_type(j, '$."節"."仮に決めた点"'), '') <> 'array' OR ifnull(json_type(j, '$."節"."足りない箇所"'), '') <> 'array'
  -- 単体はファイルと行の数を、前の回があるときは差の欄を読む。欠けたまま 0 件として出さない
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(' || 欄 || ')がない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, s, c, (
    SELECT '節.読んだ範囲.ファイル' AS 欄, '$."節"."読んだ範囲"."ファイル"' AS 道, 'u' AS 時 UNION ALL SELECT 'テストベース', '$."テストベース"', 'u'
    UNION ALL SELECT '節.今回の状態.' || column1, '$."節"."今回の状態"."' || column1 || '"', 'p' FROM (VALUES ('追加したテストケース'), ('消したテストケース'), ('中身が変わったテストケース'), ('消えた指摘'), ('増えた指摘'), ('残った指摘'))) n
    WHERE ((n.時 = 'u' AND s.シ = '') OR (n.時 = 'p' AND v.prevp IS NOT NULL)) AND ifnull(json_type(c.j, n.道), '') <> 'array'
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(節.今回の状態.仮に決めた点の件数)がない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, c
    WHERE v.prevp IS NOT NULL AND ifnull(json_type(c.j, '$."節"."今回の状態"."仮に決めた点の件数"'), '') <> 'object'
  UNION ALL SELECT 4, prevp, prevp || ' に、報告に要る欄(節.見出しの分け方、節.仮に決めた点)がない', '前の回のテストケースの JSON のパスを確かめてから、もう一度実行する', 1 FROM v, p
    WHERE p.j IS NOT NULL AND (ifnull(json_type(p.j, '$."節"."見出しの分け方"'), '') <> 'array' OR ifnull(json_type(p.j, '$."節"."仮に決めた点"'), '') <> 'array')
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(節.見出しの分け方)がない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, c, p
    WHERE json_array_length(p.j, '$."節"."見出しの分け方"') > 0 AND ifnull(json_type(c.j, '$."節"."見出しの分け方"'), '') <> 'array'
  UNION ALL SELECT 8, src, src || ' に、報告に要る欄がない(' || k || ' 行目の値を作れない)', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, 報告 WHERE 文 IS NULL
  UNION ALL SELECT 5, 道, 道 || ' を JSON として読めない', 'パスを確かめてから、もう一度実行する', 2 FROM シ WHERE 道 IS NOT NULL AND j IS NULL
  UNION ALL SELECT 6, 道, 'シナリオの JSON に、欄「確定した置き場」がない', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 2 FROM シ WHERE j IS NOT NULL AND ifnull(json_type(j, '$."確定した置き場"'), '') <> 'array'
  UNION ALL SELECT 7, 'シナリオ', '確定した置き場が、今の資料と合わない(' || 文 || ')', 'シナリオを作り直してから、もう一度実行する', 2 FROM (SELECT 文 FROM 置き場の外れ ORDER BY 順 LIMIT 1)) ORDER BY 順;
CREATE VIEW 報告(k, 文) AS
  SELECT 1, 'テストケースを作りました'
  UNION ALL SELECT 2, '- テストケースの JSON: ' || src || CASE WHEN 同じJ THEN '(変更なし)' ELSE '' END FROM v
  UNION ALL SELECT 3, '- テスト仕様書の HTML: ' || html || CASE WHEN 同じH THEN '(変更なし)' ELSE '' END || '(' || chk || ')' FROM v
  UNION ALL SELECT 4, '- 網羅: 確かめている ' || (SELECT count(*) FROM 網羅 WHERE 丸 = '○') || ' 件、確かめていない ' || (SELECT count(*) FROM 網羅 WHERE 丸 = '×') || ' 件、全 ' || (SELECT count(*) FROM 網羅 WHERE 丸 IN ('○', '×')) || ' 件(' || src || ' の `節.網羅`)' FROM v
  UNION ALL SELECT 5, CASE WHEN prevp IS NULL THEN '- 前の回との差: なし(この工程の 1 回目)。調べた候補: ' || (s.st ->> '$."調べた候補"') || note
      ELSE '- 前の回との差: 消えた指摘 ' || json_array_length(s.st, '$."消えた指摘"') || ' 件(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(s.st, '$."消えた指摘"')), 'なし')
        || ')、増えた指摘 ' || json_array_length(s.st, '$."増えた指摘"') || ' 件(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(s.st, '$."増えた指摘"')), 'なし')
        || ')、残った指摘 ' || json_array_length(s.st, '$."残った指摘"') || ' 件。仮に決めた点 ' || ifnull(s.st ->> '$."仮に決めた点の件数"."前の回"', json_array_length(p.j, '$."節"."仮に決めた点"')) || ' 件 → ' || json_array_length(s.s, '$."仮に決めた点"') || ' 件。調べた候補: ' || (s.st ->> '$."調べた候補"') || note END FROM v, s, p
  UNION ALL SELECT 6, CASE WHEN prevp IS NULL THEN '- テストケースの前の回との差: なし(この工程の 1 回目)'
      ELSE '- テストケースの前の回との差: 追加した ' || (SELECT count(*) FROM 追加) || ' 件(' || ifnull((SELECT group_concat(id, '、' ORDER BY i) FROM 追加), 'なし') || ')、消した ' || (SELECT count(*) FROM 消し) || ' 件(' || ifnull((SELECT group_concat(id, '、' ORDER BY i) FROM 消し), 'なし')
        || ')、中身が変わった ' || (SELECT count(*) FROM 変え) || ' 件(' || ifnull((SELECT group_concat(文, '、' ORDER BY i) FROM 変え), 'なし') || ')。承認し直すテストケース: ' || ifnull((SELECT group_concat(id, '、' ORDER BY id) FROM (SELECT id FROM 追加 UNION SELECT id FROM 変え)), 'なし') || '(' || src || ' の `節.今回の状態`)' END FROM v
  UNION ALL SELECT 7, '- 前の回と分け方が変わった見出し: ' || 文 FROM 移った
  UNION ALL SELECT 8, '- テストベースへの指摘: ' || v.src || ' の `節.テストベースへの指摘`(今回の' || s.工程 || 'で ' || (SELECT count(*) FROM 指摘) || ' 件。欠落 ' || (SELECT count(DISTINCT 番号) FROM 指摘 WHERE 種類 = '欠落') || ' 件、矛盾 ' || (SELECT count(DISTINCT 番号) FROM 指摘 WHERE 種類 = '矛盾') || ' 件、曖昧 ' || (SELECT count(DISTINCT 番号) FROM 指摘 WHERE 種類 = '曖昧') || ' 件)' FROM v, s
  UNION ALL SELECT 9, '- 仮に決めた点: ' || json_array_length(s.s, '$."仮に決めた点"') || ' 件(' || src || ' の `節.仮に決めた点`)' FROM v, s
  UNION ALL SELECT 10, '- 足りない箇所: ' || json_array_length(s.s, '$."足りない箇所"') || ' 件(' || src || ' の `節.足りない箇所`)' FROM v, s
  UNION ALL SELECT 11, '- テストしない範囲: ' || src || ' の `節.テストしない範囲`' FROM v
  UNION ALL SELECT 12, '- 読んだ範囲: ' || 文 || '(' || src || ' の `節.読んだ範囲`)' FROM v, 読んだ
  UNION ALL SELECT 13, '- 読んだが、テストケースにしていない候補: ' || (SELECT count(*) FROM s, json_each(s.s, '$."読んだ範囲"."候補"') e WHERE e.value ->> '$."扱い"' = '読んだが、テストケースにしていない') || ' 件(' || src || ' の `節.読んだ範囲`)' FROM v
  UNION ALL SELECT 14, ifnull('- どの候補にも入らなかった見出し: ' || (SELECT group_concat(CASE WHEN substr(w, 1, 7) = '工程の単位: ' THEN substr(w, 8) ELSE w END || ifnull(全部の語('[(（].*[)）]', 理由) ->> 0, ''), '、' ORDER BY i)
        FROM (SELECT i, 理由, r ->> '$."確かめるべきもの"' AS w FROM 網羅 WHERE substr(理由, 1, length('どの候補の流れにも入らなかった')) = 'どの候補の流れにも入らなかった')) || '(' || src || ' の `節.網羅`)', '- どの候補にも入らなかった見出し: なし') FROM v
  UNION ALL SELECT 15, '- テストケースが 0 件のテストの種類: ' || ifnull((SELECT group_concat(名, '、' ORDER BY n) FROM 結合の種類 k
      WHERE NOT (名 = 'インターフェーステスト' AND EXISTS (SELECT 1 FROM シ, json_each(シ.j, '$."テストの決めごと"') r WHERE r.value ->> '$."決めごと"' = 'テストの種類' AND r.value ->> '$."値"' = 'シナリオテストだけ'))
        AND NOT EXISTS (SELECT 1 FROM c, json_each(c.j, '$."テストケース"') t WHERE t.value ->> '$."テストの種類"' = k.名)), 'なし') FROM s WHERE 工程 = '結合';
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY k) FROM 報告);
-- ■ テストケースの表.sql
-- 委任先に渡すテストケースの表を、途中の結果の JSON(step 5-2 か 5-5 の結果)から書く(step 5-3)。テストケースが 0 件なら「なし」の 1 行
-- 欄の値がオブジェクトのとき(前提条件など)は、直す前の表と同じく [object Object] になる
-- 入力は 元=<途中の結果の JSON のパス> 表:=<表を書くパス>。終了は 0、1(読めない、欄がない、書けない)、2(引数)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = '表' AND 値 <> '') AS out;
CREATE VIEW 結果 AS SELECT CASE WHEN ifnull(json_type(中身, '$."決まりと突き合わせたテストケース"'), 'null') <> 'null' THEN '$."決まりと突き合わせたテストケース"' ELSE '$."期待結果の漏れを見たテストケース"' END AS 道, 中身 AS j FROM ファイル WHERE 名前 = '元';
CREATE VIEW ケース AS SELECT e.key AS i, e.value AS c FROM 結果, json_each(結果.j, 結果.道) e WHERE json_type(結果.j, 結果.道) = 'array';
CREATE VIEW 段(i, k, 文) AS SELECT ケース.i, f.column1, group_concat((s.key + 1) || '. ' || (s.value ->> ('$."' || f.column1 || '"')), ' ' ORDER BY s.key)
  FROM ケース, (VALUES ('手順'), ('期待結果')) f, json_each(CASE WHEN json_type(ケース.c, '$."手順"') = 'array' THEN ケース.c -> '$."手順"' ELSE '[]' END) s
  WHERE s.type = 'object' AND ifnull(s.value ->> ('$."' || f.column1 || '"'), '') NOT IN ('', 0) GROUP BY ケース.i, f.column1;
CREATE VIEW 欄(i, k, v) AS
  SELECT ケース.i, f.column1, (CASE json_type((ケース.c -> ('$."' || f.column2 || '"'))) WHEN 'object' THEN '[object Object]' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'array' THEN (SELECT ifnull(group_concat(CASE a.type WHEN 'object' THEN '[object Object]' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE ifnull(a.value, '') END, ','), '') FROM json_each((ケース.c -> ('$."' || f.column2 || '"'))) a) ELSE (ケース.c -> ('$."' || f.column2 || '"')) ->> '$' END) FROM ケース, (VALUES (1, 'ID'), (2, '対象'), (3, 'テスト観点'), (4, '確かめること'), (5, '前提条件'), (6, '準備')) f
  UNION ALL SELECT ケース.i, f.column1, (SELECT 文 FROM 段 WHERE 段.i = ケース.i AND 段.k = f.column2) FROM ケース, (VALUES (7, '手順'), (8, '期待結果')) f;
CREATE VIEW 行(i, s) AS SELECT i, '| ' || group_concat(replace(replace(replace(ifnull(v, ''), char(13) || char(10), ' '), char(10), ' '), '|', '\|'), ' | ' ORDER BY k) || ' |' FROM 欄 GROUP BY i;
CREATE VIEW 文 AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 行) THEN '| ID | 対象 | テスト観点 | 確かめること | 前提条件 | 準備 | 手順 | 期待結果 |' || char(10) || '|---|---|---|---|---|---|---|---|' || char(10) || (SELECT group_concat(s, char(10) ORDER BY i) FROM 行) ELSE 'なし' END || char(10) AS s;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<途中の結果の JSON のパス> 表:=<表を書くパス> の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR out IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' を JSON として読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')', '途中の結果の JSON のパスを確かめてから、もう一度実行する', 1 FROM v, 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT 3, src, src || ' に、テストケースの欄がない(step 5-2 か 5-5 の結果でない)', '途中の結果の JSON のパスを確かめてから、もう一度実行する', 1 FROM v, 結果 WHERE ifnull(json_type(結果.j, 結果.道), '') <> 'array') ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', out, '中身', (SELECT s FROM 文))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || out || '(テストケース ' || (SELECT count(*) FROM ケース) || ' 件)') FROM v;
-- ■ テストケースを書く止まる文.sql
-- write-test-cases-json.js が止まる条件と文。入力は、次の 4 つのうち 1 つ
--   読めない = {何, 道, 符号, 文}(読めなかった JSON と、誤りの e.code と e.message)
--   上書き = {在る, 同じ, yes, 道}(書く先があるか、中身が同じか、--yes があるか)
--   前の形 = {道, 行}(前の回の JSON の形の外れ)
--   工程 = {終了, 出力, 誤り}(工程の範囲の決まりを流した子の終了コード、標準出力の末尾の空白を除いた字、標準エラー)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読 AS SELECT 中身 ->> '$."何"' AS 何, 中身 ->> '$."道"' AS 道, 中身 ->> '$."符号"' AS 符号, 中身 ->> '$."文"' AS 文 FROM ファイル WHERE 名前 = '読めない';
CREATE TABLE 上 AS SELECT 中身 ->> '$."在る"' AS 在る, 中身 ->> '$."同じ"' AS 同じ, 中身 ->> '$."yes"' AS yes, 中身 ->> '$."道"' AS 道 FROM ファイル WHERE 名前 = '上書き';
CREATE TABLE 前 AS SELECT CAST(e.key AS INTEGER) AS o, '前の回の JSON ' || (f.中身 ->> '$."道"') || ' が形を満たさない: ' || e.value AS 文 FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '前の形';
CREATE TABLE 工 AS SELECT 中身 ->> '$."終了"' AS 終, 中身 ->> '$."出力"' AS 出, 中身 ->> '$."誤り"' AS 誤 FROM ファイル WHERE 名前 = '工程';
CREATE VIEW 工の行(o, 文) AS
  SELECT CAST(e.key AS INTEGER), e.value FROM 工, json_each(分ける(出, '\n(?=違反: )')) e WHERE 終 IN (0, 1) AND substr(e.value, 1, 4) = '違反: '
  UNION ALL SELECT 0, 刈る(CASE WHEN substr(誤, 1, 4) = '失敗: ' THEN substr(誤, 5) ELSE 誤 END) FROM 工 WHERE 終 IS NULL OR 終 NOT IN (0, 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読めない', 何 || ' ' || 道 || ' を JSON として読めない(' || coalesce(nullif(符号, ''), 文) || ')', '', 1 FROM 読
  UNION ALL SELECT '上書き', '上書き: ' || 道, '', 3 FROM 上 WHERE 在る AND NOT 同じ AND NOT yes
  UNION ALL SELECT '前の形', 文, '', 1 FROM (SELECT 文 FROM 前 ORDER BY o)
  UNION ALL SELECT '工程', 文, '', 1 FROM (SELECT 文 FROM 工の行 ORDER BY o);
-- ■ トレーサビリティの入力.sql
-- make-trace.mjs が読む 2 つの JSON と、見出しの一覧の合否と、止まる文を決める
-- 入力(中身)は、次の 4 つのうち 1 つ
--   読めない = {道, 符号, 文}(読めなかった JSON と、誤りの e.code と e.message)
--   範囲 = {道, 配列(見出しの一覧が配列か), 行: [null | {範囲(行の範囲があるか)}]}
--   行の欄 = {道, 配列(欄「行」が配列か)}
--   見出し = {ファイル, 行: [{始め, 今(ファイルのその行の見出し。ないときは null), 字(一覧の見出し。字でないときは null), 欠け(一覧に見出しの欄がないか), 表示}]}
-- 問題 は、外れがあるときの 1 行(終了 1)。出す物 空の行 は、行の範囲がない行より先に null の行があるとき [1]。字にできない は、外れの行の見出しを字にできないとき、その位置だけを持つ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT 名前, 中身 AS j FROM ファイル;
CREATE TABLE 先頭 AS SELECT e.type AS 型 FROM 元, json_each(元.j -> '$."行"') e WHERE 名前 = '範囲' AND (e.type = 'null' OR e.value ->> '$."範囲"' = 0) ORDER BY e.key LIMIT 1;
CREATE TABLE 違い AS SELECT CAST(e.key AS INTEGER) AS i, 元.j ->> '$."ファイル"' AS ファイル, e.value ->> '$."始め"' AS 始め, e.value ->> '$."表示"' AS 表示
  FROM 元, json_each(元.j -> '$."行"') e
  WHERE 名前 = '見出し' AND NOT (e.value ->> '$."今"' IS NULL AND e.value ->> '$."欠け"' OR e.value ->> '$."今"' IS NOT NULL AND e.value ->> '$."字"' IS e.value ->> '$."今"')
  ORDER BY e.key LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', (j ->> '$."道"') || ' を JSON として読めない(' || coalesce(nullif(j ->> '$."符号"', ''), j ->> '$."文"') || ')', 'パスと中身を確かめてから、もう一度実行する', 1 FROM 元 WHERE 名前 = '読めない'
  UNION ALL SELECT '', (j ->> '$."道"') || ' の見出しの一覧に、行の範囲がない', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1
    FROM 元 WHERE 名前 = '範囲' AND (j ->> '$."配列"' = 0 OR (SELECT 型 FROM 先頭) = 'object')
  UNION ALL SELECT '', (j ->> '$."道"') || ' に、欄「行」の配列がない', '欄「行」に、決まりのある行を配列で書いてから、もう一度実行する', 1 FROM 元 WHERE 名前 = '行の欄' AND j ->> '$."配列"' = 0
  UNION ALL SELECT '', ファイル || ' の ' || 始め || ' 行が、見出しの一覧の見出し「' || 表示 || '」でない(シナリオを作ったあとに、ファイルが変わった)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1
    FROM 違い WHERE 表示 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '空の行', (SELECT json_group_array(1) FROM 先頭 WHERE 型 = 'null')
  UNION ALL SELECT '字にできない', (SELECT json_group_array(i) FROM 違い WHERE 表示 IS NULL);
-- ■ 出力先のフォルダ.sql
-- 出力先のフォルダと工程から、テストケースの JSON と HTML を書くフォルダを 1 つに決めて 1 行で出す(step 2-2)。単体は出力先そのもの、結合と総合は <出力先>/<業務の名前>。
-- 入力は 出力先:=<出力先のフォルダ>、工程:=<単体、結合、総合>、シナリオ=<シナリオの JSON のパス>(結合と総合で必須)。相対の出力先は相対のまま出す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '出力先' AND 値 <> '') AS o, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 工程, (SELECT 値 FROM 値 WHERE 名前 = 'シナリオのパス') AS s,
  (SELECT 中身 ->> '$."入力の定義"."業務の名前"' FROM ファイル WHERE 名前 = 'シナリオ' AND json_type(中身, '$."入力の定義"."業務の名前"') = 'text') AS 業務;
-- 道の整理(区切りの重なりと . と .. を片付ける。POSIX の path.normalize と同じ並び)。kind は 出力先 か 業務
CREATE VIEW 元の道(kind, p) AS SELECT '出力先', o FROM v WHERE o IS NOT NULL UNION ALL SELECT '業務', o || '/' || 業務 FROM v WHERE o IS NOT NULL AND 業務 IS NOT NULL;
CREATE VIEW 整えた道(kind, p) AS WITH RECURSIVE
  部(kind, i, s) AS (SELECT kind, j.key, j.value FROM 元の道, json_each(分ける(p, '/+')) j),
  r(kind, i, 積, abs) AS (
    SELECT kind, 0, '', substr(p, 1, 1) = '/' FROM 元の道
    UNION ALL SELECT r.kind, r.i + 1, CASE
      WHEN 部.s IN ('', '.') THEN 積
      WHEN 部.s <> '..' THEN CASE WHEN 積 = '' THEN 部.s ELSE 積 || '/' || 部.s END
      WHEN 積 = '' THEN CASE WHEN abs THEN '' ELSE '..' END
      WHEN 積 = '..' OR substr(積, -3) = '/..' THEN 積 || '/..'
      ELSE rtrim(rtrim(積, replace(積, '/', '')), '/') END, abs
    FROM r JOIN 部 ON 部.kind = r.kind AND 部.i = r.i)
  SELECT kind, CASE WHEN abs THEN '/' || 積 WHEN 積 = '' THEN '.' ELSE 積 END FROM r WHERE i = (SELECT count(*) FROM 部 WHERE 部.kind = r.kind);
-- macOS は、同じ名前を NFC と NFD の 2 通りで返すことがあるので、実体の道を NFC にそろえて比べる
CREATE VIEW 先 AS SELECT p AS f, NFC(ifnull(実体(p), 解く(p))) AS f実, NFC(ifnull(実体(親(解く((SELECT s FROM v)))), 解く(親(解く((SELECT s FROM v)))))) AS s実 FROM 整えた道 WHERE kind = '業務';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS 順, '引数' AS 場所, '引数が、出力先:=<出力先のフォルダ> 工程:=<工程> [シナリオ=<シナリオの JSON のパス>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
      WHERE o IS NULL OR ifnull(工程, '') NOT IN ('単体', '結合', '総合') OR (工程 <> '単体' AND ifnull(s, '') = '')
        OR EXISTS (SELECT 1 FROM 値 WHERE 名前 NOT IN ('出力先', '工程', 'シナリオのパス', 'シナリオの誤り', 'シナリオの整形', 'スキルのフォルダ'))
    UNION ALL SELECT 2, s, s || ' を JSON として読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')', 'シナリオの JSON のパスを確かめてから、もう一度頼む', 1 FROM v, 値 WHERE 名前 = 'シナリオの誤り' AND 工程 <> '単体'
    UNION ALL SELECT 3, s, s || ' に、欄「入力の定義」の「業務の名前」がない(古い版で作ったシナリオの JSON)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度頼む', 1 FROM v WHERE 工程 <> '単体' AND (業務 IS NULL OR 空か(業務))
    UNION ALL SELECT 4, s, '業務の名前「' || 業務 || '」は、フォルダの名前にできない', '入力の定義の業務の名前を直し、シナリオを作り直してから、もう一度頼む', 1 FROM v WHERE 工程 <> '単体' AND (業務 REGEXP '[/\\]' OR 業務 IN ('.', '..'))
    UNION ALL SELECT 5, s, 'シナリオの JSON ' || s || ' が、出力先の下の業務の名前のフォルダ ' || f || ' にない', '出力先のフォルダに、シナリオを作ったときの出力先(業務の名前のフォルダの 1 つ上のフォルダ)を指定して、もう一度頼む', 1 FROM v, 先 WHERE 工程 <> '単体' AND f実 <> s実
  ) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE
    WHEN 工程 = '単体' THEN (SELECT CASE WHEN rtrim(p, '/\') = '' THEN substr(p, 1, 1) ELSE rtrim(p, '/\') END FROM 整えた道 WHERE kind = '出力先')
    ELSE (SELECT f FROM 先) END) FROM v;
-- ■ 基本の経路.sql
-- 先に: まとめ.sql/経路元は元.sql
-- 先に: まとめ.sql/基本の経路の共通.sql
-- シナリオの JSON から、基本の経路と、シナリオごとのテストケースにする業務の手順を決めて、結果の JSON を書く
-- 呼び方: 書き出す.mjs 決まり/まとめ.sql/基本の経路.sql 元=<シナリオの JSON> 出力:=<結果の JSON を書くパス>
-- 終了は 0(書けた)、1(JSON を読めないか、書けない)、2(引数の誤り)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> 出力:=<結果の JSON を書くパス> の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元のパス') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '出力') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, p.値, p.値 || ' から ' || ifnull((SELECT 値 FROM 値 WHERE 名前 = '出力'), '') || ' を書けない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', 'パスと JSON の中身を確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '元の誤り' AND p.名前 = '元のパス'
  UNION ALL SELECT 3, p.値, p.値 || ' から ' || (SELECT 値 FROM 値 WHERE 名前 = '出力') || ' を書けない(流れに null の段がある)', 'パスと JSON の中身を確かめてから、もう一度実行する', 1 FROM 値 p WHERE p.名前 = '元のパス' AND EXISTS (SELECT 1 FROM 経の段 WHERE 空)
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '出力'), 'json', json((SELECT j FROM 経路の結果))))
  UNION ALL SELECT '書けない', json_object('理由', (SELECT 値 FROM 値 WHERE 名前 = '元のパス') || ' から {先} を書けない({コード})', '次', 'パスと JSON の中身を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT 値 FROM 値 WHERE 名前 = '出力'));
-- ■ 基本の経路の共通.sql
-- 内部結合のシナリオについて、業務ごとの基本の経路のシナリオと、シナリオごとのテストケースにする業務の手順を決める(references/シナリオからのテストケースの作り方.md の章「テストケースの単位」)
-- 先の決まりが、表「経路元」(j: シナリオの JSON)を作る。結果は、ビュー「経路の結果」(j) に {業務: [{業務, 基本の経路}], シナリオ: [{ID, 業務, 基本の経路か, テストする対象, 済んでいる段}]} で出る
CREATE TABLE 経の決め AS SELECT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_type(m.j, '$."テストの決めごと"') = 'array' THEN m.j -> '$."テストの決めごと"' ELSE '[]' END) r
  WHERE r.type = 'object' AND r.value ->> '$."決めごと"' = 'テストの種類' AND r.value ->> '$."値"' = 'シナリオテストだけ') AS 全 FROM 経路元 m;
CREATE TABLE 経の内 AS SELECT si, o, num, 業, row_number() OVER (PARTITION BY 業 ORDER BY si <> 基, num, si) - 1 AS 順位, 基 = si AS 基か FROM (
  SELECT *, first_value(si) OVER (PARTITION BY 業 ORDER BY ifnull(o ->> '$."種類"' = '主要', 0) DESC, num, si) AS 基 FROM (
    SELECT s.key AS si, s.value AS o, CAST(ifnull(全部の語('\d+', ifnull(字(s.value ->> '$.ID'), 'undefined')) ->> 0, 0) AS INTEGER) AS num, ifnull(s.value -> '$."業務"', 'u') AS 業
    FROM 経路元 m, json_each(CASE WHEN json_type(m.j, '$."シナリオ"') = 'array' THEN m.j -> '$."シナリオ"' ELSE '[]' END) s
    WHERE s.type = 'object' AND s.value ->> '$."区分"' = '内部結合'));
-- 業務の手順。名前が同じ業務の手順は、流れの初めの 1 つだけを数える(初 = 1)
CREATE TABLE 経の段 AS SELECT si, 業, 順位, pos, 名, 対, row_number() OVER (PARTITION BY si, 名 ORDER BY pos) = 1 AS 初, 空 FROM (
  SELECT n.si, n.業, n.順位, f.key AS pos, ifnull(CASE WHEN f.type = 'object' THEN f.value -> '$."名前"' END, 'null') AS 名,
    ifnull(CASE WHEN f.type = 'object' THEN f.value ->> '$."種類"' END, 'undefined') || '：' || ifnull(CASE WHEN f.type = 'object' THEN f.value ->> '$."名前"' END, 'undefined') AS 対, f.type = 'null' AS 空
  FROM 経の内 n, json_each(CASE WHEN json_type(n.o, '$."流れ"') = 'array' THEN n.o -> '$."流れ"' ELSE '[]' END) f);
CREATE INDEX 経の段の索引 ON 経の段(si, pos);
-- 業務の手順の持ち主は、その名前の業務の手順を持つシナリオのうち、順位がいちばん小さい物(基本の経路は 0)
CREATE TABLE 経の持ち AS SELECT d.si, d.pos, d.対 FROM 経の段 d JOIN (SELECT 業, 名, min(順位) AS 最 FROM 経の段 WHERE 初 GROUP BY 業, 名) m ON m.業 = d.業 AND m.名 = d.名 AND m.最 = d.順位, 経の決め k WHERE d.初 AND NOT k.全;
CREATE TABLE 経の対象 AS SELECT n.si, CASE WHEN k.全 THEN json_array(ifnull((SELECT group_concat(対, '→' ORDER BY pos) FROM 経の段 d WHERE d.si = n.si), ''))
    WHEN NOT EXISTS (SELECT 1 FROM 経の持ち h WHERE h.si = n.si) THEN json_array('終わりの状態：' || ifnull(n.o ->> '$."名前"', 'undefined'))
    ELSE (SELECT json_group_array(対) FROM (SELECT 対 FROM 経の持ち h WHERE h.si = n.si ORDER BY pos)) END AS 対象,
  CASE WHEN k.全 THEN json_object(ifnull((SELECT group_concat(対, '→' ORDER BY pos) FROM 経の段 d WHERE d.si = n.si), ''), json('[]'))
    WHEN NOT EXISTS (SELECT 1 FROM 経の持ち h WHERE h.si = n.si) THEN json_object('終わりの状態：' || ifnull(n.o ->> '$."名前"', 'undefined'),
      json((SELECT json_group_array(json(名)) FROM (SELECT 名 FROM 経の段 d WHERE d.si = n.si AND d.初 ORDER BY pos))))
    ELSE (SELECT json_group_object(対, json(前)) FROM (SELECT h.対, (SELECT json_group_array(json(名)) FROM (SELECT 名 FROM 経の段 d WHERE d.si = h.si AND d.初 AND d.pos < h.pos ORDER BY pos)) AS 前 FROM 経の持ち h WHERE h.si = n.si ORDER BY h.pos)) END AS 済
  FROM 経の内 n, 経の決め k;
CREATE VIEW 経の業務 AS SELECT 業, row_number() OVER (ORDER BY num, si) AS 順 FROM (SELECT 業, num, si, row_number() OVER (PARTITION BY 業 ORDER BY num, si) AS r FROM 経の内) WHERE r = 1;
CREATE VIEW 経路の結果(j) AS SELECT json_object(
  '業務', json((SELECT json_group_array(json(v)) FROM (SELECT json_remove(json_object('業務', json(CASE WHEN n.業 = 'u' THEN 'null' ELSE n.業 END), '基本の経路', n.o -> '$.ID'),
      CASE WHEN n.業 = 'u' THEN '$."業務"' ELSE '$."ない"' END, CASE WHEN json_type(n.o, '$.ID') IS NULL THEN '$."基本の経路"' ELSE '$."ない"' END) AS v
    FROM 経の内 n JOIN 経の業務 b ON b.業 = n.業 WHERE n.基か ORDER BY b.順))),
  'シナリオ', json((SELECT json_group_array(json(v)) FROM (SELECT json_remove(json_object('ID', n.o -> '$.ID', '業務', json(CASE WHEN n.業 = 'u' THEN 'null' ELSE n.業 END), '基本の経路か', json(CASE WHEN n.基か THEN 'true' ELSE 'false' END),
      'テストする対象', json(t.対象), '済んでいる段', json(t.済)), CASE WHEN json_type(n.o, '$.ID') IS NULL THEN '$."ID"' ELSE '$."ない"' END, CASE WHEN n.業 = 'u' THEN '$."業務"' ELSE '$."ない"' END) AS v
    FROM 経の内 n JOIN 経の対象 t ON t.si = n.si JOIN 経の業務 b ON b.業 = n.業 ORDER BY n.num, b.順, n.順位))));
-- ■ 工程の範囲.sql
-- テストケースの JSON が、工程の範囲と書き方の決まり(工程ごとの対象と技法と業務の流れ、トレーサビリティと見出しの分け方、前提条件と準備の書き方、作業用の番号と画面の上の位置の語句とパスワードの字を持たないこと)に合うかを確かめる。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/工程の範囲.sql" 対象=<テストケースの JSON>(名前は テストケース-<工程>.json か テストケース-<工程>-<番号>.json)
-- 終了: 0 は問題なし。1 は違反あり(標準出力に 1 行 1 件)。2 は呼び出しの誤りか、JSON を読めないか、名前の形が違う
-- 決まりの中身は、references/テストケースの作り方.md の章「工程ごとの責務の境界」と、references/テストケースの JSON の形.md が決める。形そのもの(欄の抜け、空の値、決まった値の外)は shared/まとめ.sql/テストケース.sql が確かめるので、この決まりは、形が合った JSON の中身だけを見る。
-- write-test-cases-json.js は、対象と、値「工程」(名前か工程の語)と、値「探す」(テストベースを上のフォルダから探し始めるファイル。ないときは対象)を渡して、書く前に同じ決まりを確かめる。
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '対象のパス') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '対象の誤り') AS 誤り,
  (SELECT 中身 FROM ファイル WHERE 名前 = '対象') AS j, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 指定, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE TABLE 工 AS SELECT coalesce(指定, 名前(道)) AS 名, 指定, CASE WHEN coalesce(指定, '') IN ('単体', '結合', '総合') THEN 指定
    WHEN regexp('^テストケース-(単体|結合|総合)(?:-(\d+))?\.json$', coalesce(指定, 名前(道))) THEN 全部の語('^テストケース-(単体|結合|総合)', coalesce(指定, 名前(道))) ->> 0 END AS 工程 FROM 引;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, NULL, 2 FROM (
  SELECT 0 AS o, '引数' AS 場所, '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/工程の範囲.sql" 対象=<テストケースの JSON のパス>' AS 理由 FROM 引 WHERE 余り OR (道 IS NULL AND 指定 IS NULL)
  UNION ALL SELECT 1, 名, '失敗: ' || 名 || ' の名前が、テストケース-<工程>.json ' || CASE WHEN 指定 IS NULL THEN 'か テストケース-<工程>-<番号>.json ' ELSE '' END || 'の形でない' FROM 工 WHERE 名 IS NOT NULL AND 工程 IS NULL
  UNION ALL SELECT 2, 道, '失敗: ' || 道 || ' を JSON として読めない(' || CASE WHEN 誤り GLOB 'E[A-Z]*:*' THEN substr(誤り, 1, instr(誤り, ':') - 1) ELSE 誤り END || ')' FROM 引 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 3, 道, '失敗: ' || 道 || ' が JSON のオブジェクトでない' FROM 引 WHERE 誤り IS NULL AND j IS NOT NULL AND json_type(j) <> 'object'
) ORDER BY o;

CREATE TABLE 本 AS SELECT CASE WHEN json_type(j) = 'object' THEN j ELSE '{}' END AS j, 工.工程 AS 工程 FROM 引, 工 WHERE NOT EXISTS (SELECT 1 FROM 問題);
-- JSON のすべての値と、その場所の名前(a.b[0].c)
CREATE TABLE 木 AS SELECT id, parent, key, type, value FROM 本, json_tree(本.j);
CREATE INDEX 木の親 ON 木(parent);
CREATE INDEX 木の番号 ON 木(id);
CREATE TABLE 道筋 AS WITH RECURSIVE p(id, path, type, value) AS (
  SELECT id, '', type, value FROM 木 WHERE parent IS NULL
  UNION ALL SELECT t.id, CASE WHEN p.type = 'array' THEN p.path || '[' || t.key || ']' WHEN p.path = '' THEN t.key ELSE p.path || '.' || t.key END, t.type, t.value FROM p JOIN 木 t ON t.parent = p.id)
  SELECT id, path, type, value FROM p;
CREATE TABLE 字 AS SELECT row_number() OVER (ORDER BY id) AS o, path, value AS v FROM 道筋 WHERE type = 'text';
CREATE INDEX 字の場所 ON 字(path);

-- 配列の欄の行。オブジェクトでない行は空のオブジェクトとして読む
CREATE TABLE 行(名 TEXT, i INTEGER, r TEXT);
INSERT INTO 行 SELECT k.名, CAST(e.key AS INTEGER), CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END
  FROM (SELECT 'テストケース' AS 名, '$.テストケース' AS p UNION ALL SELECT '技法', '$.節.テスト技法の選定' UNION ALL SELECT '網羅', '$.節.網羅' UNION ALL SELECT 'トレース', '$.節.トレーサビリティ' UNION ALL SELECT '見出し', '$.節.見出しの分け方') k,
    本, json_each(CASE WHEN json_type(本.j, k.p) = 'array' THEN 本.j -> k.p ELSE '[]' END) e;
CREATE TABLE 事例 AS SELECT i, r, CASE WHEN json_type(r, '$.ID') = 'text' THEN r ->> '$.ID' ELSE '' END AS id, CASE WHEN json_type(r, '$.対象') = 'text' THEN r ->> '$.対象' ELSE '' END AS 対象 FROM 行 WHERE 名 = 'テストケース';
CREATE TABLE 違反(g INTEGER, a INTEGER, b INTEGER, s TEXT);

INSERT INTO 違反 SELECT 1, 0, 0, 工程 || ' の 工程: 欄「工程」が「' || coalesce(本.j ->> '$.工程', CASE json_type(j, '$.工程') WHEN 'null' THEN 'null' ELSE 'undefined' END) || '」で、名前の工程「' || 工程 || '」と違う' FROM 本 WHERE (j ->> '$.工程') IS NOT 工程 OR json_type(j, '$.工程') <> 'text';
INSERT INTO 違反 SELECT 2, i, 0, 工程 || ' の ' || id || ': 単体のテストケースの対象「' || 対象 || '」が「→」を持つ(移るところの受け渡しは結合で確かめる)' FROM 事例, 本 WHERE 工程 = '単体' AND instr(対象, '→');
INSERT INTO 違反 SELECT 2, i, 0, 工程 || ' の ' || id || ': 結合のテストケースの対象「' || 対象 || '」が、業務の手順(<種類>：<業務の手順の名前>)、流れ、終わりの状態、失敗の扱いのどの形でもない(1 つの機能の中のことは単体で確かめる)' FROM 事例, 本 WHERE 工程 = '結合' AND NOT regexp('^(画面|処理|外部|終わりの状態|失敗の扱い)：', 対象);

CREATE TABLE 技 AS SELECT i, CASE WHEN json_type(r, '$.テスト条件') = 'text' THEN r ->> '$.テスト条件' ELSE '' END AS 条件,
  (r ->> '$.技法.シナリオテスト.判定') IS '使った' AS シ, (r ->> '$.技法.境界値分析.判定') IS '使った' AS 境, (r ->> '$.技法.同値分割法.判定') IS '使った' AS 同 FROM 行 WHERE 名 = '技法';
CREATE TABLE 有 AS SELECT 工程 FROM 本 WHERE EXISTS (SELECT 1 FROM 事例);
INSERT INTO 違反 SELECT 3, i, 0, 工程 || ' の テスト技法の選定「' || 条件 || '」: シナリオテストを「使った」にしている(シナリオテストは結合と総合で使う)' FROM 技, 有 WHERE 工程 = '単体' AND シ;
INSERT INTO 違反 SELECT 3, i, n.k, 工程 || ' の テスト技法の選定「' || 条件 || '」: ' || n.t || 'を「使った」にしている(値の範囲と端は単体で確かめる)' FROM 技, 有, (SELECT 0 AS k, '境界値分析' AS t UNION ALL SELECT 1, '同値分割法') n WHERE 工程 = '結合' AND CASE n.k WHEN 0 THEN 境 ELSE 同 END;
INSERT INTO 違反 SELECT 4, 0, 0, 工程 || ' の テスト技法の選定: シナリオテストを「使った」のテスト条件がない(結合のテスト条件は、テストケースの単位ごとにシナリオテストで作る)' FROM 有 WHERE 工程 = '結合' AND NOT EXISTS (SELECT 1 FROM 技 WHERE シ);
INSERT INTO 違反 SELECT 5, 0, 0, 工程 || ' の 網羅: 種類「業務の流れ(主要業務)」の行が ' || 主 || ' 行で、業務の流れ ' || 本数 || ' 本より少ない' FROM (SELECT 工程,
    (SELECT count(*) FROM 行 WHERE 名 = '網羅' AND (r ->> '$.種類') IS '業務の流れ(主要業務)') AS 主,
    max(1, (SELECT count(DISTINCT 全部の語('\((業務：[^()]*)\)\s*$', CASE WHEN json_type(r, '$.確かめるべきもの') = 'text' THEN r ->> '$.確かめるべきもの' ELSE '' END) ->> 0) FROM 行 WHERE 名 = '網羅' AND (r ->> '$.種類') IS '移るところ')) AS 本数
  FROM 有 WHERE 工程 = '結合') WHERE 主 < 本数;
INSERT INTO 違反 SELECT 3, i, 0, 工程 || ' の テスト技法の選定「' || 条件 || '」: 境界値分析を「使った」にしている(値の範囲と端は単体で確かめる)' FROM 技, 有 WHERE 工程 = '総合' AND 境;
INSERT INTO 違反 SELECT 4, 0, 0, 工程 || ' の テスト技法の選定: シナリオテストを「使った」のテスト条件がない' FROM 有 WHERE 工程 = '総合' AND NOT EXISTS (SELECT 1 FROM 技 WHERE シ);
INSERT INTO 違反 SELECT 5, 0, 0, 工程 || ' の 網羅: 種類「業務の流れ(主要業務)」か「業務の流れ(例外業務)」の行がない' FROM 有 WHERE 工程 = '総合' AND NOT EXISTS (SELECT 1 FROM 行 WHERE 名 = '網羅' AND regexp('^業務の流れ\((主要|例外)業務\)$', r ->> '$.種類'));

-- 範囲の見出しの行の扱いと、網羅の × の行
CREATE TABLE 見 AS SELECT i, CASE WHEN json_type(r, '$.ファイル') = 'text' THEN r ->> '$.ファイル' ELSE '' END AS f, CASE WHEN json_type(r, '$.見出し') = 'text' THEN r ->> '$.見出し' ELSE '' END AS 名,
  CASE WHEN json_type(r, '$.分け方') = 'text' THEN r ->> '$.分け方' ELSE '' END AS 分 FROM 行 WHERE 名 = '見出し';
CREATE TABLE 跡 AS SELECT i, f, 扱, s, e, CASE WHEN s整 AND e整 THEN e - s + 1 END AS n, f || ':' || CASE WHEN s字 = e字 AND s型 = e型 THEN s字 ELSE s字 || '-' || e字 END AS 位置 FROM (
  SELECT i, CASE WHEN json_type(r, '$.ファイル') = 'text' THEN r ->> '$.ファイル' ELSE '' END AS f, r ->> '$.扱い' AS 扱, r ->> '$.開始行' AS s, r ->> '$.終了行' AS e,
    coalesce(json_type(r, '$.開始行'), '') IN ('integer', 'real') AND (r ->> '$.開始行') = CAST(r ->> '$.開始行' AS INTEGER) AS s整, coalesce(json_type(r, '$.終了行'), '') IN ('integer', 'real') AND (r ->> '$.終了行') = CAST(r ->> '$.終了行' AS INTEGER) AS e整,
    coalesce(r ->> '$.開始行', CASE json_type(r, '$.開始行') WHEN 'null' THEN 'null' ELSE 'undefined' END) AS s字, coalesce(r ->> '$.終了行', CASE json_type(r, '$.終了行') WHEN 'null' THEN 'null' ELSE 'undefined' END) AS e字,
    coalesce(json_type(r, '$.開始行'), 'undefined') AS s型, coalesce(json_type(r, '$.終了行'), 'undefined') AS e型 FROM 行 WHERE 名 = 'トレース');
CREATE INDEX 跡のファイル ON 跡(f, i);
CREATE TABLE 見出し順 AS SELECT *, row_number() OVER (PARTITION BY f ORDER BY i) AS k FROM 見 WHERE 名 <> '(見出しの前)';
CREATE INDEX 見出し順の場所 ON 見出し順(f, k);
CREATE TABLE ファイル順 AS SELECT f, min(o) AS o FROM (SELECT f, i AS o FROM 見 UNION ALL SELECT f, 1000000000 + i FROM 跡 WHERE n IS NOT NULL AND 扱 IS '見出し') GROUP BY f;
CREATE TABLE ファイル数 AS SELECT f, o, coalesce((SELECT sum(n) FROM 跡 t WHERE t.f = a.f AND t.扱 IS '見出し'), 0) AS 見出し行, (SELECT count(*) FROM 見出し順 h WHERE h.f = a.f) AS 件 FROM ファイル順 a;
CREATE TABLE 欠 AS SELECT f, min(i) AS o FROM 跡 WHERE n IS NOT NULL AND f NOT IN (SELECT f FROM 見) GROUP BY f;
INSERT INTO 違反 SELECT 6, o, 0, 工程 || ' の 見出しの分け方: ' || f || ' の行が節「トレーサビリティ」にあるのに、節「見出しの分け方」にこのファイルの行が 1 行もない' FROM 欠, 本;
INSERT INTO 違反 SELECT 7, o, 0, 工程 || ' の 見出しの分け方: ' || f || ' の見出しの行が ' || 件 || ' 行で、節「トレーサビリティ」の扱い「見出し」の行 ' || 見出し行 || ' 行と数が合わない' FROM ファイル数, 本 WHERE f NOT IN (SELECT f FROM 欠) AND 見出し行 <> 件;
-- 見出しでない行が入る見出し。同じファイルの、前にある扱い「見出し」の行の数で決まる
CREATE TABLE 属 AS SELECT t.i, t.f, t.扱, t.位置, CASE WHEN v.seen = 0 THEN (SELECT max(i) FROM 見 p WHERE p.f = t.f AND p.名 = '(見出しの前)') ELSE (SELECT h.i FROM 見出し順 h WHERE h.f = t.f AND h.k = v.seen) END AS h
  FROM 跡 t JOIN ファイル数 a ON a.f = t.f AND a.見出し行 = a.件 JOIN (SELECT i, coalesce(sum(CASE WHEN 扱 IS '見出し' THEN n END) OVER (PARTITION BY f ORDER BY i), 0) AS seen FROM 跡) v ON v.i = t.i
  WHERE t.n IS NOT NULL AND t.扱 IS NOT '見出し';
INSERT INTO 違反 SELECT 8, x.i, 0, 工程 || ' の トレーサビリティ「' || x.位置 || '」: 範囲の見出し「' || h.名 || '」の行の扱いが「参照の見出しの決まり(候補の外)」である(この扱いは参照の見出しの行だけに使い、範囲の見出しの行は「候補の外」とする)'
  FROM 属 x JOIN 見 h ON h.i = x.h, 本 WHERE h.分 = '範囲' AND x.扱 = '参照の見出しの決まり(候補の外)';
CREATE TABLE 外 AS SELECT x.h, x.i, x.位置 FROM 属 x JOIN 見 h ON h.i = x.h WHERE h.分 = '範囲' AND x.扱 = '候補の外';
CREATE INDEX 外の見出し ON 外(h);
-- 網羅の × の行と、理由の括弧の中の位置
CREATE TABLE 単位行 AS SELECT i, r ->> '$.確かめるべきもの' AS 名, CASE WHEN json_type(r, '$.確かめていない理由') = 'text' THEN r ->> '$.確かめていない理由' ELSE '' END AS 理由 FROM 行 WHERE 名 = '網羅' AND (r ->> '$.種類') IS '工程の単位' AND (r ->> '$.網羅') IS '×';
CREATE TABLE 括弧 AS SELECT i, 名, CASE WHEN instr(t, ')') THEN 全部の語('^([\s\S]*)\)[^)]*$', t) ->> 0 ELSE t END AS t FROM (SELECT i, 名, CASE WHEN instr(理由, '(') THEN substr(理由, instr(理由, '(') + 1) ELSE 理由 END AS t FROM 単位行);
CREATE TABLE 挙げ AS SELECT 括弧.i, 刈る(x.value) AS 位置 FROM 括弧, json_each(分ける(括弧.t, '、')) x;
CREATE TABLE 見る見出し AS SELECT h.i, h.名, h.f, d.o, CASE WHEN h.名 = '(見出しの前)' THEN 0 ELSE (SELECT k FROM 見出し順 s WHERE s.i = h.i) END AS k FROM 見 h JOIN ファイル数 d ON d.f = h.f
  WHERE EXISTS (SELECT 1 FROM 外 WHERE 外.h = h.i);
INSERT INTO 違反 SELECT 9, h.o, h.k, 工程 || ' の 網羅: 範囲の見出し「' || h.名 || '」が扱い「候補の外」の行(' || (SELECT group_concat(位置, '、' ORDER BY i) FROM 外 WHERE 外.h = h.i) || ')を持つのに、「工程の単位: ' || h.名 || '」の × の行がない'
  FROM 見る見出し h, 本 WHERE NOT EXISTS (SELECT 1 FROM 単位行 u WHERE u.名 = '工程の単位: ' || h.名);
INSERT INTO 違反 SELECT 9, h.o, h.k, 工程 || ' の 網羅「工程の単位: ' || h.名 || '」: 確かめていない理由の括弧が、扱い「候補の外」の行(' || (SELECT group_concat(位置, '、' ORDER BY i) FROM 外 WHERE 外.h = h.i) || ')のすべてを持たない'
  FROM 見る見出し h, 本 WHERE EXISTS (SELECT 1 FROM 単位行 u WHERE u.名 = '工程の単位: ' || h.名)
    AND NOT EXISTS (SELECT 1 FROM 単位行 u WHERE u.名 = '工程の単位: ' || h.名 AND NOT EXISTS (SELECT 1 FROM 外 WHERE 外.h = h.i AND NOT EXISTS (SELECT 1 FROM 挙げ a WHERE a.i = u.i AND a.位置 = 外.位置)));

-- 前提条件は、前のテストケースを指さない
INSERT INTO 違反 SELECT 10, c.i, p.k * 10 + n.k, 工程 || ' の ' || c.id || ': 欄「前提条件」の' || p.p || 'の' || n.n || 'が、テストケースの ID か「前の行」の語を持つ(前提条件は、前のテストケースを指さずに、そのテストケースだけで分かる状態で書く)'
  FROM 事例 c, 本, (SELECT 0 AS k, '実施する利用者' AS p UNION ALL SELECT 1, '開始する画面' UNION ALL SELECT 2, '事前のデータ') p, (SELECT 0 AS k, '役割' AS n UNION ALL SELECT 1, '名前' UNION ALL SELECT 2, 'URL' UNION ALL SELECT 3, '内容') n,
    (SELECT c2.i AS i2 FROM 事例 c2) d
  WHERE d.i2 = c.i AND json_type(c.r, '$.前提条件.' || p.p || '.' || n.n) = 'text' AND (c.r ->> ('$.前提条件.' || p.p || '.' || n.n)) <> ''
    AND (instr(c.r ->> ('$.前提条件.' || p.p || '.' || n.n), '前の行') OR EXISTS (SELECT 1 FROM 事例 x WHERE x.id <> '' AND instr(c.r ->> ('$.前提条件.' || p.p || '.' || n.n), x.id)));

-- 「TC-<番号>〜TC-<番号>」の範囲は、テストケースにない ID をまたがない
CREATE TABLE 範囲 AS SELECT span, min(o) AS o, substr(span, 4, instr(span, '〜') - 4) AS a, substr(span, instr(span, '〜') + 4) AS b FROM (
  SELECT 字.o * 10000 + CAST(m.key AS INTEGER) AS o, m.value AS span FROM 字, json_each(全部の語('TC-\d+〜TC-\d+', 字.v)) m) GROUP BY span;
CREATE TABLE 欠番 AS WITH RECURSIVE k(o, a, b, n) AS (SELECT o, a, b, CAST(a AS INTEGER) FROM 範囲 WHERE CAST(a AS INTEGER) <= CAST(b AS INTEGER)
  UNION ALL SELECT o, a, b, n + 1 FROM k WHERE n + 1 <= min(CAST(b AS INTEGER), CAST(a AS INTEGER) + 9999))
  SELECT o, n, 'TC-' || CASE WHEN length(CAST(n AS TEXT)) < length(a) THEN substr(replace(hex(zeroblob(length(a))), '00', '0') || n, -length(a)) ELSE n END AS id FROM k;
INSERT INTO 違反 SELECT 11, r.o, 0, 工程 || ' の 範囲「' || r.span || '」: テストケースにない ' || (SELECT group_concat(id, '、' ORDER BY n) FROM (SELECT id, n FROM 欠番 g WHERE g.o = r.o AND g.id NOT IN (SELECT id FROM 事例) ORDER BY n LIMIT 5)) || ' をまたぐ(欠番をまたぐ範囲は、欠番の前と後に分けて書く)'
  FROM 範囲 r, 本 WHERE EXISTS (SELECT 1 FROM 欠番 g WHERE g.o = r.o AND g.id NOT IN (SELECT id FROM 事例));

-- 作業用の矛-番号を持たない(トレーサビリティの「原文」は、テストベースの文の写しなので見ない)
INSERT INTO 違反 SELECT 12, min(字.o * 10000 + CAST(m.key AS INTEGER)), 0, 工程 || ' の ' || 字.path || ': 作業用の番号「' || m.value || '」が残っている(矛盾の番号は、指摘-番号に書き換える)'
  FROM 字, 本, json_each(全部の語('矛-\d+', 字.v)) m WHERE NOT regexp('(^|\.)原文$', 字.path) GROUP BY 字.path, m.value;

-- テストケースの欄ごとの決まり
CREATE TABLE 欄 AS SELECT 字.o, 字.path, 字.v, c.id, CASE WHEN substr(rest, 1, 4) = '前提条件' THEN '前提条件' WHEN substr(rest, 1, 2) = '準備' THEN '準備'
    WHEN regexp('^手順\[\d+\]\.手順$', rest) THEN '手順' WHEN regexp('^手順\[\d+\]\.期待結果$', rest) THEN '期待結果' ELSE rest END AS col
  FROM (SELECT o, path, v, CAST(substr(path, 8, instr(path, '].') - 8) AS INTEGER) AS i, substr(path, instr(path, '].') + 2) AS rest FROM 字 WHERE regexp('^テストケース\[\d+\]\.', path)) 字 JOIN 事例 c ON c.i = 字.i;
CREATE INDEX 欄の順 ON 欄(path);
CREATE TABLE 見る欄 AS SELECT o, id, col, v, CASE WHEN col = '期待結果' THEN (SELECT group_concat(x.value, '' ORDER BY x.key) FROM json_each(分ける(v, '外した項目: [^()]*\(設計書の矛盾。指摘-\d+\)')) x) ELSE v END AS 除いた FROM 欄 WHERE col IN ('前提条件', '準備', '手順', '期待結果');
INSERT INTO 違反 SELECT 13, a.o, 1000 + min(CAST(m.key AS INTEGER)), 工程 || ' の ' || a.id || ': 欄「' || col || '」が' || CASE WHEN col = '期待結果' THEN '、外した項目の文のほかに' ELSE '' END || '指摘-番号「' || m.value || '」を持つ(矛盾の項目の部品と値は、役割の呼び名と仮-番号で指し、指摘-番号は欄「期待結果」の外した項目の文だけに書く)'
  FROM 見る欄 a, 本, json_each(全部の語('指摘-\d+', a.除いた)) m GROUP BY a.o, m.value;
INSERT INTO 違反 SELECT 13, a.o, 100000 + min(CAST(m.key AS INTEGER)), 工程 || ' の ' || a.id || ': 欄「' || col || '」が、部品を画面の上の位置「' || m.value || '」で指す(部品は、役割の呼び名と仮-番号で指す)'
  FROM 見る欄 a, 本, json_each(全部の語('(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)', a.除いた)) m WHERE col <> '前提条件' GROUP BY a.o, m.value;
INSERT INTO 違反 SELECT 13, o, 10000000, 工程 || ' の ' || id || ': 欄「' || col || '」が、伏せた字「<パスワードの字>」を持つ(正しいログインの情報は、字を書かず、「<アカウントの種類> のパスワード」のようにアカウントの参照で書く)' FROM 見る欄, 本 WHERE instr(v, '<パスワードの字>');

-- テストベースが書いたパスワードの字。違反の行には値を書かず、テストベースの行の番号だけを書く
-- 値は 伏せる値 から読み、同じ値かを分ける番号だけを表に残す。テストベースは、今のフォルダ、対象のフォルダ、その上のフォルダの順に探す
CREATE TABLE 探す所 AS WITH RECURSIVE d(k, p) AS (SELECT 1, 親(解く(coalesce((SELECT 値 FROM 値 WHERE 名前 = '探す'), 道))) FROM 引 WHERE 道 IS NOT NULL UNION ALL SELECT k + 1, 親(p) FROM d WHERE 親(p) <> p) SELECT k, p FROM d;
CREATE TABLE 基 AS SELECT i, b, p FROM (SELECT i, b, p, min(k) FROM (
    SELECT e.key AS i, e.value AS b, 0 AS k, 解く(e.value) AS p FROM 本, json_each(本.j, '$.テストベース') e WHERE json_type(本.j, '$.テストベース') = 'array' AND e.type = 'text' AND e.value <> ''
    UNION ALL SELECT e.key, e.value, d.k, 道(d.p, e.value) FROM 本, json_each(本.j, '$.テストベース') e, 探す所 d WHERE json_type(本.j, '$.テストベース') = 'array' AND e.type = 'text' AND e.value <> '' AND e.value NOT GLOB '/*')
  WHERE ファイルか(p) AND 全文(p) IS NOT NULL GROUP BY i);
CREATE TABLE 当 AS WITH 伏(i, b, n, k, 値) AS MATERIALIZED (SELECT 基.i, b, l.value ->> 0, v.key, v.value FROM 基, json_each(伏せる値(p)) l, json_each(l.value, '$[1]') v
    WHERE json_array_length(全部の語('[\s\S]', v.value)) >= 4 AND NOT instr(v.value, '<パスワードの字>'))
  SELECT row_number() OVER (ORDER BY 伏.i, 伏.n, 伏.k, 字.o) AS o, 伏.b, 伏.n, 字.path AS 道, dense_rank() OVER (ORDER BY 伏.値) AS 番号 FROM 伏 JOIN 字 ON instr(字.v, 伏.値);
INSERT INTO 違反 SELECT 14, min(当.o), 0, 工程 || ' の ' || coalesce(欄.id, 当.道) || ': ' || CASE WHEN 欄.id IS NULL THEN '' ELSE '欄「' || 欄.col || '」が、' END || 'テストベース ' || b || ' の ' || n || ' 行のパスワードの字を持つ(正しいログインの情報は、字を書かず、「<アカウントの種類> のパスワード」のようにアカウントの参照で書く)'
  FROM 当 LEFT JOIN 欄 ON 欄.path = 当.道, 本 GROUP BY coalesce(欄.id, 当.道), coalesce('欄「' || 欄.col || '」が、', ''), 番号;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 違反) THEN (SELECT json_group_array('違反: ' || s ORDER BY g, a, b) FROM 違反)
    ELSE (SELECT json_array('問題なし: ' || 道 || '(' || 本.工程 || '、テストケース ' || (SELECT count(*) FROM 事例) || ' 件、パスワードの字を比べたテストベース ' || (SELECT count(*) FROM 基) || ' 件(欄「テストベース」の '
        || (SELECT count(*) FROM json_each(CASE WHEN json_type(本.j, '$.テストベース') = 'array' THEN 本.j -> '$.テストベース' ELSE '[]' END) e WHERE e.type = 'text' AND e.value <> '') || ' 件のうち))') FROM 引, 本) END
  UNION ALL SELECT '終了', EXISTS (SELECT 1 FROM 違反);
-- ■ 指摘の欄.sql
-- テストケースの JSON(部分の JSON も可)の 節.テストベースへの指摘 の 1 件ごとの 問題、直し方の案、影響が、4 つの条件を満たすかを確かめる(step 6-2)。入力は 材料(JSON のパス)
-- 条件は、a. 末尾(末尾の空白を除く)が「。」。b. 「<」と「>」で囲んだ空欄がない(「<」の直後が空白、数字、「/」のもの、半角だけのもの、「 か 」を持つもの、<パスワードの字> は空欄としない)。
-- c. 「。」で区切り空白を除いた隣り合う 2 文が同じでない。d. 影響が、「」の引用のほかに、部品を画面の上の位置で指す語句を持たない。指摘の名前は、欄 key か、指摘-<番号>
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('材料', '失敗: 引数が 1 個でない。', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/指摘の欄.sql" 材料:="<JSON のパス>" の形で実行する。');
CREATE TABLE 読み AS SELECT 値 AS パス, CASE WHEN json_valid(全文(値)) THEN 全文(値) END AS j FROM 値 WHERE 名前 = '材料';
CREATE TABLE 一覧表 AS SELECT パス, j, CASE WHEN json_type(j) = 'object' AND ifnull(json_type(j, '$."節"'), 'object') = 'object' THEN ifnull(j -> '$."節"."テストベースへの指摘"', '[]') END AS l FROM 読み;
CREATE TABLE 行 AS SELECT e.key + 1 AS n, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o, e.type AS 型 FROM 一覧表, json_each(CASE WHEN json_type(l) = 'array' THEN l ELSE '[]' END) e;
CREATE TABLE 名 AS SELECT n, o, 型, CASE WHEN json_type(o, '$.key') = 'text' AND o ->> '$.key' <> '' THEN o ->> '$.key' WHEN json_type(o, '$."番号"') = 'integer' THEN '指摘-' || (o ->> '$."番号"') END AS k FROM 行;
CREATE TABLE 欄の名前(順 INTEGER, 欄 TEXT);
INSERT INTO 欄の名前 VALUES(1, '問題'), (2, '直し方の案'), (3, '影響');
CREATE TABLE 欄 AS SELECT n, k, 順, 欄, o ->> ('$."' || 欄 || '"') AS t FROM 名, 欄の名前 WHERE k IS NOT NULL AND json_type(o, '$."' || 欄 || '"') = 'text';
CREATE TABLE 失敗(文 TEXT);
INSERT INTO 失敗 SELECT パス || ' を JSON として読めない' FROM 読み WHERE j IS NULL;
INSERT INTO 失敗 SELECT パス || ' が JSON のオブジェクトでない' FROM 読み WHERE json_type(j) <> 'object';
INSERT INTO 失敗 SELECT パス || ' の 節 がオブジェクトでない' FROM 読み WHERE json_type(j) = 'object' AND ifnull(json_type(j, '$."節"'), 'object') <> 'object';
INSERT INTO 失敗 SELECT パス || ' の 節.テストベースへの指摘 が配列でない' FROM 一覧表 WHERE l IS NOT NULL AND json_type(l) <> 'array';
INSERT INTO 失敗 SELECT パス || ' の 節.テストベースへの指摘 の ' || n || ' 件目' || CASE WHEN 型 <> 'object' THEN ' がオブジェクトでない' ELSE ' が key か 番号 を持たない' END FROM 名, 読み WHERE 型 <> 'object' OR k IS NULL;
INSERT INTO 失敗 SELECT パス || ' の 節.テストベースへの指摘 の ' || n || ' 件目(' || k || ')の ' || 欄 || ' が文字でない' FROM 名, 欄の名前, 読み WHERE 型 = 'object' AND k IS NOT NULL AND ifnull(json_type(o, '$."' || 欄 || '"'), '') <> 'text';
CREATE TABLE 文 AS SELECT n, 順, p.key AS i, p.value AS s, (SELECT ifnull(group_concat(x.value, ''), '') FROM json_each(分ける(p.value, '\s')) x) AS 詰め FROM 欄, json_each(分ける(t, '。')) p;
CREATE TABLE 違反(n INTEGER, 順 INTEGER, 条件順 INTEGER, k TEXT, 欄 TEXT, 条件 TEXT, 文 TEXT);
INSERT INTO 違反 SELECT n, 順, 1, k, 欄, '末尾が「。」で終わらない', ifnull((SELECT s FROM 文 WHERE 文.n = 欄.n AND 文.順 = 欄.順 AND 詰め <> '' ORDER BY i DESC LIMIT 1), t) FROM 欄 WHERE NOT t REGEXP '。\s*$';
INSERT INTO 違反 SELECT n, 順, 2, k, 欄, '空欄 ' || m.value || ' が残っている', ifnull((SELECT s || '>' FROM 文 WHERE 0), ifnull((SELECT s FROM 文 WHERE 文.n = 欄.n AND 文.順 = 欄.順 AND instr(s, m.value) > 0 ORDER BY i LIMIT 1), m.value))
  FROM 欄, json_each(全部の語('<(?![\s0-9/])[^<>\n]*>', t)) m WHERE m.value <> '<パスワードの字>' AND instr(m.value, ' か ') = 0 AND NOT m.value REGEXP '^<[A-Za-z][\x20-\x7e]*>$';
INSERT INTO 違反 SELECT n, 順, 3, k, 欄, '隣り合う 2 文が同じ', 詰め FROM (SELECT 欄.n, 欄.順, k, 欄, 詰め, lag(詰め) OVER (PARTITION BY 欄.n, 欄.順 ORDER BY i) AS 前 FROM 欄 JOIN 文 ON 文.n = 欄.n AND 文.順 = 欄.順 WHERE 詰め <> '') WHERE 詰め = 前;
CREATE TABLE 引用なし AS SELECT n, 順, i, s, (SELECT ifnull(group_concat(x.value, ''), '') FROM json_each(分ける(s, '「[^「」]*」')) x) AS 外 FROM 文;
INSERT INTO 違反 SELECT DISTINCT n, 順, 4, k, 欄, '部品を画面の上の位置「' || m.value || '」で指す', ifnull((SELECT s FROM 引用なし q WHERE q.n = 欄.n AND q.順 = 欄.順 AND instr(外, m.value) > 0 ORDER BY i LIMIT 1), t)
  FROM 欄, json_each(全部の語('(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)', (SELECT ifnull(group_concat(x.value, ''), '') FROM json_each(分ける(t, '「[^「」]*」')) x))) m WHERE 欄 = '影響';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '材料', '失敗: ' || 文, 'JSON のパスと中身の形を直して、もう一度実行する。', 2 FROM 失敗
  UNION ALL SELECT * FROM (SELECT k, '違反: ' || k || ' の ' || 欄 || ': ' || 条件 || ': 「' || substr(刈る(文), 1, 40) || '」', '指摘の材料の JSON の該当の欄を直して、もう一度実行する。', 1 FROM 違反 WHERE NOT EXISTS (SELECT 1 FROM 失敗) ORDER BY n, 順, 条件順);
CREATE VIEW 知らせ AS SELECT '問題なし: 指摘 ' || (SELECT count(*) FROM 行) || ' 件の問題、直し方の案、影響が、4 つの条件を満たす' AS 文 WHERE NOT EXISTS (SELECT 1 FROM 問題);
-- ■ 決まりの行の確かめ.sql
-- 決まりの行の JSON の 1 行ごとが、ファイルの行と、見出しの一覧の分け方と、AI が書く扱いの決まりに合うかを決める。make-trace.mjs が、トレーサビリティの部分の JSON を書く前に呼ぶ
-- 入力(すべて中身): 決まりの行=欄「行」の配列、ファイル=見出しの一覧のファイルの [{名, 行の数}]、見た=ファイルの行に当たった決まりの行の [{順(決まりの行の位置), 種(見出し か 空の行 か 空の字), 一覧外, 分け方, 指されない, 引かれた(どれかのシナリオの出典に入る)}]
-- 問題 は、外れごとに 1 行(ファイル、行の番号の順。終了 1)
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('決まりの行'), ('ファイル'), ('見た'));
-- AI が書く扱い。決まり=1 は決まりを持つ扱い、0 は理由だけを持つ扱い
CREATE TABLE 扱い AS SELECT key AS 順, value AS 名, key < 2 AS 決まり FROM json_each('["決まりを挙げた","参照の見出しの決まり(候補の外)","テストケースにしていない候補","別の工程で扱う(単体)","別の工程で扱う(結合)","別の工程で扱う(総合)","候補の外"]');
CREATE TABLE 帳 AS SELECT e.key AS f, e.value ->> '$.名' AS 名, e.value ->> '$.行の数' AS 行の数 FROM ファイル x, json_each(x.中身) e WHERE x.名前 = 'ファイル';
-- 要素が字などで object か array でないときは、欄のない行として扱う(字を JSON として読まない)
CREATE TABLE 決 AS SELECT e.key AS i, e.value AS r, 表示(e.value -> '$.ファイル') AS ファイル, 表示(e.value -> '$.行') AS 行, 表示(e.value -> '$.扱い') AS 扱い,
    json_type(e.value, '$.期待結果の導き方か理由') IS 'text' AND NOT 空か(e.value ->> '$.期待結果の導き方か理由') AS 理由あり FROM ファイル x, (SELECT key, iif(type IN ('object', 'array'), value, '{}') AS value FROM ファイル y, json_each(y.中身) WHERE y.名前 = '決まりの行') e WHERE x.名前 = '決まりの行';
CREATE TABLE 見 AS SELECT 決.*, 帳.f, 決.ファイル || ':' || 決.行 AS 所, v.value ->> '$.種' AS 種, v.value ->> '$.一覧外' AS 一覧外, v.value ->> '$.分け方' AS 分け方, v.value ->> '$.指されない' AS 指されない, v.value ->> '$.引かれた' AS 引かれた
  FROM ファイル x, json_each(x.中身) v JOIN 決 ON 決.i = v.value ->> '$.順' JOIN 帳 ON 帳.名 = 決.ファイル WHERE x.名前 = '見た';
CREATE VIEW 本文 AS SELECT * FROM 見 WHERE 種 = '';
CREATE VIEW 外れ(f, n, 段, i, 文) AS
  SELECT f, r ->> '$.行', 1, 0, 所 || ': ' || 種 || 'の行に、決まりの行がある。直し方: 決まりの文がある行の番号にする' FROM 見 WHERE 種 <> '' GROUP BY f, 行
  UNION ALL SELECT f, r ->> '$.行', 2, 0, 所 || ': 見出しの一覧にない見出しの下の行を、扱い「候補の外」にしている。直し方: この行の決まりの行を消す' FROM 本文 WHERE 一覧外 AND 扱い = '候補の外' GROUP BY f, 行
  UNION ALL SELECT f, r ->> '$.行', 3, 0, 所 || ': 1 つの行に、2 つ以上の扱いがある。直し方: 決まりを持たない扱いの行は、1 行にする' FROM 本文 GROUP BY f, 行 HAVING count(*) > 1 AND sum(扱い IN (SELECT 名 FROM 扱い WHERE 決まり)) < count(*)
  UNION ALL SELECT f, r ->> '$.行', 4, i, 所 || ': ' || CASE
      WHEN 扱い NOT IN (SELECT 名 FROM 扱い) THEN '扱い「' || 扱い || '」は、AI が書く扱いでない。直し方: ' || (SELECT group_concat(名, '、' ORDER BY 順) FROM 扱い) || ' のどれかにする(見出し、空の行、決まりを含まない行は書かない)'
      WHEN 扱い = '参照の見出しの決まり(候補の外)' AND 分け方 <> '参照' THEN '参照の見出しでない行を、扱い「' || 扱い || '」にしている。直し方: 扱いを「候補の外」にする'
      WHEN 扱い = '候補の外' AND 分け方 = '参照' AND NOT 指されない AND 引かれた THEN '指されている参照か名前で触れた参照の見出しの行を、扱い「候補の外」にしている。直し方: 扱いを「参照の見出しの決まり(候補の外)」にする'
      WHEN 扱い = '決まりを挙げた' AND NOT (json_type(r, '$.決まり.文') IS 'text' AND NOT 空か(r ->> '$.決まり.文') AND json_type(r, '$.挙げた人') IS 'text' AND NOT 空か(r ->> '$.挙げた人') AND 理由あり) THEN '扱い「決まりを挙げた」の行に、決まり、挙げた人、期待結果の導き方か理由のどれかがない。直し方: 3 つの欄を書く'
      WHEN 扱い IN (SELECT 名 FROM 扱い WHERE NOT 決まり) AND NOT 理由あり THEN '扱い「' || 扱い || '」の行に、理由がない。直し方: 欄「期待結果の導き方か理由」を書く' END FROM 本文
  UNION ALL SELECT f, 1e18, 5, i, ファイル || ':' || 行 || ': ファイルの行の番号でない。直し方: 1 から ' || 行の数 || ' の番号にする' FROM 決 JOIN 帳 ON 帳.名 = 決.ファイル
    WHERE NOT (ifnull(json_type(r, '$.行'), '') IN ('integer', 'real') AND 整数か(r ->> '$.行') AND (r ->> '$.行') BETWEEN 1 AND 行の数)
  UNION ALL SELECT 1e18, 0, 6, i, ファイル || ': 見出しの一覧にないファイルの行がある。直し方: 欄「ファイル」を、見出しの一覧のファイルにする' FROM 決 WHERE json_type(r, '$.ファイル') IS NOT 'text' OR ファイル NOT IN (SELECT 名 FROM 帳);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '決まりの行', 文, NULL, 1 FROM 外れ WHERE 文 IS NOT NULL ORDER BY f, n, 段, i;
-- ■ 組み合わせの表.sql
-- 2 つの因子の値の組のすべてを、少なくとも 1 回覆う行の並び(オールペア法)を、Markdown の表で出す
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/組み合わせの表.sql" 元:='<JSON>' か 入力=<JSON のファイル>(JSON の形: {"parameters": {"<因子の名前>": ["<水準>", …], …}})
-- 終了: 0 は表を出した。2 は入力の誤り
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 入(j TEXT, 有る);
INSERT INTO 入 SELECT coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '入力'), (SELECT 読み解く(値) FROM 値 WHERE 名前 = '元')), EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('入力のパス', '元'));
CREATE TABLE 因0 AS SELECT key AS 名, value AS v, type AS t, id, CASE WHEN CAST(CAST(key AS INTEGER) AS TEXT) = key AND CAST(key AS INTEGER) >= 0 THEN CAST(key AS INTEGER) END AS 数の名
  FROM 入, json_each(CASE WHEN json_valid(入.j) AND json_type(入.j, '$.parameters') = 'object' THEN 入.j ELSE '{"parameters":{}}' END, '$.parameters');
-- 因子の順は、数だけの名前を小さい順に先に置き、ほかは書いた順
CREATE TABLE 因 AS SELECT row_number() OVER (ORDER BY 数の名 IS NULL, 数の名, 初) - 1 AS i, 名, v, t FROM (SELECT g.名, a.v, a.t, g.数の名, g.初 FROM
  (SELECT 名, max(数の名) AS 数の名, min(id) AS 初, max(id) AS 後 FROM 因0 GROUP BY 名) g JOIN 因0 a ON a.名 = g.名 AND a.id = g.後);
CREATE TABLE 水 AS SELECT 因.i, CAST(x.key AS INTEGER) AS a, CASE x.type WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' WHEN 'object' THEN '[object Object]'
    WHEN 'array' THEN coalesce((SELECT group_concat(coalesce(y.value, ''), ',' ORDER BY CAST(y.key AS INTEGER)) FROM json_each(x.value) y), '') ELSE CAST(x.value AS TEXT) END AS s
  FROM 因, json_each(CASE WHEN 因.t = 'array' THEN 因.v ELSE '[]' END) x;
CREATE INDEX 水の順 ON 水(i, a);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, '入力の誤り: ' || 理由, NULL, 2 FROM (
  SELECT 0 AS o, '引数' AS 場所, '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/組み合わせの表.sql" 元:=''<JSON>'' か 入力=<JSON のファイル>' AS 理由 FROM 入 WHERE NOT 有る
  UNION ALL SELECT 1, パス.値, CASE WHEN 誤.値 GLOB 'E[A-Z]*:*' THEN パス.値 || ' を読めない(' || substr(誤.値, 1, instr(誤.値, ':') - 1) || ')' ELSE 'JSON として読めない(' || 誤.値 || ')' END FROM 値 パス, 値 誤 WHERE パス.名前 = '入力のパス' AND 誤.名前 = '入力の誤り'
  UNION ALL SELECT 2, '元', 'JSON として読めない' || coalesce('(' || 字のJSONの誤り((SELECT 値 FROM 値 WHERE 名前 = '元')) || ')', '') FROM 入 WHERE 有る AND j IS NULL
  UNION ALL SELECT 3, '元', '入力は {"parameters": {"因子の名前": ["水準", ...]}} の形にする' FROM 入 WHERE j IS NOT NULL AND coalesce(json_type(j, '$.parameters'), '') <> 'object'
  UNION ALL SELECT 4, '元', '因子は 2 つ以上にする' FROM 入 WHERE j IS NOT NULL AND (SELECT count(*) FROM 因) < 2
  UNION ALL SELECT 10 + i * 2, 名, '因子「' || 名 || '」の水準は、1 つ以上の値を持つ配列にする' FROM 因 WHERE t <> 'array' OR json_array_length(v) = 0
  UNION ALL SELECT 11 + i * 2, 名, '因子「' || 名 || '」に、同じ水準 ' || json_quote((SELECT s FROM 水 x WHERE x.i = 因.i AND EXISTS (SELECT 1 FROM 水 y WHERE y.i = x.i AND y.s = x.s AND y.a < x.a) ORDER BY x.a LIMIT 1)) || ' が 2 つ以上ある。水準は、因子の中で 1 回ずつにする'
    FROM 因 WHERE EXISTS (SELECT 1 FROM 水 x WHERE x.i = 因.i GROUP BY x.s HAVING count(*) > 1)
) ORDER BY o;

CREATE TABLE よい AS SELECT 1 AS y WHERE NOT EXISTS (SELECT 1 FROM 問題);
CREATE TABLE 数 AS SELECT (SELECT count(*) FROM 因) AS 因数;
-- 覆う組に、因子の番号、水準の番号の順で番号を付ける。need の字の k 番目が、番号 k の組がまだ覆えていないかを持つ
CREATE TABLE 対 AS SELECT row_number() OVER (ORDER BY x.i, y.i, x.a, y.a) AS idx, x.i AS i, y.i AS j, x.a AS a, y.a AS b FROM よい, 水 x JOIN 水 y ON y.i > x.i;
CREATE TABLE 組 AS SELECT i, j, min(idx) - 1 AS base, max(b) + 1 AS nj FROM 対 GROUP BY i, j;
CREATE INDEX 組の前 ON 組(i);
CREATE INDEX 組の後 ON 組(j);
-- 1 段ごとに、行の k 番目の因子の水準を決める。全部決まったら、その行が覆う組を need から消して、次の行を、覆えていない先頭の組から始める
CREATE TABLE 段 AS WITH RECURSIVE r(n, need, 行, k) AS (
  SELECT 0, coalesce((SELECT group_concat('1', '') FROM 対), ''), NULL, 0 FROM よい
  UNION ALL SELECT n + 1,
    CASE WHEN 行 IS NOT NULL AND k = 因数 THEN (SELECT group_concat(CASE WHEN r.行 ->> ('$[' || p.i || ']') = p.a AND r.行 ->> ('$[' || p.j || ']') = p.b THEN '0' ELSE substr(r.need, p.idx, 1) END, '' ORDER BY p.idx) FROM 対 p) ELSE need END,
    CASE WHEN 行 IS NULL THEN (SELECT (SELECT json_group_array(CASE f.i WHEN p.i THEN p.a WHEN p.j THEN p.b ELSE -1 END ORDER BY f.i) FROM 因 f) FROM 対 p WHERE p.idx = instr(r.need, '1'))
      WHEN k = 因数 THEN NULL
      WHEN 行 ->> ('$[' || k || ']') = -1 THEN json_set(行, '$[' || k || ']', (SELECT 999999 - max(
          ((SELECT count(*) FROM 組 g WHERE g.j = r.k AND r.行 ->> ('$[' || g.i || ']') >= 0 AND substr(r.need, g.base + (r.行 ->> ('$[' || g.i || ']')) * g.nj + v.a + 1, 1) = '1')
          + (SELECT count(*) FROM 組 g WHERE g.i = r.k AND r.行 ->> ('$[' || g.j || ']') >= 0 AND substr(r.need, g.base + v.a * g.nj + (r.行 ->> ('$[' || g.j || ']')) + 1, 1) = '1')) * 1000000 + 999999 - v.a) % 1000000 FROM 水 v WHERE v.i = r.k))
      ELSE 行 END,
    CASE WHEN 行 IS NULL OR k = 因数 THEN 0 ELSE k + 1 END
  FROM r, 数 WHERE 行 IS NOT NULL OR instr(need, '1') > 0)
  SELECT n, 行 FROM r, 数 WHERE 行 IS NOT NULL AND k = 因数;
CREATE VIEW 字(i, a, s) AS SELECT i, a, replace(replace(s, '|', '\|'), char(10), ' ') FROM 水;
CREATE TABLE 出(o INTEGER, s TEXT);
INSERT INTO 出 SELECT 0, '| No. | ' || (SELECT group_concat(replace(replace(名, '|', '\|'), char(10), ' '), ' | ' ORDER BY i) FROM 因) || ' |' FROM よい;
INSERT INTO 出 SELECT 1, '|---|' || (SELECT group_concat('---|', '') FROM 因) FROM よい;
INSERT INTO 出 SELECT 1 + no, '| ' || no || ' | ' || (SELECT group_concat(v.s, ' | ' ORDER BY f.i) FROM 因 f JOIN 字 v ON v.i = f.i AND v.a = x.行 ->> ('$[' || f.i || ']')) || ' |'
  FROM (SELECT row_number() OVER (ORDER BY n) AS no, 行 FROM 段) x;
INSERT INTO 出 SELECT 1000000000, '' FROM よい;
INSERT INTO 出 SELECT 1000000001, '組み合わせ: ' || (SELECT count(*) FROM 段) || ' 件(すべての組み合わせは ' || (WITH RECURSIVE m(i, x) AS (SELECT 0, 1 UNION ALL SELECT i + 1, x * (SELECT count(*) FROM 水 WHERE 水.i = m.i) FROM m, 数 WHERE i < 因数) SELECT x FROM m ORDER BY i DESC LIMIT 1) || ' 件)' FROM よい;
INSERT INTO 出 SELECT 1000000002, 'すべての 2 つの因子の値の組を、少なくとも 1 回覆っている。' FROM よい;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(s ORDER BY o) FROM 出;
-- ■ 経路元は元.sql
-- まとめ.sql/基本の経路の共通.sql が読む 経路元 を、ファイル「元」(シナリオの JSON)にする
CREATE TABLE 経路元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '元'), '{}') AS j;
-- ■ 置き場の共通.sql
-- 資料の置き場(ファイルと見出し)を、見出しの単位の行の範囲にする。まとめ.sql/置き場の見出し.sql と まとめ.sql/チャットの報告.sql が先に読む
-- 使う側は、置き場元(場所の配列の JSON, 作業フォルダ, 種類。NULL は全部)に 1 行を入れる。結果は view 見出しの結果(順, 情報, 種類, ファイル, 見出し, 行の範囲)と 置き場の外れ(順, 文)
CREATE TABLE 置き場元(場所 TEXT, root TEXT, 種類 TEXT);
CREATE TABLE 資料(道,t);
CREATE INDEX 資料の索引 ON 資料(道);
CREATE TABLE 資料の行(道,n,行,全);
CREATE INDEX 資料の行の索引 ON 資料の行(道,n);
CREATE TABLE 囲みの印(道,n,印,k);
CREATE INDEX 囲みの印の索引 ON 囲みの印(道,k);
CREATE TABLE 囲み(道,k,n,開き);
CREATE INDEX 囲みの索引 ON 囲み(道,n);
CREATE TABLE 見出し行(道,開始,深さ,名);
CREATE INDEX 見出し行の索引 ON 見出し行(道,開始);
CREATE TABLE 見出し(道,開始,深さ,名,終わり);
CREATE INDEX 見出しの索引 ON 見出し(道,名);
CREATE TABLE 範囲つき(i,開始,名,範囲,a,b);
CREATE INDEX 範囲つきの索引 ON 範囲つき(i);
CREATE TABLE まとめ(順,種類,ファイル,名,範囲,a,b);
CREATE INDEX まとめの索引 ON まとめ(順);
CREATE TABLE 頂(順,頂);
CREATE INDEX 頂の索引 ON 頂(順);
CREATE VIEW 置き AS SELECT e.key AS i, e.value ->> '$."情報"' AS 情報, json_type(e.value, '$."情報"') AS 情報の型, e.value ->> '$."種類"' AS 種類, e.value ->> '$."ファイル"' AS ファイル,
    刈る(NFC(ifnull(e.value ->> '$."見出し"', ''))) AS 名, e.value ->> '$."行の範囲"' AS 範囲, つなぐ(m.root, e.value ->> '$."ファイル"') AS 道
  FROM 置き場元 m, json_each(m.場所) e WHERE m.種類 IS NULL OR e.value ->> '$."種類"' = m.種類;
CREATE VIEW 資料の計 AS SELECT DISTINCT 道, 全文(道) AS t FROM 置き;
CREATE VIEW 資料の行の計 AS WITH x AS MATERIALIZED (SELECT 道, 分ける(CASE WHEN substr(t, 1, 1) = char(65279) THEN substr(t, 2) ELSE t END, '\r?\n') AS j FROM 資料 WHERE t IS NOT NULL),
    y AS MATERIALIZED (SELECT 道, j, json_array_length(j) AS 全 FROM x)
  SELECT 道, l.key + 1 AS n, l.value AS 行, 全 FROM y, json_each(y.j) l WHERE NOT (l.key + 1 = 全 AND l.value = '');
CREATE VIEW 囲みの印の計 AS SELECT 道, n, 印, row_number() OVER (PARTITION BY 道 ORDER BY n) AS k FROM (SELECT 道, n, 全部の語('^\s*(`{3,}|~{3,})', 行) ->> 0 AS 印 FROM 資料の行) WHERE 印 IS NOT NULL;
-- コードの囲みは、同じ記号で、開いたときと同じ長さ以上の行だけで閉じる
CREATE VIEW 囲みの計(道, k, n, 開き) AS WITH RECURSIVE s(道, k, n, 開き) AS (
  SELECT 道, k, n, 印 FROM 囲みの印 WHERE k = 1
  UNION ALL SELECT p.道, p.k, p.n, CASE WHEN s.開き IS NULL THEN p.印 WHEN substr(p.印, 1, 1) = substr(s.開き, 1, 1) AND length(p.印) >= length(s.開き) THEN NULL ELSE s.開き END
    FROM s JOIN 囲みの印 p ON p.道 = s.道 AND p.k = s.k + 1)
  SELECT * FROM s;
CREATE VIEW 見出し行の計 AS SELECT 道, n AS 開始, 深さ, 刈る(NFC(名)) AS 名 FROM (
    SELECT 道, n, length(全部の語('^(#{1,6})\s', 行) ->> 0) AS 深さ, 全部の語('^#{1,6}\s+(.*?)(?:\s+#+)?\s*$', 行) ->> 0 AS 名 FROM 資料の行 WHERE substr(行, 1, 1) = '#') h
  WHERE 名 IS NOT NULL AND (SELECT 開き FROM 囲み f WHERE f.道 = h.道 AND f.n < h.n ORDER BY f.n DESC LIMIT 1) IS NULL;
CREATE VIEW 見出しの計 AS SELECT 道, 開始, 深さ, 名, ifnull((SELECT min(x.開始) - 1 FROM 見出し行 x WHERE x.道 = h.道 AND x.開始 > h.開始 AND x.深さ <= h.深さ), (SELECT count(*) FROM 資料の行 r WHERE r.道 = h.道)) AS 終わり FROM 見出し行 h;
CREATE VIEW 名の一致 AS
  SELECT p.i, h.開始, h.終わり, h.名 FROM 置き p JOIN 見出し h ON h.道 = p.道 WHERE p.名 = '' AND h.深さ <= 2
  UNION ALL SELECT p.i, h.開始, h.終わり, h.名 FROM 置き p JOIN 見出し h ON h.道 = p.道 AND h.名 = p.名 WHERE p.名 <> ''
  -- 引用の見出しは番号を省いて書かれることがあるので、頭の章の番号を除いて比べる
  UNION ALL SELECT p.i, h.開始, h.終わり, h.名 FROM 置き p JOIN 見出し h ON h.道 = p.道
      AND 全部の語('^(?:\d+(?:[.-]\d+)*[.)]?\s+)?([\s\S]*)$', h.名) ->> 0 = 全部の語('^(?:\d+(?:[.-]\d+)*[.)]?\s+)?([\s\S]*)$', p.名) ->> 0
    WHERE p.名 <> '' AND NOT EXISTS (SELECT 1 FROM 見出し x WHERE x.道 = p.道 AND x.名 = p.名);
CREATE VIEW 範囲つきの計 AS SELECT i, 開始, 名, CASE WHEN 開始 = 終わり THEN '' || 開始 ELSE 開始 || '-' || 終わり END AS 範囲, 開始 AS a, 終わり AS b FROM 名の一致;
CREATE VIEW 当たり AS
  SELECT p.i, x.名, x.範囲, x.a, x.b FROM 置き p JOIN 範囲つき x ON x.i = p.i
    WHERE p.名 = '' OR x.範囲 IS p.範囲 OR NOT EXISTS (SELECT 1 FROM 範囲つき y WHERE y.i = p.i AND y.範囲 IS p.範囲)
  -- 見出しの指定がなく、深さ 1 と 2 の見出しもないファイルは、全部
  UNION ALL SELECT p.i, '', CASE WHEN c <= 1 THEN '1' ELSE '1-' || c END, 1, max(c, 1) FROM (SELECT p.*, (SELECT count(*) FROM 資料の行 r WHERE r.道 = p.道) AS c FROM 置き p) p
    WHERE p.名 = '' AND (SELECT t FROM 資料 d WHERE d.道 = p.道) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 範囲つき x WHERE x.i = p.i);
CREATE VIEW 置き場の外れ AS SELECT min(i) AS 順, 文 FROM (
    SELECT i, 'ファイルを読めない: ' || ファイル AS 文 FROM 置き p WHERE (SELECT t FROM 資料 d WHERE d.道 = p.道) IS NULL
    UNION ALL SELECT i, '見出し「' || 名 || '」が無い: ' || ファイル FROM 置き p WHERE 名 <> '' AND (SELECT t FROM 資料 d WHERE d.道 = p.道) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 範囲つき x WHERE x.i = p.i)) GROUP BY 文;
CREATE VIEW 並び AS SELECT p.i * 1000000 + h.a AS 順, p.種類, p.ファイル, h.名, h.範囲, h.a, h.b, p.情報, p.情報の型 FROM 当たり h JOIN 置き p ON p.i = h.i;
-- 同じ見出しは 1 件にまとめる。名は、最初に当たった置き場のもの
CREATE VIEW まとめの計 AS SELECT min(順) AS 順, 種類, ファイル, 名, 範囲, a, b FROM 並び GROUP BY 種類, ファイル, 範囲;
-- ほかの見出しの範囲に含まれる見出しは、外側の見出しにまとめる(同じ行を 2 回読まないため)
CREATE VIEW 親見出し AS SELECT 順, (SELECT o.順 FROM まとめ o WHERE o.順 <> m.順 AND o.種類 IS m.種類 AND o.ファイル = m.ファイル AND o.a <= m.a AND m.b <= o.b ORDER BY o.順 LIMIT 1) AS 親 FROM まとめ m;
CREATE VIEW 頂の計(順, 頂) AS WITH RECURSIVE s(順, 今, 親) AS (
  SELECT 順, 順, 親 FROM 親見出し UNION ALL SELECT s.順, p.順, p.親 FROM s JOIN 親見出し p ON p.順 = s.親)
  SELECT 順, 今 FROM s WHERE 親 IS NULL;
CREATE VIEW 情報の行 AS SELECT t.頂, (m.順 <> t.頂) AS 内, m.順 AS 組, x.順, f.key AS k, f.value AS 名
  FROM 並び x JOIN まとめ m ON m.種類 IS x.種類 AND m.ファイル = x.ファイル AND m.範囲 = x.範囲 JOIN 頂 t ON t.順 = m.順,
    json_each(CASE WHEN x.情報の型 = 'array' THEN x.情報 ELSE json_array(x.情報) END) f
  WHERE ifnull(f.value, '') NOT IN ('', 0);
CREATE VIEW 見出しの結果 AS SELECT m.順, (SELECT json_group_array(名 ORDER BY 始め) FROM (SELECT 名, min(printf('%d %012d %012d %06d', 内, 組, 順, k)) AS 始め FROM 情報の行 r WHERE r.頂 = m.順 GROUP BY 名)) AS 情報,
    m.種類, m.ファイル, m.名 AS 見出し, m.範囲 AS 行の範囲 FROM まとめ m WHERE (SELECT 頂 FROM 頂 t WHERE t.順 = m.順) = m.順;
CREATE TRIGGER 置き場を読む AFTER INSERT ON 置き場元 BEGIN
  INSERT INTO 資料 SELECT * FROM 資料の計;
  INSERT INTO 資料の行 SELECT * FROM 資料の行の計;
  INSERT INTO 囲みの印 SELECT * FROM 囲みの印の計;
  INSERT INTO 囲み SELECT * FROM 囲みの計;
  INSERT INTO 見出し行 SELECT * FROM 見出し行の計;
  INSERT INTO 見出し SELECT * FROM 見出しの計;
  INSERT INTO 範囲つき SELECT * FROM 範囲つきの計;
  INSERT INTO まとめ SELECT * FROM まとめの計;
  INSERT INTO 頂 SELECT * FROM 頂の計;
END;
-- ■ 置き場の見出し.sql
-- 先に: まとめ.sql/置き場の共通.sql
-- シナリオの JSON の欄「確定した置き場」を、読む設計書の見出しの単位の行の範囲にして出す(step 2-3)。何も書かない
-- 入力は 元=<シナリオの JSON のパス> 作業:=<作業フォルダ> [種類:=<業務の資料|詳細設計>]。終了は 0、1(ファイルか見出しがない置き場がある)、2(引数、置き場を読めない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = '作業' AND 値 <> '') AS root,
  (SELECT 値 FROM 値 WHERE 名前 = '種類') AS 種類, (SELECT 中身 -> '$."確定した置き場"' FROM ファイル WHERE 名前 = '元' AND json_type(中身, '$."確定した置き場"') = 'array') AS 場所;
INSERT INTO 置き場元 SELECT 場所, root, 種類 FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が 元=<シナリオの JSON のパス> 作業:=<作業フォルダ> [種類:=業務の資料|詳細設計] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR root IS NULL OR 種類 NOT IN ('業務の資料', '詳細設計') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' から欄「確定した置き場」を読めない', 'シナリオを作り直してから、もう一度実行する', 2 FROM v WHERE 場所 IS NULL
  UNION ALL SELECT 3, src, '確定した置き場が、今の資料と合わない' || char(10) || (SELECT group_concat(文, char(10) ORDER BY 順) FROM 置き場の外れ), 'シナリオを作り直してから、もう一度実行する', 1 FROM v WHERE EXISTS (SELECT 1 FROM 置き場の外れ)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json((SELECT json_group_array(json(json_patch(json_object('情報', json(情報)), json_object('種類', 種類, 'ファイル', ファイル, '見出し', 見出し, '行の範囲', 行の範囲))) ORDER BY 順) FROM 見出しの結果)));
-- ■ 行の数.sql
-- ファイルの行の数を出す(step 2-3)。入力は ファイル:=<ファイルのパス>。最後の改行は行に数えず、空のファイルは 0
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'ファイル') AS p;
CREATE VIEW t AS SELECT p, 全文(p) AS s FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の数が違う。', 'node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/行の数.sql ファイル:="<ファイルのパス>" の形で、ファイルのパスを 1 つ渡して実行する。', 2 FROM v WHERE p IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 NOT IN ('ファイル', 'スキルのフォルダ'))
  UNION ALL SELECT p, p || ' を読めない(' || CASE WHEN NOT 在るか(p) THEN 'ENOENT' WHEN フォルダか(p) THEN 'EISDIR' ELSE 'EACCES' END || ').', 'ファイルのパスと権限を確かめてから、もう一度頼む。', 1 FROM t WHERE p IS NOT NULL AND s IS NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE WHEN s = '' THEN 0 ELSE length(s) - length(replace(s, char(10), '')) + (substr(s, -1) <> char(10)) END) FROM t;
-- ■ 見出しの分け方.sql
-- シナリオの JSON の見出しの一覧(節.読んだ範囲.見出しの分け方)と行の範囲から、結合と総合の「見出しの分け方」の途中の結果を書く(step 3-1)
-- 入力は 元=<シナリオの JSON のパス> 出力:=<途中の結果の JSON を書くパス>。終了は 0、1(読めない、行の範囲がない、書けない)、2(引数)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = '出力' AND 値 <> '') AS out,
  ifnull((SELECT json_type(中身, '$."節"."読んだ範囲"') = 'object' FROM ファイル WHERE 名前 = '元'), 0) AS 範囲がある,
  (SELECT json_type(中身, '$."節"."読んだ範囲"."見出しの分け方"') FROM ファイル WHERE 名前 = '元') AS 型;
CREATE VIEW 行 AS SELECT e.key AS i, e.value AS r FROM ファイル f, json_each(f.中身, '$."節"."読んだ範囲"."見出しの分け方"') e WHERE f.名前 = '元' AND json_type(f.中身, '$."節"."読んだ範囲"."見出しの分け方"') = 'array';
CREATE VIEW 出 AS SELECT i, r ->> '$."分け方"' AS 分け方, json_patch('{}', json_object('ファイル', r ->> '$."ファイル"', '見出し', r ->> '$."見出し"', '本文の行の範囲', r ->> '$."行の範囲"', '分け方', r ->> '$."分け方"',
    '参照の種類', CASE WHEN r ->> '$."分け方"' = '参照' AND r ->> '$."決め手になった文"' = '対象の名前も、リンクのつながりもない' THEN '指されていない参照' ELSE 'なし' END, '決め手になった文', r ->> '$."決め手になった文"')) AS o FROM 行;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> 出力:=<途中の結果の JSON を書くパス> の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR out IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' から見出しの一覧を読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')', 'シナリオの JSON のパスを確かめてから、もう一度実行する', 1 FROM v, 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT 3, src, src || ' から見出しの一覧を読めない(節.読んだ範囲 がない)', 'シナリオの JSON のパスを確かめてから、もう一度実行する', 1 FROM v WHERE NOT 範囲がある
  UNION ALL SELECT 4, src, src || ' に見出しの一覧(節.読んだ範囲.見出しの分け方)がない', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1 FROM v WHERE ifnull(型, '') <> 'array'
  UNION ALL SELECT 5, src, src || ' の節「読んだ範囲」の欄「見出しの分け方」に、行の範囲がない(古い版で作ったシナリオの JSON)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1 FROM v
    WHERE EXISTS (SELECT 1 FROM 行 WHERE ifnull(r ->> '$."行の範囲"', '') IN ('', 0))) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', out, 'json', json_object('版', '1', 'step', '3-1', '対象の名前', 'なし', '範囲の見出しが0件か', CASE WHEN EXISTS (SELECT 1 FROM 出 WHERE 分け方 = '範囲') THEN 'いいえ' ELSE 'はい' END,
    '見出しの分け方', json((SELECT json_group_array(json(o) ORDER BY i) FROM 出))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || out || '(見出し ' || (SELECT count(*) FROM 出) || ' 件)') FROM v;
-- ■ 見本の子の終了.sql
-- make-sample.mjs が流した HTMLを作る.mjs が 0 でない終了コードで終わったときに、続けるかと、文と、終了コードを決める。値「終了コード」は終了コードの字
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE 値
  -- 3 は、見本のフォルダに同じ中身の HTML があって書かなかったことなので、失敗にしない。文の後ろに、呼ぶ側が書き先を足す
  WHEN '3' THEN json_object('続ける', json('true'), '文', '変更なし: ')
  ELSE json_object('続ける', json('false'), '文', 'HTMLを作る.mjs が終了コード ' || 値 || ' で失敗した。上の標準エラーの理由を直してから、もう一度実行してください。', '終了', 1)
  END FROM 値 WHERE 名前 = '終了コード';
-- ■ 調べる候補.sql
-- 調べる候補の番号の一覧と選び方を、依頼の指定、前の回の引き継ぎ、決まりを持つ候補、すべての候補の順で決める(step 3-3)。
-- 入力は 引数:=''<JSON>'' か ファイル=<JSON のファイルのパス>。JSON の欄は 候補の目録、候補の指定、候補の選び直し、前の回の候補
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW j AS SELECT CASE WHEN json_valid(s) THEN s END AS o, s FROM (
  SELECT 中身 AS s FROM ファイル WHERE 名前 = 'ファイル' UNION ALL SELECT 値 FROM 値 WHERE 名前 = '引数');
CREATE VIEW 目録 AS SELECT c.key AS 順, c.value ->> '番号' AS 番号, c.value ->> '名前' AS 名前, c.value ->> '出典' AS 出典, c.value ->> '中身の濃さ' AS 濃さ,
  c.type = 'object' AND json_type(c.value, '$."番号"') IS 'text' AND json_type(c.value, '$."名前"') IS 'text' AND json_type(c.value, '$."出典"') IS 'text' AND (c.value ->> '中身の濃さ') IN ('決まりまで書かれている', '一部だけ', '名前だけ') AS 良い
  FROM j, json_each(CASE WHEN json_type(j.o, '$."候補の目録"') = 'array' THEN j.o -> '$."候補の目録"' ELSE '[]' END) c;
CREATE VIEW 語 AS SELECT w.key AS 順, w.value AS 語 FROM j, json_each(j.o, '$."候補の指定"') w WHERE json_type(j.o, '$."候補の指定"') = 'array';
CREATE VIEW 問題(場所, 理由, 直し方, 終了)
AS WITH p(順, 理由) AS (
  SELECT 1, '引数が、引数:=''<JSON>'' か ファイル="<JSON のファイルのパス>" の形でない' WHERE NOT EXISTS (SELECT 1 FROM j) AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'ファイルの誤り') OR (SELECT count(*) FROM j) > 1 OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, '入力のファイル ' || (SELECT 値 FROM 値 WHERE 名前 = 'ファイルのパス') || ' を読めない' FROM 値 WHERE 名前 = 'ファイルの誤り' AND 全文((SELECT 値 FROM 値 WHERE 名前 = 'ファイルのパス')) IS NULL
  UNION ALL SELECT 3, '入力が JSON として読めない' FROM j WHERE o IS NULL UNION ALL SELECT 3, '入力が JSON として読めない' FROM 値 WHERE 名前 = 'ファイルの誤り' AND 全文((SELECT 値 FROM 値 WHERE 名前 = 'ファイルのパス')) IS NOT NULL
  UNION ALL SELECT 4, '入力の欄(候補の目録、候補の指定、候補の選び直し、前の回の候補)の形が違う' FROM j WHERE o IS NOT NULL AND (
    json_type(o, '$."候補の目録"') IS NOT 'array' OR json_type(o, '$."候補の指定"') IS NOT 'array' OR ifnull(o ->> '$."候補の選び直し"', '') NOT IN ('選び直す', '選び直さない') OR ifnull(json_type(o, '$."前の回の候補"'), '') NOT IN ('null', 'array') OR EXISTS (SELECT 1 FROM 目録 WHERE 良い IS NOT 1)))
SELECT '入力', 理由, 'スキルの手順の誤りとして、チャットで AI に伝える', 2 FROM p ORDER BY 順;
CREATE VIEW 指定 AS SELECT c.順, c.番号 FROM 目録 c WHERE EXISTS (SELECT 1 FROM 語 w WHERE CASE WHEN w.語 REGEXP '^(?:候補|[A-Za-z]+)-\d+$'
  THEN c.番号 REGEXP '\d+$' AND CAST(substr(c.番号, length(rtrim(c.番号, '0123456789')) + 1) AS INTEGER) = CAST(substr(w.語, instr(w.語, '-') + 1) AS INTEGER)
  ELSE instr(c.番号 || ' ' || c.名前, w.語) > 0 END);
CREATE VIEW 前 AS SELECT p.key AS 順, ifnull(
    (SELECT c.順 FROM 目録 c WHERE c.名前 = p.value ->> '名前' ORDER BY c.順 LIMIT 1),
    (SELECT c.順 FROM 目録 c WHERE 刈る(c.出典) = 刈る(ifnull(p.value ->> '出典', 'undefined')) ORDER BY c.順 LIMIT 1)) AS 当
  FROM j, json_each(j.o, '$."前の回の候補"') p WHERE json_type(j.o, '$."前の回の候補"') = 'array';
CREATE VIEW 決め AS SELECT
  CASE WHEN NOT EXISTS (SELECT 1 FROM 目録) THEN 1 WHEN EXISTS (SELECT 1 FROM 指定) THEN 2
    WHEN json_type(o, '$."前の回の候補"') = 'array' AND o ->> '$."候補の選び直し"' = '選び直さない' AND NOT EXISTS (SELECT 1 FROM 前 WHERE 当 IS NULL) THEN 3
    WHEN EXISTS (SELECT 1 FROM 目録 WHERE 濃さ <> '名前だけ') THEN 4 ELSE 5 END AS 道,
  CASE WHEN EXISTS (SELECT 1 FROM 語) THEN '(候補の指定「' || (SELECT group_concat(語, '」「' ORDER BY 順) FROM 語) || '」に当たる候補がない)' END AS 補足 FROM j;
CREATE VIEW 選ぶ(順, 番号) AS SELECT c.順, c.番号 FROM 目録 c, 決め d WHERE
  CASE d.道 WHEN 2 THEN c.順 IN (SELECT 順 FROM 指定) WHEN 3 THEN c.番号 IN (SELECT x.番号 FROM 目録 x WHERE x.順 IN (SELECT 当 FROM 前)) WHEN 4 THEN c.濃さ <> '名前だけ' WHEN 5 THEN 1 ELSE 0 END;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('' || json_patch(json_object('選んだ候補', json((SELECT json_group_array(番号 ORDER BY 順) FROM 選ぶ)),
  '選び方', CASE 道 WHEN 1 THEN '候補がない' WHEN 2 THEN '依頼の文面で指定した' WHEN 3 THEN '前の回の選択を引き継いだ' WHEN 4 THEN '決まりを持つ候補のすべて' ELSE 'すべての候補' END),
  CASE WHEN 道 > 2 AND 補足 IS NOT NULL THEN json_object('補足', 補足) ELSE '{}' END)) FROM 決め;
-- ■ 部分の束ね方.sql
-- 部分の JSON の全部を 1 つのテストケースの JSON に束ねられるかを決める。欄と節の名前、部分どうしの衝突、指摘の key と same、指摘への参照、シナリオの業務との食い違い、前の回の番号との食い違いを見る。write-test-cases-json.js が、束ねる前に呼ぶ
-- 入力(中身): 部分=[{名, 道, 中身}] の配列(読めない部分の中身は null)、前=前の回の JSON(ないときは null)、シナリオ=シナリオのファイルの中身(ないときは null)、シナリオの誤り=シナリオのファイルを読めない文(ないときは null)。入力(値): 先の外れ=呼ぶ側が先に出す、読めない文と前の回の形の外れの件数
-- 問題 は、外れごとに 1 行(終了 1。元の文の順)。先の外れが 1 件以上あるときと、オブジェクトでない部分があるときは、オブジェクトでない部分の行だけを返す
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('部分'), ('前'), ('シナリオ'), ('シナリオの誤り'), ('先の外れ'));
CREATE TABLE 名前の列 AS SELECT t.key AS 種, e.key AS k, e.value AS 名 FROM json_each('{"欄":["工程","テストベース","確かめる範囲","テスト環境","シナリオのファイル","テストケース","節"],"1 つの欄":["工程","確かめる範囲","テスト環境","シナリオのファイル"],
  "節":["今回の状態","網羅","トレーサビリティ","テスト技法の選定","仮に決めた点","足りない箇所","テストしない範囲","読んだ範囲","見出しの分け方","テストベースへの指摘"],"ケース":["ID","対象","テスト観点","確かめること","テスト技法","前提条件","先に行うテストケース","準備","手順","結果"],
  "指摘":["種類","場所","ファイル","行","問題","直し方の案","確かめる相手","影響"]}') t, json_each(t.value) e;
CREATE TABLE 渡 AS SELECT e.key AS p, e.value ->> '$.名' AS 名, e.value ->> '$.道' AS 道, e.value -> '$.中身' AS j FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '部分';
CREATE TABLE 部 AS SELECT p, 名, j FROM 渡 WHERE json_type(j) = 'object';
-- 値 は、文字列も引用符を持つ JSON の字
CREATE TABLE 欄 AS SELECT p, 部.名, row_number() OVER (PARTITION BY p ORDER BY e.id) AS o, e.key AS k, e.type AS 型, 部.j -> e.fullkey AS v FROM 部, json_each(部.j) e;
CREATE TABLE 節 AS SELECT p, 欄.名, row_number() OVER (PARTITION BY p ORDER BY e.id) AS o, e.key AS k, e.type AS 型, 欄.v -> e.fullkey AS v FROM 欄, json_each(CASE 型 WHEN 'object' THEN v ELSE '{}' END) e WHERE k = '節';
CREATE TABLE 節の中 AS SELECT p, 節.名, 節.o, 節.k AS 節, row_number() OVER (PARTITION BY p, 節.k ORDER BY e.id) AS o2, e.key AS k, e.type AS 型, 節.v -> e.fullkey AS v FROM 節, json_each(CASE 節.型 WHEN 'object' THEN 節.v ELSE '{}' END) e WHERE 節.k IN ('今回の状態', '読んだ範囲');

CREATE TABLE 外れ(段, a, b, c, d, 文);
-- 「段」の 0 は、オブジェクトでない部分。読めない部分(中身が null)は、呼ぶ側が先に文を出す
INSERT INTO 外れ SELECT 0, p, 0, 0, 0, '部分の JSON ' || 道 || ' がオブジェクトでない' FROM 渡 WHERE json_type(j) NOT IN ('object', 'null');
INSERT INTO 外れ SELECT 1, p, 1, o, 0, 名 || ': 決まった欄の外の欄: ' || k FROM 欄 WHERE k NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '欄');
-- 1 つの値だけを持つ欄。先の部分の値と違うときは、先の値と同じ値を最後に書いた部分の名前を出す
CREATE TABLE 一つ AS SELECT '' AS 前置き, 欄.p, 欄.名, n.k AS o, 欄.k, 鍵(json_object('v', json(欄.v)), 'v', '') AS 比, 0 AS 必ず違う FROM 欄 JOIN 名前の列 n ON n.種 = '1 つの欄' AND n.名 = 欄.k
  UNION ALL SELECT '節.今回の状態.', p, 名, o, k, 鍵(json_object('v', json(v)), 'v', ''), 型 IN ('object', 'array') FROM 節の中 WHERE 節 = '今回の状態' AND k = '調べた候補';
CREATE VIEW 一つの初め AS SELECT * FROM 一つ x WHERE p = (SELECT min(p) FROM 一つ y WHERE y.k = x.k);
INSERT INTO 外れ SELECT 1, x.p, CASE x.前置き WHEN '' THEN 2 ELSE 5 END, x.o, 1000, x.前置き || x.k || ' が衝突している: ' || (SELECT y.名 FROM 一つ y WHERE y.k = x.k AND y.p < x.p AND (y.p = f.p OR y.比 = f.比 AND NOT y.必ず違う) ORDER BY y.p DESC LIMIT 1) || ' と ' || x.名 || ' が、違う値を持つ'
  FROM 一つ x JOIN 一つの初め f ON f.k = x.k WHERE x.p > f.p AND (x.比 <> f.比 OR x.必ず違う);
INSERT INTO 外れ SELECT 1, p, CASE k WHEN 'テストベース' THEN 3 ELSE 4 END, 0, 0, 名 || ': ' || k || ' が配列でない' FROM 欄 WHERE k IN ('テストベース', 'テストケース') AND 型 <> 'array';
CREATE TABLE ケース AS SELECT row_number() OVER (ORDER BY p, e.key) - 1 AS i, p, 欄.名, e.type AS 型, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS tc FROM 欄, json_each(CASE 欄.型 WHEN 'array' THEN v ELSE '[]' END) e WHERE k = 'テストケース';
INSERT INTO 外れ SELECT 1, p, 4, i, 0, 名 || ': テストケース ' || 表示(tc -> '$.ID') || ' の 識別 と シナリオの識別 は、スクリプトが作る欄で、部分の JSON に書いてはいけない' FROM ケース WHERE json_type(tc, '$.識別') IS NOT NULL OR json_type(tc, '$.シナリオの識別') IS NOT NULL;
INSERT INTO 外れ SELECT 1, p, 5, 0, 0, 名 || ': 節 がオブジェクトでない' FROM 欄 WHERE k = '節' AND 型 <> 'object';
INSERT INTO 外れ SELECT 1, p, 5, o, 0, 名 || CASE WHEN k NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '節') THEN ': 節に決まった節の外の節: ' || k WHEN k IN ('今回の状態', '読んだ範囲') THEN ': 節.' || k || ' がオブジェクトでない' ELSE ': 節.' || k || ' が配列でない' END
  FROM 節 WHERE k NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '節') OR 型 <> CASE WHEN k IN ('今回の状態', '読んだ範囲') THEN 'object' ELSE 'array' END;
INSERT INTO 外れ SELECT 1, p, 5, o, o2, 名 || ': 節.今回の状態.' || k || ' は、スクリプトが作る欄で、部分の JSON に書いてはいけない(書いてよいのは 調べた候補 だけ)' FROM 節の中 WHERE 節 = '今回の状態' AND k <> '調べた候補'
  UNION ALL SELECT 1, p, 5, o, o2, 名 || ': 節.読んだ範囲.' || k || CASE WHEN k NOT IN ('ファイル', '候補') THEN ' は、決まった欄の外の欄' ELSE ' が配列でない' END FROM 節の中 WHERE 節 = '読んだ範囲' AND (k NOT IN ('ファイル', '候補') OR 型 <> 'array');

-- 指摘の行。key は「新-<番号>」、same は、前の回の指摘の番号か 0
CREATE TABLE 前 AS SELECT 中身 AS j, json_type(中身) = 'object' AS ある FROM ファイル WHERE 名前 = '前';
CREATE TABLE 前の指摘 AS SELECT e.value ->> '$.番号' AS n FROM 前, json_each(j, '$.節.テストベースへの指摘') e;
CREATE TABLE 指 AS SELECT row_number() OVER (ORDER BY p, e.key) AS i, 名 || ': 節.テストベースへの指摘[' || e.key || ']' AS 所, e.type AS 型, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS r FROM 節, json_each(CASE 節.型 WHEN 'array' THEN v ELSE '[]' END) e WHERE k = 'テストベースへの指摘';
CREATE TABLE 指の鍵 AS SELECT i, 所, r, r ->> '$.key' AS 鍵, CAST(substr(r ->> '$.key', 3) AS INTEGER) AS 番, CASE WHEN json_type(r, '$.same') IN ('integer', 'real') AND 整数か(r ->> '$.same') AND r ->> '$.same' >= 0 THEN r ->> '$.same' END AS same
  FROM 指 WHERE json_type(r, '$.key') = 'text' AND regexp('^新-\d+$', r ->> '$.key');
INSERT INTO 外れ SELECT 2, i, 0, 0, 0, 所 || ' がオブジェクトでない' FROM 指 WHERE 型 <> 'object'
  UNION ALL SELECT 2, i, 1, 0, 0, 所 || '.番号 は、スクリプトが振る欄で、部分の JSON に書いてはいけない(key と same を書く)' FROM 指 WHERE json_type(r, '$.番号') IS NOT NULL
  UNION ALL SELECT 2, i, 2, e.id, 0, 所 || '.' || e.key || ': 決まった欄の外の欄' FROM 指, json_each(r) e WHERE e.key NOT IN ('key', 'same', '番号') AND e.key NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '指摘')
  UNION ALL SELECT 2, i, 3, 0, 0, 所 || '.key が「新-<番号>」の形でない: ' || ifnull(r -> '$.key', 'undefined') FROM 指 WHERE 型 = 'object' AND i NOT IN (SELECT i FROM 指の鍵)
  UNION ALL SELECT 2, i, 4, 0, 0, 所 || '.key が重なる: ' || 鍵 FROM 指の鍵 x WHERE EXISTS (SELECT 1 FROM 指の鍵 y WHERE y.鍵 = x.鍵 AND y.i < x.i)
  UNION ALL SELECT 2, i, 5, 0, 0, 所 || '.same が 0 以上の整数でない: ' || ifnull(r -> '$.same', 'undefined') FROM 指の鍵 WHERE same IS NULL
  UNION ALL SELECT 2, i, 6, 0, 0, 所 || '.same「' || same || '」が、前の回の JSON にない指摘の番号' FROM 指の鍵 WHERE same > 0 AND same NOT IN (SELECT n FROM 前の指摘)
  UNION ALL SELECT 2, i, 7, 0, 0, 所 || '.same「' || same || '」が、ほかの行と重なる(同じ指摘は 1 件に束ねる)' FROM 指の鍵 x WHERE same > 0 AND EXISTS (SELECT 1 FROM 指の鍵 y WHERE y.same = x.same AND y.i < x.i);

-- シナリオの業務。部分が書いた 業務 は、シナリオの業務と同じ値だけを受ける
INSERT INTO 外れ SELECT 3, 0, 0, 0, 0, 中身 ->> '$' FROM ファイル WHERE 名前 = 'シナリオの誤り' AND 中身 <> 'null';
CREATE TABLE 業務 AS SELECT id, 業 FROM (SELECT e.value ->> '$.ID' AS id, e.value ->> '$.業務' AS 業, max(e.key) FROM ファイル f, json_each(CASE json_type(f.中身, '$.シナリオ') WHEN 'array' THEN f.中身 -> '$.シナリオ' ELSE '[]' END) e
  WHERE f.名前 = 'シナリオ' AND e.type = 'object' AND json_type(e.value, '$.ID') = 'text' AND json_type(e.value, '$.業務') = 'text' GROUP BY 1);
INSERT INTO 外れ SELECT 4, i, 0, 0, 0, 'テストケース[' || i || '] がオブジェクトでない' FROM ケース WHERE 型 <> 'object'
  UNION ALL SELECT 4, i, 0, 0, 0, 'テストケース ' || 表示(tc -> '$.ID') || '.業務: 部分の JSON の値「' || 表示(tc -> '$.業務') || '」が、シナリオ ' || id || ' の業務「' || 業 || '」と違う(欄は書かずに、スクリプトに写させる)'
    FROM ケース JOIN 業務 ON json_type(tc, '$.シナリオ') = 'text' AND id = tc ->> '$.シナリオ' WHERE json_type(tc, '$.業務') IS NOT NULL AND (json_type(tc, '$.業務') <> 'text' OR tc ->> '$.業務' <> 業);

-- 束ねたあとの値の中の、指摘への参照。欄「指摘」は値の全体が「新-<番号>」、文の中は「指摘-新-<番号>」
CREATE TABLE 束 AS SELECT 1 AS 組, row_number() OVER (ORDER BY 番, i) AS a, n.k AS b, '節.テストベースへの指摘[' || 鍵 || '].' || n.名 AS 所, n.名 AS k, r -> ('$.' || n.名) AS v FROM 指の鍵 JOIN 名前の列 n ON n.種 = '指摘' WHERE json_type(r, '$.' || n.名) IS NOT NULL
  UNION ALL SELECT 2, i, n.k, 'テストケース ' || 表示(tc -> '$.ID') || '.' || n.名, n.名, tc -> ('$.' || n.名) FROM ケース JOIN 名前の列 n ON n.種 = 'ケース' WHERE json_type(tc, '$.' || n.名) IS NOT NULL
  UNION ALL SELECT 3, n.k, row_number() OVER (PARTITION BY 節.k ORDER BY p, e.key), '節.' || 節.k || '[' || (row_number() OVER (PARTITION BY 節.k ORDER BY p, e.key) - 1) || ']', 節.k, 節.v -> e.fullkey FROM 節 JOIN 名前の列 n ON n.種 = '節' AND n.名 = 節.k, json_each(CASE 節.型 WHEN 'array' THEN 節.v ELSE '[]' END) e WHERE 節.k NOT IN ('今回の状態', '読んだ範囲', 'テストベースへの指摘')
  UNION ALL SELECT 3, 7, (x.k = '候補') * 1000000 + row_number() OVER (PARTITION BY x.k ORDER BY p, e.key), '節.読んだ範囲.' || x.k || '[' || (row_number() OVER (PARTITION BY x.k ORDER BY p, e.key) - 1) || ']', x.k, x.v -> e.fullkey FROM 節の中 x, json_each(CASE x.型 WHEN 'array' THEN x.v ELSE '[]' END) e WHERE x.節 = '読んだ範囲' AND x.k IN ('ファイル', '候補');
CREATE TABLE 参照 AS WITH RECURSIVE 木(組, a, b, 根, id, 所, k, type, atom) AS (
    SELECT 組, a, b, 束.v, t.id, 所, 束.k, t.type, t.atom FROM 束, json_tree(束.v) t WHERE t.parent IS NULL AND instr(束.v, '新-')
    UNION ALL SELECT 組, a, b, 根, t.id, 木.所 || CASE 木.type WHEN 'array' THEN '[' || t.key || ']' ELSE '.' || t.key END, CASE 木.type WHEN 'array' THEN 木.k ELSE t.key END, t.type, t.atom FROM 木 JOIN json_tree(木.根) t ON t.parent = 木.id WHERE 木.type IN ('array', 'object'))
  SELECT 組, a, b, 木.id AS id, m.key AS m, 所, m.value AS s, CASE WHEN substr(m.value, 1, 2) = '新-' THEN m.value ELSE substr(m.value, 4) END AS 鍵 FROM 木, json_each(全部の語(CASE WHEN k = '指摘' AND regexp('^新-\d+$', 木.atom) THEN '^新-\d+$' ELSE '指摘-新-\d+' END, 木.atom)) m WHERE 木.type = 'text';
INSERT INTO 外れ SELECT 5, min(組 * 1e15 + a * 1e9 + b), min(id), m, 0, 所 || ': 部分の JSON の指摘にない参照: ' || s FROM (SELECT * FROM 参照 ORDER BY 組, a, b, id, m) WHERE 鍵 NOT IN (SELECT 鍵 FROM 指の鍵) GROUP BY 所, s;

-- 前の回と比べる。新しい ID と新しい仮の番号は、これまでに振った最大の番号の次から振る
CREATE TABLE 今の番号 AS SELECT i, id, CASE WHEN regexp('^\d+$', 字) THEN CAST(字 AS INTEGER) END AS n FROM (SELECT i, tc ->> '$.ID' AS id, CASE WHEN regexp('^\D+-', tc ->> '$.ID') THEN substr(tc ->> '$.ID', length(全部の語('^\D+-', tc ->> '$.ID') ->> 0) + 1) ELSE tc ->> '$.ID' END AS 字 FROM ケース WHERE json_type(tc, '$.ID') = 'text');
CREATE TABLE 前のケース AS SELECT e.value ->> '$.ID' AS id, CAST(全部の語('\d+$', e.value ->> '$.ID') ->> 0 AS INTEGER) AS n FROM 前, json_each(j, '$.テストケース') e;
CREATE TABLE 前の仮 AS SELECT e.value ->> '$.番号' AS n FROM 前, json_each(j, '$.節.仮に決めた点') e WHERE json_type(e.value, '$.番号') = 'integer';
CREATE TABLE 最大 AS SELECT max(0, ifnull(j ->> '$.節.今回の状態.これまでに振った最大の番号.TC', 0), ifnull((SELECT max(n) FROM 前のケース), 0)) AS tc, max(0, ifnull(j ->> '$.節.今回の状態.これまでに振った最大の番号.仮', 0), ifnull((SELECT max(n) FROM 前の仮), 0)) AS 仮 FROM 前 WHERE ある;
INSERT INTO 外れ SELECT 6, 0, 0, 0, 0, '前の回の JSON の工程「' || 表示(j -> '$.工程') || '」が、今回の工程「' || 表示(v) || '」と違う' FROM 前, 欄 WHERE ある AND 欄.k = '工程' AND 欄.p = (SELECT min(p) FROM 欄 WHERE k = '工程') AND j -> '$.工程' IS NOT v
  UNION ALL SELECT 6, 1, n, i, 0, 'テストケース ' || id || ' は、前の回にない新しい ID なのに、これまでに振った最大の番号 ' || tc || ' 以下(新しい ID は、最大の番号の次から振る。消した番号は使い回さない)' FROM 今の番号, 最大 WHERE id NOT IN (SELECT id FROM 前のケース) AND n <= tc
  UNION ALL SELECT 6, 2, b, 0, 0, '仮-' || (v ->> '$.番号') || ' は、前の回にない新しい番号なのに、これまでに振った最大の番号 ' || 仮 || ' 以下(新しい番号は、最大の番号の次から振る。消した番号は使い回さない)' FROM 束, 最大 WHERE 組 = 3 AND k = '仮に決めた点' AND json_type(v) = 'object' AND json_type(v, '$.番号') = 'integer' AND v ->> '$.番号' NOT IN (SELECT n FROM 前の仮) AND v ->> '$.番号' <= 仮;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '部分の JSON', 文, NULL, 1 FROM 外れ WHERE 文 IS NOT NULL AND (段 = 0 OR (SELECT 値 FROM 値 WHERE 名前 = '先の外れ') = '0' AND NOT EXISTS (SELECT 1 FROM 外れ WHERE 段 = 0)) ORDER BY 段, a, b, c, d;
