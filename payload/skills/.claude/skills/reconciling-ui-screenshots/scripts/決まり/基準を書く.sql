-- 目的: ユーザーの承認の答えが「書く」で、承認した写真の集まりの識別が今の写真の識別と同じときだけ、基準の画像と、画面ごとの基準の記録(番号、隠す箇所と根拠、承認の記録)を書く。中身が同じファイルは書かない
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/基準を書く.sql" 一時:="<一時フォルダ>" 答え:="<ユーザーの答えの文を書いたファイル>"
-- 終了: 0 は書いた(「書いた:」「変更なし:」の行)。1 は、環境が違う基準が残る、隠す箇所の根拠がない、書けない。2 は引数の誤りか、ファイルがない。3 は答えが「書く」でない。4 は識別が違う
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull((SELECT 値 FROM 値 WHERE 名前 = '答え'), '') AS af;
CREATE TABLE 本 AS SELECT tmp, af, 道(tmp, 'baseline-set.json') AS sf, 刈る(全文(af)) AS 答, 読み解く(全文(道(tmp, 'baseline-set.json'))) AS s, 読み解く(全文(道(tmp, 'plan.json'))) AS p, 読み解く(全文(道(tmp, 'masks.json'))) AS m FROM 引;
CREATE TABLE 写 AS SELECT CAST(f.key AS INTEGER) AS k, f.value AS f, f.value ->> '$.screen' AS screen, f.value ->> '$.identity' AS identity, ハッシュ(道(道(tmp, 'result'), f.value ->> '$.from')) AS h FROM 本, json_each(本.s, '$.files') f;
CREATE VIEW 今の識別 AS SELECT sha256(ifnull((SELECT group_concat(x, char(10) ORDER BY x) FROM (SELECT identity || ':' || h AS x FROM 写)), '')) AS id;
-- 画面ごと(一覧に出た順)の、既にある記録
CREATE TABLE 画面 AS SELECT screen, min(k) AS 順, (SELECT f ->> '$.url' FROM 写 y WHERE y.screen = x.screen ORDER BY y.k LIMIT 1) AS url, 道(道(道(道(p ->> '$.e2eDir', 'screens'), screen), 'vrt'), '基準.json') AS 記録 FROM 写 x, 本 GROUP BY screen;
CREATE TABLE 旧 AS SELECT screen, 読み解く(全文(記録)) AS o FROM 画面;
CREATE TABLE 旧項 AS SELECT screen, CAST(i.key AS INTEGER) AS k, i.value AS v, i.value ->> '$.identity' AS identity, CAST(substr(i.value ->> '$.number', 2) AS INTEGER) AS n FROM 旧, json_each(旧.o, '$.items') i;
CREATE TABLE 旧隠 AS SELECT screen, CAST(i.key AS INTEGER) AS k, i.value AS v, i.value ->> '$.selector' AS selector, CAST(substr(i.value ->> '$.number', 2) AS INTEGER) AS n FROM 旧, json_each(旧.o, '$.masks') i;
-- 記録の項目: 既にある項目は番号を変えずに置き換え、新しい項目は次の番号で後ろに足す
CREATE VIEW 項 AS
  SELECT w.screen, w.k, w.identity, w.f, (SELECT min(k) FROM 旧項 o WHERE o.screen = w.screen AND o.identity = w.identity) AS 旧k FROM 写 w;
