-- 目的: 道具が解決した front matter のトークン(DESIGN.md の下書き、既にある DESIGN.md、ルールの文書)から、既にあるトークンと部品の値が変わっていないか、既にあるトークンと同じ値のトークンを新しい名前で追加していないか、ルールの文書の部品を同じ値で追加したか、ルールの文書のトークンの値が下書きのトークンか「- 採らなかった決まり:」の行に残っているかを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-token-merge.sql --事実 tool-facts.mjs tools:="<ツールのフォルダ>" draft:="<DESIGN.md の下書き>" [existing:="<既にある DESIGN.md>"] [rule:="<ルールの文書>" rule2:=…]
-- 書くもの: 標準出力に JSON の 1 行(violations は違反の kind と path。「既にあるトークンと同じ値の新しい名前」は、既にある名前の existing も持つ)
-- 終了コード: 0 は違反なし。1 は違反あり。2 は呼び出しの誤りか、ファイルを読めない。8 は前提ツールの @google/design.md がないか、壊れている
CREATE TABLE 要る入力(名前 TEXT);
-- 側は、0 が下書き、1 が既にある DESIGN.md、2 からがルールの文書。front matter を持たないルールの文書(HTML など)は、比べるトークンがないものとする。
CREATE TABLE 読んだ(側 INTEGER, j TEXT);
INSERT INTO 読んだ SELECT 名前 = '既存', 中身 FROM ファイル WHERE 名前 IN ('下書き', '既存') AND 中身 <> 'null' UNION ALL SELECT key + 2, value FROM ファイル, json_each(中身) WHERE 名前 = 'ルール';
-- 書き方が違っても同じ値を同じとし、16px と 1rem を違う値とする。typography は、5 つの項目の値の組とする。
CREATE TABLE 値の列(側 INTEGER, 組 INTEGER, 名 TEXT, i INTEGER, キー TEXT, v TEXT, 型 TEXT);
INSERT INTO 値の列 SELECT 側, g.key, json_extract(t.value, '$[0]'), t.key, NULL, t.value -> '$[1]', json_extract(t.value, '$[1].type')
  FROM 読んだ, json_each('["colors","typography","rounded","spacing"]') g, json_each(j, '$.状態.' || g.value) t;
INSERT INTO 値の列 SELECT 側, 4, json_extract(t.value, '$[0]'), t.key, p.key, p.value -> '$[1]', json_extract(p.value, '$[1].type')
  FROM 読んだ, json_each(j, '$.状態.components') t, json_each(t.value, '$[1]') p;
CREATE VIEW 値の形(側, 組, 名, i, キー, v) AS SELECT 側, 組, 名, i, キー, CASE 型 WHEN 'color' THEN 'color:' || lower(v ->> '$.hex') WHEN 'dimension' THEN 'dimension:' || (v ->> '$.value') || (v ->> '$.unit')
    WHEN 'typography' THEN (SELECT 'typography:' || group_concat(k.value || '=' || CASE v ->> ('$.' || k.value || '.type') WHEN 'dimension' THEN 'dimension:' || (v ->> ('$.' || k.value || '.value')) || (v ->> ('$.' || k.value || '.unit')) ELSE 'raw:' || ifnull(v ->> ('$.' || k.value), 'undefined') END, ',' ORDER BY k.key)
      FROM json_each('["fontFamily","fontSize","fontWeight","lineHeight","letterSpacing"]') k)
    ELSE 'raw:' || (v ->> '$') END FROM 値の列;
