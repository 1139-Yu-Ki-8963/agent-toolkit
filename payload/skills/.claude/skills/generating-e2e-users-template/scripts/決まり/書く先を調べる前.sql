-- 目的: inspect-target.mjs が書く先を調べる前に、呼び出しの誤りで止まるかを決める。引数が 2 つのパスか、一時フォルダがあるか、アプリのリポジトリのパスがフォルダか
-- 入力: 値「repo」(アプリのリポジトリのパス。ないときは空の字)、「tmp」(一時フォルダのパス。ないときは空の字)、「余り」(3 つ目からの引数の数)。inspect-target.mjs が流し、最初の問題の理由と直し方を 2 行で出して、終了コード 2 で止まる
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('repo'), ('tmp'), ('余り');
CREATE VIEW 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'repo') AS repo, (SELECT 値 FROM 値 WHERE 名前 = 'tmp') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、node scripts/inspect-target.mjs "<アプリのリポジトリのパス>" "<一時フォルダのパス>" の形でないか、一時フォルダがない。' AS 理由, '2 つのパスを渡して、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 入 WHERE repo = '' OR tmp = '' OR 余り <> '0' OR NOT 在るか(tmp)
  UNION ALL SELECT 2, 'アプリのリポジトリのパス', repo || ' はフォルダでない。', 'アプリのリポジトリのフォルダのパスを渡して、もう一度依頼する。', 2 FROM 入 WHERE repo <> '' AND NOT フォルダか(repo)
) ORDER BY 順;
