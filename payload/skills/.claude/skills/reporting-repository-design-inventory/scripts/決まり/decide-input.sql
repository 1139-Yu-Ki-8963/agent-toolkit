-- 目的: step 2-1 で、プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダから上へたどって、最初に .git があるフォルダ。それもないときは作業フォルダ)と、結果のフォルダ(<プロジェクトのフォルダ>/design-inventory-results/<YYYY-MM-DD-HHMM>/)と、開始日時を決める
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/decide-input.sql 作業:="<作業フォルダ>" 依頼:="<依頼の文面>" [日時:=YYYY-MM-DDTHH:MM(テストのときだけ)]
-- 出すもの: 標準出力に {"プロジェクトのフォルダ", "結果のフォルダ", "開始日時"} の 1 行の JSON
-- 終了コード: 0 は決めた。1 はプロジェクトのフォルダがフォルダでない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT 解く((SELECT 値 FROM 値 WHERE 名前 = '作業')) w, ifnull((SELECT 値 FROM 値 WHERE 名前 = '依頼'), '') q,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '日時'), strftime('%Y-%m-%dT%H:%M', 'now', 'localtime')) t,
  ((SELECT count(*) FROM 値 WHERE 名前 IN ('作業', '依頼')) = 2 AND NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')) ok;
-- 依頼の文の / の語のうち、実在するフォルダの最初のもの。文の終わりの . : ; がパスに付くと合わなくなるので、末尾から除く
CREATE VIEW 文面のフォルダ AS SELECT rtrim(j.value, '.:;') p FROM 引数, json_each(全部の語('/[^\s"''`「」()()、。,]+', 引数.q)) j
  WHERE フォルダか(rtrim(j.value, '.:;')) ORDER BY j.key LIMIT 1;
-- 作業フォルダから上へたどる。.git はフォルダか、worktree のファイル
CREATE VIEW 根 AS WITH RECURSIVE 上(n, d) AS (SELECT 0, w FROM 引数 UNION ALL SELECT n + 1, 親(d) FROM 上 WHERE 親(d) <> d)
  SELECT d FROM 上 WHERE 在るか(d || '/.git') ORDER BY n LIMIT 1;
CREATE VIEW 決定 AS SELECT 解く(coalesce((SELECT p FROM 文面のフォルダ), (SELECT d FROM 根), w)) a, strftime('%Y-%m-%d-%H%M', t) 名, strftime('%Y-%m-%dT%H:%M', t) 時 FROM 引数 WHERE ok;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/decide-input.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/decide-input.sql" 作業:="<作業フォルダ>" 依頼:="<依頼の文面>" の形で、もう一度実行する。', 2 FROM 引数 WHERE NOT ok
  UNION ALL SELECT a, 'プロジェクトのフォルダを決められない。', '画面のファイルがあるプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。', 1 FROM 決定 WHERE NOT フォルダか(a);
-- パスの区切りは / にそろえる(Windows のときだけ置き換える)
CREATE VIEW 出力 AS SELECT CASE WHEN substr((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 1, 1) = '/' THEN a ELSE replace(a, char(92), '/') END a, 名, 時 FROM 決定;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('プロジェクトのフォルダ', a, '結果のフォルダ', a || '/design-inventory-results/' || 名, '開始日時', 時) || '') FROM 出力;
