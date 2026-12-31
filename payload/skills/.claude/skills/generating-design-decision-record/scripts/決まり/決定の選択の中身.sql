-- 目的: 決定の選択(決定の選択.json の中身)が、決定の候補と合うかを決める。値 一時 を渡したときは、一時フォルダの決まりの取り出しの結果(rules-<番号>.json)の振り分けが、選択と同じかも決める。choices.mjs の selectionFaults が呼び、find-choices.mjs、write-decisions.mjs、compose-rules.mjs が使う
-- 使い方: judgeSync の入力に、候補(決定の候補)、選択(決定の選択)、表({振り分け: [[選べる振り分けの名前, {kind}], …], 区分: [区分の名前, …]})を中身で渡す。振り分けも比べるときは、値 一時(一時フォルダ)と 値 スキル(SKILL.md があるフォルダ)も渡す。入力 取り出し({<文書の番号>: 決まりの取り出しの結果})は、読み込み済みの結果の振り分けだけを出すときに渡す
-- 値 版(今の決定の候補の版)と 値 印(今の選択から作った確かめの印)を渡したときは、選択の版と印が同じかも決める。入力 承認(承認の記録の承認の配列)も渡したときは、版が合う最後の承認の印が、選択の印と同じかも決める
-- 問題の行: 場所は、直す文か値の名前(ないときは NULL)。理由は、外れ 1 件の文。終了は 1。版か印の外れは、直し方を「版」にして、最初に出す。承認がない外れは、終了 5。rules-<番号>.json を読めないか形に合わないときは、最初の 1 件だけを終了 2 で出し、振り分けの違いは出さない
-- 出す物: 振り分け({<文書の番号>: {<候補の番号>: 規則 | 入れなかった決まり | 決まりでない}})
CREATE TABLE 要る入力 AS SELECT value AS 名前 FROM json_each('["候補","選択","表"]');
CREATE TABLE 材 AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '候補') AS 候, (SELECT 中身 FROM ファイル WHERE 名前 = '選択') AS 選, (SELECT 中身 FROM ファイル WHERE 名前 = '表') AS 表, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = 'スキル') AS スキル;
-- 値: 使いみちのキーごとに、選んだ値の内容の番号の組(並びによらない)が、そのキーの候補にあるか。同じキーの候補が 2 件あるときは、後の件を見る
CREATE TABLE 値の選び AS SELECT x.*, (SELECT c.value FROM 材, json_each(候, '$.values') v, json_each(v.value, '$.candidates') c
    WHERE v.key = (SELECT max(w.key) FROM 材, json_each(候, '$.values') w WHERE 表示(w.value -> 'key') = x.k)
      AND (SELECT group_concat(ifnull(字(value), ''), '+' ORDER BY 字(value)) FROM json_each(c.value, '$.ids')) = x.組 ORDER BY c.key LIMIT 1) AS 当
  FROM (SELECT k, min(i) AS i, json_group_array(json(n) ORDER BY i) AS 番号, group_concat(ifnull(字(n ->> '$'), ''), '+' ORDER BY 字(n ->> '$')) AS 組
    FROM (SELECT e.key AS i, 表示(e.value -> '値の使いみちのキー') AS k, e.value -> '値の内容の番号' AS n FROM 材, json_each(選, '$.値') e) GROUP BY k) x;
-- 部品: 候補のまとまりの作りごとの、選んだ区分。同じ作りの選びが 2 件あるときは、後の件を見る
CREATE TABLE 作り AS SELECT g.key AS gi, 表示(g.value -> 'id') AS g, v.key AS vi, 表示(v.value -> 'build') AS build,
    (SELECT e.value ->> '区分' FROM 材, json_each(選, '$.部品') e WHERE 表示(e.value -> 'まとまりの内容の番号') = 表示(g.value -> 'id') AND 表示(e.value -> '部品の内容の番号') = 表示(v.value -> 'id') ORDER BY e.key DESC LIMIT 1) AS 区
  FROM 材, json_each(候, '$.parts') g, json_each(g.value, '$.variants') v;
