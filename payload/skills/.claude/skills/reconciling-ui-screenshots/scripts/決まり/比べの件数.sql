-- 比べた写真の状態の並びから、同じ、差あり、そのほかの件数と、compare-shots の終了コード(すべての写真が「同じ」なら 0、ほかは 1)を決める。見た目の差.mjs の compareAll が judgeSync で動かす。入力: 状態(写真ごとの状態の字の並び)。次の手順の名前も決めるときは、動作({字: 動作の JSON の字の書き方})を足す。動作が「比べる」なら報告、ほかは、安定しない写真があれば隠す箇所の決め、ないなら書く一覧の決め(nextStep が使う)
CREATE TABLE 要る入力 AS SELECT '状態' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 数 AS SELECT count(*) AS total, count(*) FILTER (WHERE value = '同じ') AS same, count(*) FILTER (WHERE value IN ('差あり', '大きさが違う')) AS diff FROM ファイル, json_each(中身) WHERE 名前 = '状態';
CREATE VIEW 出す物(名前, 中身) AS SELECT '件数', json_object('total', total, 'same', same, 'diff', diff, 'other', total - same - diff) FROM 数 UNION ALL SELECT '終了', iif(same = total, 0, 1) FROM 数
  UNION ALL SELECT '次の手順', json_quote(CASE
    WHEN (SELECT 中身 ->> '$.字' FROM ファイル WHERE 名前 = '動作') = '"比べる"' THEN '報告を書く'
    WHEN EXISTS (SELECT 1 FROM ファイル, json_each(中身) WHERE 名前 = '状態' AND value = '安定しない') THEN '隠す箇所を決める'
    ELSE '書く一覧を決める' END);
