-- テストケース 1 件のモーダルに出るはずの題と環境を決める。仕様書をブラウザで測る.js が judgeSync で読む
-- 入力: 材料 = {題: JSON の字, 環境, 結果}。実施したのに環境がないときは「記録なし」を出すはず
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材 AS SELECT 中身 ->> '$."題"' AS 題, 刈る(分ける(中身 ->> '$."環境"', '\s*\/\s*e2e.*$') ->> 0) AS 環境, 中身 ->> '$."結果"' AS 結果 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_object('題', replace(題, '`', ''), 'env', CASE WHEN 環境 <> '' THEN 環境 WHEN 結果 IN ('合格', '不合格') THEN '記録なし' ELSE '' END) FROM 材;
