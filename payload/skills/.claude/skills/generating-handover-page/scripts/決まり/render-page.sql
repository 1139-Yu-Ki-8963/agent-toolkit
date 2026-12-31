-- 目的: 一式の設定の値をひな形(assets/page-template.html)に入れて、説明の HTML を作る
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/render-page.sql 設定:="<一式の設定のファイル>" 一式:="<一式のフォルダ>" 出力:="<書く HTML>"
-- 読むもの: 一式の設定(先に読む 一式の設定.sql が確かめる)、assets/ の page-template.html と skill-output.css と skill-output-theme.js
-- 終了コード: 0 は書いた。1 は設定に外れがあるか、設定を確かめられない(Ajv を読めないときを含む)か、HTML を作れないか書けない。2 は引数の誤り
-- 先に: PCのパス.sql
-- 先に: 一式の設定.sql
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
CREATE VIEW 素材(名, t) AS SELECT n.名, rtrim(全文(解く((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/' || n.名)), ' ' || char(9, 10, 13)) FROM (SELECT 'page-template.html' 名 UNION ALL SELECT 'skill-output.css' UNION ALL SELECT 'skill-output-theme.js') n;
-- ひな形の 5 か所は 1 回で入れる(設定の値の中の {{ }} は置き換えない)
CREATE VIEW 画面 AS SELECT (SELECT group_concat(CASE value
    WHEN '{{TITLE}}' THEN 'これだけお読みください - ' || (SELECT j ->> 'プロジェクトの名前' FROM 設定)
    WHEN '{{SIDE}}' THEN (SELECT h FROM 脇)
    WHEN '{{MAIN}}' THEN (SELECT h FROM 本文)
    WHEN '{{CSS}}' THEN (SELECT t FROM 素材 WHERE 名 = 'skill-output.css')
    WHEN '{{THEME_JS}}' THEN (SELECT t FROM 素材 WHERE 名 = 'skill-output-theme.js')
    ELSE value END, '' ORDER BY key) FROM 素材, json_each(全部の語('\{\{(?:TITLE|SIDE|MAIN|CSS|THEME_JS)\}\}|[^{]+|\{', 素材.t)) WHERE 素材.名 = 'page-template.html') || char(10) h;
-- 理由の順: 引数、確かめの失敗、設定の外れ、assets/ を読めない、書く先のフォルダがない
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/render-page.sql" 設定:="<一式の設定のファイルのパス>" 一式:="<一式のフォルダのパス>" 出力:="<書く HTML のパス>" の形で実行する。', 2 FROM 引数 WHERE NOT ok
  UNION ALL SELECT '設定', 確かめ.理由, 次, 1 FROM 確かめ, 引数 WHERE ok
  UNION ALL SELECT 名, 'HTML を作れない(assets/' || 名 || ' を読めない)。', 'スキルのフォルダの assets/ のファイルを読めるかを確かめ、なければスキルを入れ直してから、もう一度頼む。', 1 FROM 素材, 引数 WHERE ok AND t IS NULL
  UNION ALL SELECT 先, 先 || ' を書けない(ENOENT)。', 先 || ' に書けるかを確かめてから、もう一度頼む。', 1 FROM 引数 WHERE ok AND NOT フォルダか(親(先));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', (SELECT h FROM 画面))) FROM 引数 WHERE NOT EXISTS(SELECT 1 FROM 問題)
  UNION ALL SELECT '表示', json_array('書いた: ' || 先) FROM 引数
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない({コード})。', '次', 先 || ' に書けるかを確かめてから、もう一度頼む。', '終了', 1) FROM 引数;
