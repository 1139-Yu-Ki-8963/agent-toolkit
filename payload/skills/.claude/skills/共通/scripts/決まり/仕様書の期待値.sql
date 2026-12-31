-- 仕様書の一覧を絞り込んだときに残るはずの件数と行を決める。仕様書をブラウザで測る.js が judgeSync で読む
-- 入力: 材料 = {結果の種類, 行: [{結果, シナリオ, 業務}], シナリオのファイル, シナリオ: [選ぶ字。'' はすべて], 業務: [同じ]}。字は JSON の字で、ない値は ''
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 行 AS SELECT v.key AS i, v.value ->> '$."結果"' AS 結果, v.value ->> '$."シナリオ"' AS シナリオ, v.value ->> '$."業務"' AS 業務 FROM 材, json_each(j, '$."行"') v;
CREATE TABLE 種 AS SELECT v.key AS k, v.value AS 名 FROM 材, json_each(j, '$."結果の種類"') v;
CREATE VIEW 有 AS SELECT j ->> '$."シナリオのファイル"' AS シナリオあり FROM 材;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_object(
  'total', (SELECT count(*) FROM 行),
  'counts', json((SELECT json_group_array((SELECT count(*) FROM 行 WHERE 結果 = 名) ORDER BY k) FROM 種)),
  'hasScn', (SELECT シナリオあり FROM 有),
  'hasBiz', (SELECT シナリオあり FROM 有) AND EXISTS (SELECT 1 FROM 行 WHERE 業務 <> ''),
  'シナリオ', json((SELECT json_group_array((SELECT count(*) FROM 行 WHERE s.value = '' OR シナリオ = s.value) ORDER BY s.key) FROM 材, json_each(j, '$."シナリオ"') s)),
  '業務', json((SELECT json_group_array(json_object(
      '行', json((SELECT json_group_array(i ORDER BY i) FROM 行 WHERE b.value = '' OR 業務 = b.value)),
      '結果', json((SELECT json_group_array((SELECT count(*) FROM 行 WHERE (b.value = '' OR 業務 = b.value) AND 結果 = 名) ORDER BY k) FROM 種))) ORDER BY b.key) FROM 材, json_each(j, '$."業務"') b)));
