-- shared/HTMLを作る.mjs がシナリオの画面の値を入力の JSON(表 入力)から取り出し、ひな形 assets/シナリオの画面.html に入れる値の木を、ビュー 出力 にする
-- JS の関数: esc(文)、rich(文)、strip(文)、base(パス)、noext(パス)、flink(文)、lc(字)、wbr(名前)
CREATE TABLE 根 AS SELECT j, j ->> '$.工程' AS S, (j ->> '$.工程') = '結合' AS 結合 FROM 入力;
CREATE TABLE s AS SELECT e.key AS i, e.value AS j, e.value ->> '$.ID' AS id, e.value ->> '$.業務' AS biz, e.value ->> '$.ドメイン' AS dom,
  e.value ->> '$.種類' AS kind, nullif(e.value ->> '$.区分', '') AS kubun, nullif(e.value ->> '$.出典の区分', '') AS src
  FROM 根, json_each(根.j, '$.シナリオ') e;
CREATE TABLE 区分(o, k, mark, cls);
INSERT INTO 区分 VALUES (1, '内部結合', '内', 'in'), (2, '外部結合', '外', 'out');
CREATE TABLE 前後 AS SELECT s.i, d.way, e.key AS n, e.value AS v
  FROM s, (SELECT '前' AS way UNION ALL SELECT '次') d, json_each(s.j, '$.' || d.way || 'のシナリオ') e;
CREATE TABLE 有 AS SELECT
  (SELECT 結合 FROM 根) AND EXISTS (SELECT 1 FROM s WHERE kubun IS NOT NULL) AS hasK,
  EXISTS (SELECT 1 FROM 前後) AS hasLink,
  EXISTS (SELECT 1 FROM s WHERE src IS NOT NULL) AS hasSrc,
  EXISTS (SELECT 1 FROM s WHERE nullif(j ->> '$.シナリオ文', '') IS NOT NULL) AS hasMain;

-- ドメインと業務の塊。業務が 1 つだけのときと、同じ業務が 2 つ以上のドメインに出るときは、ドメインの段を出さない
CREATE TABLE 平 AS SELECT (SELECT count(DISTINCT ifnull(biz, '')) FROM s) = 1
  OR EXISTS (SELECT 1 FROM s GROUP BY biz HAVING count(DISTINCT ifnull(dom, char(1))) > 1) AS flat;
CREATE TABLE t AS SELECT s.*, CASE WHEN flat THEN '' ELSE ifnull(dom, '') END AS d FROM s, 平;
CREATE TABLE ドメイン AS SELECT d, 'd' || (row_number() OVER (ORDER BY min(i)) - 1) AS k, min(i) AS o, count(*) AS n FROM t GROUP BY d;
CREATE TABLE 塊 AS SELECT t.d, t.biz, D.k AS dk, D.k || 'b' || (row_number() OVER (PARTITION BY t.d ORDER BY min(t.i)) - 1) AS k,
  D.o AS dorder, min(t.i) AS o, count(*) AS n FROM t JOIN ドメイン D ON D.d = t.d GROUP BY t.d, t.biz;
CREATE TABLE 所属 AS SELECT t.i, t.id, B.k, B.dk FROM t JOIN 塊 B ON B.d = t.d AND B.biz IS t.biz;

-- 塊の頭の件数。範は、塊の k かドメインの k
CREATE VIEW 範囲 AS SELECT k AS 範, i FROM 所属 UNION ALL SELECT dk, i FROM 所属;
CREATE VIEW 件数 AS SELECT x.範, CASE WHEN (SELECT hasK FROM 有) THEN ifnull((SELECT group_concat(k || ' ' || n, '・' ORDER BY o)
      FROM (SELECT 区分.k AS k, 区分.o AS o, count(*) AS n FROM 範囲 r JOIN s ON s.i = r.i JOIN 区分 ON 区分.k = s.kubun WHERE r.範 = x.範 GROUP BY 区分.k, 区分.o)), x.n || ' 件')
  ELSE x.n || ' 件(主要 ' || x.main || '・例外 ' || (x.n - x.main) || ')' END AS count
  FROM (SELECT r.範, count(*) AS n, ifnull(sum(s.kind = '主要'), 0) AS main FROM 範囲 r JOIN s ON s.i = r.i GROUP BY r.範) x;

