-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ decide-input.sql
-- 目的: step 2-1 で、プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダから上へたどって、最初に .git があるフォルダ。それもないときは作業フォルダ)と、結果のフォルダ(<プロジェクトのフォルダ>/design-inventory-results/<YYYY-MM-DD-HHMM>/)と、開始日時を決める
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/decide-input.sql 作業:="<作業フォルダ>" 依頼:="<依頼の文面>" [日時:=YYYY-MM-DDTHH:MM(テストのときだけ)]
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
  SELECT '引数', '決まり/まとめ.sql/decide-input.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/decide-input.sql" 作業:="<作業フォルダ>" 依頼:="<依頼の文面>" の形で、もう一度実行する。', 2 FROM 引数 WHERE NOT ok
  UNION ALL SELECT a, 'プロジェクトのフォルダを決められない。', '画面のファイルがあるプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。', 1 FROM 決定 WHERE NOT フォルダか(a);
-- パスの区切りは / にそろえる(Windows のときだけ置き換える)
CREATE VIEW 出力 AS SELECT CASE WHEN substr((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 1, 1) = '/' THEN a ELSE replace(a, char(92), '/') END a, 名, 時 FROM 決定;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('プロジェクトのフォルダ', a, '結果のフォルダ', a || '/design-inventory-results/' || 名, '開始日時', 時) || '') FROM 出力;
-- ■ make-inventory-result-folder.sql
-- 結果のフォルダと、その .gitignore を作る。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/make-inventory-result-folder.sql フォルダ:=<結果のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir;
CREATE VIEW 前の結果 AS SELECT group_concat(value, '、') AS s FROM v, json_each('["画面の見た目の現状調査結果.json","画面の見た目の現状調査結果.html","部品の候補の選択.json","部品の候補の選択.html"]') WHERE 在るか(rtrim(dir, '/') || '/' || value);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '結果のフォルダを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-inventory-result-folder.sql" フォルダ:="<結果のフォルダ>" の形で、もう一度実行する。', 2 FROM v WHERE ifnull(dir, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT dir, '結果のフォルダ ' || dir || ' に、前の実行の結果(' || s || ')がある。', '結果のフォルダの名前は開始した分で決まるので、1 分以上待ってから、もう一度依頼する。', 1 FROM v, 前の結果 WHERE s IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN 在るか(rtrim(dir, '/') || '/.gitignore') THEN '[]' ELSE json_array(json_object('先', rtrim(dir, '/') || '/.gitignore', '中身', '*' || char(10))) END FROM v
  UNION ALL SELECT '書けない', json_object('理由', '結果のフォルダ ' || dir || ' か、.gitignore を作れない({先})。', '次', 'フォルダの権限を確かめてから、もう一度依頼する。') FROM v
  UNION ALL SELECT '表示', json_array('作った: ' || dir) FROM v;
-- ■ 候補になりうる場所.sql
-- step 3-1 で、スクリプトを書ける画面のファイルの中の、部品の候補になりうる場所(ファイル、行、実行者が読む前後 10 行の範囲、そうみた理由)を、3 種類の見つけ方で探す
-- 使い方: collect-inventory.mjs の findPlaces が、確かめる.mjs の judgeSync に、行([ファイル, 行, 文] の配列)、部品の行(部品に集まった「ファイル:行」の配列)、種類の行(種類の属性の保留の場所)を渡して動かす
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('行'), ('部品の行'), ('種類の行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 文 AS SELECT value ->> 0 f, value ->> 1 n, value ->> 2 t FROM ファイル, json_each(中身) WHERE 名前 = '行' AND (value ->> 0) || ':' || (value ->> 1) NOT IN (SELECT value FROM ファイル, json_each(中身) WHERE 名前 = '部品の行');
-- クラスを付ける書き方。${…} を持つ文字列は、実行のときに名前が決まるので当てない
CREATE TABLE 書き方 AS SELECT '(?:\.className\s*\+?=|\bclassName\s*:|\bclass\s*:|setAttribute\(\s*["'']class["'']\s*,)\s*' || value || '([^"''`$\n]+)' || value r FROM json_each('["\"","''","`"]')
  UNION ALL SELECT '\.classList\.(?:add|toggle)\(\s*((?:["''][^"''$\n]+["'']\s*,?\s*)+)\)';
-- クラスを書いた順だけが違う組み合わせを、同じにする
CREATE TABLE 組 AS SELECT DISTINCT f, n, (SELECT group_concat(v, ' ' ORDER BY v) FROM (SELECT DISTINCT value v FROM json_each(分ける(w.value, '[\s"'',`]+')) WHERE value <> '')) c FROM 文, 書き方, json_each(全部の語(r, t)) w WHERE regexp('class', t);
CREATE VIEW 出す物(名前, 中身) AS SELECT '場所', json_group_array(json_object('ファイル', f, '行', n, '読む開始の行', max(1, n - 10), '読む行数', n + 11 - max(1, n - 10), 'そうみた理由', 理由) ORDER BY f, n, 理由) FROM (
  SELECT f, n, 'スクリプトの中で HTML の文字を組み立てている行' 理由 FROM 文 WHERE regexp('\b(?:createElement|createElementNS|insertAdjacentHTML|outerHTML|innerHTML)\b|\.className\s*\+?=|\.classList\.(?:add|toggle)\(|(["''`])[^"''`\n]*<[A-Za-z][\w:\-]*(?:[\s>/])[^\n]*\1', t)
  UNION SELECT f, n, '2 か所以上で同じクラスの組み合わせを持つのに、部品に集まっていない要素(クラス: ' || c || ')' FROM 組 WHERE instr(c, ' ') > 0 AND c IN (SELECT c FROM 組 GROUP BY c HAVING count(*) > 1)
  UNION SELECT f, n, '種類の属性を実行のときに組み立てている要素' FROM (SELECT f, n FROM 文 WHERE regexp('setAttribute\(\s*["'']type["'']\s*,\s*(?!["''`])[^)\s][^)]*\)', t) UNION ALL SELECT value ->> 'ファイル', value ->> '行' FROM ファイル, json_each(中身) WHERE 名前 = '種類の行'));
-- ■ 候補になりうる場所の一覧の形.sql
-- 目的: collect-inventory.mjs が、書いた候補になりうる場所の一覧の形の確かめの結果を見て、止まるかと、止まる文と、終了コードを決める
-- 入力: 中身の 確かめ({code, 名前(一覧のファイルの名前)})。code は、確かめる.mjs の runShape の結果
-- 理由の {0} は、collect-inventory.mjs が lines の先頭 3 件に替える(SQL を通すと変わる字があるため)
-- 終了コード: 2 は、形に合うと確かめられない
CREATE TABLE 要る入力 AS SELECT '確かめ' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '確かめ', (中身 ->> '$."名前"') || ' が形のファイルに合うと確かめられない({0})。',
    CASE WHEN 中身 ->> '$."code"' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE 'スキルを入れ直してから、もう一度実行する。' END, 2
  FROM ファイル WHERE 名前 = '確かめ' AND 中身 ->> '$."code"' <> 0;
-- ■ 画面のファイルの有無.sql
-- 目的: collect-inventory.mjs が、画面のファイルが 0 件のときに止まるかと、止まる文と、終了コードを決める
-- 入力: 中身の 画面({数, プロジェクト(引数のフォルダの字)})
-- 終了コード: 1 は、画面のファイルがない
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '画面', (中身 ->> '$."プロジェクト"') || ' に画面のファイルがない。', '画面のファイルがあるプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。', 1
  FROM ファイル WHERE 名前 = '画面' AND 中身 ->> '$."数"' = 0;
-- ■ 見本の調査結果の形.sql
-- 目的: make-sample.mjs がプロジェクトのフォルダのパスを置き換えたあとの見本の調査結果の JSON が、形のファイルに合うかを決める
-- 入力: 値の 形(形のファイルのパス)、道(確かめる JSON のパス)、名(理由の文に出すファイルの名前)。見本を作る途中の子を確かめるときは、値の 子、終了(終了コード)、誤り出力だけを渡す(理由は、子の標準エラーのまま)
-- 終了コード: 1 は、形に合わないか、形を確かめられない。外れは先頭の 3 件を出す
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '名') WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '子');
CREATE TABLE 見 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), (SELECT 値 FROM 値 WHERE 名前 = '道')) AS r WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '子');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道'), 'パスを置き換えた ' || (SELECT 値 FROM 値 WHERE 名前 = '名') || ' が形のファイルに合うと確かめられない(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines') WHERE key < 3), '') || ')。',
  CASE WHEN r ->> '$.code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE '外れの行が挙げる欄を書くスクリプトを直してから、もう一度実行する。' END, 1 FROM 見 WHERE r ->> '$.code' <> 0
  UNION ALL SELECT '子', e.値, '', 1 FROM 値 c, 値 e WHERE c.名前 = '終了' AND e.名前 = '誤り出力' AND c.値 <> '0';
