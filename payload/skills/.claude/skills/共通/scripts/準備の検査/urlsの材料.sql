-- urls.sql の「先に」(表の形.sql と 決まり/画面を開く呼び出し.sql のあと): 工程ごとに、ファイルの画面を開く呼び出しと読む部品、テストケースの行の始まりの URL を、表「ファイル」の 開く に入れる。合否は urls.sql が決める
CREATE TABLE 材_情 AS SELECT 読み解く(全文(情道)) AS j FROM 材_引;
CREATE TABLE 材_元 AS SELECT 元, 読み解く(全文(元)) AS j, 元 IS '-' AND 他 = '仕組み' AS 全体 FROM 材_引;
-- 引数の工程のテストケースの JSON
INSERT INTO 表の元(名前, 道, 見出し) SELECT '元', 元, '-' FROM 材_引 WHERE 元 <> '-';
CREATE TABLE 材_誤り AS SELECT 順, 文 || '。直し方: ' || CASE WHEN 順 IN (1, 4) THEN 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)' ELSE '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' END AS 文 FROM (
  SELECT 0 AS 順, 'urls <テストケースの JSON か -> <準備情報.json> [仕組み]' AS 文 FROM 材_引 WHERE 元 IS NULL OR 情道 IS NULL
  UNION ALL SELECT 1, '読めない: ' || 情道 FROM 材_引 WHERE 全文(情道) IS NULL
  UNION ALL SELECT 2, 情道 || ': JSON でない' FROM 材_引, 材_情 WHERE j IS NULL
  UNION ALL SELECT 4, '読めない: ' || 道 FROM コード WHERE 本文 IS NULL
  UNION ALL SELECT 5, CASE WHEN 全文(元) IS NULL THEN '読めない: ' || 元 ELSE 元 || ' を JSON として読めない(' || JSONの誤り(元) || ')' END FROM 材_元 WHERE 元 <> '-' AND j IS NULL
  UNION ALL SELECT 6, 'テストケースの JSON の欄「工程」が空か、文字列でない: ' || 元 FROM 材_元 WHERE 元 <> '-' AND j IS NOT NULL AND (json_type(j, '$."工程"') IS NOT 'text' OR j ->> '$."工程"' = '')
  UNION ALL SELECT 7, 元 || ' に、見出し「-」の下の表がない' FROM 材_元 WHERE 元 <> '-' AND (SELECT 種 FROM 表の元 WHERE 名前 = '元') IS NULL)
  ORDER BY 順 LIMIT 1;
-- 群。cases/ の下の工程のうち、仕組みの全体では場所のファイルを持つもの、工程を指すときは場所のファイルが指す JSON を読めるほかの工程。最後に、引数の工程か -
CREATE TABLE 材_置 AS SELECT d.value AS 工程, 'cases/' || d.value || '/テストケースの場所.json' AS 場所 FROM json_each(一覧('cases', 0)) d, 材_元
  WHERE (全体 OR (材_元.元 <> '-' AND d.value IS NOT 材_元.j ->> '$."工程"')) AND 在るか('cases/' || d.value || '/テストケースの場所.json');
CREATE TABLE 材_先 AS SELECT 工程, 場所, 刈る(iif(json_type(j, '$."テストケースの JSON"') = 'text', j ->> '$."テストケースの JSON"')) AS 道 FROM (SELECT *, 読み解く(ltrim(全文(場所), char(65279))) AS j FROM 材_置);
INSERT INTO 表の元(名前, 道, 見出し) SELECT '工程:' || 工程, 道, '-' FROM 材_先 WHERE 道 <> '';
CREATE TABLE 材_群(g INTEGER PRIMARY KEY, 工程 TEXT, 表 TEXT, 訳 TEXT, 末 INTEGER);
INSERT INTO 材_群(工程, 表, 訳, 末) SELECT 工程, '工程:' || 工程,
    CASE WHEN e.j IS NULL OR ifnull(json_type(e.j, '$."テストケース"'), 'array') NOT IN ('array', 'null') THEN 場所 || ': テストケースの JSON を読めない(' || coalesce(JSONの誤り(p.道), JSONの誤り(場所), 'ファイルが読めないか、欄「テストケースの JSON」がないか、欄「テストケース」が配列でない') || ')' END, 0
  FROM 材_先 p LEFT JOIN 表の元 e ON e.名前 = '工程:' || p.工程, 材_元 WHERE 全体 OR e.種 IS NOT NULL ORDER BY 工程;
