-- テストのための決まり。決まり/まとめ.sql/上限の差.sql が読み取った、対([{b, a}])ごとの増えた上限の並び [{name, value, at}] と、証([{e, v, p}])ごとの、根拠にできない理由を出す
-- 先に: ../../決まり/まとめ.sql/上限の差.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
INSERT INTO 上限の対 SELECT x.key, x.value ->> 'b', x.value ->> 'a' FROM ファイル, json_each(中身) x WHERE 名前 = '対';
INSERT INTO 根拠の確かめ(e, v, project) SELECT x.value -> 'e', x.value ->> 'v', x.value ->> 'p' FROM ファイル, json_each(中身) x WHERE 名前 = '証';
CREATE VIEW 出す物(名前, 中身) AS SELECT '上限', json_group_array(json((SELECT json_group_array(json_object('name', name, 'value', value, 'at', at) ORDER BY at, i) FROM 増えた上限 z WHERE z.p = t.p)) ORDER BY t.p) FROM 上限の対 t
  UNION ALL SELECT '理由', json_group_array(理由 ORDER BY rowid) FROM 根拠の確かめ;
