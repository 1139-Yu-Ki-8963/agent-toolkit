-- 先に: 置き場の共通.sql
-- 書いたテストケースの JSON(と前の回の JSON)から、チャットの報告の文面を assets/手順の進め方/チャットの報告の表示.md の形で出す(step 8-1)。何も書かない
-- 入力は 元=<テストケースの JSON> HTML:=<テスト仕様書の HTML のパス> 確かめ:=<HTML の確かめの結果の 1 行> [前=<前の回の JSON>] [JSON変更なし:=はい] [HTML変更なし:=はい] [補足:=<選び方の補足>] [作業:=<作業フォルダ>] [読まなかった1:=<パス> 読まなかった2:=<パス> ...]
-- 終了は 0、1(JSON に報告に要る欄がない)、2(引数か JSON の誤り)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = 'HTML') AS html, (SELECT 値 FROM 値 WHERE 名前 = '確かめ') AS chk,
  (SELECT 値 FROM 値 WHERE 名前 = '前のパス') AS prevp, ifnull((SELECT 値 FROM 値 WHERE 名前 = '補足'), '') AS note, ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.') AS root,
  EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'JSON変更なし') AS 同じJ, EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'HTML変更なし') AS 同じH;
CREATE VIEW c AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '元') AS j;
CREATE VIEW p AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '前') AS j;
CREATE VIEW s AS SELECT j -> '$."節"' AS s, j -> '$."節"."今回の状態"' AS st, j ->> '$."工程"' AS 工程, ifnull(j ->> '$."シナリオのファイル"', '') AS シ FROM c;
CREATE VIEW シ AS SELECT 道, CASE WHEN 道 IS NULL THEN NULL ELSE 読み解く(全文(道)) END AS j FROM (SELECT CASE WHEN s.シ <> '' THEN つなぐ(親(解く(v.src)), s.シ) END AS 道 FROM v, s);
INSERT INTO 置き場元 SELECT j -> '$."確定した置き場"', (SELECT root FROM v), NULL FROM シ WHERE json_type(j, '$."確定した置き場"') = 'array';
CREATE VIEW 指摘 AS SELECT e.value ->> '$."種類"' AS 種類, e.value ->> '$."番号"' AS 番号 FROM s, json_each(s.s, '$."テストベースへの指摘"') e;
CREATE VIEW 網羅 AS SELECT e.key AS i, e.value AS r, e.value ->> '$."網羅"' AS 丸, ifnull(e.value ->> '$."確かめていない理由"', '') AS 理由 FROM s, json_each(s.s, '$."網羅"') e;
-- 読んだ範囲
CREATE VIEW 開いた行(ファイル, n, b) AS WITH RECURSIVE r(ファイル, n, b) AS (
  SELECT ファイル, CAST(行の範囲 AS INTEGER), CAST(CASE WHEN instr(行の範囲, '-') THEN substr(行の範囲, instr(行の範囲, '-') + 1) ELSE 行の範囲 END AS INTEGER) FROM 見出しの結果
    WHERE ファイル NOT IN (SELECT 値 FROM 値 WHERE 名前 GLOB '読まなかった*')
  UNION SELECT ファイル, n + 1, b FROM r WHERE n < b)
  SELECT * FROM r;
CREATE VIEW 読んだ AS SELECT CASE WHEN s.シ = '' THEN
    '読んだファイル ' || json_array_length(s.s, '$."読んだ範囲"."ファイル"') || ' 件、' || (SELECT ifnull(sum(e.value ->> '$."行の数"'), 0) FROM json_each(s.s, '$."読んだ範囲"."ファイル"') e) || ' 行。読むと決めた設計書 ' || json_array_length(c.j, '$."テストベース"') || ' 件'
  ELSE '読んだファイル ' || (SELECT count(DISTINCT ファイル) FROM 開いた行) || ' 件、' || (SELECT count(*) FROM (SELECT DISTINCT ファイル, n FROM 開いた行)) || ' 行。読むと決めた設計書 ' || (SELECT count(DISTINCT ファイル) FROM 見出しの結果 WHERE 種類 = '詳細設計') || ' 件' END AS 文 FROM s, c;