INSERT INTO 材_群(工程, 表, 訳, 末) SELECT iif(元 = '-', '-', j ->> '$."工程"'), iif(元 = '-', NULL, '元'), NULL, 1 FROM 材_元;
-- 行。全体のほかの工程の表は、欄「テストケース」を持つ JSON だけ。手順の区切りは空白にする
CREATE TABLE 材_行 AS SELECT g, 工程, k, ifnull(行 ->> '$.ID', '') AS id, ifnull(行 ->> '$."前提条件"', '') AS 前提, replace(ifnull(行 ->> '$."手順"', ''), '<br>', ' ') AS 手順, ifnull(行 ->> '$."準備"', '') AS 準備
  FROM 材_群 JOIN 表の行 r ON r.名前 = 材_群.表, 材_元 WHERE NOT 全体 OR r.種 = 'ケース';
CREATE TABLE 材_頭 AS SELECT ifnull((SELECT iif(json_type(f.value, '$.value') = 'text', 刈る(f.value ->> '$.value'), NULL) FROM 材_情, json_each(iif(json_type(j, '$.categories."画面".facts') = 'array', j -> '$.categories."画面".facts', '[]')) f
  WHERE f.type = 'object' AND f.value ->> '$.name' = '公開パスの頭' ORDER BY f.key LIMIT 1), 'なし') AS 頭;
CREATE TABLE 材_画面 AS SELECT 名, url, min(k) FROM (SELECT x.key AS k, 刈る(iif(json_type(x.value, '$.name') = 'text', x.value ->> '$.name', '')) AS 名, 刈る(iif(json_type(x.value, '$.url') = 'text', x.value ->> '$.url', '')) AS url
  FROM 材_情, json_each(iif(json_type(j, '$.categories."画面".caseScreens') = 'array', j -> '$.categories."画面".caseScreens', '[]')) x WHERE x.type = 'object') WHERE 名 <> '' AND url REGEXP '^(https?:\/\/|\/)' GROUP BY 名;
-- 行の始まりの URL(番号 NULL)と、総合の手順の中で開いてよい URL(番号は手順の番号)
CREATE TABLE 材_素(g INTEGER, k INTEGER, 番 INTEGER, 順 INTEGER, u TEXT);
CREATE TABLE 材_面 AS SELECT g, k, 手順, 準備, 刈る(ifnull(全部の語('画面: ([^。]+)。', 前提) ->> 0, '')) AS 面 FROM 材_行;
INSERT INTO 材_素 SELECT g, k, NULL, 0, u FROM (SELECT g, k, 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0) AS u FROM 材_面 WHERE 面 <> '' AND NOT 面 GLOB 'なし*') WHERE u REGEXP '^(https?:\/\/|\/)';
INSERT INTO 材_素 SELECT g, k, NULL, min(順), u FROM (
  SELECT g, k, x.key AS 順, 刈る(x.value) AS u FROM 材_面, json_each(全部の語('「([^」]*)」', 手順)) x WHERE 面 REGEXP '^なし[(（]外部:'
  UNION ALL SELECT g, k, 1000000 + x.key, x.value FROM 材_面, json_each(全部の語('URL: ([^。\s]+)。', 準備)) x WHERE 面 REGEXP '^なし[(（]外部:')
  WHERE u REGEXP '^(https?:\/\/|\/)' GROUP BY g, k, u;