-- 文: 文の番号ごとに選んだ振り分けの種類(規則、入れなかった決まり、決まりでない)。選べる振り分けにない値は、種類を持たない
CREATE TABLE 文の選び AS SELECT f.key AS k, (SELECT t.value ->> '$[1].kind' FROM json_each(表, '$.振り分け') t WHERE t.value ->> 0 = f.value) AS 種類 FROM 材, json_each(選, '$.文') f WHERE f.type = 'text';
CREATE TABLE 文 AS SELECT e.key AS i, e.value ->> 'key' AS k, 全部の語('^\d+:\d+', ifnull(e.value ->> 'key', '')) ->> 0 AS 頭, e.value ->> 'strong' AS 強, e.value ->> 'target' AS 対象, '文「' || 表示(e.value -> 'text') || '」' AS 場,
    (SELECT 種類 FROM 文の選び c WHERE c.k = e.value ->> 'key') AS 種類 FROM 材, json_each(候, '$.sentences') e;
-- 直す所に書く文。同じ番号の文が 2 件あるときは、後の件
CREATE TABLE 本文 AS SELECT k, 場, max(i) AS i FROM 文 GROUP BY k;
-- 食い違う組: 採る文の選びが組の 2 つの文のどちらかのときだけ、もう一方が採らなかった文になる
CREATE TABLE 組 AS SELECT *, EXISTS (SELECT 1 FROM json_each(keys) WHERE type = 'text' AND value = 採) AS 有, '食い違う組 ' || (全部の語('^\d+', id) ->> 0) AS 場
  FROM (SELECT p.key AS i, 表示(p.value -> 'id') AS id, p.value -> 'keys' AS keys, (SELECT f.value FROM json_each(選, '$.食い違い') f WHERE f.key = p.value ->> 'id' AND f.type = 'text') AS 採 FROM 材, json_each(候, '$.conflicts') p);
CREATE TABLE 採らない AS SELECT DISTINCT e.value AS k FROM 組, json_each(keys) e WHERE 有 AND e.value <> 採;
-- 画面に出た見た目: 候補の使いみちと、選びの使いみち
CREATE TABLE 見 AS SELECT l.key AS i, 表示(l.value -> 'use') AS use, l.value -> 'options' AS options FROM 材, json_each(候, '$.looks') l;
CREATE TABLE 選んだ見 AS SELECT e.key AS i, 表示(e.value -> '使いみち') AS use, e.value -> '見た目の番号' AS n FROM 材, json_each(選, '$.画面に出た見た目') e;
-- 決まりの取り出しの結果: 文と重複の文の番号ごとに、選択から決まる振り分け。重複の文は元の文の振り分けと同じになり、食い違う組で採らなかった文は入れなかった決まりになる
CREATE TABLE 見込み AS SELECT s.*, 分ける(k, ':') ->> 0 AS doc, 数(分ける(k, ':') ->> 1) AS n, CASE WHEN 元 IN (SELECT k FROM 採らない) THEN '入れなかった決まり' ELSE (SELECT 種類 FROM 文の選び c WHERE c.k = 元) END AS 要る
  FROM (SELECT i, k, k AS 元 FROM 文 UNION ALL SELECT 1000000000 + d.key, d.value ->> 'key', d.value ->> 'of' FROM 材, json_each(候, '$.duplicates') d) s, 材 WHERE 一時 IS NOT NULL;
-- rules-<番号>.json は、文書の番号ごとに 1 回、共通の 決まり/受け渡し.sql で、読めるかと形に合うかを確かめて読む
CREATE TABLE 取り出し AS SELECT key AS doc, 0 AS i, NULL AS 道, NULL AS 読めない, json(value) AS 結果 FROM ファイル, json_each(中身) WHERE 名前 = '取り出し'
  UNION ALL SELECT doc, i, 道, r ->> '$.問題[0].理由', r -> '$.出す物.中身' FROM (SELECT doc, min(i) AS i, 道(一時, 'rules-' || doc || '.json') AS 道,
    決まりの結果(道(スキル, '../共通/scripts/決まり/受け渡し.sql'), json_object('形', json_object('値', 道(スキル, 'references/決まりの取り出しの結果.schema.json')), '道', json_object('値', 道(一時, 'rules-' || doc || '.json'))), NULL) AS r FROM 見込み, 材 GROUP BY doc);
