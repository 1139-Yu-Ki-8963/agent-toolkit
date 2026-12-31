-- 返事を読むための、選べる指摘の 2 つの一覧を作る。free は、閉じた件と前に直さないと決めたずれを除く。open は、閉じた件だけを除く(番号を名指しされたときに使う)
CREATE VIEW r AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS x FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'results')) j;
CREATE VIEW kept AS SELECT j.value ->> '$.指紋' AS print FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'kept'), '$.記録') j WHERE j.value ->> '$.画面のパス' IS (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'screen');
CREATE VIEW o AS SELECT i, x ->> '$.partialFingerprints."uiAlignment/v1"' AS print,
    ifnull(x ->> '$.properties.decision_needed', 0) <> 0 AND x -> '$.properties.選んだ案' = 'null' AS undecided, x
  FROM r WHERE NOT (x ->> '$.properties.状態' IS 'なくなった' OR ifnull(x ->> '$.properties.測れなかった', 0) NOT IN (0, ''));
CREATE VIEW item AS SELECT i, print, json_object('number', x ->> '$.properties.number', 'weight', '直す', 'decision_needed', json(iif(undecided, 'true', 'false')),
    'options', iif(undecided, json_array_length(x, '$.properties.候補'), 0), 'recommended', json(x -> '$.properties.勧め')) AS j FROM o;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'open', json_group_array(json(j)) FROM (SELECT j FROM item ORDER BY i);
INSERT INTO 出力 SELECT 'free', json_group_array(json(j)) FROM (SELECT j FROM item WHERE NOT EXISTS(SELECT 1 FROM kept WHERE kept.print IS item.print) ORDER BY i);
