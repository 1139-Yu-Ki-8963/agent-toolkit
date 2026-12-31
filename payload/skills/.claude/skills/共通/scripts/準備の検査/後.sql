-- 目的: 止まる理由か、違反の行と最後の「問題あり」の行を「問題」にし、違反がなければ「問題なし」を出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 文, NULL, 終了 FROM (SELECT * FROM 止 ORDER BY o, n LIMIT 1)
  UNION ALL SELECT '', (SELECT group_concat(文, char(10)) FROM (SELECT 文 FROM 外れ ORDER BY rowid)) || char(10) || '問題あり: ' || 名 || ' ' || (SELECT count(*) FROM 外れ) || ' 件。直し方: ' || 直し方, NULL, 1
    FROM 確かめ WHERE EXISTS (SELECT 1 FROM 外れ) AND NOT EXISTS (SELECT 1 FROM 止);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY o, i) FROM (SELECT 0 AS o, rowid AS i, 文 FROM 注記 UNION ALL SELECT 1, 0, '問題なし: ' || 名 FROM 確かめ))
  UNION ALL SELECT '外れ', (SELECT json_group_array(文 ORDER BY rowid) FROM 外れ) UNION ALL SELECT '注記', (SELECT json_group_array(文 ORDER BY rowid) FROM 注記 WHERE NOT EXISTS (SELECT 1 FROM 止));