-- ■ 読めるファイルか.sql
-- 目的: collect-inventory.mjs が、ファイルの中を読まずに保留の「読めないファイル」に入れるかと、そのなぜと、人が渡すものを決める
-- 入力: 中身の ファイル({読み方: 文、宣言、クラスの定義、文書のどれか, 大きさ(バイト), バイトの0(読んだあとだけ), 拡張子(宣言のときだけ)})
-- 出す物: 保留({種類, なぜ, 人が渡すもの}。読めるときは null)
CREATE TABLE 要る入力 AS SELECT 'ファイル' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 ->> '$."読み方"' AS 読み方, 中身 ->> '$."大きさ"' AS 大きさ, 中身 ->> '$."バイトの0"' AS ゼロ, 中身 ->> '$."拡張子"' AS 拡張子 FROM ファイル WHERE 名前 = 'ファイル';
CREATE VIEW 外れ(順, なぜ, 人が渡すもの) AS
  SELECT 1, '2 MB を超える', 'ファイルの中の見た目の値と部品' FROM 事 WHERE 読み方 = '文' AND 大きさ > 2 * 1024 * 1024
  UNION ALL SELECT 2, 'バイトの 0 を持つので、文として読めない', 'ファイルの中の見た目の値と部品' FROM 事 WHERE 読み方 = '文' AND ゼロ = 1
  UNION ALL SELECT 3, '字下げで書く sass は、宣言に分けられない', 'ファイルの中の見た目の値' FROM 事 WHERE 読み方 = '宣言' AND 拡張子 = '.sass'
  UNION ALL SELECT 4, '8 MB を超える', 'ファイルの中のクラスの定義' FROM 事 WHERE 読み方 = 'クラスの定義' AND 大きさ > 8 * 1024 * 1024
  UNION ALL SELECT 5, '2 MB を超える', 'ファイルの中のデザインの語' FROM 事 WHERE 読み方 = '文書' AND 大きさ > 2 * 1024 * 1024;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '保留', ifnull((SELECT json_object('種類', '読めないファイル', 'なぜ', なぜ, '人が渡すもの', 人が渡すもの) FROM 外れ ORDER BY 順 LIMIT 1), 'null');
-- ■ 調査結果に部品を足す.sql
-- 目的: 決まり/まとめ.sql/部品の候補.sql(動作:=入れる)で、人が認めた部品を画面の見た目の現状調査結果に足し、部品から決まる欄(組、部品のまとまり、保留、部品の総数、値の使いみちごとの見つかり方)と、内容の番号と、引用の一覧を作り直す
-- 使い方: 決まり/まとめ.sql/部品の候補.sql が「-- 後に:」で読む
-- 出すもの: 表「新しい調査結果」(v)。入れる部品がないときは、0 行
CREATE TABLE 足す AS SELECT row_number() OVER (ORDER BY 初) - 1 + (SELECT count(*) FROM 部品表) i, 入れる部品.v FROM 入れる部品, 残り, 引 WHERE 動作 = '入れる' AND 件数 = 0 AND (SELECT 戻した形 FROM 調査) IS NOT NULL;
INSERT INTO 部品表 SELECT i, v FROM 足す;
-- 組は、同じタグで、クラスの半分以上が重なる部品の 2 つと、部品の仕組みのタグが同じ部品の 2 つ
CREATE TABLE 組部 AS SELECT i, v, v ->> 'id' id, v ->> 'タグ' タグ, ifnull(v ->> '仕組みのタグ', 0) 仕, json_array_length(v, '$.クラス') 級, min(i) OVER (PARTITION BY v ->> 'タグ') 頭 FROM 部品表 WHERE EXISTS(SELECT 1 FROM 足す);
CREATE UNIQUE INDEX 組部の鍵 ON 組部(i);
CREATE TABLE 組級 AS SELECT DISTINCT 頭, c.value c, i FROM 組部, json_each(v, '$.クラス') c;
CREATE INDEX 組級の鍵 ON 組級(頭, c, i);
CREATE TABLE 組対 AS SELECT row_number() OVER (ORDER BY a.頭, x, y) n, x, y, 重, a.仕 AND b.仕 仕, 重 = min(a.級, b.級) 含 FROM (SELECT x, y, sum(重) 重 FROM (SELECT a.i x, b.i y, 1 重 FROM 組級 a JOIN 組級 b ON b.頭 = a.頭 AND b.c = a.c AND b.i > a.i
    UNION ALL SELECT a.i, b.i, 0 FROM 組部 a JOIN 組部 b ON b.頭 = a.頭 AND b.i > a.i WHERE a.仕 AND b.仕) GROUP BY x, y) JOIN 組部 a ON a.i = x JOIN 組部 b ON b.i = y WHERE (a.仕 AND b.仕) OR 重 * 2 >= a.級 + b.級 - 重;
INSERT INTO 番の元 SELECT 5, '組', n - 1, json_object('id', printf('P%03d', n), '部品', json_array(a.id, b.id), '重なり', json((SELECT json_group_array(value ORDER BY key) FROM json_each(a.v, '$.クラス') WHERE value IN (SELECT value FROM json_each(b.v, '$.クラス')))),
  '答え', iif(p.仕 OR 含, 'はい', '決まらない'), '理由', CASE WHEN p.仕 THEN '部品の仕組みのタグが同じで、種類の属性かクラスだけが違う' WHEN 含 THEN '一方のクラスを、もう一方がすべて持つ' ELSE '一部のクラスだけが同じ' END) FROM 組対 p JOIN 組部 a ON a.i = x JOIN 組部 b ON b.i = y;
-- まとまりは、答えが「はい」の組でつながる部品の集まり。よく使われるまとまりが、小さい番号を持つ
CREATE TABLE 組辺 AS WITH 並び AS (SELECT i, lag(i) OVER (PARTITION BY 頭 ORDER BY i) 前 FROM 組部 WHERE 仕), 辺(a, b) AS (SELECT x, y FROM 組対 WHERE 含 AND NOT 仕 UNION ALL SELECT 前, i FROM 並び WHERE 前 IS NOT NULL) SELECT a, b FROM 辺 UNION SELECT b, a FROM 辺;
CREATE INDEX 組辺の鍵 ON 組辺(a);
CREATE TABLE 組根 AS WITH RECURSIVE 筋(i, r) AS (SELECT i, i FROM 組部 UNION SELECT b, r FROM 筋 JOIN 組辺 ON a = i WHERE b > r) SELECT i, min(r) r FROM 筋 GROUP BY i;
INSERT INTO 番の元 SELECT 4, '部品のまとまり', row_number() OVER (ORDER BY 数 DESC, r) - 1, json_object('id', printf('G%03d', row_number() OVER (ORDER BY 数 DESC, r)), 'タグ', タグ, '回数', 数, '変種', json(変)) FROM (SELECT r, sum(v ->> '回数') 数, json_group_array(id ORDER BY i) 変 FROM 組根 JOIN 組部 USING (i) GROUP BY r) JOIN (SELECT i, タグ FROM 組部) ON i = r;
INSERT INTO 番の元 SELECT 3, '部品', i, v FROM 組部;
-- 引用のある所。並び(類、甲、乙)が、引用の一覧の並びを決める。前の「同じ部品かが決まらない組」の保留は、作り直した保留に置き換える
CREATE TABLE 新所 AS SELECT 類, 番 甲, 0 乙, a, b, json_remove(o, '$.引用の番号') o FROM 調査の所 WHERE EXISTS(SELECT 1 FROM 足す) AND NOT (類 = 5 AND o ->> '種類' = '同じ部品かが決まらない組')
  UNION ALL SELECT 3, 1000000000 + i, o.key, NULL, i, o.value FROM 足す, json_each(v, '$.出現') o
  UNION ALL SELECT 5, 1000000000 + n, 0, NULL, NULL, json_object('種類', '同じ部品かが決まらない組', '何が', 名1 || ' と ' || 名2, 'なぜ', '一部のクラスだけが同じで、同じ部品の変種かが決まらない', '人が渡すもの', '同じ部品としてまとめるか、別の部品とするかの決定', '回数', 1, 'ファイル', 初 ->> 'ファイル', '行', 初 ->> '行', '引用', 初 ->> '引用')
    FROM (SELECT n, a.v -> '$.出現[0]' 初, a.タグ || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(a.v, '$.クラス')), '') 名1, b.タグ || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(b.v, '$.クラス')), '') 名2 FROM 組対 p JOIN 組部 a ON a.i = x JOIN 組部 b ON b.i = y WHERE NOT p.仕 AND NOT 含);
CREATE INDEX 新所の鍵 ON 新所(類, 甲, 乙);
INSERT INTO 番の元 SELECT 9, '保留', row_number() OVER (ORDER BY 甲) - 1, o FROM 新所 WHERE 類 = 5;
INSERT INTO 番の元 SELECT 順, 名, e.key, e.value FROM 調査, (SELECT 1 順, '調べた範囲のファイル' 名, '$.調べた範囲.ファイル' p UNION ALL SELECT 6, 'CSS変数', '$.CSS変数' UNION ALL SELECT 7, '外部の読み込み', '$.外部.読み込み' UNION ALL SELECT 8, '文書の候補', '$.文書の候補'), json_each(戻した形, p) e WHERE EXISTS(SELECT 1 FROM 足す)
  UNION ALL SELECT 2, '値の ' || c.key, e.key, e.value FROM 調査, json_each(戻した形, '$.値') c, json_each(c.value) e WHERE EXISTS(SELECT 1 FROM 足す);
