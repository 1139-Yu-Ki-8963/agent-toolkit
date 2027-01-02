-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ assemble-part.sql
-- 置き場、行の表、シナリオの案などの JSON を、write-scenarios-json.js が読む部分の JSON 1 つに束ねる。部分の番号が 1 のときは 置き場.json から、束の番号のときは、その束の行の下書きと行の表から、束のあとの番号のときは、数えた流れ、シナリオの案、覆うべきもの、指摘から作る。束のあとの部分は、シナリオの案と数える流れが 1 対 1 で合うことを確かめ、欄 種類、区分、出典の区分を、数えた流れから入れる。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/assemble-part.sql" 一時:=<一時フォルダ> 番号:=<部分の番号(1 以上の整数)>
-- 書いた直後の形の確かめは、呼ぶ側が shared/確かめる.mjs 形 ../references/部分の形.schema.json で行う
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v0 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS dir, 数((SELECT 値 FROM 値 WHERE 名前 = '番号')) AS n, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW v AS SELECT dir, CAST(n AS INTEGER) AS n, rtrim(dir, '/') || '/' AS d, (dir <> '' AND NOT 余り AND ifnull(n >= 1 AND n = CAST(n AS INTEGER), 0)) AS 引数可 FROM v0;
CREATE VIEW 種類 AS SELECT *, CASE WHEN n = 1 THEN 1 WHEN 在るか(d || '束-' || n || '-行の下書き.json') THEN 2 ELSE 3 END AS k FROM v WHERE 引数可;
-- 要るファイル(順は読む順)
CREATE VIEW 要る(順, 名) AS
  SELECT 1, '置き場.json' FROM 種類 WHERE k = 1
  UNION ALL SELECT 1, '束-' || n || '-行の下書き.json' FROM 種類 WHERE k = 2
  UNION ALL SELECT 2, '束-' || n || '-行の表.json' FROM 種類 WHERE k = 2
  UNION ALL SELECT 1, 'シナリオの案.json' FROM 種類 WHERE k = 3
  UNION ALL SELECT 2, '数えた流れ.json' FROM 種類 WHERE k = 3;
CREATE VIEW 後で要る(順, 名) AS
  SELECT 1, '覆うべきもの.json' FROM 種類 WHERE k = 3
  UNION ALL SELECT 2, '指摘.json' FROM 種類 WHERE k = 3 AND 在るか(d || '指摘.json');
CREATE VIEW p AS SELECT 読み解く(全文(d || '置き場.json')) AS j FROM 種類 WHERE k = 1;
CREATE VIEW 束 AS SELECT 読み解く(全文(d || '束-' || n || '-行の下書き.json')) AS draft, 読み解く(全文(d || '束-' || n || '-行の表.json')) AS tbl FROM 種類 WHERE k = 2;
CREATE VIEW m AS SELECT 読み解く(全文(d || 'シナリオの案.json')) AS sc, 読み解く(全文(d || '数えた流れ.json')) AS ct,
  読み解く(全文(d || '覆うべきもの.json')) AS cov, 読み解く(全文(d || '指摘.json')) AS fd FROM 種類 WHERE k = 3;
-- 1 の部分
CREATE VIEW 見出し行(i, ファイル, 見出し, 行の範囲, 情報) AS
  SELECT c.key, c.value -> '$.ファイル', c.value ->> '$.見出し', c.value -> '$.行の範囲', c.value ->> '$.情報' FROM p, json_each(p.j, '$.確定した置き場') c
  WHERE NOT EXISTS(SELECT 1 FROM json_each(p.j, '$.テストケースで読む情報') t WHERE t.value = c.value ->> '$.情報');
CREATE VIEW 分け方(j) AS SELECT json_group_array(json(行)) FROM (
  SELECT (SELECT json_group_object(k, json(val)) FROM (
      SELECT 'ファイル' AS k, ファイル AS val UNION ALL SELECT '見出し', json_quote(ifnull(nullif(見出し, ''), '(見出しの前)'))
      UNION ALL SELECT '行の範囲', 行の範囲 UNION ALL SELECT '分け方', json_quote('範囲')
      UNION ALL SELECT '決め手になった文', json_quote('入力の定義の「' || 情報 || '」の置き場')) WHERE val IS NOT NULL) AS 行
  FROM 見出し行 a WHERE i = (SELECT min(i) FROM 見出し行 b WHERE b.ファイル IS a.ファイル AND b.行の範囲 IS a.行の範囲) ORDER BY i);
CREATE VIEW 部分1(j) AS SELECT json_group_object(k, json(val)) FROM (
  SELECT '入力の定義' AS k, j -> '$.入力の定義' AS val FROM p
  UNION ALL SELECT 'パスの中の値', j -> '$.パスの中の値' FROM p
  UNION ALL SELECT '確定した置き場', j -> '$.確定した置き場' FROM p
  UNION ALL SELECT 'テストの決めごと', j -> '$.テストの決めごと' FROM p
  UNION ALL SELECT '見つからない資料', j -> '$.見つからない資料' FROM p
  UNION ALL SELECT '読んだ範囲', CASE WHEN j -> '$.読んだファイル' IS NULL THEN json_object('候補', json_array()) ELSE json_object('ファイル', json(j -> '$.読んだファイル'), '候補', json_array()) END FROM p
  UNION ALL SELECT '見出しの分け方', (SELECT j FROM 分け方) FROM p
  UNION ALL SELECT '情報の項目の対応', j -> '$.情報の項目の対応' FROM p
  UNION ALL SELECT '情報の項目の指摘', j -> '$.情報の項目の指摘' FROM p
) WHERE val IS NOT NULL;
-- 束の部分。読んだファイルは下書きから、行の表は確かめに合った表から取る
CREATE VIEW 表の行(j) AS SELECT json_group_array(json(行)) FROM (
  SELECT (SELECT json_group_object(k, json(val)) FROM (
      SELECT 'ファイル' AS k, r.value -> '$.ファイル' AS val UNION ALL SELECT '行番号', r.value -> '$.行番号'
      UNION ALL SELECT '原文', r.value -> '$.原文' UNION ALL SELECT '分類', r.value -> '$.分類') WHERE val IS NOT NULL) AS 行
  FROM 束, json_each(束.tbl, '$.行') r ORDER BY r.key);
CREATE VIEW 部分2(j) AS SELECT json_object('読んだ範囲', json(CASE WHEN draft -> '$.ファイル' IS NULL
    THEN json_object('候補', json_array(), '行の表', json((SELECT j FROM 表の行)))
    ELSE json_object('ファイル', json(draft -> '$.ファイル'), '候補', json_array(), '行の表', json((SELECT j FROM 表の行))) END)) FROM 束;
-- まとめの部分
CREATE VIEW 流れ(i, 番号, f) AS SELECT x.key, x.value ->> '$.番号', x.value FROM m, json_each(m.ct, '$.数えた流れ') x;
CREATE VIEW 案(i, 番号, 名, s) AS SELECT x.key, x.value ->> '$.流れの番号', x.value ->> '$.名前', x.value FROM m, json_each(m.sc, '$.シナリオ') x;
CREATE VIEW 合わない(組, i, 行) AS
  SELECT 1, a.i, CASE
    WHEN f.f IS NULL THEN 'シナリオ ' || a.名 || ' の流れの番号 ' || a.番号 || ' が、数えた流れに無い'
    WHEN NOT ifnull(f.f ->> '$.数える', 0) THEN 'シナリオ ' || a.名 || ' は、数えない流れ ' || f.番号 || '(' || (f.f ->> '$.流れ') || ': ' || (f.f ->> '$.理由') || ')を指す'
    WHEN EXISTS(SELECT 1 FROM 案 b WHERE b.i < a.i AND b.番号 = a.番号) THEN '流れ ' || f.番号 || '(' || (f.f ->> '$.流れ') || ')を指すシナリオが 2 件以上ある' END
  FROM 案 a LEFT JOIN 流れ f ON f.番号 = a.番号
  UNION ALL SELECT 2, i, '数える流れ ' || 番号 || '(' || (f ->> '$.流れ') || ')のシナリオが無い' FROM 流れ WHERE ifnull(f ->> '$.数える', 0) AND 番号 NOT IN (SELECT 番号 FROM 案 WHERE 番号 IS NOT NULL);
CREATE VIEW キー(k) AS SELECT x.value ->> '$.key' FROM m, json_each(m.cov, '$.覆うべきもの') x;
CREATE VIEW ないキー(組, i, j, 行) AS
  SELECT 1, a.i, c.key, 'シナリオ ' || a.名 || ' の覆う: ' || c.value FROM 案 a, json_each(a.s, '$.覆う') c WHERE c.value NOT IN (SELECT k FROM キー WHERE k IS NOT NULL)
  UNION ALL SELECT 2, r.key, 0, '足りない箇所の対象: ' || (r.value ->> '$.対象') FROM m, json_each(m.cov, '$.足りない箇所') r WHERE NOT EXISTS(SELECT 1 FROM キー WHERE k IS r.value ->> '$.対象');
-- 流れの出典は、シナリオの出典にも持たせる(流れの表で持った条件の表の行が、シナリオで落ちないようにする)
CREATE VIEW 出典(i, 組, n, x) AS
  SELECT a.i, 1, e.key, e.value FROM 案 a, json_each(a.s, '$.出典') e
  UNION ALL SELECT a.i, 2, e.key, e.value FROM 案 a JOIN 流れ f ON f.番号 = a.番号, json_each(f.f, '$.出典') e
  WHERE NOT EXISTS(SELECT 1 FROM json_each(a.s, '$.出典') y WHERE y.value -> '$.ファイル' IS e.value -> '$.ファイル' AND y.value -> '$.行の範囲' IS e.value -> '$.行の範囲');
CREATE VIEW 出るシナリオ(i, j) AS
  SELECT a.i, CASE WHEN ifnull(f.f ->> '$.区分', '') IN ('', 0) THEN json_set(t.t, '$.出典の区分', json(ifnull(f.f -> '$.出どころ', 'null')))
    ELSE json_set(t.t, '$.区分', json(f.f -> '$.区分'), '$.出典の区分', json(ifnull(f.f -> '$.出どころ', 'null'))) END
  FROM 案 a JOIN 流れ f ON f.番号 = a.番号
  JOIN (SELECT a2.i, json_set(a2.s, '$.出典', json((SELECT json_group_array(json(x)) FROM (SELECT x FROM 出典 WHERE 出典.i = a2.i ORDER BY 組, n))),
      '$.種類', json(ifnull((SELECT f2.f -> '$.種類' FROM 流れ f2 WHERE f2.番号 = a2.番号), 'null'))) AS t FROM 案 a2) t ON t.i = a.i;
CREATE VIEW 部分3(j) AS SELECT json_group_object(k, json(val)) FROM (
  SELECT '確かめる範囲' AS k, ct -> '$.確かめる範囲' AS val FROM m
  UNION ALL SELECT '数えた流れ', (SELECT json_group_array(json(g)) FROM (SELECT json_remove(f, '$.出どころ', '$.シナリオ') AS g FROM 流れ ORDER BY i)) FROM m
  UNION ALL SELECT '覆うべきもの', cov -> '$.覆うべきもの' FROM m
  UNION ALL SELECT 'シナリオ', (SELECT json_group_array(json(j)) FROM (SELECT j FROM 出るシナリオ ORDER BY i)) FROM m
  UNION ALL SELECT '仮に決めた点', ifnull(nullif(sc -> '$.仮に決めた点', 'null'), '[]') FROM m
  UNION ALL SELECT '足りない箇所', ifnull(nullif(cov -> '$.足りない箇所', 'null'), '[]') FROM m
  UNION ALL SELECT '指摘', (SELECT json_group_array(CASE WHEN type IN ('object', 'array') THEN json(value) ELSE value END) FROM (
      SELECT 1 AS 組, key, type, value FROM m, json_each(ifnull(m.fd, '{}'), '$.指摘')
      UNION ALL SELECT 2, key, type, value FROM m, json_each(m.ct, '$.指摘') ORDER BY 1, 2)) FROM m
) WHERE val IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/assemble-part.sql" 一時:=<一時フォルダのパス> 番号:=<部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM v WHERE NOT 引数可
  UNION ALL SELECT 名, 名 || ' を JSON として読めない', '前の step の結果の JSON があるかを確かめてから、もう一度実行する', 1 FROM (SELECT 名, d FROM 要る, v ORDER BY 順) WHERE 読み解く(全文(d || 名)) IS NULL
  UNION ALL SELECT 'シナリオの案', 'シナリオの案が、数えた流れと 1 対 1 で合わない(' || (SELECT group_concat(行, ' / ') FROM (SELECT 行 FROM 合わない WHERE 行 IS NOT NULL ORDER BY 組, i)) || ')', 'シナリオの案.json を、数える流れ 1 件につき 1 件に直してから、もう一度実行する', 1
    WHERE EXISTS(SELECT 1 FROM 合わない WHERE 行 IS NOT NULL)
  UNION ALL SELECT 名, 名 || ' を JSON として読めない', '前の step の結果の JSON があるかを確かめてから、もう一度実行する', 1 FROM (SELECT 名, d FROM 後で要る, v ORDER BY 順) WHERE 読み解く(全文(d || 名)) IS NULL
  UNION ALL SELECT 'キー', '覆うべきものの key にない key がある(' || (SELECT group_concat(行, ' / ') FROM (SELECT 行 FROM ないキー ORDER BY 組, i, j)) || ')', 'シナリオの案.json か 覆うべきもの.json の key をそろえて直してから、もう一度実行する', 1
    WHERE EXISTS(SELECT 1 FROM ないキー);
CREATE VIEW 出力(out, j) AS
  SELECT d || 'シナリオの部分-' || n || '.json', CASE k WHEN 1 THEN (SELECT j FROM 部分1) WHEN 2 THEN (SELECT j FROM 部分2) ELSE (SELECT j FROM 部分3) END FROM 種類;
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', out, 'json', json(j))) FROM 出力
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array(out) FROM 出力;
-- ■ check-html-written.sql
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/check-html-written.sql ファイル:=<シナリオの HTML のパス>
-- シナリオの HTML が、書く先にあり、HTML の文書の宣言(大文字小文字を区別せずに「<!doctype html」)で始まることを確かめる
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'ファイルのパスがない', 'ファイル:=<シナリオの HTML のパス> を渡す', 2 WHERE ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ファイル'), '') = ''
  UNION ALL SELECT 値, '読めない', 'step 5-5 のスクリプトが HTML を書いたかと、出力先のフォルダの権限を確かめてから、もう一度実行する', 1 FROM 値 WHERE 名前 = 'ファイル' AND 値 <> '' AND 全文(値) IS NULL
  UNION ALL SELECT 値, '空か、HTML の文書の宣言で始まらない', 'シナリオの JSON の形を確かめてから、step 5-5 をもう一度実行する', 1 FROM 値 WHERE 名前 = 'ファイル' AND 全文(値) IS NOT NULL AND NOT regexp('^\s*<![Dd][Oo][Cc][Tt][Yy][Pp][Ee] [Hh][Tt][Mm][Ll]', 全文(値));
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('ファイル');
-- ■ check-rows.sql
-- AI が分類を付けた行の表が、下書きの行を 1 つも消さず、原文を変えず、どの行も分類を持ち、分類ごとの欄を埋めていること、下書きにない行が無いことを確かめる。実行のたびに、結果を記録のファイルへ追加する
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-rows.sql --事実 places-to-headings.mjs 一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>]
-- 記録のファイルは、環境変数 SKILL_ROW_CHECK_LOG のパス。ないときは <スキルのフォルダ>/.tools/行の表の確かめの記録.jsonl
-- 行の表、下書き、資料は、決まり/まとめ.sql/行の表の材料.sql が読む。資料の行は、パスワードの字を伏せてから DB に入れる
-- 先に: まとめ.sql/行の表の材料.sql
-- 終了: 0 は合う。1 は外れがあるか、ファイルを読めない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT a.値 AS dir, b.値 AS n FROM 値 a, 値 b WHERE a.名前 = '一時' AND b.名前 = '部分' AND a.値 <> '' AND b.値 REGEXP '^\d+$' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 下書きの元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '下書き'), '{}') AS j;
CREATE TABLE 表の元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '表'), '{}') AS j;
CREATE TABLE 決まり AS SELECT c.key AS 順, c.value AS c FROM json_each(読み解く(全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/行の表の決まり.json')), '$."分類"') c;
CREATE TABLE 要る欄(c TEXT, k INTEGER, 欄 TEXT);
INSERT INTO 要る欄 VALUES ('条件', 0, '名前'), ('条件', 1, '結果の名前'), ('結果', 0, '名前'), ('渡すもの', 0, '名前'), ('渡すもの', 1, '渡す先'), ('承認の経路', 0, '名前'), ('外部連携', 0, '名前'), ('どれでもない', 0, '理由');
CREATE TABLE 行 AS SELECT t.i, t.r, 道('', ifnull(t.r ->> '$."ファイル"', 'undefined')) AS f, 道('', ifnull(t.r ->> '$."ファイル"', 'undefined')) || ':' || ifnull(t.r ->> '$."行番号"', 'undefined') AS id
  FROM (SELECT e.key AS i, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS r FROM 表の元, json_each(CASE WHEN json_type(j, '$."中身"."行"') = 'array' THEN j -> '$."中身"."行"' ELSE '[]' END) e) t;
CREATE INDEX 行の索引 ON 行(id, i);
CREATE TABLE 下 AS SELECT e.key AS i, e.value AS d, ifnull(e.value ->> '$."ファイル"', 'undefined') || ':' || ifnull(e.value ->> '$."行番号"', 'undefined') AS id
  FROM 下書きの元, json_each(CASE WHEN json_type(j, '$."中身"."行"') = 'array' THEN j -> '$."中身"."行"' ELSE '[]' END) e;
CREATE INDEX 下の索引 ON 下(id);
CREATE TABLE 資料行 AS SELECT d.key AS f, l.key AS i, l.value AS s FROM ファイル, json_each(中身) d, json_each(d.value, '$."行"') l WHERE 名前 = '資料';
CREATE INDEX 資料行の索引 ON 資料行(f, i);
CREATE TABLE 分類 AS SELECT 行.i, 行.id, c.key AS ci, c.value AS c, json_array_length(行.r, '$."分類"') AS 数
  FROM 行, json_each(CASE WHEN json_type(行.r, '$."分類"') = 'array' THEN 行.r -> '$."分類"' ELSE '[]' END) c;
CREATE TABLE 項目 AS SELECT 分類.i, 分類.id, 分類.ci, 分類.c, e.key AS vi, CASE WHEN e.type IN ('object', 'array') THEN e.value ELSE '{}' END AS v
  FROM 分類 JOIN 行 ON 行.i = 分類.i, json_each(CASE json_type(行.r, '$."' || 分類.c || '"') WHEN 'array' THEN 行.r -> ('$."' || 分類.c || '"') WHEN 'null' THEN '[]' ELSE CASE WHEN json_type(行.r, '$."' || 分類.c || '"') IS NULL THEN '[]' ELSE json_array(json(行.r -> ('$."' || 分類.c || '"'))) END END) e
  WHERE 分類.c IN (SELECT c FROM 決まり);
CREATE TABLE 関係 AS SELECT i, id, ci, vi, v -> '$."関係"' AS rel, ifnull(v ->> '$."関係"."行"', 'undefined') AS 指す, v ->> '$."関係"."抜粋"' AS 抜粋, json_type(v, '$."関係"."抜粋"') AS 抜粋の型
  FROM 項目 WHERE c = '条件' AND NOT (ifnull(json_type(v, '$."関係"'), '') = 'text' AND v ->> '$."関係"' = '書いていない');
CREATE VIEW 相手 AS SELECT 関係.*, (SELECT s FROM 資料行 l WHERE 指す REGEXP '^.+:\d+$' AND l.f = json_extract(全部の語('^(.+):\d+$', 指す), '$[0]') AND l.i = CAST(json_extract(全部の語(':(\d+)$', 指す), '$[0]') AS INTEGER) - 1) AS 文 FROM 関係;
CREATE VIEW 直し(分) AS SELECT group_concat(c, '、' ORDER BY 順) FROM 決まり;
CREATE TABLE 外れ(組 INTEGER, i INTEGER, ci INTEGER, vi INTEGER, k INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 1, 0, 0, 0, 0, '行: 配列がない。直し方: 欄 行 に、行の表を配列で書く' FROM 表の元 WHERE ifnull(json_type(j, '$."中身"."行"'), '') <> 'array';
INSERT INTO 外れ SELECT 2, i, 0, 0, 0, id || ': 同じ行が 2 回ある。直し方: 1 行にまとめ、分類を並べる' FROM 行 WHERE EXISTS (SELECT 1 FROM 行 p WHERE p.id = 行.id AND p.i < 行.i);
INSERT INTO 外れ SELECT 3, 下.i, 0, 0, 0, CASE WHEN r.id IS NULL THEN 下.id || ': 下書きの行が消えている。直し方: 下書きの行を、そのまま表に戻す' ELSE 下.id || ': 原文が下書きと違う。直し方: 原文を「' || ifnull(下.d ->> '$."原文"', 'undefined') || '」に戻す' END
  FROM 下 LEFT JOIN 行 r ON r.id = 下.id AND r.i = (SELECT max(i) FROM 行 m WHERE m.id = 下.id) WHERE r.id IS NULL OR (r.r -> '$."原文"') IS NOT (下.d -> '$."原文"');
INSERT INTO 外れ SELECT 4, i, 0, 0, 0, id || ': 下書きにない行がある。直し方: 下書きの行だけにする' FROM 行 WHERE id NOT IN (SELECT id FROM 下);
INSERT INTO 外れ SELECT 5, i, -2, 0, 0, id || ': 分類がない。直し方: 分類に ' || (SELECT 分 FROM 直し) || ' のどれかを 1 つ以上並べる' FROM 行 WHERE i NOT IN (SELECT i FROM 分類);
INSERT INTO 外れ SELECT DISTINCT 5, i, -1, 0, 0, id || ': 「どれでもない」とほかの分類が並んでいる。直し方: どちらかにする' FROM 分類 WHERE c = 'どれでもない' AND 数 > 1;
INSERT INTO 外れ SELECT 5, i, ci, 0, 0, id || ': 分類「' || ifnull(c, 'null') || '」は決まった分類にない。直し方: ' || (SELECT 分 FROM 直し) || ' のどれかにする' FROM 分類 WHERE c IS NULL OR c NOT IN (SELECT c FROM 決まり);
INSERT INTO 外れ SELECT 5, i, ci, 0, 0, id || ': 分類「' || c || '」の欄がない。直し方: 欄 ' || c || ' に、' || (SELECT group_concat(欄, '、' ORDER BY k) FROM 要る欄 w WHERE w.c = 分類.c) || ' などを書く'
  FROM 分類 WHERE c IN (SELECT c FROM 決まり) AND NOT EXISTS (SELECT 1 FROM 項目 p WHERE p.i = 分類.i AND p.ci = 分類.ci);
INSERT INTO 外れ SELECT 5, p.i, p.ci, p.vi, w.k, p.id || ': 欄 ' || p.c || ' の ' || w.欄 || ' が空。直し方: ' || w.欄 || ' を書く'
  FROM 項目 p JOIN 要る欄 w ON w.c = p.c WHERE NOT (ifnull(json_type(p.v, '$."' || w.欄 || '"'), '') = 'text' AND NOT ifnull((p.v ->> ('$."' || w.欄 || '"')) REGEXP '^\s*$', 1));
INSERT INTO 外れ SELECT 5, i, ci, vi, 10, id || ': 欄 条件 の 値 が 2 つ未満か、空か、重なっている。直し方: 取る値を、当てはまらないときの値も入れて、配列で書く' FROM 項目
  WHERE c = '条件' AND (ifnull(json_type(v, '$."値"'), '') <> 'array' OR json_array_length(v, '$."値"') < 2
    OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_type(v, '$."値"') = 'array' THEN v -> '$."値"' ELSE '[]' END) e WHERE e.type <> 'text' OR e.value REGEXP '^\s*$')
    OR (SELECT count(*) - count(DISTINCT value) FROM json_each(CASE WHEN json_type(v, '$."値"') = 'array' THEN v -> '$."値"' ELSE '[]' END)) > 0);
INSERT INTO 外れ SELECT 5, i, ci, vi, 11, id || ': 欄 条件 の 関係 が、相手の行と原文の抜粋を持たない。直し方: "書いていない" か、{"行": "ファイル名:行番号", "抜粋": "相手の原文の一部"} を書く' FROM 相手
  WHERE 指す = id OR ifnull(文, '') = '' OR ifnull(抜粋の型, '') <> 'text' OR ifnull(抜粋 REGEXP '^\s*$', 1) OR instr(ifnull(文, ''), ifnull(抜粋, '')) = 0;
CREATE VIEW 並び AS SELECT 文, row_number() OVER (ORDER BY 組, i, ci, vi, k) AS 順 FROM 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '束の一覧' AS 場所, 理由, 'スキルを入れ直してから、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 束の壊れ
  UNION ALL SELECT 1, '引数' AS 場所, '引数が、一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 2, '下書き', '束-' || n || '-行の下書き.json を JSON として読めない(' || (j ->> '$."誤り"') || ')', 'ファイルを書いてから、もう一度実行する', 1 FROM 下書きの元, 引数 WHERE json_type(j, '$."誤り"') IS NOT NULL
  UNION ALL SELECT 3, '表', '束-' || n || '-行の表.json を JSON として読めない(' || (j ->> '$."誤り"') || ')', 'ファイルを書いてから、もう一度実行する', 1 FROM 表の元, 引数 WHERE json_type(j, '$."誤り"') IS NOT NULL
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 記.値, '中身', ifnull(全文(記.値), '') || json_object('日時', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), '一時フォルダ', dir, '部分の番号', CAST(n AS INTEGER), '行の件数', (SELECT count(*) FROM 行), '外れ', json((SELECT json_group_array(文 ORDER BY 順) FROM 並び))) || char(10)))
    FROM 引数, 値 記 WHERE 記.名前 = '記録の先'
  UNION ALL SELECT '書けない', json_object('理由', '記録のファイル {先} に追記できない({コード})', '次', '記録のファイルを置くフォルダに書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '後で中止', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object('理由', (SELECT group_concat(文, char(10) ORDER BY 順) FROM 並び), '次', '外れの行を直してから、もう一度実行する', '終了', 1) END
  UNION ALL SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN '[]' ELSE json_array('行の表の確かめに合った(' || (SELECT count(*) FROM 行) || ' 行)。') END;
-- ■ extract-rows.sql
-- 束の範囲の見出しの本文から、箇条書きの行、表のデータ行、後に続く業務へ渡すものを書いた文の行を 1 つ残らず拾い、行の表の下書き(束-<部分の番号>-行の下書き.json)を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/extract-rows.sql --事実 places-to-headings.mjs 一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>]
-- 束の一覧と資料は、決まり/まとめ.sql/行の表の材料.sql が読む。資料の行は、パスワードの字を伏せてから DB に入れる
-- 先に: まとめ.sql/行の表の材料.sql
-- 終了: 0 は書けた。1 は束か業務の資料を読めないか、拾う行もコードフェンスもない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT a.値 AS dir, CAST(b.値 AS INTEGER) AS n FROM 値 a, 値 b WHERE a.名前 = '一時' AND b.名前 = '部分' AND a.値 <> '' AND b.値 REGEXP '^\s*([+-]?\d+)?\s*$' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 束の元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '束'), '{}') AS j;
CREATE TABLE 束 AS SELECT e.value AS b FROM 束の元, 引数, json_each(CASE WHEN json_type(j, '$."中身"') = 'array' THEN j -> '$."中身"' ELSE '[]' END) e
  WHERE json_type(e.value, '$."部分の番号"') IN ('integer', 'real') AND e.value ->> '$."部分の番号"' = 引数.n ORDER BY e.key LIMIT 1;
