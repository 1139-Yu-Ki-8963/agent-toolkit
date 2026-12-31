-- make-fix-request.mjs の止まる条件、理由と次にすることの文、選べる指摘。入力「材料」は {種, …}。種ごとの欄は、一覧の形 {道, code, 行}、選べる指摘 {指摘: [{display, not_found_again}], 表示: [選べる表示の名前]}、記録の読み取り {道, 誤り}、選び直し {道}、答え {道, 文, 終える答え}、選べる指摘の数 {道, 件}、答えの読み {道, 古い, ok, unknown, bad}
-- 問題の 終了 は make-fix-request.mjs の終了コードで、終了 1 の 理由 は「理由: 」、直し方 は「ユーザーが次にすること: 」のあとの文、終了 5 と 6 の 理由 は標準出力の 1 行。出す物「位置」は、選べる指摘の、指摘の中の位置。出す物「選び直し」は、選び直してもらうときの次にすることの文。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡し、戻す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('材料');
CREATE TABLE 材 AS SELECT 中身 AS j, 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 欠け(文) AS SELECT '一覧にない番号: ' || group_concat(e.value, '、' ORDER BY e.key) FROM 材, json_each(材.j, '$.unknown') e HAVING count(*) > 0;
CREATE VIEW 不明(文) AS SELECT '読み取れない返事: ' || group_concat(e.value, '、' ORDER BY e.key) FROM 材, json_each(材.j, '$.bad') e HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, 道 || ' が指摘の一覧の形に合わない(' || ifnull((SELECT group_concat(e.value, ' / ' ORDER BY e.key) FROM json_each(材.j, '$.行') e WHERE e.key < 3), '') || ')。', '突き合わせ直して一覧を作り直してから、もう一度実行する。', 1
    FROM 材 WHERE 種 = '一覧の形' AND j ->> '$.code' IS NOT 0
  UNION ALL SELECT 種, (j ->> '$.誤り') || '。', 道 || ' を別のフォルダに移してから、もう一度「直して」と頼む。', 1 FROM 材 WHERE 種 = '記録の読み取り'
  -- 前後の空白(JavaScript の \s の字)と句点の違いで、読めない答えにしないため
  UNION ALL SELECT 種, '直しを頼まずに終えます。一覧の HTML: ' || 道, '', 6 FROM 材 WHERE 種 = '答え'
    AND trim(j ->> '$.文', char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279, 12290)) = j ->> '$.終える答え'
  UNION ALL SELECT 種, '選べる指摘が 0 件なので、直しを頼みません。一覧の HTML: ' || 道, '', 6 FROM 材 WHERE 種 = '選べる指摘の数' AND j ->> '$.件' = 0
  UNION ALL SELECT 種, (j ->> '$.古い') || '。今の一覧の HTML ' || 道 || ' で選び直してください。', '', 5 FROM 材 WHERE 種 = '答えの読み' AND j ->> '$.古い' <> ''
  UNION ALL SELECT 種, ifnull((SELECT 文 FROM 欠け), '') || iif(EXISTS (SELECT 1 FROM 欠け) AND EXISTS (SELECT 1 FROM 不明), '。', '') || ifnull((SELECT 文 FROM 不明), ''), '', 5
    FROM 材 WHERE 種 = '答えの読み' AND j ->> '$.古い' = '' AND NOT (j ->> '$.ok');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置', (SELECT json_group_array(e.key ORDER BY e.key) FROM 材, json_each(材.j, '$.指摘') e
    WHERE e.value ->> '$.display' IN (SELECT value FROM json_each(材.j, '$.表示')) AND NOT ifnull(e.value ->> '$.not_found_again', 0))
  UNION ALL SELECT '選び直し', json_quote(道 || ' の「直す指摘を選ぶ」で選び直し、「チャットに貼る文をコピー」でできた文を、チャットに貼る。') FROM 材 WHERE 種 = '選び直し';
