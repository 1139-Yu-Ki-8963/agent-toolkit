-- 点検の結果の画面。表 入力(j) は点検の結果の JSON、表 原文(i, quote) は元の設計書から切り出した文(決まり/原文.sql)。ビュー 出力(json) の 1 行がひな形の値
CREATE TABLE J AS SELECT j FROM 入力;
CREATE TABLE G(分類 TEXT, o INTEGER, w INTEGER, k TEXT);
INSERT INTO G VALUES ('不足', 0, 1, 'k1'), ('曖昧', 1, 2, 'k2'), ('矛盾', 2, 0, 'k3'), ('推測依存', 3, 3, 'k4');
CREATE TABLE 観点 AS SELECT CAST(key AS INTEGER) AS o, value ->> 0 AS c, value ->> 1 AS v FROM json_each('[["不足","完全性"],["不足","条件の網羅性"],["不足","データ定義"],["不足","エラー仕様"],["不足","状態遷移"],["不足","処理順序"],["不足","追跡可能性"],["曖昧","一意性"],["曖昧","具体性"],["曖昧","条件と結果の対応"],["曖昧","境界値"],["曖昧","参照先"],["曖昧","用語統一"],["矛盾","整合性"],["推測依存","前提・制約"],["推測依存","知識依存性"],["推測依存","実装決定性"],["推測依存","テスト決定性"]]');
CREATE TABLE 対象 AS SELECT CAST(t.key AS INTEGER) AS o, t.value AS p FROM J, json_each(J.j, '$.targets') t;
CREATE TABLE 上流 AS SELECT CAST(t.key AS INTEGER) AS o, t.value AS p FROM J, json_each(J.j, '$.upstreams') t;
CREATE TABLE 項目 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS v, e.value ->> '$.name' AS name, e.value ->> '$.mark' AS mark FROM J, json_each(J.j, '$.items') e;
CREATE TABLE 指 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS v, e.value ->> '$.category' AS cat, coalesce(e.value ->> '$.viewpoint', 'undefined') AS vp,
  coalesce(e.value ->> '$.file', 'undefined') AS file, e.value ->> '$.line' AS line, CASE WHEN e.value ->> '$.line' IS NULL THEN 'なし(書かれていない)' ELSE (SELECT quote FROM 原文 WHERE 原文.i = CAST(e.key AS INTEGER)) END AS quote,
  CASE WHEN e.value ->> '$.line' IS NULL THEN coalesce(e.value ->> '$.file', 'undefined') || CASE WHEN e.value ->> '$.heading' = '設計書の全体' THEN ' の設計書の全体' ELSE ' の「' || coalesce(e.value ->> '$.heading', 'undefined') || '」' END
    ELSE coalesce(e.value ->> '$.file', 'undefined') || ' の「' || coalesce(e.value ->> '$.heading', 'undefined') || '」の ' || (e.value ->> '$.line') || ' 行目'
      || coalesce('(同じ文: ' || nullif((SELECT group_concat(coalesce(e.value ->> '$.file', 'undefined') || ' の ' || n.value || ' 行目', '、' ORDER BY n.key) FROM json_each(e.value, '$.otherLines') n), '') || ')', '') END AS place
  FROM J, json_each(J.j, '$.findings') e;

-- 中止は、キー、項目の有無、指摘ごとの分類と原文の順の、最初の 1 件
CREATE VIEW 中止(o, 理由) AS
  SELECT CAST(k.key AS INTEGER), (SELECT 本文 FROM ファイル WHERE 名 = '入力の道') || ' が、キー「' || k.value || '」を持たない' FROM J, json_each('["stage","targets","upstreams","items","findings","checked"]') k WHERE json_type(J.j, '$.' || k.value) IS NULL
  UNION ALL SELECT 100 + i, '項目「' || coalesce(name, 'undefined') || '」の有無「' || coalesce(mark, 'undefined') || '」が、○、△、×、判定できない のどれでもない' FROM 項目 WHERE mark IS NULL OR mark NOT IN ('○', '△', '×', '判定できない')
  UNION ALL SELECT 1000000 + i * 2, '指摘 ' || (i + 1) || ' の分類「' || coalesce(cat, 'undefined') || '」が、不足、曖昧、矛盾、推測依存 のどれでもない' FROM 指 WHERE cat IS NULL OR cat NOT IN (SELECT 分類 FROM G)
  UNION ALL SELECT 1000001 + i * 2, CASE WHEN 全文(file) IS NULL THEN file || ' を読めない(' || 読めない理由(file) || ')' ELSE '指摘 ' || (i + 1) || ' の原文を、' || file || ' の ' || line || ' 行目から切り出せない' END FROM 指 WHERE line IS NOT NULL AND coalesce(quote, '') = '';