CREATE TABLE 見出し AS SELECT h.key AS 順, h.value ->> '$."ファイル"' AS f, h.value ->> '$."行の範囲"' AS 範囲, CAST(h.value ->> '$."行の範囲"' AS INTEGER) AS a, 0 AS z
  FROM 束, json_each(b, '$."見出し"') h WHERE NOT EXISTS (SELECT 1 FROM 束の壊れ);
UPDATE 見出し SET z = CASE WHEN instr(範囲, '-') > 0 AND CAST(substr(範囲, instr(範囲, '-') + 1) AS INTEGER) <> 0 THEN CAST(substr(範囲, instr(範囲, '-') + 1) AS INTEGER) ELSE a END;
CREATE TABLE 資料 AS SELECT d.key AS f, d.value ->> '$."誤り"' AS 誤り, coalesce(json_array_length(d.value, '$."行"'), 0) AS 行数 FROM ファイル, json_each(中身) d WHERE 名前 = '資料';
CREATE TABLE 行 AS SELECT d.key AS f, l.key AS i, l.value AS raw, json_extract(分ける(l.value, '^(?:\s*>)+\s?'), '$[#-1]') AS s
  FROM ファイル, json_each(中身) d, json_each(d.value, '$."行"') l WHERE 名前 = '資料';
CREATE UNIQUE INDEX 行の索引 ON 行(f, i);
CREATE TABLE 語 AS SELECT value AS w FROM json_each(読み解く(全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/行の表の決まり.json')), '$."後に続く業務へ渡すものを書いた文の語"');
-- 行ごとの種類: fence はコードの囲みの行の記号、sep は表の区切りの行、拾う は箇条書きか渡すものを書いた文
CREATE TABLE 種 AS SELECT f, i, instr(s, '|') > 0 AS 縦,
  CASE WHEN s REGEXP '^\s*(`{3,}|~{3,})' THEN substr(json_extract(分ける(s, '^\s*'), '$[#-1]'), 1, 1) END AS 囲み,
  s REGEXP '^(?=[^-]*-)(?=[^|]*\|)[\s|:-]+$' AS 区切り,
  NOT (s REGEXP '^#{1,6}\s') AND (s REGEXP '^\s*(?:(?:[-*+]|[0-9０-９]+[.)．）])\s+\S|[・•①-⑳]\s*\S)' OR EXISTS (SELECT 1 FROM 語 WHERE instr(s, w) > 0)) AS 本文,
  ifnull((SELECT instr(p.raw, '|') > 0 FROM 行 p WHERE p.f = 行.f AND p.i = 行.i - 1), 0) AS 前に縦
  FROM 行;
CREATE UNIQUE INDEX 種の索引 ON 種(f, i);
CREATE TABLE 拾い AS WITH RECURSIVE r(f, i, fence, t, 拾う) AS (
  SELECT f, -1, '', 0, 0 FROM 資料
  UNION ALL SELECT r.f, k.i,
    CASE WHEN k.囲み IS NULL THEN r.fence WHEN r.fence = k.囲み THEN '' WHEN r.fence = '' THEN k.囲み ELSE r.fence END,
    CASE WHEN k.囲み IS NOT NULL THEN 0 WHEN r.fence <> '' THEN r.t WHEN r.t AND k.縦 THEN 1 WHEN k.区切り AND k.前に縦 THEN 1 ELSE 0 END,
    CASE WHEN k.囲み IS NOT NULL OR r.fence <> '' THEN 0 WHEN r.t AND k.縦 THEN 1 WHEN k.区切り AND k.前に縦 THEN 0 ELSE k.本文 END
  FROM r JOIN 種 k ON k.f = r.f AND k.i = r.i + 1)
  SELECT f, i FROM r WHERE 拾う;
CREATE UNIQUE INDEX 拾いの索引 ON 拾い(f, i);
CREATE TABLE 下書き行 AS SELECT row_number() OVER (ORDER BY min(h.順), p.i) AS 番号, p.f, p.i + 1 AS 行番号, json_extract(分ける(l.raw, '\s+$'), '$[0]') AS 原文
  FROM 見出し h JOIN 拾い p ON p.f = h.f AND p.i >= h.a - 1 AND p.i < h.z JOIN 行 l ON l.f = p.f AND l.i = p.i GROUP BY p.f, p.i;
CREATE VIEW ファイルの欄 AS SELECT min(h.順) AS 順, h.f, json_object('テストベースのファイル', h.f, '行の数', d.行数, '読んだ行の範囲', group_concat(h.範囲, '、' ORDER BY h.順) || ' 行') AS v
  FROM 見出し h JOIN 資料 d ON d.f = h.f GROUP BY h.f;
CREATE VIEW 図がある AS SELECT 1 FROM 見出し h JOIN 行 l ON l.f = h.f AND l.i >= h.a - 1 AND l.i < h.z WHERE l.raw REGEXP '^\s*(`{3,}|~{3,})';
CREATE VIEW 書く先 AS SELECT 道(dir, '束-' || n || '-行の下書き.json') AS p FROM 引数;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, 0 AS k, '束の一覧' AS 場所, 理由, 'スキルを入れ直してから、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 束の壊れ
  UNION ALL SELECT 1, 0, '引数' AS 場所, '引数が、一時:=<一時フォルダのパス> 部分:=<部分の番号> [作業:=<作業フォルダ>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 2, 0, '束の一覧', '束の一覧.json を読めない(' || (j ->> '$."誤り"') || ')', '束を作る step を実行してから、もう一度実行する', 1 FROM 束の元 WHERE json_type(j, '$."誤り"') IS NOT NULL
  UNION ALL SELECT 3, 0, '束の一覧', '束の一覧に、部分の番号 ' || n || ' の束がない', '束の一覧の部分の番号を渡して、もう一度実行する', 1 FROM 引数 WHERE NOT EXISTS (SELECT 1 FROM 束)
  UNION ALL SELECT 4, h.順, d.f, '業務の資料 ' || d.f || ' を読めない(' || d.誤り || ')', 'パスを確かめてから、もう一度実行する', 1 FROM 見出し h JOIN 資料 d ON d.f = h.f WHERE d.誤り IS NOT NULL
  UNION ALL SELECT 5, 0, '見出し', '束の範囲の見出し(' || ifnull((SELECT group_concat((v ->> '$."テストベースのファイル"') || ' の ' || (v ->> '$."読んだ行の範囲"'), '、' ORDER BY 順) FROM ファイルの欄), '') || ')に、拾える行が 1 件もない', '業務の流れを箇条書きか表で書いてから、もう一度実行する', 1
    WHERE NOT EXISTS (SELECT 1 FROM 下書き行) AND NOT EXISTS (SELECT 1 FROM 図がある)
) ORDER BY 順, k;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', p, 'json', json_object('ファイル', json((SELECT json_group_array(json(v) ORDER BY 順) FROM ファイルの欄)),
      '行', json((SELECT json_group_array(json_object('番号', 番号, 'ファイル', f, '行番号', 行番号, '原文', 原文) ORDER BY 番号) FROM 下書き行))), '形', '../references/行の下書きの形.schema.json')) FROM 書く先
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', 'フォルダの権限を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('書いた', p, '行の件数', (SELECT count(*) FROM 下書き行))) FROM 書く先;
-- ■ make-rows.sql
-- 分類のファイルと下書きから行の表を作る。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-rows.sql" フォルダ:=<一時フォルダ> 番号:=<部分の番号>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '番号') AS n;
CREATE VIEW 引数よい AS SELECT *, '束-' || n || '-行の下書き.json' AS a, '束-' || n || '-行の分類.json' AS b, '束-' || n || '-行の表.json' AS c FROM v
  WHERE ifnull(dir, '') <> '' AND ifnull(n, '') <> '' AND n NOT GLOB '*[^0-9]*' AND NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 読む AS SELECT a, b, 読み解く(全文(rtrim(dir, '/') || '/' || a)) AS 下書き, 読み解く(全文(rtrim(dir, '/') || '/' || b)) AS 分類 FROM 引数よい;
CREATE VIEW 下書き行 AS SELECT CAST(j.key AS INTEGER) + 1 AS 番号, j.value AS d FROM 読む, json_each(下書き, '$."行"') j;
CREATE VIEW 分類行 AS SELECT CAST(j.key AS INTEGER) AS i, json_extract(j.value, '$."番号"') AS 番号, json_type(j.value, '$."番号"') AS t, j.value AS r FROM 読む, json_each(分類, '$."行"') j;
-- 同じ番号が 2 回あるときは、後の行の分類を使う
CREATE VIEW 行 AS SELECT d.番号, d.d, (SELECT r FROM 分類行 c WHERE c.番号 = d.番号 AND c.t = 'integer' ORDER BY i DESC LIMIT 1) AS r FROM 下書き行 d;
CREATE VIEW 外れ(組, i, 文) AS
  SELECT 1, i, '番号 ' || ifnull(番号, 'undefined') || ': 下書きにない番号である' FROM 分類行 c WHERE NOT EXISTS(SELECT 1 FROM 下書き行 d WHERE d.番号 = c.番号 AND c.t = 'integer')
  UNION ALL SELECT 1, i, '番号 ' || 番号 || ': 同じ番号が 2 回ある' FROM 分類行 c WHERE t = 'integer' AND EXISTS(SELECT 1 FROM 下書き行 d WHERE d.番号 = c.番号) AND EXISTS(SELECT 1 FROM 分類行 p WHERE p.番号 = c.番号 AND p.i < c.i)
  UNION ALL SELECT 2, 番号, '番号 ' || 番号 || '(' || json_extract(d, '$."ファイル"') || ':' || json_extract(d, '$."行番号"') || '): 分類がない' FROM 行
    WHERE r IS NULL OR ifnull(json_type(r, '$."分類"'), '') <> 'array' OR json_array_length(r, '$."分類"') = 0
  UNION ALL SELECT 3, 0, '欄 足す行 がある: 読むのは下書きの行だけである' FROM 読む WHERE json_array_length(分類, '$."足す行"') > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-rows.sql" フォルダ:=<一時フォルダのパス> 番号:=<部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 引数よい)
  UNION ALL SELECT a, a || ' を JSON として読めない', 'ファイルを書いてから、もう一度実行する', 1 FROM 読む WHERE 下書き IS NULL
  UNION ALL SELECT b, b || ' を JSON として読めない', 'ファイルを書いてから、もう一度実行する', 1 FROM 読む WHERE 分類 IS NULL
  UNION ALL SELECT '行の分類', '行の分類に外れが ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY 組, i), (SELECT b FROM 読む) || ' の外れの行を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0;
-- 下書きのファイル、行番号、原文を写し、番号を除いた分類の欄を後ろに足す(null の欄も残す)
CREATE VIEW 表の行 AS SELECT 番号, json_object('ファイル', d -> '$."ファイル"', '行番号', d -> '$."行番号"', '原文', d -> '$."原文"') AS 元,
  json_remove(ifnull(r, '{}'), '$."番号"', '$."ファイル"', '$."行番号"', '$."原文"') AS 分 FROM 行;
CREATE VIEW 出力 AS SELECT rtrim(dir, '/') || '/' || c AS 先, (SELECT count(*) FROM 表の行) AS 件数,
  '{"行":[' || ifnull((SELECT group_concat(CASE WHEN 分 = '{}' THEN 元 ELSE substr(元, 1, length(元) - 1) || ',' || substr(分, 2) END, ',' ORDER BY 番号) FROM 表の行), '') || ']}' AS 表 FROM 引数よい;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json(表))) FROM 出力
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する') FROM 出力
  UNION ALL SELECT '表示', json_array(json_object('書いた', 先, '行の件数', 件数) || '') FROM 出力;
-- ■ render-scenarios.sql
-- shared/HTMLを作る.mjs がシナリオの画面の値を入力の JSON(表 入力)から取り出し、ひな形 assets/シナリオの画面.html に入れる値の木を、ビュー 出力 にする
-- JS の関数: esc(文)、rich(文)、strip(文)、base(パス)、noext(パス)、flink(文)、lc(字)、wbr(名前)
CREATE TABLE 根 AS SELECT j, j ->> '$.工程' AS S, (j ->> '$.工程') = '結合' AS 結合 FROM 入力;
CREATE TABLE s AS SELECT e.key AS i, e.value AS j, e.value ->> '$.ID' AS id, e.value ->> '$.業務' AS biz, e.value ->> '$.ドメイン' AS dom,
  e.value ->> '$.種類' AS kind, nullif(e.value ->> '$.区分', '') AS kubun, nullif(e.value ->> '$.出典の区分', '') AS src
  FROM 根, json_each(根.j, '$.シナリオ') e;
CREATE TABLE 区分(o, k, mark, cls);
INSERT INTO 区分 VALUES (1, '内部結合', '内', 'in'), (2, '外部結合', '外', 'out');
CREATE TABLE 前後 AS SELECT s.i, d.way, e.key AS n, e.value AS v
  FROM s, (SELECT '前' AS way UNION ALL SELECT '次') d, json_each(s.j, '$.' || d.way || 'のシナリオ') e;
CREATE TABLE 有 AS SELECT
  (SELECT 結合 FROM 根) AND EXISTS (SELECT 1 FROM s WHERE kubun IS NOT NULL) AS hasK,
  EXISTS (SELECT 1 FROM 前後) AS hasLink,
  EXISTS (SELECT 1 FROM s WHERE src IS NOT NULL) AS hasSrc,
  EXISTS (SELECT 1 FROM s WHERE nullif(j ->> '$.シナリオ文', '') IS NOT NULL) AS hasMain;

-- ドメインと業務の塊。業務が 1 つだけのときと、同じ業務が 2 つ以上のドメインに出るときは、ドメインの段を出さない
CREATE TABLE 平 AS SELECT (SELECT count(DISTINCT ifnull(biz, '')) FROM s) = 1
  OR EXISTS (SELECT 1 FROM s GROUP BY biz HAVING count(DISTINCT ifnull(dom, char(1))) > 1) AS flat;
CREATE TABLE t AS SELECT s.*, CASE WHEN flat THEN '' ELSE ifnull(dom, '') END AS d FROM s, 平;
CREATE TABLE ドメイン AS SELECT d, 'd' || (row_number() OVER (ORDER BY min(i)) - 1) AS k, min(i) AS o, count(*) AS n FROM t GROUP BY d;
CREATE TABLE 塊 AS SELECT t.d, t.biz, D.k AS dk, D.k || 'b' || (row_number() OVER (PARTITION BY t.d ORDER BY min(t.i)) - 1) AS k,
  D.o AS dorder, min(t.i) AS o, count(*) AS n FROM t JOIN ドメイン D ON D.d = t.d GROUP BY t.d, t.biz;
CREATE TABLE 所属 AS SELECT t.i, t.id, B.k, B.dk FROM t JOIN 塊 B ON B.d = t.d AND B.biz IS t.biz;

-- 塊の頭の件数。範は、塊の k かドメインの k
CREATE VIEW 範囲 AS SELECT k AS 範, i FROM 所属 UNION ALL SELECT dk, i FROM 所属;
CREATE VIEW 件数 AS SELECT x.範, CASE WHEN (SELECT hasK FROM 有) THEN ifnull((SELECT group_concat(k || ' ' || n, '・' ORDER BY o)
      FROM (SELECT 区分.k AS k, 区分.o AS o, count(*) AS n FROM 範囲 r JOIN s ON s.i = r.i JOIN 区分 ON 区分.k = s.kubun WHERE r.範 = x.範 GROUP BY 区分.k, 区分.o)), x.n || ' 件')
  ELSE x.n || ' 件(主要 ' || x.main || '・例外 ' || (x.n - x.main) || ')' END AS count
  FROM (SELECT r.範, count(*) AS n, ifnull(sum(s.kind = '主要'), 0) AS main FROM 範囲 r JOIN s ON s.i = r.i GROUP BY r.範) x;

-- シナリオ 1 件の行
CREATE VIEW 参照 AS SELECT i, way, json_group_array(json_object('sep', CASE WHEN n = 0 THEN '' ELSE '、' END, 'id', v, 'low', lc(v),
  'known', v IN (SELECT id FROM s)) ORDER BY n) AS refs FROM 前後 GROUP BY i, way;
CREATE VIEW 段 AS SELECT s.i, json_group_array(json_object('no', e.key + 1, 'kind_', e.value ->> '$.種類', 'text', rich(e.value ->> '$.名前'),
  'who', strip(e.value ->> '$.担い手'), 'from', base(e.value ->> '$.出典.ファイル') || ' ' || (e.value ->> '$.出典.行の範囲') || ' 行') ORDER BY e.key) AS steps
  FROM s, json_each(s.j, '$.流れ') e GROUP BY s.i;
CREATE VIEW 渡す AS SELECT i, CASE json_type(j, '$.受け渡すデータ')
  WHEN 'array' THEN (SELECT CASE WHEN count(*) = 0 THEN '-' ELSE rich(group_concat(ifnull(value, ''), '、' ORDER BY key)) END FROM json_each(j, '$.受け渡すデータ'))
  WHEN 'text' THEN CASE j ->> '$.受け渡すデータ' WHEN '' THEN '-' ELSE rich(j ->> '$.受け渡すデータ') END ELSE '-' END AS v FROM s;
CREATE VIEW 条件 AS SELECT s.i, e.key AS n, e.value ->> '$.名前' AS name, e.value ->> '$.値' AS v FROM s, json_each(s.j, '$.条件') e;
CREATE VIEW 行 AS SELECT s.i, json_object('id', s.id, 'low', lc(s.id), 'kubun', s.kubun, 'srcName', s.src,
  'sentence', rich(coalesce(nullif(s.j ->> '$.シナリオ文', ''), s.j ->> '$.名前')),
  'kp', json((SELECT json_object('cls', cls, 'mark', mark, 'label', k) FROM 区分 WHERE k = s.kubun)),
  'src', CASE WHEN 根.結合 AND s.src IS NULL THEN json('0') ELSE json_object('cls', CASE s.src WHEN '詳細設計' THEN 'dd' ELSE 'biz' END, 'label', ifnull(s.src, '業務の資料')) END,
  'hasChain', EXISTS (SELECT 1 FROM 前後 p WHERE p.i = s.i), 'hasPrev', EXISTS (SELECT 1 FROM 前後 p WHERE p.i = s.i AND way = '前'),
  'hasNext', EXISTS (SELECT 1 FROM 前後 p WHERE p.i = s.i AND way = '次'),
  'prev', json(ifnull((SELECT refs FROM 参照 r WHERE r.i = s.i AND way = '前'), '[]')),
  'next', json(ifnull((SELECT refs FROM 参照 r WHERE r.i = s.i AND way = '次'), '[]')),
  'joinTop', json_array(json_object('label', '始点', 'v', rich(s.j ->> '$.始まりの状態')), json_object('label', '終点', 'v', rich(s.j ->> '$.流れ[#-1].名前')),
    json_object('label', '受け渡すデータ', 'v', (SELECT v FROM 渡す w WHERE w.i = s.i))),
  'joinEnd', json_array(json_object('label', '受け渡し後の期待結果', 'v', rich(s.j ->> '$.期待する業務の結果'))),
  'title', rich(s.j ->> '$.名前'), 'kind', s.kind,
  'allTop', json_array(json_object('label', '誰が', 'v', esc(strip(s.j ->> '$.担い手'))), json_object('label', 'どんな状態で', 'v', rich(s.j ->> '$.始まりの状態')),
    json_object('label', '確かめる業務の結果', 'v', rich(s.j ->> '$.期待する業務の結果'))),
  'hasConds', EXISTS (SELECT 1 FROM 条件 c WHERE c.i = s.i),
  'conds', json((SELECT json_group_array(json_object('name_', name, 'value', v) ORDER BY n) FROM 条件 c WHERE c.i = s.i)),
  'steps', json(ifnull((SELECT steps FROM 段 WHERE 段.i = s.i), '[]'))) AS o FROM s, 根;

-- 網羅の表の行
CREATE TABLE 網羅 AS SELECT e.key AS i, e.value AS j, e.value ->> '$.網羅' AS mark FROM 根, json_each(根.j, '$.節.網羅') e;
CREATE VIEW 覆う AS SELECT c.i, a.key AS n, a.value AS id FROM 網羅 c, json_each(c.j, '$.シナリオ') a;
CREATE VIEW 網羅の行 AS SELECT c.i, json_object('i', c.i, 'what', rich(c.j ->> '$.確かめるべきもの'), 'ckind', c.j ->> '$.種類',
  'ids', json((SELECT json_group_array(json_object('sp', CASE WHEN n = 0 THEN '' ELSE ' ' END, 'id', id, 'low', lc(id)) ORDER BY n) FROM 覆う a WHERE a.i = c.i)),
  'covered', c.mark = '○', 'mark_', c.mark,
  'reason', CASE WHEN nullif(c.j ->> '$.確かめていない理由', '') IS NOT NULL THEN flink(strip(c.j ->> '$.確かめていない理由')) END) AS o FROM 網羅 c;
CREATE VIEW 塊の網羅 AS SELECT DISTINCT b.k, a.i FROM 覆う a JOIN 所属 b ON b.id = a.id;

-- 総合: 業務ごとの、結果と条件の表
CREATE VIEW 結果 AS SELECT s.i, e.key AS n, e.value AS v FROM s, json_each(CASE json_type(s.j, '$.業務の結果')
  WHEN 'array' THEN s.j -> '$.業務の結果' WHEN 'text' THEN CASE s.j ->> '$.業務の結果' WHEN '' THEN '[]' ELSE json_array(s.j ->> '$.業務の結果') END ELSE '[]' END) e;
CREATE TABLE 条件の行 AS SELECT s.i, b.k FROM s JOIN 所属 b ON b.i = s.i
  WHERE json_type(s.j, '$.条件') IS NOT NULL OR ifnull(s.j ->> '$.業務の結果', '') <> '';
CREATE TABLE 条件の列 AS SELECT r.k, c.name, min(r.i * 10000 + c.n) AS o FROM 条件の行 r JOIN 条件 c ON c.i = r.i GROUP BY r.k, c.name;
CREATE VIEW 値 AS SELECT r.k, r.i, c.name, c.o, (SELECT v FROM 条件 q WHERE q.i = r.i AND q.name IS c.name ORDER BY n LIMIT 1) AS v
  FROM 条件の行 r JOIN 条件の列 c ON c.k = r.k;
-- 基準は、2 件以上が持つ値のうち最も多い値。同数のときは、整数の形の値を小さい順に先にし、ほかは出た順
CREATE TABLE 基準 AS SELECT k, name, v FROM (SELECT k, name, v, count(*) AS n, row_number() OVER (PARTITION BY k, name
  ORDER BY count(*) DESC, v IS NOT CAST(CAST(v AS INTEGER) AS TEXT), CASE WHEN v IS CAST(CAST(v AS INTEGER) AS TEXT) THEN CAST(v AS INTEGER) END, min(i)) AS r
  FROM 値 WHERE v IS NOT NULL GROUP BY k, name, v) WHERE r = 1 AND n > 1;
CREATE VIEW 条件の欄 AS SELECT B.dorder, B.o, json_object('dk', B.dk, 'k', B.k, 'b', B.biz,
  'names', json((SELECT json_group_array(name ORDER BY o) FROM 条件の列 c WHERE c.k = B.k)), 'hasNames', EXISTS (SELECT 1 FROM 条件の列 c WHERE c.k = B.k),
  'hasResults', EXISTS (SELECT 1 FROM 条件の行 r JOIN 結果 q ON q.i = r.i WHERE r.k = B.k),
  'results', json((SELECT json_group_array(v ORDER BY o) FROM (SELECT q.v AS v, min(r.i * 10000 + q.n) AS o FROM 条件の行 r JOIN 結果 q ON q.i = r.i WHERE r.k = B.k GROUP BY q.v))),
  'rows', json((SELECT json_group_array(json_object('id', s.id, 'low', lc(s.id),
      'cells', json((SELECT json_group_array(json_object('none', x.v IS NULL, 'bold', x.v IS NOT NULL AND g.v IS NOT NULL AND x.v IS NOT g.v,
          'plain', x.v IS NOT NULL AND (g.v IS NULL OR x.v IS g.v), 'v', x.v) ORDER BY x.o) FROM 値 x LEFT JOIN 基準 g ON g.k = x.k AND g.name IS x.name WHERE x.k = r.k AND x.i = r.i)),
      'res', json((SELECT CASE WHEN count(*) > 0 THEN json_object('text', group_concat(ifnull(v, ''), '、' ORDER BY n)) END FROM 結果 q WHERE q.i = r.i))) ORDER BY r.i)
    FROM 条件の行 r JOIN s ON s.i = r.i WHERE r.k = B.k))) AS obj FROM 塊 B WHERE EXISTS (SELECT 1 FROM 条件の行 r WHERE r.k = B.k);

-- 業務の連なり。前がなく次があるシナリオから、次の 1 件目をたどる。先の連なりに出たシナリオは、後の連なりに入れない
CREATE TABLE 歩き AS WITH RECURSIVE w(start, i, step, path) AS (
  SELECT i, i, 0, '/' || i || '/' FROM s WHERE i IN (SELECT i FROM 前後 WHERE way = '次') AND i NOT IN (SELECT i FROM 前後 WHERE way = '前')
  UNION ALL SELECT w.start, x.i, w.step + 1, w.path || x.i || '/' FROM w JOIN 前後 p ON p.i = w.i AND p.way = '次' AND p.n = 0
    JOIN s x ON x.id = p.v WHERE instr(w.path, '/' || x.i || '/') = 0)
  SELECT * FROM w;
CREATE TABLE 連なり AS SELECT * FROM 歩き a WHERE NOT EXISTS (SELECT 1 FROM 歩き b WHERE b.start < a.start AND b.i = a.i);

