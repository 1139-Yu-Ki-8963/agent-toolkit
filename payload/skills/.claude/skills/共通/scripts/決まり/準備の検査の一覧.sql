-- run-prep-checks の前半: references/記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」の最初の表を読み、順に動かすコマンドの並びを出す(決まり/e2eを動かす.json の行 run-prep-checks が流す)
-- 入力の表「値」(名前, 中身=JSON): argv、受け取る(工程と元の JSON を受け取るスキルか)、文書(表の文書のパス)、確かめ(<確かめ> の代わりに動かす語の並び)、見せる(<確かめ> の代わりに見せる字)
CREATE TABLE 入 AS SELECT argv ->> '$[0]' AS e, argv ->> '$[1]' AS 工程, argv ->> '$[2]' AS 元, json_array_length(argv) AS 数, 受 ->> '$' AS 受, 道 ->> '$' AS 道, 全文(道 ->> '$') AS 文, 確, 見 ->> '$' AS 見
  FROM (SELECT max(iif(名前 = 'argv', 中身, NULL)) AS argv, max(iif(名前 = '受け取る', 中身, NULL)) AS 受, max(iif(名前 = '文書', 中身, NULL)) AS 道, max(iif(名前 = '確かめ', 中身, NULL)) AS 確, max(iif(名前 = '見せる', 中身, NULL)) AS 見 FROM 値);
-- 最初の表の、1 列目が数字の行。次の見出しか、表の行のあとの表でない行で終える
CREATE TABLE 字 AS SELECT x.key AS i, x.value AS l FROM 入, json_each(分ける(文, '\r?\n')) x;
CREATE TABLE 章 AS SELECT a, ifnull((SELECT min(i) FROM 字 WHERE i > a AND l GLOB '#*'), 1e9) AS z FROM (SELECT min(i) AS a FROM 字 WHERE 刈る(l) = '## 準備の検査のコマンドと戻る phase') WHERE a IS NOT NULL;
CREATE TABLE 数行 AS SELECT i, 表のセル(l) AS c FROM 字, 章 WHERE i > a AND i < z AND l REGEXP '^\|\s*\d+\s*\|';
CREATE TABLE 検査 AS SELECT i, CAST(c ->> '$[0]' AS INTEGER) AS 番, c ->> '$[1]' AS 名, c ->> '$[2]' AS 命, c ->> '$[3]' AS 戻 FROM 数行 WHERE i < ifnull((SELECT min(i) FROM 字 WHERE i > (SELECT min(i) FROM 数行) AND l NOT GLOB '|*'), 1e9);
CREATE TABLE 命令 AS SELECT 検査.i, x.key AS k, x.value AS 字 FROM 検査, json_each(全部の語('`([^`]+)`', 命)) x;
-- 引用符で囲んだ字を 1 つの引数にまとめる(シェルを通さずに動かすため)。工程と元の JSON は、道に空白があっても 1 つの引数になるように、分けたあとで置き換える
CREATE TABLE 語 AS SELECT 命令.i, k, t.key AS n, ifnull((SELECT group_concat(iif(p.value GLOB '["'']*', substr(p.value, 2, length(p.value) - 2), p.value), '' ORDER BY p.key) FROM json_each(全部の語('"[^"]*"|''[^'']*''|[^"'']+', t.value)) p), '') AS w
  FROM 命令, json_each(全部の語('(?:"[^"]*"|''[^'']*''|[^\s"''])+', 字)) t;
CREATE VIEW 埋 AS SELECT i, k, n, iif(工程 IS NULL, w, replace(replace(w, '<元の JSON>', 元), '<工程>', 工程)) AS w FROM 語, 入;
CREATE VIEW 出力(名前, 値) AS
  SELECT '止め', (SELECT json_object('理由', 理由, '次', 次) FROM (
    SELECT 0 AS o, 'run-prep-checks の引数が足りないか多い' AS 理由, '"<e2e のフォルダ>" [<工程> "<元の JSON の絶対パス>"] を渡して、もう一度実行する。' AS 次 FROM 入 WHERE ifnull(e, '') = '' OR 数 > 3 OR (工程 IS NOT NULL AND (工程 = '' OR ifnull(元, '') = '' OR NOT 受))
    UNION ALL SELECT 1, e || ' がない', 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。' FROM 入 WHERE NOT 在るか(e)
    UNION ALL SELECT 2, 道 || ' を読めない', 'スキルのフォルダに references/記録と準備の検査.md があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。' FROM 入 WHERE 文 IS NULL
    UNION ALL SELECT 3, 道 || ' に章「準備の検査のコマンドと戻る phase」がない', 'スキルを入れ直してから、もう一度実行する。' FROM 入 WHERE NOT EXISTS (SELECT 1 FROM 章)
    UNION ALL SELECT 4, 道 || ' の章「準備の検査のコマンドと戻る phase」に最初の表の行がない', 'スキルを入れ直してから、もう一度実行する。' FROM 入 WHERE NOT EXISTS (SELECT 1 FROM 検査)) ORDER BY o LIMIT 1)
  UNION ALL SELECT '検査', (SELECT json_group_array(json_object('番', 番, '名', 名, '戻', 戻) ORDER BY i) FROM 検査)
  -- 確: 名前で呼ぶ確かめか。語: 動かす語の並び(1 つ目が実行ファイル)
  UNION ALL SELECT '命令', (SELECT json_group_array(json_object('番', 番, '確', json(iif(頭 = '<確かめ>', 'true', 'false')), '名', 頭, '見せる', 見せる, '語', json(語)) ORDER BY i, k) FROM (
    SELECT 命令.i, 命令.k, 番, (SELECT w FROM 語 g WHERE g.i = 命令.i AND g.k = 命令.k AND n = 0) AS 頭, replace(iif(工程 IS NULL, 字, replace(replace(字, '<元の JSON>', 元), '<工程>', 工程)), '<確かめ>', 見) AS 見せる,
      (SELECT json_group_array(w ORDER BY o, n) FROM (SELECT 0 AS o, x.key AS n, x.value AS w FROM json_each(確) x WHERE (SELECT w FROM 語 g WHERE g.i = 命令.i AND g.k = 命令.k AND n = 0) = '<確かめ>' UNION ALL SELECT 1, 埋.n, iif(埋.n = 0 AND 埋.w = 'node', 確 ->> '$[0]', 埋.w) FROM 埋 WHERE 埋.i = 命令.i AND 埋.k = 命令.k AND NOT (埋.n = 0 AND 埋.w = '<確かめ>'))) AS 語
      FROM 命令 JOIN 検査 USING (i), 入));
