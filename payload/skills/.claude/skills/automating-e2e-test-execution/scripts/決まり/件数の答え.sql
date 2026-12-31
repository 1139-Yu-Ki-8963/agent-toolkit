-- 件数を数えるサービスが DB から数えるかの答え(step 2-13)の合否。形、サービスのファイル、根拠の行の引用を確かめ、答えが「はい」で形が合うときだけ合格にする
-- 入力は 答え(件数の答えの JSON)と e2e:=(e2e のフォルダ)。終了は、e2e のフォルダがないときが 2、ほかの不合格が 1
-- 案内: {"名": ["答え"], "読めない": "件数の答えの JSON を、リファレンス references/件数を数えるサービスの問い.md の「件数の答えの JSON の形」の章の形で書き直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('答え'), ('e2e');
CREATE TABLE d AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '答え';
CREATE TABLE e AS SELECT 値 AS p, フォルダか(値) AS y FROM 値 WHERE 名前 = 'e2e';
CREATE TABLE 形(場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 形 SELECT '件数の答え', 'JSON がオブジェクトでない', '工程、答え、サービスのファイル、根拠の 4 つの欄を持つオブジェクトにする' FROM d, e WHERE e.y AND t <> 'object';
CREATE TABLE o AS SELECT j, j ->> '$."工程"' AS 工程, j ->> '$."答え"' AS 答, j ->> '$."サービスのファイル"' AS f,
    json_type(j, '$."工程"') AS 工程型, json_type(j, '$."答え"') AS 答型, json_type(j, '$."サービスのファイル"') AS f型, json_type(j, '$."根拠"') AS 根型
  FROM d, e WHERE e.y AND t = 'object';
INSERT INTO 形 SELECT '工程', '欄「工程」がないか、空', '欄「工程」に、確定した依頼の工程を書く' FROM o WHERE 工程型 IS NOT 'text' OR 空か(工程);
INSERT INTO 形 SELECT '答え', '答え「' || coalesce(答, 'undefined') || '」が はい、いいえ、決まらない のどれでもない', '答えを、はい、いいえ、決まらない のどれかにする'
  FROM o WHERE 答型 IS NOT 'text' OR 答 NOT IN ('はい', 'いいえ', '決まらない');
CREATE TABLE ファイル外(y INTEGER);
INSERT INTO ファイル外 SELECT CASE WHEN f型 IS NOT 'text' OR 空か(f) THEN 1 WHEN substr(f, 1, 13) <> 'lib/services/' THEN 1
    WHEN instr('/' || f || '/', '//') OR instr('/' || f || '/', '/./') OR instr('/' || f || '/', '/../') THEN 1 ELSE 0 END FROM o;
INSERT INTO 形 SELECT 'サービスのファイル', 'サービスのファイル「' || coalesce(f, 'undefined') || '」が、e2e のフォルダからの lib/services/ の下のパスでない',
    'サービスのファイルを、lib/services/ の下の、件数を数えるサービスのファイルの e2e のフォルダからのパスにする' FROM o, ファイル外 WHERE ファイル外.y;
INSERT INTO 形 SELECT 'サービスのファイル', 'サービスのファイル ' || f || ' が、e2e のフォルダにない', 'サービスのファイルを、あるファイルのパスにする'
  FROM o, e, ファイル外 WHERE NOT ファイル外.y AND NOT ファイルか(e.p || '/' || f);
INSERT INTO 形 SELECT '根拠', '根拠が 1 件もない', '確かめた場所を { file, line, quote } の配列で 1 件以上書く'
  FROM o WHERE 根型 IS NOT 'array' OR json_array_length(j, '$."根拠"') = 0;
CREATE TABLE 根 AS SELECT x.key AS k, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v
  FROM o, json_each(CASE WHEN 根型 = 'array' THEN j -> '$."根拠"' ELSE '[]' END) x;
CREATE TABLE 引 AS SELECT k, '根拠[' || k || ']' AS 場, v ->> '$.file' AS file, v ->> '$.line' AS line, v ->> '$.quote' AS quote,
    (json_type(v, '$.file') IS 'text' AND NOT 空か(v ->> '$.file') AND coalesce(json_type(v, '$.line'), '') IN ('integer', 'real')
     AND v ->> '$.line' >= 1 AND v ->> '$.line' = CAST(v ->> '$.line' AS INTEGER) AND json_type(v, '$.quote') IS 'text' AND NOT 空か(v ->> '$.quote')) AS ok
  FROM 根;
INSERT INTO 形 SELECT 場, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(1 以上の整数)と、その行にある字 quote の 3 つにする' FROM 引 WHERE NOT ok;
-- file は、e2e のフォルダからのパス、アプリのリポジトリからのパスの順に探す
CREATE TABLE 先 AS SELECT k, 場, file, CAST(line AS INTEGER) AS line, quote,
    CASE WHEN ファイルか(つなぐ(e.p, file)) THEN つなぐ(e.p, file) WHEN ファイルか(つなぐ(親(解く(e.p)), file)) THEN つなぐ(親(解く(e.p)), file) END AS 実
  FROM 引, e WHERE ok;
INSERT INTO 形 SELECT 場, '根拠のファイル ' || file || ' がない', 'file を、e2e のフォルダかアプリのリポジトリからのパスで、あるファイルにする' FROM 先 WHERE 実 IS NULL;
INSERT INTO 形 SELECT 場, file || ' に ' || line || ' 行目がない', 'line を、' || file || ' の行の数以下にする' FROM 先 WHERE 実 IS NOT NULL AND 行の文(実, line) IS NULL;
-- 伏せた字「<パスワードの字>」で分けた部分が、行の中に引用の順にあるかを、1 部分ずつ進めて確かめる
CREATE TABLE 部 AS SELECT k, row_number() OVER (PARTITION BY k ORDER BY x.key) AS n, x.value AS p FROM 先, json_each(分ける(quote, '<パスワードの字>')) x WHERE x.value <> '';
CREATE TABLE 進 AS WITH RECURSIVE r(k, n, 残り) AS (
    SELECT k, 0, 行の文(実, line) FROM 先 WHERE 実 IS NOT NULL AND 行の文(実, line) IS NOT NULL
    UNION ALL SELECT r.k, r.n + 1, substr(r.残り, instr(r.残り, 部.p) + length(部.p)) FROM r JOIN 部 ON 部.k = r.k AND 部.n = r.n + 1 WHERE instr(r.残り, 部.p) > 0)
  SELECT k, max(n) AS n FROM r GROUP BY k;
INSERT INTO 形 SELECT 場, file || ' の ' || line || ' 行目が、引用「' || quote || '」を持たない', 'quote を、' || file || ' の ' || line || ' 行目にある 2 字以上の字にするか、line を、引用がある行にする'
  FROM 先 JOIN 進 USING (k) WHERE 進.n < (SELECT count(*) FROM 部 WHERE 部.k = 先.k) -- 2 字の数え方は、U+FFFF より大きい字を 2 と数える
    OR (SELECT length(coalesce(group_concat(p, ''), '')) < 2 AND coalesce(unicode(group_concat(p, '')), 0) <= 65535 FROM 部 WHERE 部.k = 先.k);
CREATE VIEW 根拠の場所 AS SELECT group_concat(file || ':' || line, '、') AS s FROM (SELECT file, line FROM 先 ORDER BY k);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'e2e', '件数の答えを確かめる引数の e2e のフォルダ ' || p || ' がない', 'e2e のフォルダのパスを、作業フォルダからのパスか絶対パスにして、もう一度実行する', 2 FROM e WHERE NOT y
  UNION ALL SELECT 場所, '件数の答えが確かめに合わない: ' || 理由, 直し方 || '。`lib/services/` のサービスのファイルを読み直し、件数の答えの JSON を直してから、もう一度実行する', 1 FROM 形
  UNION ALL SELECT '答え', f || ' が、DB から数えずに件数のファイルを書いている(' || s || ')', 'setting-up-e2e-test-harness で件数を数えるサービスを直してから、もう一度依頼する', 1
    FROM o, 根拠の場所 WHERE 答 = 'いいえ' AND NOT EXISTS (SELECT 1 FROM 形)
  UNION ALL SELECT '答え', '`lib/services/` のサービスのファイルから、件数を数えるサービスが DB から数えるかが決まらない(' || s || ')', 'setting-up-e2e-test-harness で件数を数えるサービスを確かめてから、もう一度依頼する', 1
    FROM o, 根拠の場所 WHERE 答 = '決まらない' AND NOT EXISTS (SELECT 1 FROM 形);
CREATE VIEW 知らせ(文) AS SELECT '合格: 件数を数えるサービス ' || f || ' が DB から数える(' || (SELECT パス FROM ファイル WHERE 名前 = '答え') || ')' FROM o WHERE NOT EXISTS (SELECT 1 FROM 問題);
