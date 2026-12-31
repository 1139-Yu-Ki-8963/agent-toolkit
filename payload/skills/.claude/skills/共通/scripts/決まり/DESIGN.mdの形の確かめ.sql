-- DESIGN.md を読み取った結果が、DESIGN.md の形に合うかを確かめる。read-design-md.mjs と build-html.mjs の readDesign が、入力「設計」({頭なし(front matter がないときに true。read-design-md.mjs だけが渡す), 読めない, front, 見出し: [{title, line}], 規則の見出し: [{line, 文, word, num, section}], 規則: [{id, line, rows}]})を渡して流す
-- 問題は、読み取りを中止する点(終了 1)。直し方は、read-design-md.mjs が出すユーザーが次にすること。出す物「合わない点」は、中止せずに一覧に書く点の文の並び
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('設計');
CREATE VIEW 設計 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '設計';
CREATE TABLE 頭の語(順 INTEGER PRIMARY KEY, 語 TEXT);
INSERT INTO 頭の語(語) VALUES('Colors'), ('Typography'), ('Layout'), ('Elevation'), ('Shapes'), ('Motion'), ('Components'), ('Accessibility');
-- 10 個の見出し。順 は @google/design.md 0.5.0 の節の順(Motion は Components の前)、前の順 は 0.4.0 の順(Components が Motion の前)。0.4.0 で作った DESIGN.md を読めるように、どちらの順も認める
CREATE TABLE 十(順 INTEGER, 前の順 INTEGER, 名 TEXT);
INSERT INTO 十 VALUES(1, 1, 'Overview'), (2, 2, 'Colors'), (3, 3, 'Typography'), (4, 4, 'Layout'), (5, 5, 'Elevation & Depth'), (6, 6, 'Shapes'), (7, 8, 'Motion'), (8, 7, 'Components'), (9, 9, 'Accessibility'), (10, 10, 'Sources');
-- Google の仕様の別名。既にある DESIGN.md から残した見出しを、10 個の見出しの 1 つとして数える
CREATE TABLE 別名(別 TEXT, 名 TEXT);
INSERT INTO 別名 SELECT 名, 名 FROM 十;
INSERT INTO 別名 VALUES('Brand & Style', 'Overview'), ('Layout & Spacing', 'Layout'), ('Elevation', 'Elevation & Depth'), ('Motion & Micro-interaction', 'Motion'), ('Motion & Micro-interactions', 'Motion');

CREATE VIEW 規則の見出し AS SELECT e.key AS 番, e.value ->> '$.line' AS line, e.value ->> '$.文' AS 文, e.value ->> '$.word' AS word, e.value ->> '$.num' AS num, e.value ->> '$.section' AS section FROM 設計, json_each(j, '$.規則の見出し') e;
CREATE VIEW 中止(順, 番, 文) AS
  SELECT 1, 0, 'DESIGN.md が front matter を持たない' FROM 設計 WHERE j ->> '$.頭なし'
  UNION ALL
  SELECT 1, 0, j ->> '$.読めない' FROM 設計 WHERE j ->> '$.読めない' IS NOT NULL
  UNION ALL SELECT 2, 番, iif(word NOT IN (SELECT 語 FROM 頭の語) OR length(num) < 2,
      line || ' 行目の規則の見出し「' || 文 || '」が「### <' || (SELECT group_concat(語, '、' ORDER BY 順) FROM 頭の語) || ' のどれか>-<2 桁以上の番号>: 」の形でない',
      line || ' 行目の規則 ' || word || '-' || num || ' の頭の語が、節の見出しの最初の語「' || iif(section = '', '節の見出しがない', section) || '」と違う')
    FROM 規則の見出し WHERE word NOT IN (SELECT 語 FROM 頭の語) OR length(num) < 2 OR word <> section
  UNION ALL SELECT 3, 0, '「(消した規則)」でない規則が 0 件である' FROM 設計 WHERE j ->> '$.読めない' IS NULL AND json_array_length(j, '$.規則') = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'DESIGN.md', 'DESIGN.md の形と違う(' || (SELECT group_concat(文, ' / ' ORDER BY 順, 番) FROM 中止) || ')', 'generating-design-decision-record で決めてから、generating-design-md-and-system-html で DESIGN.md を作り直して、もう一度依頼する。', 1 WHERE EXISTS (SELECT 1 FROM 中止);

