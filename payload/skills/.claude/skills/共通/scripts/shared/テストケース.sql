-- テストケースの JSON(結果入りを含む)の合否。形(references/テストケースの JSON の形.schema.json)に合うときだけ、形で書けない決まりを確かめる。何も書かない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs shared/テストケース.sql 元=<テストケースの JSON>。引用がファイルの行にあるかは、確かめる.mjs つながり で確かめる
-- JavaScript からは、judgeSync に 元、スキルのフォルダと、形も確かめるときは 元のパス(元の外れ を渡したときは、それを形の外れとする)を渡し、出す物の「行」(外れの文の配列)を受け取る
-- 終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '元';
-- HTMLを作る.mjs は、画面の定義の 2 つ上(scripts/shared)を スキルのフォルダ に入れるので、その 2 段を除く
CREATE TABLE 語 AS SELECT (分ける((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), '/scripts/shared$') ->> '$[0]') || '/references/' AS 参照, (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS 道;
CREATE TABLE 形 AS SELECT j.key AS n, j.value AS 文 FROM 語, json_each(CASE WHEN EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '元の外れ') THEN (SELECT 中身 FROM ファイル WHERE 名前 = '元の外れ')
  WHEN 道 IS NOT NULL AND EXISTS (SELECT 1 FROM d) THEN 形の外れ(参照 || 'テストケースの JSON の形.schema.json', 道) -> '$.lines' ELSE '[]' END) j;
-- 工程の章の表の 1 列目(見出しと区切りの 2 行を除く)。単体は表がない
CREATE TABLE 種類の行 AS SELECT key AS n, value AS l FROM d, 語, json_each(分ける(全文(参照 || 'テストの種類.md'), '\r?\n')) WHERE j ->> '$."工程"' IN ('結合', '総合');
CREATE TABLE 種 AS SELECT n, 刈る(分ける(l, '\|') ->> '$[1]') AS v FROM 種類の行, (SELECT min(n) AS 始 FROM 種類の行, d WHERE l = '## ' || (j ->> '$."工程"'))
  WHERE l LIKE '|%' AND n > 始 AND n < ifnull((SELECT min(n) FROM 種類の行 WHERE n > 始 AND l LIKE '## %'), 1e9) ORDER BY n LIMIT -1 OFFSET 2;
