-- 一覧の JSON(表「ファイル」の 一覧)の確かめ。外れを表「外」に入れる: 規則の番号が DESIGN.md に語としてあること(規則が消えた結果と、それだけが指す規則は除く)と、引用がその行にあること
-- プロジェクトのフォルダと DESIGN.md のパスは、値 根 と 値 設計、なければ 確定した入力.json(表「ファイル」の 入力)から取る。合否は、読み込む決まりが決める
-- 2 つ以上の step が使う理由: AI の結果の確かめ
CREATE TABLE 確路 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '根'), (SELECT 中身 ->> '$."プロジェクトのフォルダ"' FROM ファイル WHERE 名前 = '入力')) AS 根,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '設計'), (SELECT 中身 ->> '$."DESIGN.md のパス"' FROM ファイル WHERE 名前 = '入力')) AS 設計;
CREATE TABLE 確一 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '一覧';
CREATE TABLE 確指 AS SELECT j.key AS i, j.value AS r, j.value -> '$.properties' AS p FROM 確一, json_each(確一.v, '$.runs[0].results') j;
CREATE TABLE 使 AS SELECT ifnull(json_type(p, '$."規則が消えた"') = 'true', 0) AS 消, x.value AS id FROM 確指, json_each(json_insert(ifnull(p -> '$.related_rules', '[]'), '$[#]', r ->> '$.ruleId')) x;
CREATE TABLE 番 AS SELECT 0 AS 群, row_number() OVER (ORDER BY i) - 1 AS k, '/runs/0/results/' || (row_number() OVER (ORDER BY i) - 1) || '/ruleId' AS 場所, r ->> '$.ruleId' AS id FROM 確指 WHERE ifnull(json_type(p, '$."規則が消えた"'), '') <> 'true'
  UNION ALL SELECT 1, row_number() OVER (ORDER BY d.key) - 1, '/runs/0/tool/driver/rules/' || (row_number() OVER (ORDER BY d.key) - 1) || '/id', d.value ->> '$.id' FROM 確一, json_each(確一.v, '$.runs[0].tool.driver.rules') d
    WHERE NOT (d.value ->> '$.id' IN (SELECT id FROM 使 WHERE 消) AND d.value ->> '$.id' NOT IN (SELECT id FROM 使 WHERE NOT 消));
CREATE TABLE 引 AS SELECT i, r ->> '$.locations[0].physicalLocation.artifactLocation.uri' AS uri, r ->> '$.locations[0].physicalLocation.region.startLine' AS 始,
  CASE WHEN json_type(r, '$.locations[0].physicalLocation.region.endLine') = 'integer' THEN r ->> '$.locations[0].physicalLocation.region.endLine' ELSE r ->> '$.locations[0].physicalLocation.region.startLine' END AS 終,
  r ->> '$.locations[0].physicalLocation.region.snippet.text' AS 文 FROM 確指
  WHERE json_type(r, '$.locations[0].physicalLocation.region.startLine') = 'integer' AND ifnull(p ->> '$."前の回との比較"', '') <> 'なくなった' AND ifnull(p ->> '$.kind', '') <> 'insert' AND ifnull(json_type(p, '$."画面".file_guessed'), '') <> 'true';
CREATE TABLE 引路 AS SELECT 引.*, CASE WHEN substr(uri, 1, 1) = '/' THEN uri ELSE 基準内(根 || '/' || uri) END AS 路 FROM 引, 確路;
CREATE TABLE 外(群 INTEGER, k INTEGER, 行 TEXT);
INSERT INTO 外 SELECT 群, k, 場所 || ': 値 ' || id || ' が DESIGN.md に語としてない。直し方: 値を DESIGN.md にある番号に直す' FROM 番, 確路
  WHERE NOT 全文(設計) REGEXP ('(?<![A-Za-z0-9_\-])' || 逃がす(id) || '(?![A-Za-z0-9_\-])');
INSERT INTO 外 SELECT 2, i, '/runs/0/results/' || i || '/locations/0/physicalLocation/region/snippet/text: ' || CASE
    WHEN 全文(路) IS NULL THEN 'ファイル ' || uri || ' がない。直し方: ファイルのパスを直す'
    WHEN 始 > 行の数(路) THEN uri || ' は ' || CAST(行の数(路) AS INTEGER) || ' 行で、' || 始 || ' 行がない。直し方: 行の番号を直す'
    ELSE uri || ' の ' || 始 || ' 行から ' || 終 || ' 行に引用がない。直し方: 行の番号か引用を直す' END
  FROM 引路 WHERE 全文(路) IS NULL OR 始 > 行の数(路) OR instr(そろえ(行の範囲(路, 始, 終)), そろえ(文)) = 0;