-- シナリオ 1 件の行
CREATE VIEW 参照 AS SELECT i, way, json_group_array(json_object('sep', CASE WHEN n = 0 THEN '' ELSE '、' END, 'id', v, 'low', lc(v),
  'known', v IN (SELECT id FROM s)) ORDER BY n) AS refs FROM 前後 GROUP BY i, way;
CREATE VIEW 段 AS SELECT s.i, json_group_array(json_object('no', e.key + 1, 'kind_', e.value ->> '$.種類', 'text', rich(e.value ->> '$.名前'),
  'who', strip(e.value ->> '$.担い手'), 'from', base(e.value ->> '$.出典.ファイル') || ' ' || (e.value ->> '$.出典.行の範囲') || ' 行') ORDER BY e.key) AS steps
  FROM s, json_each(s.j, '$.流れ') e GROUP BY s.i;
CREATE VIEW 渡す AS SELECT i, CASE json_type(j, '$.受け渡すデータ')
  WHEN 'array' THEN (SELECT CASE WHEN count(*) = 0 THEN '-' ELSE rich(group_concat(ifnull(value, ''), '、' ORDER BY key)) END FROM json_each(j, '$.受け渡すデータ'))
  WHEN 'text' THEN CASE j ->> '$.受け渡すデータ' WHEN '' THEN '-' ELSE rich(j ->> '$.受け渡すデータ') END ELSE '-' END AS v FROM s;
CREATE VIEW 条件 AS SELECT s.i, e.key AS n, e.value ->> '$.名前' AS name, e.value ->> '$.値' AS v FROM s, json_each(s.j, '$.条件') e;
CREATE VIEW 行 AS SELECT s.i, json_object('id', s.id, 'low', lc(s.id), 'kubun', s.kubun, 'srcName', s.src,
  'sentence', rich(coalesce(nullif(s.j ->> '$.シナリオ文', ''), s.j ->> '$.名前')),
  'kp', json((SELECT json_object('cls', cls, 'mark', mark, 'label', k) FROM 区分 WHERE k = s.kubun)),
  'src', CASE WHEN 根.結合 AND s.src IS NULL THEN json('0') ELSE json_object('cls', CASE s.src WHEN '詳細設計' THEN 'dd' ELSE 'biz' END, 'label', ifnull(s.src, '業務の資料')) END,
  'hasChain', EXISTS (SELECT 1 FROM 前後 p WHERE p.i = s.i), 'hasPrev', EXISTS (SELECT 1 FROM 前後 p WHERE p.i = s.i AND way = '前'),
  'hasNext', EXISTS (SELECT 1 FROM 前後 p WHERE p.i = s.i AND way = '次'),
  'prev', json(ifnull((SELECT refs FROM 参照 r WHERE r.i = s.i AND way = '前'), '[]')),
  'next', json(ifnull((SELECT refs FROM 参照 r WHERE r.i = s.i AND way = '次'), '[]')),
  'joinTop', json_array(json_object('label', '始点', 'v', rich(s.j ->> '$.始まりの状態')), json_object('label', '終点', 'v', rich(s.j ->> '$.流れ[#-1].名前')),
    json_object('label', '受け渡すデータ', 'v', (SELECT v FROM 渡す w WHERE w.i = s.i))),
  'joinEnd', json_array(json_object('label', '受け渡し後の期待結果', 'v', rich(s.j ->> '$.期待する業務の結果'))),
  'title', rich(s.j ->> '$.名前'), 'kind', s.kind,
  'allTop', json_array(json_object('label', '誰が', 'v', esc(strip(s.j ->> '$.担い手'))), json_object('label', 'どんな状態で', 'v', rich(s.j ->> '$.始まりの状態')),
    json_object('label', '確かめる業務の結果', 'v', rich(s.j ->> '$.期待する業務の結果'))),
  'hasConds', EXISTS (SELECT 1 FROM 条件 c WHERE c.i = s.i),
  'conds', json((SELECT json_group_array(json_object('name_', name, 'value', v) ORDER BY n) FROM 条件 c WHERE c.i = s.i)),
  'steps', json(ifnull((SELECT steps FROM 段 WHERE 段.i = s.i), '[]'))) AS o FROM s, 根;

