-- checking-ui-breakage の prepare-items-route.js の、止まる理由と次にすることの文。段を値で、材料を事実(中身)で渡して judgeSync で動かす。
-- 呼ぶ側が持つ字(失敗の文、道)は、ここでは前と後の文だけを返し、呼ぶ側がそのまま挟む。照らし合わせに渡す字は、NUL とサロゲートを U+E000 に替えてある
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 事(段, f) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 答(n INTEGER, 中身 TEXT);

-- prepare-items-route.js の captureStop
CREATE VIEW 準取(m) AS SELECT f ->> '$.line' FROM 事 WHERE 段 = '準備の応答の取得';
INSERT INTO 答 SELECT 1, json_object('前', 'ログインの状態で画面を開けない(', '後', ')', '次', 'プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。ログインの状態のファイルが「なし」のときは、プロジェクトの Playwright の設定の storageState にログインの状態のファイルを決めてから、もう一度実行する') FROM 準取 WHERE instr(m, 'ログインの状態で画面を開けない');
-- 「<API のパス> に当たる応答が <秒数> 秒で来ない」の文を、秒数によらずに見分けるため
INSERT INTO 答 SELECT 2, json_object('前', '', '後', '', '次', '開発サーバーと API のサーバーと開発 DB が動いているかと、依頼の文の URL が、その API を呼ぶ画面の URL かを確かめてから、もう一度実行する') FROM 準取 WHERE regexp('に当たる応答が .* 秒で来ない', m);
INSERT INTO 答 SELECT 3, json_object('前', '', '後', '', '次', '開発 DB に、この画面が描く行を 1 件以上入れてから、もう一度実行する') FROM 準取 WHERE instr(m, 'の応答に、オブジェクトの配列がない');
INSERT INTO 答 SELECT 4, json_object('前', 'API の応答を取れない(', '後', ')', '次', '理由の行が挙げたことを確かめてから、もう一度実行する。Claude Code のサンドボックスの中で「listen EPERM」か Chromium の起動の失敗が出るときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する') FROM 準取;

-- prepare-items-route.js の main: target.json が読めないとき
INSERT INTO 答 SELECT 1, json_object('前', 'target.json を読めない(', '後', ')', '次', '一時フォルダを読めるかを確かめてから、もう一度実行する', '終了', 2) FROM 事 WHERE 段 = '対象を読めない';
-- prepare-items-route.js の db: 前の実行のファイルを写せないとき。次は、置き場の後ろに続ける文
INSERT INTO 答 SELECT 1, json_object('前', '前の実行のアダプタと記録を一時フォルダに写せない(', '後', ')', '次', ' の adapter.ts、adapter-notes.json、adjust.json を読めるかを確かめてから、もう一度実行する', '終了', 2) FROM 事 WHERE 段 = '写せない';
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', COALESCE((SELECT 中身 FROM 答 ORDER BY n LIMIT 1), 'null');
