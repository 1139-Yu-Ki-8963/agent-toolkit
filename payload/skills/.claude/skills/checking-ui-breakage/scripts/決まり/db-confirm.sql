-- テスト用の DB に入れる行の計画 db-plan.json(make-db-tests.js が書く)から、step 4-9 の確認の表示を作る。書く先と比べた結果が「なし」のファイルは追加するファイル、「違う」のファイルは書き換えるファイルにする
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/db-confirm.sql 計画=<一時フォルダ>/db-plan.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('計画');
CREATE VIEW 計(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '計画';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '計画', 'db-plan.json を読めない(' || COALESCE((SELECT 値 FROM 値 WHERE 名前 = '計画の誤り'), '引数がない') || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 計);
CREATE VIEW 並び(名, t) AS SELECT '表', group_concat(v.value, '、' ORDER BY v.key) FROM 計, json_each(j, '$.tables') v UNION ALL SELECT '採番', group_concat(v.value, '、' ORDER BY v.key) FROM 計, json_each(j, '$.seqTables') v
  UNION ALL SELECT 'なし', group_concat(v.value ->> '$.path', '、' ORDER BY v.key) FROM 計, json_each(j, '$.files') v WHERE v.value ->> '$.result' = 'なし'
  UNION ALL SELECT '違う', group_concat((v.value ->> '$.path') || ': ' || (v.value ->> '$.change'), '、' ORDER BY v.key) FROM 計, json_each(j, '$.files') v WHERE v.value ->> '$.result' = '違う';
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('**テスト用の DB に入れる行**', '- 入れる表: ' || COALESCE((SELECT t FROM 並び WHERE 名 = '表'), 'なし'), '- 行の数: ' || (j ->> '$.rowCount'), '- 使う環境: ' || (j ->> '$.env'),
  '- 追加するファイル: ' || COALESCE((SELECT t FROM 並び WHERE 名 = 'なし'), 'なし'), '- 書き換えるファイル: ' || COALESCE((SELECT t FROM 並び WHERE 名 = '違う'), 'なし'), '- 採番: ' || COALESCE((SELECT t || ' の採番が、入れた行の数だけ進む' FROM 並び WHERE 名 = '採番'), '進まない')) FROM 計;
