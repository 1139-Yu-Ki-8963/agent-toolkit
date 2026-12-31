-- 目的: 撮影の計画、撮った写真の一覧、比べた結果から、書く基準の写真の一覧と、写真の集まりの識別(識別と SHA-256 の組を並べて連ねた字の SHA-256)を決め、baseline-set.json に書く
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/基準の一覧.sql" 一時:="<一時フォルダ>"
-- 終了: 0 は書いた。1 は基準を書けない写真がある(外れの行だけを出す)。2 は引数の誤りか、ファイルがないか形に合わないか、動作が「比べる」
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' AS 形の道;
CREATE TABLE 材料(順 INTEGER, 名 TEXT, 道 TEXT, 有 INTEGER, 外れ TEXT);
INSERT INTO 材料 SELECT v.column1, v.column2, 道(tmp, v.column2), 在るか(道(tmp, v.column2)), CASE WHEN 在るか(道(tmp, v.column2)) THEN 形の外れ(形の道 || v.column3 || '.schema.json', 道(tmp, v.column2)) END
  FROM 引, (VALUES (1, 'plan.json', '撮影の計画'), (2, 'shots.json', '撮った写真の一覧'), (3, 'result/結果.json', '比べた結果')) v WHERE tmp <> '';
CREATE VIEW 合う AS SELECT 順, 道 FROM 材料 WHERE 有 AND 外れ ->> '$.code' = 0;
CREATE TABLE 本 AS SELECT (SELECT 読み直す(全文(道)) FROM 合う WHERE 順 = 1) AS p, (SELECT 読み直す(全文(道)) FROM 合う WHERE 順 = 2) AS s, (SELECT 読み直す(全文(道)) FROM 合う WHERE 順 = 3) AS r;
CREATE TABLE 撮 AS SELECT CAST(c.key AS INTEGER) AS k, c.value AS c, c.value ->> '$.id' AS id, i.value AS i
  FROM 本, json_each(本.p, '$.captures') c LEFT JOIN json_each(本.r, '$.items') i ON i.value ->> '$.id' = c.value ->> '$.id';
CREATE VIEW 外れ AS SELECT k, CASE
    WHEN i IS NULL OR i ->> '$.status' IN ('撮れない', '安定しない') THEN '外れ: ' || id || ': 状態が「' || ifnull(i ->> '$.status', 'なし') || '」で、基準にできない(' || CASE WHEN i IS NULL THEN '結果にない' ELSE ifnull(i ->> '$.note', 'undefined') END || ')。直し方: 撮れない原因か、揺れる箇所を直してから、もう一度行う'
    WHEN 本.p ->> '$.mode' = '基準を作る' AND c ->> '$.hasBaseline' THEN '外れ: ' || id || ': 基準の画像が既にある。直し方: 作り直すときは、動作を「基準を作り直す」にする' END AS 行
  FROM 撮, 本;
CREATE TABLE 写 AS SELECT k, id, c, i, 本.p ->> '$.e2eDir' AS e2e, ハッシュ(道(道((SELECT tmp FROM 引), 'result'), i ->> '$.currentFile')) AS h,
    (SELECT x.value FROM json_each(本.s, '$.shots') x WHERE x.value ->> '$.id' = 撮.id AND x.value ->> '$.repeat' = 1 ORDER BY x.key LIMIT 1) AS shot
  FROM 撮, 本 WHERE NOT EXISTS(SELECT 1 FROM 外れ WHERE 行 IS NOT NULL);
CREATE VIEW 一覧の行 AS SELECT k, json_object('identity', c ->> '$.identity', 'id', id, 'screen', c ->> '$.screen', 'url', c ->> '$.url', 'width', json(c -> '$.width'), 'scheme', c ->> '$.scheme',
    'from', i ->> '$.currentFile', 'to', c ->> '$.baselineFile', 'sha256', h, 'imageWidth', json(shot -> '$.width'), 'imageHeight', json(shot -> '$.height'), 'truncated', json(shot -> '$.truncated'),
    'change', CASE WHEN NOT 在るか(道(e2e, c ->> '$.baselineFile')) THEN '新規' WHEN ハッシュ(道(e2e, c ->> '$.baselineFile')) = i ->> '$.currentSha256' THEN '同じ' ELSE '変更' END) AS j FROM 写;
CREATE VIEW 集まり AS SELECT sha256(ifnull((SELECT group_concat(x, char(10) ORDER BY x) FROM (SELECT (j ->> '$.identity') || ':' || (j ->> '$.sha256') AS x FROM 一覧の行)), '')) AS setId;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, '引数が足りない' 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/基準の一覧.sql" 一時:="<一時フォルダ>" の形で実行する' 直し方, 2 終了, 0 順 FROM 引 WHERE tmp = ''
  UNION ALL SELECT 道, 道 || ' がない', '写真を撮って比べる手順を先に行ってから、もう一度実行する', 2, 順 FROM 材料 WHERE NOT 有
  UNION ALL SELECT 道, 名 || ' が形に合わない(' || (外れ ->> '$.lines[0]') || ')', '写真を撮って比べる手順をやり直す', 2, 順 FROM 材料 WHERE 有 AND 外れ ->> '$.code' <> 0
  UNION ALL SELECT '動作', '動作が「比べる」で、基準を書く動作ではない', '動作を「基準を作る」か「基準を作り直す」にして、撮影の計画を作り直す', 2, 4 FROM 本 WHERE p ->> '$.mode' = '比べる'
  UNION ALL SELECT '写真', (SELECT group_concat(行, char(10) ORDER BY k) FROM 外れ), NULL, 1, 5 WHERE EXISTS(SELECT 1 FROM 外れ WHERE 行 IS NOT NULL)
) ORDER BY 順 LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 解く(道(tmp, 'baseline-set.json')), '形', '../references/書く基準の一覧.schema.json', 'json',
      json_object('action', CASE p ->> '$.mode' WHEN '基準を作る' THEN '作る' ELSE '作り直す' END, 'setId', (SELECT setId FROM 集まり), 'environment', json(s -> '$.environment'),
        'files', json((SELECT json_group_array(json(j) ORDER BY k) FROM 一覧の行))))) FROM 引, 本
  UNION ALL SELECT '形の外れ', json_object('理由', 'baseline-set.json が形に合わない({最初})', '次', 'スクリプトの不具合なので、作者に伝える', '終了', 2)
  UNION ALL SELECT '表示', json_array('書く基準の画像: ' || count(*) || ' 枚(新規 ' || count(*) FILTER (WHERE j ->> '$.change' = '新規') || '、変更 ' || count(*) FILTER (WHERE j ->> '$.change' = '変更') || '、同じ ' || count(*) FILTER (WHERE j ->> '$.change' = '同じ') || ')', '写真の集まりの識別: ' || (SELECT setId FROM 集まり)) FROM 一覧の行;
