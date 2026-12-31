-- 目的: シナリオのスキルの、情報の項目と決めごとの JSON から、言葉の一覧と、その言葉を選択肢に持つ入力の定義と直しの形のファイルを作るか、今の 3 ファイルと比べる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/言葉の一覧.sql [シナリオ:=<シナリオのスキルのフォルダ>] [すること:=比べる](比べるは、書かずに今の 3 ファイルと同じかだけを見る)。run.mjs は、一覧が古くないかを、judgeSync で動かして知らせる
-- 読むもの: シナリオのスキルの「シナリオに要る情報の項目.json」と「テストの決めごと.json」(assets に無ければ、前の版の置き場の references。決めごとは無くてもよい)、このスキルの assets/表示の名前.json と、書くものの 3 ファイル、references の形のファイル
-- 書くもの: assets/言葉の一覧.json、../共通/references/入力の定義.schema.json、references/直し.schema.json(形のファイルは、選択肢の並びだけを替える)
-- 終了コード: 0 は書けた(同じだった)。1 は表示の名前の不足か、形の外れか、食い違い。2 は引数か読み込みの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 所(自, シ) AS SELECT v.値, つなぐ(v.値, ifnull((SELECT 値 FROM 値 WHERE 名前 = 'シナリオ'), '../designing-business-flow-test-scenarios')) FROM 値 v WHERE 名前 = 'スキルのフォルダ';
-- 元の 2 つと表示の名前を、形に合うときだけ読む
CREATE TABLE 元 AS SELECT 名, 置き場, 道, 形の外れ(自 || '/references/' || 名 || '.schema.json', 道) AS 形 FROM (
  SELECT 自, 名, iif(ファイルか(シ || '/assets/' || 名 || '.json'), 'assets', 'references') AS 置き場, シ || '/' || iif(ファイルか(シ || '/assets/' || 名 || '.json'), 'assets', 'references') || '/' || 名 || '.json' AS 道 FROM 所, (SELECT 'シナリオに要る情報の項目' AS 名 UNION ALL SELECT 'テストの決めごと')
  UNION ALL SELECT 自, '表示の名前', 'assets', 自 || '/assets/表示の名前.json' FROM 所) WHERE ファイルか(道);