-- 前の回との差
CREATE VIEW 追加 AS SELECT e.key AS i, e.value AS id FROM s, json_each(s.st, '$."追加したテストケース"') e;
CREATE VIEW 消し AS SELECT e.key AS i, e.value AS id FROM s, json_each(s.st, '$."消したテストケース"') e;
CREATE VIEW 変え AS SELECT e.key AS i, CASE e.type WHEN 'object' THEN e.value ->> '$."ID"' ELSE e.value END AS id,
    CASE e.type WHEN 'object' THEN (e.value ->> '$."ID"') || '(' || ifnull((SELECT group_concat(f.value, '、' ORDER BY f.key) FROM json_each(CASE ifnull(json_type(e.value, '$."欄"'), json_type(e.value, '$."作り直した欄"')) WHEN 'array' THEN e.value -> ('$."' || CASE WHEN json_type(e.value, '$."欄"') IS NOT NULL THEN '欄' ELSE '作り直した欄' END || '"') ELSE json_array(coalesce(e.value ->> '$."欄"', e.value ->> '$."作り直した欄"')) END) f WHERE f.value IS NOT NULL), '') || ')' ELSE e.value END AS 文
  FROM s, json_each(s.st, '$."中身が変わったテストケース"') e;
CREATE VIEW 見出し番(回, i, f, h, k, n) AS SELECT 回, e.key, e.value ->> '$."ファイル"', e.value ->> '$."見出し"', e.value ->> '$."分け方"',
    row_number() OVER (PARTITION BY 回, e.value ->> '$."ファイル"', e.value ->> '$."見出し"' ORDER BY e.key)
  FROM (SELECT '今' AS 回, j FROM c UNION ALL SELECT '前', j FROM p), json_each(j, '$."節"."見出しの分け方"') e;
CREATE VIEW 移った AS SELECT CASE WHEN v.prevp IS NULL THEN 'なし(この工程の 1 回目)'
    WHEN ifnull(json_array_length(p.j, '$."節"."見出しの分け方"'), 0) = 0 THEN 'なし(前の回の JSON の `節.見出しの分け方` が空)'
    ELSE ifnull((SELECT group_concat(n.f || ' の ' || n.h || CASE WHEN EXISTS (SELECT 1 FROM 見出し番 m WHERE m.回 = '今' AND m.f = n.f AND m.h = n.h AND m.n > 1) THEN 'の ' || n.n || ' 個目' ELSE '' END || '(' || b.k || ' → ' || n.k || ')', '、' ORDER BY n.i)
      FROM 見出し番 n JOIN 見出し番 b ON b.回 = '前' AND b.f = n.f AND b.h = n.h AND b.n = n.n WHERE n.回 = '今' AND b.k IS NOT n.k), 'なし') END AS 文 FROM v, p;
