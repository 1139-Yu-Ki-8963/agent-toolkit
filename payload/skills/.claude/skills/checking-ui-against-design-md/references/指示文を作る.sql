-- step 6-2: 照合の束ごとにレビュアー 2 人分の指示文を、references/照合の委任.md の空欄を埋めて作る。使い方は SKILL.md の step 6-2
-- 途中の値は、同じ計算をくり返さないように表にする(入力を入れたあとに、この決まりが流れる)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 値v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '手引') AS 手引;
CREATE TABLE 手 AS SELECT 全文(手引) AS t, 手引 FROM 値v;
CREATE TABLE 行 AS SELECT j.key AS n, j.value AS l FROM 手, json_each(分ける(t, '\r?\n')) j WHERE t IS NOT NULL;
CREATE TABLE 章名 AS SELECT '委任の指示文' AS 章 UNION ALL SELECT 'サブエージェントが返す書式';
CREATE TABLE 章位置 AS SELECT 章, (SELECT min(n) FROM 行 WHERE 刈る(l) = '## ' || 章) AS 始 FROM 章名;
CREATE TABLE 章文 AS SELECT 章, 始, (SELECT rtrim(group_concat(l, char(10) ORDER BY n), ' ' || char(9, 10, 13)) FROM 行 WHERE n >= 始 AND n < ifnull((SELECT min(n) FROM 行 WHERE n > 始 AND regexp('^##\s', l)), 1000000)) AS 文 FROM 章位置;
CREATE TABLE 章行 AS SELECT j.key AS n, j.value AS l FROM 章文 c, json_each(分ける(c.文, '\n')) j WHERE c.章 = '委任の指示文' AND c.始 IS NOT NULL;
CREATE TABLE 開き AS SELECT min(n) AS n FROM 章行 WHERE regexp('^```', 刈る(l));
CREATE TABLE 閉じ AS SELECT min(c.n) AS n FROM 章行 c, 開き o WHERE c.n > o.n AND 刈る(c.l) = '```';
CREATE TABLE 型 AS SELECT CASE WHEN o.n IS NOT NULL AND z.n IS NOT NULL THEN ifnull((SELECT group_concat(l, char(10) ORDER BY n) FROM 章行 WHERE n > o.n AND n < z.n), '') END AS 文 FROM 開き o, 閉じ z;
CREATE TABLE 空欄 AS SELECT j.key AS i, j.value AS 名 FROM 章文 c, json_each(全部の語('`(<[^`]+>)`', ifnull(json_extract(全部の語('空欄は、([^。]*)', c.文), '$[0]'), ''))) j WHERE c.章 = '委任の指示文' AND c.始 IS NOT NULL;
CREATE TABLE 足りない AS SELECT 順, 物 FROM (
  SELECT 1 AS 順, '章「' || 章 || '」' AS 物 FROM 章位置 WHERE 章 = '委任の指示文' AND 始 IS NULL
  UNION ALL SELECT 2, '章「' || 章 || '」' FROM 章位置 WHERE 章 <> '委任の指示文' AND 始 IS NULL
  UNION ALL SELECT 3, '章「委任の指示文」のコードブロック' FROM 型 WHERE 文 IS NULL AND (SELECT 始 FROM 章位置 WHERE 章 = '委任の指示文') IS NOT NULL
  UNION ALL SELECT 4, '章「委任の指示文」の空欄の名前を並べた文' WHERE (SELECT 始 FROM 章位置 WHERE 章 = '委任の指示文') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 空欄));

CREATE TABLE 束 AS SELECT b.key AS i, b.value AS v, b.value ->> 'number' AS num FROM ファイル f, json_each(f.中身) b WHERE f.名前 = '束';
CREATE TABLE 規則 AS SELECT r.key AS k, r.value ->> 'id' AS id, r.value ->> 'section' AS 節, r.value ->> 'section_title' AS 題, ifnull(nullif(r.value ->> 'scope', ''), 'なし') AS 対象 FROM ファイル f, json_each(f.中身, '$.rules') r WHERE f.名前 = '規則';
CREATE TABLE 節題 AS SELECT 節, 題, max(k) AS k FROM 規則 GROUP BY 節;
CREATE TABLE 番号節 AS SELECT r.id, (SELECT 題 FROM 節題 t WHERE t.節 = r.節) AS 題 FROM 規則 r;
CREATE TABLE 入 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '入力';
CREATE TABLE 進 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '進め方';
CREATE TABLE 測 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '測った値';

-- 束と欄(code_rules と screen_rules)ごとの番号の並び
CREATE TABLE 番 AS SELECT b.i, 0 AS 欄, x.key AS k, x.value AS id FROM 束 b, json_each(b.v, '$.code_rules') x
  UNION ALL SELECT b.i, 1, x.key, x.value FROM 束 b, json_each(b.v, '$.screen_rules') x WHERE json_type(b.v, '$.screen_rules') = 'array';
