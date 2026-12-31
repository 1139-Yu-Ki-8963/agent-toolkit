-- step 6-3 で、書いたデザインシステムの HTML を確かめる。外を読む参照が srcdoc の中も含めて 0 件、トークンが章に、部品の作りと Components の規則が 1 回ずつあり、見本の画面が 1 枚目にあって、決めた値、部品の作り、印、状態の属性が入力から決め直した中身と同じで、埋めた script に構文の誤りがないこと
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-html.sql --事実 build-html.mjs HTML:=<HTML のパス> プロジェクト:=<プロジェクトのフォルダ>(期待の材料と構文の誤りは、build-html.mjs の default の関数が、書くときと同じ関数で入力から作り、期待はこの決まりが組み立てる)
-- 終了コード: 0 は合格。1 は合わない点がある(スキルの誤り)。2 は引数の誤りか、読めない
CREATE TABLE 要る入力 AS SELECT value 名前, '引数が足りない。' 理由, 'HTML のパスとプロジェクトのフォルダを渡して、もう一度実行する。' 直し方 FROM json_each('["HTML","プロジェクト"]');
CREATE TABLE 元 AS SELECT 値 道, 全文(値) t FROM 値 WHERE 名前 = 'HTML';
-- 期待(種、v、i)を、build-html.mjs が渡す材料から組み立てる。材料がないときは 0 行
CREATE TABLE 材 AS SELECT e.key k, e.value j, e.type 型 FROM ファイル, json_each(中身) e WHERE 名前 = '材料';
CREATE TABLE 期 AS SELECT '' 種, '' v, 0 i WHERE 0;
INSERT INTO 期 SELECT 'トークン', json_object('章', c.column2, '名', c.column3 || '.' || n.value, '字', 'data-token="' || replace(replace(replace(replace(c.column3 || '.' || n.value, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') || '"'), row_number() OVER (ORDER BY c.column1, n.key) - 1
  FROM (VALUES (1, 'ch-colors', 'colors'), (2, 'ch-typography', 'typography'), (3, 'ch-spacing', 'spacing'), (4, 'ch-spacing', 'rounded'), (5, 'ch-spacing', 'elevation'), (6, 'ch-spacing', 'motion')) c, 材, json_each(材.j, '$."' || c.column3 || '"') n WHERE 材.k = 'トークン' ORDER BY 3;
INSERT INTO 期 SELECT '1 回ずつ', json_object('名', 名, '字', 頭 || replace(replace(replace(replace(値, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') || '"'), row_number() OVER (ORDER BY a, b, c) - 1 FROM (
  SELECT 1 a, p.key b, b.key c, '作り ' || (b.value ->> 'build') || '(' || (p.value ->> 'id') || '、' || (b.value ->> 'kind') || ')が見本か保留か使わないの印で ' 名, 'data-build-id="' 頭, (p.value ->> 'id') || '|' || (b.value ->> 'build') 値 FROM 材, json_each(材.j) p, json_each(p.value, '$.builds') b WHERE 材.k = '部品'
  UNION ALL SELECT 2, r.key, 0, '規則 ' || (r.value ->> 'id') || ' が部品の画面か部品に結び付かない規則に ', 'data-rule-id="', r.value ->> 'id' FROM 材, json_each(材.j) r WHERE 材.k = '規則' AND r.value ->> 'section' = 'Components') ORDER BY 3;
-- 値の変数は「;{}<>\」を除いた字。使うは、見本の画面の中立の見た目が使うトークンだけ
INSERT INTO 期 SELECT '値', json_object('名', d.value -> 'token', '値', d.value -> 'value',
    '変数', (d.value ->> '変数名') || ':' || replace(replace(replace(replace(replace(replace(d.value ->> '字', ';', ''), '{', ''), '}', ''), '<', ''), '>', ''), '\', ''),
    '使う', iif(d.value ->> 'token' IN (SELECT u.value FROM 材, json_each(材.j) u WHERE 材.k = '使うトークン'), 'var(' || (d.value ->> '変数名') || ',', NULL)), d.key
  FROM 材, json_each(材.j) d WHERE 材.k = '値' ORDER BY d.key;
CREATE TABLE 状態 AS SELECT s.key i, s.value s, s.value ->> 'tag' tag FROM 材, json_each(材.j) s WHERE 材.k = '状態';
INSERT INTO 期 SELECT '使いみち', json_object('役', r.value -> '役', '名', r.value -> '名', '状態', s.s -> '状態', '部品', s.s -> '部品', '作り', s.s -> '作り', 'クラス', s.s -> 'クラス', '見た目', s.s -> '見た目',
    '個数', (SELECT count(*) FROM 材 h, json_each(h.j) x WHERE h.k = 'ひな形' AND x.value = r.value ->> '役')), r.key
  FROM 材, json_each(材.j) r JOIN 状態 s ON s.tag = r.value ->> 'tag' WHERE 材.k = '使いみち' ORDER BY r.key;
-- 印は、画面に出た見た目を持つタグは「決めた(画面で測った)」、ほかは状態が「決めた」のタグだけ
INSERT INTO 期 SELECT '印', iif(s ->> '測った文' IS NOT NULL, json_object('種', '決めた(画面で測った)', '文', s -> '測った文'), json_object('種', '決めた', '文', s -> '決めた文')), row_number() OVER (ORDER BY i) - 1
  FROM 状態 WHERE s ->> '測った文' IS NOT NULL OR s ->> '状態' = '決めた' ORDER BY i;
INSERT INTO 期 SELECT '見た目のCSS', j, 0 FROM 材 WHERE k = '見た目のCSS' AND j <> '';
INSERT INTO 期 SELECT '描けない部品', '見本の画面に描けない決めた部品: ' || ifnull((SELECT group_concat((p.value ->> 'tag') || ' ' || (p.value ->> 'group') || '(' || (p.value ->> 'id') || ')', '、' ORDER BY p.key) FROM json_each(材.j) p), 'なし'), 0 FROM 材 WHERE k = '描けない部品';
INSERT INTO 期 SELECT '構文の誤り', e.value, e.key FROM 材, json_each(材.j) e WHERE 材.k = '構文の誤り' ORDER BY e.key;
CREATE TABLE 埋め込み AS SELECT replace(replace(replace(replace(e.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') t FROM 元, json_each(全部の語('\bsrcdoc="([^"]*)"', ifnull(t, ''))) e;
-- 読み込みが起きるのは、style の中身と、タグの属性(読み込みを起こさない data- と title と、別に見る srcdoc を除く)
CREATE TABLE 読む所 AS WITH 文書(t) AS (SELECT lower(t) FROM 元 WHERE t IS NOT NULL UNION ALL SELECT lower(t) FROM 埋め込み),
    札(t) AS (SELECT e.value FROM 文書, json_each(全部の語('<[a-z](?:"[^"]*"|''[^'']*''|[^>"''])*>', t)) e)
  SELECT e.value t FROM 文書, json_each(全部の語('<style\b[^>]*>([\s\S]*?)</style>', t)) e
  UNION ALL SELECT t FROM 札 WHERE t GLOB '<link*'
  UNION ALL SELECT e.value FROM 札, json_each(全部の語('(?<=[\s"''])([^\s=>"'']+\s*=\s*(?:"[^"]*"|''[^'']*''|[^\s>"'']+))', t)) e WHERE t NOT GLOB '<link*' AND NOT regexp('^(?:data-[\w-]+|title|srcdoc)="', e.value);
CREATE TABLE 外 AS SELECT r.column1 || '(' || そろえ(m.value) || ')' t FROM (VALUES ('link 要素', '(?=(<link\b[\s\S]{0,35}))'), ('data: でない src', '(?=(\bsrc(?:set)?\s*=(?!\s*["'']?data:)[\s\S]{0,35}))'), ('# で始まらない href', '(?=(\bhref\s*=(?!\s*["'']?#)[\s\S]{0,34}))'),
    ('data: でない url()', '(?=(url\((?!\s*["'']?(?:#|data:))[\s\S]{0,36}))'), ('@import', '(?=(@import\b[\s\S]{0,33}))')) r, 読む所, json_each(全部の語(r.column2, 読む所.t)) m;
CREATE TABLE 画面 AS SELECT replace(replace(replace(replace(m, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') t FROM (SELECT 全部の語('<iframe class="screen"[^>]*data-sample-screen srcdoc="([^"]*)"', ifnull(t, '')) ->> 0 m FROM 元);
-- 見本の画面の部品の要素と、入力から決め直した部品の使いみち
CREATE TABLE 要素 AS SELECT e.key i, e.value a, 全部の語('\bdata-ds-role="([^"]+)"', e.value) ->> '$[#-1]' 役, 全部の語('data-ds-state="([^"]*)"', e.value) ->> 0 状, 全部の語('data-ds-part="([^"]*)"', e.value) ->> 0 部, 分ける(ifnull(全部の語('\bclass="([^"]*)"', e.value) ->> 0, ''), '\s+') 級
  FROM 画面, json_each(全部の語('<[a-z][\w-]*([^>]*\bdata-ds-role="[^"]+"[^>]*)>', ifnull(t, ''))) e;
CREATE TABLE 役 AS SELECT v ->> '役' 役, v ->> '名' 名, v ->> '状態' 状, v ->> '部品' 部, v ->> '作り' 作り, v -> 'クラス' 級, v ->> '見た目' 見, v ->> '個数' 数 FROM 期 WHERE 種 = '使いみち';
CREATE TABLE 印 AS SELECT k.value 種, replace(replace(replace(replace(e.value, '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&') 文 FROM 画面, json_each('["決めた","決めた(画面で測った)"]') k, json_each(全部の語('<span class="ds-mark" data-ds-mark="' || 逃がす(k.value) || '">([^<]*)</span>', ifnull(t, ''))) e;
CREATE TABLE 点 AS
  SELECT 1 a, 0 b, '外を読む要素と属性が ' || count(*) || ' 件ある(' || group_concat(t, ' / ') FILTER (WHERE rowid <= 3) || ')' t FROM 外 HAVING count(*) > 0
  UNION ALL SELECT 2, i, 'トークン ' || (v ->> '名') || ' が章 ' || (v ->> '章') || ' にない' FROM 期, 元 WHERE 種 = 'トークン' AND ifnull(instr(全部の語('<section id="' || (v ->> '章') || '"[\s\S]*?</section>', t) ->> 0, v ->> '字'), 0) = 0
  UNION ALL SELECT 3, i, n.名 || n.回 || ' 回ある(1 回であるべき)' FROM (SELECT i, v ->> '名' 名, (length(t) - length(replace(t, v ->> '字', ''))) / length(v ->> '字') 回 FROM 期, 元 WHERE 種 = '1 回ずつ') n WHERE 回 <> 1
  UNION ALL SELECT 4, 0, '1 枚目の章が見本の画面(ch-screen)でない(' || ifnull(id, 'なし') || ')' FROM (SELECT 全部の語('<section id="([^"]+)"', t) ->> 0 id FROM 元) WHERE id IS NOT 'ch-screen'
  UNION ALL SELECT 5, 0, '見本の画面の iframe がない' FROM 画面 WHERE t IS NULL
  UNION ALL SELECT 6, 0, '画面に出た見た目の決定の見た目が、見本の画面の CSS に決定の値のまま入っていない' FROM 期, 画面 WHERE 種 = '見た目のCSS' AND instr(t, v) = 0
  UNION ALL SELECT 7, i, '決めた値 ' || (v ->> '名') || '(' || (v ->> '値') || ')が見本の画面にない' FROM 期, 画面 WHERE 種 = '値' AND instr(t, v ->> '変数') = 0
  UNION ALL SELECT 8, i, '決めた値 ' || (v ->> '名') || ' を、見本の画面の CSS が使っていない' FROM 期, 画面 WHERE 種 = '値' AND instr(t, v ->> '使う') = 0
  UNION ALL SELECT 9, 役.rowid, '見本の画面に部品の使いみち ' || 役 || ' がない' FROM 役, 画面 WHERE t IS NOT NULL AND 役 NOT IN (SELECT 役 FROM 要素)
  UNION ALL SELECT 10, i, '部品の使いみち ' || e.役 || CASE
      WHEN 見 IS NOT NULL AND e.状 IS NOT '決めた(画面で測った)' THEN ' は画面に出た見た目の決定を持つのに、状態が「' || ifnull(e.状, 'なし') || '」である(「決めた(画面で測った)」であるべき)'
      WHEN 見 IS NOT NULL THEN iif(regexp('\sdata-ds-look="' || 逃がす(見) || '"', a), NULL, ' の要素に data-ds-look="' || 見 || '" がない')
      WHEN e.状 = '決めた(画面で測った)' THEN ' は画面に出た見た目の決定がないのに、状態が「決めた(画面で測った)」である'
      WHEN r.部 IS NULL THEN iif(e.状 IS '決めていない', NULL, ' は基本の作りを持つ部品がないのに、状態が「' || ifnull(e.状, 'なし') || '」である')
      WHEN e.部 IS NOT r.部 THEN ' が部品 ' || r.部 || ' の基本の作りで描かれていない'
      WHEN EXISTS(SELECT 1 FROM json_each(r.級) c WHERE c.value NOT IN (SELECT value FROM json_each(e.級))) THEN ' のクラスが基本の作り ' || 作り || ' と違う' END FROM 要素 e LEFT JOIN 役 r USING (役)
  UNION ALL SELECT DISTINCT 11, 0, '状態「' || ifnull(状, 'なし') || '」の部品に' || iif(状 GLOB '決めた*', '実線', '点線') || 'の囲みが出ていない' FROM 要素, 画面 WHERE ifnull(状 NOT IN (SELECT value FROM json_each(全部の語('data-ds-mark="([^"]*)"', t))), 1)
  UNION ALL SELECT 12, 役.rowid, '部品の使いみち ' || 役 || ' の要素が ' || (SELECT count(*) FROM 要素 WHERE 要素.役 = 役.役) || ' 個ある(ひな形では ' || 数 || ' 個)' FROM 役, 画面 WHERE t IS NOT NULL AND 数 > 0 AND 数 <> (SELECT count(*) FROM 要素 WHERE 要素.役 = 役.役)
  UNION ALL SELECT 13, i, '「' || k || '」の印「' || 文 || '」が見本の画面に ' || 数 || ' 個ある(1 個であるべき)' FROM (SELECT i, v ->> '種' k, v ->> '文' 文, (SELECT count(*) FROM 印 WHERE (印.種, 印.文) = (期.v ->> '種', 期.v ->> '文')) 数 FROM 期, 画面 WHERE 期.種 = '印' AND t IS NOT NULL) WHERE 数 <> 1
  UNION ALL SELECT 14, 印.rowid, '「' || 種 || '」の印「' || 文 || '」が、' || iif(種 = '決めた', '決めた部品の中身', '画面に出た見た目の決定') || 'と合わない' FROM 印 WHERE NOT EXISTS(SELECT 1 FROM 期 WHERE 期.種 = '印' AND (v ->> '種', v ->> '文') = (印.種, 印.文))
  UNION ALL SELECT 15, 0, '見本の画面の説明の段落(data-screen-not-drawn)が「' || v || '」でない(今の文: ' || ifnull(今, '段落なし') || ')' FROM (SELECT v, 全部の語('<p data-screen-not-drawn>([^<]*)</p>', 元.t) ->> 0 今 FROM 期, 元, 画面 WHERE 種 = '描けない部品' AND 画面.t IS NOT NULL) WHERE 今 IS NOT replace(replace(replace(replace(v, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
  UNION ALL SELECT 16, i, '部品の使いみち ' || 役 || iif(要る, ' の要素に ' || 属 || '="' || 名 || '" がない', ' の要素に、状態と合わない ' || 属 || ' がある') FROM (SELECT i, 役, r.名, k.column1 属, r.状 IS k.column2 要る, 全部の語('\s' || k.column1 || '="([^"]*)"', a) ->> 0 今 FROM 要素 e JOIN 役 r USING (役), (VALUES ('data-undecided', '決めていない'), ('data-external-style', '見た目は外の仕組みの CSS で決まる')) k) WHERE iif(要る, 今 IS NOT 名, 今 IS NOT NULL)
  UNION ALL SELECT 17, i, 'script ' || (v ->> '番') || ' に構文の誤りがある(' || (v ->> '文') || ')' FROM 期 WHERE 種 = '構文の誤り';
DELETE FROM 点 WHERE t IS NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道, 'HTML ' || 道 || ' を読めない。', 'HTML のパスを確かめてから、もう一度実行する。', 2 FROM 元 WHERE t IS NULL
  UNION ALL SELECT 道, 'HTML の確かめに合わない点が ' || count(*) || ' 件ある(' || group_concat(点.t, ' / ' ORDER BY a, b) || ')。スキルの誤りである。', '標準エラーの点をスキルを直す人に伝え、スキルを直してから、もう一度実行する。', 1 FROM 点, 元 WHERE 元.t IS NOT NULL HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('確かめた: ' || 道) FROM 元
  UNION ALL SELECT '点', json_group_array(t ORDER BY a, b) FROM 点 UNION ALL SELECT '外', json_group_array(t) FROM 外;
