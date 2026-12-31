-- 聞く仮の件数から聞き方を決め、仮を番号の順に 10 件ずつに分けた組ごとに質問の文を作り、聞いた組を一時フォルダに書く(step 5-1)。聞き方の境は 4 件と 10 件
-- 入力は 一時:=<一時フォルダ> 仮ごとの材料の一覧=<一時>/仮ごとの材料の一覧.json 聞いた組の一覧=<一時>/聞いた組の一覧.json 決めた値の一覧=<一時>/決めた値の一覧.json(後の 2 つは、ファイルがなくてよい) [仮:=<番号をコンマで区切った並び>]
-- 仮 を渡したときは、その番号の仮だけを聞き、聞いた組の一覧に組を追加する。渡さないときは、一覧を作り直す。終了は 0、1(読めない、形の外れ、書けない)、2(引数)
-- 先に: 仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '仮') AS 仮;
CREATE VIEW 挙げた AS SELECT DISTINCT CAST(x.value AS INTEGER) AS n, min(x.key) OVER (PARTITION BY CAST(x.value AS INTEGER)) AS 順 FROM v, json_each(分ける(v.仮, ',')) x WHERE v.仮 REGEXP '^[0-9]+(,[0-9]+)*$';
CREATE VIEW 材 AS SELECT e.key AS 順, e.value AS m, e.value ->> '$."仮の番号"' AS n FROM ファイル f, json_each(f.中身, '$."材料"') e WHERE f.名前 = '仮ごとの材料の一覧';
CREATE VIEW 聞く AS SELECT ROW_NUMBER() OVER (ORDER BY n, 順) - 1 AS i, m, n FROM 材, v WHERE v.仮 IS NULL OR n IN (SELECT n FROM 挙げた);
CREATE VIEW 件 AS SELECT (SELECT count(*) FROM 聞く) AS n, ((SELECT count(*) FROM 聞く) + 9) / 10 AS 組数;
CREATE VIEW 新しい値 AS SELECT e.key AS 順, e.value ->> '$."仮の番号"' AS n, e.value ->> '$."決めた値"' AS x FROM ファイル f, json_each(f.中身, '$."決めた値"') e WHERE f.名前 = '決めた値の一覧' AND e.value ->> '$."由来"' = '今回の答え';
CREATE VIEW 前の組 AS SELECT e.key AS 順, e.value AS g, e.value ->> '$."組の番号"' AS 番 FROM v, ファイル f, json_each(f.中身, '$."聞いた組"') e WHERE v.仮 IS NOT NULL AND f.名前 = '聞いた組の一覧';
CREATE VIEW 始め AS SELECT ifnull((SELECT max(番) FROM 前の組), 0) + 1 AS k;
-- 仮の種類の行。確かめる相手が「テストを行う人」の仮は、テストを行うときに決める値。それ以外は、テストベースに書かれていない仕様
CREATE VIEW 札 AS SELECT q.i, q.i / 10 AS g, concat_ws(char(10),
    '**仮-' || q.n || '**',
    '- テストベースのどこが読めなかったか: ' || (q.m ->> '$."テストベースのどこが読めなかったか"'),
    '- 今の仮に決めた中身: ' || (q.m ->> '$."仮に決めた中身"'),
    '- 確かめる相手: ' || (q.m ->> '$."確かめる相手"'),
    CASE WHEN q.m ->> '$."確かめる相手"' = 'テストを行う人' THEN '- 仮の種類: テストを行うときに決める具体の値'
      ELSE '- 仮の種類: テストベースに書かれていない仕様。決めた値はテストのための値で、'
        || CASE WHEN q.m ->> '$."指摘"' REGEXP '^指摘-[0-9]+$' THEN 'テストベースへの' || (q.m ->> '$."指摘"') || ' は残る。' ELSE '' END
        || (q.m ->> '$."確かめる相手"') || ' に確かめる。' END,
    '- 使うテストケース: ' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(q.m, '$."使うテストケースの ID"')), 'なし'),
    '- 値が入る文: ' || (q.m ->> '$."値が入る文"'),
    CASE WHEN json_type(q.m, '$."前の決定"') IS NOT NULL THEN '- 前の回に決めた値: ' || (q.m ->> '$."前の決定"."決めた値"') || char(10)
      || '- 今回の新しい値: ' || ifnull((SELECT x FROM 新しい値 f WHERE f.n = q.n ORDER BY f.順 DESC LIMIT 1), 'まだない') END) AS s FROM 聞く q;
