-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 報告.sql
-- AI が決めた報告の中身の JSON を、assets/report-template.html の差し込み位置に埋めて、指摘レポートの HTML を書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/報告.sql 報告=<報告の中身の JSON> 出力:=<レポートの HTML>
-- 終了コード: 0 は書いた。1 は中身が足りないか形が違う。2 は引数の誤りか、JSON を読めない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '報告のパス') AS 入力, (SELECT 値 FROM 値 WHERE 名前 = '出力') AS 出力;
CREATE VIEW d AS SELECT CASE WHEN json_type(中身) = 'object' THEN 中身 ELSE '{}' END AS j FROM ファイル WHERE 名前 = '報告';
CREATE VIEW 件 AS SELECT key AS i, CASE WHEN type = 'object' THEN value ELSE '{}' END AS v FROM d, json_each(CASE WHEN json_type(j, '$.counts') = 'array' THEN j -> '$.counts' ELSE '[]' END);
CREATE VIEW 文書 AS SELECT key AS i, CASE WHEN type = 'object' THEN value ELSE '{}' END AS v FROM d, json_each(CASE WHEN json_type(j, '$.files') = 'array' THEN j -> '$.files' ELSE '[]' END);
CREATE VIEW 指摘 AS SELECT f.i, s.key AS k, CASE WHEN s.type = 'object' THEN s.value ELSE '{}' END AS v, 'files[' || f.i || '].findings[' || s.key || ']' AS at FROM 文書 f, json_each(CASE WHEN json_type(f.v, '$.findings') = 'array' THEN f.v -> '$.findings' ELSE '[]' END) s;
CREATE VIEW 理由 AS SELECT x.i, x.k, r.key AS n, CASE WHEN r.type = 'object' THEN r.value ELSE '{}' END AS v, x.at FROM 指摘 x, json_each(CASE WHEN json_type(x.v, '$.reasons') = 'array' THEN x.v -> '$.reasons' ELSE '[]' END) r;
CREATE VIEW 群 AS SELECT key AS i, CASE WHEN type = 'object' THEN value ELSE '{}' END AS v FROM d, json_each(CASE WHEN json_type(j, '$.groups') = 'array' THEN j -> '$.groups' ELSE '[]' END);
CREATE VIEW 規則 AS SELECT g.i, r.key AS k, CASE WHEN r.type = 'object' THEN r.value ELSE '{}' END AS v FROM 群 g, json_each(CASE WHEN json_type(g.v, '$.rules') = 'array' THEN g.v -> '$.rules' ELSE '[]' END) r;
CREATE VIEW 上の欄(o, 文) AS
  SELECT 1, 'title(文字列)がない' FROM d WHERE NOT ifnull(json_type(j, '$.title') = 'text' AND j ->> '$.title' <> '', 0)
  UNION ALL SELECT 2, 'meta(文字列)がない' FROM d WHERE NOT ifnull(json_type(j, '$.meta') = 'text' AND j ->> '$.meta' <> '', 0)
  UNION ALL SELECT 3, 'counts(配列)がない' FROM d WHERE json_type(j, '$.counts') IS NOT 'array'
  UNION ALL SELECT 4, 'files(配列)がない' FROM d WHERE json_type(j, '$.files') IS NOT 'array'
  UNION ALL SELECT 5, 'groups(配列)がない' FROM d WHERE json_type(j, '$.groups') IS NOT 'array';
