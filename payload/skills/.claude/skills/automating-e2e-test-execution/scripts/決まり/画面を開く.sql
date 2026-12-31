-- 画面を開く呼び出しと読む部品のパスの合否。決まり/準備の検査.sql と 決まり/静的な確かめ.sql が「先に」で読む。入力は、e2e-facts.mjs の openInput が作る事実「開く」と、共通の 決まり/画面を開く呼び出し.sql の表 原、開呼、読部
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
