-- テストのファイルを書く前に、上書きか消すか作り直すファイルとフォルダを、1 件 1 行で出す(step 3-6)。探す範囲は、cases/<工程>/ の直下と、work/results/ の下の 5 つのフォルダと、試しのファイルの置き場だけ
-- 入力は 工程:=、案ファイル:=<テストのファイルの案の JSON の道>。<e2e のフォルダ> をカレントのフォルダにして実行する
-- 読めないフォルダ: {"終了":2,"理由":"{道} を読めない({コード})。","次":"フォルダの権限を確かめてから、もう一度実行する。"}
-- 終了コード: 0 はどの件も 0 件。2 は呼び出しの誤りか読むファイルを読めない。4 は削除が 0 件で上書きか作り直しがある。5 は削除が 1 件以上
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s, (SELECT 値 FROM 値 WHERE 名前 = '案ファイル') AS f,
  (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS スキル;
CREATE TABLE 呼 AS SELECT coalesce(s <> '' AND f <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AS ok FROM 引;
CREATE TABLE 案 AS SELECT 全文(f) AS 字, 読み解く(全文(f)) AS r, f FROM 引, 呼 WHERE ok AND substr(s, 1, 1) <> '';
CREATE TABLE 案2 AS SELECT CASE WHEN r IS NULL THEN coalesce(読めない理由(f), JSONの誤り(f), 'ENOENT') END AS 誤り,
  CASE json_type(r, '$."工程"') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE coalesce(r ->> '$."工程"', 'なし') END AS 工,
  json_type(r, '$."工程"') IS 'text' AND (r ->> '$."工程"') IS (SELECT s FROM 引) AS 同,
  coalesce(json_type(r, '$."戻ったとき"') IN ('true', 'false') AND json_type(r, '$."実行しない行"') = 'array', 0) AS 形,
  r ->> '$."戻ったとき"' AS 戻, r -> '$."実行しない行"' AS 実 FROM 案;
CREATE TABLE 進 AS SELECT *, 'cases/' || s || '/' AS 場 FROM 案2, 引 WHERE 誤り IS NULL AND 同 AND 形;
-- 戻っていないときは、場所のファイルが指す元のテストケースの JSON の ID を読む。形は shared/テストケース.sql に確かめさせる。先頭の BOM は除いて読む
CREATE TABLE 置1 AS SELECT *, 場 || 'テストケースの場所.json' AS 置 FROM 進 WHERE NOT 戻;
CREATE TABLE 置2 AS SELECT *, 全文(置) AS 置字, 読み解く(ltrim(全文(置), char(65279))) AS 置j FROM 置1;
CREATE TABLE 指 AS SELECT *, CASE WHEN json_type(置j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(置j ->> '$."テストケースの JSON"'), '') END AS 元道 FROM 置2;
CREATE TABLE 元 AS SELECT *, 全文(元道) AS 元字, 読み解く(ltrim(全文(元道), char(65279))) AS 元j FROM 指;
CREATE TABLE 形外 AS SELECT (SELECT x.value FROM json_each(決まりの結果(スキル || '/scripts/shared/テストケース.sql', json_object('元', json_object('中身', json(元j)), '元のパス', json_object('値', 元道), 'スキルのフォルダ', json_object('値', スキル)), '.') -> '$."出す物"."行"') x ORDER BY x.key LIMIT 1) AS 初 FROM 元 WHERE 元j IS NOT NULL;
CREATE TABLE 番誤 AS SELECT CASE
  WHEN 置j IS NULL THEN 置 || ' を JSON として読めない(' || coalesce(読めない理由(置), JSONの誤り(置), 'ENOENT') || ')'
  WHEN 元道 IS NULL THEN 置 || ' に、欄「テストケースの JSON」の値がない'
  WHEN 元j IS NULL THEN 元道 || ' がスキーマの形を満たさない(' || 元道 || ' を JSON として読めない(' || coalesce(読めない理由(元道), JSONの誤り(元道), 'ENOENT') || '))'
  WHEN (SELECT 初 FROM 形外) IS NOT NULL THEN 元道 || ' がスキーマの形を満たさない(' || (SELECT 初 FROM 形外) || ')' END AS 文 FROM 元;
CREATE TABLE 可 AS SELECT * FROM 元 WHERE (SELECT 文 FROM 番誤) IS NULL;
-- cases/<工程>/ の直下のテストのファイルを名前の順に並べ、一覧の順を毎回同じにする
CREATE TABLE テ AS SELECT 場 || x.value AS パス, substr(x.value, length(s) + 2, length(x.value) - length(s) - 8) AS ID, x.value AS 名 FROM 可, json_each(一覧(場, 0)) x
  WHERE substr(x.value, 1, length(s) + 1) = s || '-' AND substr(x.value, -7) = '.e2e.ts' AND length(x.value) > length(s) + 8 AND ファイルか(場 || x.value);
CREATE TABLE 試1 AS SELECT x.value AS 名, 'work/.e2e/try-files/' || x.value AS パス, s FROM 可, json_each(一覧('work/.e2e/try-files', 0)) x WHERE substr(x.value, 1, 3) = '試し-';
CREATE TABLE 試2 AS SELECT *, substr(名, -7) = '.e2e.ts' AND ファイルか(パス) AS 形, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', 名) ->> '$[0]' AS 残 FROM 試1;
CREATE TABLE 試3 AS SELECT 名, パス, 形, CASE WHEN NOT 形 OR 残 IS NULL THEN NULL WHEN regexp('^(単体|結合|総合)-.+$', 残) THEN substr(残, 1, 2) WHEN regexp('[\s''"`()]', 残) THEN NULL
  ELSE (SELECT CASE WHEN count(DISTINCT m.value) = 1 THEN min(m.value) END FROM json_each(全部の語('[''"`]試し (単体|結合|総合)-' || 逃がす(残) || '(?![^\s''"`()])', coalesce(全文(パス), ''))) m) END AS 主 FROM 試2;
CREATE TABLE a AS SELECT s, f, 余, (SELECT json_object('案の誤り', 誤り, '案の工程', 工, '工程が同じ', json(iif(同, 'true', 'false')), '欄の形', json(iif(形, 'true', 'false')),
    '戻', 戻, '実行しない', json(coalesce((SELECT 実 FROM 進), '[]')), '場', (SELECT 場 FROM 進), '仕分け', (SELECT 場 || '仕分け.json' FROM 進), '結果', 'work/results/',
    '場所のファイル', (SELECT 置 FROM 元), 'IDの誤り', (SELECT 文 FROM 番誤),
    'ID', json((SELECT json_group_array(t.value ->> '$.ID') FROM 可, json_each(可.元j, '$."テストケース"') t)),
    'テスト', json((SELECT json_group_array(json_object('パス', パス, 'ID', ID) ORDER BY 名) FROM テ)),
    '試し', json((SELECT json_group_array(json_object('パス', パス, '形', json(iif(形, 'true', 'false')), '持ち主の工程', 主) ORDER BY 名) FROM 試3)),
    '工程が決まらない案内', '試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)') FROM 案2) AS j FROM 引;
CREATE TABLE b AS SELECT j ->> '$."案の誤り"' AS 読, j ->> '$."案の工程"' AS 案工, iif(j ->> '$."案の誤り"' IS NULL, j ->> '$."工程が同じ"', NULL) AS 同, iif(j ->> '$."案の誤り"' IS NULL AND j ->> '$."工程が同じ"', j ->> '$."欄の形"', NULL) AS 形, j ->> '$."戻"' AS 戻,
  j ->> '$."場"' AS 場, j ->> '$."仕分け"' AS 仕, j ->> '$."結果"' AS 果, j ->> '$."場所のファイル"' AS 置, j ->> '$."IDの誤り"' AS 番, j ->> '$."フォルダの誤り"' AS フ FROM a;
CREATE TABLE 文(t TEXT);
INSERT INTO 文 VALUES ('step 3-1 で、テストのファイルの案を書き直し、決まり/テストのファイルの案.sql で確かめてから、もう一度実行する。');
CREATE TABLE 誤(順 INTEGER, 理 TEXT, 次 TEXT);
INSERT INTO 誤 SELECT 1, '上書きか消すファイルを探すスクリプトの呼び出しが誤っている(引数が <工程> と "<案の JSON>" の 2 つでない)。',
  'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/上書きと削除の一覧.sql" 工程:=<工程> 案ファイル:="<案の JSON>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。' FROM 呼 WHERE NOT ok;
INSERT INTO 誤 SELECT 2, f || ' を JSON として読めない(' || 読 || ')。', t FROM a, b, 文 WHERE 読 IS NOT NULL;
INSERT INTO 誤 SELECT 3, f || ' の欄「工程」(' || 案工 || ')が、引数の工程 ' || s || ' と違う。', '引数の工程を、確定した依頼の工程にするか、' || t FROM a, b, 文 WHERE 同 = 0;
INSERT INTO 誤 SELECT 4, f || ' の欄「戻ったとき」が true か false でないか、欄「実行しない行」が配列でない。', t FROM a, b, 文 WHERE 形 = 0;
INSERT INTO 誤 SELECT 5, 置 || ' か、それが指す元のテストケースの JSON を読めない(' || 番 || ')。', '<e2e のフォルダ> をカレントのフォルダにしているかと、工程を確かめてから、もう一度実行する。' FROM b WHERE 番 IS NOT NULL;
INSERT INTO 誤 SELECT 6, 場 || ' を読めない(' || フ || ')。', 'フォルダの権限を確かめてから、もう一度実行する。' FROM b WHERE フ IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '上書き', 理, 次, 2 FROM 誤 ORDER BY 順;
CREATE VIEW 実行しない(n, id) AS SELECT x.key, x.value FROM a, json_each(a.j, '$."実行しない"') x WHERE x.type = 'text';
CREATE VIEW 番号(id) AS SELECT x.value FROM a, json_each(a.j, '$."ID"') x;
CREATE VIEW 試し(n, p, 型, 主) AS SELECT x.key, x.value ->> '$."パス"', x.value ->> '$."形"', x.value ->> '$."持ち主の工程"' FROM a, json_each(a.j, '$."試し"') x;
CREATE TABLE 件(順 INTEGER, 内 INTEGER, 類 TEXT, p TEXT);
-- 戻ったときは、この実行で書いたテストのファイルのうち、実行しない行にした行のファイルだけを消す。ID が区切りの字を持つと cases/<工程>/ の外を指すので、その ID は探さない
INSERT INTO 件 SELECT 1, n, '削除', 場 || s || '-' || id || '.e2e.ts' FROM 実行しない, a, b
  WHERE 戻 = 1 AND id <> '' AND instr(id, '/') = 0 AND instr(id, char(92)) = 0 AND 在るか(場 || s || '-' || id || '.e2e.ts');
INSERT INTO 件 SELECT 1, x.key, CASE WHEN x.value ->> '$."ID"' IN (SELECT id FROM 番号) AND x.value ->> '$."ID"' NOT IN (SELECT id FROM 実行しない) THEN '上書き' ELSE '削除' END, x.value ->> '$."パス"'
  FROM a, b, json_each(a.j, '$."テスト"') x WHERE 戻 = 0;
-- この工程の試しのファイルだけを 1 件ずつ消す
INSERT INTO 件 SELECT 2, n, '削除', p FROM 試し, a, b WHERE 戻 = 0 AND 型 = 1 AND 主 = s;
INSERT INTO 件 SELECT 3, 0, '作り直し', 仕 FROM b WHERE 戻 = 0 AND 在るか(仕);
-- 上書きする実行の結果のフォルダは、全行の実行、1 ファイルずつの実行、続けての実行、retries の実行の output だけで、準備の検査の output(setup、prep)は残す
INSERT INTO 件 SELECT 4, d.column1, '上書き', 果 || d.column2 || '/' FROM b, (VALUES (1, 'all-1'), (2, 'all-2'), (3, 'single'), (4, 'repeat'), (5, 'retry')) d WHERE 戻 = 0 AND 在るか(果 || d.column2);
CREATE VIEW 案内(n, t) AS
  SELECT n, '案内: ' || p || ': 試しのファイルの形(試し-<工程>-<ID>.e2e.ts のファイル)でないので、消さない。要らなければ e2e のフォルダの外に移す' FROM 試し WHERE 型 = 0
  UNION ALL SELECT n, '案内: ' || p || ': ' || (SELECT j ->> '$."工程が決まらない案内"' FROM a) FROM 試し WHERE 型 = 1 AND 主 IS NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM (SELECT 1 AS g, 順, 内, 類 || ': ' || p AS t FROM 件 UNION ALL SELECT 2, 0, n, t FROM 案内) ORDER BY g, 順, 内))
  UNION ALL SELECT '終了', CASE WHEN EXISTS (SELECT 1 FROM 件 WHERE 類 = '削除') THEN '5' WHEN EXISTS (SELECT 1 FROM 件) THEN '4' ELSE '0' END;