CREATE TABLE 新番 AS SELECT 順, 名, i, json_object('id', id, '内容の番号', 番) 頭 FROM 番号;
CREATE UNIQUE INDEX 新番の鍵 ON 新番(順, 名, i);
-- 引用は、行ごとに 1 件とし、同じファイルと行と文の引用を 1 件にまとめる
CREATE TABLE 新引 AS SELECT 類, 甲, 乙, k, f, n, q, row_number() OVER (ORDER BY 類, 甲, 乙, k) 順 FROM (
  SELECT 類, 甲, 乙, x.k, x.f, x.n, 刈る(x.q) q FROM 新所 JOIN 調査の指 x ON x.番 = 甲 WHERE 甲 < 1000000000
  UNION ALL SELECT 類, 甲, 乙, l.key, o ->> 'ファイル', (o ->> '行') + l.key, 刈る(l.value) FROM 新所, json_each(分ける(o ->> '引用', '\r?\n')) l WHERE 甲 >= 1000000000) WHERE q <> '';
CREATE TABLE 新引用 AS SELECT f, n, q, printf('Q%03d', 位) id, 位, 'q-' || substr(sha256(刈る(NFC(f)) || char(10) || 刈る(NFC(q)) || iif(何 > 1, char(10) || 何, '')), 1, 16) 番 FROM (SELECT *, row_number() OVER (PARTITION BY 刈る(NFC(f)), 刈る(NFC(q)) ORDER BY 位) 何 FROM (SELECT f, n, q, row_number() OVER (ORDER BY min(順)) 位 FROM 新引 GROUP BY f, n, q));
CREATE UNIQUE INDEX 新引用の鍵 ON 新引用(f, n, q);
CREATE TABLE 新指 AS SELECT 類, 甲, 乙, json_group_array(id ORDER BY k) 番 FROM 新引 JOIN 新引用 USING (f, n, q) GROUP BY 類, 甲, 乙;
CREATE UNIQUE INDEX 新指の鍵 ON 新指(類, 甲, 乙);
CREATE TABLE 新項 AS SELECT 類, a, b, 甲, 乙, json_set(iif(類 = 5, json_remove(o, '$.引用'), json_remove(o, '$.ファイル', '$.行', '$.引用')), '$.引用の番号', json(ifnull(番, '[]'))) v, row_number() OVER (PARTITION BY 類 ORDER BY 甲, 乙) - 1 位 FROM 新所 LEFT JOIN 新指 USING (類, 甲, 乙);
CREATE INDEX 新項の鍵 ON 新項(類, a, b);
CREATE INDEX 新項の位の鍵 ON 新項(類, 位);
-- 新項の b と 位 は型のない列で、そのまま i(整数)と比べると索引が使われないので、+i で比べる
-- 番号の 2 つの欄を頭に置く。空の値(null)の欄を残すために、字でつなぐ
CREATE TABLE 新束 AS SELECT 順, 名, json_group_array(json(substr(頭, 1, length(頭) - 1) || ',' || substr(json_remove(v, '$.id', '$.内容の番号'), 2)) ORDER BY i) v FROM (
  SELECT 順, 名, i, 頭, CASE 順 WHEN 2 THEN json_set(v, '$.出現', json((SELECT json_group_array(json(x.v) ORDER BY 甲) FROM 新項 x WHERE 類 = 1 AND a = substr(名, 4) AND b = +i)))
      WHEN 3 THEN json_set(v, '$.出現', json((SELECT json_group_array(json(x.v) ORDER BY 甲, 乙) FROM 新項 x WHERE 類 = 3 AND a IS NULL AND b = +i)))
      WHEN 6 THEN (SELECT x.v FROM 新項 x WHERE 類 = 2 AND 位 = +i) WHEN 7 THEN (SELECT x.v FROM 新項 x WHERE 類 = 4 AND 位 = +i) WHEN 9 THEN (SELECT x.v FROM 新項 x WHERE 類 = 5 AND 位 = +i) ELSE v END v
  FROM 番の元 JOIN 新番 USING (順, 名, i)) GROUP BY 順, 名;
CREATE TABLE 新しい調査結果 AS SELECT json_set(中身, '$.調べた範囲.ファイル', json(ifnull((SELECT v FROM 新束 WHERE 順 = 1), '[]')), '$.調べた範囲.部品の総数', (SELECT count(*) FROM 部品表),
  '$.値', json((SELECT json_group_object(key, json(ifnull(b.v, '[]')) ORDER BY id) FROM json_each(中身, '$.値') c LEFT JOIN 新束 b ON b.順 = 2 AND b.名 = '値の ' || c.key)),
  '$.CSS変数', json(ifnull((SELECT v FROM 新束 WHERE 順 = 6), '[]')), '$.部品', json((SELECT v FROM 新束 WHERE 順 = 3)), '$.組', json(ifnull((SELECT v FROM 新束 WHERE 順 = 5), '[]')), '$.外部.読み込み', json(ifnull((SELECT v FROM 新束 WHERE 順 = 7), '[]')),
  '$.文書の候補', json(ifnull((SELECT v FROM 新束 WHERE 順 = 8), '[]')), '$.保留', json(ifnull((SELECT v FROM 新束 WHERE 順 = 9), '[]')), '$.部品のまとまり', json((SELECT v FROM 新束 WHERE 順 = 4)),
  '$.値の使いみちごとの見つかり方', json((SELECT json_group_array(json(v) ORDER BY u) FROM 見つかり方)),
  '$.引用の一覧', json((SELECT json_group_array(json_object('id', id, '内容の番号', 番, 'ファイル', f, '行', n, '引用', q) ORDER BY 位) FROM 新引用))) v FROM 調査 WHERE EXISTS(SELECT 1 FROM 足す);
-- ■ 調査結果の確かめ.sql
-- step 3-9 で、画面の見た目の現状調査結果.json が、プロジェクトの中身(ファイルごとの sha256、引用の行)と合い、id と内容の番号が重ならず中身と合い、回数、総数、組とまとまりの部品の id、出どころと部品と見た理由の対応、値の使いみちごとの見つかり方が合うかを確かめる。確かめた部品の候補が 11 件以上のときは、部品の候補の選択.html が候補から作り直した HTML と同じかも確かめる(形は、決まり/まとめ.sql/部品の候補の表.sql が先に確かめる)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/調査結果の確かめ.sql 動作:=調査結果 プロジェクト:=<プロジェクトのフォルダ> 結果:=<結果のフォルダ> [確かめた:=<確かめた部品の候補.json>]
-- 終了コード: 0 は合う。1 は合わない。2 は呼び出しの誤りか、読めないか、確かめた部品の候補.json か設定の JSON が形に合わない
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/調査結果を読む.sql
-- 先に: まとめ.sql/部品の候補の表.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/値の使いみち.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/内容の番号.sql
CREATE TABLE 調 AS SELECT 戻した形 v FROM 調査 WHERE 戻した形 IS NOT NULL;
CREATE TABLE 項 AS SELECT 1 元, k.column1 順, k.column2 名, e.key i, e.value v FROM 調, (VALUES (1, '調べた範囲のファイル', '$.調べた範囲.ファイル'), (3, '部品', '$.部品'), (4, '部品のまとまり', '$.部品のまとまり'), (5, '組', '$.組'), (6, 'CSS変数', '$.CSS変数'), (7, '外部の読み込み', '$.外部.読み込み'), (8, '文書の候補', '$.文書の候補'), (9, '保留', '$.保留')) k, json_each(調.v, k.column3) e
  UNION ALL SELECT 1, 2, '値の ' || c.key, e.key, e.value FROM 調, json_each(調.v, '$.値') c, json_each(c.value) e;
