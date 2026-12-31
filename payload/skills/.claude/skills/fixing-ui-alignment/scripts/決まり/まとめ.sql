-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ select-misalignments-items.sql
-- 返事を読むための、選べる指摘の 2 つの一覧を作る。free は、閉じた件と前に直さないと決めたずれを除く。open は、閉じた件だけを除く(番号を名指しされたときに使う)
CREATE VIEW r AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS x FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'results')) j;
CREATE VIEW kept AS SELECT j.value ->> '$.指紋' AS print FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'kept'), '$.記録') j WHERE j.value ->> '$.画面のパス' IS (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'screen');
CREATE VIEW o AS SELECT i, x ->> '$.partialFingerprints."uiAlignment/v1"' AS print,
    ifnull(x ->> '$.properties.decision_needed', 0) <> 0 AND x -> '$.properties.選んだ案' = 'null' AS undecided, x
  FROM r WHERE NOT (x ->> '$.properties.状態' IS 'なくなった' OR ifnull(x ->> '$.properties.測れなかった', 0) NOT IN (0, ''));
CREATE VIEW item AS SELECT i, print, json_object('number', x ->> '$.properties.number', 'weight', '直す', 'decision_needed', json(iif(undecided, 'true', 'false')),
    'options', iif(undecided, json_array_length(x, '$.properties.候補'), 0), 'recommended', json(x -> '$.properties.勧め')) AS j FROM o;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'open', json_group_array(json(j)) FROM (SELECT j FROM item ORDER BY i);