CREATE TABLE トークン(側 INTEGER, 組 INTEGER, 名 TEXT, i INTEGER, v TEXT);
INSERT INTO トークン SELECT 側, 組, 名, i, v FROM 値の形 WHERE 組 < 4;
-- 部品の値は、キーを追加したか消したことも見つけるため、キーと値の組の全部を 1 つの字にする。
INSERT INTO トークン SELECT 側, 4, json_extract(t.value, '$[0]'), t.key, (SELECT json_group_array(json_array(キー, v) ORDER BY キー) FROM 値の形 f WHERE f.側 = r.側 AND 組 = 4 AND 名 = json_extract(t.value, '$[0]')) FROM 読んだ r, json_each(j, '$.状態.components') t;
CREATE INDEX トークンの名 ON トークン(側, 組, 名);
CREATE INDEX トークンの値 ON トークン(側, 組, v);
CREATE VIEW 道の字(組, 頭) AS VALUES (0, 'colors.'), (1, 'typography.'), (2, 'rounded.'), (3, 'spacing.'), (4, 'components.');
CREATE VIEW 違反(順, a, b, c, kind, path, existing) AS
  SELECT 0, r.側, r.組, r.i, 'ルールの文書のトークンの値がない', 頭 || r.名, NULL FROM トークン r JOIN 道の字 USING (組) WHERE r.側 > 1 AND r.組 < 4 AND NOT EXISTS(SELECT 1 FROM トークン d WHERE d.側 = 0 AND d.組 = r.組 AND d.v = r.v)
      AND NOT EXISTS(SELECT 1 FROM json_each(分ける(全文((SELECT 値 FROM 値 WHERE 名前 = 'draft')), '\n')) l WHERE l.value GLOB '- 採らなかった決まり:*' AND instr(l.value, 頭 || r.名) > 0)
  UNION ALL SELECT 1, 0, 0, e.i, iif(d.v IS NULL, '既にある部品がない', '既にある部品の値が変わった'), 頭 || e.名, NULL FROM トークン e JOIN 道の字 USING (組) LEFT JOIN トークン d ON d.側 = 0 AND d.組 = 4 AND d.名 = e.名 WHERE e.側 = 1 AND e.組 = 4 AND d.v IS NOT e.v
  UNION ALL SELECT 2, r.側, 0, r.i, iif(d.v IS NULL, 'ルールの文書の部品を追加していない', '追加した部品の値がルールの文書と違う'), 頭 || r.名, NULL FROM トークン r JOIN 道の字 USING (組) LEFT JOIN トークン d ON d.側 = 0 AND d.組 = 4 AND d.名 = r.名
    WHERE r.側 > 1 AND r.組 = 4 AND d.v IS NOT r.v AND NOT EXISTS(SELECT 1 FROM トークン e WHERE e.側 = 1 AND e.組 = 4 AND e.名 = r.名)
  UNION ALL SELECT 3, d.組, d.i, 0, '既にあるトークンの値が変わった', 頭 || d.名, NULL FROM トークン d JOIN 道の字 USING (組) JOIN トークン e ON e.側 = 1 AND e.組 = d.組 AND e.名 = d.名 WHERE d.側 = 0 AND d.組 < 4 AND e.v <> d.v
  UNION ALL SELECT 3, d.組, d.i, 0, '既にあるトークンと同じ値の新しい名前', 頭 || d.名, 頭 || (SELECT e.名 FROM トークン e WHERE e.側 = 1 AND e.組 = d.組 AND e.v = d.v ORDER BY e.i DESC LIMIT 1) FROM トークン d JOIN 道の字 USING (組)
    WHERE d.側 = 0 AND d.組 < 4 AND NOT EXISTS(SELECT 1 FROM トークン e WHERE e.側 = 1 AND e.組 = d.組 AND e.名 = d.名) AND EXISTS(SELECT 1 FROM トークン e WHERE e.側 = 1 AND e.組 = d.組 AND e.v = d.v);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '呼び出しの誤り: ' || t, iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', '引数と、引数のファイルが読めるかを確かめてから、もう一度実行する。'), iif(具, 8, 2) FROM (
    SELECT '知らない引数: ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END AS t, 0 AS 具 FROM 値 WHERE NOT regexp('^(tools|draft|existing|rule\d*|スキルのフォルダ)$', 名前)
    UNION ALL SELECT 'tools と draft の 2 つが要る', 0 WHERE NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '下書き')
    UNION ALL SELECT json_extract(j, '$.誤り'), ifnull(json_extract(j, '$.道具'), 0) FROM 読んだ WHERE 側 < 2 AND json_extract(j, '$.誤り') IS NOT NULL);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object('violations', json((SELECT json_group_array(json(iif(existing IS NULL, json_object('kind', kind, 'path', path), json_object('kind', kind, 'path', path, 'existing', existing))) ORDER BY 順, a, b, c) FROM 違反))) || '')
  UNION ALL SELECT '終了', EXISTS(SELECT 1 FROM 違反);