INSERT INTO 番の元 SELECT 順, 名, i, v FROM 項;
INSERT INTO 項 SELECT 0, 順, 名, i, json_object('id', id, '内容の番号', 番) FROM 番号;
CREATE UNIQUE INDEX 項の鍵 ON 項(元, 名, i);
CREATE TABLE 範囲 AS SELECT v ->> 'パス' f, v ->> 'sha256' h, 道(プロジェクト, v ->> 'パス') p FROM 項, 引 WHERE 元 AND 順 = 1;
CREATE TABLE 部品の番 AS SELECT v ->> 'id' id FROM 項 WHERE 元 AND 順 = 3;
CREATE TABLE 変種 AS SELECT m.value id FROM 項, json_each(v, '$.変種') m WHERE 元 AND 順 = 4;
CREATE TABLE 外れ AS SELECT j.key a, 0 b, j.value t FROM 調査, json_each(引用の外れ) j
  UNION ALL SELECT 1000000, 0, 'ファイル ' || f || iif(在るか(p), ' の sha256 が違う', ' がない') FROM 範囲 WHERE ハッシュ(p) IS NOT h
  UNION ALL SELECT 1000001, 0, 名 || ' の ' || (i + 1) || ' 件目(' || (v ->> 'id') || ')の回数が出現の件数と違う' FROM 項 WHERE 元 AND 順 IN (2, 3) AND v ->> '回数' <> json_array_length(v, '$.出現')
  UNION ALL SELECT DISTINCT 1000002, 0, 名 || ' のファイル ' || f || ' が調べた範囲にない' FROM (SELECT 名 || ' の ' || (v ->> 'id') 名, o.value ->> 'ファイル' f FROM 項, json_each(v, '$.出現') o WHERE 元 AND 順 IN (2, 3) UNION ALL SELECT '保留 ' || (v ->> '何が'), v ->> 'ファイル' FROM 項 WHERE 元 AND 順 = 9 AND v ->> '行' >= 1) WHERE f NOT IN (SELECT f FROM 範囲)
  UNION ALL SELECT 1000003, 0, group_concat(名 || ' の ' || (i + 1) || ' 件目', '、') || ' の ' || 欄 || ' ' || 番 || ' が重なる' FROM (SELECT 名, i, 欄.value 欄, v ->> 欄.value 番 FROM 項, json_each('["id","内容の番号"]') 欄 WHERE 元 AND 順 IN (2, 3, 4)) GROUP BY 欄, 番 HAVING count(*) > 1
  UNION ALL SELECT 1000004, 0, '部品 ' || (v ->> 'id') || ' の部品と見た理由が、出どころと合わない(実行者が見つけ人が認めた部品だけが持つ)' FROM 項 WHERE 元 AND 順 = 3 AND (v ->> '出どころ' = '実行者が見つけ人が認めた') <> (v -> '部品と見た理由' IS NOT NULL)
  UNION ALL SELECT 1000005, 0, '部品のまとまりの変種が、部品の id と 1 回ずつ対応しない' WHERE (SELECT count(*) FROM 変種) <> (SELECT count(DISTINCT id) FROM 部品の番) OR EXISTS(SELECT 1 FROM 変種 WHERE id NOT IN (SELECT id FROM 部品の番))
  UNION ALL SELECT 1000006, 0, '組 ' || (v ->> 'id') || ' の部品の id がない' FROM 項 WHERE 元 AND 順 = 5 AND EXISTS(SELECT 1 FROM json_each(v, '$.部品') x WHERE x.value NOT IN (SELECT id FROM 部品の番))
  UNION ALL SELECT 1000007, 0, 名 || ' の ' || (o.i + 1) || ' 件目の id か内容の番号が、中身から作った番号と違う(作った番号: ' || (w.v ->> 'id') || '、' || (w.v ->> '内容の番号') || ')' FROM 項 o JOIN 項 w USING (名, i) WHERE o.元 AND NOT w.元 AND (o.v ->> 'id', o.v ->> '内容の番号') <> (w.v ->> 'id', w.v ->> '内容の番号')
  UNION ALL SELECT 1000009, 0, x || 'の総数が' || x || 'の件数と違う' FROM 調, (SELECT value x FROM json_each('["部品","文書の候補"]')) WHERE v ->> ('$.調べた範囲.' || x || 'の総数') <> json_array_length(v, '$.' || x)
  UNION ALL SELECT 1000010, 0, '値の使いみちごとの見つかり方が、値と部品から値の使いみちの表で計算し直した結果と違う' FROM 調 WHERE v -> '値の使いみちごとの見つかり方' <> (SELECT json_group_array(json(v) ORDER BY u) FROM 見つかり方);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/調査結果の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/調査結果の確かめ.sql" 動作:=調査結果 プロジェクト:="<プロジェクトのフォルダ>" 結果:="<結果のフォルダ>" 確かめた:="<確かめた部品の候補.json のパス>" の形で、もう一度実行する。', 2
    FROM 引 WHERE ifnull(プロジェクト, '') = '' OR ifnull(結果, '') = '' OR 確かめた = '' OR 動作 IS NOT '調査結果' OR 余り IS NOT NULL
  UNION ALL SELECT '調査結果', * FROM 調査の中止
  UNION ALL SELECT '値の使いみちの表', '../共通/assets/値の使いみちの表.json ' || iif(形 ->> 'code' = 1, 'が形のファイルに合わない(', 'を形のファイルで確かめられない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 3) || ')。', CASE WHEN 形 ->> 'code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE 'スキルを入れ直してから、もう一度実行する。' END, 2 FROM 使いみちの表 WHERE 形 ->> 'code' > 0
  UNION ALL SELECT '調査結果', '画面の見た目の現状調査結果.json が形かプロジェクトの中身と合わない(' || group_concat(t, '、' ORDER BY r) FILTER (WHERE r <= 5) || iif(count(*) > 5, 'ほか ' || (count(*) - 5) || ' 件', '') || ')。', '調べている間にファイルを変えていないかを確かめてから、もう一度依頼する。', 1 FROM (SELECT t, row_number() OVER (ORDER BY a, rowid) r FROM 外れ) HAVING count(*) > 0
  UNION ALL SELECT '部品の候補', * FROM 一覧の中止
  UNION ALL SELECT 'HTML', '部品の候補の選択.html がないか、部品の候補から作った HTML と違う。', '結果のフォルダに書けるかを確かめてから、もう一度依頼する。', 1 FROM 見る, 引 WHERE (SELECT count(*) FROM 候補) > 10 AND 全文(つなぐ(結果, '部品の候補の選択.html')) IS NOT html;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('画面の見た目の現状調査結果.json は形とプロジェクトの中身に合う')
  UNION ALL SELECT '外れ', CASE WHEN 戻した形 IS NOT NULL THEN (SELECT json_group_array(t ORDER BY a, rowid) FROM 外れ) WHEN 古い形 IS NOT NULL THEN json_array(古い形 ->> 'reason') WHEN 形 ->> 'code' = 0 THEN 番号の外れ ELSE 形 -> 'lines' END FROM 調査;
-- ■ 部品の候補.sql
-- 部品の候補の選択の HTML(動作:=HTML)、答えの文から作る 部品の候補の選択.json(動作:=選択)、人が認めた候補を部品に入れた 画面の見た目の現状調査結果.json(動作:=入れる)を書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/部品の候補.sql 動作:=<HTML か 選択 か 入れる> 確かめた:=<確かめた部品の候補.json> 結果:=<結果のフォルダ> [日:=<承認した日(見本のときだけ)>]
-- 終了コード: 0 は書いた(入れる候補が 0 件のときは、書かずに 0)。1 と 5 は、番号を読めない答えの組か、今の中身に合う答えがない候補がある(聞く候補が 4 件以下は 1、5 件以上は 5)。2 は呼び出しの誤りか、読めないか形に合わないか、書けない
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/調査結果を読む.sql
-- 先に: まとめ.sql/部品の候補の表.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/値の使いみち.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/内容の番号.sql
-- 後に: まとめ.sql/調査結果に部品を足す.sql
CREATE TABLE 選択 AS SELECT p, 在るか(p) 有, CASE WHEN 在るか(p) THEN 形の外れ(スキル || '/references/部品の候補の選択.schema.json', p) END 形
  FROM (SELECT スキル, つなぐ(結果, '部品の候補の選択.json') p FROM 引 WHERE 動作 IN ('選択', '入れる') AND EXISTS(SELECT 1 FROM 一覧));
CREATE TABLE 前 AS SELECT CASE WHEN 有 THEN 読み解く(全文(p)) ELSE '{"承認":[]}' END v FROM 選択 WHERE ifnull(形 ->> 'code', 0) = 0;
-- 候補ごとに、識別と中身のハッシュが今の候補と合う最後の答えだけを使う
CREATE TABLE 済 AS SELECT 順, 答え FROM (SELECT c.順, x.value ->> '答え' 答え, row_number() OVER (PARTITION BY c.順 ORDER BY a.key DESC, x.key DESC) r
  FROM 前, json_each(v, '$.承認') a, json_each(a.value, '$.候補への答え') x JOIN 候補 c ON c.識別 = x.value ->> '識別' AND c.ハッシュ = x.value ->> '中身のハッシュ') WHERE r = 1;
-- すべての候補に使える答えがあるときの 動作 選択 は、答え直しとみなして、すべての候補を聞く
INSERT INTO 聞く SELECT row_number() OVER (ORDER BY 順), 番号, 名前, f, n, 理由 FROM 候補, 引, 前 WHERE 順 NOT IN (SELECT 順 FROM 済) OR (動作 = '選択' AND (SELECT count(*) FROM 済) = (SELECT count(*) FROM 候補));
-- 答えの文から番号を読む。除く番号と範囲の書き方、番号に付く「入れない」は、別の候補に読み違えるので、読めない答え(NULL)にする。「1 件も」の 1 と「0 件」の 0 は番号にしない
CREATE TABLE 読んだ AS SELECT g.組, CASE
    WHEN t IS NULL OR regexp('以外|除', t) OR regexp('\d\s*[-~〜–―]\s*\d', t) THEN NULL
    WHEN regexp('1\s*件も|(?<!\d)0\s*件|入れない|入れません|なし', t) THEN iif(regexp('\d', (SELECT group_concat(value, '') FROM json_each(分ける(t, '1\s*件も|(?<!\d)0\s*件')))), NULL, '[]')
    WHEN regexp('すべて|全部|全件|全て', t) THEN g.番号
    ELSE (SELECT iif(count(*) > 0 AND count(*) = sum(n IN (SELECT value FROM json_each(g.番号))), json_group_array(n ORDER BY n), NULL) FROM (SELECT DISTINCT CAST(value AS INTEGER) n FROM json_each(全部の語('\d+', t)))) END 番号
  FROM (SELECT 組.*, NFKC(全文(つなぐ(親(解く(確かめた)), '候補への答え-' || 組 || '.txt'))) t FROM 組, 引 WHERE 動作 = '選択') g;
