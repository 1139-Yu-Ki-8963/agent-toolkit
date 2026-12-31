-- 項目の事実の記入 items-facts.json を、ふだんの 1 行、列の定義、失敗の種類、画面で調べた列と照らす確かめ。決まり/check-facts.sql が、形が合ったときに 項目の事実の外れ を外れに加える
-- 2 つ以上の step が使う理由: AI の結果の確かめ
-- 読む: 値 行(ふだんの 1 行の JSON。名前と型だけを使う)と 道(点検の道。DB のときだけ列の定義を読む)、<一時フォルダ> の kit-rows.json(built と columns)、failure.json(tag)、probe.json(columns)
-- 画面の名前に書かない物: 英字だけの括弧(項目の名前)と、「3 列目」「第2列」のような列の番号
CREATE VIEW 材(m, 記, 基準) AS SELECT json_object('row', json(行), 'isDb', 道 = 'DB', 'built', 道 = 'DB' AND K ->> '$.built', 'columns', iif(道 = 'DB', json(K -> '$.columns'), NULL), 'tag', iif(json_type(E, '$.tag') = 'text', E ->> '$.tag', NULL), 'probe', iif(json_type(P, '$.columns') = 'array', json(P -> '$.columns'), json('[]'))), 記, 基準
  FROM (SELECT v.値 AS 行, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, 読み解く(全文(rtrim(tmp, '/') || '/kit-rows.json')) AS K, 読み解く(全文(rtrim(tmp, '/') || '/failure.json')) AS E, 読み解く(全文(rtrim(tmp, '/') || '/probe.json')) AS P, n.j AS 記, n.基準 FROM 記入の中身 n JOIN 値 v ON v.名前 = '行' WHERE n.種類 = 'items' AND n.形 ->> '$.code' = 0 LIMIT 1);
CREATE VIEW 列 AS SELECT key AS 名, type AS 型, id AS 順 FROM 材, json_each(m, '$.row');
CREATE VIEW 項目 AS SELECT i.key AS i, i.value AS v, i.value ->> '$.name' AS 名, 列.型, (SELECT c.value FROM 材, json_each(m, '$.columns') c WHERE c.key = i.value ->> '$.name') AS 定義,
  i.value -> '$.heading' ->> '$.text' AS 見出し, i.value -> '$.normalValue' AS nv, i.value -> '$.type.q2.evidence' AS q2, row_number() OVER (PARTITION BY i.value ->> '$.name' ORDER BY i.key) AS 回,
  COALESCE(m ->> '$.built' AND 列.型 = 'null' AND i.value ->> '$.type.q2.answer' = 'はい', 0) AS 要る, 基準
  FROM 材 CROSS JOIN json_each(記, '$.items') i LEFT JOIN 列 ON 列.名 = i.value ->> '$.name';