CREATE TABLE 節ごと AS SELECT i, 欄, 題, min(k) AS 始, group_concat(id, '、' ORDER BY k) AS ids FROM (SELECT n.i, n.欄, n.k, n.id, (SELECT 題 FROM 番号節 s WHERE s.id = n.id) AS 題 FROM 番 n) GROUP BY i, 欄, 題;
CREATE TABLE 節の一覧 AS SELECT b.i, l.欄, CASE WHEN EXISTS (SELECT 1 FROM 番 n WHERE n.i = b.i AND n.欄 = l.欄 AND (SELECT 題 FROM 番号節 s WHERE s.id = n.id) IS NULL) THEN NULL
  ELSE ifnull((SELECT group_concat(題 || ': ' || ids, char(10) ORDER BY 始) FROM 節ごと g WHERE g.i = b.i AND g.欄 = l.欄), 'なし') END AS 文 FROM 束 b, (SELECT 0 AS 欄 UNION ALL SELECT 1) l;
CREATE TABLE 対象一覧 AS SELECT b.i, ifnull((SELECT group_concat(id || ': ' || ifnull((SELECT 対象 FROM 規則 r WHERE r.id = u.id ORDER BY k DESC LIMIT 1), 'なし'), char(10) ORDER BY o) FROM (SELECT id, min(欄 * 100000 + k) AS o FROM 番 n WHERE n.i = b.i GROUP BY id) u), 'なし') AS 文 FROM 束 b;
CREATE TABLE ファイル一覧 AS SELECT b.i, ifnull((SELECT group_concat((x.value ->> 'file') || '(当てる節: ' || ifnull((SELECT group_concat(ifnull((SELECT 題 FROM 節題 t WHERE t.節 = s.value), s.value), '、' ORDER BY s.key) FROM json_each(x.value, '$.sections') s), '') || ')', char(10) ORDER BY x.key) FROM json_each(b.v, '$.files') x), 'なし') AS 文 FROM 束 b;
CREATE TABLE 当たり AS SELECT b.i, h.key AS k, h.value ->> 'file' AS f, h.value ->> 'line' AS l, h.value ->> 'text' AS t, h.value ->> 'rule_id' AS id FROM 束 b, json_each(b.v, '$.hits') h;
CREATE TABLE 当たり行 AS SELECT i, f, l, min(k) AS 始 FROM 当たり GROUP BY i, f, l;
CREATE TABLE 当たり一覧 AS SELECT b.i, ifnull((SELECT group_concat((SELECT group_concat(id, '、' ORDER BY o) FROM (SELECT id, min(k) AS o FROM 当たり h WHERE h.i = g.i AND h.f = g.f AND h.l = g.l GROUP BY id)) || ': ' || f || ' の ' || l || ' 行目: ' || (SELECT t FROM 当たり h WHERE h.i = g.i AND h.k = g.始), char(10) ORDER BY 始) FROM 当たり行 g WHERE g.i = b.i), 'なし') AS 文 FROM 束 b;
CREATE TABLE 要素行 AS SELECT b.i, s.key AS a, ifnull(t.key, -1) AS c, (s.value ->> 'rule_id') || '(' || (s.value ->> 'description') || '): ' || CASE WHEN t.key IS NULL THEN '対象の要素なし' ELSE (t.value ->> 'file') || ' の ' || (t.value ->> 'line') || ' から ' || (t.value ->> 'line_end') || ' 行目の <' || (t.value ->> 'tag')
    || ifnull((SELECT ' class="' || group_concat(value, ' ' ORDER BY key) || '"' FROM json_each(t.value, '$.classes') HAVING count(*) > 0), '') || '>' END AS 文
  FROM 束 b, json_each(b.v, '$.scoped') s LEFT JOIN json_each(s.value, '$.targets') t;
CREATE TABLE 要素一覧 AS SELECT b.i, ifnull((SELECT group_concat(文, char(10) ORDER BY a, c) FROM 要素行 y WHERE y.i = b.i), 'なし') AS 文 FROM 束 b;
CREATE TABLE 直さない AS SELECT ifnull((SELECT group_concat(CASE WHEN ifnull(e.value ->> 'ファイル', '') <> '' THEN (e.value ->> 'ファイル') || ifnull(':' || (e.value ->> '行'), '') || ' ' ELSE '' END || '引用: ' || (e.value ->> '引用') || ' 規則: ' || (e.value ->> '規則') || ' 理由: ' || (e.value ->> '理由'), char(10) ORDER BY e.key) FROM 入, json_each(入.v, '$."直さないと決めた箇所の一覧"') e), 'なし') AS 文;
CREATE TABLE 写真 AS SELECT ifnull((SELECT group_concat(p, char(10) ORDER BY o) FROM (SELECT m.value ->> 'photo' AS p, min(m.key) AS o FROM 測, json_each(測.v) m GROUP BY p)), 'なし') AS 文;