CREATE TABLE 入れる番号 AS SELECT j.value 番号 FROM 読んだ, json_each(読んだ.番号) j ORDER BY 組, j.key;
CREATE VIEW 残り AS SELECT (SELECT count(*) FROM 聞く) 件数, (SELECT group_concat(組 || ' 組目', '、' ORDER BY 組) FROM 読んだ WHERE 番号 IS NULL) 読めない,
  json_object('聞く候補の件数', (SELECT count(*) FROM 聞く), '聞く候補の番号', json((SELECT json_group_array(番号 ORDER BY 順) FROM 聞く)), '質問の文の一覧', json((SELECT json_group_array(json(v) ORDER BY 組) FROM 質問 WHERE 組 NOT IN (SELECT 組 FROM 読んだ WHERE 番号 IS NOT NULL)))) 出力;
CREATE VIEW 新しい承認 AS SELECT 番, 日, 答え, substr(sha256(番 || char(10) || 日 || 材料), 1, 16) id
  FROM (SELECT printf('A%03d', json_array_length(v, '$.承認') + 1) 番, ifnull((SELECT 値 FROM 値 WHERE 名前 = '日'), date('now', 'localtime')) 日 FROM 前),
  (SELECT json_group_array(json_object('識別', 識別, '名前', 名前, '中身のハッシュ', ハッシュ, '答え', 答) ORDER BY 順) 答え, ifnull(group_concat(char(10) || 識別 || ' ' || ハッシュ || ' ' || 答, '' ORDER BY 順), '') 材料
    FROM (SELECT c.*, iif(c.番号 IN (SELECT 番号 FROM 入れる番号), '入れる', '入れない') 答 FROM 聞く JOIN 候補 c USING (番号)));
-- 同じ作りの名前の候補は、1 つの部品にまとめる
INSERT INTO 名 SELECT 順, 名前 FROM 候補 JOIN 済 USING (順) WHERE 答え = '入れる';
CREATE VIEW 入れる部品 AS SELECT 初, json_object('id', printf('C%03d', (SELECT json_array_length(戻した形, '$.部品') FROM 調査) + row_number() OVER (ORDER BY 初)), 'タグ', タグ, '種類の属性', 種類, 'クラス', json(クラス), '回数', 数, '出現', json(出現), '出どころ', '実行者が見つけ人が認めた', '部品と見た理由', 訳) v
  FROM (SELECT min(i) 初, タグ, 種類, クラス, count(*) 数, json_group_array(json_object('ファイル', f, '行', n, '引用', q) ORDER BY i) 出現, json_group_array(理由 ORDER BY i) ->> 0 訳 FROM 作り JOIN 候補 ON 順 = i GROUP BY タグ, 種類, クラス);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/部品の候補.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/部品の候補.sql" 動作:=<HTML か 選択 か 入れる> 確かめた:="<確かめた部品の候補.json のパス>" 結果:="<結果のフォルダ>" の形で、もう一度実行する。', 2
    FROM 引 WHERE ifnull(確かめた, '') = '' OR ifnull(結果, '') = '' OR ifnull(動作, '') NOT IN ('HTML', '選択', '入れる') OR 余り IS NOT NULL
  UNION ALL SELECT '調査結果', * FROM 調査の中止
  UNION ALL SELECT '確かめた部品の候補', * FROM 一覧の中止
  -- 答えのファイルがあるのに読めないときは、答えがないと取り違えて聞き直さないように断る
  UNION ALL SELECT * FROM (SELECT f, '書き出しの決まりを実行できない(' || (生の読めない文(f) ->> '$."文"') || ')', 'スキルを入れ直してから、もう一度実行する。', 2
    FROM (SELECT つなぐ(親(解く(確かめた)), x.value) f FROM 引, json_each(一覧(親(解く(確かめた)), 0)) x WHERE 動作 = '選択' AND regexp('^候補への答え-\d+\.txt$', NFC(x.value)))
    WHERE 生の読めない文(f) IS NOT NULL LIMIT 1)
  UNION ALL SELECT p, p || ' が形のファイルに合わないか、確かめられない(' || (SELECT group_concat(value, '、') FROM json_each(形, '$.lines') WHERE key < 3) || ')。', CASE WHEN 形 ->> 'code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE p || ' を別の場所に移してから、もう一度実行する。' END, 2 FROM 選択 WHERE 形 ->> 'code' > 0
  UNION ALL SELECT '値の使いみちの表', '../共通/assets/値の使いみちの表.json ' || iif(形 ->> 'code' = 1, 'が形のファイルに合わない(', 'を形のファイルで確かめられない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 3) || ')。', CASE WHEN 形 ->> 'code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE 'スキルを入れ直してから、もう一度実行する。' END, 2 FROM 使いみちの表 WHERE 形 ->> 'code' > 0 AND EXISTS(SELECT 1 FROM 引, 残り, 入れる部品 WHERE 動作 = '入れる' AND 件数 = 0);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', つなぐ(結果, '部品の候補の選択.html'), '中身', html)) FROM 見る, 引 WHERE 動作 = 'HTML'
  UNION ALL SELECT '表示', json_array(json_object('HTML のパス', replace(つなぐ(結果, '部品の候補の選択.html'), 区切り, '/'), '候補の件数', (SELECT count(*) FROM 候補)) || '') FROM 引 WHERE 動作 = 'HTML'
  UNION ALL SELECT '書く', json_array(json_object('先', p, 'json', json_insert(v, '$.承認[#]', json_object('識別', 'a-' || id, '番号', 番, '一覧', '確かめた部品の候補.json', '承認した日', 日, '候補への答え', json(答え))), '形', '../references/部品の候補の選択.schema.json')) FROM 選択, 前, 新しい承認, 残り, 引 WHERE 動作 = '選択' AND 読めない IS NULL
  UNION ALL SELECT '表示', json_array(iif(読めない IS NULL, json_object('入れる候補の番号', json((SELECT json_group_array(番号) FROM 入れる番号))), 出力) || '') FROM 残り, 引 WHERE 動作 = '選択'
  UNION ALL SELECT '入れる部品', json_group_array(json(v) ORDER BY 初) FROM 入れる部品
  UNION ALL SELECT '書く', json_array(json_object('先', つなぐ(結果, '画面の見た目の現状調査結果.json'), 'json', json(v), '形', '../references/画面の見た目の現状調査結果.schema.json')) FROM 新しい調査結果, 引
  UNION ALL SELECT '表示', json_array(iif(件数 > 0, 出力, json_object('入れた候補の件数', (SELECT count(*) FROM 名), '部品の総数', (SELECT json_array_length(戻した形, '$.部品') FROM 調査) + (SELECT count(*) FROM 入れる部品))) || '') FROM 残り, 引 WHERE 動作 = '入れる'
  UNION ALL SELECT '後で中止', json_object('理由', iif(動作 = '選択', '候補の番号を読めない答えの組がある(' || 読めない || ')。', '今の中身に合う答えがない部品の候補がある(' || 件数 || ' 件)。'),
    '次', iif(動作 = '選択', '「すべて」「1,3」「1 件も入れない」のどれかの形で、もう一度答える。', '挙がった候補を部品に入れるかを、もう一度答える。'), '終了', iif(件数 <= 4, 1, 5)) FROM 残り, 引 WHERE (動作 = '選択' AND 読めない IS NOT NULL) OR (動作 = '入れる' AND 件数 > 0)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '結果のフォルダの権限を確かめてから、もう一度実行する。', '終了', 2)
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイルに合わない({最初})。', '次', 'step 3-2 を行い直してから、もう一度実行する。', '終了', 2);
-- ■ 部品の候補の確かめ.sql
-- step 3-2 で、実行者が決めた部品の候補の JSON の名前の根拠から部品の作りの名前を作り、集めた部品と重なる候補を外し、残った候補に識別と番号を付けて 確かめた部品の候補.json に書き、10 件ずつの組の質問の文を出す(形とつながりは、決まり/まとめ.sql/部品の候補の表.sql が先に確かめる)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/部品の候補の確かめ.sql 動作:=候補 候補:=<部品の候補の JSON> プロジェクト:=<プロジェクトのフォルダ> 結果:=<結果のフォルダ>
-- 終了コード: 0 は確かめた(外した候補があってもよい)。1 は形かつながりに合わないか、名前の根拠から名前を作れない(直して、もう一度実行する)。2 は呼び出しの誤りか、「決まらない」が 1 件以上あるか、読めないか、書けない
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/調査結果を読む.sql
-- 先に: まとめ.sql/部品の候補の表.sql
CREATE TABLE 案 AS SELECT c.key i, c.value v, c.value ->> 'ファイル' f, c.value ->> '行' n, c.value ->> '引用' q, c.value ->> '部品と見た理由' 理由 FROM 一覧, json_each(j, '$.候補') c WHERE 名 = '部品の候補';
CREATE TABLE 根拠 AS SELECT e.key k, e.value ->> 'ファイル' f, e.value ->> '候補の行' c, e.value ->> '行' n, e.value ->> '引用' q FROM 一覧, json_each(j, '$.名前の根拠') e WHERE 名 = '部品の候補';
CREATE TABLE 決まらない AS SELECT u.key k, (u.value ->> 'ファイル') || ':' || (u.value ->> '行') 所, u.value ->> '理由' 理由 FROM 一覧, json_each(j, '$.決まらない') u WHERE 名 = '部品の候補';
CREATE TABLE 文 AS SELECT i, ifnull((SELECT group_concat(e.q, char(10) ORDER BY k) FROM 根拠 e WHERE e.f = 案.f AND e.c = 案.n), '') t FROM 案;
-- タグは createElement と h の最初の引数と文字列の中の開きタグ、type は属性と代入と setAttribute、クラスは class と className への代入と setAttribute と classList.add の、決まった文字だけから取る
CREATE TABLE 語 AS SELECT i,
  (SELECT json_group_array(DISTINCT value) FROM json_each(全部の語('(?<=(?:createElement|\bh)\(\s*["''`])[A-Za-z][\w:-]*(?=["''`])|(?<=<)[A-Za-z][\w:-]*', t))) タグ,
  (SELECT json_group_array(DISTINCT value) FROM json_each(全部の語('(?:\btype["'']?\s*[=:]\s*|setAttribute\(\s*["'']type["'']\s*,\s*)["''`]([^"''`\s\]]+)["''`]', t))) 種類,
  (SELECT group_concat('.' || c, '' ORDER BY o) FROM (SELECT c, min(o) o FROM (
    SELECT w.value c, a.key * 1000 + w.key o FROM json_each(全部の語('(?:\bclass(?:Name)?["'']?\s*[=:]\s*|setAttribute\(\s*["'']class["'']\s*,\s*)(?:"(?=[^"''`]*")|''(?=[^"''`]*'')|`(?=[^"''`]*`))([^"''`]*)', t)) a, json_each(分ける(a.value, '\s+')) w
    UNION ALL SELECT w.value, 1000000000 + a.key * 1000000 + b.key * 1000 + w.key FROM json_each(全部の語('classList\.add\(([^)]*)\)', t)) a, json_each(全部の語('["''`]([^"''`]*)["''`]', a.value)) b, json_each(分ける(b.value, '\s+')) w) WHERE c <> '' GROUP BY c)) クラス
  FROM 文;