-- 結合のテストの種類
CREATE VIEW 種類の行 AS SELECT l.key AS n, l.value AS 行 FROM json_each(分ける(全文(つなぐ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 'references/テストの種類.md')), '\n')) l;
CREATE VIEW 結合の種類 AS SELECT n, 刈る(分ける(行, '\|') ->> 1) AS 名 FROM (
  SELECT n, 行, row_number() OVER (ORDER BY n) AS k FROM 種類の行, (SELECT n AS a FROM 種類の行 WHERE 行 = '## 結合' ORDER BY n LIMIT 1)
    WHERE n > a AND n < ifnull((SELECT min(x.n) FROM 種類の行 x WHERE x.n > a AND substr(x.行, 1, 3) = '## '), 1000000000) AND substr(行, 1, 1) = '|') WHERE k > 2;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<テストケースの JSON のパス> HTML:=<テスト仕様書の HTML のパス> 確かめ:=<HTML の確かめの結果の 1 行> の形でない' AS 理由, 'スキルの手順の誤りとして、チャットで AI に伝える' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR html IS NULL OR chk IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' を JSON として読めない', 'パスを確かめてから、もう一度実行する', 2 FROM v WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り')
  UNION ALL SELECT 3, prevp, prevp || ' を JSON として読めない', 'パスを確かめてから、もう一度実行する', 2 FROM v WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '前の誤り')
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(節 の 今回の状態、テストベースへの指摘、網羅、読んだ範囲の候補、仮に決めた点、足りない箇所)がそろっていない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, c
    WHERE ifnull(json_type(j, '$."節"."今回の状態"'), '') <> 'object' OR ifnull(json_type(j, '$."節"."テストベースへの指摘"'), '') <> 'array' OR ifnull(json_type(j, '$."節"."網羅"'), '') <> 'array'
      OR ifnull(json_type(j, '$."節"."読んだ範囲"."候補"'), '') <> 'array' OR ifnull(json_type(j, '$."節"."仮に決めた点"'), '') <> 'array' OR ifnull(json_type(j, '$."節"."足りない箇所"'), '') <> 'array'
  -- 単体はファイルと行の数を、前の回があるときは差の欄を読む。欠けたまま 0 件として出さない
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(' || 欄 || ')がない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, s, c, (
    SELECT '節.読んだ範囲.ファイル' AS 欄, '$."節"."読んだ範囲"."ファイル"' AS 道, 'u' AS 時 UNION ALL SELECT 'テストベース', '$."テストベース"', 'u'
    UNION ALL SELECT '節.今回の状態.' || column1, '$."節"."今回の状態"."' || column1 || '"', 'p' FROM (VALUES ('追加したテストケース'), ('消したテストケース'), ('中身が変わったテストケース'), ('消えた指摘'), ('増えた指摘'), ('残った指摘'))) n
    WHERE ((n.時 = 'u' AND s.シ = '') OR (n.時 = 'p' AND v.prevp IS NOT NULL)) AND ifnull(json_type(c.j, n.道), '') <> 'array'
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(節.今回の状態.仮に決めた点の件数)がない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, c
    WHERE v.prevp IS NOT NULL AND ifnull(json_type(c.j, '$."節"."今回の状態"."仮に決めた点の件数"'), '') <> 'object'
  UNION ALL SELECT 4, prevp, prevp || ' に、報告に要る欄(節.見出しの分け方、節.仮に決めた点)がない', '前の回のテストケースの JSON のパスを確かめてから、もう一度実行する', 1 FROM v, p
    WHERE p.j IS NOT NULL AND (ifnull(json_type(p.j, '$."節"."見出しの分け方"'), '') <> 'array' OR ifnull(json_type(p.j, '$."節"."仮に決めた点"'), '') <> 'array')
  UNION ALL SELECT 4, src, src || ' に、報告に要る欄(節.見出しの分け方)がない', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, c, p
    WHERE json_array_length(p.j, '$."節"."見出しの分け方"') > 0 AND ifnull(json_type(c.j, '$."節"."見出しの分け方"'), '') <> 'array'
  UNION ALL SELECT 8, src, src || ' に、報告に要る欄がない(' || k || ' 行目の値を作れない)', 'テストケースの JSON を作り直してから、もう一度実行する', 1 FROM v, 報告 WHERE 文 IS NULL
  UNION ALL SELECT 5, 道, 道 || ' を JSON として読めない', 'パスを確かめてから、もう一度実行する', 2 FROM シ WHERE 道 IS NOT NULL AND j IS NULL
  UNION ALL SELECT 6, 道, 'シナリオの JSON に、欄「確定した置き場」がない', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する', 2 FROM シ WHERE j IS NOT NULL AND ifnull(json_type(j, '$."確定した置き場"'), '') <> 'array'
  UNION ALL SELECT 7, 'シナリオ', '確定した置き場が、今の資料と合わない(' || 文 || ')', 'シナリオを作り直してから、もう一度実行する', 2 FROM (SELECT 文 FROM 置き場の外れ ORDER BY 順 LIMIT 1)) ORDER BY 順;
