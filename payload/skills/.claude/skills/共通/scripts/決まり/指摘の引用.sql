-- 指摘の行ごとに、ファイルの行の文から引用(空白の連続を 1 つの空白にして、前後を除いた字)を作り、行を読めない指摘を外れにする。designing-black-box-test-cases の write-test-cases-json.js と、designing-business-flow-test-scenarios の write-scenarios-json.js が、指摘に引用と指紋を足す前に呼ぶ
-- 入力(すべて中身): 指摘=[{番号, ファイル, 行}] の配列、探す=ファイルの相対パスを解くフォルダの配列(並びの先にあるフォルダの、読めるファイルを使う)、文={前, 後}(外れの文の、番号の前と、文の終わりに置く字)
-- 問題 は、行を読めない指摘ごとに 1 行(終了 1。指摘の並びの順)。出す物「引用」は、指摘と同じ並びの配列(行を読めない指摘は null)
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('指摘'), ('探す'), ('文'));
-- 行 は、JavaScript が数と比べるときと同じ読み方で数にする(true は 1、数の字は数)
CREATE TABLE 指 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS r, e.value -> '$.ファイル' AS f, e.value -> '$.行' AS l,
    CASE json_type(e.value, '$.行') WHEN 'true' THEN 1 WHEN 'false' THEN 0 WHEN 'null' THEN 0 ELSE 数(表示(e.value -> '$.行')) END AS n
  FROM ファイル x, json_each(x.中身) e WHERE x.名前 = '指摘';
CREATE TABLE 道 AS SELECT i, (SELECT つなぐ(d.value, 指.f ->> '$') FROM ファイル x, json_each(x.中身) d WHERE x.名前 = '探す' AND 行の数(つなぐ(d.value, 指.f ->> '$')) IS NOT NULL ORDER BY d.key LIMIT 1) AS 道 FROM 指 WHERE json_type(f) = 'text';
CREATE TABLE 引 AS SELECT 指.*, CASE WHEN 整数か(n) AND n BETWEEN 1 AND 行の数(道.道) THEN そろえ(行の文(道.道, n)) END AS 引用 FROM 指 LEFT JOIN 道 USING (i);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 表示(f), (SELECT 中身 ->> '$.前' FROM ファイル WHERE 名前 = '文') || 表示(r -> '$.番号') || ': ' || 表示(f) || ' の ' || 表示(l) || ' 行を読めない' || (SELECT 中身 ->> '$.後' FROM ファイル WHERE 名前 = '文'), NULL, 1 FROM 引 WHERE 引用 IS NULL ORDER BY i;
CREATE VIEW 出す物(名前, 中身) AS SELECT '引用', (SELECT json_group_array(引用 ORDER BY i) FROM 引);
