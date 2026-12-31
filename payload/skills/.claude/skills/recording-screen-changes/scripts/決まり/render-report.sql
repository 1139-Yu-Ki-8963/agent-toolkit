-- shared/HTMLを作る.mjs が、結果.json(表 入力)から assets/レポート.html に入れる値を取り出す。写真(パス) は、証跡のフォルダの画像を data URL にする
CREATE TABLE 写 AS SELECT f.value AS f, min(s.key * 1000000 + w.key * 10 + k.o) AS o
  FROM 入力, json_each(入力.j, '$.画面') s, json_each(s.value, '$.幅ごと') w,
    (SELECT 1 AS o, '$.前の写真' AS p UNION ALL SELECT 2, '$.後の写真' UNION ALL SELECT 3, '$.違う所') k, json_each(w.value, k.p) f
  WHERE ifnull(f.value, '') <> '' GROUP BY f.value;
CREATE TABLE 組 AS SELECT g.key AS i, g.value AS j FROM 入力, json_each(入力.j, '$.撮った画面にない修正') g;
CREATE VIEW 修正 AS SELECT 組.i, f.key AS n, CASE WHEN f.type = 'text' THEN json_object('plain', 1, 'text', f.value)
  ELSE json_object('plain', 0, 'no', f.value ->> '$.番号', 'text', f.value ->> '$.文',
    'files', ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(f.value, '$.ファイル')), '')) END AS o
  FROM 組, json_each(組.j, '$.修正') f;
CREATE VIEW 出力 AS SELECT json_object(
  'before', j ->> '$.前の日時', 'after', j ->> '$.後の日時', 'stale', j ->> '$.反映されていない疑い',
  'changed', (SELECT count(*) FROM json_each(j, '$.画面') WHERE value ->> '$.結果' = '変わった'),
  'unknown', (SELECT count(*) FROM json_each(j, '$.画面') WHERE value ->> '$.結果' = '比べられない'),
  'same', (SELECT count(*) FROM json_each(j, '$.画面') WHERE value ->> '$.結果' = '変わらない'),
  'unplaced', CASE WHEN EXISTS (SELECT 1 FROM 組) THEN json_object('count', (SELECT count(*) FROM 修正),
    'groups', json((SELECT json_group_array(json_object('noPath', json_type(組.j, '$.パス') = 'null', 'path', 組.j ->> '$.パス',
      'fixes', json((SELECT json_group_array(json(o) ORDER BY n) FROM 修正 WHERE 修正.i = 組.i))) ORDER BY 組.i) FROM 組))) END,
  'images', json((SELECT json_group_object(f, 写真(f) ORDER BY o) FROM 写))
) AS json FROM 入力;
