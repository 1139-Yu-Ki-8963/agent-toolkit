-- 目的: 作った説明の HTML の、ページと章、リンクの先、コピーのボタン、外部の読み込み、PC のパス、幅 375px と 1280px の横のはみ出しを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/説明の確かめ.sql --事実 幅を測る.mjs ページ:=<確かめる HTML> 一式:=<一式のフォルダ> [自分で:=--user](ユーザーが自分のターミナルで実行するときに付ける。最後に全体の結果の行を出し、ブラウザを起動できないときも 1 で終わる)
-- 終了コード: 0 は全項目が合格。1 は不合格の項目があるか、HTML か一式のフォルダを読めない。2 は引数の誤り。5 は、自分で がないときに、ブラウザを起動できず、幅だけを確かめられなかった。126 は、起動したブラウザが途中で終わり、幅だけを確かめられなかった。127 は、ブラウザの本体がない
-- 先に: PCのパス.sql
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
  SELECT '引数', '引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/説明の確かめ.sql" --事実 幅を測る.mjs ページ:="<確かめる HTML のパス>" 一式:="<一式のフォルダのパス>" [自分で:=--user] の形で実行する。', 2 FROM 場 WHERE page = '' OR kit = '' OR 余り OR 自分 NOT IN ('', '--user')
  UNION ALL SELECT page, 'HTML を確かめられない(' || iif(html IS NULL, page, kit) || ' を読めない)。', 'HTML と一式のフォルダを読めるかを確かめてから、もう一度頼む。', 1 FROM 場 WHERE html IS NULL OR 根 IS NULL
  -- 入れたあとに同じ確かめを流し直すので、ほかの項目の結果を出さずに止まる
  UNION ALL SELECT 'chromium', 'ない物: playwright の Chromium', 'step 1-2 へ進む。ユーザーに 1 回だけ聞き、答えを受けてから、この step を続ける。', 127 FROM 幅 WHERE 止 = 'ない';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array((SELECT group_concat('- ' || 名 || ': ' || CASE WHEN n = 0 THEN '合格' WHEN 項 > 5 AND 止 = '起動' THEN 文 ELSE '不合格(' || 文 || ')' END, char(10) ORDER BY 項) FROM 結果) || iif(自分 = '', '', char(10) || '結果: ' || iif(不, 不 || ' 件の不合格がある', 'すべて合格'))) FROM まとめ
  UNION ALL SELECT '後で中止', json_object('終了', CASE WHEN 頼む THEN 5 WHEN 止 = '途中' AND 静 = 0 THEN 126 ELSE 1 END, '理由', '作った HTML の確かめに ' || 不 || ' 件の不合格がある(' || (SELECT group_concat(名 || ': ' || 文, ' / ' ORDER BY 項) FROM 結果 WHERE n) || ')', '次', CASE WHEN 頼む THEN '同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する。'
    ELSE iif(値の外れ, '不合格の項目が指す値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。', '') || iif(読めない, '一式のフォルダの、リンクの先のファイルを読めるかを確かめてから、もう一度頼む。', '')
      || CASE WHEN 止 IS NOT NULL AND 静 THEN '幅は、そのときに確かめ直す。' WHEN 止 IS NOT NULL THEN '理由の行が示す、ブラウザの止まった原因を除いてから、もう一度頼む。' ELSE '' END END) FROM まとめ WHERE 不;
