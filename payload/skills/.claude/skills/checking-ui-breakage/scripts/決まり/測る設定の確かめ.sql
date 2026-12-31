-- 測る設定の値の確かめ。measure-breaks.js の check、validModes、configFrom、buildConfig、writeConfig、scopeOf、readFacts が、段を値で、確かめる値を事実(中身)で渡して judgeSync で動かす
-- 段: 設定({c: 測る設定, DB の道})、道({opt: 引数の名前と値の組})、対象({all: target.json の中身, 絶対: {base, root}})、書く先({確定: confirmed-input.json のパス, 中身: その中身})、
--   項目({t: measure, 除く: [読まない項目]})、書く前({dir, opt, protocol, 絶対: {file, state, page, root, db}})、
--   引数({名: --config の引数の名前の並び, 対: どの名前にも値があるか, 先: 書く先のフォルダの引数})、範囲({候補: 設定と run の scope})、測った事実の有無({dir, 在})、測った事実の形({runs: runs の型})
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 事(段 TEXT, f TEXT);
INSERT INTO 事 SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外(n INTEGER, 文 TEXT);

CREATE VIEW 字欄(欄) AS SELECT key FROM 事, json_each(f, '$.c') WHERE 段 = '設定' AND type = 'text' AND 刈る(value) <> '';
CREATE VIEW 設(c, db) AS SELECT f -> '$.c', f ->> '$."DB の道"' FROM 事 WHERE 段 = '設定';
INSERT INTO 外 SELECT 1, 'tools、outDir、values のどれかがない' FROM 設 WHERE (SELECT count(*) FROM 字欄 WHERE 欄 IN ('tools', 'outDir', 'values')) < 3;
INSERT INTO 外 SELECT 2, 'scope が空でない文字列でない' FROM 設 WHERE json_type(c, '$.scope') IS NOT NULL AND 'scope' NOT IN 字欄;
INSERT INTO 外 SELECT 3, 'api が、/ で始まる path を持つ url の設定でない' FROM 設 WHERE json_type(c, '$.api') IS NOT NULL
  AND NOT ifnull(json_type(c, '$.api.path') = 'text' AND regexp('^/[^?#\s]*$', c ->> '$.api.path') AND ifnull(json_type(c, '$.api.rows') = 'text', 1) AND 'url' IN 字欄, 0);
INSERT INTO 外 SELECT 4, 'storageState が空でない文字列でない' FROM 設 WHERE json_type(c, '$.storageState') IS NOT NULL AND 'storageState' NOT IN 字欄;
-- ブラウザの画面の大きさにできない値で測らないため
INSERT INTO 外 SELECT 5, 'actualWidth、maxWidth か height が整数でないか小さすぎる' FROM 設
  WHERE NOT ifnull(json_type(c, '$.actualWidth') = 'integer' AND c ->> '$.actualWidth' >= 320 AND json_type(c, '$.maxWidth') = 'integer' AND c ->> '$.maxWidth' >= 320 AND json_type(c, '$.height') = 'integer' AND c ->> '$.height' >= 200, 0);
INSERT INTO 外 SELECT 6, 'file が空でない文字列でない' FROM 設 WHERE json_type(c, '$.file') IS NOT NULL AND 'file' NOT IN 字欄;
INSERT INTO 外 SELECT 7, 'DB に入れる道の測る設定が、画面の名前 name も対象のファイルの名前 file も持たない' FROM 設 WHERE db AND NOT EXISTS (SELECT 1 FROM 字欄 WHERE 欄 IN ('url', 'page', 'name', 'file'));
INSERT INTO 外 SELECT 8, 'url と page のどちらか 1 つだけを持たない' FROM 設 WHERE NOT db AND ('url' IN 字欄) = ('page' IN 字欄);
INSERT INTO 外 SELECT 9, 'page を持つのに root がない' FROM 設 WHERE NOT db AND 'page' IN 字欄 AND 'root' NOT IN 字欄;

