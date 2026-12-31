-- 目的: 前の版が書いた準備情報.json の空の字の欄を、どう扱うか決める。説明の必須の欄は「前の版が空で書いた値」、値をそのまま使う必須の欄は空のまま、なくてもよい欄と一覧の要素は除き、作りによって値がない欄は「なし」にする
-- 入力: ファイル「準備情報」(中身)と「形」(references/準備情報.schema.json の中身)
-- 出す物: 「埋め方」= {"data": 埋めたあとの値, "filled": [埋めたか除いた欄の場所], "none": [{"at", "reason"}: 「なし」を入れた欄]}。read-preparation-info.mjs の fillEmpty と、準備の検査/info.sql が使う
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報'), ('形');
-- 欄の名前 __proto__ は、値から落とす
CREATE TABLE 情 AS
  WITH RECURSIVE 落とす(n, doc) AS (
    SELECT 0, (SELECT 中身 FROM ファイル WHERE 名前 = '準備情報')
    UNION ALL SELECT n + 1, json_remove(doc, (SELECT fullkey FROM json_tree(doc) WHERE key = '__proto__' ORDER BY id DESC LIMIT 1)) FROM 落とす WHERE EXISTS (SELECT 1 FROM json_tree(doc) WHERE key = '__proto__'))
  SELECT doc AS j FROM 落とす ORDER BY n DESC LIMIT 1;
CREATE TABLE 形 AS SELECT 中身 AS s FROM ファイル WHERE 名前 = '形';
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM 情, json_tree(j) t;
CREATE INDEX 木の親 ON 木(parent);
-- 形の中の #/$defs/ の参照(1 段)を、参照先の欄に、参照する側の欄を上書きした形にする
CREATE TABLE 参照 AS SELECT '#/$defs/' || d.key AS 名, d.value AS v FROM 形, json_each(s, '$."$defs"') d;
CREATE TABLE 節 AS
  WITH RECURSIVE 道(id, 親, raw, 場, 路, 順) AS (
    SELECT (SELECT id FROM 木 WHERE parent IS NULL), NULL, (SELECT s FROM 形), '$', '[]', ''
    UNION ALL
    SELECT k.id, p.id,
      iif(親.type = 'array',
        coalesce(p.raw -> '$.items', (SELECT v -> '$.items' FROM 参照 WHERE 名 = p.raw ->> '$."$ref"')),
        (SELECT pr.value FROM json_each(coalesce(
            (SELECT o.value FROM json_each(coalesce(p.raw -> '$.oneOf', (SELECT v -> '$.oneOf' FROM 参照 WHERE 名 = p.raw ->> '$."$ref"'))) o
              WHERE EXISTS (SELECT 1 FROM json_each(o.value, '$.properties') q WHERE q.key = k.key) ORDER BY o.key LIMIT 1),
            iif(p.raw -> '$.properties' IS NOT NULL, p.raw, (SELECT v FROM 参照 WHERE 名 = p.raw ->> '$."$ref"'))), '$.properties') pr WHERE pr.key = k.key)),
      p.場 || iif(親.type = 'array', '[' || k.key || ']', '.' || k.key), json_insert(p.路, '$[#]', k.key), p.順 || printf('.%09d', k.id)
    FROM 道 p JOIN 木 親 ON 親.id = p.id JOIN 木 k ON k.parent = p.id WHERE p.raw IS NOT NULL AND 親.type IN ('object', 'array'))
  SELECT * FROM 道;
CREATE INDEX 節の親 ON 節(親);
CREATE INDEX 節のid ON 節(id);
-- 参照を開いた、欄ごとの決まり
CREATE VIEW 開く AS SELECT n.id, n.親, n.場, n.路, n.順, n.raw, r.v AS 先,
    coalesce(n.raw ->> '$.minLength', r.v ->> '$.minLength') AS 短, coalesce(n.raw ->> '$.minItems', r.v ->> '$.minItems') AS 少, coalesce(n.raw ->> '$."$comment"', r.v ->> '$."$comment"') AS 注
  FROM 節 n LEFT JOIN 参照 r ON r.名 = n.raw ->> '$."$ref"';
