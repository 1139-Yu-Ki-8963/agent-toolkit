-- 切り出せた記載を決まった件数の組に分け、組ごとの判定の依頼と組の一覧を書く。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-batches.sql" dir:=<一時フォルダ> template:=<判定の委任.md> feature:=<機能の名前> repo:=<リポジトリ> form:=<形のファイル> size:=<数>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'dir') AS dir, (SELECT 値 FROM 値 WHERE 名前 = 'template') AS tpl, (SELECT 値 FROM 値 WHERE 名前 = 'feature') AS feature,
  (SELECT 値 FROM 値 WHERE 名前 = 'repo') AS repo, (SELECT 値 FROM 値 WHERE 名前 = 'form') AS form, (SELECT 値 FROM 値 WHERE 名前 = 'size') AS size;
CREATE VIEW 引数よい AS SELECT *, CAST(size AS INTEGER) AS n, rtrim(dir, '/') || '/' AS d FROM a WHERE ifnull(dir, '') <> '' AND ifnull(tpl, '') <> '' AND ifnull(feature, '') <> '' AND ifnull(repo, '') <> '' AND ifnull(form, '') <> '' AND ifnull(size, '') <> '';
CREATE VIEW 件数よい AS SELECT * FROM 引数よい WHERE size NOT GLOB '*[^0-9]*' AND n >= 1;
-- 雛形の章「判定の委任の指示文」の、```` text のコードブロックの 1 つ目が指示文、2 つ目が記載の塊
CREATE VIEW 雛形 AS SELECT 全文(tpl) AS t FROM 件数よい;
CREATE VIEW 後ろ AS SELECT substr(t, instr(t, char(10) || '## 判定の委任の指示文' || char(10)) + 15) AS r FROM 雛形 WHERE instr(t, char(10) || '## 判定の委任の指示文' || char(10)) > 0;
CREATE VIEW 章 AS SELECT CASE WHEN instr(r, char(10) || '## ') > 0 THEN substr(r, 1, instr(r, char(10) || '## ') - 1) ELSE r END AS s FROM 後ろ;
CREATE VIEW 一つ目 AS SELECT substr(s, instr(s, '````text' || char(10)) + 9) AS x FROM 章 WHERE instr(s, '````text' || char(10)) > 0;
CREATE VIEW 指示 AS SELECT substr(x, 1, instr(x, char(10) || '````') - 1) AS 指示文, substr(x, instr(x, char(10) || '````') + 5) AS 残り FROM 一つ目 WHERE instr(x, char(10) || '````') > 0;
CREATE VIEW 二つ目 AS SELECT 指示文, substr(残り, instr(残り, '````text' || char(10)) + 9) AS y FROM 指示 WHERE instr(残り, '````text' || char(10)) > 0;
CREATE VIEW 塊 AS SELECT 指示文, substr(y, 1, instr(y, char(10) || '````') - 1) AS 記載 FROM 二つ目 WHERE instr(y, char(10) || '````') > 0;
CREATE VIEW 入力の一覧(名, j) AS SELECT k.value, 読み解く(全文(d || k.value)) FROM 件数よい, json_each('["記載の一覧.json","資料の一覧.json"]') k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-batches.sql" dir:=<フォルダ> template:=<md> feature:=<名前> repo:=<フォルダ> form:=<md> size:=<数>', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 引数よい)
  UNION ALL SELECT 'size', '組の件数が 1 以上の整数でない: ' || size, '引数 size を直して、もう一度実行する', 2 FROM 引数よい WHERE NOT EXISTS(SELECT 1 FROM 件数よい)
  UNION ALL SELECT tpl, '雛形を読めない: ' || tpl, 'パスを確かめて、もう一度実行する', 2 FROM 件数よい WHERE 全文(tpl) IS NULL
  UNION ALL SELECT '雛形', '雛形に見出し「## 判定の委任の指示文」がない', '雛形を確かめて、もう一度実行する', 2 FROM 雛形 WHERE t IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 後ろ)
  UNION ALL SELECT '雛形', '雛形の「判定の委任の指示文」の章に、指示文と記載の塊のコードブロックがない', '雛形を確かめて、もう一度実行する', 2 FROM 章 WHERE NOT EXISTS(SELECT 1 FROM 塊 WHERE 指示文 <> '' AND 記載 <> '')
  UNION ALL SELECT 名, CASE WHEN j IS NULL THEN 'JSON を読めない: ' ELSE 'JSON が配列でない: ' END || (SELECT d FROM 件数よい) || 名, '前の step が JSON を書いたかを確かめて、もう一度実行する', 2 FROM 入力の一覧 WHERE j IS NULL OR json_type(j) <> 'array';