CREATE VIEW 見出し AS SELECT e.key AS 番, e.value ->> '$.title' AS 題, e.value ->> '$.line' AS line, (SELECT 名 FROM 別名 WHERE 別 = e.value ->> '$.title') AS 名 FROM 設計, json_each(j, '$.見出し') e;
CREATE VIEW あった AS SELECT 十.名, 順, 前の順, min(番) AS 番 FROM 見出し JOIN 十 USING (名) GROUP BY 十.名;
CREATE VIEW 並び AS SELECT *, lag(順) OVER (ORDER BY 番) AS 前, lag(前の順) OVER (ORDER BY 番) AS 前の前 FROM あった;
-- 入れ子の組(colors.light.surface など)は、組の中の値を、組の名前をつないだ名前で確かめる
CREATE VIEW 色 AS WITH RECURSIVE t(並, 名, 種, 値) AS (
    SELECT printf('%06d', e.id), e.key, e.type, e.value FROM 設計, json_each(j, '$.front.colors') e WHERE json_type(j, '$.front.colors') = 'object'
    UNION ALL SELECT 並 || printf('%06d', e.id), 名 || '.' || e.key, e.type, e.value FROM t, json_each(iif(t.種 = 'object', t.値, '{}')) e)
  SELECT 並, 名, 値 FROM t WHERE 種 <> 'object'
    -- 認める色の書き方は、#RGB、#RRGGBB、#RRGGBBAA、rgb()、rgba()、transparent の 6 つ
    AND NOT (種 = 'text' AND (regexp('^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$', 値) OR regexp('^[rR][gG][bB][aA]?\([^()]*\)$', 値) OR 値 = 'transparent'));
CREATE VIEW 合わない点(順, 番, 番2, 文) AS
  -- Voice & Content Strategy は、10 個の見出しにない Google の仕様の節で、あってもなくてもよい。Do's のアポストロフィは、ASCII と全角の右引用符のどちらでもよい
  SELECT 1, 番, 0, line || ' 行目の本文の見出し「## ' || 題 || '」が、DESIGN.md の形の 10 個の見出しと、その別名と、残した「## Do''s and Don''ts」のどれでもない。' FROM 見出し WHERE 名 IS NULL AND 題 <> 'Voice & Content Strategy' AND NOT regexp('^Do[''’]s and Don[''’]ts$', 題)
  UNION ALL SELECT 2, 順, 0, 'DESIGN.md の形の見出し「## ' || 名 || '」がない。' FROM 十 WHERE 名 NOT IN (SELECT 名 FROM あった)
  UNION ALL SELECT 3, 0, 0, '10 個の見出しの順が、DESIGN.md の形の順と違う(' || (SELECT group_concat('## ' || 名, '、' ORDER BY 番) FROM あった) || ')。' WHERE EXISTS (SELECT 1 FROM 並び WHERE 順 < 前) AND EXISTS (SELECT 1 FROM 並び WHERE 前の順 < 前の前)
  UNION ALL SELECT 4, e.id, 0, 'front matter に、Google の仕様のキーにないキー「' || e.key || '」がある。' FROM 設計, json_each(j, '$.front') e WHERE e.key NOT IN ('version', 'name', 'description', 'colors', 'typography', 'rounded', 'spacing', 'components', 'motion', 'omitted')
  UNION ALL SELECT 5, 並, 0, 'front matter の colors.' || 名 || ' の値「' || 値 || '」が、DESIGN.md の形が認める色の書き方でない。' FROM 色
  UNION ALL SELECT 6, r.key, b.key, (r.value ->> '$.line') || ' 行目の規則 ' || (r.value ->> '$.id') || ' の塊が、「- ' || b.value || ':」の行を持たない。' FROM 設計, json_each(j, '$.規則') r, json_each('["出典","重さ","確かめる場所","合格の例","違反の例"]') b WHERE NOT EXISTS (SELECT 1 FROM json_each(r.value, '$.rows') x WHERE x.value = b.value);
CREATE VIEW 出す物(名前, 中身) AS SELECT '合わない点', (SELECT json_group_array(文 ORDER BY 順, 番, 番2) FROM 合わない点);
