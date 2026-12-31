-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ select-breaks-返事.sql
-- 行 select-breaks(決まり/e2eを動かす.json)の、返事を読む前後の計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- results があるときは、直すところの件数(人が決める指摘でない件数)と、件数を数えられない指摘があるときの文(壊れ。ないときは null)
-- got があるときは、返事を読んだ結果の chosen(番号と候補の名前の組の並び)と、番号ごとの候補の名前の組の並び(pairs)を、番号を欄の名前にした形にする。同じ番号は後の組を使う
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW r AS SELECT CAST(e.key AS INTEGER) AS i, e.type AS t, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS x FROM v, json_each(v.j) e WHERE v.名 = 'results';
CREATE VIEW 壊れ(i, 文) AS SELECT i, CASE
    WHEN t = 'null' THEN 'Cannot read properties of null (reading ''properties'')'
    WHEN json_type(x, '$.properties') IS NULL THEN 'Cannot read properties of undefined (reading ''decision_needed'')'
    WHEN json_type(x, '$.properties') = 'null' THEN 'Cannot read properties of null (reading ''decision_needed'')' END FROM r;
CREATE VIEW 組(名, k, 番号, 中) AS SELECT v.名, CAST(e.key AS INTEGER), e.value ->> '$[0]', e.value -> '$[1]'
  FROM v, json_each(CASE v.名 WHEN 'got' THEN v.j -> '$.chosen' ELSE v.j END) e WHERE v.名 IN ('got', 'pairs');
CREATE VIEW 欄(名, j) AS SELECT 名, json_group_object(番号, json(中)) FROM 組 WHERE (名, k) IN (SELECT 名, max(k) FROM 組 GROUP BY 名, 番号) GROUP BY 名;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
-- JavaScript の真偽と同じく、欄がないか、null、false、0、空の字の指摘を数える
INSERT INTO 出力 SELECT '件数', count(*) FILTER (WHERE json_type(x, '$.properties.decision_needed') IS NULL OR json_type(x, '$.properties.decision_needed') IN ('null', 'false')
    OR (json_type(x, '$.properties.decision_needed') IN ('integer', 'real') AND x ->> '$.properties.decision_needed' = 0)
    OR (json_type(x, '$.properties.decision_needed') = 'text' AND json_quote(x ->> '$.properties.decision_needed') = '""'))
  FROM r WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'results');
