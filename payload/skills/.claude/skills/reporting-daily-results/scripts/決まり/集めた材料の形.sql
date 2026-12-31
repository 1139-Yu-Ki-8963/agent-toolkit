-- 目的: collect-materials.mjs が書いた 当日の材料 と ほかのセッションの発言 の JSON が、references/ の形のファイルに合うかを決める。会話の記録の読めない行を飛ばすかと、警告の文も決める
-- 入力: 値の 当日の材料(書いた JSON のパス)、ほかのセッションの発言(書いた JSON のパス)、スキル(SKILL.md があるフォルダ)。会話の行を決めるときは、代わりに 会話の行 {道(記録のファイル), 誤り(JSON.parse の誤りの文)} か {道, 日時が読めた: false} だけを渡し、出す物 行 {飛ばす, 警告(出さないときは null)} を返す
-- 終了コード: 1 は、形に合わない。2 は、形を確かめられない。当日の材料、ほかのセッションの発言の順に見て、外れの全件を「、」でつないで出す
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '当日の材料' AS 名前 UNION ALL SELECT 'ほかのセッションの発言' UNION ALL SELECT 'スキル') WHERE NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '会話の行');
CREATE TABLE 見 AS SELECT 順, 名, 形の外れ(道((SELECT 値 FROM 値 WHERE 名前 = 'スキル'), 'references/' || 名 || '.schema.json'), (SELECT 値 FROM 値 WHERE 名前 = 名)) AS r
  FROM (SELECT 0 AS 順, '当日の材料' AS 名 UNION ALL SELECT 1, 'ほかのセッションの発言') WHERE NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '会話の行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 名, 名 || 'の JSON を形のファイルで確かめられないか、形に合わない(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')), '') || ')。',
    '前提ツールの ajv、ajv-formats、ajv-keywords が入っているかを確かめてから、もう一度実行する。', r ->> 'code'
  FROM 見 WHERE r ->> 'code' <> 0 ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_object('飛ばす', json(iif(中身 ->> '$."誤り"' IS NOT NULL OR 中身 ->> '$."日時が読めた"' = 0, 'true', 'false')),
  '警告', iif(中身 ->> '$."誤り"' IS NOT NULL, (中身 ->> '$."道"') || ' の JSON として読めない行を飛ばした', NULL)) FROM ファイル WHERE 名前 = '会話の行';