INSERT INTO 名 SELECT i, (タグ ->> 0) || ifnull('[type=' || (種類 ->> 0) || ']', '') || ifnull(クラス, '') FROM 語 WHERE json_array_length(タグ) = 1;
-- 文字の連結と埋め込みは、実行のときに値が変わるので、名前を作らない
CREATE TABLE 名の誤り AS SELECT i, CASE WHEN regexp('["''`]\s*\+|\+\s*["''`]|\$\{', t) THEN '引用が、文字の連結か埋め込みを持つ' WHEN json_array_length(タグ) <> 1 THEN '引用にタグを決める文が 1 つでない(' || json_array_length(タグ) || ' 種類)' WHEN json_array_length(種類) > 1 THEN '引用に type 属性の値が 2 種類以上ある'
  WHEN NOT regexp('^[A-Za-z][\w:-]*(?:\[type=[^\]\s]+\])?(?:\.[^.\s[\]]+)*$', 名前) THEN '引用から作った名前 ' || 名前 || ' が、「タグ[type=値].クラス.クラス」の形でない' END 誤り FROM 文 JOIN 語 USING (i) LEFT JOIN 名 USING (i);
CREATE TABLE 外れ AS SELECT 0 a, k b, CASE WHEN NOT EXISTS(SELECT 1 FROM 案 WHERE f = e.f AND n = e.c) THEN '/名前の根拠/' || k || '/候補の行: ' || f || ':' || c || ' の候補がない。直し方: 候補の欄「ファイル」と「行」と同じ値にする'
    WHEN abs(n - c) > 10 THEN '/名前の根拠/' || k || '/行: ' || n || ' が、候補の行 ' || c || ' の前後 10 行にない。直し方: 前後 10 行の中の文にする' END t FROM 根拠 e
  UNION ALL SELECT 1, i, '/候補/' || i || ' の名前の根拠: ' || 誤り || '。直し方: タグ、type 属性、クラスを決める文だけを写す。決まった文字で書いた文がないときは、この箇所を候補から外す' FROM 名の誤り;
DELETE FROM 外れ WHERE t IS NULL;
CREATE TABLE 集めた部品 AS SELECT p.value ->> 'タグ' タグ, p.value ->> '種類の属性' 種類, (SELECT json_group_array(value ORDER BY value) FROM json_each(p.value, '$.クラス')) クラス, p.value -> '出現' 出現 FROM 調査, json_each(戻した形, '$.部品') p;
CREATE TABLE 場所 AS SELECT DISTINCT o.value ->> 'ファイル' f, o.value ->> '行' n FROM 集めた部品, json_each(出現) o;
CREATE TABLE 分け AS SELECT i, 作り.名前, v, f, n, q, 理由, CASE WHEN f NOT IN (SELECT x.value ->> 'パス' FROM 調査, json_each(戻した形, '$.調べた範囲.ファイル') x) THEN 'ファイルが調べた範囲にない'
    WHEN (f, n) IN (SELECT f, n FROM 場所) THEN 'collect-inventory.mjs が集めた部品と同じ場所'
    WHEN EXISTS(SELECT 1 FROM 集めた部品 p WHERE p.タグ = 作り.タグ AND p.種類 IS 作り.種類 AND p.クラス = 作り.クラス) THEN 'collect-inventory.mjs が集めた部品と同じ作りの名前' END 外す FROM 案 JOIN 作り USING (i);
