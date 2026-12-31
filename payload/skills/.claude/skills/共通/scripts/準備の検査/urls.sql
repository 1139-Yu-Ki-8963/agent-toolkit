-- urls <テストケースの JSON か -> <準備情報.json> [仕組み]: テストのファイルは、その行の始まりの画面の URL と、総合の手順の途中で開いてよい URL(その手順の注記の下だけ)と、
-- clearState か credentials.user のあとのログインの画面だけを開く。lib/auth.setup.e2e.ts は、ログインの画面とログインのあとの最初の画面だけを開く。ほかの部品は、どの URL も開かない。
-- 読む部品は、相対のパス(根の中の、テストのファイルでない物)と、node: と e2e と @e2e-dev/web だけ。違反は、ファイルの 1 行に 1 つだけ出す。「仕組み」は、同じ違反の行を 1 回だけ出す
-- 先に: 前.sql
-- 先に: 表の形.sql
-- 先に: urlsのコード.sql
-- 先に: ../決まり/画面を開く呼び出し.sql
-- 先に: urlsの材料.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'urls' AS 名, CASE WHEN EXISTS (SELECT 1 FROM 引数 WHERE v = '仕組み') THEN '上の行が挙げたファイルの URL を開く呼び出しを、cases/<工程>/ と試しのファイルは前提条件の「画面:」の URL だけを開き、lib/ は auth.setup だけが準備情報の ログイン.urls の URL を開く形に直す' ELSE '上の行が挙げたファイルの URL を開く呼び出しを、前提条件の「画面:」の URL 1 つだけの形に直す' END AS 直し方;
CREATE TABLE 開 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '開く';
INSERT INTO 誤り SELECT 0, j ->> '$."誤り"', 2 FROM 開 WHERE j ->> '$."誤り"' IS NOT NULL;
CREATE TABLE 群 AS SELECT x.key AS g, x.value ->> '$."訳"' AS 訳, x.value AS o FROM 開, json_each(開.j, '$."群"') x;
CREATE TABLE 開行 AS SELECT g, x.value ->> '$.ID' AS 件, x.value AS o FROM 群, json_each(群.o, '$."行"') x;
CREATE TABLE 開ファ AS SELECT g, x.key AS f, x.value ->> '$."道"' AS 道, x.value AS o, (x.value ->> '$."道"') = (開.j ->> '$."認証"') AS 認 FROM 開, 群, json_each(群.o, '$."ファイル"') x;
CREATE TABLE 呼 AS SELECT g, f, 道, 認, c.key AS n, c.value ->> '$."行"' AS 行, c.value ->> '$.url' AS u, c.value ->> '$."字"' AS 字, c.value ->> '$.ID' AS 件, c.value ->> '$."手順"' AS 手, c.value ->> '$."入り直す"' AS 直
  FROM 開ファ, json_each(o, '$."開く"') c;
-- 開いてよい URL。並びは、違反の行に出す順
CREATE TABLE 許(g INTEGER, 件 TEXT, 手 INTEGER, 順 INTEGER, u TEXT);
INSERT INTO 許 SELECT g, 件, NULL, x.key, x.value FROM 開行, json_each(o, '$."始"') x;
INSERT INTO 許 SELECT g, 件, x.value ->> '$.no', 1000 + x.key, x.value ->> '$.url' FROM 開行, json_each(o, '$."途"') x;
INSERT INTO 許 SELECT g, '(認証)', NULL, n, u FROM 群, (SELECT 0 AS n, j ->> '$."入口".login' AS u FROM 開 UNION ALL SELECT 1, j ->> '$."入口".home' FROM 開) WHERE u <> '';
-- URL の比べ方。origin を外し、クエリをキーの順に並べる。型の :<名前> は、/ ? # & = を含まない 1 字以上に当てる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない
CREATE TABLE URL(u TEXT PRIMARY KEY);
CREATE VIEW URLの形 AS
  WITH a AS (SELECT u, 刈る(u) AS t, coalesce(全部の語('^[A-Za-z][A-Za-z0-9+.-]*://[^/?#]*', 刈る(u)) ->> 0, '') AS o FROM URL),
    b AS (SELECT u, lower(o) AS 源, CASE WHEN length(t) = length(o) THEN '/' ELSE substr(t, length(o) + 1) END AS r FROM a),
    c AS (SELECT u, 源, CASE WHEN instr(r, '#') THEN substr(r, 1, instr(r, '#') - 1) ELSE r END AS p, CASE WHEN instr(r, '#') THEN substr(r, instr(r, '#')) ELSE '' END AS h FROM b),
    d AS (SELECT u, 源, h, CASE WHEN instr(p, '?') THEN substr(p, 1, instr(p, '?') - 1) ELSE p END AS p, CASE WHEN instr(p, '?') THEN substr(p, instr(p, '?') + 1) ELSE '' END AS q FROM c),
    e AS (SELECT u, 源, p || coalesce((SELECT '?' || group_concat(value, '&' ORDER BY 分ける(value, '=') ->> 0, key) FROM json_each(分ける(q, '&')) WHERE value <> ''), '') || h AS 正 FROM d)
  SELECT u, 源, 正, '^' || (SELECT group_concat(CASE WHEN key % 2 THEN '[^/?#&=]+' ELSE 逃がす(value) END, '' ORDER BY key) FROM json_each(分ける(正, '(:[A-Za-z_][A-Za-z0-9_]*)'))) || '$' AS 型 FROM e;