CREATE VIEW 報告(k, 文) AS
  SELECT 1, 'テストケースを作りました'
  UNION ALL SELECT 2, '- テストケースの JSON: ' || src || CASE WHEN 同じJ THEN '(変更なし)' ELSE '' END FROM v
  UNION ALL SELECT 3, '- テスト仕様書の HTML: ' || html || CASE WHEN 同じH THEN '(変更なし)' ELSE '' END || '(' || chk || ')' FROM v
  UNION ALL SELECT 4, '- 網羅: 確かめている ' || (SELECT count(*) FROM 網羅 WHERE 丸 = '○') || ' 件、確かめていない ' || (SELECT count(*) FROM 網羅 WHERE 丸 = '×') || ' 件、全 ' || (SELECT count(*) FROM 網羅 WHERE 丸 IN ('○', '×')) || ' 件(' || src || ' の `節.網羅`)' FROM v
  UNION ALL SELECT 5, CASE WHEN prevp IS NULL THEN '- 前の回との差: なし(この工程の 1 回目)。調べた候補: ' || (s.st ->> '$."調べた候補"') || note
      ELSE '- 前の回との差: 消えた指摘 ' || json_array_length(s.st, '$."消えた指摘"') || ' 件(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(s.st, '$."消えた指摘"')), 'なし')
        || ')、増えた指摘 ' || json_array_length(s.st, '$."増えた指摘"') || ' 件(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(s.st, '$."増えた指摘"')), 'なし')
        || ')、残った指摘 ' || json_array_length(s.st, '$."残った指摘"') || ' 件。仮に決めた点 ' || ifnull(s.st ->> '$."仮に決めた点の件数"."前の回"', json_array_length(p.j, '$."節"."仮に決めた点"')) || ' 件 → ' || json_array_length(s.s, '$."仮に決めた点"') || ' 件。調べた候補: ' || (s.st ->> '$."調べた候補"') || note END FROM v, s, p
  UNION ALL SELECT 6, CASE WHEN prevp IS NULL THEN '- テストケースの前の回との差: なし(この工程の 1 回目)'
      ELSE '- テストケースの前の回との差: 追加した ' || (SELECT count(*) FROM 追加) || ' 件(' || ifnull((SELECT group_concat(id, '、' ORDER BY i) FROM 追加), 'なし') || ')、消した ' || (SELECT count(*) FROM 消し) || ' 件(' || ifnull((SELECT group_concat(id, '、' ORDER BY i) FROM 消し), 'なし')
        || ')、中身が変わった ' || (SELECT count(*) FROM 変え) || ' 件(' || ifnull((SELECT group_concat(文, '、' ORDER BY i) FROM 変え), 'なし') || ')。承認し直すテストケース: ' || ifnull((SELECT group_concat(id, '、' ORDER BY id) FROM (SELECT id FROM 追加 UNION SELECT id FROM 変え)), 'なし') || '(' || src || ' の `節.今回の状態`)' END FROM v
  UNION ALL SELECT 7, '- 前の回と分け方が変わった見出し: ' || 文 FROM 移った
  UNION ALL SELECT 8, '- テストベースへの指摘: ' || v.src || ' の `節.テストベースへの指摘`(今回の' || s.工程 || 'で ' || (SELECT count(*) FROM 指摘) || ' 件。欠落 ' || (SELECT count(DISTINCT 番号) FROM 指摘 WHERE 種類 = '欠落') || ' 件、矛盾 ' || (SELECT count(DISTINCT 番号) FROM 指摘 WHERE 種類 = '矛盾') || ' 件、曖昧 ' || (SELECT count(DISTINCT 番号) FROM 指摘 WHERE 種類 = '曖昧') || ' 件)' FROM v, s
  UNION ALL SELECT 9, '- 仮に決めた点: ' || json_array_length(s.s, '$."仮に決めた点"') || ' 件(' || src || ' の `節.仮に決めた点`)' FROM v, s
  UNION ALL SELECT 10, '- 足りない箇所: ' || json_array_length(s.s, '$."足りない箇所"') || ' 件(' || src || ' の `節.足りない箇所`)' FROM v, s
  UNION ALL SELECT 11, '- テストしない範囲: ' || src || ' の `節.テストしない範囲`' FROM v
  UNION ALL SELECT 12, '- 読んだ範囲: ' || 文 || '(' || src || ' の `節.読んだ範囲`)' FROM v, 読んだ
  UNION ALL SELECT 13, '- 読んだが、テストケースにしていない候補: ' || (SELECT count(*) FROM s, json_each(s.s, '$."読んだ範囲"."候補"') e WHERE e.value ->> '$."扱い"' = '読んだが、テストケースにしていない') || ' 件(' || src || ' の `節.読んだ範囲`)' FROM v
  UNION ALL SELECT 14, ifnull('- どの候補にも入らなかった見出し: ' || (SELECT group_concat(CASE WHEN substr(w, 1, 7) = '工程の単位: ' THEN substr(w, 8) ELSE w END || ifnull(全部の語('[(（].*[)）]', 理由) ->> 0, ''), '、' ORDER BY i)
        FROM (SELECT i, 理由, r ->> '$."確かめるべきもの"' AS w FROM 網羅 WHERE substr(理由, 1, length('どの候補の流れにも入らなかった')) = 'どの候補の流れにも入らなかった')) || '(' || src || ' の `節.網羅`)', '- どの候補にも入らなかった見出し: なし') FROM v
  UNION ALL SELECT 15, '- テストケースが 0 件のテストの種類: ' || ifnull((SELECT group_concat(名, '、' ORDER BY n) FROM 結合の種類 k
      WHERE NOT (名 = 'インターフェーステスト' AND EXISTS (SELECT 1 FROM シ, json_each(シ.j, '$."テストの決めごと"') r WHERE r.value ->> '$."決めごと"' = 'テストの種類' AND r.value ->> '$."値"' = 'シナリオテストだけ'))
        AND NOT EXISTS (SELECT 1 FROM c, json_each(c.j, '$."テストケース"') t WHERE t.value ->> '$."テストの種類"' = k.名)), 'なし') FROM s WHERE 工程 = '結合';
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY k) FROM 報告);