CREATE VIEW 中身(名, j) AS SELECT 名, 読み解く(replace(全文(道), char(65279), '')) FROM 元 WHERE 形 ->> 'code' = 0;
CREATE TABLE 工程 AS SELECT column1 AS n, column2 AS 工程 FROM (VALUES (1, '結合'), (2, '総合'));
CREATE TABLE 項目 AS SELECT row_number() OVER (ORDER BY n, e.key) AS 番, n, 工程, e.value ->> '項目' AS 名, e.value ->> '何に使うか' AS 文, e.value ->> '出どころの区分' AS 種 FROM 工程, 中身, json_each(j -> 工程 -> '項目') e WHERE 中身.名 = 'シナリオに要る情報の項目';
CREATE TABLE 決め AS SELECT row_number() OVER (ORDER BY n, e.key) AS 番, n, 工程, e.value ->> '決めごと' AS 名, e.value -> '既定' AS 既定, e.value -> '選べる値' AS 値 FROM 工程, 中身, json_each(j -> 工程) e WHERE 中身.名 = 'テストの決めごと';
-- 同じ使いみちの文は 1 件だけが持ち、求める情報の項目は、その番号で指す。行は、文がある元のファイルの行
CREATE TABLE 使いみち AS SELECT row_number() OVER (ORDER BY min(番)) AS 番, 文, (SELECT min(l.key) + 1 FROM 元, json_each(分ける(全文(道), '\n')) l WHERE 元.名 = 'シナリオに要る情報の項目' AND instr(l.value, json_quote(文))) AS 行 FROM 項目 GROUP BY 文;
CREATE TABLE 種類 AS SELECT min(番) AS 番, 種 FROM 項目 GROUP BY 種;
CREATE VIEW 表示(j) AS SELECT j FROM 中身 WHERE 名 = '表示の名前';
CREATE TABLE 言葉 AS SELECT json_object('工程', json((SELECT json_group_array(工程 ORDER BY n) FROM 工程)),
  '求める情報', json((SELECT json_group_object(工程, json(a)) FROM (SELECT 工程, (SELECT json_group_array(json_object('識別', 工程 || '/' || NFC(trim(名)), '番号', printf('I%03d', 項目.番), '名前', 名, '表示の名前', (SELECT value FROM 表示, json_each(j, '$.求める情報') WHERE key = 名), '使いみちの番号', printf('U%03d', u.番)) ORDER BY 項目.番) FROM 項目 JOIN 使いみち u USING (文) WHERE 項目.n = 工程.n) AS a FROM 工程 ORDER BY n))),
  '使いみちの文', json((SELECT json_group_array(json_object('識別', '使いみち/' || substr(sha256(NFC(文)), 1, 12), '番号', printf('U%03d', 番), '文', 文, 'ファイル', 名前(シ) || '/' || 置き場 || '/' || 名 || '.json', '行', 行) ORDER BY 番) FROM 使いみち, 元, 所 WHERE 名 = 'シナリオに要る情報の項目')),
  '決めごと', json((SELECT json_group_object(工程, json(a)) FROM (SELECT 工程, (SELECT json_group_array(json_object('識別', 工程 || '/' || NFC(trim(名)), '番号', printf('R%03d', 番), '名前', 名, '既定', json(既定), '選べる値', json(値)) ORDER BY 番) FROM 決め WHERE 決め.n = 工程.n) AS a FROM 工程 ORDER BY n))),
  '決めごとの取得元', iif(EXISTS(SELECT 1 FROM 元 WHERE 名 = 'テストの決めごと'), 'テストの決めごと.json', 'なし'),
  '資料の種類', json((SELECT json_group_array(種 ORDER BY 番) FROM 種類)),
  'チャットで渡す情報', json((SELECT json_group_array(json_patch(json_object('識別', 'チャット/' || NFC(trim(value ->> '情報')), '番号', printf('C%03d', key + 1)), value) ORDER BY key) FROM 表示, json_each(j, '$.チャットで渡す情報')))) AS w;
-- 形のファイルの選択肢。値がないときは、空でない文字列とする
CREATE VIEW 選び(欄, 工程, 値) AS SELECT '情報', 工程, json_group_array(DISTINCT 名 ORDER BY 番) FROM 項目 GROUP BY 工程 UNION ALL SELECT '決めごと', 工程, json_group_array(DISTINCT 名 ORDER BY 番) FROM 決め GROUP BY 工程
  UNION ALL SELECT '決め', 工程, json_group_array(v ORDER BY i) FROM (SELECT 工程, value AS v, min(番 * 100 + key) AS i FROM 決め, json_each(値) GROUP BY 工程, value) GROUP BY 工程 UNION ALL SELECT '種類', NULL, json_group_array(種 ORDER BY 番) FROM 種類 UNION ALL SELECT '工程', NULL, json_group_array(工程 ORDER BY n) FROM 工程;
CREATE TABLE 欄の形 AS SELECT 欄, 工程, json_object('enum', json(値)) AS 形 FROM 選び WHERE 工程 IS NOT NULL OR 欄 IN ('種類', '工程')
  UNION ALL SELECT 欄, '全部', json_object('enum', json((SELECT json_group_array(value ORDER BY i) FROM (SELECT e.value, min(n * 1000 + e.key) AS i FROM 選び s JOIN 工程 USING (工程), json_each(s.値) e WHERE s.欄 = 選び.欄 GROUP BY e.value)))) FROM 選び WHERE 工程 IS NOT NULL GROUP BY 欄;
