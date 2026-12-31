-- 決めた値の一覧の決めた値で、語「仮-<n>」を置き換え、前提条件の仮の番号を外し、節の決めた仮の行を書き換えた新しい版のテストケースの JSON を、一時フォルダの書く中身のフォルダと、出力先のフォルダに、同じ中身で書く(step 7-1)。
-- 出力先のフォルダにある、同じ形の名前の最も大きい番号の版と中身が同じときは書かず、その版を新しい版とする
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ> 出力:=<出力先のフォルダ> 決めた値の一覧=<一時フォルダ>/決めた値の一覧.json。終了は 0、1(読めない、仮が節にない、書けない)、2(引数)
-- 先に: 仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時,
  (SELECT CASE WHEN substr(値, -1) = '/' THEN substr(値, 1, length(値) - 1) ELSE 値 END FROM 値 WHERE 名前 = '出力' AND 値 <> '') AS 出力,
  (SELECT j ->> '$."工程"' FROM テスト WHERE json_type(j, '$."工程"') = 'text') AS 工程;
CREATE VIEW 決 AS SELECT ROW_NUMBER() OVER (ORDER BY e.key) AS k, e.value ->> '$."仮の番号"' AS n, e.value ->> '$."決めた値"' AS 値, e.value ->> '$."決めた人"' AS 人, e.value ->> '$."決めた日"' AS 日
  FROM ファイル f, json_each(f.中身, '$."決めた値"') e WHERE f.名前 = '決めた値の一覧';
CREATE VIEW ケ AS SELECT e.fullkey AS 道 FROM テスト t, json_each(t.j, '$."テストケース"') e WHERE json_type(t.j, '$."テストケース"') = 'array' AND e.type = 'object';
CREATE VIEW 部 AS SELECT b.fullkey AS 道, b.key AS 名 FROM ケ, テスト t, json_each(t.j, ケ.道 || '."前提条件"') b WHERE b.type IN ('object', 'array');
-- 置き換える字の欄(前提条件の各部の字、準備、手順、期待結果)
CREATE VIEW 欄(道, 元) AS
  SELECT x.fullkey, x.value FROM 部, テスト t, json_each(t.j, 部.道) x WHERE x.type = 'text'
  UNION ALL SELECT ケ.道 || '."準備"', t.j ->> (ケ.道 || '."準備"') FROM ケ, テスト t WHERE json_type(t.j, ケ.道 || '."準備"') = 'text'
  UNION ALL SELECT s.fullkey || '."' || f.column1 || '"', s.value ->> ('$."' || f.column1 || '"') FROM ケ, テスト t, json_each(t.j, ケ.道 || '."手順"') s, (VALUES ('手順'), ('期待結果')) f
    WHERE s.type = 'object' AND json_type(s.value, '$."' || f.column1 || '"') = 'text';
-- 開始する画面の URL が空で、仮の番号がすべて決まるときは、値がそのまま URL になる(k は、それを起こす決めた値)
CREATE VIEW URL(道, k, 値) AS SELECT 部.道 || '."URL"', d.k, d.値 FROM 部, テスト t, 決 d WHERE 部.名 = '開始する画面' AND json_type(t.j, 部.道 || '."URL"') = 'text' AND t.j ->> (部.道 || '."URL"') = ''
  AND json_type(t.j, 部.道 || '."仮の番号"') = 'array'
  AND NOT EXISTS (SELECT 1 FROM json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value NOT IN (SELECT n FROM 決))
  AND d.k = (SELECT max(m) FROM (SELECT min(x.k) AS m FROM 決 x, json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value = x.n GROUP BY x.n));
CREATE VIEW 置き換え(道, 元, s, 件) AS WITH RECURSIVE r(道, 元, k, s, 件) AS (
    SELECT 欄.道, 欄.元, 0, 欄.元, 0 FROM 欄 WHERE 欄.道 NOT IN (SELECT 道 FROM URL)
    UNION ALL SELECT 道, '', k, 値, 1 FROM URL
    UNION ALL SELECT r.道, r.元, d.k,
      (SELECT group_concat(x.value, d.値 || '(テストのために決めた値)' ORDER BY x.key) FROM json_each(分ける(r.s, '仮-' || d.n || '(?!\d)')) x),
      r.件 + (SELECT count(*) - 1 FROM json_each(分ける(r.s, '仮-' || d.n || '(?!\d)')))
    FROM r JOIN 決 d ON d.k = r.k + 1)
  SELECT 道, 元, s, 件 FROM r WHERE k = (SELECT count(*) FROM 決);
CREATE VIEW 直し(道, x, 型) AS
  SELECT 道, s, 0 FROM 置き換え WHERE s IS NOT 元
  UNION ALL SELECT 部.道 || '."仮の番号"', (SELECT json_group_array(a.value ORDER BY a.key) FROM json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value NOT IN (SELECT n FROM 決)), 1
    FROM 部, テスト t WHERE json_type(t.j, 部.道 || '."仮の番号"') = 'array' AND EXISTS (SELECT 1 FROM json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value IN (SELECT n FROM 決))
  UNION ALL SELECT '$."節"."仮に決めた点"[' || r.順 || ']."仮に決めた中身"', '決めた: ' || d.値 || '(決めた人: ' || d.人 || '、決めた日: ' || d.日 || '。テストのために決めた値)', 0
    FROM 決 d JOIN 仮の行 r ON r.番号 = d.n AND r.順 = (SELECT min(順) FROM 仮の行 m WHERE m.番号 = d.n)
    WHERE r.決めた = 0 AND d.k = (SELECT min(k) FROM 決 y WHERE y.n = d.n);
