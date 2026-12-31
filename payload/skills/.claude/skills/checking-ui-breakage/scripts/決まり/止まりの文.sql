-- checking-ui-breakage のスクリプトの、止まる理由と次にすることの文と、失敗の文の行からの合否。段を値で、材料を事実(中身)で渡して judgeSync で動かす。
-- 呼ぶ側が持つ字(失敗の文、道)は、ここでは前と後の文だけを返し、呼ぶ側がそのまま挟む。照らし合わせに渡す字は、NUL とサロゲートを U+E000 に替えてある
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, f) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
-- project-parts.mjs の planRecord: 準備情報が JSON として読めないときは止める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '準備情報', (f ->> '$."道"') || ' を JSON として読めない(' || (f ->> '$."行"') || ')', (f ->> '$."道"') || ' を JSON の形に直してから、もう一度実行する。', 2 FROM 事 WHERE 段 = '準備情報を読めない';
CREATE TABLE 答(n INTEGER, 中身 TEXT);

-- measure-breaks.js の readJson: JSON として読めないファイルは、読み取りの誤りの文で止める。終了コードは 2
INSERT INTO 答 SELECT 1, json_object('文', f ->> '$.msg', '終了', 2) FROM 事 WHERE 段 = 'JSON でない';

-- measure-breaks.js の captureStop: --capture の失敗の文から、止まり方を決める
CREATE VIEW 取得(m) AS SELECT f ->> '$.msg' FROM 事 WHERE 段 = '応答の取得';
INSERT INTO 答 SELECT 1, json_object('前', 'ログインの状態で画面を開けない(', '後', ')', '次', 'プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。ログインの状態のファイルが「なし」のときは、プロジェクトの Playwright の設定の `storageState` にログインの状態のファイルを決めてから、もう一度実行する。') FROM 取得 WHERE instr(m, 'ログインの状態で画面を開けない');
INSERT INTO 答 SELECT 2, json_object('前', '', '後', '', '次', '開発サーバーと API のサーバーと開発 DB が動いているかと、依頼の文の URL が、その API を呼ぶ画面の URL かを確かめてから、もう一度実行する。') FROM 取得 WHERE instr(m, '秒で来ない');
INSERT INTO 答 SELECT 3, json_object('前', '', '後', '', '次', '開発 DB に、この画面が描く行を 1 件以上入れてから、もう一度実行する。') FROM 取得 WHERE instr(m, 'オブジェクトの配列がない');
INSERT INTO 答 SELECT 4, json_object('前', 'API の応答を取れない(', '後', ')', '次', (SELECT f ->> '$."ほか"' FROM 事)) FROM 取得;

-- measure-screen.js の passStop: 呼んだスクリプトの「理由: 」「ユーザーが次にすること: 」の最初の行を選ぶ。両方に続きの字があれば、その 2 行で止める
CREATE VIEW 渡行(n, 字) AS SELECT e.key, e.value FROM 事, json_each(f, '$."行"') e WHERE 段 = '呼んだ先の失敗';
CREATE VIEW 渡(理, 次) AS SELECT (SELECT min(n) FROM 渡行 WHERE substr(字, 1, 4) = '理由: '), (SELECT min(n) FROM 渡行 WHERE substr(字, 1, 13) = 'ユーザーが次にすること: ');
INSERT INTO 答 SELECT 1, json_object('理', 理, '次', 次) FROM 渡 WHERE (SELECT length(字) > 4 FROM 渡行 WHERE n = 理) AND (SELECT length(字) > 13 FROM 渡行 WHERE n = 次);

-- measure-screen.js の decideBreaks: 入れた行が DB に入らないか画面に出ないのは、アプリごとの作りの違いなので、合わせる
INSERT INTO 答 SELECT 1, 'true' FROM 事 WHERE 段 = '崩れの決定の失敗' AND regexp('^(DB が|画面に出た点検用の行が|点検用のデータの画面が描かれない)', f ->> '$.line');