CREATE VIEW 新項 AS SELECT screen, k, identity, f, ifnull((SELECT max(n) FROM 旧項 o WHERE o.screen = 項.screen), 0) + row_number() OVER (PARTITION BY screen ORDER BY k) AS n FROM 項 WHERE 旧k IS NULL;
CREATE VIEW 項の並び(screen, 順, j) AS
  SELECT o.screen, o.k, CASE WHEN w.f IS NULL THEN json(o.v) ELSE json_object('identity', w.identity, 'number', json(o.v -> '$.number'), 'width', json(w.f -> '$.width'), 'scheme', w.f ->> '$.scheme', 'file', w.f ->> '$.to', 'sha256', w.f ->> '$.sha256', 'imageWidth', json(w.f -> '$.imageWidth'), 'imageHeight', json(w.f -> '$.imageHeight'), 'truncated', json(w.f -> '$.truncated')) END
    FROM 旧項 o LEFT JOIN 項 w ON w.screen = o.screen AND w.旧k = o.k
  UNION ALL SELECT screen, 1000000 + k, json_object('identity', identity, 'number', printf('V%03d', n), 'width', json(f -> '$.width'), 'scheme', f ->> '$.scheme', 'file', f ->> '$.to', 'sha256', f ->> '$.sha256', 'imageWidth', json(f -> '$.imageWidth'), 'imageHeight', json(f -> '$.imageHeight'), 'truncated', json(f -> '$.truncated')) FROM 新項;
-- 隠す箇所: 計画の画面のセレクタのうち、記録にない物を、根拠を付けて足す
CREATE TABLE 要る隠 AS SELECT g.screen, g.url, m.value AS selector, min(CAST(c.key AS INTEGER) * 1000000 + CAST(m.key AS INTEGER)) AS 順
  FROM 画面 g, 本, json_each(本.p, '$.captures') c, json_each(c.value, '$.masks') m
  WHERE c.value ->> '$.screen' = g.screen AND NOT EXISTS(SELECT 1 FROM 旧隠 o WHERE o.screen = g.screen AND o.selector = m.value) GROUP BY g.screen, m.value;
CREATE VIEW 根拠 AS SELECT n.*, (SELECT e.value FROM 本, json_each(本.m, '$.masks') e WHERE e.value ->> '$.url' = n.url AND e.value ->> '$.selector' = n.selector ORDER BY e.key LIMIT 1) AS e FROM 要る隠 n;
CREATE VIEW 隠の並び(screen, 順, j) AS
  SELECT screen, k, json(v) FROM 旧隠
  UNION ALL SELECT screen, 1000000 + 順, json_object('identity', sha256(url || char(10) || selector), 'number', printf('M%03d', ifnull((SELECT max(n) FROM 旧隠 o WHERE o.screen = 根拠.screen), 0) + row_number() OVER (PARTITION BY screen ORDER BY 順)),
    'selector', selector, 'file', e ->> '$.file', 'line', json(e -> '$.line'), 'quote', e ->> '$.quote') FROM 根拠 WHERE e IS NOT NULL;
-- 承認の記録は追記だけ。同じ写真の集まりの識別は 2 回追記しない
CREATE VIEW 承認の並び(screen, 順, j) AS
  SELECT screen, CAST(a.key AS INTEGER), json(a.value) FROM 旧, json_each(旧.o, '$.approvals') a
  UNION ALL SELECT g.screen, 1000000, json_object('identity', s ->> '$.setId', 'number', printf('A%03d', ifnull((SELECT json_array_length(o, '$.approvals') FROM 旧 WHERE 旧.screen = g.screen), 0) + 1), 'action', s ->> '$.action', 'answer', 答)
    FROM 画面 g, 本 WHERE NOT EXISTS(SELECT 1 FROM 旧, json_each(旧.o, '$.approvals') a WHERE 旧.screen = g.screen AND a.value ->> '$.identity' = s ->> '$.setId');