-- 空の字で、形が 1 字以上を求める欄
CREATE TABLE 空 AS SELECT o.id, o.親, o.場, o.路, o.順, o.注, k.key, p.type AS 親の型 FROM 開く o JOIN 木 k ON k.id = o.id JOIN 木 p ON p.id = o.親
  WHERE k.type = 'text' AND o.raw IS NOT NULL AND k.atom = '' AND o.短 >= 1;
-- 欄の名前を持つ側の形の、必須の欄
CREATE TABLE 欄 AS SELECT e.*, EXISTS (SELECT 1 FROM json_each(coalesce(
      (SELECT o.value FROM json_each(coalesce(h.raw -> '$.oneOf', h.先 -> '$.oneOf')) o WHERE EXISTS (SELECT 1 FROM json_each(o.value, '$.properties') q WHERE q.key = e.key) ORDER BY o.key LIMIT 1),
      iif(h.raw -> '$.required' IS NOT NULL, h.raw, h.先)), '$.required') x WHERE x.value = e.key) AS 必須
  FROM 空 e JOIN 開く h ON h.id = e.親 WHERE e.親の型 = 'object';
-- 作りによって値がないのが正しい欄の「なし」の理由(JSON の字の中身)
CREATE TABLE 作り AS SELECT ifnull(j -> '$.categories."環境".shape.shape.value' = json_quote('起動済みのテスト専用の環境を使う'), 0) AS 起動済み,
    ifnull(json_type(j, '$.categories."ログイン".facts') = 'array' AND json_array_length(j, '$.categories."ログイン".facts') = 0 AND json_type(j, '$.categories."ログイン".elements') = 'array' AND json_array_length(j, '$.categories."ログイン".elements') = 0
      AND json_type(j, '$.categories."アカウント".roles') = 'array' AND json_array_length(j, '$.categories."アカウント".roles') = 0, 0) AS 画面なし FROM 情;
CREATE TABLE なし AS SELECT 欄.id, 欄.場, 欄.順, CASE
    WHEN 場 = '$.categories.データ.counting.dbFile.value' THEN (SELECT json_quote(iif(起動済み, '起動済みのテスト専用の環境を使う形なので、表の写しを残さない', '')) FROM 作り)
    WHEN 場 = '$.categories.環境.shape.runningUrl.value' THEN (SELECT json_quote(iif(起動済み, '', '起動済みの環境を使わない形なので、つなぐ URL がない')) FROM 作り)
    WHEN instr(場, '$.categories.ログイン.urls.') = 1 THEN (SELECT json_quote(iif(画面なし, 'ログインの仕方、ログインで使う部品、役割が 1 行もないので、ログインを持たないアプリとみなした(推測)。ログインがあるときは、URL を書く', '')) FROM 作り)
    WHEN instr(場, '$.categories.データ.kinds[') = 1 AND key IN ('create', 'read', 'remove') THEN (
      SELECT '"「' || 名字 || '」は、ないことを確かめるデータなので、作る、読む、消す手段がない"'
      FROM (SELECT CASE json_type(名)
            WHEN 'text' THEN substr(名, 2, length(名) - 2)
            WHEN 'array' THEN (SELECT group_concat(CASE a.type WHEN 'text' THEN substr(名 -> a.fullkey, 2, length(名 -> a.fullkey) - 2) WHEN 'null' THEN '' WHEN 'object' THEN '[object Object]' ELSE 名 -> a.fullkey END, ',' ORDER BY a.key) FROM json_each(名) a)
          END AS 名字 FROM (SELECT (SELECT j FROM 情) -> (SELECT t.fullkey || '.name' FROM 情, json_tree(j) t WHERE t.id = 欄.親) AS 名))
      WHERE instr(名字, 'がない') OR instr(名字, '0 件'))
  END AS 理由 FROM 欄;