CREATE VIEW 記載 AS SELECT CAST(row_number() OVER (ORDER BY CAST(e.key AS INTEGER)) - 1 AS INTEGER) AS i, e.value AS v FROM 入力の一覧 f, json_each(f.j) e WHERE f.名 = '記載の一覧.json' AND e.value ->> 'state' = '切り出せた';
CREATE VIEW 詳細 AS SELECT DISTINCT CAST(e.value ->> 'file' AS TEXT) AS file FROM 入力の一覧 f, json_each(f.j) e WHERE f.名 = '資料の一覧.json' AND e.value ->> 'side' = '詳細設計' AND json_type(e.value, '$.readable') = 'true' AND ifnull(e.value ->> 'excluded', '') IN ('', 0);
CREATE VIEW 組 AS SELECT i / n AS g, count(*) AS 件数, json_group_array(CAST(v ->> 'id' AS TEXT) ORDER BY i) AS ids,
  group_concat(replace(replace(replace(replace(replace(replace(記載, '<記載の識別の値>', char(1) || '1' || char(1)), '<基本設計の場所>', char(1) || '2' || char(1)), '<基本設計の原文>', char(1) || '3' || char(1)),
    char(1) || '1' || char(1), v ->> 'id'), char(1) || '2' || char(1), (v ->> 'file') || ' の ' || (v ->> 'start') || '〜' || (v ->> 'end') || ' 行目'), char(1) || '3' || char(1), ifnull(v ->> 'text', 'null')), char(10) || char(10) ORDER BY i) AS 並び
  FROM 記載, 件数よい, 塊 GROUP BY i / n;
CREATE VIEW 依頼 AS SELECT g, printf('%03d', g + 1) AS no, ids,
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(指示文,
    '<機能の名前>', char(1) || '1' || char(1)), '<リポジトリのフォルダ>', char(1) || '2' || char(1)), '<形のファイルのパス>', char(1) || '3' || char(1)), '<組の番号>', char(1) || '4' || char(1)), '<組の数>', char(1) || '5' || char(1)), '<記載の件数>', char(1) || '6' || char(1)), '<詳細設計の資料の一覧>', char(1) || '7' || char(1)), '<記載の塊の並び>', char(1) || '8' || char(1)),
    char(1) || '1' || char(1), feature), char(1) || '2' || char(1), repo), char(1) || '3' || char(1), form), char(1) || '4' || char(1), g + 1), char(1) || '5' || char(1), (SELECT count(*) FROM 組)), char(1) || '6' || char(1), 件数),
    char(1) || '7' || char(1), ifnull((SELECT group_concat('- ' || file, char(10) ORDER BY file) FROM 詳細), 'なし')), char(1) || '8' || char(1), 並び) || char(10) AS 文
  FROM 組, 塊, 件数よい;
CREATE VIEW 書く物(k, o) AS
  SELECT g, json_object('先', d || '判定の依頼-' || no || '.txt', '中身', 文) FROM 依頼, 件数よい
  UNION ALL SELECT 1000000, json_object('先', d || '組の一覧.json', 'json', json((SELECT json_group_array(json_object('no', no, 'request', '判定の依頼-' || no || '.txt', 'ids', json(ids)) ORDER BY g) FROM 依頼)), '形', '../references/組の一覧.schema.json') FROM 件数よい;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(o) ORDER BY k) FROM 書く物
  UNION ALL SELECT '書けない', json_object('理由', '判定の依頼を書けない: {先}', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する')
  UNION ALL SELECT '表示', json_array('組の数: ' || (SELECT count(*) FROM 組) || char(10) || '詳細設計の資料: ' || (SELECT count(*) FROM 詳細) || ' 件' || ifnull((SELECT group_concat(char(10) || '判定の依頼-' || no || '.txt', '' ORDER BY g) FROM 依頼), ''));