CREATE VIEW 新(j) AS WITH RECURSIVE e AS (SELECT ROW_NUMBER() OVER () AS i, 道, x, 型 FROM 直し),
  r(i, j) AS (SELECT 0, j FROM テスト UNION ALL SELECT e.i, json_set(r.j, e.道, CASE WHEN e.型 THEN json(e.x) ELSE e.x END) FROM r JOIN e ON e.i = r.i + 1)
  SELECT 読み直す(j) FROM r ORDER BY i DESC LIMIT 1;
-- 同じ工程の「テストケース-<工程>-仮を決めた版-<番号>.json」の、出力先と JSON があるフォルダの中の最大の番号
CREATE VIEW 版 AS SELECT d.順, d.dir, f.value AS 名, CAST(json_extract(全部の語('^テストケース-' || 逃がす(v.工程) || '-仮を決めた版-(\d+)\.json$', f.value), '$[0]') AS INTEGER) AS 番
  FROM v, (SELECT 0 AS 順, 出力 AS dir FROM v UNION ALL SELECT 1, 親(p) FROM v WHERE 親(p) <> 出力) d, json_each(一覧(d.dir, 0)) f
  WHERE f.value REGEXP ('^テストケース-' || 逃がす(v.工程) || '-仮を決めた版-\d+\.json$');
CREATE VIEW 最大 AS SELECT ifnull(max(番), 0) AS m, (SELECT dir FROM 版 ORDER BY 番 DESC, 順 LIMIT 1) AS dir, (SELECT 名 FROM 版 ORDER BY 番 DESC, 順 LIMIT 1) AS 名 FROM 版 WHERE 番 > 0;
CREATE VIEW 同じ AS SELECT ifnull((SELECT 解く(dir) = 解く((SELECT 出力 FROM v)) AND 全文(dir || '/' || 名) = json_pretty((SELECT j FROM 新), '  ') || char(10) FROM 最大 WHERE m > 0), 0) AS 同;
CREATE VIEW 先 AS SELECT 同, m + NOT 同 AS 番号, 'テストケース-' || v.工程 || '-仮を決めた版-' || (m + NOT 同) || '.json' AS 名, v.工程, v.出力, v.一時 FROM 同じ, 最大, v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が足りない。' AS 理由, 'テスト= 一時:= 出力:= 決めた値の一覧= の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM v
    WHERE p IS NULL OR 一時 IS NULL OR 出力 IS NULL OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '決めた値の一覧のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 道, 'テストケースの JSON ' || 道 || ' を JSON として読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')。', 'ファイルの場所と中身を確かめてから、もう一度実行する。', 1
    FROM 読めない, 値 WHERE 名 = 'テスト' AND 値.名前 = 'テストの誤り'
  UNION ALL SELECT 3, 道, 理由, 次, 1 FROM 読めない WHERE 名 = '決めた値の一覧'
  UNION ALL SELECT 3, 名, 理由, 次, 1 FROM 外れの問題
  UNION ALL SELECT 4, p, 'テストケースの JSON に 節.仮に決めた点 がない。', 'テストケースの JSON の形を確かめてから、もう一度実行する。', 1 FROM v WHERE ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') FROM テスト), '') <> 'array'
  UNION ALL SELECT 5 + k / 100000.0, p, '決めた値の仮の番号 ' || n || ' が、節.仮に決めた点 にない。', '決めた値の一覧と、テストケースの JSON の節の仮の番号を確かめてから、もう一度実行する。', 1 FROM 決, v WHERE n NOT IN (SELECT 番号 FROM 仮の行 WHERE 番号 IS NOT NULL)
  UNION ALL SELECT 6, p, 'テストケースの JSON の工程が読めない。', 'テストケースの JSON の工程を確かめてから、もう一度実行する。', 1 FROM v WHERE 工程 IS NULL) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', json_array(一時 || '/書く中身') FROM v
  UNION ALL SELECT '書く', CASE WHEN 同 THEN json_array() ELSE json_array(json_object('先', 一時 || '/書く中身/' || 名, 'json', json((SELECT j FROM 新))), json_object('先', 出力 || '/' || 名, 'json', json((SELECT j FROM 新)))) END FROM 先
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダと出力先のフォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('新しい版のファイル名', 名, '新しい版のパス', 出力 || '/' || 名, '新しい版の番号', 番号, 'テスト仕様書の HTML のパス', 出力 || '/テスト仕様書-' || 工程 || '-仮を決めた版-' || 番号 || '.html',
    '変更なし', json(CASE WHEN 同 THEN 'true' ELSE 'false' END), '置き換えた欄の件数', (SELECT ifnull(sum(件), 0) FROM 置き換え))) FROM 先;