CREATE TABLE 指摘 AS SELECT e.key AS i, e.value AS j, e.value ->> '$.番号' AS no, e.value ->> '$.種類' AS kind FROM 根, json_each(根.j, '$.節.業務の資料への指摘') e;
CREATE TABLE 仮 AS SELECT e.key AS i, e.value AS j, e.value ->> '$.番号' AS no FROM 根, json_each(根.j, '$.節.仮に決めた点') e;
CREATE VIEW 使う AS SELECT a.value AS no, s.i, a.key AS n, s.id FROM s, json_each(s.j, '$.仮の番号') a;
CREATE TABLE 流れ AS SELECT e.key AS i, e.value AS j, ifnull(e.value ->> '$.数える', '') IN ('', 0) AS 落 FROM 根, json_each(根.j, '$.数えた流れ') e;

-- 表題の名前
CREATE TABLE 名の元(o, v);
INSERT INTO 名の元 SELECT e.key, e.value FROM 根, json_each(根.j, '$.業務の指定') e WHERE ifnull(e.value, '') <> '';
INSERT INTO 名の元 SELECT min(i), biz FROM s WHERE ifnull(biz, '') <> '' AND NOT EXISTS (SELECT 1 FROM 名の元) GROUP BY biz;
CREATE TABLE 資料 AS SELECT e.key AS i, e.value AS p FROM 根, json_each(根.j, '$.業務の資料') e;
CREATE TABLE 名 AS SELECT CASE
  WHEN count(*) >= 4 THEN (SELECT v FROM 名の元 ORDER BY o LIMIT 1) || ' ほか ' || (count(*) - 1) || ' 業務'
  WHEN count(*) > 0 THEN group_concat(v, '・' ORDER BY o)
  WHEN (SELECT count(*) FROM 資料) >= 2 THEN (SELECT noext(p) FROM 資料 ORDER BY i LIMIT 1) || ' ほか ' || ((SELECT count(*) FROM 資料) - 1) || ' 本'
  ELSE coalesce(nullif((SELECT noext(p) FROM 資料 LIMIT 1), ''), '業務の資料なし') END AS name FROM 名の元;

CREATE TABLE 数 AS SELECT (SELECT count(*) FROM s) AS total, (SELECT count(*) FROM s WHERE kind = '主要') AS main,
  (SELECT count(*) FROM 網羅) AS ncover, (SELECT count(*) FROM 網羅 WHERE mark = '○') AS ok, (SELECT count(*) FROM 仮) AS ntmp,
  (SELECT json_array_length(j, '$.節.足りない箇所') FROM 根) AS ngap, (SELECT count(*) FROM 指摘) AS nfind,
  (SELECT group_concat(k || ' ' || (SELECT count(*) FROM 指摘 WHERE kind = k), '・' ORDER BY o) FROM (SELECT 1 AS o, '欠落' AS k UNION ALL SELECT 2, '矛盾' UNION ALL SELECT 3, '曖昧')) AS findKinds,
  (SELECT json_array_length(j, '$.節.読んだ範囲.ファイル') FROM 根) AS nfiles, (SELECT json_array_length(j, '$.節.読んだ範囲.候補') FROM 根) AS ncands,
  (SELECT json_array_length(j, '$.節.読んだ範囲.見出しの分け方') FROM 根) AS nsplits,
  (SELECT count(*) FROM 流れ) AS nflows, (SELECT count(*) FROM 流れ WHERE 落) AS ndropped,
  (SELECT count(*) FROM 塊) AS nbiz, (SELECT count(*) FROM ドメイン) AS ndom, (SELECT count(*) FROM ドメイン WHERE d <> '') > 0 AS hasDom,
  (SELECT count(*) FROM 区分 WHERE (SELECT hasK FROM 有) AND k IN (SELECT kubun FROM s)) AS nkubun,
  (SELECT count(DISTINCT src) FROM s WHERE src IN ('業務の資料', '詳細設計')) AS nsrc;

CREATE VIEW 出力 AS
SELECT json_object(
  'S', S, 'join', 結合, 'name', name, 'wbrName', wbr(name), 'next', 'テスト仕様書-' || S || '.html',
  'stage', CASE S WHEN '結合' THEN json_object('cls', 'join', 'view', '機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)')
    WHEN '総合' THEN json_object('cls', 'all', 'view', '業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)') END,
  'materials', json((SELECT json_group_array(json_object('sep', CASE WHEN i = 0 THEN '' ELSE '、' END, 'base', base(p)) ORDER BY i) FROM 資料)),
  'nmaterials', (SELECT count(*) FROM 資料), 'scope', strip(根.j ->> '$.確かめる範囲'),
  'hasK', hasK, 'hasSrc', hasSrc, 'hasLink', hasLink, 'sentenceHead', CASE WHEN 結合 OR hasMain THEN 'シナリオ文' ELSE '名前' END,
  'tableCls', CASE WHEN 結合 THEN 'scn-join' ELSE 'scn-all' END, 'ncols', CASE WHEN 結合 THEN 2 + hasK + hasSrc + hasLink ELSE 4 END,
  'kpis', json_array(json_object('label', 'シナリオ', 'n', total, 'sub', '主要 ' || main || '・例外 ' || (total - main), 'warn', 0),
    json_object('label', '網羅で確かめていないもの', 'n', ncover - ok, 'sub', ncover || ' 件のうち ' || ok || ' 件を確かめている', 'warn', ncover > ok),
    json_object('label', '仮に決めた点', 'n', ntmp, 'sub', '確かめる相手に聞く', 'warn', ntmp > 0),
    json_object('label', '業務の資料への指摘', 'n', nfind, 'sub', findKinds, 'warn', nfind > 0)),
  'menu', json_array(json_object('v', 'scn', 'label', 'シナリオ', 'n', total, 'warn', 0, 'group', 0),
    json_object('v', 'cover', 'label', '網羅の表', 'n', ncover, 'warn', 0, 'group', 0), json_object('v', 'tmp', 'label', '仮に決めた点', 'n', ntmp, 'warn', 0, 'group', 1),
    json_object('v', 'gaps', 'label', '足りない箇所', 'n', ngap, 'warn', 0, 'group', 0), json_object('v', 'findings', 'label', '業務の資料への指摘', 'n', nfind, 'warn', nfind > 0, 'group', 0),
    json_object('v', 'read', 'label', '読んだ範囲', 'n', nfiles, 'warn', 0, 'group', 0), json_object('v', 'flows', 'label', '数えた流れと決めごと', 'n', ndropped, 'warn', 0, 'group', 0)),
  -- シナリオの画面
  'total', total, 'hasDom', hasDom, 'domSelect', hasDom AND ndom >= 2, 'bizSelect', nbiz >= 2, 'oneBiz', nbiz = 1,
  'doms', json((SELECT json_group_array(json_object('k', k, 'label', coalesce(nullif(d, ''), 'ドメインなし'), 'n', n) ORDER BY o) FROM ドメイン)),
  'allBiz', json((SELECT json_group_array(json_object('k', k, 'dk', dk, 'b', biz, 'n', n) ORDER BY dorder, o) FROM 塊)),
  'hasFilter', (hasDom AND ndom >= 2) OR nbiz >= 2,
  'hasScnFilter', (hasDom AND ndom >= 2) OR nbiz >= 2 OR nkubun >= 2 OR (結合 AND hasSrc AND nsrc >= 2),
  'kPills', CASE WHEN nkubun >= 2 THEN json_object('total', total, 'kinds', json((SELECT json_group_array(json_object('k', k, 'n', (SELECT count(*) FROM s WHERE kubun = 区分.k)) ORDER BY o)
    FROM 区分 WHERE k IN (SELECT kubun FROM s)))) END,
  'srcSelect', 結合 AND hasSrc AND nsrc >= 2,
  'srcKinds', json((SELECT json_group_array(json_object('s', k, 'n', (SELECT count(*) FROM s WHERE src = k)) ORDER BY o)
    FROM (SELECT 1 AS o, '業務の資料' AS k UNION ALL SELECT 2, '詳細設計') WHERE k IN (SELECT src FROM s))),
  'scnLead', CASE WHEN 結合 THEN total || ' 件' || CASE WHEN nbiz >= 2 THEN '。業務' || CASE WHEN hasDom THEN 'とドメイン' ELSE '' END || 'ごとの塊で並べている。' ELSE '' END
    ELSE total || ' 件(主要 ' || main || '、例外 ' || (total - main) || ')' || CASE WHEN nbiz >= 2 THEN '。業務' || CASE WHEN hasDom THEN 'とドメイン' ELSE '' END || 'ごとの塊で並べている。' ELSE '。' END || '1 件を押すと、流れが開く。' END,
  'tiers', json((SELECT json_group_array(json_object('k', D.k, 'label', coalesce(nullif(D.d, ''), 'ドメインなし'), 'nbiz', (SELECT count(*) FROM 塊 WHERE dk = D.k),
      'count', (SELECT count FROM 件数 WHERE 範 = D.k),
      'bizs', json((SELECT json_group_array(json_object('k', B.k, 'dk', B.dk, 'b', B.biz, 'count', (SELECT count FROM 件数 WHERE 範 = B.k),
        'items', json((SELECT json_group_array(json(行.o) ORDER BY 行.i) FROM 行 JOIN 所属 m ON m.i = 行.i WHERE m.k = B.k))) ORDER BY B.o) FROM 塊 B WHERE B.dk = D.k))) ORDER BY D.o) FROM ドメイン D)),
  'hasChains', EXISTS (SELECT 1 FROM 連なり WHERE step = 1),
  'chains', json((SELECT json_group_array(json_object('nodes', json(nodes)) ORDER BY start) FROM (SELECT w.start AS start, json_group_array(json_object('arrow', w.step > 0, 'id', s.id, 'low', lc(s.id),
    'title', strip(s.j ->> '$.名前')) ORDER BY w.step) AS nodes FROM 連なり w JOIN s ON s.i = w.i GROUP BY w.start HAVING count(*) >= 2))),
  'conds_', json((SELECT json_group_array(json(obj) ORDER BY dorder, o) FROM 条件の欄 WHERE (SELECT S FROM 根) = '総合')),
  -- 網羅の表
  'ncover', ncover, 'ok', ok, 'ng', ncover - ok,
  'ctiers', json((SELECT json_group_array(json_object('k', D.k, 'label', coalesce(nullif(D.d, ''), 'ドメインなし'), 'nbiz', (SELECT count(*) FROM 塊 WHERE dk = D.k),
      'bizs', json((SELECT json_group_array(json_object('k', B.k, 'dk', B.dk, 'b', B.biz, 'ncrows', (SELECT count(*) FROM 塊の網羅 c WHERE c.k = B.k),
        'crows', json((SELECT json_group_array(json(r.o) ORDER BY r.i) FROM 塊の網羅 c JOIN 網羅の行 r ON r.i = c.i WHERE c.k = B.k))) ORDER BY B.o) FROM 塊 B WHERE B.dk = D.k))) ORDER BY D.o) FROM ドメイン D)),
  'loose', json((SELECT CASE WHEN count(*) > 0 THEN json_object('n', count(*), 'crows', json_group_array(json(o) ORDER BY i)) END FROM 網羅の行 r WHERE r.i NOT IN (SELECT i FROM 覆う))),
  -- 補足の画面
  'tmpTable', CASE WHEN ntmp > 0 THEN json_object('fold', ntmp > 40, 'label', '仮に決めた点の表', 'n', ntmp,
    'rows', json((SELECT json_group_array(json_object('no', no, 'unread', rich(j ->> '$.テストベースのどこが読めなかったか'), 'decided', rich(j ->> '$.仮に決めた中身'), 'ask', j ->> '$.確かめる相手',
      'finding', CASE WHEN nullif(j ->> '$.指摘', '') IS NOT NULL THEN flink(j ->> '$.指摘') END,
      'used', json((SELECT json_group_array(json_object('sp', CASE WHEN r = 1 THEN '' ELSE ' ' END, 'id', id, 'low', lc(id)) ORDER BY r)
        FROM (SELECT id, row_number() OVER (ORDER BY i, n) AS r FROM 使う u WHERE u.no = 仮.no)))) ORDER BY i) FROM 仮))) END,
  'gapTable', CASE WHEN ngap > 0 THEN json_object('fold', ngap > 40, 'label', '足りない箇所の表', 'n', ngap,
    'rows', json((SELECT json_group_array(json_object('gkind', e.value ->> '$.種類', 'what', rich(e.value ->> '$.名前'), 'unread', rich(e.value ->> '$.テストベースのどこに書かれていなかったか'),
      'ask', e.value ->> '$.確かめる相手', 'finding', flink(e.value ->> '$.指摘')) ORDER BY e.key) FROM json_each(根.j, '$.節.足りない箇所') e))) END,
  'nfind', nfind, 'findKinds', findKinds, 'hasFindings', nfind > 0,
  'frows', json((SELECT json_group_array(json_object('nl', r > 1, 'no', no, 'fkind', kind, 'place', strip(j ->> '$.場所'), 'problem', strip(j ->> '$.問題'), 'ask', j ->> '$.確かめる相手',
    'fix', strip(j ->> '$.直し方の案'), 'effect', strip(j ->> '$.影響'), 'file', j ->> '$.ファイル', 'line', j ->> '$.行') ORDER BY r)
    FROM (SELECT *, row_number() OVER (ORDER BY j ->> '$.番号', i) AS r FROM 指摘))),
  -- 読んだ範囲
  'nfiles', nfiles, 'nsplits', nsplits, 'ncands', ncands, 'hasFiles', nfiles > 0,
  'files', json((SELECT json_group_array(json_object('base', base(e.value ->> '$.テストベースのファイル'), 'lines', e.value ->> '$.行の数', 'range', e.value ->> '$.読んだ行の範囲') ORDER BY e.key)
    FROM json_each(根.j, '$.節.読んだ範囲.ファイル') e)),
  'candTable', CASE WHEN ncands > 0 THEN json_object('fold', ncands > 40, 'label', '候補の表', 'n', ncands,
    'rows', json((SELECT json_group_array(json_object('what', rich(e.value ->> '$.名前'), 'depth', e.value ->> '$.中身の濃さ', 'handle', e.value ->> '$.扱い',
      'from', json((SELECT json_group_array(json_object('base', base(o.value ->> '$.ファイル'), 'heading', strip(o.value ->> '$.見出し'), 'range', o.value ->> '$.行の範囲') ORDER BY o.key)
        FROM json_each(e.value, '$.出典') o))) ORDER BY e.key) FROM json_each(根.j, '$.節.読んだ範囲.候補') e))) END,
  'splitTable', CASE WHEN nsplits > 0 THEN json_object('fold', nsplits > 40, 'label', '見出しの分け方の表', 'n', nsplits,
    'rows', json((SELECT json_group_array(json_object('base', base(e.value ->> '$.ファイル'), 'heading', strip(e.value ->> '$.見出し'), 'hk', CASE e.value ->> '$.分け方' WHEN '範囲' THEN 'range' ELSE 'ref' END,
      'how', e.value ->> '$.分け方', 'why', rich(e.value ->> '$.決め手になった文'),
      'finding', CASE WHEN nullif(e.value ->> '$.指摘', '') IS NOT NULL THEN flink(e.value ->> '$.指摘') END) ORDER BY e.key) FROM json_each(根.j, '$.節.読んだ範囲.見出しの分け方') e))) END,
  -- 数えた流れと決めごと
  'ncounted', nflows - ndropped, 'ndropped', ndropped,
  'dropTable', CASE WHEN ndropped > 0 THEN json_object('fold', ndropped > 40, 'label', '数えなかった流れの表', 'n', ndropped,
    'rows', json((SELECT json_group_array(json_object('no', j ->> '$.番号', 'flow', rich(j ->> '$.流れ'), 'why', rich(j ->> '$.理由'),
      'from', json((SELECT json_group_array(json_object('text', base(o.value ->> '$.ファイル') || ' ' || (o.value ->> '$.行の範囲') || ' 行') ORDER BY o.key) FROM json_each(流れ.j, '$.出典') o))) ORDER BY i)
      FROM 流れ WHERE 落))) END,
  'rules', json((SELECT json_group_array(json_object('a', e.value ->> '$.決めごと', 'b_', e.value ->> '$.値', 'c', e.value ->> '$.根拠') ORDER BY e.key) FROM json_each(根.j, '$.テストの決めごと') e)),
  'hasMissing', EXISTS (SELECT 1 FROM json_each(根.j, '$.見つからない資料')),
  'notFound', json((SELECT json_group_array(json_object('a', e.value ->> '$.情報', 'b_', e.value ->> '$.種類', 'c', e.value ->> '$.パス', 'd', e.value ->> '$.値') ORDER BY e.key) FROM json_each(根.j, '$.見つからない資料') e)),
  'summary', json_object('stage', S, 'scenarios', total, 'main', main, 'exception', total - main,
    'sections', json_object('網羅', ncover, '仮に決めた点', ntmp, '足りない箇所', ngap, '業務の資料への指摘', nfind, '読んだ範囲-ファイル', nfiles, '読んだ範囲-候補', ncands, '見出しの分け方', nsplits, '数えなかった流れ', ndropped),
    'ids', json((SELECT json_group_array(id ORDER BY i) FROM s)), 'steps', json((SELECT json_group_array(json_array_length(j, '$.流れ') ORDER BY i) FROM s)),
    'pages', json_array('state', 'scn', 'cover', 'tmp', 'gaps', 'findings', 'read', 'flows', 'record', 'guide'))
) AS json FROM 根, 名, 有, 数;
-- ■ show-report.sql
-- シナリオを作ったことを伝える 11 行を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-report.sql" シナリオ=<シナリオの JSON> html:=<シナリオの HTML>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'シナリオのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = 'html') AS h, (SELECT 中身 FROM ファイル WHERE 名前 = 'シナリオ') AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-report.sql" シナリオ=<シナリオの JSON のパス> html:=<シナリオの HTML のパス> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM v WHERE ifnull(p, '') = '' OR ifnull(h, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT p, p || ' を JSON として読めない(' || e.値 || ')', '前の step が JSON を書いたかを確かめてから、もう一度実行する', 1 FROM v, 値 e WHERE e.名前 = 'シナリオの誤り';
CREATE VIEW 節 AS SELECT *, json_extract(j, '$."節"') AS s, json_extract(j, '$."節"."今回の状態"') AS st, json_extract(j, '$."節"."今回の状態"."前の回"') = 'なし' AS 初回 FROM v;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(
  'シナリオを作りました',
  '- シナリオの JSON: ' || p,
  '- シナリオの HTML: ' || h,
  '- シナリオ: ' || json_array_length(j, '$."シナリオ"') || ' 件(追加したシナリオ: ' || ifnull((SELECT group_concat(value, '、') FROM json_each(st, '$."追加したシナリオ"')), 'なし') || ')',
  '- 網羅: 確かめている ' || (SELECT count(*) FROM json_each(s, '$."網羅"') WHERE json_extract(value, '$."網羅"') = '○') || ' 件、確かめていない ' || (SELECT count(*) FROM json_each(s, '$."網羅"') WHERE json_extract(value, '$."網羅"') = '×') || ' 件、全 ' || json_array_length(s, '$."網羅"') || ' 件(' || p || ' の `節.網羅`)',
  '- 前の回との差: ' || CASE WHEN 初回 THEN 'なし(この工程の 1 回目)' ELSE '消えた指摘 ' || json_array_length(st, '$."消えた指摘"') || ' 件、増えた指摘 ' || json_array_length(st, '$."増えた指摘"') || ' 件、残った指摘 ' || json_array_length(st, '$."残った指摘"') || ' 件、仮に決めた点 ' || json_extract(st, '$."仮に決めた点の件数"."前の回"') || ' 件 → ' || json_extract(st, '$."仮に決めた点の件数"."今回"') || ' 件' END,
  '- 足りない箇所: ' || json_array_length(s, '$."足りない箇所"') || ' 件(' || p || ' の `節.足りない箇所`)',
  '- 仮に決めた点: ' || json_array_length(s, '$."仮に決めた点"') || ' 件(' || p || ' の `節.仮に決めた点`)',
  '- 指摘: ' || (SELECT group_concat(k.value || ' ' || (SELECT count(*) FROM json_each(s, '$."業務の資料への指摘"') f WHERE json_extract(f.value, '$."種類"') = k.value) || ' 件', '、') FROM json_each('["欠落","矛盾","曖昧"]') k) || '(' || p || ' の `節.業務の資料への指摘`)',
  '- 読んだ範囲: ' || json_array_length(s, '$."読んだ範囲"."ファイル"') || ' ファイルの、確定した置き場の見出しを読んだ(' || p || ' の `確定した置き場`)',
  '- 数えなかった流れ: ' || (SELECT count(*) FROM json_each(ifnull(json_extract(j, '$."数えた流れ"'), '[]')) f WHERE NOT ifnull(json_extract(f.value, '$."数える"'), 0)) || ' 件(' || p || ' の `数えた流れ`)'
) FROM 節;
-- ■ split-bundles.sql
-- 確定した置き場の業務の資料の見出しを、本文の行の数の和が 2000 行を超えない束に、置き場の順に切り、束の一覧の JSON を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/split-bundles.sql --事実 places-to-headings.mjs 一時:=<一時フォルダのパス> 作業:=<作業フォルダ>
-- 終了: 0 は書けた。1 は読めないか、業務の資料の見出しが 0 件か、書く JSON が形のファイルに合わないか、書けない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 結果(v) AS SELECT 中身 FROM ファイル WHERE 名前 = '見出しの結果';
CREATE VIEW 対象(i, ファイル, 見出し, 範囲, 行数) AS
  SELECT row_number() OVER (ORDER BY CAST(j.key AS INTEGER)), j.value ->> 'ファイル', COALESCE(NULLIF(j.value ->> '見出し', ''), '(見出しの前)'), j.value ->> '行の範囲',
    CAST(iif(instr(j.value ->> '行の範囲', '-'), substr(j.value ->> '行の範囲', instr(j.value ->> '行の範囲', '-') + 1), j.value ->> '行の範囲') AS INTEGER)
      - CAST(j.value ->> '行の範囲' AS INTEGER) + 1
  FROM 結果, json_each(結果.v, '$.headings') j WHERE j.value ->> '種類' = '業務の資料';
-- 1 つ前の束に足すと 2000 行を超えるときだけ、新しい束を始める(1 つの見出しが超えても、その見出しだけで 1 つの束にする)
CREATE VIEW 束(i, 番号, 和) AS
  WITH RECURSIVE r(i, 番号, 和) AS (
    SELECT i, 2, 行数 FROM 対象 WHERE i = 1
    UNION ALL SELECT t.i, r.番号 + (r.和 + t.行数 > 2000), iif(r.和 + t.行数 > 2000, t.行数, r.和 + t.行数) FROM r JOIN 対象 t ON t.i = r.i + 1)
  SELECT * FROM r;
CREATE VIEW 一覧表(番号, v) AS SELECT b.番号, json_object('部分の番号', b.番号, '見出し', json_group_array(json_object('ファイル', t.ファイル, '見出し', t.見出し, '行の範囲', t.範囲, '行の数', t.行数) ORDER BY t.i))
  FROM 束 b JOIN 対象 t ON t.i = b.i GROUP BY b.番号;
CREATE VIEW 引数(一時) AS SELECT a.値 FROM 値 a, 値 b WHERE a.名前 = '一時' AND b.名前 = '作業' AND a.値 <> '' AND b.値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、一時:=<一時フォルダのパス> 作業:=<作業フォルダ> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT '置き場.json', '置き場.json を読めない(' || 値 || ')', '読む範囲を確定する step を実行してから、もう一度実行する', 1 FROM 値 WHERE 名前 = '読めない' AND EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT '置き場', (SELECT group_concat(j.value, ' / ' ORDER BY CAST(j.key AS INTEGER)) FROM 結果, json_each(結果.v, '$.errors') j), '読む範囲を確定する step をもう一度実行してから、もう一度実行する', 1
    FROM 結果 WHERE json_array_length(v, '$.errors') > 0
  UNION ALL SELECT '置き場', '業務の資料の見出しが 0 件で、シナリオを作る材料がない', '入力の定義の「資料との対応」に、業務の資料を指してから、もう一度頼む', 1
    FROM 結果 WHERE json_array_length(v, '$.errors') = 0 AND NOT EXISTS (SELECT 1 FROM 対象);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/束の一覧.json', 'json', json((SELECT json_group_array(json(v) ORDER BY 番号) FROM 一覧表)), '形', '../references/束の一覧の形.schema.json')) FROM 引数
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイル {形} に合わない({最初})', '次', '置き場.json を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', '置き場.json を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('束の件数', count(*), '部分の番号', json_group_array(番号 ORDER BY 番号))) FROM 一覧表;
-- ■ シナリオの決まり.sql
-- シナリオの JSON(シナリオ-<工程>.json)が、シナリオの決まり(すべてのシナリオが実在する出典を持つ、仮に決めた点がシナリオから指される、網羅の × の行が足りない箇所と指摘を持つ、出典が確定した置き場の中にある)に合うかを確かめる。工程が総合のときは、条件の表の形と、表の全部の行がシナリオの出典にあることも確かめる。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/シナリオの決まり.sql" 対象=<シナリオの JSON> [根:=<業務の資料の相対パスを解くフォルダ>]
-- 終了: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
-- 業務とドメインの取り方は、references/シナリオの割り出しの決まり.md の章「業務とドメインの取り方」と同じ。書き手(write-scenarios-json.js)と流れの表の検査(count-flows.mjs)は、出す物の 欄 と 条件の行 を読む
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '対象のパス') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '対象の誤り') AS 誤り,
  coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '対象'), '{}') AS j, coalesce((SELECT 値 FROM 値 WHERE 名前 = '根'), '.') AS 根;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '理由: 引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/シナリオの決まり.sql" 対象=<シナリオの JSON のパス> [根:=<フォルダ>] の形でない' || char(10) || 'ユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する', NULL, 2
    FROM 引 WHERE (道 IS NULL AND NOT EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '対象')) OR 根 = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 道, '理由: ' || 道 || ' を JSON として読めない(' || CASE WHEN 誤り GLOB 'E[A-Z]*:*' THEN substr(誤り, 1, instr(誤り, ':') - 1) ELSE 誤り END || ')' || char(10) || 'ユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する', NULL, 1 FROM 引 WHERE 誤り IS NOT NULL;

CREATE VIEW 配(k, i, v) AS
  SELECT n.k, CAST(e.key AS INTEGER), CASE WHEN e.type IN ('object', 'array') THEN e.value ELSE json_quote(e.value) END
  FROM 引, (SELECT 'シナリオ' AS k UNION ALL SELECT '業務の資料' UNION ALL SELECT '業務の指定' UNION ALL SELECT '確定した置き場' UNION ALL SELECT '節.仮に決めた点' UNION ALL SELECT '節.足りない箇所' UNION ALL SELECT '節.網羅') n,
    json_each(CASE WHEN json_type(引.j, '$.' || n.k) = 'array' THEN 引.j -> ('$.' || n.k) ELSE '[]' END) e;
