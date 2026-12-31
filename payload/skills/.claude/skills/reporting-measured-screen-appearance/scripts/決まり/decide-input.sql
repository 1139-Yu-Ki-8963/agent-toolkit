-- 目的: 依頼の文面から、画面のパス(/ で始まるパスか、URL のパス。実在するフォルダのパスは除く)の一覧と、アプリのリポジトリ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業のフォルダの git の根、それもなければ作業のフォルダ)と、結果のフォルダ(調べるスキルの結果のフォルダ design-inventory-results/ の下の、日時のフォルダ)と、開始日時を決める
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/decide-input.sql 作業:="<作業のフォルダ>" 依頼:="<依頼の文面>" [日時:=YYYY-MM-DDTHH:MM(テストのときだけ)]
-- 出すもの: 標準出力に {"アプリのリポジトリ", "画面のパス", "結果のフォルダ", "開始日時"} の 1 行の JSON
-- 終了コード: 0 は決めた(画面のパスが 0 件のときも 0)。1 はアプリのリポジトリがフォルダでない。2 は呼び出しの誤り
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT 解く((SELECT 値 FROM 値 WHERE 名前 = '作業')) w, ifnull((SELECT 値 FROM 値 WHERE 名前 = '依頼'), '') q,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '日時'), strftime('%Y-%m-%dT%H:%M', 'now', 'localtime')) t,
  ((SELECT count(*) FROM 値 WHERE 名前 IN ('作業', '依頼')) = 2 AND NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')) ok;
-- URL は、パスの部分だけを画面のパスにする(文の区切りの記号を終わりから除き、「?」と「#」より前を取る)
CREATE VIEW url AS SELECT j.key i, j.value v FROM 引数, json_each(全部の語('https?://[^\s/"''`「」()()、。]+(/[^\s"''`「」()()、。,]*)?', 引数.q)) j WHERE substr(j.value, 1, 1) = '/';
-- URL の中のパスをもう一度拾わないように、URL を先に当てる。語の途中の /(a/b、~/x、./x)は、画面のパスの始まりでないので除く
CREATE VIEW 語 AS SELECT j.key i, rtrim(j.value, '.:;、。,)」』') p FROM 引数, json_each(全部の語('https?://[^\s"''`「」()()、。]+|(?<![\w.:~-])/[^\s"''`「」()()、。,]+', 引数.q)) j WHERE substr(j.value, 1, 1) = '/';
CREATE VIEW 画面 AS SELECT p, min(順) 順 FROM (
  SELECT rtrim(CASE WHEN instr(replace(v, '#', '?'), '?') > 0 THEN substr(v, 1, instr(replace(v, '#', '?'), '?') - 1) ELSE v END, '.:;、。,)」』') p, i 順 FROM url
  UNION ALL SELECT CASE WHEN instr(replace(p, '#', '?'), '?') > 0 THEN substr(p, 1, instr(replace(p, '#', '?'), '?') - 1) ELSE p END, 1000000000 + i FROM 語 WHERE NOT フォルダか(p)) GROUP BY p;
-- git の根: 作業のフォルダの実体から上へたどり、HEAD を持つ .git のフォルダか、worktree の .git のファイルがある最初のフォルダ(.git の中にいるときは、なし)
CREATE VIEW 根 AS WITH RECURSIVE 上(n, d) AS (SELECT 0, 実体(w) FROM 引数 WHERE 実体(w) IS NOT NULL AND instr(実体(w) || '/', '/.git/') = 0 UNION ALL SELECT n + 1, 親(d) FROM 上 WHERE 親(d) <> d)
  SELECT d FROM 上 WHERE ファイルか(d || '/.git') OR 在るか(d || '/.git/HEAD') ORDER BY n LIMIT 1;
CREATE VIEW 決定 AS SELECT 解く(coalesce((SELECT p FROM 語 WHERE フォルダか(p) ORDER BY i LIMIT 1), (SELECT d FROM 根), w)) a, t FROM 引数 WHERE ok;
-- 調べられない長さの語(道の全体が 1024 バイト以上か、あるフォルダの下の名前が UTF-16 で 256 単位以上)は、終了コード 1 で止める(置き換える前の stat の例外と同じ)
CREATE VIEW 長すぎる語 AS WITH RECURSIVE 部(p, 前, 残り) AS (SELECT p, '', substr(p, 2) || '/' FROM 語
  UNION ALL SELECT p, 前 || '/' || substr(残り, 1, instr(残り, '/') - 1), substr(残り, instr(残り, '/') + 1) FROM 部 WHERE 残り <> '')
  SELECT p FROM 語 WHERE length(CAST(p AS BLOB)) >= 1024
  UNION ALL SELECT p FROM 部 WHERE 残り <> '' AND length(substr(残り, 1, instr(残り, '/') - 1)) + json_array_length(全部の語('[\uD800-\uDBFF]', substr(残り, 1, instr(残り, '/') - 1))) > 255 AND フォルダか(CASE 前 WHEN '' THEN '/' ELSE 前 END);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/decide-input.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/decide-input.sql" 作業:="<作業のフォルダ>" 依頼:="<依頼の文面>" の形で、もう一度実行する。', 2 FROM 引数 WHERE NOT ok
  UNION ALL SELECT p, '依頼の文に、フォルダかどうかを調べられない長さの / で始まる語がある。', '依頼の文の長すぎる語を直して、もう一度依頼する。', 1 FROM 長すぎる語, 引数 WHERE ok
  UNION ALL SELECT a, 'アプリのリポジトリを決められない。', 'アプリのリポジトリの絶対パスを依頼の文に書いて、もう一度依頼する。', 1 FROM 決定 WHERE NOT フォルダか(a);
-- 同じ名前の日時のフォルダが既にあるときは、1 分ずつ進めて、ないものにする
CREATE VIEW 分 AS WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n, 決定 WHERE 在るか(a || '/design-inventory-results/' || strftime('%Y-%m-%d-%H%M', t, i || ' minutes'))) SELECT max(i) i FROM n;
CREATE VIEW 出力 AS SELECT CASE WHEN substr((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 1, 1) = '/' THEN a ELSE replace(a, char(92), '/') END a,
  strftime('%Y-%m-%d-%H%M', t, i || ' minutes') 名, strftime('%Y-%m-%dT%H:%M:00', t, i || ' minutes') 時 FROM 決定, 分;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('アプリのリポジトリ', a, '画面のパス', json((SELECT json_group_array(p) FROM (SELECT p FROM 画面 ORDER BY 順))), '結果のフォルダ', a || '/design-inventory-results/' || 名, '開始日時', 時) || '') FROM 出力;
