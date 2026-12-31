-- テスト準備の一式のファイルがあるか(step 2-4)の合否。入力は e2e:=(e2e のフォルダ)、工程:=、テストケース:=(JSON のパス)。中身は読まない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('e2e'), ('工程'), ('テストケース');
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s, (SELECT 値 FROM 値 WHERE 名前 = 'テストケース') AS md;
CREATE TABLE 呼び出し AS SELECT (e <> '' AND md <> '' AND s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.') AS ok FROM a;
CREATE TABLE 表(n INTEGER, p TEXT, 名 TEXT);
INSERT INTO 表 VALUES (1, 'info/準備情報.json', NULL), (2, 'cases/<工程>/テストケースの場所.json', NULL), (3, 'cases/<工程>/テストデータの計画.json', NULL),
  (4, 'cases/<工程>/突き合わせ.json', NULL), (5, 'package.json', NULL), (6, '.npmrc', NULL), (7, 'package-lock.json', NULL), (8, 'e2e.config.ts', NULL),
  (9, 'lib/services', 'lib/services/ の下の .ts'), (10, 'lib/data.ts', NULL), (11, 'lib/fixtures.ts', NULL), (12, 'lib/auth.setup.e2e.ts', NULL), (13, 'lib/users.mjs', NULL);
-- node_modules がリンクのときは、版の固定がリンク先にあるので、package-lock.json を見ない
CREATE TABLE 見る AS SELECT 表.n, coalesce(表.名, replace(表.p, '<工程>', a.s)) AS 名, a.e || '/' || replace(表.p, '<工程>', a.s) AS 道 FROM 表, a, 呼び出し
  WHERE 呼び出し.ok AND a.s <> '読めない' AND NOT (表.n = 7 AND リンクか(a.e || '/node_modules'));
CREATE TABLE 結果 AS SELECT n, 名, CASE WHEN n = 9
    THEN EXISTS (SELECT 1 FROM json_each(一覧(道, 1)) x WHERE substr(x.value, -3) = '.ts' AND ファイルか(道 || '/' || x.value))
    ELSE ファイルか(道) END AS ある FROM 見る;
CREATE VIEW 知らせ(文) AS SELECT 'あったファイル: ' || CAST(sum(ある) AS INTEGER) || ' 件(見たファイル ' || count(*) || ' 件)' FROM 結果 HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'テスト準備の一式のファイルの確かめの呼び出しが誤っている(e2e:= と 工程:= と テストケース:= の値が空か、工程が区切りの字を持つか . で始まる)', '3 つの値を直して、もう一度実行する', 2 FROM 呼び出し WHERE NOT ok
  UNION ALL SELECT '工程', md || ' を読めないか、欄「工程」が決まった値(単体、結合、総合)でない', 'designing-black-box-test-cases でテストケースの JSON を作って承認し、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する', 1 FROM a, 呼び出し WHERE ok AND s = '読めない'
  UNION ALL SELECT 'ファイル', 'テスト準備の一式に、足りないファイル ' || (SELECT group_concat(名, '、') FROM (SELECT 名 FROM 結果 WHERE NOT ある ORDER BY n)) || ' がある',
    'setting-up-e2e-test-data でテスト準備をしてから(足りないファイルが `cases/' || s || '/` の外にあるときは、先に setting-up-e2e-test-harness で E2E テストを実行する仕組みを作ってから)、もう一度依頼する', 1 FROM a WHERE EXISTS (SELECT 1 FROM 結果 WHERE NOT ある);
