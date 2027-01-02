-- テストケースの JSON の、形で書けない決まりの合否。check-test-cases-json.js の validate() が読む
-- 入力は 中身 と 事実(テストの種類.md の表の種類の名前、assignIdentities の値、「先に行うテストケース」の輪)。外れの 1 行は列「場所」の文
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE TABLE 実 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外れ(a INTEGER, i INTEGER, b INTEGER, c INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, '(全体): オブジェクトでない' FROM d WHERE json_type(j) <> 'object';
-- 節の配列の行。組でない行は o を空の組にする(番号 i は配列の番号のまま)
CREATE TABLE 行 AS SELECT t.表, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, (SELECT 'ケース' AS 表, '$."テストケース"' AS p UNION ALL SELECT '指摘', '$."節"."テストベースへの指摘"' UNION ALL SELECT '網羅', '$."節"."網羅"' UNION ALL SELECT '追跡', '$."節"."トレーサビリティ"'
    UNION ALL SELECT '技法', '$."節"."テスト技法の選定"' UNION ALL SELECT '仮', '$."節"."仮に決めた点"' UNION ALL SELECT '足りない', '$."節"."足りない箇所"' UNION ALL SELECT '外', '$."節"."テストしない範囲"'
    UNION ALL SELECT '候補', '$."節"."読んだ範囲"."候補"' UNION ALL SELECT '見出し', '$."節"."見出しの分け方"' UNION ALL SELECT '追加', '$."節"."今回の状態"."追加したテストケース"') t,
  json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x WHERE json_type(d.j) = 'object';
CREATE INDEX 行の索引 ON 行(表, i);
CREATE TABLE ID AS SELECT DISTINCT o ->> '$.ID' AS id FROM 行 WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text';
CREATE TABLE 指摘番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '指摘' AND json_type(o, '$."番号"') = 'integer';
CREATE TABLE 仮番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '仮' AND json_type(o, '$."番号"') = 'integer';
CREATE VIEW 指摘がある AS SELECT 1 AS x FROM d WHERE json_type(j, '$."節"."テストベースへの指摘"') = 'array';

-- テストケース
INSERT INTO 外れ SELECT 10, r.i, 1, 0, 'テストケース[' || r.i || '].テストの種類: ' || CASE WHEN json_type(r.o, '$."テストの種類"') IS NULL
    THEN (d.j ->> '$."工程"') || 'のテストケースは、この欄が必須。references/テストの種類.md の' || (d.j ->> '$."工程"') || 'の表の種類の名前を書く'
    ELSE 'references/テストの種類.md の' || (d.j ->> '$."工程"') || 'の表にない名前: ' || (r.o -> '$."テストの種類"') || '(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM 実, json_each(実.j, '$."種類"')), '') || ' のどれかを書く)' END
  FROM 行 r, d, 実 WHERE r.表 = 'ケース' AND r.組 AND json_type(実.j, '$."種類"') = 'array'
    AND (json_type(r.o, '$."テストの種類"') IS NOT 'text' OR (r.o ->> '$."テストの種類"') NOT IN (SELECT value FROM json_each(実.j, '$."種類"')));
INSERT INTO 外れ SELECT 10, i, 2, 0, 'テストケース[' || i || '].ID: ID が重複している: ' || (o ->> '$.ID') FROM 行 r WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = 'ケース' AND x.i < r.i AND json_type(x.o, '$.ID') = 'text' AND x.o ->> '$.ID' = r.o ->> '$.ID');
INSERT INTO 外れ SELECT 10, i, 3, 0, 'テストケース[' || i || '].前提条件.開始する画面: URL と 仮の番号 の両方が空' FROM 行 WHERE 表 = 'ケース' AND 組
  AND CASE WHEN json_type(o, '$."前提条件"."開始する画面"."URL"') = 'text' THEN 空か(o ->> '$."前提条件"."開始する画面"."URL"') ELSE 0 END
  AND CASE WHEN json_type(o, '$."前提条件"."開始する画面"."仮の番号"') = 'array' THEN json_array_length(o, '$."前提条件"."開始する画面"."仮の番号"') ELSE 0 END = 0;
