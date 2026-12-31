-- 直しの 1 件が、今の定義に当てられるかを決める。definition.mjs の repair と applyFixes が、直しを 1 件当てる前に呼ぶ(直しは 直し.schema.json の形に合う物だけが来る)
-- 入力(すべて中身): 定義、直し(1 件)、言葉(assets/言葉の一覧.json)。問題 は多くて 1 行。場所 は、断る前に作っておく並びの数(definition.mjs の TOUCH)で、0 は、並びを見る前に断る直し
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('定義'), ('直し'), ('言葉'));
CREATE TABLE 引 AS SELECT d, x, w, x ->> '$.直し' AS 種, x ->> '$.工程' AS 工程, x ->> '$.情報' AS 情報, x ->> '$.種類' AS 種類, x ->> '$.パス' AS パス, ifnull(x ->> '$.見出し', '') AS 見出し, x ->> '$.決めごと' AS 決めごと, ifnull(x ->> '$.決め', '') AS 決め, x ->> '$.値' AS 値
  FROM (SELECT max(中身) FILTER (WHERE 名前 = '定義') AS d, max(中身) FILTER (WHERE 名前 = '直し') AS x, max(中身) FILTER (WHERE 名前 = '言葉') AS w FROM ファイル);
-- 定義の場所(JSON ポインタ)
CREATE TABLE 場所 AS WITH RECURSIVE 木 AS (SELECT t.id, t.parent, t.key FROM 引, json_tree(引.d) t), 下 AS (SELECT id, '' AS p, NULL AS k, 0 AS 深さ FROM 木 WHERE parent IS NULL
  UNION ALL SELECT 木.id, p || '/' || 欄の道(木.key), 木.key, 深さ + 1 FROM 下 JOIN 木 ON 木.parent = 下.id) SELECT p, k, 深さ FROM 下;
-- 資料との対応の、工程、行、資料
CREATE TABLE 行 AS SELECT p.key AS 工程, r.key AS k, r.value AS r, p.type = 'array' AS 並び FROM 引, json_each(引.d, '$.資料との対応') p, json_each(CASE p.type WHEN 'array' THEN p.value WHEN 'object' THEN json_array(json(p.value)) ELSE '[]' END) r WHERE r.type = 'object';
CREATE TABLE 資料 AS SELECT 行.工程, 行.並び, 行.r ->> '$.情報' AS 情報, e.value ->> '$.種類' AS 種類, e.value ->> '$.パス' AS パス, 表示(e.value -> '$.パス') AS 道の字, ifnull(e.value ->> '$.見出し', '') AS 見出し
  FROM 行, json_each(CASE json_type(行.r, '$.資料') WHEN 'array' THEN 行.r -> '$.資料' ELSE '[]' END) e WHERE e.type = 'object';
CREATE TABLE 同じ AS SELECT 資料.* FROM 資料, 引 WHERE 資料.並び AND 資料.工程 = 引.工程 AND 資料.情報 = 引.情報 AND 資料.パス = 引.パス AND 資料.見出し = 引.見出し;
CREATE TABLE 決 AS SELECT e.key AS k, e.value ->> '$.名前' AS 名, e.value AS r FROM 引, json_each(w -> '$.決めごと' -> 引.工程) e;
CREATE TABLE 値たち AS SELECT e.value ->> '$.値' AS 値 FROM 引, json_each(引.d, '$.パスの中の値') e WHERE e.type = 'object';
CREATE TABLE 欄 AS SELECT key AS k, value AS 名 FROM json_each('["チャットで渡す情報","資料のフォルダ","パスの中の値","資料との対応","テストの決めごと"]');

