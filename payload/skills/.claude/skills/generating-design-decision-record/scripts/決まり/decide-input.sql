-- 依頼の引数から、ルールの場所の一覧、プロジェクトのフォルダ、開始日時、結果のフォルダを決めて、JSON の 1 行で出す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/decide-input.sql cwd:=<作業のフォルダ> ホーム:=<ホームのフォルダ> ルール1:=<場所> [ルール2:=<場所> …] [project:=<フォルダ>] [result:=<フォルダ>]
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'cwd'), '') AS cwd,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ホーム'), '') AS home,
  (SELECT 値 FROM 値 WHERE 名前 = 'project') AS project,
  (SELECT 値 FROM 値 WHERE 名前 = 'result') AS result;
CREATE VIEW ルール AS SELECT CAST(substr(名前, 4) AS INTEGER) AS n, 値 AS p FROM 値 WHERE regexp('^ルール[1-9][0-9]*$', 名前);
-- 「~」と「~/」で始まるパスは、ホームのフォルダに直す
CREATE VIEW 引数の道(名, n, p) AS SELECT 'rule', n, p FROM ルール WHERE NOT regexp('^[hH][tT][tT][pP][sS]?://', p)
  UNION ALL SELECT 'project', 0, project FROM v WHERE project <> '' UNION ALL SELECT 'result', 0, result FROM v WHERE result <> '';
CREATE VIEW 絶対(名, n, p) AS SELECT 名, n, つなぐ(cwd, CASE WHEN p = '~' THEN home WHEN substr(p, 1, 2) IN ('~/', '~\') THEN home || '/' || substr(p, 3) ELSE p END) FROM 引数の道, v;
-- 作業のフォルダから上へたどって、.git のあるフォルダ。なければ作業のフォルダ
CREATE VIEW 上(d, 段) AS WITH RECURSIVE t(d, 段) AS (
  SELECT 解く(cwd), 0 FROM v WHERE cwd <> ''
  UNION ALL SELECT 親(d), 段 + 1 FROM t WHERE NOT 在るか(つなぐ(d, '.git')) AND 親(d) <> d)
  SELECT d, 段 FROM t;
CREATE VIEW 決めた AS SELECT
  ifnull((SELECT p FROM 絶対 WHERE 名 = 'project'),
    ifnull((SELECT d FROM 上 WHERE 在るか(つなぐ(d, '.git')) ORDER BY 段 LIMIT 1), (SELECT d FROM 上 WHERE 段 = 0))) AS project,
  strftime('%Y-%m-%d-%H%M', 'now', 'localtime') AS started;
CREATE VIEW 結果 AS SELECT project, started,
  regexp_replace_slash AS result FROM (SELECT project, started,
    CASE WHEN r IS NULL THEN project || '/design-decision-results/' || started || '/' WHEN substr(r, -1) = '/' THEN r ELSE r || '/' END AS regexp_replace_slash
    FROM (SELECT project, started, (SELECT p FROM 絶対 WHERE 名 = 'result') AS r FROM 決めた));
CREATE VIEW 使い方(s) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/decide-input.sql" cwd:="<作業のフォルダ>" ホーム:="$HOME" ルール1:="<ルールの場所>" [ルール2:="<ルールの場所>" …] の形で、もう一度実行する。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 知らない引数 ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END || '。', (SELECT s FROM 使い方), 2 FROM 値
    WHERE 名前 NOT IN ('cwd', 'ホーム', 'project', 'result', 'スキルのフォルダ') AND NOT regexp('^ルール[1-9][0-9]*$', 名前)
  UNION ALL SELECT '引数', '呼び出しの誤り: ' || 名前 || ' の値がない。', 名前 || ' のあとに値を渡して、もう一度実行する。', 2 FROM 値 WHERE 値 = '' AND 名前 <> 'スキルのフォルダ'
  UNION ALL SELECT '引数', '呼び出しの誤り: cwd と ホーム と、1 つ以上のルールの場所が要る。', (SELECT s FROM 使い方), 2 FROM v WHERE cwd = '' OR home = '' OR NOT EXISTS(SELECT 1 FROM ルール)
  UNION ALL SELECT result, '結果のフォルダ ' || result || ' が既にある。', '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。', 1 FROM 結果 WHERE フォルダか(result);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object(
  'ルールの場所の一覧', json((SELECT json_group_array(x) FROM (SELECT ifnull((SELECT a.p FROM 絶対 a WHERE a.名 = 'rule' AND a.n = r.n), r.p) AS x FROM ルール r ORDER BY r.n))),
  'プロジェクトのフォルダ', project, '開始日時', started, '結果のフォルダ', result) || '') FROM 結果;