CREATE TABLE 場(i INTEGER, sc TEXT);
INSERT INTO 場 SELECT i, v FROM 配 WHERE k = 'シナリオ';
CREATE TABLE 全 AS SELECT i, v ->> '$' AS f FROM 配 WHERE k = '業務の資料';
CREATE TABLE 指 AS SELECT i, v ->> '$' AS d FROM 配 WHERE k = '業務の指定';
CREATE TABLE 置 AS SELECT i, v ->> '$.情報' AS 情報, v ->> '$.ファイル' AS f, v ->> '$.行の範囲' AS 範 FROM 配 WHERE k = '確定した置き場';
-- シナリオの出典(順 0)と、流れの段の出典(順 1)
CREATE TABLE 出 AS
  SELECT s.i, 0 AS 順, CAST(e.key AS INTEGER) AS j, e.value AS src FROM 場 s, json_each(CASE WHEN json_type(s.sc, '$.出典') = 'array' THEN s.sc -> '$.出典' ELSE '[]' END) e
  UNION ALL SELECT s.i, 1, CAST(e.key AS INTEGER), e.value -> '$.出典' FROM 場 s, json_each(CASE WHEN json_type(s.sc, '$.流れ') = 'array' THEN s.sc -> '$.流れ' ELSE '[]' END) e
    WHERE json_type(CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END, '$.出典') = 'object';
CREATE TABLE 有出 AS SELECT DISTINCT i FROM 出 WHERE 順 = 0;
-- 欄を取る出典は、流れの最初の業務の手順の出典(ないときはシナリオの出典の最初)
CREATE TABLE 元 AS SELECT i, src ->> '$.ファイル' AS f, src ->> '$.行の範囲' AS 範 FROM (SELECT s.i, coalesce((SELECT src FROM 出 WHERE 出.i = s.i AND 順 = 1 AND j = 0), (SELECT src FROM 出 WHERE 出.i = s.i AND 順 = 0 AND j = 0)) AS src FROM 場 s) WHERE src IS NOT NULL;

-- 読む資料。道 は、根から解いた道
CREATE TABLE 資 AS SELECT f, CASE WHEN f GLOB '/*' THEN 道(f, '.') ELSE 道(根, f) END AS p FROM 引, (SELECT src ->> '$.ファイル' AS f FROM 出 UNION SELECT f FROM 全 UNION SELECT f FROM 置 UNION SELECT f FROM 元) WHERE f IS NOT NULL;
CREATE INDEX 資の名 ON 資(f);
CREATE TABLE 文 AS SELECT p, 全文(p) AS t FROM (SELECT DISTINCT p FROM 資);
CREATE TABLE 行 AS SELECT p, CAST(e.key AS INTEGER) + 1 AS n, e.value AS l FROM 文, json_each(分ける(t, '\r?\n')) e WHERE t IS NOT NULL;
CREATE UNIQUE INDEX 行の番号 ON 行(p, n);
-- コードブロックの中の「#」は見出しに数えない
CREATE TABLE 見出し AS WITH RECURSIVE r(p, n, 柵, 中) AS (
  SELECT p, 0, '', 0 FROM 文 WHERE t IS NOT NULL
  UNION ALL SELECT r.p, 行.n, CASE WHEN 全部の語('^(`{3,}|~{3,})', 行.l) ->> 0 IS NULL THEN r.柵 WHEN r.柵 = substr(行.l, 1, 1) THEN '' WHEN r.柵 = '' THEN substr(行.l, 1, 1) ELSE r.柵 END,
    r.柵 <> '' OR 全部の語('^(`{3,}|~{3,})', 行.l) ->> 0 IS NOT NULL FROM r JOIN 行 ON 行.p = r.p AND 行.n = r.n + 1)
  SELECT r.p, r.n, length(全部の語('^(#{1,6})\s', 行.l) ->> 0) AS 深, 全部の語('^#{1,6}\s+(.*?)\s*$', 行.l) ->> 0 AS 名
  FROM r JOIN 行 ON 行.p = r.p AND 行.n = r.n WHERE NOT r.中 AND regexp('^#{1,6}\s+', 行.l);
CREATE INDEX 見出しの場所 ON 見出し(p, n);
CREATE VIEW 名(p, n, 深, 名) AS SELECT p, n, 深, 刈る(CASE WHEN regexp('^\d+(?:\.\d+)*[.\s　]+', 名) THEN substr(名, length(全部の語('^\d+(?:\.\d+)*[.\s　]+', 名) ->> 0) + 1) ELSE 名 END) FROM 見出し;
CREATE VIEW 尾なし(p, n, 深, 名) AS SELECT p, n, 深, coalesce(nullif(CASE WHEN regexp('(?:の業務フロー|の業務の流れ|の業務|の状態の移り変わり|の状態遷移|のフロー|の流れ|のユースケース|のシーケンス)$', 名)
  THEN substr(名, 1, length(名) - length(全部の語('(?:の業務フロー|の業務の流れ|の業務|の状態の移り変わり|の状態遷移|のフロー|の流れ|のユースケース|のシーケンス)$', 名) ->> 0)) ELSE 名 END, ''), 名) FROM 名;
CREATE VIEW 最初の名(p, 名) AS SELECT p, 名 FROM 尾なし x WHERE n = (SELECT min(n) FROM 見出し h WHERE h.p = x.p);

-- ファイルの道の部分(空と . は除く)と、業務の資料の共通のフォルダの深さ、資料の種類
CREATE TABLE 部 AS SELECT f, row_number() OVER (PARTITION BY f ORDER BY CAST(e.key AS INTEGER)) - 1 AS k, e.value AS s FROM 資 d, json_each(分ける(d.f, '/')) e WHERE e.value NOT IN ('', '.');
CREATE INDEX 部の番号 ON 部(f, k);
CREATE VIEW 数(f, 数) AS SELECT f, max(k) + 1 FROM 部 GROUP BY f;
CREATE TABLE 共 AS WITH RECURSIVE c(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM c WHERE EXISTS (SELECT 1 FROM 全)
    AND NOT EXISTS (SELECT 1 FROM 全 a WHERE NOT EXISTS (SELECT 1 FROM 部 x, 部 y, 数 WHERE x.f = a.f AND x.k = c.k AND 数.f = a.f AND x.k < 数.数 - 1 AND y.f = (SELECT f FROM 全 ORDER BY i LIMIT 1) AND y.k = c.k AND y.s = x.s))) SELECT max(k) AS n FROM c;
CREATE TABLE 種 AS SELECT f, CASE WHEN regexp('[Ss][Ee][Qq][Uu][Ee][Nn][Cc][Ee]|シーケンス', rel) THEN 'sequence' WHEN regexp('[Ff][Ll][Oo][Ww]|業務フロー|業務の流れ', rel) THEN 'flow' WHEN regexp('設計|[Dd][Ee][Ss][Ii][Gg][Nn]', rel) THEN 'design' ELSE 'other' END AS 種
  FROM (SELECT d.f, coalesce((SELECT group_concat(s, '/' ORDER BY k) FROM 部 x, 共 WHERE x.f = d.f AND x.k >= n), '') AS rel FROM 資 d);

-- 出典の見出しから上の見出し(近い順)
CREATE TABLE 鎖 AS SELECT m.i, h.p, h.n, h.深, h.名 FROM 元 m JOIN 資 d ON d.f = m.f
  JOIN (SELECT i, coalesce(nullif(CAST(範 AS INTEGER), 0), 1) AS 始 FROM 元) s ON s.i = m.i JOIN 名 h ON h.p = d.p AND h.n <= s.始
  WHERE h.n = (SELECT max(n) FROM 見出し x WHERE x.p = d.p AND x.n <= s.始) OR h.深 < (SELECT min(深) FROM 見出し x WHERE x.p = d.p AND x.n > h.n AND x.n <= s.始);
CREATE TABLE 生 AS SELECT 鎖.i, 見出し.名 AS 生名 FROM 鎖 JOIN 見出し ON 見出し.p = 鎖.p AND 見出し.n = 鎖.n;
CREATE TABLE 欄 AS SELECT m.i, m.f, CASE WHEN (SELECT count(*) FROM 指) = 1 THEN (SELECT d FROM 指) ELSE coalesce(
    (SELECT d FROM 指 WHERE instr(m.f, d) OR EXISTS (SELECT 1 FROM 生 WHERE 生.i = m.i AND instr(生名, d)) ORDER BY 指.i LIMIT 1),
    CASE (SELECT 種 FROM 種 WHERE 種.f = m.f)
      WHEN 'flow' THEN (SELECT 名 FROM 最初の名 JOIN 資 USING (p) WHERE 資.f = m.f)
      WHEN 'sequence' THEN CASE WHEN (SELECT count(*) FROM 全 a JOIN 種 t ON t.f = a.f WHERE a.f <> m.f AND 名前(a.f) = 名前(m.f) AND t.種 = 'flow') = 1
        THEN (SELECT x.名 FROM 全 a JOIN 種 t ON t.f = a.f JOIN 資 d ON d.f = a.f JOIN 最初の名 x ON x.p = d.p WHERE a.f <> m.f AND 名前(a.f) = 名前(m.f) AND t.種 = 'flow' LIMIT 1) END
      WHEN 'other' THEN coalesce((SELECT 全部の語('^(.+?)の?(?:業務フロー|業務の流れ|業務)$', 名) ->> 0 FROM 鎖 WHERE 鎖.i = m.i AND regexp('^(.+?)の?(?:業務フロー|業務の流れ|業務)$', 名) ORDER BY n DESC LIMIT 1),
        (SELECT t.名 FROM 尾なし t JOIN 資 d ON d.p = t.p WHERE d.f = m.f ORDER BY t.深 <> 1, t.n LIMIT 1))
    END) END AS 業務,
  coalesce((SELECT 全部の語('^(.+?)の?ドメイン$', 名) ->> 0 FROM 鎖 WHERE 鎖.i = m.i AND regexp('^(.+?)の?ドメイン$', 名) ORDER BY n DESC LIMIT 1),
    (SELECT s FROM 部 x, 数, 共 WHERE x.f = m.f AND 数.f = m.f AND x.k >= 共.n AND x.k < 数.数 - 1 AND NOT regexp('^[0-9０-９]', s) ORDER BY k LIMIT 1), '') AS ドメイン, 1 AS 取れた
  FROM 元 m;
UPDATE 欄 SET 業務 = coalesce(全部の語('^([\s\S]+)\.[^.]+$', 名前(f)) ->> 0, 名前(f)), 取れた = 0 WHERE 業務 IS NULL;

CREATE TABLE 外れ(g INTEGER, a INTEGER, b INTEGER, c INTEGER, m TEXT);
CREATE VIEW 札(i, 札) AS SELECT i, 'シナリオ[' || i || '](' || coalesce(sc ->> '$.ID', 'undefined') || ')' FROM 場;
INSERT INTO 外れ SELECT 0, 0, 0, 0, 'シナリオ: 1 件もない' WHERE NOT EXISTS (SELECT 1 FROM 場);
INSERT INTO 外れ SELECT 1, s.i, 0, 0, 札 || '.名前: 名前が重複している: ' || coalesce(sc ->> '$.名前', 'undefined') FROM 場 s JOIN 札 USING (i) WHERE EXISTS (SELECT 1 FROM 場 o WHERE o.i < s.i AND (o.sc -> '$.名前') IS (s.sc -> '$.名前'));
INSERT INTO 外れ SELECT 1, i, 1, 0, 札 || '.出典: 出典がない' FROM 札 WHERE i NOT IN (SELECT i FROM 有出);
CREATE VIEW 出典(i, 順, j, sp, f, 見, 範, p, t, a, b, 形) AS SELECT 出.i, 順, j, 札 || CASE 順 WHEN 0 THEN '.出典[' || j || ']' ELSE '.流れ[' || j || '].出典' END, src ->> '$.ファイル', src ->> '$.見出し', src ->> '$.行の範囲', 資.p, 文.t,
    CAST(src ->> '$.行の範囲' AS INTEGER), CASE WHEN regexp('^\d+(-\d+)?$', src ->> '$.行の範囲') THEN CAST(CASE WHEN instr(src ->> '$.行の範囲', '-') THEN substr(src ->> '$.行の範囲', instr(src ->> '$.行の範囲', '-') + 1) ELSE src ->> '$.行の範囲' END AS INTEGER) END, regexp('^(\d+)(?:-(\d+))?$', src ->> '$.行の範囲')
  FROM 出 JOIN 札 USING (i) LEFT JOIN 資 ON 資.f = src ->> '$.ファイル' LEFT JOIN 文 ON 文.p = 資.p WHERE 出.i IN (SELECT i FROM 有出);
INSERT INTO 外れ SELECT 1, i, 2 + 順, j * 3, sp || '.ファイル: 業務の資料を読めない: ' || coalesce(f, 'undefined') FROM 出典 WHERE t IS NULL;
INSERT INTO 外れ SELECT 1, i, 2 + 順, j * 3 + 1, sp || '.見出し: ' || f || ' に、この名前の見出しがない: ' || coalesce(見, 'undefined') FROM 出典 x WHERE t IS NOT NULL AND 見 IS NOT '(見出しの前)'
  AND NOT EXISTS (SELECT 1 FROM 行 WHERE 行.p = x.p AND (全部の語('^#{1,6}\s+(.*?)\s*$', l) ->> 0) IS x.見);
INSERT INTO 外れ SELECT 1, i, 2 + 順, j * 3 + 2, sp || '.行の範囲: ' || CASE WHEN NOT 形 THEN '形が <開始行>-<終了行> か <行> でない: ' ELSE 'ファイルの行(1〜' || 行数 || ')の外か、終了行が開始行より小さい: ' END || coalesce(範, 'undefined')
  FROM (SELECT *, CASE WHEN t = '' THEN 0 ELSE length(t) - length(replace(t, char(10), '')) + (substr(t, -1) <> char(10)) END AS 行数 FROM 出典) WHERE t IS NOT NULL AND (NOT 形 OR a < 1 OR b < a OR b > 行数);
INSERT INTO 外れ SELECT 1, i, 9, 0, 札 || '.業務: 出典から取った業務の名前(' || 欄.業務 || ')と違う: ' || coalesce(sc -> '$.業務', 'undefined') FROM 欄 JOIN 場 USING (i) JOIN 札 USING (i) WHERE i IN (SELECT i FROM 有出) AND (sc ->> '$.業務') IS NOT 欄.業務;
INSERT INTO 外れ SELECT 1, i, 9, 1, 札 || '.ドメイン: 出典から取ったドメインの名前(' || json_quote(欄.ドメイン) || ')と違う: ' || coalesce(sc -> '$.ドメイン', 'undefined') FROM 欄 JOIN 場 USING (i) JOIN 札 USING (i) WHERE i IN (SELECT i FROM 有出) AND (sc ->> '$.ドメイン') IS NOT 欄.ドメイン;

-- 行の範囲の始まりと終わり
CREATE VIEW 置域(p, a, b) AS SELECT 資.p, CAST(範 AS INTEGER), CAST(CASE WHEN instr(範, '-') THEN substr(範, instr(範, '-') + 1) ELSE 範 END AS INTEGER) FROM 置 JOIN 資 USING (f);
INSERT INTO 外れ SELECT 2, x.i, 順, j, 'シナリオ(' || coalesce(sc ->> '$.ID', 'undefined') || ').' || CASE 順 WHEN 0 THEN '出典[' || j || ']' ELSE '流れ[' || j || '].出典' END || ': 確定した置き場の外の行を指す: ' || f || ' ' || 範
  FROM (SELECT i, 順, j, sp, f, 範, p, a, b FROM 出典 UNION ALL SELECT 出.i, 順, j, '', src ->> '$.ファイル', src ->> '$.行の範囲', 資.p, CAST(src ->> '$.行の範囲' AS INTEGER), CAST(CASE WHEN instr(src ->> '$.行の範囲', '-') THEN substr(src ->> '$.行の範囲', instr(src ->> '$.行の範囲', '-') + 1) ELSE src ->> '$.行の範囲' END AS INTEGER)
    FROM 出 LEFT JOIN 資 ON 資.f = src ->> '$.ファイル' WHERE 出.i NOT IN (SELECT i FROM 有出)) x JOIN 場 USING (i)
  WHERE EXISTS (SELECT 1 FROM 置) AND NOT EXISTS (SELECT 1 FROM 置域 o WHERE o.p = x.p AND o.a <= x.a AND x.b <= o.b);

