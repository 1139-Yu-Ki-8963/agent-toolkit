-- step 4-1 で、画面ごとに開ける権限のグループを決める材料として、準備情報の権限のグループとその出典、利用者、画面のパスかそこから作った鍵を持つ文書の行(前後 2 行、当たった鍵、見出しと識別子をたどったつながりの行つき。画面ごとに 20 行、つながりは 1 行に 30 行まで)を、一時フォルダの 権限の材料.json に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/権限の材料.sql 動作:=材料 プロジェクト:=<アプリのリポジトリ> e2e:=<e2e のフォルダ> 一時:=<一時フォルダ> 画面1:=<画面のパス> 画面2:=…
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けないか、形のファイルに合わない
-- 読めないフォルダ: {"終了":2,"理由":"e2e/lib/users.mjs か、アプリのリポジトリの文書を読めない({道}: {コード})。","次":"e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> 'プロジェクト' 案件, v ->> '一時' 一時, 読み解く(全文(道(v ->> 'e2e', 'info/準備情報.json'))) 情報, ifnull(v ->> 'プロジェクト', '') = '' OR ifnull(v ->> 'e2e', '') = '' OR ifnull(v ->> '一時', '') = '' OR v ->> '画面1' IS NULL OR v ->> '余り' IS NOT NULL 誤 FROM (SELECT json_group_object(名前, 値) v FROM 値);
CREATE TABLE 権限 AS SELECT key i, value v FROM 引, json_each(情報, '$.categories.アカウント.roles');
CREATE TABLE 欄 AS SELECT key i, value v, value ->> 'name' 名 FROM 引, json_each(情報, '$.categories.画面.facts');
-- 公開のパスの頭。終わりに「/」があってもなくても、同じ頭として扱う
CREATE TABLE 頭 AS SELECT ifnull((SELECT iif(substr(h, -1) = '/', substr(h, 1, length(h) - 1), h) FROM (SELECT iif(json_type(v, '$.value') = 'text' AND v ->> 'value' <> 'なし', v ->> 'value', '') h FROM 欄 WHERE 名 = '公開パスの頭' ORDER BY i LIMIT 1)), '') h;
-- 準備情報の欄の名前は調べた人が付けるので、「道筋」か「ルート」を持つ名前を、画面の道筋の定義とみなす
CREATE TABLE 道筋 AS SELECT row_number() OVER (ORDER BY 順, t.key) n, t.value t FROM (SELECT min(欄.i * 1000 + e.key) 順, e.value ->> '$.source.file' f FROM 欄, json_each(v, '$.evidence') e WHERE regexp('道筋|ルート', 名) AND 名 <> '公開パスの頭' AND ifnull(e.value ->> '$.source.file', '') <> '' GROUP BY f), 引,
  json_each(分ける(全文(CASE WHEN ファイルか(道(案件, f)) THEN 道(案件, f) WHEN ファイルか(道(案件, 'e2e/' || f)) THEN 道(案件, 'e2e/' || f) END), '\r?\n')) t;
CREATE TABLE 画面 AS SELECT CAST(substr(名前, 3) AS INTEGER) s, 値 p, CASE WHEN h <> '' AND (値 = h OR substr(値, 1, length(h) + 1) = h || '/') THEN ifnull(nullif(substr(値, length(h) + 1), ''), '/') ELSE 値 END 素 FROM 値, 頭 WHERE regexp('^画面\d+$', 名前);
-- 探す鍵。道筋の定義の行からは、引用符で囲んだページとファイルの名前を、文書での書き方に合わせて、拡張子と相対パスの頭を除いて取り出す。「/」も拡張子もない語は、道具の設定の値と見分けられないので除く
CREATE TABLE 鍵 AS SELECT s, 1 類, 0 順, '画面のパス' 種類, p 値 FROM 画面 UNION ALL SELECT s, 2, 0, '公開のパスの頭を除いたパス', 素 FROM 画面 WHERE 素 <> p;
INSERT INTO 鍵 SELECT s, 3, min(順), '道筋の定義の名前', 値 FROM (SELECT s, n * 10000 + w.key * 2 + b.key 順, b.value 値 FROM (SELECT s, 素, n, t FROM 画面, 道筋 WHERE instr(t, 素) > 0), json_each(全部の語('[''"`]([^''"`\s]+)[''"`]', t)) w, json_each(全部の語('^(?:\.{1,2}/)*(?:@/)?(.*?)(?:\.[A-Za-z0-9]+)?$', w.value)) x, json_each(json_array(x.value, 全部の語('[^/]*$', x.value) ->> 0)) b
  WHERE w.value NOT IN (素, '/') AND regexp('[A-Za-z0-9]', w.value) AND regexp('/|\.[A-Za-z0-9]+$', w.value) AND x.value NOT IN ('', iif(substr(素, 1, 1) = '/', substr(素, 2), 素)) AND b.value <> '') GROUP BY s, 値;
INSERT INTO 鍵 SELECT s, 4, min(順), '最後の語をそろえた鍵', w FROM (SELECT s, 類 * 1000000000 + 順 順, (SELECT group_concat(value, '') FROM json_each(分ける(lower(全部の語('([^/]+?)(?:\.[A-Za-z0-9]+)?/*$', 値) ->> 0), '[^a-z0-9]+'))) w FROM 鍵) WHERE w <> '' GROUP BY s, w;
-- 語の鍵は、英字の大文字と小文字、「_」と「-」を区別せずに、1 語の全体と比べる
CREATE TABLE 探し AS SELECT *, iif(類 = 4, '(?:^|[^a-z0-9_-])[_-]*' || (SELECT group_concat(value, '[_-]*' ORDER BY key) FROM json_each(分ける(値, ''))) || '[_-]*(?:$|[^a-z0-9_-])', NULL) 式 FROM 鍵 WHERE 類 = 4 OR 値 <> '/';
-- 利用者は、ID とパスワードを読み出さずに、名前と権限のグループだけを読む
CREATE TABLE 利用者 AS SELECT ifnull(j ->> '誤り', iif(フォルダか(案件), NULL, 案件 || ' がない')) 誤り, (SELECT json_group_array(json('{' || concat_ws(',', '"名前":' || (value -> 'name'), '"権限のグループ":' || (value -> 'role')) || '}') ORDER BY key) FROM json_each(j, '$.行')) v
  FROM (SELECT 案件, モジュールの欄(道((SELECT 値 FROM 値 WHERE 名前 = 'e2e'), 'lib/users.mjs'), '["loginUsers","users"]', '["name","role"]') j FROM 引 WHERE NOT 誤);
-- 文が読める形式の文書だけを、除くフォルダに入らずに、パスの順に集める
CREATE TABLE 文書 AS WITH RECURSIVE 下(p) AS (SELECT value FROM 引, json_each(一覧(案件, 0)) WHERE NOT 誤 UNION ALL SELECT 下.p || '/' || x.value FROM 引, 下, json_each(iif(名前(下.p) NOT IN ('node_modules', '.git', 'dist', 'build', 'design-inventory-results', 'vendor', '.next', 'work') AND フォルダか(道(案件, 下.p)) AND NOT リンクか(道(案件, 下.p)), 一覧(道(案件, 下.p), 0), '[]')) x)
  SELECT row_number() OVER (ORDER BY p) d, p f, 字コードの全文(道(案件, p)) t FROM 下, 引 WHERE regexp('\.(md|mdx|txt|adoc|rst)$', lower(p)) AND NOT (フォルダか(道(案件, p)) AND NOT リンクか(道(案件, p)));
CREATE TABLE 文 AS SELECT row_number() OVER (ORDER BY d, key) - 1 n, f, key + 1 行, value t FROM 文書, json_each(分ける(文書.t, '\r?\n')) WHERE 文書.t IS NOT NULL;
CREATE UNIQUE INDEX 文の番 ON 文(n);
CREATE TABLE 当 AS SELECT s, n, 類, 順, 種類, 値 FROM 文, 探し WHERE 刈る(t) <> '' AND iif(類 = 4, regexp(式, lower(t)), instr(t, 値) > 0);
CREATE TABLE 候 AS SELECT row_number() OVER () c, * FROM (SELECT *, row_number() OVER (PARTITION BY s ORDER BY n) 位 FROM (SELECT DISTINCT s, n FROM 当)) WHERE 位 <= 20;
-- 識別子は、コード表記の 1 語、「_」か「:」でつないだ語、見出しか表の欄の頭にある「-」でつないだ語。「-」でつないだ語を文の中からも拾うと、普通の英単語が識別子になる
CREATE TABLE 識 AS SELECT DISTINCT n, w.value v FROM 文, json_each(json_array('`([^`\s/]{2,})`', '(?<![\w/.-])[A-Za-z][A-Za-z0-9]*(?:[_:][A-Za-z0-9]+)+(?![\w/-])', '(?:^\s*(?:#{1,6}|={1,6})\s+|\|\s*)([A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+)(?=\s*(?:\||$|[(（]))')) r, json_each(全部の語(r.value, t)) w WHERE EXISTS(SELECT 1 FROM 候) AND regexp('[A-Za-z]', w.value);
CREATE INDEX 識の行 ON 識(n, v);
CREATE INDEX 識の語 ON 識(v, n);
-- 定は、識別子の意味を決める行(識別子を 1 つだけ持つ、表の行か箇条書きの行)。群は、権限のグループの名前を持つ行。深は、見出しの階層
CREATE TABLE 性 AS SELECT n, f, 数, 数 = 1 AND regexp('^\s*(\||[-*]\s)', t) 定, EXISTS(SELECT 1 FROM 権限 WHERE v ->> 'name' <> '' AND instr(t, v ->> 'name') > 0) 群, length(全部の語('^\s*(#{1,6}|={1,6})\s', t) ->> 0) 深 FROM (SELECT n, f, t, (SELECT count(*) FROM 識 WHERE 識.n = 文.n) 数 FROM 文 WHERE EXISTS(SELECT 1 FROM 候));
CREATE UNIQUE INDEX 性の番 ON 性(n);
CREATE INDEX 性の見出し ON 性(f, n) WHERE 深 IS NOT NULL;
-- 行の上にある見出しのうち、階層が浅くなる物を近い方から見て、識別子を持つ最初の見出し(なければ、いちばん近い見出し)
CREATE TABLE 親 AS SELECT c, 候.n, (SELECT max(h.n) FROM 性 h WHERE h.f = x.f AND h.n < x.n AND h.深 IS NOT NULL) 近, (SELECT max(h.n) FROM 性 h WHERE h.f = x.f AND h.n < x.n AND h.深 IS NOT NULL AND h.数 > 0 AND NOT EXISTS(SELECT 1 FROM 性 j WHERE j.f = x.f AND j.n > h.n AND j.n < x.n AND j.深 <= h.深)) 識親 FROM 候 JOIN 性 x USING (n);
CREATE TABLE 上 AS SELECT c, n, min(順) 順 FROM (SELECT c, ifnull(識親, 近) n, 1 順 FROM 親 UNION ALL SELECT c, 近, 2 FROM 親 JOIN 性 ON 性.n = 近 AND 群 UNION ALL SELECT c, 親.n - 1, 3 FROM 親 JOIN 性 x ON x.n = 親.n JOIN 性 y ON y.n = 親.n - 1 AND y.f = x.f AND y.群) WHERE n IS NOT NULL GROUP BY c, n;
CREATE TABLE 源 AS SELECT DISTINCT c, v FROM 親 JOIN 識 ON 識.n IN (親.n, ifnull(識親, 近));
CREATE UNIQUE INDEX 源の鍵 ON 源(c, v);
CREATE TABLE 起 AS SELECT c, n, EXISTS(SELECT 1 FROM 識 WHERE 識.n = x.n AND v NOT IN (SELECT v FROM 源 WHERE 源.c = x.c)) 他有 FROM (SELECT DISTINCT c, n FROM 源 JOIN 識 USING (v)) x;
CREATE TABLE 他 AS SELECT DISTINCT c, v FROM 起 JOIN 識 USING (n) WHERE 他有 AND NOT EXISTS(SELECT 1 FROM 源 WHERE 源.c = 起.c AND 源.v = 識.v);
-- 1 段目は、元の識別子を、ほかの識別子か権限のグループに結び付ける行。2 段目は、それらの識別子の意味を決める行。両方に当たる行は、意味を決める行だけを 2 段目にする
CREATE TABLE 段 AS SELECT c, n, 段, row_number() OVER (PARTITION BY c, 段 ORDER BY n) 位, count(*) OVER (PARTITION BY c, 段) 数 FROM (SELECT c, n, CASE WHEN 起 AND 定 THEN 2 WHEN 起 AND (他有 OR 群) THEN 1 WHEN 他 AND (定 OR 群) THEN 2 END 段 FROM (SELECT c, n, max(起) 起, max(他有) 他有, max(他) 他 FROM (SELECT c, n, 1 起, 他有, 0 他 FROM 起 UNION ALL SELECT c, n, 0, 0, 1 FROM 他 JOIN 識 USING (v)) GROUP BY c, n) JOIN 性 USING (n)
  WHERE (c, n) NOT IN (SELECT c, n FROM 候 UNION ALL SELECT c, n FROM 上)) WHERE 段 IS NOT NULL;
-- 1 段目だけで上限が埋まると、識別子を権限のグループに結び付ける 2 段目の行が落ちるので、残りの枠の半分を 2 段目に取り、余った枠は互いに使う
CREATE TABLE 枠 AS SELECT c, 残, min(二, max(残 / 2, 残 - 一)) 二枠 FROM (SELECT c, 30 - (SELECT count(*) FROM 上 WHERE 上.c = 候.c) 残, ifnull((SELECT max(数) FROM 段 WHERE 段.c = 候.c AND 段 = 1), 0) 一, ifnull((SELECT max(数) FROM 段 WHERE 段.c = 候.c AND 段 = 2), 0) 二 FROM 候);
CREATE TABLE つな AS SELECT c, n, 順 FROM 上 UNION ALL SELECT c, n, 段 * 1000 + 位 FROM 段 JOIN 枠 USING (c) WHERE 位 <= iif(段 = 1, 残 - 二枠, 二枠);
CREATE INDEX つなの鍵 ON つな(c);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/権限の材料.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/権限の材料.sql" 動作:=材料 プロジェクト:="<アプリのリポジトリ>" e2e:="<e2e/ のフォルダ>" 一時:="<一時フォルダのパス>" 画面1:="<画面のパス>" 画面2:="<画面のパス>"… の形で、もう一度実行する。', 2 FROM 引 WHERE 誤
  UNION ALL SELECT '利用者', 'e2e/lib/users.mjs か、アプリのリポジトリの文書を読めない(' || ifnull(誤り, (SELECT f FROM 文書 WHERE t IS NULL ORDER BY d LIMIT 1)) || ')。', 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。', 2 FROM 利用者 WHERE 誤り IS NOT NULL OR EXISTS(SELECT 1 FROM 文書 WHERE t IS NULL)
  UNION ALL SELECT '準備情報', 'e2e/info/準備情報.json を読めない。', 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。', 2 FROM 引 WHERE 情報 IS NULL
  UNION ALL SELECT '一時', 一時 || ' がないので、権限の材料.json を書けない。', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', 2 FROM 引 WHERE NOT フォルダか(一時);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', つなぐ(一時, '権限の材料.json'), '形', '../references/権限の材料.schema.json', 'json', json_object(
    '権限のグループ', json((SELECT json_group_array(json_object('名前', v ->> 'name', '説明', ifnull(v ->> 'description', ''), '出典', json((SELECT json_group_array(json_object('ファイル', value ->> '$.source.file', '行', value -> '$.source.line') ORDER BY key) FROM json_each(v, '$.evidence') WHERE ifnull(value ->> '$.source.file', '') <> ''))) ORDER BY i) FROM 権限)),
    '利用者', json((SELECT json(v) FROM 利用者)),
    '画面ごとの候補の行', json((SELECT json_group_array(json_object('画面のパス', p, '候補', json(o)) ORDER BY s) FROM (SELECT p, s, (SELECT json_group_array(json(w) ORDER BY 位) FROM (SELECT 位, json_object('ファイル', f, '行', 行, '引用', t,
      '前後の行', json((SELECT json_group_array(t ORDER BY n) FROM 文 y WHERE y.n BETWEEN x.n - 2 AND x.n + 2 AND y.f = x.f)),
      '当たった鍵', json((SELECT json_group_array(json_object('種類', 種類, '値', 値) ORDER BY 類, 順) FROM 当 WHERE 当.s = 候.s AND 当.n = x.n)),
      'つながりの行', json((SELECT json_group_array(json_object('ファイル', z.f, '行', z.行, '引用', z.t) ORDER BY 順) FROM つな JOIN 文 z USING (n) WHERE つな.c = 候.c))) w FROM 候 JOIN 文 x USING (n) WHERE 候.s = 画面.s)) o FROM 画面)))))) FROM 引
  UNION ALL SELECT '表示', json_array(json_object('権限のグループの数', (SELECT count(*) FROM 権限), '利用者の数', (SELECT json_array_length(v) FROM 利用者), '候補の行の数', (SELECT count(*) FROM 候)) || '')
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイルに合わない({最初})。', '次', 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度依頼する。', '終了', 2);