CREATE VIEW 外れ(順, 作る, 文) AS
  SELECT 0, 0, '定義が JSON のオブジェクトでない。直し方: 別のパスで「新しく作る」を依頼する' FROM 引 WHERE 種 IS NULL AND json_type(d) IS NOT 'object'
  UNION ALL SELECT 1, 0, '欄「' || (x ->> '$.欄') || '」が、定義に無い。直し方: 次の欄から選ぶ: ' || (SELECT group_concat(名, '、' ORDER BY k) FROM 欄) FROM 引
    WHERE 種 = '欄を作り直す' AND x ->> '$.欄' NOT IN (SELECT 名 FROM 欄 UNION ALL SELECT k FROM 場所 WHERE 深さ = 1)
  UNION ALL SELECT 1, 0, '場所「' || (x ->> '$.場所') || '」が、定義に無い。直し方: 「確かめる」の外れの行にある場所を、そのまま書く' FROM 引 WHERE 種 = '場所を消す' AND ifnull((SELECT group_concat('/' || 欄の道(replace(replace(value, '~1', '/'), '~0', '~')), '' ORDER BY key) FROM json_each(分ける(x ->> '$.場所', '/')) WHERE key > 0), '') NOT IN (SELECT p FROM 場所 WHERE 深さ > 1 AND k <> 'length')
  UNION ALL SELECT 1, 0, '情報「' || 情報 || '」が、言葉の一覧の ' || 工程 || ' に無い。直し方: 次の名前から選ぶ: ' || ifnull((SELECT group_concat(value ->> '$.名前', '、' ORDER BY key) FROM json_each(w -> '$.求める情報' -> 工程)), '') FROM 引
    WHERE 情報 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(w -> '$.求める情報' -> 工程) WHERE value ->> '$.名前' = 情報)
  UNION ALL SELECT 2, 1, '同じ資料がすでにある: ' || パス || '。直し方: この直しを消す' FROM 引 WHERE 種 = '資料を足す' AND 種類 IN (SELECT 種類 FROM 同じ)
  UNION ALL SELECT 2, 1, '消す資料が無い: ' || パス || '。直し方: 定義にある資料のパスと見出しを、そのまま書く' FROM 引 WHERE 種 = '資料を消す' AND NOT EXISTS (SELECT 1 FROM 同じ WHERE ifnull(引.種類, '') IN ('', 同じ.種類))
  -- 種類まで同じ資料はどれを消しても同じなので、種類が 2 つ以上あるときだけ断る
  UNION ALL SELECT 3, 1, '同じパスと見出しの資料が ' || (SELECT count(*) FROM 同じ) || ' 件あるので、どれを消すかが決まらない: ' || パス || '。直し方: この直しに、消す資料の「種類」を書く' FROM 引
    WHERE 種 = '資料を消す' AND ifnull(種類, '') = '' AND (SELECT count(DISTINCT ifnull(種類, char(0))) FROM 同じ) > 1
  UNION ALL SELECT 2, 0, '決めごと「' || 決めごと || '」が、言葉の一覧の ' || 工程 || ' に無い。直し方: 次の決めごとから選ぶ: ' || ifnull((SELECT group_concat(名, '、' ORDER BY k) FROM 決), '') FROM 引 WHERE 種 = '決めを替える' AND 決めごと NOT IN (SELECT 名 FROM 決)
  UNION ALL SELECT 3, 1, '「' || 決めごと || '」の値「' || 決め || '」は選べない。直し方: 次の値から選ぶ: ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.選べる値')) FROM 引 JOIN 決 ON 名 = 決めごと
    WHERE 種 = '決めを替える' AND 決め <> '' AND 決め IS NOT r ->> '$.既定' AND 決め NOT IN (SELECT value FROM json_each(r, '$.選べる値'))
  UNION ALL SELECT 2, 1, '種類「' || 種類 || '」を使っている資料が残っている。直し方: 先に「資料を消す」で、この種類の資料をすべて消す' FROM 引 WHERE 種 = '種類を消す' AND 種類 IN (SELECT 種類 FROM 資料)
  UNION ALL SELECT 3, 2, '資料のフォルダ に種類「' || 種類 || '」が無い。直し方: この直しを消す' FROM 引 WHERE 種 = '種類を消す' AND NOT EXISTS (SELECT 1 FROM json_each(d, '$.資料のフォルダ') WHERE key = 種類)
  -- パスに書く形と同じ、波かっこの囲みが 1 つだけの形かを見る
  UNION ALL SELECT 2, 1, '値「' || 値 || '」が {名前} の形でない。直し方: 名前を波かっこ 1 組で囲んで書く' FROM 引 WHERE 種 = 'パスの中の値を足す' AND NOT regexp('^\{[^\{\}]+\}$', 値)
  UNION ALL SELECT 3, 1, '値「' || 値 || '」はすでにある。直し方: この直しを消す' FROM 引 WHERE 種 = 'パスの中の値を足す' AND 値 IN (SELECT 値 FROM 値たち)
  UNION ALL SELECT 2, 1, '値「' || 値 || '」が無い。直し方: 定義にある値の名前を書く' FROM 引 WHERE 種 = 'パスの中の値を消す' AND NOT EXISTS (SELECT 1 FROM 値たち v WHERE v.値 = 引.値)
  UNION ALL SELECT 3, 2, '値「' || 値 || '」は、資料のパスで使われている。直し方: 先に「資料を消す」で、この値を使う資料をすべて消す' FROM 引 WHERE 種 = 'パスの中の値を消す' AND EXISTS (SELECT 1 FROM 資料 WHERE instr(道の字, 引.値));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 作る, 文, NULL, 1 FROM 外れ ORDER BY 順 LIMIT 1;