-- url、page、db のどれか 1 つの道。page は root と一緒、api は url と、storageState は api と、file は url と一緒
CREATE VIEW 引(o) AS SELECT f -> '$.opt' FROM 事 WHERE 段 IN ('道', '対象の道');
CREATE VIEW 道の良否(良) AS SELECT (json_type(o, '$."--url"') IS NOT NULL) + (json_type(o, '$."--page"') IS NOT NULL) + (json_type(o, '$."--db"') IS NOT NULL) = 1
  AND (json_type(o, '$."--page"') IS NULL) = (json_type(o, '$."--root"') IS NULL)
  AND NOT (json_type(o, '$."--api"') IS NOT NULL AND json_type(o, '$."--url"') IS NULL)
  AND NOT (json_type(o, '$."--storage-state"') IS NOT NULL AND json_type(o, '$."--api"') IS NULL)
  AND NOT (json_type(o, '$."--file"') IS NOT NULL AND json_type(o, '$."--url"') IS NULL) FROM 引;

INSERT INTO 外 SELECT 1, 'target.json がオブジェクトでない' FROM 事 WHERE 段 = '対象' AND json_type(f, '$.all') IS NOT 'object';
INSERT INTO 外 SELECT 2, 'target.json が、測る設定の値を持つ measure のオブジェクトを持たない' FROM 事 WHERE 段 = '対象' AND json_type(f, '$.all.measure') IS NOT 'object';
INSERT INTO 外 SELECT 3, 'target.json の measure が、worstCaseHtml と一緒に絶対パスの base と root を持たない' FROM 事 WHERE 段 = '対象' AND json_type(f, '$.all.measure.worstCaseHtml') = 'text' AND NOT (f ->> '$."絶対".base' AND f ->> '$."絶対".root');

INSERT INTO 外 SELECT 1, 'confirmed-input.json がない(' || (f ->> '$."確定"') || ')' FROM 事 WHERE 段 = '書く先' AND json_type(f, '$."中身"') IS NULL AND 実体(f ->> '$."確定"') IS NULL;
INSERT INTO 外 SELECT 2, 'confirmed-input.json の「書く先のパス」がない' FROM 事 WHERE 段 = '書く先' AND json_type(f, '$."中身"') IS NOT NULL
  AND NOT ifnull(json_type(f, '$."中身"."書く先のパス"') = 'text' AND f ->> '$."中身"."書く先のパス"' NOT IN ('', 'なし'), 0);

INSERT INTO 外 SELECT e.id, 'target.json の「' || e.key || '」が文字列か整数でない' FROM 事, json_each(f, '$.t') e
  WHERE 段 = '項目' AND e.key IN ('url', 'page', 'root', 'db', 'file', 'api', 'storageState', 'width', 'maxWidth', 'scope') AND e.key NOT IN (SELECT value FROM json_each(f, '$."除く"'))
    AND e.type NOT IN ('null', 'text', 'integer') AND NOT (e.type = 'real' AND e.value = CAST(e.value AS INTEGER));

