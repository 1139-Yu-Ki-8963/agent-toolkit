-- 先に: 保留の行.sql
-- 元のテストケースの JSON の写しに、行ごとの結果の欄(結果、実際の結果、判定、実施日、実施者、実施した環境、証跡、保留の理由、修正の提案)を全件入れた、結果入りのテストケースの JSON を書く(step 6-1)
-- 入力は 結果:=<工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)。元のテストケースの JSON は書き換えない
-- 書くもの: cases/<工程>/テストケース-結果-<番号>.json(番号は 1 から、まだない最初の番号)。形のファイルに合うときだけ書く。表示は、書いたパスと「問題なし」
-- 終了コード: 0 は書けた。1 は確かめに合わない(4 点が外れた保留の行か、提案の行がない保留の行か、承認が「する」の提案があるときなど。何も書かず、違反の行と「問題あり: <件数> 件」を表示する)。2 は呼び出しの誤りか読むファイルがない
-- ── 確かめる中身 ──
-- 結果の値は、行ごとに、次の順で決める(値は 合格、不合格、保留 の 3 つ。流していない行は作らないので、実行前は残らない)。
-- - 実行しない行(テストデータの計画.json の欄「保留にした行」にある行と、突き合わせ.json の提案の根拠が決まった 2 つの文のどれかで始まる行と、欄「実施する利用者」か「事前のデータ」が仮の番号を持つ行)は、実行した結果を読まずに保留にする。欄「保留にした行」の行は、欄の理由の字を、実際の結果と保留の理由に出す。
-- - 仕分けの同じ回の行に、分類が保留(テストケースの修正の提案)の行か保留(設計書への質問)の行を持つ行と、突き合わせ.json に提案を持つ行と、期待結果に「外した項目: …」の文を持つ行は、保留にし、保留の理由に、その理由を書く。
-- - ほかの行で、all-1、all-2、single のどれかで落ち、仕分けの同じ回の行の分類がすべてアプリの不具合の行は、不合格にする。
-- - ほかの行は、3 つの実行のすべてで合格したら合格にし、落ちたのに仕分けで分かれていない行は、違反として出す。
-- 欄の値は、実施者が「AI」、実施した環境が「<ブラウザの名前と版> / e2e <版>」(ブラウザの値がないときや混ざるときは、その理由を書く)、実際の結果が人向けの文の配列、判定が 1 行の文、証跡が名前とパスの組、保留の行の修正の提案がその ID の提案とする。
-- 同じ回の仕分けの行: ID ごとの最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行。
-- ── 確かめる中身の終わり ──
CREATE TABLE 要る入力(名前 TEXT);
-- 材料: 読めない物があれば、最初の 1 件を「中止」にする
CREATE TABLE 元値 AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '結果'), '') AS s, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 技;
CREATE TABLE 材段 AS SELECT s, 技, CASE WHEN s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.' THEN 'cases/' || s END AS 場 FROM 元値;
-- 読む物。外す は、先頭の BOM を除いて読む物(除かない物は、BOM があると読めない)
CREATE TABLE 読(名 TEXT, 道 TEXT, 外す INTEGER);
INSERT INTO 読 SELECT '場所', 場 || '/テストケースの場所.json', 1 FROM 材段 WHERE 場 IS NOT NULL;
INSERT INTO 読 SELECT '仕分け', 場 || '/仕分け.json', 1 FROM 材段 WHERE 場 IS NOT NULL;
INSERT INTO 読 SELECT '突合', 場 || '/突き合わせ.json', 1 FROM 材段 WHERE 場 IS NOT NULL;
INSERT INTO 読 SELECT '計画', 場 || '/テストデータの計画.json', 1 FROM 材段 WHERE 場 IS NOT NULL;
INSERT INTO 読 SELECT '全1', 'work/results/all-1/report.json', 0 FROM 材段 WHERE 場 IS NOT NULL;
INSERT INTO 読 SELECT '全2', 'work/results/all-2/report.json', 0 FROM 材段 WHERE 場 IS NOT NULL;
INSERT INTO 読 SELECT '版', 'package.json', 0 FROM 材段 WHERE 場 IS NOT NULL;
CREATE TABLE 中 AS SELECT 名, 道, 全 IS NULL AS 無, 読み解く(CASE WHEN 外す AND substr(全, 1, 1) = char(65279) THEN substr(全, 2) ELSE 全 END) AS j FROM (SELECT 名, 道, 外す, 全文(道) AS 全 FROM 読);
CREATE TABLE 源 AS SELECT CASE WHEN json_type(j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(j ->> '$."テストケースの JSON"'), '') END AS p FROM 中 WHERE 名 = '場所';
CREATE TABLE 本 AS SELECT p, 全 IS NULL AS 無, 読み解く(CASE WHEN substr(全, 1, 1) = char(65279) THEN substr(全, 2) ELSE 全 END) AS j FROM (SELECT p, 全文(p) AS 全 FROM 源);
-- テストケースの JSON の形の確かめは、shared/テストケース.sql をそのまま動かす
CREATE TABLE 本外 AS SELECT 決まりの結果(道(技, 'scripts/shared/テストケース.sql'),
    json_object('元', json_object('中身', json(本.j)), '元のパス', json_object('値', 解く(本.p)), 'スキルのフォルダ', json_object('値', 技)), NULL) ->> '$."出す物"."行"[0]' AS 文
  FROM 本, 材段 WHERE 本.j IS NOT NULL;