CREATE VIEW 中の欄(a, b, c, e, 文) AS
  SELECT 1, i, 0, 0, 'counts[' || i || '] は label(文字列)と count(整数)を持つ' FROM 件 WHERE NOT ifnull(json_type(v, '$.label') = 'text' AND v ->> '$.label' <> '' AND json_type(v, '$.count') = 'integer', 0)
  UNION ALL SELECT 2, i, 0, 0, 'files[' || i || '] は name(文字列)と findings(配列)を持つ' FROM 文書 WHERE NOT ifnull(json_type(v, '$.name') = 'text' AND v ->> '$.name' <> '' AND json_type(v, '$.findings') = 'array', 0)
  UNION ALL SELECT 2, i, k + 1, 0, at || ' は line(整数)、before(文字列)、mark(文字列)、after(文字列)を持つ' FROM 指摘 WHERE NOT ifnull(json_type(v, '$.line') = 'integer' AND json_type(v, '$.before') = 'text' AND json_type(v, '$.mark') = 'text' AND v ->> '$.mark' <> '' AND json_type(v, '$.after') = 'text', 0)
  UNION ALL SELECT 2, i, k + 1, 1, at || ' は reasons(1 件以上の配列)を持つ' FROM 指摘 WHERE NOT ifnull(json_type(v, '$.reasons') = 'array' AND json_array_length(v, '$.reasons') > 0, 0)
  UNION ALL SELECT 2, i, k + 1, n + 2, at || '.reasons[' || n || '] は label と text(文字列)を持つ' FROM 理由 WHERE NOT ifnull(json_type(v, '$.label') = 'text' AND v ->> '$.label' <> '' AND json_type(v, '$.text') = 'text' AND v ->> '$.text' <> '', 0)
  UNION ALL SELECT 3, i, 0, 0, 'groups[' || i || '] は title(文字列)と rules(配列)を持つ' FROM 群 WHERE NOT ifnull(json_type(v, '$.title') = 'text' AND v ->> '$.title' <> '' AND json_type(v, '$.rules') = 'array', 0)
  UNION ALL SELECT 3, i, k + 1, 0, 'groups[' || i || '].rules[' || k || '] は no、id、what、cfg(文字列)、state(hit か ok か off)、count(整数)を持つ' FROM 規則
    WHERE NOT ifnull(json_type(v, '$.no') = 'text' AND v ->> '$.no' <> '' AND json_type(v, '$.id') = 'text' AND v ->> '$.id' <> '' AND json_type(v, '$.what') = 'text' AND v ->> '$.what' <> '' AND json_type(v, '$.cfg') = 'text' AND v ->> '$.cfg' <> '' AND v ->> '$.state' IN ('hit', 'ok', 'off') AND json_type(v, '$.count') = 'integer', 0);
CREATE VIEW 外れ(文) AS
  SELECT group_concat(文, char(10) || '- ' ORDER BY o) FROM 上の欄 HAVING count(*) > 0
  UNION ALL SELECT group_concat(文, char(10) || '- ' ORDER BY a, b, c, e) FROM 中の欄 WHERE NOT EXISTS(SELECT 1 FROM 上の欄) HAVING count(*) > 0;
