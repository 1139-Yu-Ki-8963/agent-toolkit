-- 置き場、行の表、シナリオの案などの JSON を、write-scenarios-json.js が読む部分の JSON 1 つに束ねる。部分の番号が 1 のときは 置き場.json から、束の番号のときは、その束の行の下書きと行の表から、束のあとの番号のときは、数えた流れ、シナリオの案、覆うべきもの、指摘から作る。束のあとの部分は、シナリオの案と数える流れが 1 対 1 で合うことを確かめ、欄 種類、区分、出典の区分を、数えた流れから入れる。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/assemble-part.sql" 一時:=<一時フォルダ> 番号:=<部分の番号(1 以上の整数)>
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
  SELECT '引数', '引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/assemble-part.sql" 一時:=<一時フォルダのパス> 番号:=<部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM v WHERE NOT 引数可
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