CREATE TABLE 外れ(a INTEGER, i INTEGER, b INTEGER, c INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, '(全体): オブジェクトでない' FROM d WHERE json_type(j) <> 'object';
-- 節の配列の行。組でない行は o を空の組にする(番号 i は配列の番号のまま)
CREATE TABLE 行 AS SELECT t.表, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, (SELECT 'ケース' AS 表, '$."テストケース"' AS p UNION ALL SELECT '指摘', '$."節"."テストベースへの指摘"' UNION ALL SELECT '網羅', '$."節"."網羅"' UNION ALL SELECT '追跡', '$."節"."トレーサビリティ"'
    UNION ALL SELECT '技法', '$."節"."テスト技法の選定"' UNION ALL SELECT '仮', '$."節"."仮に決めた点"' UNION ALL SELECT '足りない', '$."節"."足りない箇所"' UNION ALL SELECT '外', '$."節"."テストしない範囲"'
    UNION ALL SELECT '候補', '$."節"."読んだ範囲"."候補"' UNION ALL SELECT '見出し', '$."節"."見出しの分け方"' UNION ALL SELECT '追加', '$."節"."今回の状態"."追加したテストケース"') t,
  json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x WHERE json_type(d.j) = 'object';
INSERT INTO 行 SELECT '決まり', row_number() OVER (ORDER BY i) - 1, 1, o -> '$."決まり"' FROM 行 WHERE 表 = '追跡' AND json_type(o, '$."決まり"') = 'object' AND json_type(o, '$."決まり"."文"') = 'text';
CREATE INDEX 行の索引 ON 行(表, i);
-- 識別の値。同じ中身が 2 件以上あるときは、2 件目から出現の順の番号で分ける
CREATE TABLE 識 AS SELECT 表, i, 指紋(種, k, row_number() OVER (PARTITION BY 表, k ORDER BY i) - 1) AS v FROM (SELECT 行.表, i, column2 AS 種, 鍵(o, column3, '引用') AS k
  FROM 行 JOIN (VALUES ('ケース', 'テストケース', '対象,テスト観点,確かめること,テスト技法'), ('指摘', '指摘', 'ファイル,引用,種類'), ('仮', '仮', 'テストベースのどこが読めなかったか'), ('候補', '候補', '名前,出典'), ('決まり', '決まり', '文')) ON column1 = 行.表);
CREATE INDEX 識の索引 ON 識(表, i);
CREATE TABLE ID AS SELECT DISTINCT o ->> '$.ID' AS id FROM 行 WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text';
CREATE TABLE 指摘番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '指摘' AND json_type(o, '$."番号"') = 'integer';
CREATE TABLE 仮番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '仮' AND json_type(o, '$."番号"') = 'integer';
CREATE VIEW 指摘がある AS SELECT 1 AS x FROM d WHERE json_type(j, '$."節"."テストベースへの指摘"') = 'array';

-- テストケース
INSERT INTO 外れ SELECT 10, r.i, 1, 0, 'テストケース[' || r.i || '].テストの種類: ' || CASE WHEN json_type(r.o, '$."テストの種類"') IS NULL
    THEN (d.j ->> '$."工程"') || 'のテストケースは、この欄が必須。references/テストの種類.md の' || (d.j ->> '$."工程"') || 'の表の種類の名前を書く'
    ELSE 'references/テストの種類.md の' || (d.j ->> '$."工程"') || 'の表にない名前: ' || (r.o -> '$."テストの種類"') || '(' || ifnull((SELECT group_concat(v, '、' ORDER BY n) FROM 種), '') || ' のどれかを書く)' END
  FROM 行 r, d WHERE r.表 = 'ケース' AND r.組 AND j ->> '$."工程"' IN ('結合', '総合')
    AND (json_type(r.o, '$."テストの種類"') IS NOT 'text' OR (r.o ->> '$."テストの種類"') NOT IN (SELECT v FROM 種));
INSERT INTO 外れ SELECT 10, i, 2, 0, 'テストケース[' || i || '].ID: ID が重複している: ' || (o ->> '$.ID') FROM 行 r WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = 'ケース' AND x.i < r.i AND json_type(x.o, '$.ID') = 'text' AND x.o ->> '$.ID' = r.o ->> '$.ID');
INSERT INTO 外れ SELECT 10, i, 3, 0, 'テストケース[' || i || '].前提条件.開始する画面: URL と 仮の番号 の両方が空' FROM 行 WHERE 表 = 'ケース' AND 組
  AND CASE WHEN json_type(o, '$."前提条件"."開始する画面"."URL"') = 'text' THEN 空か(o ->> '$."前提条件"."開始する画面"."URL"') ELSE 0 END
  AND CASE WHEN json_type(o, '$."前提条件"."開始する画面"."仮の番号"') = 'array' THEN json_array_length(o, '$."前提条件"."開始する画面"."仮の番号"') ELSE 0 END = 0;