CREATE TABLE 材止(順 INTEGER, 文 TEXT);
INSERT INTO 材止 SELECT 1, 道 || ' を JSON として読めない(' || ifnull(読めない理由(道), CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END) || ')' FROM 中 WHERE 名 = '場所' AND j IS NULL;
INSERT INTO 材止 SELECT 2, 中.道 || ' に、欄「テストケースの JSON」の値がない' FROM 中, 源 WHERE 名 = '場所' AND j IS NOT NULL AND p IS NULL;
INSERT INTO 材止 SELECT 3, '読めない: ' || p FROM 本 WHERE p IS NOT NULL AND NOT 在るか(p);
INSERT INTO 材止 SELECT 4, p || ' がスキーマの形を満たさない(' || p || ' を JSON として読めない(' || ifnull(読めない理由(p), '書き方の誤り') || '))' FROM 本 WHERE p IS NOT NULL AND j IS NULL;
INSERT INTO 材止 SELECT 4, p || ' がスキーマの形を満たさない(' || 文 || ')' FROM 本, 本外 WHERE 文 IS NOT NULL;
INSERT INTO 材止 SELECT 5, p || ' の欄「工程」が ' || coalesce(j ->> '$."工程"', 'undefined') || ' で、引数の工程 ' || s || ' と違う' FROM 本, 材段 WHERE j IS NOT NULL AND (j ->> '$."工程"') IS NOT s;
INSERT INTO 材止 SELECT 6, 道 || ' を JSON として読めない(' || ifnull(読めない理由(道), CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END) || ')' FROM 中 WHERE 名 = '仕分け' AND j IS NULL;
INSERT INTO 材止 SELECT 7, 道 || ' に、欄「行」の配列がない' FROM 中 WHERE 名 = '仕分け' AND j IS NOT NULL AND json_type(j, '$."行"') IS NOT 'array';
INSERT INTO 材止 SELECT 8, 道 || ' を JSON として読めない(' || ifnull(読めない理由(道), CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END) || ')' FROM 中 WHERE 名 = '突合' AND j IS NULL;
INSERT INTO 材止 SELECT 9, 道 || ' に、欄「行」か欄「テストケースの修正の提案」の配列がない' FROM 中 WHERE 名 = '突合' AND j IS NOT NULL AND (json_type(j, '$."行"') IS NOT 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT 'array');
INSERT INTO 材止 SELECT CASE 名 WHEN '全1' THEN 10 WHEN '全2' THEN 11 ELSE 12 END, CASE WHEN 無 THEN '読めない: ' ELSE 'JSON として読めない: ' END || 道 FROM 中 WHERE 名 IN ('全1', '全2', '版') AND j IS NULL;
INSERT INTO 保名 SELECT 場 || '/仕分け.json', 場 || '/突き合わせ.json' FROM 材段;
INSERT INTO 保仕 SELECT x.key, coalesce(x.value ->> '$.ID', ''), coalesce(x.value ->> '$."分類"', ''), coalesce(x.value ->> '$."4 点の点検"', '') FROM 中, json_each(中.j, '$."行"') x WHERE 名 = '仕分け';
INSERT INTO 保案 SELECT coalesce(x.value ->> '$.ID', ''), coalesce(x.value ->> '$."根拠"', '') FROM 中, json_each(中.j, '$."テストケースの修正の提案"') x WHERE 名 = '突合';
-- 実行の記録のうち、選ばれたテストの行
CREATE TABLE 単読 AS SELECT c.key AS n, coalesce(c.value ->> '$.ID', 'undefined') AS id, 'work/results/single/' || s || '-' || coalesce(c.value ->> '$.ID', 'undefined') || '/report.json' AS 道, c.value AS o
  FROM 本, 材段, json_each(本.j, '$."テストケース"') c;
