-- 決めた結果の find の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: ../../../共通/scripts/決まり/元のテストケース.sql
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 利 AS SELECT e.value AS v, e.key AS i FROM r, json_each(r.j, '$."確かめる利用者"') e;
CREATE TABLE 読 AS SELECT e.value AS v, e.key AS i FROM r, json_each(r.j, '$."読むコマンド"') e;
INSERT INTO 候補 SELECT '確かめる利用者', '利用者 ' || v || ' が、secrets の 2 つのファイルにない', '「利用者の確かめの結果」の users か generated の <名前> にする' FROM 利 WHERE v NOT IN (SELECT value FROM 事実, json_each(j, '$.secrets.users') UNION ALL SELECT value FROM 事実, json_each(j, '$.secrets.generated'));
INSERT INTO 候補 SELECT '読むコマンド', '確かめる利用者と、読むコマンドの、片方だけがある', '確かめる利用者があるときだけ、利用者の表の ID を出すコマンドを書く' WHERE EXISTS (SELECT 1 FROM 利) <> EXISTS (SELECT 1 FROM 読);
INSERT INTO 候補 SELECT '読むコマンド', 'シェルの記号「' || v || '」を引数に持つ', 'コマンドの名前と引数だけを並べる(標準入力に渡すファイルは、欄「標準入力のファイル」に書く)' FROM 読 WHERE v IN ('|', '<', '>', '>>', '&&', '||', ';');
CREATE VIEW 知らせ(文) AS SELECT '理由: 利用者の確かめ方が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、secrets/users.env の利用者か、準備情報の データ.kinds の読む手段を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
