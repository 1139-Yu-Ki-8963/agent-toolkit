-- list-report.mjs が一覧の中身を読むときの、止まる条件と文。入力「材料」は {種, …}。種ごとの欄は、読み取り {道, code(読み取りの誤りの code。JSON の形でないときは null), step}、勧める案の形 {型}、一覧の読み取り {道}、一覧の字の形 {道}(JSON として読めないときだけ渡る)、SARIF の形 {道, runs, results}、規則の一覧の形 {rules}、記録(直さないと決めた箇所の一覧を読めなかったときだけ渡る) {読めた, 誤り}、勧める案の有無 {番号, ある}(runs、results、rules は型)。型は「配列」か「ほか」
-- 画面の止め {文(1 行にした ListError の文)}。問題の 理由 は ListError の文(画面の止めでは、理由、直し方、終了コードの 3 つ)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡し、戻す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE TABLE 材 AS SELECT 中身 AS j, 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道 FROM ファイル WHERE 名前 = '材料';
-- 直さないと決めた箇所の一覧が読めないか形に合わないときは、記録なしで続ける
CREATE VIEW 出す物(名前, 中身) AS SELECT '空で続ける', iif(EXISTS (SELECT 1 FROM 材 WHERE 種 = '記録' AND NOT (j ->> '$.読めた')), 'true', 'false');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, 道 || ' を読めない(' || ifnull(j ->> '$.code', 'JSON の形でない') || ')。' || (j ->> '$.step') || ' で書いたかを確かめる', '', 2 FROM 材 WHERE 種 = '読み取り'
  UNION ALL SELECT 種, '勧める案.json が配列でない', '', 2 FROM 材 WHERE 種 = '勧める案の形' AND j ->> '$.型' <> '配列'
  UNION ALL SELECT 種, 道 || ' を読めない。step 8-1 で書いたかを確かめる', '', 2 FROM 材 WHERE 種 = '一覧の読み取り'
  UNION ALL SELECT 種, 道 || ' が JSON の形でない', '', 2 FROM 材 WHERE 種 = '一覧の字の形'
  UNION ALL SELECT 種, 道 || ' が SARIF の形(runs[0].results の配列)でない', '', 2 FROM 材 WHERE 種 = 'SARIF の形' AND (j ->> '$.runs' <> '配列' OR j ->> '$.results' <> '配列')
  UNION ALL SELECT 種, 'DESIGN.mdの規則の一覧.json が rules の配列を持たない', '', 2 FROM 材 WHERE 種 = '規則の一覧の形' AND j ->> '$.rules' <> '配列'
  UNION ALL SELECT 種, '一覧の JSON に指摘 ' || (j ->> '$.番号') || ' の勧める案がない。step 8-3 の references/勧める案を足す.sql を実行する', '', 2 FROM 材 WHERE 種 = '勧める案の有無' AND NOT (j ->> '$.ある')
  UNION ALL SELECT 種, (j ->> '$.文') || '。', 'step 8-3 の references/勧める案を足す.sql を実行したかを確かめてから、もう一度実行する。', 2 FROM 材 WHERE 種 = '画面の止め';
