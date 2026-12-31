-- place が中止するときの「理由」と「ユーザーが次にすること」の 2 行を選ぶ。test-data.mjs の place が judgeSync で読む
-- 入力: 事実 = {比べるだけ, 聞く, 終了}。{場所} {詳しい} {e2e} {元} は呼ぶ側が入れる。比べるだけのときは、ほかのスクリプトの部品として使うので出さない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 事 AS SELECT 中身 ->> '$."比べるだけ"' AS 比べるだけ, 中身 ->> '$."聞く"' AS 聞く, 中身 ->> '$."終了"' AS 終了 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS SELECT '文', CASE
  WHEN 比べるだけ THEN json_array()
  WHEN NOT 聞く THEN json_array('理由: 場所の JSON {場所} を書けない({詳しい})。', 'ユーザーが次にすること: {e2e} に書けるかを確かめてから、もう一度依頼する。')
  WHEN 終了 = 1 THEN json_array('理由: 元のテストケースの JSON {元} の形が違う({詳しい})。', 'ユーザーが次にすること: designing-black-box-test-cases で元のテストケースの JSON を作り直し、ユーザーが承認してから、もう一度依頼する。')
  ELSE json_array('理由: 元のテストケースの JSON {元} を読めないか、場所の JSON を今の中身と比べられない({詳しい})。', 'ユーザーが次にすること: 元のテストケースの JSON と、{e2e} を読めるかを確かめてから、もう一度依頼する。') END FROM 事;