CREATE TABLE 単中 AS SELECT n, id, 道, o, NOT 在るか(道) AS ない, 全 IS NULL AS 無, 読み解く(全) AS j FROM (SELECT *, 全文(道) AS 全 FROM 単読);
CREATE TABLE 記(名 TEXT, j TEXT);
INSERT INTO 記 SELECT 名, j FROM 中 WHERE 名 IN ('全1', '全2') AND j IS NOT NULL;
INSERT INTO 記 SELECT '単' || n, j FROM 単中 WHERE j IS NOT NULL;
CREATE TABLE 要(名 TEXT, n INTEGER, o TEXT);
INSERT INTO 要 SELECT 名, x.key, json_object('file', coalesce(x.value ->> '$.file', 'undefined'), 'status', x.value ->> '$.status',
    'role', coalesce(全部の語('[((]([^()()]+)[))]$', coalesce(x.value ->> '$.titlePath[#-1]', '')) ->> '$[0]', x.value ->> '$.titlePath[#-1]', ''),
    'browsers', json((SELECT json_group_array(a.value ->> '$.environment.browser') FROM json_each(coalesce(x.value -> '$.attempts', '[]')) a WHERE coalesce(a.value ->> '$.environment.browser', '') <> '')))
  FROM 記, json_each(coalesce(記.j -> '$.run.results', '[]')) x WHERE coalesce(x.value ->> '$.selected', 0) NOT IN (0, '') AND x.value ->> '$.kind' = 'test';
CREATE TABLE 期文 AS SELECT n, id, coalesce((SELECT group_concat(y.value ->> '$."期待結果"', ' ' ORDER BY y.key) FROM json_each(coalesce(o -> '$."手順"', '[]')) y WHERE y.value ->> '$."期待結果"' <> ''), '') AS t FROM 単読;
CREATE TABLE 材料 AS SELECT CASE
  WHEN NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '結果') THEN NULL
  WHEN 場 IS NULL THEN json_object('記録の場所', 解く('work/results') || '/', '場所のファイル', 解く('cases/' || s || '/テストケースの場所.json'))
  WHEN EXISTS (SELECT 1 FROM 材止) THEN json_object('記録の場所', 解く('work/results') || '/', '場所のファイル', 解く(場 || '/テストケースの場所.json'), '中止', (SELECT 文 FROM 材止 ORDER BY 順 LIMIT 1))
  ELSE json_object('記録の場所', 解く('work/results') || '/', '場所のファイル', 解く(場 || '/テストケースの場所.json'),
    '元', json((SELECT j FROM 本)),
    '仕分けの行', json((SELECT j -> '$."行"' FROM 中 WHERE 名 = '仕分け')),
    '提案', json((SELECT j -> '$."テストケースの修正の提案"' FROM 中 WHERE 名 = '突合')),
    '保留の行の違反', json((SELECT json_group_array(文) FROM (SELECT 文 FROM 保違 ORDER BY n, k))),
    '保留にした行', json((SELECT json_group_array(json_array(id, 理)) FROM (SELECT id, 理, min(n) AS 初 FROM (SELECT x.key AS n, 刈る(x.value ->> '$.ID') AS id, 刈る(x.value ->> '$."理由"') AS 理
        FROM 中, json_each(coalesce(中.j -> '$."保留にした行"', '[]')) x WHERE 名 = '計画' AND json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text') WHERE id <> '' AND 理 <> '' GROUP BY id ORDER BY 初))),
    '実行', json((SELECT json_group_array(json_object('順', v.順, 'パス', 中.道, '結果', json((SELECT json_group_array(json(o)) FROM (SELECT o FROM 要 WHERE 要.名 = 中.名 ORDER BY n))))) FROM (SELECT '全1' AS 名, 1 AS 順 UNION ALL SELECT '全2', 2) v JOIN 中 ON 中.名 = v.名 ORDER BY v.順)),
    '単体', json((SELECT json_group_object(id, json(CASE WHEN ない THEN json_object('パス', 道, 'ない', json('true'))
        WHEN j IS NULL THEN json_object('パス', 道, '誤り', CASE WHEN 無 THEN '読めない: ' ELSE 'JSON として読めない: ' END || 道)
        ELSE json_object('パス', 道, '結果', json((SELECT json_group_array(json(o)) FROM (SELECT o FROM 要 WHERE 要.名 = '単' || 単中.n ORDER BY 要.n)))) END)) FROM 単中)),
    '外した項目', json((SELECT json_group_object(id, json_object('外した', json(CASE WHEN t REGEXP '外した項目: [^(]+\(設計書の矛盾。指摘-\d+\)' THEN 'true' ELSE 'false' END), '指摘', json(全部の語('指摘-\d+', t)))) FROM 期文)),
    '根拠のファイル', json((SELECT json_group_array(json(o)) FROM (SELECT (SELECT json_group_array(p) FROM (SELECT rtrim(m.value, '。,.') AS p FROM json_each(全部の語('(?:cases|work|lib)/[^\s、:()()「」]+', coalesce(x.value ->> '$."根拠"', ''))) m ORDER BY m.key) WHERE 在るか(p)) AS o
        FROM 中, json_each(中.j, '$."行"') x WHERE 名 = '仕分け' ORDER BY x.key))),
    '開始', coalesce((SELECT j ->> '$.run.startedAt' FROM 中 WHERE 名 = '全2'), ''),
    '版', (SELECT coalesce(j ->> '$.devDependencies.e2e', j ->> '$.dependencies.e2e') FROM 中 WHERE 名 = '版'),
    '突き合わせの道', 場 || '/突き合わせ.json', '仕分けの道', 場 || '/仕分け.json', '計画の道', 場 || '/テストデータの計画.json',
    '書く先', 場 || '/テストケース-結果-' || (WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE 在るか(場 || '/テストケース-結果-' || n || '.json')) SELECT max(n) FROM c) || '.json')
  END AS j FROM 材段;
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '結果'), '') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT j FROM 材料) AS j;
CREATE TABLE 呼 AS SELECT s <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.' AS ok FROM a;
CREATE TABLE m AS SELECT s, j ->> '$."突き合わせの道"' AS 突, j ->> '$."仕分けの道"' AS 仕, j ->> '$."計画の道"' AS 計, j ->> '$."書く先"' AS 先, j -> '$."元"' AS 元,
  j ->> '$."開始"' AS 始, j ->> '$."版"' AS 版, 'work/results/all-2/report.json' AS 二, '次にすること' AS x FROM a;
