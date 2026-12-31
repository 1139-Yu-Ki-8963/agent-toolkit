-- 目的: make-sample.mjs が書いた見本の 値.json と .design-md-lint/runner.json が、references/ の形のファイルに合うかを決める
-- 入力: 値の フォルダ(見本のフォルダ)、スキル(SKILL.md があるフォルダ)
-- 終了コード: 1 は、形に合わないか、形を確かめられない。値.json、runner.json の順に見て、外れは先頭の 3 件を出す
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT 'フォルダ' AS 名前 UNION ALL SELECT 'スキル');
CREATE TABLE 見 AS SELECT 順, 先, 形の外れ(道((SELECT 値 FROM 値 WHERE 名前 = 'スキル'), 'references/' || 形 || '.schema.json'), 道((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), 先)) AS r
  FROM (SELECT 0 AS 順, '値' AS 形, '値.json' AS 先 UNION ALL SELECT 1, 'runner', '.design-md-lint/runner.json');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 先, '書いた ' || 先 || ' が形のファイルに合わない(' || (SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(r, '$.lines') WHERE key < 3) || ')', CASE WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(r ->> '$.lines[0]', '')) THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの、前提ツールの行)' ELSE '外れの箇所を確かめてから、もう一度実行する' END, 1
  FROM 見 WHERE json_array_length(r, '$.lines') > 0 ORDER BY 順;
