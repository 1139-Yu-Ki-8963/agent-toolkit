-- step 2-1: プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダから上へたどって .git のあるフォルダ。それもなければ作業フォルダ)と、結果のフォルダと、作った日時を決めて、JSON の 1 行で出す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/decide-input.sql 作業:=<作業のフォルダ> 依頼:=<依頼の文面> [日時:=<YYYY-MM-DDTHH:MM。テストのときだけ>]
-- 終了コード: 0 は決めた。1 はプロジェクトのフォルダがフォルダでない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = '作業') AS work,
  (SELECT 値 FROM 値 WHERE 名前 = '依頼') AS req,
  ifnull(nullif((SELECT 値 FROM 値 WHERE 名前 = '日時'), ''), '') AS given;
-- 依頼の文のパスは、空白か、日本語の括弧か、句読点で終わる。文の終わりの記号は、パスの一部として読まない
CREATE VIEW 依頼の道(n, p) AS SELECT key, rtrim(value, '.:;') FROM a, json_each(全部の語('/[^\s"''`「」()、。,]+', ifnull(req, '')));
-- git の作業の木は、リンクをたどった実体の道で、.git/HEAD か .git のファイルを持つ。.git の中にいるときは、作業の木にしない
CREATE VIEW 上(d, 段) AS WITH RECURSIVE t(d, 段) AS (
  SELECT 実体(解く(work)), 0 FROM a WHERE work IS NOT NULL AND フォルダか(解く(work)) AND NOT regexp('/\.git(/|$)', 実体(解く(work)))
  UNION ALL SELECT 親(d), 段 + 1 FROM t WHERE 親(d) <> d)
  SELECT d, 段 FROM t;
CREATE VIEW 決めた(abs) AS SELECT 解く(coalesce(
  (SELECT p FROM 依頼の道 WHERE p <> '' AND フォルダか(p) ORDER BY n LIMIT 1),
  (SELECT d FROM 上 WHERE 在るか(つなぐ(d, '.git/HEAD')) OR ファイルか(つなぐ(d, '.git')) ORDER BY 段 LIMIT 1),
  (SELECT work FROM a))) FROM a;
CREATE VIEW 出力(p, at) AS SELECT replace(abs, '\', '/'), datetime(coalesce(nullif(given, ''), datetime('now', 'localtime'))) FROM 決めた, a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/decide-input.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/decide-input.sql" 作業:="<作業フォルダ>" 依頼:="<依頼の文面>" の形で、もう一度実行する。', 2 FROM a
    WHERE work IS NULL OR req IS NULL OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('作業', '依頼', '日時', 'スキルのフォルダ'))
  UNION ALL SELECT '引数', 'プロジェクトのフォルダを決められない。', '決定の記録を持つプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。', 1 FROM 決めた, a
    WHERE work IS NOT NULL AND req IS NOT NULL AND NOT フォルダか(abs);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object(
  'プロジェクトのフォルダ', p,
  '結果のフォルダ', p || '/design-system-results/' || strftime('%Y-%m-%d-%H%M', at),
  '作った日時', strftime('%Y-%m-%d %H:%M', at)) || '') FROM 出力;
