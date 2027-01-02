-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ e2eを動かす-check.sql
-- 1 回の実行の report を確かめ、確かめる行の ID ごとにテストのファイルと report の中のテストを確かめる。出力: checked
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT 中身 FROM 値 WHERE 名前 = 'one') AS one, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'cases') AS cases, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'stage') AS stage;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 違反 AS
  SELECT 1 AS g, 0 AS n, 'run.status が ' || CASE coalesce(json_type(rep, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.status') END AS v FROM 元 WHERE coalesce(json_extract(rep, '$.status'), '') <> 'passed' OR json_type(rep, '$.status') IS NOT 'text'
  UNION ALL SELECT 2, k.key, 'summary.' || k.value || ' が ' || CASE coalesce(json_type(rep, '$.summary.' || k.value), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.' || k.value) END
    FROM 元, json_each('["failed","interrupted","flaky","skipped"]') AS k
    WHERE coalesce(json_type(rep, '$.summary.' || k.value), '') NOT IN ('integer', 'real') OR json_extract(rep, '$.summary.' || k.value) <> 0
  UNION ALL SELECT 3, 0, 'summary.passed が ' || CASE coalesce(json_type(rep, '$.summary.passed'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.passed') END || '、selected が ' || CASE coalesce(json_type(rep, '$.summary.selected'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.selected') END FROM 元
    WHERE NOT coalesce(json_extract(rep, '$.summary.selected') > 0, 0) OR json_type(rep, '$.summary.passed') IS NOT json_type(rep, '$.summary.selected') OR json_extract(rep, '$.summary.passed') IS NOT json_extract(rep, '$.summary.selected')
  UNION ALL SELECT 4, 0, 'run.errors が ' || json_array_length(rep, '$.errors') || ' 件' FROM 元 WHERE coalesce(json_array_length(rep, '$.errors'), 0) > 0;
CREATE VIEW ファイル AS SELECT f.value AS f, substr(f.value, length(stage) + 2, length(f.value) - length(stage) - 1 - length('.e2e.ts')) AS id
  FROM 元, json_each((SELECT 中身 FROM 値 WHERE 名前 = 'files')) AS f WHERE substr(f.value, -length('.e2e.ts')) = '.e2e.ts';
CREATE VIEW 確かめる行 AS SELECT w.key AS n, w.value AS id, cases || '/' || stage || '-' || w.value || '.e2e.ts' AS file, stage || '-' || w.value || '.e2e.ts' AS base FROM 元, json_each(元.one, '$.want') AS w;
CREATE VIEW 落ち AS
  SELECT 1 AS g, n, id, file, CASE
      WHEN NOT EXISTS(SELECT 1 FROM ファイル WHERE f = base) THEN 'ファイルがない'
      WHEN NOT EXISTS(SELECT 1 FROM テスト t WHERE t.file = w.file) THEN 'report の件数 0'
      ELSE (SELECT group_concat(s, '、') FROM (SELECT CASE WHEN (SELECT count(*) FROM テスト t2 WHERE t2.file = w.file) > 1 THEN t.shown || '(' || t.title || ')' ELSE t.shown END AS s
        FROM テスト t WHERE t.file = w.file AND t.status IS NOT 'passed' ORDER BY t.n)) END AS status
    FROM 確かめる行 w
  UNION ALL SELECT 2, row_number() OVER (ORDER BY f), id, (SELECT cases FROM 元) || '/' || f,
      CASE WHEN id NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'ids'))) THEN 'MD にない行' WHEN id IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'notRun'))) THEN '実行しない行のファイル' END
    FROM ファイル WHERE (SELECT json_extract(one, '$.all') FROM 元);
CREATE VIEW 出力(名前, 値) AS SELECT 'checked', json_object('name', json_extract(one, '$.name'), 'output', json_extract(one, '$.output'),
  'passed', json(CASE WHEN NOT EXISTS(SELECT 1 FROM 違反) AND NOT EXISTS(SELECT 1 FROM 落ち WHERE status IS NOT NULL) THEN 'true' ELSE 'false' END),
  'failed', json((SELECT json_group_array(json_object('id', id, 'file', file, 'status', status)) FROM (SELECT * FROM 落ち WHERE status IS NOT NULL ORDER BY g, n))),
  'violations', json((SELECT json_group_array(v) FROM (SELECT v FROM 違反 ORDER BY g, n)))) FROM 元;
-- ■ e2eを動かす-name.sql
-- ログのファイルの名前にするため、output の頭の work/results/ を外し、/ を - にする
CREATE VIEW 出力(名前, 値) AS SELECT 'name', json_quote(replace(substr((SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'o'), length((SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'results')) + 1), '/', '-'));
-- ■ e2eを動かす-old.sql
-- 前の実行の report.json を読み、落ちたテストがすべて数えない ID かを見る
CREATE VIEW 本文 AS SELECT (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'text') AS t;
CREATE VIEW 元 AS SELECT CASE WHEN json_valid(t) AND json_type(t) IS NOT 'null' THEN coalesce(json_extract(t, '$.run'), '{}') ELSE '{}' END AS rep, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'pre') AS pre FROM 本文;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 落ち AS SELECT CASE WHEN substr(file, 1, length(pre)) = pre AND substr(file, -7) = '.e2e.ts' THEN substr(file, length(pre) + 1, length(file) - length(pre) - 7) END AS id FROM テスト, 元 WHERE status IS NOT 'passed';
CREATE VIEW 出力(名前, 値) AS
  SELECT 'oldBad', CASE WHEN coalesce(json_valid(t), 0) AND json_type(CASE WHEN json_valid(t) THEN t ELSE '0' END) IS NOT 'null' THEN 'false' ELSE 'true' END FROM 本文
  UNION ALL SELECT 'skip', CASE WHEN EXISTS(SELECT 1 FROM 落ち) AND NOT EXISTS(SELECT 1 FROM 落ち WHERE id IS NULL OR id NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'except')))) THEN 'true' ELSE 'false' END;
-- ■ e2eを動かす-output.sql
-- output が work/results/ の下のパスで、.. と空白を持たないかを見る
CREATE VIEW 元 AS SELECT (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'o') AS o, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'results') AS r;
CREATE VIEW 出力(名前, 値) AS SELECT 'outputBad', CASE WHEN substr(o, 1, length(r)) <> r OR length(o) = length(r) OR regexp('\s', o) OR instr('/' || o || '/', '/../') > 0 THEN 'true' ELSE 'false' END FROM 元;
-- ■ e2eを動かす-package.sql
-- package.json の scripts に、要る名前があるかを見る。出力: pkgBad(JSON として読めない)、pkgMissing(ない最初の名前)
CREATE VIEW 元 AS SELECT (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'text') AS t;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'pkgBad', CASE WHEN coalesce(json_valid(t), 0) THEN 'false' ELSE 'true' END FROM 元
  UNION ALL SELECT 'pkgMissing', json_quote((SELECT w.value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'want')) AS w, 元 WHERE CASE WHEN json_valid(t) THEN coalesce((SELECT s.value FROM json_each(t, '$.scripts') AS s WHERE s.key = w.value), '') ELSE '' END IN ('', 0) ORDER BY w.key LIMIT 1));
-- ■ e2eを動かす-passed.sql
-- 違反が 0 件なら合格
CREATE VIEW 出力(名前, 値) AS SELECT 'passed', CASE WHEN json_array_length((SELECT 中身 FROM 値 WHERE 名前 = 'violations')) = 0 THEN 'true' ELSE 'false' END;
-- ■ e2eを動かす-plan.sql
-- 実行しない行と、実行の順を決める。実行しない行は、突き合わせの修正の提案の根拠が決まった語で始まる行と、仮の番号の利用者かデータを持つ行
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'match') AS m, (SELECT 中身 FROM 値 WHERE 名前 = 'mdRows') AS r, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'stage') AS stage, rtrim((SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'results'), '/') AS res, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'cases') AS cases;
-- 仮の番号の利用者かデータを持つ行は、前提条件の文の「だれ:」の呼び名か「データ:」が仮-番号を持つ行
-- NUL の字は SQL の関数に渡すとそこで切れるので、JSON の字の上で、仮の番号にも区切りにもならない x に替えてから読む(先に \\ を \u005c に書き替え、字としての \u0000 を替えないようにする)
CREATE VIEW 前提 AS SELECT x.key AS n, CAST(json_extract(x.value, '$.id') AS TEXT) AS id, replace(replace(x.value -> '$.pre', '\\', '\u005c'), '\u0000', 'x') ->> '$' AS pre FROM 元, json_each(元.r) AS x;
CREATE VIEW 行 AS SELECT n, id,
  regexp('仮-\d+', coalesce(全部の語('だれ: ([^。]+)。', pre) ->> 0, ''))
  OR regexp('仮-\d+', coalesce(全部の語('データ: (.+)。\s*$', pre) ->> 0, '')) AS undecided
FROM 前提;
CREATE VIEW 提案 AS SELECT x.key AS n, coalesce(CAST(json_extract(x.value, '$.ID') AS TEXT), 'undefined') AS id FROM 元, json_each(CASE WHEN json_type(元.m, '$."テストケースの修正の提案"') = 'array' THEN json_extract(元.m, '$."テストケースの修正の提案"') ELSE '[]' END) AS x
  WHERE x.type = 'object' AND (instr(coalesce(json_extract(x.value, '$."根拠"'), ''), 'テストケースの手順を、この e2e のパッケージではそのまま行えない') = 1 OR instr(coalesce(json_extract(x.value, '$."根拠"'), ''), 'テストケースが画面の URL を決めていない') = 1);
CREATE VIEW 実行しない AS SELECT id, min(g * 1000000 + n) AS k FROM (SELECT 1 AS g, n, id FROM 提案 UNION ALL SELECT 2, n, id FROM 行 WHERE undecided) GROUP BY id;
CREATE VIEW 実行する AS SELECT n, id FROM 行 WHERE id NOT IN (SELECT id FROM 実行しない);
CREATE VIEW 順 AS
  SELECT 1 AS g, 0 AS n, json_object('name', 'all-1', 'output', res || '/all-1', 'args', json_array(cases || '/'), 'want', json((SELECT json_group_array(id) FROM (SELECT id FROM 実行する ORDER BY n))), 'all', json('true')) AS j FROM 元
  UNION ALL SELECT 2, 0, json_object('name', 'all-2', 'output', res || '/all-2', 'args', json_array(cases || '/'), 'want', json((SELECT json_group_array(id) FROM (SELECT id FROM 実行する ORDER BY n))), 'all', json('true')) FROM 元
  UNION ALL SELECT 3, n, json_object('name', 'single-' || stage || '-' || id, 'output', res || '/single/' || stage || '-' || id, 'args', json_array(cases || '/' || stage || '-' || id || '.e2e.ts'), 'want', json_array(id), 'all', json('false')) FROM 実行する, 元;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'ids', (SELECT json_group_array(id) FROM (SELECT id FROM 行 ORDER BY n))
  UNION ALL SELECT 'notRun', (SELECT json_group_array(id) FROM (SELECT id FROM 実行しない ORDER BY k))
  UNION ALL SELECT 'runIds', (SELECT json_group_array(id) FROM (SELECT id FROM 実行する ORDER BY n))
  UNION ALL SELECT 'plan', (SELECT json_group_array(json(j)) FROM (SELECT j FROM 順 ORDER BY g, n));
-- ■ e2eを動かす-prep.sql
-- 準備の検査 4 と 5 の合否。計画の ID がテストケースの JSON と 1 行ずつ同じで、4 つの列が空でなく、作るデータが「なし」でない行ごとの群が合格する
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT 中身 FROM 値 WHERE 名前 = 'plan') AS t, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'planPath') AS path, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'stage') AS stage;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 列名 AS SELECT c.key AS n, c.value AS name, (SELECT key FROM 元, json_each(t, '$.cols') WHERE value = c.value) AS i FROM json_each('["ID","作るデータ","消し方","読むデータ","fixture"]') AS c;
CREATE VIEW ID列 AS SELECT (SELECT i FROM 列名 WHERE name = 'ID') AS idc, (SELECT i FROM 列名 WHERE name = '作るデータ') AS makec;
CREATE VIEW 計画 AS SELECT r.key AS n, r.value AS r, json_extract(r.value, '$[' || idc || ']') AS id, json_extract(r.value, '$[' || makec || ']') AS make FROM 元, ID列, json_each(t, '$.rows') AS r;
CREATE VIEW md AS SELECT r.key AS n, json_extract(r.value, '$[0]') AS id FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'caseRows')) AS r;
CREATE VIEW 群 AS SELECT p.n, p.id, '[準備] ' || (SELECT stage FROM 元) || '-' || coalesce(p.id, 'undefined') AS name FROM 計画 p, ID列 WHERE ID列.idc IS NOT NULL AND ID列.makec IS NOT NULL AND p.make IS NOT 'なし';
CREATE VIEW 違反 AS
  SELECT 1 AS g, key AS n, 0 AS s, value AS v FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'setup'))
  UNION ALL SELECT 2, c.n, 0, path || ': 列「' || c.name || '」がない' FROM 列名 c, 元 WHERE c.i IS NULL
  UNION ALL SELECT 3, md.n, 0, path || ': ' || md.id || ' の行が ' || (SELECT count(*) FROM 計画 p WHERE p.id IS md.id) || ' 行ある(1 行のはず)' FROM md, 元 WHERE (SELECT count(*) FROM 計画 p WHERE p.id IS md.id) <> 1
  UNION ALL SELECT 4, min(p.n), 0, path || ': ' || coalesce(p.id, 'undefined') || ' はテストケースの JSON にない行' FROM 計画 p, 元, ID列 WHERE ID列.idc IS NOT NULL AND p.id NOT IN (SELECT id FROM md) GROUP BY p.id
  UNION ALL SELECT 5, p.n, c.n, path || ': ' || coalesce(p.id, json_extract(p.r, '$[0]'), '') || ' の列「' || c.name || '」が空' FROM 計画 p, 列名 c, 元 WHERE c.name <> 'ID' AND c.i IS NOT NULL AND coalesce(json_extract(p.r, '$[' || c.i || ']'), '') IN ('', 0)
  UNION ALL SELECT 6, key, 0, value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'prep'))
  UNION ALL SELECT 7, g.n, 0, 'work/results/prep/report.json: 「' || g.name || '」のテストがない' FROM 群 g WHERE NOT EXISTS(SELECT 1 FROM テスト t WHERE t.head = g.name)
  UNION ALL SELECT 7, g.n, 1 + t.n, 'work/results/prep/report.json: 「' || g.name || '」が ' || t.shown FROM 群 g JOIN テスト t ON t.head = g.name WHERE t.status IS NOT 'passed';
CREATE VIEW 出力(名前, 値) AS SELECT 'prepResult', json_object(
  'passed', json(CASE WHEN EXISTS(SELECT 1 FROM 違反) THEN 'false' ELSE 'true' END),
  'failedIds', json((SELECT json_group_array(id) FROM (SELECT g.id FROM 群 g WHERE NOT EXISTS(SELECT 1 FROM テスト t WHERE t.head = g.name) OR EXISTS(SELECT 1 FROM テスト t WHERE t.head = g.name AND t.status IS NOT 'passed') ORDER BY g.n))),
  'violations', json((SELECT json_group_array(v) FROM (SELECT v FROM 違反 ORDER BY g, n, s))));
-- ■ e2eを動かす-repeat-lines.sql
-- ID ごとの合格の回数の行
CREATE VIEW テスト AS SELECT t.key AS k, t.value AS t, json_extract(t.value, '$.id') || CASE WHEN json_extract(t.value, '$.title') IS NULL THEN '' ELSE '(' || json_extract(t.value, '$.title') || ')' END AS name FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'tests')) AS t;
CREATE VIEW 行 AS
  SELECT k, 0 AS s, name || ': ' || json_extract(t, '$.output') || ' で ' || json_extract(t, '$.total') || ' 回のうち ' || json_extract(t, '$.passed') || ' 回合格' AS line FROM テスト
  UNION ALL SELECT k, 1, name || ': work/results/retry の status ' || json_extract(t, '$.retryStatus') FROM テスト WHERE json_extract(t, '$.retryStatus') IS NOT NULL;
CREATE VIEW 出力(名前, 値) AS SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 行 ORDER BY k, s));
-- ■ e2eを動かす-repeat.sql
-- 5 回の実行の結果を、テストの題名ごとに数えて tests に追加する。出力: found、tests
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT 中身 FROM 値 WHERE 名前 = 'x') AS x, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'output') AS output;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 対象 AS SELECT t.* FROM テスト t, 元 WHERE t.file = json_extract(元.x, '$.file');
CREATE VIEW 題 AS SELECT title, min(n) AS n, sum(status IS 'passed') AS passed, count(*) AS total FROM 対象 GROUP BY title;
CREATE VIEW 追加 AS SELECT n, json_object('id', json_extract(x, '$.id'), 'file', json_extract(x, '$.file'), 'title', CASE WHEN (SELECT count(*) FROM 題) > 1 THEN title END, 'output', output, 'passed', passed, 'total', total, 'retryStatus', NULL) AS j FROM 題, 元;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'found', CASE WHEN EXISTS(SELECT 1 FROM 対象) THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'tests', (SELECT json_group_array(json(j)) FROM (SELECT 0 AS g, key AS n, value AS j FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'tests')) UNION ALL SELECT 1, n, j FROM 追加 ORDER BY g, n));
-- ■ e2eを動かす-report.sql
-- report の確かめ: 選んだテストのすべてが合格し、flaky、interrupted、skipped、run.errors が 0 件。
-- except の ID(仕分けで、アプリの不具合か保留に分かれた行)のテストは、落ちても違反にしない。出力: violations、failedIds
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'pre') AS pre, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'file') AS f;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 落ち AS SELECT t.n, CASE WHEN substr(file, 1, length(pre)) = pre AND substr(file, -7) = '.e2e.ts' THEN substr(file, length(pre) + 1, length(file) - length(pre) - 7) END AS id, t.file, t.shown FROM テスト t, 元 WHERE t.status IS NOT 'passed';
CREATE VIEW 残る AS SELECT * FROM 落ち WHERE id IS NULL OR id NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'except')));
-- 数えない ID の落ちたテストがないときは、もとの確かめ(元どおり 1)
CREATE VIEW 元どおり AS SELECT (SELECT count(*) FROM 残る) = (SELECT count(*) FROM 落ち) AS y;
CREATE VIEW 違反 AS
  SELECT 1 AS g, 0 AS n, f || ': run.status が ' || CASE coalesce(json_type(rep, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.status') END AS v FROM 元, 元どおり WHERE y AND (json_type(rep, '$.status') IS NOT 'text' OR json_extract(rep, '$.status') <> 'passed')
  UNION ALL SELECT 2 AS g, k.key AS n, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'file') || ': summary.' || k.value || ' が ' || CASE coalesce(json_type(rep, '$.summary.' || k.value), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.' || k.value) END AS v
    FROM 元, json_each('["failed","interrupted","flaky","skipped"]') AS k
    WHERE (coalesce(json_type(rep, '$.summary.' || k.value), '') NOT IN ('integer', 'real') OR json_extract(rep, '$.summary.' || k.value) <> 0) AND (SELECT y FROM 元どおり)
  UNION ALL SELECT 3, 0, f || ': summary.passed が ' || CASE coalesce(json_type(rep, '$.summary.passed'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.passed') END || '、selected が ' || CASE coalesce(json_type(rep, '$.summary.selected'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.selected') END FROM 元, 元どおり
    WHERE y AND (NOT coalesce(json_extract(rep, '$.summary.selected') > 0, 0) OR json_type(rep, '$.summary.passed') IS NOT json_type(rep, '$.summary.selected') OR json_extract(rep, '$.summary.passed') IS NOT json_extract(rep, '$.summary.selected'))
  UNION ALL SELECT 4 AS g, k.key AS n, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'file') || ': summary.' || k.value || ' が ' || CASE coalesce(json_type(rep, '$.summary.' || k.value), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.' || k.value) END AS v
    FROM 元, json_each('["interrupted","flaky","skipped"]') AS k
    WHERE (coalesce(json_type(rep, '$.summary.' || k.value), '') NOT IN ('integer', 'real') OR json_extract(rep, '$.summary.' || k.value) <> 0) AND NOT (SELECT y FROM 元どおり)
  UNION ALL SELECT 5, 0, f || ': summary.selected が ' || CASE coalesce(json_type(rep, '$.summary.selected'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.selected') END FROM 元, 元どおり WHERE NOT y AND NOT coalesce(json_extract(rep, '$.summary.selected') > 0, 0)
  UNION ALL SELECT 6, r.n, f || ': ' || coalesce(r.file, 'undefined') || ' が ' || r.shown FROM 残る r, 元, 元どおり WHERE NOT y
  UNION ALL SELECT 7, 0, f || ': run.errors が ' || json_array_length(rep, '$.errors') || ' 件' FROM 元 WHERE coalesce(json_array_length(rep, '$.errors'), 0) > 0;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'violations', (SELECT json_group_array(v) FROM (SELECT v FROM 違反 ORDER BY g, n))
  UNION ALL SELECT 'failedIds', (SELECT json_group_array(id) FROM (SELECT id, min(n) AS o FROM 残る WHERE id IS NOT NULL AND id <> '' GROUP BY id ORDER BY o));
-- ■ e2eを動かす-rerun-lines.sql
-- 準備の検査と実行し直しの結果の行と、終了コード
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'prep') AS p;
CREATE VIEW 実行 AS SELECT r.key AS k, r.value AS r FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'runs')) AS r;
CREATE VIEW 行 AS
  SELECT 1 AS g, 0 AS k, 0 AS s, 0 AS n, '準備の検査 setup と計画と prep: ' || CASE WHEN json_extract(p, '$.passed') THEN '合格' ELSE '不合格' END AS line FROM 元 WHERE json_type(p) = 'object'
  UNION ALL SELECT 2, 0, 0, v.key, v.value FROM 元, json_each(CASE WHEN json_type(p) = 'object' THEN p ELSE '{}' END, '$.violations') AS v
  UNION ALL SELECT 3, k, 0, 0, '実行し直し ' || json_extract(r, '$.output') || ': ' || CASE WHEN json_extract(r, '$.skipped') THEN '実行していない(落ちたテストが、すべて仕分けでアプリの不具合か保留)' WHEN json_extract(r, '$.passed') THEN '合格' ELSE '不合格' END FROM 実行
  UNION ALL SELECT 3, k, 1, v.key, v.value FROM 実行, json_each(r, '$.violations') AS v
  UNION ALL SELECT 3, k, 2, 0, json_extract(r, '$.output') || ': 落ちたままのテスト ' || (SELECT group_concat(value, ',') FROM (SELECT value FROM json_each(r, '$.failedIds') ORDER BY key)) FROM 実行 WHERE json_array_length(r, '$.failedIds') > 0;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 行 ORDER BY g, k, s, n))
  UNION ALL SELECT 'code', CASE WHEN coalesce((SELECT json_extract(p, '$.passed') FROM 元), 1) AND NOT EXISTS(SELECT 1 FROM 実行 WHERE NOT json_extract(r, '$.passed')) THEN '0' ELSE '1' END;
-- ■ e2eを動かす-retry.sql
-- retries 2 の実行の status を、tests の 1 件ごとに記録する。ないときは「ない」、2 件以上は「,」でつなぐ
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 出力(名前, 値) AS SELECT 'tests', (SELECT json_group_array(json(j)) FROM (SELECT json_set(t.value, '$.retryStatus', coalesce(
  (SELECT group_concat(s, ',') FROM (SELECT coalesce(x.status, '') AS s FROM テスト x WHERE x.file = json_extract(t.value, '$.file') AND (json_extract(t.value, '$.title') IS NULL OR x.title = json_extract(t.value, '$.title')) ORDER BY x.n)), 'ない')) AS j
  FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'tests')) AS t ORDER BY t.key));
-- ■ e2eを動かす-sort.sql
-- 仕分けの表の、ID ごとの同じ回の行の分類のすべてが、アプリの不具合か保留の ID を except に集める。
-- 同じ回の行は、ID の最後の行と、その行の原因が「役割 <役割>: 」で始まるときは、直前に続く違う役割の同じ ID の役割の行
CREATE VIEW 表 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'sort') AS t;
CREATE VIEW 列 AS SELECT (SELECT key FROM 表, json_each(t, '$.cols') WHERE value = 'ID') AS sid, (SELECT key FROM 表, json_each(t, '$.cols') WHERE value = '分類') AS scl, (SELECT key FROM 表, json_each(t, '$.cols') WHERE value = '原因') AS swhy;
CREATE VIEW 行 AS SELECT r.key AS n, json_extract(r.value, '$[' || sid || ']') AS id, json_extract(r.value, '$[' || scl || ']') AS cls,
  取り出し(CAST(coalesce(json_extract(r.value, '$[' || swhy || ']'), '') AS TEXT), '^役割 ([^:]+):') AS role FROM 表, 列, json_each(t, '$.rows') AS r;
CREATE VIEW 回 AS
  WITH RECURSIVE g(id, n, roles) AS (
    SELECT h.id, h.n, char(31) || coalesce(h.role, '') || char(31) FROM 行 h WHERE h.n = (SELECT max(n) FROM 行 x WHERE x.id IS h.id)
    UNION ALL SELECT g.id, p.n, g.roles || p.role || char(31) FROM g JOIN 行 c ON c.n = g.n JOIN 行 p ON p.n = g.n - 1
      WHERE p.id IS g.id AND p.role IS NOT NULL AND instr(g.roles, char(31) || p.role || char(31)) = 0
        AND (SELECT role FROM 行 l WHERE l.n = (SELECT max(n) FROM 行 x WHERE x.id IS g.id)) IS NOT NULL)
  SELECT g.id, 行.cls FROM g JOIN 行 USING (n);
CREATE VIEW 出力(名前, 値) AS
  SELECT 'sortBad', CASE WHEN EXISTS(SELECT 1 FROM 行 WHERE id IS '' OR cls IS '') THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'except', (SELECT json_group_array(id) FROM (SELECT id FROM 回 GROUP BY id HAVING min(regexp('^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$', coalesce(cls, ''))) = 1));
-- ■ e2eを動かす-summary.sql
-- 実行の結果の行と、次に直す落ちたテストの ID と、終了コード
CREATE VIEW 実行 AS SELECT r.key AS k, r.value AS r FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'runs')) AS r;
CREATE VIEW 行 AS
  SELECT 1 AS g, k, 0 AS s, 0 AS n, '実行 ' || json_extract(r, '$.name') || '(' || json_extract(r, '$.output') || '): ' || CASE WHEN json_extract(r, '$.passed') THEN '合格' ELSE '不合格' END AS line FROM 実行
  UNION ALL SELECT 1, k, 1, v.key, json_extract(r, '$.name') || ': ' || v.value FROM 実行, json_each(r, '$.violations') AS v
  UNION ALL SELECT 1, k, 2, f.key, json_extract(r, '$.name') || ': ' || json_extract(f.value, '$.id') || ' ' || json_extract(f.value, '$.file') || ' ' || json_extract(f.value, '$.status') FROM 実行, json_each(r, '$.failed') AS f
  UNION ALL SELECT 2, 0, 0, 0, '実行しない行:' || (SELECT group_concat(value, '、') FROM (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'notRun')) ORDER BY key)) WHERE json_array_length((SELECT 中身 FROM 値 WHERE 名前 = 'notRun')) > 0;
CREATE VIEW 残り AS SELECT json_extract(f.value, '$.id') AS id, min(k * 1000000 + f.key) AS o FROM 実行, json_each(r, '$.failed') AS f
  WHERE json_extract(f.value, '$.id') NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'except'))) GROUP BY 1;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 行 ORDER BY g, k, s, n))
  UNION ALL SELECT 'remaining', (SELECT json_group_array(id) FROM (SELECT id FROM 残り ORDER BY o))
  UNION ALL SELECT 'code', CASE WHEN EXISTS(SELECT 1 FROM 実行 WHERE NOT json_extract(r, '$.passed')) THEN '1' ELSE '0' END;
-- ■ テストのファイルの案.sql
-- テストのファイルの案(step 3-1)の合否。事実(テストケースの ID、突き合わせ、計画の保留、置き場)は 決まり/まとめ.sql/案の事実.sql が出す
-- 入力は 案(案の JSON)と e2e:=(e2e のフォルダ)
-- 先に: まとめ.sql/テストケースを読む.sql
-- 先に: ../../../共通/scripts/準備の検査/まとめ.sql/表の形.sql
-- 先に: まとめ.sql/案の事実.sql
-- 案内: {"名": ["案"], "読めない": "step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
-- 先頭に BOM を持つ案は、決まりが ID を 0 件と読み違えないように、渡っていない入力として中止にする
INSERT INTO 要る入力 SELECT '案(BOM なし)', パス || ' を JSON として読めない(' || replace(JSONの誤り(パス), char(10), ' ') || ')' || '。', 'step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する。' FROM ファイル WHERE 名前 = '案' AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '案' AND substr(全文(パス), 1, 1) = char(65279));
INSERT INTO 要る入力 SELECT column1, 'テストのファイルの案を確かめる呼び出しが誤っている(案= と e2e:= の 2 つがそろっていない)', '案="<案の JSON>" e2e:="<e2e のフォルダ>" の形で、作業フォルダで、もう一度実行する' FROM (VALUES ('案'), ('e2e'));
CREATE TABLE d AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '案';
CREATE TABLE f AS SELECT coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '事実'), '{}') AS j;
CREATE TABLE 工 AS SELECT j ->> '$."工程"' AS s, (t = 'object' AND json_type(j, '$."工程"') IS 'text' AND (j ->> '$."工程"') <> '' AND instr(j ->> '$."工程"', '/') = 0 AND instr(j ->> '$."工程"', char(92)) = 0 AND substr(j ->> '$."工程"', 1, 1) <> '.') AS ok FROM d;
-- 中身を確かめるのは、工程があり、テストケースの ID と突き合わせが読めたときだけ
CREATE TABLE 中 AS SELECT d.j FROM d, 工, f WHERE 工.ok AND json_type(f.j, '$."IDの誤り"') IS NULL AND json_type(f.j, '$."突き合わせの誤り"') IS NULL;
CREATE TABLE ids AS SELECT x.value AS id FROM 中, f, json_each(f.j, '$.ID') x;
CREATE TABLE 欄(n TEXT, 任 INTEGER);
INSERT INTO 欄 VALUES ('テストのファイル', 0), ('部品', 0), ('実行しない行', 0), ('実行しない行の提案', 0), ('決まらない', 0), ('保留にした行', 1);
CREATE TABLE 外れ(場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT n, '欄「' || n || '」が配列でない', '欄「' || n || '」を配列にする(0 件のときは [])' FROM 欄, 中 WHERE json_type(中.j, '$."' || n || '"') IS NOT 'array' AND NOT (任 AND json_type(中.j, '$."' || n || '"') IS NULL);
CREATE TABLE 行 AS SELECT 欄.n, x.key AS k, x.type, x.value AS v, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 欄, 中, json_each(CASE WHEN json_type(中.j, '$."' || 欄.n || '"') = 'array' THEN 中.j -> ('$."' || 欄.n || '"') ELSE '[]' END) x;
CREATE TABLE 組 AS SELECT n, k, o ->> '$.ID' AS id, coalesce(o ->> '$.ID', 'ID なし') AS 名, n || '[' || k || '](' || coalesce(o ->> '$.ID', 'ID なし') || ')' AS 場, o,
    (json_type(o, '$.ID') IS 'text' AND (o ->> '$.ID') IN (SELECT id FROM ids)) AS ある FROM 行;
CREATE TABLE 飛 AS SELECT k, v AS id FROM 行 WHERE n = '実行しない行';
INSERT INTO 外れ SELECT '戻ったとき', '欄「戻ったとき」が true か false でない', 'step 3-15 から戻って書くときは true、ほかのときは false にする' FROM 中 WHERE coalesce(json_type(j, '$."戻ったとき"'), '') NOT IN ('true', 'false');
INSERT INTO 外れ SELECT '実行しない行[' || k || '](' || coalesce(id, 'null') || ')', 'ID「' || coalesce(id, 'null') || '」が元のテストケースの JSON の列「ID」にない', 'ID を、元のテストケースの JSON の列「ID」の値にする' FROM 飛 WHERE id IS NULL OR id NOT IN (SELECT id FROM ids);
INSERT INTO 外れ SELECT 場, 'ID「' || coalesce(id, 'undefined') || '」が元のテストケースの JSON の列「ID」にない', 'ID を、元のテストケースの JSON の列「ID」の値にする' FROM 組 WHERE n IN ('保留にした行', 'テストのファイル') AND NOT ある;
INSERT INTO 外れ SELECT 場, 'ID「' || id || '」が実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す' FROM 組 WHERE n = '保留にした行' AND ある AND id NOT IN (SELECT id FROM 飛 WHERE id IS NOT NULL);
INSERT INTO 外れ SELECT 場, '理由が空でない文字でない', '理由を書く(当たる利用者のいない呼び名の行は「呼び名の対応が無い」で始める)' FROM 組 WHERE n = '保留にした行' AND (json_type(o, '$."理由"') IS NOT 'text' OR 空か(o ->> '$."理由"'));
INSERT INTO 外れ SELECT 場, 'ID「' || id || '」が実行しない行にある', 'その行のテストのファイルを案から外すか、実行しない行から外す' FROM 組 WHERE n = 'テストのファイル' AND ある AND id IN (SELECT id FROM 飛);
INSERT INTO 外れ SELECT 場, 'ID「' || coalesce(id, 'undefined') || '」のテストのファイルが 2 件以上ある', '同じ ID のテストのファイルを 1 件にまとめる' FROM 組 a WHERE n = 'テストのファイル' AND EXISTS (SELECT 1 FROM 組 b WHERE b.n = a.n AND b.k < a.k AND b.id IS a.id);
CREATE TABLE 道 AS SELECT 場, o, CASE WHEN json_type(o, '$.ID') IS 'text' AND NOT 空か(id) THEN 'cases/' || s || '/' || s || '-' || id || '.e2e.ts' END AS want, s FROM 組, 工 WHERE n = 'テストのファイル';
INSERT INTO 外れ SELECT 場, 'パス「' || coalesce(o ->> '$."パス"', 'undefined') || '」が cases/' || s || '/' || s || '-<ID>.e2e.ts の形でない', 'パスを「' || coalesce(want, 'cases/' || s || '/' || s || '-<ID>.e2e.ts') || '」にする' FROM 道 WHERE want IS NULL OR (o ->> '$."パス"') IS NOT want;
INSERT INTO 外れ SELECT 場, '全文が空でない文字でない', 'テストのファイルの全文を、リファレンス references/書くファイルの形.md の「テストのファイルの雛形」の章の形で書く' FROM 道 WHERE json_type(o, '$."全文"') IS NOT 'text' OR 空か(o ->> '$."全文"');
CREATE TABLE 根拠の頭(s TEXT);
INSERT INTO 根拠の頭 VALUES ('テストケースの手順を、この e2e のパッケージではそのまま行えない'), ('テストケースが画面の URL を決めていない');
INSERT INTO 外れ SELECT 場, 'ID「' || coalesce(id, 'undefined') || '」が実行しない行にない', 'その ID を実行しない行に追加するか、提案を外す' FROM 組 WHERE n = '実行しない行の提案' AND (id IS NULL OR id NOT IN (SELECT id FROM 飛 WHERE id IS NOT NULL));
INSERT INTO 外れ SELECT 場, x.column1 || 'が空でない文字でない', x.column1 || 'を書く' FROM 組, (VALUES ('元の文'), ('直す案'), ('根拠')) x WHERE n = '実行しない行の提案' AND (json_type(o, '$."' || x.column1 || '"') IS NOT 'text' OR 空か(o ->> ('$."' || x.column1 || '"')));
INSERT INTO 外れ SELECT 場, '根拠が「テストケースの手順を、この e2e のパッケージではそのまま行えない」か「テストケースが画面の URL を決めていない」で始まらない', '根拠を「テストケースの手順を、この e2e のパッケージではそのまま行えない」か「テストケースが画面の URL を決めていない」で始め、そのあとに理由を括弧で添える'
  FROM 組 WHERE n = '実行しない行の提案' AND json_type(o, '$."根拠"') IS 'text' AND NOT 空か(o ->> '$."根拠"') AND NOT EXISTS (SELECT 1 FROM 根拠の頭 WHERE substr(o ->> '$."根拠"', 1, length(s)) = s);
CREATE TABLE 部 AS SELECT '部品[' || k || '](' || coalesce(o ->> '$."パス"', 'パスなし') || ')' AS 場, o, o ->> '$."パス"' AS p FROM 行 WHERE n = '部品';
INSERT INTO 外れ SELECT 場, 'パス「' || coalesce(p, 'undefined') || '」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない', 'パスを、このスキルが改造してよいプロジェクトの部品の、e2e のフォルダからのパスにする'
  FROM 部 WHERE NOT EXISTS (SELECT 1 FROM f, json_each(f.j, '$."置き場"') x WHERE x.value ->> '$."パス"' = p AND x.value ->> '$."書部"');
INSERT INTO 外れ SELECT 場, '全文の頭の 5 行に、持ち主の行「' || (f.j ->> '$."持ち主の行"') || '」がない', '頭の持ち主の行を残して改造した全文にする' FROM 部, f
  WHERE NOT EXISTS (SELECT 1 FROM json_each(分ける(CASE WHEN json_type(o, '$."全文"') = 'text' THEN o ->> '$."全文"' ELSE '' END, '\r?\n')) x WHERE x.key < 5 AND 刈る(x.value) = f.j ->> '$."持ち主の行"');
INSERT INTO 外れ SELECT 場, '何を調べて書いたかが空でない 1 行でない', '何を調べて書いたかを 1 行で書く' FROM 部
  WHERE json_type(o, '$."何を調べて書いたか"') IS NOT 'text' OR 空か(o ->> '$."何を調べて書いたか"') OR 刈る(o ->> '$."何を調べて書いたか"') REGEXP '\r?\n';
-- 戻ったときが false のときは、全部の行が、テストのファイルか実行しない行のどちらか 1 つにある
CREATE TABLE 初 AS SELECT j FROM 中 WHERE json_type(j, '$."戻ったとき"') = 'false';
CREATE TABLE 数え AS SELECT id, EXISTS (SELECT 1 FROM 組 WHERE n = 'テストのファイル' AND 組.id = ids.id) + EXISTS (SELECT 1 FROM 飛 WHERE 飛.id = ids.id) AS c FROM ids, 初;
INSERT INTO 外れ SELECT '元のテストケースの JSON の行(' || id || ')', CASE c WHEN 0 THEN 'テストのファイルにも実行しない行にもない' ELSE 'テストのファイルと実行しない行の両方にある' END,
  CASE c WHEN 0 THEN 'その行のテストのファイルを追加するか、実行しない行に入れる' ELSE 'どちらか 1 つにする' END FROM 数え WHERE c <> 1;
INSERT INTO 外れ SELECT '部品', '戻ったときが false なのに、部品が 0 件でない', '部品を [] にする(部品は step 3-15 から戻ったときだけ持つ)' FROM 初 WHERE EXISTS (SELECT 1 FROM 行 WHERE n = '部品');
-- 実行しない行: 計画の今の欄「保留にした行」(「呼び名の対応が無い」はこの実行が決め直すので除く)と案の欄「保留にした行」、仮の番号の行、提案の根拠
CREATE TABLE 保 AS SELECT 刈る(x.value ->> '$.ID') AS id FROM 初, f, json_each(f.j, '$."計画の保留"') x
    WHERE json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text' AND 刈る(x.value ->> '$."理由"') <> '' AND substr(刈る(x.value ->> '$."理由"'), 1, 10) <> '呼び名の対応が無い'
  UNION SELECT 刈る(o ->> '$.ID') FROM 組, 初 WHERE n = '保留にした行' AND json_type(o, '$.ID') IS 'text' AND json_type(o, '$."理由"') IS 'text' AND NOT 空か(o ->> '$."理由"');
CREATE TABLE 仮 AS SELECT x.value AS id FROM 初, f, json_each(f.j, '$."仮"') x;
CREATE TABLE 案の根拠 AS SELECT x.value ->> '$.ID' AS id, min(x.key) AS k, x.value ->> '$."根拠"' AS 根 FROM 初, f, json_each(f.j, '$."提案"') x
  WHERE EXISTS (SELECT 1 FROM 根拠の頭 WHERE substr(x.value ->> '$."根拠"', 1, length(s)) = s) GROUP BY 1;
CREATE TABLE 残 AS SELECT id FROM ids, 初 WHERE id NOT IN (SELECT id FROM 飛 WHERE id IS NOT NULL);
INSERT INTO 外れ SELECT '保留にした行(' || id || ')', '欄「保留にした行」にあるのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す' FROM 残 WHERE id IN (SELECT id FROM 保);
INSERT INTO 外れ SELECT '元のテストケースの JSON の行(' || id || ')', '前提条件の「だれ:」の呼び名か「データ:」が仮の番号を持つのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す' FROM 残 WHERE id NOT IN (SELECT id FROM 保) AND id IN (SELECT id FROM 仮);
INSERT INTO 外れ SELECT '突き合わせの提案(' || 残.id || ')', '表「テストケースの修正の提案」の根拠が「' || (SELECT s FROM 根拠の頭 WHERE substr(根, 1, length(s)) = s) || '」で始まる行を持つのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す'
  FROM 残 JOIN 案の根拠 ON 案の根拠.id = 残.id WHERE 残.id NOT IN (SELECT id FROM 保) AND 残.id NOT IN (SELECT id FROM 仮);
INSERT INTO 外れ SELECT '決まらない', '決まらない: ' || coalesce(o ->> '$.ID', '[' || k || ']') || '(' || coalesce(o ->> '$."理由"', '理由なし') || ')', 'その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する' FROM 行 WHERE n = '決まらない';
-- 理由は「中身(直し方: …)」、直し方は、ユーザーが次にすること
CREATE VIEW 次(次の手) AS SELECT '標準出力の JSON の欄「問題」の「場所」と「理由」が指す箇所を、テストケースの JSON と突き合わせとテストデータの計画で確かめ、テストのファイルの案を直してから、もう一度実行する。決まらない行は、その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '案', '案の JSON がオブジェクトでない', 'step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する', 2 FROM d WHERE t <> 'object'
  UNION ALL SELECT '工程', '欄「工程」が、区切りの字を持たない文字の値でない(直し方: 欄「工程」に、確定した依頼の工程を書く)', 次の手, 1 FROM d, 工, 次 WHERE t = 'object' AND NOT ok
  UNION ALL SELECT 'テストケース', (f.j ->> '$."場所のファイル"') || ' か、それが指す元のテストケースの JSON を読めない(' || (f.j ->> '$."IDの誤り"') || ')', 'e2e のフォルダと案の JSON の工程を確かめてから、もう一度実行する', 2 FROM f, 工 WHERE ok AND json_type(f.j, '$."IDの誤り"') = 'text'
  UNION ALL SELECT '突き合わせ', f.j ->> '$."突き合わせの誤り"', 'setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する', 2 FROM f, 工 WHERE ok AND json_type(f.j, '$."突き合わせの誤り"') = 'text'
  UNION ALL SELECT 場所, 理由 || '(直し方: ' || 直し方 || ')', 次の手, 1 FROM 外れ, 次;
CREATE VIEW 知らせ(文) AS SELECT '合格: テストのファイル ' || json_array_length(j, '$."テストのファイル"') || ' 件、部品 ' || json_array_length(j, '$."部品"') || ' 件、実行しない行 ' || json_array_length(j, '$."実行しない行"') || ' 件、実行しない行の提案 ' || json_array_length(j, '$."実行しない行の提案"') || ' 件(' || (SELECT パス FROM ファイル WHERE 名前 = '案') || ')'
  FROM 中 WHERE NOT EXISTS (SELECT 1 FROM 問題);
-- ■ テストのファイルを消す.sql
-- 「上書きと削除の一覧」の削除の件(この工程の試しのファイル work/.e2e/try-files/試し-<工程>-<ID>.e2e.ts と、cases/<工程>/<工程>-<ID>.e2e.ts のテストのファイル)を消す(step 3-8)
-- 入力は 消す工程:=<工程> 消す1:=<消すパス> 消す2:=<消すパス>…(<e2e のフォルダ> をカレントのフォルダにして実行する)。--事実 e2e-facts.mjs を付ける
-- 終了コード: 0 はすべて消した(はじめからないパスも消したとする。try-files の直下の「試し-」で始まる、.e2e.ts のファイルでない物は、消さずに「案内: 」の行を出す)。1 は普通のファイルでないパスか消せないパスがある。2 は呼び出しの誤り(消すパスが受ける形でない)。断るときは何も消さない
-- 消すのは、下の 2 つのフォルダの直下の普通のファイルだけ(フォルダとリンクは消さない)
-- 消してよい: {"フォルダ": "cases/{消す工程}", "名前": "{消す工程}-*.e2e.ts"}
-- 消してよい: {"フォルダ": "work/.e2e/try-files", "名前": "試し-*.e2e.ts"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '消す工程'), '') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余;
-- 消すパスは、値の 消す<番号> を番号の順に並べる。工程の名前が受ける形でないときは、パスを調べない
CREATE TABLE 引 AS SELECT row_number() OVER (ORDER BY CAST(substr(名前, 3) AS INTEGER), 値.rowid) AS i, 値 AS p FROM 値, a WHERE regexp('^消す\d+$', 名前)
  AND s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.';
-- 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを消さないため
CREATE TABLE 呼 AS SELECT s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.' AND 余 = 0 AND EXISTS (SELECT 1 FROM 引) AS ok FROM a;
-- パスごとの事実。種の「ほか」は、普通のファイルでもフォルダでもリンクでもないもの(FIFO など)。途は、途中のフォルダがリンクで、消してよいフォルダの外を指せること
CREATE TABLE 事 AS SELECT i, p, rtrim(p, '/') AS q,
  CASE WHEN リンクか(coalesce(nullif(rtrim(p, '/'), ''), p)) THEN 'リンク' WHEN ファイルか(coalesce(nullif(rtrim(p, '/'), ''), p)) THEN 'ファイル'
    WHEN フォルダか(coalesce(nullif(rtrim(p, '/'), ''), p)) THEN 'フォルダ' WHEN 実体(coalesce(nullif(rtrim(p, '/'), ''), p)) IS NOT NULL THEN 'ほか' ELSE 'ない' END AS 種,
  実体(p) IS NOT NULL AS 在, フォルダか(rtrim(p, '/')) AS 指フ,
  coalesce(実体(親(解く(p))) <> CASE WHEN substr(親(解く(p)), 1, length(解く('.'))) = 解く('.') THEN 実体('.') || substr(親(解く(p)), length(解く('.')) + 1) ELSE 親(解く(p)) END, 0) AS 途,
  'work/.e2e/try-files/' AS 試, 'cases/' || s || '/' || s || '-' AS 頭 FROM 引, a;
-- 試しのファイルの持ち主の工程。名前の「試し-」と拡張子の間が <工程>-<ID> のときはその工程、ほかは本文のテスト名「試し <工程>-<ID>」で ID が同じ工程が 1 つのときだけ
CREATE TABLE 間 AS SELECT i, p, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', substr(p, length(試) + 1)) ->> 0 AS 名 FROM 事 WHERE substr(p, 1, length(試)) = 試;
-- 本文は事実 試しの本文 から読む(全文() は NUL で字が切れるので使わない)
CREATE TABLE 本 AS SELECT i, 名, t.value AS t FROM 間, ファイル f, json_each(f.中身) t WHERE f.名前 = '試しの本文' AND t.key = p AND 名 IS NOT NULL AND NOT regexp('^(単体|結合|総合)-.+$', 名);
CREATE TABLE 持 AS SELECT i, substr(名, 1, 2) AS 主 FROM 間 WHERE regexp('^(単体|結合|総合)-.+$', 名)
  UNION ALL SELECT i, min(w.column1) FROM 本, (VALUES ('単体'), ('結合'), ('総合')) w
    WHERE EXISTS (SELECT 1 FROM json_each(全部の語('[''"`]試し ' || w.column1 || '-([^\s''"`()]+)', t)) m WHERE m.value = 本.名) GROUP BY i HAVING count(*) = 1;
CREATE TABLE r AS SELECT 事.*, 持.主 FROM 事 LEFT JOIN 持 USING (i);
-- try-files の直下の「試し-」で始まるもののうち、.e2e.ts のファイルでないもの(ほかの拡張子のファイルとフォルダ)は、消さずに案内する
CREATE TABLE c AS SELECT i, p, 種, 途, 主, 在,
  substr(q, 1, length(試) + 3) = 試 || '試し-' AND instr(substr(q, length(試) + 1), '/') = 0 AND instr(substr(q, length(試) + 1), char(92)) = 0
    AND (NOT (substr(q, -7) = '.e2e.ts' AND length(q) - length(試) > 10) OR 指フ) AS 案内,
  substr(p, 1, length(試) + 3) = 試 || '試し-' AND instr(substr(p, length(試) + 1), '/') = 0 AND instr(substr(p, length(試) + 1), char(92)) = 0
    AND substr(p, -7) = '.e2e.ts' AND length(p) - length(試) > 10 AS 試し,
  substr(p, 1, length(頭)) = 頭 AND instr(substr(p, length(頭) + 1), '/') = 0 AND instr(substr(p, length(頭) + 1), char(92)) = 0
    AND substr(p, -7) = '.e2e.ts' AND length(p) - length(頭) > 7 AS テスト, 試, 頭 FROM r;
-- 試しのファイルは、持ち主がこの工程のものだけを受ける。ないファイルは、名前がほかの工程のものでなければ、消したとする
CREATE TABLE 外 AS SELECT c.i, c.p FROM c, a WHERE NOT 案内 AND NOT テスト AND NOT (試し AND CASE WHEN 主 IS NOT NULL THEN 主 = a.s ELSE NOT 在 END);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', 'ファイルを消すスクリプトの呼び出しが誤っている(引数が <工程> と 1 つ以上の "<消すパス>" でない)。',
    'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/テストのファイルを消す.sql" --事実 e2e-facts.mjs 消す工程:=<工程> 消す1:="<消すパス>" 消す2:="<消すパス>"… を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。', 2 FROM 呼 WHERE NOT ok
  UNION ALL SELECT '形', '消すパス ' || (SELECT group_concat(p, '、' ORDER BY i) FROM 外) || ' が、この工程の試しのファイル ' || (SELECT 試 FROM c LIMIT 1) || '試し-' || s || '-<ID>.e2e.ts か、テストのファイル ' || (SELECT 頭 FROM c LIMIT 1) || '<ID>.e2e.ts の形でない。',
    '「上書きと削除の一覧」の削除の件のパスだけを渡して、もう一度実行する。', 2 FROM a, 呼 WHERE ok AND EXISTS (SELECT 1 FROM 外)
  UNION ALL SELECT '種類', (SELECT group_concat(p, '、' ORDER BY i) FROM c WHERE NOT 案内 AND (種 NOT IN ('ファイル', 'ない') OR 途)) || ' を消せない(普通のファイルでないか、途中のフォルダがリンクなので、何も消さない)。',
    'そのフォルダかリンクを確かめ、要らなければ自分で消すか e2e のフォルダの外に移してから、もう一度実行する。', 1 FROM 呼 WHERE ok AND EXISTS (SELECT 1 FROM c WHERE NOT 案内 AND (種 NOT IN ('ファイル', 'ない') OR 途));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT '案内: ' || p || ': 試しのファイルの形(試し-<工程>-<ID>.e2e.ts のファイル)でないので、消さない。要らなければ e2e のフォルダの外に移す' AS t FROM c WHERE 案内 ORDER BY i))
  UNION ALL SELECT '消す', (SELECT json_group_array(p) FROM (SELECT p FROM c WHERE NOT 案内 ORDER BY i))
  UNION ALL SELECT '消した表示', json_quote('消した: {先}')
  UNION ALL SELECT '消せない', json_object('理由', '{先} を消せない({コード})。', '次', 'そのパスの権限を確かめてから、もう一度実行する。', '終了', 1);
-- ■ テストケースの場所.sql
-- 場所のファイルが依頼のテストケースの JSON を指し、その JSON が決まった形を持つか(step 2-5)の合否
-- 入力は e2e:=、工程:=、テストケース:=(JSON のパス)
-- 先に: まとめ.sql/テストケースを読む.sql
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
  json_each(決まりの結果(スキル || '/scripts/shared/まとめ.sql/つながり.sql', json_object('一覧', json_object('中身', json(読み解く(全文(スキル || '/references/テストケースの JSON の形.つながり.json')))), '中身', json_object('中身', json(j))), 基.d) -> '$."問題"') p;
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
    'designing-black-box-test-cases でテストケースの JSON を作り直し(../共通/scripts/shared/まとめ.sql/テストケース.sql で確かめる)、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する', 1 FROM a, f, 呼び出し WHERE ok AND json_array_length(j, '$.外れ') > 0;
-- ■ テストケースを読む.sql
-- 場所のファイルが指すテストケースの JSON(か、道を直接渡した JSON)を読み、形の外れを出す。先頭の BOM は除いて読む。形は shared/まとめ.sql/テストケース.sql に確かめさせる
-- 使い方: 決まりの行「-- 先に: 決まり/まとめ.sql/テストケースを読む.sql」で読み、表「元を読む」に (置, 直, スキル) を 1 行入れる。置は場所のファイルの道(直を渡すときは NULL)
-- 表「元」の列: 道(テストケースの JSON の道)、j(中身)、置の理由(場所のファイルから道を得られない理由)、外れ(JSON を読めない理由か、形の外れの文の配列)
CREATE TABLE 元を読む(置 TEXT, 直 TEXT, スキル TEXT);
CREATE TABLE 元(置 TEXT, 道 TEXT, j TEXT, 置の理由 TEXT, 外れ TEXT);
CREATE VIEW 元の置 AS SELECT 置, 直, スキル, 全文(置) AS 置字, 読み解く(ltrim(全文(置), char(65279))) AS 置j FROM 元を読む;
CREATE VIEW 元の指 AS SELECT *, coalesce(直, CASE WHEN json_type(置j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(置j ->> '$."テストケースの JSON"'), '') END) AS 道 FROM 元の置;
CREATE VIEW 元の中 AS SELECT *, 全文(道) AS 字, 読み解く(ltrim(全文(道), char(65279))) AS j FROM 元の指;
CREATE TRIGGER 元を作る AFTER INSERT ON 元を読む BEGIN
  INSERT INTO 元 SELECT 置, 道, j,
    CASE WHEN 直 IS NOT NULL THEN NULL
      WHEN 置j IS NULL THEN 置 || ' を JSON として読めない(' || coalesce(読めない理由(置), JSONの誤り(置), 'ENOENT') || ')'
      WHEN 道 IS NULL THEN 置 || ' に、欄「テストケースの JSON」の値がない' END,
    CASE WHEN 道 IS NULL THEN NULL
      WHEN j IS NULL THEN json_array(道 || ' を JSON として読めない(' || coalesce(読めない理由(道), JSONの誤り(道), 'ENOENT') || ')')
      ELSE 決まりの結果(スキル || '/scripts/shared/まとめ.sql/テストケース.sql', json_object('元', json_object('中身', json(j)), '元のパス', json_object('値', 道), 'スキルのフォルダ', json_object('値', スキル)), '.') -> '$."出す物"."行"' END
  FROM 元の中;
END;
-- ■ 上書きと削除の一覧.sql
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
-- 戻っていないときは、場所のファイルが指す元のテストケースの JSON の ID を読む。形は shared/まとめ.sql/テストケース.sql に確かめさせる。先頭の BOM は除いて読む
CREATE TABLE 置1 AS SELECT *, 場 || 'テストケースの場所.json' AS 置 FROM 進 WHERE NOT 戻;
CREATE TABLE 置2 AS SELECT *, 全文(置) AS 置字, 読み解く(ltrim(全文(置), char(65279))) AS 置j FROM 置1;
CREATE TABLE 指 AS SELECT *, CASE WHEN json_type(置j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(置j ->> '$."テストケースの JSON"'), '') END AS 元道 FROM 置2;
CREATE TABLE 元 AS SELECT *, 全文(元道) AS 元字, 読み解く(ltrim(全文(元道), char(65279))) AS 元j FROM 指;
CREATE TABLE 形外 AS SELECT (SELECT x.value FROM json_each(決まりの結果(スキル || '/scripts/shared/まとめ.sql/テストケース.sql', json_object('元', json_object('中身', json(元j)), '元のパス', json_object('値', 元道), 'スキルのフォルダ', json_object('値', スキル)), '.') -> '$."出す物"."行"') x ORDER BY x.key LIMIT 1) AS 初 FROM 元 WHERE 元j IS NOT NULL;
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
INSERT INTO 文 VALUES ('step 3-1 で、テストのファイルの案を書き直し、決まり/まとめ.sql/テストのファイルの案.sql で確かめてから、もう一度実行する。');
CREATE TABLE 誤(順 INTEGER, 理 TEXT, 次 TEXT);
INSERT INTO 誤 SELECT 1, '上書きか消すファイルを探すスクリプトの呼び出しが誤っている(引数が <工程> と "<案の JSON>" の 2 つでない)。',
  'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/上書きと削除の一覧.sql" 工程:=<工程> 案ファイル:="<案の JSON>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。' FROM 呼 WHERE NOT ok;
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
-- ■ 上書きの判定.sql
-- e2e-write.mjs cases compare(step 3-2、5-9)の、上書きするテスト準備のファイルの一覧と終了コード。入力: 候補(書く候補ごとの {path, exists, same}。same は、今の中身と書く中身が伏せた形で同じか)、置き場({lib, match, plan}。lib/ と、突き合わせと、テストデータの計画のパス)
-- 上書きは、テスト準備のファイル(lib/ の下、突き合わせ、テストデータの計画)のうち、今あって中身が違う物。1 件以上あれば終了コード 4
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('候補'), ('置き場');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE TABLE 上 AS SELECT x.key AS k, x.value ->> 'path' AS p FROM ファイル c, ファイル w, json_each(c.中身) x
  WHERE c.名前 = '候補' AND w.名前 = '置き場' AND (x.value ->> 'exists') AND NOT (x.value ->> 'same')
    AND (substr(x.value ->> 'path', 1, length(w.中身 ->> 'lib')) = w.中身 ->> 'lib' OR x.value ->> 'path' IN (w.中身 ->> 'match', w.中身 ->> 'plan'));
CREATE VIEW 出す物(名前, 中身) AS SELECT '上書き', (SELECT json_group_array(p ORDER BY k) FROM 上) UNION ALL SELECT '終了', (SELECT iif(count(*) > 0, 4, 0) FROM 上);
-- ■ 仕分けの案.sql
-- 分類の案(step 5-2)と直し方の案(step 5-8)の合否。テストケースの ID と置き場に当たるかは 決まり/まとめ.sql/案の事実.sql が出す
-- 入力は 案(結果の JSON)、種類:=(classify か fix)、e2e:=(e2e のフォルダ)
-- 先に: まとめ.sql/テストケースを読む.sql
-- 先に: ../../../共通/scripts/準備の検査/まとめ.sql/表の形.sql
-- 先に: まとめ.sql/案の事実.sql
-- 2 つ以上の step が使う理由: AI の結果の確かめ
-- 案内: {"名": ["案"], "読めない": "結果の JSON を書く step で、リファレンス references/仕分けの JSON の形.md の形の JSON を書き直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
-- 先頭に BOM を持つ案は、決まりが ID を 0 件と読み違えないように、渡っていない入力として中止にする
INSERT INTO 要る入力 SELECT '案(BOM なし)', CASE WHEN (SELECT 値 FROM 値 WHERE 名前 = '種類') = 'fix' THEN '直し方の案' ELSE '分類の案' END || 'が確かめに合わない(呼び出しの誤り: ' || パス || ' を JSON として読めない(' || replace(JSONの誤り(パス), char(10), ' ') || ')' || ')。', '標準エラーの行が指す根拠のファイルか、場所のファイル `cases/<工程>/テストケースの場所.json` が指す元のテストケースの JSON を直してから、もう一度実行する。' FROM ファイル WHERE 名前 = '案' AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '案' AND substr(全文(パス), 1, 1) = char(65279));
INSERT INTO 要る入力 SELECT column1, '呼び出しの誤り: 引数が足りない(案= と 種類:= と e2e:= の 3 つがそろっていない)', '案="<案の JSON>" 種類:=<classify か fix> e2e:="<e2e のフォルダ>" の形で、もう一度実行する' FROM (VALUES ('案'), ('種類'), ('e2e'));
CREATE TABLE d AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '案';
CREATE TABLE f AS SELECT coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '事実'), '{}') AS j;
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '種類') AS m, (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e;
CREATE TABLE 前 AS SELECT (a.m IN ('classify', 'fix')) AS 種, coalesce(d.t = 'object' AND json_type(d.j, '$."工程"') IS 'text' AND NOT 空か(d.j ->> '$."工程"'), 0) AS 工 FROM a, d;
CREATE TABLE 中 AS SELECT d.j, a.m, d.j ->> '$."工程"' AS s FROM d, a, 前, f WHERE 前.種 AND 前.工 AND json_type(f.j, '$."IDの誤り"') IS NULL;
CREATE TABLE ids AS SELECT x.value AS id FROM 中, f, json_each(f.j, '$.ID') x;
CREATE TABLE 置 AS SELECT x.value ->> '$."パス"' AS p, x.value ->> '$."場"' AS 場, x.value ->> '$."書"' AS 書, x.value ->> '$."書部"' AS 書部 FROM f, json_each(f.j, '$."置き場"') x GROUP BY 1;
CREATE TABLE 分 AS SELECT key AS i, value AS v FROM json_each('["コードの誤り","準備の不足","時々落ちる","アプリの不具合","保留(テストケースの修正の提案)","保留(設計書への質問)"]');
CREATE TABLE 点 AS SELECT key AS i, value AS v FROM json_each('["操作する人","事前データと場面","手順のとおり","確かめる文"]');
CREATE TABLE 外れ(場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT '行', '欄「行」が配列でない', '落ちたテスト 1 件ごとの組を、欄「行」の配列に並べる' FROM 中 WHERE m = 'classify' AND json_type(j, '$."行"') IS NOT 'array';
INSERT INTO 外れ SELECT x.column1, '欄「' || x.column1 || '」が配列でない', x.column2 FROM 中, (VALUES ('直すファイル', '直すファイルを { パス, ID, 根拠, 全文 } の配列にする(0 件のときは [])'), ('追加する提案', '追加する提案を { ID, 元の文, 直す案, 根拠 } の配列にする(0 件のときは [])'),
  ('改造した部品', '改造した部品を { パス, 何を調べて書いたか } の配列にする(0 件のときは [])'), ('仕分けの行', '今回追加する仕分けの行を、仕分けの表の 11 列の欄を持つ組の配列にする')) x WHERE m = 'fix' AND json_type(j, '$."' || x.column1 || '"') IS NOT 'array';
CREATE TABLE 欄(m TEXT, n TEXT);
INSERT INTO 欄 VALUES ('classify', '行'), ('fix', '直すファイル'), ('fix', '追加する提案'), ('fix', '改造した部品'), ('fix', '仕分けの行');
CREATE TABLE 行 AS SELECT 欄.n, x.key AS k, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 中 JOIN 欄 ON 欄.m = 中.m, json_each(CASE WHEN json_type(中.j, '$."' || 欄.n || '"') = 'array' THEN 中.j -> ('$."' || 欄.n || '"') ELSE '[]' END) x;
CREATE TABLE 組 AS SELECT n, k, o, o ->> '$.ID' AS id, o ->> '$."パス"' AS p,
  n || '[' || k || '](' || CASE WHEN n IN ('直すファイル', '改造した部品') THEN coalesce(o ->> '$."パス"', 'パスなし') ELSE coalesce(o ->> '$.ID', 'ID なし') END || ')' AS 所 FROM 行;
INSERT INTO 外れ SELECT 所, 'ID「' || coalesce(id, 'undefined') || '」が元のテストケースの JSON の欄「ID」にない', 'ID を、元のテストケースの JSON の欄「ID」の値にする' FROM 組 WHERE n IN ('行', '仕分けの行') AND (id IS NULL OR id NOT IN (SELECT id FROM ids));
INSERT INTO 外れ SELECT 所, '落ちた実行が work/results/ で始まるパスでない', '落ちた実行を、実行の結果の要約の output のパスにする' FROM 組 WHERE n = '行'
  AND (json_type(o, '$."落ちた実行"') IS NOT 'text' OR substr(o ->> '$."落ちた実行"', 1, 13) <> 'work/results/' OR instr('/' || (o ->> '$."落ちた実行"') || '/', '/../'));
INSERT INTO 外れ SELECT 所, '分類「' || coalesce(o ->> '$."分類"', 'undefined') || '」が ' || (SELECT group_concat(v, '、') FROM 分) || ' のどれでもない', '分類を、' || (SELECT group_concat(v, '、') FROM 分) || ' のどれかにする'
  FROM 組 WHERE n IN ('行', '仕分けの行') AND (o ->> '$."分類"' IS NULL OR o ->> '$."分類"' NOT IN (SELECT v FROM 分));
INSERT INTO 外れ SELECT 所, '原因がない', '原因に、アプリの動作か、落ちたときに画面で起きたことを書く' FROM 組 WHERE n = '行' AND (json_type(o, '$."原因"') IS NOT 'text' OR 空か(o ->> '$."原因"'));
CREATE TABLE 印 AS SELECT 組.k, 組.所, 点.v AS 点, (組.o -> '$."4 点の点検"') ->> ('$."' || 点.v || '"') AS 印 FROM 組, 点 WHERE 組.n = '行';
INSERT INTO 外れ SELECT 所, '4 点の点検の「' || 点 || '」が 通った、外れた、見ていない のどれでもない', '「' || 点 || '」を、通った、外れた、見ていない のどれかにする' FROM 印 WHERE 印 IS NULL OR 印 NOT IN ('通った', '外れた', '見ていない');
INSERT INTO 外れ SELECT 所, '分類がアプリの不具合なのに、4 点の点検に「通った」でない点がある', '4 点がすべて通ったときだけ、アプリの不具合にする' FROM 組 WHERE n = '行' AND o ->> '$."分類"' = 'アプリの不具合' AND EXISTS (SELECT 1 FROM 印 WHERE 印.k = 組.k AND 印.印 IS NOT '通った');
INSERT INTO 外れ SELECT 所, '分類が' || (o ->> '$."分類"') || 'なのに、4 点の点検に「外れた」点がない', '外れた点を点検の結果に書くか、分類を見直す' FROM 組 WHERE n = '行' AND o ->> '$."分類"' IN ('コードの誤り', '準備の不足') AND NOT EXISTS (SELECT 1 FROM 印 WHERE 印.k = 組.k AND 印.印 = '外れた');
INSERT INTO 外れ SELECT 所, '提案が、元の文、直す案、根拠の 3 つを持たない', '提案を { 元の文, 直す案, 根拠 } にするか、突き合わせに同じ行があるときは null にする' FROM 組 WHERE n = '行' AND o ->> '$."分類"' = '保留(テストケースの修正の提案)' AND json_type(o, '$."提案"') IS NOT 'null'
  AND EXISTS (SELECT 1 FROM (VALUES ('元の文'), ('直す案'), ('根拠')) x WHERE json_type(o, '$."提案"."' || x.column1 || '"') IS NOT 'text' OR 空か(o ->> ('$."提案"."' || x.column1 || '"')));
INSERT INTO 外れ SELECT 所, '分類が保留(テストケースの修正の提案)でないのに、提案が null でない', '提案を null にする' FROM 組 WHERE n = '行' AND o ->> '$."分類"' IS NOT '保留(テストケースの修正の提案)' AND json_type(o, '$."提案"') IS NOT 'null';
CREATE TABLE 文 AS SELECT 所, o, (o -> '$."4 点の点検"') ->> '$."確かめる文"' AS 印 FROM 組 WHERE n = '行';
INSERT INTO 外れ SELECT 所, '確かめる文が外れたのに、変える前の確かめる文か、照らした期待結果の番号(数字の字)がない', '落ちた expect の文と、それが確かめる期待結果の番号を書く' FROM 文 WHERE 印 = '外れた'
  AND (json_type(o, '$."変える前の確かめる文"') IS NOT 'text' OR 空か(o ->> '$."変える前の確かめる文"') OR json_type(o, '$."照らした期待結果の番号"') IS NOT 'text' OR (o ->> '$."照らした期待結果の番号"') = '' OR (o ->> '$."照らした期待結果の番号"') GLOB '*[^0-9]*');
INSERT INTO 外れ SELECT 所, '確かめる文が外れていないのに、変える前の確かめる文か、照らした期待結果の番号が null でない', '2 つを null にする' FROM 文 WHERE 印 IS NOT '外れた'
  AND (json_type(o, '$."変える前の確かめる文"') IS NOT 'null' OR json_type(o, '$."照らした期待結果の番号"') IS NOT 'null');
CREATE VIEW 不具合 AS SELECT json_group_array(id) AS s, group_concat(coalesce(id, ''), '、') AS 並 FROM (SELECT id FROM 組 WHERE n = '行' AND o ->> '$."分類"' = 'アプリの不具合' ORDER BY id);
CREATE VIEW 判定 AS SELECT CASE WHEN json_type(j, '$."判定にかける行"') = 'array' THEN (SELECT json_group_array(value) FROM (SELECT value FROM json_each(j, '$."判定にかける行"') ORDER BY value)) END AS s,
  (SELECT group_concat(value, '、') FROM (SELECT value FROM json_each(CASE WHEN json_type(j, '$."判定にかける行"') = 'array' THEN j -> '$."判定にかける行"' ELSE '[]' END) ORDER BY value)) AS 並 FROM 中 WHERE m = 'classify' AND json_type(j, '$."行"') = 'array';
INSERT INTO 外れ SELECT '判定にかける行', '判定にかける行(' || CASE WHEN 判定.s IS NULL THEN '配列でない' ELSE coalesce(nullif(判定.並, ''), 'なし') END || ')が、分類がアプリの不具合の行の ID(' || coalesce(nullif(不具合.並, ''), 'なし') || ')と同じでない',
  '判定にかける行を、分類がアプリの不具合の行の ID の配列にする' FROM 判定, 不具合 WHERE 判定.s IS NOT 不具合.s;
INSERT INTO 外れ SELECT 所, 'パス「' || coalesce(p, 'undefined') || '」が、定義 ../共通/assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない', 'パスを、e2e のフォルダからの相対のパスで、このスキルが作るか書き換える置き場にする'
  FROM 組 WHERE n = '直すファイル' AND NOT EXISTS (SELECT 1 FROM 置 WHERE 置.p = 組.p AND 置.書);
INSERT INTO 外れ SELECT 所, 'パス「' || 組.p || '」は突き合わせか仕分けなので、直すファイルに入れられない', '突き合わせに追加する行は欄「追加する提案」に、仕分けに追加する行は欄「仕分けの行」に書き、このパスを直すファイルから外す'
  FROM 組 JOIN 置 ON 置.p = 組.p WHERE 組.n = '直すファイル' AND 置.書 AND 置.場 IN ('cases/<工程>/突き合わせ.json', 'cases/<工程>/仕分け.json');
INSERT INTO 外れ SELECT 所, 'パス「' || 組.p || '」が、テストのファイル、lib/ の部品、テストデータの計画のどれでもない', 'パスを、cases/<工程>/<工程>-<ID>.e2e.ts か、lib/ の部品か、cases/<工程>/テストデータの計画.json にする'
  FROM 組 JOIN 置 ON 置.p = 組.p WHERE 組.n = '直すファイル' AND 置.書 AND 置.場 NOT IN ('cases/<工程>/突き合わせ.json', 'cases/<工程>/仕分け.json', 'cases/<工程>/<工程>-<ID>.e2e.ts', 'cases/<工程>/テストデータの計画.json') AND substr(置.場, 1, 4) <> 'lib/';
INSERT INTO 外れ SELECT 所, 'ID が、元のテストケースの JSON の欄「ID」の値の 1 件以上の配列でない', 'ID を、そのファイルを直す理由の行の ID の配列にする' FROM 組 WHERE n = '直すファイル'
  AND CASE WHEN json_type(o, '$.ID') IS NOT 'array' OR json_array_length(o, '$.ID') = 0 THEN 1 ELSE EXISTS (SELECT 1 FROM json_each(o, '$.ID') x WHERE x.value IS NULL OR x.value NOT IN (SELECT id FROM ids)) END;
INSERT INTO 外れ SELECT 所, '全文が空でない文字でない', '全文に、そのファイルに書く中身の全文を書く' FROM 組 WHERE n = '直すファイル' AND (json_type(o, '$."全文"') IS NOT 'text' OR 空か(o ->> '$."全文"'));
-- 根拠の行の引用(分類の案の行と、直すファイル)
CREATE TABLE 束 AS SELECT 所, o FROM 組 WHERE n IN ('行', '直すファイル');
INSERT INTO 外れ SELECT 所, '根拠が 1 件もない', '確かめた場所を { file, line, quote } の配列で 1 件以上書く' FROM 束 WHERE json_type(o, '$."根拠"') IS NOT 'array' OR json_array_length(o, '$."根拠"') = 0;
CREATE TABLE 引 AS SELECT 束.所 || '.根拠[' || x.key || ']' AS 場, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v
  FROM 束, json_each(CASE WHEN json_type(束.o, '$."根拠"') = 'array' THEN 束.o -> '$."根拠"' ELSE '[]' END) x;
CREATE TABLE 形 AS SELECT 場, v ->> '$.file' AS file, v ->> '$.line' AS line, v ->> '$.quote' AS quote,
    coalesce(json_type(v, '$.file') IS 'text' AND NOT 空か(v ->> '$.file') AND json_type(v, '$.line') IN ('integer', 'real') AND v ->> '$.line' >= 1 AND v ->> '$.line' = CAST(v ->> '$.line' AS INTEGER) AND json_type(v, '$.quote') IS 'text' AND NOT 空か(v ->> '$.quote'), 0) AS ok FROM 引;
INSERT INTO 外れ SELECT 場, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(1 以上の整数)と、その行にある字 quote の 3 つにする' FROM 形 WHERE NOT ok;
CREATE TABLE 先 AS SELECT 場, file, CAST(line AS INTEGER) AS line, quote,
    CASE WHEN ファイルか(つなぐ(a.e, file)) THEN つなぐ(a.e, file) WHEN ファイルか(つなぐ(親(解く(a.e)), file)) THEN つなぐ(親(解く(a.e)), file) END AS 実 FROM 形, a WHERE ok;
INSERT INTO 外れ SELECT 場, '根拠のファイル ' || file || ' がない', 'file を、e2e のフォルダかアプリのリポジトリからのパスで、あるファイルにする' FROM 先 WHERE 実 IS NULL;
INSERT INTO 外れ SELECT 場, file || ' に ' || line || ' 行目がない', 'line を、' || file || ' の行の数以下にする' FROM 先 WHERE 実 IS NOT NULL AND 行の文(実, line) IS NULL;
CREATE TABLE 片 AS SELECT 先.場, row_number() OVER (PARTITION BY 先.場 ORDER BY x.key) AS n, x.value AS p FROM 先, json_each(分ける(先.quote, '<パスワードの字>')) x WHERE x.value <> '';
CREATE TABLE 進 AS WITH RECURSIVE r(場, n, 残り) AS (
    SELECT 場, 0, 行の文(実, line) FROM 先 WHERE 実 IS NOT NULL AND 行の文(実, line) IS NOT NULL
    UNION ALL SELECT r.場, r.n + 1, substr(r.残り, instr(r.残り, 片.p) + length(片.p)) FROM r JOIN 片 ON 片.場 = r.場 AND 片.n = r.n + 1 WHERE instr(r.残り, 片.p) > 0)
  SELECT 場, max(n) AS n FROM r GROUP BY 場;
INSERT INTO 外れ SELECT 場, file || ' の ' || line || ' 行目が、引用「' || quote || '」を持たない', 'quote を、' || file || ' の ' || line || ' 行目にある 2 字以上の字にするか、line を、引用がある行にする'
  FROM 先 JOIN 進 USING (場) WHERE 進.n < (SELECT count(*) FROM 片 WHERE 片.場 = 先.場)
    OR (SELECT length(coalesce(group_concat(p, ''), '')) < 2 AND coalesce(unicode(group_concat(p, '')), 0) <= 65535 FROM 片 WHERE 片.場 = 先.場);
CREATE TABLE 提欄 AS SELECT key AS i, value AS c FROM json_each('["ID","元の文","直す案","根拠"]');
CREATE TABLE 欠 AS SELECT 組.所, group_concat(提欄.c, '、') AS 並 FROM 組, 提欄 WHERE 組.n = '追加する提案' AND (json_type(組.o, '$."' || 提欄.c || '"') IS NOT 'text' OR 空か(組.o ->> ('$."' || 提欄.c || '"'))) GROUP BY 組.所;
INSERT INTO 外れ SELECT 所, '欄 ' || 並 || ' が空でない文字でない', 'ID、元の文、直す案、根拠の 4 つを、空でない文字にする' FROM 欠;
INSERT INTO 外れ SELECT 所, 'ID「' || id || '」が元のテストケースの JSON の欄「ID」にない', 'ID を、元のテストケースの JSON の欄「ID」の値にする' FROM 組 WHERE n = '追加する提案' AND json_type(o, '$.ID') IS 'text' AND NOT 空か(id) AND id NOT IN (SELECT id FROM ids);
INSERT INTO 外れ SELECT 所, 'パス「' || coalesce(p, 'undefined') || '」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない', 'パスを、このスキルが改造してよいプロジェクトの部品のパスにする'
  FROM 組 WHERE n = '改造した部品' AND NOT EXISTS (SELECT 1 FROM 置 WHERE 置.p = 組.p AND 置.書部);
INSERT INTO 外れ SELECT 所, 'パス「' || p || '」が、直すファイルにない', '改造した部品を、直すファイルにも入れる' FROM 組 WHERE n = '改造した部品' AND EXISTS (SELECT 1 FROM 置 WHERE 置.p = 組.p AND 置.書部) AND p NOT IN (SELECT p FROM 組 WHERE n = '直すファイル' AND p IS NOT NULL);
INSERT INTO 外れ SELECT 所, '何を調べて書いたかがない', '何を調べて書いたかを 1 行で書く' FROM 組 WHERE n = '改造した部品' AND (json_type(o, '$."何を調べて書いたか"') IS NOT 'text' OR 空か(o ->> '$."何を調べて書いたか"'));
INSERT INTO 外れ SELECT '直すファイル(' || 組.p || ')', 'プロジェクトの部品を直すのに、改造した部品にない', 'その部品を、改造した部品に { パス, 何を調べて書いたか } で追加する' FROM 組 JOIN 置 ON 置.p = 組.p
  WHERE 組.n = '直すファイル' AND 置.書部 AND 組.p NOT IN (SELECT p FROM 組 WHERE n = '改造した部品' AND p IS NOT NULL);
-- 仕分けの行
CREATE TABLE 列 AS SELECT x.key AS i, x.value AS c FROM f, json_each(f.j, '$."列"') x;
CREATE TABLE 空欄 AS SELECT 組.所, group_concat(列.c, '、') AS 並 FROM 組, 列 WHERE 組.n = '仕分けの行' AND (json_type(組.o, '$."' || 列.c || '"') IS NOT 'text' OR 空か(組.o ->> ('$."' || 列.c || '"'))) GROUP BY 組.所;
INSERT INTO 外れ SELECT 所, '欄 ' || 並 || ' が空でない文字でない', '仕分けの表の 11 列を、列の名前をそのまま欄の名前にして、空でない文字で書く(値のない列は「なし」)' FROM 空欄;
CREATE TABLE 仕 AS SELECT 所, o ->> '$."分類"' AS 類, o ->> '$."直したか"' AS 直, o ->> '$."直したファイル"' AS file,
  CASE WHEN o ->> '$."分類"' IN ('コードの誤り', '準備の不足', '時々落ちる') THEN 'はい' ELSE '不要' END AS want FROM 組 WHERE n = '仕分けの行' AND o ->> '$."分類"' IN (SELECT v FROM 分);
INSERT INTO 外れ SELECT 所, '分類が' || 類 || 'なのに、直したかが「' || coalesce(直, 'undefined') || '」', '直したかを「' || want || '」にする' FROM 仕 WHERE 直 IS NOT want;
INSERT INTO 外れ SELECT 所, '直したかが「不要」なのに、直したファイルが「なし」でない', '直したファイルを「なし」にする' FROM 仕 WHERE want = '不要' AND file IS NOT 'なし';
INSERT INTO 外れ SELECT 所, '直したファイル「' || coalesce(file, 'undefined') || '」が、直すファイルにない', '直したファイルを、直すファイルのパスのどれかにする' FROM 仕 WHERE want = 'はい' AND (file IS NULL OR file NOT IN (SELECT p FROM 組 WHERE n = '直すファイル' AND p IS NOT NULL));
-- 理由は「中身(直し方: …)」、直し方は、ユーザーが次にすること
CREATE VIEW 次(次の手) AS SELECT '標準出力の JSON の欄「問題」の「理由」が指す根拠のファイルか、場所のファイル `cases/' || coalesce((SELECT nullif(刈る(j ->> '$."工程"'), '') FROM d WHERE t = 'object' AND json_type(j, '$."工程"') = 'text'), '<工程>') || '/テストケースの場所.json` が指す元のテストケースの JSON を直してから、もう一度実行する';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 引数が足りないか、1 つ目が classify か fix でない。直し方: 種類:= を classify か fix にして実行し直す', 次の手, 2 FROM 前, 次 WHERE NOT 種
  UNION ALL SELECT '案', '呼び出しの誤り: ' || (SELECT パス FROM ファイル WHERE 名前 = '案') || ' に欄「工程」がない。直し方: 欄「工程」に、確定した依頼の工程を書く', 次の手, 2 FROM 前, 次 WHERE 種 AND NOT 工
  UNION ALL SELECT 'テストケース', iif(a.m = 'classify', '分類', '直し方') || 'の案が確かめに合わない: 呼び出しの誤り: 場所のファイルか、それが指す元のテストケースの JSON を読めない(' || (f.j ->> '$."IDの誤り"') || ')。直し方: e2e のフォルダと工程を確かめて実行し直す', 次の手, 2 FROM f, 前, 次, a WHERE 種 AND 工 AND json_type(f.j, '$."IDの誤り"') = 'text'
  UNION ALL SELECT 場所, iif(a.m = 'classify', '分類', '直し方') || 'の案が確かめに合わない: ' || 理由 || '(直し方: ' || 直し方 || ')', 次の手, 1 FROM 外れ, 次, a;
CREATE VIEW 知らせ(文) AS SELECT '合格: ' || m || ' ' || (SELECT パス FROM ファイル WHERE 名前 = '案') FROM 中 WHERE NOT EXISTS (SELECT 1 FROM 問題);
-- ■ 件数の答え.sql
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
-- ■ 保留の行.sql
-- 保留の行の確かめ(決まり/まとめ.sql/結果の書き出し.sql と 決まり/まとめ.sql/終わりの条件.sql が「先に」で読む)。保留の行は 4 点とも通る(役割か所属を決めていない提案を持つ保留(テストケースの修正の提案)の行だけは、1 点目が外れてもよい)。
-- 保留(テストケースの修正の提案)の行は、突き合わせ.json の提案に同じ ID の行を持つ。読む側が、表 保仕(仕分けの行)、保案(提案の ID と根拠)、保名(2 つのファイルの名前)に行を入れ、ビュー 保違 を読む
CREATE TABLE 保仕(n INTEGER, id TEXT, 分 TEXT, 点 TEXT);
CREATE TABLE 保案(id TEXT, 根拠 TEXT);
CREATE TABLE 保名(仕 TEXT, 突 TEXT);
CREATE VIEW 保違(n, k, 文) AS
  SELECT s.n, 1, x.仕 || ': ' || s.id || ': 分類が「' || s.分 || '」で、4 点の点検が「' || s.点 || '」' FROM 保仕 s, 保名 x
    WHERE s.分 GLOB '保留(*' AND s.点 <> '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った'
      AND NOT (s.分 = '保留(テストケースの修正の提案)' AND s.点 GLOB '操作する人 外れた、*'
        AND EXISTS (SELECT 1 FROM 保案 a WHERE a.id = s.id AND instr(a.根拠, 'テストケースが役割か所属を決めていない') = 1))
  UNION ALL SELECT s.n, 2, x.仕 || ': ' || s.id || ': 分類が保留(テストケースの修正の提案)で、' || x.突 || ' の欄「テストケースの修正の提案」にこの ID の行がない' FROM 保仕 s, 保名 x
    WHERE s.分 = '保留(テストケースの修正の提案)' AND NOT EXISTS (SELECT 1 FROM 保案 a WHERE a.id = s.id);
-- ■ 前の形.sql
-- e2e のフォルダ(実行した場所)が前の形の一式かを見分け、前の形のときは移す手順を出して終了 1(step 2-3)。ファイルの名前だけを見る
-- 入力は 定義=<../共通/assets/e2e-layout.json>
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT 中身 FROM ファイル WHERE 名前 = '定義') AS j, (SELECT 値 FROM 値 WHERE 名前 = '定義の誤り') AS 読;
CREATE TABLE 誤(順 INTEGER, m TEXT);
INSERT INTO 誤 SELECT 1, '決まり/まとめ.sql/前の形.sql に渡す引数は 定義= の 1 つだけ' FROM a WHERE 余 > 0;
INSERT INTO 誤 SELECT 2, '定義 ../共通/assets/e2e-layout.json を読めない: ' || coalesce(読, 'なし') FROM a WHERE j IS NULL;
INSERT INTO 誤 SELECT 3, '定義 ../共通/assets/e2e-layout.json が legacy と rootFiles を持たない' FROM a WHERE j IS NOT NULL AND (json_type(j, '$.legacy') IS NOT 'array' OR json_type(j, '$.rootFiles') IS NOT 'array');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '定義', '前の形の一式を見分けるスクリプトの呼び出しが誤っているか、定義を読めない(呼び出しの誤り: ' || m || ')。', 'スキルのフォルダに `../共通/assets/e2e-layout.json` があるかを確かめ、なければ、スキルを入れ直してから、もう一度依頼する。', 2 FROM 誤 ORDER BY 順;
CREATE TABLE 前 AS SELECT ファイルか('e2e.config.ts') AND NOT ファイルか('info/準備情報.json') AND (ファイルか('準備情報.json') OR ファイルか('tools/run-e2e.mjs')) AS ok;
CREATE TABLE r AS SELECT x.key AS at, x.value ->> '$.from' AS f, x.value ->> '$.to' AS t, x.value ->> '$.note' AS 注 FROM a, json_each(CASE WHEN json_type(a.j, '$.legacy') = 'array' THEN a.j -> '$.legacy' ELSE '[]' END) x;
-- ファイルの行。フォルダの部分、名前の形の頭と尾と、間の区切りに分ける。穴は 0 個、<工程> の 1 個、<工程>-<ID> の 2 個
CREATE TABLE 形 AS SELECT at, f, t,
    CASE WHEN f GLOB 'tests/*' THEN 'tests' WHEN f GLOB 'tools/*' THEN 'tools' WHEN f GLOB 'prep/*' THEN 'prep' WHEN f GLOB 'info/*' THEN 'info' WHEN f GLOB 'lib/*' THEN 'lib' ELSE '' END AS dir,
    (instr(f, '<工程>') > 0) + (instr(f, '<ID>') > 0) AS 穴 FROM r WHERE substr(f, -1) <> '/' AND f <> '<補助の設定ファイル>';
CREATE TABLE 候 AS SELECT 形.*, CASE WHEN dir = '' THEN n.value ELSE dir || '/' || n.value END AS p, n.value AS 名,
    CASE WHEN 穴 > 0 THEN substr(f, 1, instr(f, '<工程>') - 1) END AS 頭,
    CASE 穴 WHEN 1 THEN substr(f, instr(f, '<工程>') + 4) WHEN 2 THEN substr(f, instr(f, '<ID>') + 4) END AS 尾
  FROM 形, 前, json_each(一覧(CASE WHEN dir = '' THEN '.' ELSE dir END, 0)) n WHERE 前.ok AND NOT (dir = 'tests' AND substr(n.value, 1, 3) = '試し-');
CREATE TABLE 当 AS SELECT *, CASE WHEN 穴 > 0 AND substr(p, 1, length(頭)) = 頭 AND substr(p, -length(尾)) = 尾 AND length(p) > length(頭) + length(尾) THEN substr(p, length(頭) + 1, length(p) - length(頭) - length(尾)) END AS 中 FROM 候 WHERE ファイルか(p);
CREATE TABLE 合 AS SELECT at, p, t, 穴, f, NULL AS 工, NULL AS id FROM 当 WHERE 穴 = 0 AND p = f
  UNION ALL SELECT at, p, t, 穴, f, 中, NULL FROM 当 WHERE 穴 = 1 AND 中 IS NOT NULL
  UNION ALL SELECT at, p, t, 穴, f, substr(中, 1, instr(substr(中, 2), '-')), substr(中, instr(substr(中, 2), '-') + 2) FROM 当 WHERE 穴 = 2 AND instr(substr(中, 2), '-') > 0 AND length(中) > instr(substr(中, 2), '-') + 1;
CREATE TABLE 移(at INTEGER, a TEXT, b TEXT);
INSERT INTO 移 SELECT at, f, t FROM r, 前 WHERE 前.ok AND substr(f, -1) = '/' AND フォルダか(f);
-- 1 つのファイルは、穴の少ない形、同じなら長い形の 1 行だけに当てる
INSERT INTO 移 SELECT at, p, replace(replace(t, '<工程>', coalesce(工, '')), '<ID>', coalesce(id, '')) FROM (SELECT *, row_number() OVER (PARTITION BY p ORDER BY 穴, length(f) DESC, at) AS k FROM 合) WHERE k = 1;
INSERT INTO 移 SELECT r.at, n.value, replace(r.t, '<補助の設定ファイル>', n.value) FROM r, 前, a, json_each(一覧('.', 0)) n
  WHERE 前.ok AND r.f = '<補助の設定ファイル>' AND ファイルか(n.value) AND substr(n.value, 1, 1) <> '.' AND n.value NOT IN (SELECT a FROM 移) AND n.value NOT IN (SELECT value FROM json_each(a.j, '$.rootFiles'));
CREATE VIEW 手(o, a, t, 注) AS SELECT row_number() OVER (ORDER BY 移.at, 移.a), 移.a, '移す: ' || 移.a || ' → ' || 移.b, r.注 FROM 移 JOIN r ON r.at = 移.at;
CREATE VIEW 行(o, t) AS
  SELECT 0, '前の形の一式でない' FROM 前 WHERE NOT ok
  UNION ALL SELECT 0, '前の形の一式: ' || 実体('.') FROM 前 WHERE ok
  UNION ALL SELECT o * 2, t FROM 手
  UNION ALL SELECT o * 2 + 1, '  あわせて: ' || 注 FROM 手 WHERE coalesce(注, '') <> ''
  UNION ALL SELECT 1000000, '理由: ' || 実体('.') || ' が前の形の一式で、このスキルの置き場(info/、lib/、cases/<工程>/、secrets/、work/、reports/)と違う。' FROM 前 WHERE ok
  UNION ALL SELECT 1000001, 'ユーザーが次にすること: 次の移す手順のとおりに、ファイルとフォルダを新しい置き場に移し(このスキルは移さず、消さない)、リポジトリの外に前のパスワードのファイルがあるときは、その中身を `secrets/users.env` の利用者ごとの 3 行(`E2E_USER_<名前>_ID`、`_ROLE`、`_PASSWORD`)の形に書き直して置いてから、setting-up-e2e-test-harness から実行し直し、もう一度依頼する。移す手順: '
      || coalesce((SELECT group_concat(t || CASE WHEN coalesce(注, '') <> '' THEN '(あわせて: ' || 注 || ')' ELSE '' END, '、') FROM (SELECT * FROM 手 ORDER BY o)), 'なし') FROM 前 WHERE ok;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM 行 ORDER BY o))
  UNION ALL SELECT '終了', CASE WHEN ok THEN '1' ELSE '0' END FROM 前;
-- ■ 多数を決める.sql
-- 判定者ごとの返り値の表から、件(URL の判定はテストのファイル、アプリの不具合の判定は行の ID)ごとに「はい」と「いいえ」を数えて多数の答えを決める(step 3-19、5-6)
-- 入力は 判定:=<url か bug> 返り値1:=<判定者 1 の返り値のファイル> 返り値2:=… (番号を判定者の番号とする)。--伏せる ../../共通/scripts/read-masked.mjs:maskText を付ける
-- 答えが「はい」と「いいえ」の字のとおりの答えだけを数える。「決まらない」は数えず、別に出す。ほかの答えは「数えない」とする
-- 多数: はいの数が人数の半分より多いと「はい」、少ないと「いいえ」。はいの数の 2 倍が人数か、数えた答えが 2 つより少ない件は同数とし、判定者が 2 人のときは「判定者を 1 人追加する」、3 人以上のときは「判定が割れたまま」とする
-- 終了コード: 0 はすべての件の多数が決まり「決まらない」がない、1 は同数の件がある、2 は呼び出しの誤りか、返り値が決めた形でないか、判定者の間で件が食い違う、5 は「決まらない」を返した判定者がいる(同数の件があっても 5)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE p AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '判定'), '') AS m;
CREATE TABLE c AS SELECT m, m = 'url' AS u, CASE m WHEN 'url' THEN 'ファイル' ELSE 'ID' END AS k, CASE m WHEN 'url' THEN 'ファイル' ELSE ' ID ' END AS 語,
  CASE m WHEN 'url' THEN '「URL の判定者が返す書式」' ELSE '「サブエージェントが返す書式」' END AS 書式,
  CASE m WHEN 'url' THEN 'URL の判定者の返り値が決めた形と違うか、判定者の間でテストのファイルが食い違う' WHEN 'bug' THEN '判定者の返り値が決めた形と違うか、判定者の間で行の ID が食い違う'
    ELSE '判定者の返り値を数えるスクリプトの呼び出しが誤っている' END AS 形 FROM p;
-- 引数「返り値<番号>」の番号の順(数の順)を、判定者の番号の順にする
CREATE TABLE 入 AS SELECT row_number() OVER (ORDER BY CAST(substr(名前, 4) AS INTEGER), 値.rowid) AS n, 値 AS パス, 全文(値) AS 文, CASE m WHEN 'url' THEN 'ファイル' ELSE 'ID' END AS 件 FROM 値, p WHERE m IN ('url', 'bug') AND regexp('^返り値\d+$', 名前);
CREATE TABLE 文行 AS SELECT 入.n, x.key AS i, 刈る(x.value) AS t, x.value AS v FROM 入, json_each(分ける(入.文, '\r?\n')) x WHERE 入.文 IS NOT NULL;
CREATE INDEX 文行索引 ON 文行(n, i);
-- 行を、エスケープしていない | で区切る
CREATE TABLE 区 AS SELECT n, i, 分ける(t, '(?<!\\)\|') AS c FROM 文行 WHERE substr(t, 1, 1) = '|';
-- 列が <件の列>、答え、根拠の 3 列の最初の表。表の始まりは、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分ける。表の前後の文は読まない
CREATE TABLE 始 AS SELECT h.n, min(h.i) AS i FROM 区 h JOIN 入 ON 入.n = h.n JOIN 文行 s ON s.n = h.n AND s.i = h.i + 1
  WHERE regexp('^\s*\|[\s:|-]+\|\s*$', s.v) AND json_array_length(h.c) = 5 AND 刈る(h.c ->> '$[1]') = 入.件 AND 刈る(h.c ->> '$[2]') = '答え' AND 刈る(h.c ->> '$[3]') = '根拠' GROUP BY h.n;
CREATE TABLE j AS SELECT n, json_object('パス', パス, '誤り', CASE WHEN 文 IS NULL THEN '読めない' WHEN NOT EXISTS (SELECT 1 FROM 始 WHERE 始.n = 入.n) THEN '表がない' END) AS v FROM 入;
CREATE TABLE 表行 AS SELECT q.n, q.i - 始.i - 2 AS i, q.c, json_array_length(q.c) - 2 AS 幅 FROM 区 q JOIN 始 ON 始.n = q.n AND q.i >= 始.i + 2
  WHERE NOT EXISTS (SELECT 1 FROM 文行 x WHERE x.n = q.n AND x.i >= 始.i + 2 AND x.i < q.i AND substr(x.t, 1, 1) <> '|');
CREATE TABLE r AS SELECT n, i, CASE WHEN 幅 > 0 THEN 刈る(c ->> '$[1]') ELSE '' END AS k, CASE WHEN 幅 > 1 THEN 刈る(c ->> '$[2]') ELSE '' END AS a,
  CASE WHEN 幅 > 2 THEN 伏せる(刈る(c ->> '$[3]')) ELSE '' END AS w FROM 表行;
CREATE INDEX r索引 ON r(n, k);
CREATE TABLE 呼 AS SELECT m IN ('url', 'bug') AND (SELECT count(*) FROM j) >= 2 AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') AS ok FROM p;
-- 返り値の誤り。組は (後の段か, 判定者, 種類)
CREATE TABLE 誤(段 INTEGER, n INTEGER, 文 TEXT, 直 TEXT);
INSERT INTO 誤 SELECT 0, n, '判定者 ' || n || ' の返り値のファイル ' || (v ->> '$."パス"') || ' を読めない', '判定者の最終の報告の文をファイルに書いてから、そのパスを渡す' FROM j WHERE v ->> '$."誤り"' = '読めない';
INSERT INTO 誤 SELECT 0, n, '判定者 ' || n || ' の返り値 ' || (v ->> '$."パス"') || ' に、列が ' || c.k || '、答え、根拠の 3 列の表がない',
  'リファレンス references/判定の委任の指示文.md の' || c.書式 || 'の章の形かを確かめる' FROM j, c WHERE v ->> '$."誤り"' = '表がない';
INSERT INTO 誤 SELECT 0, r.n, '判定者 ' || r.n || ' の返り値 ' || (j.v ->> '$."パス"') || ' の表に、' || c.語 || 'が空か、同じ' || c.語 || 'の行が 2 つ以上ある(' || r.k || ')',
  'リファレンス references/判定の委任の指示文.md の' || c.書式 || 'の章のとおり、件ごとに 1 行かを確かめる' FROM r JOIN j ON j.n = r.n, c
  WHERE r.i = (SELECT min(x.i) FROM r x WHERE x.n = r.n AND (x.k = '' OR EXISTS (SELECT 1 FROM r y WHERE y.n = x.n AND y.k = x.k AND y.i < x.i)));
CREATE TABLE 食 AS SELECT j.n,
  (SELECT group_concat(a.k, '、' ORDER BY a.i) FROM r a WHERE a.n = 1 AND NOT EXISTS (SELECT 1 FROM r b WHERE b.n = j.n AND b.k = a.k)) AS ない,
  (SELECT group_concat(a.k, '、' ORDER BY a.i) FROM r a WHERE a.n = j.n AND NOT EXISTS (SELECT 1 FROM r b WHERE b.n = 1 AND b.k = a.k)) AS 多 FROM j;
INSERT INTO 誤 SELECT 1, n, '判定者 ' || n || ' の返り値の' || c.語 || 'が、判定者 1 と食い違う(ない: ' || coalesce(ない, 'なし') || '。多い: ' || coalesce(多, 'なし') || ')',
  '判定者に同じ委任の指示文を渡したかと、返り値がすべての件の行を持つかを確かめる' FROM 食, c WHERE ない IS NOT NULL OR 多 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', c.形 || '(呼び出しの誤り: 引数が <url か bug> と 2 つ以上の判定者の返り値のファイルでない)。',
    'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度依頼する。直し方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/多数を決める.sql" --伏せる ../../共通/scripts/read-masked.mjs:maskText 判定:=<url か bug> 返り値1:="<判定者 1 の返り値のファイル>" 返り値2:="<判定者 2 の返り値のファイル>" の形で実行する', 2 FROM c, 呼 WHERE NOT ok
  UNION ALL SELECT * FROM (SELECT '返り値', c.形 || '(' || 誤.文 || ')。', 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度依頼する。直し方: ' || 誤.直, 2
    FROM 誤, c, 呼 WHERE ok ORDER BY 誤.段, 誤.n);
-- 件の並びは判定者 1 の表の順
CREATE TABLE t AS SELECT a.i AS ord, a.k, sum(x.a IN ('はい', 'いいえ')) AS 数, sum(x.a = 'はい') AS はい, group_concat(
    '判定者 ' || x.n || ': ' || CASE WHEN x.a IN ('はい', 'いいえ', '決まらない') THEN x.a || CASE WHEN x.w = '' THEN '' ELSE '(' || x.w || ')' END ELSE '数えない' END, '、' ORDER BY x.n) AS 内
  FROM r a JOIN r x ON x.k = a.k WHERE a.n = 1 GROUP BY a.i, a.k;
CREATE TABLE s AS SELECT ord, k, 数, はい, 内, 数 < 2 OR はい * 2 = 数 AS 同, CASE WHEN 数 < 2 OR はい * 2 = 数 THEN CASE WHEN (SELECT count(*) FROM j) >= 3 THEN '判定が割れたまま' ELSE '判定者を 1 人追加する' END
  WHEN はい * 2 > 数 THEN 'はい' ELSE 'いいえ' END AS 答 FROM t;
-- 「決まらない」を返した判定者は、件の順、判定者の順に見て、最初に現れた順に並べる
CREATE TABLE 決 AS SELECT x.n, s.ord, s.k FROM s JOIN r x ON x.k = s.k WHERE x.a = '決まらない';
CREATE TABLE 決一覧 AS SELECT (SELECT group_concat(t, '、' ORDER BY 初) FROM (SELECT min(ord * 1000 + n) AS 初, '判定者 ' || n || '(' || group_concat(k, '、' ORDER BY ord) || ')' AS t FROM 決 GROUP BY n)) AS v;
CREATE TABLE 行(順 INTEGER, 文 TEXT);
INSERT INTO 行 SELECT ord, k || ': 多数 ' || 答 || '(はいの数/人数 ' || はい || '/' || 数 || ')。' || 内 FROM s;
INSERT INTO 行 SELECT 1000000, '多数が「はい」: ' || coalesce((SELECT group_concat(k, '、' ORDER BY ord) FROM s WHERE 答 = 'はい'), 'なし');
INSERT INTO 行 SELECT 1000001, '同数: ' || coalesce((SELECT group_concat(k, '、' ORDER BY ord) FROM s WHERE 同), 'なし');
INSERT INTO 行 SELECT 1000002, '「決まらない」を返した判定者: ' || coalesce(v, 'なし') FROM 決一覧;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(文) FROM (SELECT 文 FROM 行 ORDER BY 順))
  UNION ALL SELECT '終了', CASE WHEN EXISTS (SELECT 1 FROM s WHERE 同) THEN '1' ELSE '0' END
  UNION ALL SELECT '後で中止', CASE WHEN v IS NULL THEN 'null' ELSE json_object('理由', CASE WHEN u THEN 'URL の' ELSE '' END || '判定者が、答え「決まらない」を返した(' || v || ')。',
    '次', CASE WHEN u THEN '判定者の根拠が指すテストのファイルと `lib/` の部品の行を見て、画面を開く呼び出しが開く URL を、ファイルから読み取れる形に直してから、もう一度依頼する。'
      ELSE '判定者の根拠が指すテストベースとアプリのコードを見て、テストケースの期待結果を designing-black-box-test-cases で直すか、アプリの担当者に確かめてから、もう一度依頼する。' END,
    '終了', 5) END FROM 決一覧, c;
-- ■ 始まりのURL.sql
-- 元のテストケースの JSON の行ごとに、その行の始まりの画面の URL か、URL のない理由を、元の行の順に出す。工程が総合のときは、手順の途中で開いてよい URL の行も出す(step 3-1、3-16)
-- 入力は 始まりの工程:=<工程>。<e2e のフォルダ> をカレントのフォルダにして実行する。行は read-masked.mjs の決まりで伏せる
-- 先に: まとめ.sql/テストケースを読む.sql
-- 先に: ../../../共通/scripts/準備の検査/まとめ.sql/表の形.sql
-- 終了コード: 0 は並べられた。2 は呼び出しの誤りか、場所のファイルか元の JSON を読めないか、元の JSON がスキーマの形を満たさない
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '始まりの工程') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS スキル;
CREATE TABLE 呼 AS SELECT coalesce(s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AS 名, 余 = 0 AS 数 FROM a;
INSERT INTO 元を読む SELECT 'cases/' || s || '/テストケースの場所.json', NULL, スキル FROM a, 呼 WHERE 名;
CREATE TABLE 誤り AS SELECT 伏せる(置の理由) AS 場所, CASE WHEN 置の理由 IS NULL AND json_array_length(外れ) > 0 THEN 伏せる(道 || ' がスキーマの形を満たさない(' || (外れ ->> '$[0]') || ')') END AS 形 FROM 元;
-- 準備情報.json を読めないときは、公開パスの頭なしで、画面ごとの URL の一覧も空とする
CREATE TABLE 準 AS SELECT coalesce(読み解く(全文('info/準備情報.json')), '{}') AS j;
CREATE TABLE 頭 AS SELECT coalesce((SELECT CASE WHEN json_type(f.value, '$.value') = 'text' THEN f.value ->> '$.value' END FROM 準, json_each(CASE WHEN json_type(j, '$."categories"."画面"."facts"') = 'array' THEN j -> '$."categories"."画面"."facts"' ELSE '[]' END) f
  WHERE f.type = 'object' AND f.value ->> '$.name' = '公開パスの頭' ORDER BY f.key LIMIT 1), 'なし') AS h;
CREATE TABLE 画面 AS SELECT 名前, url FROM (SELECT CASE WHEN json_type(x.value, '$.name') = 'text' THEN 刈る(x.value ->> '$.name') ELSE '' END AS 名前,
    CASE WHEN json_type(x.value, '$.url') = 'text' THEN 刈る(x.value ->> '$.url') ELSE '' END AS url, min(x.key) AS k
  FROM 準, json_each(CASE WHEN json_type(j, '$."categories"."画面"."caseScreens"') = 'array' THEN j -> '$."categories"."画面"."caseScreens"' ELSE '[]' END) x
  WHERE x.type = 'object' AND 名前 <> '' AND regexp('^(https?://|/)', url) GROUP BY 名前);
-- 行の欄の形と、始まりの種類(url、external、api、undecided)は、まとめ.sql/表の形.sql に決めさせる
-- URL の「なし」は、test-cases.mjs の rowsOf と同じく空として読む
INSERT INTO 表の件 SELECT 'ケース', x.key, CASE WHEN x.type = 'object' AND json_type(x.value, '$."前提条件"."開始する画面".URL') = 'text' AND x.value ->> '$."前提条件"."開始する画面".URL' = 'なし' THEN json_set(x.value, '$."前提条件"."開始する画面".URL', '') ELSE x.value END, 'ケース' FROM 元, 誤り, json_each(元.j -> '$."テストケース"') x WHERE 場所 IS NULL AND 形 IS NULL;
INSERT INTO ファイル(名前, パス, 中身) SELECT 'ケース', '', json_object('行', json((SELECT json_group_array(json(行) ORDER BY k) FROM 表の行 WHERE 名前 = 'ケース'))) FROM 元 WHERE EXISTS (SELECT 1 FROM 表の件);
CREATE TABLE 列 AS SELECT b.k, 刈る(x.value ->> '$.ID') AS id, b.前提, b.手順, b.準備, b.種, 刈る(ifnull(全部の語('画面: ([^。]+)。', b.前提) ->> 0, '')) AS 面 FROM 始まり b, ファイル f, json_each(f.中身, '$."行"') x WHERE f.名前 = 'ケース' AND x.key = b.k;
-- 行ごとの URL の候補。url は画面の括弧の 1 つ目、external は手順の「」の字と準備の「URL: 」の値
CREATE TABLE 候 AS SELECT k, 0 AS 段, 0 AS n, 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0) AS u FROM 列 WHERE 種 = 'url'
  UNION ALL SELECT k, 1, x.key, 刈る(x.value) FROM 列, json_each(全部の語('「([^」]*)」', 手順)) x WHERE 種 = 'external' AND regexp('^(https?://|/)', 刈る(x.value))
  UNION ALL SELECT k, 2, x.key, x.value FROM 列, json_each(全部の語('URL: ([^。\s]+)。', 準備)) x WHERE 種 = 'external' AND regexp('^(https?://|/)', x.value);
CREATE TABLE 途中 AS SELECT c.k, t.key AS i, m.key AS n, 画面.url AS u, 画面.名前 AS 画 FROM a, 列 c, 元, json_each(元.j -> ('$."テストケース"[' || c.k || ']."手順"')) t,
  json_each(全部の語('「([^」]*)」', CASE WHEN json_type(t.value, '$."手順"') = 'text' THEN t.value ->> '$."手順"' ELSE '' END)) m JOIN 画面 ON 画面.名前 = 刈る(m.value)
  WHERE a.s = '総合' AND t.type = 'object' AND NOT EXISTS (SELECT 1 FROM json_each(全部の語('「([^」]*)」', t.value ->> '$."手順"')) p WHERE p.key < m.key AND 刈る(p.value) = 刈る(m.value));
-- 公開パスの頭は、頭の形が正しく、URL が / で始まり(// は除く)、まだ頭で始まっていないときに付ける
CREATE VIEW 付け(u, v) AS SELECT u, CASE WHEN regexp('^/[^\s?#]*[^/\s?#]$', h) AND substr(u, 1, 1) = '/' AND substr(u, 1, 2) <> '//' AND u <> h
    AND substr(u, 1, length(h) + 1) NOT IN (h || '/', h || '?', h || '#') THEN h || u ELSE u END FROM (SELECT u FROM 候 UNION SELECT u FROM 途中), 頭;
CREATE TABLE 出 AS SELECT k, 0 AS i, 0 AS n, id || ': ' || CASE 種 WHEN 'api' THEN 'なし(API だけの行)'
    WHEN 'undecided' THEN 'なし(テストケースが画面の URL を決めていない(' || CASE WHEN 面 GLOB 'なし*' THEN '外部の URL がない' WHEN NOT regexp('[(（]([^)）]*)[)）]$', 面) THEN '括弧のない画面'
      ELSE coalesce(全部の語('仮-\d+', 刈る(分ける(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, '、') ->> 0)) ->> 0, '括弧の中が URL でない') END || '))'
    ELSE (SELECT group_concat(v, '、' ORDER BY 順) FROM (SELECT v, min(段 * 1000000 + n) AS 順 FROM 候 c JOIN (SELECT DISTINCT u, v FROM 付け) p USING (u) WHERE c.k = 列.k GROUP BY c.u)) END AS t FROM 列
  UNION ALL SELECT k, i + 1, n, id || ' の手順 ' || (i + 1) || ' の中で開いてよい URL: ' || (SELECT v FROM 付け WHERE 付け.u = 途中.u LIMIT 1) || '(「' || 画 || '」)' FROM 途中 JOIN 列 USING (k);
CREATE TABLE b AS SELECT json_object('場所の誤り', 場所, '形の誤り', 形, '行', json((SELECT json_group_array(伏せる(t) ORDER BY k, i, n) FROM 出))) AS j FROM 誤り;
CREATE TABLE 誤(順 INTEGER, m TEXT, 直 TEXT);
INSERT INTO 誤 SELECT 1, '呼び出しの誤り: 引数が <工程> の 1 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/始まりのURL.sql" 始まりの工程:=<工程> を、<e2e のフォルダ> をカレントのフォルダにして実行する' FROM 呼 WHERE NOT (名 AND 数);
INSERT INTO 誤 SELECT 2, j ->> '$."場所の誤り"', 'setting-up-e2e-test-data で、このテストケースの JSON のテスト準備をしてから、もう一度実行する' FROM b WHERE j ->> '$."場所の誤り"' IS NOT NULL;
INSERT INTO 誤 SELECT 3, j ->> '$."形の誤り"', 'designing-black-box-test-cases でテストケースの JSON を作り直す' FROM b WHERE j ->> '$."形の誤り"' IS NOT NULL;
-- 中止の表示の <工程> は、引数が工程の名前の形の 1 つだけのときに、その値で埋める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '始まりの URL', '始まりの URL を並べるスクリプトの呼び出しが誤っているか、場所のファイルか元の JSON を読めない(' || m || ')。',
    '場所のファイル `cases/' || CASE WHEN 名 AND 数 THEN s ELSE '<工程>' END || '/テストケースの場所.json` と、その欄が指す元の JSON があるかを確かめてから、もう一度依頼する。直し方: ' || 直, 2
  FROM 誤, 呼, a ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', coalesce((SELECT j -> '$."行"' FROM b), '[]');
-- ■ 実行し直しの合否.sql
-- e2e-write.mjs parts --rerun-result(step 3-13、5-14)の、実行し直しの結果から決める、部品の lastCheck。入力: 結果(実行し直しの結果の JSON の値)、違反(prep.violations の行を字にした配列)、検査4の頭:=(準備の検査 4 の report.json のパスと「:」)、次:=(止まるときの、ユーザーが次にすること)
-- 違反の行が検査 4 の report.json のパスで始まれば検査 4、ほかは検査 5 の不合格に数える。不合格なのに違反の行がないときは、決められないので止まる(終了コード 2)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果'), ('違反'), ('検査4の頭'), ('次');
CREATE TABLE r AS SELECT 中身 AS j, ifnull(json_type(中身, '$.prep') = 'object' AND json_type(中身, '$.prep.passed') IN ('true', 'false') AND json_type(中身, '$.prep.violations') = 'array', 0) AS 形, (SELECT 値 FROM 値 WHERE 名前 = '検査4の頭') AS 頭, (SELECT 値 FROM 値 WHERE 名前 = '次') AS 次 FROM ファイル WHERE 名前 = '結果';
CREATE TABLE 落 AS SELECT DISTINCT iif(substr(x.value, 1, length(頭)) = 頭, '4', '5') AS 番 FROM r, ファイル v, json_each(v.中身) x WHERE v.名前 = '違反' AND 形 AND json_type(j, '$.prep.passed') = 'false';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'prep', '実行し直しの結果が、準備の検査 4 と 5 の合否(欄「prep」の passed と violations)を持たない。', 次, 2 FROM r WHERE NOT 形
  UNION ALL SELECT 'prep.violations', '実行し直しの結果の準備の検査が不合格なのに、違反の行がない。', 次, 2 FROM r WHERE 形 AND json_type(j, '$.prep.passed') = 'false' AND NOT EXISTS (SELECT 1 FROM 落);
CREATE VIEW 出す物(名前, 中身) AS SELECT 'lastCheck', json_quote(iif(json_type(j, '$.prep.passed') = 'true', '合格', '不合格: 準備の検査 ' || (SELECT group_concat(番, '、' ORDER BY 番) FROM 落) || ' が合格でない')) FROM r WHERE 形;
-- ■ 役の引き.sql
-- 行ごとの「役」(呼び名に当たる役割と利用者の人数)と「許す呼び名」を出す(step 2-10 と 3-14 の材料)
-- 入力: 役の元(中身 = { 行: 行ごとの呼び名の配列, 役: 利用者の _ROLE の字の配列, 対応: [[呼び名, [役割, …]], …] })。e2e-facts.mjs の caseFacts が、決まり/まとめ.sql/行の材料.sql のあとに judgeSync で流す。ID とパスワードは渡さない
-- 引き方は test-cases.mjs の rolesForName と同じ: (1) 役割の名前が呼び名と同じ利用者、(2) 対応で引いた役割の利用者、(3)「A か B」の呼び名を分けた役割。分け方は splitNameByKa と同じ
-- 終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '役の元';
CREATE TABLE 行 AS SELECT x.key AS k, x.value AS 名ら FROM a, json_each(j, '$."行"') x;
CREATE TABLE 呼 AS SELECT 行.k, n.key AS i, n.value AS 名 FROM 行, json_each(行.名ら) n;
CREATE TABLE 利 AS SELECT u.value AS 役 FROM a, json_each(j, '$."役"') u;
CREATE TABLE 対応 AS SELECT m.value ->> '$[0]' AS 名, r.key AS o, r.value AS 役 FROM a, json_each(j, '$."対応"') m, json_each(m.value, '$[1]') r;
-- 括弧と鉤括弧の外の「か」で分ける
CREATE TABLE 分 AS WITH RECURSIVE w(名, n, 残, 深, 今, 出) AS (
    SELECT 名, 0, 名 || 'か', 0, '', NULL FROM (SELECT DISTINCT 名 FROM 呼)
    UNION ALL SELECT 名, n + 1, substr(残, 2), 深 + CASE WHEN instr('(（「', substr(残, 1, 1)) THEN 1 WHEN instr(')）」', substr(残, 1, 1)) AND 深 > 0 THEN -1 ELSE 0 END,
      iif(substr(残, 1, 1) = 'か' AND 深 = 0, '', 今 || iif(length(残) = 1, '', substr(残, 1, 1))), iif(length(残) = 1 OR substr(残, 1, 1) = 'か' AND 深 = 0, 今, NULL) FROM w WHERE 残 <> '')
  SELECT 名, row_number() OVER (PARTITION BY 名 ORDER BY n) - 1 AS p, 刈る(出) AS 語 FROM w WHERE 刈る(出) <> '';
-- 語ごとの引き方。種 1 は役割の名前がそのまま当たる、2 は対応の役割のどれかに利用者がいる、0 はどちらでもない
CREATE TABLE 引き AS SELECT 語, CASE WHEN 語 IN (SELECT 役 FROM 利) THEN 1 WHEN EXISTS (SELECT 1 FROM 対応 t WHERE t.名 = 語 AND t.役 IN (SELECT 役 FROM 利)) THEN 2 ELSE 0 END AS 種 FROM (SELECT 名 AS 語 FROM 呼 UNION SELECT 語 FROM 分);
-- 呼び名のままで引けるときはそれを、引けないときは、2 つ以上に分けた語のどれかが引けるときだけ分けた語を使う
CREATE TABLE 使う AS SELECT n.名, p.p, p.語 FROM (SELECT DISTINCT 名 FROM 呼) n JOIN 引き d ON d.語 = n.名 JOIN 分 p ON p.名 = n.名
    WHERE d.種 = 0 AND (SELECT count(*) FROM 分 WHERE 分.名 = n.名) >= 2 AND EXISTS (SELECT 1 FROM 分 JOIN 引き USING (語) WHERE 分.名 = n.名 AND 種 > 0)
  UNION ALL SELECT n.名, 0, n.名 FROM (SELECT DISTINCT 名 FROM 呼) n JOIN 引き d ON d.語 = n.名
    WHERE d.種 > 0 OR NOT ((SELECT count(*) FROM 分 WHERE 分.名 = n.名) >= 2 AND EXISTS (SELECT 1 FROM 分 JOIN 引き USING (語) WHERE 分.名 = n.名 AND 種 > 0));
CREATE TABLE 役割 AS SELECT u.名, u.p * 100000 AS o, u.語 AS 役 FROM 使う u JOIN 引き USING (語) WHERE 種 < 2
  UNION ALL SELECT u.名, u.p * 100000 + t.o, t.役 FROM 使う u JOIN 引き USING (語) JOIN 対応 t ON t.名 = u.語 WHERE 種 = 2;
CREATE TABLE 引いた AS SELECT 呼.k, 呼.i, 呼.名, (SELECT json_group_array(json_array(役, (SELECT count(*) FROM 利 WHERE 利.役 = r.役)) ORDER BY o) FROM 役割 r WHERE r.名 = 呼.名) AS 役ら FROM 呼;
-- 許す呼び名は、行の呼び名と分けた語、そのあとに引いた役割の名前。同じ字は、先のものを残す
CREATE TABLE 許 AS SELECT k, i * 1000 AS o, 名 AS 字 FROM 呼
  UNION ALL SELECT 呼.k, 呼.i * 1000 + 分.p + 1, 分.語 FROM 呼 JOIN 分 USING (名)
  UNION ALL SELECT 引いた.k, 1000000000 + 引いた.i * 1000 + x.key, x.value ->> '$[0]' FROM 引いた, json_each(引いた.役ら) x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json_object(
    '役', json((SELECT json_group_array(json_array(名, json(役ら)) ORDER BY i) FROM 引いた WHERE 引いた.k = 行.k)),
    '許す呼び名', json((SELECT json_group_array(字 ORDER BY o) FROM (SELECT 字, min(o) AS o FROM 許 WHERE 許.k = 行.k GROUP BY 字)))) ORDER BY k) FROM 行);
-- ■ 承認の数.sql
-- 突き合わせ.json の承認が「する」と「未承認」の行の ID と数を出す(step 2-6)。「する」が 1 件以上なら終了 1
-- 入力は 工程:= と 突き合わせ=<cases/<工程>/突き合わせ.json>
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT 中身 FROM ファイル WHERE 名前 = '突き合わせ') AS j;
CREATE TABLE 呼 AS SELECT coalesce(s <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AS ok, 'cases/' || s || '/突き合わせ.json' AS f FROM a;
CREATE TABLE p AS SELECT x.key AS i, coalesce(CASE WHEN x.type = 'object' THEN x.value ->> '$.ID' END, '(ID なし)') AS id, CASE WHEN x.type = 'object' THEN x.value ->> '$."承認"' END AS 承,
    CASE WHEN x.type = 'object' THEN x.value -> '$."承認"' END AS 承の字
  FROM a, json_each(CASE WHEN json_type(a.j, '$."テストケースの修正の提案"') = 'array' THEN a.j -> '$."テストケースの修正の提案"' ELSE '[]' END) x;
CREATE TABLE 誤(順 INTEGER, m TEXT, 直 TEXT);
INSERT INTO 誤 SELECT 1, '呼び出しの誤り: 引数が <工程> の 1 つでない', '工程:=<工程> と 突き合わせ=cases/<工程>/突き合わせ.json の形で、<e2e のフォルダ> をカレントのフォルダにして実行する' FROM 呼 WHERE NOT ok;
INSERT INTO 誤 SELECT 2, f || ' を JSON として読めない', 'setting-up-e2e-test-data でテスト準備をしてから、もう一度実行する' FROM a, 呼 WHERE j IS NULL;
INSERT INTO 誤 SELECT 3, f || ' に、欄「テストケースの修正の提案」の配列がない', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する' FROM a, 呼 WHERE json_type(j, '$."テストケースの修正の提案"') IS NOT 'array';
INSERT INTO 誤 SELECT 4, f || ' の欄「承認」が決まった値(未承認、する、しない)の外: ' || (SELECT group_concat(id || ': ' || coalesce(承の字, 'undefined'), '、') FROM p WHERE coalesce(承 NOT IN ('未承認', 'する', 'しない'), 1)), 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する'
  FROM 呼 WHERE EXISTS (SELECT 1 FROM p WHERE coalesce(承 NOT IN ('未承認', 'する', 'しない'), 1));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '承認', '承認を数えるスクリプトの呼び出しが誤っているか、突き合わせ.json の欄「テストケースの修正の提案」を読めない(' || m || '。直し方: ' || 直 || ')。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度依頼する。', 2 FROM 誤 ORDER BY 順;
CREATE VIEW 数(順, 承, n, 並) AS SELECT v.column1, v.column2, (SELECT count(*) FROM p WHERE p.承 = v.column2), coalesce((SELECT group_concat(id, '、') FROM (SELECT id FROM p WHERE p.承 = v.column2 ORDER BY i)), 'なし') FROM (VALUES (1, '未承認'), (2, 'する')) v;
CREATE VIEW 行(順, t) AS
  SELECT 順 * 10, '承認が「' || 承 || '」の行: ' || n || ' 件' FROM 数
  UNION ALL SELECT 順 * 10 + 1, '承認が「' || 承 || '」の ID: ' || 並 FROM 数
  UNION ALL SELECT 90, '理由: 突き合わせ.json の欄「テストケースの修正の提案」に、承認が「する」の提案 ' || 並 || ' がある。このスキルは提案を元のテストケースの JSON に入れないので、このまま実行すると、承認した中身と違う中身を確かめることになる。' FROM 数 WHERE 承 = 'する' AND n > 0
  UNION ALL SELECT 91, 'ユーザーが次にすること: designing-black-box-test-cases で元のテストケースの JSON を直し、setting-up-e2e-test-data から実行し直してから、もう一度依頼する。' FROM 数 WHERE 承 = 'する' AND n > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM 行 ORDER BY 順))
  UNION ALL SELECT '終了', CASE WHEN (SELECT n FROM 数 WHERE 承 = 'する') > 0 THEN '1' ELSE '0' END;
-- ■ 承認を書く.sql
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
-- ■ 書く案の形.sql
-- e2e-write.mjs cases(step 3-2、3-4、3-10、5-9、5-11)の、引数と案の JSON の形と書く候補のパスの合否。入力: 引数(<compare か proposals か write> <工程> <案の JSON のパス> の配列)、案(案の JSON の値。読む前はない)、候補(書く候補ごとの {名, 書}。書は、このスキルが作るか書き換える置き場に当たるか)
-- 問題は、止まる順に並べる。e2e-write.mjs は先頭の 1 行で止まる(終了コード 2)
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('引数');
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> 0 AS mode, 中身 ->> 1 AS s, 中身 ->> 2 AS p FROM ファイル WHERE 名前 = '引数';
CREATE TABLE d AS SELECT 中身 AS j, ifnull(json_type(中身) = 'object' AND json_type(中身, '$."テストのファイル"') IS NOT NULL, 0) AS 案か, ifnull(json_type(中身) = 'object' AND json_type(中身, '$."直すファイル"') IS NOT NULL, 0) AS 直しか FROM ファイル WHERE 名前 = '案';
CREATE TABLE 書き直す(文 TEXT);
INSERT INTO 書き直す VALUES ('案の JSON を書く step で、リファレンスの形の JSON を書き直してから、もう一度実行する。');
-- 配列でなければならない欄(ないか null のときは 0 件)。o は確かめる順
CREATE TABLE 欄(o INTEGER, n TEXT, 案の欄 INTEGER);
INSERT INTO 欄 VALUES (1, 'テストのファイル', 1), (2, '部品', 1), (3, '実行しない行の提案', 1), (4, '保留にした行', 1), (1, '直すファイル', 0), (2, '追加する提案', 0), (3, '仕分けの行', 0), (6, '改造した部品', 0);
CREATE TABLE 並び AS SELECT 欄.o, 欄.n, ifnull(json_type(d.j, '$."' || 欄.n || '"'), 'null') AS t FROM 欄, d WHERE d.案か <> d.直しか AND 欄.案の欄 = d.案か;
-- 書く候補: 案はテストのファイルと部品、直し方の案は直すファイル。候補の事実とは、並びの順で合わせる
CREATE TABLE 候 AS SELECT row_number() OVER (ORDER BY 並び.o, x.key) - 1 AS k, x.type AS t, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v
  FROM 並び, d, json_each(d.j, '$."' || 並び.n || '"') x WHERE 並び.t = 'array' AND 並び.n IN ('テストのファイル', '部品', '直すファイル');
CREATE TABLE 外 AS SELECT 候.k, f.value ->> '名' AS 名 FROM 候 JOIN (SELECT x.key, x.value FROM ファイル, json_each(中身) x WHERE 名前 = '候補') f ON f.key = 候.k
  WHERE json_type(v, '$."パス"') IS NOT 'text' OR 空か(v ->> '$."パス"') OR json_type(v, '$."全文"') IS NOT 'text' OR instr('/' || (v ->> '$."パス"') || '/', '/../') > 0 OR NOT (f.value ->> '書');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 0 AS o, 0 AS k, '引数' AS 場所, 'テスト準備のファイルを書くスクリプトの呼び出しが誤っている(引数が <compare か proposals か write> と <工程> と "<案の JSON のパス>" の 3 つでない)。' AS 理由,
      'node "<SKILL.md があるフォルダ>/scripts/e2e-write.mjs" cases <compare か proposals か write> <工程> "<案の JSON のパス>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。' AS 直し方
    FROM a WHERE json_array_length(j) <> 3 OR mode NOT IN ('compare', 'proposals', 'write') OR s = '' OR p = '' OR instr(s, '/') > 0 OR instr(s, char(92)) > 0 OR substr(s, 1, 1) = '.'
  UNION ALL SELECT 1, 0, '案', p || ' が、欄「テストのファイル」と欄「直すファイル」のどちらか 1 つだけを持つ JSON でない。', '案の JSON を書く step で、テストのファイルの案か直し方の案の形の JSON を書き直してから、もう一度実行する。' FROM a, d WHERE 案か = 直しか
  UNION ALL SELECT 2, 0, '工程', p || ' の欄「工程」が、引数の工程 ' || s || ' と違う。', '確定した依頼の工程を引数と案の JSON の両方に書いて、もう一度実行する。' FROM a, d WHERE 案か <> 直しか AND (json_type(d.j, '$."工程"') IS NOT 'text' OR (d.j ->> '$."工程"') <> s)
  UNION ALL SELECT 3, 0, '案', 'proposals は、テストのファイルの案だけを受ける(直し方の案が渡された)。', 'テストのファイルの案の JSON のパスを渡して、もう一度実行する。' FROM a, d WHERE mode = 'proposals' AND 直しか AND NOT 案か
  UNION ALL SELECT 4, 並び.o, n, p || ' の欄「' || n || '」が配列でない。', 文 FROM a, 並び, 書き直す WHERE 並び.o < 5 AND t NOT IN ('array', 'null')
  UNION ALL SELECT 5, 0, '保留にした行', p || ' の欄「保留にした行」に、欄「ID」か欄「理由」が空の行がある。', '案の JSON を書く step で、保留にした行の ID と理由を書き直してから、もう一度実行する。' FROM a, d
    WHERE 案か AND json_type(d.j, '$."保留にした行"') IS 'array' AND EXISTS (SELECT 1 FROM json_each(d.j, '$."保留にした行"') x WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$.ID') IS NOT 'text' OR 空か(x.value ->> '$.ID') OR json_type(x.value, '$."理由"') IS NOT 'text' OR 空か(x.value ->> '$."理由"') ELSE 1 END)
  UNION ALL SELECT 6, 0, n, p || ' の欄「' || n || '」が配列でない。', 文 FROM a, 並び, 書き直す WHERE 並び.o = 6 AND t NOT IN ('array', 'null')
  UNION ALL SELECT 7, 0, '書く候補', '書く候補のパス ' || (SELECT group_concat(名, '、' ORDER BY k) FROM 外) || ' が、全文を持たないか、定義 ../共通/assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない。',
      '案の JSON のパスを、e2e のフォルダからの相対のパスで、このスキルが作るか書き換える置き場に直してから、もう一度実行する。' FROM (SELECT 1) WHERE EXISTS (SELECT 1 FROM 外)
  ORDER BY o, k);
-- ■ 案の事実.sql
-- テストのファイルの案と分類の案と直し方の案の事実(置き場、テストケースの ID、仮の番号の行、計画の保留、突き合わせの提案)を、表「ファイル」の「事実」に入れる
-- 使い方: 決まり/まとめ.sql/テストケースを読む.sql と 共通/scripts/準備の検査/まとめ.sql/表の形.sql のあとに読む。入力は 案のパス と e2e。読めない案のときは、事実を入れない
CREATE TABLE 案引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e, (SELECT パス FROM ファイル WHERE 名前 = '案') AS f, スキルのフォルダ() AS スキル;
CREATE TABLE 案読 AS SELECT *, 全文(f) AS 字, 読み解く(全文(f)) AS r FROM 案引 WHERE e <> '' AND f <> '';
CREATE TABLE 案工 AS SELECT *, CASE WHEN json_type(r, '$."工程"') = 'text' THEN r ->> '$."工程"' END AS s FROM 案読 WHERE r IS NOT NULL;
CREATE TABLE 定義 AS SELECT 読み解く(ltrim(全文(スキル || '/assets/e2e-layout.json'), char(65279))) AS j FROM 案引;
CREATE TABLE 案道 AS SELECT DISTINCT p.value ->> '$."パス"' AS p FROM 案工, json_each(json_array('直すファイル', '改造した部品', '部品')) k,
  json_each(CASE WHEN json_type(r, '$."' || k.value || '"') = 'array' THEN r -> ('$."' || k.value || '"') ELSE '[]' END) p
  WHERE p.type = 'object' AND json_type(p.value, '$."パス"') = 'text' AND NOT 空か(p.value ->> '$."パス"');
-- パスに当たる置き場のうち、<…> と ** の数が少なく、次に固定の字が長いもの。絶対パスと、..、.、空の区切りを持つパスは、どの置き場にも当てない
CREATE TABLE 置型 AS SELECT x.key AS n, x.value AS o, x.value ->> '$.path' AS path,
  '^' || replace(replace(replace(replace(replace(replace(replace(replace(逃がす(x.value ->> '$.path'), '\*\*', '.+'), '<工程>', coalesce((SELECT 逃がす(s) FROM 案工), '[^/]+')),
    '<ID>', '[^/]+'), '<乱数>', '[^/]+'), '<画面>', '[^/]+'), '<番号>', '[^/]+'), '<補助の設定ファイル>', '[^/]+'), '<部品>', '[^/]+') || '$' AS re,
  json_array_length(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) AS 広,
  length(x.value ->> '$.path') - (SELECT coalesce(sum(length(m.value)), 0) FROM json_each(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) m) AS 固 FROM 定義, json_each(定義.j, '$.places') x;
CREATE TABLE 当たり AS SELECT p, (SELECT o FROM 置型 WHERE regexp(re, p) AND substr(p, 1, 1) <> '/' AND NOT regexp('(^|/)(\.\.|\.|)(/|$)', p) ORDER BY 広, 固 DESC, n LIMIT 1) AS o FROM 案道;
CREATE TABLE 置き場 AS SELECT p, o ->> '$.path' AS 場, coalesce(EXISTS (SELECT 1 FROM json_each(o, '$.create') WHERE value = 'automating-e2e-test-execution' UNION ALL SELECT 1 FROM json_each(o, '$.rewrite') WHERE value = 'automating-e2e-test-execution'), 0) AS 書,
  o ->> '$.owner' AS 主 FROM 当たり;
-- 元のテストケースの JSON の ID。場所のファイルか JSON を読めないか、形を満たさないときは IDの誤り
INSERT INTO 元を読む SELECT 道(e, 'cases/' || s || '/テストケースの場所.json'), NULL, スキル FROM 案工 WHERE NOT 空か(s);
CREATE TABLE 案ID誤 AS SELECT coalesce(置の理由, CASE WHEN json_array_length(外れ) > 0 THEN 道 || ' がスキーマの形を満たさない(' || (外れ ->> '$[0]') || ')' END) AS 文 FROM 元;
CREATE TABLE 戻 AS SELECT e, s FROM 案工, 案ID誤 WHERE 文 IS NULL AND json_type(r, '$."戻ったとき"') = 'false';
-- 仮の番号の行。利用者か事前のデータが仮の番号の行の ID
INSERT INTO 表の件 SELECT 'ケース', x.key, x.value, 'ケース' FROM 元, 戻, json_each(元.j -> '$."テストケース"') x;
CREATE TABLE 仮行 AS SELECT k, 行 ->> '$.ID' AS id, 行 ->> '$."前提条件"' AS pre FROM 表の行 WHERE 名前 = 'ケース';
CREATE TABLE 合 AS SELECT 道(e, 'cases/' || s || '/突き合わせ.json') AS m, 道(e, 'cases/' || s || '/テストデータの計画.json') AS 計 FROM 戻;
CREATE TABLE 合読 AS SELECT m, 全文(m) AS 字, 読み解く(全文(m)) AS j, 読み解く(ltrim(全文(計), char(65279))) AS 計j FROM 合;
INSERT INTO ファイル(名前, パス, 中身)
SELECT '事実', '(決まり)', json_patch(json_patch(
    json_object('持ち主の行', (SELECT j ->> '$.projectHeader[1]' FROM 定義), '列', json('["ID","落ちた実行","分類","原因","4 点の点検","判定(はいの数/人数)","根拠","直したファイル","直したか","変える前の確かめる文","変えた後の確かめる文"]'),
      '置き場', json((SELECT json_group_array(json_object('パス', p, '場', 場, '書', json(iif(書, 'true', 'false')), '書部', json(iif(書 AND 主 IS 'プロジェクト', 'true', 'false')))) FROM 置き場))),
    coalesce((SELECT CASE WHEN 文 IS NOT NULL THEN json_object('IDの誤り', 文, '場所のファイル', (SELECT 道(e, 'cases/' || s || '/テストケースの場所.json') FROM 案工))
      ELSE json_object('ID', json((SELECT json_group_array(x.value ->> '$.ID') FROM 元, json_each(元.j -> '$."テストケース"') x))) END FROM 案ID誤), '{}')),
    coalesce((SELECT json_patch(json_object('仮', json((SELECT json_group_array(id ORDER BY k) FROM 仮行 WHERE regexp('仮-\d+', coalesce(全部の語('だれ: ([^。]+)。', pre) ->> 0, '')) OR regexp('仮-\d+', coalesce(全部の語('データ: (.+)。\s*$', pre) ->> 0, '')))),
        '計画の保留', json(CASE WHEN json_type(計j, '$."保留にした行"') = 'array' THEN 計j -> '$."保留にした行"' ELSE '[]' END)),
      CASE WHEN 字 IS NULL OR j IS NULL THEN json_object('突き合わせの誤り', m || ' を JSON として読めない(' || coalesce(読めない理由(m), JSONの誤り(m), 'ENOENT') || ')')
        WHEN json_type(j, '$."テストケースの修正の提案"') = 'array' THEN json_object('提案', json((SELECT json_group_array(json_object('ID', coalesce(t.value ->> '$.ID', ''), '根拠', coalesce(t.value ->> '$."根拠"', ''))) FROM json_each(j, '$."テストケースの修正の提案"') t)))
        ELSE json_object('突き合わせの誤り', m || ' に、欄「テストケースの修正の提案」の配列がない') END) FROM 合読), '{}'))
FROM 案工;
-- ■ 準備のファイル.sql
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
-- ■ 準備の材料.sql
-- 準備の検査(step 2-10)の材料のうち、保留にした行の ID と、試しのテストのファイルの ID と、JSON を読めないときの文と、prep:check を流すかと、試しのテストのファイルと、注記を空白にしたコードと、実行の結果のファイルがないかと、ほかの工程の要るデータの文と ID の組と、テストケースの JSON の形の外れと準備情報を読めないときに止める文と、npm の出力のうちサンドボックスが止めたことを示す文字を決める
-- 先に: ../../../共通/scripts/準備の検査/まとめ.sql/前提条件の語.sql
-- 使い方: e2e-facts.mjs の gateFacts が、ファイルを読んだ中身を入力 材料 に渡して judgeSync で流し、出す物を out に重ねてから hidden() で伏せる。NUL と片方だけのサロゲートは、呼ぶ側が私用領域の字に替えて渡す
-- 終了コード: なし(合否は 決まり/まとめ.sql/準備の検査.sql が決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s FROM ファイル WHERE 名前 = '材料';
-- 保留にした行: ID と理由が、前後の空白を除いて空でない字の行。同じ ID は、先の行の位置に 1 つ
CREATE TABLE 保 AS SELECT min(x.key) AS k, 刈る(x.value ->> '$.ID') AS 件 FROM a, json_each(CASE WHEN j ->> '$."保留"."配列"' THEN j -> '$."保留"."行"' ELSE '[]' END) x
  WHERE json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text' AND 刈る(x.value ->> '$.ID') <> '' AND 刈る(x.value ->> '$."理由"') <> '' GROUP BY 件;
-- 試しのテストのファイル。工程のフォルダの物(文がない)は、名前の間の字が ID。試しの置き場の物は、持ち主の工程がこの工程のときだけ ID を持つ(e2e-layout.mjs の tryFileOwner と同じ決め方)
CREATE TABLE 試 AS SELECT x.key AS k, s, x.value ->> '$."場"' AS 場, x.value ->> '$."名"' AS 名, x.value ->> '$."文"' AS 文, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', x.value ->> '$."名"') ->> 0 AS 残 FROM a, json_each(j, '$."試し"') x;
CREATE TABLE 主 AS SELECT *, regexp('^(単体|結合|総合)-.+$', 残) AS 名で,
  CASE WHEN regexp('^(単体|結合|総合)-.+$', 残) THEN substr(残, 1, 2)
    ELSE (SELECT CASE WHEN count(DISTINCT substr(m.value, 1, 2)) = 1 THEN min(substr(m.value, 1, 2)) END FROM json_each(全部の語('[''"`]試し ((?:単体|結合|総合)-[^\s''"`()]+)', ifnull(文, ''))) m WHERE substr(m.value, 4) = 残) END AS 主工 FROM 試;
-- ほかの工程の行。このテストケースと同じファイルを指す工程は除く。出す物の 番 は行の番号で、呼ぶ側が ID に替えて重なりを除く。前提条件の形は、まとめ.sql/前提条件の語.sql の 前提の形 が見分ける
INSERT INTO 前提の行(工程, id, pre) SELECT x.key, r.value ->> '$."番"', r.value ->> '$."前提条件"' FROM a, json_each(j, '$."他"') x, json_each(x.value, '$."行"') r WHERE x.value ->> '$."誤り"' IS NULL AND NOT x.value ->> '$."同じ"' ORDER BY x.key, r.key;
-- 「データ:」の文。取り出し方は e2e-code-scan.mjs の needsFrom と同じで、うしろに改行のない最初の「データ: 」のあとを取る。「。」で分け、括弧と鉤括弧の中では分けない
CREATE VIEW 他の語 AS WITH RECURSIVE w(n, k, 残り, 深さ, 今, 出) AS (
    SELECT n, 0, 全部の語('データ: (.+)$', pre) ->> 0, 0, '', NULL FROM 前提の形 WHERE 合
    UNION ALL SELECT n, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = '。' AND 深さ = 0, '', 今 || substr(残り, 1, 1)), iif(substr(残り, 1, 1) = '。' AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT r.工程, 刈る(ifnull(出, 今)) AS 語, r.id AS 印, w.n * 1000000000 + k AS 位 FROM w JOIN 前提の行 r USING (n) WHERE (出 IS NOT NULL OR 残り = '') AND 刈る(ifnull(出, 今)) NOT IN ('', 'なし');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'prepを流す', iif(ifnull(j ->> '$."読めた"."計画の誤り"', '') = '' AND ifnull(j ->> '$."読めた"."元の誤り"', '') = '', 'true', 'false') FROM a WHERE json_type(j, '$."読めた"') IS NOT NULL
  UNION ALL SELECT '読みの誤り', json_quote(CASE WHEN j ->> '$."読み"."符号"' IS NULL THEN 'JSON の形でない: ' || (j ->> '$."読み"."道"') ELSE '読めない: ' || (j ->> '$."読み"."道"') || '(' || (j ->> '$."読み"."符号"') || ')' END) FROM a WHERE json_type(j, '$."読み"') IS NOT NULL
  UNION ALL SELECT '形の誤り', json_quote(CASE WHEN json_array_length(j, '$."形"."外れ"') > 0 THEN (j ->> '$."形"."道"') || ' がスキーマの形を満たさない(' || (j ->> '$."形"."外れ"[0]') || ')' END) FROM a WHERE json_type(j, '$."形"') IS NOT NULL
  UNION ALL SELECT '準備情報の誤り', json_quote(CASE WHEN NOT j ->> '$."準備情報の読み"."読めた"' THEN (j ->> '$."準備情報の読み"."道"') || ' が JSON でない' END) FROM a WHERE json_type(j, '$."準備情報の読み"') IS NOT NULL
  UNION ALL SELECT 'npm', json_object('止めた', json(iif(j ->> '$."npm"."出力"' REGEXP 'Status: disabled', 'true', 'false')), '印', CASE WHEN j ->> '$."npm"."終了"' IS NOT 0 THEN 全部の語('EPERM|Operation not permitted|ECONNREFUSED', j ->> '$."npm"."出力"') ->> 0 END) FROM a WHERE json_type(j, '$."npm"') IS NOT NULL
  UNION ALL SELECT '結果がない', iif(在るか(j ->> '$."結果の道"'), 'false', 'true') FROM a WHERE json_type(j, '$."結果の道"') IS NOT NULL
  UNION ALL SELECT '試しの名', (SELECT json_group_array(value ORDER BY key) FROM json_each(j, '$."名一覧"') WHERE regexp('^試し-.+\.e2e\.[a-z]+$', value)) FROM a WHERE json_type(j, '$."名一覧"') IS NOT NULL
  UNION ALL SELECT '試しのファイル', (SELECT json_group_array(value ->> '$."名"' ORDER BY key) FROM json_each(j, '$."調べ"') WHERE value ->> '$."ファイル"') FROM a WHERE json_type(j, '$."調べ"') IS NOT NULL
  UNION ALL SELECT c.value ->> 0, json_quote(JS空白(j ->> ('$."コード"."' || (c.value ->> 1) || '"'))) FROM a, json_each('[["設定のコード","設定"],["利用者のコード","利用者"],["認証のコード","認証"]]') c WHERE json_type(j, '$."コード"') IS NOT NULL
  UNION ALL SELECT 'ほかの工程', (SELECT json_group_array(json_object('名', 語, '番', json(ids)) ORDER BY 初) FROM (SELECT 語, json_group_array(印 ORDER BY 初) AS ids, min(初) AS 初 FROM (SELECT 工程, 語, 印, min(位) AS 初 FROM 他の語 GROUP BY 工程, 語, 印) GROUP BY 工程, 語)) FROM a WHERE json_type(j, '$."他"') IS NOT NULL
  UNION ALL SELECT '保留', (SELECT json_group_array(件 ORDER BY k) FROM 保)
  UNION ALL SELECT '試し', (SELECT json_group_array(json_object('道', 場 || '/' || 名, 'ID', CASE WHEN 文 IS NULL THEN 残 WHEN 主工 = s THEN CASE WHEN 名で THEN substr(残, 4) ELSE 残 END END) ORDER BY k) FROM 主);
-- ■ 準備の検査.sql
-- 先に: まとめ.sql/画面の字の入力.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/画面を開く呼び出し.sql
-- 先に: まとめ.sql/画面を開く.sql
-- テスト準備の一式を確かめる準備の検査 11 個(step 2-10)。入力は 準備の工程:=<工程>。--事実 e2e-facts.mjs --伏せる e2e-facts.mjs:shown を付け、<e2e のフォルダ> をカレントのフォルダにして実行する
-- 材料: e2e-facts.mjs が npm(telemetry、doctor、setup、prep:check)と git を動かし、secrets/ の値を照らして、結果だけを渡す。pins と report は、準備の検査/ の決まり(setting-up-e2e-test-data と同じ中身)を流した結果を受ける
-- 出すもの: 準備の検査ごとに、違反の行と「準備の検査 <名前>: 終了コード <値>」の行。そのあとに、知らせ、「呼び名の役割: 」「当たる利用者のいない呼び名の行: 」「保留にする理由: 」「利用者の呼び名.json の形の外れ: 」の行(step 3-1 が保留にした行を決める材料)
-- 終了コード: 0 はすべて合格。5 はすべて合格で、件数の値を DB のファイルと照らしていない(dbFile がファイルを指さない)。1 は不合格がある。2 は呼び出しの誤りか、読むファイルがない。1 と 2 では、中止の 2 行を標準エラーに出す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備の工程');
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s, 中身 ->> '$."元の道"' AS 元, 中身 ->> '$."計画の道"' AS 計, 中身 ->> '$."突き合わせの道"' AS 突, 中身 ->> '$."準備情報の道"' AS 情道, 中身 -> '$."準備情報"."値"' AS 情, 'テストケースの修正の提案' AS 案 FROM ファイル WHERE 名前 = '準';
CREATE TABLE 検査 AS SELECT key + 1 AS g, value AS 名 FROM json_each('["pins","telemetry","doctor","setup","計画と prep","突き合わせ","つながり","アカウント","秘密の値","試しのファイル","URL で開く"]');
-- 違反の行と、読めなくて止まった所。止まった所の段より後の違反は、出さない
CREATE TABLE 線(g INTEGER, 段 INTEGER, i INTEGER, k INTEGER, 文 TEXT);
CREATE TABLE 止(g INTEGER, 段 INTEGER, 文 TEXT);
CREATE TABLE 行 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value ->> '$."前提条件"' AS 前, x.value ->> '$."つながる前の行"' AS 繋, x.value ->> '$."種"' AS 種, x.value AS o, (x.value ->> '$."前提条件"') REGEXP '^だれ: [^。]+。画面: [^。]+。データ: .+。$' AS 形 FROM a, json_each(j, '$."行"') x;
CREATE TABLE 計画 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value AS o FROM a, json_each(j, '$."計画"."値"') x;
CREATE TABLE 突合 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value ->> '$."種類"' AS 種類, x.value ->> '$."つながり"' AS 繋, x.value ->> '$."不具合の候補"' AS 不, x.value AS o FROM a, json_each(j, '$."突き合わせ"."値"[0]') x;
CREATE TABLE 提案 AS SELECT x.key AS i, x.value ->> '$.ID' AS 件, x.value ->> '$."根拠"' AS 根, x.value AS o FROM a, json_each(j, '$."突き合わせ"."値"[1]') x;
-- 読めない元のファイル
INSERT INTO 止 SELECT g, 0, 文 FROM (SELECT g, 文, min(o) FROM (
  SELECT value ->> '$[0]' AS g, value ->> '$[1]' AS o, j ->> ('$."' || (value ->> '$[2]') || '"' || (value ->> '$[3]')) AS 文
  FROM a, json_each('[[5,0,"計画",".\"誤り\""],[5,1,"元の誤り",""],[6,0,"突き合わせ",".\"誤り\""],[6,1,"元の誤り",""],[7,0,"元の誤り",""],[7,1,"突き合わせ",".\"誤り\""],[8,0,"準備情報",".\"誤り\""],[8,1,"元の誤り",""],[9,0,"秘密の誤り",""],[9,1,"秘密",".\"誤り\""],[11,0,"元の誤り",""],[11,1,"コードの誤り",""],[11,2,"準備情報",".\"誤り\""]]')) WHERE 文 IS NOT NULL GROUP BY g);
-- ── npm の実行(2 telemetry、3 doctor、4 setup、5 計画と prep)と、pins と report の決まりの結果 ──
CREATE TABLE 実行 AS SELECT value ->> '$[0]' AS g, j -> ('$."' || (value ->> '$[1]') || '"') AS v FROM a, json_each('[[2,"telemetry"],[3,"doctor"],[4,"setup"],[5,"prep"]]');
INSERT INTO 線 SELECT g, 2, 0, 0, 'サンドボックスが止めたことを示す文字: ' || (v ->> '$."印"') FROM 実行 WHERE v ->> '$."印"' IS NOT NULL;
INSERT INTO 線 SELECT 2, 3, 0, 0, 'npm run e2e -- telemetry の出力が「Status: disabled」を持たない' FROM 実行 WHERE g = 2 AND (v ->> '$."終了"' IS NOT 0 OR NOT v ->> '$."止めた"');
INSERT INTO 線 SELECT g, 3, 0, 0, 'npm ' || (v ->> '$."命令"') || ' の終了コードが ' || ifnull(v ->> '$."終了"', 'null') FROM 実行 WHERE g > 2 AND json_type(v) = 'object' AND v ->> '$."終了"' IS NOT 0;
CREATE TABLE 止設定 AS SELECT '.config/e2e/telemetry.json' AS 道, 全文('.config/e2e/telemetry.json') AS 字;
INSERT INTO 止 SELECT 2, 4, CASE WHEN 字 IS NULL THEN '読めない: ' ELSE 'JSON の形でない: ' END || 道 FROM 止設定 WHERE 読み解く(字) IS NULL;
INSERT INTO 線 SELECT 2, 5, 0, 0, 道 || ' の enabled が false でない' FROM 止設定 WHERE json_type(読み解く(字), '$.enabled') IS NOT 'false';
CREATE TABLE 決 AS SELECT value ->> '$[0]' AS g, j -> ('$."' || (value ->> '$[1]') || '"') AS v FROM a, json_each('[[1,"pins"],[4,"setupの結果"],[5,"prepの結果"]]');
INSERT INTO 線 SELECT g, 4, 0, 0, (v ->> '$."道"') || ' がない' FROM 決 WHERE v ->> '$."ない"';
INSERT INTO 止 SELECT g, 4, v ->> '$."文"' FROM 決 WHERE v ->> '$."終了"' = 2 OR v ->> '$."文"' GLOB '*: JSON でない';
INSERT INTO 線 SELECT g, 4, x.key, 0, x.value FROM 決, json_each(分ける(v ->> '$."文"', '\n')) x WHERE v ->> '$."文"' IS NOT NULL AND x.value NOT GLOB '問題あり: *';
-- 選んだテストの結果。n は 4 が setup、5 が prep
CREATE TABLE 果 AS SELECT g AS n, x.key AS i, x.value ->> '$.kind' AS 類, ifnull(x.value ->> '$.status', 'undefined') AS st, x.value ->> '$.titlePath[0]' AS 群, x.value ->> '$.titlePath[#-1]' AS 題 FROM 決, json_each(CASE WHEN g > 1 THEN 読み解く(全文(v ->> '$."道"')) END, '$.run.results') x WHERE x.value ->> '$.selected';
-- ── 利用者と、群と状態を求めない行(当たる利用者のいない呼び名の行と、保留にした行) ──
CREATE TABLE 呼役 AS SELECT 行.i, 件, x.key AS k, x.value ->> '$[0]' AS 呼, x.value -> '$[1]' AS 役 FROM 行, a, json_each(o, '$."役"') x WHERE 形 AND NOT (x.value ->> '$[0]') REGEXP '仮-\d+' AND j ->> '$."秘密の誤り"' IS NULL;
CREATE TABLE 欠役 AS SELECT i, k, y.key AS n, 件, y.value ->> '$[0]' AS 役 FROM 呼役, json_each(呼役.役) y WHERE y.value ->> '$[1]' = 0;
CREATE TABLE 飛 AS SELECT 件 FROM 欠役 UNION SELECT value FROM a, json_each(j, '$."保留"');
-- ── 表の形(5 計画、6 突き合わせと提案、7 つながり)。基準の表は、元のテストケースの JSON ──
CREATE TABLE 表 AS SELECT 5 AS g, 1 AS 段, 計 AS 札, 1 AS 要, '[["作るデータ","."],["消し方","."],["読むデータ","."],["fixture","."]]' AS 条 FROM a
  UNION ALL SELECT 6, 1, 突, 1, '[["種類","^(一致|値を決めていない|できない|不一致)(、(値を決めていない|できない|不一致))*$"],["扱い","^期待結果のまま書く$"],["アプリの実際","."],["不具合の候補","^(はい|いいえ|割れたまま)$"],["根拠","."]]' FROM a
  UNION ALL SELECT 6, 2, 突 || ' の' || 案, 0, '[["ID","."],["元の文","."],["直す案","."],["根拠","."],["承認","^(しない)?$"]]' FROM a
  UNION ALL SELECT 7, 9, 突, 1, '[["つながり","^(合う|なし|合わない|割れたまま)$"]]' FROM a;
CREATE TABLE 表行 AS SELECT 5 AS g, 1 AS 段, * FROM 計画 UNION ALL SELECT value ->> '$[0]', value ->> '$[1]', i, 件, o FROM 突合, json_each('[[6,1],[7,9]]') UNION ALL SELECT 6, 2, i, 件, o FROM 提案;
INSERT INTO 線 SELECT g, 段, -3, 0, 札 || ' の表が 0 行' FROM 表 t WHERE 要 AND NOT EXISTS (SELECT 1 FROM 表行 r WHERE r.g = t.g AND r.段 = t.段);
INSERT INTO 線 SELECT g, 段, -2, 行.i, 札 || ': ' || 行.件 || ' の行が ' || (SELECT count(*) FROM 表行 r WHERE r.g = t.g AND r.段 = t.段 AND r.件 = 行.件) || ' 行ある(1 行のはず)' FROM 表 t, 行 WHERE 段 = 1 AND (SELECT count(*) FROM 表行 r WHERE r.g = t.g AND r.段 = t.段 AND r.件 = 行.件) <> 1;
INSERT INTO 線 SELECT g, 段, -1, min(r.i), 札 || ': ' || r.件 || ' が基準の表にない行' FROM 表 JOIN 表行 r USING (g, 段) WHERE 段 = 1 AND r.件 NOT IN (SELECT 件 FROM 行) GROUP BY g, r.件;
INSERT INTO 線 SELECT g, 段, c.key, r.i, 札 || ': ' || r.件 || ': 列「' || (c.value ->> '$[0]') || '」が /' || (c.value ->> '$[1]') || '/ に合わない' FROM 表 JOIN 表行 r USING (g, 段), json_each(条) c WHERE NOT (r.o ->> ('$."' || (c.value ->> '$[0]') || '"')) REGEXP (c.value ->> '$[1]');
-- ── 5 計画と prep: 群「[準備] <工程>-<ID>」の合格と、試しを全件実行したときの DB の件数 ──
INSERT INTO 線 SELECT 5, 5, p.i, ifnull(果.i, 0), p.件 || ': ' || ifnull(st, '「[準備] ' || s || '-' || p.件 || '」のテストがない') FROM 計画 p JOIN a LEFT JOIN 果 ON n = 5 AND 類 = 'test' AND 群 = '[準備] ' || s || '-' || p.件
  WHERE p.o ->> '$."作るデータ"' <> 'なし' AND p.件 NOT IN (SELECT 件 FROM 飛) AND st IS NOT 'passed';
-- 実行の結果のファイルと、それを作るスキルと step。5 は試し、8 は setup と prep を読む
INSERT INTO 止 SELECT g, 段, 文 FROM (SELECT x.value ->> '$[0]' AS g, 6 AS 段, (j ->> '$."結果の場"') || '/' || (x.value ->> '$[1]') || '/report.json がない(setting-up-e2e-test-data の step ' || (x.value ->> '$[2]') || ' で作る' || CASE WHEN NOT 在るか('secrets/generated.env') THEN '。secrets/generated.env もない(追加した利用者の乱数のパスワードは、setting-up-e2e-test-data で、使う人が generated.env を書くスクリプトのコマンドを実行して書く)' ELSE '' END || ')' AS 文, min(x.key)
  FROM a, json_each('[[5,"try","8-7 の npm run e2e -- run --tag try --output work/results/try"],[8,"setup","7-18 の npm run e2e -- run lib/auth.setup.e2e.ts --output work/results/setup(この準備の検査 4 も同じコマンドで作る)"],[8,"prep","7-19 の npm run prep:check(この準備の検査 5 も同じコマンドで作る)"]]') x WHERE NOT ファイルか((j ->> '$."結果の場"') || '/' || (x.value ->> '$[1]') || '/report.json') GROUP BY 1);
INSERT INTO 止 SELECT 5, 7, j ->> '$."件数の誤り"' FROM a WHERE j ->> '$."件数の誤り"' IS NOT NULL AND json_array_length(j, '$."件数"') = 0;
INSERT INTO 線 SELECT 5, 7, x.key, 0, x.value FROM a, json_each(j, '$."件数"') x;
-- ── 6 突き合わせ: テストケースが値か画面の URL を決めていない行。種類「値を決めていない」と、根拠が決まった語で始まる提案を持つ。URL か利用者かデータを決めていない行は、試しのファイルを持たない ──
CREATE TABLE 初突 AS SELECT *, min(i) FROM 突合 GROUP BY 件;
CREATE TABLE 仮 AS SELECT 行.i, 行.件, 種 = 'undecided' AS 画, '、' || 種類 || '、' LIKE '%、値を決めていない、%' AS 類,
    (SELECT group_concat(c.value, '」「' ORDER BY c.key) FROM json_each('["準備","手順","期待結果","前提条件"]') c WHERE CASE c.key WHEN 3 THEN (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(前, '画面: [^。]+。'))) ELSE 行.o ->> ('$."' || c.value || '"') END REGEXP '仮-\d+') AS 欄
  FROM 行 JOIN 初突 USING (件);
INSERT INTO 線 SELECT 6, 3, i, 0, 突 || ': ' || 件 || ': 列「' || concat_ws('」「', 欄, CASE WHEN 画 THEN '前提条件の「画面:」' END) || '」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない' FROM 仮, a WHERE (欄 IS NOT NULL OR 画) AND NOT 類;
INSERT INTO 線 SELECT 6, 3, i, d.key + 1, 突 || ': ' || 件 || CASE d.key WHEN 0 THEN ': テストケースが値を決めていない行' ELSE ': 前提条件の「画面:」の URL をテストケースが決めていない行' END || 'で、表「' || 案 || '」に、根拠が「' || d.value || '」で始まるこの ID の行がない' FROM 仮, a, json_each('["テストケースが値を決めていない","テストケースが画面の URL を決めていない"]') d
  WHERE CASE d.key WHEN 0 THEN 欄 IS NOT NULL OR (類 AND NOT 画) ELSE 画 END AND NOT EXISTS (SELECT 1 FROM 提案 p WHERE p.件 = 仮.件 AND substr(根, 1, length(d.value)) = d.value);
INSERT INTO 線 SELECT 6, 4, i, t.key, 件 || ': ' || 訳 || 'に、試しのテストのファイル ' || (t.value ->> '$."道"') || ' がある(試しを書かず、修正の提案だけにする)' FROM (SELECT *, CASE WHEN 種 = 'undecided' THEN '前提条件の「画面:」の URL をテストケースが決めていない行'
    WHEN EXISTS (SELECT 1 FROM json_each(o, '$."誰"') WHERE value REGEXP '仮-\d+') OR 前 REGEXP 'データ: .*仮-\d+.*。\s*$' THEN '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' END AS 訳 FROM 行), a, json_each(j, '$."試し"') t WHERE 訳 IS NOT NULL AND t.value ->> '$.ID' = 件;
-- ── 7 つながり: つながる前の行が「なし」の行は「なし」、ほかは「合う」「合わない」「割れたまま」。「合わない」は提案を持ち、「割れたまま」は根拠が「判定が割れたまま」で始まる提案を持つ ──
INSERT INTO 線 SELECT 7, 1, i, 0, 件 || ': 突き合わせの行がない' FROM 行 WHERE 件 NOT IN (SELECT 件 FROM 突合);
CREATE TABLE 組 AS SELECT 行.i, 行.件, 行.繋 AS 前, 初突.繋, 不 FROM 行 JOIN 初突 USING (件);
INSERT INTO 線 SELECT 7, 1, i, 1, 件 || ': つながる前の行が「' || 前 || '」で、つながりが「' || 繋 || '」' FROM 組 WHERE CASE WHEN 前 = 'なし' THEN 繋 <> 'なし' ELSE 繋 NOT IN ('合う', '合わない', '割れたまま') END;
INSERT INTO 線 SELECT 7, 1, i, 2, 件 || ': つながりが「合わない」で、表「' || 案 || '」にこの ID の行がない' FROM 組, a WHERE 繋 = '合わない' AND 件 NOT IN (SELECT 件 FROM 提案);
INSERT INTO 線 SELECT 7, 1, i, 3 + c.key, 件 || ': ' || c.value || 'が「割れたまま」で、表「' || 案 || '」に、根拠が「判定が割れたまま」で始まるこの ID の行がない' FROM 組, a, json_each('["つながり","不具合の候補"]') c WHERE CASE c.key WHEN 0 THEN 繋 ELSE 不 END = '割れたまま' AND 件 NOT IN (SELECT 件 FROM 提案 WHERE substr(根, 1, 8) = '判定が割れたまま');
-- ── 8 アカウント: 準備情報の アカウント の形、e2e.config.ts と lib/ の読み方、要るデータの行、ログインと群の合格 ──
CREATE TABLE 整 AS SELECT i, 件, o, 形 AND NOT (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(前, '(?:画面|だれ): [^。]+。'))) REGEXP '([A-Za-z]+-[0-9]+|前の行)' AS 可 FROM 行;
INSERT INTO 線 SELECT 8, 1, 0, 0, 'テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない' WHERE NOT EXISTS (SELECT 1 FROM 整 WHERE 可);
INSERT INTO 止 SELECT 8, 2, j ->> '$."突き合わせ"."誤り"' FROM a WHERE j ->> '$."突き合わせ"."誤り"' IS NOT NULL;
INSERT INTO 線 SELECT 8, 3, i, 0, 件 || ': 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「' || 案 || '」にこの ID の行がない' FROM 整, a WHERE NOT 可 AND 件 NOT IN (SELECT 件 FROM 提案);
CREATE TABLE 欄値 AS SELECT 欄, CASE WHEN v REGEXP '^`(.*)`$' THEN 刈る(substr(v, 2, length(v) - 2)) ELSE v END AS v FROM (SELECT k.value AS 欄, 刈る(ifnull(CASE json_type(情, '$.categories."アカウント".' || k.value) WHEN 'object' THEN 情 ->> ('$.categories."アカウント".' || k.value || '.value') ELSE 情 ->> ('$.categories."アカウント".' || k.value) END, '')) AS v FROM a, json_each('["usersFile","addMethod"]') k);
-- 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける
UPDATE 欄値 SET v = CASE WHEN substr(v, 1, 6) = '足せない: ' THEN '追加できない: ' || substr(v, 7) WHEN substr(v, 1, 14) = 'e2e の seed で足す' THEN 'e2e の seed で追加する' || substr(v, 15) ELSE v END WHERE 欄 = 'addMethod';
INSERT INTO 線 SELECT 8, 4, 0, 0, '準備情報の アカウント.usersFile が「' || v || '」で、' || (j ->> '$."利用者のファイル"') || ' でない' FROM a, 欄値 WHERE 欄 = 'usersFile' AND v <> j ->> '$."利用者のファイル"';
INSERT INTO 線 SELECT 8, 4, 1, 0, '準備情報の アカウント.addMethod が、「' || (SELECT group_concat(value, '」「' ORDER BY key) FROM json_each(j, '$."追加の仕方"')) || '」のどれでも始まらない(テスト専用の利用者の追加の仕方を書き、ID と役割は書かない)' FROM a, 欄値 WHERE 欄 = 'addMethod' AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."追加の仕方"') h WHERE substr(v, 1, length(h.value)) = h.value AND length(刈る(v)) > length(刈る(h.value)));
INSERT INTO 線 SELECT 8, 4, 2, k.key, '準備情報の アカウント.' || k.value || ' がある(前の形の欄。利用者の ID、役割、変数の名前は準備情報に書かず、secrets/ の 2 つのファイルに置く)' FROM a, json_each('["passwordFile","accounts","usages"]') k WHERE json_type(情, '$.categories."アカウント".' || k.value) IS NOT NULL;
CREATE TABLE 中作 AS SELECT substr(v, 1, length(h)) = h AS v, h FROM (SELECT v, j ->> '$."追加の仕方"[2]' AS h FROM 欄値, a WHERE 欄 = 'addMethod');
CREATE TABLE 字 AS SELECT j ->> '$."設定のコード"' AS 設, ifnull(j ->> '$."利用者のコード"', '') AS 利, ifnull(j ->> '$."認証のコード"', '') AS 認 FROM a;
INSERT INTO 線 SELECT 8, 4, 3, 0, 'e2e.config.ts がない(lib/users.mjs の credentialsFromSecrets を読むかを確かめられない)' FROM 字 WHERE 設 IS NULL;
INSERT INTO 線 SELECT 8, 4, 3, 1, 'e2e.config.ts が、import { credentialsFromSecrets } from ''./lib/users.mjs'' と credentials: credentialsFromSecrets() を持たない(準備のファイルの雛形のとおりに書く)' FROM 字 WHERE 設 IS NOT NULL AND NOT (設 REGEXP '\bimport\s*\{[^}]*\bcredentialsFromSecrets\b[^}]*\}\s*from\s*([''"])\./lib/users\.mjs\1' AND 設 REGEXP '\bcredentialsFromSecrets\s*\(\s*\)');
INSERT INTO 線 SELECT 8, 4, 3, 2, 'e2e.config.ts が、process.loadEnvFile を呼ぶ(パスワードは lib/users.mjs が secrets/ から読む)' FROM 字 WHERE 設 REGEXP '\bloadEnvFile\s*\(';
INSERT INTO 線 SELECT 8, 4, 4, 0, 'lib/users.mjs が、loginUsers を export しない(アカウント.addMethod が「' || h || '」のときは、テストの中で作る利用者をログインの setup から外す)' FROM 字, 中作 WHERE v AND NOT 利 REGEXP '\bexport\s+(?:const|let|var|(?:async\s+)?function\*?)\s+loginUsers\b|\bexport\s*\{[^}]*\bloginUsers\b[^}]*\}';
INSERT INTO 線 SELECT 8, 4, 5, 0, 'lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない(アカウント.addMethod が「' || h || '」のときは、テストの中で作る利用者の setup を作らない)' FROM 字, 中作 WHERE v AND (NOT 認 REGEXP '\bimport\s*\{[^}]*\bloginUsers\b[^}]*\}\s*from\s*([''"])\./users\.mjs\1' OR 認 REGEXP '\bof\s+users\b');
-- 要るデータの条件ごとの ID。ほかの工程の条件と同じ組の行(先に準備したほかの工程の行)は、比べない
CREATE TABLE 要 AS SELECT 名, min(o) AS o, json_group_array(DISTINCT 件 ORDER BY 件) AS 件ら FROM (SELECT x.value AS 名, i * 1000 + x.key AS o, 件 FROM 整, json_each(整.o, '$."文"') x WHERE 可) GROUP BY 名;
CREATE TABLE 全欄 AS SELECT x.key AS i, x.value ->> '$.name' AS 名, x.value ->> '$.status' AS st, json_type(x.value, '$.notCreated') IS NOT NULL AS 作らず, ifnull(刈る(x.value ->> '$.notCreated'), '') <> '' AND ifnull(x.value ->> '$.name', '') REGEXP '仮-\d+' AS 残す, x.value AS o, (SELECT json_group_array(DISTINCT value ORDER BY value) FROM json_each(x.value, '$.caseIds') WHERE json_type(x.value, '$.caseIds') = 'array') AS 件ら FROM a, json_each(情, '$.categories."データ".requiredData') x WHERE json_type(情, '$.categories."データ".requiredData') = 'array';
CREATE TABLE 欄 AS SELECT * FROM 全欄 f WHERE EXISTS (SELECT 1 FROM 要 WHERE 要.名 = f.名 AND 要.件ら = f.件ら) OR NOT EXISTS (SELECT 1 FROM a, json_each(j, '$."ほかの工程"') x WHERE x.value ->> '$."名"' = f.名 AND (SELECT json_group_array(DISTINCT value ORDER BY value) FROM json_each(x.value, '$.ID')) = f.件ら);
INSERT INTO 線 SELECT 8, 5, -1, 0, 情道 || ' に、配列 データ.requiredData がない' FROM a WHERE json_type(情, '$.categories."データ".requiredData') IS NOT 'array';
INSERT INTO 線 SELECT 8, 5, 要.o, 0, '要るデータの条件(データ.requiredData)「' || 要.名 || '」の' || CASE 数 WHEN 0 THEN '行がない(テストケースの JSON の ' || 期 || ' が使う)' WHEN 1 THEN '欄 caseIds が ' || ifnull(有, '空') || ' で、テストケースの JSON から作った ' || 期 || ' と違う' ELSE '行が ' || 数 || ' 行ある(1 行のはず)' END
  FROM (SELECT 要.*, (SELECT count(*) FROM 欄 WHERE 欄.名 = 要.名) AS 数, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(要.件ら)) AS 期, (SELECT group_concat(x.value, '、' ORDER BY x.key) FROM 欄, json_each(欄.件ら) x WHERE 欄.名 = 要.名) AS 有 FROM 要) 要 WHERE 数 <> 1 OR 有 IS NOT 期;
INSERT INTO 線 SELECT 8, 5, 1e12 + i, 0, '要るデータの条件(データ.requiredData)「' || ifnull(名, 'undefined') || '」は、テストケースの JSON の前提条件にない' FROM 欄 WHERE NOT EXISTS (SELECT 1 FROM 要 WHERE 要.名 = 欄.名);
INSERT INTO 止 SELECT 8, 7, '読めないか、JSON の形でない: ' || (v ->> '$."道"') FROM 決 WHERE g > 1 AND NOT ifnull(v ->> '$."ない"', 0) AND 読み解く(全文(v ->> '$."道"')) IS NULL LIMIT 1;
INSERT INTO 止 SELECT 8, 8, j ->> '$."秘密の誤り"' FROM a WHERE j ->> '$."秘密の誤り"' IS NOT NULL;
INSERT INTO 線 SELECT 8, 9, u.key, 0, '利用者 ' || (u.value ->> '$."名"') || '(呼び名「' || (u.value ->> '$."役"') || '」): 合格した「' || (u.value ->> '$."名"') || ' でログインする」のテストが work/results/setup/report.json にない' FROM a, 中作, json_each(j, '$."利用者"') u WHERE NOT (中作.v AND u.value ->> '$."追加"') AND NOT EXISTS (SELECT 1 FROM 果 WHERE 題 = (u.value ->> '$."名"') || ' でログインする' AND st = 'passed');
CREATE TABLE 要件 AS SELECT 欄.*, 'データ.requiredData ' AS 頭, ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(o, '$.caseIds') WHERE json_type(o, '$.caseIds') = 'array'), '') AS 並, 残す OR (件ら <> '[]' AND NOT EXISTS (SELECT 1 FROM json_each(件ら) WHERE value NOT IN (SELECT 件 FROM 飛))) AS 済 FROM 欄;
INSERT INTO 線 SELECT 8, 10, i, -2, 頭 || 並 || ': 欄 notCreated を持ち、条件「' || 名 || '」が仮-番号を持たない' FROM 要件 WHERE 作らず AND NOT 残す;
INSERT INTO 線 SELECT 8, 10, i, -1, 頭 || 並 || ': 状態が「' || ifnull(st, 'undefined') || '」' FROM 要件 WHERE NOT 済 AND st IS NOT 'できている';
-- 群のテストは、すべて合格し、データができている証の題名のどちらかを持つ
INSERT INTO 線 SELECT 8, 10, i, x.key, 頭 || x.value || ': 状態が「できている」で、群「[準備] ' || s || '-' || x.value || '」に、すべて合格し「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」を持つテストがない' FROM 要件, a, json_each(要件.o, '$.caseIds') x
  WHERE NOT 済 AND st = 'できている' AND x.value NOT IN (SELECT 件 FROM 飛) AND NOT ifnull((SELECT min(r.st = 'passed') AND max(題 IN ('手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める')) FROM 果 r WHERE 群 = '[準備] ' || s || '-' || x.value), 0);
-- ── 9 秘密の値: 値も当たった字も持たず、ファイルの名前と種類の数と、利用者の <名前> と、当たった場所だけを受ける ──
INSERT INTO 線 SELECT 9, 1, x.key, 0, x.value FROM a, json_each(j, '$."秘密"."値"."形の外れ"') x;
INSERT INTO 線 SELECT 9, 2, x.key, 0, (x.value ->> '$."ファイル"') || ': 秘密の値が ' || (x.value ->> '$."種類"') || ' 種類ある' FROM a, json_each(j, '$."秘密"."値"."当たり"') x;
INSERT INTO 線 SELECT 9, 3, k, 0, 道 || ' が、git の除外にない(setting-up-e2e-test-harness が、git の除外のファイルに、git のルートからのパスで e2e/secrets/ を追加する)' FROM (SELECT -1 AS k, 'secrets/' AS 道 FROM a WHERE j ->> '$."秘密"."値"."リポジトリ"' AND NOT j ->> '$."秘密"."値"."フォルダの除外"' AND json_array_length(j, '$."秘密"."値"."ここ"') > 0 UNION ALL SELECT x.key, x.value ->> '$."道"' FROM a, json_each(j, '$."秘密"."値"."ここ"') x WHERE j ->> '$."秘密"."値"."リポジトリ"' AND NOT x.value ->> '$."除外"');
INSERT INTO 線 SELECT 9, 4, x.key, 0, '利用者 ' || (x.value ->> '$."利用者"') || ' のパスワードの値が、' || (x.value ->> '$."場所"') || ' に含まれる(当たった字は出さない。その名前か呼び名か題名を変える)' FROM a, json_each(j, '$."秘密"."値"."含む"') x;
-- ── 10 試しのファイル、11 URL で開く ──
CREATE TABLE 置場 AS SELECT j ->> '$."場"' AS 場 FROM a;
INSERT INTO 止 SELECT 10, 0, '読めない: ' || 場 || '(ENOENT)' FROM 置場 WHERE NOT フォルダか(場);
INSERT INTO 線 SELECT 10, 1, x.key, 0, 場 || '/' || x.value || ': 試しのファイルが残っている' FROM 置場, json_each(CASE WHEN フォルダか(場) THEN 一覧(場, 0) ELSE '[]' END) x WHERE substr(x.value, 1, 3) = '試し-';
INSERT INTO 線 SELECT 11, 1, 順, 0, 文 FROM 開違;
-- ── まとめ。止まった準備の検査は 2、違反のある準備の検査は 1 ──
CREATE TABLE 停 AS SELECT g, min(段) AS 段, 文 FROM 止 GROUP BY g;
CREATE TABLE 出 AS SELECT 線.* FROM 線 LEFT JOIN 停 USING (g) WHERE 停.段 IS NULL OR 線.段 < 停.段;
CREATE TABLE 号 AS SELECT g, 名, CASE WHEN g IN (SELECT g FROM 停) THEN 2 WHEN g IN (SELECT g FROM 出) THEN 1 ELSE 0 END AS c FROM 検査;
INSERT INTO 出 SELECT g, 1e6, 0, 0, 文 FROM 停 UNION ALL SELECT g, 1e7, 0, 0, '準備の検査 ' || 名 || ': 終了コード ' || c FROM 号;
CREATE TABLE 計 AS SELECT max(c) AS c, (SELECT group_concat(名, '、' ORDER BY g) FROM 号 WHERE c > 0) AS 名ら, (SELECT '準備の検査 ' || 名 || ': ' || 文 FROM 停 JOIN 検査 USING (g) ORDER BY g LIMIT 1) AS 訳 FROM 号;
INSERT INTO 出 SELECT 0, 0, 0, 0, '呼び出しの誤りか読むファイルがない: ' || 訳 FROM 計 WHERE c = 2;
INSERT INTO 出 SELECT 12, 0, x.key, 0, x.value FROM a, json_each(j, '$."知らせ"') x;
INSERT INTO 出 SELECT 12, 1, min(i), k, '呼び名の役割: ' || 呼 || ': ' || ifnull((SELECT group_concat(value ->> '$[0]', '、' ORDER BY key) FROM json_each(役)), '') FROM 呼役 WHERE json_array_length(役) >= 2 OR 役 ->> '$[0][0]' IS NOT 呼 GROUP BY 呼;
INSERT INTO 出 SELECT 12, 2 + d.value, i, k * 100 + n, CASE d.value WHEN 0 THEN '当たる利用者のいない呼び名の行: ' || 件 || ': ' || 役 ELSE '保留にする理由: ' || 件 || ': 呼び名の対応が無い。info/利用者の呼び名.json の欄「対応」に追加する行: { "呼び名": ' || json_quote(役) || ', "役割": "<利用者のファイルの役割の名前>" }' END FROM 欠役, json_each('[0,1]') d;
INSERT INTO 出 SELECT 12, 4, x.key, 0, '利用者の呼び名.json の形の外れ: ' || x.value FROM a, json_each(j, '$."呼び名の誤り"') x;
-- 工程がないときは、準備の検査を 1 つも出さずに、呼び出しの誤りだけを出す
CREATE TABLE 工程なし AS SELECT '呼び出しの誤り: 決まり/まとめ.sql/準備の検査.sql 準備の工程:=<工程>' AS 文 FROM a WHERE s IS NULL;
DELETE FROM 出 WHERE EXISTS (SELECT 1 FROM 工程なし);
INSERT INTO 出 SELECT 0, 0, 0, 0, 文 FROM 工程なし;
CREATE TABLE 中止 AS SELECT '準備の検査を実行できない(' || 文 || ')。' AS 理由, 2 AS c FROM 工程なし
  UNION ALL SELECT '準備の検査 ' || 名ら || ' の終了コードが 0 でない' || CASE c WHEN 2 THEN '(呼び出しの誤りか読むファイルがない: ' || 訳 || ')' ELSE '' END || '。', c FROM 計 WHERE c > 0 LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(文 ORDER BY g, 段, i, k) FROM 出
  UNION ALL SELECT '終了', CASE WHEN ファイルか(刈る(情 ->> '$.categories."データ".counting.dbFile.value')) THEN '0' ELSE '5' END FROM a
  UNION ALL SELECT '後で中止', json_object('理由', 理由, '次', 'setting-up-e2e-test-data で、理由が挙げた step からテスト準備をしてから、もう一度依頼する。', '終了', c) FROM 中止;
-- ■ 準備の秘密.sql
-- 目的: 準備の検査 9(秘密の値)の材料。secrets/ の形の外れの文、秘密の値を持つファイルと種類の数、パスワードの値を含む場所の番号を返す。値と当たった字は返さない。合否は 決まり/まとめ.sql/準備の検査.sql が決める
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/秘密.sql
-- 先に: まとめ.sql/準備の秘密の元.sql
-- 先に: まとめ.sql/秘密の値.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 題名は字のまま探し、ほかの場所は、同じ利用者の ID と _ROLE の字の中の一致を除いて探す
CREATE TABLE 秘_場所 AS SELECT p.key AS k, p.value ->> '$[0]' AS 字, p.value ->> '$[1]' AS 題 FROM ファイル, json_each(中身, '$."場所"') p WHERE 名前 = '秘の材料';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '形の外れ', (SELECT json_group_array(文 ORDER BY 順) FROM 値_外れ)
  UNION ALL SELECT '当たり', (SELECT json_group_array(json_object('ファイル', 道, '種類', 種類) ORDER BY 順) FROM 値_当たり WHERE 種類 > 0)
  UNION ALL SELECT '含む', (SELECT json_group_array(json_array(i, k) ORDER BY i, k) FROM 値_人, 秘_場所 WHERE password <> ''
    AND instr(iif(題, 字, replace(replace(字, iif(id <> password AND instr(id, password), id, ''), ''), iif(role <> password AND instr(role, password), role, ''), '')), password));
-- ■ 準備の秘密の元.sql
-- 目的: 決まり/まとめ.sql/秘密の値.sql が読む表 終_本(探さないテストケースの JSON)と 秘_探す先(探すファイル)を、準備の検査 9 の材料から作る。決まり/まとめ.sql/秘密.sql のあとに流す
CREATE TABLE 終_本 AS SELECT 中身 ->> '$."元の道"' AS p FROM ファイル WHERE 名前 = '秘の材料';
CREATE TABLE 秘_探す先 AS SELECT e.key AS 順, e.value AS 道 FROM ファイル, json_each(中身, '$."探す先"') e WHERE 名前 = '秘の材料';
-- ■ 画面の字の入力.sql
-- 共通の 決まり/まとめ.sql/画面を開く呼び出し.sql に渡す字の表。決まり/まとめ.sql/準備の検査.sql と 決まり/まとめ.sql/静的な確かめ.sql が、その決まりと 決まり/まとめ.sql/画面を開く.sql の前に「先に」で読む
CREATE TABLE コード(f INTEGER PRIMARY KEY, 道 TEXT, 本文 TEXT);
INSERT INTO コード SELECT x.key AS f, x.value ->> '$."道"' AS 道, x.value ->> '$."本文"' AS 本文 FROM ファイル, json_each(中身, '$."ファイル"') x WHERE 名前 = '開く';
-- 呼び出しは伏せていない本文から読み、出す字は、秘密の値を別の字にした本文から取る
CREATE TABLE 伏字(f INTEGER PRIMARY KEY, 本文 TEXT);
INSERT INTO 伏字 SELECT x.key, x.value ->> '$."伏せ"' FROM ファイル, json_each(中身, '$."ファイル"') x WHERE 名前 = '開く';
-- ■ 画面を開く.sql
-- 画面を開く呼び出しと読む部品のパスの合否。決まり/まとめ.sql/準備の検査.sql と 決まり/まとめ.sql/静的な確かめ.sql が「先に」で読む。入力は、e2e-facts.mjs の openInput が作る事実「開く」と、共通の 決まり/まとめ.sql/画面を開く呼び出し.sql の表 原、開呼、読部
-- テストのファイルは、その行の始まりの画面の URL と、総合の手順の途中で開いてよい URL(その手順の注記の下だけ)と、clearState か credentials.user のあとのログインの画面だけを開く。lib/auth.setup.e2e.ts は、ログインの画面とログインのあとの最初の画面だけを開く。ほかの部品は、どの URL も開かない
-- 読む部品は、相対のパス(根の中の、テストのファイルでない物)と、node: と e2e と @e2e-dev/web だけとする。違反は、ファイルの 1 行に 1 つだけ出す。結果は、表 開違(順, 文)
CREATE TABLE 開 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '開く';
-- ログインの URL(入口の login と home)。前後の空白を除き、「なし」は開かない。字でない値は、欄がないものにする。
-- 関数は NUL で字が切れるので、空白は組み込みの trim で除く(除く字は、JavaScript の trim と同じ)
CREATE TABLE 入 AS SELECT 欄, 字, CASE WHEN 字 AND t <> 'なし' THEN t END AS u
  FROM (SELECT k.value AS 欄, coalesce(json_type(j, '$."入口".' || k.value) = 'text', 0) AS 字,
    trim(j ->> ('$."入口".' || k.value), char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279)) AS t
    FROM 開, json_each('["login","home"]') k);
CREATE TABLE 開行 AS SELECT x.value ->> '$.ID' AS 件, x.value AS o FROM 開, json_each(開.j, '$."行"') x;
-- テストのファイルごとの ID(件)。置き場と名前が「<工程>-<ID>」か「試し-<ID>」か、試しのファイルの持ち主。試した は、試しのファイルの置き場の試しのファイル
CREATE TABLE 開元 AS SELECT x.key AS f, x.value ->> '$."道"' AS 道, x.value -> '$."持主"' AS 持, 開.j ->> '$."工程"' AS 工程, 開.j ->> '$."置き場"' AS 置,
    (x.value ->> '$."道"') = (開.j ->> '$."認証"') AS 認,
    親(x.value ->> '$."道"') = (開.j ->> '$."試し置き場"') AND 名前(x.value ->> '$."道"') REGEXP '^試し-.+\.e2e\.[a-z]+$' AS 試した
  FROM 開, json_each(開.j, '$."ファイル"') x;
CREATE TABLE 開ファ AS SELECT f, 道, 認, 試した AND 持 ->> '$.id' IS NULL AS 未定, coalesce(
    (SELECT 件 FROM 開行 WHERE 親(道) = 置 AND 名前(道) REGEXP '^(?:' || 逃がす(工程) || '|試し)-' || 逃がす(件) || '\.e2e\.[a-z]+$' ORDER BY length(件) DESC LIMIT 1),
    CASE WHEN 試した AND 持 ->> '$.stage' = 工程 AND 持 ->> '$.id' IN (SELECT 件 FROM 開行) THEN 持 ->> '$.id' END) AS 件
  FROM 開元;
-- 準備の確かめのファイルの群「[準備] <工程>-<ID>」の、括弧の中の範囲
CREATE TABLE 群 AS SELECT g.f, g.件, g.paren AS 始, coalesce((SELECT min(z.p) + 1 FROM 深 o, 深 z WHERE o.f = g.f AND o.p = g.paren AND z.f = g.f AND z.p > g.paren AND z.d = o.d - 1), g.長) AS 終
  FROM (SELECT f, 件, p + instr(m, '(') - 1 AS paren, 長 FROM (
    SELECT a.f, i.件, x.key AS k, x.value AS m, sum(length(x.value)) OVER (PARTITION BY a.f, i.件 ORDER BY x.key) - length(x.value) AS p, length(原.b) AS 長
    FROM 開ファ a JOIN 開元 e USING (f) JOIN 原 USING (f), (SELECT DISTINCT 件 FROM 開行) i, json_each(分ける(原.s, '(\bdescribe\s*\(\s*(?:''\[準備\] ' || 逃がす(e.工程) || '-' || 逃がす(i.件) || '''|"\[準備\] ' || 逃がす(e.工程) || '-' || 逃がす(i.件) || '"|`\[準備\] ' || 逃がす(e.工程) || '-' || 逃がす(i.件) || '`))')) x
    WHERE a.件 IS NULL AND 親(a.道) = e.置 AND 名前(a.道) REGEXP '^準備の確かめ\.e2e\.[a-z]+$') WHERE k % 2 = 1) g;
-- テストケースの ID は、置き場と名前で決まる ID か、呼び出しを含む群の ID。手順は、呼び出しの行より上で一番近い手順の注記(// <番号>. )の番号
CREATE TABLE 呼 AS SELECT a.f, a.道, a.認, row_number() OVER (PARTITION BY a.f ORDER BY c.位) - 1 AS n, c.行, c.url AS u, c.字,
    coalesce(a.件, (SELECT g.件 FROM 群 g WHERE g.f = a.f AND g.始 <= c.位 AND c.位 < g.終 ORDER BY g.始 LIMIT 1)) AS 件,
    (SELECT CAST(全部の語('^\s*//\s*(\d+)\.\s', l.value) ->> 0 AS INTEGER) FROM json_each(原.行) l WHERE l.key < c.行 AND l.value REGEXP '^\s*//\s*\d+\.\s' ORDER BY l.key DESC LIMIT 1) AS 手,
    substr(原.b, 1, c.位) REGEXP '\b(clearState|credentials\s*\.\s*user)\s*\(' AS 直
  FROM 開ファ a JOIN 原 USING (f) JOIN 開呼 c USING (f);
-- 読む部品。許すのは node: と e2e と @e2e-dev/web のパッケージ。先は、相対のパスの指すファイル
CREATE TABLE 読む AS SELECT a.f, row_number() OVER (PARTITION BY a.f ORDER BY x.位) - 1 AS n, x.行, x.部品, x.字,
    coalesce(x.元 REGEXP '^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))', 0) AS 許す, CASE WHEN x.元 GLOB '.*' THEN 道(親(a.道), x.元) END AS 先
  FROM 開ファ a JOIN 読部 x USING (f);
-- 開いてよい URL。並びは、違反の行に出す順
CREATE TABLE 許(件 TEXT, 手 INTEGER, 順 INTEGER, u TEXT);
INSERT INTO 許 SELECT 件, NULL, x.key, x.value FROM 開行, json_each(o, '$."始"') x;
INSERT INTO 許 SELECT 件, x.value ->> '$.no', 1000 + x.key, x.value ->> '$.url' FROM 開行, json_each(o, '$."途"') x;
INSERT INTO 許 SELECT '(認証)', NULL, iif(欄 = 'login', 0, 1), u FROM 入 WHERE u <> '' ORDER BY 欄 DESC;
-- URL の比べ方。origin を外し、クエリをキーの順に並べる。型の :<名前> は、/ ? # & = を含まない 1 字以上に当てる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない
CREATE TABLE URL(u TEXT PRIMARY KEY);
CREATE VIEW URLの形 AS
  WITH a AS (SELECT u, 刈る(u) AS t, coalesce(全部の語('^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]*', 刈る(u)) ->> 0, '') AS o FROM URL),
    b AS (SELECT u, lower(o) AS 源, CASE WHEN length(t) = length(o) THEN '/' ELSE substr(t, length(o) + 1) END AS r FROM a),
    c AS (SELECT u, 源, CASE WHEN instr(r, '#') THEN substr(r, 1, instr(r, '#') - 1) ELSE r END AS p, CASE WHEN instr(r, '#') THEN substr(r, instr(r, '#')) ELSE '' END AS h FROM b),
    d AS (SELECT u, 源, h, CASE WHEN instr(p, '?') THEN substr(p, 1, instr(p, '?') - 1) ELSE p END AS p, CASE WHEN instr(p, '?') THEN substr(p, instr(p, '?') + 1) ELSE '' END AS q FROM c),
    e AS (SELECT u, 源, p || coalesce((SELECT '?' || group_concat(value, '&' ORDER BY 分ける(value, '=') ->> 0, key) FROM json_each(分ける(q, '&')) WHERE value <> ''), '') || h AS 正 FROM d)
  SELECT u, 源, 正, '^' || (SELECT group_concat(CASE WHEN key % 2 THEN '[^/?#&=]+' ELSE 逃がす(value) END, '' ORDER BY key) FROM json_each(分ける(正, '(:[A-Za-z_][A-Za-z0-9_]*)'))) || '$' AS 型 FROM e;
INSERT OR IGNORE INTO URL SELECT u FROM 許 UNION SELECT u FROM 呼 WHERE u IS NOT NULL;
CREATE TABLE 正 AS SELECT * FROM URLの形;
CREATE TABLE 呼許 AS SELECT 呼.f, 呼.n, 許.順, 許.u FROM 呼 JOIN 許 ON 許.件 = CASE WHEN 認 THEN '(認証)' ELSE 呼.件 END AND (許.手 IS NULL OR 許.手 = 呼.手);
CREATE TABLE 開違(順 INTEGER PRIMARY KEY, 文 TEXT);
INSERT INTO 開違(文) SELECT '準備情報.json に、ログイン.urls.' || k.value || ' の値がない' FROM 開, json_each('["loginUrl","homeUrl"]') k JOIN 入 ON 入.欄 = CASE k.key WHEN 0 THEN 'login' ELSE 'home' END WHERE NOT 入.字 AND json_type(j, '$."入口"') IS NOT NULL ORDER BY k.key;
CREATE TABLE 悪い呼び AS SELECT f, n, 行, 道 || ':' || 行 || ': ' || 字 || '(' || CASE WHEN 認 THEN 'auth.setup が開いてよい URL: ' WHEN 件 IS NOT NULL THEN 件 || ' が開いてよい URL: ' ELSE 'テストケースの ID を持たない部品は URL を開かない' END
    || CASE WHEN 認 OR 件 IS NOT NULL THEN coalesce((SELECT group_concat(k.u, '、' ORDER BY 順) FROM 呼許 k WHERE k.f = 呼.f AND k.n = 呼.n), 'なし') ELSE '' END || ')' AS 文
  FROM 呼, 開 WHERE NOT coalesce((SELECT max((a.源 = '' OR a.源 = b.源) AND a.正 REGEXP b.型) FROM 正 a, (SELECT k.u FROM 呼許 k WHERE k.f = 呼.f AND k.n = 呼.n UNION SELECT u FROM 入 WHERE 欄 = 'login' AND 直 AND 件 IS NOT NULL) k JOIN 正 b ON b.u = k.u WHERE a.u = 呼.u), 0);
CREATE TABLE 悪い部品 AS SELECT f, n, 道 || ':' || 行 || ': ' || CASE
    WHEN 部品 IS NULL THEN 字 || CASE WHEN 字 GLOB 'createRequire*' THEN '(createRequire で部品を読まない)' ELSE '(読む部品のパスが文字列のリテラルでない)' END
    ELSE 'import ' || 部品 || CASE WHEN 先 IS NULL THEN '(パッケージは node: と e2e と @e2e-dev/web だけを読み、ほかは ' || 根 || ' の中の相対のパスで読む)'
      WHEN instr(先, '/') = 0 AND 先 NOT GLOB '..*' THEN '(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)' WHEN NOT 中 THEN '(' || 根 || ' の外の部品を読まない)' ELSE '(テストのファイルを部品として読まない)' END END AS 文
  FROM (SELECT x.*, a.道, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(開.j, '$."根"')) AS 根,
      EXISTS (SELECT 1 FROM json_each(開.j, '$."根"') r WHERE x.先 = r.value OR substr(x.先, 1, length(r.value) + 1) = r.value || '/') AS 中 FROM 読む x JOIN 開ファ a USING (f), 開)
  WHERE NOT 許す AND NOT (先 IS NOT NULL AND 中 AND NOT 先 REGEXP '\.e2e(\.[a-z]+)?$');
INSERT INTO 開違(文) SELECT 文 FROM (
  SELECT f, 0 AS 段, 0 AS n, 道 || ': ' || (j ->> '$."決まらない"') AS 文 FROM 開ファ, 開 WHERE 未定
  UNION ALL SELECT f, 1, n, 文 FROM 悪い呼び a WHERE NOT EXISTS (SELECT 1 FROM 悪い呼び b WHERE b.f = a.f AND b.行 = a.行 AND b.n < a.n)
  UNION ALL SELECT f, 2, n, 文 FROM 悪い部品) ORDER BY f, 段, n;
-- ■ 秘密の値.sql
-- 目的: 終わりの条件 9(秘密の値)の材料。secrets/ の 2 つのファイルの形の外れ(表 値_外れ)と、_ID と _PASSWORD の 6 文字以上の値を持つファイル(表 値_当たり)を作る。共通の 決まり/まとめ.sql/秘密.sql、決まり/まとめ.sql/秘密の当たり.sql、決まり/まとめ.sql/終わりの材料.sql のあとに流す。合否は 決まり/まとめ.sql/終わりの条件.sql が決める
-- 利用者は、名前が英大文字と数字と _ だけの全員(3 行がそろわない利用者を含む)。値と当たった字は、値_外れ と 値_当たり に入れない。元のテストケースの JSON(表 終_本 の p。実のパスで比べる)は探さない
CREATE TABLE 値_人 AS SELECT row_number() OVER (ORDER BY n, 名) - 1 AS i, 'secrets/' || file AS 所, n, 名, name, ifnull(id, '') AS id, ifnull(role, '') AS role, ifnull(password, '') AS password FROM 秘_全員 WHERE 名 NOT GLOB '*[^A-Z0-9_]*';
CREATE TABLE 値_外れ AS SELECT row_number() OVER (ORDER BY 大, i, 小) AS 順, 文 FROM (
  SELECT 0 AS 大, n * 100000 + i AS i, 0 AS 小, 'secrets/' || f || ': 変数 ' || 変数 || ' が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない' AS 文 FROM 秘_変数 WHERE NOT 変数 REGEXP '^E2E_USER_[A-Z0-9_]+_(ID|ROLE|PASSWORD)$'
  UNION ALL SELECT 1, i, 0, '利用者 ' || 名 || ': secrets/users.env と ' || 所 || ' の両方にある(1 つのファイルだけに置く)' FROM 値_人 WHERE n = 1 AND 名 IN (SELECT 名 FROM 値_人 WHERE n = 0)
  UNION ALL SELECT 1, i, k.o, 所 || ': 利用者 ' || 名 || ' の E2E_USER_' || 名 || '_' || k.欄 || ' がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)' FROM 値_人, (SELECT 1 AS o, 'ID' AS 欄 UNION ALL SELECT 2, 'ROLE' UNION ALL SELECT 3, 'PASSWORD') k WHERE CASE k.o WHEN 1 THEN id WHEN 2 THEN role ELSE password END = ''
  UNION ALL SELECT 1, i, 4, 所 || ': 利用者 ' || 名 || ' のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)' FROM 値_人 WHERE password <> '' AND length(password) + json_array_length(分ける(password, '[\u{10000}-\u{10FFFF}]')) - 1 < 6
  UNION ALL SELECT 1, i, 5, 所 || ': 追加した利用者 ' || 名 || ' の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない' FROM 値_人 WHERE n = 1 AND (substr(名, 1, 4) <> 'E2E_' OR id <> '' AND substr(id, 1, 4) <> 'e2e-'));
CREATE TABLE 値_値 AS SELECT DISTINCT v, id, role FROM (SELECT iif(id = name, '', id) AS v, id, role FROM 値_人 UNION ALL SELECT password, id, role FROM 値_人) WHERE length(v) + json_array_length(分ける(v, '[\u{10000}-\u{10FFFF}]')) - 1 >= 6;
CREATE TABLE 値_当たり AS SELECT 順, 道, (SELECT count(DISTINCT v) FROM 値_値 WHERE instr(replace(replace(t, iif(id <> v AND instr(id, v), id, ''), ''), iif(role <> v AND instr(role, v), role, ''), ''), v)) AS 種類
  FROM (SELECT 順, 道, 全文(道) AS t FROM 秘_探す先 WHERE ifnull(実体(道), 解く(道)) IS NOT (SELECT ifnull(実体(p), 解く(p)) FROM 終_本)) WHERE t IS NOT NULL;
-- ■ 終わりの材料.sql
-- 決まり/まとめ.sql/終わりの条件.sql が「先に」で読む材料。読めない物は、その場所の「誤り」にする。静的な確かめと秘密の値は、e2e-facts.mjs の事実「終」の欄を使う
CREATE TABLE 終_段 AS SELECT s, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 技, CASE WHEN s <> '' THEN 'cases/' || s END AS 場 FROM (SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '終わり'), '') AS s);
CREATE TABLE 終_読(名 TEXT, n INTEGER, 組 INTEGER, 道 TEXT, 外す INTEGER);
INSERT INTO 終_読 SELECT v.value ->> '$[0]', 0, v.value ->> '$[2]', CASE WHEN v.value ->> '$[1]' LIKE 'work/%' THEN '' ELSE 場 || '/' END || (v.value ->> '$[1]'), v.value ->> '$[3]' FROM 終_段, json_each('[["場所","テストケースの場所.json",0,1],["仕分け素","仕分け.json",0,0],["仕分け","仕分け.json",0,1],["突合","突き合わせ.json",0,1],["計画","テストデータの計画.json",0,1],["報","work/results/all-1/report.json",0,0],["報","work/results/all-2/report.json",1,0]]') v WHERE 場 IS NOT NULL;
CREATE TABLE 終_単 AS SELECT d.value AS 名 FROM 終_段, json_each(一覧('work/results/single', 0)) d WHERE 場 IS NOT NULL AND substr(d.value, 1, length(s) + 1) = s || '-';
INSERT INTO 終_読 SELECT '報', row_number() OVER (ORDER BY 名) - 1, 2, 'work/results/single/' || 名 || '/report.json', 0 FROM 終_単;
CREATE TABLE 終_中 AS SELECT 名, n, 組, 道, 全 IS NULL AS 無, 読み解く(CASE WHEN 外す AND substr(全, 1, 1) = char(65279) THEN substr(全, 2) ELSE 全 END) AS j FROM (SELECT *, 全文(道) AS 全 FROM 終_読);
-- 仕分けの行と提案。組でない要素は空の組にする(->> が止まらないように)
CREATE TABLE 終_要(名 TEXT, 欄 TEXT, key INTEGER, value TEXT);
INSERT INTO 終_要 SELECT 名, c.value, x.key, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END FROM 終_中, json_each('["行","テストケースの修正の提案"]') c,
  json_each(CASE WHEN json_type(終_中.j, '$."' || c.value || '"') = 'array' THEN 終_中.j -> ('$."' || c.value || '"') ELSE '[]' END) x WHERE 名 IN ('仕分け', '突合');
CREATE VIEW 終_誤(名, 道, 文) AS SELECT 名, 道, CASE WHEN 無 THEN '読めない: ' || 道 || '(' || CASE WHEN 在るか(道) THEN 'EACCES' ELSE 'ENOENT' END || ')' ELSE 'JSON の形でない: ' || 道 END FROM 終_中 WHERE j IS NULL;
CREATE VIEW 終_誤2(名, 文) AS SELECT 名, 道 || ' を JSON として読めない(' || CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END || ')' FROM 終_中 WHERE j IS NULL;
CREATE TABLE 終_本 AS SELECT p, 全 IS NULL AS 無, 読み解く(CASE WHEN substr(全, 1, 1) = char(65279) THEN substr(全, 2) ELSE 全 END) AS j FROM (
  SELECT p, 全文(p) AS 全 FROM (SELECT coalesce((SELECT CASE WHEN json_type(j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(j ->> '$."テストケースの JSON"'), '') END FROM 終_中 WHERE 名 = '場所'), 場 || '/テストケースの場所.json') AS p
    FROM 終_段 WHERE 場 IS NOT NULL));
CREATE TABLE 終_本誤 AS SELECT coalesce(
    (SELECT p || ' がスキーマの形を満たさない(' || p || ' を JSON として読めない(' || CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END || '))' FROM 終_本 WHERE j IS NULL),
    (SELECT p || ' がスキーマの形を満たさない(' || (決まりの結果(道(技, 'scripts/shared/まとめ.sql/テストケース.sql'),
       json_object('元', json_object('中身', json(j)), '元のパス', json_object('値', 解く(p)), 'スキルのフォルダ', json_object('値', 技)), NULL) ->> '$."出す物"."行"[0]') || ')' FROM 終_本, 終_段 WHERE j IS NOT NULL)) AS 文;
CREATE TABLE 終_前 AS SELECT c.key AS i, c.value AS o,
  (SELECT CASE WHEN nums IS NOT NULL AND NOT t REGEXP '仮-\d+' THEN t || '(' || nums || ')' ELSE t END FROM (SELECT rtrim(刈る(coalesce(c.value ->> '$."前提条件"."実施する利用者"."役割"', '')), '。') AS t,
     (SELECT group_concat('仮-' || value, '、' ORDER BY key) FROM json_each(coalesce(c.value -> '$."前提条件"."実施する利用者"."仮の番号"', '[]'))) AS nums)) AS 誰,
  (SELECT CASE WHEN nums IS NOT NULL AND NOT t REGEXP '仮-\d+' THEN t || '(' || nums || ')' ELSE t END FROM (SELECT rtrim(刈る(coalesce(c.value ->> '$."前提条件"."事前のデータ"."内容"', '')), '。') AS t,
     (SELECT group_concat('仮-' || value, '、' ORDER BY key) FROM json_each(coalesce(c.value -> '$."前提条件"."事前のデータ"."仮の番号"', '[]'))) AS nums)) AS 資,
  coalesce((SELECT group_concat((y.key + 1) || '. ' || (y.value ->> '$."期待結果"'), ' ' ORDER BY y.key) FROM json_each(coalesce(c.value -> '$."手順"', '[]')) y WHERE y.value ->> '$."期待結果"' IS NOT ''), '') AS 期
  FROM 終_本, 終_本誤, json_each(終_本.j, '$."テストケース"') c WHERE 終_本誤.文 IS NULL;
CREATE TABLE 終_行 AS SELECT i, json_object('ID', coalesce(o ->> '$.ID', ''),
    '仮', json(CASE WHEN coalesce(全部の語('だれ: ([^。]+)。', 'だれ: ' || 誰 || '。') ->> '$[0]', '') REGEXP '仮-\d+' OR coalesce(全部の語('データ: (.+)。\s*$', 'データ: ' || 資 || '。') ->> '$[0]', '') REGEXP '仮-\d+' THEN 'true' ELSE 'false' END),
    '番号', json(全部の語('(?:^|\s)(\d+)\. ', 期)),
    '値', json((SELECT json_group_object(n.value, json(全部の語('「([^「」]+)」', coalesce(全部の語('(?:^|\s)' || n.value || '\. ([\s\S]*?)(?=\s\d+\. |$)', 分ける(期, '(?:^|\s|(?<=。))外した項目: ') ->> '$[0]') ->> '$[0]', ''))))
      FROM json_each(全部の語('(?:^|\s)(\d+)\. ', 期)) n))) AS v FROM 終_前;
CREATE TABLE 終_名 AS SELECT d.value AS 名 FROM 終_段, json_each(一覧(場, 0)) d WHERE 場 IS NOT NULL;
CREATE TABLE 終_果 AS SELECT 道, 全 IS NULL AS 無, 読み解く(全) AS j FROM (SELECT 道, 全文(道) AS 全 FROM (SELECT 場 || '/' || 名 AS 道 FROM 終_名, 終_段 WHERE 名 REGEXP '^テストケース-結果-\d+\.json$' ORDER BY CAST(substr(名, length('テストケース-結果-') + 1) AS INTEGER) DESC LIMIT 1));
CREATE TABLE 終_比(側 TEXT, t TEXT);
INSERT INTO 終_比 SELECT 側, json_set(json_remove(j, '$."テスト環境"'), '$."テストケース"', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN type = 'object' THEN json_remove(value, '$."結果"') ELSE json_quote(value) END AS v FROM json_each(coalesce(j -> '$."テストケース"', '[]')) ORDER BY key))))
  FROM (SELECT '果' AS 側, j FROM 終_果 UNION ALL SELECT '本', j FROM 終_本) WHERE j IS NOT NULL AND json_type(j) = 'object';
CREATE TABLE 終_結 AS SELECT CASE
  WHEN NOT 在るか(場) THEN json_object('読み誤り', '読めない: ' || 場 || '(ENOENT)')
  WHEN NOT EXISTS (SELECT 1 FROM 終_果) THEN json_object('読み誤り', 場 || '/テストケース-結果-<番号>.json がない')
  ELSE (SELECT CASE WHEN r.j IS NULL THEN json_object('読み誤り', CASE WHEN r.無 THEN '読めない: ' || r.道 || '(EACCES)' ELSE 'JSON の形でない: ' || r.道 END) ELSE
    json_patch(json_object('道', r.道, '外れ', json(決まりの結果(道(技, 'scripts/shared/まとめ.sql/テストケース.sql'),
        json_object('元', json_object('中身', json(r.j)), '元のパス', json_object('値', 解く(r.道)), 'スキルのフォルダ', json_object('値', 技)), NULL) -> '$."出す物"."行"')),
    CASE WHEN (SELECT 文 FROM 終_本誤) IS NOT NULL THEN json_object('元の誤り', (SELECT 文 FROM 終_本誤)) ELSE json_object(
      '違う', json(CASE WHEN (SELECT t FROM 終_比 WHERE 側 = '果') IS (SELECT t FROM 終_比 WHERE 側 = '本') THEN 'false' ELSE 'true' END),
      '環境がある', json(CASE WHEN json_type(r.j, '$."テスト環境"') = 'text' AND 刈る(r.j ->> '$."テスト環境"') <> '' THEN 'true' ELSE 'false' END),
      '行', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('ID', coalesce(x.value ->> '$.ID', 'undefined'), '結果', coalesce(x.value ->> '$."結果"."結果"', 'undefined'),
          '環境が空', json(CASE WHEN 刈る(coalesce(x.value ->> '$."結果"."実施した環境"', '')) = '' THEN 'true' ELSE 'false' END)) AS o FROM (SELECT key, CASE WHEN type = 'object' THEN value ELSE '{}' END AS value FROM json_each(coalesce(r.j -> '$."テストケース"', '[]'))) x ORDER BY x.key)))) END) END
    FROM 終_果 r) END AS o FROM 終_段;
CREATE TABLE 終_試中 AS SELECT d.value AS 名, 'work/.e2e/try-files/' || d.value AS 道, フォルダか('work/.e2e/try-files/' || d.value) AS フ, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', d.value) ->> '$[0]' AS 間 FROM json_each(一覧('work/.e2e/try-files', 0)) d WHERE substr(d.value, 1, 3) = '試し-';
CREATE TABLE 終_試 AS SELECT 名, CASE WHEN フ THEN json_object('道', 道, 'フォルダ', json('true')) ELSE json_object('道', 道, '持ち主', CASE WHEN 間 REGEXP '^(単体|結合|総合)-.+$' THEN substr(間, 1, 2)
    ELSE (SELECT CASE WHEN count(DISTINCT value) = 1 THEN min(value) END FROM json_each(全部の語('[''"`]試し (単体|結合|総合)-' || 逃がす(間) || '(?![^\s''"`()])', coalesce(全文(道), '')))) END) END AS o
  FROM 終_試中 WHERE フ OR 間 IS NOT NULL;
CREATE TABLE 終_仕行 AS SELECT x.key AS k, (SELECT json_group_object(c.value, coalesce(x.value ->> ('$."' || c.value || '"'), '')) FROM json_each('["ID","落ちた実行","分類","原因","4 点の点検","判定(はいの数/人数)","根拠","直したファイル","直したか","変える前の確かめる文","変えた後の確かめる文"]') c) AS o,
  場 || '/' || s || '-' || coalesce(x.value ->> '$.ID', '') || '.e2e.ts' AS 道 FROM 終_要 x, 終_段 WHERE x.名 = '仕分け' AND x.欄 = '行';
CREATE TABLE 終_文 AS SELECT 道, CASE WHEN 全 IS NOT NULL THEN coalesce((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(全, '\s+')) WHERE value <> ''), '') END AS t FROM (SELECT 道, 全文(道) AS 全 FROM (SELECT DISTINCT 道 FROM 終_仕行));
CREATE TABLE 終_組 AS SELECT k, 側, i, 全部の語('^期待結果 (\d+): .+$', t) ->> '$[0]' AS num, 全部の語('^期待結果 \d+: (.+)$', t) ->> '$[0]' AS 文 FROM (
  SELECT r.k, c.value ->> '$[0]' AS 側, p.key AS i, 刈る(p.value) AS t FROM 終_仕行 r, json_each('[["前","$.\"変える前の確かめる文\""],["後","$.\"変えた後の確かめる文\""]]') c, json_each(分ける(r.o ->> (c.value ->> '$[1]'), ' / ')) p);
CREATE TABLE 終_当 AS SELECT g.k, g.側, g.i, g.num, g.文, CASE WHEN g.num IS NOT NULL AND f.t IS NOT NULL AND instr(f.t, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(g.文, '\s+')) WHERE value <> '')) > 0 THEN 'true' ELSE 'false' END AS ある
  FROM 終_組 g JOIN 終_仕行 r ON r.k = g.k JOIN 終_文 f ON f.道 = r.道;
CREATE TABLE 終_仕 AS SELECT r.k, json_set(r.o,
    '$."前"', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN num IS NULL THEN 'null' ELSE json_array(num, 文) END AS v FROM 終_当 g WHERE g.k = r.k AND g.側 = '前' ORDER BY i))),
    '$."後"', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN num IS NULL THEN 'null' ELSE json_array(num, 文) END AS v FROM 終_当 g WHERE g.k = r.k AND g.側 = '後' ORDER BY i))),
    '$."ファイル"', r.道, '$."読める"', json(CASE WHEN f.t IS NULL THEN 'false' ELSE 'true' END),
    '$."前にある"', json((SELECT json_group_array(json(ある)) FROM (SELECT ある FROM 終_当 g WHERE g.k = r.k AND g.側 = '前' ORDER BY i))),
    '$."後にある"', json((SELECT json_group_array(json(ある)) FROM (SELECT ある FROM 終_当 g WHERE g.k = r.k AND g.側 = '後' ORDER BY i)))) AS o
  FROM 終_仕行 r JOIN 終_文 f ON f.道 = r.道;
CREATE TABLE 終_表誤 AS SELECT coalesce((SELECT 文 FROM 終_誤2 WHERE 名 = '仕分け'), (SELECT 道 || ' に、欄「行」の配列がない' FROM 終_中 WHERE 名 = '仕分け' AND json_type(j, '$."行"') IS NOT 'array')) AS 文 FROM 終_段 WHERE 場 IS NOT NULL;
CREATE TABLE 終_案誤 AS SELECT coalesce((SELECT 文 FROM 終_誤2 WHERE 名 = '突合'), (SELECT 道 || ' に、欄「行」か欄「テストケースの修正の提案」の配列がない' FROM 終_中 WHERE 名 = '突合' AND (json_type(j, '$."行"') IS NOT 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT 'array'))) AS 文 FROM 終_段 WHERE 場 IS NOT NULL;
INSERT INTO 保名 SELECT 場 || '/仕分け.json', 場 || '/突き合わせ.json' FROM 終_段 WHERE 場 IS NOT NULL;
INSERT INTO 保仕 SELECT k, o ->> '$.ID', o ->> '$."分類"', o ->> '$."4 点の点検"' FROM 終_仕行 WHERE (SELECT 文 FROM 終_案誤) IS NULL;
INSERT INTO 保案 SELECT coalesce(x.value ->> '$.ID', ''), coalesce(x.value ->> '$."根拠"', '') FROM 終_要 x, 終_案誤 WHERE x.名 = '突合' AND x.欄 = 'テストケースの修正の提案' AND 終_案誤.文 IS NULL;
CREATE VIEW 終_材料(j) AS SELECT json_object('場', 場, '仕分けの道', 場 || '/仕分け.json', '突き合わせの道', 場 || '/突き合わせ.json',
  '報', json((SELECT json_group_array(json(g)) FROM (SELECT (SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN r.j IS NULL THEN json_object('パス', r.道, '誤り', (SELECT 文 FROM 終_誤 e WHERE e.道 = r.道 LIMIT 1)) ELSE json_object('パス', r.道,
        'status', r.j ->> '$.run.status', 'summary', json(coalesce(r.j -> '$.run.summary', '{}')), '誤りの件数', coalesce(json_array_length(r.j, '$.run.errors'), 0),
        'results', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('kind', x.value ->> '$.kind', 'file', x.value ->> '$.file', 'status', x.value ->> '$.status', 'title', coalesce(x.value ->> '$.titlePath[#-1]', '')) AS o
          FROM json_each(coalesce(r.j -> '$.run.results', '[]')) x WHERE coalesce(x.value ->> '$.selected', 0) NOT IN (0, '') ORDER BY x.key)))) END AS v
      FROM 終_中 r WHERE r.名 = '報' AND r.組 = g.value ORDER BY r.n)) AS g FROM json_each('[0,1,2]') g ORDER BY g.key))),
  '単体の一覧の誤り', CASE WHEN NOT 在るか('work/results/single') THEN '読めない: work/results/single(ENOENT)' WHEN NOT EXISTS (SELECT 1 FROM 終_単) THEN 'work/results/single/' || s || '-*/report.json がない' END,
  '元の誤り', (SELECT 文 FROM 終_本誤),
  '元の行', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 終_行 ORDER BY i))),
  '一覧の誤り', CASE WHEN NOT 在るか(場) THEN '読めない: ' || 場 || '(ENOENT)' END,
  'ファイル', json((SELECT json_group_array(名) FROM 終_名)),
  '案の誤り', (SELECT 文 FROM 終_案誤),
  '案', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('ID', coalesce(x.value ->> '$.ID', ''), '元の文', coalesce(x.value ->> '$."元の文"', ''), '直す案', coalesce(x.value ->> '$."直す案"', ''), '根拠', coalesce(x.value ->> '$."根拠"', ''),
      '承認', CASE WHEN x.value ->> '$."承認"' = '未承認' THEN '' ELSE coalesce(x.value ->> '$."承認"', '') END) AS o FROM 終_要 x, 終_案誤 WHERE x.名 = '突合' AND x.欄 = 'テストケースの修正の提案' AND 終_案誤.文 IS NULL ORDER BY x.key))),
  '保留にした行', json((SELECT json_group_array(id) FROM (SELECT id, min(n) AS 初 FROM (SELECT x.key AS n, 刈る(x.value ->> '$.ID') AS id, 刈る(x.value ->> '$."理由"') AS 理
      FROM 終_中, json_each(coalesce(終_中.j -> '$."保留にした行"', '[]')) x WHERE 名 = '計画' AND json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text') WHERE id <> '' AND 理 <> '' GROUP BY id ORDER BY 初))),
  '仕分けの読み誤り', (SELECT 文 FROM 終_誤 WHERE 名 = '仕分け素'),
  '仕分けの形の外れ', json(coalesce((SELECT 決まりの結果(道(技, 'scripts/shared/まとめ.sql/仕分け.sql'), json_object('元', json_object('中身', json(j))), NULL) -> '$."出す物"."行"' FROM 終_中 WHERE 名 = '仕分け素' AND j IS NOT NULL), '[]')),
  '仕分けの表の誤り', (SELECT 文 FROM 終_表誤),
  '仕分けの行', json((SELECT json_group_array(json(o)) FROM (SELECT o FROM 終_仕 ORDER BY k))),
  '保留の行の違反', json((SELECT json_group_array(文) FROM (SELECT 文 FROM 保違 ORDER BY n, k))),
  '落ち', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('パス', r.道, 'file', x.value ->> '$.file') AS o FROM 終_中 r, json_each(coalesce(r.j -> '$.run.results', '[]')) x
      WHERE r.名 = '報' AND r.j IS NOT NULL AND coalesce(x.value ->> '$.selected', 0) NOT IN (0, '') AND x.value ->> '$.kind' = 'test' AND x.value ->> '$.status' IS NOT 'passed' ORDER BY r.組, r.n, x.key))),
  '静的', json((SELECT 中身 -> '$."静的"' FROM ファイル WHERE 名前 = '終')), '秘密', json((SELECT 中身 -> '$."秘密"' FROM ファイル WHERE 名前 = '終')),
  '結果', json((SELECT o FROM 終_結)),
  '試し', json((SELECT json_group_array(json(o)) FROM (SELECT o FROM 終_試 ORDER BY 名))),
  '決まらない', '試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)') FROM 終_段;
-- ■ 終わりの条件.sql
-- 先に: まとめ.sql/保留の行.sql
-- 先に: まとめ.sql/終わりの材料.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/秘密.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/秘密の当たり.sql
-- 先に: まとめ.sql/秘密の値.sql
-- 終わりの条件 11 本(all-1 の report と rows、all-2 の report と rows、single の report と rows、仕分けの表、静的な確かめ、秘密の値、結果の JSON、試しのファイルの置き場)を確かめる(step 7-1)
-- 入力は 終わり:=<工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)。--伏せる ../../共通/scripts/read-masked.mjs:maskText と --事実 e2e-facts.mjs を付ける
-- 表示は、条件ごとの違反の行と「終わりの条件 <名前>: 終了コード <値>」の行。終了コードは 0(すべて合格)、1(不合格あり)、2(呼び出しの誤りか、読むファイルがない)
-- ── 確かめる中身 ──
-- report と rows の条件は、仕分けの ID ごとの同じ回の行の分類のすべてがアプリの不具合か保留(…)のテストが落ちていることを、違反にしない。
-- rows の条件は、実行しない行(提案の根拠で決まる行と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号の行と、テストデータの計画.json の欄「保留にした行」にある行)にテストのファイルと実行した結果がないことを違反にせず、実行しない行のテストのファイルがあることを違反にする。
-- 秘密の値の条件は、準備の検査 9 と同じ範囲(info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/)で、secrets/users.env と secrets/generated.env の利用者の _ID と _PASSWORD の 6 文字以上の値を、元のテストケースの JSON のほかから探し、2 つのファイルが利用者ごとの 3 行の形に合い、同じ <名前> が 2 つのファイルの両方にないことも見る。値は出さない。
-- 仕分けの表の条件は、分類と直したかの値の組と、4 点の点検と判定(はいの数/人数)の値の形と、アプリの不具合の行が 4 点とも通り、はいが多数であることと、保留の行が 4 点とも通ること(根拠が「テストケースが役割か所属を決めていない」で始まる同じ ID の提案を持つ保留(テストケースの修正の提案)の行は、1 点目が外れてもよい)と、判定が同数(はいの数の 2 倍が人数か、人数が 2 より少ない)の行が、保留(テストケースの修正の提案)で、根拠が「判定が割れたまま」で始まる同じ ID の提案を持つことと、保留(テストケースの修正の提案)の行が提案の表に同じ ID の行を持つことと、提案の表に承認が「する」の行がないこと(rows の条件で出す)と、提案の表のすべての行が元の文と直す案を持つことと、4 点目が外れた行が変える前と後の確かめる文を持つことと、変える前と後の確かめる文の形と、確かめる文を変えた行がコードの誤りで 4 点目が外れ、番号がテストケースの期待結果の番号にあり、変えた後の文がその番号の期待結果の「」の値をすべて持ち、変えた後の文が今のテストのファイルにあり変える前の文がないことと、同じ回の行の分類がコードの誤り、準備の不足、時々落ちるのまま落ちているテストがないことを確かめる。
-- ── 確かめる中身の終わり ──
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '終わり'), '') AS s, (SELECT j FROM 終_材料) AS j;
CREATE TABLE m AS SELECT s, j ->> '$."場"' AS 場, j ->> '$."仕分けの道"' AS 仕道, j ->> '$."突き合わせの道"' AS 突道, j ->> '$."元の誤り"' AS 元誤, j ->> '$."一覧の誤り"' AS 覧誤, j ->> '$."案の誤り"' AS 案誤 FROM a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '呼び出し', '終わりの条件のスクリプトの呼び出しが誤っている(引数に工程がない)。',
  'スクリプトの出力の違反の行を見て、テストのファイルかテスト準備の一式を直してから、もう一度依頼する。', 2 FROM a WHERE s = '';
-- 違反の行 と 読めない物。組は (条件, 区, i, k)。読めない物より後の違反は出さない
CREATE TABLE 違(c INTEGER, 区 INTEGER, i INTEGER, k INTEGER, t TEXT);
CREATE TABLE 読(c INTEGER, 区 INTEGER, i INTEGER, t TEXT);
-- ── report.json ──
CREATE TABLE 報 AS SELECT g.key + 1 AS 組, f.key AS n, f.value AS v, f.value ->> '$."パス"' AS p, f.value ->> '$."誤り"' AS 誤 FROM a, json_each(a.j, '$."報"') g, json_each(g.value) f;
CREATE TABLE 果 AS SELECT b.組, b.n, x.key AS i, x.value ->> '$.kind' AS kind, x.value ->> '$.file' AS file, x.value ->> '$.status' AS st, x.value ->> '$.title' AS title FROM 報 b, json_each(b.v, '$.results') x;
CREATE INDEX 果索引 ON 果(組, file);
CREATE TABLE 一覧の誤 AS SELECT j ->> '$."単体の一覧の誤り"' AS t FROM a;
-- ── 仕分けの同じ回の行 ──
CREATE TABLE 仕 AS SELECT x.key AS k, x.value AS v, x.value ->> '$.ID' AS id, x.value ->> '$."分類"' AS 分, x.value ->> '$."原因"' AS 因, x.value ->> '$."直したか"' AS 直,
  x.value ->> '$."4 点の点検"' AS 四, x.value ->> '$."判定(はいの数/人数)"' AS 票, x.value ->> '$."変える前の確かめる文"' AS 前, x.value ->> '$."変えた後の確かめる文"' AS 後 FROM a, json_each(a.j, '$."仕分けの行"') x;
CREATE TABLE 役 AS SELECT k, id, CASE WHEN substr(因, 1, 3) = '役割 ' AND instr(substr(因, 4), ':') > 1 THEN substr(因, 4, instr(substr(因, 4), ':') - 1) END AS r FROM 仕;
CREATE TABLE 回 AS WITH RECURSIVE g(id, k, 役, 済) AS (
  SELECT v.id, v.k, v.r, char(1) || v.r || char(1) FROM 役 v WHERE v.k = (SELECT max(k) FROM 仕 WHERE 仕.id = v.id)
  UNION ALL SELECT g.id, v.k, v.r, g.済 || v.r || char(1) FROM g JOIN 役 v ON v.k = g.k - 1 AND v.id = g.id WHERE g.役 IS NOT NULL AND v.r IS NOT NULL AND instr(g.済, char(1) || v.r || char(1)) = 0
) SELECT g.id, g.k, 仕.分, (SELECT min(k) FROM 仕 x WHERE x.id = g.id) AS 初 FROM g JOIN 仕 ON 仕.k = g.k;
CREATE VIEW 分けた AS SELECT value AS c FROM json_each('["アプリの不具合","保留(テストケースの修正の提案)","保留(設計書への質問)"]');
CREATE VIEW 直す分類 AS SELECT value AS c FROM json_each('["コードの誤り","準備の不足","時々落ちる"]');
CREATE TABLE 許 AS SELECT id FROM 回 GROUP BY id HAVING sum(分 NOT IN (SELECT c FROM 分けた)) = 0;
-- ── 条件 1、3、5: report ──
CREATE TABLE 報条 AS SELECT value ->> '$[0]' AS c, value ->> '$[1]' AS 組 FROM json_each('[[1,1],[3,2],[5,3]]');
INSERT INTO 読 SELECT c, -1, 0, t FROM 報条, 一覧の誤 WHERE 組 = 3 AND t IS NOT NULL;
INSERT INTO 読 SELECT c, n, 0, 誤 FROM 報条 JOIN 報 USING (組) WHERE 誤 IS NOT NULL;
CREATE TABLE 落件 AS SELECT b.組, b.n, b.p, b.v,
  (SELECT count(*) FROM 果 r WHERE r.組 = b.組 AND r.n = b.n AND r.kind = 'test' AND r.st IS NOT 'passed') AS 落,
  (SELECT count(*) FROM 果 r, m WHERE r.組 = b.組 AND r.n = b.n AND r.kind = 'test' AND r.st IS NOT 'passed' AND NOT coalesce(
    substr(r.file, 1, length(m.場 || '/' || m.s || '-')) = m.場 || '/' || m.s || '-' AND substr(r.file, -7) = '.e2e.ts'
    AND substr(r.file, length(m.場 || '/' || m.s || '-') + 1, length(r.file) - length(m.場 || '/' || m.s || '-') - 7) IN (SELECT id FROM 許), 0)) AS 残
  FROM 報 b WHERE b.誤 IS NULL;
INSERT INTO 違 SELECT c, n, 0, 0, p || ': run.status が ' || coalesce(v ->> '$.status', 'undefined') FROM 報条 JOIN 落件 USING (組) WHERE 残 = 落 AND v ->> '$.status' IS NOT 'passed';
INSERT INTO 違 SELECT c, n, 1, x.key, p || ': summary.' || x.value || ' が ' || coalesce(v ->> ('$.summary.' || x.value), 'undefined')
  FROM 報条 JOIN 落件 USING (組), json_each(CASE WHEN 残 = 落 THEN '["failed","interrupted","flaky","skipped"]' ELSE '["interrupted","flaky","skipped"]' END) x WHERE v ->> ('$.summary.' || x.value) IS NOT 0;
INSERT INTO 違 SELECT c, n, 2, 0, p || ': summary.passed が ' || coalesce(v ->> '$.summary.passed', 'undefined') || '、selected が ' || coalesce(v ->> '$.summary.selected', 'undefined')
  FROM 報条 JOIN 落件 USING (組) WHERE 残 = 落 AND (NOT coalesce(v ->> '$.summary.selected' > 0, 0) OR v ->> '$.summary.passed' IS NOT v ->> '$.summary.selected');
INSERT INTO 違 SELECT c, n, 2, 0, p || ': summary.selected が ' || coalesce(v ->> '$.summary.selected', 'undefined') FROM 報条 JOIN 落件 USING (組) WHERE 残 <> 落 AND NOT coalesce(v ->> '$.summary.selected' > 0, 0);
INSERT INTO 違 SELECT c, b.n, 3, r.i, b.p || ': ' || coalesce(r.file, 'undefined') || ' が ' || coalesce(r.st, 'undefined') || '(仕分けで、アプリの不具合か保留に分かれていない)'
  FROM 報条 JOIN 落件 b USING (組) JOIN 果 r ON r.組 = b.組 AND r.n = b.n, m WHERE b.残 <> b.落 AND r.kind = 'test' AND r.st IS NOT 'passed' AND NOT coalesce(
    substr(r.file, 1, length(m.場 || '/' || m.s || '-')) = m.場 || '/' || m.s || '-' AND substr(r.file, -7) = '.e2e.ts'
    AND substr(r.file, length(m.場 || '/' || m.s || '-') + 1, length(r.file) - length(m.場 || '/' || m.s || '-') - 7) IN (SELECT id FROM 許), 0);
INSERT INTO 違 SELECT c, n, 4, 0, p || ': run.errors が ' || (v ->> '$."誤りの件数"') || ' 件' FROM 報条 JOIN 落件 USING (組) WHERE v ->> '$."誤りの件数"' > 0;
-- ── 条件 2、4、6: rows ──
CREATE TABLE 元 AS SELECT x.key AS i, x.value ->> '$.ID' AS id, x.value ->> '$."仮"' AS 仮, x.value AS v FROM a, json_each(a.j, '$."元の行"') x;
CREATE TABLE 案 AS SELECT x.key AS n, x.value ->> '$.ID' AS id, x.value ->> '$."元の文"' AS f, x.value ->> '$."直す案"' AS t, x.value ->> '$."根拠"' AS why, x.value ->> '$."承認"' AS ok FROM a, json_each(a.j, '$."案"') x;
CREATE VIEW 実行しない根拠 AS SELECT value AS w FROM json_each('["テストケースの手順を、この e2e のパッケージではそのまま行えない","テストケースが画面の URL を決めていない"]');
CREATE TABLE 飛 AS SELECT id FROM 元 WHERE 仮 UNION SELECT value FROM a, json_each(a.j, '$."保留にした行"') WHERE value IN (SELECT id FROM 元)
  UNION SELECT 案.id FROM 案 WHERE EXISTS (SELECT 1 FROM 実行しない根拠 WHERE substr(案.why, 1, length(w)) = w) AND 案.id IN (SELECT id FROM 元);
CREATE TABLE ファ AS SELECT x.key AS n, x.value AS f FROM a, json_each(a.j, '$."ファイル"') x, m
  WHERE substr(x.value, 1, length(m.s) + 1) = m.s || '-' AND substr(x.value, -7) = '.e2e.ts';
CREATE TABLE 行条 AS SELECT value ->> '$[0]' AS c, value ->> '$[1]' AS 組 FROM json_each('[[2,1],[4,2],[6,3]]');
INSERT INTO 読 SELECT c, -1, 0, t FROM 行条, 一覧の誤 WHERE 組 = 3 AND t IS NOT NULL;
INSERT INTO 読 SELECT c, 0, 0, 元誤 FROM 行条, m WHERE 元誤 IS NOT NULL;
INSERT INTO 違 SELECT c, 1, n, 0, id || ': ' || 突道 || ' の表「テストケースの修正の提案」に、承認が「する」の提案がある(designing-black-box-test-cases で元のテストケースの JSON を直して承認し、setting-up-e2e-test-data から実行し直す)'
  FROM 行条, 案, m WHERE ok = 'する';
INSERT INTO 読 SELECT c, 2, 0, 覧誤 FROM 行条, m WHERE 覧誤 IS NOT NULL;
INSERT INTO 読 SELECT c, 3, n, 誤 FROM 行条 JOIN 報 USING (組) WHERE 誤 IS NOT NULL;
CREATE TABLE 行見 AS SELECT c, 組, 元.i, 元.id, m.s || '-' || 元.id || '.e2e.ts' AS 名, m.場 || '/' || m.s || '-' || 元.id || '.e2e.ts' AS 道 FROM 行条, 元, m;
INSERT INTO 違 SELECT c, 4, i, 0, id || ': 実行しない行(' || 突道 || ' の表「テストケースの修正の提案」に、根拠が「' || (SELECT group_concat(w, '」か「') FROM 実行しない根拠)
  || '」で始まる提案を持つ行か、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行か、テストデータの計画.json の欄「保留にした行」にある行)なのに、' || 道 || ' がある'
  FROM 行見, m WHERE id IN (SELECT id FROM 飛) AND 名 IN (SELECT f FROM ファ);
INSERT INTO 違 SELECT c, 4, i, 0, id || ': ' || 道 || ' がない' FROM 行見 WHERE id NOT IN (SELECT id FROM 飛) AND 名 NOT IN (SELECT f FROM ファ);
CREATE TABLE 私 AS SELECT v.c, v.i, v.id, v.道, (SELECT count(*) FROM 果 r WHERE r.組 = v.組 AND r.kind = 'test' AND r.file = v.道) AS 件,
  (SELECT count(*) FROM 果 r WHERE r.組 = v.組 AND r.kind = 'test' AND r.file = v.道 AND r.st IS NOT 'passed') AS 落, v.組 FROM 行見 v WHERE v.id NOT IN (SELECT id FROM 飛) AND v.名 IN (SELECT f FROM ファ);
INSERT INTO 違 SELECT c, 4, i, 0, id || ': report の中の ' || 道 || ' のテストが 0 件(1 件以上のはず)' FROM 私 WHERE 件 = 0;
INSERT INTO 違 SELECT c, 4, i, 0, id || ': ' || (SELECT group_concat(CASE WHEN 私.件 > 1 THEN coalesce(r.st, 'undefined') || '(' || r.title || ')' ELSE r.st END, '、' ORDER BY r.n, r.i) FROM 果 r WHERE r.組 = 私.組 AND r.kind = 'test' AND r.file = 私.道 AND r.st IS NOT 'passed')
  || '(仕分けで、アプリの不具合か保留に分かれていない)' FROM 私 WHERE 件 > 0 AND 落 > 0 AND id NOT IN (SELECT id FROM 許);
INSERT INTO 違 SELECT c, 5, ファ.n, 0, 場 || '/' || ファ.f || ': テストケースの md にない行のファイル' FROM 行条, ファ, m
  WHERE substr(ファ.f, length(m.s) + 2, length(ファ.f) - length(m.s) - 8) NOT IN (SELECT id FROM 元);
-- ── 条件 7: 仕分け ──
INSERT INTO 読 SELECT 7, 0, 0, j ->> '$."仕分けの読み誤り"' FROM a WHERE j ->> '$."仕分けの読み誤り"' IS NOT NULL;
INSERT INTO 違 SELECT 7, 1, x.key, 0, 仕道 || ': ' || x.value FROM a, m, json_each(a.j, '$."仕分けの形の外れ"') x;
INSERT INTO 読 SELECT 7, 2, 0, j ->> '$."仕分けの表の誤り"' FROM a WHERE j ->> '$."仕分けの表の誤り"' IS NOT NULL;
INSERT INTO 読 SELECT 7, 3, 0, 案誤 FROM m WHERE 案誤 IS NOT NULL;
INSERT INTO 違 SELECT 7, 4, n, 0, 突道 || ': 表「テストケースの修正の提案」の ' || id || ' の行の、元の文か直す案が空' FROM 案, m WHERE 刈る(f) = '' OR 刈る(t) = '';
INSERT INTO 読 SELECT 7, 5, 0, 元誤 FROM m WHERE 元誤 IS NOT NULL;
INSERT INTO 違 SELECT 7, 6, x.key, 0, x.value FROM a, json_each(a.j, '$."保留の行の違反"') x;
CREATE TABLE 票数 AS SELECT k, CASE WHEN 票 REGEXP '^\d+/\d+$' THEN 1 ELSE 0 END AS 形, CAST(substr(票, 1, instr(票, '/') - 1) AS INTEGER) AS y, CAST(substr(票, instr(票, '/') + 1) AS INTEGER) AS n FROM 仕;
CREATE TABLE 点 AS SELECT 仕.*, 票数.形, 票数.y, 票数.n, 分 = '保留(テストケースの修正の提案)' AS 保, 四 REGEXP '確かめる文 外れた$' AS 外,
  EXISTS (SELECT 1 FROM 案 WHERE 案.id = 仕.id AND substr(why, 1, 8) = '判定が割れたまま') AS 割,
  票数.形 AND (2 * 票数.y = 票数.n OR 票数.n < 2) AS 同 FROM 仕 JOIN 票数 USING (k);
INSERT INTO 違 SELECT 7, 7, k, 0, 仕道 || ': ' || id || ': 分類が「' || 分 || '」' FROM 点, m WHERE 分 NOT IN (SELECT c FROM 直す分類 UNION ALL SELECT c FROM 分けた);
INSERT INTO 違 SELECT 7, 7, k, 0, 仕道 || ': ' || id || ': 分類が「' || 分 || '」で、直したかが「' || 直 || '」' FROM 点, m
  WHERE 分 IN (SELECT c FROM 直す分類 UNION ALL SELECT c FROM 分けた) AND 直 IS NOT CASE WHEN 分 IN (SELECT c FROM 直す分類) THEN 'はい' ELSE '不要' END;
INSERT INTO 違 SELECT 7, 7, k, 1, 仕道 || ': ' || id || ': 4 点の点検が「' || 四 || '」' FROM 点, m
  WHERE 四 <> 'なし' AND NOT 四 REGEXP '^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$';
INSERT INTO 違 SELECT 7, 7, k, 2, 仕道 || ': ' || id || ': 判定が「' || 票 || '」' FROM 点, m WHERE 票 <> 'なし' AND NOT (形 AND y <= n AND (n >= 2 OR (保 AND 割)));
INSERT INTO 違 SELECT 7, 7, k, 3, 仕道 || ': ' || id || ': 分類がアプリの不具合で、4 点の点検が「' || 四 || '」、判定が「' || 票 || '」' FROM 点, m
  WHERE 分 = 'アプリの不具合' AND NOT (四 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った' AND 形 AND 2 * y > n);
INSERT INTO 違 SELECT 7, 7, k, 4, 仕道 || ': ' || id || ': 判定が「' || 票 || '」で同数のまま、分類が「' || 分 || '」か、' || 突道 || ' の表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない'
  FROM 点, m WHERE 同 AND (NOT 保 OR NOT 割);
-- 変える前と後の確かめる文。「段」の 1 は外れたのに「なし」、2 は両方「なし」、3 は形が違う、0 は確かめる
CREATE TABLE 文組 AS SELECT k, x.key AS i, '前' AS 側, x.value ->> '$[0]' AS num, x.value ->> '$[1]' AS 文, x.type = 'null' AS 無, v ->> ('$."前にある"[' || x.key || ']') AS ある FROM 点, json_each(v, '$."前"') x
  UNION ALL SELECT k, x.key, '後', x.value ->> '$[0]', x.value ->> '$[1]', x.type = 'null', v ->> ('$."後にある"[' || x.key || ']') FROM 点, json_each(v, '$."後"') x;
CREATE TABLE 変 AS SELECT k, CASE WHEN 外 AND (前 = 'なし' OR 後 = 'なし') THEN 1 WHEN 前 = 'なし' AND 後 = 'なし' THEN 2
  WHEN 前 = 'なし' OR 後 = 'なし' OR 前 = 後 OR EXISTS (SELECT 1 FROM 文組 g WHERE g.k = 点.k AND g.無) THEN 3 ELSE 0 END AS 段 FROM 点;
INSERT INTO 違 SELECT 7, 7, k, 5, 仕道 || ': ' || id || ': 4 点の点検の確かめる文が「外れた」で、変える前か後の確かめる文が「なし」' FROM 点 JOIN 変 USING (k), m WHERE 段 = 1;
INSERT INTO 違 SELECT 7, 7, k, 5, 仕道 || ': ' || id || ': 変える前の確かめる文が「' || 前 || '」、変えた後の確かめる文が「' || 後 || '」' FROM 点 JOIN 変 USING (k), m WHERE 段 = 3;
INSERT INTO 違 SELECT 7, 7, k, 5, 仕道 || ': ' || id || ': 確かめる文を変えたのに、分類が「' || 分 || '」で、4 点の点検が「' || 四 || '」' FROM 点 JOIN 変 USING (k), m WHERE 段 = 0 AND (分 <> 'コードの誤り' OR NOT 外);
CREATE TABLE 期 AS SELECT k, (SELECT v FROM 元 WHERE 元.id = 点.id ORDER BY i LIMIT 1) AS e FROM 点;
INSERT INTO 違 SELECT 7, 7, g.k, 1000 + (g.側 = '後') * 500 + g.i, 仕道 || ': ' || 点.id || ': 確かめる文の「期待結果 ' || g.num || '」が、テストケースの期待結果の番号にない'
  FROM 文組 g JOIN 変 USING (k) JOIN 点 USING (k) JOIN 期 USING (k), m WHERE 段 = 0 AND NOT EXISTS (SELECT 1 FROM json_each(coalesce(期.e, '{}'), '$."番号"') n WHERE n.value = g.num);
INSERT INTO 違 SELECT 7, 7, g.k, 10000 + g.i * 1000 + q.key, 仕道 || ': ' || 点.id || ': 変えた後の確かめる文「' || g.文 || '」が、期待結果 ' || g.num || ' の「' || q.value || '」を持たない'
  FROM 文組 g JOIN 変 USING (k) JOIN 点 USING (k) JOIN 期 USING (k), m, json_each(coalesce(期.e, '{}'), '$."値"."' || g.num || '"') q WHERE 段 = 0 AND g.側 = '後' AND instr(g.文, q.value) = 0;
-- ID ごとの最後の変更の、変えた後の文が今のテストのファイルにあり、変える前の文がない
CREATE TABLE 末 AS SELECT 点.id, max(点.k) AS k, min(点.k) AS 初 FROM 点 JOIN 変 USING (k) WHERE 段 = 0 GROUP BY 点.id;
INSERT INTO 違 SELECT 7, 8, 初, 0, 仕道 || ': ' || 末.id || ': ' || (点.v ->> '$."ファイル"') || ' を読めない' FROM 末 JOIN 点 USING (k), m WHERE NOT (点.v ->> '$."読める"');
INSERT INTO 違 SELECT 7, 8, 初, 1 + g.i, 仕道 || ': ' || 末.id || ': 変えた後の確かめる文「' || g.文 || '」が ' || (点.v ->> '$."ファイル"') || ' にない'
  FROM 末 JOIN 点 USING (k) JOIN 文組 g USING (k), m WHERE 点.v ->> '$."読める"' AND g.側 = '後' AND NOT g.ある;
INSERT INTO 違 SELECT 7, 8, 初, 10000 + g.i, 仕道 || ': ' || 末.id || ': 変える前の確かめる文「' || g.文 || '」が ' || (点.v ->> '$."ファイル"') || ' に残っている'
  FROM 末 JOIN 点 USING (k) JOIN 文組 g USING (k), m WHERE 点.v ->> '$."読める"' AND g.側 = '前' AND g.ある;
-- コードの誤り、準備の不足、時々落ちるの役割を直さずに終えない
CREATE TABLE 落ち AS SELECT substr(f.file, length(m.場 || '/' || m.s || '-') + 1, length(f.file) - length(m.場 || '/' || m.s || '-') - 7) AS id, f.p, min(f.n) AS n
  FROM (SELECT x.key AS n, x.value ->> '$.file' AS file, x.value ->> '$."パス"' AS p FROM a, json_each(a.j, '$."落ち"') x) f, m
  WHERE substr(f.file, 1, length(m.場 || '/' || m.s || '-')) = m.場 || '/' || m.s || '-' AND substr(f.file, -7) = '.e2e.ts' GROUP BY 1;
INSERT INTO 違 SELECT 7, 9, 回.初, 回.k, 仕道 || ': ' || 回.id || ': 同じ回の行の分類が「' || 回.分 || '」のまま、' || 落ち.p || ' で落ちている' FROM 回 JOIN 落ち USING (id), m WHERE 回.分 IN (SELECT c FROM 直す分類);
-- ── 条件 8: 静的な確かめ ──
INSERT INTO 読 SELECT 8, 0, 0, coalesce(j ->> '$."静的"."行"[0]', '静的な確かめを実行できない') FROM a WHERE j ->> '$."静的"."終了"' IS NULL OR j ->> '$."静的"."終了"' = 2;
INSERT INTO 違 SELECT 8, 1, x.key, 0, x.value FROM a, json_each(a.j, '$."静的"."行"') x WHERE j ->> '$."静的"."終了"' IS NOT 0;
-- ── 条件 9: 秘密の値 ──
INSERT INTO 読 SELECT 9, 0, 0, 道 || ' を読めない(' || 読めない理由(道) || ')' FROM (SELECT 道 FROM 秘_文書 WHERE 在 AND j IS NULL ORDER BY n LIMIT 1), 終_段 WHERE s <> '';
INSERT INTO 違 SELECT 9, 1, 順, 0, 文 FROM 値_外れ, 終_段 WHERE s <> '' AND NOT EXISTS (SELECT 1 FROM 秘_文書 WHERE 在 AND j IS NULL);
INSERT INTO 違 SELECT 9, 2, 順, 0, 道 || ': 秘密の値が ' || 種類 || ' 種類ある' FROM 値_当たり, 終_段 WHERE s <> '' AND 種類 > 0 AND NOT EXISTS (SELECT 1 FROM 秘_文書 WHERE 在 AND j IS NULL);
INSERT INTO 読 SELECT 9, 3, 0, j ->> '$."秘密"."後の誤り"' FROM a WHERE j ->> '$."秘密"."後の誤り"' IS NOT NULL;
-- ── 条件 10: 結果の JSON ──
CREATE TABLE r AS SELECT j -> '$."結果"' AS o FROM a;
INSERT INTO 読 SELECT 10, 0, 0, o ->> '$."読み誤り"' FROM r WHERE o ->> '$."読み誤り"' IS NOT NULL;
INSERT INTO 違 SELECT 10, 1, x.key, 0, (o ->> '$."道"') || ': ' || x.value FROM r, json_each(r.o, '$."外れ"') x;
INSERT INTO 読 SELECT 10, 2, 0, o ->> '$."元の誤り"' FROM r WHERE o ->> '$."元の誤り"' IS NOT NULL;
INSERT INTO 違 SELECT 10, 3, 0, 0, (o ->> '$."道"') || ': 結果の欄のほかの中身が、元のテストケースの JSON と違う' FROM r WHERE o ->> '$."違う"';
INSERT INTO 違 SELECT 10, 4, 0, 0, (o ->> '$."道"') || ': 最上位の欄「テスト環境」が空' FROM r WHERE NOT (o ->> '$."環境がある"');
INSERT INTO 違 SELECT 10, 5, x.key, 0, (o ->> '$."道"') || ': ' || (x.value ->> '$.ID') || ': 結果が ' || (x.value ->> '$."結果"') || ' なのに、実施した環境が空' FROM r, json_each(r.o, '$."行"') x
  WHERE x.value ->> '$."結果"' <> '実行前' AND x.value ->> '$."環境が空"';
-- ── 条件 11: 試しのファイル ──
CREATE TABLE 知(c INTEGER, i INTEGER, t TEXT);
INSERT INTO 読 SELECT 11, 0, 0, j ->> '$."試しの誤り"' FROM a WHERE j ->> '$."試しの誤り"' IS NOT NULL;
INSERT INTO 知 SELECT 11, x.key, '案内: ' || (x.value ->> '$."道"') || ': フォルダは試しのファイルでないので消さない。要らなければ e2e のフォルダの外に移す' FROM a, json_each(a.j, '$."試し"') x WHERE x.value ->> '$."フォルダ"';
INSERT INTO 違 SELECT 11, 1, x.key, 0, (x.value ->> '$."道"') || ': ' || (j ->> '$."決まらない"') FROM a, json_each(a.j, '$."試し"') x WHERE x.value ->> '$."フォルダ"' IS NULL AND x.value ->> '$."持ち主"' IS NULL;
INSERT INTO 違 SELECT 11, 1, x.key, 0, (x.value ->> '$."道"') || ' が残っている' || CASE WHEN substr(x.value ->> '$."道"', -3) = '.ts' THEN '' ELSE '(.ts でないので、このスキルは消さない。e2e のフォルダの外に移す)' END
  FROM a, json_each(a.j, '$."試し"') x, m WHERE x.value ->> '$."持ち主"' = m.s;
-- ── まとめ ──
CREATE TABLE 条 AS SELECT key + 1 AS c, value AS 名 FROM json_each('["all-1 の report","all-1 の rows","all-2 の report","all-2 の rows","single の report","single の rows","仕分け","静的な確かめ","秘密の値","結果の JSON","試しのファイル"]');
CREATE TABLE 止 AS SELECT c, 区, i, t FROM 読 x WHERE NOT EXISTS (SELECT 1 FROM 読 y WHERE y.c = x.c AND (y.区, y.i) < (x.区, x.i));
CREATE TABLE 出違 AS SELECT v.* FROM 違 v LEFT JOIN 止 USING (c) WHERE 止.c IS NULL OR (v.区, v.i) < (止.区, 止.i);
CREATE TABLE 符 AS SELECT c, 名, CASE WHEN c IN (SELECT c FROM 止) THEN 2 WHEN c IN (SELECT c FROM 出違) THEN 1 ELSE 0 END AS v FROM 条;
CREATE TABLE 行(c INTEGER, 段 INTEGER, 区 INTEGER, i INTEGER, k INTEGER, t TEXT);
INSERT INTO 行 SELECT c, 0, 0, i, 0, t FROM 知;
INSERT INTO 行 SELECT c, 1, 区, i, k, t FROM 出違;
INSERT INTO 行 SELECT c, 2, 0, 0, 0, t FROM 止;
INSERT INTO 行 SELECT c, 3, 0, 0, 0, '終わりの条件 ' || 名 || ': 終了コード ' || v FROM 符;
CREATE TABLE 全 AS SELECT max(v) AS 全, (SELECT group_concat(名, '、' ORDER BY c) FROM 符 WHERE v <> 0) AS 悪,
  (SELECT '終わりの条件 ' || 名 || ': ' || 止.t FROM 止 JOIN 条 USING (c) ORDER BY c LIMIT 1) AS 因 FROM 符;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM 行 ORDER BY c, 段, 区, i, k))
  UNION ALL SELECT '終了', CAST(全 AS TEXT) FROM 全
  UNION ALL SELECT '後で中止', CASE WHEN 全 = 0 THEN 'null' ELSE json_object('理由', '終わりの条件 ' || 悪 || ' の終了コードが 0 でない' || CASE WHEN 全 = 2 THEN '(' || 因 || ')' ELSE '' END || '。',
    '次', 'スクリプトの出力の違反の行を見て、テストのファイルかテスト準備の一式を直してから、もう一度依頼する。', '終了', 全) END FROM 全;
-- ■ 結果の件数.sql
-- 結果入りのテストケースの JSON の欄「結果」の値ごとの行の数と、終わりの条件の結果の行「- 結果の件数: …」を出す(step 7-5)。入力は 元:=<結果入りのテストケースの JSON のパス>
-- 終了コード: 0 は数えられた、1 は結果が「実行前」のままの行か、3 つの値のどれでもない値の行がある、2 は呼び出しの誤りか、ファイルを読めないか、欄がない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '元'), '') AS f, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余;
CREATE TABLE d AS SELECT f, 余, CASE WHEN f <> '' THEN '結果入りのテストケースの JSON `' || 解く(f) || '` ' ELSE '結果入りのテストケースの JSON' END AS 名, 読み解く(全文(f)) AS j FROM a;
CREATE TABLE 行 AS SELECT x.key AS i, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o FROM d, json_each(CASE WHEN json_type(d.j, '$."テストケース"') = 'array' THEN d.j -> '$."テストケース"' ELSE '[]' END) x;
CREATE TABLE 値行 AS SELECT i, CASE WHEN json_type(o, '$."結果"."結果"') = 'text' THEN o ->> '$."結果"."結果"' END AS v, coalesce(o ->> '$.ID', '(ID なし)') AS id, coalesce(o -> '$."結果"."結果"', 'undefined') AS 字 FROM 行;
CREATE VIEW 数 AS SELECT (SELECT count(*) FROM 値行 WHERE v = '合格') AS 合, (SELECT count(*) FROM 値行 WHERE v = '不合格') AS 否, (SELECT count(*) FROM 値行 WHERE v = '保留') AS 保;
CREATE VIEW 外 AS SELECT group_concat(id || '(' || 字 || ')', '、' ORDER BY i) AS t FROM 値行 WHERE v IS NULL OR v NOT IN ('合格', '不合格', '保留');
CREATE VIEW 止(順, 理) AS
  SELECT 1, '呼び出しの誤り: 引数が <結果入りのテストケースの JSON のパス> の 1 つでない' FROM d WHERE f = '' OR 余 > 0
  UNION ALL SELECT 2, f || ' を JSON として読めない' FROM d WHERE j IS NULL
  UNION ALL SELECT 3, f || ' に、欄「テストケース」の配列がない' FROM d WHERE json_type(j, '$."テストケース"') IS NOT 'array';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '元', 名 || 'の欄「結果」の値ごとの行の数を数えられない(' || 理 || ')。', 名 || 'の欄「結果」の値を確かめてから、もう一度依頼する。', 2 FROM 止, d ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array('合格: ' || 合 || ' 件', '不合格: ' || 否 || ' 件', '保留: ' || 保 || ' 件', '- 結果の件数: 合格 ' || 合 || ' 件、不合格(アプリの不具合の候補) ' || 否 || ' 件、保留 ' || 保 || ' 件') FROM 数
  UNION ALL SELECT '終了', CASE WHEN t IS NULL THEN '0' ELSE '1' END FROM 外
  UNION ALL SELECT '後で中止', CASE WHEN t IS NULL THEN 'null' ELSE json_object('理由', 名 || 'の欄「結果」の値ごとの行の数を数えられない(欄「結果」が 合格、不合格、保留 のどれでもない行: ' || t || ')。', '次', 名 || 'の欄「結果」の値を確かめてから、もう一度依頼する。', '終了', 1) END FROM 外, d;
-- ■ 結果の書き出し.sql
-- 先に: まとめ.sql/保留の行.sql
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
-- テストケースの JSON の形の確かめは、shared/まとめ.sql/テストケース.sql をそのまま動かす
CREATE TABLE 本外 AS SELECT 決まりの結果(道(技, 'scripts/shared/まとめ.sql/テストケース.sql'),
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
CREATE TABLE 飛 AS SELECT c.id, coalesce((SELECT 理 FROM 保留行 h WHERE h.id = c.id), (SELECT w.value FROM json_each('["テストケースの手順を、この e2e のパッケージではそのまま行えない","テストケースが画面の URL を決めていない"]') w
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
-- 「段」の小さい違反があるときは、大きい違反を出さない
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
    WHEN NOT ok THEN '決まり/まとめ.sql/結果の書き出し.sql 結果:=<工程>'
    WHEN j ->> '$."中止"' IS NOT NULL THEN j ->> '$."中止"'
    -- 読み始める前の違反(日付、承認、保留の行)があるときは、1 ファイルずつの記録を読まない
    WHEN EXISTS (SELECT 1 FROM 違 WHERE 段 < 2) THEN NULL
    ELSE (SELECT x.value ->> '$."誤り"' FROM json_each(a.j, '$."単体"') x JOIN 件 c ON c.id = x.key WHERE (SELECT 理 FROM 飛 WHERE 飛.id = c.id) IS NULL AND x.value ->> '$."誤り"' IS NOT NULL ORDER BY c.i LIMIT 1) END AS m,
  CASE WHEN NOT ok THEN '呼び出しの誤り' END AS 呼誤 FROM a, 呼;
CREATE VIEW 次の文 AS SELECT '`' || coalesce(j ->> '$."記録の場所"', 'work/results/') || '` の report.json と、場所のファイル `' || coalesce(j ->> '$."場所のファイル"', 'cases/<工程>/テストケースの場所.json')
  || '` が指す元のテストケースの JSON と突き合わせと仕分けがあるかと、落ちたテストが仕分けでアプリの不具合か保留に分かれているかを確かめてから、もう一度依頼する。' AS t FROM a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読む物', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(' || m || ')。',
    t || CASE WHEN 呼誤 IS NOT NULL THEN '呼び方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/結果の書き出し.sql" 結果:=<工程>' ELSE '' END, 2 FROM 中止, 次の文 WHERE m IS NOT NULL;
CREATE VIEW 全違 AS SELECT (SELECT json_group_array(文) FROM (SELECT 文 FROM 出違 ORDER BY i, n)) AS 行, (SELECT group_concat(文, '、' ORDER BY i, n) FROM 出違) AS つなぎ, (SELECT count(*) FROM 出違) AS n;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN n = 0 THEN json_array(json_object('先', 先, 'json', json((SELECT j FROM 結果)), '形', '../references/テストケースの JSON の形.schema.json', 'ないときだけ', json('true'))) ELSE '[]' END FROM 全違, m
  UNION ALL SELECT '表示', CASE WHEN n = 0 THEN json_array(先, '問題なし') ELSE json_insert(行, '$[#]', '問題あり: ' || n || ' 件') END FROM 全違, m
  UNION ALL SELECT '終了', CASE WHEN n = 0 THEN '0' ELSE '1' END FROM 全違
  UNION ALL SELECT '後で中止', CASE WHEN n = 0 THEN 'null' ELSE json_object('理由', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(' || つなぎ || ')。', '次', (SELECT t FROM 次の文), '終了', 1) END FROM 全違
  UNION ALL SELECT '書けない', json_object('理由', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(書けない: {先}: {コード})。', '次', (SELECT t FROM 次の文), '終了', 2)
  UNION ALL SELECT '形の外れ', json_object('理由', '結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(結果入りの JSON: {最初}。{件数} 件)。', '次', (SELECT t FROM 次の文), '終了', 1);
-- ■ 置き場.sql
-- パスごとに、このスキルが作るか書き換える置き場に当たるか(書)と、そのうち持ち主がプロジェクトの置き場か(書部)を決める。当たる置き場は、<…> と ** の数が少なく、次に固定の字が長いもの。字でないパス(null)と、絶対パスと、..、.、空の区切りを持つパスは、どの置き場にも当てない
-- 入力は 元({道: [パス], 置き場: 定義の places, 値: {<名前> に当てる字}})。出す物は 当たり([{書, 書部}]、道の順)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '元';
CREATE TABLE 置型 AS SELECT x.key AS n, x.value AS o,
  '^' || (SELECT group_concat(CASE
      WHEN s.value = '**' THEN '.+'
      WHEN regexp('^<[^>]+>$', s.value) THEN coalesce((SELECT 逃がす(v.value) FROM 元, json_each(元.j, '$."値"') v WHERE v.key = substr(s.value, 2, length(s.value) - 2)), '[^/]+')
      ELSE 逃がす(s.value) END, '' ORDER BY s.key) FROM json_each(分ける(x.value ->> '$.path', '(<[^>]+>|\*\*)')) s) || '$' AS re,
  json_array_length(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) AS 広,
  length(x.value ->> '$.path') - (SELECT coalesce(sum(length(m.value)), 0) FROM json_each(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) m) AS 固
  FROM 元, json_each(元.j, '$."置き場"') x;
CREATE TABLE 当たり AS SELECT d.key AS k, (SELECT o FROM 置型 WHERE d.type = 'text' AND NOT regexp('(^|/)(\.\.|\.|)(/|$)', d.value) AND regexp(re, d.value) ORDER BY 広, 固 DESC, n LIMIT 1) AS o
  FROM 元, json_each(元.j, '$."道"') d;
CREATE TABLE 判 AS SELECT k, EXISTS (SELECT 1 FROM json_each(o, '$.create') WHERE value = 'automating-e2e-test-execution' UNION ALL SELECT 1 FROM json_each(o, '$.rewrite') WHERE value = 'automating-e2e-test-execution') AS 書, o ->> '$.owner' AS 主 FROM 当たり;
CREATE VIEW 出す物(名前, 中身) AS SELECT '当たり', (SELECT json_group_array(json_object('書', json(iif(書, 'true', 'false')), '書部', json(iif(書 AND 主 IS 'プロジェクト', 'true', 'false'))) ORDER BY k) FROM 判);
-- ■ 行の材料.sql
-- テストケースの行ごとの、始まりの種類と URL、総合の手順の途中で開いてよい URL、「だれ:」の呼び名、「データ:」の文、期待結果の項(番号と文)を出す(step 2-10 と 3-14 の材料)
-- 入力: 行の元(中身 = { 工程, 頭(公開パスの頭), 準備情報, 行: [{ 前提条件, 手順, 準備, 手順ら(手順の文の配列), 期待結果(NUL と片方だけのサロゲートは、呼ぶ側が別の字に替える) }] })。e2e-facts.mjs の caseFacts が judgeSync で流す
-- 決め方は、決まり/まとめ.sql/始まりのURL.sql と、test-cases.mjs の screenUrlMap、middleUrlsOf と、e2e-code-scan.mjs の whoNames、dataSentences と同じ
-- 終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s, CASE WHEN json_type(中身, '$."頭"') = 'text' THEN 中身 ->> '$."頭"' ELSE '' END AS h FROM ファイル WHERE 名前 = '行の元';
CREATE TABLE 行 AS SELECT x.key AS k, x.value ->> '$."前提条件"' AS 前, ifnull(x.value ->> '$."手順"', '') AS 手, ifnull(x.value ->> '$."準備"', '') AS 準, x.value -> '$."手順ら"' AS 手ら,
  刈る(ifnull(全部の語('画面: ([^。]+)。', x.value ->> '$."前提条件"') ->> 0, '')) AS 面,
  -- 外した項目の文(行の頭か、空白か「。」のすぐあとの「外した項目: 」)から後ろは、期待結果に数えない
  分ける(replace(x.value ->> '$."期待結果"', '<br>', ' '), '(?:^|\s|(?<=。))外した項目: ') ->> 0 AS 期 FROM a, json_each(j, '$."行"') x;
-- 期待結果の項(番号と文)。同じ形の 2 つの正規表現で番号と文を取り、順番で結ぶ
CREATE TABLE 項 AS SELECT 行.k, n.key AS i, n.value AS n, 刈る(t.value) AS 文 FROM 行, json_each(全部の語('(?:^|\s)(\d+)\. [\s\S]*?(?=\s\d+\. |$)', 期)) n
  JOIN json_each(全部の語('(?:^|\s)\d+\. ([\s\S]*?)(?=\s\d+\. |$)', 期)) t ON t.key = n.key;
-- 行ごとの URL の候補。画面の括弧の 1 つ目か、手順の「」の字と準備の「URL: 」の値
CREATE TABLE 候 AS SELECT k, 0 AS 段, 0 AS n, 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0) AS u, 1 AS 内 FROM 行 WHERE NOT (面 = '' OR 面 GLOB 'なし*')
  UNION ALL SELECT k, 1, x.key, 刈る(x.value), 0 FROM 行, json_each(全部の語('「([^」]*)」', 手)) x WHERE regexp('^なし[(（]外部:', 面)
  UNION ALL SELECT k, 2, x.key, x.value, 0 FROM 行, json_each(全部の語('URL: ([^。\s]+)。', 準)) x WHERE regexp('^なし[(（]外部:', 面);
DELETE FROM 候 WHERE NOT regexp('^(https?://|/)', u);
CREATE TABLE 種 AS SELECT k, CASE WHEN 面 = '' OR (面 GLOB 'なし*' AND NOT regexp('^なし[(（]外部:', 面)) THEN 'api' WHEN EXISTS (SELECT 1 FROM 候 WHERE 候.k = 行.k) THEN iif(面 GLOB 'なし*', 'external', 'url') ELSE 'undecided' END AS 種 FROM 行;
CREATE TABLE 画面 AS SELECT 名, url FROM (SELECT CASE WHEN json_type(x.value, '$.name') = 'text' THEN 刈る(x.value ->> '$.name') ELSE '' END AS 名, CASE WHEN json_type(x.value, '$.url') = 'text' THEN 刈る(x.value ->> '$.url') ELSE '' END AS url, min(x.key)
  FROM a, json_each(CASE WHEN json_type(j, '$."準備情報".categories."画面".caseScreens') = 'array' THEN j -> '$."準備情報".categories."画面".caseScreens' ELSE '[]' END) x
  WHERE x.type = 'object' AND 名 <> '' AND regexp('^(https?://|/)', url) GROUP BY 名);
CREATE TABLE 途 AS SELECT 行.k, t.key AS i, min(m.key) AS n, 画面.url AS u, 画面.名 FROM a, 行, json_each(行.手ら) t, json_each(全部の語('「([^」]*)」', CASE WHEN t.type IN ('null') THEN '' ELSE 字(t.value) END)) m JOIN 画面 ON 画面.名 = 刈る(m.value)
  WHERE a.s = '総合' GROUP BY 行.k, t.key, 画面.名;
-- 公開パスの頭は、頭の形が正しく、URL が / で始まり(// は除く)、まだ頭で始まっていないときに付ける
CREATE VIEW 付け(u, v) AS SELECT u, CASE WHEN regexp('^/[^\s?#]*[^/\s?#]$', h) AND substr(u, 1, 1) = '/' AND substr(u, 1, 2) <> '//' AND u <> h AND substr(u, 1, length(h) + 1) NOT IN (h || '/', h || '?', h || '#') THEN h || u ELSE u END FROM (SELECT u FROM 候 UNION SELECT u FROM 途), a;
-- 「だれ:」の語は「、」で、「データ:」のあとの字は「。」で分ける。括弧と鉤括弧の中では分けない
CREATE TABLE 語 AS WITH RECURSIVE w(k, 類, 区, n, 残, 深, 今, 出) AS (
    SELECT k, '誰', '、', 0, ifnull(全部の語('だれ: ([^。]+)。', 前) ->> 0, ''), 0, '', NULL FROM 行
    UNION ALL SELECT k, '文', '。', 0, ifnull(全部の語('データ: (.+)$', 前) ->> 0, ''), 0, '', NULL FROM 行
    UNION ALL SELECT k, 類, 区, n + 1, substr(残, 2), 深 + CASE WHEN instr('(（「', substr(残, 1, 1)) THEN 1 WHEN instr(')）」', substr(残, 1, 1)) AND 深 > 0 THEN -1 ELSE 0 END,
      iif(substr(残, 1, 1) = 区 AND 深 = 0, '', 今 || substr(残, 1, 1)), iif(substr(残, 1, 1) = 区 AND 深 = 0, 今, NULL) FROM w WHERE 残 <> '')
  SELECT k, 類, n, 0 AS 末, 刈る(出) AS 語 FROM w WHERE 出 IS NOT NULL UNION ALL SELECT k, 類, n, 1, 刈る(今) FROM w WHERE 残 = '';
DELETE FROM 語 WHERE 語 IN ('', iif(類 = '文', 'なし', 'ログインしていない'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json_object('種', 種,
    '始', json((SELECT json_group_array(v ORDER BY 順) FROM (SELECT (SELECT v FROM 付け WHERE 付け.u = c.u LIMIT 1) AS v, min(段 * 1000000 + n) AS 順 FROM 候 c WHERE c.k = 行.k AND 種 IN ('url', 'external') GROUP BY c.u))),
    '途', json((SELECT json_group_array(json_object('no', i + 1, 'url', (SELECT v FROM 付け WHERE 付け.u = 途.u LIMIT 1), 'name', 名) ORDER BY i, n) FROM 途 WHERE 途.k = 行.k)),
    '誰', json((SELECT json_group_array(語 ORDER BY n, 末) FROM 語 WHERE 語.k = 行.k AND 類 = '誰')),
    '文', json((SELECT json_group_array(語 ORDER BY n, 末) FROM 語 WHERE 語.k = 行.k AND 類 = '文')),
    '項', json((SELECT json_group_array(json_object('n', n, '文', 文) ORDER BY i) FROM 項 WHERE 項.k = 行.k))) ORDER BY 行.k) FROM 行 JOIN 種 USING (k));
-- ■ 記録に追加.sql
-- 記録 cases/<工程>/記録.json の欄「節」の末尾に、節のファイルの節を追加した全文を作り、今の中身と比べるか(compare)、記録.json に書く(write)(step 7-2、7-4)
-- 入力は 動作:=<compare か write>、e2e:=<e2e のフォルダ>、工程:=、節ファイル:=<節のファイル>。作業フォルダで実行する
-- 終了コード: compare は、0 は記録.json がない、3 は今の末尾の節が追加する節と同じ、4 は違う。write は 0 は書けた。どちらも、1 は記録.json があるのに読めないか形が違うか書けない。2 は呼び出しの誤りか、節のファイルを読めないか形が違うか、記録の全文.json を書けない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '動作') AS m, (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s,
  (SELECT 値 FROM 値 WHERE 名前 = '節ファイル') AS f, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余,
  (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/scripts/shared/まとめ.sql/記録.sql' AS 形決;
CREATE TABLE 呼 AS SELECT coalesce(m IN ('compare', 'write') AND e <> '' AND s <> '' AND f <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AS ok FROM a;
-- 節のファイルと記録.json の今の中身。記録の形の外れは、shared/まとめ.sql/記録.sql に確かめさせる
CREATE TABLE 読 AS SELECT 全文(f) AS 節字, 道(e, 'cases/' || s || '/記録.json') AS 道, つなぐ(親(f), '記録の全文.json') AS 全道 FROM a, 呼 WHERE ok;
CREATE TABLE 読2 AS SELECT 道, 全道, 節字, 読み解く(節字) AS 節, 全文(道) AS 今字, 読み解く(全文(道)) AS 今読 FROM 読;
CREATE TABLE b AS SELECT CASE WHEN 節 IS NULL THEN coalesce(読めない理由(f), JSONの誤り(f), 'ENOENT') END AS 節誤, 道, 全道,
  -- 親のパスがファイルのときも、記録.json はないとする
  CASE WHEN 節 IS NULL THEN NULL WHEN 今字 IS NULL THEN CASE WHEN ifnull(読めない理由(道), 'ENOTDIR') <> 'ENOTDIR' THEN '読めない' ELSE 'ない' END WHEN 今読 IS NULL THEN '壊れた' ELSE 'ある' END AS 状,
  節, coalesce(今読, json_object('工程', s, '節', json_array())) AS 今 FROM 読2, a;
CREATE VIEW 節の外れ(n, t) AS SELECT x.key, x.value FROM a, b, json_each(決まりの結果(a.形決, json_object('元', json_object('中身', json(b.節)), '単位', json_object('値', '節')), '.') -> '$."出す物"."行"') x WHERE b.節 IS NOT NULL;
CREATE VIEW 記録の外れ(n, t) AS SELECT x.key, x.value FROM a, b, json_each(決まりの結果(a.形決, json_object('元', json_object('中身', json(b.今)), '単位', json_object('値', '全体')), '.') -> '$."出す物"."行"') x WHERE b.状 = 'ある';
CREATE TABLE 文(t TEXT);
INSERT INTO 文 VALUES ('記録に追加する節を、リファレンス references/書くファイルの形.md の「記録の雛形」の章の形の JSON で節のファイルに書いてから、もう一度実行する。');
CREATE TABLE 誤(順 INTEGER, 理 TEXT, 次 TEXT, 終 INTEGER);
INSERT INTO 誤 SELECT 1, '記録に節を追加するスクリプトの呼び出しが誤っている(引数が <compare か write> と "<e2e のフォルダ>" と <工程> と "<節のファイル>" の 4 つでない)。',
  'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/記録に追加.sql" 動作:=<compare か write> e2e:="<e2e のフォルダ>" 工程:=<工程> 節ファイル:="<節のファイル>" の形で、作業フォルダで、もう一度実行する。', 2 FROM 呼 WHERE NOT ok;
INSERT INTO 誤 SELECT 2, '記録に追加する節のファイル ' || f || ' を JSON として読めない(' || 節誤 || ')。', t, 2 FROM a, b, 文 WHERE 節誤 IS NOT NULL;
INSERT INTO 誤 SELECT 3, '記録に追加する節のファイル ' || f || ' が、記録の節の形に合わない(' || (SELECT group_concat(t, '、' ORDER BY n) FROM 節の外れ WHERE n < 5)
  || CASE WHEN (SELECT count(*) FROM 節の外れ) > 5 THEN '、ほか ' || ((SELECT count(*) FROM 節の外れ) - 5) || ' 件' ELSE '' END || ')。', 文.t, 2 FROM a, 文 WHERE EXISTS (SELECT 1 FROM 節の外れ);
INSERT INTO 誤 SELECT 4, 道 || ' を読めない。', 'ファイルの権限を確かめてから、もう一度実行する。', 1 FROM b WHERE 状 = '読めない';
INSERT INTO 誤 SELECT 5, 道 || ' を JSON として読めない。', '記録.json を直すか別の場所に写してから、もう一度実行する。', 1 FROM b WHERE 状 = '壊れた';
INSERT INTO 誤 SELECT 6, 道 || ' が記録の形に合わない(' || (SELECT group_concat(t, '、' ORDER BY n) FROM 記録の外れ WHERE n < 5) || ')。', '記録.json を直すか別の場所に写してから、もう一度実行する。', 1
  FROM b WHERE EXISTS (SELECT 1 FROM 記録の外れ);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '記録', 理, 次, 終 FROM 誤 ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', CASE m WHEN 'compare' THEN 全道 ELSE 道 END, 'json', json(json_insert(今, '$."節"[#]', json(節))))) FROM a, b
  UNION ALL SELECT '表示', json_array(CASE m WHEN 'compare' THEN '記録の全文: ' || 全道 ELSE '書いた: ' || 道 END) FROM a, b
  -- 同じ節がもう末尾に入っているときは 3(同じ節を 2 回追加しない)
  UNION ALL SELECT '終了', CASE WHEN m = 'write' OR 状 = 'ない' THEN '0' WHEN 今 -> '$."節"[#-1]' IS 節 THEN '3' ELSE '4' END FROM a, b
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。',
    '次', CASE m WHEN 'compare' THEN (SELECT 親(全道) FROM b) || ' に書けるかを確かめてから、もう一度実行する。' ELSE 'フォルダの権限を確かめてから、もう一度実行する。' END,
    '終了', CASE m WHEN 'compare' THEN 2 ELSE 1 END) FROM a;
-- ■ 読み込みの合否.sql
-- e2e-write.mjs の、JSON の読み込み、欄の配列、要る値、件数の行の合否。入力は 件(中身)1 つで、欄「種」で分ける。問題の終了が終了コード。直し方が NULL のときは、呼ぶ側の既定の文を使う
--   今の読み({道}): cases の、今のファイルの読めない JSON
--   突き合わせの欄({道, 欄, 型}): 欄の型が配列か
--   仕分けの欄({道, 欄, 型})
--   書く案({道, 誤り}): cases の案の読めない JSON
--   値の読み({一時})、set({名})、要る値({名, 値})、件数({状態, 行, 誤り行})、提案の欄({道, 型}): end の合否
--   案({道, 誤り, 次})、実行し直し({次})、準備情報({道}): parts の読めない JSON
CREATE TABLE 要る入力 AS SELECT '件' AS 名前;
CREATE TABLE 件 AS SELECT 中身 AS j, 中身 ->> '$."種"' AS 種 FROM ファイル WHERE 名前 = '件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '案', (j ->> '$."道"') || ' を JSON として読めない(' || (j ->> '$."誤り"') || ')。', j ->> '$."次"', 2 FROM 件 WHERE 種 = '案'
  UNION ALL SELECT '実行し直し', '実行し直しの結果を JSON として読めない。', j ->> '$."次"', 2 FROM 件 WHERE 種 = '実行し直し'
  UNION ALL SELECT '準備情報', (j ->> '$."道"') || ' を JSON として読めない。setting-up-e2e-test-harness で準備情報を作り直してください。', NULL, 2 FROM 件 WHERE 種 = '準備情報'
  UNION ALL SELECT '今のファイル', (j ->> '$."道"') || ' を JSON として読めない。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。', 1 FROM 件 WHERE 種 = '今の読み'
  UNION ALL SELECT '突き合わせ', (j ->> '$."道"') || ' に、欄「' || (j ->> '$."欄"') || '」の配列がない。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。', 2 FROM 件 WHERE 種 = '突き合わせの欄' AND j ->> '$."型"' <> 'array'
  UNION ALL SELECT '仕分け', (j ->> '$."道"') || ' に、欄「' || (j ->> '$."欄"') || '」の配列がない。', '仕分け.json を作り直してから、もう一度実行する。', 1 FROM 件 WHERE 種 = '仕分けの欄' AND j ->> '$."型"' <> 'array'
  UNION ALL SELECT '案', (j ->> '$."道"') || ' を JSON として読めない(' || (j ->> '$."誤り"') || ')。', '案の JSON を書く step で、リファレンスの形の JSON を書き直してから、もう一度実行する。', 2 FROM 件 WHERE 種 = '書く案'
  UNION ALL SELECT '値', (j ->> '$."一時"') || '/手順の進め方の値.json を読めない。', '手順の進め方の 順に動かす.mjs next を step 6-2 まで実行してから、もう一度実行する。', 2 FROM 件 WHERE 種 = '値の読み'
  UNION ALL SELECT 'set', '--set ' || (j ->> '$."名"') || ' の値が [ か { で始まるのに、JSON として読めない。', '--set ' || (j ->> '$."名"') || '=<JSON> の形で渡し直す。', 2 FROM 件 WHERE 種 = 'set'
  UNION ALL SELECT '要る値', '手順の進め方の値に ' || group_concat(j ->> ('$."名"[' || x.key || ']'), '、' ORDER BY x.key) || ' がない。', '手順の進め方の 順に動かす.mjs next を step 6-2 まで実行し、足りない値を --set で渡してから、もう一度実行する。', 2
    FROM 件, json_each(j, '$."値"') x WHERE 種 = '要る値' AND (x.type = 'null' OR (x.type = 'text' AND x.value = '')) HAVING count(*) > 0
  UNION ALL SELECT '件数', '結果入りのテストケースの JSON の欄「結果」の値ごとの行の数を数えられない(' || coalesce((SELECT substr(x.value, 5) FROM json_each(j, '$."誤り行"') x WHERE substr(x.value, 1, 4) = '理由: ' ORDER BY x.key LIMIT 1), j ->> '$."誤り行"[0]', '出力なし') || ')。',
      '結果入りのテストケースの JSON の欄「結果」の値を確かめてから、もう一度依頼する。', 1 FROM 件 WHERE 種 = '件数' AND (j ->> '$."状態"' IS NOT 0 OR j ->> '$."行"' IS NULL)
  UNION ALL SELECT '提案', (j ->> '$."道"') || ' を読めない。', 'ファイルの権限と、欄「テストケースの修正の提案」があるかを確かめてから、もう一度依頼する。', 1 FROM 件 WHERE 種 = '提案の欄' AND j ->> '$."型"' <> 'array';
-- 止めずに分ける 2 つ。部品の欄({型}): 配列でないときは、空の配列から作り直す。保留の計画({有, 誤り}): ファイルがないか読めないときは、保留にした行を出さない
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '引き継ぐ', iif(j ->> '$."型"' = 'array', 'true', 'false') FROM 件 WHERE 種 = '部品の欄'
  UNION ALL SELECT '保留を出す', iif(j ->> '$."有"' AND j ->> '$."誤り"' IS NULL, 'true', 'false') FROM 件 WHERE 種 = '保留の計画';
-- ■ 返り値を書き分ける.sql
-- 判定者の返り値を受け取るファイル 判定-<url か bug>-受け取り.md を返り値ごとに分け、判定者の番号を振ったファイル 判定-<url か bug>-<番号>.md に書いて、受け取りのファイルを消す(step 3-18、5-5)
-- 入力は 種類:=<url か bug> 一時:=<一時フォルダのパス>。番号は、一時フォルダにある同じ種類のファイルの最も大きい番号の次から(ないときは 1 から)
-- 終了コード: 0 はすべて書けた、1 は受け取りのファイルがないか返り値を持たないか書けない(この回に書いたファイルは残さない)、2 は呼び出しの誤り
-- 消してよい: {"フォルダ": "{一時}", "名前": "判定-{種類}-受け取り.md"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE p AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '種類'), '') AS k, coalesce((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS t,
  (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余;
CREATE TABLE a AS SELECT k, t, 余, 道(t, '判定-' || k || '-受け取り.md') AS 道, 道(t, '判定-' || k || '-') AS 頭,
  CASE WHEN k IN ('url', 'bug') AND t <> '' THEN 全文(道(t, '判定-' || k || '-受け取り.md')) END AS 文 FROM p;
CREATE TABLE 呼 AS SELECT k IN ('url', 'bug') AND t <> '' AND 余 = 0 AS ok FROM a;
-- 行「=== 返り値 ===」から次の同じ行の前までを 1 人の返り値とする。最初の行の前の文は、返り値に入れない
CREATE TABLE 行 AS SELECT x.key AS i, x.value AS v, 刈る(x.value) = '=== 返り値 ===' AS 印 FROM a, json_each(分ける(a.文, '\r?\n')) x WHERE a.文 IS NOT NULL;
CREATE TABLE 組 AS SELECT i, v, 印, sum(印) OVER (ORDER BY i) AS g FROM 行;
-- 返り値の頭の空の行と末尾の空白を除き、本文だけにする
CREATE TABLE r AS SELECT g - 1 AS i, 全部の語('^(?:\s*\n)*([\s\S]*?)\s*$', coalesce(group_concat(v, char(10) ORDER BY i) FILTER (WHERE NOT 印), '')) ->> '$[0]' AS v
  FROM 組 WHERE g > 0 GROUP BY g;
-- 一時フォルダにある同じ種類の判定者の番号
CREATE TABLE 番 AS SELECT CAST(substr(x.value, length('判定-' || k || '-') + 1) AS INTEGER) AS n FROM a, json_each(CASE WHEN a.文 IS NULL THEN '[]' ELSE 一覧(a.t, 0) END) x
  WHERE regexp('^判定-' || k || '-\d+\.md$', x.value);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', '判定者の返り値をファイルに書くスクリプトの呼び出しが誤っている(引数が <url か bug> と "<一時フォルダのパス>" の 2 つでない)。',
    'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/返り値を書き分ける.sql" 種類:=<url か bug> 一時:="<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 呼 WHERE NOT ok
  -- 中身が空の返り値が 1 つでもあると、判定者の番号がずれて多数の数え方が変わるので、0 件と同じに断る
  UNION ALL SELECT '受け取り', '判定者の返り値を受け取るファイル ' || 道 || ' がないか、返り値を持たない。',
    '判定者の返り値を、リファレンス references/判定の委任の指示文.md の「返り値を受け取るファイルの形」の章の形で書いてから、もう一度実行する。', 1
    FROM a, 呼 WHERE ok AND (NOT EXISTS (SELECT 1 FROM r) OR EXISTS (SELECT 1 FROM r WHERE 刈る(v) = ''));
CREATE TABLE w AS SELECT i, 頭 || (coalesce((SELECT max(n) FROM 番), 0) + i + 1) || '.md' AS 先, v || char(10) AS 中身 FROM a, r;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(o)) FROM (SELECT json_object('先', 先, '中身', 中身, 'ないときだけ', json('true')) AS o FROM w ORDER BY i))
  UNION ALL SELECT '消す', json_array(道) FROM a
  -- 書いたパスは、受け取りのファイルを消せたときだけ出す
  UNION ALL SELECT '消した表示', json_quote((SELECT group_concat(先, char(10) ORDER BY i) FROM w))
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない。', '次', t || ' に書けるかを確かめてから、もう一度実行する。', '終了', 1) FROM a
  UNION ALL SELECT '消せない', json_object('理由', '{先} に書けない。', '次', t || ' に書けるかを確かめてから、もう一度実行する。', '終了', 1) FROM a;
-- ■ 部品の案.sql
-- e2e-write.mjs parts の合否。入力は、次のどれか 1 つで、最初の 1 件で止まる。終了は、終了コード
--   案({道: 案の JSON のパス, 次: 止まるときのユーザーが次にすること, 案: 案の値}): 欄「部品」か「改造した部品」が 1 つだけで、配列で、件がパスと何を調べて書いたかの字を持つか。出す物は、その欄の名前
--   部品({持ち主の行, 行: [{パス, 道: 部品のファイルの道, 書: プロジェクトの置き場に当たるか, 頭: 頭の 5 行か、読めないときは null}]}): 置き場、読めるか、持ち主の行の順に決める。場所は、終了 1 のときの部品のパス
--   形({外れ: [共通/scripts/決まり/まとめ.sql/部品の件の形.sql の理由]}): 外れがあれば止まる
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 案 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."次"' AS 次, 中身 -> '$."案"' AS j FROM ファイル WHERE 名前 = '案';
CREATE TABLE 持 AS SELECT 道, 次, j, CASE WHEN json_type(j) = 'object' THEN json_type(j, '$."部品"') IS NOT NULL ELSE 0 END AS 新, CASE WHEN json_type(j) = 'object' THEN json_type(j, '$."改造した部品"') IS NOT NULL ELSE 0 END AS 直 FROM 案;
CREATE TABLE 選 AS SELECT 道, 次, j, 新 <> 直 AS 一, iif(新, '部品', '改造した部品') AS 欄 FROM 持;
CREATE TABLE 件 AS SELECT x.key AS k, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v FROM 選, json_each(CASE WHEN 一 AND json_type(j, '$."' || 欄 || '"') = 'array' THEN j -> ('$."' || 欄 || '"') ELSE '[]' END) x;
CREATE TABLE 部 AS SELECT x.key AS k, x.value AS v, 中身 ->> '$."持ち主の行"' AS 行 FROM ファイル, json_each(中身, '$."行"') x WHERE 名前 = '部品';
CREATE VIEW 判 AS SELECT k, CASE
    WHEN NOT (v ->> '$."書"') THEN 1
    WHEN json_type(v, '$."頭"') = 'null' THEN 2
    WHEN NOT EXISTS (SELECT 1 FROM json_each(v, '$."頭"') h WHERE 刈る(h.value) = 行) THEN 3 END AS 種, v, 行 FROM 部;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '案', 道 || ' が、欄「部品」と欄「改造した部品」のどちらか 1 つだけを持たない。', 次, 2 FROM 選 WHERE NOT 一
  UNION ALL SELECT '案', 道 || ' の欄「' || 欄 || '」が配列でない。', 次, 2 FROM 選 WHERE 一 AND json_type(j, '$."' || 欄 || '"') IS NOT 'array'
  UNION ALL SELECT * FROM (SELECT '案', 道 || ' の欄「' || 欄 || '」の ' || (k + 1) || ' 件目が、パスと何を調べて書いたかの 2 つの字を持たない。', 次, 2 FROM 件, 選
    WHERE json_type(v, '$."パス"') IS NOT 'text' OR 空か(v ->> '$."パス"') OR json_type(v, '$."何を調べて書いたか"') IS NOT 'text' OR 空か(v ->> '$."何を調べて書いたか"') ORDER BY k LIMIT 1)
  UNION ALL SELECT * FROM (SELECT v ->> '$."パス"', CASE 種
      WHEN 1 THEN (v ->> '$."パス"') || ' は、定義 ../共通/assets/e2e-layout.json で、持ち主がプロジェクトで、このスキルに作るか書き換えるの扱いがある置き場にない。このスキルが改造してよい部品のパスを渡してください。'
      WHEN 2 THEN (v ->> '$."道"') || ' を読めない。部品のパスを確かめてください。'
      ELSE (v ->> '$."道"') || ' の頭の 5 行に「' || 行 || '」がない。改造するときも、この行を残してください。' END, NULL, iif(種 = 2, 2, 1) FROM 判 WHERE 種 IS NOT NULL ORDER BY k LIMIT 1)
  UNION ALL SELECT '形', '部品の件が形に合わない(' || group_concat(x.value, '、' ORDER BY x.key) || ')。', NULL, 2 FROM ファイル, json_each(中身, '$."外れ"') x WHERE 名前 = '形' HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '欄', json_quote(欄) FROM 選;
-- ■ 静的な確かめ.sql
-- 先に: まとめ.sql/画面の字の入力.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/画面を開く呼び出し.sql
-- 先に: まとめ.sql/画面を開く.sql
-- テストのファイルと、テストが呼ぶ準備の部品の静的な確かめ(step 3-14、終わりの条件)。入力は 静的:=<工程>。--事実 e2e-facts.mjs --伏せる e2e-facts.mjs:shownMasked を付け、<e2e のフォルダ> をカレントのフォルダにして実行する
-- 出すもの: 違反を 1 行 1 件と、最後の行「問題あり: 静的な確かめ <件数> 件」か「問題なし: 静的な確かめ」。秘密の値は、事実の部品が別の字に置き換えて渡し、出す直前に「<パスワードの字>」にする
-- 終了コード: 0 は合格、1 は違反あり(中止の 2 行は出さない)、2 は呼び出しの誤りか、読むファイルがないか読めない
-- 確かめること:
--   テストのファイルが 1 つ以上あり、どれも expect を持つ。コードのファイルが、AI の手順(agent)と、字のままのパスワードと、screen.locator( を持たない
--   画面を開く呼び出しと読む部品(決まり/まとめ.sql/画面を開く.sql)。画面の受け手(app、page)を、呼び出しの引数、オブジェクトや配列の要素、代入の右辺に置かない。テストのファイルでない部品が expect を持たない
--   確かめる文が、実行されない形か、失敗を捨てる形か、一致を弱める形でない。突き合わせる値が、その番号の期待結果、準備、前提条件の「」の値か欄の値と一字一句同じ
--   期待結果の番号ごとに、注記「// 期待結果 <番号>. <文>」と、そのあとの expect の文があり、「」の値をすべて持つ。1 つの節の 2 つ以上の「」の値は、1 つの文に揃う
--   session と credentials.user の引数が userFor('<呼び名>') で、呼び名がその行の前提条件のものか、分けた役割。「A か B」の行は、役割ごとのテストを持つ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('静的');
-- 誤 は止める理由の文。工程、フォルダ、ファイルがないときはここで作り、ほかは事実の欄「誤り」のまま
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s, 中身 ->> '$."場"' AS 場,
    CASE 中身 ->> '$."ない"."種"' WHEN '工程' THEN '静的な確かめ 静的:=<工程>' WHEN 'フォルダ' THEN 'フォルダがない: ' || (中身 ->> '$."ない"."道"') WHEN 'ファイル' THEN 'ファイルがない: ' || (中身 ->> '$."ない"."道"') ELSE 中身 ->> '$."誤り"' END AS 誤
  FROM ファイル WHERE 名前 = '静';
-- テストのファイルは、<場> の直下の <工程>-*.e2e.ts。注 は注記を空白にした字、裸 は文字列の中身も空白にした字(2 単位の字は、位置をそろえるために 1 字に置き換えて読む)
CREATE TABLE フ AS SELECT f, 道, CASE WHEN 親(道) = 場 AND substr(名前(道), 1, length(s) + 1) = s || '-' AND 道 GLOB '*.e2e.ts' THEN 名前(道) END AS 名, コ, 部, 素, 注,
    JS空白((SELECT group_concat(value, char(65533) ORDER BY key) FROM json_each(分ける(注, '[\u{10000}-\u{10FFFF}]'))), 1) AS 裸
  FROM (SELECT x.key AS f, x.value ->> '$."道"' AS 道, a.場, a.s, x.value ->> '$."コード"' AS コ, x.value ->> '$."部品"' AS 部, x.value ->> '$."素"' AS 素, JS空白(x.value ->> '$."素"') AS 注 FROM a, json_each(a.j, '$."ファイル"') x);
CREATE TABLE 行 AS SELECT x.value ->> '$.ID' AS 件, x.value AS o FROM a, json_each(a.j, '$."行"') x;
-- テストケースの行があるテストのファイル
CREATE TABLE テ AS SELECT フ.*, 行.件, 行.o AS r FROM フ, a JOIN 行 ON フ.名 = s || '-' || 行.件 || '.e2e.ts';
CREATE TABLE 違(節 INTEGER, f INTEGER, 段 INTEGER, n INTEGER, k INTEGER, i INTEGER, 文 TEXT);
-- 字の決まり。式に当たった所ごとに 1 件。字は、注記と文字列を空白にした字(裸)か、注記だけを空白にした字(注)か、もとの字(素)。行の番号は、当たりの前の改行の数から出す
CREATE TABLE 字の決まり(段 INTEGER, 字 TEXT, 式 TEXT, 文 TEXT);
INSERT INTO 字の決まり VALUES
  (1, '裸', '\btest\s*(?:\.\s*[\w$]+\s*)*\.\s*(?:fixme|skip|only|fail)\s*\(|\bdescribe\s*\.\s*(?:fixme|skip|only|fail)\s*\(', 'test.fixme、test.skip、test.only、test.fail で確かめる文を実行しない形か、確かめが外れても合格にする形にしている'),
  (2, '裸', '\bexpect\s+as\b|\bexpect\s*\.\s*configure\s*\(|=\s*expect\s*[;,\n)]|\bexpect\s*\[', 'expect を別の名前か角括弧で呼んでいる'),
  (3, '注', '\[\s*(?:''(?:to[A-Z]\w*|not)''|"(?:to[A-Z]\w*|not)"|`(?:to[A-Z]\w*|not)`)\s*\]', 'マッチャーを角括弧で呼んでいる'),
  (0, '注', '\bscreen\s*\.\s*locator\s*\(', 'screen.locator( を呼んでいる(e2e の screen は locator を持たない。getByRole、getByLabel、getByText で取る)');
CREATE TABLE 片 AS SELECT 段, 文, f, 裸, x.key AS n, sum(length(x.value)) OVER w - length(x.value) AS 位, 1 + sum(length(x.value) - length(replace(x.value, char(10), ''))) OVER w - (length(x.value) - length(replace(x.value, char(10), ''))) AS 行
  FROM 字の決まり d JOIN フ t ON (d.段 = 0 AND コ) OR (d.段 > 0 AND f IN (SELECT f FROM テ)), json_each(分ける(CASE d.字 WHEN '裸' THEN 裸 ELSE 注 END, '(' || 式 || ')')) x WINDOW w AS (PARTITION BY 段, f, 式 ORDER BY x.key);
CREATE TABLE 決当 AS SELECT * FROM 片 WHERE n % 2 AND substr(裸, 位 + 1, 1) <> ' ';
-- ── ファイルの全体 ──
INSERT INTO 違 SELECT 1, 0, 0, 0, 0, 0, 場 || '/' || s || '-*.e2e.ts がない' FROM a WHERE NOT EXISTS (SELECT 1 FROM フ WHERE 名 IS NOT NULL);
INSERT INTO 違 SELECT 2, f, 0, 0, 0, 0, 道 || ': expect がない' FROM フ WHERE 名 IS NOT NULL AND NOT 素 REGEXP '\bexpect\s*(?:\.\s*(?:soft|poll)\s*)?\(';
INSERT INTO 違 SELECT 3, f, 1, 0, 0, 0, 道 || ': AI の手順(agent)を使っている' FROM フ WHERE コ AND 素 REGEXP '\bagent\s*\.|[{,]\s*agent\s*[,}]';
INSERT INTO 違 SELECT 3, f, 2, 0, 0, 0, 道 || ': パスワードを文字列で書いている' FROM フ WHERE コ AND 素 REGEXP 'password\s*:\s*[''"`][^''"`]+[''"`]';
INSERT INTO 違 SELECT 4, 0, 0, 0, 0, 0, 'e2e.config.ts: agents を持つ' FROM フ WHERE 道 = 'e2e.config.ts' AND 素 REGEXP '\bagents\s*:';
INSERT INTO 違 SELECT 5, f, 0, n, 0, 0, 道 || ':' || 行 || ': ' || 文 FROM 決当 JOIN フ USING (f) WHERE 段 = 0;
INSERT INTO 違 SELECT 6, 0, 0, x.key, 0, 0, x.value FROM a, json_each(j, '$."呼び名の誤り"') x;
-- 利用者のパスワードを字のまま持つ行。6 文字より短い値は、元のテストケースの JSON にあり、引用符か鉤括弧で囲んだ字のときだけ数える
INSERT INTO 違 SELECT 7, t.f, 0, u.key, l.key, 0, t.道 || ':' || (l.key + 1) || ': secrets/ の変数 E2E_USER_' || (u.value ->> '$.key') || '_PASSWORD の値を字のまま書いている(パスワードは credentials.user(userFor(''<呼び名>'')).password で入れ、元のテストケースの JSON から写す注記では「<パスワードの字>」に置き換える)'
  FROM フ t, a, json_each(a.j, '$."利用者"') u, json_each(分ける(t.素, '\n')) l
  WHERE t.コ AND u.value ->> '$.password' <> '' AND CASE WHEN length(u.value ->> '$.password') < 6
    THEN instr(a.j ->> '$."元"', u.value ->> '$.password') AND l.value REGEXP '[''"`「]' || 逃がす(u.value ->> '$.password') || '[''"`」]' ELSE instr(l.value, u.value ->> '$.password') END;
INSERT INTO 違 SELECT 8, 0, 0, 順, 0, 0, 文 FROM 開違;
INSERT INTO 違 SELECT 10, f, 0, 0, 0, 0, 道 || ': テストのファイルでない部品が expect を持つ(確かめはテストのファイルの中に書く)' FROM フ WHERE 部 AND NOT 道 REGEXP '\.e2e\.[a-z]+$' AND 裸 REGEXP '\bexpect\s*(?:\.\s*(?:soft|poll)\s*)?\(';
-- ── 確かめる文。節 11 の 段 は 1〜3 が字の決まり、4 が return、5 が文、6 が期待結果の番号 ──
INSERT INTO 違 SELECT 11, f, 段, n, 0, 0, 道 || ':' || 行 || ': ' || 文 FROM 決当 JOIN フ USING (f) WHERE 段 > 0;
-- テストのファイルの字句(関数 字句)。位置を 注 とそろえるため、注記を空白にした字を読む。c と e は、substr で使う字の位置(終は含まない)。q は、注記でない 1 つ前の字句
CREATE TABLE 生 AS SELECT テ.f, x.key AS i, x.value ->> '$."種"' AS 種, x.value ->> '$."字"' AS t, x.value ->> '$."深"' AS d, x.value ->> '$."親"' AS 親, x.value ->> '$."行"' AS 行, x.value ->> '$."始"' AS a, x.value ->> '$."終"' AS b FROM (SELECT f, 注 FROM フ WHERE 部 OR f IN (SELECT f FROM テ)) テ, json_each(字句(テ.注)) x;
CREATE TABLE 語 AS SELECT *, c + length(t) AS e, lag(i) OVER (PARTITION BY f ORDER BY i) AS q,
    CASE WHEN 種 = '記号' AND t IN ('(', '[', '{') THEN t WHEN 種 = '雛形' AND t GLOB '*${' THEN '{' END AS 開, 種 = '記号' AND t IN (')', ']', '}') OR 種 = '雛形' AND t GLOB '}*' AS 閉
  FROM (SELECT *, a - ifnull(sum(b - a - length(t)) OVER (PARTITION BY f ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS c FROM 生) WHERE 種 <> '注記';
CREATE UNIQUE INDEX 語引 ON 語(f, i);
CREATE INDEX 語次 ON 語(f, q);
-- 括弧の対。同じ深さの括弧は、開きと閉じが交互に並ぶ
CREATE TABLE 対 AS SELECT * FROM (SELECT f, i AS o, 開, lead(i) OVER (PARTITION BY f, d ORDER BY i) AS z FROM 語 WHERE 開 IS NOT NULL OR 閉) WHERE 開 IS NOT NULL;
CREATE INDEX 対開 ON 対(f, o);
CREATE INDEX 対閉 ON 対(f, z);
-- ( の前の、. でつないだ名前の列(呼んでいる関数の名前)
CREATE TABLE 呼名 AS WITH RECURSIVE r(f, o, j, 列) AS (
    SELECT x.f, x.i, CASE WHEN p.t = '?' THEN p.q ELSE p.i END, '' FROM 語 x JOIN 語 p ON p.f = x.f AND p.i = x.q WHERE x.開 = '('
    UNION ALL SELECT r.f, r.o, CASE WHEN p.t IN ('.', '?.') THEN p.q END, w.t || CASE WHEN r.列 = '' THEN '' ELSE '.' || r.列 END
      FROM r JOIN 語 w ON w.f = r.f AND w.i = r.j AND w.種 = '名' AND w.t GLOB '[A-Za-z_$]*' LEFT JOIN 語 p ON p.f = w.f AND p.i = w.q)
  SELECT f, o, 列, max(length(列)) AS 長 FROM r GROUP BY f, o;
CREATE INDEX 呼名引 ON 呼名(f, o);
-- { が、どの呼び出しに渡した関数の本体か。始は、引数の ( か、function の語か、引数が 1 つのアロー関数の名前
CREATE TABLE 頭候 AS SELECT x.f, x.i AS o, b.t AS 前字, b.q AS q, x.q AS bi,
    CASE WHEN b.t = '=>' THEN (SELECT max(i) FROM 語 y WHERE y.f = x.f AND y.i <= b.q AND (y.種 = '記号' AND y.t GLOB '*[;{}()=]*' OR y.開 = '{' OR y.閉)) END AS 型
  FROM 語 x JOIN 語 b ON b.f = x.f AND b.i = x.q WHERE x.開 = '{';
CREATE TABLE 始 AS SELECT h.f, h.o, CASE
    WHEN h.前字 = '=>' THEN coalesce((SELECT 対.o FROM 語 y JOIN 語 n ON n.f = y.f AND n.q = y.i AND n.t = ':' JOIN 対 ON 対.f = y.f AND 対.z = y.i WHERE y.f = h.f AND y.i = h.型 AND y.t = ')'),
        (SELECT 対.o FROM 対 WHERE 対.f = h.f AND 対.z = h.q AND 対.開 = '('), h.q)
    WHEN h.前字 = ')' THEN (SELECT CASE WHEN w.t = 'function' THEN w.i WHEN (w.t = '*' OR w.種 = '名') AND v.t = 'function' THEN v.i WHEN w.種 = '名' AND v.t = '*' AND u.t = 'function' THEN u.i END
        FROM 対 JOIN 語 p ON p.f = 対.f AND p.i = 対.o JOIN 語 w ON w.f = p.f AND w.i = p.q LEFT JOIN 語 v ON v.f = w.f AND v.i = w.q LEFT JOIN 語 u ON u.f = v.f AND u.i = v.q WHERE 対.f = h.f AND 対.z = h.bi) END AS s
  FROM 頭候 h;
CREATE TABLE 持 AS SELECT 始.f, 始.o, ifnull(呼.列, '') AS 主 FROM 始 JOIN 語 s ON s.f = 始.f AND s.i = 始.s JOIN 語 k ON k.f = s.f AND k.i = s.q JOIN 語 k2 ON k2.f = k.f AND k2.i = CASE WHEN k.t = 'async' THEN k.q ELSE k.i END
  JOIN 語 c ON c.f = s.f AND c.i = s.親 AND c.開 = '(' LEFT JOIN 呼名 AS 呼 ON 呼.f = c.f AND 呼.o = c.i WHERE k2.t IN ('(', ',');
CREATE INDEX 持引 ON 持(f, o);
-- 画面の受け手(app、page と、それを受けた名前)を、値として置く形(関数の呼び出しの引数、オブジェクトや配列の要素、代入の右辺と、それを括弧、条件の演算子、論理の演算子で包んだ形)を集める。
-- 受け手を別の名前で関数やオブジェクトに渡すと、その先の open( の受け手を名前で追えないので、渡す形をすべて違反にする。
-- 違反にしない形: 受け手の呼び出しと添字(app.open、page.getByRole)、expect(<受け手>)、オブジェクトのキー、fixture の引数と分割代入の左辺の受ける名前、宣言と代入の左辺
-- ) のあとが、戻り値の型を挟んで => か { の ( は、引数の並び
CREATE TABLE 引数括弧 AS SELECT 対.f, 対.o FROM 対 JOIN 語 n ON n.f = 対.f AND n.q = 対.z WHERE 対.開 = '(' AND (n.t IN ('=>', '{')
  OR n.t = ':' AND (SELECT y.t FROM 語 y WHERE y.f = n.f AND y.i > n.i AND (y.種 = '記号' AND y.t GLOB '*[;{}()=]*' OR y.開 = '{' OR y.閉) ORDER BY y.i LIMIT 1) IN ('=>', '{'));
CREATE INDEX 引数引 ON 引数括弧(f, o);
-- 分割代入の左辺か、引数の分割の { と [
CREATE TABLE 分割括弧 AS SELECT 対.f, 対.o FROM 対 JOIN 語 u ON u.f = 対.f AND u.i = 対.o WHERE 対.開 IN ('{', '[') AND 対.z IS NOT NULL
  AND (EXISTS (SELECT 1 FROM 語 n WHERE n.f = 対.f AND n.q = 対.z AND n.t = '=') OR EXISTS (SELECT 1 FROM 引数括弧 a WHERE a.f = u.f AND a.o = u.親));
CREATE TABLE 渡 AS SELECT w.f, w.i, w.行, w.t AS 名, w.c, x.t AS 後, y.t AS 次, p.t AS 前, substr(p.t, -1) AS 前字, pp.t AS 前前, ifnull(pp.e = p.c, 0) AS 続, u.i AS o, u.開 AS 開, h.t AS 呼前, h.種 AS 呼前種,
    ifnull(呼.列, '') AS 呼列
  FROM フ JOIN 語 w ON w.f = フ.f AND w.種 = '名' AND 1
  LEFT JOIN 語 p ON p.f = w.f AND p.i = w.q LEFT JOIN 語 pp ON pp.f = p.f AND pp.i = p.q
  LEFT JOIN 語 x ON x.f = w.f AND x.q = w.i LEFT JOIN 語 y ON y.f = x.f AND y.q = x.i
  LEFT JOIN 語 u ON u.f = w.f AND u.i = w.親 LEFT JOIN 語 h ON h.f = u.f AND h.i = u.q LEFT JOIN 呼名 AS 呼 ON 呼.f = u.f AND 呼.o = u.i
  WHERE フ.部 AND w.t NOT IN ('window', 'location') AND instr((SELECT 名.列 FROM コード JOIN 名 USING (f) WHERE コード.道 = フ.道), ',' || w.t || ',') AND NOT ifnull(p.t GLOB '*.' AND p.e = w.c, 0)
    AND NOT ifnull(substr(x.t, 1, 1) IN ('.', '[', '(') OR x.t = '!' AND substr(y.t, 1, 1) = '.' OR x.t = '=', 0)
    AND NOT ifnull(p.t IN ('const', 'let', 'var', 'function', 'class'), 0);
CREATE TABLE 渡判 AS SELECT *, CASE
    -- = の直前が比較や演算の記号でないときだけ、代入とする
    WHEN 前 = '??=' OR 前 = '=' AND NOT (続 AND ifnull(前前 GLOB '*[=!<>+*/%&|^-]', 0)) THEN '代入の右辺'
    WHEN 開 = '(' AND (呼前 GLOB '*[)\]]' OR ifnull(呼前種 = '名' AND 呼前 GLOB '*[A-Za-z0-9_$]' AND 呼前 NOT IN ('if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'await', 'new', 'in', 'of'), 0)) THEN '関数の呼び出しの引数'
    WHEN 開 = '[' THEN '配列の要素'
    WHEN 開 = '{' AND 前字 IN (':', '{', ',') THEN 'オブジェクトの要素'
    ELSE '式の値' END AS 形
  FROM 渡 r WHERE NOT ifnull(開 = '{' AND 前字 IN ('{', ',') AND 後 = ':', 0)
    AND NOT EXISTS (SELECT 1 FROM 引数括弧 a WHERE a.f = r.f AND a.o = r.o AND r.開 = '(') AND NOT EXISTS (SELECT 1 FROM 分割括弧 b WHERE b.f = r.f AND b.o = r.o)
    -- 確かめの相手として受け手を渡す expect(page) は許す
    AND NOT ifnull(開 = '(' AND (呼列 = 'expect' OR 呼列 GLOB 'expect.*') AND 前字 IN ('(', ','), 0);
-- 文の頭に受け手だけを置いた形(page; のような式の文)と、if (page) のような条件は、値を渡さない
INSERT INTO 違 SELECT 9, f, 0, i, 0, 0, 道 || ':' || 行 || ': 画面の受け手 ' || 名 || ' を' || 形 || 'に置いている(画面の受け手は、fixture の名前のまま、その受け手の呼び出しと expect( の引数だけに使う)' FROM 渡判 JOIN (SELECT f, 道 FROM フ) USING (f)
  WHERE NOT (形 = '式の値' AND (前 IS NULL OR 前字 IN (';', '{', '}') OR ifnull(開 = '(' AND 前字 = '(' AND (呼列 IN ('if', 'while', 'switch') OR 呼列 GLOB 'if.*' OR 呼列 GLOB 'while.*' OR 呼列 GLOB 'switch.*'), 0)));
-- expect の文の頭。コードの expect(、expect.soft(、expect.poll((文字列の中の字は、文にしない)
CREATE TABLE 始点 AS SELECT w.f, w.i, w.d, w.c, w.行 FROM 語 w JOIN テ ON テ.f = w.f
  JOIN 語 p ON p.f = w.f AND p.q = w.i LEFT JOIN 語 m ON m.f = p.f AND m.q = p.i LEFT JOIN 語 r ON r.f = m.f AND r.q = m.i
  WHERE w.種 = '名' AND w.t = 'expect' AND (p.t = '(' OR p.t = '.' AND m.t IN ('soft', 'poll') AND r.t = '(');
-- 文の終わりを探す字句。前末 は、1 つ前の字句が終わる行
CREATE TABLE 走 AS SELECT f, i, t, d, 閉, e, lag(e) OVER w AS 前e, 行, lag(行 + length(t) - length(replace(t, char(10), ''))) OVER w AS 前末
  FROM 語 WHERE f IN (SELECT f FROM テ) WINDOW w AS (PARTITION BY f ORDER BY i);
CREATE UNIQUE INDEX 走引 ON 走(f, i);
-- 文は、括弧の外の ; か、外へ出る閉じ括弧か、括弧の外で . で続かない改行まで
CREATE TABLE 文候 AS SELECT row_number() OVER (ORDER BY s.f, s.i) AS id, s.f, s.c, s.行, coalesce(
    (SELECT w.前e FROM 走 w WHERE w.f = s.f AND w.i > s.i AND (w.閉 AND w.d < s.d OR w.t = ';' AND w.d = s.d OR w.行 > w.前末 AND w.d + w.閉 = s.d AND substr(w.t, 1, 1) <> '.') ORDER BY w.i LIMIT 1),
    (SELECT e FROM 走 w WHERE w.f = s.f ORDER BY w.i DESC LIMIT 1)) AS e
  FROM 始点 s;
CREATE INDEX 文候引 ON 文候(f, c);
-- 前の文の中にある expect は、数え直さない
CREATE TABLE 文始 AS WITH RECURSIVE r(f, c, e, id, 行) AS (
    SELECT f, c, e, id, 行 FROM 文候 x WHERE c = (SELECT min(c) FROM 文候 y WHERE y.f = x.f)
    UNION ALL SELECT n.f, n.c, n.e, n.id, n.行 FROM r JOIN 文候 n ON n.f = r.f AND n.c = (SELECT min(c) FROM 文候 y WHERE y.f = r.f AND y.c >= r.e AND y.c > r.c))
  SELECT *, row_number() OVER (PARTITION BY f ORDER BY c) - 1 AS n FROM r;
-- expect の文の頭と return を囲む括弧
CREATE TABLE 的 AS SELECT s.f, s.n, w.i, w.親, w.c, w.q FROM 文始 s JOIN 語 w ON w.f = s.f AND w.c = s.c AND w.種 = '名';
CREATE TABLE 返 AS SELECT * FROM 語 w WHERE 種 = '名' AND t = 'return' AND c < (SELECT max(c) FROM 的 WHERE 的.f = w.f);
CREATE TABLE 祖 AS WITH RECURSIVE r(f, x, o) AS (
    SELECT f, i, 親 FROM (SELECT f, i, 親 FROM 的 UNION SELECT f, i, 親 FROM 返) WHERE 親 IS NOT NULL
    UNION ALL SELECT r.f, r.x, 語.親 FROM r JOIN 語 ON 語.f = r.f AND 語.i = r.o WHERE 語.親 IS NOT NULL)
  SELECT * FROM r;
CREATE INDEX 祖引 ON 祖(f, x);
-- 波括弧の種類。try、catch、if(else を含む)の中は、実行されないことがある
CREATE TABLE 条件括弧 AS SELECT x.f, x.i AS o FROM 語 x JOIN 語 p ON p.f = x.f AND p.i = x.q WHERE x.開 = '{' AND (p.t IN ('try', 'else')
    OR p.t = ')' AND (SELECT w.t FROM 対 JOIN 語 h ON h.f = 対.f AND h.i = 対.o JOIN 語 w ON w.f = h.f AND w.i = h.q WHERE 対.f = p.f AND 対.z = p.i) IN ('if', 'catch'));
INSERT INTO 違 SELECT 11, f, 4, i, 0, 0, 道 || ':' || 行 || ': テストの本体で、expect の文より前に return している' FROM 返 JOIN テ USING (f)
  WHERE (SELECT count(*) FROM 祖 JOIN 語 u ON u.f = 祖.f AND u.i = 祖.o AND u.開 = '{' WHERE 祖.f = 返.f AND 祖.x = 返.i) <= 1;
-- expect の文がある位置。最上段なら空の字。最上段は、test( と test.step( に渡した関数の本体の直下で、外側が describe( と test( のもの
CREATE TABLE テスト名(名 TEXT);
INSERT INTO テスト名 VALUES ('test'), ('test.only'), ('test.skip'), ('test.fixme'), ('test.slow');
CREATE TABLE 内 AS SELECT 的.*, m.o AS 内o, u.開 AS 内字, ifnull(持.主, '') AS 内主 FROM 的 LEFT JOIN (SELECT f, x, max(o) AS o FROM 祖 GROUP BY f, x) m ON m.f = 的.f AND m.x = 的.i
    LEFT JOIN 語 u ON u.f = m.f AND u.i = m.o LEFT JOIN 持 ON 持.f = m.f AND 持.o = m.o;
-- 直前の字句(await は飛ばす)と、その前の字句
CREATE TABLE 直 AS SELECT 内.f, 内.n, k.i, k.t, p.i AS pi, NOT ifnull(j.t IN ('.', '?.', '...') AND j.e = k.c, 0) AS 語頭 FROM 内 JOIN 語 a ON a.f = 内.f AND a.i = 内.q
    JOIN 語 k ON k.f = a.f AND k.i = CASE WHEN a.t = 'await' THEN a.q ELSE a.i END LEFT JOIN 語 j ON j.f = k.f AND j.i = k.q
    LEFT JOIN 対 ON 対.f = k.f AND 対.z = k.i AND k.t = ')' LEFT JOIN 語 p ON p.f = k.f AND p.i = 対.o;
-- ) で終わる条件か繰り返しの頭。do { } while ( ) の終わりの while は数えない
CREATE TABLE 条件頭 AS SELECT 直.f, 直.n FROM 直 JOIN 語 p ON p.f = 直.f AND p.i = 直.pi JOIN 語 h ON h.f = p.f AND h.i = p.q LEFT JOIN 語 j ON j.f = h.f AND j.i = h.q
  WHERE h.t IN ('for', 'while', 'if', 'with') AND NOT ifnull(j.t IN ('.', '?.', '...') AND j.e = h.c, 0)
    AND NOT (h.t = 'while' AND ifnull(j.t = '}', 0) AND ifnull((SELECT d.t FROM 対 JOIN 語 b ON b.f = 対.f AND b.i = 対.o JOIN 語 d ON d.f = b.f AND d.i = b.q WHERE 対.f = j.f AND 対.z = j.i) = 'do', 0));
CREATE TABLE 位 AS SELECT 内.f, 内.n, CASE
    WHEN 内o IS NULL THEN ''
    WHEN 内字 <> '{' THEN '呼び出しの引数か配列の中にある'
    WHEN 内主 NOT IN (SELECT 名 FROM テスト名) AND 内主 <> 'test.step' THEN '入れ子の関数かブロックの中にある'
    WHEN EXISTS (SELECT 1 FROM 祖 JOIN 語 u ON u.f = 祖.f AND u.i = 祖.o LEFT JOIN 呼名 AS 呼 ON 呼.f = u.f AND 呼.o = u.i LEFT JOIN 持 ON 持.f = u.f AND 持.o = u.i
        WHERE 祖.f = 内.f AND 祖.x = 内.i AND 祖.o <> 内.内o AND NOT ifnull(CASE u.開
          WHEN '(' THEN ifnull(呼.列, '') IN (SELECT 名 FROM テスト名) OR ifnull(呼.列, '') REGEXP '^(test\.)?describe(\.(only|skip|fixme|serial|parallel))*$' OR (内主 = 'test.step' AND 呼.列 = 'test.step')
          WHEN '{' THEN 持.主 REGEXP '^(test\.)?describe(\.(only|skip|fixme|serial|parallel))*$' OR (内主 = 'test.step' AND 持.主 IN (SELECT 名 FROM テスト名)) END, 0)) THEN '入れ子の関数かブロックの中にある'
    WHEN 内主 = 'test.step' AND NOT EXISTS (SELECT 1 FROM 祖 JOIN 持 ON 持.f = 祖.f AND 持.o = 祖.o WHERE 祖.f = 内.f AND 祖.x = 内.i AND 祖.o <> 内.内o AND 持.主 IN (SELECT 名 FROM テスト名)) THEN '入れ子の関数かブロックの中にある'
    WHEN 直.t = '=>' THEN 'アロー関数の本体の式にある'
    WHEN 直.t IN ('else', 'do') AND 直.語頭 THEN '条件か繰り返しの中にある'
    WHEN 条件頭.n IS NOT NULL THEN '条件か繰り返しの中にある'
    ELSE '' END AS 位置
  FROM 内 LEFT JOIN 直 USING (f, n) LEFT JOIN 条件頭 USING (f, n);
-- 文の字と、変数を expect に渡すときの、変数を作った字(作 = 1)。S は文の字の番号
CREATE TABLE 断 AS SELECT s.id * 2 AS S, s.f, s.n, 0 AS 作, substr(テ.注, s.c + 1, s.e - s.c) AS 本 FROM 文始 s JOIN テ ON テ.f = s.f;
CREATE TABLE 断語(S INTEGER, i INTEGER, 種 TEXT, t TEXT, d INTEGER, 親 INTEGER, c INTEGER, e INTEGER, 開 TEXT, 閉 INTEGER, PRIMARY KEY(S, i));
CREATE VIEW 断読 AS SELECT S, i, 種, t, d, 親, c, c + length(t) AS e, CASE WHEN 種 = '記号' AND t IN ('(', '[', '{') THEN t WHEN 種 = '雛形' AND t GLOB '*${' THEN '{' END AS 開, 種 = '記号' AND t IN (')', ']', '}') OR 種 = '雛形' AND t GLOB '}*' AS 閉
  FROM (SELECT S, i, 種, t, d, 親, a - ifnull(sum(b - a - length(t)) OVER (PARTITION BY S ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS c FROM (
    SELECT 断.S, x.key AS i, x.value ->> '$."種"' AS 種, x.value ->> '$."字"' AS t, x.value ->> '$."深"' AS d, x.value ->> '$."親"' AS 親, x.value ->> '$."始"' AS a, x.value ->> '$."終"' AS b
      FROM 断, json_each(字句(断.本)) x WHERE 断.S NOT IN (SELECT S FROM 断語)));
INSERT INTO 断語 SELECT * FROM 断読;
-- expect の最初の引数(相手)。最初の ( の中の、最初の , まで
CREATE TABLE 相手 AS SELECT S, f, n, ifnull(刈る(substr(本, a + 1, coalesce(z, 末) - a)), '') AS 相手 FROM (
  SELECT 断.S, 断.f, 断.n, 断.本, o.e AS a,
      (SELECT y.c FROM 断語 y WHERE y.S = 断.S AND y.i > o.i AND (y.t = ',' AND y.親 = o.i OR y.閉 AND y.d = o.d) ORDER BY y.i LIMIT 1) AS z,
      (SELECT y.c FROM 断語 y WHERE y.S = 断.S ORDER BY y.i DESC LIMIT 1) AS 末
    FROM 断 JOIN 断語 o ON o.S = 断.S AND o.i = (SELECT min(i) FROM 断語 y WHERE y.S = 断.S AND y.開 = '('));
INSERT INTO 断 SELECT S + 1, f, n, 1, 作字 FROM (SELECT 相手.S, 相手.f, 相手.n, 全部の語('\b(?:const|let|var)\s+' || 相手.相手 || '\s*=\s*([^;]*)', テ.注) ->> 0 AS 作字
  FROM 相手 JOIN テ ON テ.f = 相手.f WHERE 相手.相手 REGEXP '^[A-Za-z_$][\w$]*$') WHERE 作字 <> '';
INSERT INTO 断語 SELECT * FROM 断読;
CREATE TABLE 断対 AS SELECT S, o, coalesce(z, 末) AS z FROM (SELECT S, i AS o, 開, lead(i) OVER (PARTITION BY S, d ORDER BY i) AS z, (SELECT max(i) FROM 断語 y WHERE y.S = 断語.S) AS 末 FROM 断語 WHERE 開 IS NOT NULL OR 閉) WHERE 開 IS NOT NULL;
-- 括弧の中を、その括弧の直下の , で分けた区切り(順は 0 から)。先と後は字句の番号
CREATE TABLE 区 AS SELECT S, o, row_number() OVER (PARTITION BY S, o ORDER BY b) - 1 AS 順, b + 1 AS 先, nb - 1 AS 後 FROM (
  SELECT S, o, b, lead(b) OVER (PARTITION BY S, o ORDER BY b) AS nb FROM (
    SELECT S, o, o AS b FROM 断対 UNION SELECT S, o, z FROM 断対 UNION SELECT y.S, y.親, y.i FROM 断語 y WHERE y.t = ',' AND y.親 IS NOT NULL)) WHERE nb IS NOT NULL;
CREATE INDEX 区引 ON 区(S, o);
CREATE VIEW 区字 AS SELECT 区.*, substr(断.本, a.c + 1, b.e - a.c) AS 字 FROM 区 JOIN 断 USING (S) JOIN 断語 a ON a.S = 区.S AND a.i = 区.先 JOIN 断語 b ON b.S = 区.S AND b.i = 区.後 WHERE 区.先 <= 区.後;
-- 呼び出し。点は、名前の前に . があるか
CREATE TABLE 呼先 AS SELECT w.S, w.i, w.t AS 名, ifnull(p.t GLOB '*.', 0) AS 点, x.i AS o FROM 断語 w JOIN 断語 x ON x.S = w.S AND x.i = w.i + 1 AND x.開 = '(' LEFT JOIN 断語 p ON p.S = w.S AND p.i = w.i - 1
  WHERE w.種 = '名' AND w.t GLOB '*[A-Za-z0-9_]';
-- 引数の値を、オブジェクトと配列の中までたどる。鍵は、オブジェクトの外から順のキー(「キー: 値」でない要素は空の字)。固は、それ以上分けない式
CREATE TABLE 値節 AS WITH RECURSIVE r(S, o, 引, 路, 鍵, 先, 後, 固) AS (
    SELECT 呼先.S, 呼先.o, 区.順, '', '[]', 区.先, 区.後, 0 FROM 呼先 JOIN 区 ON 区.S = 呼先.S AND 区.o = 呼先.o WHERE 区.先 <= 区.後
    UNION ALL SELECT r.S, r.o, r.引, r.路 || printf('%06d', p.順),
        CASE WHEN g.開 = '[' THEN r.鍵 ELSE json_insert(r.鍵, '$[#]', CASE WHEN p.字 REGEXP '^([''"]?)([^\s:''"{}\[\](),.]+)\1\s*:\s*([\s\S]+)$' THEN 全部の語('^[''"]?([^\s:''"{}\[\](),.]+)', p.字) ->> 0 ELSE '' END) END,
        p.先 + CASE WHEN g.開 = '{' AND p.字 REGEXP '^([''"]?)([^\s:''"{}\[\](),.]+)\1\s*:\s*([\s\S]+)$' THEN 2 ELSE 0 END, p.後,
        g.開 = '{' AND NOT p.字 REGEXP '^([''"]?)([^\s:''"{}\[\](),.]+)\1\s*:\s*([\s\S]+)$'
      FROM r JOIN 断語 g ON g.S = r.S AND g.i = r.先 AND g.開 IN ('{', '[') JOIN 断対 z ON z.S = r.S AND z.o = r.先 AND z.z = r.後 JOIN 区字 p ON p.S = r.S AND p.o = r.先 WHERE NOT r.固)
  SELECT r.*, substr(断.本, a.c + 1, b.e - a.c) AS 字 FROM r JOIN 断 USING (S) JOIN 断語 a ON a.S = r.S AND a.i = r.先 JOIN 断語 b ON b.S = r.S AND b.i = r.後
    WHERE r.固 OR NOT EXISTS (SELECT 1 FROM 断語 g JOIN 断対 z ON z.S = g.S AND z.o = g.i WHERE g.S = r.S AND g.i = r.先 AND g.開 IN ('{', '[') AND z.z = r.後);
-- 値の類(字、正規、数、式)。真偽と null と undefined は値にしない。字と正規表現は、\ の逃がしを外し、正規表現は錨も外す
CREATE TABLE 値葉 AS SELECT S, o, 引, 鍵, row_number() OVER (PARTITION BY S, o ORDER BY 引, 路) - 1 AS i, 類, CASE 類 WHEN '数' THEN 数(replace(字, '_', ''))
      WHEN '式' THEN 字 ELSE ifnull((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(中, '\\(.)'))), '') END AS v, CASE WHEN 類 = '正規' THEN 字 END AS 素
  FROM (SELECT *, CASE 類 WHEN '正規' THEN (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(全部の語('^/(.*)/[a-z]*$', 字) ->> 0, '^\^|\$$'))) ELSE substr(字, 2, length(字) - 2) END AS 中 FROM (
    SELECT *, CASE WHEN 固 THEN '式'
        WHEN 字 REGEXP '^([''"])((?:\\.|(?!\1)[^\\])*)\1$' THEN '字'
        WHEN 字 REGEXP '^`((?:\\.|[^`\\])*)`$' THEN iif(instr(字, '${'), '式', '字')
        WHEN 字 REGEXP '^\/((?:\\.|\[(?:\\.|[^\]\\])*\]|[^\/\\])+)\/[a-z]*$' THEN '正規'
        WHEN 字 REGEXP '^-?\d[\d_.]*$' THEN '数' ELSE '式' END AS 類
      FROM 値節 WHERE 固 OR 字 NOT IN ('', 'true', 'false', 'null', 'undefined')));
CREATE TABLE 文 AS SELECT テ.f, テ.件, 道, s.n, s.行, d.本 AS 字, ifnull(相手.相手, '') AS 相手,
    substr(テ.注, 1, s.c) REGEXP '\bawait\s*$' AS 待つ,
    EXISTS (SELECT 1 FROM 祖 JOIN 条件括弧 g ON g.f = 祖.f AND g.o = 祖.o WHERE 祖.f = 的.f AND 祖.x = 的.i) AS 条件の中,
    -- 文の前の字。直前の ; か { か } から、expect の前まで
    substr(テ.裸, length(rtrim(substr(テ.注, 1, s.c), replace(replace(replace(substr(テ.注, 1, s.c), ';', ''), '{', ''), '}', ''))) + 1,
        s.c - length(rtrim(substr(テ.注, 1, s.c), replace(replace(replace(substr(テ.注, 1, s.c), ';', ''), '{', ''), '}', '')))) AS 前,
    位.位置
  FROM テ JOIN 文始 s ON s.f = テ.f JOIN 断 d ON d.S = s.id * 2 LEFT JOIN 相手 ON 相手.S = d.S JOIN 的 ON 的.f = s.f AND 的.n = s.n JOIN 位 ON 位.f = s.f AND 位.n = s.n;
-- 期待結果の番号ごとの範囲。注記の行から、次の注記(期待結果、手順の番号、外した項目)の前まで。「A か B」の行は、役割ごとのテストが同じ注記を持つので、注記のすべての出現を範囲にする
CREATE TABLE 本 AS SELECT f, x.key AS 行, x.value AS 字 FROM テ, json_each(分ける(素, '\n')) x;
CREATE TABLE 注記 AS SELECT f, 行, 刈る(字) AS 字, lead(行) OVER (PARTITION BY f ORDER BY 行) AS 次 FROM 本 WHERE 字 REGEXP '^\s*//\s*(?:期待結果 \d+\.|\d+\.|外した項目)';
CREATE TABLE 期項 AS SELECT テ.f, テ.件, 道, x.key AS k, x.value ->> '$.n' AS 番, x.value ->> '$."文"' AS 文, x.value AS o FROM テ, json_each(r, '$."項"') x;
CREATE TABLE 範 AS SELECT 期項.*, 注記.行 AS 始, coalesce(注記.次, 1e9) AS 終, row_number() OVER (PARTITION BY 期項.f ORDER BY k, 注記.行) AS 域,
    文 REGEXP '(出ない|表示されない|ない|消える)。?$' OR instr(文, 'が出ない') > 0 AS 無, json_array_length(全部の語('「([^「」]+)」', 文)) AS 値数
  FROM 期項 LEFT JOIN 注記 ON 注記.f = 期項.f AND 注記.字 IN (SELECT value FROM json_each(期項.o, '$."形"'));
CREATE TABLE 結 AS SELECT 文.f, 文.n, (SELECT min(域) FROM 範 WHERE 範.f = 文.f AND 文.行 - 1 > 始 AND 文.行 - 1 < 終) AS 域 FROM 文;
CREATE TABLE 文域 AS SELECT 文.*, 範.域, 範.番, 範.文 AS 期, 範.無, 範.値数, 文.道 || ':' || 文.行 || ': ' AS 頭 FROM 文 JOIN 結 USING (f, n) LEFT JOIN 範 ON 範.f = 文.f AND 範.域 = 結.域;
-- 突き合わせる値。マッチャー(.to<名前>()はすべての引数、getByText などと locator と filter は第 1 引数、getByRole は第 2 引数(第 1 引数は役割の語)を読む。オブジェクトは、キー name と hasText の値だけを読み、toEqual と toMatchObject ではすべての値を読む
CREATE TABLE 葉 AS SELECT 断.f, 断.n, 断.作 * 100000 + c.i AS c, c.名 AS 種, x.i, x.類, x.v, x.素 FROM 呼先 c JOIN 断 USING (S) JOIN 値葉 x ON x.S = c.S AND x.o = c.o
  WHERE CASE WHEN c.名 GLOB 'to[A-Z]*' THEN c.点 AND NOT 断.作 WHEN c.名 = 'getByRole' THEN x.引 = 1
      WHEN c.名 IN ('getByText', 'getByLabel', 'getByPlaceholder', 'getByTestId', 'locator', 'filter') THEN x.引 = 0 ELSE 0 END
    AND (c.名 IN ('toEqual', 'toMatchObject') OR NOT EXISTS (SELECT 1 FROM json_each(x.鍵) WHERE value NOT IN ('name', 'hasText')));
-- 欄: vals は突き合わせる値、vars は変数か式、partial は錨(^ と $)の両方を持たない正規表現、icase はフラグ i の正規表現、nums は数
CREATE TABLE 呼値 AS SELECT f, n, c, 種, i, 'vals' AS 欄, v FROM 葉 WHERE 種 <> 'locator' AND 類 IN ('字', '正規')
  UNION ALL SELECT f, n, c, 種, i, 'vars', v FROM 葉 WHERE 類 = '式'
  UNION ALL SELECT f, n, c, 種, i, 'partial', 素 FROM 葉 WHERE 種 <> 'locator' AND 類 = '正規' AND NOT (素 REGEXP '^/\^' AND 素 REGEXP '(?<!\\)\$/[a-z]*$')
  UNION ALL SELECT f, n, c, 種, i, 'icase', 素 FROM 葉 WHERE 類 = '正規' AND 素 REGEXP '/[a-z]*i[a-z]*$'
  UNION ALL SELECT f, n, c, 種, i, 'nums', v FROM 葉 WHERE 種 <> 'locator' AND 類 = '数'
  -- locator は、'text=…' と ':has-text("…")' の字だけを突き合わせる値にし、外側の引用符を外す
  UNION ALL SELECT f, n, c, 種, i, 'vals', iif(t REGEXP '^([''"]).*\1$', substr(t, 2, length(t) - 2), t) FROM (SELECT *, CASE WHEN v GLOB 'text=*' THEN substr(v, 6) ELSE (SELECT substr(value, 2, length(value) - 2) FROM json_each(全部の語(':has-text\((''.*?''(?=\))|".*?"(?=\)))', v)) WHERE key = 0) END AS t FROM 葉 WHERE 種 = 'locator' AND 類 IN ('字', '正規')) WHERE t IS NOT NULL;
CREATE TABLE 値の決まり(k INTEGER, 式 TEXT, 文 TEXT);
INSERT INTO 値の決まり VALUES
  (3, '\.\s*(?:catch|then|finally)\s*\(', '.catch( などを続けて、expect の失敗を捨てている'),
  (4, '\bexact\s*:\s*false\b', 'exact: false で部分の一致にしている'),
  (6, '\.\s*toContainText\s*\(\s*\[?\s*[''"`]', '突き合わせの値が文字列の toContainText で、部分の一致にしている(文字列の値は toHaveText で全体を確かめる)');
INSERT INTO 違 SELECT 11, f, 5, n, 1, 0, 頭 || 'await のない expect の文' FROM 文域 WHERE NOT 待つ;
INSERT INTO 違 SELECT 11, f, 5, n, 2, 0, 頭 || 'try か catch か条件の中の expect の文' FROM 文域 WHERE 条件の中 OR 前 REGEXP '^\s*(?:else\b|if\s*\()|&&|\|\||\?';
INSERT INTO 違 SELECT 11, f, 5, n, k, 0, 頭 || d.文 FROM 文域 JOIN 値の決まり d ON 字 REGEXP 式;
INSERT INTO 違 SELECT 11, f, 5, n, 5, x.key, 頭 || x.value || ' で一致を弱めている(突き合わせる値は、期待結果の値と一字一句同じ字で確かめる)' FROM 文域, json_each(全部の語('\b(ignoreCase|useInnerText)\b', 字)) x;
INSERT INTO 違 SELECT 11, f, 5, n, 7, 0, 頭 || 'expect の最初の引数がリテラルだけで、画面を確かめていない' FROM 文域 WHERE 相手 REGEXP '^(?:true|false|null|undefined|-?\d[\d_.]*|([''"`])[^''"`]*\1)$';
INSERT INTO 違 SELECT 11, f, 5, n, 8, 0, 頭 || '期待結果 ' || 番 || ' の expect の文が、テストの本体の最上段(入れ子の関数とブロックの外)にない(' || 位置 || ')' FROM 文域 WHERE 域 IS NOT NULL AND 位置 <> '';
INSERT INTO 違 SELECT 11, f, 5, n, 9, c * 1000000 + 段 * 100000 + i, 頭 || '確かめる文の ' || 種 || CASE 段 WHEN 1 THEN ' の突き合わせる値「' || v || '」が変数か式で、' || 文域.件 || ' の期待結果と照らせない'
    WHEN 2 THEN ' の正規表現「' || v || '」が錨(^ と $)を持たず、部分の一致にしている' ELSE ' の正規表現「' || v || '」がフラグ i を持ち、大文字と小文字を区別しない一致で弱めている' END
  FROM 呼値 JOIN 文域 USING (f, n), (SELECT 1 AS 段, 'vars' AS 欄 UNION ALL SELECT 2, 'partial' UNION ALL SELECT 3, 'icase') g USING (欄);
-- 突き合わせる値に許す値。準備と前提条件の「」の値と欄の全体、準備の「<名前>: <値>」の値、その番号の期待結果の「」の値と文。toHaveURL は、始まりの画面の URL と、その番号の期待結果の文の中の URL
CREATE TABLE 欄値 AS SELECT DISTINCT f, x.value AS v FROM テ, json_each(json_array(r ->> '$."準備"', r ->> '$."前提条件"')) b, json_each(json_insert(全部の語('「([^「」]+)」', b.value), '$[#]', b.value)) x WHERE x.value <> ''
  UNION SELECT f, 刈る(substr(x.value, instr(x.value, ': ') + 2)) FROM テ, json_each(分ける(r ->> '$."準備"', '。')) x WHERE instr(x.value, ': ') AND 刈る(substr(x.value, instr(x.value, ': ') + 2)) <> '';
CREATE TABLE 期値 AS SELECT DISTINCT f, 域, x.value AS v FROM 範, json_each(json_insert(全部の語('「([^「」]+)」', 文), '$[#]', 文)) x;
CREATE TABLE 許URL AS SELECT f, NULL AS 域, x.value AS u FROM テ, json_each(r, '$."始"') x UNION SELECT f, 域, x.value FROM 範, json_each(全部の語('(?:https?://[^\s「」、。()()]+|/[\w\-./?=&%:#]+)', 文)) x;
CREATE TABLE 突 AS SELECT f, n, c, 種, i AS v順, v FROM 呼値 WHERE 欄 = 'vals';
INSERT OR IGNORE INTO URL SELECT u FROM 許URL UNION SELECT v FROM 突 WHERE 種 = 'toHaveURL';
INSERT INTO 正 SELECT * FROM URLの形 WHERE u NOT IN (SELECT u FROM 正);
-- 遅れて終わる処理の「終わったことが分かる値」。待つ処理にだけ使う値なので、突き合わせる値に書いた違反の行に、そのことを添える
CREATE TABLE 待値 AS SELECT DISTINCT f, x.value AS v FROM テ, a, json_each(a.j, '$."種類"') k, json_each(全部の語('「([^「」]+)」', coalesce(全部の語('終わったことが分かる値: ([^。]*)', ifnull(k.value ->> '$.asyncWork', '')) ->> 0, ''))) x
  WHERE k.type = 'object' AND ifnull(k.value ->> '$.name', '') <> '' AND EXISTS (SELECT 1 FROM json_each(r) y WHERE y.type = 'text' AND y.key IN (SELECT value FROM json_each('["ID","対象","テスト観点","確かめること","テスト技法","前提条件","つながる前の行","準備","手順","期待結果"]')) AND instr(y.value, k.value ->> '$.name'));
INSERT INTO 違 SELECT 11, f, 5, n, 9, c * 1000000 + 400000 + v順, 頭 || '確かめる文の ' || 種 || ' の値「' || v || '」が、' || 件 || ' の' || CASE WHEN 種 = 'toHaveURL' THEN '始まりの画面とその番号の期待結果の文の URL' ELSE 'その番号の期待結果、準備、前提条件の「」の値か欄の値' END || 'と一字一句同じでない'
    || CASE WHEN EXISTS (SELECT 1 FROM 待値 w WHERE w.f = x.f AND w.v = x.v) THEN '(準備情報の データ.kinds の asyncWork の終わったことが分かる値は、期待結果を確かめる前の待つ処理(ロケーターの waitFor か、待つための部品の関数)にだけ使い、expect の突き合わせる値にしない)' ELSE '' END
  FROM 突 x JOIN 文域 USING (f, n) WHERE NOT CASE WHEN 種 = 'toHaveURL'
    THEN EXISTS (SELECT 1 FROM 許URL p JOIN 正 b ON b.u = p.u JOIN 正 g ON g.u = v WHERE p.f = x.f AND (p.域 IS NULL OR p.域 = 文域.域) AND (g.源 = '' OR g.源 = b.源) AND g.正 REGEXP b.型)
    ELSE EXISTS (SELECT 1 FROM 欄値 p WHERE p.f = x.f AND p.v = x.v) OR EXISTS (SELECT 1 FROM 期値 p WHERE p.f = x.f AND p.域 = 文域.域 AND p.v = x.v)
      OR (域 IS NOT NULL AND 値数 = 0 AND 種 NOT GLOB 'to*' AND length(v) >= 2 AND instr(期, v)) END;
INSERT INTO 違 SELECT 11, f, 5, n, 9, c * 1000000 + 500000 + i, 頭 || 'toHaveCount(' || 字(v) || ') の数が、' || 件 || ' のその番号の期待結果の文にない' FROM 呼値 JOIN 文域 USING (f, n)
  WHERE 欄 = 'nums' AND 種 = 'toHaveCount' AND NOT (域 IS NOT NULL AND (期 REGEXP '(?<!\d)' || 字(v) || '(?!\d)' OR (v = 0 AND 無)));
-- 打ち消す形で、期待結果の値を打ち消していないか。番号の範囲にない文では、すべての番号の値を、打ち消してはいけない値にする
INSERT INTO 違 SELECT 11, f, 5, n, 10, 0, 頭 || '打ち消す形(.not.、toBeHidden、toHaveCount(0) など)で、' || 件 || ' の期待結果の値を打ち消している' FROM 文域 t
  WHERE 字 REGEXP '\.\s*not\s*\.|\[\s*([''"`])not\1\s*\]|\.\s*toBeHidden\s*\(|\.\s*toHaveCount\s*\(\s*0\s*\)|\.\s*toBe\s*\(\s*false\s*\)|\bvisible\s*:\s*false\b' AND NOT ifnull(無, 0)
    AND EXISTS (SELECT 1 FROM 突 x JOIN 期値 p ON p.f = x.f AND p.v = x.v WHERE x.f = t.f AND x.n = t.n AND (t.域 IS NULL OR p.域 = t.域));
-- 期待結果の番号ごと
CREATE TABLE 域値 AS SELECT DISTINCT x.f, 域, x.n, v FROM 突 x JOIN 結 USING (f, n) WHERE 域 IS NOT NULL;
INSERT INTO 違 SELECT 11, f, 6, 域, 0, 0, 道 || ': 注記「// 期待結果 ' || 番 || '. ' || 文 || '」がない' FROM 範 WHERE 始 IS NULL;
CREATE TABLE 文なし AS SELECT f, 域 FROM 範 WHERE 始 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 文 WHERE 文.f = 範.f AND 文.行 - 1 > 始 AND 文.行 - 1 < 終);
INSERT INTO 違 SELECT 11, f, 6, 域, 0, 0, 道 || ':' || (始 + 1) || ': 期待結果 ' || 番 || ' の注記のあとに、expect の文がない' FROM 範 JOIN 文なし USING (f, 域);
INSERT INTO 違 SELECT 11, f, 6, 域, 1, x.key, 道 || ':' || (始 + 1) || ': 期待結果 ' || 番 || ' の「' || x.value || '」を、注記のあとの expect の文の突き合わせる値に持たない' FROM 範 r, json_each(o, '$."残る値"') x
  WHERE 始 IS NOT NULL AND (f, 域) NOT IN (SELECT f, 域 FROM 文なし) AND NOT EXISTS (SELECT 1 FROM 域値 g WHERE g.f = r.f AND g.域 = r.域 AND g.v = x.value);
-- 期待結果の文を「」の外の読点で分けた節
CREATE TABLE 節 AS SELECT f, 域, x.key AS k, 全部の語('「([^「」]+)」', x.value) AS q FROM 範, json_each(分ける(文, '(?<!「[^「」]*)、|、(?![^「」]*」)')) x WHERE 始 IS NOT NULL AND (f, 域) NOT IN (SELECT f, 域 FROM 文なし);
INSERT INTO 違 SELECT 11, f, 6, 域, 2, 節.k, 道 || ':' || (始 + 1) || ': 期待結果 ' || 番 || ' の「' || (SELECT group_concat(value, '」「' ORDER BY key) FROM json_each(q)) || '」を、1 つの expect の文で確かめていない(ラベルと値を別々の確かめに分けず、その項目の部品への 1 つの確かめで見る)' FROM 節 JOIN 範 USING (f, 域)
  WHERE json_array_length(q) >= 2 AND NOT EXISTS (SELECT 1 FROM json_each(q) y WHERE NOT EXISTS (SELECT 1 FROM 域値 g WHERE g.f = 節.f AND g.域 = 節.域 AND g.v = y.value))
    AND NOT EXISTS (SELECT 1 FROM 結 s WHERE s.f = 節.f AND s.域 = 節.域 AND NOT EXISTS (SELECT 1 FROM json_each(q) y WHERE NOT EXISTS (SELECT 1 FROM 域値 g WHERE g.f = s.f AND g.n = s.n AND g.v = y.value)));
-- ── session と credentials.user の利用者 ──
CREATE TABLE 試片 AS SELECT f, x.key / 5 AS n, x.key % 5 AS c, x.value AS v FROM テ, json_each(分ける(注, '(\btest\s*\(\s*([''"`])((?:(?!\2).)*)\2\s*,\s*\{([^}]*)\})')) x;
CREATE TABLE 試 AS SELECT f, n, 1 + sum(sum(CASE WHEN c < 2 THEN length(v) - length(replace(v, char(10), '')) ELSE 0 END)) OVER (PARTITION BY f ORDER BY n) - sum(CASE WHEN c = 1 THEN length(v) - length(replace(v, char(10), '')) ELSE 0 END) AS 行,
    max(CASE WHEN c = 3 THEN v END) AS 題, 刈る(全部の語('\bsession\s*:\s*([^,}]+)', ifnull(max(CASE WHEN c = 4 THEN v END), '')) ->> 0) AS 元 FROM 試片 GROUP BY f, n HAVING count(*) = 5;
CREATE TABLE 組 AS SELECT 試.*, CASE WHEN 元 REGEXP '^userFor\s*\(\s*([''"`])([^''"`]+)\1\s*\)$' THEN 分ける(元, '[''"`]') ->> 1 END AS 名 FROM 試 WHERE 元 IS NOT NULL;
INSERT INTO 違 SELECT 12, f, 1, n, 0, 0, 道 || ':' || 行 || ': テスト「' || 題 || '」の session ' || CASE WHEN 組.名 IS NULL THEN 'が「' || 元 || '」で、userFor(''<呼び名>'') の形でない(利用者は lib/users.mjs の userFor で呼び名から引く)'
    ELSE 'の呼び名「' || 組.名 || '」が、' || 件 || ' の前提条件の「だれ:」の呼び名(' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$."許す呼び名"')), 'なし') || ')にない' END
  FROM 組 JOIN テ USING (f) WHERE 組.名 IS NULL OR 組.名 NOT IN (SELECT value FROM json_each(r, '$."許す呼び名"'));
CREATE TABLE 資片 AS SELECT f, 道, x.key AS n, x.value AS v, 1 + sum(length(x.value) - length(replace(x.value, char(10), ''))) OVER (PARTITION BY f ORDER BY x.key) AS 後の行 FROM テ, json_each(分ける(注, '(\bcredentials\s*\.\s*user\s*\((?!\s*userFor\s*\(\s*([''"`])[^''"`]+\2\s*\)\s*\))[^\n]*)')) x;
INSERT INTO 違 SELECT 12, f, 2, n, 0, 0, 道 || ':' || (後の行 - (length(v) - length(replace(v, char(10), '')))) || ': credentials.user( の引数が「' || 刈る(分ける(v, '^credentials\s*\.\s*user\s*\(|\)[^)]*$') ->> 1) || '」で、userFor(''<呼び名>'') の形でない' FROM 資片 WHERE n % 3 = 1;
CREATE TABLE 役 AS SELECT f, 道, x.key AS k, x.value ->> '$[0]' AS 呼, y.key AS i, y.value ->> '$[0]' AS 役, json_array_length(x.value, '$[1]') AS 数 FROM テ, json_each(r, '$."役"') x, json_each(x.value, '$[1]') y;
INSERT INTO 違 SELECT 12, f, 3, k, i, 0, 道 || ': 呼び名「' || 呼 || '」' || CASE WHEN 数 = 1 THEN 'は、利用者の呼び名.json で役割「' || 役 || '」に引くので、session を userFor(''' || 役 || ''') にする'
    ELSE 'の役割「' || 役 || '」のテストがない(「A か B」の行は、役割を 1 つに選ばず、役割ごとに、題名の末尾が「(<役割>)」で session が userFor(''' || 役 || ''') のテストを書く)' END
  FROM 役 r WHERE CASE WHEN 数 = 1 THEN 役 <> 呼 AND EXISTS (SELECT 1 FROM 組 WHERE 組.f = r.f AND 組.名 = 呼) ELSE NOT EXISTS (SELECT 1 FROM 組 WHERE 組.f = r.f AND 組.名 = 役 AND substr(題, -length(役) - 2) = '(' || 役 || ')') END;
-- ── まとめ ──
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '静的な確かめ', '呼び出しの誤り: ' || 誤 || char(10) || '理由: 静的な確かめのスクリプトの呼び出しが誤っているか、読むファイルがない(呼び出しの誤り: ' || 誤 || ')。' || char(10)
    || 'ユーザーが次にすること: `' || ifnull(j ->> '$."今"', '<e2e のフォルダ>') || '/cases/' || ifnull(s, '<工程>') || '/` と `e2e.config.ts` と `info/準備情報.json` と、場所のファイル `cases/' || ifnull(s, '<工程>') || '/テストケースの場所.json` と、その欄が指す元のテストケースの JSON があるかと、`secrets/` のファイルを読めるかを確かめてから、もう一度実行する。', NULL, 2
  FROM a WHERE 誤 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_insert(json((SELECT json_group_array(文 ORDER BY 節, f, 段, n, k, i) FROM 違)), '$[#]', CASE WHEN EXISTS (SELECT 1 FROM 違) THEN '問題あり: 静的な確かめ ' || (SELECT count(*) FROM 違) || ' 件' ELSE '問題なし: 静的な確かめ' END)
  UNION ALL SELECT '終了', CAST(EXISTS (SELECT 1 FROM 違) AS TEXT);
-- ■ 項の形.sql
-- 期待結果の項ごとの、形(注記に書いてよい字)と残る値を出す(step 2-10 と 3-14 の材料)
-- 入力: 項の元(中身 = { 項: 行ごとの [{ n, 文, 伏せた文 }], 合言葉: パスワードの配列 })。e2e-facts.mjs の caseFacts が、決まり/まとめ.sql/行の材料.sql のあとに judgeSync で流す。伏せた文 は、JavaScript がパスワードの字を伏せた文
-- 形 は、文、伏せた文、その 2 つの字の形を伏せた字。残る値 は、文の「」の字のうち、パスワードでなく、字の形を伏せても残る字
-- 終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '項の元';
CREATE TABLE 行 AS SELECT x.key AS k, x.value AS 項ら FROM a, json_each(j, '$."項"') x;
CREATE TABLE 項 AS SELECT 行.k, i.key AS i, i.value ->> '$.n' AS n, i.value ->> '$."文"' AS 文, i.value ->> '$."伏せた文"' AS 伏 FROM 行, json_each(行.項ら) i;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '項', (SELECT json_group_array(json((SELECT json_group_array(json_object(
      '形', json((SELECT json_group_array('// 期待結果 ' || n || '. ' || v ORDER BY o) FROM (SELECT v, min(o) AS o FROM (SELECT 0 AS o, 項.文 AS v UNION ALL SELECT 1, 項.伏 UNION ALL SELECT 2, 伏せる(項.文) UNION ALL SELECT 3, 伏せる(項.伏)) GROUP BY v))),
      '残る値', json((SELECT json_group_array(q.value ORDER BY q.key) FROM json_each(全部の語('「([^「」]+)」', 文)) q
        WHERE q.value NOT IN (SELECT value FROM a, json_each(j, '$."合言葉"')) AND q.value IN (SELECT value FROM json_each(全部の語('「([^「」]+)」', 伏せる(文))))))) ORDER BY i)
    FROM 項 WHERE 項.k = 行.k)) ORDER BY 行.k) FROM 行);