-- 条件の表。列は、この 4 つをこの順に持つ
CREATE VIEW 欄の字(p, n, l, c) AS SELECT p, n, l, (SELECT json_group_array(刈る(e.value)) FROM json_each(分ける(substr(u, 1 + (substr(u, 1, 1) = '|'), length(u) - (substr(u, 1, 1) = '|') - (substr(u, -1) = '|' AND substr(u, -2, 1) <> '\' AND length(u) > 1)), '(?<!\\)\|')) e) FROM (SELECT p, n, l, 刈る(l) AS u FROM 行);
CREATE TABLE 表 AS SELECT o.i AS 置, o.f, x.p, x.n, x.c, (SELECT group_concat(value, '|') FROM json_each(x.c)) = '条件|取る値|その値で変わる業務の結果|根拠' AS 正
  FROM 置 o JOIN 資 d ON d.f = o.f JOIN 欄の字 x ON x.p = d.p AND x.n >= CAST(o.範 AS INTEGER) AND x.n <= CAST(CASE WHEN instr(o.範, '-') THEN substr(o.範, instr(o.範, '-') + 1) ELSE o.範 END AS INTEGER)
  JOIN 行 s ON s.p = x.p AND s.n = x.n + 1
  WHERE o.情報 = '業務の結果を変える条件' AND instr(x.l, '|') AND instr(s.l, '-') AND regexp('^[\s|:-]+$', s.l)
    AND ((SELECT count(*) FROM json_each(x.c) WHERE value IN ('条件', '取る値', 'その値で変わる業務の結果', '根拠')) >= 2
      OR (EXISTS (SELECT 1 FROM json_each(x.c) WHERE value GLOB '条件*') AND EXISTS (SELECT 1 FROM json_each(x.c) WHERE instr(value, '値'))));
INSERT INTO 外れ SELECT 3, i, 0, 0, '確定した置き場: ファイルを読めない: ' || o.f FROM 置 o JOIN 資 d ON d.f = o.f JOIN 文 ON 文.p = d.p WHERE 情報 = '業務の結果を変える条件' AND t IS NULL;
INSERT INTO 外れ SELECT 3, 置, n, 0, f || ' の ' || n || ' 行の条件の表: 列が「条件」「取る値」「その値で変わる業務の結果」「根拠」の 4 つでない: ' || (SELECT group_concat(value, '、') FROM json_each(c)) FROM 表 WHERE NOT 正;
CREATE TABLE 表行 AS WITH RECURSIVE r(置, f, p, 表, n) AS (
  SELECT 置, f, t.p, t.n, t.n + 2 FROM 表 t JOIN 行 ON 行.p = t.p AND 行.n = t.n + 2 WHERE 正 AND instr(行.l, '|')
  UNION ALL SELECT 置, f, r.p, 表, r.n + 1 FROM r JOIN 行 ON 行.p = r.p AND 行.n = r.n + 1 WHERE instr(行.l, '|'))
  SELECT r.*, json_array_length(c) AS 列, c ->> 0 AS 条件, c ->> 1 AS 値 FROM r JOIN 欄の字 x ON x.p = r.p AND x.n = r.n;
INSERT INTO 外れ SELECT 3, 置, 表, n, f || ' の ' || n || ' 行: ' || CASE WHEN 列 <> 4 THEN '条件の表の行の列の数が ' || 列 || ' である(4 にする)' WHEN 条件 = '' OR 値 = '' THEN '条件の表の行の「条件」か「取る値」が空である' ELSE '条件の表の 1 行に、値が 2 つ以上ある: ' || 値 || '(値 1 つにつき 1 行にする)' END
  FROM 表行 WHERE 列 <> 4 OR 条件 = '' OR 値 = '' OR regexp('[、,，\/／]|または|もしくは', (SELECT group_concat(e.value, '' ORDER BY e.key) FROM json_each(分ける((SELECT group_concat(g.value, '' ORDER BY g.key) FROM json_each(分ける(値, '(?<=[0-9０-９])[,，](?=[0-9０-９]{3}(?![0-9０-９]))')) g),
    '(?<![0-9０-９])(?:[0-9０-９]{4}[\/／][0-9０-９]{1,2}(?:[\/／][0-9０-９]{1,2})?|[0-9０-９]{1,2}[\/／][0-9０-９]{1,2})(?![0-9０-９])')) e));
INSERT INTO 外れ SELECT 3, 置, 表, 1000000 + min(n), f || ' の ' || 表 || ' 行の条件の表: 条件「' || 条件 || '」の行が 1 行しかない(1 つの条件に 2 行以上を書く)' FROM 表行 WHERE 列 = 4 GROUP BY 置, 表, 条件 HAVING count(*) < 2;
CREATE TABLE 条行 AS SELECT min(置 * 10000000 + 表 * 1 + n) AS o, f, p, n, 条件, 値 FROM 表行 WHERE 列 = 4 GROUP BY p, n;
CREATE VIEW 持(o, i) AS SELECT r.o, s.i FROM 条行 r JOIN (SELECT 出.i, 資.p, CAST(src ->> '$.行の範囲' AS INTEGER) AS a, CAST(CASE WHEN instr(src ->> '$.行の範囲', '-') THEN substr(src ->> '$.行の範囲', instr(src ->> '$.行の範囲', '-') + 1) ELSE src ->> '$.行の範囲' END AS INTEGER) AS b FROM 出 JOIN 資 ON 資.f = src ->> '$.ファイル' WHERE 順 = 0) s
  ON s.p = r.p AND r.n BETWEEN s.a AND s.b WHERE (SELECT count(*) FROM 条行 x WHERE x.p = r.p AND x.条件 = r.条件 AND x.n BETWEEN s.a AND s.b) = 1;
INSERT INTO 外れ SELECT 4, o, 0, 0, f || ' の ' || n || ' 行: 条件の表の行(条件「' || 条件 || '」の値「' || 値 || '」)を出典に持つシナリオが無い' FROM 条行 WHERE o NOT IN (SELECT o FROM 持);
-- 条件の表は、工程が総合で、確定した置き場があるときだけ確かめる
DELETE FROM 外れ WHERE g IN (3, 4) AND NOT (SELECT coalesce((j ->> '$.工程') = '総合', 0) FROM 引);

INSERT INTO 外れ SELECT 5, i, 0, 0, '節.仮に決めた点(仮-' || coalesce(v ->> '$.番号', 'undefined') || '): どのシナリオからも指されていない' FROM 配 WHERE k = '節.仮に決めた点'
  AND NOT EXISTS (SELECT 1 FROM 場 s JOIN 有出 USING (i), json_each(coalesce(s.sc -> '$.仮の番号', '[]')) e WHERE e.value IS (配.v ->> '$.番号'));
CREATE TABLE 足 AS SELECT v ->> '$.名前' AS 名前, v ->> '$.指摘' AS 指摘 FROM 配 WHERE k = '節.足りない箇所' ORDER BY i DESC;
INSERT INTO 外れ SELECT 6, min(i), 0, 0, '節.足りない箇所(業務の名前: ' || f || '): 見出しがなく業務の名前を取れないファイルなのに、足りない箇所の行がない' FROM 欄 WHERE NOT 取れた AND i IN (SELECT i FROM 有出) AND NOT EXISTS (SELECT 1 FROM 足 WHERE 名前 = '業務の名前: ' || f) GROUP BY f;
INSERT INTO 外れ SELECT 7, i, 0, 0, '節.網羅(' || (v ->> '$.確かめるべきもの') || '): ' || CASE WHEN NOT EXISTS (SELECT 1 FROM 足 WHERE 名前 = (v ->> '$.種類') || ': ' || (v ->> '$.確かめるべきもの')) THEN '× の行に当たる足りない箇所の行がない(名前は「<種類>: <確かめるべきもの>」)'
    ELSE '確かめていない理由が、足りない箇所の指摘(' || (SELECT 指摘 FROM 足 WHERE 名前 = (v ->> '$.種類') || ': ' || (v ->> '$.確かめるべきもの') LIMIT 1) || ')を持たない' END
  FROM 配 WHERE k = '節.網羅' AND (v ->> '$.網羅') IS '×' AND NOT EXISTS (SELECT 1 FROM 足 WHERE 名前 = (v ->> '$.種類') || ': ' || (v ->> '$.確かめるべきもの') AND instr(coalesce(v ->> '$.確かめていない理由', 'undefined'), 指摘));

-- 次にすること。条件の表の形と値の外れは、直す資料を指す
CREATE VIEW 並び(o, m, 資料) AS SELECT row_number() OVER (ORDER BY g, a, b, c), m, CASE WHEN NOT regexp('^.+? の \d+ 行(?:の条件の表)?: 条件の表の行\(条件', m) THEN 全部の語('^(.+?) の \d+ 行(?:の条件の表)?: ', m) ->> 0 END FROM 外れ;
CREATE VIEW 次(s) AS SELECT CASE WHEN count(資料) = 0 THEN '上の行の箇所を直してから、もう一度実行する' ELSE '資料 ' || (SELECT group_concat(資料, '、' ORDER BY o) FROM (SELECT 資料, min(o) AS o FROM 並び WHERE 資料 IS NOT NULL GROUP BY 資料)) || ' の条件の表を直してから、もう一度頼む'
  || CASE WHEN count(資料) < count(*) THEN '。ほかの行は、上の行の箇所を直してから、もう一度実行する' ELSE '' END END FROM 並び;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '外れ', (SELECT json_group_array(m ORDER BY o) FROM 並び)
  UNION ALL SELECT '次', json_quote((SELECT s FROM 次))
  UNION ALL SELECT '欄', (SELECT json_group_array(json_object('i', i, '業務', 業務, 'ドメイン', ドメイン, '取れた', json(CASE WHEN 取れた THEN 'true' ELSE 'false' END))) FROM 欄)
  UNION ALL SELECT '条件の行', (SELECT json_group_array(json_object('at', f || ' の ' || n || ' 行', 'name', 条件, 'value', 値, '持つ', json((SELECT json_group_array(i) FROM 持 WHERE 持.o = 条行.o))) ORDER BY o) FROM 条行)
  UNION ALL SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_array() ELSE (SELECT json_array('問題なし: ' || 道) FROM 引) END
  UNION ALL SELECT '後で中止', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object('理由', 'シナリオの決まりから外れた箇所が ' || (SELECT count(*) FROM 外れ) || ' 件ある' || char(10) || (SELECT group_concat(m, char(10) ORDER BY o) FROM 並び), '次', (SELECT s FROM 次), '終了', 1) END
    WHERE EXISTS (SELECT 1 FROM 外れ);
-- ■ シナリオを書く引数.sql
-- write-scenarios-json.js の引数の形の確かめ。入力 引数 は {数: 位置の引数の数, 工程: 2 つ目の位置の引数, 前: --prev の値, 部分: --parts-dir の値}(渡されていない値は null)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('引数');
CREATE TABLE 引 AS SELECT 中身 ->> '$."数"' AS 数, 中身 ->> '$."工程"' AS 工程, 中身 ->> '$."前"' AS 前, 中身 ->> '$."部分"' AS 部分 FROM ファイル WHERE 名前 = '引数';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node write-scenarios-json.js <出力の JSON のパス> <結合か総合> <部分の JSON のパス>... [--prev <前の回の JSON のパス>] の形でない', '引数をこの形にそろえて、もう一度実行する', 2
    FROM 引 WHERE 数 < 3 OR coalesce(工程, '') NOT IN ('結合', '総合') OR 前 = '' OR 部分 = '';
-- ■ シナリオを書く止まる文.sql
-- write-scenarios-json.js が止まる条件と文。入力は、次の 3 つのうち 1 つ
--   読めない = {何, 道, 符号, 文}(読めなかった JSON と、誤りの e.code と e.message)
--   上書き = {在る, 同じ, yes}(書く先があるか、中身が同じか、--yes があるか)
--   外れ = {形, 行, 次}(形 は 引用 か 全部。行 は外れの文の配列。次 はシナリオの決まりが返した次にすること)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読 AS SELECT 中身 ->> '$."何"' AS 何, 中身 ->> '$."道"' AS 道, 中身 ->> '$."符号"' AS 符号, 中身 ->> '$."文"' AS 文 FROM ファイル WHERE 名前 = '読めない';
CREATE TABLE 上 AS SELECT 中身 ->> '$."在る"' AS 在る, 中身 ->> '$."同じ"' AS 同じ, 中身 ->> '$."yes"' AS yes FROM ファイル WHERE 名前 = '上書き';
CREATE TABLE 外 AS SELECT 中身 ->> '$."形"' AS 形, coalesce(中身 ->> '$."次"', '上の行の箇所を直してから、もう一度実行する') AS 次,
  (SELECT count(*) FROM json_each(中身, '$."行"')) AS 件,
  (SELECT group_concat(value, CASE f.中身 ->> '$."形"' WHEN '引用' THEN ' / ' ELSE char(10) END ORDER BY key) FROM json_each(f.中身, '$."行"')) AS 並び
  FROM ファイル f WHERE 名前 = '外れ';
-- 次にすることの、最初に出る「上の行の箇所を直して…」だけを、部分の JSON を直す文に替える
CREATE VIEW 直す次(次) AS SELECT CASE WHEN instr(次, 前) THEN substr(次, 1, instr(次, 前) - 1) || '外れの行の箇所を、部分の JSON で直してから、もう一度実行する' || substr(次, instr(次, 前) + length(前)) ELSE 次 END
  FROM 外, (SELECT '上の行の箇所を直してから、もう一度実行する' AS 前);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読めない', 何 || ' ' || 道 || ' を JSON として読めない(' || coalesce(nullif(符号, ''), 文) || ')', 'パスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 読
  UNION ALL SELECT '上書き', '書く先に違う中身のファイルがある', '', 3 FROM 上 WHERE 在る AND NOT 同じ AND NOT yes
  UNION ALL SELECT '引用', 'できた JSON に ' || 件 || ' 件の外れがある(' || 並び || ')', '業務の資料のパスと行を直すか、--root を渡してから、もう一度実行する。何も書いていない', 1 FROM 外 WHERE 形 = '引用' AND 件 > 0
  UNION ALL SELECT '全部', 'できた JSON に ' || 件 || ' 件の外れがある' || char(10) || 並び, (SELECT 次 FROM 直す次) || '。何も書いていない', 1 FROM 外 WHERE 形 = '全部' AND 件 > 0;
-- ■ シナリオ文の確かめ.sql
-- 目的: シナリオの案かシナリオの JSON の欄「シナリオ」の各件のシナリオ文と欄「要素」が、assets/シナリオ文の書き方.json の決まりに合うかを確かめる(references/シナリオ文の書き方.md の決まり)
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/シナリオ文の確かめ.sql --BOMを残す --終了 案=2,2 --終了 決まり=2,2 案=<JSON> 決まり=<シナリオ文の書き方.json> 工程:=<結合か総合。空なら欄「工程」>
-- 終了: 0 は全件合格。1 は外れがある。2 は引数の誤りか、ファイルを読めないか、工程が分からない
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('案', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('決まり', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('工程', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する');
CREATE TABLE 決 AS SELECT 中身 j FROM ファイル WHERE 名前 = '決まり';
CREATE TABLE 工 AS SELECT ifnull(nullif((SELECT 値 FROM 値 WHERE 名前 = '工程'), ''), (SELECT CASE WHEN json_type(中身) = 'object' THEN 中身 ->> '$.工程' END FROM ファイル WHERE 名前 = '案')) 工程;
CREATE TABLE 件 AS SELECT s.key i, CASE WHEN s.type = 'object' THEN s.value ELSE '{}' END sc FROM ファイル f, json_each(CASE WHEN json_type(f.中身, '$.シナリオ') = 'array' THEN f.中身 -> '$.シナリオ' ELSE '[]' END) s WHERE f.名前 = '案';
-- 仮に決めた点の参照【<key>】は、最後の「。」のあとだけに置くので、末尾の並びを除いて見る
CREATE TABLE 本(i INTEGER, b TEXT);
INSERT INTO 本 WITH RECURSIVE r(i, b) AS (
  SELECT i, ifnull(字(sc ->> '$.シナリオ文'), '') FROM 件
  UNION ALL SELECT i, substr(b, 1, length(b) - length(全部の語('【[^【】]*】$', b) ->> '$[0]')) FROM r WHERE b REGEXP '【[^【】]*】$'
) SELECT i, b FROM r WHERE NOT b REGEXP '【[^【】]*】$';
CREATE TABLE 文 AS SELECT 本.i, 件.sc, 本.b,
  length(本.b) + json_array_length(全部の語('[\uD800-\uDBFF]', 本.b)) 字数,
  length(本.b) - length(replace(本.b, '、', '')) 読点 FROM 本 JOIN 件 USING (i);
CREATE TABLE 外れ(i INTEGER, a INTEGER, b INTEGER, 内容 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT i, 1, 0, '仮に決めた点の参照が文の中にある', '【<key>】は、最後の「。」のあとに付ける' FROM 文 WHERE instr(b, '【') > 0;
INSERT INTO 外れ SELECT i, 2, 0, '文が「。」で終わらない', '文を「。」で終える' FROM 文 WHERE substr(b, -1) IS NOT '。';
INSERT INTO 外れ SELECT i, 2, 0, '2 文以上ある', 'シナリオ文は 1 文にする' FROM 文 WHERE substr(b, -1) = '。' AND instr(substr(b, 1, length(b) - 1), '。') > 0;
INSERT INTO 外れ SELECT i, 3, 0, 字数 || ' 字で、上限 ' || (j ->> '$.字数の上限') || ' 字を超える', '要素の語句を短くする' FROM 文, 決 WHERE 字数 > j ->> '$.字数の上限';
INSERT INTO 外れ SELECT i, 4, 0, '読点が ' || 読点 || ' 個で、上限 ' || (j ->> '$.読点の上限') || ' 個を超える', '読点を減らす' FROM 文, 決 WHERE 読点 > j ->> '$.読点の上限';
INSERT INTO 外れ SELECT i, 5, w.key, 'コロン「' || w.value || '」がある', '「<項目>が<値>」のように言葉でつなぐ' FROM 文, 決, json_each(決.j, '$.禁止の文字') w WHERE instr(b, w.value) > 0;
-- 同じ語を続けて、か「の」をはさんで重ねた並び(漢字かカタカナの 2 字以上)
INSERT INTO 外れ SELECT i, 6, 0, '同じ語「' || (分ける(b, '([\p{Script=Han}\p{Script=Katakana}ー]{2,})の?\1') ->> '$[1]') || '」が重なっている', '重なった語を 1 つにする'
  FROM 文 WHERE b REGEXP '([\p{Script=Han}\p{Script=Katakana}ー]{2,})の?\1';
INSERT INTO 外れ SELECT i, 7, w.key, '並び「' || w.value || '」がある', '重なった字を 1 つにする' FROM 文, 決, json_each(決.j, '$.重なりの並び') w WHERE instr(b, w.value) > 0;
INSERT INTO 外れ SELECT i, 8, w.key, '資料にない言い方「' || w.value || '」がある', '資料が書く開始条件か条件の値を書く' FROM 文, 決, json_each(決.j, '$.資料にない言い方') w WHERE instr(b, w.value) > 0;
CREATE TABLE 欄 AS SELECT 文.i, 文.b, n.key k, n.value 名, CASE WHEN json_type(文.sc, '$.要素."' || n.value || '"') = 'text' THEN 刈る(文.sc ->> ('$.要素."' || n.value || '"')) ELSE '' END v
  FROM 文, 工, 決, json_each(決.j, '$.要素の欄."' || 工.工程 || '"') n;
INSERT INTO 外れ SELECT i, 9, k, CASE WHEN v = '' THEN '欄 要素 の ' || 名 || ' が空' ELSE '要素の ' || 名 || '「' || v || '」が文にない' END,
  CASE WHEN v = '' THEN '要素の ' || 名 || ' を短い語句で書く' ELSE '要素の語句を、1 字も変えずに文に入れる' END FROM 欄 WHERE v = '' OR instr(b, v) = 0;
-- 総合
CREATE TABLE 総 AS SELECT 文.* FROM 文, 工 WHERE 工程 = '総合';
INSERT INTO 外れ SELECT i, 10, 0, '文が「' || (j ->> '$.総合の文末') || '」で終わらない', 'どの業務の結果まで確かめるかを、「まで。」で終える' FROM 総, 決 WHERE substr(b, -length(j ->> '$.総合の文末')) IS NOT j ->> '$.総合の文末';
INSERT INTO 外れ SELECT i, 11, 0, '英字「' || (分ける(b, '([A-Za-zＡ-Ｚａ-ｚ]+)') ->> '$[1]') || '」がある', '業務の言葉に置き換える' FROM 総 WHERE b REGEXP '[A-Za-zＡ-Ｚａ-ｚ]';
INSERT INTO 外れ SELECT i, 12, w.key, '語「' || w.value || '」がある', '画面名、項目名、表の名前を、業務の言葉に置き換える' FROM 総, 決, json_each(決.j, '$.総合で禁止の語') w WHERE instr(b, w.value) > 0;
INSERT INTO 外れ SELECT i, 13, s.key, '画面名「' || (s.value ->> '$.名前') || '」がある', '業務の言葉に置き換える'
  FROM 総, json_each(CASE WHEN json_type(sc, '$.流れ') = 'array' THEN sc -> '$.流れ' ELSE '[]' END) s
  WHERE s.type = 'object' AND s.value ->> '$.種類' = '画面' AND ifnull(s.value ->> '$.名前', '') <> '' AND instr(b, s.value ->> '$.名前') > 0;
-- 要素を、ほかの欄に写した値と同じにする
CREATE TABLE 写す(工程 TEXT, a INTEGER, 欄 TEXT, 要素 TEXT);
INSERT INTO 写す VALUES('総合', 14, '担い手', '誰が'), ('総合', 15, '始まりの状態', '状態'), ('総合', 16, '期待する業務の結果', '結果まで'), ('結合', 19, '期待する業務の結果', '渡った先');
INSERT INTO 外れ SELECT i, w.a, 0, '欄 ' || w.欄 || ' が、要素の語句「' || (sc ->> ('$.要素."' || w.要素 || '"')) || '」と違う', '欄 ' || w.欄 || ' に要素の語句を写す'
  FROM 文, 工 JOIN 写す w ON w.工程 = 工.工程
  WHERE json_type(sc, '$."' || w.欄 || '"') IS NOT NULL AND ifnull(sc ->> ('$.要素."' || w.要素 || '"'), '') NOT IN ('', 0)
    AND (json_type(sc, '$."' || w.欄 || '"') IN ('object', 'array') OR (sc ->> ('$."' || w.欄 || '"')) IS NOT (sc ->> ('$.要素."' || w.要素 || '"')));
-- 結合
CREATE TABLE 結 AS SELECT 文.*, 刈る(ifnull(字(sc ->> '$.要素.渡った先'), '')) 先, ifnull(sc ->> '$.要素.どこへ', '') どこへ, ifnull(sc ->> '$.要素.データ', '') データ FROM 文, 工 WHERE 工程 = '結合';
INSERT INTO 外れ SELECT i, 17, 0, '文が、要素の「渡った先」で終わらない', '渡った先の結果で文を終える' FROM 結 WHERE 先 <> '' AND substr(b, -length(先) - 1) IS NOT 先 || '。';
INSERT INTO 外れ SELECT i, 18, 0, '「渡った先」が「どこへ」を繰り返している', '渡った先には、そこで何が登録・表示・更新されるかを書く' FROM 結 WHERE 先 <> '' AND どこへ <> '' AND instr(先, どこへ) > 0;
INSERT INTO 外れ SELECT i, 20, 0, '欄 受け渡すデータ が、要素の「データ」を持たない', '受け渡すデータに、要素の「データ」の語句を入れる' FROM 結
  WHERE データ <> '' AND CASE json_type(sc, '$.受け渡すデータ')
    WHEN 'array' THEN NOT EXISTS(SELECT 1 FROM json_each(sc, '$.受け渡すデータ') e WHERE e.value = データ)
    WHEN 'text' THEN sc ->> '$.受け渡すデータ' <> '' AND instr(sc ->> '$.受け渡すデータ', データ) = 0 ELSE 0 END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, '工程が分からない' 理由, '第 2 引数に「結合」か「総合」を渡す' 直し方, 2 終了, 0 i, 0 a, 0 b FROM 工 WHERE 工程 IS NOT '結合' AND 工程 IS NOT '総合'
  UNION ALL SELECT 'シナリオ「' || CASE WHEN json_type(sc, '$.名前') IS NULL THEN 'undefined' ELSE ifnull(字(sc ->> '$.名前'), 'null') END || '」', 内容, 直し方, 1, 外れ.i, a, b FROM 外れ JOIN 件 USING (i), 工 WHERE 工程 IN ('結合', '総合')
) ORDER BY i, a, b;
CREATE VIEW 知らせ AS SELECT 'シナリオ文の確かめに合った(' || (SELECT count(*) FROM 件) || ' 件)。' 文 WHERE NOT EXISTS(SELECT 1 FROM 問題);
-- ■ 値の選びの確かめ.sql
-- 実行者が 値の選び.json に書いた 1 つの {名前} の答えが、候補の全件への答えと、業務のページの行の根拠を持つかを決める。read-definition.mjs が、選ぶ {名前} ごとに呼ぶ
-- 入力: 選び=1 つの {名前} の答え、答える候補=終了コード 3 で出した候補の配列、合う候補=ほかの値の選びとファイルが合う候補の配列(すべて中身)。値: 名=<{名前}>、作業=作業フォルダ、ページ=業務のページの道、ページの表示=文に書く道
-- 問題 は、外れごとに 1 行(終了 6)。出す物: 採る=「はい」が通った答えの位置の配列、無い=ファイルが無い値の配列
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('選び'), ('答える候補'), ('合う候補'), ('名'), ('作業'), ('ページ'), ('ページの表示'));
CREATE TABLE 引 AS SELECT 名, 作業, 頁, 表, (SELECT 中身 FROM ファイル WHERE 名前 = '選び') AS j,
    ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM ファイル, json_each(中身) WHERE 名前 = '答える候補'), '') AS 全, ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM ファイル, json_each(中身) WHERE 名前 = '合う候補'), '') AS 合
  FROM (SELECT max(値) FILTER (WHERE 名前 = '名') AS 名, max(値) FILTER (WHERE 名前 = '作業') AS 作業, max(値) FILTER (WHERE 名前 = 'ページ') AS 頁, max(値) FILTER (WHERE 名前 = 'ページの表示') AS 表 FROM 値);
CREATE TABLE 候補 AS SELECT 名前 = '合う候補' AS 合う, key AS k, value AS v FROM ファイル, json_each(中身) WHERE 名前 IN ('答える候補', '合う候補');
CREATE TABLE 頁の行 AS SELECT e.key + 1 AS n, e.value AS l FROM 引, json_each(分ける(全文(頁), '\r?\n')) e;
-- 種 1 は 選び、種 2 は ファイルが無い の答え
CREATE TABLE 答 AS SELECT 種, i, c, '値の選びの ' || 名 || CASE 種 WHEN 1 THEN ' の「' ELSE ' のファイルが無い値「' END || 表示(c -> '$.中身') || '」' AS 所, CASE WHEN ifnull(json_type(c, '$.中身'), 'null') = 'null' THEN '' ELSE NFC(表示(c -> '$.中身')) END AS 値,
    表示(c -> '$.使う') AS 使う, json_type(c, '$.理由') IS 'text' AND NOT 空か(c ->> '$.理由') AS 理由あり, CASE WHEN json_type(c, '$.根拠') IS 'array' THEN c -> '$.根拠' END AS 根
  FROM 引, (SELECT 1 AS 種, e.key AS i, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS c FROM 引, json_each(CASE WHEN json_type(j, '$.選び') = 'array' THEN j -> '$.選び' ELSE '[]' END) e
    UNION ALL SELECT 2, e.key, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END FROM 引, json_each(CASE WHEN json_type(j, '$.ファイルが無い') = 'array' THEN j -> '$.ファイルが無い' ELSE '[]' END) e);
-- 根拠の 1 行。文 は、業務のページの行を指すときの、その行の文
CREATE TABLE 根拠 AS SELECT 種, i, k, 行, l AS 文, ifnull(json_type(b, '$.行') IN ('integer', 'real') AND 整数か(行), 0) AS 整数,
    空か(l) OR regexp('^\s*#', l) AS 見出し FROM (SELECT 答.種, 答.i, e.key AS k, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS b, 数(CASE e.type WHEN 'object' THEN e.value ->> '$.行' END) AS 行 FROM 答, json_each(ifnull(根, '[]')) e), 引
  LEFT JOIN 頁の行 ON つなぐ(作業, 表示(b -> '$.ファイル')) = 解く(頁) AND n = 行;
-- リンクと URL と箇条書きの記号を除くと文字が残らない行を、リンクだけの行とする
CREATE TABLE 除く形 AS SELECT key AS 順, value AS 形 FROM json_each(json_array('\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)', '\[\[[^\]]*\]\]', '<?https?:\/\/[^\s>]+>?', '^\s*(?:[-*+]|\d+[.)])\s+'));
CREATE TABLE 残り AS WITH r(文, 順, x) AS (SELECT DISTINCT 文, 0, 文 FROM 根拠 WHERE 文 IS NOT NULL
  UNION ALL SELECT 文, r.順 + 1, (SELECT group_concat(p.value, '' ORDER BY p.key) FROM json_each(分ける(r.x, 形)) p) FROM r JOIN 除く形 f ON f.順 = r.順) SELECT 文, NOT regexp('[\p{L}\p{N}]', x) AS リンクだけ FROM r WHERE 順 = 4;
CREATE TABLE 根拠の外れ AS SELECT 種, i, k, CASE WHEN 文 IS NULL OR NOT 整数 THEN ' の根拠が、業務のページ ' || 表 || ' の行でない' WHEN 見出し THEN ' の根拠の ' || CAST(行 AS INTEGER) || ' 行が、空の行か見出しである'
    WHEN (SELECT リンクだけ FROM 残り WHERE 残り.文 = 根拠.文) THEN ' の根拠の ' || CAST(行 AS INTEGER) || ' 行が、リンクだけの行である(業務の人かシステムがすることを書いた行を根拠にする)' END AS 文, 根拠.文 AS 行の文 FROM 根拠, 引;
-- 答えの扱い: 候補に無い、2 つ目、使う の外れ、いいえ、合わない、はい(根拠を見る)
CREATE TABLE 扱い AS SELECT 種, i, CASE WHEN 値 NOT IN (SELECT v FROM 候補 WHERE NOT 合う) THEN '候補に無い' WHEN EXISTS (SELECT 1 FROM 答 a WHERE a.種 = 1 AND a.値 = 答.値 AND a.i < 答.i) THEN '2 つ目'
    WHEN 使う = 'いいえ' THEN 'いいえ' WHEN 使う <> 'はい' THEN '使うの外れ' WHEN 値 NOT IN (SELECT v FROM 候補 WHERE 合う) THEN '合わない' ELSE '見る' END AS 扱い FROM 答 WHERE 種 = 1
  UNION ALL SELECT 種, i, CASE WHEN json_type(c, '$.中身') IS NOT 'text' OR 値 = '' OR 値 IN (SELECT v FROM 候補 WHERE 合う) THEN '空か候補' ELSE '見る' END FROM 答 WHERE 種 = 2;
CREATE VIEW 通った AS SELECT 答.* FROM 答 JOIN 扱い USING (種, i) WHERE 扱い = '見る' AND EXISTS (SELECT 1 FROM 根拠の外れ g WHERE g.種 = 答.種 AND g.i = 答.i AND g.文 IS NULL);
CREATE VIEW 外れ(段, i, 順, k, 文) AS
  SELECT 種 * 2 - 1, i, 1, 0, 所 || CASE 扱い WHEN '候補に無い' THEN ' が、候補(' || 全 || ')に無い' WHEN '2 つ目' THEN ' の答えが 2 つある' WHEN '使うの外れ' THEN ' の欄 使う が、「はい」「いいえ」のどちらでもない' WHEN '空か候補' THEN ' が、空か、候補(' || 合 || ')にある' END FROM 答 JOIN 扱い USING (種, i), 引
  UNION ALL SELECT 1, i, 2, 0, 所 || ' に理由が無い' FROM 答 JOIN 扱い USING (種, i) WHERE 種 = 1 AND 扱い IN ('いいえ', '合わない', '見る') AND NOT 理由あり
  UNION ALL SELECT 1, i, 3, 0, 所 || ' は、ほかの値の選びと合うファイルが無いので「はい」にできない(合う候補: ' || coalesce(nullif(合, ''), 'なし') || ')' FROM 答 JOIN 扱い USING (種, i), 引 WHERE 扱い = '合わない'
  -- 「いいえ」は、行が無いことが理由にもなるので、根拠は空でよい。書いた根拠は、業務のページの行かを確かめる
  UNION ALL SELECT 1, i, 3, 0, 所 || ' の欄 根拠 が並びでない(行が無いときは空の並びを書く)' FROM 答 JOIN 扱い USING (種, i) WHERE 扱い = 'いいえ' AND 根 IS NULL
  UNION ALL SELECT 1, 答.i, 3, k, 所 || ' の根拠が、業務のページ ' || 表 || ' の行でない' FROM 答 JOIN 扱い USING (種, i) JOIN 根拠 USING (種, i), 引 WHERE 扱い = 'いいえ' AND 文 IS NULL
  UNION ALL SELECT 種 * 2 - 1, i, 3, 0, 所 || ' に根拠の行が無い' FROM 答 JOIN 扱い USING (種, i) WHERE 扱い = '見る' AND ifnull(json_array_length(根), 0) = 0
  UNION ALL SELECT 種 * 2 - 1, i, 3, k, 所 || g.文 FROM 答 JOIN 扱い USING (種, i) JOIN 根拠の外れ g USING (種, i) WHERE 扱い = '見る'
  UNION ALL SELECT 2, k, 0, 0, '値の選びの ' || 名 || ' の候補「' || v || '」に答えが無い(選び に、使う、理由、根拠を書く)' FROM 候補, 引 WHERE NOT 合う AND v NOT IN (SELECT 値 FROM 答 WHERE 種 = 1)
  UNION ALL SELECT 3, i, 4, 0, 所 || ' が、根拠の行に書かれていない' FROM 通った WHERE 種 = 2 AND NOT EXISTS (SELECT 1 FROM 根拠の外れ g WHERE g.種 = 2 AND g.i = 通った.i AND g.文 IS NULL AND instr(NFC(行の文), 値));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '値の選び.json', 文, NULL, 6 FROM 外れ WHERE 文 IS NOT NULL ORDER BY 段, i, 順, k;
CREATE VIEW 出す物(名前, 中身) AS SELECT '採る', (SELECT json_group_array(i ORDER BY i) FROM 通った WHERE 種 = 1)
  UNION ALL SELECT '無い', (SELECT json_group_array(値 ORDER BY i) FROM 通った WHERE 種 = 2 AND EXISTS (SELECT 1 FROM 根拠の外れ g WHERE g.種 = 2 AND g.i = 通った.i AND g.文 IS NULL AND instr(NFC(行の文), 値)));
-- ■ 入力の定義の確かめ.sql
-- 目的: 入力の定義の欄、名前、値、資料のパスの外れと、使わない名前の知らせを、定義に書いた順に出す
-- 使い方: read-definition.mjs が、judgeSync で動かす。定義(ファイル 定義)、情報の項目(ファイル 項目)、決めごと(ファイル 決めごと)、資料ごとの当たったファイルの件数と、調べたファイルごとの見出しの外れ(ファイル 当たり)、定義のフォルダ(値 場所)を渡す
CREATE TABLE 要る入力(名前 TEXT);
-- 定義の値を、JSON ポインタ(p)と親(上)を持つ行にする。字 は、外れの文に出す形
CREATE TABLE 節 AS WITH 木 AS (SELECT t.id, t.parent, t.key, t.type, t.atom, iif(t.type IN ('array', 'object'), t.value, NULL) AS j FROM ファイル f, json_tree(f.中身) t WHERE f.名前 = '定義'), 下 AS (
  SELECT id, NULL AS 上, NULL AS k, '' AS p, type, atom AS v, j FROM 木 WHERE parent IS NULL UNION ALL SELECT 木.id, p, 木.key, p || '/' || 欄の道(木.key), 木.type, 木.atom, 木.j FROM 下 JOIN 木 ON 木.parent = 下.id)
  SELECT *, CASE type WHEN 'object' THEN '[object Object]' WHEN 'array' THEN (SELECT ifnull(group_concat(ifnull(value, ''), ',' ORDER BY key), '') FROM json_each(j)) WHEN 'text' THEN v WHEN 'integer' THEN v WHEN 'real' THEN v ELSE type END AS 字 FROM 下;
CREATE INDEX 節の場所 ON 節(p); CREATE INDEX 節の上 ON 節(上);
CREATE TABLE 欄 AS SELECT column1 AS n, column2 AS f, column3 AS 型 FROM (VALUES (1, 'チャットで渡す情報', 'array'), (2, '資料のフォルダ', 'object'), (3, 'パスの中の値', 'array'), (4, '資料との対応', 'object'), (5, 'テストの決めごと', 'object'));
CREATE TABLE 出る(n, i, m, 文, 知らせ);
INSERT INTO 出る SELECT 0, n, 0, '欄「' || f || '」が無い', 0 FROM 欄 WHERE '/' || f NOT IN (SELECT p FROM 節) UNION ALL SELECT n, 0, 0, '欄「' || f || '」が' || iif(型 = 'array', '並び', 'オブジェクト') || 'でない', 0 FROM 欄 JOIN 節 ON p = '/' || f WHERE type <> 型;
CREATE TABLE 行 AS SELECT 節.*, n, f FROM 欄 JOIN 節 AS 親 ON 親.p = '/' || f AND 親.type = 型 JOIN 節 ON 節.上 = 親.p;
INSERT INTO 出る SELECT 1, 行.id, 0, iif(形, f || ' の情報「' || a.v || '」は、このスキルが知らない名前なので使わない', f || ' の ' || (行.k + 1) || ' 件目が {情報, 必須} でない'), 形 FROM (SELECT 行.*, EXISTS(SELECT 1 FROM 節 x WHERE x.p = 行.p || '/情報' AND x.type = 'text' AND x.v <> '') AND EXISTS(SELECT 1 FROM 節 x WHERE x.p = 行.p || '/必須' AND x.type IN ('true', 'false')) AS 形 FROM 行 WHERE n = 1) 行 LEFT JOIN 節 a ON a.p = 行.p || '/情報'
  WHERE NOT 形 OR a.v NOT IN ('業務の名前', '工程', 'この定義のファイル', '出力先のフォルダ', 'テストケースまでの依頼');
INSERT INTO 出る SELECT 2, id, 0, f || CASE WHEN k NOT IN ('業務の資料', '詳細設計') THEN ' の資料の種類「' || k || '」は受け付けない(受け付ける種類: 業務の資料、詳細設計)' WHEN type <> 'text' OR v = '' THEN ' の「' || k || '」のフォルダが文字列でない' WHEN NOT フォルダか(つなぐ(値, v)) THEN ' の「' || k || '」のフォルダ「' || v || '」が無い' END, 0 FROM 行, 値 WHERE n = 2 AND 名前 = '場所';
-- 波かっこの中が空か、入れ子の名前は、パスの中で見つけられないので、定義の段階で止める
CREATE TABLE 値の行 AS SELECT 行.id, 行.k, f, a.v AS 名, a.type = 'text' AND regexp('^\{[^{}]+\}$', a.v) IS 1 AS 形, ifnull(b.字, 'undefined') AS 方, b.type = 'text' AS 方の字 FROM 行 LEFT JOIN 節 a ON a.p = 行.p || '/値' LEFT JOIN 節 b ON b.p = 行.p || '/決まり方' WHERE n = 3;
INSERT INTO 出る SELECT 3, id, 0, f || ' の ' || (k + 1) || ' 件目の値が {名前} の形でない', 0 FROM 値の行 WHERE 形 IS NOT 1
  UNION ALL SELECT 3, id, 0, f || ' の値「' || 名 || '」が 2 回ある', 0 FROM 値の行 a WHERE 形 AND EXISTS(SELECT 1 FROM 値の行 b WHERE b.形 AND b.名 = a.名 AND b.id < a.id)
  UNION ALL SELECT 3, id, 1, f || ' の「' || 名 || '」の決まり方「' || 方 || '」は選べない(選べる値: チャットで渡す、業務の流れのページから、フォルダにあるものを全部)', 0 FROM 値の行 WHERE 形 AND (方の字 IS NOT 1 OR 方 NOT IN ('チャットで渡す', '業務の流れのページから', 'フォルダにあるものを全部'))
  UNION ALL SELECT 3, id, 2, f || ' の「{業務}」の決まり方は「チャットで渡す」にする', 0 FROM 値の行 WHERE 形 AND 名 = '{業務}' AND (方の字 IS NOT 1 OR 方 <> 'チャットで渡す');
INSERT INTO 出る SELECT n, id, 0, f || iif(k IN ('結合', '総合'), ' の ' || k || ' が並びでない', ' の工程「' || k || '」は無い(工程: 結合、総合)'), 0 FROM 行 WHERE n > 3 AND (k NOT IN ('結合', '総合') OR type <> 'array');
CREATE TABLE 工程の行 AS SELECT 節.*, 行.n, f || ' の ' || 行.k AS 所, 行.k AS 工程, a.type = 'text' AND a.v <> '' AS 名あり, ifnull(a.字, 'undefined') AS 名, a.type = 'text' AS 名の字 FROM 行 JOIN 節 ON 節.上 = 行.p LEFT JOIN 節 a ON a.p = 節.p || iif(行.n = 4, '/情報', '/決めごと') WHERE 行.n > 3 AND 行.type = 'array' AND 行.k IN ('結合', '総合');
INSERT INTO 出る SELECT n, id, 0, 所 || ' の ' || (k + 1) || ' 件目がオブジェクトでない', 0 FROM 工程の行 WHERE type <> 'object' UNION ALL SELECT n, id, 0, 所 || ' の ' || (k + 1) || ' 件目に情報が無い', 0 FROM 工程の行 WHERE n = 4 AND type = 'object' AND 名あり IS NOT 1;
CREATE TABLE 対応 AS SELECT *, 所 || ' の「' || 名 || '」' AS 先 FROM 工程の行 WHERE n = 4 AND type = 'object' AND 名あり;
INSERT INTO 出る SELECT 4, id, 1, 所 || ' の情報「' || 名 || '」は、このスキルが知らない名前なので読まない', 1 FROM 対応 WHERE 名 NOT IN (SELECT e.value ->> '項目' FROM ファイル f, json_each(f.中身 -> 工程 -> '項目') e WHERE f.名前 = '項目')
  UNION ALL SELECT 4, r.id, 2, 先 || ' の備考が文字列でない', 0 FROM 対応 r JOIN 節 a ON a.p = r.p || '/備考' WHERE a.type <> 'text' UNION ALL SELECT 4, id, 3, 先 || ' の資料が並びでない', 0 FROM 対応 r WHERE NOT EXISTS(SELECT 1 FROM 節 a WHERE a.p = r.p || '/資料' AND a.type = 'array');
CREATE TABLE 資料 AS SELECT d.id, d.p, 先, a.type = 'text' AND a.v <> '' AND b.type = 'text' AND b.v <> '' IS 1 AS 形, a.v AS 種, b.v AS 道 FROM 対応 r JOIN 節 o ON o.p = r.p || '/資料' AND o.type = 'array' JOIN 節 d ON d.上 = o.p LEFT JOIN 節 a ON a.p = d.p || '/種類' LEFT JOIN 節 b ON b.p = d.p || '/パス';
INSERT INTO 出る SELECT 4, id, 0, 先 || ' の資料が {種類, パス} でない', 0 FROM 資料 WHERE 形 IS NOT 1 UNION ALL SELECT 4, d.id, 1, 先 || ' の見出しが文字列でない', 0 FROM 資料 d JOIN 節 a ON a.p = d.p || '/見出し' WHERE 形 AND a.type <> 'text';
-- Windows のドライブの名前で始まるパスも、絶対パスとして止める
CREATE TABLE 使えない AS SELECT id, 2 AS m, ' の資料の種類「' || 種 || '」は受け付けない(受け付ける種類: 業務の資料、詳細設計)' AS 文 FROM 資料 WHERE 形 AND 種 NOT IN ('業務の資料', '詳細設計') UNION ALL SELECT id, 3, ' のパス「' || 道 || '」が、資料のフォルダからの相対でない' FROM 資料 WHERE 形 AND regexp('^(\/|[A-Za-z]:)', 道)
  UNION ALL SELECT id, 4, ' のパス「' || 道 || '」が「\」を含む' FROM 資料 WHERE 形 AND instr(道, '\') UNION ALL SELECT id, 5, ' のパス「' || 道 || '」が「..」を含む' FROM 資料 WHERE 形 AND instr(道, '..');
CREATE TABLE 使う AS SELECT 資料.*, a.type AS フォルダの型, a.v AS フォルダ, w.value AS 当 FROM 資料 LEFT JOIN 節 a ON a.p = '/資料のフォルダ/' || 種 LEFT JOIN (SELECT key, value FROM ファイル, json_each(中身) WHERE 名前 = '当たり') w ON w.key = 資料.p WHERE 形 AND 資料.id NOT IN (SELECT id FROM 使えない);
INSERT INTO 出る SELECT 4, id, m, 先 || 文, 0 FROM 資料 JOIN 使えない USING (id)
  UNION ALL SELECT 4, 資料.id, 6 + min(e.key), 先 || ' のパス「' || 道 || '」の ' || e.value || ' が、パスの中の値 の表に無い', 0 FROM 資料, json_each(全部の語('\{[^{}]*\}', 道)) e WHERE 形 AND e.value NOT IN (SELECT 名 FROM 値の行 WHERE 形) GROUP BY 資料.id, e.value
  UNION ALL SELECT 4, id, 1000000, 先 || ' の種類「' || 種 || '」のフォルダが、資料のフォルダ に無い', 0 FROM 使う WHERE 当 IS NULL AND (フォルダの型 IS NULL OR フォルダの型 IN ('null', 'false') OR フォルダ IN ('', 0))
  UNION ALL SELECT 4, id, 1000000, 先 || ' のパス「' || 道 || '」に当たるファイルが、フォルダ「' || フォルダ || '」に無い', 0 FROM 使う WHERE 当 ->> '件数' = 0
  UNION ALL SELECT 4, 使う.id, 1000001 + f.key * 1000000 + e.key, e.value, 0 FROM 使う, json_each(当, '$.ファイルごと') f, json_each(iif(f.type = 'array', f.value, '[]')) e
    -- 全部に要るパスは、見出しが無いファイルの全部を出す。ほかは、どのファイルにも見出しが無いときに、最初のファイルの分を出す
    WHERE 当 IS NOT NULL AND (当 ->> '$.全部に要る' OR f.key = 0 AND NOT EXISTS (SELECT 1 FROM json_each(当, '$.ファイルごと') x WHERE x.type = 'null'));
CREATE TABLE 決め AS SELECT r.id, r.p, r.所, r.工程, r.名, (SELECT e.value -> '選べる値' FROM ファイル f, json_each(f.中身 -> r.工程) e WHERE f.名前 = '決めごと' AND r.名の字 AND e.value ->> '決めごと' = r.名) AS 値 FROM 工程の行 r WHERE n = 5 AND type = 'object';
INSERT INTO 出る SELECT 5, id, 0, 所 || ' の決めごと「' || 名 || '」は無い(決めごと: ' || (SELECT ifnull(group_concat(e.value ->> '決めごと', '、' ORDER BY e.key), '') FROM ファイル f, json_each(f.中身 -> 工程) e WHERE f.名前 = '決めごと') || ')', 0 FROM 決め WHERE 値 IS NULL
  UNION ALL SELECT 5, id, 1, 所 || ' の「' || 名 || '」が 2 回ある', 0 FROM 決め a WHERE 値 IS NOT NULL AND EXISTS(SELECT 1 FROM 決め b WHERE b.工程 = a.工程 AND b.名 = a.名 AND b.値 IS NOT NULL AND b.id < a.id)
  UNION ALL SELECT 5, r.id, 2, 所 || ' の「' || 名 || '」の値「' || ifnull(a.字, 'undefined') || '」は選べない(選べる値: ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(値)) || ')', 0 FROM 決め r LEFT JOIN 節 a ON a.p = r.p || '/値' WHERE 値 IS NOT NULL AND (a.type IS NOT 'text' OR a.v NOT IN (SELECT value FROM json_each(値)))
  UNION ALL SELECT 5, r.id, 3, 所 || ' の「' || 名 || '」の根拠が文字列でない', 0 FROM 決め r JOIN 節 a ON a.p = r.p || '/根拠' WHERE 値 IS NOT NULL AND a.type <> 'text';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '入力の定義', '定義が JSON のオブジェクトでない', NULL, 1 FROM 節 WHERE p = '' AND type <> 'object'
  UNION ALL SELECT * FROM (SELECT '入力の定義', 文, NULL, 1 FROM 出る WHERE NOT 知らせ AND 文 IS NOT NULL AND (SELECT type FROM 節 WHERE p = '') = 'object' ORDER BY n, i, m);
CREATE VIEW 知らせ(文) AS SELECT 文 FROM 出る WHERE 知らせ AND (SELECT type FROM 節 WHERE p = '') = 'object' ORDER BY n, i, m;
-- ■ 前の回の確かめ.sql
-- 先に: まとめ.sql/シナリオの事実.sql
-- 先に: ../shared/まとめ.sql/シナリオ.sql
-- 先に: まとめ.sql/シナリオの外れの行.sql
-- 出力先のフォルダの直下の、前の回のシナリオの JSON(シナリオ-<工程>.json)があるかを調べ、あれば形が決まりに合うかを確かめる。何も書かない
-- 呼び方: 書き出す.mjs 決まり/まとめ.sql/前の回の確かめ.sql --確かめ "元=../../共通/references/シナリオの JSON の形.schema.json:決まり/まとめ.sql/形だけ.sql" 元=<出力先のフォルダ>/シナリオ-<結合|総合>.json
-- 標準出力は、前の回の JSON のパスか「なし」の 1 行。終了は 0(ないか、あって形が合う)、1(あって形が合わないか読めない)、2(引数の誤り)
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE TABLE 前_状 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '元の誤り') AS e;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<出力先のフォルダ>/シナリオ-<結合か総合>.json の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM 前_状
    WHERE ifnull(名前(p), '') NOT IN ('シナリオ-結合.json', 'シナリオ-総合.json') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, p, '前の回の JSON ' || p || ' の形が決まりと違う(' || CASE WHEN e IS NOT NULL THEN 'JSON として読めない(' || CASE WHEN e GLOB 'E[A-Z]*: *' THEN substr(e, 1, instr(e, ':') - 1) ELSE e END || ')' ELSE (SELECT 行 FROM シの文 WHERE 順 = 1) END || ')',
    '前の回の JSON を別のフォルダへ移すか名前を変えてから、もう一度頼む', 1 FROM 前_状 WHERE ifnull(e, '') NOT GLOB 'ENOENT*' AND (e IS NOT NULL OR EXISTS (SELECT 1 FROM シの文))
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE WHEN e GLOB 'ENOENT*' THEN 'なし' ELSE p END) FROM 前_状;
-- ■ 定義の止まり.sql
-- read-definition.mjs が、業務の名前、スキルのファイル、入力の定義の読み、値の選び.json の読みと形、足りない値、選ぶ値で止めるかと、その理由、直し方、終了コード、標準出力に出す値を決める
-- 入力(中身): 材料 は次のどれか 1 つ。{業務の名前}、{定義を読めない: {道, 符号: e.code, 文: e.message}}、{選びを読めない: e.message}、{選びが並びか: 真偽}、{スキルのファイル: {道, code, lines}}(runShape の結果)、{足りない値: [{名前}]}、{選ぶ: {ページ, 値: [{値: {名前}, 候補, 選び: 値の選び.json に答えがあるか}]}}
-- 出す物: {出す: 標準出力に出す値, 終了} を、止まるときだけ 1 行
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
-- 業務の名前は出力先のフォルダの名前になるので、ほかのフォルダを指す名前を止める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'スキルのファイル', 'スキルのファイル ' || (j ->> '$.スキルのファイル.道') || ' を使えない' || char(10) || ifnull((SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(j, '$.スキルのファイル.lines')), ''), 'スキルを入れ直してから、もう一度実行する', 2 FROM 材
    WHERE j ->> '$.スキルのファイル.code' <> 0
  UNION ALL SELECT '引数', '業務の名前「' || (j ->> '$.業務の名前') || '」に、フォルダの区切りがある', '業務の名前を 1 つだけ書いて、もう一度頼む', 2 FROM 材
    WHERE instr(j ->> '$.業務の名前', '/') OR instr(j ->> '$.業務の名前', '\') OR j ->> '$.業務の名前' IN ('.', '..')
  UNION ALL SELECT '入力の定義', '入力の定義 ' || (j ->> '$.定義を読めない.道') || ' を JSON として読めない(' || coalesce(nullif(j ->> '$.定義を読めない.符号', ''), j ->> '$.定義を読めない.文') || ')', 'この定義のファイルと中身を確かめてから、もう一度頼む', 2 FROM 材
    WHERE json_type(j, '$.定義を読めない') = 'object'
  UNION ALL SELECT '値の選び.json', '値の選び.json を JSON として読めない(' || (j ->> '$.選びを読めない') || ')', '値の選び.json を書き直してから、もう一度実行する', 6 FROM 材 WHERE json_type(j, '$.選びを読めない') = 'text'
  UNION ALL SELECT '値の選び.json', '値の選び.json が並びでない', '値の選び.json を書き直してから、もう一度実行する', 6 FROM 材 WHERE json_type(j, '$.選びが並びか') = 'false';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '足りない値', json_object('出す', json_object('足りない値', j -> '$.足りない値'), '終了', 4) FROM 材 WHERE json_array_length(j, '$.足りない値') > 0
  -- 答えのない {名前} に候補があるときだけ、候補から選ぶように出して止まる
  UNION ALL SELECT '選ぶ値', json_object('出す', json_object('業務のページ', j ->> '$.選ぶ.ページ', '選ぶ値', json((SELECT json_group_array(json_object('値', e.value ->> '$.値', '候補', e.value -> '$.候補') ORDER BY e.key) FROM json_each(j, '$.選ぶ.値') e WHERE NOT e.value ->> '$.選び' AND json_array_length(e.value, '$.候補') > 0))), '終了', 3) FROM 材
    WHERE EXISTS (SELECT 1 FROM json_each(j, '$.選ぶ.値') e WHERE NOT e.value ->> '$.選び' AND json_array_length(e.value, '$.候補') > 0);
-- ■ 承認のノードの表.sql
-- 承認のノードの表の決まり。入力: 表=承認のノードの表.json、指摘=指摘.json(なくてもよい)。
-- 「許可」の操作、差戻し先、分かれる条件のすべてに照らし合わせの行があり、「無い」と「食い違い」の行に指摘があること。
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('表');
CREATE TABLE d AS SELECT 中身 v FROM ファイル WHERE 名前 = '表';
CREATE TABLE 節 AS SELECT key i, CASE WHEN type = 'object' THEN value ELSE '{}' END n FROM d, json_each(CASE WHEN json_type(v, '$.ノード') = 'array' THEN v -> '$.ノード' ELSE '[]' END);
CREATE TABLE 照 AS SELECT key i, CASE WHEN type = 'object' THEN value ELSE '{}' END m FROM d, json_each(CASE WHEN json_type(v, '$.照らし合わせ') = 'array' THEN v -> '$.照らし合わせ' ELSE '[]' END);
CREATE TABLE 指 AS SELECT CASE WHEN j.type = 'object' THEN j.value ->> 'key' END k FROM ファイル f, json_each(f.中身, '$.指摘') j WHERE f.名前 = '指摘';
CREATE TABLE 欄(順 INTEGER, k TEXT, 種 TEXT);
INSERT INTO 欄 VALUES (1, 'ノード', '空'), (2, '順の位置', '空'), (3, '分かれる条件', '空'), (4, '差戻し先', '空'), (5, '根拠', '空'),
  (11, '引戻し', '操作'), (12, '取止め', '操作'), (13, '否認', '操作'), (14, '保留', '操作'), (15, '代理', '操作'),
  (21, '差戻し先', '照'), (22, '分かれる条件', '照');
CREATE TABLE 値の表 AS SELECT i, 順, k, 種, 'ノード「' || 表示(n -> '$.ノード') || '」' 場所, json_type(n, '$."' || k || '"') t, n ->> ('$."' || k || '"') x,
  EXISTS(SELECT 1 FROM 照 WHERE m ->> 'ノード' IS n ->> 'ノード' AND m ->> '対象' IS k) has FROM 節, 欄;
CREATE TABLE 外れ(段 INTEGER, i INTEGER, 順 INTEGER, 場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 1, i, 順, 場所, '欄 ' || k || ' が空', '値がないときは「—」を書く' FROM 値の表 WHERE 種 = '空' AND (t IS NOT 'text' OR 刈る(x) = '');
INSERT INTO 外れ SELECT 1, i, 順, 場所, '欄 ' || k || ' が「許可」「不許可」「—」のどれでもない', '3 つのどれかにする' FROM 値の表 WHERE 種 = '操作' AND (t IS NOT 'text' OR x NOT IN ('許可', '不許可', '—'));
INSERT INTO 外れ SELECT 1, i, 順, 場所, '「許可」の ' || k || ' の照らし合わせがない', '照らし合わせに、対象「' || k || '」の行を書く' FROM 値の表 WHERE 種 = '操作' AND x IS '許可' AND NOT has;
INSERT INTO 外れ SELECT 1, i, 順, 場所, k || 'の照らし合わせがない', '照らし合わせに、対象「' || k || '」の行を書く' FROM 値の表 WHERE 種 = '照' AND t IS 'text' AND 刈る(x) <> '' AND x <> '—' AND NOT has;
CREATE TABLE 行 AS SELECT i, '照らし合わせ「' || 表示(m -> '$.ノード') || '」の ' || 表示(m -> '$.対象') 場所, m ->> '業務の資料' s, m ->> '指摘' k FROM 照;
INSERT INTO 外れ SELECT 2, i, 0, 場所, '欄 業務の資料 が「ある」「無い」「食い違い」のどれでもない', '3 つのどれかにする' FROM 行 WHERE s IS NULL OR s NOT IN ('ある', '無い', '食い違い');
INSERT INTO 外れ SELECT 2, i, 0, 場所, '「' || s || '」なのに指摘がない', '指摘.json に指摘を書き、欄 指摘 にその key を書く' FROM 行 r WHERE s IN ('無い', '食い違い') AND NOT EXISTS(SELECT 1 FROM 指 WHERE 指.k IS r.k);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM 外れ ORDER BY 段, i, 順;
CREATE VIEW 知らせ AS SELECT '承認のノードの表の確かめに合った(' || (SELECT count(*) FROM 節) || ' 件)。' AS 文 WHERE NOT EXISTS(SELECT 1 FROM 問題);
-- ■ 数える止まり.sql
-- count-flows.mjs が、流れの表の形の確かめの結果か、JSON を読めなかった誤りで止めるかと、その理由、直し方、終了コードを決める
-- 入力(中身): 材料={形: {code, lines}}(確かめる.mjs の runShape の結果)か、{読めない: {種: 置き場|束|指摘, 名: ファイル名, 文: 誤りの e.message}}
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '流れの表.json', '流れの表.json が形のファイル 流れの表の形.schema.json に合わない' || char(10) || ifnull((SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(f.中身, '$.形.lines')), ''),
    '外れの行の欄を直してから、もう一度実行する', iif(中身 ->> '$.形.code' = 2, 2, 1) FROM ファイル f WHERE 名前 = '材料' AND 中身 ->> '$.形.code' <> 0
  UNION ALL SELECT 中身 ->> '$.読めない.名', (中身 ->> '$.読めない.名') || ' を読めない(' || (中身 ->> '$.読めない.文') || ')',
    CASE 中身 ->> '$.読めない.種' WHEN '置き場' THEN '読む範囲を確定する step を実行してから、もう一度実行する' WHEN '束' THEN (中身 ->> '$.読めない.名') || ' を書く step を実行してから、もう一度実行する' ELSE '指摘.json を書き直してから、もう一度実行する' END, 2
    FROM ファイル WHERE 名前 = '材料' AND json_type(中身, '$.読めない') = 'object';
-- ■ 数える流れ.sql
-- 流れを、テストの決めごとの値で数えるかと、数えない理由を決める。count-flows.mjs の countFlows が呼ぶ
-- 入力(中身): 材料={工程, 決め: {決めごと: 値}, 区分の有: シナリオの区分が空でない値か, 区分の型: その値の JavaScript の型, 流れ: [{番号, 側: 出どころ, 経路の種類, 申請: 申請の種類, 段: [{名前, 種類}], 渡: 渡すものの件数, 有: 例か決まりがあるか, 外部, 区分, 並び: 同じ流れかを比べる字, 相手: 食い違いの相手の番号, 持つ: 条件の表の行を出典に持つか, 指: 欄 食い違い.指摘}]}。指摘の組だけを使うときは、{流れ: [{番号, 側, 相手, 指}]}
-- 出す物: 理由 = 流れの並びの順の理由の配列(数える流れは空の字)。番号が重なる流れは、あとに決めた流れの理由になる。型の誤り = 結合で、シナリオの区分が字でなく、決めごとによらず数える流れでない流れがあるか。指摘の組 = 食い違いの指摘を作る [流れの並びの位置, 相手の番号] の配列(流れの並び順、相手の順)
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;

CREATE TABLE 引 AS SELECT 中身 ->> '$.工程' AS 工程,
    CASE json_type(中身, '$.決め.シナリオの区分') WHEN 'text' THEN 中身 ->> '$.決め.シナリオの区分' ELSE '' END AS 望み,
    中身 ->> '$.決め.資料どうしが食い違う所' AS 食い違いの決め,
    中身 ->> '$.決め.資料に例も決まりも無い流れ' AS 例の決め,
    中身 ->> '$.決め.次の段へ何も渡らない失敗' AS 失敗の決め,
    中身 ->> '$.決め."1 つの画面の中だけで終わる操作"' AS 画面の決め,
    中身 ->> '$.決め.詳細設計にだけある申請の種類' AS 申請の決め
  FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 流 AS SELECT e.key AS i, e.value ->> '$.番号' AS 番号, e.value ->> '$.側' AS 側, e.value ->> '$.側' IS '業務の資料' AS 業, ifnull(e.value ->> '$.申請', '') AS 申請, e.value ->> '$.並び' AS 並び,
    e.value ->> '$.経路の種類' AS 種, e.value ->> '$.渡' AS 渡, e.value ->> '$.有' AS 有, e.value ->> '$.外部' AS 外部,
    e.value ->> '$.区分' AS 区分, e.value ->> '$.持つ' AS 持つ, e.value ->> '$.指' AS 指, e.value ->> '$.段[0].名前' AS 初めの段, e.value ->> '$.相手' AS 相手,
    (SELECT count(DISTINCT s.value ->> '$.名前') FROM json_each(e.value, '$.段') s) AS 段の名前の数,
    EXISTS (SELECT 1 FROM json_each(e.value, '$.段') s WHERE s.value ->> '$.種類' IS NOT '画面') AS 画面でない段がある
  FROM ファイル f, json_each(f.中身, '$.流れ') e WHERE f.名前 = '材料';

-- 決める順。業務の資料の側を先に、それぞれは流れの並びの順
CREATE TABLE 順(s INTEGER PRIMARY KEY, i INTEGER);
INSERT INTO 順 SELECT row_number() OVER (ORDER BY NOT 業, i), i FROM 流;
CREATE INDEX 流の行 ON 流(i);
-- 番号が重なるときは、並びのあとの流れを、その番号の流れにする
CREATE TABLE 末 AS SELECT 番号, 業, max(i) AS i FROM 流 GROUP BY 番号;
CREATE INDEX 末の番号 ON 末(番号);
-- 食い違いの組。流れ自身の欄の相手と、この流れを相手に挙げる流れ
CREATE TABLE 組 AS SELECT 末.番号, e.value AS 相手 FROM 末 JOIN 流 ON 流.i = 末.i, json_each(流.相手) e
  UNION SELECT e.value, 流.番号 FROM 流, json_each(流.相手) e;
CREATE INDEX 組の番号 ON 組(番号);
CREATE TABLE 業の申請 AS SELECT DISTINCT 申請 AS 名 FROM 流 WHERE 業 AND 申請 <> '';
CREATE TABLE 業の並び AS SELECT DISTINCT 並び FROM 流 WHERE 業;

-- ほかの流れの理由によらない理由。先 は食い違いより前に、後 は食い違いより後に当てる
CREATE TABLE 単(i INTEGER PRIMARY KEY, 先 TEXT, 後 TEXT);
INSERT INTO 単 SELECT i,
    CASE WHEN 工程 = '結合' AND 望み <> '' AND 望み <> '内部結合と外部結合' AND substr(望み, 1, length(区分)) <> 区分
      THEN '決めごと「シナリオの区分」が「' || 望み || '」: ' || 区分 || 'の流れ' END,
    CASE
    WHEN 例の決め = 'シナリオにしない' AND NOT 有
      THEN '決めごと「資料に例も決まりも無い流れ」が「' || 例の決め || '」: 資料に例も決まりも無い'
    WHEN 種 = '失敗' THEN CASE WHEN 失敗の決め = 'シナリオにしない' AND 渡 = 0
      THEN '決めごと「次の段へ何も渡らない失敗」が「' || 失敗の決め || '」: 次の段へ何も渡らない' END
    -- 値を渡さず記録も変えない画面の操作は、画面が移っても数えない
    WHEN 工程 = '結合' AND 種 = '画面の流れ' THEN CASE WHEN 画面の決め = 'シナリオにしない' AND 渡 = 0
      THEN '決めごと「1 つの画面の中だけで終わる操作」が「' || 画面の決め || '」: 渡す値も変える記録も無い画面の操作' END
    WHEN 画面の決め = 'シナリオにしない' AND NOT 外部 AND 渡 = 0 AND NOT 画面でない段がある AND 段の名前の数 = 1
      THEN '決めごと「1 つの画面の中だけで終わる操作」が「' || 画面の決め || '」: ' || 初めの段 || ' の中だけで終わる'
    END
  FROM 引, 流;

-- 順に 1 件ずつ理由を決める。済 は、決めた流れの [番号, 理由, 並び] の列
CREATE TABLE 結 AS
WITH RECURSIVE r(s, 済) AS (
  SELECT 0, '[]'
  UNION ALL
  SELECT r.s + 1, json_insert(r.済, '$[#]', json_array(流.番号, CASE
      WHEN 流.持つ THEN ''
      WHEN 単.先 IS NOT NULL THEN 単.先
      -- 食い違う業務の資料の側を数えるときだけ、詳細設計の側を落とす(両方が 0 本にならないようにする)
      WHEN 引.食い違いの決め = '業務の資料の側だけ' AND 流.側 = '詳細設計' AND EXISTS (SELECT 1 FROM 組 JOIN 末 ON 末.番号 = 組.相手
          WHERE 組.番号 = 流.番号 AND 末.業 AND (SELECT e.value ->> 1 FROM json_each(r.済) e WHERE e.value ->> 0 = 組.相手 ORDER BY e.key DESC LIMIT 1) = '')
        THEN '決めごと「資料どうしが食い違う所」が「' || 引.食い違いの決め || '」: 詳細設計の側の流れ'
      WHEN 単.後 IS NOT NULL THEN 単.後
      WHEN 流.側 = '詳細設計' AND 流.申請 <> '' AND NOT EXISTS (SELECT 1 FROM 業の申請 WHERE 名 = 流.申請) THEN CASE
        WHEN 引.申請の決め = '数えない'
          THEN '決めごと「詳細設計にだけある申請の種類」が「' || 引.申請の決め || '」: 申請の種類「' || 流.申請 || '」'
        WHEN 引.申請の決め = '段の並びか承認する人が違うときだけ数える' AND (EXISTS (SELECT 1 FROM 業の並び b WHERE b.並び = 流.並び)
            OR EXISTS (SELECT 1 FROM json_each(r.済) e WHERE e.value ->> 1 = '' AND e.value ->> 2 = 流.並び))
          THEN '決めごと「詳細設計にだけある申請の種類」が「' || 引.申請の決め || '」: 申請の種類「' || 流.申請 || '」は、業務の手順の並びも承認する人もほかの流れと同じ'
        ELSE '' END
      ELSE '' END, 流.並び))
    FROM r JOIN 順 ON 順.s = r.s + 1 JOIN 流 ON 流.i = 順.i JOIN 単 ON 単.i = 順.i, 引
)
SELECT e.key AS k, e.value ->> 0 AS 番号, e.value ->> 1 AS 理由 FROM r, json_each(r.済) e WHERE r.s = (SELECT count(*) FROM 順);
CREATE INDEX 結の番号 ON 結(番号, k);

-- 食い違いの組ごとに、相手がある最初の 1 件を選ぶ。番号が重なる相手は、並びのあとの流れ
CREATE TABLE 食い違いの初め AS SELECT i, j, 番号, 指, 相手, 他 FROM (SELECT 流.i, c.key AS j, 流.番号, 流.指, c.value AS 相手, 末.i AS 他,
    row_number() OVER (PARTITION BY min(流.番号, c.value), max(流.番号, c.value) ORDER BY 流.i, c.key) AS 順
  FROM 流, json_each(流.相手) c JOIN 末 ON 末.番号 = c.value) WHERE 順 = 1;

-- 指摘の key を指す組には、指摘を作らない。流れ自身の欄を先に使い、相手の欄は、相手がこの流れを食い違いの相手に挙げるときだけ使う
CREATE VIEW 出す物(名前, 中身) AS SELECT '指摘の組', json_group_array(json_array(a.i, a.相手) ORDER BY a.i, a.j) FROM 食い違いの初め a JOIN 流 b ON b.i = a.他
    WHERE ifnull(coalesce(a.指, CASE WHEN EXISTS (SELECT 1 FROM json_each(b.相手) x WHERE x.value = a.番号) THEN b.指 END), '') = ''
  UNION ALL SELECT '理由', json_group_array((SELECT 理由 FROM 結 WHERE 結.番号 = 流.番号 ORDER BY k DESC LIMIT 1) ORDER BY i) FROM 流
  UNION ALL SELECT '型の誤り', iif(ifnull(中身 ->> '$.工程' = '結合' AND 中身 ->> '$.区分の有' AND 中身 ->> '$.区分の型' <> 'string', 0) AND EXISTS (SELECT 1 FROM 流 WHERE NOT 持つ), 'true', 'false') FROM ファイル WHERE 名前 = '材料';
-- ■ 流れの表の確かめ.sql
-- 流れの表.json が、確定した置き場、種類と 1 件の単位、行の表と承認のノードの表、指摘.json の矛盾、条件の表の行に合うかを決める。count-flows.mjs が、数えた流れを書く前に呼ぶ
-- 入力(すべて中身): 表=流れの表.json、置き場=確定した置き場の配列(テストケースで読む情報を除いた物)、行=束ごとの行の表の行の配列、ノード=承認のノードの表のノードの配列(ファイルがないときは空)、矛盾=指摘.json の種類「矛盾」の指摘の配列、条件の行=まとめ.sql/シナリオの決まり.sql が返す条件の表の行の配列。値: 工程、作業(作業フォルダ)、数える(数える流れの件数)
-- 終了: 問題 は 1 行で、終了 1 と、外れの全件を持つ理由と、次にすること
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('表'), ('置き場'), ('行'), ('ノード'), ('矛盾'), ('条件の行'), ('工程'), ('作業'), ('数える'));
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 工程, (SELECT 値 FROM 値 WHERE 名前 = '作業') AS 作業, (SELECT 中身 FROM ファイル WHERE 名前 = '表') AS j;
CREATE VIEW 配(名, i, v) AS SELECT f.名前, e.key, e.value FROM ファイル f, json_each(f.中身) e WHERE f.名前 <> '表';

-- 工程ごとの流れの種類(references/シナリオの割り出しの決まり.md の章「流れの種類と数える単位」の表)
CREATE TABLE 種類 AS SELECT '結合' AS 工程, key AS 順, value AS 名 FROM json_each('["承認の順","差戻し","引戻し","取止め","否認","保留","代理","確認","一時保存","処理と連携","画面の流れ","失敗"]')
  UNION ALL SELECT '総合', key, value FROM json_each('["承認の順","差戻し","引戻し","取止め","否認","保留","代理","画面遷移","外部連携","失敗","業務の結果"]');
CREATE TABLE 流 AS SELECT e.key AS i, e.value ->> '$.番号' AS n, '流れ ' || (e.value ->> '$.番号') || '(' || (e.value ->> '$.流れ') || ')' AS 名, e.value ->> '$.経路の種類' AS 種, e.value ->> '$.出どころ' AS 側, e.value AS f,
    json_array_length(e.value, '$.承認する人') AS 人数, ifnull(json_array_length(e.value, '$.食い違い.相手'), 0) AS 相手数, e.value ->> '$.食い違い.指摘' AS 指摘
  FROM 引, json_each(引.j, '$.流れ') e;
CREATE INDEX 流の番号 ON 流(n, i);
CREATE TABLE 食 AS SELECT 流.i, 流.n, e.key AS k, e.value AS 相手 FROM 流, json_each(流.f, '$.食い違い.相手') e;
CREATE TABLE 人 AS SELECT 流.i, 流.種, e.key AS k, e.value AS 名 FROM 流, json_each(流.f, '$.承認する人') e;
-- 出典と置き場。道 は作業フォルダから解いた道、始 と 終 は行の範囲(「3」は 3 行だけ)
CREATE TABLE 出 AS SELECT i, k, ファイル, 範, つなぐ(作業, ファイル) AS 道, CAST(範 AS INTEGER) AS 始, CAST(substr(範, instr(範, '-') + 1) AS INTEGER) AS 終 FROM 引, (
  SELECT 流.i, e.key AS k, e.value ->> '$.ファイル' AS ファイル, e.value ->> '$.行の範囲' AS 範 FROM 流, json_each(流.f, '$.出典') e
  UNION ALL SELECT -1, e.key, e.value ->> '$.出典.ファイル', e.value ->> '$.出典.行の範囲' FROM 引, json_each(引.j, '$.できない操作') e);
CREATE TABLE 置 AS SELECT v ->> '$.種類' AS 側, つなぐ(作業, v ->> '$.ファイル') AS 道, CAST(範 AS INTEGER) AS 始, CAST(substr(範, instr(範, '-') + 1) AS INTEGER) AS 終
  FROM 引, (SELECT v, v ->> '$.行の範囲' AS 範 FROM 配 WHERE 名 = '置き場') WHERE 範 REGEXP '^[0-9]+(-[0-9]+)?$';
CREATE TABLE 中 AS SELECT 出.i, 出.k, 置.側 FROM 出 JOIN 置 ON 置.道 = 出.道 AND 置.始 <= 出.始 AND 出.終 <= 置.終;

CREATE TABLE 外れ(段, i, 種, k, 文);
-- 1 流れごとの番号と出典
INSERT INTO 外れ SELECT 1, i, 0, 0, 名 || ': 番号が重複している' FROM 流 WHERE EXISTS (SELECT 1 FROM 流 a WHERE a.n = 流.n AND a.i < 流.i);
INSERT INTO 外れ SELECT 1, 流.i, 1, 出.k, 名 || ': 出典 ' || ファイル || ' ' || 範 || ' 行が、確定した置き場の外である' FROM 流 JOIN 出 ON 出.i = 流.i WHERE NOT EXISTS (SELECT 1 FROM 中 WHERE 中.i = 出.i AND 中.k = 出.k);
INSERT INTO 外れ SELECT 1, i, 2, 0, 名 || ': 出どころが「' || 側 || '」なのに、出典に' || 側 || 'の置き場の行が無い' FROM 流 WHERE EXISTS (SELECT 1 FROM 中 WHERE 中.i = 流.i) AND NOT EXISTS (SELECT 1 FROM 中 WHERE 中.i = 流.i AND 中.側 = 流.側);
-- 2 食い違いの相手と項目
INSERT INTO 外れ SELECT 2, i, 0, k, '流れ ' || n || ': 食い違いの相手 ' || 相手 || ' が、ほかの流れの番号でない' FROM 食 WHERE 相手 = n OR 相手 NOT IN (SELECT n FROM 流);
INSERT INTO 外れ SELECT 2, i, 1, 0, '流れ ' || n || ': 食い違いの項目が空である' FROM 流 WHERE 相手数 > 0 AND f ->> '$.食い違い.項目' = '';
-- 3 できない操作の出典
INSERT INTO 外れ SELECT 3, e.key, 0, 0, 'できない操作(' || (e.value ->> '$.承認する人') || 'の' || (e.value ->> '$.操作') || '): 出典 ' || ファイル || ' ' || 範 || ' 行が、確定した置き場の外である'
  FROM 引, json_each(引.j, '$.できない操作') e JOIN 出 ON 出.i = -1 AND 出.k = e.key WHERE NOT EXISTS (SELECT 1 FROM 中 WHERE 中.i = -1 AND 中.k = e.key);
-- 4 種類と 1 件の単位。総合は、種類と、総合で要る欄だけを見る
INSERT INTO 外れ SELECT 4, i, 0, 0, 流.名 || ': 経路の種類「' || 種 || '」が、' || 工程 || 'の種類(' || (SELECT group_concat(k.名, '、' ORDER BY k.順) FROM 種類 k WHERE k.工程 = 引.工程) || ')でない' FROM 引, 流 WHERE 種 NOT IN (SELECT k.名 FROM 種類 k WHERE k.工程 = 引.工程);
INSERT INTO 外れ SELECT 4, i, 1, 欄.key, 名 || ': 総合の流れに、欄 ' || 欄.value || ' が無い' FROM 引, 流, json_each('["外部との連携","通常の扱い"]') 欄 WHERE 工程 <> '結合' AND json_type(f, '$.' || 欄.value) IS NULL;
INSERT INTO 外れ SELECT 4, i, 2, 0, 名 || ': 経路の種類が外部連携なのに、外部との連携が false である' FROM 引, 流 WHERE 工程 <> '結合' AND 種 = '外部連携' AND json_type(f, '$.外部との連携') = 'false';
INSERT INTO 外れ SELECT 4, i, 3, 欄.key, 名 || ': ' || CASE 種 WHEN '画面の流れ' THEN 種 ELSE 種 || 'の流れ' END || 'に、欄 ' || (欄.value ->> 1) || ' が無い' FROM 引, 流, json_each('[["処理と連携","きっかけ"],["処理と連携","相手"],["画面の流れ","始まる画面"],["画面の流れ","操作"],["画面の流れ","行き先"]]') 欄
  WHERE 工程 = '結合' AND 種 = 欄.value ->> 0 AND CASE WHEN 欄.value ->> 1 = '相手' THEN ifnull(json_array_length(f, '$.相手'), 0) = 0 ELSE json_type(f, '$.' || (欄.value ->> 1)) IS NULL END;
INSERT INTO 外れ SELECT 4, i, 4, e.key, 名 || ': 承認の順の業務の手順「' || (e.value ->> '$.名前') || '」が、承認する手順でない(業務の手順の種類「' || (e.value ->> '$.種類') || '」)。申請と確認は業務の手順に入れず、承認で動く処理は処理と連携の流れにする'
  FROM 引, 流, json_each(流.f, '$.段') e WHERE 工程 = '結合' AND 種 = '承認の順' AND e.value ->> '$.種類' <> '承認';
INSERT INTO 外れ SELECT 4, i, 5, 0, 名 || ': 承認の順の流れに、承認する人が無い' FROM 引, 流 WHERE 工程 = '結合' AND 種 = '承認の順' AND 人数 = 0;
INSERT INTO 外れ SELECT 4, i, 6, 0, 名 || ': 差戻しの流れの承認する人が ' || 人数 || ' 人である。差し戻す人 1 人につき 1 件にする' FROM 引, 流 WHERE 工程 = '結合' AND 種 = '差戻し' AND 人数 <> 1;
INSERT INTO 外れ SELECT 5, min(人.i * 100000 + 人.k), 0, 0, '承認する人「' || 人.名 || '」: 差戻しの流れも、欄「できない操作」の差戻しの記載も無い' FROM 引, 人 WHERE 工程 = '結合' AND 種 = '承認の順'
    AND 人.名 NOT IN (SELECT b.名 FROM 人 b WHERE b.種 = '差戻し') AND NOT EXISTS (SELECT 1 FROM json_each(引.j, '$.できない操作') c WHERE c.value ->> '$.操作' = '差戻し' AND c.value ->> '$.承認する人' = 人.名) GROUP BY 人.名;
-- 6 と 7 行の表の「承認の経路」「外部連携」の行を、どれかの流れの出典か、欄「流れにしない行」が 1 行残らず受けている
CREATE TABLE 行 AS SELECT i, v ->> '$.ファイル' AS ファイル, つなぐ(作業, v ->> '$.ファイル') AS 道, v ->> '$.行番号' AS n, v ->> '$.原文' AS 原文,
    (SELECT group_concat(c.value, '、' ORDER BY c.key) FROM json_each('["承認の経路","外部連携"]') c WHERE EXISTS (SELECT 1 FROM json_each(v, '$.分類') b WHERE b.value = c.value)) AS 分類 FROM 引, 配 WHERE 名 = '行' AND 工程 = '結合';
CREATE INDEX 行の場所 ON 行(道, n);
CREATE TABLE 除く AS SELECT e.key AS i, e.value ->> '$.ファイル' AS ファイル, つなぐ(作業, e.value ->> '$.ファイル') AS 道, e.value ->> '$.行' AS n FROM 引, json_each(引.j, '$.流れにしない行') e WHERE 工程 = '結合';
INSERT INTO 外れ SELECT 6, i, 0, 0, '流れにしない行 ' || ファイル || ':' || n || ': 行の表に無い行である。直し方: 行の表の行のファイルと行番号を書く' FROM 除く x WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 行.道 = x.道 AND 行.n = x.n);
INSERT INTO 外れ SELECT 7, i, 0, 0, ファイル || ':' || n || '「' || substr(刈る(原文), 1, 30) || '」: 分類「' || 分類 || '」の行が、どの流れの出典にも、「流れにしない行」にも無い。直し方: この行が書く流れを追加するか、流れにする行でなければ「流れにしない行」に理由を書く'
  FROM 行 WHERE 分類 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 出 WHERE 出.i >= 0 AND 出.道 = 行.道 AND 行.n BETWEEN 出.始 AND 出.終) AND NOT EXISTS (SELECT 1 FROM 除く x WHERE x.道 = 行.道 AND x.n = 行.n);