-- テストケース(同じ ID が 2 件あるときは、初めの行で、利用者とデータが決まっているかを見る)
CREATE TABLE 件 AS SELECT x.key AS i, x.value AS o, x.value ->> '$.ID' AS id FROM m, json_each(m.元, '$."テストケース"') x;
CREATE TABLE 期 AS SELECT c.i, y.key AS n, y.value ->> '$."期待結果"' AS t FROM 件 c, json_each(c.o, '$."手順"') y WHERE y.value ->> '$."期待結果"' <> '';
CREATE TABLE 仕 AS SELECT x.key AS k, coalesce(x.value ->> '$.ID', '') AS id, coalesce(x.value ->> '$."分類"', '') AS 分, coalesce(x.value ->> '$."原因"', '') AS 因,
  x.value ->> '$."判定(はいの数/人数)"' AS 票 FROM a, json_each(a.j, '$."仕分けの行"') x;
CREATE TABLE 役 AS SELECT k, id, CASE WHEN substr(因, 1, 3) = '役割 ' AND instr(substr(因, 4), ':') > 1 THEN substr(因, 4, instr(substr(因, 4), ':') - 1) END AS r FROM 仕;
CREATE TABLE 回 AS WITH RECURSIVE g(id, k, 役, 済) AS (
  SELECT v.id, v.k, v.r, char(1) || v.r || char(1) FROM 役 v WHERE v.k = (SELECT max(k) FROM 仕 WHERE 仕.id = v.id)
  UNION ALL SELECT g.id, v.k, v.r, g.済 || v.r || char(1) FROM g JOIN 役 v ON v.k = g.k - 1 AND v.id = g.id WHERE g.役 IS NOT NULL AND v.r IS NOT NULL AND instr(g.済, char(1) || v.r || char(1)) = 0
) SELECT g.id, g.k, 仕.分, 仕.因, 仕.票 FROM g JOIN 仕 ON 仕.k = g.k;
CREATE TABLE 案 AS SELECT x.key AS n, coalesce(x.value ->> '$.ID', '') AS id, coalesce(x.value ->> '$."元の文"', '') AS f, coalesce(x.value ->> '$."直す案"', '') AS t,
  coalesce(x.value ->> '$."承認"', '') AS ok, coalesce(x.value ->> '$."根拠"', '') AS why, x.value -> '$."承認"' AS 承 FROM a, json_each(a.j, '$."提案"') x;
CREATE TABLE 保留行 AS SELECT x.value ->> '$[0]' AS id, x.value ->> '$[1]' AS 理 FROM a, json_each(a.j, '$."保留にした行"') x;
CREATE TABLE 実行 AS SELECT x.value ->> '$."順"' AS 順, x.value ->> '$."パス"' AS p, y.key AS n, y.value ->> '$.file' AS file, y.value ->> '$.status' AS st, y.value ->> '$.role' AS role, y.value -> '$.browsers' AS br
  FROM a, json_each(a.j, '$."実行"') x, json_each(x.value, '$."結果"') y;
CREATE TABLE 単 AS SELECT x.key AS id, x.value ->> '$."パス"' AS p, x.value ->> '$."ない"' AS ない, x.value ->> '$."誤り"' AS 誤り, x.value -> '$."結果"' AS 結 FROM a, json_each(a.j, '$."単体"') x;
CREATE TABLE 外項 AS SELECT x.key AS id, x.value ->> '$."外した"' AS 外, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(x.value, '$."指摘"')) AS 指 FROM a, json_each(a.j, '$."外した項目"') x;
-- 実行しない行の理由(欄「保留にした行」が先、次に提案の根拠、次に仮の番号)
CREATE TABLE 飛 AS SELECT c.id, coalesce((SELECT 理 FROM 保留行 h WHERE h.id = c.id), (SELECT w.value FROM json_each('["テストケースの手順を、この e2e の道具ではそのまま行えない","テストケースが画面の URL を決めていない"]') w
    WHERE EXISTS (SELECT 1 FROM 案 WHERE 案.id = c.id AND substr(案.why, 1, length(w.value)) = w.value) ORDER BY w.key LIMIT 1),
  (SELECT CASE WHEN json_array_length(coalesce(f.o -> '$."前提条件"."実施する利用者"."仮の番号"', '[]')) > 0 OR json_array_length(coalesce(f.o -> '$."前提条件"."事前のデータ"."仮の番号"', '[]')) > 0
    THEN 'テストケースが利用者かデータを決めていない' END FROM 件 f WHERE f.id = c.id ORDER BY f.i LIMIT 1)) AS 理 FROM (SELECT DISTINCT id FROM 件) c;
