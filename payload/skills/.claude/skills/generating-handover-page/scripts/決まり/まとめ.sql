-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ PCのパス.sql
-- 決まりが先に読む共通の決まり。表 文(s) の字のうち、作った人の PC にしかないパスを持つ字を、ビュー PCのパスがある(s) に並べる
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 文(s TEXT PRIMARY KEY);
-- http と https の URL の中の文字と、チルダとスラッシュで始まるパス(利用者の名前を含まない。パスに使う文字(ひらがなを除く)だけ)は、PC のパスと判定しないので、先に取り除く。
-- ホーム、一時フォルダ、Windows のドライブ(区切りは \ と / の両方)は、受け取る人が開けず、利用者の名前も含む
CREATE VIEW 除いた(s, t) AS SELECT s, (SELECT group_concat(b.value, '' ORDER BY a.key, b.key) FROM json_each(分ける(s, 'https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&''()*+,;=%]+')) a, json_each(分ける(a.value, '~\/(?:(?!\p{Script=Hiragana})[\p{L}\p{M}\p{N}._\-/])*')) b) FROM 文;
CREATE VIEW PCのパスがある AS SELECT s FROM 除いた WHERE regexp('\/Users\/|\/home\/|(?<![A-Za-z])[A-Za-z]:[\\/]|~\\|\/tmp\/|\/private\/var\/|\/var\/folders\/', t);
-- ■ publish-page.sql
-- 確かめに合格した説明の HTML を、一式のフォルダの直下「これだけお読みください.html」に置く。中身が同じファイルは、そのまま残す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/publish-page.sql source:=<確かめた HTML> kit:=<一式のフォルダ> [上書き:=--yes]
-- 終了コード: 0 は書いた。1 は読めないか書き先が通常のファイルでないか一式のフォルダがない。2 は引数の誤りか書けない。3 は同じ中身。4 は上書きの確認が要る
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'source'), '') AS source, ifnull((SELECT 値 FROM 値 WHERE 名前 = 'kit'), '') AS kit,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '上書き'), '') AS 上書き, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 先 AS SELECT *, rtrim(kit, '/\') || '/これだけお読みください.html' AS target FROM v;
CREATE VIEW 状態 AS SELECT *, ハッシュ(source) AS 新, (在るか(target) OR リンクか(target)) AS ある, (ファイルか(target) AND NOT リンクか(target)) AS 通常 FROM 先;
CREATE VIEW 判定 AS SELECT *, CASE WHEN ある AND 通常 THEN ハッシュ(target) END AS 今 FROM 状態;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/publish-page.sql" source:="<確かめた HTML のパス>" kit:="<一式のフォルダのパス>" [上書き:=--yes] の形で実行する。', 2 FROM v WHERE source = '' OR kit = '' OR 余り OR 上書き NOT IN ('', '--yes')
  UNION ALL SELECT source, '確かめた HTML ' || source || ' を読めない。', source || ' を読めるかを確かめてから、もう一度頼む。', 1 FROM 判定 WHERE source <> '' AND 新 IS NULL
  UNION ALL SELECT target, target || ' が通常のファイルでない。', target || ' を移してから、もう一度頼む。', 1 FROM 判定 WHERE ある AND NOT 通常
  UNION ALL SELECT target, '今ある ' || target || ' を読めない。', target || ' と一式のフォルダを読めるかを確かめてから、もう一度頼む。', 1 FROM 判定 WHERE ある AND 通常 AND 今 IS NULL
  UNION ALL SELECT target, target || ' を書けない(一式のフォルダがない)。', '一式のフォルダに書けるかを確かめてから、もう一度頼む。', 1 FROM 判定 WHERE kit <> '' AND NOT フォルダか(CASE WHEN rtrim(kit, '/\') = '' THEN '/' ELSE rtrim(kit, '/\') END);
CREATE VIEW 出す物(名前, 中身)
AS SELECT '書く', json_array(json_object('先', target, '元', source)) FROM 判定 WHERE NOT ある OR (今 <> 新 AND 上書き = '--yes')
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一式のフォルダに書けるかを確かめてから、もう一度頼む。', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array(target || CASE WHEN ある AND 今 = 新 THEN '(変更なし)' ELSE '' END) FROM 判定
  UNION ALL SELECT '終了', CASE WHEN ある AND 今 = 新 THEN '3' WHEN ある AND 上書き <> '--yes' THEN '4' ELSE '0' END FROM 判定;
-- ■ render-page.sql
-- 目的: 一式の設定の値をひな形(assets/page-template.html)に入れて、説明の HTML を作る
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/render-page.sql 設定:="<一式の設定のファイル>" 一式:="<一式のフォルダ>" 出力:="<書く HTML>"
-- 読むもの: 一式の設定(先に読む まとめ.sql/一式の設定.sql が確かめる)、assets/ の page-template.html と skill-output.css と skill-output-theme.js
-- 終了コード: 0 は書いた。1 は設定に外れがあるか、設定を確かめられないか、HTML を作れないか書けない。2 は引数の誤り
-- 先に: まとめ.sql/PCのパス.sql
-- 先に: まとめ.sql/一式の設定.sql
-- 読めないフォルダ: {"終了":1,"理由":"一式の設定に外れが 1 件ある({道}: フォルダを読めない({コード}))","次":"そのフォルダを読めるようにしてから、もう一度頼む。"}
DROP VIEW 問題; DROP VIEW 出す物;
CREATE VIEW 引数 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '出力'), '') 先,
  (SELECT count(*) FROM 値 WHERE 名前 IN ('設定', '一式', '出力') AND 値 <> '') = 3 AND NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') ok;
-- HTML を作る側のビューは、外れのない設定だけを読む(外れた形の設定を読むと、SQL が止まって終了コードが変わる)
CREATE VIEW 生(j) AS SELECT j FROM 形 WHERE NOT EXISTS(SELECT 1 FROM 確かめ);
-- 値の中の & < > " ' は、タグや属性の区切りでなく文字として出す。JSON の字の上で全部の値をまとめて置き換える(\\ を先に \u005c にして、\" が値の中の引用符だけを指すようにする)
CREATE TABLE 設定 AS SELECT replace(replace(replace(replace(replace(replace(j, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '''', '&#39;'), '\\', '\u005c'), '\"', '&quot;') j FROM 生 WHERE j IS NOT NULL;
CREATE VIEW 版 AS SELECT '"これだけお読みください.html' x;
-- `名前` を札にする(ファイルやフォルダの名前を地の文と見分ける)
CREATE TABLE 札 AS SELECT s, (SELECT ifnull(group_concat(CASE WHEN length(value) > 2 AND substr(value, 1, 1) = '`' THEN '<code>' || substr(value, 2, length(value) - 2) || '</code>' ELSE value END, '' ORDER BY key), '') FROM json_each(全部の語('`[^`]+`|[^`]+|`', s))) h
  FROM (SELECT DISTINCT t.value s FROM 設定, json_tree(設定.j) t WHERE t.type = 'text');
CREATE INDEX 札の字 ON 札(s);
-- 一式の中のパスは、区切りを残して URL の形にする(英数字と - _ . ! ~ * ( ) / のほかは UTF-8 の %XX。先頭の ./ は、コロンを持つ名前を URL の種類と読ませないため)
CREATE TABLE 道 AS WITH RECURSIVE 字(s, i, o) AS (
  SELECT DISTINCT t.value, 1, './' FROM 生, json_tree(生.j) t WHERE t.type = 'text' AND (t.key = 'パス' OR t.path GLOB '*見本のパス*')
  UNION ALL SELECT s, i + 1, o || CASE WHEN substr(s, i, 1) GLOB '[A-Za-z0-9_.!~*()/-]' THEN substr(s, i, 1)
    ELSE (WITH RECURSIVE b(h, r) AS (SELECT '', hex(substr(s, i, 1)) UNION ALL SELECT h || '%' || substr(r, 1, 2), substr(r, 3) FROM b WHERE r <> '') SELECT h FROM b WHERE r = '') END
  FROM 字 WHERE i <= length(s))
  SELECT s, o FROM 字 WHERE i = length(s) + 1;
-- 一式の中のパス(生の字の欄)と、画面に出す字と、リンクの先
CREATE VIEW 見本項目 AS SELECT e.key i, e.value v, r.value ->> '$.パス' 生パス FROM 設定, 生, json_each(設定.j, '$.見本.項目') e JOIN json_each(生.j, '$.見本.項目') r USING (key);
-- 渡すもの: 区分ごとに 1 列に並べる。番号は、並ぶ順に通して振る。順に使うときだけ矢印でつなぐ
CREATE TABLE 札の並び AS SELECT 区分, 区分順, row_number() OVER (ORDER BY 区分順, i) 番, row_number() OVER (PARTITION BY 区分 ORDER BY i) - 1 at, v FROM (
  SELECT e.key i, e.value ->> '区分' 区分, min(e.key) OVER (PARTITION BY e.value ->> '区分') 区分順, e.value v FROM 設定, json_each(設定.j, '$.渡すもの.項目') e);
CREATE VIEW カード AS SELECT 区分, 区分順, 番,
  CASE WHEN (SELECT j ->> '$.渡すもの.順に使う' FROM 設定) AND at > 0 THEN '<li class="arrow' || CASE WHEN at % 4 THEN '' ELSE ' row-start' END || '" aria-hidden="true">→</li>' ELSE '' END
  || '<li class="skill' || CASE WHEN v ->> '$.印.見た目' = '済み' THEN ' done' ELSE '' END || CASE WHEN v ->> '$.印.見た目' = 'あとで' THEN ' later' ELSE '' END || '" data-skill><p class="skill-title"><span class="num">' || 番 || '</span><span>' || (v ->> '説明') || '</span></p>'
  || CASE WHEN v ->> '印' IS NOT NULL THEN '<span class="tag' || CASE WHEN v ->> '$.印.見た目' = 'あとで' THEN ' after' ELSE '' END || '">' || (v ->> '$.印.文') || '</span>' ELSE '' END
  || '<p class="folder">' || (v ->> '名前') || '</p>'
  || CASE WHEN ifnull(v ->> '置く場所', '') <> '' THEN '<p class="place">置く場所: ' || (SELECT h FROM 札 WHERE s = v ->> '置く場所') || '</p>' ELSE '' END
  || (SELECT ifnull(group_concat('<div class="ask"><button type="button" class="ask-button" data-copy="ask-' || 番 || '-' || a.key || '">頼み方をコピー' || CASE WHEN ifnull(a.value ->> '名前', '') <> '' THEN '(' || (a.value ->> '名前') || ')' ELSE '' END || '</button><span class="copy-status" role="status"></span><span id="ask-' || 番 || '-' || a.key || '" hidden>' || (a.value ->> '文') || '</span></div>', '' ORDER BY a.key), '') FROM json_each(v, '$.頼み方') a)
  || CASE WHEN ifnull(v ->> 'できるもの', '') <> '' THEN '<p class="result">' || (SELECT h FROM 札 WHERE s = v ->> 'できるもの') || '</p>' ELSE '' END || '</li>' h
  FROM 札の並び;
CREATE VIEW 渡すもの AS SELECT ifnull(group_concat('<p class="group">' || 区分 || '</p><ol class="flow' || CASE WHEN (SELECT j ->> '$.渡すもの.順に使う' FROM 設定) THEN '' ELSE ' loose' END || '">' || cards || '</ol>', '' ORDER BY 区分順), '') h
  FROM (SELECT 区分, 区分順, group_concat(h, '' ORDER BY 番) cards FROM カード GROUP BY 区分);
-- 見本の表: 組は、項目に書いた順に並べる。組が 2 つ以上あるときだけ、マスに組の名前を出す。ファイルは文書の絵に、末尾の英数字 1〜4 字の拡張子を書く
CREATE VIEW 見本札 AS SELECT i, v ->> '種類' 種類, v ->> '列' 列, ifnull(v ->> '組', char(1)) 組,
  '<div class="sample">' || ifnull((SELECT '<svg viewBox="0 0 34 42" aria-hidden="true"><path d="M3 2h19l9 9v29H3z M22 2v9h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="0" y="24" width="28" height="11" rx="2" fill="currentColor"/><text x="14" y="32.5" text-anchor="middle" font-size="8">' || upper(substr(value, 2)) || '</text></svg>' FROM json_each(全部の語('\.[A-Za-z0-9]{1,4}$', 生パス))), '')
  || '<div>' || CASE WHEN (SELECT count(DISTINCT value ->> '組') FILTER (WHERE value ->> '組' <> '') FROM 設定, json_each(設定.j, '$.見本.項目')) > 1 AND ifnull(v ->> '組', '') <> ''
    THEN '<span class="job">' || ifnull((SELECT CASE WHEN j ->> '$.見本.組の名前' <> '' THEN (j ->> '$.見本.組の名前') || ': ' END FROM 設定), '') || (v ->> '組') || '</span>' ELSE '' END
  || '<a href="' || (SELECT o FROM 道 WHERE s = 生パス) || '" target="_blank" rel="noopener noreferrer" data-sample>' || (v ->> 'パス') || '</a>' || CASE WHEN ifnull(v ->> '印', '') <> '' THEN '<br><span class="tag">' || (v ->> '印') || '</span>' ELSE '' END || '</div></div>' h
  FROM 見本項目;
CREATE VIEW 組順 AS SELECT 組, min(i) 順 FROM 見本札 GROUP BY 組;
CREATE VIEW 列 AS SELECT c.key i, c.value 列 FROM 設定, json_each(設定.j, '$.見本.列') c;
CREATE VIEW 列あり AS SELECT j ->> '$.見本.列' IS NOT NULL x FROM 設定;
CREATE VIEW 欄 AS SELECT i, 列 FROM 列 UNION ALL SELECT 0, NULL FROM 列あり WHERE NOT x;
CREATE VIEW 見本の行 AS SELECT k.key ki, '<tr><th scope="row"><span class="kind">' || (k.value ->> '名前') || CASE WHEN ifnull(k.value ->> '説明', '') <> '' THEN '<small>' || (SELECT h FROM 札 WHERE s = k.value ->> '説明') || '</small>' ELSE '' END || '</span></th>'
  || (SELECT ifnull(group_concat('<td data-label="' || ifnull(c.列, '') || '">' || ifnull((SELECT group_concat(m.h, '' ORDER BY g.順, m.i) FROM 見本札 m JOIN 組順 g USING (組) WHERE m.種類 = k.value ->> '名前' AND (NOT (SELECT x FROM 列あり) OR m.列 = c.列)), 'なし') || '</td>', '' ORDER BY c.i), '') FROM 欄 c) || '</tr>' h
  FROM 設定, json_each(設定.j, '$.見本.種類') k WHERE EXISTS(SELECT 1 FROM 見本札 m WHERE m.種類 = k.value ->> '名前');
CREATE VIEW 見本表 AS SELECT '<div class="box stack-table matrix"><table>' || CASE WHEN (SELECT x FROM 列あり) THEN '<thead><tr><th scope="col"></th>' || (SELECT ifnull(group_concat('<th scope="col">' || CASE WHEN 列 <> '' THEN '<span class="stage' || CASE WHEN i % 2 THEN ' system' ELSE '' END || '">' || 列 || '</span>' ELSE '' END || '</th>', '' ORDER BY i), '') FROM 列) || '</tr></thead>' ELSE '' END
  || '<tbody>' || (SELECT ifnull(group_concat(h, '' ORDER BY ki), '') FROM 見本の行) || '</tbody></table></div>' h;
-- 見出しの行と、列の名前を data-label に持つ表(行は、セルの字の配列)
CREATE TABLE 表の元 AS
  SELECT 'materials' 表, '' 鍵, e.key 行, json_array('<span class="chips">' || (SELECT ifnull(group_concat('<code>' || value || '</code>', '' ORDER BY key), '') FROM json_each(e.value, '$.名前')) || '</span>',
    '<span class="text">' || (SELECT h FROM 札 WHERE s = e.value ->> '目的') || '</span>', (SELECT h FROM 札 WHERE s = e.value ->> '置く場所')) セル FROM 設定, json_each(設定.j, '$.補足資料.項目') e
  UNION ALL SELECT 'need', '', e.key, json_array(e.value ->> '名前', '<span class="text">' || (SELECT h FROM 札 WHERE s = e.value ->> '条件') || '</span>') FROM 設定, json_each(設定.j, '$.使い始め方.用意するもの') e
  UNION ALL SELECT 'tools', c.key, e.key, json_array('<strong>' || (e.value ->> '名前') || '</strong>', '<span class="text">' || (SELECT h FROM 札 WHERE s = e.value ->> '用途') || '</span>', e.value ->> '確かめた版', e.value ->> 'ライセンス',
    (SELECT ifnull(group_concat('<a href="' || value || '" target="_blank" rel="noopener noreferrer">' || value || '</a>', '<br>' ORDER BY key), '') FROM json_each(e.value, '$."出典の URL"')))
    FROM 設定, json_each(設定.j, '$.注意事項') c, json_each(c.value, '$.ツール') e
  UNION ALL SELECT 'request', c.key || '-' || e.key, 0, json_array('<span class="text">' || (SELECT h FROM 札 WHERE s = e.value ->> 'いま') || '</span>', '<span class="text">' || (SELECT h FROM 札 WHERE s = e.value ->> 'お願い') || '</span>')
    FROM 設定, json_each(設定.j, '$.注意事項') c, json_each(c.value, '$.お願い') e;
CREATE VIEW 見出し(表, cls, 名) AS VALUES ('materials', 'materials', json_array('資料', '何のために要るか', '置く場所')), ('need', 'need', json_array('用意するもの', '条件')),
  ('tools', 'tools', json_array('ツール', '何に使うか', '確かめた版', 'ライセンス', '出典')), ('request', '', json_array('いま', 'お願い'));
CREATE VIEW 表の鍵 AS SELECT 'materials' 表, '' 鍵 UNION ALL SELECT 'need', '' UNION ALL SELECT 'tools', key FROM 設定, json_each(設定.j, '$.注意事項')
  UNION ALL SELECT 'request', c.key || '-' || e.key FROM 設定, json_each(設定.j, '$.注意事項') c, json_each(c.value, '$.お願い') e;
CREATE VIEW 表 AS SELECT k.表, k.鍵, '<div class="box stack-table ' || m.cls || '"><table><thead><tr>' || (SELECT group_concat('<th scope="col">' || value || '</th>', '' ORDER BY key) FROM json_each(m.名)) || '</tr></thead><tbody>'
  || (SELECT ifnull(group_concat('<tr>' || (SELECT ifnull(group_concat('<td data-label="' || (m.名 ->> CAST(c.key AS INTEGER)) || '">' || c.value || '</td>', '' ORDER BY c.key), '') FROM json_each(t.セル) c) || '</tr>', '' ORDER BY t.行), '') FROM 表の元 t WHERE t.表 = k.表 AND t.鍵 = k.鍵) || '</tbody></table></div>' h
  FROM 表の鍵 k JOIN 見出し m USING (表);
-- 使い始め方: プロンプトの番号は、出た順に振る。{{値の名前}} は差し込みの札にする
CREATE VIEW 入力欄 AS SELECT '<div class="fields">' || ifnull(group_concat(CASE WHEN v.value ->> '選べる値' IS NOT NULL
    THEN '<fieldset class="field"><legend>' || (v.value ->> '名前') || '</legend><div class="segment">' || (SELECT ifnull(group_concat('<label><input type="radio" name="' || (v.value ->> '名前') || '" data-field="' || (v.value ->> '名前') || '" value="' || o.value || '" autocomplete="off"' || CASE WHEN o.key THEN '' ELSE ' checked' END || '><span>' || o.value || '</span></label>', '' ORDER BY o.key), '') FROM json_each(v.value, '$.選べる値') o) || '</div></fieldset>'
    ELSE '<label class="field"><span>' || (v.value ->> '名前') || '</span><input type="text" data-field="' || (v.value ->> '名前') || '" autocomplete="off" spellcheck="false"' || CASE WHEN ifnull(v.value ->> '例', '') <> '' THEN ' placeholder="例: ' || (v.value ->> '例') || '"' ELSE '' END || '></label>' END, '' ORDER BY v.key), '') || '</div>'
  || ifnull('<p class="hint">' || group_concat(CASE WHEN v.value ->> '選べる値' IS NULL THEN v.value ->> '名前' END, 'と' ORDER BY v.key) || 'を入れると、コピーできます。</p>', '') h
  FROM 設定, json_each(設定.j, '$.入力する値') v;
CREATE TABLE 手順 AS SELECT e.key i, e.value v, count(*) FILTER (WHERE ifnull(e.value ->> 'プロンプト', '') <> '') OVER (ORDER BY e.key) - 1 番 FROM 設定, json_each(設定.j, '$.使い始め方.手順') e;
CREATE VIEW 図 AS SELECT i, '<div class="trees">' || (SELECT ifnull(group_concat('<div class="tree"><b>' || (t.value ->> '名前') || '</b><p>' || (t.value ->> '説明') || '</p><ul>'
    || (SELECT ifnull(group_concat('<li' || CASE WHEN EXISTS(SELECT 1 FROM json_each(l.value, '$.印') WHERE value ->> '見た目' = 'ここに置く') THEN ' class="here"' ELSE '' END || '><span>' || (l.value ->> 'パス') || '</span>'
      || (SELECT ifnull(group_concat('<span class="' || CASE m.value ->> '見た目' WHEN 'ここに置く' THEN 'tag here' WHEN '注意' THEN 'tag warn' WHEN 'ふつう' THEN 'tag' END || '">' || (m.value ->> '文') || '</span>', '' ORDER BY m.key), '') FROM json_each(l.value, '$.印') m) || '</li>', '' ORDER BY l.key), '') FROM json_each(t.value, '$.行') l)
    || '</ul></div>', '' ORDER BY t.key), '') FROM json_each(v, '$.フォルダの図') t) || '</div>' h FROM 手順 WHERE v ->> 'フォルダの図' IS NOT NULL;
CREATE VIEW 指示 AS SELECT i, '<div class="prompt"><div class="prompt-copy"><button type="button" data-copy="prompt-' || 番 || '">コピー</button><span class="copy-status" role="status"></span></div><pre id="prompt-' || 番 || '">'
  || (SELECT group_concat(CASE WHEN substr(value, 1, 2) = '{{' AND substr(value, -2) = '}}' THEN '<span class="slot" data-slot="' || substr(value, 3, length(value) - 4) || '">(' || substr(value, 3, length(value) - 4) || ')</span>' ELSE value END, '' ORDER BY key) FROM json_each(全部の語('\{\{[^{}]*\}\}|[^{]+|\{', v ->> 'プロンプト'))) || '</pre></div>' h
  FROM 手順 WHERE ifnull(v ->> 'プロンプト', '') <> '';
CREATE VIEW 使い始め方 AS SELECT ifnull((SELECT h FROM 表 WHERE 表 = 'need' AND (SELECT j ->> '$.使い始め方.用意するもの' FROM 設定) IS NOT NULL), '')
  || (SELECT ifnull(group_concat(h, '' ORDER BY i), '') FROM (SELECT s.i, b.body, '<div class="step" data-step><h3><span class="num">' || (s.i + 1) || '</span><span>' || (SELECT h FROM 札 WHERE s = s.v ->> '題') || '</span></h3>' || CASE WHEN b.body <> '' THEN '<div class="step-body">' || b.body || '</div>' ELSE '' END || '</div>' h
    FROM 手順 s JOIN (SELECT i, ifnull((SELECT h FROM 図 WHERE 図.i = 手順.i), '') || CASE WHEN v ->> '値を入れる' THEN (SELECT h FROM 入力欄) ELSE '' END || ifnull((SELECT h FROM 指示 WHERE 指示.i = 手順.i), '') body FROM 手順) b ON b.i = s.i)) h;
-- 章: 頭の文は、設定にないときは出さない
CREATE VIEW 頭(章, h) AS SELECT 章, CASE WHEN ifnull(文, '') <> '' THEN '<p class="lead">' || (SELECT h FROM 札 WHERE s = 文) || '</p>' ELSE '' END FROM (
  SELECT '渡すもの' 章, j ->> '$.渡すもの.頭の文' 文 FROM 設定 UNION ALL SELECT '見本', j ->> '$.見本.頭の文' FROM 設定 UNION ALL SELECT '補足資料', j ->> '$.補足資料.頭の文' FROM 設定
  UNION ALL SELECT '使い始め方', j ->> '$.使い始め方.頭の文' FROM 設定 UNION ALL SELECT '注意' || e.key, e.value ->> '頭の文' FROM 設定, json_each(設定.j, '$.注意事項') e);
CREATE VIEW 注意の中身 AS SELECT c.key i, c.value ->> '章の題' 題, (SELECT h FROM 頭 WHERE 章 = '注意' || c.key) || CASE
  WHEN c.value ->> 'ツール' IS NOT NULL THEN (SELECT h FROM 表 WHERE 表 = 'tools' AND 鍵 = c.key)
  WHEN c.value ->> '箇条書き' IS NOT NULL THEN '<ul class="notes">' || (SELECT ifnull(group_concat('<li class="text">' || (SELECT h FROM 札 WHERE s = b.value) || '</li>', '' ORDER BY b.key), '') FROM json_each(c.value, '$.箇条書き') b) || '</ul>'
  ELSE (SELECT ifnull(group_concat('<div class="request" data-request><h3>' || (r.value ->> '見出し') || '</h3>' || (SELECT h FROM 表 WHERE 表 = 'request' AND 鍵 = c.key || '-' || r.key)
    || CASE WHEN r.value ->> '見本のパス' IS NOT NULL THEN '<ul class="attach">' || (SELECT ifnull(group_concat('<li><a href="' || (SELECT o FROM 道 WHERE s = (SELECT j ->> ('$.注意事項[' || c.key || '].お願い[' || r.key || '].見本のパス[' || p.key || ']') FROM 生)) || '" target="_blank" rel="noopener noreferrer" data-sample><span class="tag here">開く</span><span class="attach-path">' || p.value || '</span></a></li>', '' ORDER BY p.key), '') FROM json_each(r.value, '$.見本のパス') p) || '</ul>' ELSE '' END
    || '</div>', '' ORDER BY r.key), '') FROM json_each(c.value, '$.お願い') r) END h
  FROM 設定, json_each(設定.j, '$.注意事項') c;
CREATE VIEW 章(頁, 順, 題, h) AS
  SELECT 1, 1, j ->> '$.渡すもの.章の題', (SELECT h FROM 頭 WHERE 章 = '渡すもの') || (SELECT h FROM 渡すもの) FROM 設定
  UNION ALL SELECT 1, 2, j ->> '$.見本.章の題', (SELECT h FROM 頭 WHERE 章 = '見本') || (SELECT h FROM 見本表) FROM 設定 WHERE j ->> '見本' IS NOT NULL
  UNION ALL SELECT 1, 3, j ->> '$.補足資料.章の題', (SELECT h FROM 頭 WHERE 章 = '補足資料') || (SELECT h FROM 表 WHERE 表 = 'materials') FROM 設定 WHERE j ->> '補足資料' IS NOT NULL
  UNION ALL SELECT 1, 4, j ->> '$.使い始め方.章の題', (SELECT h FROM 頭 WHERE 章 = '使い始め方') || (SELECT h FROM 使い始め方) FROM 設定
  UNION ALL SELECT 2, i, 題, h FROM 注意の中身;
CREATE VIEW 頁(頁, 題, 前文) AS SELECT 1, 'お渡しするもの', '<p>' || (j ->> '一式の説明') || ifnull(j ->> '確かめた範囲の文', '') || '</p>' FROM 設定 UNION ALL SELECT 2, '注意事項', '' FROM 設定;
CREATE VIEW 本文 AS SELECT group_concat('<section class="page" id="page-' || p.頁 || '" data-page><h1>' || p.題 || '</h1>' || p.前文
  || (SELECT ifnull(group_concat('<section class="chapter" id="c' || p.頁 || '-' || n || '" data-chapter><h2>' || n || '. ' || (SELECT h FROM 札 WHERE s = 題) || '</h2>' || h || '</section>', char(10) ORDER BY n), '') FROM (SELECT 題, h, row_number() OVER (ORDER BY 順) n FROM 章 WHERE 章.頁 = p.頁))
  || '</section>', char(10) ORDER BY p.頁) h FROM 頁 p;
CREATE VIEW 脇 AS SELECT '<p class="kit">' || (j ->> '一式の名前') || '</p><p class="project">' || (j ->> 'プロジェクトの名前') || '</p>'
  || (SELECT group_concat('<a class="page-link" href="#page-' || 頁 || '"><b>' || 題 || '</b>' || CASE WHEN j ->> 'メニューの補足' IS NOT NULL THEN '<small>' || ifnull(j ->> ('$.メニューの補足.' || 題), 'undefined') || '</small>' ELSE '' END || '</a>', '' ORDER BY 頁) FROM 頁) h FROM 設定;
CREATE VIEW 素材(名, t) AS SELECT n.名, rtrim(全文(解く((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/' || n.名)), ' ' || char(9, 10, 13)) FROM (SELECT 'page-template.html' 名 UNION ALL SELECT 'skill-output.css' UNION ALL SELECT 'skill-output-theme.js' UNION ALL SELECT 'ui/copy.js') n;
-- ひな形の 5 か所は 1 回で入れる(設定の値の中の {{ }} は置き換えない)
CREATE VIEW 画面 AS SELECT (SELECT group_concat(CASE value
    WHEN '{{TITLE}}' THEN 'これだけお読みください - ' || (SELECT j ->> 'プロジェクトの名前' FROM 設定)
    WHEN '{{SIDE}}' THEN (SELECT h FROM 脇)
    WHEN '{{MAIN}}' THEN (SELECT h FROM 本文)
    WHEN '{{CSS}}' THEN (SELECT t FROM 素材 WHERE 名 = 'skill-output.css')
    WHEN '{{THEME_JS}}' THEN (SELECT t FROM 素材 WHERE 名 = 'skill-output-theme.js')
    WHEN '{{COPY_JS}}' THEN (SELECT t FROM 素材 WHERE 名 = 'ui/copy.js')
    ELSE value END, '' ORDER BY key) FROM 素材, json_each(全部の語('\{\{(?:TITLE|SIDE|MAIN|CSS|THEME_JS|COPY_JS)\}\}|[^{]+|\{', 素材.t)) WHERE 素材.名 = 'page-template.html') || char(10) h;
-- 理由の順: 引数、確かめの失敗、設定の外れ、assets/ を読めない、書く先のフォルダがない
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/render-page.sql" 設定:="<一式の設定のファイルのパス>" 一式:="<一式のフォルダのパス>" 出力:="<書く HTML のパス>" の形で実行する。', 2 FROM 引数 WHERE NOT ok
  UNION ALL SELECT '設定', 確かめ.理由, 次, 1 FROM 確かめ, 引数 WHERE ok
  UNION ALL SELECT 名, 'HTML を作れない(assets/' || 名 || ' を読めない)。', 'スキルのフォルダの assets/ のファイルを読めるかを確かめ、なければスキルを入れ直してから、もう一度頼む。', 1 FROM 素材, 引数 WHERE ok AND t IS NULL
  UNION ALL SELECT 先, 先 || ' を書けない(ENOENT)。', 先 || ' に書けるかを確かめてから、もう一度頼む。', 1 FROM 引数 WHERE ok AND NOT フォルダか(親(先));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', (SELECT h FROM 画面))) FROM 引数 WHERE NOT EXISTS(SELECT 1 FROM 問題)
  UNION ALL SELECT '表示', json_array('書いた: ' || 先) FROM 引数
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない({コード})。', '次', 先 || ' に書けるかを確かめてから、もう一度頼む。', '終了', 1) FROM 引数;
-- ■ 一式の設定.sql
-- 目的: 一式の設定のファイルの形と値を確かめ、外れを全件出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/一式の設定.sql 設定:=<一式の設定のファイル> 一式:=<一式のフォルダ>。まとめ.sql/render-page.sql は、この決まりを先に読む
-- 読むもの: 一式の設定、references/一式の設定.schema.json、一式のフォルダの中の名前(ファイルの中身は開かない。secrets の中は一覧しない)
-- 終了コード: 0 は外れなし。1 は外れがあるか、読めないか。2 は引数の誤り
-- 先に: まとめ.sql/PCのパス.sql
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 場 AS SELECT *, replace(実体(kit), '\', '/') AS 根, ltrim(全文(conf), char(65279)) AS 字 FROM (SELECT max(値) FILTER (WHERE 名前 = '設定') AS conf, max(値) FILTER (WHERE 名前 = '一式') AS kit, max(値) FILTER (WHERE 名前 = 'スキルのフォルダ') AS skill FROM 値);
CREATE TABLE 形 AS SELECT 形の外れ(skill || '/references/一式の設定.schema.json', conf) AS r, 読み解く(字) AS j FROM 場 WHERE ifnull(conf, '') <> '' AND フォルダか(根);
-- 形を確かめられないときの文は「理由:」と「ユーザーが次にすること:」を持つ
CREATE TABLE 止まった AS SELECT iif(案内, substr(m, 5, 案内 - 4), '一式の設定を確かめられない(' || m || ')。') AS 理由, iif(案内, substr(m, 案内 + 14), '一式の設定のファイルとスキルのフォルダを読めるかを確かめてから、もう一度頼む。') AS 次 FROM (SELECT m, iif(m GLOB '理由: *', instr(m, '。ユーザーが次にすること: '), 0) AS 案内 FROM (SELECT r ->> '$.lines[0]' AS m FROM 形 WHERE r ->> 'code' = 2 AND j IS NOT NULL));
-- 設定の値を、欄の場所(ptr)と、その 1 つ上の場所(親)を持つ行にする。形が違う設定でも、後の確かめが止まらない
CREATE TABLE 節 AS WITH 木 AS (SELECT t.* FROM 形, json_tree(j) t), 下(id, 親, k, ptr, type, v) AS (
  SELECT id, NULL, NULL, '', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT 木.id, ptr, key, ptr || '/' || key, 木.type, atom FROM 下 JOIN 木 ON 木.parent = 下.id) SELECT * FROM 下;
CREATE INDEX 節の場所 ON 節(ptr);
CREATE TABLE 外れ(順, 二, 場所, 起きたこと, 直し方);
INSERT INTO 外れ SELECT 0, e.key, NULL, e.value || CASE WHEN e.value GLOB '*: 値が * のどれでもない。*' THEN '(いまの値: ' || ifnull(指す(j, substr(e.value, 1, instr(e.value, ': ') - 1)), 'なし') || ')' ELSE '' END, NULL FROM 形, json_each(r, '$.lines') e WHERE r ->> 'code' = 1;
INSERT INTO 文 SELECT DISTINCT v FROM 節 WHERE type = 'text';
INSERT INTO 外れ SELECT 1, id, ptr, 'PC のパスがある', 'パスを、一式の中の相対パスか、受け取る側の場所を言う言葉にする' FROM 節 WHERE type = 'text' AND v IN (SELECT s FROM PCのパスがある);
-- 同じ名前が 2 つあると、どちらを指すかが決まらない欄
CREATE VIEW 名(組, i, ptr, v) AS SELECT CASE WHEN ptr GLOB '/見本/種類/*/名前' THEN '種類' WHEN ptr GLOB '/見本/列/*' THEN '列' ELSE '値' END, id, ptr, v FROM 節 WHERE type = 'text' AND (ptr GLOB '/見本/種類/*/名前' OR ptr GLOB '/見本/列/*' OR ptr GLOB '/入力する値/*/名前');
INSERT INTO 外れ SELECT CASE 組 WHEN '値' THEN 7 ELSE 2 END, i, ptr, '名前「' || v || '」が重なる', '名前を 1 つにする' FROM 名 a WHERE EXISTS(SELECT 1 FROM 名 b WHERE b.組 = a.組 AND b.v = a.v AND b.i < a.i);
CREATE VIEW 見本 AS SELECT s.id, s.ptr, (SELECT v FROM 節 WHERE ptr = s.ptr || '/種類') AS 種類, (SELECT v FROM 節 WHERE ptr = s.ptr || '/列') AS 列 FROM 節 s WHERE 親 = '/見本/項目';
INSERT INTO 外れ SELECT 3, id, ptr || '/種類', '見本の種類にない種類「' || 種類 || '」', '見本の種類に同じ名前を追加するか、種類を直す' FROM 見本 WHERE 種類 IS NOT NULL AND 種類 NOT IN (SELECT v FROM 名 WHERE 組 = '種類')
  UNION ALL SELECT 3, id, ptr || '/列', '見本に列があるのに欄がない', '列の並びにある列を書く' FROM 見本 WHERE 列 IS NULL AND EXISTS(SELECT 1 FROM 名 WHERE 組 = '列')
  UNION ALL SELECT 3, id, ptr || '/列', '列の並びにない列「' || 列 || '」', '列の並びに同じ名前を追加するか、列を直す' FROM 見本 WHERE 列 IS NOT NULL AND 列 NOT IN (SELECT v FROM 名 WHERE 組 = '列');
INSERT INTO 外れ SELECT 4, id, ptr, '章の中身が ' || n || ' つある', 'ツール、箇条書き、お願い のうち、ちょうど 1 つを書く' FROM (SELECT id, ptr, (SELECT count(*) FROM 節 b WHERE b.親 = a.ptr AND b.k IN ('ツール', '箇条書き', 'お願い')) AS n FROM 節 a WHERE 親 = '/注意事項') WHERE n <> 1;
-- 一式の中のパス。載せないものは、一式の中になくてもよいので、書き方だけを確かめる。Windows の区切りは、リンクの先がずれるので受け付けない
CREATE TABLE 道筋 AS SELECT id, ptr, rel, 誤り, 組 = 1 AND 誤り IS NULL AS 見る, 実体(根 || '/' || rel) AS 先 FROM (SELECT id, ptr, v AS rel, ptr NOT GLOB '/載せないもの/*' AS 組, CASE WHEN regexp('^[/\\]|^[A-Za-z]:[\\/]', v) THEN '絶対パス(' || CASE WHEN v IN (SELECT s FROM PCのパスがある) THEN '値は出さない' ELSE v END || ')' WHEN instr(v, '\') THEN '区切りに \ がある(' || v || ')' END AS 誤り
  FROM 節 WHERE type = 'text' AND v <> '' AND (ptr GLOB '/載せないもの/*' OR ptr GLOB '/渡すもの/項目/*/パス/*' OR ptr GLOB '/見本/項目/*/パス' OR ptr GLOB '/補足資料/項目/*/パス/*' OR ptr GLOB '/注意事項/*/お願い/*/見本のパス/*')), 場;
INSERT INTO 外れ SELECT 5, id, ptr, 誤り, CASE WHEN 誤り GLOB '絶対*' THEN '一式のフォルダからの相対パスにする' ELSE '区切りを / にする' END FROM 道筋 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 5, id, ptr, '指すファイルかフォルダがないか、読めない(' || rel || ')', '一式の中にある、読めるパスにする' FROM 道筋 WHERE 見る AND 先 IS NULL
  UNION ALL SELECT 5, id, ptr, '一式のフォルダ' || iif(先 = 根, 'そのもの', 'の外') || 'を指す(' || rel || ')', '一式の中に置いたものを指す' FROM (SELECT p.id, ptr, rel, replace(先, '\', '/') AS 先, 根 FROM 道筋 p, 場 WHERE 見る) WHERE 先 IS NOT NULL AND substr(先, 1, length(rtrim(根, '/')) + 1) <> rtrim(根, '/') || '/' OR 先 = 根;
-- 載っている名前。一式の中の名前と、同じ形にそろえて比べる(先頭の ./ と末尾の / を除き、濁点の表し方をそろえる)。一式の中に置いた設定と、リンクを通るパスの先の実体も、載っているとする
CREATE TABLE 載る AS SELECT DISTINCT NFC(rtrim(replace(道('', rel), '\', '/'), '/')) AS n FROM 道筋;
INSERT INTO 載る SELECT NFC(substr(p, length(rtrim(根, '/')) + 2)) FROM (SELECT replace(実体(根 || '/' || n), '\', '/') AS p FROM 場, 載る UNION SELECT replace(実体(conf), '\', '/') FROM 場), 場 WHERE substr(p, 1, length(rtrim(根, '/')) + 1) = rtrim(根, '/') || '/';
-- 一式のフォルダを、載っているパスの上のフォルダだけ下りて、1 段ずつ一覧する。リンクのフォルダはたどらず、パスワードを持つファイルの置き場(secrets)の中は一覧しない
CREATE TABLE 中 AS WITH RECURSIVE 歩(rel, 名, 通る, フォルダ, リンク) AS (SELECT '', '', 1, 1, 0 FROM 形 WHERE j IS NOT NULL
  UNION ALL SELECT rel || iif(rel = '', '', '/') || e.value, e.value, EXISTS(SELECT 1 FROM 載る WHERE substr(n, 1, length(NFC(rel || iif(rel = '', '', '/') || e.value)) + 1) = NFC(rel || iif(rel = '', '', '/') || e.value) || '/'), フォルダか(根 || '/' || rel || '/' || e.value), リンクか(根 || '/' || rel || '/' || e.value)
    FROM 歩, 場, json_each(CASE WHEN 通る AND フォルダ AND NOT リンク AND 名 <> 'secrets' AND NFC(rel) NOT IN (SELECT n FROM 載る) THEN 一覧(根 || '/' || rel, 0) ELSE '[]' END) e) SELECT * FROM 歩 WHERE rel <> '';
-- 読めないフォルダ: {"終了":1,"理由":"一式の設定に外れが 1 件ある({道}: フォルダを読めない({コード}))","次":"そのフォルダを読めるようにしてから、もう一度頼む。"}
INSERT INTO 外れ SELECT 6, rel, '/' || rel || '/', 'パスワードを持つファイルの置き場の、中のファイルだけが載っている', 'フォルダ ' || rel || '/ ごと載せる' FROM 中 WHERE 通る AND フォルダ AND NOT リンク AND 名 = 'secrets' AND NFC(rel) NOT IN (SELECT n FROM 載る)
  UNION ALL SELECT 6, rel, '/' || rel || iif(フォルダ AND NOT リンク, '/', ''), '一式のフォルダにあるのに、設定のどこにも載っていない', '渡すもの、見本、補足資料のパスに追加するか、載せないものに書く' FROM 中 WHERE NOT (通る AND (フォルダ OR リンク)) AND NFC(rel) NOT IN (SELECT n FROM 載る UNION SELECT NFC('これだけお読みください.html'));
CREATE VIEW 値の数 AS SELECT (SELECT count(*) FROM 節 WHERE 親 = '/入力する値') AS 値, (SELECT count(*) FROM 節 WHERE ptr GLOB '/使い始め方/手順/*/値を入れる' AND type = 'true') AS 手順;
INSERT INTO 外れ SELECT 8, 0, '/使い始め方/手順', '値を入れる手順が ' || 手順 || ' つある', iif(値, '値を入れる手順を、ちょうど 1 つにする', '入力する値がないので、値を入れる手順をなくす') FROM 値の数 WHERE 手順 <> (値 > 0);
CREATE VIEW 頼む文 AS SELECT id, ptr, v FROM 節 WHERE type = 'text' AND ptr GLOB '/使い始め方/手順/*/プロンプト';
CREATE TABLE 差し込み AS SELECT p.id, p.ptr, e.value AS 名 FROM 頼む文 p, json_each(全部の語('\{\{([^{}]*)\}\}', v)) e;
INSERT INTO 外れ SELECT 9, id, ptr, '宣言のない差し込み {{' || 名 || '}}', '入力する値に同じ名前を追加するか、差し込みを直す' FROM 差し込み WHERE 名 NOT IN (SELECT v FROM 名 WHERE 組 = '値')
  -- 対になった差し込みを除いても {{ か }} が残れば、閉じていない差し込みがある
  UNION ALL SELECT 9, id, ptr, '閉じていない差し込みがある', '{{値の名前}} の形にする' FROM 頼む文 WHERE regexp('\{\{|\}\}', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(v, '\{\{[^{}]*\}\}'))))
  -- < と > で囲んだ、日本語を含む書き方は、受け取る AI に値が伝わらない
  UNION ALL SELECT 9, 頼む文.id, ptr, '値が伝わらない書き方 ' || e.value, '{{値の名前}} の差し込みにする' FROM 頼む文, json_each(全部の語('<[^<>]*[\u3040-\u30ff\u3400-\u9fff][^<>]*>', v)) e;
INSERT INTO 外れ SELECT 10, i, 親(ptr), 'どのプロンプトも使わない値「' || v || '」', '宣言を消すか、プロンプトに差し込む' FROM 名 WHERE 組 = '値' AND v NOT IN (SELECT 名 FROM 差し込み);
-- 確かめの結果: 理由の行と、次にすること。設定か一式のフォルダを読めないときは、作り直すのでなく、パスを直してもらう
CREATE TABLE 確かめ AS SELECT 理由, 次, 全件 FROM 止まった LEFT JOIN (SELECT NULL AS 全件)
  UNION ALL SELECT '一式の設定に外れが 1 件ある(' || w || ')', '理由の行の「直し方:」のとおりに確かめてから、もう一度頼む。', w FROM (SELECT CASE WHEN 根 IS NULL THEN '一式のフォルダ ' || kit || ' がないか、読めない。直し方: 一式のフォルダのパスを確かめる' WHEN NOT フォルダか(根) THEN '一式のフォルダ ' || kit || ' がフォルダでない。直し方: 一式のフォルダのパスを確かめる'
    WHEN 読み解く(字) IS NULL THEN '一式の設定のファイル ' || conf || ' を JSON として読めない。直し方: パスと JSON の書き方を確かめる' END AS w FROM 場 WHERE conf <> '' AND kit <> '') WHERE w IS NOT NULL
  UNION ALL SELECT '一式の設定に外れが ' || count(*) || ' 件ある(' || group_concat(文, ' / ' ORDER BY 順, 二) || ')', '外れの欄の正しい値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。', group_concat(文, char(10) ORDER BY 順, 二)
    FROM (SELECT 順, 二, ifnull(場所 || ': ', '') || 起きたこと || ifnull('。直し方: ' || 直し方, '') AS 文 FROM 外れ) WHERE NOT EXISTS(SELECT 1 FROM 止まった) HAVING count(*);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/一式の設定.sql" 設定:="<一式の設定のファイルのパス>" 一式:="<一式のフォルダのパス>" の形で実行する。', 2 FROM 場 WHERE ifnull(conf, '') = '' OR ifnull(kit, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT '設定', ifnull(全件 || char(10), '') || '理由: ' || 理由 || char(10) || 'ユーザーが次にすること: ' || 次, NULL, 1 FROM 確かめ;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('一式の設定の形と値: 合格');
-- ■ 置いた説明の確かめ.sql
-- 一式のフォルダに置いた説明の HTML が、確かめに合格した HTML と同じ中身か。値: 元=<確かめた HTML> 一式=<一式のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('元'), ('一式');
CREATE TABLE 道(順 INTEGER, p TEXT);
INSERT INTO 道 SELECT 1, rtrim(値, '/') || '/これだけお読みください.html' FROM 値 WHERE 名前 = '一式';
INSERT INTO 道 SELECT 2, 値 FROM 値 WHERE 名前 = '元';
CREATE TABLE 読み AS SELECT 順, p, ハッシュ(p) h FROM 道;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT * FROM (SELECT '置いた説明の HTML の中身', p || ' を読めない(' || CASE WHEN NOT 在るか(p) THEN 'ENOENT' WHEN フォルダか(p) THEN 'EISDIR' ELSE 'EACCES' END || ')。',
  p || ' があるかと、読めるかを確かめてから、もう一度頼む。', 1 FROM 読み WHERE h IS NULL ORDER BY 順 LIMIT 1)
UNION ALL SELECT '置いた説明の HTML の中身', a.p || ' の中身が、確かめに合格した HTML と違う。', '一式のフォルダに書くほかの処理がないかを確かめてから、もう一度頼む。', 1
  FROM 読み a, 読み b WHERE a.順 = 1 AND b.順 = 2 AND a.h <> b.h;
CREATE VIEW 知らせ AS SELECT '置いた説明の HTML の中身: 合格' AS 文;
-- ■ 説明の確かめ.sql
-- 目的: 作った説明の HTML の、ページと章、リンクの先、コピーのボタン、外部の読み込み、PC のパス、幅 375px と 1280px の横のはみ出しを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/説明の確かめ.sql --事実 幅を測る.mjs ページ:=<確かめる HTML> 一式:=<一式のフォルダ> [自分で:=--user](ユーザーが自分のターミナルで実行するときに付ける。最後に全体の結果の行を出し、ブラウザを起動できないときも 1 で終わる)
-- 終了コード: 0 は全項目が合格。1 は不合格の項目があるか、HTML か一式のフォルダを読めない。2 は引数の誤り。5 は、自分で がないときに、ブラウザを起動できず、幅だけを確かめられなかった。126 は、起動したブラウザが途中で終わり、幅だけを確かめられなかった。127 は、ブラウザの本体がない
-- 先に: まとめ.sql/PCのパス.sql
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 場 AS SELECT *, 実体(kit) AS 根, 全文(page) AS html FROM (SELECT ifnull(max(値) FILTER (WHERE 名前 = 'ページ'), '') AS page, ifnull(max(値) FILTER (WHERE 名前 = '一式'), '') AS kit, ifnull(max(値) FILTER (WHERE 名前 = '自分で'), '') AS 自分, count(*) FILTER (WHERE 名前 = '余り') AS 余り FROM 値);
-- script と style の中の文字を、タグと数え間違えないように除いた字。小 は、タグの名前の大小を区別しないで比べるための字
CREATE TABLE 印 AS SELECT m, lower(m) AS 小 FROM (SELECT group_concat(value, '' ORDER BY key) AS m FROM 場, json_each(分ける(html, '<[sS][cC][rR][iI][pP][tT]\b[\s\S]*?<\/[sS][cC][rR][iI][pP][tT]>|<[sS][tT][yY][lL][eE]\b[\s\S]*?<\/[sS][tT][yY][lL][eE]>')));
CREATE TABLE 外れ(項, 順, 文);
CREATE VIEW 頁 AS SELECT count(*) AS 数, group_concat(n, ' と ' ORDER BY key) AS 章, min(n) AS 少 FROM (SELECT key, json_array_length(全部の語('<section class="chapter" [^>]*data-chapter>', value)) AS n FROM 印, json_each(分ける(m, '<section class="page" [^>]*data-page>')) WHERE key > 0);
INSERT INTO 外れ SELECT 1, 0, 'ページ ' || 数 || '、ページごとの章 ' || ifnull(章, 0) FROM 頁 WHERE 数 <> 2 OR 少 = 0;
-- 受け取る人が開けないリンクを残さないため、すべてのリンクの先を取り出して、一式の中にあるかを見る。先の %XX は字に戻す(戻せない % があるときは NULL)
CREATE TABLE 先 AS SELECT i, tag, t, CASE WHEN EXISTS(SELECT 1 FROM json_each(p) WHERE value = '%') THEN NULL ELSE ifnull((SELECT group_concat(iif(substr(value, 1, 1) = '%', CAST(unhex(replace(value, '%', '')) AS TEXT), value), '' ORDER BY key) FROM json_each(p)), '') END AS 道 FROM (
  SELECT i, tag, t, 全部の語('(?:%[0-9A-Fa-f]{2})+|[^%]+|%', t) AS p FROM (SELECT e.key AS i, e.value AS tag, 全部の語('<a\b[^>]*\bhref="([^"]*)"[^>]*>', e.value) ->> 0 AS t FROM 印, json_each(全部の語('<a\b[^>]*\bhref="[^"]*"[^>]*>', m)) e) WHERE t NOT GLOB '#*' AND t NOT GLOB 'https://*');
INSERT INTO 外れ SELECT 2, i * 2, t || CASE WHEN 道 IS NULL THEN ' の先を読めない(% の書き方が違う)' WHEN r IS NULL THEN ' の先が一式の中にないか、読めない' ELSE ' の先が一式の中にない' END FROM (SELECT i, t, 道, 根, 実体(つなぐ(根, 道)) AS r FROM 先, 場) WHERE 道 IS NULL OR r IS NULL OR (r <> 根 AND substr(r, 1, length(根) + 1) NOT IN (根 || '/', 根 || '\'))
  -- 見本を開いても説明のページが残り、開いた先から元のページを操作されないように、新しいタブの指定と noopener の両方を見る
  UNION ALL SELECT 2, i * 2 + 1, t || ' に新しいタブで開く指定がない' FROM 先 WHERE NOT (tag GLOB '*target="_blank"*' AND regexp('rel="[^"]*noopener', tag));
-- コピーできないプロンプトを見つけるため、プロンプトの欄とコピーのボタンの数を比べる
INSERT INTO 外れ SELECT 3, 0, 'プロンプト ' || a || '、ボタン ' || b FROM (SELECT json_array_length(全部の語('<pre id="prompt-\d+">', html)) AS a, json_array_length(全部の語('data-copy="prompt-\d+"', html)) AS b FROM 場 WHERE html IS NOT NULL) WHERE a <> b;
-- 渡した先は通信できないことがあり、1 枚だけで開けるようにするため、外のファイルを読み込むタグを見つける。CSS は、本文の説明の文と間違えないように、style の中と style 属性の値だけを見る
INSERT INTO 外れ SELECT 4, column1, '外のファイルを読むタグがある(' || column2 || ')' FROM (VALUES (1, '<script\b[^>]*\bsrc='), (2, '<link\b'), (3, '<(img|iframe|video|audio|source|embed|object)\b')), 印 WHERE regexp(column2, 小)
  UNION ALL SELECT 4, 4, 'CSS が外のファイルを読む' FROM 場, 印 WHERE regexp('@import|url\(\s*["'']?(https?:)?\/\/', (SELECT group_concat(value, char(10)) FROM (SELECT value FROM json_each(全部の語('<style\b[^>]*>([\s\S]*?)<\/style>', lower(html))) UNION ALL SELECT value FROM json_each(全部の語('<[^>]*\sstyle="([^"]*)"', 小)))));
-- 一式の中の home/ や tmp/ を指すリンク「./home/」を PC のパスと間違えないように、リンクの頭の ./ を除く
INSERT INTO 文 SELECT replace(html, 'href="./', 'href="') FROM 場 WHERE html IS NOT NULL;
INSERT INTO 外れ SELECT 5, 0, 'PC のパスがある' FROM PCのパスがある;
-- 幅: 事実の 幅 は {測った: [{幅, 画面, 送り幅, 表示幅, 右端}]} か {止まった: 'ない' | '起動' | '途中', 文}
CREATE TABLE 幅 AS SELECT 中身 AS j, 中身 ->> '止まった' AS 止 FROM ファイル WHERE 名前 = '幅';
CREATE TABLE 項目 AS SELECT column1 AS 項, column2 AS 名, column3 AS 幅 FROM (VALUES (1, '2 つのページのどちらにも章がある', 0), (2, '見本と補足資料のリンクの先', 0), (3, 'プロンプトのコピーのボタン', 0), (4, '外のファイルと通信を使わない', 0), (5, 'PC のパスがない', 0), (6, '幅 375px で横にはみ出さない', 375), (7, '幅 1280px で横にはみ出さない', 1280));
-- はみ出しは、スクロールできる幅の超えと、要素の右端の超え(整数に切り上げる)の大きい方。小数の幅の丸めの差を数えないように、右端は 0.5px を足して比べる
CREATE VIEW はみ出し AS SELECT key, 測った幅, 画面, max(送 - 表, iif(右 > 表 + 0.5, CAST(右 - 表 AS INTEGER) + (右 - 表 > CAST(右 - 表 AS INTEGER)), 0)) AS px
  FROM (SELECT e.key AS key, e.value ->> '幅' AS 測った幅, e.value ->> '画面' AS 画面, e.value ->> '送り幅' AS 送, e.value ->> '表示幅' AS 表, e.value ->> '右端' AS 右 FROM 幅, json_each(j, '$.測った') e);
INSERT INTO 外れ SELECT 項, key, 画面 || ' が ' || px || 'px はみ出す' FROM はみ出し JOIN 項目 ON 項目.幅 = 測った幅 WHERE px > 0
  UNION ALL SELECT 項, 0, '確かめられなかった: ' || CASE 止 WHEN '起動' THEN 'ブラウザを起動できない(' || (j ->> '文') || ')' ELSE j ->> '文' END FROM 幅, 項目 WHERE 止 IS NOT NULL AND 止 <> 'ない' AND 項 > 5;
CREATE TABLE 結果 AS SELECT 項, 名, group_concat(文, '、' ORDER BY 順) AS 文, count(文) AS n FROM 項目 LEFT JOIN 外れ USING (項) GROUP BY 項;
-- 不合格の原因ごとに直し方が違うので、当たる原因の直し方をすべて並べる。中止すると確かめる HTML も消えるので、HTML が残る終了コード 5 のとき(頼む)だけ、同じコマンドの実行を案内する
CREATE VIEW まとめ AS SELECT *, 不 > 0 AND 静 = 0 AND 止 = '起動' AND 自分 = '' AS 頼む FROM (SELECT 自分, (SELECT 止 FROM 幅) AS 止, (SELECT count(*) FROM 結果 WHERE n) AS 不, (SELECT count(*) FROM 外れ WHERE 項 < 6) AS 静,
  (SELECT count(*) FROM 外れ WHERE 項 < 6 AND NOT (項 = 2 AND 文 GLOB '* の先を読めない(*')) + (SELECT count(*) FROM 外れ WHERE 項 > 5 AND (SELECT 止 FROM 幅) IS NULL) AS 値の外れ, EXISTS(SELECT 1 FROM 外れ WHERE 項 = 2 AND 文 GLOB '*読めない*') AS 読めない FROM 場);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/説明の確かめ.sql" --事実 幅を測る.mjs ページ:="<確かめる HTML のパス>" 一式:="<一式のフォルダのパス>" [自分で:=--user] の形で実行する。', 2 FROM 場 WHERE page = '' OR kit = '' OR 余り OR 自分 NOT IN ('', '--user')
  UNION ALL SELECT page, 'HTML を確かめられない(' || iif(html IS NULL, page, kit) || ' を読めない)。', 'HTML と一式のフォルダを読めるかを確かめてから、もう一度頼む。', 1 FROM 場 WHERE html IS NULL OR 根 IS NULL
  -- 入れたあとに同じ確かめを流し直すので、ほかの項目の結果を出さずに止まる
  UNION ALL SELECT 'chromium', 'ない物: playwright の Chromium', 'step 1-2 へ進む。ユーザーに 1 回だけ聞き、答えを受けてから、この step を続ける。', 127 FROM 幅 WHERE 止 = 'ない';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array((SELECT group_concat('- ' || 名 || ': ' || CASE WHEN n = 0 THEN '合格' WHEN 項 > 5 AND 止 = '起動' THEN 文 ELSE '不合格(' || 文 || ')' END, char(10) ORDER BY 項) FROM 結果) || iif(自分 = '', '', char(10) || '結果: ' || iif(不, 不 || ' 件の不合格がある', 'すべて合格'))) FROM まとめ
  UNION ALL SELECT '後で中止', json_object('終了', CASE WHEN 頼む THEN 5 WHEN 止 = '途中' AND 静 = 0 THEN 126 ELSE 1 END, '理由', '作った HTML の確かめに ' || 不 || ' 件の不合格がある(' || (SELECT group_concat(名 || ': ' || 文, ' / ' ORDER BY 項) FROM 結果 WHERE n) || ')', '次', CASE WHEN 頼む THEN '同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する。'
    ELSE iif(値の外れ, '不合格の項目が指す値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。', '') || iif(読めない, '一式のフォルダの、リンクの先のファイルを読めるかを確かめてから、もう一度頼む。', '')
      || CASE WHEN 止 IS NOT NULL AND 静 THEN '幅は、そのときに確かめ直す。' WHEN 止 IS NOT NULL THEN '理由の行が示す、ブラウザの止まった原因を除いてから、もう一度頼む。' ELSE '' END END) FROM まとめ WHERE 不;
