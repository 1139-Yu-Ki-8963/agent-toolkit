-- 目的: list-account-files.mjs が止まるかを決める。探す前は、引数の形と --out のフォルダと、アプリのリポジトリのパスがフォルダか。探したあとは、読むファイルが 1 件以上あるか
-- 入力: 値「repo」(アプリのリポジトリのパス。ないときは空の字)、「余り」(3 つ目からの引数の数)、「out」(--out があるときは 1)、「tmp」(--out のフォルダ。ないときは空の字)、「件数」(読むファイルの数。探す前は空の字)。list-account-files.mjs が流し、最初の問題の理由と直し方を 2 行で出して、その終了コードで止まる
-- 終了: 2 は呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない。1 は読むファイルが 0 件
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('repo'), ('余り'), ('out'), ('tmp'), ('件数');
CREATE VIEW 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'repo') AS repo, (SELECT 値 FROM 値 WHERE 名前 = '余り') AS 余り, (SELECT 値 FROM 値 WHERE 名前 = 'out') AS out_, (SELECT 値 FROM 値 WHERE 名前 = 'tmp') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = '件数') AS 件数;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、node scripts/list-account-files.mjs "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] [--out "<一時フォルダのパス>"] の形でないか、--out のフォルダがない。' AS 理由, 'アプリのリポジトリのパスを渡して、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 入 WHERE 件数 = '' AND (repo = '' OR 余り <> '0' OR (out_ = '1' AND NOT フォルダか(tmp)))
  UNION ALL SELECT 2, 'アプリのリポジトリのパス', repo || ' はフォルダでない。', 'アプリのリポジトリのフォルダのパスを確かめてから、もう一度実行する。', 2 FROM 入 WHERE 件数 = '' AND repo <> '' AND NOT フォルダか(repo)
  UNION ALL SELECT 3, '読むファイル', '既存のアカウントが見つからない。', 'seed か fixture か設計書にアカウントの行を持つリポジトリのパスを確かめてから、もう一度依頼する。', 1 FROM 入 WHERE 件数 = '0'
) ORDER BY 順;