CREATE TABLE 材_手順 AS SELECT g, k, CAST(x.value AS INTEGER) AS 番, 刈る(substr(x.value, instr(x.value, '. ') + 2)) AS 文, max(x.key) FROM 材_行, json_each(全部の語('(?:^|\s)(\d+\. [\s\S]*?)(?=\s\d+\. |$)', 手順)) x WHERE 工程 = '総合' GROUP BY g, k, 番;
INSERT INTO 材_素 SELECT g, k, 番, x.key, v.url FROM 材_手順, json_each(全部の語('「([^」]*)」', 文)) x JOIN 材_画面 v ON v.名 = 刈る(x.value) WHERE 番 > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(全部の語('「([^」]*)」', 文)) y WHERE y.key < x.key AND 刈る(y.value) = 刈る(x.value));
-- 公開パスの頭を付ける
CREATE TABLE 材_URL AS SELECT g, k, 番, 順, CASE WHEN 頭 REGEXP '^\/[^\s?#]*[^/\s?#]$' AND u GLOB '/*' AND NOT u GLOB '//*' AND u <> 頭 AND instr(u, 頭 || '/') <> 1 AND instr(u, 頭 || '?') <> 1 AND instr(u, 頭 || '#') <> 1 THEN 頭 || u ELSE u END AS u FROM 材_素, 材_頭;
-- ファイルの持ち主。試しのファイルは、名前の「<工程>-<ID>」か、中のテスト名「試し <工程>-<ID>」が 1 つの工程に決まるとき
CREATE TABLE 材_ファ AS SELECT f, 道, 親(道) AS 親, substr(道, length(親(道)) + 2) AS 名, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', substr(道, length(親(道)) + 2)) ->> 0 AS 余, 本文 FROM コード;
CREATE TABLE 材_試 AS SELECT f, iif(余 REGEXP '^(単体|結合|総合)-.', substr(余, 1, 2), NULL) AS 工程, iif(余 REGEXP '^(単体|結合|総合)-.', substr(余, 4), 余) AS id, 余, 本文 FROM 材_ファ WHERE 親 = 'work/.e2e/try-files' AND 余 IS NOT NULL;
UPDATE 材_試 SET 工程 = (SELECT iif(count(DISTINCT substr(x.value, 1, 2)) = 1, max(substr(x.value, 1, 2)), NULL) FROM json_each(全部の語('[''"`]試し ((?:単体|結合|総合)-[^\s''"`()]+)', 本文)) x WHERE substr(x.value, 4) = 余) WHERE 工程 IS NULL;
CREATE TABLE 材_属 AS SELECT a.f, coalesce((SELECT g FROM 材_群 WHERE NOT 末 AND (instr(a.道, 'cases/' || 工程 || '/') = 1 OR 工程 = t.工程) ORDER BY g LIMIT 1), (SELECT g FROM 材_群 WHERE 末)) AS g FROM 材_ファ a LEFT JOIN 材_試 t USING (f);
-- ファイルごとの、テストケースの ID
CREATE TABLE 材_自 AS SELECT z.f, z.g, q.工程, 'cases/' || q.工程 AS 置, coalesce(
    (SELECT id FROM 材_行 h WHERE h.g = z.g AND a.親 = 'cases/' || q.工程 AND a.名 REGEXP '^(?:' || 逃がす(q.工程) || '|試し)-' || 逃がす(h.id) || '\.e2e\.[a-z]+$' ORDER BY length(id) DESC LIMIT 1),
    (SELECT t.id FROM 材_試 t WHERE t.f = z.f AND t.工程 = q.工程 AND EXISTS (SELECT 1 FROM 材_行 h WHERE h.g = z.g AND h.id = t.id))) AS 自
  FROM 材_属 z JOIN 材_ファ a USING (f) JOIN 材_群 q USING (g);