INSERT INTO 外れ SELECT 10, r.i, 4, 0, 'テストケース[' || r.i || '].手順: 空でない期待結果を持つ手順が 1 つもない' FROM 行 r WHERE r.表 = 'ケース' AND r.組 AND json_type(r.o, '$."手順"') = 'array' AND json_array_length(r.o, '$."手順"') > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(r.o, '$."手順"') s WHERE CASE WHEN s.type = 'object' THEN CASE WHEN json_type(s.value, '$."期待結果"') = 'text' THEN NOT 空か(s.value ->> '$."期待結果"') ELSE 0 END ELSE 0 END);
INSERT INTO 外れ SELECT 20, r.i, 0, 0, 'テストケース[' || r.i || '].識別: 識別が、対象とテスト観点と確かめることとテスト技法から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = 'ケース' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;
INSERT INTO 外れ SELECT 30, i, 0, 0, 'テストケース: 識別が重複している: ' || (o ->> '$."識別"') FROM 行 r WHERE 表 = 'ケース' AND json_type(o, '$."識別"') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = 'ケース' AND x.i < r.i AND json_type(x.o, '$."識別"') = 'text' AND x.o ->> '$."識別"' = r.o ->> '$."識別"');
-- 先に行うテストケース。同じ ID が 2 件あるときは後の件の値を使い、並びは初めの件の順
CREATE TABLE 先の元 AS SELECT o ->> '$.ID' AS id, min(i) AS 初, max(i) AS 後 FROM 行 WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text' GROUP BY 1;
INSERT INTO 外れ SELECT 40, p.初, q.key, 0, 'テストケース ' || p.id || '.先に行うテストケース: 存在しない ID を指す: ' || q.value
  FROM 先の元 p JOIN 行 r ON r.表 = 'ケース' AND r.i = p.後, json_each(CASE WHEN json_type(r.o, '$."先に行うテストケース"') = 'array' THEN r.o -> '$."先に行うテストケース"' ELSE '[]' END) q
  WHERE q.type = 'text' AND q.value REGEXP '^TC-\d+$' AND q.value NOT IN (SELECT id FROM ID);
-- 循環。先を持つ件だけを深さ優先でたどる。待は後ろから取り出す積み重ね([ID, 来た道]。道が null の行は、たどり終えた印)、済は ID ごとの 1(たどっている)と 2(終えた)
CREATE TABLE 先 AS SELECT p.id, p.初, (SELECT json_group_array(value ORDER BY key DESC) FROM json_each(r.o, '$."先に行うテストケース"') WHERE type = 'text') AS 次 FROM 先の元 p JOIN 行 r ON r.表 = 'ケース' AND r.i = p.後 WHERE json_type(r.o, '$."先に行うテストケース"') = 'array' AND json_array_length(r.o, '$."先に行うテストケース"') > 0;
CREATE INDEX 先の索引 ON 先(id);
INSERT INTO 外れ WITH RECURSIVE 歩(n, 待, 済, 輪, 印) AS (SELECT 0, (SELECT json_group_array(json_array(id, ' → ') ORDER BY 初 DESC) FROM 先), '{}', NULL, NULL
  UNION ALL SELECT n + 1, CASE WHEN 道.value IS NOT NULL AND 状.value IS NULL THEN (SELECT json_group_array(json(v) ORDER BY g, k) FROM (SELECT 0 AS g, key AS k, value AS v FROM json_each(json_remove(待, '$[#-1]')) UNION ALL SELECT 1, 0, json_array(x.value, NULL)
      UNION ALL SELECT 2, c.key, json_array(c.value, 道.value || x.value || ' → ') FROM 先, json_each(先.次) c WHERE 先.id = x.value AND c.value IN (SELECT id FROM 先))) ELSE json_remove(待, '$[#-1]') END,
    CASE WHEN 道.value IS NULL THEN json_set(済, '$."' || x.value || '"', 2) WHEN 状.value IS NULL THEN json_set(済, '$."' || x.value || '"', 1) ELSE 済 END, CASE WHEN 道.value IS NOT NULL AND 状.value = 1 THEN substr(道.value, instr(道.value, ' → ' || x.value || ' → ') + 3) || x.value END, x.value
  FROM 歩, json_each(json_array(待 ->> '$[#-1][0]')) x, json_each(json_array(待 ->> '$[#-1][1]')) 道, json_each(json_array(済 ->> ('$."' || x.value || '"'))) 状 WHERE 待 <> '[]')
  SELECT 50, n, 0, 0, 'テストケース ' || 印 || '.先に行うテストケース: 循環している: ' || 輪 FROM 歩 WHERE 輪 IS NOT NULL;