UPDATE 分け SET 外す = '同じ場所の候補が前にある' WHERE 外す IS NULL AND i > (SELECT min(x.i) FROM 分け x WHERE x.f = 分け.f AND x.n = 分け.n AND x.外す IS NULL);
INSERT INTO 候補 SELECT i, 'c-' || substr(sha256(concat_ws(char(10), f, n, q, 名前)), 1, 16), row_number() OVER (ORDER BY i), 名前, f, n, q, 理由, NULL FROM 分け WHERE 外す IS NULL;
INSERT INTO 聞く SELECT 番号, 番号, 名前, f, n, 理由 FROM 候補;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/部品の候補の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/部品の候補の確かめ.sql" 動作:=候補 候補:="<部品の候補の JSON のパス>" プロジェクト:="<プロジェクトのフォルダ>" 結果:="<結果のフォルダ>" の形で、もう一度実行する。', 2
    FROM 引 WHERE ifnull(候補道, '') = '' OR ifnull(プロジェクト, '') = '' OR ifnull(結果, '') = '' OR 動作 IS NOT '候補' OR 余り IS NOT NULL
  UNION ALL SELECT '部品の候補', * FROM 一覧の中止
  UNION ALL SELECT '調査結果', * FROM 調査の中止
  UNION ALL SELECT '決まらない', '部品かが決まらない箇所がある(' || group_concat(所 || ' ' || 理由, '、' ORDER BY k) || ')。', '挙がった箇所を部品とするかを決めて、「' || (SELECT 所 FROM 決まらない WHERE k = 0) || ' は部品とする」か「部品としない」のように、すべての箇所の答えを依頼の文に書いて、もう一度依頼する。', 2 FROM 決まらない HAVING count(*) > 0
  UNION ALL SELECT '名前の根拠', '名前の根拠が合わない(' || group_concat(t, '、' ORDER BY a, b) || ')。', 'リファレンスの「結果の形」の章のとおりに、候補の JSON を直してから、同じコマンドをもう一度実行する。', 1 FROM (SELECT * FROM 外れ ORDER BY a, b LIMIT 20) HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 道(親(候補道), '確かめた部品の候補.json'), 'json', json_object('候補', json((SELECT json_group_array(json_patch(json_object('識別', c.識別, '番号', c.番号, '名前', c.名前), v) ORDER BY i) FROM 分け JOIN 候補 c ON 順 = i)),
    '外した候補', json((SELECT json_group_array(json_object('名前', 名前, '理由', 外す) ORDER BY i) FROM 分け WHERE 外す IS NOT NULL))), '形', '../references/確かめた部品の候補.schema.json')) FROM 引
  UNION ALL SELECT '表示', json_array(json_object('確かめに合った候補の件数', (SELECT count(*) FROM 候補), '外した候補の件数', (SELECT count(*) FROM 分け WHERE 外す IS NOT NULL), '聞く候補の件数', (SELECT count(*) FROM 候補), '聞く候補の番号', json((SELECT json_group_array(番号 ORDER BY 番号) FROM 候補)), '質問の文の一覧', json((SELECT json_group_array(json(v) ORDER BY 組) FROM 質問))) || '')
  UNION ALL SELECT '形の外れ', json_object('理由', '書く 確かめた部品の候補.json が形のファイルに合わない({最初})。', '次', '外れの行が挙げる欄の値を、部品の候補の JSON で直してから、もう一度実行する。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 2);
-- ■ 部品の候補の表.sql
-- 部品の候補を扱う決まり(決まり/まとめ.sql/部品の候補.sql、決まり/まとめ.sql/部品の候補の確かめ.sql、決まり/まとめ.sql/調査結果の確かめ.sql)が、共通の 決まり/まとめ.sql/調査結果を読む.sql の次に読む表とビュー: 引数、調査結果と候補の一覧を読めないか、形か引用に外れるときの理由、確かめた部品の候補、名前の分け、質問の文、見るだけの HTML
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> '動作' 動作, v ->> '候補' 候補道, v ->> 'プロジェクト' プロジェクト, v ->> '結果' 結果, v ->> '確かめた' 確かめた, v ->> '余り' 余り, v ->> 'スキルのフォルダ' スキル,
  -- Windows のときだけ、道の区切りを / に置き換える
  CASE WHEN substr(v ->> 'スキルのフォルダ', 1, 1) = '/' THEN '' ELSE char(92) END 区切り FROM (SELECT json_group_object(名前, 値) v FROM 値);
-- 部品の候補.json か 確かめた部品の候補.json を、形のファイルと、引用がプロジェクトのファイルのその行にあるかで確かめて読む
CREATE TABLE 一覧の元 AS SELECT 名, 道, 案件, 形の外れ(スキル || '/references/' || 名 || '.schema.json', 道) 形, 読み解く(全文(道)) j FROM (SELECT スキル, iif(動作 = '候補', '部品の候補', '確かめた部品の候補') 名, iif(動作 = '候補', 候補道, 確かめた) 道,
  iif(動作 IN ('候補', '調査結果'), プロジェクト, (SELECT 戻した形 ->> '$.調べた範囲.プロジェクトのフォルダ' FROM 調査)) 案件 FROM 引) WHERE ifnull(道, '') <> '' AND ifnull(案件, '') <> '';
CREATE TABLE 一覧の外れ AS SELECT 組, i, '/' || 組名 || '/' || i || '/' || CASE WHEN そろえ(q) = '' THEN '引用: 引用の欄がないか、空。直し方: 行にある文を書く' WHEN 全文(p) IS NULL THEN 'ファイル: ファイル ' || f || ' がない。直し方: パスを直す' WHEN n > 行の数(p) THEN '行: ' || f || ' は ' || CAST(行の数(p) AS INTEGER) || ' 行で、' || n || ' 行がない。直し方: 行の番号を直す'
    WHEN instr(そろえ(行の文(p, n)), そろえ(q)) = 0 THEN '引用: ' || f || ' の ' || n || ' 行に引用がない。直し方: 行の番号か引用を直す' END t
  FROM (SELECT k.key 組, k.value 組名, e.key i, e.value ->> 'ファイル' f, e.value ->> '行' n, e.value ->> '引用' q, CASE WHEN substr(e.value ->> 'ファイル', 1, 1) = '/' THEN e.value ->> 'ファイル' WHEN substr(つなぐ(案件, e.value ->> 'ファイル') || '/', 1, length(解く(案件)) + 1) = 解く(案件) || '/' THEN つなぐ(案件, e.value ->> 'ファイル') ELSE '' END p
    FROM 一覧の元, json_each('["候補","名前の根拠","決まらない"]') k, json_each(j, '$.' || k.value) e WHERE 形 ->> 'code' = 0 AND フォルダか(案件));
DELETE FROM 一覧の外れ WHERE t IS NULL;
CREATE TABLE 一覧 AS SELECT 名, j FROM 一覧の元 WHERE 形 ->> 'code' = 0 AND フォルダか(案件) AND NOT EXISTS(SELECT 1 FROM 一覧の外れ);
CREATE VIEW 一覧の中止(理由, 直し方, 終了) AS SELECT 道 || ' の' || 何 || iif(読めない, '合うかを確かめられない', '合わない') || '(' || 行 || ')。',
    CASE WHEN 読めない THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' WHEN 名 = '部品の候補' THEN 'リファレンスの「結果の形」の章のとおりに、候補の JSON を直してから、同じコマンドをもう一度実行する。' ELSE 'プロジェクトのファイルを変えていないかを確かめ、step 3-2 を行い直してから、もう一度実行する。' END, CASE WHEN 名 = '部品の候補' AND NOT 読めない THEN 1 ELSE 2 END
  FROM (SELECT 名, 道, '形が' 何, 形 ->> 'code' = 2 読めない, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 20) 行 FROM 一覧の元 WHERE 形 ->> 'code' > 0
    UNION ALL SELECT 名, 道, '引用が', 1, '基準フォルダ ' || 案件 || ' がない。直し方: フォルダのパスを直す' FROM 一覧の元 WHERE 形 ->> 'code' = 0 AND NOT フォルダか(案件)
    UNION ALL SELECT 名, 道, '引用が', 0, (SELECT group_concat(t, '、' ORDER BY 組, i) FROM (SELECT * FROM 一覧の外れ ORDER BY 組, i LIMIT 20)) FROM 一覧の元 WHERE EXISTS(SELECT 1 FROM 一覧の外れ));
CREATE VIEW 調査の中止(理由, 直し方, 終了) AS SELECT 古い形 ->> 'reason', 古い形 ->> 'next', iif(動作 = '調査結果', 1, 2) FROM 調査, 引 WHERE 古い形 IS NOT NULL
  UNION ALL SELECT CASE WHEN 読めない THEN 道 || ' を確かめられない(' || 三 || ')。' WHEN 動作 = '調査結果' THEN '画面の見た目の現状調査結果.json が形に合わない(' || 五 || iif(数 > 5, 'ほか ' || (数 - 5) || ' 件', '') || ')。' WHEN 番 THEN 道 || ' の引用の番号が、引用の一覧と合わない(' || 三 || ')。' ELSE 道 || ' が形のファイルに合わない(' || 三 || ')。' END,
    'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。', CASE WHEN 動作 = '調査結果' AND NOT 読めない THEN 1 ELSE 2 END
    FROM (SELECT 動作, 道, 読めない, 番, json_array_length(行) 数, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(行) WHERE key < 3) 三, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(行) WHERE key < 5) 五 FROM (SELECT 動作, 道, 形 ->> 'code' = 2 読めない, 形 ->> 'code' = 0 番, iif(形 ->> 'code' = 0, 番号の外れ, 形 -> 'lines') 行 FROM 調査, 引 WHERE 古い形 IS NULL AND 戻した形 IS NULL AND 形 IS NOT NULL))
  UNION ALL SELECT '画面の見た目の現状調査結果.json の引用を確かめられない(基準フォルダ ' || プロジェクト || ' がない。直し方: フォルダのパスを直す)。', '基準フォルダのパスを確かめて直してから、もう一度実行する。', 2 FROM 引 WHERE 動作 = '調査結果' AND NOT フォルダか(プロジェクト);
CREATE TABLE 候補(順 INTEGER PRIMARY KEY, 識別 TEXT, 番号 INTEGER, 名前 TEXT, f TEXT, n INTEGER, q TEXT, 理由 TEXT, ハッシュ TEXT);
-- 中身のハッシュは、ユーザーが見て答えた、名前、場所、引用、理由から作る
INSERT INTO 候補 SELECT c.key, c.value ->> '識別', c.value ->> '番号', c.value ->> '名前', c.value ->> 'ファイル', c.value ->> '行', c.value ->> '引用', c.value ->> '部品と見た理由',
  sha256(concat_ws(char(10), c.value ->> '名前', c.value ->> 'ファイル', c.value ->> '行', c.value ->> '引用', c.value ->> '部品と見た理由'))
  FROM 一覧, json_each(j, '$.候補') c WHERE 名 = '確かめた部品の候補';
-- 部品の作りの名前「タグ[type=値].クラス.クラス」を分ける。クラスは、書かれた順だけが違う名前を同じにするため、名前の順に並べる
CREATE TABLE 名(i INTEGER PRIMARY KEY, 名前 TEXT);
CREATE VIEW 作り AS SELECT i, 名前, タグ, 種類, (SELECT json_group_array(value ORDER BY value) FROM json_each(分ける(substr(名前, length(タグ) + ifnull(length(種類) + 7, 0) + 1), '\.')) WHERE key > 0) クラス
  FROM (SELECT i, 名前, 全部の語('^[A-Za-z][\w:-]*', 名前) ->> 0 タグ, 全部の語('^[^.\[]*\[type=([^\]\s]+)\]', 名前) ->> 0 種類 FROM 名);
-- 質問の文は、聞く候補を番号の順に 10 件ずつの組に分けて作る。候補の全件が 11 件以上のときは、最初の組に HTML のパスを入れる
CREATE TABLE 聞く(順 INTEGER PRIMARY KEY, 番号 INTEGER, 名前 TEXT, f TEXT, n INTEGER, 理由 TEXT);
CREATE VIEW 組 AS SELECT (順 - 1) / 10 + 1 組, json_group_array(番号 ORDER BY 順) 番号, min(順) 初, max(順) 終, count(*) 件数, (SELECT count(*) FROM 聞く) 全,
  group_concat('候補 ' || 番号 || ': ' || 名前 || '(' || f || ':' || n || ')。部品と見た理由: ' || 理由, char(10) ORDER BY 順) 行 FROM 聞く GROUP BY 1;
