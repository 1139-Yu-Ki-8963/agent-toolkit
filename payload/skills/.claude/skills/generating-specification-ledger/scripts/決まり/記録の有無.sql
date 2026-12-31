-- 目的: 記録かファイルがないときに、止めるか、飛ばすか、残すかを決める(仕様台帳.mjs の assignNumbers、copyCited、resolveSame、applyAnswers が使う)
-- 入力: 事実(中身の欄「種」は 回、写し、記載、答えの行。回は {ある}、写しは {一覧: [{ある, ファイル}]}、記載は {引けた: [真偽]}、答えの行は {pendingを指す, 行がある})
-- 出す物: 判定。写しと記載は使う場所の番号の配列、答えの行は飛ばすかの真偽。回は、今の回がないと問題(終了 1)になる
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE VIEW 元(d, 種) AS SELECT 中身, 中身 ->> '$."種"' FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '番号', '作業中の spec.db に今の回がない', '文書、コード、テストの解析の step を行ってから、もう一度実行する', 1 FROM 元 WHERE 種 = '回' AND NOT d ->> '$."ある"';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '判定', (SELECT json_group_array(e.key ORDER BY e.key) FROM json_each(d, '$."一覧"') e WHERE e.value ->> '$."ある"' AND e.value ->> '$."ファイル"') FROM 元 WHERE 種 = '写し'
  UNION ALL SELECT '判定', (SELECT json_group_array(e.key ORDER BY e.key) FROM json_each(d, '$."引けた"') e WHERE e.value) FROM 元 WHERE 種 = '記載'
  UNION ALL SELECT '判定', iif(d ->> '$."pendingを指す"' AND NOT d ->> '$."行がある"', 'true', 'false') FROM 元 WHERE 種 = '答えの行';