-- テストケースの ID を並べる欄
CREATE VIEW ID欄(a, i, b, c, p, v) AS
  SELECT 80, r.i, 0, x.key, '節.今回の状態.追加したテストケース', x.value FROM (SELECT 0 AS i) r, d, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."追加したテストケース"') = 'array' THEN d.j -> '$."節"."今回の状態"."追加したテストケース"' ELSE '[]' END) x WHERE x.type = 'text'
  UNION ALL SELECT 90, r.i, 1, x.key, '節.網羅[' || r.i || '].テストケース', x.value FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."テストケース"') = 'array' THEN r.o -> '$."テストケース"' ELSE '[]' END) x WHERE r.表 = '網羅' AND r.組 AND x.type = 'text'
  UNION ALL SELECT 100, r.i, 2, x.key, '節.トレーサビリティ[' || r.i || '].テストケース', x.value FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."テストケース"') = 'array' THEN r.o -> '$."テストケース"' ELSE '[]' END) x WHERE r.表 = '追跡' AND r.組 AND x.type = 'text';
INSERT INTO 外れ SELECT a, i, b, c, p || '[' || c || ']: 存在しないテストケースの ID: ' || v FROM ID欄 WHERE v NOT IN (SELECT id FROM ID);

-- テストベースへの指摘
INSERT INTO 外れ SELECT 60, i, 0, 0, '節.テストベースへの指摘[' || i || '].番号: 番号が重複している: ' || 字(n) FROM 指摘番号 a WHERE EXISTS (SELECT 1 FROM 指摘番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 60, r.i, 1, k.key, '節.テストベースへの指摘[' || r.i || '].' || k.value || ': 末尾が「。」でない' FROM 行 r, json_each('["問題","直し方の案","影響"]') k
  WHERE r.表 = '指摘' AND r.組 AND CASE WHEN json_type(r.o, '$."' || k.value || '"') = 'text' THEN 刈る(r.o ->> ('$."' || k.value || '"')) <> '' AND substr(刈る(r.o ->> ('$."' || k.value || '"')), -1) <> '。' ELSE 0 END;
INSERT INTO 外れ SELECT 70, r.i, 0, 0, '節.テストベースへの指摘[' || r.i || '].識別: 識別が、ファイルと引用と種類から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '指摘' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;
-- 今回の状態
INSERT INTO 外れ SELECT 75, k.key, x.key, 0, '節.今回の状態.' || k.value || '[' || x.key || ']: 節.テストベースへの指摘に無い番号: ' || x.value
  FROM d, 指摘がある, json_each('["増えた指摘","残った指摘","この工程に影響のある指摘"]') k, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."' || k.value || '"') = 'array' THEN d.j -> ('$."節"."今回の状態"."' || k.value || '"') ELSE '[]' END) x
  WHERE x.type = 'text' AND x.value REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value, 4)));
INSERT INTO 外れ SELECT 85, x.key, 0, 0, '節.今回の状態.中身が変わったテストケース[' || x.key || '].ID: 存在しないテストケースの ID: ' || (x.value ->> '$.ID')
  FROM d, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."中身が変わったテストケース"') = 'array' THEN d.j -> '$."節"."今回の状態"."中身が変わったテストケース"' ELSE '[]' END) x
  WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$.ID') = 'text' AND (x.value ->> '$.ID') NOT IN (SELECT id FROM ID) ELSE 0 END;
INSERT INTO 外れ SELECT 86, x.key, 0, 0, '節.今回の状態.指摘の状態[' || x.key || '].番号: 節.テストベースへの指摘に無い番号: ' || (x.value ->> '$."番号"')
  FROM d, 指摘がある, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."指摘の状態"') = 'array' THEN d.j -> '$."節"."今回の状態"."指摘の状態"' ELSE '[]' END) x
  WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$."番号"') = 'text' AND (x.value ->> '$."状態"') IS NOT 'なくなった' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value ->> '$."番号"', 4))) ELSE 0 END;

-- 網羅
CREATE TABLE 網 AS SELECT i, o ->> '$."網羅"' AS m, CASE WHEN json_type(o, '$."テストケース"') = 'array' THEN json_array_length(o, '$."テストケース"') > 0 ELSE 0 END AS 有,
  CASE WHEN json_type(o, '$."確かめていない理由"') = 'text' THEN 空か(o ->> '$."確かめていない理由"') ELSE 1 END AS 理空 FROM 行 WHERE 表 = '網羅' AND 組;
