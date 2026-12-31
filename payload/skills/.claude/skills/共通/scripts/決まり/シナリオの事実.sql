-- ../shared/シナリオ.sql が読む 中身 と 事実 を作る。呼ぶ決まりは「-- 先に:」で、この決まりと ../shared/シナリオ.sql をこの順に並べる
-- 対象は ファイル「元」。ほかの名前のときは、先の決まりが 表「呼び」に名前を入れる。形の外れ(<名前>の外れ)があるか、対象がないときは、中身を {} にする(形が合わない JSON には、形で書けない決まりを掛けない)
CREATE TABLE IF NOT EXISTS 呼び(名 TEXT);
CREATE VIEW 呼び名 AS SELECT ifnull((SELECT 名 FROM 呼び), '元') AS 名;
CREATE TABLE 元中身 AS SELECT CASE WHEN json_array_length(ifnull((SELECT 中身 FROM ファイル WHERE 名前 = 名 || 'の外れ'), '[]')) > 0 THEN '{}' ELSE ifnull((SELECT 中身 FROM ファイル WHERE 名前 = 名), '{}') END AS j FROM 呼び名;
INSERT INTO ファイル SELECT '中身', '(事実)', j FROM 元中身;
-- 識別(shared/確かめる.mjs の assignIdentities と同じ値)
CREATE TABLE 識元(表, 種類, 欄, p);
INSERT INTO 識元 VALUES ('場面', 'シナリオ', '名前,業務,種類', '$."シナリオ"'), ('流れ', '流れ', '流れ,出典', '$."数えた流れ"'), ('網羅', '網羅', '種類,確かめるべきもの', '$."節"."網羅"'),
  ('足りない', '足りない箇所', '種類,名前', '$."節"."足りない箇所"'), ('指摘', '指摘', 'ファイル,引用,種類', '$."節"."業務の資料への指摘"'), ('仮', '仮', 'テストベースのどこが読めなかったか', '$."節"."仮に決めた点"'),
  ('候補', '候補', '名前,出典', '$."節"."読んだ範囲"."候補"');
CREATE TABLE 識 AS SELECT 表, i, 指紋(種類, 鍵の字, row_number() OVER (PARTITION BY 表, 鍵の字 ORDER BY i) - 1) AS id FROM (
  SELECT t.表, t.種類, x.key AS i, 鍵(CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END, t.欄, '引用') AS 鍵の字
  FROM 識元 t, 元中身 d, json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x);
-- 出典のファイルが、詳細設計の資料と業務の資料の一覧(ファイルかフォルダ)に当たるか。結合のシナリオだけで見る
CREATE TABLE 一覧の道 AS SELECT k.k AS 側, ifnull(実体(つなぐ(r.根, 字(e.value))), つなぐ(r.根, 字(e.value))) AS 道
  FROM 元中身 d, (SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.') AS 根) r, (SELECT '詳' AS k, '$."詳細設計の資料"' AS p UNION ALL SELECT '業', '$."業務の資料"') k,
  json_each(CASE WHEN json_type(d.j, k.p) = 'array' THEN d.j -> k.p ELSE '[]' END) e;
CREATE TABLE 出典の道 AS SELECT s.key AS i, ifnull(実体(つなぐ(r.根, o.value ->> '$."ファイル"')), つなぐ(r.根, o.value ->> '$."ファイル"')) AS 道
  FROM 元中身 d, (SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.') AS 根) r, json_each(CASE WHEN json_type(d.j, '$."シナリオ"') = 'array' THEN d.j -> '$."シナリオ"' ELSE '[]' END) s,
  json_each(CASE WHEN s.type = 'object' AND json_type(s.value, '$."出典"') = 'array' THEN s.value -> '$."出典"' ELSE '[]' END) o
  WHERE d.j ->> '$."工程"' = '結合' AND o.type = 'object' AND json_type(o.value, '$."ファイル"') = 'text';
CREATE TABLE 出典の当たり AS SELECT f.i, f.道, EXISTS (SELECT 1 FROM 一覧の道 b WHERE b.側 = '詳' AND (f.道 = b.道 OR substr(f.道, 1, length(rtrim(b.道, '/')) + 1) = rtrim(b.道, '/') || '/')) AS 詳,
  EXISTS (SELECT 1 FROM 一覧の道 b WHERE b.側 = '業' AND (f.道 = b.道 OR substr(f.道, 1, length(rtrim(b.道, '/')) + 1) = rtrim(b.道, '/') || '/')) AS 業 FROM 出典の道 f;
-- テストの決めごとの、工程の行
CREATE TABLE 決めごとの元 AS SELECT 読み解く(全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/テストの決めごと.json')) AS j;
INSERT INTO ファイル SELECT '事実', '(事実)', json_object('工程の欄', json(CASE WHEN (SELECT 値 FROM 値 WHERE 名前 = '工程の欄') = '0' THEN 'false' ELSE 'true' END),
  '出典', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN d.j ->> '$."工程"' = '結合' THEN json_object('詳', json(CASE WHEN EXISTS (SELECT 1 FROM 出典の当たり a WHERE a.i = s.key AND a.詳) THEN 'true' ELSE 'false' END),
      '業', json(CASE WHEN EXISTS (SELECT 1 FROM 出典の当たり a WHERE a.i = s.key AND a.業 AND NOT a.詳) THEN 'true' ELSE 'false' END)) ELSE '{}' END AS v
    FROM json_each(CASE WHEN json_type(d.j, '$."シナリオ"') = 'array' THEN d.j -> '$."シナリオ"' ELSE '[]' END) s ORDER BY s.key))),
  '決めごと', json((SELECT CASE WHEN e.type IN ('array', 'object') THEN e.value END FROM 決めごとの元 k, json_each(k.j) e WHERE e.key = d.j ->> '$."工程"')),
  '場面', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '場面' ORDER BY i))),
  '流れ', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '流れ' ORDER BY i))),
  '網羅', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '網羅' ORDER BY i))),
  '足りない', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '足りない' ORDER BY i))),
  '指摘', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '指摘' ORDER BY i))),
  '仮', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '仮' ORDER BY i))),
  '候補', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '候補' ORDER BY i)))) FROM 元中身 d;
