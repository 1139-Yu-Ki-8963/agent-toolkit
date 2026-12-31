-- 決めた結果の 10 の決まりが、後に流す。値が「決まらない」の欄があれば、その行だけを出し、ほかは、候補の外れと、根拠の引用の外れを出す
CREATE TABLE 根拠実 AS SELECT b.rowid AS n, 場所, ev,
  ifnull(json_type(ev) = 'object' AND json_type(ev, '$.file') = 'text' AND ev ->> '$.file' <> '' AND json_type(ev, '$.line') IN ('integer', 'real') AND 整数か(ev ->> '$.line')
    AND json_type(ev, '$.quote') = 'text' AND ev ->> '$.quote' <> '', 0) AS 形, ev ->> '$.file' AS file, ev ->> '$.line' AS line, ev ->> '$.quote' AS quote FROM 根拠 b;
INSERT INTO 候補 SELECT 場所, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(整数)と、その行にある字 quote の 3 つにする' FROM 根拠実 WHERE NOT 形;
CREATE TABLE 根拠読 AS SELECT g.*, repo.p AS base, 在るか(つなぐ(repo.p, file)) AS 在る FROM 根拠実 g, repo WHERE 形;
INSERT INTO 候補 SELECT 場所, '根拠のファイル ' || file || ' がない', 'file を、' || base || ' からのパスで、あるファイルにする' FROM 根拠読 WHERE NOT 在る;
CREATE TABLE 根拠行 AS SELECT g.*, (SELECT x.value FROM json_each(分ける(全文(つなぐ(g.base, g.file)), '\r?\n')) x WHERE x.key = g.line - 1) AS 文 FROM 根拠読 g WHERE 在る;
INSERT INTO 候補 SELECT 場所, file || ' に ' || 字(line) || ' 行目がない', 'line を、' || file || ' の行の数以下にする' FROM 根拠行 WHERE 文 IS NULL;
INSERT INTO 候補 SELECT 場所, file || ' の ' || 字(line) || ' 行目が、引用「' || quote || '」を持たない', 'quote を、' || file || ' の ' || 字(line) || ' 行目にある字にするか、line を、引用がある行にする' FROM 根拠行
  WHERE 文 IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(分ける(quote, '<パスワードの字>')) p WHERE p.value <> '' AND instr(文, p.value) = 0);
CREATE TABLE 未決 AS SELECT rtrim(replace(substr(t.fullkey, 3), '"', ''), '.') AS 場所 FROM r, json_tree(r.all_) t WHERE t.type = 'text' AND t.atom = '決まらない';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, '値が「決まらない」で、決めていない', '決めるのに要る材料(テストケースの JSON、アプリのコード、アプリの文書)を追加して、決める step からやり直す', 1 FROM 未決
  UNION ALL SELECT 場所, 理由, 直し方, 1 FROM 候補 WHERE NOT EXISTS (SELECT 1 FROM 未決);
INSERT INTO 要る入力 SELECT '元の中身', 理由, 直し方 FROM 元の止め;
INSERT INTO 要る入力 VALUES ('リポジトリ', '呼び出しの誤り: 引数が足りない', 'リポジトリ:=<アプリのリポジトリのパス> と 結果=<結果の JSON> を付けて実行し直す'), ('結果', '呼び出しの誤り: 引数が足りない', 'リポジトリ:=<アプリのリポジトリのパス> と 結果=<結果の JSON> を付けて実行し直す');