CREATE VIEW 指摘の文 AS SELECT i, k, '<div class="spot"><div class="loc">' || (v ->> '$.line') || ' 行</div><div>' || char(10) || '<div class="text">' || replace(replace(replace(v ->> '$.before', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '<mark>' || replace(replace(replace(v ->> '$.mark', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</mark>' || replace(replace(replace(v ->> '$.after', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</div>' || char(10) || '<div class="why">'
    || ifnull((SELECT group_concat('<div><span class="tag">指摘</span><b>' || replace(replace(replace(r.v ->> '$.label', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b><br>' || replace(replace(replace(r.v ->> '$.text', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</div>', '' ORDER BY r.n) FROM 理由 r WHERE r.i = x.i AND r.k = x.k), '') || '</div>' || char(10) || '</div></div>' AS s FROM 指摘 x;
CREATE VIEW 規則の文 AS SELECT i, k, '<div class="rules row' || CASE WHEN v ->> '$.state' = 'off' THEN ' off' ELSE '' END || '"><div class="dot ' || (v ->> '$.state') || '"></div><div class="no">' || replace(replace(replace(v ->> '$.no', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</div><div class="id">' || replace(replace(replace(v ->> '$.id', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</div><div class="what">' || replace(replace(replace(v ->> '$.what', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</div><div class="cfg">' || replace(replace(replace(v ->> '$.cfg', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</div>'
    || CASE v ->> '$.state' WHEN 'hit' THEN '<div class="n hit">' || (v ->> '$.count') || '</div>' WHEN 'ok' THEN '<div class="n">なし</div>' ELSE '<div class="n">—</div>' END || '</div>' AS s FROM 規則;
CREATE VIEW 数 AS SELECT (SELECT count(*) FROM 規則) AS 全, (SELECT count(*) FROM 規則 WHERE v ->> '$.state' = 'hit') AS hit, (SELECT count(*) FROM 規則 WHERE v ->> '$.state' = 'ok') AS ok, (SELECT count(*) FROM 規則 WHERE v ->> '$.state' = 'off') AS off, (SELECT count(*) FROM 指摘) AS 指摘;
CREATE VIEW 差し込む(名, s) AS
  SELECT 'TITLE', replace(replace(replace(j ->> '$.title', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') FROM d
  UNION ALL SELECT 'META', replace(replace(replace(j ->> '$.meta', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') FROM d
  UNION ALL SELECT 'FINDINGS_COUNT', 指摘 || '' FROM 数
  UNION ALL SELECT 'RULES_SUMMARY', 全 || ' のうち ' || hit || ' に指摘' FROM 数
  UNION ALL SELECT 'FINDINGS_COUNTS', ifnull((SELECT group_concat('<span>' || replace(replace(replace(v ->> '$.label', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || ' <b>' || (v ->> '$.count') || '</b></span>', '' ORDER BY i) FROM 件), '')
  UNION ALL SELECT 'FINDINGS', ifnull((SELECT group_concat('<h2>' || replace(replace(replace(f.v ->> '$.name', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</h2>' || char(10) || ifnull((SELECT group_concat(s, char(10) ORDER BY k) FROM 指摘の文 s WHERE s.i = f.i), ''), char(10) ORDER BY f.i) FROM 文書 f), '')
  UNION ALL SELECT 'RULES_HIT', hit || '' FROM 数
  UNION ALL SELECT 'RULES_OK', ok || '' FROM 数
  UNION ALL SELECT 'RULES_OFF', off || '' FROM 数
  UNION ALL SELECT 'RULES', ifnull((SELECT group_concat('<h2>' || replace(replace(replace(g.v ->> '$.title', '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '　' || (SELECT count(*) FROM 規則 r WHERE r.i = g.i) || '</h2>' || char(10) || ifnull((SELECT group_concat(s, char(10) ORDER BY k) FROM 規則の文 s WHERE s.i = g.i), ''), char(10) ORDER BY g.i) FROM 群 g), '');
-- 差し込んだ値の中の {{ を、あとから置き換えないように、雛形を差し込み位置で分けて 1 回でつなぐ(奇数の番目が名前)
CREATE VIEW 部分 AS SELECT CAST(p.key AS INTEGER) AS o, p.value AS s FROM 値 v, json_each(分ける(全文(つなぐ(v.値, 'assets/report-template.html')), '\{\{([A-Z_]+)\}\}')) p WHERE v.名前 = 'スキルのフォルダ';
CREATE VIEW 中身 AS SELECT group_concat(CASE WHEN o % 2 = 1 THEN ifnull((SELECT x.s FROM 差し込む x WHERE x.名 = p.s), '{{' || p.s || '}}') ELSE p.s END, '' ORDER BY o) AS html FROM 部分 p;
-- できた HTML に差し込み位置の形が残るときは書かない(値の中の {{名前}} を含む)
CREATE VIEW 足りない AS SELECT value AS 位置, min(CAST(key AS INTEGER)) AS o FROM 中身, json_each(全部の語('\{\{[A-Z_]+\}\}', html)) WHERE EXISTS(SELECT 1 FROM d) GROUP BY value;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS n, '引数' AS 場所, '引数が足りない。' AS 理由, 'node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/報告.sql 報告="<報告の中身の JSON のパス>" 出力:="<レポートの HTML の出力のパス>" の形で実行してください。' AS 直し方, 2 AS 終了 FROM 引数 WHERE ifnull(入力, '') = '' OR ifnull(出力, '') = ''
    UNION ALL SELECT 2, '報告', 入力 || ' を JSON として読めない(' || e.値 || ')。', 'JSON の形を直して実行してください。', 2 FROM 値 e, 引数 WHERE e.名前 = '報告の誤り'
    UNION ALL SELECT 3, '報告', 入力 || ' の中身が足りないか形が違う。', '次を直して実行してください。' || char(10) || '- ' || 文, 1 FROM 外れ, 引数
    UNION ALL SELECT 4, '雛形', '雛形の差し込み位置 ' || group_concat(位置, '、' ORDER BY o) || ' に値がない。', 'scripts/決まり/まとめ.sql/報告.sql のビュー「差し込む」に追加してください。', 1 FROM 足りない HAVING count(*) > 0
  ) ORDER BY n;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 出力, '中身', (SELECT html FROM 中身))) FROM 引数 WHERE EXISTS(SELECT 1 FROM d)
  UNION ALL SELECT '表示', json_array(出力 || ' を書いた(指摘 ' || 指摘 || ' か所、規則 ' || 全 || ' 件)') FROM 引数, 数;
-- ■ 検査の一覧.sql
-- 目的: 検査対象から、検査する md の一覧と、レポートのパスを決める(step 2-2、2-3)。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/検査の一覧.sql" 対象:=<md ファイルかフォルダのパス> [出力先:=<フォルダのパス>]
-- 出力先を渡さないときは、検査対象だけを確かめ、md の一覧だけを出す(step 2-2。出力先を聞く前に使う)
-- フォルダの下は、全階層の *.md を名前の順に挙げる。node_modules の下は除く。フォルダは作らない
-- 終了コード: 0 は決めた。2 は引数の誤り。3 は検査対象がないか、md が 1 つもない。4 は出力先がフォルダでない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('対象');
CREATE TABLE 入 AS SELECT 解く((SELECT 値 FROM 値 WHERE 名前 = '対象' AND 値 <> '')) AS 対象, 解く((SELECT 値 FROM 値 WHERE 名前 = '出力先' AND 値 <> '')) AS 出力先, strftime('%Y%m%d-%H%M%S', 'now', 'localtime') AS 時;
CREATE TABLE md AS
  SELECT 対象 AS 道 FROM 入 WHERE ファイルか(対象) AND 対象 GLOB '*.md'
  UNION ALL SELECT 道(対象, e.value) FROM 入, json_each(CASE WHEN フォルダか(対象) THEN 一覧(対象, 1) ELSE '[]' END) e
    WHERE e.value GLOB '*.md' AND '/' || replace(e.value, '\', '/') NOT GLOB '*/node_modules/*' AND ファイルか(道(対象, e.value));
CREATE VIEW 名(名) AS SELECT CASE WHEN ファイルか(対象) THEN substr(名前(対象), 1, length(名前(対象)) - 3) ELSE 名前(対象) END FROM 入;
CREATE VIEW 先(道) AS SELECT CASE WHEN 在るか(p || substr(時, 1, 13) || '.html') THEN p || 時 ELSE p || substr(時, 1, 13) END || '.html' FROM (SELECT 時, 道(出力先, 名 || '-textlint-') AS p FROM 入, 名);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '対象か出力先のパスがない', '対象:=<パス> 出力先:=<パス> の形で、もう一度実行する', 2 FROM 入 WHERE 対象 IS NULL OR (出力先 IS NULL AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '出力先'))
  UNION ALL SELECT 対象, '検査対象 ' || 対象 || ' がない', '検査する md ファイルまたはフォルダのパスを確かめる', 3 FROM 入 WHERE NOT 在るか(対象)
  UNION ALL SELECT 対象, '検査対象 ' || 対象 || ' に md が 1 つもない', '検査する md ファイルまたはフォルダのパスを確かめる', 3 FROM 入 WHERE 在るか(対象) AND NOT EXISTS (SELECT 1 FROM md)
  UNION ALL SELECT 出力先, '出力先 ' || 出力先 || ' がフォルダでない', 'レポートを書くフォルダのパスを確かめる', 4 FROM 入 WHERE 在るか(出力先) AND NOT フォルダか(出力先);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE WHEN 出力先 IS NULL THEN json_object('md の一覧', json(一覧)) ELSE json_object('md の一覧', json(一覧), 'レポートのパス', (SELECT 道 FROM 先)) END) FROM 入, (SELECT json_group_array(道 ORDER BY 道) AS 一覧 FROM md);