CREATE TABLE 組 AS SELECT b.i, b.num, c.k, b.i * 2 + c.k AS 順 FROM 束 b, (SELECT 1 AS k UNION ALL SELECT 2) c;
CREATE TABLE 値表 AS SELECT g.順, g.i, g.num, g.k, v.key AS 名, v.value AS 値 FROM 組 g, json_each(json_object(
    '<DESIGN.md のパス>', (SELECT v ->> '$."DESIGN.md のパス"' FROM 入),
    '<節の名前と規則の番号の一覧>', (SELECT 文 FROM 節の一覧 s WHERE s.i = g.i AND s.欄 = 0),
    '<画面のファイルのパスの一覧>', (SELECT 文 FROM ファイル一覧 s WHERE s.i = g.i),
    '<下調べで当たった箇所>', (SELECT 文 FROM 当たり一覧 s WHERE s.i = g.i),
    '<規則ごとの決まりの対象>', (SELECT 文 FROM 対象一覧 s WHERE s.i = g.i),
    '<部品の規則の対象の要素>', (SELECT 文 FROM 要素一覧 s WHERE s.i = g.i),
    '<直さないと決めた箇所の一覧>', (SELECT 文 FROM 直さない),
    '<画面で確かめる規則の番号の一覧か「なし」>', (SELECT CASE WHEN b.v ->> 'screen_rules' = 'なし' THEN 'なし' ELSE (SELECT 文 FROM 節の一覧 s WHERE s.i = g.i AND s.欄 = 1) END FROM 束 b WHERE b.i = g.i),
    '<測った値のパスか「なし」>', CASE WHEN g.num = 1 AND EXISTS (SELECT 1 FROM 測) THEN (SELECT つなぐ(一時, '測った値.json') FROM 値v) ELSE 'なし' END,
    '<写真のパスの一覧か「なし」>', CASE WHEN g.num = 1 AND EXISTS (SELECT 1 FROM 測) THEN (SELECT 文 FROM 写真) ELSE 'なし' END,
    '<CSS の変数の一覧のパス>', (SELECT つなぐ(一時, 'CSSの変数.json') FROM 値v),
    '<置く先の CSS のファイルか「なし」>', (SELECT CASE WHEN json_type(v, '$."置く先の CSS のファイル"') = 'text' THEN v ->> '$."置く先の CSS のファイル"' END FROM 進),
    '<作業用のフォルダのパス>', (SELECT つなぐ(一時, '作業/' || g.num || '-' || g.k) FROM 値v),
    '<返り値を書くファイルのパス>', (SELECT つなぐ(一時, '照合/' || g.num || '-' || g.k || '.json') FROM 値v))) v;
CREATE TABLE 埋まらない AS WITH h AS MATERIALIZED (SELECT 順, 名, 値 FROM 値表), u AS MATERIALIZED (SELECT i, 名 FROM 空欄), t AS MATERIALIZED (SELECT ifnull(文, '') AS 文 FROM 型), g AS MATERIALIZED (SELECT 順, num, k FROM 組)
  SELECT g.順, g.num, g.k,
  (SELECT group_concat(名, '、' ORDER BY i) FROM u WHERE ifnull((SELECT 値 FROM h WHERE h.順 = g.順 AND h.名 = u.名), '') = '') AS 値なし,
  (SELECT group_concat(名, '、' ORDER BY i) FROM u, t WHERE instr(t.文, u.名) = 0) AS 型なし FROM g;
CREATE TABLE 埋め AS WITH RECURSIVE h AS MATERIALIZED (SELECT 順, 名, 値 FROM 値表), u AS MATERIALIZED (SELECT i, 名 FROM 空欄), t AS MATERIALIZED (SELECT 文 FROM 型), r(順, i, 文) AS (
    SELECT g.順, 0, t.文 FROM 組 g, t
    UNION ALL SELECT r.順, r.i + 1, replace(r.文, u.名, ifnull((SELECT 値 FROM h WHERE h.順 = r.順 AND h.名 = u.名), '')) FROM r JOIN u ON u.i = r.i)
  SELECT 順, 文 FROM r WHERE i = (SELECT count(*) FROM u);
CREATE TABLE 残り AS WITH m AS MATERIALIZED (SELECT 順, 文 FROM 埋め), u AS MATERIALIZED (SELECT i, 名 FROM 空欄)
  SELECT g.順, g.num, g.k, group_concat(u.名, '、' ORDER BY u.i) AS 名 FROM 組 g JOIN m ON m.順 = g.順 JOIN u ON instr(m.文, u.名) > 0 GROUP BY g.順, g.num, g.k;

