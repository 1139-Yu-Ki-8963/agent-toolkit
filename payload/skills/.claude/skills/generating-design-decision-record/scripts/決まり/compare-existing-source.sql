-- step 4-1: 読んだルールの文書の出典を、既にある DESIGN.md の出典の行と比べ、新規、版更新、作り直さないのどれかを決めて、source-<番号>.json に題名、出典の場所、version、状態、既にある出典の番号を追加する。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/compare-existing-source.sql --確かめ source=../references/ルールの文書の出典.schema.json:決まり/形だけ.sql --確かめ rule=../references/ルールの文書の読み取り.schema.json:決まり/形だけ.sql --確かめ existing=../references/既にあるDESIGN.md.schema.json:決まり/形だけ.sql 番号:=<番号> "source=<一時>/source-<番号>.json" "rule=<一時>/rule-<番号>.json" "existing=<一時>/既にある DESIGN.md.json"
-- 終了コード: 0 は新規か版更新。5 は作り直さない。2 は呼び出しの誤りか、読めないか書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '番号'), '') AS num,
  (SELECT 値 FROM 値 WHERE 名前 = 'sourceのパス') AS source;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE NOT regexp('^\d+$', num)
  OR (SELECT count(*) FROM 値 WHERE 名前 IN ('sourceのパス', 'ruleのパス', 'existingのパス')) <> 3
  OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('番号', 'スキルのフォルダ') AND NOT regexp('^(source|rule|existing)の(パス|整形|誤り)$', 名前));
CREATE VIEW 名(順, k, f) AS SELECT 1, 'source', 'source-' || num || '.json' FROM a
  UNION ALL SELECT 2, 'rule', 'rule-' || num || '.json' FROM a
  UNION ALL SELECT 3, 'existing', '既にある DESIGN.md.json';
CREATE VIEW 読み(順, why) AS SELECT 順,
  CASE WHEN NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = k || 'のパス')) THEN f || ' がない'
    WHEN EXISTS(SELECT 1 FROM 値 WHERE 名前 = k || 'の誤り') THEN f || ' が、形のファイルと合わない(JSON として読めない)'
    WHEN EXISTS(SELECT 1 FROM ファイル x, json_each(x.中身) WHERE x.名前 = k || 'の外れ')
      THEN f || ' が、形のファイルと合わない(' || (SELECT group_concat(replace(value, '中身 の ', ''), '。' ORDER BY key) FROM ファイル x, json_each(x.中身) WHERE x.名前 = k || 'の外れ' AND key < 5) || ')' END
  FROM 名;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/compare-existing-source.sql の引数が、番号と 3 つの JSON でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" read-rule-documents "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。', 2 FROM 呼び誤り
  UNION ALL SELECT '入力', '一時フォルダの source-' || num || '.json、rule-' || num || '.json、既にある DESIGN.md.json のどれかを読めない(' || why || ')。', '決定の記録を作るスキルをもう一度依頼する。', 2
    FROM (SELECT why FROM 読み WHERE why IS NOT NULL ORDER BY 順 LIMIT 1), a WHERE NOT EXISTS(SELECT 1 FROM 呼び誤り);
CREATE VIEW 中身(s, r, e) AS SELECT
  (SELECT 中身 FROM ファイル WHERE 名前 = 'source'), (SELECT 中身 FROM ファイル WHERE 名前 = 'rule'), (SELECT 中身 FROM ファイル WHERE 名前 = 'existing');
CREATE VIEW 場所(loc) AS SELECT CASE WHEN s ->> '$."種類"' = 'URL' THEN s ->> '$."場所"' ELSE ifnull(r ->> '$.source', s ->> '$."場所"') END FROM 中身;
CREATE VIEW 前(id, ver, ある) AS SELECT h.value ->> '$.id', h.value ->> '$.version', h.value IS NOT NULL
  FROM 場所 LEFT JOIN (SELECT v.value, v.key FROM 中身, json_each(e, '$."出典"') v, 場所 WHERE v.value ->> '$.location' = 場所.loc ORDER BY v.key LIMIT 1) h;
CREATE VIEW 結果(j, 状態) AS SELECT json_set(s, '$."題名"', r ->> '$.title', '$."出典の場所"', loc, '$.version', r ->> '$.version', '$."既にある番号"', id, '$."状態"', 状態), 状態
  FROM (SELECT *, CASE WHEN NOT ある THEN '新規' WHEN ver IS r ->> '$.version' THEN '作り直さない' ELSE '版更新' END AS 状態 FROM 中身, 場所, 前);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', source, 'json', json(j), '形', '../references/ルールの文書の出典.schema.json')) FROM 結果, a
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} を書けない({最初})。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(j || '') FROM 結果
  UNION ALL SELECT '終了', CASE WHEN 状態 = '作り直さない' THEN 5 ELSE 0 END FROM 結果;