CREATE VIEW 記録の字 AS SELECT g.screen, g.順, g.記録, o.o IS NOT NULL AS 旧あり, 全文(g.記録) AS 旧字,
    json_pretty(読み直す(json_object('version', 1, 'url', g.url, 'screen', g.screen, 'environment', json(s -> '$.environment'),
      'items', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 項の並び x WHERE x.screen = g.screen)),
      'masks', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 隠の並び x WHERE x.screen = g.screen)),
      'approvals', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 承認の並び x WHERE x.screen = g.screen)))), '  ') || char(10) AS 字
  FROM 画面 g JOIN 旧 o ON o.screen = g.screen, 本;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, '引数が足りない' 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/基準を書く.sql" 一時:="<一時フォルダ>" 答え:="<答えのファイル>" の形で実行する' 直し方, 2 終了, 0 a, 0 b FROM 引 WHERE tmp = '' OR af = ''
  UNION ALL SELECT sf, sf || ' か ' || af || ' がない', '書く一覧を決める手順と、承認を聞く手順を先に行ってから、もう一度実行する', 2, 1, 0 FROM 本 WHERE NOT (在るか(sf) AND 在るか(af))
  UNION ALL SELECT '答え', '承認の答えが「書く」と同じでない(答え: ' || substr(答, 1, 40) || ')', '承認を、選択肢「書く」か「やめる」でもう一度聞く', 3, 2, 0 FROM 本 WHERE 答 <> '書く'
  UNION ALL SELECT sf, sf || ' か、撮影の計画を読めない', '書く一覧を決める手順からやり直す', 1, 3, 0 FROM 本 WHERE s IS NULL OR p IS NULL
  UNION ALL SELECT '識別', '承認した写真の集まりの識別が、今の写真の集まりの識別と違う(承認のあとに写真が変わった)', '書く一覧を決める手順からやり直し、承認をもう一度聞く', 4, 4, 0 FROM 本 WHERE (SELECT id FROM 今の識別) IS NOT s ->> '$.setId'
  UNION ALL SELECT g.screen, g.screen || ' の基準を作った環境と今の環境が違い、今回書かない条件の基準が残る(環境が違う基準の画像が混ざる)', 'その画面のすべての幅と配色を、同じ実行で作り直す', 1, 5 + g.順, 0
    FROM 画面 g JOIN 旧 o ON o.screen = g.screen, 本 WHERE o.o IS NOT NULL AND 読み直す(o.o -> '$.environment') IS NOT 読み直す(s -> '$.environment')
      AND EXISTS(SELECT 1 FROM 旧項 i WHERE i.screen = g.screen AND NOT EXISTS(SELECT 1 FROM 写 w WHERE w.screen = g.screen AND w.identity = i.identity))
  UNION ALL SELECT screen, screen || ' の隠す箇所 ' || group_concat(selector, '、' ORDER BY 順) || ' に、根拠(ファイル、行、引用)がない', '隠す箇所を決める手順をやり直して、根拠を付ける', 1, 5 + (SELECT 順 FROM 画面 g WHERE g.screen = 根拠.screen), 1 FROM 根拠 WHERE e IS NULL GROUP BY screen
) ORDER BY a, b;
CREATE VIEW 書き物 AS
  SELECT g.順, 0 AS t, w.k, w.f ->> '$.to' AS 名, ハッシュ(道(p ->> '$.e2eDir', w.f ->> '$.to')) IS w.f ->> '$.sha256' AS 同じ,
      json_object('先', 解く(道(p ->> '$.e2eDir', w.f ->> '$.to')), '元', 解く(道(道(tmp, 'result'), w.f ->> '$.from')), '読み直す', json('true')) AS 行 FROM 写 w JOIN 画面 g ON g.screen = w.screen, 本
  UNION ALL SELECT r.順, 1, 0, 'screens/' || r.screen || '/vrt/基準.json', r.旧あり AND r.旧字 IS r.字, json_object('先', 解く(r.記録), '中身', r.字, '形', '../references/基準の記録.schema.json') FROM 記録の字 r;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(行) ORDER BY 順, t, k) FROM 書き物 WHERE NOT 同じ)
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が基準の記録の形に合わない({最初})', '次', 'スクリプトの不具合なので、作者に伝える', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書いたあとの SHA-256 が合わない', '次', '書く先に書けるかを確かめてから、もう一度実行する', '終了', 1, '止める', json('true'))
  UNION ALL SELECT '表示', (SELECT json_group_array(CASE WHEN 同じ THEN '変更なし: ' ELSE '書いた: ' END || 名 ORDER BY 順, t, k) FROM 書き物);