-- 網羅の表の行
CREATE TABLE 網羅 AS SELECT e.key AS i, e.value AS j, e.value ->> '$.網羅' AS mark FROM 根, json_each(根.j, '$.節.網羅') e;
CREATE VIEW 覆う AS SELECT c.i, a.key AS n, a.value AS id FROM 網羅 c, json_each(c.j, '$.シナリオ') a;
CREATE VIEW 網羅の行 AS SELECT c.i, json_object('i', c.i, 'what', rich(c.j ->> '$.確かめるべきもの'), 'ckind', c.j ->> '$.種類',
  'ids', json((SELECT json_group_array(json_object('sp', CASE WHEN n = 0 THEN '' ELSE ' ' END, 'id', id, 'low', lc(id)) ORDER BY n) FROM 覆う a WHERE a.i = c.i)),
  'covered', c.mark = '○', 'mark_', c.mark,
  'reason', CASE WHEN nullif(c.j ->> '$.確かめていない理由', '') IS NOT NULL THEN flink(strip(c.j ->> '$.確かめていない理由')) END) AS o FROM 網羅 c;
CREATE VIEW 塊の網羅 AS SELECT DISTINCT b.k, a.i FROM 覆う a JOIN 所属 b ON b.id = a.id;

-- 総合: 業務ごとの、結果と条件の表
CREATE VIEW 結果 AS SELECT s.i, e.key AS n, e.value AS v FROM s, json_each(CASE json_type(s.j, '$.業務の結果')
  WHEN 'array' THEN s.j -> '$.業務の結果' WHEN 'text' THEN CASE s.j ->> '$.業務の結果' WHEN '' THEN '[]' ELSE json_array(s.j ->> '$.業務の結果') END ELSE '[]' END) e;
CREATE TABLE 条件の行 AS SELECT s.i, b.k FROM s JOIN 所属 b ON b.i = s.i
  WHERE json_type(s.j, '$.条件') IS NOT NULL OR ifnull(s.j ->> '$.業務の結果', '') <> '';
CREATE TABLE 条件の列 AS SELECT r.k, c.name, min(r.i * 10000 + c.n) AS o FROM 条件の行 r JOIN 条件 c ON c.i = r.i GROUP BY r.k, c.name;
CREATE VIEW 値 AS SELECT r.k, r.i, c.name, c.o, (SELECT v FROM 条件 q WHERE q.i = r.i AND q.name IS c.name ORDER BY n LIMIT 1) AS v
  FROM 条件の行 r JOIN 条件の列 c ON c.k = r.k;
-- 基準は、2 件以上が持つ値のうち最も多い値。同数のときは、整数の形の値を小さい順に先にし、ほかは出た順
CREATE TABLE 基準 AS SELECT k, name, v FROM (SELECT k, name, v, count(*) AS n, row_number() OVER (PARTITION BY k, name
  ORDER BY count(*) DESC, v IS NOT CAST(CAST(v AS INTEGER) AS TEXT), CASE WHEN v IS CAST(CAST(v AS INTEGER) AS TEXT) THEN CAST(v AS INTEGER) END, min(i)) AS r
  FROM 値 WHERE v IS NOT NULL GROUP BY k, name, v) WHERE r = 1 AND n > 1;
