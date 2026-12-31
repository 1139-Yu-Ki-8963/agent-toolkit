-- crud <report.json>: 群「[準備] テスト用の DB の操作」が、題名の決まった 5 つのテストを持ち、群のテストがすべて合格している
-- 先に: 前.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'crud' AS 名, '群「[準備] テスト用の DB の操作」の落ちたテストを、lib/data.ts とサービスから直して実行し直す' AS 直し方;
INSERT INTO 誤り SELECT 0, 'crud <report.json>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
INSERT INTO 読む(道) SELECT v FROM 引数 WHERE i = 0;
CREATE TABLE 結果 AS SELECT x.key AS i, x.value ->> '$.status' AS status, x.value -> '$.titlePath' AS 題, x.value ->> '$.titlePath[#-1]' AS 末
  FROM 読む, json_each(CASE WHEN json_type(j, '$.run.results') = 'array' THEN j -> '$.run.results' ELSE '[]' END) x
  WHERE ifnull(x.value ->> '$.selected', 0) NOT IN (0, '') AND x.value ->> '$.kind' = 'test' AND x.value ->> '$.titlePath[0]' = '[準備] テスト用の DB の操作';
INSERT INTO 外れ SELECT '群「[準備] テスト用の DB の操作」に、テスト「' || t.value || '」がない'
  FROM json_each('["作成: 極端な値の行を追加して読める","読み取り: 行を読み、数え、表と列の一覧を調べられる","更新: 行の値を変えて読める","削除: 目印を持つ行だけを消し、件数が前と同じに戻る","誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける"]') t
  WHERE NOT EXISTS (SELECT 1 FROM 結果 WHERE replace(末, '行を足して読める', '行を追加して読める') = t.value) ORDER BY t.key;
INSERT INTO 外れ SELECT (SELECT group_concat(value, ' > ') FROM (SELECT value FROM json_each(題) ORDER BY key)) || ': ' || status FROM 結果 WHERE status IS NOT 'passed' ORDER BY i;
