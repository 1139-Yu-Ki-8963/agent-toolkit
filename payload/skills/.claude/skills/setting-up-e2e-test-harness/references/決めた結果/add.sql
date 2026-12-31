-- 決めた結果の add の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: ../../../共通/scripts/決まり/元のテストケース.sql
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 物 AS SELECT e.key AS i, e.value AS o, e.value ->> '$."種類"' AS 種類, e.value ->> '$."手段"' AS 手段, e.value ->> '$."中身"' AS 中身 FROM r, json_each(r.j, '$."追加するもの"') e;
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '既にある利用者 ' || 中身 || ' が、secrets/users.env の利用者にない', '中身を、secrets/users.env の利用者の <名前> にする' FROM 物 WHERE 種類 = '既にある利用者' AND 中身 NOT IN (SELECT value FROM 事実, json_each(j, '$.secrets.users'));
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '既にある利用者を、パスワードを書く手段「' || 手段 || '」で追加する', '手段を「初期データの仕組み」(seed のファイルをそのまま流す)か「追加できない」にする' FROM 物 WHERE 種類 = '既にある利用者' AND 手段 NOT IN ('初期データの仕組み', '追加できない');
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '追加した利用者 ' || 中身 || ' が、secrets/generated.env の利用者にない', '中身を、secrets/generated.env の利用者の <名前> にする' FROM 物 WHERE 種類 = '追加した利用者' AND 中身 NOT IN (SELECT value FROM 事実, json_each(j, '$.secrets.generated'));
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '手段が「追加できない」なのに、理由が空か「なし」', '理由に、3 つの手段のどれでも追加できない理由を書く' FROM 物 WHERE 手段 = '追加できない' AND ifnull(o ->> '$."理由"', 'なし') IN ('', 'なし');
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', 'コマンドが空か、配列でない', 'コマンドに、追加する手段で実行するコマンドの名前と引数を、1 つずつ並べる' FROM 物 WHERE 手段 <> '追加できない' AND json_type(o, '$."コマンド"') IS NULL;
INSERT INTO 候補 SELECT '追加するもの[' || i || '] のコマンド', 'シェルの記号「' || a.value || '」を引数に持つ', 'コマンドの名前と引数だけを並べる(標準入力に渡すファイルは、欄「標準入力のファイル」に書く)' FROM 物, json_each(物.o, '$."コマンド"') a WHERE 手段 <> '追加できない' AND a.value IN ('|', '<', '>', '>>', '&&', '||', ';');
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '標準入力のファイル ' || (o ->> '$."標準入力のファイル"') || ' がない', '標準入力のファイルを、リポジトリのいちばん上からのパスにする' FROM 物, repo WHERE 手段 <> '追加できない' AND json_type(o, '$."標準入力のファイル"') IS NOT NULL AND NOT 在るか(つなぐ(repo.p, o ->> '$."標準入力のファイル"'));
INSERT INTO 根拠 SELECT '追加するもの[' || i || '] の根拠', o -> '$."根拠"' FROM 物 WHERE 手段 <> '追加できない';
CREATE VIEW 知らせ(文) AS SELECT '理由: 追加する利用者とデータの決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、secrets/users.env の利用者か、アプリの seed のファイルを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
