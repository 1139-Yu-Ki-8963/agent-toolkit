-- 目的: 確定した依頼と、アプリのリポジトリの e2e/ の準備と、既にある基準の記録から、撮る写真の一覧(plan.json)と、e2e/ の準備の情報(kit.json)を書き、計画を表示する
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/撮影の計画.sql 一時:="<一時フォルダ>"
-- 終了: 0 は計画を書いた。1 は利用者の名前が準備の利用者の一覧にない。2 は引数の誤りか、e2e/ の準備がない、画面の一覧が決まらない。127 は、e2e/ の準備のうち node_modules の中だけがない
-- 2 つ以上の step が使う理由: 手順の進め方
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE TABLE 依 AS SELECT tmp, skill, 道(tmp, 'confirmed-request.json') AS cf, 道(tmp, 'masks.json') AS mf, 読み解く(全文(道(tmp, 'confirmed-request.json'))) AS c FROM 引;
CREATE TABLE 本 AS SELECT *, 道(c ->> '$.repo', 'e2e') AS e2e, 読み解く(全文(道(道(道(c ->> '$.repo', 'e2e'), 'info'), '準備情報.json'))) AS info, 読み解く(全文(mf)) AS m,
  -- 利用者の名前だけを読む。e2e/lib/users.mjs がないときと読めないときは、空の一覧にする
  (SELECT json_group_array(名 ORDER BY 位) FROM (SELECT value ->> 'name' AS 名, min(key) AS 位 FROM json_each(モジュールの欄(道(道(道(c ->> '$.repo', 'e2e'), 'lib'), 'users.mjs'), '["loginUsers","users"]', '["name"]'), '$.行')
    WHERE json_type(value, '$.name') = 'text' AND value ->> 'name' <> '' GROUP BY 名)) AS users FROM 依;
CREATE VIEW 無い物 AS SELECT n.value AS f, n.key AS k FROM 本, json_each('["e2e.config.ts","lib/run-e2e.mjs","info/準備情報.json","node_modules/e2e/package.json","node_modules/@e2e-dev/web/package.json"]') n WHERE NOT 在るか(道(e2e, n.value));
-- 無い物が node_modules の中だけのときは、仕組みはできているので、終了コード 127 で返し、step 2-4 が、入れてよいかを 1 回だけ聞く
CREATE VIEW 入れれば続く AS SELECT count(*) > 0 AND min(f GLOB 'node_modules/*') = 1 AS か FROM 無い物;
-- 画面: 依頼にあるならそのまま、ないなら準備情報の、値の入る区切り(:名前)を持たない url
CREATE TABLE 画面(順 INTEGER PRIMARY KEY, url TEXT);
INSERT INTO 画面(url) SELECT s.value FROM 本, json_each(本.c, '$.screens') s ORDER BY s.key;
INSERT INTO 画面(url) SELECT u FROM (SELECT r.value ->> '$.url' AS u, min(r.key) AS k FROM 本, json_each(本.info, '$.categories.画面.screens') r
    WHERE json_type(r.value, '$.url') = 'text' AND substr(r.value ->> '$.url', 1, 1) = '/' AND NOT (r.value ->> '$.url') REGEXP ':[A-Za-z_]' GROUP BY u) WHERE NOT EXISTS(SELECT 1 FROM 本, json_each(本.c, '$.screens')) ORDER BY k;
-- 画面の名前: URL の文字と数字を - でつないだ 40 字(空なら root)に、URL の SHA-256 の先頭 6 字
CREATE TABLE 名 AS SELECT 順, url, substr(ifnull((SELECT substr(group_concat(value, '-' ORDER BY key), 1, 40) FROM json_each(分ける(url, '[^\p{L}\p{N}]+')) WHERE value <> ''), ''), 1) AS slug FROM 画面;
CREATE TABLE 画 AS SELECT 順, url, ifnull(nullif(slug, ''), 'root') || '-' || substr(sha256(url), 1, 6) AS screen FROM 名;
CREATE TABLE 記 AS SELECT 順, url, screen, 道(道(道(道(e2e, 'screens'), screen), 'vrt'), '基準.json') AS f FROM 画, 本;
CREATE TABLE 録 AS SELECT *, CASE WHEN 在るか(f) THEN 読み解く(全文(f)) END AS o, CASE WHEN 在るか(f) THEN 形の外れ(道(skill, 'references/基準の記録.schema.json'), f) END AS 形 FROM 記, 本;
CREATE TABLE 利 AS SELECT CASE c ->> '$.user' WHEN '既定' THEN ifnull(users ->> '$[0]', 'なし') ELSE c ->> '$.user' END AS u FROM 本;
CREATE VIEW 写 AS SELECT r.順, w.key AS wk, s.key AS sk, r.url, r.screen, w.value AS width, s.value AS scheme, r.o,
    sha256(r.url || char(10) || w.value || char(10) || s.value) AS identity
  FROM 録 r, 本, json_each(本.c, '$.widths') w, json_each(本.c, '$.schemes') s;
