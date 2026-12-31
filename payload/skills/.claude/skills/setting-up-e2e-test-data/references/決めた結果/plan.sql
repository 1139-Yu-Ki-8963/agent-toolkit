-- 決めた結果の plan の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: ../../../共通/scripts/決まり/元のテストケース.sql
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
-- 案内: {"名": ["結果"], "形": "標準出力の JSON の「問題」の「場所」と「理由」が指す、元のテストケースの JSON の行か、アプリのコードを確かめて、リファレンス references/決めた結果の JSON の形.md の「テストデータの計画の JSON の形」の章の形に直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('元', '呼び出しの誤り: plan は元のテストケースの JSON が要る', '元:=<元の JSON のパス> を付けて実行し直す');
INSERT INTO 候補 SELECT '行', '行が配列でない', '行を、元の JSON の行の順に 1 件ずつ並べた配列にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."行"') = 'array', 0);
CREATE TABLE 行 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."行"') = 'array', 0) THEN json_extract(r.j, '$."行"') ELSE '[]' END) e;
INSERT INTO 候補 SELECT '行の ID', '行の ID が、元の JSON の ID と、件数か並びで違う', '行を、元の JSON の ID(' || (SELECT s FROM ids列) || ')の順に 1 件ずつ並べる' FROM r WHERE ifnull(json_type(r.j, '$."行"') = 'array', 0) AND ((SELECT count(*) FROM 行) <> (SELECT count(*) FROM ids) OR EXISTS (SELECT 1 FROM 行 a JOIN ids b ON b.k = a.i WHERE NOT (ifnull(json_type(a.o, '$."ID"') = 'text', 0) AND (a.o ->> '$."ID"') = b.id)));
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '列「作るデータ」が空', '列「作るデータ」に、値か「なし」を書く' FROM 行 WHERE NOT (ifnull(json_type(o, '$."作るデータ"') = 'text', 0) AND (o ->> '$."作るデータ"') <> '');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '列「作るとき」が空', '列「作るとき」に、値か「なし」を書く' FROM 行 WHERE NOT (ifnull(json_type(o, '$."作るとき"') = 'text', 0) AND (o ->> '$."作るとき"') <> '');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '列「消すとき」が空', '列「消すとき」に、値か「なし」を書く' FROM 行 WHERE NOT (ifnull(json_type(o, '$."消すとき"') = 'text', 0) AND (o ->> '$."消すとき"') <> '');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '列「消し方」が空', '列「消し方」に、値か「なし」を書く' FROM 行 WHERE NOT (ifnull(json_type(o, '$."消し方"') = 'text', 0) AND (o ->> '$."消し方"') <> '');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '列「読むデータ」が空', '列「読むデータ」に、値か「なし」を書く' FROM 行 WHERE NOT (ifnull(json_type(o, '$."読むデータ"') = 'text', 0) AND (o ->> '$."読むデータ"') <> '');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '列「fixture」が空', '列「fixture」に、値か「なし」を書く' FROM 行 WHERE NOT (ifnull(json_type(o, '$."fixture"') = 'text', 0) AND (o ->> '$."fixture"') <> '');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '作るデータが「なし」なのに、列「作るとき」が「なし」でない', '列「作るとき」を「なし」の 2 字だけにするか、作るデータを書く' FROM 行 WHERE (ifnull(json_type(o, '$."作るデータ"') = 'text', 0) AND (o ->> '$."作るデータ"') = 'なし') AND NOT (ifnull(json_type(o, '$."作るとき"') = 'text', 0) AND (o ->> '$."作るとき"') = 'なし');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '作るデータが「なし」なのに、列「消すとき」が「なし」でない', '列「消すとき」を「なし」の 2 字だけにするか、作るデータを書く' FROM 行 WHERE (ifnull(json_type(o, '$."作るデータ"') = 'text', 0) AND (o ->> '$."作るデータ"') = 'なし') AND NOT (ifnull(json_type(o, '$."消すとき"') = 'text', 0) AND (o ->> '$."消すとき"') = 'なし');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '作るデータが「なし」なのに、列「消し方」が「なし」でない', '列「消し方」を「なし」の 2 字だけにするか、作るデータを書く' FROM 行 WHERE (ifnull(json_type(o, '$."作るデータ"') = 'text', 0) AND (o ->> '$."作るデータ"') = 'なし') AND NOT (ifnull(json_type(o, '$."消し方"') = 'text', 0) AND (o ->> '$."消し方"') = 'なし');
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '作るデータが「なし」なのに、列「fixture」が「なし」でない', '列「fixture」を「なし」の 2 字だけにするか、作るデータを書く' FROM 行 WHERE (ifnull(json_type(o, '$."作るデータ"') = 'text', 0) AND (o ->> '$."作るデータ"') = 'なし') AND NOT (ifnull(json_type(o, '$."fixture"') = 'text', 0) AND (o ->> '$."fixture"') = 'なし');
INSERT INTO 根拠 SELECT '行 ' || 表示(o -> '$."ID"') || ' の根拠', o -> '$."根拠"' FROM 行 WHERE NOT (ifnull(json_type(o, '$."作るデータ"') = 'text', 0) AND (o ->> '$."作るデータ"') = 'なし');
INSERT INTO 候補 SELECT '保留にした行', '保留にした行が配列でない', '保留にした行を、ID と理由の組の配列にするか、欄を消す' FROM r WHERE ifnull(json_type(r.j, '$."行"') = 'array', 0) AND json_type(r.j, '$."保留にした行"') IS NOT NULL AND NOT ifnull(json_type(r.j, '$."保留にした行"') = 'array', 0);
CREATE TABLE 保留 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."保留にした行"') = 'array', 0) THEN json_extract(r.j, '$."保留にした行"') ELSE '[]' END) e;
INSERT INTO 候補 SELECT '保留にした行[' || i || ']', 'ID「' || 表示(o -> '$."ID"') || '」が元の JSON の ID にない', 'ID を、元の JSON の行の ID にする' FROM 保留 WHERE (EXISTS (SELECT 1 FROM r WHERE ifnull(json_type(r.j, '$."行"') = 'array', 0)) AND NOT (ifnull(json_type(o, '$."ID"') = 'text', 0) AND (o ->> '$."ID"') IN (SELECT id FROM ids)));
INSERT INTO 候補 SELECT '保留にした行[' || i || ']', 'ID ' || (o ->> '$."ID"') || ' が重複している', '同じ ID の組を 1 つにする' FROM 保留 a WHERE EXISTS (SELECT 1 FROM r WHERE ifnull(json_type(r.j, '$."行"') = 'array', 0)) AND (ifnull(json_type(o, '$."ID"') = 'text', 0) AND (o ->> '$."ID"') IN (SELECT id FROM ids)) AND EXISTS (SELECT 1 FROM 保留 b WHERE b.i < a.i AND b.o ->> '$.ID' = a.o ->> '$.ID');
INSERT INTO 候補 SELECT '保留にした行[' || i || ']', '理由が空か「なし」', '理由に、その行を保留にした理由(追加できない利用者かデータ、直しても通らない準備の確かめ、呼び名の対応が無い)を書く' FROM 保留 WHERE EXISTS (SELECT 1 FROM r WHERE ifnull(json_type(r.j, '$."行"') = 'array', 0)) AND NOT (ifnull(json_type(o, '$."理由"') = 'text', 0) AND (o ->> '$."理由"') NOT IN ('', 'なし'));
CREATE VIEW 知らせ(文) AS SELECT '理由: テストデータの計画の結果が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、元のテストケースの JSON の行か、アプリのコードを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