INSERT INTO 出力 SELECT '壊れ', json_quote((SELECT 文 FROM 壊れ WHERE 文 IS NOT NULL ORDER BY i LIMIT 1)) FROM v WHERE 名 = 'results';
-- 直す番号は重ねず、初めて出た順にする。直さない番号も重ねず、順は初めの組、理由は後の組を使う
CREATE VIEW 直す(j) AS SELECT json_group_array(n ORDER BY k) FROM (SELECT e.value AS n, min(e.key) AS k FROM v, json_each(v.j -> '$.fix') e WHERE v.名 = 'got' GROUP BY e.value);
CREATE VIEW 直さない組(k, n, 組) AS SELECT e.key, e.value ->> '$[0]', e.value FROM v, json_each(v.j -> '$.skip') e WHERE v.名 = 'got';
CREATE VIEW 直さない(j) AS SELECT json_group_array(json(s.組) ORDER BY g.初) FROM (SELECT min(k) AS 初, max(k) AS 後 FROM 直さない組 GROUP BY n) g JOIN 直さない組 s ON s.k = g.後;
INSERT INTO 出力 SELECT 'reply', json_set(j, '$.fix', json((SELECT j FROM 直す)), '$.skip', json((SELECT j FROM 直さない)), '$.chosen', json(ifnull((SELECT j FROM 欄 WHERE 名 = 'got'), '{}'))) FROM v WHERE 名 = 'got';
INSERT INTO 出力 SELECT 'labels', ifnull((SELECT j FROM 欄 WHERE 名 = 'pairs'), '{}') FROM v WHERE 名 = 'pairs';
-- ■ select-breaks-道.sql
-- 行 select-breaks(決まり/e2eを動かす.json)の、引数と道の計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- rest があるときは、旗と値の組(opt。旗でない語か、値のない旗があるときは null)
-- sarif があるときは、指摘の配列を持つか(hasResults)、一覧の絶対の道(file)、DESIGN.md の道(designPath。引数にないときは null)と、プロジェクトのフォルダ(project)。
-- 崩れの一覧の場所のパスは、点検を実行したフォルダからの相対パスなので、一覧の置き場(レポートの置き場)からそのフォルダを求める。求まらないときは null。置き場が絶対の道のときは、実行した場所
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW 語(i, w) AS SELECT CAST(e.key AS INTEGER), e.value FROM json_each((SELECT j FROM v WHERE 名 = 'rest')) e;
CREATE VIEW 組(i, 旗, 値) AS SELECT a.i, a.w, b.w FROM 語 a LEFT JOIN 語 b ON b.i = a.i + 1 WHERE a.i % 2 = 0;
CREATE VIEW 入(file, place, sep) AS SELECT 解く((SELECT j ->> '$' FROM v WHERE 名 = 'list')), j ->> '$.runs[0].properties.レポートの置き場', substr(道('a', 'b'), 2, 1) FROM v WHERE 名 = 'sarif';
-- 末尾の区切り文字の違いで同じ場所が別の場所にならないように、区切りを除く
CREATE VIEW 尾(t, 絶対) AS SELECT sep || rtrim(道(place, ''), '/\'), つなぐ('甲', place) = つなぐ('乙', place) FROM 入;
CREATE VIEW 上(n, d) AS WITH RECURSIVE u(n, d) AS (SELECT 0, 親(file) FROM 入 UNION ALL SELECT n + 1, 親(d) FROM u WHERE 親(d) <> d) SELECT n, d FROM u WHERE 親(d) <> d;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'opt', CASE WHEN EXISTS (SELECT 1 FROM 組 WHERE 旗 NOT IN ('--design', '--screen') OR ifnull(値, '') = '') THEN 'null'
    ELSE json_object('design', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--design' ORDER BY i DESC LIMIT 1), ''), 'screen', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--screen' ORDER BY i DESC LIMIT 1), '')) END
  FROM v WHERE 名 = 'rest';
INSERT INTO 出力 SELECT 'hasResults', iif(json_type(j, '$.runs[0].results') IS 'array', 'true', 'false') FROM v WHERE 名 = 'sarif';
INSERT INTO 出力 SELECT 'file', json_quote(file) FROM 入;
INSERT INTO 出力 SELECT 'designPath', json_quote(解く(nullif((SELECT j ->> '$.design' FROM v WHERE 名 = 'opt'), ''))) FROM 入;
INSERT INTO 出力 SELECT 'project', json_quote(CASE WHEN 絶対 THEN 解く('.')
    ELSE (SELECT ifnull(nullif(substr(d, 1, length(d) - length(t)), ''), sep) FROM 上 WHERE length(d) >= length(t) AND substr(d, length(d) - length(t) + 1) = t ORDER BY n LIMIT 1) END) FROM 入, 尾;