INSERT INTO 外れ SELECT 90, i, 2, 0, '節.網羅[' || i || ']: 網羅が ○ なのに、テストケースが空' FROM 網 WHERE m = '○' AND NOT 有;
INSERT INTO 外れ SELECT 90, i, 3, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が ○ のとき、空でない値は外れ' FROM 網 WHERE m = '○' AND NOT 理空;
INSERT INTO 外れ SELECT 90, i, 2, 0, '節.網羅[' || i || ']: 網羅が × なのに、テストケースが空でない' FROM 網 WHERE m = '×' AND 有;
INSERT INTO 外れ SELECT 90, i, 3, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が × のとき、空の値は外れ' FROM 網 WHERE m = '×' AND 理空;

-- トレーサビリティ
INSERT INTO 外れ SELECT 100, i, 1, 0, '節.トレーサビリティ[' || i || '].終了行: 開始行より小さい' FROM 行 WHERE 表 = '追跡' AND 組 AND json_type(o, '$."開始行"') = 'integer' AND json_type(o, '$."終了行"') = 'integer' AND (o ->> '$."終了行"') < (o ->> '$."開始行"');
CREATE TABLE 追 AS SELECT i, o ->> '$."扱い"' AS h, json_type(o, '$."決まり"') IS 'object' AS 決,
  CASE WHEN json_type(o, '$."挙げた人"') = 'text' THEN 空か(o ->> '$."挙げた人"') ELSE 1 END AS 人空,
  CASE WHEN json_type(o, '$."原文"') = 'text' THEN 空か(o ->> '$."原文"') ELSE 1 END AS 原空,
  CASE WHEN json_type(o, '$."期待結果の導き方か理由"') = 'text' THEN 空か(o ->> '$."期待結果の導き方か理由"') ELSE 1 END AS 理空,
  CASE WHEN json_type(o, '$."テストケース"') = 'array' THEN json_array_length(o, '$."テストケース"') > 0 ELSE 0 END AS 有 FROM 行 WHERE 表 = '追跡' AND 組;
CREATE VIEW 扱い AS SELECT value AS h FROM json_each('["見出し","空の行","決まりを挙げた","決まりを含まない","テストケースにしていない候補","別の工程で扱う(単体)","別の工程で扱う(結合)","別の工程で扱う(総合)","候補の外"]');
INSERT INTO 外れ SELECT 100, i, 3, 1, '節.トレーサビリティ[' || i || '].決まり: 扱いが 決まりを挙げた のとき、null は外れ' FROM 追 WHERE h = '決まりを挙げた' AND NOT 決;
INSERT INTO 外れ SELECT 100, i, 3, 2, '節.トレーサビリティ[' || i || '].挙げた人: 扱いが 決まりを挙げた のとき、空の値は外れ' FROM 追 WHERE h = '決まりを挙げた' AND 人空;
INSERT INTO 外れ SELECT 100, i, 3, 3, '節.トレーサビリティ[' || i || '].原文: 扱いが 決まりを挙げた のとき、空の値は外れ' FROM 追 WHERE h = '決まりを挙げた' AND 原空;
INSERT INTO 外れ SELECT 100, i, 3, 4, '節.トレーサビリティ[' || i || '].期待結果の導き方か理由: 扱いが 決まりを挙げた のとき、空の値は外れ' FROM 追 WHERE h = '決まりを挙げた' AND 理空;
INSERT INTO 外れ SELECT 100, i, 3, 1, '節.トレーサビリティ[' || i || ']: 決まりと挙げた人は、両方を書くか両方を空にする' FROM 追 WHERE h = '参照の見出しの決まり(候補の外)' AND (json_type((SELECT o FROM 行 r WHERE r.表 = '追跡' AND r.i = 追.i), '$."決まり"') IS 'null' OR NOT 決) IS NOT 人空;
INSERT INTO 外れ SELECT 100, i, 3, 2, '節.トレーサビリティ[' || i || '].テストケース: 扱いが 参照の見出しの決まり(候補の外) のとき、空でない値は外れ' FROM 追 WHERE h = '参照の見出しの決まり(候補の外)' AND 有;
INSERT INTO 外れ SELECT 100, i, 3, 3, '節.トレーサビリティ[' || i || '].期待結果の導き方か理由: 空の値' FROM 追 WHERE h = '参照の見出しの決まり(候補の外)' AND 理空;
INSERT INTO 外れ SELECT 100, i, 3, 1, '節.トレーサビリティ[' || i || '].決まり: 扱いが ' || h || ' のとき、null でない値は外れ' FROM 追 WHERE h <> '決まりを挙げた' AND h IN (SELECT h FROM 扱い) AND 決;
INSERT INTO 外れ SELECT 100, i, 3, 2, '節.トレーサビリティ[' || i || '].挙げた人: 扱いが ' || h || ' のとき、空でない値は外れ' FROM 追 WHERE h <> '決まりを挙げた' AND h IN (SELECT h FROM 扱い) AND NOT 人空;
INSERT INTO 外れ SELECT 100, i, 3, 3, '節.トレーサビリティ[' || i || '].テストケース: 扱いが ' || h || ' のとき、空でない値は外れ' FROM 追 WHERE h <> '決まりを挙げた' AND h IN (SELECT h FROM 扱い) AND 有;
INSERT INTO 外れ SELECT 100, i, 3, 4, '節.トレーサビリティ[' || i || '].期待結果の導き方か理由: 扱いが ' || h || ' のとき、空の値は外れ' FROM 追 WHERE h NOT IN ('決まりを挙げた', '見出し', '空の行') AND h IN (SELECT h FROM 扱い) AND 理空;
INSERT INTO 外れ SELECT 110, r.i, 0, 0, '節.トレーサビリティ.決まり: ' || 表示(r.o -> '$."番号"') || ' の識別が、文から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '決まり' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;

