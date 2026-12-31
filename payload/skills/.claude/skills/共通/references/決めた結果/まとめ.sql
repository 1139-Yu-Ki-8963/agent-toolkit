-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ prep.sql
-- 決めた結果の prep の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
-- 案内: {"名": ["結果"], "形": "標準出力の JSON の「問題」の「場所」と「理由」が指す、準備のファイルを確かめて、リファレンス references/決めた結果の JSON の形.md の「準備のファイルの決定の JSON の形」の章の形に直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 中身 AS SELECT e.key AS k, e.value AS v FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."中身"') = 'object', 0) THEN json_extract(r.j, '$."中身"') ELSE '{}' END) e WHERE e.type = 'text';
INSERT INTO 候補 SELECT '中身', '中身が、パスごとの全文のオブジェクトでない', '中身を、決めたファイルの e2e/ からのパスごとに、書く全文を値にしたオブジェクトにする' FROM r WHERE ifnull(json_type(r.j, '$."中身"') <> 'object', 1);
CREATE TABLE 決めた AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."決めたファイル"') = 'array', 0) THEN json_extract(r.j, '$."決めたファイル"') ELSE '[]' END) e;
INSERT INTO 候補 SELECT '決めたファイル', '決めたファイルが空', '決めたファイルを、e2e/ からのパスの配列にする' FROM r WHERE NOT EXISTS (SELECT 1 FROM 決めた);
INSERT INTO 候補 SELECT '決めたファイル', '決めたファイル ' || v || ' の中身が、欄「中身」にも e2e/ にもない', v || ' の決めた全文を欄「中身」に入れる' FROM 決めた WHERE (SELECT CASE WHEN EXISTS (SELECT 1 FROM 中身 c WHERE c.k = 決めた.v) THEN (SELECT c.v FROM 中身 c WHERE c.k = 決めた.v) WHEN 在るか(つなぐ(repo.p, 'e2e/' || 決めた.v)) THEN 全文(つなぐ(repo.p, 'e2e/' || 決めた.v)) END FROM repo) IS NULL;
INSERT INTO 候補 SELECT 'addedInTest', 'addedInTest が真偽でない', 'addedInTest を、lib/users.mjs の ADDED_IN_TEST と同じ true か false にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."addedInTest"') IN ('true', 'false'), 0);
CREATE TABLE loc AS SELECT (r.j ->> '$."locale"."value"') AS value, 表示(r.j -> '$."locale"."file"') AS f, (r.j ->> '$."locale"."file"') AS file, (r.j ->> '$."locale"."line"') AS line, ifnull(json_type(r.j, '$."locale"."line"') IN ('integer', 'real') AND 整数か((r.j ->> '$."locale"."line"')), 0) AS lineok, (r.j ->> '$."locale"."quote"') AS quote, (ifnull(json_type(r.j, '$."locale"."file"') = 'text', 0) AND (r.j ->> '$."locale"."file"') <> '') AS ftext, (ifnull(json_type(r.j, '$."locale"."quote"') = 'text', 0) AND (r.j ->> '$."locale"."quote"') <> '') AS qtext, ifnull(json_type(r.j, '$."locale"."value"') NOT IN ('null', 'false') AND (r.j ->> '$."locale"."value"') <> '' AND (r.j ->> '$."locale"."value"') IS NOT 0, 0) AS has FROM r;
INSERT INTO 候補 SELECT 'locale', 'locale の値がない', 'locale の value に、e2e.config.ts の web の locale の値を書く' FROM loc WHERE NOT has;
CREATE TABLE loc読 AS SELECT *, (SELECT CASE WHEN EXISTS (SELECT 1 FROM 中身 c WHERE c.k = loc.f) THEN (SELECT c.v FROM 中身 c WHERE c.k = loc.f) WHEN 在るか(つなぐ(repo.p, 'e2e/' || loc.f)) THEN 全文(つなぐ(repo.p, 'e2e/' || loc.f)) END FROM repo) AS t FROM loc WHERE has;
CREATE TABLE loc行 AS SELECT *, CASE WHEN t IS NOT NULL AND lineok THEN (SELECT x.value FROM json_each(分ける(t, '\r?\n')) x WHERE x.key = line - 1) END AS 文, (ftext AND qtext AND lineok) AS 形 FROM loc読;
INSERT INTO 候補 SELECT 'locale の根拠', '根拠が { file, line, quote } の形でない', 'locale の file、line(整数)、quote を書く' FROM loc行 WHERE NOT 形;
INSERT INTO 候補 SELECT 'locale の根拠', file || ' の中身が、欄「中身」にも e2e/ にもない', 'file を、決めたファイルのパスにする' FROM loc行 WHERE 形 AND t IS NULL;
INSERT INTO 候補 SELECT 'locale の根拠', file || ' の ' || 字(line) || ' 行目が、引用「' || quote || '」を持たない', 'quote を、その行にある字にするか、line を、引用がある行にする' FROM loc行 WHERE 形 AND t IS NOT NULL AND (文 IS NULL OR EXISTS (SELECT 1 FROM json_each(分ける(quote, '<パスワードの字>')) p WHERE p.value <> '' AND instr(文, p.value) = 0));
INSERT INTO 候補 SELECT 'locale', 'locale の引用が、値を持たない', 'quote を、value を含む行の字にする' FROM loc WHERE has AND ifnull(quote, '') <> '' AND instr(quote, value) = 0;
CREATE TABLE u AS SELECT (SELECT CASE WHEN EXISTS (SELECT 1 FROM 中身 c WHERE c.k = 'lib/users.mjs') THEN (SELECT c.v FROM 中身 c WHERE c.k = 'lib/users.mjs') WHEN 在るか(つなぐ(repo.p, 'e2e/' || 'lib/users.mjs')) THEN 全文(つなぐ(repo.p, 'e2e/' || 'lib/users.mjs')) END FROM repo) AS t;
CREATE TABLE uu AS SELECT t, instr(t, 'const ADDED_IN_TEST = true;') AS a, instr(t, 'const ADDED_IN_TEST = false;') AS b FROM u WHERE t IS NOT NULL;
CREATE TABLE um AS SELECT CASE WHEN a = 0 AND b = 0 THEN NULL WHEN b = 0 OR (a > 0 AND a < b) THEN 'true' ELSE 'false' END AS m FROM uu;
INSERT INTO 候補 SELECT 'lib/users.mjs', 'lib/users.mjs に「const ADDED_IN_TEST = true か false;」の行がない', 'lib/users.mjs に、その行を書く' FROM um, r WHERE ifnull(json_type(r.j, '$."addedInTest"') IN ('true', 'false'), 0) AND m IS NULL;
INSERT INTO 候補 SELECT 'addedInTest', 'addedInTest が lib/users.mjs の ADDED_IN_TEST(' || m || ')と違う', 'addedInTest を ' || m || ' にするか、lib/users.mjs の ADDED_IN_TEST を直す' FROM um, r WHERE ifnull(json_type(r.j, '$."addedInTest"') IN ('true', 'false'), 0) AND m IS NOT NULL AND m <> json_type(r.j, '$."addedInTest"');
CREATE VIEW 知らせ(文) AS SELECT '理由: 準備のファイルの決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、準備のファイルを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
