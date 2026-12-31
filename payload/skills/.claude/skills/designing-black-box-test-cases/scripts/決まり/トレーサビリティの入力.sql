-- make-trace.mjs が読む 2 つの JSON と、見出しの一覧の合否と、止まる文を決める
-- 入力(中身)は、次の 4 つのうち 1 つ
--   読めない = {道, 符号, 文}(読めなかった JSON と、誤りの e.code と e.message)
--   範囲 = {道, 配列(見出しの一覧が配列か), 行: [null | {範囲(行の範囲があるか)}]}
--   行の欄 = {道, 配列(欄「行」が配列か)}
--   見出し = {ファイル, 行: [{始め, 今(ファイルのその行の見出し。ないときは null), 字(一覧の見出し。字でないときは null), 欠け(一覧に見出しの欄がないか), 表示}]}
-- 問題 は、外れがあるときの 1 行(終了 1)。出す物 空の行 は、行の範囲がない行より先に null の行があるとき [1]。字にできない は、外れの行の見出しを字にできないとき、その位置だけを持つ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT 名前, 中身 AS j FROM ファイル;
CREATE TABLE 先頭 AS SELECT e.type AS 型 FROM 元, json_each(元.j -> '$."行"') e WHERE 名前 = '範囲' AND (e.type = 'null' OR e.value ->> '$."範囲"' = 0) ORDER BY e.key LIMIT 1;
CREATE TABLE 違い AS SELECT CAST(e.key AS INTEGER) AS i, 元.j ->> '$."ファイル"' AS ファイル, e.value ->> '$."始め"' AS 始め, e.value ->> '$."表示"' AS 表示
  FROM 元, json_each(元.j -> '$."行"') e
  WHERE 名前 = '見出し' AND NOT (e.value ->> '$."今"' IS NULL AND e.value ->> '$."欠け"' OR e.value ->> '$."今"' IS NOT NULL AND e.value ->> '$."字"' IS e.value ->> '$."今"')
  ORDER BY e.key LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', (j ->> '$."道"') || ' を JSON として読めない(' || coalesce(nullif(j ->> '$."符号"', ''), j ->> '$."文"') || ')', 'パスと中身を確かめてから、もう一度実行する', 1 FROM 元 WHERE 名前 = '読めない'
  UNION ALL SELECT '', (j ->> '$."道"') || ' の見出しの一覧に、行の範囲がない', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1
    FROM 元 WHERE 名前 = '範囲' AND (j ->> '$."配列"' = 0 OR (SELECT 型 FROM 先頭) = 'object')
  UNION ALL SELECT '', (j ->> '$."道"') || ' に、欄「行」の配列がない', '欄「行」に、決まりのある行を配列で書いてから、もう一度実行する', 1 FROM 元 WHERE 名前 = '行の欄' AND j ->> '$."配列"' = 0
  UNION ALL SELECT '', ファイル || ' の ' || 始め || ' 行が、見出しの一覧の見出し「' || 表示 || '」でない(シナリオを作ったあとに、ファイルが変わった)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 1
    FROM 違い WHERE 表示 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '空の行', (SELECT json_group_array(1) FROM 先頭 WHERE 型 = 'null')
  UNION ALL SELECT '字にできない', (SELECT json_group_array(i) FROM 違い WHERE 表示 IS NULL);