CREATE VIEW 説明 AS SELECT concat_ws(char(10), '答えの書き方:', '- 1 行に 1 つ、「仮-<番号>: <決めた値>」の形で書く。', '- 値は、文の「仮-<番号>」の所にそのまま入る語句で書く。',
  '- 今は決めない仮は、「仮-<番号>: 今は決めない」と書く。すべて今は決めないときは、「すべて今は決めない」の 1 行でよい。', '- 決めた人の名前を残すときは、「決めた人: <名前>」の 1 行を足す。', '- 書かなかった仮は、今は決めない仮になる。',
  CASE WHEN EXISTS (SELECT 1 FROM 聞く WHERE json_type(m, '$."前の決定"') IS NOT NULL) THEN '- 「前の回に決めた値」がある仮は、「今は決めない」と書くか、書かなかったときは、前の回に決めた値のままになる。' END) AS s;
CREATE VIEW 組 AS SELECT g, json_group_array(json(m -> '$."仮の番号"') ORDER BY i) AS 番号, (SELECT group_concat(s, char(10) || char(10) ORDER BY i) FROM 札 WHERE 札.g = q.g) AS 札の文
  FROM (SELECT i, i / 10 AS g, m FROM 聞く) q GROUP BY g;
CREATE VIEW 質問 AS SELECT g, (SELECT k FROM 始め) + g AS 番, CASE WHEN 件.組数 > 1 THEN '決めてほしい仮が ' || 件.n || ' 件あります。10 件ずつ聞きます。これは ' || (g + 1) || ' 組目で、全 ' || 件.組数 || ' 組です。' ELSE '決めてほしい仮が ' || 件.n || ' 件あります。' END
  || char(10) || char(10) || 札の文 || char(10) || char(10) || (SELECT s FROM 説明) AS 文, 番号 FROM 組, 件;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '--仮 の値が、番号をコンマで区切った並びでない' AS 理由, '--仮 1,3,5 の形で渡す' AS 直し方, 2 AS 終了 FROM v WHERE 仮 IS NOT NULL AND NOT (仮 REGEXP '^[0-9]+(,[0-9]+)*$')
  UNION ALL SELECT 2, '引数', '引数が足りない', '一時:= 仮ごとの材料の一覧= 聞いた組の一覧= 決めた値の一覧= を渡す', 2 FROM v
    WHERE 一時 IS NULL OR (SELECT count(*) FROM 値 WHERE 名前 IN ('仮ごとの材料の一覧のパス', '聞いた組の一覧のパス', '決めた値の一覧のパス')) < 3
  UNION ALL SELECT 3, r.道, r.理由, r.次, 1 FROM 読めない r, v WHERE r.名 = '仮ごとの材料の一覧' OR (r.ない = 0 AND (r.名 <> '聞いた組の一覧' OR v.仮 IS NOT NULL))
  UNION ALL SELECT CASE 名 WHEN '仮ごとの材料の一覧' THEN 3 ELSE 6 END, 名, 理由, 次, 1 FROM 外れの問題 x, v WHERE x.名 <> '聞いた組の一覧' OR v.仮 IS NOT NULL
  UNION ALL SELECT 5 + 順 / 100000.0, '引数', '聞く仮の番号 ' || n || ' が、材料の一覧にない', '直したい点の仮の番号を、材料の一覧の仮の番号から選び直す', 2 FROM 挙げた WHERE n NOT IN (SELECT n FROM 材)
  UNION ALL SELECT 9, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/聞いた組の一覧.json', 'json', json_object('版', '1', '聞いた組', json((SELECT json_group_array(json(o) ORDER BY k) FROM (
    SELECT 順 AS k, g AS o FROM 前の組 UNION ALL SELECT 100000 + g, json_object('組の番号', 番, '仮の番号', json(番号)) FROM 質問)))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('聞き方', CASE WHEN n <= 4 THEN '4件まで' WHEN n <= 10 THEN '5件から10件' ELSE '11件以上' END, '件数', n,
    '質問の文の一覧', json((SELECT json_group_array(json_object('組の番号', 番, '質問の文', 文) ORDER BY g) FROM 質問)))) FROM 件;
