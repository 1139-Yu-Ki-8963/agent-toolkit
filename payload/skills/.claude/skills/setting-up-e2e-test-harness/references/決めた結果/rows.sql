-- 決めた結果の rows の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON> 値=<同じ一時フォルダの 手順の進め方の値.json>
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('値', '呼び出しの誤り: 手順の進め方の値がない', '結果の JSON を、next.mjs に渡す一時フォルダに書いて実行し直す');
CREATE TABLE 値j AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '値';
CREATE TABLE 測 AS SELECT ifnull(v ->> '$."ログインの前とあとの件数"."ログイン"' = 'できた', 0) AS could FROM 値j;
CREATE TABLE 決 AS SELECT r.j ->> '$."決めたか"' AS d, r.j ->> '$."理由"' AS why FROM r;
CREATE TABLE 欲 AS SELECT e.key AS k FROM 値j, 測, json_each(値j.v, '$."ログインの前とあとの件数"."増えた表"') e WHERE could;
CREATE TABLE 得 AS SELECT e.key AS i, e.value ->> '$.name' AS name, e.value ->> '$.value' AS value FROM r, json_each(r.j, '$.cleanupRows') e;
CREATE TABLE 合 AS SELECT (d = '決めた') = could AS ok FROM 決, 測;
INSERT INTO 候補 SELECT '決めたか', '「' || d || '」が、ログインの前とあとの件数(' || iif(could, 'ログインできた', 'ないか、ログインできなかった') || ')と食い違う', '「' || iif(could, '決めた', '決めない') || '」にする' FROM 決, 測, 合 WHERE NOT ok;
INSERT INTO 候補 SELECT '理由', '決めた値と理由が食い違う', '決めたときは「なし」、決めないときは理由を書く' FROM 決, 測, 合 WHERE ok AND could <> (why = 'なし');
INSERT INTO 候補 SELECT 'cleanupRows', '表(' || ifnull((SELECT group_concat(name, '、' ORDER BY name) FROM 得), 'なし') || ')が、件数の増えた表(' || ifnull((SELECT group_concat(k, '、' ORDER BY k) FROM 欲), 'なし') || ')と違う', '増えた表ごとに 1 件だけを書く' FROM 合 WHERE ok AND (SELECT json_group_array(name ORDER BY name) FROM 得) <> (SELECT json_group_array(k ORDER BY k) FROM 欲);
INSERT INTO 候補 SELECT 'cleanupRows[' || i || ']', '条件が、既にある利用者の行の消し方を持たない', '「secrets/users.env の利用者」の行のうち、件数を数えるサービスの起動の時刻より後の行も、条件に書く' FROM 得, 合, 値j WHERE ok AND ifnull(json_array_length(値j.v, '$."利用者の確かめの結果"."users"'), 0) > 0 AND instr(value, 'secrets/users.env の利用者') = 0;
CREATE VIEW 知らせ(文) AS SELECT '理由: ログインが書く表の決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、準備情報の データ.cleanupRows と、アプリのログインの処理を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