-- 最初に落ちた実行(all-1、all-2、1 ファイルずつの順)。テストが 0 件の実行と、1 ファイルずつの実行の記録がないことは、違反
CREATE TABLE 走 AS SELECT c.i, c.id, v.順, v.p, v.file, v.st, v.role, v.n FROM 件 c, m JOIN 実行 v ON v.file = 'cases/' || m.s || '/' || m.s || '-' || c.id || '.e2e.ts'
  UNION ALL SELECT c.i, c.id, 3, 単.p, y.value ->> '$.file', y.value ->> '$.status', y.value ->> '$.role', y.key FROM 件 c, m JOIN 単 ON 単.id = c.id, json_each(coalesce(単.結, '[]')) y
    WHERE y.value ->> '$.file' = 'cases/' || m.s || '/' || m.s || '-' || c.id || '.e2e.ts';
CREATE INDEX 走索引 ON 走(i, 順);
CREATE TABLE 回次 AS SELECT c.i, c.id, v.順, CASE v.順 WHEN 3 THEN (SELECT p FROM 単 WHERE 単.id = c.id) ELSE (SELECT x.value ->> '$."パス"' FROM a, json_each(a.j, '$."実行"') x WHERE x.value ->> '$."順"' = v.順) END AS p,
  (SELECT count(*) FROM 走 s WHERE s.i = c.i AND s.順 = v.順) AS 件数, (SELECT count(*) FROM 走 s WHERE s.i = c.i AND s.順 = v.順 AND s.st IS NOT 'passed') AS 落
  FROM 件 c, (SELECT 1 AS 順 UNION ALL SELECT 2 UNION ALL SELECT 3) v WHERE (SELECT 理 FROM 飛 WHERE 飛.id = c.id) IS NULL;
CREATE TABLE 止 AS SELECT i, min(順) AS 順 FROM 回次 WHERE 件数 = 0 OR 落 > 0 GROUP BY i;
CREATE TABLE 当 AS SELECT c.i, CASE WHEN 単.ない THEN c.id || ': ' || 単.p || ' がない' WHEN r.件数 = 0 THEN c.id || ': ' || r.p || ' の中の cases/' || m.s || '/' || m.s || '-' || c.id || '.e2e.ts のテストが 0 件(1 件以上のはず)' END AS 誤,
  CASE WHEN NOT coalesce(単.ない, 0) AND r.落 > 0 THEN r.p END AS 落道,
  CASE WHEN NOT coalesce(単.ない, 0) AND r.落 > 0 AND r.件数 > 1 THEN (SELECT group_concat(s.role, '、' ORDER BY s.n) FROM 走 s WHERE s.i = c.i AND s.順 = r.順 AND s.st IS NOT 'passed') END AS 役
  FROM 件 c, m LEFT JOIN 単 ON 単.id = c.id LEFT JOIN 止 ON 止.i = c.i LEFT JOIN 回次 r ON r.i = c.i AND r.順 = 止.順 WHERE (SELECT 理 FROM 飛 WHERE 飛.id = c.id) IS NULL;
