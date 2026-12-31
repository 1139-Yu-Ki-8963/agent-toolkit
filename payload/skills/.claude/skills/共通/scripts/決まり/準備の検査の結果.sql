-- run-prep-checks の後半: コマンドごとの結果から、出す JSON と終了コード(0 はすべて 0、5 は 0 でない検査がある)を作る(決まり/e2eを動かす.json の行 run-prep-checks が流す)
-- 入力の表「値」(名前, 中身=JSON): 検査(番、名、戻 の並び)、結果(番、確、見せる、終了、出力、誤り出力 の並び。確かめでないコマンドの出力は、伏せた字)、工程、受け取る
CREATE TABLE 果 AS SELECT x.key AS i, x.value ->> '$."番"' AS 番, x.value ->> '$."確"' AS 確, x.value ->> '$."見せる"' AS 見せる, x.value ->> '$."終了"' AS 終, x.value ->> '$."出力"' AS 出, x.value ->> '$."誤り出力"' AS 誤 FROM 値, json_each(中身) x WHERE 名前 = '結果';
CREATE TABLE 行 AS SELECT i, 番, 確, 終, o, x.key AS n, x.value AS l, x.value REGEXP '^(承認が外れた提案|元の JSON で片づいた提案): ' AS 知 FROM (SELECT *, 0 AS o, 出 AS t FROM 果 UNION ALL SELECT *, 1, 誤 FROM 果), json_each(分ける(t, '\r?\n')) x WHERE 刈る(x.value) <> '';
-- 確かめは、標準エラーの行のうち提案の知らせのほか。ほかのコマンドは、終了コードの行と、伏せた出力の末尾の 20 行
CREATE TABLE 違反 AS SELECT i, 番, n, l FROM 行 WHERE 確 AND 終 <> 0 AND o = 1 AND NOT 知
  UNION ALL SELECT i, 番, -1, 見せる || ': 終了コード ' || 終 FROM 果 WHERE NOT 確 AND 終 <> 0
  UNION ALL SELECT i, 番, n, l FROM (SELECT *, row_number() OVER (PARTITION BY i ORDER BY o DESC, n DESC) AS 後ろから FROM 行 WHERE NOT 確 AND 終 <> 0) WHERE 後ろから <= 20;
CREATE TABLE まとめ AS SELECT x.key AS k, json_object('number', x.value ->> '$."番"', 'name', x.value ->> '$."名"', 'exitCode', ifnull((SELECT 終 FROM 果 WHERE 番 = x.value ->> '$."番"' AND 終 <> 0 ORDER BY i LIMIT 1), 0), 'returnPhase', x.value ->> '$."戻"',
    'commands', json((SELECT json_group_array(json_object('command', 見せる, 'exitCode', 終) ORDER BY i) FROM 果 WHERE 番 = x.value ->> '$."番"')), 'violations', json((SELECT json_group_array(l ORDER BY i, n) FROM 違反 WHERE 番 = x.value ->> '$."番"'))) AS j
  FROM 値, json_each(中身) x WHERE 名前 = '検査';
CREATE VIEW 出力(名前, 値) AS SELECT 'まとめ', CASE WHEN (SELECT 中身 FROM 値 WHERE 名前 = '受け取る') = 'true'
    THEN json_object('process', ifnull((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '工程'), 'なし'), 'checks', json(全), 'proposals', json((SELECT json_group_array(l ORDER BY i, o, n) FROM 行 WHERE 確 AND 知)), 'allPassed', json(合)) ELSE json_object('checks', json(全), 'allPassed', json(合)) END
    FROM (SELECT (SELECT json_group_array(json(j) ORDER BY k) FROM まとめ) AS 全, iif(EXISTS (SELECT 1 FROM 果 WHERE 終 <> 0), 'false', 'true') AS 合)
  UNION ALL SELECT '終了コード', iif(EXISTS (SELECT 1 FROM 果 WHERE 終 <> 0), '5', '0');