CREATE VIEW 値の字(i, s) AS SELECT i, iif(json_type(nv, '$.value') IN ('true', 'false'), json_type(nv, '$.value'), nv ->> '$.value') FROM 項目;
CREATE VIEW 項目の外れ(i, 順, 道, 理由) AS
  SELECT i, 1, '.name', '項目の名前「' || 名 || '」が 2 回ある' FROM 項目 WHERE 回 > 1
  UNION ALL SELECT i, 2, '.name', 'ふだんの 1 行にない項目の名前「' || 名 || '」(ふだんの 1 行のキー: ' || COALESCE((SELECT group_concat(名, '、' ORDER BY 順) FROM 列), '') || ')' FROM 項目 WHERE 型 IS NULL
  UNION ALL SELECT i, 2, '.name', '「' || 名 || '」の値が入れ子(オブジェクトか配列)' FROM 項目 WHERE 型 IN ('object', 'array')
  UNION ALL SELECT i, 3, '.type.q0', '欄「q0」がない(DB の道は、問い 0 に答える)' FROM 項目, 材 WHERE m ->> '$.isDb' AND v -> '$.type.q0' IS NULL
  UNION ALL SELECT i, 4, '.heading.text', '文字「' || 見出し || '」が、根拠の引用にない' FROM 項目 WHERE NOT instr(v ->> '$.heading.evidence.quote', 見出し)
  UNION ALL SELECT i, 順, '.heading.text', '「' || 見出し || '」に、' || 何 || 'がある(画面の文字だけを書く)' FROM (SELECT 5 AS 順, '英字の項目の名前の括弧' AS 何, '[(（]\s*[A-Za-z_][A-Za-z0-9_.\-]*\s*[)）]' AS 式 UNION ALL SELECT 5.5, '列の番号', '(第\s*[0-9０-９]+\s*列|[0-9０-９]+\s*列目)') CROSS JOIN 項目 WHERE regexp(式, 見出し)
  UNION ALL SELECT i, 6, '.limit.value', '上限 ' || (v ->> '$.limit.value') || ' が、根拠の引用にない' FROM 項目 WHERE NOT instr(v ->> '$.limit.evidence.quote', v ->> '$.limit.value')
  UNION ALL SELECT i, 7, '.normalValue', '欄「normalValue」がない(テストが作ったふだんの 1 行で値が null、問い 2 が「はい」の項目は、問い 2 の根拠の行の決まった値の一覧の最初の値を書く)' FROM 項目 WHERE 要る AND nv IS NULL
  UNION ALL SELECT i, 7, '.normalValue', '欄「normalValue」は、kit-rows.json の built が true で、ふだんの 1 行の値が null で、問い 2 が「はい」の項目だけに書く' FROM 項目 WHERE NOT 要る AND nv IS NOT NULL
  UNION ALL SELECT i, 8, '.normalValue.evidence', '根拠が、問い 2 の根拠と同じファイルの同じ行でない' FROM 項目 WHERE 要る AND nv IS NOT NULL AND NOT COALESCE(つなぐ(基準, nv ->> '$.evidence.file') = つなぐ(基準, q2 ->> '$.file') AND nv ->> '$.evidence.line' = q2 ->> '$.line', 0)
  UNION ALL SELECT i, 9, '.normalValue.value', '値「' || s || '」が、根拠の引用にない' FROM 項目 JOIN 値の字 USING (i) WHERE 要る AND NOT instr(nv ->> '$.evidence.quote', s)
  UNION ALL SELECT i, 10, '.name', '「' || 名 || '」が、kit-rows.json の columns(列の定義)にない' FROM 項目, 材 WHERE json_type(m, '$.columns') = 'object' AND 定義 IS NULL
  UNION ALL SELECT i, 10, '.required', '欄「required」がない(DB の道以外は、必須かを答える)' FROM 項目, 材 WHERE json_type(m, '$.columns') IS NOT 'object' AND v -> '$.required' IS NULL;
-- 項目にしない見出し(任意の欄 otherHeadings)
CREATE VIEW ほか AS SELECT o.key AS i, o.value ->> '$.text' AS t, o.value ->> '$.evidence.quote' AS q, (SELECT json_object('値', c.value -> '$.holdsRowValue') FROM 材, json_each(m, '$.probe') c WHERE c.type = 'object' AND c.value ->> '$.heading' = o.value ->> '$.text' ORDER BY c.key LIMIT 1) AS 組
  FROM 材 CROSS JOIN json_each(記, '$.otherHeadings') o;
CREATE VIEW ほかの外れ(i, 順, 道, 理由) AS
  SELECT i, 1, '.evidence.quote', '引用が、ふだんの 1 行の列の名前(' || group_concat(名, '、' ORDER BY 列.順) || ')を含む(行の値を描く列は、項目にする)' FROM ほか JOIN 列 ON regexp('(?<![A-Za-z0-9_])' || 逃がす(名) || '(?![A-Za-z0-9_])', q) GROUP BY i
  UNION ALL SELECT i, 2, '.text', '見出し「' || t || '」の組が、probe.json の columns にない' FROM ほか WHERE 組 IS NULL
  UNION ALL SELECT i, 2, '.text', '見出し「' || t || '」は、probe.json の columns で holdsRowValue が false でない(行の値を持つ列は、項目にする)' FROM ほか WHERE 組 IS NOT NULL AND json_type(組, '$."値"') IS NOT 'false'
  UNION ALL SELECT i, 3, '.text', '見出し「' || t || '」が、項目の画面に出す名前と同じ' FROM ほか WHERE そろえ(t) IN (SELECT そろえ(COALESCE(見出し, 名)) FROM 項目);
CREATE VIEW 項目の事実の外れ(順, 道, 理由) AS SELECT row_number() OVER (ORDER BY 段, i, 順), 場所, 理由 FROM (
  SELECT 1 AS 段, i, 順, 'items[' || i || ']' || 道 AS 場所, 理由 FROM 項目の外れ
  UNION ALL SELECT 2, 0, 0, 'otherHeadings', '項目にしない見出しは、測るテストの失敗の種類が unknown-headings のときだけ書ける(failure.json の tag: ' || COALESCE(NULLIF(m ->> '$.tag', ''), 'なし') || ')' FROM 材
    WHERE json_type(記, '$.otherHeadings') = 'array' AND m ->> '$.tag' IS NOT 'unknown-headings'
  UNION ALL SELECT 3, i, 順, 'otherHeadings[' || i || ']' || 道, 理由 FROM ほかの外れ);
