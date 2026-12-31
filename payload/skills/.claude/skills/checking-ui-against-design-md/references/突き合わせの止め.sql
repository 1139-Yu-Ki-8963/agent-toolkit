-- compare-findings.mjs の止まる条件と、理由と次にすることの文。入力「材料」は {種, …}。種ごとの欄は、引数 {一時, 余り(2 つ目からの引数の数)}、直した行の読み取り {道, 誤り}、直した行の形 {道, 外れ}、直した行のつながり {道, 前, 外れ}、前の回の形 {道, code, 行}、記録 {誤り}、指紋 {誤り}、前の回の番号 {回: [{道, 読めた, 誤り, 最大}]}。前の回の番号は止めず、出す物「数える」に、番号を数える回の位置を返す(読めない一覧は数えない)。問題の 理由 は「理由: 」、直し方 は「ユーザーが次にすること: 」のあとの文で、終了 は終了コード。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡し、戻す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE TABLE 材 AS SELECT 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道, 中身 ->> '$.前' AS 前, 中身 ->> '$.誤り' AS 誤り, 中身 ->> '$.一時' AS 一時, 中身 ->> '$.余り' AS 余り, 中身 ->> '$.code' AS code FROM ファイル WHERE 名前 = '材料';
-- 外れは先の 5 件、前の回の形の行は先の 3 件を並べる
CREATE TABLE 外れ AS SELECT e.key AS 順, e.value AS 文 FROM ファイル f, json_each(f.中身, '$.外れ') e WHERE f.名前 = '材料';
CREATE TABLE 行 AS SELECT e.key AS 順, e.value AS 文 FROM ファイル f, json_each(f.中身, '$.行') e WHERE f.名前 = '材料';
CREATE VIEW 並び(文, 数) AS SELECT (SELECT group_concat(文, ' / ' ORDER BY 順) FROM 外れ WHERE 順 < 5) || iif(count(*) > 5, ' / ほか ' || (count(*) - 5) || ' 件', ''), count(*) FROM 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/compare-findings.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 材 WHERE 種 = '引数' AND (一時 = '' OR 余り > 0)
  UNION ALL SELECT 種, 道 || ' が直した行の形に合わない(' || iif(種 = '直した行の形', 並び.文, 'JSON として読めない: ' || substr(誤り, 1, instr(誤り || char(10), char(10)) - 1)) || ')', 'fixing-ui-against-design-md が書いた直した行.json か確かめ、壊れていれば消してから、もう一度実行する。', 1
    FROM 材, 並び WHERE 種 = '直した行の読み取り' OR (種 = '直した行の形' AND 並び.数 > 0)
  UNION ALL SELECT 種, 道 || ' の直した指摘が、前の回の一覧 ' || 前 || ' の指摘とつながらない(' || 並び.文 || ')', '直したあとに一覧を作り直していれば、直した行.json を別のフォルダに移してから、もう一度実行する。', 1
    FROM 材, 並び WHERE 種 = '直した行のつながり' AND 並び.数 > 0
  UNION ALL SELECT 種, '前の回の一覧 ' || 道 || ' が指摘の一覧の形に合わない(' || ifnull((SELECT group_concat(文, ' / ' ORDER BY 順) FROM 行 WHERE 順 < 3), '') || ')。', '前の回の一覧のファイルを確かめ、このスキルの前の版が書いた一覧なら、最初の突き合わせからやり直す。', iif(code = 2, 2, 1)
    FROM 材 WHERE 種 = '前の回の形' AND code <> 0
  UNION ALL SELECT 種, 誤り || '。', '直さないと決めた箇所の一覧.json が前の版の形(配列)なら、消してから、もう一度実行する。', 1 FROM 材 WHERE 種 = '記録'
  UNION ALL SELECT 種, '指紋の突き合わせが止まった(' || 誤り || ')。', '前の回の一覧と直さないと決めた箇所の一覧を確かめてから、もう一度実行する。', 1 FROM 材 WHERE 種 = '指紋';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '数える', (SELECT json_group_array(e.key) FROM ファイル f, json_each(f.中身, '$.回') e WHERE f.名前 = '材料' AND e.value ->> '$.読めた') FROM 材 WHERE 種 = '前の回の番号';