-- 8 承認のノードの表で「許可」の操作は、同じ種類の流れとして流れの表にある
INSERT INTO 外れ SELECT 8, o.key, 0, 0, '承認のノードの表で「許可」の' || o.value || '(ノード: ' || group_concat(d.v ->> '$.ノード', '、' ORDER BY d.i) || ')の流れが、流れの表に無い。直し方: この操作の流れを流れの表に追加する'
  FROM 引, json_each('["引戻し","取止め","否認","保留","代理"]') o JOIN 配 d ON d.名 = 'ノード' AND d.v ->> ('$.' || o.value) = '許可' WHERE 工程 = '結合' AND o.value NOT IN (SELECT 種 FROM 流) GROUP BY o.key, o.value;
-- 9 食い違いの指摘。欄 指摘 がないときは、相手の流れがこの流れを食い違いの相手に挙げるときだけ、相手の欄を使う
INSERT INTO 外れ SELECT 9, i, 0, 0, CASE WHEN ifnull(指摘, '') <> '' AND 指摘 NOT IN (SELECT v ->> '$.key' FROM 配 WHERE 名 = '矛盾' AND v ->> '$.key' IS NOT NULL) THEN '流れ ' || n || ': 食い違いの指摘 ' || 指摘 || ' が、指摘.json の矛盾の指摘に無い'
    WHEN 指摘 IS NULL AND EXISTS (SELECT 1 FROM 配 WHERE 名 = '矛盾') AND EXISTS (SELECT 1 FROM 食 WHERE 食.i = 流.i AND NOT EXISTS (SELECT 1 FROM 流 a WHERE a.i = (SELECT min(b.i) FROM 流 b WHERE b.n = 食.相手) AND a.指摘 IS NOT NULL AND EXISTS (SELECT 1 FROM 食 c WHERE c.i = a.i AND c.相手 = 流.n)))
      THEN '流れ ' || n || ': 指摘.json に矛盾の指摘があるので、食い違いの欄 指摘 を書く(同じ食い違いの指摘があればその key、なければ "")' END FROM 流 WHERE 相手数 > 0;
