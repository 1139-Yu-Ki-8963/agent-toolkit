-- 指摘 1 件の表示の名前と添える文と、画面の選択に出せる(直すか直さないかを選べる)表示の名前を決める。list-sarif.mjs の displayOf と SELECTABLE_LABELS が judgeSync で動かす
-- 入力: 指摘 {照合: 直さない記録との照合, 回: 前の回との比較(どちらも字でないときは空の字), 書換: 直しで書き換えた行, 外: 範囲の外, 消: 規則が消えた, 直: 直した記録にある(どれも true かどうか)}。選べる表示の名前だけが要るときは {}
-- 先に: 表示の決まり.sql
CREATE TABLE 要る入力 AS SELECT '指摘' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事実 AS SELECT ifnull(中身 ->> '$."照合"', '') AS 照合, ifnull(中身 ->> '$."回"', '') AS 回, 中身 ->> '$."書換"' AS 書換,
  中身 ->> '$."外"' AS 外, 中身 ->> '$."消"' AS 消, 中身 ->> '$."直"' AS 直 FROM ファイル WHERE 名前 = '指摘';
INSERT INTO 表示の事実 SELECT 0, 照合, 回, 書換, 外, 消, 直 FROM 事実;
CREATE VIEW 添える文(note) AS SELECT
  CASE
    WHEN 照合 IN ('別の決まりの指摘', '直さないと決めた') THEN ''
    WHEN 回 = '変わった' THEN '規則か重さが変わった'
    WHEN 回 IN ('新しく出た', '変わらない') OR 外 OR 消 OR 直 THEN ''
    ELSE '直していないが、今回の突き合わせでは見つからなかった' END
  FROM 事実;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_object('label', 表示, 'note', note) FROM 表示の名前, 添える文
  UNION ALL SELECT '選べる', json_array('残っている', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)');