-- 画面に出す文では、対象の設計書と上流の設計書と要件のフルパスを、ファイル名に置き換える。ファイル名が同じ 2 つ以上のファイルは、フルパスのままにする
CREATE TABLE パス AS SELECT o, p FROM 対象 UNION ALL SELECT 100000 + o, p FROM 上流;
CREATE TABLE 名の一覧 AS SELECT 名前(p) AS n, max(o) AS o FROM パス GROUP BY 実体(p);
CREATE TABLE 形 AS SELECT min(o) AS o, f FROM (
  SELECT p.o * 10 + x.k AS o, x.f FROM パス p, (SELECT 0 AS k, p AS f, o FROM パス UNION ALL SELECT 1, 絶対の道(p), o FROM パス UNION ALL SELECT 2, 実体(p), o FROM パス
    UNION ALL SELECT 3, 置換(絶対の道(p), '^/private(?=/)', '', ''), o FROM パス UNION ALL SELECT 4, 置換(実体(p), '^/private(?=/)', '', ''), o FROM パス) x WHERE x.o = p.o) GROUP BY f;
CREATE TABLE 短く AS SELECT json_group_array(json_array(f, 名前(f)) ORDER BY 字数(f) DESC, o) AS m FROM 形 WHERE (SELECT count(*) FROM 名の一覧 WHERE n = 名前(f)) = 1;
CREATE VIEW 文(s) AS
  SELECT coalesce(nullif(v ->> '$.missing', ''), 'なし') FROM 項目 UNION SELECT coalesce(nullif(v ->> '$.places', ''), 'なし') FROM 項目
  UNION SELECT place FROM 指 UNION SELECT coalesce(v ->> '$.problem', '') FROM 指 UNION SELECT p FROM 対象;
CREATE TABLE 出す AS SELECT s, 置換(esc(順に置換(s, (SELECT m FROM 短く))), '([0-9０-９]+(?:[-〜～][0-9０-９]+)?\s*行目)', 'g', '<span class="nw">$1</span>') AS d FROM 文;
CREATE UNIQUE INDEX 出す_s ON 出す(s);

CREATE TABLE 件 AS SELECT g.分類, g.o, (SELECT count(*) FROM 指 WHERE cat = g.分類) AS n FROM G g;
CREATE TABLE 上位 AS SELECT row_number() OVER (ORDER BY g.w, 指.i) AS r, 指.* FROM 指 JOIN G g ON g.分類 = 指.cat ORDER BY g.w, 指.i LIMIT 5;
CREATE VIEW 数 AS SELECT (SELECT count(*) FROM 指) AS 全, (SELECT count(*) FROM 上流) AS 上, (SELECT count(*) FROM 対象) AS 対;
CREATE VIEW 札 AS SELECT i, '<span class="cat ' || coalesce((SELECT k FROM G WHERE 分類 = cat), '') || '">' || esc(cat || '(' || vp || ')') || '</span>' AS s FROM 指;

CREATE VIEW まとめ AS SELECT
  '<p class="verdict" data-ok="' || CASE WHEN 全 THEN 'no' ELSE 'yes' END || '">このまま AI に渡せるか: <strong id="verdict">' || CASE WHEN 全 THEN '渡せない(指摘が ' || 全 || ' 件ある)' ELSE '渡せる' END || '</strong>'
    || CASE WHEN 上 THEN '' ELSE '(上流の設計書と要件がないので、設計書の間の矛盾と追跡可能性は判定できない)' END || '</p>'
  || '<h3>点検した設計書(' || 対 || ' 本)</h3><div class="wrap"><table class="t-files"><thead><tr><th>ファイル名</th><th>指摘の件数</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr><td>' || (SELECT d FROM 出す WHERE s = t.p) || '</td><td class="n">' || (SELECT count(*) FROM 指 WHERE v ->> '$.file' = t.p) || '</td></tr>', '' ORDER BY t.o) FROM 対象 t), '') || '</tbody></table></div>'
  || '<h3>渡す前に決めること(重い順の上から 5 件)</h3><div class="wrap"><table class="t-top click"><thead><tr><th>順位</th><th>場所</th><th>分類</th><th>AI が読むときの問題</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr class="top" tabindex="0" data-i="' || t.i || '"><td class="r">' || t.r || '</td><td class="sub">' || (SELECT d FROM 出す WHERE s = t.place) || '</td><td>' || (SELECT s FROM 札 WHERE 札.i = t.i) || '</td><td>' || (SELECT d FROM 出す WHERE s = coalesce(t.v ->> '$.problem', '')) || '</td></tr>', '' ORDER BY t.r) FROM 上位 t), '<tr><td colspan="4">なし</td></tr>')
  || '</tbody></table></div>' || CASE WHEN 全 > 5 THEN '<p class="sub">ほかに ' || (全 - 5) || ' 件あります。すべての指摘は「3. 指摘の一覧」にあります。</p>' ELSE '' END
  || '<h3>分類ごとの件数</h3><div class="wrap"><table class="t-sum"><thead><tr><th>分類</th><th>件数</th></tr></thead><tbody>'
  || (SELECT group_concat('<tr><td>' || 分類 || '</td><td class="n" data-c="' || 分類 || '">' || n || '</td></tr>', '' ORDER BY o) FROM 件) || '<tr class="total"><td>合計</td><td class="n" data-c="合計">' || 全 || '</td></tr></tbody></table></div>' AS s FROM 数;