-- 書く前: URL として読めないとき(protocol が null)は、url の道の確かめをしない(呼ぶ側が URL の誤りで止まる)
CREATE VIEW 前(dir, o, p, a) AS SELECT f ->> '$.dir', f -> '$.opt', f ->> '$.protocol', f -> '$."絶対"' FROM 事 WHERE 段 = '書く前';
INSERT INTO 外 SELECT 1, dir || ' がフォルダでない' FROM 前 WHERE NOT フォルダか(dir);
CREATE VIEW 通る(o, a) AS SELECT o, a FROM 前 WHERE json_type(o, '$."--url"') IS NULL OR p IS NOT NULL;
CREATE VIEW U(o, a) AS SELECT o, a FROM 通る WHERE json_type(o, '$."--url"') IS NOT NULL;
INSERT INTO 外 SELECT 2, '--url が http か https の URL でない' FROM 前 WHERE json_type(o, '$."--url"') IS NOT NULL AND p NOT IN ('http:', 'https:');
INSERT INTO 外 SELECT 3, '--file が絶対パスのファイルでない' FROM U WHERE json_type(o, '$."--file"') IS NOT NULL AND NOT (a ->> '$.file' AND ファイルか(o ->> '$."--file"'));
-- クエリのない、/ で始まる path だけを応答の待ち先にするため
INSERT INTO 外 SELECT 4, '--api が、/ で始まるクエリのない path でない' FROM U WHERE json_type(o, '$."--api"') IS NOT NULL AND NOT regexp('^/[^?#\s]*$', o ->> '$."--api"');
INSERT INTO 外 SELECT 5, '--storage-state が絶対パスのファイルでない' FROM U WHERE json_type(o, '$."--storage-state"') IS NOT NULL AND NOT (a ->> '$.state' AND ファイルか(o ->> '$."--storage-state"'));
CREATE VIEW G(o, a) AS SELECT o, a FROM 通る WHERE json_type(o, '$."--url"') IS NULL AND json_type(o, '$."--page"') IS NOT NULL;
INSERT INTO 外 SELECT 2, '--page と --root が絶対パスでない' FROM G WHERE NOT (a ->> '$.page' AND a ->> '$.root');
INSERT INTO 外 SELECT 3, '--root がフォルダでない' FROM G WHERE NOT フォルダか(o ->> '$."--root"');
INSERT INTO 外 SELECT 4, '--page がファイルでない' FROM G WHERE NOT ファイルか(o ->> '$."--page"');
CREATE VIEW 中(root, page) AS SELECT rtrim(実体(o ->> '$."--root"'), '/') || '/', 実体(o ->> '$."--page"') FROM G;
INSERT INTO 外 SELECT 5, '--page が --root の外にある' FROM 中 WHERE substr(page, 1, length(root)) <> root OR substr(page, length(root) + 1) = '' OR substr(page, length(root) + 1, 2) = '..';
CREATE VIEW D(o, a) AS SELECT o, a FROM 通る WHERE json_type(o, '$."--url"') IS NULL AND json_type(o, '$."--page"') IS NULL;
INSERT INTO 外 SELECT 2, '--db の対象が絶対パスのファイルでない' FROM D WHERE NOT ifnull(a ->> '$.db' AND 実体(o ->> '$."--db"') IS NOT NULL, 0);
INSERT INTO 外 SELECT 3, 'DB の道の対象がフォルダ' FROM D WHERE NOT ファイルか(o ->> '$."--db"');
INSERT INTO 外 SELECT 6, 'scope が空' FROM 通る WHERE json_type(o, '$."--scope"') IS NOT NULL AND 刈る(o ->> '$."--scope"') = '';
INSERT INTO 外 SELECT 7 + e.key, e.value || ' が整数でない' FROM 通る, json_each('["--width","--max-width"]') e
  WHERE json_type(o, '$."' || e.value || '"') IS NOT NULL AND NOT regexp('^\d+$', o ->> ('$."' || e.value || '"'));

-- --config の引数の組: 名前は決まった物で重ならず、どれも値を持ち、書く先のフォルダが -- で始まらない
CREATE VIEW 引数の良否(良) AS SELECT f ->> '$."対"' AND f ->> '$."先"' IS NOT NULL AND substr(f ->> '$."先"', 1, 2) <> '--'
  AND NOT EXISTS (SELECT 1 FROM json_each(f, '$."名"') WHERE value IS NULL OR value NOT IN ('--url', '--page', '--root', '--db', '--file', '--api', '--storage-state', '--width', '--max-width'))
  AND (SELECT count(*) = count(DISTINCT value) FROM json_each(f, '$."名"')) FROM 事 WHERE 段 = '引数';

-- 測った結果の点検する範囲は、空でない字を出た順に 1 つずつ数える
CREATE VIEW 範(順, 字) AS SELECT min(e.key), e.value FROM 事, json_each(f, '$."候補"') e WHERE 段 = '範囲' AND e.type = 'text' AND 刈る(e.value) <> '' GROUP BY e.value;
INSERT INTO 外 SELECT 1, '設定ごとに点検する範囲が違う(' || (SELECT group_concat(字, ' と ' ORDER BY 順) FROM 範) || ')' WHERE (SELECT count(*) FROM 範) > 1;