-- 10 総合は、条件の表の行を、どれかの流れの出典に持たせる(シナリオを書く前に、流れの表を直せるようにする)
INSERT INTO 外れ SELECT 10, i, 0, 0, (v ->> '$.at') || ': 条件の表の行(条件「' || (v ->> '$.name') || '」の値「' || (v ->> '$.value') || '」)を出典に持つ流れが無い(その 1 行だけを指す行の範囲を、流れの出典に入れる)' FROM 配 WHERE 名 = '条件の行' AND json_array_length(v, '$.持つ') = 0;
DELETE FROM 外れ WHERE 文 IS NULL AND 段 = 9;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '流れの表.json', '流れの表に外れが ' || count(*) || ' 件ある' || char(10) || group_concat(ifnull(文, '(文を作れない外れ)'), char(10) ORDER BY 段, i, 種, k), '外れの行を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0
  UNION ALL SELECT '流れの表.json', '数える流れが 0 件である', '流れの表とテストの決めごとを確かめてから、もう一度実行する', 1 FROM 値 WHERE 名前 = '数える' AND 値 = '0' AND NOT EXISTS (SELECT 1 FROM 外れ);
-- ■ 網羅の判定.sql
-- 目的: 覆うべきものの行ごとに、覆うシナリオがあるか(網羅の ○ と ×)を決める。write-scenarios-json.js が流す
-- 引数: 数=<行の順の、覆うシナリオの数の配列の JSON>
-- 出す物: 結果(行の順の真偽)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('数');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(json(iif(e.value > 0, 'true', 'false')) ORDER BY e.key) FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '数');
-- ■ 置き場の外れ.sql
-- 確定した置き場の外れ(ファイルを読めない、見出しが無い)と、実行を止めるかどうかを決める。places-to-headings.mjs が、judgeSync で動かす
-- 置き場(中身)は [{ファイル, 見出し: そろえた名前(指定なしは空), 読めたか, 名前が合う見出しの数, 番号を省いて合う数}]。出す物の 外れ は、並びの順の重なりのない外れの文。止まり は、外れがあるときの {終了, 文}(無ければ null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 項 AS SELECT e.key AS i, e.value ->> '$."ファイル"' AS 先, e.value ->> '$."見出し"' AS 見出し, e.value ->> '$."読めたか"' AS 読めたか,
  e.value ->> '$."名前が合う見出しの数"' AS 名前の数, e.value ->> '$."番号を省いて合う数"' AS 番号なしの数 FROM ファイル, json_each(中身) e WHERE 名前 = '置き場';
CREATE TABLE 外れ AS SELECT 文, min(i) AS i FROM (SELECT i, CASE
  WHEN NOT 読めたか THEN 'ファイルを読めない: ' || 先
  WHEN 見出し <> '' AND 名前の数 = 0 AND 番号なしの数 = 0 THEN '見出し「' || 見出し || '」が無い: ' || 先 END AS 文 FROM 項) WHERE 文 IS NOT NULL GROUP BY 文;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', json_group_array(文 ORDER BY i) FROM 外れ
  UNION ALL SELECT '止まり', CASE WHEN count(*) THEN json_object('終了', 1, '文', '理由: 確定した置き場が、今の資料と合わない' || char(10) || group_concat(文, char(10) ORDER BY i) || char(10) || 'ユーザーが次にすること: シナリオを作り直してから、もう一度実行する') ELSE 'null' END FROM 外れ;
-- ■ 置き場の読み.sql
-- places-to-headings.mjs を直接実行したとき、シナリオの JSON の欄「確定した置き場」が読めたかを決める
-- 入力(中身): 読み={道: シナリオの JSON のパス, 型: 欄の値の型。並びは array。JSON を読めないときと欄が無いときは array でない型}
CREATE TABLE 要る入力 AS SELECT '読み' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 中身 ->> '$.道', (中身 ->> '$.道') || ' から欄「確定した置き場」を読めない', 'シナリオを作り直してから、もう一度実行する', 2
    FROM ファイル WHERE 名前 = '読み' AND 中身 ->> '$.型' IS NOT 'array';
-- ■ 行の表の材料.sql
-- 行の表の決まり(決まり/まとめ.sql/extract-rows.sql、決まり/まとめ.sql/check-rows.sql)が読む材料を、表「ファイル」に入れる。束の一覧、行の下書き、行の表は {中身} か {誤り} の形、資料は伏せた行だけを持つ
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 読む物 AS SELECT v.column1 AS 名前, 道(a.値, CASE v.column1 WHEN '束' THEN v.column2 ELSE '束-' || b.値 || v.column2 END) AS p
  FROM (VALUES ('束', '束の一覧.json'), ('下書き', '-行の下書き.json'), ('表', '-行の表.json')) v, 値 a, 値 b
  WHERE a.名前 = '一時' AND b.名前 = '部分' AND a.値 <> '';
-- JSON の合否は、ファイルを自分で読む関数で決める(NUL の字で切れた全文を、JSON として通さないため)
INSERT INTO ファイル SELECT 名前, '(事実)', CASE
  WHEN 生の読めない文(p, 0) IS NOT NULL THEN json_object('誤り', coalesce(生の読めない文(p, 0) ->> '$."符号"', 生の読めない文(p, 0) ->> '$."文"'))
  WHEN JSONの誤り(p) IS NOT NULL THEN json_object('誤り', JSONの誤り(p))
  ELSE json_object('中身', json(読み解く(全文(p)))) END FROM 読む物;
CREATE TABLE 材料の束 AS SELECT e.value AS b FROM ファイル f, 値 n, json_each(CASE WHEN json_type(f.中身, '$."中身"') = 'array' THEN f.中身 -> '$."中身"' ELSE '[]' END) e
  WHERE f.名前 = '束' AND n.名前 = '部分' AND json_type(CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END, '$."部分の番号"') IN ('integer', 'real')
    AND CASE WHEN e.type = 'object' THEN e.value ->> '$."部分の番号"' END = 数(n.値) ORDER BY e.key LIMIT 1;
-- 束の欄「見出し」が並びにできない形のときと、ファイル名にする値が字にできない形のときは、止める
-- 字にできないのは、キー toString を持つオブジェクトと、それを(入れ子の)配列の中に持つ値(JavaScript の String と同じ)
CREATE TABLE 壊れの候補(順 INTEGER, 理由 TEXT);
INSERT INTO 壊れの候補 SELECT -1, CASE json_type(b, '$."見出し"')
    WHEN 'object' THEN 'object is not iterable (cannot read property Symbol(Symbol.iterator))'
    WHEN 'true' THEN 'boolean true is not iterable (cannot read property Symbol(Symbol.iterator))'
    WHEN 'false' THEN 'boolean false is not iterable (cannot read property Symbol(Symbol.iterator))'
    ELSE 'number ' || 字(b ->> '$."見出し"') || ' is not iterable (cannot read property Symbol(Symbol.iterator))' END
  FROM 材料の束 WHERE json_type(b, '$."見出し"') IN ('object', 'true', 'false', 'integer', 'real');
INSERT INTO 壊れの候補 SELECT h.key, CASE WHEN h.type = 'null' THEN 'Cannot read properties of null (reading ''ファイル'')' ELSE 'Cannot convert object to primitive value' END
  FROM 材料の束, json_each(CASE WHEN json_type(b, '$."見出し"') = 'array' THEN b -> '$."見出し"' ELSE '[]' END) h
  WHERE h.type = 'null' OR EXISTS (SELECT 1 FROM json_tree(CASE WHEN h.type = 'object' THEN ifnull(h.value -> '$."ファイル"', 'null') ELSE 'null' END) t WHERE t.key = 'toString' AND regexp('^\$(\[\d+\])*$', t.path));
-- 行の表の、条件の関係の行(条件は 1 つか配列)
CREATE VIEW 指す値(順, j) AS SELECT 1000000, CASE WHEN v.type = 'object' THEN v.value -> '$."関係"."行"' END
  FROM ファイル t, json_each(CASE WHEN json_type(t.中身, '$."中身"."行"') = 'array' THEN t.中身 -> '$."中身"."行"' ELSE '[]' END) r,
    json_each(CASE WHEN r.type <> 'object' THEN '[]' WHEN json_type(r.value, '$."条件"') = 'array' THEN r.value -> '$."条件"'
      WHEN json_type(r.value, '$."条件"') = 'object' THEN json_array(json(r.value -> '$."条件"')) ELSE '[]' END) v
  WHERE t.名前 = '表';
INSERT INTO 壊れの候補 SELECT 順, 'Cannot convert object to primitive value' FROM 指す値
  WHERE EXISTS (SELECT 1 FROM json_tree(ifnull(j, 'null')) t WHERE t.key = 'toString' AND regexp('^\$(\[\d+\])*$', t.path));
CREATE TABLE 束の壊れ AS SELECT '書き出しの決まりを実行できない(' || 理由 || ')' AS 理由 FROM 壊れの候補 ORDER BY 順 LIMIT 1;
-- 伏せる資料は、束の見出しのファイルと、行の表の条件の関係が指すファイル
CREATE TABLE 資料の名前 AS
  SELECT h.value ->> '$."ファイル"' AS f FROM 材料の束, json_each(CASE WHEN json_type(b, '$."見出し"') = 'array' THEN b -> '$."見出し"' ELSE '[]' END) h
    WHERE CASE WHEN h.type = 'object' THEN json_type(h.value, '$."ファイル"') END = 'text'
  UNION SELECT json_extract(全部の語('^(.+):\d+$', 指す), '$[0]') FROM (SELECT CASE WHEN json_type(j) = 'text' THEN j ->> '$' END AS 指す FROM 指す値)
    WHERE instr(指す, char(0)) = 0 AND 指す REGEXP '^.+:\d+$';
-- NUL の字を持つ名前は、関数に渡すと字が切れて別のファイルを読むので、読めないとする。json_group_object も名前を NUL で切るので、json_quote でつなぐ
INSERT INTO ファイル SELECT '資料', '(事実)', json('{' || ifnull(group_concat(json_quote(f) || ':' || CASE WHEN instr(f, char(0)) > 0 THEN json_object('誤り', 'ERR_INVALID_ARG_VALUE')
    ELSE 伏せた行(つなぐ(ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.'), f)) END, ','), '') || '}')
  FROM 資料の名前 WHERE f IS NOT NULL AND EXISTS (SELECT 1 FROM 読む物);
-- ■ 読むファイルの確かめ.sql
-- 入力の定義の形の外れを、止める物と知らせて進む物に分け、業務のページ、条件の表、シナリオに要る情報の資料がそろうかを決める。read-definition.mjs が、調べた事実がそろった順に、入力の一部だけを渡して 3 回呼ぶ。見つからない資料と、読まずに進む知らせも決める
-- 入力(中身。1 回に渡すのは「段」の値 1 つの分だけ): 形の外れ=形の制約が返す外れの配列 {種, 道, 余分, 文}、前の外れ=決まり/まとめ.sql/入力の定義の確かめ.sql の問題の文の配列、ページ={フォルダ=業務の資料のフォルダがあるか, 件=見つけたページの道の配列}
--   | 資料=読む資料の配列 {パス, 組=業務のページから決めた値ごとに当たった条件の表の道の配列, 外れ=見出しの外れの配列}、残る表=読まないまま残った条件の表の配列 {道, 名=最初の見出しの名前}
--   | 探し=(資料、残る表と同じ回)読む資料の配列 {情報, 種類, パス, 名=パスの {名前}, 無い=値の選びでファイルが無いとした [{名前}, 値] の配列, 組=[{c: 当てた値, n: 当たったファイルの件数}]}
--   | 項目=工程の情報の項目(シナリオに要る情報の項目.json の 1 工程)、ある情報=読む置き場がある情報の配列。値: 業務、ページの道、ページの行
-- 問題 の終了は、資料が無いときだけ 5。出す物: 指摘=足りない箇所の配列、仮=仮に決めた点にする情報の配列、無い資料=見つからない資料の配列
CREATE TABLE 要る入力 AS SELECT '業務' AS 名前;
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '業務') AS 業務, (SELECT 中身 FROM ファイル WHERE 名前 = 'ページ') AS 頁, ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '前の外れ'), '[]') AS 前;
CREATE TABLE 要素 AS SELECT 名前 AS 入力, key AS k, value AS v FROM ファイル, json_each(中身) WHERE 名前 IN ('形の外れ', '資料', '残る表');

-- 書いていなくても読む範囲が変わらない外れ(知らない欄、空の備考と見出しと根拠)では止めない。知らない情報の名前は、決まり/まとめ.sql/入力の定義の確かめ.sql が知らせる
CREATE TABLE 形 AS SELECT k, v ->> '$.種' AS 種, v ->> '$.道' AS 道, 末, v ->> '$.余分' AS 余分, v ->> '$.文' AS 文, CASE WHEN v ->> '$.種' = 'enum' AND 末 = '情報' THEN '見ない' WHEN v ->> '$.種' = 'additionalProperties' THEN '知らない欄'
    WHEN v ->> '$.種' = 'minLength' AND 末 IN ('備考', '見出し', '根拠') THEN '空' ELSE '止める' END AS 扱い FROM (SELECT k, v, 分ける(v ->> '$.道', '/') ->> '$[#-1]' AS 末 FROM 要素 WHERE 入力 = '形の外れ');
CREATE TABLE 探 AS SELECT e.key AS k, e.value AS v FROM ファイル, json_each(中身) e WHERE 名前 = '探し';
CREATE TABLE 探の組 AS SELECT k, c.key AS g, c.value ->> '$.c' AS c, c.value ->> '$.n' AS n, json_remove(c.value ->> '$.c', '$."{業務}"') AS 他 FROM 探, json_each(v, '$.組') c;
CREATE VIEW 知らせ(文) AS SELECT 文 FROM (
  SELECT 1 AS 段, k, CASE 扱い WHEN '空' THEN '入力の定義の ' || 道 || ' が空なので、書いていないものとして扱う' ELSE '入力の定義の ' || coalesce(nullif(道, ''), '/') || ' の欄「' || 余分 || '」は、このスキルが知らない欄なので使わない' END AS 文 FROM 形 WHERE 扱い IN ('空', '知らない欄')
  -- どの値でもファイルが無い資料は、読まずに進む
  UNION ALL SELECT 2, k, '「' || (v ->> '$.情報') || '」の資料 ' || (v ->> '$.パス') || ' は、業務「' || 業務 || '」には無いので、読まずに進む' FROM 探, 引 WHERE NOT EXISTS (SELECT 1 FROM 探の組 x WHERE x.k = 探.k AND x.n > 0)
) ORDER BY 段, k;
-- 見つからない資料。値の選びで無いとした値と、{業務} のほかの値を当てたパスで、{業務} のどの値でもファイルが無い組(業務の名前で出す)
CREATE VIEW 無い値(k, 順, g, 値) AS
  SELECT k, 1, e.key, (e.value ->> 0) || '=' || (e.value ->> 1) FROM 探, json_each(v, '$.無い') e
  UNION ALL SELECT x.k, 2, min(x.g), (SELECT group_concat(key || '=' || value, '、' ORDER BY id) FROM json_each(json_replace(x.c, '$."{業務}"', (SELECT 業務 FROM 引))))
    FROM 探の組 x JOIN 探 ON 探.k = x.k
    WHERE EXISTS (SELECT 1 FROM json_each(探.v, '$.名') WHERE value <> '{業務}') AND NOT EXISTS (SELECT 1 FROM 探の組 y WHERE y.k = x.k AND y.他 = x.他 AND y.n > 0)
    GROUP BY x.k, x.他;

-- 「段」の 1: 形とページ。形の外れは、前の外れが同じ外れを出しているので、前の外れが無いときだけ出す
CREATE TABLE 外れ(段, a, b, 終了, 文);
INSERT INTO 外れ SELECT 1, 0, k, 1, '入力の定義の ' || 文 FROM 形, 引 WHERE 扱い = '止める' AND 前 = '[]';
INSERT INTO 外れ SELECT 1, 1, 0, 1, '資料のフォルダ に「業務の資料」のフォルダが無い' FROM 引 WHERE NOT 頁 ->> '$.フォルダ' AND NOT EXISTS (SELECT 1 FROM json_each(前) WHERE instr(value, '業務の資料')) AND NOT EXISTS (SELECT 1 FROM 外れ WHERE instr(文, '業務の資料'))
  UNION ALL SELECT 1, 1, 0, 1, CASE json_array_length(頁, '$.件') WHEN 0 THEN '業務「' || 業務 || '」のページが、業務の資料のフォルダに無い(ファイルの最初の見出しが「' || 業務 || '」か「' || 業務 || 'の業務フロー」のファイルを置く)'
    ELSE '業務「' || 業務 || '」のページが ' || json_array_length(頁, '$.件') || ' 件ある(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(頁, '$.件')) || ')。1 件にする' END FROM 引 WHERE 頁 ->> '$.フォルダ' AND json_array_length(頁, '$.件') <> 1;

-- 「段」の 2: 条件の表。値が 2 つ以上あり、別々の表に当たるときは、どれか 1 つに決まらない。同じファイルの組は、見つけた順が違っても同じ組とする
CREATE TABLE 組 AS SELECT 要素.k, g.key AS g, f.key AS f, f.value AS 道 FROM 要素, json_each(v, '$.組') g, json_each(g.value) f WHERE 入力 = '資料';
INSERT INTO 外れ SELECT 2, k, -1, 1, '条件の表が 1 つに決まらない(' || (SELECT group_concat(道, '、' ORDER BY g, f) FROM (SELECT 道, g, f FROM 組 x WHERE x.k = 要素.k AND NOT EXISTS (SELECT 1 FROM 組 y WHERE y.k = x.k AND y.道 = x.道 AND (y.g < x.g OR y.g = x.g AND y.f < x.f)))) || ')。パス「' || (v ->> '$.パス') || '」に当たる表を 1 つにする' FROM 要素
    WHERE 入力 = '資料' AND (SELECT count(DISTINCT 列) FROM (SELECT json_group_array(道 ORDER BY 道) AS 列 FROM 組 WHERE 組.k = 要素.k GROUP BY g)) > 1
  UNION ALL SELECT 2, k, e.key, 1, e.value FROM 要素, json_each(v, '$.外れ') e WHERE 入力 = '資料'
  UNION ALL SELECT 3, 0, 0, 1, '条件の表 ' || group_concat(v ->> '$.道', '、' ORDER BY k) || ' を、定義のパスの形から決められない。パスの形を、業務のページのファイルの名前で表が決まる形にする' FROM 要素, 引 WHERE 入力 = '残る表' AND NFC(v ->> '$.名') = NFC(業務) HAVING count(*);

-- 「段」の 3: シナリオに要る情報の資料
CREATE TABLE 項目 AS SELECT e.key AS k, e.value ->> '$.項目' AS 名, e.value ->> '$.無いときの扱い' AS 扱い, EXISTS (SELECT 1 FROM ファイル a, json_each(a.中身) x WHERE a.名前 = 'ある情報' AND x.value = e.value ->> '$.項目') AS ある FROM ファイル f, json_each(f.中身, '$.項目') e WHERE f.名前 = '項目';
CREATE TABLE どれか AS SELECT e.key AS k, e.value AS 名, EXISTS (SELECT 1 FROM ファイル a, json_each(a.中身) x WHERE a.名前 = 'ある情報' AND x.value = e.value) AS ある FROM ファイル f, json_each(f.中身, '$.どれも無いとき止める項目') e WHERE f.名前 = '項目';
INSERT INTO 外れ SELECT 4, 0, 0, 5, 'シナリオに要る情報の資料が無い(' || group_concat(文, ' / ' ORDER BY k) || ')' FROM (SELECT k, '「' || 名 || '」の資料が無い' AS 文 FROM 項目 WHERE 扱い = '止める' AND NOT ある
  UNION ALL SELECT 1e9, group_concat('「' || 名 || '」', 'と' ORDER BY k) || 'の資料が、どちらも無い' FROM どれか HAVING count(*) AND NOT max(ある)) HAVING count(*);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '入力の定義', 文, CASE 終了 WHEN 5 THEN '資料を追加するか、入力の定義の「資料との対応」に指してから、もう一度頼む' ELSE '入力の定義を直してから、もう一度頼む(定義の書き方は references/入力の定義の書き方.md)' END, 終了 FROM 外れ ORDER BY 段, a, b;
CREATE VIEW 出す物(名前, 中身) AS SELECT '指摘', (SELECT json_group_array(json_object('項目', 名, '場所', '入力の定義の「資料との対応」の「' || 名 || '」', 'ファイル', (SELECT 値 FROM 値 WHERE 名前 = 'ページの道'), '行', (SELECT CAST(値 AS INTEGER) FROM 値 WHERE 名前 = 'ページの行'),
      '問題', '「' || 名 || '」を書いた資料が、業務「' || 業務 || '」に無い。', '直し方の案', '「' || 名 || '」を書いた資料を追加し、入力の定義の「資料との対応」に指す。', '確かめる相手', '業務の資料を書いた人', '影響', '「' || 名 || '」を使うシナリオを作れない。') ORDER BY k) FROM 項目, 引 WHERE 扱い = '足りない箇所' AND NOT ある)
  UNION ALL SELECT '仮', (SELECT json_group_array(名 ORDER BY k) FROM 項目 WHERE 扱い = '仮に決めた点' AND NOT ある)
  UNION ALL SELECT '無い資料', (SELECT json_group_array(json_object('情報', v ->> '$.情報', '種類', v ->> '$.種類', 'パス', v ->> '$.パス', '値', 値) ORDER BY k, 順, g) FROM 無い値 JOIN 探 USING (k));
-- ■ 足りない項目.sql
-- read-request.mjs が読み取った値の確かめ。入力 読み取り は {定義, 業務, 工程, 出力}(読めなかった値は null)。出す物 答え は {除く字数, 業務を使う, 足りない}。値の字は SQL を通すと変わることがあるので返さない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('読み取り');
-- 足りない項目があっても止めず、聞き取りに回すので、問題の行は出さない
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 読 AS SELECT 中身 ->> '$."定義"' AS 定義, 中身 ->> '$."業務"' AS 業務, 中身 ->> '$."工程"' AS 工程, 中身 ->> '$."出力"' AS 出力 FROM ファイル WHERE 名前 = '読み取り';
-- 末尾の区切りの有無で、同じフォルダのパスが 2 通りにならないようにする。区切りだけのパス(ルートの /)は 1 字目を残す。区切りは 1 バイトなので、除いたバイトの数が字の数になる(length は NUL の字で止まるので使わない)
-- 業務の名前は出力先のフォルダの名前になるので、ほかのフォルダを指す名前を使わない
CREATE TABLE 後 AS SELECT 定義, 工程, 出力,
  ifnull(min(octet_length(出力) - octet_length(rtrim(出力, '/\')), octet_length(出力) - 1), 0) AS 除く字数,
  ifnull(業務 <> '' AND instr(業務, '/') = 0 AND instr(業務, '\') = 0 AND 業務 NOT IN ('.', '..'), 0) AS 使う
  FROM 読;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object('除く字数', 除く字数, '業務を使う', 使う, '足りない', json((
  SELECT json_group_array(項目 ORDER BY 順) FROM (
    SELECT 1 AS 順, 'この定義のファイル' AS 項目 WHERE ifnull(定義, '') = ''
    UNION ALL SELECT 2, '業務の名前' WHERE NOT 使う
    UNION ALL SELECT 3, '工程' WHERE ifnull(工程, '') = ''
    UNION ALL SELECT 4, '出力先のフォルダ' WHERE ifnull(出力, '') = '')))) FROM 後
-- 業務の候補(任意の入力)は、見出しのある依頼では {分け: [分けた語]}、見出しのない依頼では {名前: 抜き出した名前}。業務は 1 回に 1 つだけ作るので、2 つ以上なら 多い。資料を指す語は業務の名前ではないので受けず、聞き取りに回す
UNION ALL SELECT '業務', json_object(
    '受ける', ifnull(中身 ->> '$."名前"' <> '' AND NOT regexp('(?:フォルダ|ファイル|資料|定義)$', 中身 ->> '$."名前"'), 0),
    '多い', iif(json_type(中身, '$."分け"') IS NULL, regexp('[・･]|.と.', 中身 ->> '$."名前"'), ifnull(json_array_length(中身, '$."分け"') > 1, 0)))
  FROM ファイル WHERE 名前 = '候補';
-- ■ 部分の束ね方.sql
-- 部分の JSON の全部を 1 つのシナリオの JSON に束ねられるかを決める。入力の定義・確定した置き場・数えた流れの欠け、仮に決めた点の key の重なり、シナリオの名前の重なり、仮に決めた点と覆うべきものに無い key、覆えないのに足りない箇所の行がない網羅の行を見る。write-scenarios-json.js が、束ねる前に呼ぶ
-- 入力(すべて中身): 部分=部分の JSON の配列(引数の順)、前=前の回の JSON(ないときは null)
-- 問題 は 1 行(終了 1)。欠けがあるときは欠けの文、ないときは、外れの全部を「 / 」でつないだ文
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('部分'), ('前'));
CREATE TABLE 部 AS SELECT e.key AS p, e.value AS j FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '部分';
CREATE TABLE 前 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '前';
-- 欄ごとに、最初にその欄を持つ部分の値
CREATE TABLE 一つ AS SELECT n.value AS k, json_type(x.j, '$."' || n.value || '"') AS t, x.j ->> ('$."' || n.value || '"') AS v
  FROM json_each('["入力の定義","確定した置き場","数えた流れ"]') n LEFT JOIN 部 x ON x.p = (SELECT min(p) FROM 部 WHERE json_type(j, '$."' || n.value || '"') IS NOT NULL);
-- 配列の欄の行を、部分の順に連ねる
CREATE TABLE 行 AS SELECT n.value AS k, row_number() OVER (PARTITION BY n.value ORDER BY 部.p, e.key) AS o, e.value AS r
  FROM json_each('["仮に決めた点","シナリオ","覆うべきもの","足りない箇所"]') n, 部, json_each(CASE json_type(部.j, '$."' || n.value || '"') WHEN 'array' THEN 部.j -> ('$."' || n.value || '"') ELSE '[]' END) e;
CREATE TABLE 仮 AS SELECT o, r -> '$.key' AS 鍵, EXISTS (SELECT 1 FROM 行 y WHERE y.k = '仮に決めた点' AND y.o < x.o AND y.r -> '$.key' IS x.r -> '$.key') AS 重 FROM 行 x WHERE k = '仮に決めた点';
-- シナリオの ID は、前の回の同じ名前のシナリオの ID。なければ、これまでの最大の番号の次から、部分の順に振る
CREATE TABLE 前のシナリオ AS SELECT e.key AS o, e.value -> '$.名前' AS 名, e.value ->> '$.ID' AS id, CAST(全部の語('\d+$', e.value ->> '$.ID') ->> 0 AS INTEGER) AS n FROM 前, json_each(CASE json_type(j, '$.シナリオ') WHEN 'array' THEN j -> '$.シナリオ' ELSE '[]' END) e;
CREATE TABLE 筋0 AS SELECT o, r, r -> '$.名前' AS 名, (SELECT id FROM 前のシナリオ q WHERE q.名 IS x.r -> '$.名前' ORDER BY q.o DESC LIMIT 1) AS 古 FROM 行 x WHERE k = 'シナリオ' AND NOT EXISTS (SELECT 1 FROM 行 y WHERE y.k = 'シナリオ' AND y.o < x.o AND y.r -> '$.名前' IS x.r -> '$.名前');
CREATE TABLE 筋 AS SELECT o, r, 名, ifnull(古, 'SC-' || printf('%03d', (SELECT max(ifnull(j ->> '$.節.今回の状態.これまでに振った最大の番号.SC', 0), ifnull((SELECT max(n) FROM 前のシナリオ), 0)) FROM 前) + sum(古 IS NULL) OVER (ORDER BY o))) AS id FROM 筋0;
-- 覆うべきものの key が指す行(同じ key は後の行、同じ種類と名前は先の行)
CREATE TABLE 覆 AS SELECT o, r -> '$.key' AS 鍵, 表示(r -> '$.種類') || ': ' || 表示(r -> '$.確かめるべきもの') AS 名 FROM 行 WHERE k = '覆うべきもの';
CREATE VIEW 指す(鍵, 名) AS SELECT 鍵, 名 FROM 覆 x WHERE o = (SELECT max(o) FROM 覆 y WHERE y.鍵 IS x.鍵);
CREATE TABLE 覆う AS SELECT 筋.o, e.key AS i, 筋.id, json_quote(e.value) AS 鍵, e.value AS 字 FROM 筋, json_each(CASE json_type(筋.r, '$.覆う') WHEN 'array' THEN 筋.r -> '$.覆う' ELSE '[]' END) e;
CREATE TABLE 足 AS SELECT o, r -> '$.対象' AS 鍵, 表示(r -> '$.対象') AS 字 FROM 行 WHERE k = '足りない箇所';

CREATE TABLE 外れ(段, a, b, 文);
INSERT INTO 外れ SELECT 1, o, 0, '仮に決めた点: key が重複している: ' || 表示(鍵) FROM 仮 WHERE 重;
INSERT INTO 外れ SELECT 2, o, 0, 'シナリオ: 名前が重複している: ' || 表示(r -> '$.名前') FROM 行 WHERE k = 'シナリオ' AND o NOT IN (SELECT o FROM 筋0)
  UNION ALL SELECT 2, 筋.o, e.key, 'シナリオ ' || 表示(筋.名) || ': 仮に決めた点に無い key: ' || e.value FROM 筋, json_each(CASE json_type(筋.r, '$.仮') WHEN 'array' THEN 筋.r -> '$.仮' ELSE '[]' END) e WHERE json_quote(e.value) NOT IN (SELECT 鍵 FROM 仮 WHERE 鍵 IS NOT NULL);
INSERT INTO 外れ SELECT 3, o, i, 'シナリオ ' || id || ': 覆うべきものに無い key: ' || 字 FROM 覆う WHERE 鍵 NOT IN (SELECT 鍵 FROM 指す WHERE 鍵 IS NOT NULL);
INSERT INTO 外れ SELECT 4, o, 0, '足りない箇所: 対象が覆うべきものに無い key: ' || 字 FROM 足 WHERE 鍵 IS NULL OR 鍵 NOT IN (SELECT 鍵 FROM 指す WHERE 鍵 IS NOT NULL);
INSERT INTO 外れ SELECT 5, min(o), 0, '網羅: 覆えないのに足りない箇所の行がない: ' || 名 FROM 覆 x GROUP BY 名
  HAVING NOT EXISTS (SELECT 1 FROM 覆う c JOIN 指す s ON s.鍵 = c.鍵 WHERE s.名 = x.名)
    AND NOT EXISTS (SELECT 1 FROM 足 f JOIN 指す s ON s.鍵 = f.鍵 WHERE s.名 = x.名)
    AND NOT EXISTS (SELECT 1 FROM 前, json_each(CASE json_type(j, '$.節.足りない箇所') WHEN 'array' THEN j -> '$.節.足りない箇所' ELSE '[]' END) e WHERE e.value ->> '$.名前' = x.名);
CREATE VIEW 欠け AS SELECT 1 FROM 一つ WHERE t IS NULL OR t IN ('null', 'false') OR t IN ('integer', 'real') AND v = 0 OR t = 'text' AND v = '' OR k = '確定した置き場' AND t = 'array' AND json_array_length(v) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '部分の JSON', '部分の JSON に、入力の定義、確定した置き場、数えた流れのどれかが無い', '部分の JSON を束ねる step をもう一度実行してから、もう一度実行する', 1 WHERE EXISTS (SELECT 1 FROM 欠け)
  UNION ALL SELECT '部分の JSON', '部分の JSON に ' || count(*) || ' 件の外れがある(' || group_concat(文, ' / ' ORDER BY 段, a, b) || ')', '部分の JSON を直してから、もう一度実行する。何も書いていない', 1 FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 欠け) HAVING count(*) > 0;