DELETE FROM なし WHERE 理由 IS NULL OR 理由 = '""';
CREATE TABLE 結果 AS
  -- 必須でなしでない欄のうち、値をそのまま使う欄は残す
  SELECT 欄.id, 欄.順, 欄.場, 欄.路, CASE WHEN なし.id IS NOT NULL THEN 'なし' WHEN 必須 AND instr(欄.場, '.evidence[') = 0 AND key <> 'healthUrl'
      AND (key IN ('cwd', 'stop', 'create', 'read', 'remove', 'count', 'file') OR 注 IS 'HTML では、コマンドや URL と同じ、等幅の字で出す' OR regexp('\.cleanupRows\[\d+\]\.(name|value)$', 欄.場)) THEN '残す'
    WHEN 必須 THEN '埋める' ELSE '除く' END AS 扱い FROM 欄 LEFT JOIN なし ON なし.id = 欄.id
  UNION ALL SELECT id, 順, 場, 路, '要素' FROM 空 WHERE 親の型 = 'array';
-- 空の字を除くと要素が足りなくなる一覧は、1 つの要素を「前の版が空で書いた値」にする
CREATE TABLE 足りない AS SELECT o.id, o.路 FROM 開く o JOIN 木 k ON k.id = o.id
  WHERE k.type = 'array' AND o.少 >= 1 AND EXISTS (SELECT 1 FROM 木 c WHERE c.parent = o.id) AND (SELECT count(*) FROM 空 e WHERE e.親 = o.id) = (SELECT count(*) FROM 木 c WHERE c.parent = o.id);
-- 場所を出す順は、欄を文書の順にたどる順。一覧は、空の要素をまとめて先に出し、残りの要素の中をあとでたどる
CREATE TABLE 並び AS
  WITH RECURSIVE 道(id, 順) AS (SELECT id, '' FROM 節 WHERE 親 IS NULL UNION ALL
    SELECT n.id, p.順 || printf('.%d%09d', NOT (k.type = 'array' AND EXISTS (SELECT 1 FROM 空 e WHERE e.id = n.id)), n.id) FROM 道 p JOIN 節 n ON n.親 = p.id JOIN 木 k ON k.id = p.id)
  SELECT * FROM 道;
CREATE INDEX 並びのid ON 並び(id);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
-- 置く操作を先に、除く操作を文書の後ろの物から当てる(一覧の番号がずれないように)
CREATE TABLE 操作(n INTEGER PRIMARY KEY, 路 TEXT, 値 TEXT);
INSERT INTO 操作(路, 値) SELECT 路, json_quote(iif(扱い = 'なし', 'なし', '前の版が空で書いた値')) FROM 結果 WHERE 扱い IN ('なし', '埋める');
INSERT INTO 操作(路, 値) SELECT 路, json_array('前の版が空で書いた値') FROM 足りない;
INSERT INTO 操作(路, 値) SELECT 路, NULL FROM 結果 WHERE 扱い = '除く' OR (扱い = '要素' AND NOT EXISTS (SELECT 1 FROM 足りない t WHERE t.id = (SELECT 親 FROM 空 e WHERE e.id = 結果.id))) ORDER BY id DESC;
CREATE VIEW 道付き AS SELECT n, 値, '$' || ifnull((SELECT group_concat(iif(s.type = 'integer', '[' || s.value || ']', '."' || s.value || '"'), '' ORDER BY s.key) FROM json_each(路) s), '') AS 道 FROM 操作;
CREATE TABLE 埋めた AS
  WITH RECURSIVE 当て(n, doc) AS (
    SELECT 0, (SELECT j FROM 情)
    UNION ALL SELECT o.n, iif(o.値 IS NULL, json_remove(a.doc, o.道), json_set(a.doc, o.道, json(o.値))) FROM 当て a JOIN 道付き o ON o.n = a.n + 1)
  SELECT doc FROM 当て ORDER BY n DESC LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '埋め方', json_object(
  'data', json((SELECT doc FROM 埋めた)),
  'filled', json((SELECT json_group_array(場 ORDER BY 並び.順) FROM 結果 JOIN 並び USING (id) WHERE 扱い IN ('埋める', '除く', '要素'))),
  'none', json((SELECT json_group_array(json_object('at', 場, 'reason', json(理由)) ORDER BY 並び.順) FROM なし JOIN 並び USING (id))));