CREATE VIEW 条件の欄 AS SELECT B.dorder, B.o, json_object('dk', B.dk, 'k', B.k, 'b', B.biz,
  'names', json((SELECT json_group_array(name ORDER BY o) FROM 条件の列 c WHERE c.k = B.k)), 'hasNames', EXISTS (SELECT 1 FROM 条件の列 c WHERE c.k = B.k),
  'hasResults', EXISTS (SELECT 1 FROM 条件の行 r JOIN 結果 q ON q.i = r.i WHERE r.k = B.k),
  'results', json((SELECT json_group_array(v ORDER BY o) FROM (SELECT q.v AS v, min(r.i * 10000 + q.n) AS o FROM 条件の行 r JOIN 結果 q ON q.i = r.i WHERE r.k = B.k GROUP BY q.v))),
  'rows', json((SELECT json_group_array(json_object('id', s.id, 'low', lc(s.id),
      'cells', json((SELECT json_group_array(json_object('none', x.v IS NULL, 'bold', x.v IS NOT NULL AND g.v IS NOT NULL AND x.v IS NOT g.v,
          'plain', x.v IS NOT NULL AND (g.v IS NULL OR x.v IS g.v), 'v', x.v) ORDER BY x.o) FROM 値 x LEFT JOIN 基準 g ON g.k = x.k AND g.name IS x.name WHERE x.k = r.k AND x.i = r.i)),
      'res', json((SELECT CASE WHEN count(*) > 0 THEN json_object('text', group_concat(ifnull(v, ''), '、' ORDER BY n)) END FROM 結果 q WHERE q.i = r.i))) ORDER BY r.i)
    FROM 条件の行 r JOIN s ON s.i = r.i WHERE r.k = B.k))) AS obj FROM 塊 B WHERE EXISTS (SELECT 1 FROM 条件の行 r WHERE r.k = B.k);

-- 業務の連なり。前がなく次があるシナリオから、次の 1 件目をたどる。先の連なりに出たシナリオは、後の連なりに入れない
CREATE TABLE 歩き AS WITH RECURSIVE w(start, i, step, path) AS (
  SELECT i, i, 0, '/' || i || '/' FROM s WHERE i IN (SELECT i FROM 前後 WHERE way = '次') AND i NOT IN (SELECT i FROM 前後 WHERE way = '前')
  UNION ALL SELECT w.start, x.i, w.step + 1, w.path || x.i || '/' FROM w JOIN 前後 p ON p.i = w.i AND p.way = '次' AND p.n = 0
    JOIN s x ON x.id = p.v WHERE instr(w.path, '/' || x.i || '/') = 0)
  SELECT * FROM w;
CREATE TABLE 連なり AS SELECT * FROM 歩き a WHERE NOT EXISTS (SELECT 1 FROM 歩き b WHERE b.start < a.start AND b.i = a.i);

CREATE TABLE 指摘 AS SELECT e.key AS i, e.value AS j, e.value ->> '$.番号' AS no, e.value ->> '$.種類' AS kind FROM 根, json_each(根.j, '$.節.業務の資料への指摘') e;
CREATE TABLE 仮 AS SELECT e.key AS i, e.value AS j, e.value ->> '$.番号' AS no FROM 根, json_each(根.j, '$.節.仮に決めた点') e;
CREATE VIEW 使う AS SELECT a.value AS no, s.i, a.key AS n, s.id FROM s, json_each(s.j, '$.仮の番号') a;
CREATE TABLE 流れ AS SELECT e.key AS i, e.value AS j, ifnull(e.value ->> '$.数える', '') IN ('', 0) AS 落 FROM 根, json_each(根.j, '$.数えた流れ') e;

-- 表題の名前
CREATE TABLE 名の元(o, v);
INSERT INTO 名の元 SELECT e.key, e.value FROM 根, json_each(根.j, '$.業務の指定') e WHERE ifnull(e.value, '') <> '';
INSERT INTO 名の元 SELECT min(i), biz FROM s WHERE ifnull(biz, '') <> '' AND NOT EXISTS (SELECT 1 FROM 名の元) GROUP BY biz;
CREATE TABLE 資料 AS SELECT e.key AS i, e.value AS p FROM 根, json_each(根.j, '$.業務の資料') e;
CREATE TABLE 名 AS SELECT CASE
  WHEN count(*) >= 4 THEN (SELECT v FROM 名の元 ORDER BY o LIMIT 1) || ' ほか ' || (count(*) - 1) || ' 業務'
  WHEN count(*) > 0 THEN group_concat(v, '・' ORDER BY o)
  WHEN (SELECT count(*) FROM 資料) >= 2 THEN (SELECT noext(p) FROM 資料 ORDER BY i LIMIT 1) || ' ほか ' || ((SELECT count(*) FROM 資料) - 1) || ' 本'
  ELSE coalesce(nullif((SELECT noext(p) FROM 資料 LIMIT 1), ''), '業務の資料なし') END AS name FROM 名の元;