CREATE VIEW 隠す(順, 次, sel) AS
  SELECT r.順, m.key, m.value ->> '$.selector' FROM 録 r, json_each(r.o, '$.masks') m
  UNION ALL SELECT r.順, 1000000 + e.key, e.value ->> '$.selector' FROM 録 r, 本, json_each(本.m, '$.masks') e WHERE e.value ->> '$.url' = r.url;
CREATE VIEW 計画 AS SELECT json_object('mode', c ->> '$.mode', 'e2eDir', e2e, 'repeats', CASE c ->> '$.mode' WHEN '比べる' THEN 1 ELSE 2 END,
    'captures', json((SELECT json_group_array(json_object('id', screen || '-' || width || 'px-' || scheme, 'identity', identity, 'screen', screen, 'url', url, 'width', width, 'scheme', scheme, 'user', (SELECT u FROM 利),
        'baselineFile', 'screens/' || screen || '/vrt/' || width || 'px-' || scheme || '.png', 'hasBaseline', json(CASE WHEN EXISTS(SELECT 1 FROM json_each(x.o, '$.items') i WHERE i.value ->> '$.identity' = x.identity) THEN 'true' ELSE 'false' END),
        'masks', json((SELECT json_group_array(sel ORDER BY 次) FROM (SELECT sel, min(次) AS 次 FROM 隠す h WHERE h.順 = x.順 GROUP BY sel)))) ORDER BY 順, wk, sk) FROM 写 x))) AS j FROM 本;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 a, '引数' 場所, '引数が足りない' 理由, '書き方: 決まり/撮影の計画.sql 一時:="<一時フォルダ>"' 直し方, 2 終了 FROM 引 WHERE tmp = ''
  UNION ALL SELECT 2, cf, cf || ' がない', '依頼を読み取る手順を先に行ってから、もう一度実行する', 2 FROM 本 WHERE NOT 在るか(cf)
  UNION ALL SELECT 3, cf, 'confirmed-request.json が形(確定した依頼)に合わない(' || (形の外れ(道(skill, 'references/確定した依頼.schema.json'), cf) ->> '$.lines[0]') || ')', 'confirmed-request.json を書いた手順をやり直す', 2 FROM 本 WHERE 形の外れ(道(skill, 'references/確定した依頼.schema.json'), cf) ->> '$.code' <> 0
  UNION ALL SELECT 4, e2e, e2e || ' がない(E2E テストの準備がない)', 'setting-up-e2e-test-harness で、アプリのリポジトリの e2e/ に E2E テストを実行する仕組みを作ってから、もう一度実行する', 2 FROM 本 WHERE NOT 在るか(e2e)
  UNION ALL SELECT 5, e2e, e2e || ' に ' || (SELECT group_concat(f, '、' ORDER BY k) FROM 無い物) || ' がない', iif((SELECT か FROM 入れれば続く), 'AI が、step 2-4 で、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける', 'setting-up-e2e-test-harness で、アプリのリポジトリの e2e/ に E2E テストを実行する仕組みを作ってから、もう一度実行する'), iif((SELECT か FROM 入れれば続く), 127, 2) FROM 本 WHERE EXISTS(SELECT 1 FROM 無い物)
  UNION ALL SELECT 6, '画面', '撮る画面が決まらない(依頼に画面のパスがなく、e2e/info/準備情報.json の画面の一覧も空)', '依頼に、撮りたい画面のパス(例: /orders)を書いてから、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 画面)
  UNION ALL SELECT 7, '利用者', '外れ: user: 「' || u || '」が e2e/lib/users.mjs の利用者の一覧にない。直し方: ' || (SELECT group_concat(value, '、' ORDER BY k) FROM (SELECT 'なし' AS value, -1 AS k UNION ALL SELECT value, key FROM 本, json_each(本.users))) || ' のどれかにする', NULL, 1 FROM 利, 本 WHERE u <> 'なし' AND NOT EXISTS(SELECT 1 FROM json_each(本.users) WHERE value = u)
  UNION ALL SELECT 8 + 順, f, f || ' が基準の記録の形に合わない(' || (形 ->> '$.lines[0]') || ')', '基準の記録を直すか、消してから、もう一度実行する', 2 FROM 録 WHERE 形 ->> '$.code' <> 0
  UNION ALL SELECT 100000, mf, 'masks.json が形(隠す箇所の記入)に合わない(' || (形の外れ(道(skill, 'references/隠す箇所の記入.schema.json'), mf) ->> '$.lines[0]') || ')', 'masks.json を書いた手順をやり直す', 2 FROM 本 WHERE 在るか(mf) AND 形の外れ(道(skill, 'references/隠す箇所の記入.schema.json'), mf) ->> '$.code' <> 0
) ORDER BY a;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(
    json_object('先', 解く(道(tmp, 'kit.json')), '形', '../references/準備の情報.schema.json', 'json', json_object('e2eDir', e2e, 'runScript', 'lib/run-e2e.mjs', 'users', json(users), 'screens', json((SELECT json_group_array(url ORDER BY 順) FROM 画面)))),
    json_object('先', 解く(道(tmp, 'plan.json')), '形', '../references/撮影の計画.schema.json', 'json', json(j))) FROM 本, 計画
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形に合わない({最初})', '次', 'スクリプトの不具合なので、作者に伝える')
  UNION ALL SELECT '表示', json_array(json(j)) FROM 計画;
