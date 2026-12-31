-- 元のテストケースの JSON の行ごとに、その行の始まりの画面の URL か、URL のない理由を、元の行の順に出す。工程が総合のときは、手順の途中で開いてよい URL の行も出す(step 3-1、3-16)
-- 入力は 始まりの工程:=<工程>。<e2e のフォルダ> をカレントのフォルダにして実行する。行は read-masked.mjs の決まりで伏せる
-- 先に: テストケースを読む.sql
-- 先に: ../../../共通/scripts/準備の検査/表の形.sql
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
-- 行の欄の形と、始まりの種類(url、external、api、undecided)は、表の形.sql に決めさせる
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
INSERT INTO 誤 SELECT 1, '呼び出しの誤り: 引数が <工程> の 1 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/始まりのURL.sql" 始まりの工程:=<工程> を、<e2e のフォルダ> をカレントのフォルダにして実行する' FROM 呼 WHERE NOT (名 AND 数);
INSERT INTO 誤 SELECT 2, j ->> '$."場所の誤り"', 'setting-up-e2e-test-data で、このテストケースの JSON のテスト準備をしてから、もう一度実行する' FROM b WHERE j ->> '$."場所の誤り"' IS NOT NULL;
INSERT INTO 誤 SELECT 3, j ->> '$."形の誤り"', 'designing-black-box-test-cases でテストケースの JSON を作り直す' FROM b WHERE j ->> '$."形の誤り"' IS NOT NULL;
-- 中止の表示の <工程> は、引数が工程の名前の形の 1 つだけのときに、その値で埋める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '始まりの URL', '始まりの URL を並べるスクリプトの呼び出しが誤っているか、場所のファイルか元の JSON を読めない(' || m || ')。',
    '場所のファイル `cases/' || CASE WHEN 名 AND 数 THEN s ELSE '<工程>' END || '/テストケースの場所.json` と、その欄が指す元の JSON があるかを確かめてから、もう一度依頼する。直し方: ' || 直, 2
  FROM 誤, 呼, a ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', coalesce((SELECT j -> '$."行"' FROM b), '[]');
