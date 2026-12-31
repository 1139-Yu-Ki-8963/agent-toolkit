-- 目的: 前の形の一式の見分け(e2e-setup-common.mjs の findLegacyKit)の呼び出しが誤っているかと、前の形の一式があるかを決める
-- 入力: 引数=<渡された引数の並びの JSON>。値の フォルダでない(1 は、e2e のフォルダのパスがあるのにフォルダでない)。有(中身 = e2e のフォルダの { 設定, 今の準備情報, 前の準備情報, 前の道具 } の有無)
-- 終了コード: 2。誤りが 2 つ当たるときは、引数の数の 1 つだけを出す
CREATE TABLE 要る入力 AS SELECT '引数' AS 名前 UNION ALL SELECT 'フォルダでない' UNION ALL SELECT '有';
CREATE TABLE 入 AS SELECT 中身 ->> '$[0]' AS 道, json_array_length(中身) - 1 AS 残りの数, 中身 ->> '$[1]' AS 次, 中身 ->> '$[2]' AS 工程 FROM ファイル WHERE 名前 = '引数';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || 文 || '。', '直し方: ' || 直, 2 FROM (
    SELECT 1 AS 順, '引数の数が違う' AS 文, 'node scripts/shared/e2eを動かす.mjs scripts/決まり/e2eを動かす.json find-legacy-kit "<e2e のフォルダ>" [--places [<工程>]] の形で実行し直す' AS 直
      FROM 入 WHERE coalesce(道, '') = '' OR 残りの数 > CASE WHEN 次 IS '--places' THEN 2 ELSE 0 END OR (次 IS '--places' AND 工程 IS '')
    UNION ALL SELECT 2, 'e2e のフォルダのパスがフォルダでない: ' || 道, 'アプリのリポジトリの e2e/ のフォルダのパスを渡して実行し直す'
      FROM 入 WHERE (SELECT 値 FROM 値 WHERE 名前 = 'フォルダでない') = '1'
    ORDER BY 順 LIMIT 1);
-- 前の形の一式: e2e.config.ts があり、info/ の下の準備情報がなく、直下の準備情報か tools/run-e2e.mjs があるときに「ある」
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '前の形', json_quote(CASE WHEN 中身 ->> '$."設定"' AND NOT 中身 ->> '$."今の準備情報"' AND (中身 ->> '$."前の準備情報"' OR 中身 ->> '$."前の道具"') THEN 'ある' ELSE 'ない' END) FROM ファイル WHERE 名前 = '有';