INSERT OR IGNORE INTO URL SELECT u FROM 許 UNION SELECT u FROM 呼 WHERE u IS NOT NULL UNION SELECT j ->> '$."入口".login' FROM 開 WHERE j ->> '$."入口".login' IS NOT NULL;
CREATE TABLE 正 AS SELECT * FROM URLの形;
CREATE TABLE 呼許 AS SELECT 呼.g, 呼.f, 呼.n, 許.順, 許.u FROM 呼 JOIN 許 ON 許.g = 呼.g AND 許.件 = CASE WHEN 認 THEN '(認証)' ELSE 呼.件 END AND (許.手 IS NULL OR 許.手 = 呼.手);
CREATE TABLE 悪い呼び AS SELECT g, f, n, 行, 道 || ':' || 行 || ': ' || 字 || '(' || CASE WHEN 認 THEN 'auth.setup が開いてよい URL: ' WHEN 件 IS NOT NULL THEN 件 || ' が開いてよい URL: ' ELSE 'テストケースの ID を持たない部品は URL を開かない' END
    || CASE WHEN 認 OR 件 IS NOT NULL THEN coalesce((SELECT group_concat(k.u, '、' ORDER BY 順) FROM 呼許 k WHERE k.g = 呼.g AND k.f = 呼.f AND k.n = 呼.n), 'なし') ELSE '' END || ')' AS 文
  FROM 呼 WHERE NOT coalesce((SELECT max((a.源 = '' OR a.源 = b.源) AND a.正 REGEXP b.型) FROM 正 a, (SELECT k.u FROM 呼許 k WHERE k.g = 呼.g AND k.f = 呼.f AND k.n = 呼.n UNION SELECT j ->> '$."入口".login' FROM 開 WHERE 直 AND 件 IS NOT NULL) k JOIN 正 b ON b.u = k.u WHERE a.u = 呼.u), 0);
CREATE TABLE 悪い部品 AS SELECT g, f, x.key AS n, 道 || ':' || (x.value ->> '$."行"') || ': ' || CASE
    WHEN x.value ->> '$."部品"' IS NULL THEN (x.value ->> '$."字"') || CASE WHEN x.value ->> '$."字"' GLOB 'createRequire*' THEN '(createRequire で部品を読まない)' ELSE '(読む部品のパスが文字列のリテラルでない)' END
    ELSE 'import ' || (x.value ->> '$."部品"') || CASE WHEN 先 IS NULL THEN '(パッケージは node: と e2e と @e2e-dev/web だけを読み、ほかは ' || 根 || ' の中の相対のパスで読む)'
      WHEN instr(先, '/') = 0 AND 先 NOT GLOB '..*' THEN '(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)' WHEN NOT 中 THEN '(' || 根 || ' の外の部品を読まない)' ELSE '(テストのファイルを部品として読まない)' END END AS 文
  FROM (SELECT g, f, 道, x.*, x.value ->> '$."先"' AS 先, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j, '$."根"')) AS 根,
      EXISTS (SELECT 1 FROM json_each(j, '$."根"') r WHERE (x.value ->> '$."先"') = r.value OR substr(x.value ->> '$."先"', 1, length(r.value) + 1) = r.value || '/') AS 中 FROM 開ファ, 開, json_each(o, '$."読む"') x) x
  WHERE NOT x.value ->> '$."許す"' AND NOT (先 IS NOT NULL AND 中 AND NOT 先 REGEXP '\.e2e(\.[a-z]+)?$');
-- 群ごとの違反の行。段は、準備情報の欄の抜け、ファイルごとの(工程の決まらない試し、呼び出し、読む部品)の順
CREATE TABLE 違(g INTEGER, f INTEGER, 段 INTEGER, n INTEGER, 文 TEXT);
INSERT INTO 違 SELECT g, -1, 0, k.key, '準備情報.json に、ログイン.urls.' || k.value || ' の値がない' FROM 開, 群, json_each('["loginUrl","homeUrl"]') k WHERE json_type(j, '$."入口".' || CASE k.key WHEN 0 THEN 'login' ELSE 'home' END) IS NULL;
INSERT INTO 違 SELECT g, f, 0, 0, 道 || ': ' || (j ->> '$."決まらない"') FROM 開ファ, 開 WHERE o ->> '$."工程が決まらない"';
INSERT INTO 違 SELECT g, f, 1, n, 文 FROM 悪い呼び a WHERE NOT EXISTS (SELECT 1 FROM 悪い呼び b WHERE b.g = a.g AND b.f = a.f AND b.行 = a.行 AND b.n < a.n);
INSERT INTO 違 SELECT g, f, 2, n, 文 FROM 悪い部品;
-- 場所のファイルが指す JSON を読めない訳は、その群に違反があるときだけ、先に出す
INSERT INTO 違 SELECT g, -2, 0, 0, 訳 FROM 群 WHERE 訳 IS NOT NULL AND g IN (SELECT g FROM 違);
CREATE TABLE 並(順 INTEGER PRIMARY KEY, 文 TEXT);
INSERT INTO 並(文) SELECT 文 FROM 違 ORDER BY g, f, 段, n;
INSERT INTO 外れ SELECT 文 FROM 並 WHERE NOT (SELECT coalesce(j ->> '$."重ねない"', 0) FROM 開) OR 順 IN (SELECT min(順) FROM 並 GROUP BY 文) ORDER BY 順;
