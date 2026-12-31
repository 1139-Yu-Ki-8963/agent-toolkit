-- 終わり方が「修正まで」のときの最終報告。使い方: node ../共通/scripts/shared/書き出す.mjs ../references/最終報告.sql --確かめ 記入=../references/最終報告の記入.schema.json:../references/確かめるだけ.sql 記入=<記入のパス>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記入';
CREATE VIEW 番 AS SELECT a.key AS 組, x.key AS k, iif(x.type = 'object', x.value ->> '番号', NULL) AS n FROM 記, json_each('["直した指摘","残った指摘","人が決める件"]') a, json_each(記.v, '$."' || a.value || '"') x;
CREATE VIEW 重なり AS SELECT n FROM 番 b WHERE EXISTS (SELECT 1 FROM 番 p WHERE p.n = b.n AND (p.組, p.k) < (b.組, b.k)) ORDER BY 組, k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '最終報告の記入のパス 1 つを渡していないか、ファイルを読めない' || ifnull('(' || (SELECT 値 FROM 値 WHERE 名前 = '記入の誤り') || ')', '') AS 理由, '最終報告の記入を書いてから、もう一度実行する。' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 記) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 1, '記入', '最終報告の記入が形に合わない(' || (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '記入の外れ') || ')。', '上の欄を直してから、もう一度実行する。', 1
    WHERE EXISTS (SELECT 1 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '記入の外れ')
  UNION ALL SELECT 2, '番号', '番号 ' || (SELECT group_concat(n, '、') FROM 重なり) || ' が、直した指摘、残った指摘、人が決める件の 2 つ以上にある。', '1 つの番号を 1 つの欄だけに書いてから、もう一度実行する。', 1 WHERE EXISTS (SELECT 1 FROM 重なり)
) ORDER BY 順;
CREATE TABLE 章(順 INTEGER, 欄 TEXT, 形 TEXT);
INSERT INTO 章 VALUES (1, '直した指摘', '- {番号}. {題}(調べ直しの結果: {調べ直しの結果})'), (2, '残った指摘', '- {番号}. {題}。理由: {理由}'), (3, '新しく出た指摘', '- {番号}. {題}。理由: {理由}'),
  (4, '人が決める件', '- {番号}. {題}。理由: {理由}'), (5, '写真で確かめていない画面', '- {画面}。理由: {理由}'), (6, '調べていない基準', '- {基準}。続けて調べるときの頼み方: {頼み方}'), (7, 'レポート', '- {名前}: {パス}');
CREATE VIEW 行(順, k, 文) AS
  SELECT 0, 0, '**修正の最終報告**' UNION ALL SELECT 0, 1, '調べた基準: ' || (v ->> '調べた基準') FROM 記
  UNION ALL SELECT 順, -1, iif(欄 = '新しく出た指摘', '調べ直しで新しく出た指摘', 欄) || ': ' || iif(json_array_length(v, '$."' || 欄 || '"') > 0, json_array_length(v, '$."' || 欄 || '"') || ' 件', 'なし') FROM 章, 記
  UNION ALL SELECT 順, x.key, replace(replace(replace(replace(replace(replace(replace(replace(replace(形, '{番号}', ifnull(iif(x.type = 'object', x.value ->> '番号', NULL), '')), '{題}', ifnull(iif(x.type = 'object', x.value ->> '題', NULL), '')), '{調べ直しの結果}', ifnull(iif(x.type = 'object', x.value ->> '調べ直しの結果', NULL), '')), '{理由}', ifnull(iif(x.type = 'object', x.value ->> '理由', NULL), '')), '{画面}', ifnull(iif(x.type = 'object', x.value ->> '画面', NULL), '')), '{基準}', ifnull(iif(x.type = 'object', x.value ->> '基準', NULL), '')), '{頼み方}', ifnull(iif(x.type = 'object', x.value ->> '頼み方', NULL), '')), '{名前}', ifnull(iif(x.type = 'object', x.value ->> '名前', NULL), '')), '{パス}', ifnull(iif(x.type = 'object', x.value ->> 'パス', NULL), ''))
    FROM 章, 記, json_each(記.v, '$."' || 章.欄 || '"') x;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文) FROM (SELECT 文 FROM 行 ORDER BY 順, k));