-- measure-screen.js の fromStart: ブラウザ側と API を除いた点検の道は、DB でなければ止める
INSERT INTO 答 SELECT 1, json_object('前', '確定した入力の点検の道が「ブラウザ側」「API」「DB」のどれでもない(', '後', ')') FROM 事 WHERE 段 = '点検の道' AND f ->> '$.route' IS NOT 'DB';

-- measure-screen.js の fromHeadings: 項目にしない見出しの確かめの出力の「外れ:」「進展なし:」の行。あれば不合格
CREATE VIEW 出行(n, 字) AS SELECT e.key, e.value FROM 事, json_each(f, '$."行"') e WHERE 段 = '見出しの外れ';
INSERT INTO 答 SELECT 1, json_group_array(n ORDER BY 組, n) FROM (
  SELECT 1 AS 組, n FROM 出行 WHERE substr(字, 1, 3) = '外れ:' UNION ALL SELECT 2, n FROM 出行 WHERE substr(字, 1, 5) = '進展なし:') HAVING count(*) > 0;

-- measure-screen.js の readJson: 読めないか JSON でないときは、止めて終了コード 2。前と後の間に、呼ぶ側が誤りの文の 1 行目を挟む
INSERT INTO 答 SELECT 1, json_object('前', ' を読めない(', '後', ')', '次', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', '終了', 2) FROM 事 WHERE 段 = '記録を読めない';

-- measure-breaks.js の routeApi: 応答に行の配列がないときの外れの文。間に、呼ぶ側が道と場所を挟む
INSERT INTO 答 SELECT 1, json_object('前', ' の応答に、行の配列(場所: ', '後', ')がない', '本体', '応答そのもの') FROM 事 WHERE 段 = '応答の行がない' AND f ->> '$."無"';

-- measure-breaks.js の decide: 観点ごとの結果の種類。直す、決める、別の観点に記載、対象外、問題なしの順で決める
-- 画面に出た行が上限で少ない観点は、問題なしにせず「一部だけ点検」にする
INSERT INTO 答 SELECT 1, json_group_array(json_object('kind', iif(kind = '問題なし' AND 上限, '一部だけ点検', kind), 'n', n) ORDER BY k) FROM (
  SELECT e.key AS k, e.value ->> '$."上限"' AS 上限,
    CASE WHEN e.value ->> '$.f' THEN '直す' WHEN e.value ->> '$.d' THEN '決める' WHEN e.value ->> '$.e' THEN '別の観点に記載'
      WHEN e.value ->> '$.id' <> '画面の条件' AND (NOT e.value ->> '$.mine' OR e.value ->> '$.rej' = e.value ->> '$.mine') THEN '対象外' ELSE '問題なし' END AS kind,
    CASE WHEN e.value ->> '$.f' THEN e.value ->> '$.f' WHEN e.value ->> '$.d' THEN e.value ->> '$.d' WHEN e.value ->> '$.e' THEN e.value ->> '$.e'
      WHEN e.value ->> '$.id' <> '画面の条件' AND (NOT e.value ->> '$.mine' OR e.value ->> '$.rej' = e.value ->> '$.mine') THEN e.value ->> '$.rej' ELSE 0 END AS n
  FROM 事, json_each(f, '$."観点"') e WHERE 段 = '観点の結果') HAVING count(*) > 0;
-- take-photos.js の main: 画面写真を撮れないとき。前と後の間に、呼ぶ側が誤りの文の 1 行目を挟む
INSERT INTO 答 SELECT 1, json_object('前', '理由: 画面写真を撮れない(', '後', ')。' || char(10) || 'ユーザーが次にすること: 開発サーバーの URL を添えたときは、そのサーバーが動いているかを確かめてから、もう一度実行する。点検の道が「API」で、理由が「ログインの状態で画面を開けない」のときは、プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。Claude Code の サンドボックス の中で「listen EPERM」か Chromium の起動の失敗が出るときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する。' || char(10), '終了', 2) FROM 事 WHERE 段 = '写真を撮れない';

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', COALESCE((SELECT 中身 FROM 答 ORDER BY n LIMIT 1), 'null');