-- 行ごとの材料
CREATE TABLE 行 AS SELECT c.i, c.id, m.s,
  (SELECT 理 FROM 飛 WHERE 飛.id = c.id) AS 飛, EXISTS (SELECT 1 FROM 保留行 h WHERE h.id = c.id) AS 保,
  (SELECT count(*) FROM 回 g WHERE g.id = c.id) AS 組数,
  (SELECT count(*) FROM 回 g WHERE g.id = c.id AND g.分 <> 'アプリの不具合') AS 非app,
  (SELECT group_concat(分, '、' ORDER BY 初) FROM (SELECT g.分, min(g.k) AS 初 FROM 回 g WHERE g.id = c.id GROUP BY g.分)) AS 分一覧,
  (SELECT group_concat(分, '、' ORDER BY k) FROM 回 g WHERE g.id = c.id) AS 分全,
  (SELECT count(*) FROM 案 p WHERE p.id = c.id) AS 案数,
  (SELECT count(*) FROM 案 p WHERE p.id = c.id AND instr(p.t, '<決める値:') > 0) AS 未定,
  EXISTS (SELECT 1 FROM 回 g WHERE g.id = c.id AND g.分 = '保留(テストケースの修正の提案)') AS 問案,
  EXISTS (SELECT 1 FROM 回 g WHERE g.id = c.id AND g.分 = '保留(設計書への質問)') AS 問書,
  coalesce((SELECT 外 FROM 外項 o WHERE o.id = c.id), 0) AS 外, (SELECT 指 FROM 外項 o WHERE o.id = c.id) AS 指,
  (SELECT group_concat(票, '、' ORDER BY k) FROM 回 g WHERE g.id = c.id AND g.票 REGEXP '^\d+/\d+$'
    AND (2 * CAST(substr(g.票, 1, instr(g.票, '/') - 1) AS INTEGER) = CAST(substr(g.票, instr(g.票, '/') + 1) AS INTEGER) OR CAST(substr(g.票, instr(g.票, '/') + 1) AS INTEGER) < 2)) AS 割,
  (SELECT group_concat(substr(g.票, instr(g.票, '/') + 1), '、' ORDER BY k) FROM 回 g WHERE g.id = c.id AND g.票 REGEXP '^\d+/\d+$') AS 人,
  (SELECT group_concat(substr(g.票, 1, instr(g.票, '/') - 1), '、' ORDER BY k) FROM 回 g WHERE g.id = c.id AND g.票 REGEXP '^\d+/\d+$') AS 是,
  (SELECT 誤 FROM 当 WHERE 当.i = c.i) AS 誤, (SELECT 落道 FROM 当 WHERE 当.i = c.i) AS 落道, (SELECT 役 FROM 当 WHERE 当.i = c.i) AS 落役
  FROM 件 c, m;
CREATE TABLE 決 AS SELECT *, 問案 OR 案数 > 0 AS ask, 問書 OR 外 AS doubt, 組数 > 0 AND 非app = 0 AS app,
  CASE WHEN 飛 IS NOT NULL THEN '保留' WHEN 誤 IS NOT NULL THEN NULL WHEN 問案 OR 案数 > 0 OR 問書 OR 外 THEN '保留' WHEN 落道 IS NOT NULL AND 組数 > 0 AND 非app = 0 THEN '不合格' WHEN 落道 IS NOT NULL THEN NULL ELSE '合格' END AS 果 FROM 行;
-- 違反。組は (段, 行の順)
CREATE TABLE 違(段 INTEGER, i INTEGER, n INTEGER, 文 TEXT);
INSERT INTO 違 SELECT 0, 0, 0, 'work/results/all-2/report.json: run.startedAt が YYYY-MM-DD で始まらない' FROM m WHERE NOT coalesce(始 REGEXP '^\d{4}-\d{2}-\d{2}', 0);
INSERT INTO 違 SELECT 1, 0, n, id || ': ' || 突 || ' の欄「テストケースの修正の提案」に、承認が「する」の提案がある(designing-black-box-test-cases で元のテストケースの JSON を直し、setting-up-e2e-test-data から実行し直す)' FROM 案, m WHERE ok = 'する';
INSERT INTO 違 SELECT 1, 1, x.key, x.value FROM a, json_each(a.j, '$."保留の行の違反"') x;
INSERT INTO 違 SELECT 2, i, 0, 誤 FROM 決 WHERE 果 IS NULL AND 誤 IS NOT NULL;
INSERT INTO 違 SELECT 2, i, 0, id || ': ' || 落道 || ' で落ちたが、同じ回の仕分けの行の分類が「' || coalesce(nullif(分全, ''), 'なし') || '」で、アプリの不具合か保留に分かれていない' FROM 決 WHERE 果 IS NULL AND 誤 IS NULL;
-- 前の段に違反があるときは、後の段を見ない
CREATE TABLE 出違 AS SELECT * FROM 違 WHERE 段 = (SELECT min(段) FROM 違);
-- 実施した環境
CREATE TABLE ブ AS SELECT b.value AS 名, min(v.順 * 1000000 + v.n * 100 + b.key) AS 初 FROM 実行 v, m, json_each(v.br) b WHERE substr(v.file, 1, length('cases/' || m.s || '/')) = 'cases/' || m.s || '/' GROUP BY b.value;
CREATE TABLE 環 AS SELECT CASE (SELECT count(*) FROM ブ) WHEN 1 THEN (SELECT 名 FROM ブ) WHEN 0 THEN '不明(実行の記録にブラウザの値がない)' ELSE (SELECT group_concat(名, ' と ' ORDER BY 初) FROM ブ) || ' が混ざる' END
  || ' / ' || CASE WHEN 版 IS NULL OR 版 = '' THEN '不明(package.json に e2e の版がない)' ELSE 'e2e ' || 版 END AS v FROM m;
