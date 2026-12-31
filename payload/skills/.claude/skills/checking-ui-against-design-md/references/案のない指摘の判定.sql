-- 指摘の組ごとに、案が 1 つも残らないので外すかを決める。merge-findings.js が judgeSync で読む
-- 入力: 組 = [[指摘ごとの案の数]]
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('組');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_group_array(外す ORDER BY 順) FROM (
  SELECT g.key AS 順, NOT EXISTS (SELECT 1 FROM json_each(g.value) n WHERE n.value > 0) AS 外す FROM ファイル f, json_each(f.中身) g WHERE f.名前 = '組');