INSERT INTO 外 SELECT 1, (f ->> '$.dir') || ' に facts.json がない' FROM 事 WHERE 段 = '測った事実の有無' AND NOT f ->> '$."在"';
INSERT INTO 外 SELECT 1, 'facts.json が runs の配列を持たない' FROM 事 WHERE 段 = '測った事実の形' AND f ->> '$.runs' <> '[object Array]';

-- openPage: 状態の行の配列、開いた応答、ログインで移されていないか
INSERT INTO 外 SELECT 1, 'values.json の sets に ' || (f ->> '$.state') || ' の行の配列がない' FROM 事 WHERE 段 = '状態の行' AND NOT f ->> '$."在"';
INSERT INTO 外 SELECT 1, (f ->> '$.url') || ' を開けない(HTTP ' || (f ->> '$.status') || ')' FROM 事 WHERE 段 = '開いた応答' AND NOT f ->> '$."良"';
INSERT INTO 外 SELECT 1, 'ログインの状態で画面を開けない(' || (f ->> '$.url') || ' に移った)' FROM 事 WHERE 段 = '開いた先' AND NOT f ->> '$."同じ"';

-- capture: 測る設定の api と url、開いた応答、当たる応答、JSON、行の配列
INSERT INTO 外 SELECT 1, '測る設定に api がない(--config に --api を付けて書き直す)' FROM 事 WHERE 段 = '取得の設定' AND NOT f ->> '$."在"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' に当たる応答が ' || (f ->> '$."秒"') || ' 秒で来ない' FROM 事 WHERE 段 = '応答の到着' AND NOT f ->> '$."来た"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' の応答が HTTP ' || (f ->> '$.status') FROM 事 WHERE 段 = '応答の状態' AND NOT f ->> '$."良"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' の応答が JSON でない' FROM 事 WHERE 段 = '応答の形' AND NOT f ->> '$."読めた"';
INSERT INTO 外 SELECT 1, (f ->> '$.path') || ' の応答に、オブジェクトの配列がない(行が 1 件もないときも含む)' FROM 事 WHERE 段 = '応答の行の配列' AND NOT f ->> '$."在"';

-- withPages: api の設定は、行の配列の場所 rows を持つ
INSERT INTO 外 SELECT 1, '測る設定に api.rows がない(--capture を先に実行する)' FROM 事 WHERE 段 = '行の場所' AND f ->> '$."有"' AND f ->> '$."型"' <> 'string';

-- configFrom: target.json の項目の組
INSERT INTO 外 SELECT 1, 'target.json の項目の組が、--config の引数の組(url か page と root か db のどれか 1 つの道。api は url と、storageState は api と、file は url と一緒)でない'
  FROM 事 WHERE 段 = '対象の道' AND NOT ifnull((SELECT 良 FROM 道の良否), 0);

-- decide: 描けない文字があれば、崩れを決めない
INSERT INTO 外 SELECT 1, '描けない文字: ' || (f ->> '$."字"') FROM 事 WHERE 段 = '描けない文字' AND f ->> '$."数"' > 0;

-- decideScope: 点検用の行の値の文字を持つ要素が 1 つもなければ、描かれないとして止める
INSERT INTO 外 SELECT 1, '点検用のデータの画面が描かれない(' || iif(f ->> '$."誤りの数"' > 0, f ->> '$."誤り"', '点検用の行の値の文字が、ふだんの幅の画面に 1 つも出ていない') || ')' FROM 事 WHERE 段 = '点検用の描画' AND f ->> '$."数"' = 0;

-- 応答の形の外れは終了コード 2。ほかの段の終了コードは、呼ぶ側の使い方のまま
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, '', iif((SELECT 段 FROM 事) = '応答の形', 2, 1) FROM 外 ORDER BY n;
CREATE VIEW 出す物(名前, 中身) AS SELECT '道', iif(ifnull((SELECT 良 FROM 道の良否), 0), 'true', 'false')
  UNION ALL SELECT '引数', iif(ifnull((SELECT 良 FROM 引数の良否), 0), 'true', 'false')
  UNION ALL SELECT '範囲', json_quote((SELECT 字 FROM 範 ORDER BY 順 LIMIT 1));