-- 群「describe('[準備] <工程>-<ID>', …)」の括弧の範囲
CREATE TABLE 材_始 AS SELECT f, k, id, '(\bdescribe\s*\(\s*(?:''' || v || '''|"' || v || '"|`' || v || '`))' AS re FROM (
  SELECT z.f, h.k, h.id, '\[準備\] ' || 逃がす(z.工程) || '-' || 逃がす(h.id) AS v FROM 材_自 z JOIN 材_ファ a USING (f) JOIN 材_行 h ON h.g = z.g
  WHERE z.自 IS NULL AND a.親 = z.置 AND a.名 REGEXP '^準備の確かめ\.e2e\.[a-z]+$');
CREATE TABLE 材_区 AS SELECT f, id, p + instr(m, '(') - 1 AS 開 FROM (
  SELECT b.f, b.id, x.key AS n, x.value AS m, sum(length(x.value)) OVER (PARTITION BY b.f, b.k ORDER BY x.key) - length(x.value) AS p FROM 材_始 b JOIN 原 USING (f), json_each(分ける(原.s, b.re)) x) WHERE n % 2 = 1;
CREATE TABLE 材_範 AS SELECT f, id, 開, coalesce((SELECT min(c.p) + 1 FROM 深 o, 深 c WHERE o.f = 材_区.f AND o.p = 開 AND c.f = o.f AND c.p > o.p AND c.d = o.d - 1), (SELECT length(b) FROM 原 WHERE 原.f = 材_区.f)) AS 終 FROM 材_区;
CREATE TABLE 材_呼 AS SELECT c.f, c.位, c.行, c.url, c.字, coalesce(z.自, (SELECT id FROM 材_範 r WHERE r.f = c.f AND r.開 <= c.位 AND c.位 < r.終 ORDER BY r.開 LIMIT 1)) AS id FROM 開呼 c JOIN 材_自 z USING (f);
CREATE TABLE 材_呼ら AS SELECT c.f, json_group_array(json_object('行', c.行, 'url', c.url, '字', c.字, 'ID', c.id,
    '手順', CASE WHEN c.id <> '' THEN CAST(ifnull(全部の語('(?<![^\n])[ \t]*\/\/\s*(\d+)\.\s', substr(a.本文, 1, c.位)) ->> '$[#-1]', 0) AS INTEGER) ELSE 0 END,
    '入り直す', substr(原.b, 1, c.位) REGEXP '\b(clearState|credentials\s*\.\s*user)\s*\(') ORDER BY c.位) AS j FROM 材_呼 c JOIN 材_ファ a USING (f) JOIN 原 USING (f) GROUP BY c.f;
CREATE TABLE 材_読ら AS SELECT r.f, json_group_array(json_object('行', r.行, '部品', r.部品, '字', r.字, '許す', ifnull(r.部品 REGEXP '^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))', 0), '先', iif(r.部品 GLOB '.*', 道(a.親, r.部品), NULL)) ORDER BY r.位) AS j
  FROM 読部 r JOIN 材_ファ a USING (f) GROUP BY r.f;
CREATE TABLE 材_出 AS SELECT z.g, a.f, json_object('道', a.道, '工程が決まらない', a.親 = 'work/.e2e/try-files' AND a.余 IS NOT NULL AND (SELECT 工程 FROM 材_試 t WHERE t.f = a.f) IS NULL,
    '開く', json(ifnull(c.j, '[]')), '読む', json(ifnull(r.j, '[]'))) AS j FROM 材_属 z JOIN 材_ファ a USING (f) LEFT JOIN 材_呼ら c USING (f) LEFT JOIN 材_読ら r USING (f);
CREATE TABLE 材_行出 AS SELECT g, k, json_object('ID', id,
    '始', json((SELECT json_group_array(u ORDER BY 順) FROM 材_URL x WHERE x.g = h.g AND x.k = h.k AND 番 IS NULL)),
    '途', json((SELECT json_group_array(json_object('no', 番, 'url', u) ORDER BY 番, 順) FROM 材_URL x WHERE x.g = h.g AND x.k = h.k AND 番 IS NOT NULL))) AS j FROM 材_行 h;
-- 入口の URL。欄が字でないときは欄を置かず、「なし」は null
CREATE TABLE 材_入口 AS SELECT '{}' AS j;
UPDATE 材_入口 SET j = json_set(j, '$.login', (SELECT nullif(刈る(c.j ->> '$.categories."ログイン".urls.loginUrl.value'), 'なし') FROM 材_情 c)) WHERE (SELECT json_type(c.j, '$.categories."ログイン".urls.loginUrl.value') FROM 材_情 c) = 'text';
UPDATE 材_入口 SET j = json_set(j, '$.home', (SELECT nullif(刈る(c.j ->> '$.categories."ログイン".urls.homeUrl.value'), 'なし') FROM 材_情 c)) WHERE (SELECT json_type(c.j, '$.categories."ログイン".urls.homeUrl.value') FROM 材_情 c) = 'text';
INSERT INTO ファイル SELECT '開く', '(事実)', coalesce((SELECT json_object('誤り', 文) FROM 材_誤り), json_object(
  '入口', json((SELECT j FROM 材_入口)), '根', json_array('lib', 'cases', 'work/.e2e/try-files'), '認証', 'lib/auth.setup.e2e.ts',
  '決まらない', '試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)',
  '重ねない', (SELECT 全体 FROM 材_元),
  '群', json((SELECT json_group_array(json_object('工程', 工程, '訳', 訳,
      '行', json((SELECT json_group_array(json(j) ORDER BY k) FROM 材_行出 h WHERE h.g = q.g)),
      'ファイル', json((SELECT json_group_array(json(j) ORDER BY f) FROM 材_出 o WHERE o.g = q.g))) ORDER BY g) FROM 材_群 q))));