-- 保留の理由の部品
CREATE TABLE 理由部(i INTEGER, 順 INTEGER, t TEXT);
INSERT INTO 理由部 SELECT i, 1, 'テストケースの修正の提案がある(' || 案数 || ' 件。' || 突 || ' の欄「テストケースの修正の提案」)' FROM 決, m WHERE ask;
INSERT INTO 理由部 SELECT i, 4, '設計書への質問がある(' || coalesce(nullif(指, ''), 仕) || ')' FROM 決, m WHERE doubt;
INSERT INTO 理由部 SELECT i, 2, '直す案の値が決まっていない(' || 突 || ' の ' || id || ' の、直す案が <決める値: …> を持つ提案 ' || 未定 || ' 件)' FROM 決, m WHERE 飛 IS NULL AND 未定 > 0;
INSERT INTO 理由部 SELECT i, 3, '判定が割れたまま(はいの数/人数 ' || 割 || ')' FROM 決 WHERE 飛 IS NULL AND 割 IS NOT NULL;
CREATE VIEW 理由まとめ AS SELECT 決.i, (SELECT group_concat(t, '。' ORDER BY 順) FROM 理由部 r WHERE r.i = 決.i) AS t FROM 決;
-- 実際の結果
CREATE TABLE 実際(i INTEGER, 段 INTEGER, n INTEGER, t TEXT);
INSERT INTO 実際 SELECT i, 0, 0, '実行していない(' || 飛 || ')' FROM 決 WHERE 飛 IS NOT NULL;
INSERT INTO 実際 SELECT i, 0, 0, '落ちた役割: ' || 落役 FROM 決 WHERE 飛 IS NULL AND 落道 IS NOT NULL AND 落役 IS NOT NULL;
INSERT INTO 実際 SELECT 決.i, 1, g.k, coalesce(nullif(g.因, ''), 'なし') FROM 決 JOIN 回 g ON g.id = 決.id WHERE 飛 IS NULL AND 落道 IS NOT NULL;
INSERT INTO 実際 SELECT 決.i, 1, 期.n, '期待結果「' || CASE WHEN substr(期.t, -1) = '。' THEN substr(期.t, 1, length(期.t) - 1) ELSE 期.t END || '」のとおりになった' FROM 決 JOIN 期 ON 期.i = 決.i WHERE 飛 IS NULL AND 落道 IS NULL;
INSERT INTO 実際 SELECT i, 1, 0, '期待結果のとおりになった' FROM 決 WHERE 飛 IS NULL AND 落道 IS NULL AND NOT EXISTS (SELECT 1 FROM 期 WHERE 期.i = 決.i);
-- 判定
CREATE TABLE 判 AS SELECT i, CASE WHEN 保 AND 飛 IS NOT NULL THEN '保留にした行なので、実行した結果を読まずに保留にした' WHEN 飛 IS NOT NULL THEN '実行しない行なので、実行した結果を読まずに保留にした'
  WHEN 果 = '保留' THEN CASE WHEN 割 IS NOT NULL THEN '判定者の答えが同数に割れたまま(はいの数/人数 ' || 割 || ')' WHEN 人 IS NOT NULL THEN '判定者 ' || 人 || ' 人中 ' || 是 || ' 人が、アプリの不具合と判断' WHEN 組数 > 0 THEN '仕分けの分類: ' || 分一覧 ELSE '' END
  WHEN 果 = '不合格' THEN CASE WHEN 人 IS NOT NULL THEN '判定者 ' || 人 || ' 人中 ' || 是 || ' 人が、アプリの不具合と判断' ELSE '仕分けの分類が、すべてアプリの不具合' END
  ELSE '全行の実行 2 回と 1 ファイルずつの実行が、すべて合格' END AS t FROM 決;
-- 証跡
CREATE TABLE 証(i INTEGER, 段 INTEGER, n INTEGER, 名 TEXT, p TEXT);
INSERT INTO 証 SELECT i, 0, 0, '保留にした行(テストデータの計画)', 計 FROM 決, m WHERE 飛 IS NOT NULL AND 保;
INSERT INTO 証 SELECT i, 0, 0, 'テストケースの修正の提案', 突 FROM 決, m WHERE 飛 IS NOT NULL AND NOT 保;
INSERT INTO 証 SELECT i, 0, 0, CASE WHEN 落道 IS NULL THEN '2 回目の全行の実行の記録' ELSE '最初に落ちた実行の記録' END, coalesce(落道, 二) FROM 決, m WHERE 飛 IS NULL;
INSERT INTO 証 SELECT 決.i, 1, g.k * 1000 + e.key, '仕分けの根拠のファイル', e.value FROM 決 JOIN 回 g ON g.id = 決.id, a, json_each(a.j, '$."根拠のファイル"[' || g.k || ']') e WHERE 飛 IS NULL;
INSERT INTO 証 SELECT i, 2, 0, 'テストケースの修正の提案', 突 FROM 決, m WHERE 飛 IS NULL AND ask;
CREATE TABLE 欄 AS SELECT d.i, json_object('結果', d.果,
  '実際の結果', json((SELECT json_group_array(t) FROM (SELECT t FROM 実際 x WHERE x.i = d.i ORDER BY 段, n))),
  '判定', 判.t, '実施日', substr(m.始, 1, 10), '実施者', 'AI', '実施した環境', 環.v,
  '証跡', json((SELECT json_group_array(json_object('名前', 名, 'パス', p)) FROM (SELECT 名, p, min(段 * 10000000 + n) AS 初 FROM 証 x WHERE x.i = d.i GROUP BY 名, p ORDER BY 初))),
  '保留の理由', CASE WHEN d.飛 IS NOT NULL AND d.保 THEN d.飛 || coalesce('。' || r.t, '') WHEN d.飛 IS NOT NULL THEN coalesce(r.t, '実行していない(' || d.飛 || ')') WHEN d.果 = '保留' THEN coalesce(r.t, '') ELSE '' END,
  '修正の提案', json(CASE WHEN d.果 = '保留' THEN (SELECT json_group_array(json(o)) FROM (SELECT json_patch('{}', json_object('元の文', coalesce(nullif(刈る(p.f), ''), '(なし)'), '直す案', coalesce(nullif(刈る(p.t), ''), '(なし)'),
      '根拠', coalesce(nullif(刈る(p.why), ''), '(なし)'), '承認', json(p.承))) AS o FROM 案 p WHERE p.id = d.id ORDER BY p.n)) ELSE '[]' END)) AS o
  FROM 決 d JOIN 判 ON 判.i = d.i LEFT JOIN 理由まとめ r ON r.i = d.i, m, 環;