-- 指摘を 1 つ指す欄
CREATE VIEW 指摘欄(a, i, b, p, t, v, 字, 必須) AS
  SELECT 120, r.i, k.key, '節.テスト技法の選定[' || r.i || '].技法.' || k.value || '.指摘', json_type(r.o, '$."技法"."' || k.value || '"."指摘"'), r.o ->> ('$."技法"."' || k.value || '"."指摘"'), r.o -> ('$."技法"."' || k.value || '"."指摘"'), 1
    FROM 行 r, json_each('["境界値分析","同値分割法","デシジョンテーブルテスト","状態遷移テスト","直交表","シナリオテスト"]') k WHERE r.表 = '技法' AND r.o ->> ('$."技法"."' || k.value || '"."判定"') = '使えなかった'
  UNION ALL SELECT 130, i, 0, '節.仮に決めた点[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '仮' AND 組
  UNION ALL SELECT 150, i, 0, '節.足りない箇所[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 1 FROM 行 WHERE 表 = '足りない'
  UNION ALL SELECT 190, i, 0, '節.見出しの分け方[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '見出し';
INSERT INTO 外れ SELECT a, i, b, 0, p || ': ' || CASE WHEN 必須 THEN '' ELSE '空の文字列か ' END || '指摘-<番号> の形でない: ' || 字 FROM 指摘欄
  WHERE t IS NOT NULL AND NOT (t = 'text' AND v = '' AND NOT 必須) AND NOT (t = 'text' AND v REGEXP '^指摘-\d+$');
INSERT INTO 外れ SELECT a, i, b, 0, p || ': 節.テストベースへの指摘に無い番号: ' || v FROM 指摘欄, 指摘がある
  WHERE t = 'text' AND v REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(v, 4)));
INSERT INTO 外れ SELECT 120, r.i, k.key, 1, '節.テスト技法の選定[' || r.i || '].技法.' || k.value || '.指摘: 判定が ' || 表示(r.o -> ('$."技法"."' || k.value || '"."判定"')) || ' のとき、空の文字列でない値は外れ'
  FROM 行 r, json_each('["境界値分析","同値分割法","デシジョンテーブルテスト","状態遷移テスト","直交表","シナリオテスト"]') k WHERE r.表 = '技法'
    AND ifnull(r.o ->> ('$."技法"."' || k.value || '"."判定"'), '') NOT IN ('', 0, '使えなかった')
    AND NOT (json_type(r.o, '$."技法"."' || k.value || '"."指摘"') IS 'text' AND r.o ->> ('$."技法"."' || k.value || '"."指摘"') = '');

