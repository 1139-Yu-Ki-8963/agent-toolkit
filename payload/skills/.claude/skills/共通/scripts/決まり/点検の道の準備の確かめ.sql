-- prepare-items-route.js が、点検の道ごとの準備の前に、中止にする target.json の外れを挙げる決まり。問題は判定の順に並び、prepare-items-route.js は先頭の 1 件の理由と直し方で中止する
-- 入力: 材(欄 route は点検の道の字で、字でないときは null。欄 kitDir と componentName は、その欄の型の名前)
-- route は JSON の字のまま比べる(NUL の字を持つ値が、SQL の字の終わりで切れて、知っている道と同じにならないように)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'target.json', 理由, '理由の行が挙げたことを確かめてから、もう一度実行する', 2 FROM (
    SELECT 'target.json の点検の道 route が、ブラウザ側、DB、API のどれでもない' AS 理由 FROM ファイル WHERE 名前 = '材' AND (中身 -> '$.route') NOT IN ('"ブラウザ側"', '"DB"', '"API"')
    UNION ALL SELECT 'target.json に準備の一式のフォルダ kitDir か部品の名前 componentName がない' FROM ファイル WHERE 名前 = '材' AND (中身 -> '$.route') = '"DB"' AND (中身 ->> '$.kitDir' <> 'string' OR 中身 ->> '$.componentName' <> 'string'));
