-- 前の回の決めた記録(出力先のフォルダ、なければテストケースの JSON があるフォルダ)を選ぶ(決まりの行「-- 先に:」で読む)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE VIEW v0 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '出力' AND 値 <> '') AS 出力, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時,
  (SELECT 値 FROM 値 WHERE 名前 = '記録のパス') AS 記録, (SELECT 値 FROM 値 WHERE 名前 = '元の記録のパス') AS 元の記録,
  (SELECT j ->> '$."工程"' FROM テスト) AS 工程, ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') = 'array' FROM テスト), 0) AS 配列;
CREATE VIEW v1 AS SELECT *, '決めた記録-' || ifnull(工程, 'undefined') || '.json' AS 名 FROM v0;
CREATE VIEW v AS SELECT *, 出力 || '/' || 名 AS 記録の先,
  CASE WHEN NOT EXISTS (SELECT 1 FROM 読めない WHERE 名 = '記録' AND ない) THEN 出力 || '/' || 名
    WHEN NOT EXISTS (SELECT 1 FROM 読めない WHERE 名 = '元の記録' AND ない) THEN 親(p) || '/' || 名 END AS 使う記録,
  CASE WHEN NOT EXISTS (SELECT 1 FROM 読めない WHERE 名 = '記録' AND ない) THEN '記録' ELSE '元の記録' END AS 使う名 FROM v1;
CREATE VIEW 前 AS SELECT f.中身 AS j FROM ファイル f, v WHERE v.使う記録 IS NOT NULL AND f.名前 = v.使う名;
CREATE VIEW 記録の行 AS SELECT e.key AS 順, e.value AS d, e.value ->> '$."仮の番号"' AS n, e.value ->> '$."中身のハッシュ"' AS h FROM 前, json_each(前.j, '$."決めた記録"') e;
CREATE VIEW 記録の問題(順, 場所, 理由, 直し方, 終了) AS
  SELECT 1, '引数', '引数が足りない', '<テストケースの JSON> <出力先のフォルダ> <一時フォルダ> と、記録= 元の記録= を渡す', 2 FROM v WHERE p IS NULL OR 出力 IS NULL OR 一時 IS NULL OR 記録 IS NULL OR 元の記録 IS NULL
  UNION ALL SELECT 2, 道, 理由, 次, 1 FROM 読めない WHERE 名 = 'テスト'
  UNION ALL SELECT 3, '引数', '記録= と 元の記録= が、出力先のフォルダと、テストケースの JSON があるフォルダの「' || 名 || '」でない', '記録="' || 記録の先 || '" 元の記録="' || 親(p) || '/' || 名 || '" を渡して、もう一度実行する', 2 FROM v
    WHERE 解く(記録) <> 解く(記録の先) OR 解く(元の記録) <> 解く(親(p) || '/' || 名)
  UNION ALL SELECT 4, r.道, r.理由, r.次, 1 FROM 読めない r, v WHERE r.名 = v.使う名 AND v.使う記録 IS NOT NULL
  UNION ALL SELECT 5, x.道, '決めた記録の形に外れる: ' || CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '決めた値の一覧のパス') THEN v.使う記録 || '(' || x.文 || ')' ELSE x.文 || '(' || v.使う記録 || ')' END, '決めた記録のファイルを確かめる', 1 FROM 外れ x, v WHERE x.名 = v.使う名 AND v.使う記録 IS NOT NULL;