INSERT INTO 欄の形 SELECT c, p, '{"type":"string","minLength":1}' FROM (SELECT '決めごと' AS c UNION ALL SELECT '決め'), (SELECT 工程 AS p FROM 工程 UNION ALL SELECT '全部') WHERE NOT EXISTS(SELECT 1 FROM 欄の形 k WHERE k.欄 = c AND k.工程 = p);
CREATE TABLE 先 AS SELECT 1 AS n, 自 || '/assets/言葉の一覧.json' AS 道, NULL AS 前 FROM 所 UNION ALL SELECT n, 自 || '/references/' || f || '.schema.json', 読み解く(全文(自 || '/references/' || f || '.schema.json')) FROM 所, (SELECT 2 AS n, '入力の定義' AS f UNION ALL SELECT 3, '直し');
CREATE TABLE 替える AS SELECT n, row_number() OVER (PARTITION BY n) AS i, 場所, 形 FROM (
  SELECT 2 AS n, '$.properties.チャットで渡す情報.items.properties.情報' AS 場所, json_object('enum', json((SELECT json_group_array(DISTINCT value ->> '情報' ORDER BY key) FROM 表示, json_each(j, '$.チャットで渡す情報')))) AS 形
  UNION ALL SELECT 2, '$.properties.資料のフォルダ.properties', json_group_object(種, json('{"type":"string","minLength":1}') ORDER BY 番) FROM 種類
  UNION ALL SELECT 2, '$.properties.' || iif(欄 = '情報', '資料との対応', 'テストの決めごと') || '.properties.' || 工程 || '.items.properties.' || iif(欄 = '決め', '値', 欄), 形 FROM 欄の形 WHERE 工程 <> '全部'
  UNION ALL SELECT 2, '$.properties.資料との対応.properties.' || 工程.工程 || '.items.properties.資料.items.properties.種類', 形 FROM 欄の形, 工程 WHERE 欄 = '種類'
  -- 種類を消す直しは、受け付けない種類の名前も消せるように、名前を限らない
  UNION ALL SELECT 3, '$.items.oneOf[' || o.key || '].properties.' || p.key || iif(p.value ->> 'anyOf' IS NULL, '', '.anyOf[1]'), 形 FROM 先, json_each(前, '$.items.oneOf') o, json_each(o.value, '$.properties') p JOIN 欄の形 ON 欄 = p.key AND ifnull(工程, '全部') = '全部' WHERE 先.n = 3 AND o.value ->> '$.properties.直し.const' <> '種類を消す');
CREATE TABLE 作る AS WITH RECURSIVE 順(n, i, j) AS (SELECT n, 0, 前 FROM 先 WHERE n > 1 UNION ALL SELECT 順.n, 順.i + 1, json_set(順.j, 場所, json(形)) FROM 順 JOIN 替える ON 替える.n = 順.n AND 替える.i = 順.i + 1)
  SELECT 先.n, 道, CASE 先.n WHEN 1 THEN (SELECT w FROM 言葉) ELSE (SELECT j FROM 順 WHERE 順.n = 先.n ORDER BY i DESC LIMIT 1) END AS j FROM 先;