CREATE TABLE 数 AS SELECT (SELECT count(*) FROM s) AS total, (SELECT count(*) FROM s WHERE kind = '主要') AS main,
  (SELECT count(*) FROM 網羅) AS ncover, (SELECT count(*) FROM 網羅 WHERE mark = '○') AS ok, (SELECT count(*) FROM 仮) AS ntmp,
  (SELECT json_array_length(j, '$.節.足りない箇所') FROM 根) AS ngap, (SELECT count(*) FROM 指摘) AS nfind,
  (SELECT group_concat(k || ' ' || (SELECT count(*) FROM 指摘 WHERE kind = k), '・' ORDER BY o) FROM (SELECT 1 AS o, '欠落' AS k UNION ALL SELECT 2, '矛盾' UNION ALL SELECT 3, '曖昧')) AS findKinds,
  (SELECT json_array_length(j, '$.節.読んだ範囲.ファイル') FROM 根) AS nfiles, (SELECT json_array_length(j, '$.節.読んだ範囲.候補') FROM 根) AS ncands,
  (SELECT json_array_length(j, '$.節.読んだ範囲.見出しの分け方') FROM 根) AS nsplits,
  (SELECT count(*) FROM 流れ) AS nflows, (SELECT count(*) FROM 流れ WHERE 落) AS ndropped,
  (SELECT count(*) FROM 塊) AS nbiz, (SELECT count(*) FROM ドメイン) AS ndom, (SELECT count(*) FROM ドメイン WHERE d <> '') > 0 AS hasDom,
  (SELECT count(*) FROM 区分 WHERE (SELECT hasK FROM 有) AND k IN (SELECT kubun FROM s)) AS nkubun,
  (SELECT count(DISTINCT src) FROM s WHERE src IN ('業務の資料', '詳細設計')) AS nsrc;

