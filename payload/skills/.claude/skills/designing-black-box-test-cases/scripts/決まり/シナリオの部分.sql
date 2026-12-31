-- 先に: シナリオの事実.sql
-- 先に: ../shared/シナリオ.sql
-- 先に: シナリオの外れの行.sql
-- シナリオの JSON から、write-test-cases-json.js に渡す部分の JSON を 1 つ書く
-- 部分は、工程、テストベース(業務の資料)、シナリオのファイル、シナリオの JSON が持つ節を持ち、テストケース、確かめる範囲、テスト環境、節(網羅、トレーサビリティ、テスト技法の選定、テストしない範囲)を持たない
-- 節「今回の状態」は欄「調べた候補」だけを持つ(値は 選び方)。節「業務の資料への指摘」の行は、節「テストベースへの指摘」の行にし、欄「番号」を key(「新-<1000 + 番号>」)と same(前の回の同じファイル、行、問題の指摘の番号。ないときは 0)に替える
-- ほかの欄の「指摘-<番号>」も「新-<1000 + 番号>」にする。節「読んだ範囲」の「見出しの分け方」は節「見出しの分け方」にし、ファイルごとに行の順にそろえて、行の範囲は写さない。識別、引用、指紋は写さない
-- 呼び方: 書き出す.mjs 決まり/シナリオの部分.sql --確かめ "元=../../共通/references/シナリオの JSON の形.schema.json:決まり/形だけ.sql" 元=<シナリオの JSON> 部分:=<部分の JSON を書くパス> 選び方:=<調べた候補の選び方> [前=<前の回のテストケースの JSON>]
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