INSERT INTO 外れ SELECT 10, r.i, 4, 0, 'テストケース[' || r.i || '].手順: 空でない期待結果を持つ手順が 1 つもない' FROM 行 r WHERE r.表 = 'ケース' AND r.組 AND json_type(r.o, '$."手順"') = 'array' AND json_array_length(r.o, '$."手順"') > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(r.o, '$."手順"') s WHERE CASE WHEN s.type = 'object' THEN CASE WHEN json_type(s.value, '$."期待結果"') = 'text' THEN NOT 空か(s.value ->> '$."期待結果"') ELSE 0 END ELSE 0 END);
INSERT INTO 外れ SELECT 20, r.i, 0, 0, 'テストケース[' || r.i || '].識別: 識別が、対象とテスト観点と確かめることとテスト技法から作った値 ' || (実.j ->> ('$."ケース"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = 'ケース' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."ケース"[' || r.i || ']');
INSERT INTO 外れ SELECT 30, i, 0, 0, 'テストケース: 識別が重複している: ' || (o ->> '$."識別"') FROM 行 r WHERE 表 = 'ケース' AND json_type(o, '$."識別"') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = 'ケース' AND x.i < r.i AND json_type(x.o, '$."識別"') = 'text' AND x.o ->> '$."識別"' = r.o ->> '$."識別"');
-- 先に行うテストケース。同じ ID が 2 件あるときは後の件の値を使い、並びは初めの件の順
CREATE TABLE 先の元 AS SELECT o ->> '$.ID' AS id, min(i) AS 初, max(i) AS 後 FROM 行 WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text' GROUP BY 1;
INSERT INTO 外れ SELECT 40, p.初, q.key, 0, 'テストケース ' || p.id || '.先に行うテストケース: 存在しない ID を指す: ' || q.value
  FROM 先の元 p JOIN 行 r ON r.表 = 'ケース' AND r.i = p.後, json_each(CASE WHEN json_type(r.o, '$."先に行うテストケース"') = 'array' THEN r.o -> '$."先に行うテストケース"' ELSE '[]' END) q
  WHERE q.type = 'text' AND q.value REGEXP '^TC-\d+$' AND q.value NOT IN (SELECT id FROM ID);
INSERT INTO 外れ SELECT 50, x.key, 0, 0, 'テストケース ' || (x.value ->> '$[0]') || '.先に行うテストケース: 循環している: ' || (x.value ->> '$[1]') FROM 実, json_each(実.j, '$."輪"') x;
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
INSERT INTO 外れ SELECT 70, r.i, 0, 0, '節.テストベースへの指摘[' || r.i || '].識別: 識別が、ファイルと引用と種類から作った値 ' || (実.j ->> ('$."指摘"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '指摘' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."指摘"[' || r.i || ']');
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
INSERT INTO 外れ SELECT 110, x.key, 0, 0, '節.トレーサビリティ.決まり: ' || 表示(x.value -> '$."番号"') || ' の識別が、文から作った値 ' || (実.j ->> ('$."決まり"[' || x.key || ']')) || ' と違う'
  FROM 実, json_each(実.j, '$."決まりの行"') x WHERE json_type(x.value, '$."識別"') = 'text' AND x.value ->> '$."識別"' IS NOT 実.j ->> ('$."決まり"[' || x.key || ']');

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
INSERT INTO 外れ SELECT 140, r.i, 0, 0, '節.仮に決めた点[' || r.i || '].識別: 識別が、テストベースのどこが読めなかったかから作った値 ' || (実.j ->> ('$."仮"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '仮' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."仮"[' || r.i || ']');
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
INSERT INTO 外れ SELECT 180, r.i, 0, 0, '節.読んだ範囲.候補[' || r.i || '].識別: 識別が、名前と出典から作った値 ' || (実.j ->> ('$."候補"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '候補' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."候補"[' || r.i || ']');

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 文, '', '', 1 FROM 外れ ORDER BY a, i, b, c;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身'), ('事実');