INSERT INTO 出力 SELECT 'free', json_group_array(json(j)) FROM (SELECT j FROM item WHERE NOT EXISTS(SELECT 1 FROM kept WHERE kept.print IS item.print) ORDER BY i);
-- ■ select-misalignments-道.sql
-- 行 select-misalignments(決まり/e2eを動かす.json)の、引数と道の計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- rest があるときは、旗と値の組(opt。旗でない語か、値のない旗があるときは null)と、一覧の絶対の道(file)
-- props があるときは、一覧のフォルダ(listDir)、プロジェクトのフォルダ(project)、DESIGN.md の道(designPath。引数にも一覧にもないときは null)、一覧の版(version)
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW 語(i, w) AS SELECT CAST(e.key AS INTEGER), e.value FROM json_each((SELECT j FROM v WHERE 名 = 'rest')) e;
CREATE VIEW 組(i, 旗, 値) AS SELECT a.i, a.w, b.w FROM 語 a LEFT JOIN 語 b ON b.i = a.i + 1 WHERE a.i % 2 = 0;
CREATE VIEW 道(listDir, project, design) AS SELECT 親(f), nullif(o ->> '$.project', ''), nullif(o ->> '$.design', '')
  FROM (SELECT (SELECT j ->> '$' FROM v WHERE 名 = 'file') AS f, (SELECT j FROM v WHERE 名 = 'opt') AS o);
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'opt', CASE WHEN EXISTS (SELECT 1 FROM 組 WHERE 旗 NOT IN ('--design', '--project') OR ifnull(値, '') = '') THEN 'null'
    ELSE json_object('design', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--design' ORDER BY i DESC LIMIT 1), ''), 'project', ifnull((SELECT 値 FROM 組 WHERE 旗 = '--project' ORDER BY i DESC LIMIT 1), '')) END
  FROM v WHERE 名 = 'rest';
INSERT INTO 出力 SELECT 'file', json_quote(解く(j ->> '$')) FROM v WHERE 名 = 'list' AND EXISTS (SELECT 1 FROM v WHERE 名 = 'rest');
INSERT INTO 出力 SELECT 'listDir', json_quote(listDir) FROM 道 WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'props');
INSERT INTO 出力 SELECT 'project', json_quote(CASE WHEN project IS NOT NULL THEN 解く(project) ELSE つなぐ(listDir, p.j ->> '$.プロジェクトの場所') END) FROM 道, v p WHERE p.名 = 'props';
INSERT INTO 出力 SELECT 'designPath', json_quote(CASE WHEN design IS NOT NULL THEN 解く(design) WHEN ifnull(p.j ->> '$.DESIGNの場所', '') <> '' THEN つなぐ(listDir, p.j ->> '$.DESIGNの場所') END) FROM 道, v p WHERE p.名 = 'props';
INSERT INTO 出力 SELECT 'version', json_quote(ハッシュ((SELECT j ->> '$' FROM v WHERE 名 = 'file'))) FROM v WHERE 名 = 'props';
-- ■ select-misalignments.sql
-- 返事を読んだ結果と指摘の一覧から、直す指摘の中身、直さない指摘、人が決める件を分ける。返事が使えないときは、出力「止め」に理由と次にすることを入れる
CREATE VIEW in_(名前, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW got AS SELECT j FROM in_ WHERE 名前 = 'got';
CREATE VIEW r AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '$.properties.number' AS n, j.value AS x FROM json_each((SELECT j FROM in_ WHERE 名前 = 'results')) j;
CREATE VIEW byn AS SELECT n, x FROM r WHERE i = (SELECT max(k.i) FROM r k WHERE k.n = r.n);
CREATE VIEW closed AS SELECT n, CASE WHEN x ->> '$.properties.状態' IS 'なくなった' THEN '直っている' WHEN ifnull(x ->> '$.properties.測れなかった', 0) NOT IN (0, '') THEN '調べ直しで測れなかった' END AS why FROM byn;
CREATE VIEW kept AS SELECT j.value ->> '$.指紋' AS print FROM json_each((SELECT j FROM in_ WHERE 名前 = 'kept'), '$.記録') j WHERE j.value ->> '$.画面のパス' IS (SELECT j ->> '$' FROM in_ WHERE 名前 = 'screen');
CREATE VIEW unknown AS SELECT CAST(u.key AS INTEGER) AS i, u.value AS n FROM got, json_each(got.j, '$.unknown') u;
CREATE VIEW why(o, t) AS
  SELECT 1, '一覧にない番号: ' || group_concat(n, '、' ORDER BY i) FROM unknown WHERE n NOT IN (SELECT n FROM byn) HAVING count(*) > 0
  UNION ALL SELECT 2, group_concat(u.n || ' は' || ifnull(c.why, 'null'), '、' ORDER BY u.i) FROM unknown u JOIN closed c ON c.n = u.n HAVING count(*) > 0
  UNION ALL SELECT 3, '読み取れない返事: ' || group_concat(b.value, '、' ORDER BY b.key) FROM got, json_each(got.j, '$.bad') b HAVING count(*) > 0;
CREATE VIEW fix AS SELECT f.value ->> 'number' AS n, f.value ->> 'plan' AS plan FROM got, json_each(got.j, '$.fix') f;
CREATE VIEW places AS SELECT CAST(p.key AS INTEGER) AS n, p.value AS j FROM json_each((SELECT j FROM in_ WHERE 名前 = 'places')) p;
CREATE VIEW chosen AS SELECT f.n, b.x, ifnull(f.plan, b.x ->> '$.properties.選んだ案') AS c, ifnull(p.j, '[]') AS places,
    CASE WHEN ifnull(b.x ->> '$.properties.直せない理由', '') <> '' THEN '直せない'
         WHEN EXISTS(SELECT 1 FROM json_each(p.j) w WHERE w.value ->> 'line' = 0) THEN '行がない' ELSE '直す' END AS kind
  FROM fix f JOIN byn b ON b.n = f.n LEFT JOIN places p ON p.n = f.n;
CREATE VIEW human AS SELECT n, json_object('number', n, 'name', json(x -> '$.properties.呼び名'), 'problem', json(x -> '$.properties.実際の表示'),
    'reason', iif(kind = '直せない', x ->> '$.properties.直せない理由', '直す場所の行が、今のファイルにない(調べたあとに変わった)'),
    'candidates', json(iif(kind = '直せない', x -> '$.properties.直し方', json_quote('画面を調べ直してから直す')))) AS j FROM chosen WHERE kind <> '直す';
CREATE VIEW content AS SELECT n, json_object('number', n, 'name', json(x -> '$.properties.呼び名'), 'problem', json(x -> '$.properties.実際の表示'),
    'kind', x ->> '$.ruleId', 'weight', json(x -> '$.properties.重さ'), 'how', json(x -> '$.properties.直し方'), 'element', json(x -> '$.properties.要素'),
    'container', json(x -> '$.properties.容器.セレクタ'), 'group', json(x -> '$.properties.組'), 'opened', json(x -> '$.properties.開いた部品'),
    'expected', json(iif(c IS NULL, x -> '$.properties.after_look', json_quote('組「' || (x ->> '$.properties.組') || '」の項目が、案 ' || c || ' の線(' || (x ->> ('$.properties.候補[' || (c - 1) || ']')) || ')に乗る'))),
    'line', json(iif(c IS NULL, 'null', json_object('plan', c, 'label', x ->> ('$.properties.候補[' || (c - 1) || ']')))),
    'places', json(places), 'url', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'screen')) AS j FROM chosen WHERE kind = '直す';