CREATE VIEW 項目の画面 AS SELECT '<div class="wrap"><table class="t-items"><thead><tr><th>項目</th><th>有無</th><th>足りない要素</th><th>書かれている箇所</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr><td>' || esc(name) || '</td><td><span class="mark ' || CASE mark WHEN '○' THEN 'ok' WHEN '△' THEN 'part' WHEN '×' THEN 'no' ELSE 'na' END || '">' || esc(mark) || '</span></td><td>'
    || (SELECT d FROM 出す WHERE s = coalesce(nullif(v ->> '$.missing', ''), 'なし')) || '</td><td class="sub">' || (SELECT d FROM 出す WHERE s = coalesce(nullif(v ->> '$.places', ''), 'なし')) || '</td></tr>', '' ORDER BY i) FROM 項目), '') || '</tbody></table></div>' AS s;

CREATE VIEW 指摘の画面 AS SELECT '<div class="wrap"><table class="t-finds click"><thead><tr><th>場所</th><th>原文</th><th>分類</th><th>AI が読むときの問題</th></tr></thead><tbody>'
  || coalesce((SELECT group_concat('<tr class="f" tabindex="0" data-i="' || i || '" data-vp="' || esc(v ->> '$.viewpoint') || '"><td class="sub">' || (SELECT d FROM 出す WHERE s = place) || '</td><td class="q" data-i="' || i || '">'
    || CASE WHEN 置換(coalesce(quote, ''), '`', 'g', '') GLOB '|*' THEN (SELECT group_concat(esc(刈る(c.value)), '<span class="sep">｜</span>' ORDER BY c.key) FROM json_each(分割(置換(置換(quote, '`', 'g', ''), '^\||\|$', 'g', ''), '(?<!\\)\|')) c) ELSE esc(置換(quote, '`', 'g', '')) END
    || '</td><td class="c">' || (SELECT s FROM 札 WHERE 札.i = 指.i) || '</td><td class="p" data-i="' || i || '">' || (SELECT d FROM 出す WHERE s = coalesce(v ->> '$.problem', '')) || '</td></tr>', '' ORDER BY i) FROM 指),
    '<tr><td colspan="4">AI が推測せずに実装とテストまで進められない箇所は、見つかりませんでした。</td></tr>') || '</tbody></table></div>' AS s;

CREATE VIEW 条件の画面 AS SELECT '<div class="wrap"><table class="t-cond"><thead><tr><th>項目</th><th>値</th></tr></thead><tbody>'
  || '<tr><td>工程</td><td>' || esc((SELECT j ->> '$.stage' FROM J)) || '</td></tr>'
  || '<tr><td>対象の設計書</td><td>' || esc(coalesce((SELECT group_concat(p, '、' ORDER BY o) FROM 対象), 'なし')) || '</td></tr>'
  || '<tr><td>上流の設計書と要件</td><td>' || esc(coalesce((SELECT group_concat(p, '、' ORDER BY o) FROM 上流), 'なし')) || '</td></tr>'
  || CASE WHEN (SELECT 上 FROM 数) THEN '' ELSE '<tr><td>判定できないこと</td><td>上流の設計書と要件がないので、設計書の間の矛盾と追跡可能性は判定できない</td></tr>' END
  || '<tr><td>点検した日時</td><td>' || (SELECT 本文 FROM ファイル WHERE 名 = '時刻') || '</td></tr></tbody></table></div>' AS s;

