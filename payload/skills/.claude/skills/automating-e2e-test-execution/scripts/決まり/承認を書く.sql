-- 使う人が答えた承認を、突き合わせ.json の「未承認」の提案の欄「承認」にだけ書く(step 2-8)
-- 入力は 工程:=、突き合わせ=<cases/<工程>/突き合わせ.json>、答え=<{"<ID>": "<する か しない>"} の JSON のパス> か 全部:=<する か しない>。ID はどの字も持てる
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余,
  (SELECT 値 FROM 値 WHERE 名前 = '答えのパス') AS 答, (SELECT 中身 FROM ファイル WHERE 名前 = '答え') AS 答中, (SELECT 値 FROM 値 WHERE 名前 = '全部') AS 全, (SELECT 中身 FROM ファイル WHERE 名前 = '突き合わせ') AS j, (SELECT 値 FROM 値 WHERE 名前 = '突き合わせの誤り') AS 読;
CREATE TABLE 呼 AS SELECT coalesce(s <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AND ((答 IS NULL) <> (全 IS NULL)) AS ok, 'cases/' || s || '/突き合わせ.json' AS f FROM a;
CREATE TABLE 対 AS SELECT x.rowid AS i, x.key AS id, CASE WHEN x.value IN ('する', 'しない') THEN x.value END AS v, x.value AS 生
  FROM a, json_each(CASE WHEN json_type(a.答中) = 'object' THEN a.答中 ELSE '{}' END) x;
CREATE TABLE p AS SELECT x.key AS i, CASE WHEN x.type = 'object' THEN coalesce(x.value ->> '$.ID', 'undefined') END AS id, CASE WHEN x.type = 'object' THEN x.value ->> '$."承認"' END AS 承
  FROM a, json_each(CASE WHEN json_type(a.j, '$."テストケースの修正の提案"') = 'array' THEN a.j -> '$."テストケースの修正の提案"' ELSE '[]' END) x;
CREATE TABLE 誤(順 INTEGER, 理 TEXT, 次 TEXT);
CREATE TABLE 使(t TEXT);
INSERT INTO 使 VALUES ('工程:=<工程> 突き合わせ=cases/<工程>/突き合わせ.json と、答え=<{"<ID>": "<する か しない>"} の JSON のパス> か 全部:=<する か しない> の形で、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。');
INSERT INTO 誤 SELECT 1, '承認を書くスクリプトの呼び出しが誤っている(引数が <工程> と、答えの組か 全部 の答えでない)。', t FROM 呼, 使 WHERE NOT ok;
INSERT INTO 誤 SELECT 2, '全部 の答えが「する」か「しない」の 1 つでない(' || coalesce(nullif(全, ''), 'なし') || ')。', t FROM a, 使 WHERE 全 IS NOT NULL AND 全 NOT IN ('する', 'しない');
INSERT INTO 誤 SELECT 3, '答えの JSON が、1 件以上の {"<ID>": "<する か しない>"} のオブジェクトでない。', t FROM a, 使 WHERE 答 IS NOT NULL AND (json_type(答中) IS NOT 'object' OR NOT EXISTS (SELECT 1 FROM 対));
INSERT INTO 誤 SELECT 3, '答え ' || id || '=' || coalesce(生, 'null') || ' が「<ID>=<する か しない>」の形でない。', t FROM 対, 使 WHERE id = '' OR v IS NULL;
INSERT INTO 誤 SELECT 4, f || ' を JSON として読めない(' || coalesce(読, 'なし') || ')。', 'setting-up-e2e-test-data でテスト準備をしてから、もう一度実行する。' FROM a, 呼 WHERE j IS NULL;
INSERT INTO 誤 SELECT 5, f || ' に、欄「テストケースの修正の提案」の配列がない。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。' FROM a, 呼 WHERE json_type(j, '$."テストケースの修正の提案"') IS NOT 'array';
INSERT INTO 誤 SELECT 6, '突き合わせ.json の欄「テストケースの修正の提案」にない ID ' || group_concat(id, '、') || ' の答えが渡された。', '未承認の提案の ID を確かめてから、もう一度実行する。'
  FROM (SELECT id FROM 対 WHERE id IS NOT NULL AND id NOT IN (SELECT id FROM p WHERE id IS NOT NULL) ORDER BY i) HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '承認', 理, 次, 2 FROM 誤 ORDER BY 順;
-- 答える ID の並び。全部 のときは提案の順、答えの組のときは初めて出た順で、答えは後の物を使う
CREATE TABLE 答(順 INTEGER, id TEXT, v TEXT);
INSERT INTO 答 SELECT min(i), id, 全 FROM p, a WHERE 全 IS NOT NULL AND id IS NOT NULL GROUP BY id;
INSERT INTO 答 SELECT min(i), id, (SELECT b.v FROM 対 b WHERE b.id = 対.id ORDER BY b.i DESC LIMIT 1) FROM 対 WHERE id IS NOT NULL GROUP BY id;
CREATE VIEW 開(id, n) AS SELECT id, count(*) FROM p WHERE 承 = '未承認' GROUP BY id;
CREATE TABLE 新(j TEXT);
INSERT INTO 新 WITH RECURSIVE t(k, j) AS (
    SELECT 0, j FROM a
    UNION ALL SELECT t.k + 1, CASE WHEN p.承 = '未承認' AND p.id IN (SELECT id FROM 答) THEN json_set(t.j, '$."テストケースの修正の提案"[' || p.i || ']."承認"', (SELECT v FROM 答 WHERE 答.id = p.id)) ELSE t.j END FROM t JOIN p ON p.i = t.k)
  SELECT j FROM t ORDER BY k DESC LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT CASE WHEN 開.n IS NULL THEN '決まっているので書かない: ' || 答.id || '(' || (SELECT coalesce(group_concat(承, '、'), '') FROM (SELECT coalesce(承, '') AS 承 FROM p WHERE p.id = 答.id ORDER BY i)) || ')'
      ELSE '承認を書いた: ' || 答.id || ' = ' || 答.v || '(' || 開.n || ' 件)' END AS t FROM 答 LEFT JOIN 開 ON 開.id = 答.id ORDER BY 答.順))
  UNION ALL SELECT '書く', (SELECT json_array(json_object('先', f, 'json', json((SELECT j FROM 新)))) FROM 呼) WHERE EXISTS (SELECT 1 FROM 答 JOIN 開 ON 開.id = 答.id)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'フォルダの権限を確かめてから、もう一度実行する。');
