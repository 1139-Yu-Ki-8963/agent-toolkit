-- make-db-tests.js が、記入の JSON の読み、雛形の印の入れ残し、values.json の形を確かめる決まり
-- 入力: 値 段と、事実(段ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
--   読み: 何(読む物の呼び名)、ファイル。JSON として読めなかったときだけ呼ぶ
--   読みの止まり: 読み の欄と、呼び方(--verify、--plan-only、ふつう)。理由は、標準エラーに出す文の全部
--   雛形の印: 印([雛形の中の { 字: 印の全体, 名 }])、値の名([入れる値の名前])
--   残った印: 残り([値を入れたあとに残った最初の印。ないときは空の配列])
--   sets の形: sets(values.json の sets。中身は空にして渡す。ないときは欄がない)、組([sets の組ごとの {型(配列、ほか), 数}])。出す物「行の数」は、配列の組の行の合計
--   控え: 読めた、組([控えの child と parent の {型, 数}])。出す物「残す」は、主キーの控えを残すか
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 読めない(呼び方, 文) AS SELECT 呼び方, substr(文, 1, instr(文 || char(10), char(10)) - 1) FROM
  (SELECT j ->> '$."呼び方"' AS 呼び方, (j ->> '$."何"') || ' を JSON として読めない(' || (j ->> '$."ファイル"') || ')' AS 文 FROM 事 WHERE 段 = '読みの止まり');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '行の数', (SELECT COALESCE(SUM(g.value ->> '$."数"'), 0) FROM 事, json_each(j, '$."組"') g WHERE 段 = 'sets の形' AND g.value ->> '$."型"' = '配列')
  -- 読めないときも残す(消すと、入れた行を見分けられなくなる)
  UNION ALL SELECT '残す', iif(EXISTS (SELECT 1 FROM 事 WHERE 段 = '控え' AND (NOT (j ->> '$."読めた"') OR EXISTS (SELECT 1 FROM json_each(j, '$."組"') g WHERE g.value ->> '$."型"' = '配列' AND g.value ->> '$."数"' > 0))), 'true', 'false');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 段, (j ->> '$."何"') || ' を JSON として読めない(' || (j ->> '$."ファイル"') || ')', '', 2 FROM 事 WHERE 段 = '読み'
  UNION ALL SELECT '読みの止まり', '失敗: ' || 文 || iif(呼び方 = '--verify', '', char(10) || '理由: ' || iif(呼び方 = '--plan-only', 'テスト用の DB に入れる行の計画を書けない', '点検用の設定とテストを書けない') || '(' || 文 || ')' || char(10) || 'ユーザーが次にすること: 理由の行が挙げたファイルと記入を確かめてから、もう一度実行する'), '', 2 FROM 読めない
  UNION ALL SELECT * FROM (SELECT 段, '雛形に値を入れ残した印がある: ' || (m.value ->> '$."字"'), '', 2 FROM 事, json_each(j, '$."印"') m
    WHERE 段 = '雛形の印' AND (m.value ->> '$."名"') NOT IN (SELECT value FROM json_each(j, '$."値の名"')) ORDER BY m.key LIMIT 1)
  UNION ALL SELECT 段, '雛形に値を入れ残した印がある: ' || (j ->> '$."残り"[0]'), '', 2 FROM 事 WHERE 段 = '残った印' AND json_array_length(j, '$."残り"') > 0
  UNION ALL SELECT 段, 'values.json に sets がない', '', 2 FROM 事 WHERE 段 = 'sets の形' AND json_type(j, '$."sets"') IS NOT 'object';