CREATE TABLE 外れ AS SELECT 順, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = 名 || 'の外れ') AS 点, 書く元, 任意
  FROM (SELECT 1 AS 順, '束' AS 名, 'step 5-5 の make-bundles.mjs' AS 書く元, 0 AS 任意 UNION ALL SELECT 2, '規則', 'step 4-2 の read-design-md.mjs', 0 UNION ALL SELECT 3, '入力', 'step 2-4 の resolve-inputs.mjs', 0
    UNION ALL SELECT 4, '進め方', 'step 5-3 から始める next.mjs', 1 UNION ALL SELECT 6, '測った値', 'step 6-1 の photograph-screens.mjs', 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT -3 AS 順, '引数' AS 場所, '指示文を作る.sql に、一時フォルダと照合の委任.md のパスが渡されていない' AS 理由, 'SKILL.md の step 6-2 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 値v WHERE ifnull(一時, '') = '' OR ifnull(手引, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT -2, 手引, 手引 || ' を読めない', 'そのファイルを書く step を行ったかと、スキルのフォルダにそのファイルがあるかを確かめてから、もう一度実行する。', 2 FROM 手 WHERE 手引 IS NOT NULL AND t IS NULL
  UNION ALL SELECT -1, 手引, 手引 || ' に、' || (SELECT group_concat(物, '、' ORDER BY 順) FROM 足りない) || 'がない', 'スキルのフォルダの references/照合の委任.md を、スキルを入れ直して元の中身に戻してから、もう一度実行する。', 1 FROM 手 WHERE t IS NOT NULL AND EXISTS (SELECT 1 FROM 足りない)
  UNION ALL SELECT 順, 路, 路 || ' を読めない(' || 誤り || ')', 書く元 || ' で書き直してから、もう一度実行する。', 2 FROM 外れ WHERE 誤り IS NOT NULL AND (任意 = 0 OR 在るか(路))
  UNION ALL SELECT 順, 路, 路 || ' が形のファイルに合わない(' || 点 || ')', 書く元 || ' で書き直してから、もう一度実行する。', 1 FROM 外れ WHERE 誤り IS NULL AND 点 IS NOT NULL
  UNION ALL SELECT 5, '測った値', '画面のパスがあるのに ' || つなぐ(一時, '測った値.json') || ' がない(画面の写真を撮れていない)', 'step 6-1 の photograph-screens.mjs を成功させてから、もう一度実行する。', 1
    FROM 値v, 入 WHERE json_array_length(入.v, '$."画面のパスの一覧"') > 0 AND NOT 在るか(つなぐ(一時, '測った値.json'))
  UNION ALL SELECT 100 + 順, '空欄', '突き合わせの委任の指示文の空欄が埋まらない(' || concat_ws(' / ', '束 ' || num || ' の空欄 ' || 値なし || ' の値が決まらない', '空欄 ' || 型なし || ' がコードブロックにない') || ')',
    '手順の進め方の値.json の「置く先の CSS のファイル」(step 5-4)、確定した入力.json(step 2-4)、照合の束の一覧.json(step 5-5)を書いた step を、もう一度行ってから、実行し直す。', 1 FROM 埋まらない WHERE (値なし IS NOT NULL OR 型なし IS NOT NULL) AND (SELECT 文 FROM 型) IS NOT NULL
  UNION ALL SELECT 200 + 順, '空欄', '突き合わせの委任の指示文の空欄が埋まらない(束 ' || num || ' のレビュアー ' || k || ' の指示文に ' || 名 || ' が残る)', 'references/照合の委任.md と、空欄に書き込む値を確かめてから、もう一度実行する。', 1 FROM 残り WHERE 名 IS NOT NULL
) ORDER BY 順;

CREATE TABLE 先 AS SELECT g.順, つなぐ(一時, '指示文/' || g.num || '-' || g.k || '.md') AS 路, つなぐ(一時, '作業/' || g.num || '-' || g.k) AS 作業 FROM 組 g, 値v;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', (SELECT json_group_array(作業) FROM (SELECT 作業 FROM 先 ORDER BY 順))
  UNION ALL SELECT '書く', (SELECT json_group_array(json(o)) FROM (SELECT json_object('先', 路, '中身', m.文 || char(10, 10) || (SELECT 文 FROM 章文 WHERE 章 = 'サブエージェントが返す書式') || char(10)) AS o FROM 先 s JOIN 埋め m ON m.順 = s.順 ORDER BY s.順))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('指示文の数', (SELECT count(*) FROM 先), '指示文のファイル', json((SELECT json_group_array(路) FROM (SELECT 路 FROM 先 ORDER BY 順)))) || '');