CREATE VIEW skip AS SELECT CAST(s.key AS INTEGER) AS i, s.value ->> 'number' AS n, json_object('number', s.value ->> 'number', 'reason', s.value ->> 'reason',
    'fingerprint', b.x ->> '$.partialFingerprints."uiAlignment/v1"', 'name', json(b.x -> '$.properties.呼び名')) AS j
  FROM got, json_each(got.j, '$.skip') s JOIN byn b ON b.n = s.value ->> 'number';
CREATE VIEW left_ AS SELECT r.i, r.n FROM r JOIN closed c ON c.n = r.n WHERE c.why IS NULL AND EXISTS(SELECT 1 FROM kept WHERE kept.print IS r.x ->> '$.partialFingerprints."uiAlignment/v1"')
  AND r.n NOT IN (SELECT n FROM fix) AND r.n NOT IN (SELECT n FROM skip);
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT '止め', json_quote(CASE
    WHEN ifnull(j ->> '$.stale', '') <> '' THEN '古い'
    WHEN NOT (j ->> '$.ok') THEN '返事' END) FROM got;
INSERT INTO 出力 SELECT '理由', json_quote(CASE WHEN ifnull(j ->> '$.stale', '') <> '' THEN (j ->> '$.stale') || '。'
    ELSE '返事から、直す番号も直さない番号も決められない(' || ifnull((SELECT group_concat(t, '。' ORDER BY o) FROM why), '番号がない') || ')。' END) FROM got;
INSERT INTO 出力 SELECT 'contents', json_group_array(json(j)) FROM (SELECT j FROM content ORDER BY n);
INSERT INTO 出力 SELECT 'out', json_object('list', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'file'), 'project', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'project'),
    'screen', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'screen'), 'design', (SELECT j ->> '$' FROM in_ WHERE 名前 = 'design'),
    'fix', json((SELECT json_group_array(n) FROM (SELECT n FROM content ORDER BY n))),
    'skip', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM skip ORDER BY i))),
    'human', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM human ORDER BY n))),
    'left', json((SELECT json_group_array(n) FROM (SELECT n FROM left_ ORDER BY i))));
-- ■ 見本の子の終了.sql
-- make-sample.mjs が流した 直しを書く.mjs の終了コードから、見本を書くかと、書かないときの終了コードを決める。値「終了コード」は終了コードの字
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object('書く', json(iif(値 = '0', 'true', 'false')), '終了', 1) FROM 値 WHERE 名前 = '終了コード';
