-- アプリのリポジトリの e2e/ に、E2E テストを実行する仕組み(lib/run-e2e.mjs、e2e.config.ts、node_modules)があるかを確かめる。画面の記録.mjs の record-screens が、撮る前に使い、はじめの外れの 1 件を中止の理由にする
-- 引数: e2e:=<アプリのリポジトリの e2e のフォルダ>
-- 終了コード: 0 は 3 つともある。5 は、どれかがない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('e2e');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道(v.値, k.value), 道(v.値, k.value) || ' がない(e2e/ の仕組みがない)', 'E2E テストを実行する仕組みを作ってから、もう一度実行する', 5
  FROM 値 v, json_each('["lib/run-e2e.mjs","e2e.config.ts","node_modules"]') k WHERE v.名前 = 'e2e' AND NOT 在るか(道(v.値, k.value)) ORDER BY k.key;
