-- 決めた結果の draft の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: ../../../共通/scripts/決まり/元のテストケース.sql
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
-- 案内: {"名": ["結果"], "形": "標準出力の JSON の「問題」の「場所」と「理由」が指す、元のテストケースの JSON の行か、アプリのコードを確かめて、リファレンス references/決めた結果の JSON の形.md の「突き合わせの下書きの JSON の形」の章の形に直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('元', '呼び出しの誤り: draft は元のテストケースの JSON が要る', '元:=<元の JSON のパス> を付けて実行し直す');
INSERT INTO 候補 SELECT '行', '行が配列でない', '行を、元の JSON の行の順に 1 件ずつ並べた配列にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."行"') = 'array', 0);
CREATE TABLE 行 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."行"') = 'array', 0) THEN json_extract(r.j, '$."行"') ELSE '[]' END) e;
INSERT INTO 候補 SELECT '行の ID', '行の ID が、元の JSON の ID と、件数か並びで違う', '行を、元の JSON の ID(' || (SELECT s FROM ids列) || ')の順に 1 件ずつ並べる' FROM r WHERE ifnull(json_type(r.j, '$."行"') = 'array', 0) AND ((SELECT count(*) FROM 行) <> (SELECT count(*) FROM ids) OR EXISTS (SELECT 1 FROM 行 a JOIN ids b ON b.k = a.i WHERE NOT (ifnull(json_type(a.o, '$."ID"') = 'text', 0) AND (a.o ->> '$."ID"') = b.id)));
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '種類が 一致、値を決めていない、できない、不一致 のどれでもない', '種類を 一致、値を決めていない、できない、不一致 のどれかにする' FROM 行 WHERE NOT (ifnull(json_type(o, '$."種類"') = 'text', 0) AND (o ->> '$."種類"') IN ('一致','値を決めていない','できない','不一致','決まらない'));
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '試しを書くが真偽でない', '試しを書くを true か false にする' FROM 行 WHERE (ifnull(json_type(o, '$."種類"') = 'text', 0) AND (o ->> '$."種類"') IN ('一致','値を決めていない','できない','不一致','決まらない')) AND NOT ifnull(json_type(o, '$."試しを書く"') IN ('true', 'false'), 0);
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '値を決めていない行に試しを書く', '試しを書くを false にする' FROM 行 WHERE (ifnull(json_type(o, '$."種類"') = 'text', 0) AND (o ->> '$."種類"') = '値を決めていない') AND ifnull(json_type(o, '$."試しを書く"') = 'true', 0);
INSERT INTO 候補 SELECT '行 ' || 表示(o -> '$."ID"'), '種類が ' || (o ->> '$."種類"') || ' なのに、アプリの実際が空か「なし」', 'アプリの実際に、アプリが実際にする振る舞いを書く' FROM 行 WHERE (ifnull(json_type(o, '$."種類"') = 'text', 0) AND (o ->> '$."種類"') IN ('不一致','できない')) AND NOT (ifnull(json_type(o, '$."アプリの実際"') = 'text', 0) AND (o ->> '$."アプリの実際"') NOT IN ('', 'なし'));
INSERT INTO 根拠 SELECT '行 ' || 表示(o -> '$."ID"') || ' の根拠', o -> '$."根拠"' FROM 行 WHERE (ifnull(json_type(o, '$."種類"') = 'text', 0) AND (o ->> '$."種類"') IN ('不一致','できない'));
CREATE VIEW 知らせ(文) AS SELECT '理由: 突き合わせの下書きが確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、元のテストケースの JSON の行か、アプリのコードを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
