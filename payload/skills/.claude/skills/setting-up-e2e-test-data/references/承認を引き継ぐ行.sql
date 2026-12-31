-- 突き合わせの提案ごとに、承認を引き継ぐ前の行を決める。test-data.mjs の matching が judgeSync で読む
-- 入力: 事実 = {提案: [[ID, 元の文, 直す案]], 前: [[ID, 元の文, 直す案]](承認を写す元の行)}。3 つはどれも JSON の字(型と字を、SQL で変えないため。欄がないときは null)
-- 出す物「同じ行」: 提案の順の、3 つが同じ最初の前の行の番号(0 始まり)。ないときは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 前の行 AS SELECT p.key AS i, p.value ->> 0 AS id, p.value ->> 1 AS 文, p.value ->> 2 AS 案 FROM ファイル f, json_each(f.中身, '$."前"') p WHERE f.名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS SELECT '同じ行', (SELECT json_group_array((SELECT min(i) FROM 前の行 y WHERE y.id = x.value ->> 0 AND y.文 = x.value ->> 1 AND y.案 = x.value ->> 2) ORDER BY x.key)
  FROM ファイル f, json_each(f.中身, '$."提案"') x WHERE f.名前 = '事実');