CREATE VIEW 質問 AS SELECT 組, json_object('組', 組, '質問の文', '画面の見た目の現状調査結果に部品として入れる候補の番号を答えてください' || iif(件数 = 全, '', '(全 ' || 全 || ' 件のうち、' || (番号 ->> 0) || ' から ' || (番号 ->> '$[#-1]') || ')') || '。' || char(10)
    || iif(組 = 1 AND (SELECT count(*) FROM 候補) > 10, '候補の場所と引用を見る HTML: ' || replace(つなぐ(結果, '部品の候補の選択.html'), 区切り, '/') || char(10), '')
    || 行 || char(10) || '入れる候補の番号を「1,3」のように書いてください。' || char(10) || '上の候補をすべて入れるときは「すべて」、1 件も入れないときは「1 件も入れない」と書いてください。',
  -- 答えの文は、確かめた部品の候補.json と同じ一時フォルダに置く
  '答えの文のパス', replace(つなぐ(親(解く(ifnull(確かめた, 候補道))), '候補への答え-' || 組 || '.txt'), 区切り, '/')) v FROM 組, 引;
-- 候補が 11 件以上のときに、人が場所と引用と理由を見る 1 ファイルの HTML
CREATE VIEW 見る(html) AS SELECT replace(replace(replace(replace(全文(a || '部品の候補の選択の雛形.html'), '{{共通の CSS}}', 全文(a || 'skill-output.css')), '{{切り替えのボタンの JS}}', 全文(a || 'skill-output-theme.js')), '{{候補の件数}}', (SELECT count(*) FROM 候補)), '{{候補の一覧}}',
  ifnull((SELECT group_concat('<li data-number="' || 番号 || '"><b>候補 ' || 番号 || ': <code>' || (h ->> 0) || '</code></b><br>場所: <code>' || (h ->> 1) || ':' || n || '</code><br>引用: <code>' || (h ->> 2) || '</code><br>部品と見た理由: ' || (h ->> 3) || '</li>', '' ORDER BY 順)
    FROM (SELECT 順, 番号, n, (SELECT json_group_array(replace(replace(replace(replace(value, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') ORDER BY key) FROM json_each(json_array(名前, f, 全部の語('^[\s\S]{0,300}', q) ->> 0, 理由))) h FROM 候補)), ''))
  FROM (SELECT スキル || '/assets/' a FROM 引);
-- ■ 部品の組.sql
-- group-parts.mjs の groupParts の決まり。同じ部品の組、同じ部品かが決まらない組、部品のつながりを決める
-- 入力: 一覧 = {部品: [{タグ, id, 仕組み, クラス, 含誤, 濾誤, 有}]}。含誤と濾誤はクラスの includes と filter の誤りの文(使えるときは null)、有はクラスが 1 つ以上あるか。部品の一覧の順。タグ、id、クラスは、字を SQL に通さないように、出てきた順の番号にした物
-- 出す物: 組 [[1 つ目の部品の順, 2 つ目の順, 重なるクラス(1 つ目の並びのまま), 答え, 理由]]、まとまり [[部品の順]](先頭の部品の順)、なぜ、人が渡すもの(決まらない組の保留の文)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 部品 AS SELECT j.key 順, j.value ->> '$.タグ' タグ, j.value ->> '$.id' id, j.value ->> '$.仕組み' 仕組み, j.value -> '$.クラス' クラス
  FROM ファイル f, json_each(f.中身, '$.部品') j WHERE f.名前 = '一覧';
CREATE INDEX 部品順 ON 部品(順);
CREATE INDEX 部品タグ ON 部品(タグ, 順);
-- 同じタグに比べる相手がある部品にクラスがないときは、止める(空のクラスとして通さない)。前にクラスを持つ部品があれば includes、後ろに部品があれば filter の誤りを、タグ、部品、includes の順で最初の 1 件だけ出す
CREATE TABLE 使えるか AS SELECT j.key 順, j.value ->> '$.タグ' タグ, j.value ->> '$.含誤' 含誤, j.value ->> '$.濾誤' 濾誤, j.value ->> '$.有' 有
  FROM ファイル f, json_each(f.中身, '$.部品') j WHERE f.名前 = '一覧';
CREATE INDEX 使える索 ON 使えるか(タグ, 順);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, '', 2 FROM (
  SELECT タグ, 順, 0 段, 含誤 文 FROM 使えるか a WHERE 含誤 IS NOT NULL AND EXISTS (SELECT 1 FROM 使えるか b WHERE b.タグ = a.タグ AND b.順 < a.順 AND b.有)
  UNION ALL SELECT タグ, 順, 1, 濾誤 FROM 使えるか a WHERE 濾誤 IS NOT NULL AND EXISTS (SELECT 1 FROM 使えるか b WHERE b.タグ = a.タグ AND b.順 > a.順)
  ORDER BY タグ, 順, 段 LIMIT 1);
CREATE TABLE クラス AS SELECT p.順, p.タグ, c.key 位置, c.value c FROM 部品 p, json_each(p.クラス) c;
CREATE INDEX クラス字 ON クラス(タグ, c, 順);
CREATE TABLE 数 AS SELECT 順, count(*) 長さ, count(DISTINCT c) 種類 FROM クラス GROUP BY 順;
CREATE INDEX 数順 ON 数(順);
CREATE TABLE 重なり AS SELECT DISTINCT a.順 i, b.順 j, a.位置, a.c FROM クラス a JOIN クラス b ON b.タグ = a.タグ AND b.c = a.c AND b.順 > a.順;
CREATE INDEX 重なり組 ON 重なり(i, j, 位置);
-- 部品の仕組みのタグは、種類の属性かクラスが違っても、同じタグなら同じ部品の変種とする
CREATE TABLE 仕組みの組 AS SELECT a.順 i, b.順 j FROM 部品 a JOIN 部品 b ON b.タグ = a.タグ AND b.順 > a.順 WHERE a.仕組み AND b.仕組み;
CREATE INDEX 仕組み索 ON 仕組みの組(i, j);
-- 組は、クラスの半分以上が重なる 2 つ。一方のクラスをもう一方がすべて持てば「はい」
CREATE TABLE 重なりの組 AS SELECT g.i, g.j, iif(g.本 = min(x.長さ, y.長さ), 1, 0) 含む
  FROM (SELECT i, j, count(*) 本, count(DISTINCT c) 同じ FROM 重なり GROUP BY i, j) g JOIN 数 x ON x.順 = g.i JOIN 数 y ON y.順 = g.j
  WHERE g.本 * 2 >= x.種類 + y.種類 - g.同じ AND NOT EXISTS (SELECT 1 FROM 仕組みの組 s WHERE s.i = g.i AND s.j = g.j);
CREATE TABLE 組 AS SELECT row_number() OVER (ORDER BY p.タグ, t.i, t.j) 番, t.i, t.j, t.答え, t.理由
  FROM (SELECT i, j, 'はい' 答え, '部品の仕組みのタグが同じで、種類の属性かクラスだけが違う' 理由 FROM 仕組みの組
    UNION ALL SELECT i, j, iif(含む, 'はい', '決まらない'), iif(含む, '一方のクラスを、もう一方がすべて持つ', '一部のクラスだけが同じ') FROM 重なりの組) t
  JOIN 部品 p ON p.順 = t.i;
-- まとまりは、答えが「はい」の組でつながる部品の集まり。組を 1 本ずつ足して、片方の根を、もう片方の根に付け替える
CREATE TABLE 根表(id INTEGER PRIMARY KEY, 根 INTEGER);
INSERT INTO 根表 SELECT DISTINCT id, id FROM 部品;
CREATE INDEX 根索 ON 根表(根);
CREATE TABLE 辺(a INTEGER, b INTEGER);
CREATE TRIGGER 連結 AFTER INSERT ON 辺 WHEN (SELECT 根 FROM 根表 WHERE id = NEW.a) <> (SELECT 根 FROM 根表 WHERE id = NEW.b)
BEGIN
  UPDATE 根表 SET 根 = (SELECT 根 FROM 根表 WHERE id = NEW.a) WHERE 根 = (SELECT 根 FROM 根表 WHERE id = NEW.b);
END;
INSERT INTO 辺 SELECT x.id, y.id FROM 組 JOIN 部品 x ON x.順 = 組.i JOIN 部品 y ON y.順 = 組.j WHERE 組.答え = 'はい' ORDER BY 組.番;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '組', (SELECT json_group_array(json_array(i, j, json((SELECT json_group_array(c ORDER BY 位置) FROM 重なり r WHERE r.i = 組.i AND r.j = 組.j)), 答え, 理由) ORDER BY 番) FROM 組)
  UNION ALL SELECT 'まとまり', (SELECT json_group_array(json(v) ORDER BY 先) FROM (SELECT min(p.順) 先, json_group_array(p.順 ORDER BY p.順) v FROM 部品 p JOIN 根表 n ON n.id = p.id GROUP BY n.根))
  UNION ALL SELECT 'なぜ', json_quote('一部のクラスだけが同じで、同じ部品の変種かが決まらない')
  UNION ALL SELECT '人が渡すもの', json_quote('同じ部品としてまとめるか、別の部品とするかの決定');
