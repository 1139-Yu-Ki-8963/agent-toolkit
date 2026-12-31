-- 抜き出した決まりの引用のうち、ルールの文書の本文にあるものを決める。rule-examples.mjs の quoteFacts が、judgeSync で動かす
-- 照合(中身): {原文: 本文そのまま, 本文: [記号とタグを外した本文 2 つ], 引用: [{形: 前後の空白を除いた文, 刈: 同じ文, 字: 記号とタグを外した文}]}
-- 原文、本文、刈、字は、UTF-16 の 1 単位に U+10000 を足した 1 字にしてある。本文の印 U+FFFC は U+1FFFC(131068)になる
-- 出す物の ある: 本文にある引用の、引用の中の順番(0 始まり)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 本 AS SELECT DISTINCT e.value AS 文 FROM ファイル, json_each(中身, '$."本文"') e WHERE 名前 = '照合';
CREATE TABLE 引 AS SELECT e.key AS 番, e.value ->> '$."形"' AS 形, e.value ->> '$."刈"' AS 刈, e.value ->> '$."字"' AS 字 FROM ファイル, json_each(中身, '$."引用"') e WHERE 名前 = '照合';
-- 印のある本文を、1 字ずつに分ける
CREATE TABLE 本の字(本 INTEGER, 位 INTEGER, 符 INTEGER, 次 INTEGER, PRIMARY KEY (本, 位)) WITHOUT ROWID;
INSERT INTO 本の字 SELECT 本.rowid, e.key, unicode(e.value), lead(unicode(e.value)) OVER (PARTITION BY 本.rowid ORDER BY e.key) FROM 本, json_each(分ける(本.文, '')) e WHERE instr(本.文, char(131068)) > 0;
CREATE INDEX 本の字の符 ON 本の字(本, 符);
-- 引用の字を進める数
CREATE TABLE 歩(n INTEGER);
INSERT INTO 歩 VALUES (1), (2);
-- 同じ字の引用は、1 回だけ調べる。本文にそのまま並んでいれば当たり
CREATE TABLE 字(字 TEXT PRIMARY KEY, 長 INTEGER, 当 INTEGER);
INSERT INTO 字 SELECT DISTINCT 字, length(字), EXISTS (SELECT 1 FROM 本 WHERE instr(本.文, 引.字) > 0) FROM 引 WHERE 字 <> '';
-- 印のある本文では、印が引用の 1 字か 2 字に当たる。本文の位置 i と引用の位置 k を並べて進め、引用の終わりに届く道が 1 つ見つかった時点で打ち切る(先へ進んだ道から試す。同じ位置の組は 2 度調べない)
UPDATE 字 SET 当 = 1 WHERE NOT 当 AND EXISTS (SELECT 1 FROM 本 WHERE EXISTS (
  WITH RECURSIVE 道(i, k) AS (
    SELECT 位, 0 FROM 本の字 WHERE 本の字.本 = 本.rowid AND (符 = 131068 OR (符 = unicode(字.字) AND (字.長 = 1 OR 次 = 131068 OR 次 = unicode(substr(字.字, 2, 1)))))
    UNION SELECT i + 1, k + n FROM 道 CROSS JOIN 本の字 b ON b.本 = 本.rowid AND b.位 = 道.i CROSS JOIN 歩
      WHERE k + n <= 字.長 AND (b.符 = 131068 OR (n = 1 AND b.符 = unicode(substr(字.字, k + 1, 1))))
        AND (k + n = 字.長 OR b.次 = 131068 OR b.次 = unicode(substr(字.字, k + n + 1, 1)))
    ORDER BY 2 DESC)
  SELECT 1 FROM 道 WHERE k = 字.長));
-- 図や画像だけの決まりの引用は、リファレンスの「図「<説明の文>」(<ファイルの名前か URL>)」の形で書き、本文の文ではないので、本文と照らさない(alt が空の画像の説明の文も、この形の「」の中に書く)。ほかは、一字一句の写しか、記号とタグを外した字の並びが本文にあれば当たり
CREATE VIEW 出す物(名前, 中身) AS SELECT 'ある', json_group_array(番) FROM 引
  WHERE 形 REGEXP '^図「[^」]*」[(（][^)）]*[)）]$'
    OR (刈 <> '' AND instr((SELECT 中身 ->> '$."原文"' FROM ファイル WHERE 名前 = '照合'), 刈) > 0)
    OR 字 IN (SELECT 字 FROM 字 WHERE 当);