-- 仮に決めた点
INSERT INTO 外れ SELECT 130, i, -1, 0, '節.仮に決めた点[' || i || '].番号: 番号が重複している: 仮-' || 字(n) FROM 仮番号 a WHERE EXISTS (SELECT 1 FROM 仮番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 140, r.i, 0, 0, '節.仮に決めた点[' || r.i || '].識別: 識別が、テストベースのどこが読めなかったかから作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '仮' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;
CREATE TABLE 仮参照 AS SELECT n.value AS n, r.i AS i, t.key AS t, n.key AS k FROM 行 r, json_each('["実施する利用者","開始する画面","事前のデータ"]') t,
  json_each(CASE WHEN json_type(r.o, '$."前提条件"."' || t.value || '"."仮の番号"') = 'array' THEN r.o -> ('$."前提条件"."' || t.value || '"."仮の番号"') ELSE '[]' END) n WHERE r.表 = 'ケース' AND r.組 AND n.type = 'integer';
INSERT INTO 外れ SELECT 145, i, t, k, 'テストケース.前提条件.仮の番号: 節.仮に決めた点に無い番号: 仮-' || 字(n) FROM 仮参照 a WHERE n NOT IN (SELECT n FROM 仮番号)
  AND NOT EXISTS (SELECT 1 FROM 仮参照 b WHERE b.n = a.n AND (b.i, b.t, b.k) < (a.i, a.t, a.k));
-- テストしない範囲
INSERT INTO 外れ SELECT 160, k.key, 0, 0, '節.テストしない範囲: 決まった行がない: ' || k.value FROM d, json_each('["ホワイトボックステスト","経験ベースの技法","受け入れテスト","移行と業務(運用など)の領域","システム統合テスト(結合に仮に置いた)"]') k
  WHERE json_type(d.j) = 'object' AND NOT EXISTS (SELECT 1 FROM 行 WHERE 表 = '外' AND json_type(o, '$."範囲の外と決めたもの"') = 'text' AND o ->> '$."範囲の外と決めたもの"' = k.value);
-- 読んだ範囲の候補
CREATE TABLE 候番 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '候補' AND json_type(o, '$."番号"') = 'integer';
INSERT INTO 外れ SELECT 170, i, 0, 0, '節.読んだ範囲.候補[' || i || '].番号: 番号が重複している: 候補-' || 字(n) FROM 候番 a WHERE EXISTS (SELECT 1 FROM 候番 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 180, r.i, 0, 0, '節.読んだ範囲.候補[' || r.i || '].識別: 識別が、名前と出典から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '候補' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;

INSERT INTO 外れ SELECT -1, 0, 0, 0, 'スキルの references/テストの種類.md を読めない' FROM d, 語 WHERE j ->> '$."工程"' IN ('結合', '総合') AND 全文(参照 || 'テストの種類.md') IS NULL;
CREATE TABLE 行の文 AS SELECT n, 文 FROM 形 UNION ALL SELECT row_number() OVER (ORDER BY a, i, b, c), 文 FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 形);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が、元=<テストケースの JSON のパス> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM (SELECT 1) WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り' UNION ALL SELECT 1 FROM d)
  UNION ALL SELECT '元', 道 || ' を JSON として読めない(' || (SELECT 値 FROM 値 WHERE 名前 = '元の誤り') || ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 語 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り')
  UNION ALL SELECT '元', 'テストケースの JSON の形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY n), '上の行の箇所を直してから、もう一度実行する', 1 FROM 行の文 HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || 道) FROM 語 UNION ALL SELECT '行', (SELECT json_group_array(文 ORDER BY n) FROM 行の文);
CREATE TABLE 要る入力(名前 TEXT);