-- 候補の番号ごとの振り分け。同じ番号が 2 つの項目にあるときは、規則、入れなかった決まり、決まりでないの順に採る
CREATE TABLE 結果の振り分け AS SELECT doc, n, 種類, max(段) AS 段 FROM (
  SELECT doc, e.value ->> '番号' AS n, '決まりでない' AS 種類, 0 AS 段 FROM 取り出し, json_each(結果, '$.決まりでない') e
  UNION ALL SELECT doc, n.value, '入れなかった決まり', 1 FROM 取り出し, json_each(結果, '$.入れなかった決まり') e, json_each(e.value, '$.番号') n
  UNION ALL SELECT doc, n.value, '規則', 2 FROM 取り出し, json_each(結果, '$.規則') e, json_each(e.value, '$.番号') n) GROUP BY doc, n;
-- 外れは、値、部品、文、決まりの対象、画面に出た見た目(候補の順、そのあと候補にない使いみち)、食い違う組、決まりの取り出しの結果の順に出す
CREATE VIEW 外れ(段, a, b, 場所, 理由, 終了) AS
  SELECT -1, 0, 0, NULL, '版か確かめの印が、決定の候補と合わない', 1 FROM 材, (SELECT 値 AS 版 FROM 値 WHERE 名前 = '版'), (SELECT 値 AS 印 FROM 値 WHERE 名前 = '印')
    WHERE (選 ->> '$."版"') IS NOT 版 OR (選 ->> '$."確かめの印"') IS NOT 印
  UNION ALL SELECT 9, 0, 0, NULL, '承認の記録に、今の決定の候補と今の選択の承認がない', 5 FROM 材, (SELECT 中身 AS 承認 FROM ファイル WHERE 名前 = '承認'), (SELECT 値 AS 版 FROM 値 WHERE 名前 = '版')
    WHERE (SELECT a.value ->> '$."選択の確かめの印"' FROM json_each(承認) a WHERE a.value ->> '$."一覧"' = '決定の候補.json' AND a.value ->> '$."一覧の版"' = 版 ORDER BY a.key DESC LIMIT 1) IS NOT (選 ->> '$."確かめの印"')
  UNION ALL
  SELECT 0, i, -1, iif(regexp('^\S+$', k), '値 ' || k, NULL), '値 ' || k || ' の選び ' || 番号 || ' が、値の内容の番号の候補にない', 1 FROM 値の選び WHERE 当 IS NULL
  -- DESIGN.md のコードの文字の中に書くと形が崩れる、逆引用符と改行
  UNION ALL SELECT 0, i, t.key, iif(regexp('^\S+$', t.value ->> 'token'), '値 ' || (t.value ->> 'token'), NULL), 表示(t.value -> 'token') || ' の値に逆引用符か改行があり、DESIGN.md に書けない', 1 FROM 値の選び, json_each(当, '$.tokens') t WHERE regexp('[`\n]', t.value ->> 'value')
  UNION ALL SELECT 1, gi, vi, '部品のまとまり ' || (全部の語('^g-[0-9a-f]{16}', g) ->> 0), g || ' の作り ' || build || ' の区分がない', 1 FROM 作り, 材 WHERE NOT ifnull(区 IN (SELECT value FROM json_each(表, '$.区分')), 0)
  UNION ALL SELECT 1, gi, 1000000000, '部品のまとまり ' || (全部の語('^g-[0-9a-f]{16}', g) ->> 0), g || ' に基本の作りがない(基本を選ぶか、すべて使わないにする)', 1 FROM 作り GROUP BY gi HAVING sum(ifnull(区, '') NOT IN ('', '使わない')) > 0 AND sum(ifnull(区, '') = '基本') = 0
  UNION ALL SELECT 2, i, 0, iif(頭 IS NULL, NULL, ifnull((SELECT 場 FROM 本文 b WHERE b.k = 頭), '文「undefined」')), '文 ' || ifnull(k, 'undefined') || CASE WHEN 種類 IS NULL THEN ' の振り分けがない' ELSE ' は強さの語を持つので、決まりでないにできない' END, 1 FROM 文 WHERE 種類 IS NULL OR (種類 = '決まりでない' AND 強 = 1)
  -- 決まりの対象は、決まりの対象が分からない文にだけ、人が書き入れる
  UNION ALL SELECT 3, f.id, 0, NULL, '決まりの対象 ' || f.key || ' が、決まりの対象が分からない文の番号にない', 1 FROM 材, json_each(選, '$.決まりの対象') f WHERE NOT EXISTS (SELECT 1 FROM 文 WHERE k = f.key AND ifnull(対象, '') IN ('', 0))
  -- 画面に出た見た目は、候補の使いみちごとに、候補の見た目の番号か使わない(null)を 1 件ずつ選ぶ
  UNION ALL SELECT 4, i, 0, '画面に出た見た目 ' || (全部の語('^\S+', use) ->> 0), '画面に出た見た目 ' || use || ' の選びが、' || 件 || ' 件ある(1 件にする)', 1 FROM (SELECT *, (SELECT count(*) FROM 選んだ見 e WHERE e.use = 見.use) AS 件 FROM 見) WHERE 件 <> 1
  UNION ALL SELECT 4, l.i, 0, '画面に出た見た目 ' || (全部の語('^\S+', l.use) ->> 0), '画面に出た見た目 ' || l.use || ' の選び ' || 表示(e.n) || ' が、見た目の番号の候補にない', 1 FROM 見 l JOIN 選んだ見 e ON e.use = l.use
    WHERE (SELECT count(*) FROM 選んだ見 x WHERE x.use = l.use) = 1 AND ifnull(e.n, '') <> 'null' AND NOT EXISTS (SELECT 1 FROM json_each(l.options) o WHERE o.value -> 'id' = e.n)
  UNION ALL SELECT 5, i, 0, '画面に出た見た目 ' || (全部の語('^\S+', use) ->> 0), '画面に出た見た目 ' || use || ' が、候補にない使いみち', 1 FROM 選んだ見 e WHERE NOT EXISTS (SELECT 1 FROM 見 l WHERE l.use = e.use)
  UNION ALL SELECT 6, i, 0, 場, '食い違う組 ' || id || ' で、どちらの文を採るかが選ばれていない', 1 FROM 組 WHERE NOT 有
  -- 採る文が、ほかの組で採らなかった文のときは、規則にならないので挙げない
  UNION ALL SELECT 6, i, 0, iif(regexp('^\d+$', id) AND regexp('^\d+:\d+', 採), ifnull((SELECT b.場 FROM 本文 b WHERE b.k = 全部の語('^\d+:\d+', 採) ->> 0), '文「undefined」'), 場), '食い違う組 ' || id || ' で採る文 ' || 採 || ' が、規則になっていない', 1 FROM 組
    WHERE 有 AND 採 NOT IN (SELECT k FROM 採らない) AND (SELECT 種類 FROM 文の選び c WHERE c.k = 採) IS NOT '規則'
  UNION ALL SELECT 7, i, 0, 道, 道 || ' を読めない(' || 読めない || ')。', 2 FROM 取り出し WHERE 読めない IS NOT NULL AND i = (SELECT min(i) FROM 取り出し WHERE 読めない IS NOT NULL)
  UNION ALL SELECT 8, v.i, 0, ifnull((SELECT b.場 FROM 本文 b WHERE b.k = v.元), '文「undefined」'), v.k || ' は「' || v.要る || '」', 1 FROM 見込み v
    WHERE NOT EXISTS (SELECT 1 FROM 取り出し WHERE 読めない IS NOT NULL) AND (SELECT 種類 FROM 結果の振り分け r WHERE r.doc = v.doc AND r.n = v.n) IS NOT v.要る;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, CASE 段 WHEN -1 THEN '版' END, 終了 FROM 外れ ORDER BY 段, a, b;
CREATE VIEW 出す物(名前, 中身) AS SELECT '振り分け', (SELECT json_group_object(doc, json(m)) FROM (SELECT doc, json_group_object(n, 種類) AS m FROM 結果の振り分け GROUP BY doc));
