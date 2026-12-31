-- 場所のファイルが依頼のテストケースの JSON を指し、その JSON が決まった形を持つか(step 2-5)の合否
-- 入力は e2e:=、工程:=、テストケース:=(JSON のパス)
-- 先に: テストケースを読む.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '場所のファイルを確かめる呼び出しが誤っている(e2e:= と 工程:= と テストケース:= の 3 つがそろっていない)', 'e2e:="<e2e のフォルダ>" 工程:=<工程> テストケース:="<テストケースの JSON のパス>" の形で、もう一度実行する' FROM (VALUES ('e2e'), ('工程'), ('テストケース'));
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s, (SELECT 値 FROM 値 WHERE 名前 = 'テストケース') AS md;
-- 依頼の JSON の実体と、場所のファイルが指す置き先の実体を比べ、同じときだけ中身を確かめる
CREATE TABLE 道1 AS SELECT md, s, 道(e, 'cases/' || s || '/テストケースの場所.json') AS 置, 実体(md) AS 実, スキルのフォルダ() AS スキル FROM a WHERE e <> '' AND s <> '' AND md <> '';
CREATE TABLE 道2 AS SELECT *, 全文(置) AS 置字, 読み解く(ltrim(全文(置), char(65279))) AS 置j FROM 道1;
CREATE TABLE 道3 AS SELECT *, CASE WHEN json_type(置j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(置j ->> '$."テストケースの JSON"'), '') END AS 置先,
  CASE WHEN 置j IS NULL THEN 置 || ' を JSON として読めない(' || coalesce(読めない理由(置), JSONの誤り(置), 'ENOENT') || ')' END AS 理1 FROM 道2;
CREATE TABLE 道4 AS SELECT *, coalesce(理1, CASE WHEN 置先 IS NULL THEN 置 || ' に、欄「テストケースの JSON」の値がない' END, '') AS 理, coalesce(coalesce(実体(置先), 置先) = 実, 0) AS 同 FROM 道3;
INSERT INTO 元を読む SELECT NULL, 実, スキル FROM 道4 WHERE 実 IS NOT NULL AND 同;
-- テストベースの引用を探す基準は、JSON のフォルダから上へたどって、欄「テストベース」のファイルがすべてある最初のフォルダとし、なければ今のフォルダとする
CREATE TABLE 読めた AS SELECT 道, j, スキル, 親(解く(道)) AS 親道 FROM 元, 道4 WHERE json_array_length(外れ) = 0;
CREATE TABLE 底 AS SELECT b.value AS b FROM 読めた, json_each(CASE WHEN json_type(j, '$."テストベース"') = 'array' THEN j -> '$."テストベース"' ELSE '[]' END) b WHERE b.type = 'text';
CREATE TABLE 上(n INTEGER, d TEXT);
INSERT INTO 上 WITH RECURSIVE u(n, d) AS (SELECT 0, 親道 FROM 読めた UNION ALL SELECT n + 1, 親(d) FROM u WHERE 親(d) <> d) SELECT n, d FROM u;
CREATE TABLE 基 AS SELECT coalesce((SELECT d FROM 上 WHERE EXISTS (SELECT 1 FROM 底) AND NOT EXISTS (SELECT 1 FROM 底 WHERE NOT 在るか(つなぐ(上.d, 底.b))) ORDER BY n LIMIT 1), 解く('.')) AS d;
CREATE TABLE 引用外 AS SELECT p.key AS n, (p.value ->> '$."場所"') || ': ' || (p.value ->> '$."理由"') || '。直し方: ' || (p.value ->> '$."直し方"') AS 文 FROM 読めた, 基,
  json_each(決まりの結果(スキル || '/scripts/shared/つながり.sql', json_object('一覧', json_object('中身', json(読み解く(全文(スキル || '/references/テストケースの JSON の形.つながり.json')))), '中身', json_object('中身', json(j))), 基.d) -> '$."問題"') p;
CREATE TABLE 全外(n INTEGER, 文 TEXT);
INSERT INTO 全外 SELECT x.key, x.value FROM 元, json_each(元.外れ) x;
INSERT INTO 全外 SELECT n, 文 FROM 引用外;
INSERT INTO 全外 SELECT 0, '工程: 欄「工程」が ' || coalesce(j ->> '$."工程"', 'undefined') || ' で、引数の工程 ' || s || ' と違う' FROM 道4, (SELECT j FROM 読めた) WHERE NOT EXISTS (SELECT 1 FROM 全外) AND j ->> '$."工程"' IS NOT s;
CREATE TABLE f AS SELECT coalesce((SELECT CASE WHEN 実 IS NULL THEN json_object('実体の誤り', CASE WHEN 在るか(md) THEN 'EACCES' ELSE 'ENOENT' END)
  ELSE json_object('実体', 実, '同じ', json(iif(同, 'true', 'false')), '置き先', 置先, '読めない理由', 理, '場所のファイル', 置, '外れ', json((SELECT json_group_array(文 ORDER BY n) FROM 全外))) END FROM 道4), '{}') AS j;
CREATE TABLE 呼び出し AS SELECT (e <> '' AND md <> '' AND s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.') AS ok FROM a;
CREATE VIEW 知らせ(文) AS SELECT 'テストケースの JSON: ' || (j ->> '$.実体') FROM f, 呼び出し WHERE ok AND json_type(j, '$.実体') = 'text';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '場所のファイルを確かめる呼び出しが誤っている(e2e:= と 工程:= と テストケース:= の値が空か、工程が区切りの字を持つか . で始まる)', '3 つの値を直して、もう一度実行する', 2 FROM 呼び出し WHERE NOT ok
  UNION ALL SELECT '引数', md || ' の絶対パスを得られない(' || (j ->> '$.実体の誤り') || ')', 'テストケースの JSON のパスを確かめてから、もう一度依頼する', 2 FROM a, f, 呼び出し WHERE ok AND json_type(j, '$.実体の誤り') = 'text'
  UNION ALL SELECT '場所のファイル', (j ->> '$.場所のファイル') || ' がないか読めないか(' || coalesce(nullif(j ->> '$.読めない理由', ''), 'なし') || ')、setting-up-e2e-test-data が準備した JSON(' || coalesce(j ->> '$.置き先', 'なし') || ')が、依頼のテストケースの JSON(' || (j ->> '$.実体') || ')と違う',
    'setting-up-e2e-test-data で、このテストケースの JSON のテスト準備をしてから、もう一度依頼する', 1 FROM f, 呼び出し WHERE ok AND json_type(j, '$.同じ') = 'false'
  UNION ALL SELECT 'テストケース', md || ' を読めないか、スキーマの形を満たさない(' || (SELECT group_concat(value, '、') FROM (SELECT x.value FROM f, json_each(f.j, '$.外れ') x WHERE x.key < 10))
      || CASE WHEN json_array_length(j, '$.外れ') > 10 THEN '、ほか ' || (json_array_length(j, '$.外れ') - 10) || ' 件' ELSE '' END || ')',
    'designing-black-box-test-cases でテストケースの JSON を作り直し(../共通/scripts/shared/テストケース.sql で確かめる)、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する', 1 FROM a, f, 呼び出し WHERE ok AND json_array_length(j, '$.外れ') > 0;