-- ■ select-breaks.sql
-- 返事を読んだ結果と崩れの指摘の一覧から、直す指摘の中身、直さない指摘、人が決める件を分ける。返事が使えないときは、出力「止め」に入れる
CREATE VIEW in_(名前, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW rep AS SELECT j FROM in_ WHERE 名前 = 'reply';
CREATE VIEW r AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '$.properties.number' AS n, j.value AS x FROM json_each((SELECT j FROM in_ WHERE 名前 = 'results')) j;
-- 同じ番号が 2 件あるときは、順は最初の件、中身は後の件を使う
CREATE VIEW byn AS SELECT g.i, g.n, k.x FROM (SELECT min(i) AS i, max(i) AS last, n FROM r GROUP BY n) g JOIN r k ON k.i = g.last;
CREATE VIEW kept AS SELECT j.value ->> '$.指紋' AS print FROM json_each((SELECT j FROM in_ WHERE 名前 = 'kept'), '$.記録') j WHERE j.value ->> '$.部品の名前' IS (SELECT j ->> '$.部品の名前' FROM in_ WHERE 名前 = 'props');
CREATE VIEW b AS SELECT i, n, x, EXISTS(SELECT 1 FROM kept WHERE kept.print IS x ->> '$.partialFingerprints."uiBreakage/v1"') AS skipped FROM byn;
CREATE VIEW asked AS SELECT CAST(f.key AS INTEGER) AS o, f.value AS n FROM rep, json_each(rep.j, '$.fix') f;
CREATE VIEW sk AS SELECT CAST(s.key AS INTEGER) AS o, s.value ->> '$[0]' AS n, s.value ->> '$[1]' AS reason FROM rep, json_each(rep.j, '$.skip') s;
CREATE VIEW fix(o, n) AS SELECT o, n FROM asked UNION ALL
  SELECT 1000000 + b.i, b.n FROM b, rep WHERE rep.j ->> '$.all' AND b.n NOT IN (SELECT n FROM sk) AND NOT b.skipped AND b.n NOT IN (SELECT n FROM asked);
CREATE VIEW unknown AS SELECT o, n FROM (SELECT o, n FROM fix UNION ALL SELECT 2000000 + o, n FROM sk) WHERE n NOT IN (SELECT n FROM byn);
CREATE VIEW why(o, t) AS
  SELECT 1, '一覧にない番号: ' || group_concat(n, '、' ORDER BY o) FROM unknown HAVING count(*) > 0
  UNION ALL SELECT 2, '読み取れない返事: ' || group_concat(v.value, '、' ORDER BY v.key) FROM rep, json_each(rep.j, '$.bad') v HAVING count(*) > 0;
CREATE VIEW c AS SELECT b.n, b.x, ifnull(rep.j ->> ('$.chosen."' || b.n || '"'), iif(b.x ->> '$.properties.decision_needed' AND rep.j ->> '$.recommended', '勧める候補', '')) AS raw,
    ifnull((SELECT j ->> ('$."' || b.n || '"') FROM in_ WHERE 名前 = 'places'), '[]') AS places
  FROM rep, b WHERE b.n IN (SELECT n FROM fix);
CREATE VIEW picked AS SELECT n, x, places, raw,
    CASE WHEN x ->> '$.properties.decision_needed' AND raw GLOB '候補 [0-9]*' AND substr(raw, 4) NOT GLOB '*[^0-9]*'
      THEN ifnull((SELECT j -> ('$."' || n || '"') ->> ('$[' || (CAST(substr(raw, 4) AS INTEGER) - 1) || ']') FROM in_ WHERE 名前 = 'labels' AND CAST(substr(raw, 4) AS INTEGER) > 0), '') END AS label FROM c;
CREATE VIEW d AS SELECT n, x, places, CASE WHEN label IS NULL THEN raw ELSE raw || ': ' || label END AS chosen FROM picked;
CREATE VIEW k AS SELECT n, x, places, chosen, CASE WHEN x ->> '$.properties.decision_needed' AND chosen = '' THEN '未選択'
    WHEN EXISTS(SELECT 1 FROM json_each(places) w WHERE w.value ->> 'line' = 0) THEN '行がない' ELSE '直す' END AS kind FROM d;
CREATE VIEW item AS SELECT n, json_object('number', n, 'name', json(x -> '$.properties.呼び名'), 'kind', x ->> '$.ruleId', 'weight', json(x -> '$.properties.重さ'),
    'problem', x ->> '$.message.text', 'actual', json(x -> '$.properties.実際の表示'),
    'expected', json(iif(ifnull(x ->> '$.properties.after_look', '') <> '', x -> '$.properties.after_look', json_quote('「' || (x ->> '$.message.text') || '」の崩れがなくなる'))),
    'how', json(x -> '$.properties.直し方'), 'candidates', json(x -> '$.properties.候補'), 'recommend', json(x -> '$.properties.勧め'),
    'chosen', chosen, 'element', json(x -> '$.properties.要素'), 'places', json(places)) AS j FROM k WHERE kind = '直す';
CREATE VIEW human AS SELECT n, json_object('number', n, 'name', json(x -> '$.properties.呼び名'), 'problem', x ->> '$.message.text',
    'reason', iif(kind = '未選択', '見せ方の候補が選ばれていない', '直す場所の行が、今のファイルにない(点検のあとに変わった)'),
    'candidates', iif(kind = '未選択', ifnull(x ->> '$.properties.候補', 'null') || '。勧める候補: ' || ifnull(x ->> '$.properties.勧め', 'null'), '点検し直してから直す')) AS j FROM k WHERE kind <> '直す';
CREATE VIEW skip AS SELECT s.n, json_object('number', s.n, 'reason', iif(ifnull(s.reason, '') = '', 'ユーザーの返事に理由がない', s.reason),
    'fingerprint', b.x ->> '$.partialFingerprints."uiBreakage/v1"', 'kind', b.x ->> '$.ruleId', 'problem', b.x ->> '$.message.text') AS j FROM sk s JOIN b ON b.n = s.n;
CREATE VIEW bad_pick AS SELECT n, raw, x ->> '$.properties.候補' AS cand FROM picked WHERE label = '' ORDER BY n LIMIT 1;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT '止め', json_quote(CASE
    WHEN ifnull(j ->> '$.stale', '') <> '' THEN '古い'
    WHEN EXISTS(SELECT 1 FROM unknown) OR json_array_length(j, '$.bad') > 0 OR (NOT EXISTS(SELECT 1 FROM fix) AND NOT EXISTS(SELECT 1 FROM sk)) THEN '返事'
    WHEN EXISTS(SELECT 1 FROM bad_pick) THEN '候補' END) FROM rep;
INSERT INTO 出力 SELECT '理由', json_quote(CASE WHEN ifnull(j ->> '$.stale', '') <> '' THEN (j ->> '$.stale') || '。'
    ELSE '返事から、直す番号も直さない番号も決められない(' || ifnull((SELECT group_concat(t, '。' ORDER BY o) FROM why), '番号がない') || ')。' END) FROM rep;
INSERT INTO 出力 SELECT '候補の理由', json_quote((SELECT n || ' の' || raw || ' がない(候補: ' || cand || ')。' FROM bad_pick));
INSERT INTO 出力 SELECT 'contents', json_group_array(json(iif((SELECT j ->> '$' FROM in_ WHERE 名前 = 'screen') <> '', json_insert(j, '$.url', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'screen')), j))) FROM (SELECT j FROM item ORDER BY n);
INSERT INTO 出力 SELECT 'out', json_object('list', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'file'), 'project', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'project'),
    'part', json((SELECT j -> '$.部品の名前' FROM in_ WHERE 名前 = 'props')), 'design', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'design'),
    'fix', json((SELECT json_group_array(n) FROM (SELECT n FROM item ORDER BY n))),
    'skip', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM skip ORDER BY n))),
    'human', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM human ORDER BY n))),
    'left', json((SELECT json_group_array(n) FROM (SELECT b.n FROM b, rep WHERE rep.j ->> '$.all' AND b.n NOT IN (SELECT n FROM asked) AND b.n NOT IN (SELECT n FROM sk) AND b.skipped ORDER BY b.i))),
    'embedded', json((SELECT json_group_array(json_object('path', json(e.value -> '$.パス'), 'own', json(iif(e.value ->> '$.種類' IS '書き換え', 'false', 'true')),
        'pieces', json((SELECT json_group_array(json(p.value -> '$.後')) FROM json_each(e.value, '$.断片') p)))) FROM in_, json_each(in_.j, '$.組み込み') e WHERE in_.名前 = 'props')));
