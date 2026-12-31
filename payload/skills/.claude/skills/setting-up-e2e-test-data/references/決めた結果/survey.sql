-- 決めた結果の survey の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: 共通の前.sql
-- 後に: 共通の後.sql
-- 案内: {"名": ["結果"], "形": "標準出力の JSON の「問題」の「場所」と「理由」が指す、テストケースの JSON か、アプリの標準の文書の置き場を確かめて、リファレンス references/決めた結果の JSON の形.md の「調べた結果の JSON の形」の章の形に直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 候補 SELECT '工程', '工程が空', '工程を、元の JSON の工程にする' FROM r WHERE NOT (ifnull(json_type(r.j, '$."工程"') = 'text', 0) AND (r.j ->> '$."工程"') <> '');
INSERT INTO 候補 SELECT '元の JSON の絶対パス', '元の JSON の絶対パスが、絶対パスでないか、ファイルがない', '元の JSON の絶対パスを、依頼のテストケースの JSON の、あるファイルの絶対パスにする' FROM r WHERE NOT (表示(r.j -> '$."元の JSON の絶対パス"') REGEXP '^/' AND 在るか(表示(r.j -> '$."元の JSON の絶対パス"')));
CREATE TABLE 場所 AS SELECT つなぐ(repo.p, 'e2e/cases/' || 表示(r.j -> '$."工程"') || '/テストケースの場所.json') AS p, r.j FROM r, repo;
INSERT INTO 候補 SELECT '場所のファイルのパス', '場所のファイルのパスが ' || p || ' でない', '場所のファイルのパスを ' || p || ' にする' FROM 場所 WHERE NOT (ifnull(json_type(j, '$."場所のファイルのパス"') = 'text', 0) AND (j ->> '$."場所のファイルのパス"') = p);
INSERT INTO 候補 SELECT '標準の文書', '標準の文書が配列でない', '標準の文書を、読んだファイルの名前の配列にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."標準の文書"') = 'array', 0);
CREATE TABLE 文書 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."標準の文書"') = 'array', 0) THEN json_extract(r.j, '$."標準の文書"') ELSE '[]' END) e;
INSERT INTO 候補 SELECT '標準の文書', '標準の文書 ' || v || ' が CLAUDE.md、AGENTS.md、README.md のどれでもない', v || ' を消し、CLAUDE.md、AGENTS.md、README.md のうち、リポジトリの直下にあるファイルだけを並べる' FROM 文書 WHERE v IS NULL OR v NOT IN ('CLAUDE.md','AGENTS.md','README.md');
CREATE TABLE 有る AS SELECT d.key AS k, d.value AS f FROM repo, json_each('["CLAUDE.md","AGENTS.md","README.md"]') d WHERE 在るか(つなぐ(repo.p, d.value));
INSERT INTO 候補 SELECT '標準の文書', '標準の文書が、リポジトリの直下にあるファイル(' || ifnull((SELECT group_concat(f, '、' ORDER BY k) FROM 有る), 'なし') || ')と同じでない', '標準の文書を、' || ifnull((SELECT group_concat(f, '、' ORDER BY k) FROM 有る), '空の配列') || ' にする' FROM r WHERE ifnull(json_type(r.j, '$."標準の文書"') = 'array', 0) AND (SELECT json_group_array(v ORDER BY v) FROM 文書) <> (SELECT json_group_array(f ORDER BY f) FROM 有る);
INSERT INTO 候補 SELECT '読まなかった範囲', '読まなかった範囲が配列でない', '読まなかった範囲を、配列(なければ空の配列)にする' FROM r WHERE ifnull(json_type(r.j, '$."標準の文書"') = 'array', 0) AND NOT ifnull(json_type(r.j, '$."読まなかった範囲"') = 'array', 0);
CREATE VIEW 知らせ(文) AS SELECT '理由: 調べた結果が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、テストケースの JSON か、アプリの標準の文書の置き場を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
