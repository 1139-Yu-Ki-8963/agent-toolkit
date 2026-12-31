-- 目的: search-violation-examples.js が流す決まり。呼び出しの引数がそろっているかと、画面のファイルを読めるかで、下調べを止める理由と次にすることを決める
-- 引数: 呼び出し=<design、out、数(画面のファイルの引数の数)、読めない(最初の読めない画面のファイルの {道, 理由}。なければ NULL)の JSON>
-- 終了コード: 2 は、呼び出しの誤りか、画面のファイルを読めない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('呼び出し');
CREATE TABLE 入 AS SELECT 中身 ->> '$."design"' AS design, 中身 ->> '$."out"' AS 出力, 中身 ->> '$."数"' AS 数, 中身 ->> '$."読めない"."道"' AS 道, 中身 ->> '$."読めない"."理由"' AS 理由 FROM ファイル WHERE 名前 = '呼び出し';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS 順, '' AS 場所, '呼び出しの誤り: --design、--out と、画面のファイルが 1 つ以上要る' AS 理由, 'node "<SKILL.md があるフォルダ>/scripts/search-violation-examples.js" --design "<DESIGN.md のパス>" --out "<書く JSON のパス>" "<画面のファイルのパス>"... の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 入 WHERE ifnull(design, '') = '' OR ifnull(出力, '') = '' OR 数 = 0
    -- 呼び出しの誤りがあるときは、画面のファイルより先に呼び出しの誤りで止める
    UNION ALL SELECT 2, 道, '画面のファイル ' || 道 || ' を読めない(' || 理由 || ')', '画面のファイルのパスと権限を確かめ、画面のファイルと当てる節の組.json を直してから、もう一度実行する。', 2 FROM 入 WHERE 道 IS NOT NULL
  ) ORDER BY 順 LIMIT 1;
