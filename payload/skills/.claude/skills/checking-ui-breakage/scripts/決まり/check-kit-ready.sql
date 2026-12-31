-- 点検のテストを書く前に、準備の一式が、ふだんの 1 行を取る処理の呼ぶ物を持つかを確かめる。最初の 1 件で中止する
-- 使い方: node ../../共通/scripts/shared/書き出す.mjs 決まり/check-kit-ready.sql 一式:=<準備の一式のフォルダ> サービス:=<DB のサービスの名前> [記入:=<kit-db.json のパス>]
-- 読む: 一式の e2e.config.ts、package.json、node_modules/e2e/package.json、ログインの setup、サービスのファイル、info/準備情報.json の有無(あれば新しい形、なければ前の形)と、記入
-- 終了: 0 は持つ、2 は中止
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 一式 AS SELECT d, サービス, 設定, iif(新, 'lib/auth.setup.e2e.ts', 'tests/auth.setup.e2e.ts') AS 入口, iif(新, './lib/services/', './services/') AS 置き場, substr(設定, length(分ける(設定, '\btargets\s*:') ->> '$[0]') + 1) AS 対象, 読み解く(全文(つなぐ(d, 'package.json'))) -> '$.devDependencies' AS 部品
  FROM (SELECT d, サービス, 全文(つなぐ(d, 'e2e.config.ts')) AS 設定, ファイルか(つなぐ(d, 'info/準備情報.json')) AS 新 FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '一式') AS d, (SELECT 値 FROM 値 WHERE 名前 = 'サービス') AS サービス));
-- 設定がサービスを読み込む行の、ファイルの道と中身
CREATE TABLE 読む部品 AS SELECT 道, 全文(つなぐ(d, 道)) AS 中身 FROM (SELECT d, 分ける(設定, 'import\s*\{[^}]*\b' || サービス || '\b[^}]*\}\s*from\s*[''"](' || replace(置き場, '.', '\.') || '[^''"]+)[''"]') ->> '$[1]' AS 道 FROM 一式);
CREATE VIEW 足りない(順, 理由) AS
  SELECT 1, '準備の一式の e2e.config.ts がない(' || d || ')' FROM 一式 WHERE NOT 在るか(つなぐ(d, 'e2e.config.ts'))
  UNION ALL SELECT 2, 'e2e.config.ts が defineConfig と targets を持たない' FROM 一式 WHERE NOT regexp('defineConfig\s*\(', 設定) OR NOT regexp('\btargets\s*:', 設定)
  UNION ALL SELECT 4, '準備の一式の package.json が、e2e と @e2e-dev/web を持たない' FROM 一式 WHERE COALESCE(部品 ->> '$.e2e', '') = '' OR COALESCE(部品 ->> '$."@e2e-dev/web"', '') = ''
  UNION ALL SELECT 10000, '準備の一式の node_modules に e2e のパッケージがない(' || d || ')' FROM 一式 WHERE COALESCE(部品 ->> '$.e2e', '') <> '' AND COALESCE(部品 ->> '$."@e2e-dev/web"', '') <> '' AND NOT ファイルか(つなぐ(d, 'node_modules/e2e/package.json'))
  UNION ALL SELECT 5, 入口 || ' がないか、test.setup と session.save を持たない' FROM (SELECT 入口, COALESCE(全文(つなぐ(d, 入口)), '') AS s FROM 一式) WHERE NOT regexp('test\.setup\s*\(', s) OR NOT regexp('session\.save\s*\(', s)
  UNION ALL SELECT 6, 'e2e.config.ts が、サービス ' || サービス || ' を ' || 置き場 || ' から読み込んでいない' FROM 一式, 読む部品 WHERE 道 IS NULL
  UNION ALL SELECT 7, 道 || ' がない' FROM 読む部品 WHERE 中身 IS NULL
  UNION ALL SELECT 8, 道 || ' が defineService を持たない' FROM 読む部品 WHERE NOT regexp('defineService\s*\(', 中身)
  UNION ALL SELECT 9 + key, 道 || ' が yield する値に ' || value || ' がない' FROM 読む部品, json_each('["insertRows","selectRows","deleteRows","countWhere","listColumns"]') WHERE NOT regexp('\b' || value || '\b\s*[:,}]', 中身);
-- ログインした人に結ぶ列が、親の表に結ぶ列と同じときは、行ごとに作る親の行が、その人に結ばれない
-- あるのに読めないファイルは、ないと取り違えないように、読んだときの誤りの文で断る(終了 3。make-db-tests.js は、この文を想定していない失敗として出す)
CREATE VIEW 読めない(順, 道) AS
  SELECT 1, つなぐ(d, 'e2e.config.ts') FROM 一式 WHERE 設定 IS NULL
  UNION ALL SELECT 5, つなぐ(d, 入口) FROM 一式
  UNION ALL SELECT 7, つなぐ(d, 道) FROM 一式, 読む部品 WHERE 道 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '準備の一式', 理由, 次, iif(読, 3, 2) FROM (
  SELECT 0 AS 順, 0 AS 読, 'ログインした人に結ぶ列 ' || (j ->> '$.login.column') || ' が、子の表を親の表 ' || (j ->> '$.parent.table') || ' に結ぶ列と同じで、点検用の行ごとに作る親の行が、ログインした人に結ばれない。DB の道では扱えない' AS 理由, 'ブラウザ側か API の道で点検できる画面を選ぶか、別の画面を選んで、もう一度実行する' AS 次
    FROM (SELECT 読み解く(全文(値)) AS j FROM 値 WHERE 名前 = '記入') WHERE j ->> '$.login.column' = j ->> '$.parent.joinColumn'
  UNION ALL SELECT 3, 0, '準備の一式の設定の targets が 1 つに決まらない(' || n || ' 個)', 'ふだんのテストを実行する設定を 1 つにしてから、もう一度実行する' FROM (SELECT json_array_length(分ける(対象, '(?<=^|\n)[^\S\n]*name\s*:\s*[''"][^''"]+[''"]')) - 1 AS n FROM 一式 WHERE 設定 IS NOT NULL) WHERE n <> 1
  UNION ALL SELECT 順, 0, 理由, iif(順 = 10000, 'SKILL.md の章「前提ツール」のとおりに、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける', 'setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する') FROM 足りない
  UNION ALL SELECT 順, 1, 生の読めない文(道) ->> '$."文"', '理由の行が挙げたファイルの権限と、ファイルであることを確かめる' FROM 読めない WHERE 在るか(道) AND 全文(道) IS NULL
  ORDER BY 1, 2 DESC);