CREATE VIEW 出力 AS
SELECT json_object(
  'S', S, 'join', 結合, 'name', name, 'wbrName', wbr(name), 'next', 'テスト仕様書-' || S || '.html',
  'stage', CASE S WHEN '結合' THEN json_object('cls', 'join', 'view', '機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)')
    WHEN '総合' THEN json_object('cls', 'all', 'view', '業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)') END,
  'materials', json((SELECT json_group_array(json_object('sep', CASE WHEN i = 0 THEN '' ELSE '、' END, 'base', base(p)) ORDER BY i) FROM 資料)),
  'nmaterials', (SELECT count(*) FROM 資料), 'scope', strip(根.j ->> '$.確かめる範囲'),
  'hasK', hasK, 'hasSrc', hasSrc, 'hasLink', hasLink, 'sentenceHead', CASE WHEN 結合 OR hasMain THEN 'シナリオ文' ELSE '名前' END,
  'tableCls', CASE WHEN 結合 THEN 'scn-join' ELSE 'scn-all' END, 'ncols', CASE WHEN 結合 THEN 2 + hasK + hasSrc + hasLink ELSE 4 END,
  'kpis', json_array(json_object('label', 'シナリオ', 'n', total, 'sub', '主要 ' || main || '・例外 ' || (total - main), 'warn', 0),
    json_object('label', '網羅で確かめていないもの', 'n', ncover - ok, 'sub', ncover || ' 件のうち ' || ok || ' 件を確かめている', 'warn', ncover > ok),
    json_object('label', '仮に決めた点', 'n', ntmp, 'sub', '確かめる相手に聞く', 'warn', ntmp > 0),
    json_object('label', '業務の資料への指摘', 'n', nfind, 'sub', findKinds, 'warn', nfind > 0)),
  'menu', json_array(json_object('v', 'scn', 'label', 'シナリオ', 'n', total, 'warn', 0, 'group', 0),
    json_object('v', 'cover', 'label', '網羅の表', 'n', ncover, 'warn', 0, 'group', 0), json_object('v', 'tmp', 'label', '仮に決めた点', 'n', ntmp, 'warn', 0, 'group', 1),
    json_object('v', 'gaps', 'label', '足りない箇所', 'n', ngap, 'warn', 0, 'group', 0), json_object('v', 'findings', 'label', '業務の資料への指摘', 'n', nfind, 'warn', nfind > 0, 'group', 0),
    json_object('v', 'read', 'label', '読んだ範囲', 'n', nfiles, 'warn', 0, 'group', 0), json_object('v', 'flows', 'label', '数えた流れと決めごと', 'n', ndropped, 'warn', 0, 'group', 0)),
  -- シナリオの画面
  'total', total, 'hasDom', hasDom, 'domSelect', hasDom AND ndom >= 2, 'bizSelect', nbiz >= 2, 'oneBiz', nbiz = 1,
  'doms', json((SELECT json_group_array(json_object('k', k, 'label', coalesce(nullif(d, ''), 'ドメインなし'), 'n', n) ORDER BY o) FROM ドメイン)),
  'allBiz', json((SELECT json_group_array(json_object('k', k, 'dk', dk, 'b', biz, 'n', n) ORDER BY dorder, o) FROM 塊)),
  'hasFilter', (hasDom AND ndom >= 2) OR nbiz >= 2,
  'hasScnFilter', (hasDom AND ndom >= 2) OR nbiz >= 2 OR nkubun >= 2 OR (結合 AND hasSrc AND nsrc >= 2),
  'kPills', CASE WHEN nkubun >= 2 THEN json_object('total', total, 'kinds', json((SELECT json_group_array(json_object('k', k, 'n', (SELECT count(*) FROM s WHERE kubun = 区分.k)) ORDER BY o)
    FROM 区分 WHERE k IN (SELECT kubun FROM s)))) END,
  'srcSelect', 結合 AND hasSrc AND nsrc >= 2,
  'srcKinds', json((SELECT json_group_array(json_object('s', k, 'n', (SELECT count(*) FROM s WHERE src = k)) ORDER BY o)
    FROM (SELECT 1 AS o, '業務の資料' AS k UNION ALL SELECT 2, '詳細設計') WHERE k IN (SELECT src FROM s))),
  'scnLead', CASE WHEN 結合 THEN total || ' 件' || CASE WHEN nbiz >= 2 THEN '。業務' || CASE WHEN hasDom THEN 'とドメイン' ELSE '' END || 'ごとの塊で並べている。' ELSE '' END
    ELSE total || ' 件(主要 ' || main || '、例外 ' || (total - main) || ')' || CASE WHEN nbiz >= 2 THEN '。業務' || CASE WHEN hasDom THEN 'とドメイン' ELSE '' END || 'ごとの塊で並べている。' ELSE '。' END || '1 件を押すと、流れが開く。' END,
  'tiers', json((SELECT json_group_array(json_object('k', D.k, 'label', coalesce(nullif(D.d, ''), 'ドメインなし'), 'nbiz', (SELECT count(*) FROM 塊 WHERE dk = D.k),
      'count', (SELECT count FROM 件数 WHERE 範 = D.k),
      'bizs', json((SELECT json_group_array(json_object('k', B.k, 'dk', B.dk, 'b', B.biz, 'count', (SELECT count FROM 件数 WHERE 範 = B.k),
        'items', json((SELECT json_group_array(json(行.o) ORDER BY 行.i) FROM 行 JOIN 所属 m ON m.i = 行.i WHERE m.k = B.k))) ORDER BY B.o) FROM 塊 B WHERE B.dk = D.k))) ORDER BY D.o) FROM ドメイン D)),
  'hasChains', EXISTS (SELECT 1 FROM 連なり WHERE step = 1),
  'chains', json((SELECT json_group_array(json_object('nodes', json(nodes)) ORDER BY start) FROM (SELECT w.start AS start, json_group_array(json_object('arrow', w.step > 0, 'id', s.id, 'low', lc(s.id),
    'title', strip(s.j ->> '$.名前')) ORDER BY w.step) AS nodes FROM 連なり w JOIN s ON s.i = w.i GROUP BY w.start HAVING count(*) >= 2))),
  'conds_', json((SELECT json_group_array(json(obj) ORDER BY dorder, o) FROM 条件の欄 WHERE (SELECT S FROM 根) = '総合')),
  -- 網羅の表
  'ncover', ncover, 'ok', ok, 'ng', ncover - ok,
  'ctiers', json((SELECT json_group_array(json_object('k', D.k, 'label', coalesce(nullif(D.d, ''), 'ドメインなし'), 'nbiz', (SELECT count(*) FROM 塊 WHERE dk = D.k),
      'bizs', json((SELECT json_group_array(json_object('k', B.k, 'dk', B.dk, 'b', B.biz, 'ncrows', (SELECT count(*) FROM 塊の網羅 c WHERE c.k = B.k),
        'crows', json((SELECT json_group_array(json(r.o) ORDER BY r.i) FROM 塊の網羅 c JOIN 網羅の行 r ON r.i = c.i WHERE c.k = B.k))) ORDER BY B.o) FROM 塊 B WHERE B.dk = D.k))) ORDER BY D.o) FROM ドメイン D)),
  'loose', json((SELECT CASE WHEN count(*) > 0 THEN json_object('n', count(*), 'crows', json_group_array(json(o) ORDER BY i)) END FROM 網羅の行 r WHERE r.i NOT IN (SELECT i FROM 覆う))),
  -- 補足の画面
  'tmpTable', CASE WHEN ntmp > 0 THEN json_object('fold', ntmp > 40, 'label', '仮に決めた点の表', 'n', ntmp,
    'rows', json((SELECT json_group_array(json_object('no', no, 'unread', rich(j ->> '$.テストベースのどこが読めなかったか'), 'decided', rich(j ->> '$.仮に決めた中身'), 'ask', j ->> '$.確かめる相手',
      'finding', CASE WHEN nullif(j ->> '$.指摘', '') IS NOT NULL THEN flink(j ->> '$.指摘') END,
      'used', json((SELECT json_group_array(json_object('sp', CASE WHEN r = 1 THEN '' ELSE ' ' END, 'id', id, 'low', lc(id)) ORDER BY r)
        FROM (SELECT id, row_number() OVER (ORDER BY i, n) AS r FROM 使う u WHERE u.no = 仮.no)))) ORDER BY i) FROM 仮))) END,
  'gapTable', CASE WHEN ngap > 0 THEN json_object('fold', ngap > 40, 'label', '足りない箇所の表', 'n', ngap,
    'rows', json((SELECT json_group_array(json_object('gkind', e.value ->> '$.種類', 'what', rich(e.value ->> '$.名前'), 'unread', rich(e.value ->> '$.テストベースのどこに書かれていなかったか'),
      'ask', e.value ->> '$.確かめる相手', 'finding', flink(e.value ->> '$.指摘')) ORDER BY e.key) FROM json_each(根.j, '$.節.足りない箇所') e))) END,
  'nfind', nfind, 'findKinds', findKinds, 'hasFindings', nfind > 0,
  'frows', json((SELECT json_group_array(json_object('nl', r > 1, 'no', no, 'fkind', kind, 'place', strip(j ->> '$.場所'), 'problem', strip(j ->> '$.問題'), 'ask', j ->> '$.確かめる相手',
    'fix', strip(j ->> '$.直し方の案'), 'effect', strip(j ->> '$.影響'), 'file', j ->> '$.ファイル', 'line', j ->> '$.行') ORDER BY r)
    FROM (SELECT *, row_number() OVER (ORDER BY j ->> '$.番号', i) AS r FROM 指摘))),
  -- 読んだ範囲
  'nfiles', nfiles, 'nsplits', nsplits, 'ncands', ncands, 'hasFiles', nfiles > 0,
  'files', json((SELECT json_group_array(json_object('base', base(e.value ->> '$.テストベースのファイル'), 'lines', e.value ->> '$.行の数', 'range', e.value ->> '$.読んだ行の範囲') ORDER BY e.key)
    FROM json_each(根.j, '$.節.読んだ範囲.ファイル') e)),
  'candTable', CASE WHEN ncands > 0 THEN json_object('fold', ncands > 40, 'label', '候補の表', 'n', ncands,
    'rows', json((SELECT json_group_array(json_object('what', rich(e.value ->> '$.名前'), 'depth', e.value ->> '$.中身の濃さ', 'handle', e.value ->> '$.扱い',
      'from', json((SELECT json_group_array(json_object('base', base(o.value ->> '$.ファイル'), 'heading', strip(o.value ->> '$.見出し'), 'range', o.value ->> '$.行の範囲') ORDER BY o.key)
        FROM json_each(e.value, '$.出典') o))) ORDER BY e.key) FROM json_each(根.j, '$.節.読んだ範囲.候補') e))) END,
  'splitTable', CASE WHEN nsplits > 0 THEN json_object('fold', nsplits > 40, 'label', '見出しの分け方の表', 'n', nsplits,
    'rows', json((SELECT json_group_array(json_object('base', base(e.value ->> '$.ファイル'), 'heading', strip(e.value ->> '$.見出し'), 'hk', CASE e.value ->> '$.分け方' WHEN '範囲' THEN 'range' ELSE 'ref' END,
      'how', e.value ->> '$.分け方', 'why', rich(e.value ->> '$.決め手になった文'),
      'finding', CASE WHEN nullif(e.value ->> '$.指摘', '') IS NOT NULL THEN flink(e.value ->> '$.指摘') END) ORDER BY e.key) FROM json_each(根.j, '$.節.読んだ範囲.見出しの分け方') e))) END,
  -- 数えた流れと決めごと
  'ncounted', nflows - ndropped, 'ndropped', ndropped,
  'dropTable', CASE WHEN ndropped > 0 THEN json_object('fold', ndropped > 40, 'label', '数えなかった流れの表', 'n', ndropped,
    'rows', json((SELECT json_group_array(json_object('no', j ->> '$.番号', 'flow', rich(j ->> '$.流れ'), 'why', rich(j ->> '$.理由'),
      'from', json((SELECT json_group_array(json_object('text', base(o.value ->> '$.ファイル') || ' ' || (o.value ->> '$.行の範囲') || ' 行') ORDER BY o.key) FROM json_each(流れ.j, '$.出典') o))) ORDER BY i)
      FROM 流れ WHERE 落))) END,
  'rules', json((SELECT json_group_array(json_object('a', e.value ->> '$.決めごと', 'b_', e.value ->> '$.値', 'c', e.value ->> '$.根拠') ORDER BY e.key) FROM json_each(根.j, '$.テストの決めごと') e)),
  'hasMissing', EXISTS (SELECT 1 FROM json_each(根.j, '$.見つからない資料')),
  'notFound', json((SELECT json_group_array(json_object('a', e.value ->> '$.情報', 'b_', e.value ->> '$.種類', 'c', e.value ->> '$.パス', 'd', e.value ->> '$.値') ORDER BY e.key) FROM json_each(根.j, '$.見つからない資料') e)),
  'summary', json_object('stage', S, 'scenarios', total, 'main', main, 'exception', total - main,
    'sections', json_object('網羅', ncover, '仮に決めた点', ntmp, '足りない箇所', ngap, '業務の資料への指摘', nfind, '読んだ範囲-ファイル', nfiles, '読んだ範囲-候補', ncands, '見出しの分け方', nsplits, '数えなかった流れ', ndropped),
    'ids', json((SELECT json_group_array(id ORDER BY i) FROM s)), 'steps', json((SELECT json_group_array(json_array_length(j, '$.流れ') ORDER BY i) FROM s)),
    'pages', json_array('state', 'scn', 'cover', 'tmp', 'gaps', 'findings', 'read', 'flows', 'record', 'guide'))
) AS json FROM 根, 名, 有, 数;