CREATE VIEW 観点の札 AS SELECT o, c, v, CASE WHEN v = '追跡可能性' AND (SELECT 上 FROM 数) = 0 THEN '判定できない' ELSE (SELECT count(*) FROM 指 WHERE 指.v ->> '$.viewpoint' = 観点.v) || ' 件' END AS 件の字,
  (SELECT count(*) FROM 指 WHERE 指.v ->> '$.viewpoint' = 観点.v) AS n FROM 観点;
CREATE VIEW 観点のボタン AS SELECT group_concat('<button type="button" class="vp" data-vp="' || esc(v) || '" data-label="' || esc(c || '(' || v || ')') || '" data-count="' || 件の字 || '"><span>' || esc(c || '(' || v || ')') || '</span><span class="cnt' || CASE WHEN n > 0 THEN ' hit' ELSE '' END || '">' || 件の字 || '</span></button>', '' ORDER BY o) AS s FROM 観点の札;

CREATE VIEW 画面(o, id, 題, 本文) AS
  SELECT 0, 'sum', '1. まとめ', s FROM まとめ UNION ALL SELECT 1, 'items', '2. 工程の項目の有無', s FROM 項目の画面
  UNION ALL SELECT 2, 'finds', '3. 指摘の一覧', s FROM 指摘の画面 UNION ALL SELECT 3, 'cond', '4. 点検の条件', s FROM 条件の画面;

CREATE VIEW 出力 AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 中止) THEN json_object('中止', json_object('理由', (SELECT 理由 FROM 中止 ORDER BY o LIMIT 1))) ELSE json_object(
  '件数', (SELECT 全 FROM 数),
  'nav', (SELECT group_concat('<button type="button" class="scr" data-v="' || id || '"' || CASE WHEN o THEN '' ELSE ' aria-current="true"' END || '>' || 題 || '</button>'
      || CASE WHEN id = 'finds' THEN '<button type="button" class="vpt" aria-expanded="false" aria-controls="vps">観点で絞る(18)</button><div class="vps" id="vps">' || (SELECT s FROM 観点のボタン) || '</div>' ELSE '' END, '' ORDER BY o) FROM 画面),
  'main', (SELECT group_concat('<section id="' || id || '"' || CASE WHEN o THEN ' hidden' ELSE '' END || '><h2>' || 題 || '</h2>' || 本文 || CASE WHEN id = 'finds' THEN '<p class="empty" id="empty" hidden></p>' ELSE '' END || '</section>', '' ORDER BY o) FROM 画面),
  'd', json_object('stage', json((SELECT j -> '$.stage' FROM J)), 'targets', json((SELECT j -> '$.targets' FROM J)), 'upstreams', json((SELECT j -> '$.upstreams' FROM J)), 'checked', json((SELECT j -> '$.checked' FROM J)),
    'items', json((SELECT json_group_array(json(CASE WHEN json_type(v, '$.name') IS NULL THEN json_object('places', coalesce(nullif(v ->> '$.places', ''), 'なし')) ELSE json_object('name', json(v -> '$.name'), 'places', coalesce(nullif(v ->> '$.places', ''), 'なし')) END) ORDER BY i) FROM 項目)),
    'total', (SELECT 全 FROM 数),
    'counts', json((SELECT json_group_object(分類, n ORDER BY o) FROM 件)),
    'findings', json((SELECT json_group_array(json(json_remove(json_object(
        'file', json(coalesce(v -> '$.file', 'null')), 'line', json(coalesce(v -> '$.line', 'null')),
        'endLine', json(CASE WHEN coalesce(v -> '$.endLine', 'null') IN ('null', '0', 'false', '""') THEN 'null' ELSE v -> '$.endLine' END),
        'sentence', json(CASE WHEN coalesce(v -> '$.sentence', 'null') IN ('null', '0', 'false', '""') THEN '1' ELSE v -> '$.sentence' END),
        'quote', quote, 'problem', json(coalesce(v -> '$.problem', 'null')), 'guess', json(coalesce(v -> '$.guess', 'null')), 'fix', json(coalesce(v -> '$.fix', 'null')),
        'place', place, 'category', cat, 'label', cat || '(' || vp || ')'),
      CASE WHEN json_type(v, '$.file') IS NULL THEN '$.file' ELSE '$.__' END, CASE WHEN json_type(v, '$.problem') IS NULL THEN '$.problem' ELSE '$.__' END,
      CASE WHEN json_type(v, '$.guess') IS NULL THEN '$.guess' ELSE '$.__' END, CASE WHEN json_type(v, '$.fix') IS NULL THEN '$.fix' ELSE '$.__' END)) ORDER BY i) FROM 指)))
) END AS json;
