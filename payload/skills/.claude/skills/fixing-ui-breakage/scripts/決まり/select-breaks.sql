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