CREATE VIEW 比べる AS SELECT 1 FROM 値 WHERE 名前 = 'すること' AND 値 = '比べる';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数の誤り: ' || 値, '[シナリオ:=<フォルダ>] [すること:=比べる] の形で実行する', 2 FROM 値 WHERE 名前 NOT IN ('スキルのフォルダ', 'シナリオ', 'すること') OR 名前 = 'すること' AND 値 <> '比べる'
  UNION ALL SELECT シ, '「シナリオに要る情報の項目.json」が、' || 名前(シ) || ' の assets/ にも references/ にも無い', 'シナリオのスキル designing-business-flow-test-scenarios を入れ直して、もう一度実行する', 2 FROM 所 WHERE NOT EXISTS(SELECT 1 FROM 元 WHERE 名 = 'シナリオに要る情報の項目')
  UNION ALL SELECT * FROM (SELECT 道, 名 || '.json が形に合わない: ' || (SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(形, '$.lines')), iif(名 = '表示の名前', 'assets/表示の名前.json を、外れのとおりに直す', 'シナリオのスキルのフォルダを確かめて、もう一度実行する'), iif(名 = '表示の名前' AND 形 ->> 'code' = 1, 1, 2) AS e FROM 元 WHERE 形 ->> 'code' <> 0 ORDER BY e DESC)
  UNION ALL SELECT '表示の名前', '表示の名前が無い項目があるので、一覧を作らない: ' || group_concat(名, '、' ORDER BY 番), 'assets/表示の名前.json に、この名前を足す', 1 FROM 項目, 表示 WHERE 名 NOT IN (SELECT key FROM json_each(j, '$.求める情報')) HAVING count(*) > 0
  UNION ALL SELECT '使いみちの文', '使いみちの文が、元のファイルの 1 行に見つからない: ' || 文, 'シナリオのスキルの、情報の項目の JSON を確かめる', 1 FROM 使いみち WHERE 行 IS NULL
  UNION ALL SELECT '形のファイル', group_concat(名前(道), '、' ORDER BY n) || ' がないか、JSON として読めない', 'スキルを入れ直してから、もう一度実行する', 1 FROM 先 WHERE n > 1 AND ifnull(json_type(前), '') <> 'object' HAVING count(*) > 0
  UNION ALL SELECT '食い違い', group_concat(名前(道), '、' ORDER BY n) || ' が、シナリオのスキルと食い違う', 'すること:=比べる を付けずに実行して作り直す', 1 FROM 作る WHERE EXISTS(SELECT 1 FROM 比べる) AND 読み解く(全文(道)) IS NOT json(j) HAVING count(*) > 0;
-- 元のファイルの置き場は、前の版のシナリオのスキルでは違うが、画面と定義に使う言葉は変わらないので、比べない
CREATE VIEW 知らせ(文) AS WITH 比べ(a) AS (SELECT w FROM 言葉 UNION ALL SELECT 読み解く(全文(道)) FROM 先 WHERE n = 1) SELECT '確かめていない: 言葉の一覧が、隣のシナリオのスキルと食い違う。node ../共通/scripts/shared/書き出す.mjs 決まり/言葉の一覧.sql で作り直す'
  WHERE (SELECT count(DISTINCT json_set(a, '$.使いみちの文', json((SELECT json_group_array(json_remove(value, '$.ファイル') ORDER BY key) FROM json_each(a, '$.使いみちの文'))))) FROM 比べ) <> 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '書く', json_group_array(json_patch(json_object('先', 道, 'json', json(j)), iif(n = 1, '{"形":"../references/言葉の一覧.schema.json"}', '{}')) ORDER BY n) FROM 作る WHERE NOT EXISTS(SELECT 1 FROM 比べる)
  UNION ALL SELECT '形の外れ', '{"理由":"作った言葉の一覧が形に合わないので、書かない({件数} 件。{最初})","次":"シナリオのスキルの、情報の項目と決めごとの JSON を確かめる","終了":1}'
  -- 改行や引用符を持つ文は、JSON の行の字と違うので、つながりの確かめで見つからない
  UNION ALL SELECT '後で中止', json_object('理由', '書いた言葉の一覧の使いみちの文が、元のファイルの行の字と違う: ' || group_concat(文, ' / ' ORDER BY 番), '次', 'シナリオのスキルの、情報の項目の JSON の文から、改行と引用符を除く', '終了', 1) FROM 使いみち WHERE json_quote(文) <> '"' || 文 || '"' AND NOT EXISTS(SELECT 1 FROM 比べる) HAVING count(*) > 0
  UNION ALL SELECT '表示', json_array(iif(EXISTS(SELECT 1 FROM 比べる), '言葉の一覧と形のファイルは、シナリオのスキルと同じ', '書いた: ' || group_concat(道, '、' ORDER BY n) || '(決めごとの取得元: ' || (SELECT w ->> '決めごとの取得元' FROM 言葉) || ')')) FROM 作る;