CREATE TABLE 結果 AS WITH RECURSIVE f(n, j) AS (
  SELECT 0, json_set(元, '$."テスト環境"', 環.v) FROM m, 環
  UNION ALL SELECT f.n + 1, json_set(f.j, '$."テストケース"[' || f.n || ']."結果"', json(欄.o)) FROM f JOIN 欄 ON 欄.i = f.n
) SELECT j FROM f ORDER BY n DESC LIMIT 1;
CREATE TABLE 中止 AS SELECT CASE
    WHEN NOT ok THEN '決まり/結果の書き出し.sql 結果:=<工程>'
    WHEN j ->> '$."中止"' IS NOT NULL THEN j ->> '$."中止"'
    -- 読み始める前の違反(日付、承認、保留の行)があるときは、1 ファイルずつの記録を読まない
    WHEN EXISTS (SELECT 1 FROM 違 WHERE 段 < 2) THEN NULL
    ELSE (SELECT x.value ->> '$."誤り"' FROM json_each(a.j, '$."単体"') x JOIN 件 c ON c.id = x.key WHERE (SELECT 理 FROM 飛 WHERE 飛.id = c.id) IS NULL AND x.value ->> '$."誤り"' IS NOT NULL ORDER BY c.i LIMIT 1) END AS m,
  CASE WHEN NOT ok THEN '呼び出しの誤り' END AS 呼誤 FROM a, 呼;
CREATE VIEW 次の文 AS SELECT '`' || coalesce(j ->> '$."記録の場所"', 'work/results/') || '` の report.json と、場所のファイル `' || coalesce(j ->> '$."場所のファイル"', 'cases/<工程>/テストケースの場所.json')
  || '` が指す元のテストケースの JSON と突き合わせと仕分けがあるかと、落ちたテストが仕分けでアプリの不具合か保留に分かれているかを確かめてから、もう一度依頼する。' AS t FROM a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読む物', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(' || m || ')。',
    t || CASE WHEN 呼誤 IS NOT NULL THEN '呼び方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/結果の書き出し.sql" 結果:=<工程>' ELSE '' END, 2 FROM 中止, 次の文 WHERE m IS NOT NULL;
CREATE VIEW 全違 AS SELECT (SELECT json_group_array(文) FROM (SELECT 文 FROM 出違 ORDER BY i, n)) AS 行, (SELECT group_concat(文, '、' ORDER BY i, n) FROM 出違) AS つなぎ, (SELECT count(*) FROM 出違) AS n;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN n = 0 THEN json_array(json_object('先', 先, 'json', json((SELECT j FROM 結果)), '形', '../references/テストケースの JSON の形.schema.json', 'ないときだけ', json('true'))) ELSE '[]' END FROM 全違, m
  UNION ALL SELECT '表示', CASE WHEN n = 0 THEN json_array(先, '問題なし') ELSE json_insert(行, '$[#]', '問題あり: ' || n || ' 件') END FROM 全違, m
  UNION ALL SELECT '終了', CASE WHEN n = 0 THEN '0' ELSE '1' END FROM 全違
  UNION ALL SELECT '後で中止', CASE WHEN n = 0 THEN 'null' ELSE json_object('理由', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(' || つなぎ || ')。', '次', (SELECT t FROM 次の文), '終了', 1) END FROM 全違
  UNION ALL SELECT '書けない', json_object('理由', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(書けない: {先}: {コード})。', '次', (SELECT t FROM 次の文), '終了', 2)
  UNION ALL SELECT '形の外れ', json_object('理由', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(結果入りの JSON: {最初}。{件数} 件)。', '次', (SELECT t FROM 次の文), '終了', 1);
