-- ユーザーの答えの文から、案ごとの承認か却下を、承認の記録.json に追記する。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/承認を記録.sql --形 案=../references/書き戻しの案.schema.json:1:2 置き場:=<記録の置き場> 案=<書き戻しの案.json> 答え1:=<答えの文のファイル> [答え2:=…] [決めた日:=<YYYY-MM-DD。既定は今日>]
-- 答えの文の書き方(ファイルごとに読む): 「承認: 1、2、4」「却下: 3」「すべて承認」「すべて却下」。番号は P001 か 1 か 1-3 の範囲。ファイルが 2 つ以上のとき、k 番目の「すべて」は k 番目の組(10 件ずつ)の案だけに当たる。
-- 承認の識別は案の識別と内容のハッシュと答えから作り、同じ組は 2 回書かない。表示は、記録した件数と、答えのなかった案の番号の JSON。
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 案の行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '番号' AS 番号, j.value ->> '識別' AS 識別, j.value ->> '内容のハッシュ' AS ハッシュ値 FROM ファイル f, json_each(f.中身, '$.案') j WHERE f.名前 = '案';
CREATE VIEW 答えのファイル AS SELECT CAST(substr(名前, 3) AS INTEGER) AS k, 値 AS 道, 全文(値) AS 文 FROM 値 WHERE 名前 GLOB '答え[0-9]*';
CREATE VIEW 決めた日 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '決めた日'), date('now', 'localtime')) AS d;
CREATE VIEW 記録の道 AS SELECT つなぐ(値, '承認の記録.json') AS 道 FROM 値 WHERE 名前 = '置き場';
CREATE VIEW 今の記録 AS SELECT CASE WHEN 在るか(道) THEN 全文(道) ELSE '{"承認":[]}' END AS 中身, 道 FROM 記録の道;
CREATE VIEW 行 AS SELECT k, CAST(j.key AS INTEGER) AS l, rtrim_句点 AS 文 FROM (SELECT k, j.key, CASE WHEN substr(刈る(j.value), -1) = '。' THEN substr(刈る(j.value), 1, length(刈る(j.value)) - 1) ELSE 刈る(j.value) END AS rtrim_句点 FROM 答えのファイル, json_each(分ける(文, '\n')) j) j WHERE rtrim_句点 <> '';
CREATE VIEW 全部の行 AS SELECT k, l, 文, substr(文, -2) AS 答え FROM 行 WHERE regexp('^(?:すべて|全部|全て)(承認|却下)$', 文);
CREATE VIEW 並びの行 AS SELECT k, l, 文, substr(文, 1, 2) AS 答え, 刈る(substr(文, CASE WHEN instr(文, ':') > 0 AND (instr(文, '：') = 0 OR instr(文, ':') < instr(文, '：')) THEN instr(文, ':') ELSE instr(文, '：') END + 1)) AS 番号の並び
  FROM 行 WHERE regexp('^(承認|却下)\s*[:：]\s*(.+)$', 文);
CREATE VIEW 語 AS SELECT k, l, CAST(j.key AS INTEGER) AS p, j.value AS w, 答え FROM 並びの行, json_each(分ける(番号の並び, '[、,\s]+')) j WHERE j.value <> '';
CREATE VIEW 読めない行 AS
  SELECT k, l, 文 FROM 行 r WHERE NOT EXISTS(SELECT 1 FROM 全部の行 a WHERE a.k = r.k AND a.l = r.l)
    AND (NOT EXISTS(SELECT 1 FROM 並びの行 n WHERE n.k = r.k AND n.l = r.l)
      OR EXISTS(SELECT 1 FROM 語 g WHERE g.k = r.k AND g.l = r.l AND NOT regexp('^[Pp]?0*\d+(?:[-〜~][Pp]?0*\d+)?$', g.w)));
CREATE VIEW 範囲(k, l, p, 答え, n, 末) AS
  WITH RECURSIVE r(k, l, p, 答え, n, 末) AS (
    SELECT k, l, p, 答え, CAST(全部の語('\d+', w) ->> 0 AS INTEGER), CAST(ifnull(全部の語('\d+', w) ->> 1, 全部の語('\d+', w) ->> 0) AS INTEGER) FROM 語 g
      WHERE NOT EXISTS(SELECT 1 FROM 読めない行 x WHERE x.k = g.k AND x.l = g.l)
    UNION ALL SELECT k, l, p, 答え, n + 1, 末 FROM r WHERE n < 末)
  SELECT k, l, p, 答え, n, 末 FROM r WHERE n <= 末;
-- 読んだ順(ファイル、行、語、番号)に並べた答え。同じ案は、最初に出た位置に並び、答えは最後のものになる
CREATE VIEW 読んだ答え AS
  SELECT k, l, p, n AS m, printf('P%03d', n) AS 番号, 答え FROM 範囲
  UNION ALL SELECT a.k, a.l, c.i, 0, c.番号, a.答え FROM 全部の行 a JOIN 案の行 c ON (SELECT count(*) FROM 答えのファイル) = 1 OR (c.i >= (a.k - 1) * 10 AND c.i < a.k * 10);
CREATE VIEW 順の答え AS SELECT *, row_number() OVER (ORDER BY k, l, p, m) AS o FROM 読んだ答え;
CREATE VIEW 答え AS SELECT 番号, min(o) AS 初, (SELECT 答え FROM 順の答え b WHERE b.番号 = a.番号 ORDER BY o DESC LIMIT 1) AS 答え FROM 順の答え a GROUP BY 番号;
CREATE VIEW 読めない文 AS SELECT 0 AS 種, k * 1000000 + l AS o, '「' || 文 || '」' AS s FROM 読めない行
  UNION ALL SELECT 1, 初, '案 ' || 番号 || ' はない' FROM 答え WHERE 番号 NOT IN (SELECT 番号 FROM 案の行);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 理由, 直し方, 終了 FROM (
    SELECT 1 AS n, '引数が足りない' AS 理由, 'node ../共通/scripts/shared/書き出す.mjs 決まり/承認を記録.sql --形 案=../references/書き戻しの案.schema.json:1:2 置き場:="<記録の置き場>" 案="<書き戻しの案.json>" 答え1:="<答えの文のファイル>" の形で実行する' AS 直し方, 2 AS 終了
      WHERE NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '置き場') OR NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '案') OR NOT EXISTS(SELECT 1 FROM 答えのファイル) OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
    UNION ALL SELECT 2, '--決めた日 の値 ' || d || ' が YYYY-MM-DD の形でない', '日付を YYYY-MM-DD の形で渡す', 2 FROM 決めた日 WHERE NOT regexp('^\d{4}-\d{2}-\d{2}$', d)
    UNION ALL SELECT 3, '承認の記録.json を確かめられない: ' || 道 || ' を読めないか、JSON として読めない', 'パスと JSON の書き方を確かめる', 2
      FROM 今の記録 WHERE 中身 IS NULL OR NOT json_valid(中身)
    UNION ALL SELECT 4, '承認の記録.json が形「承認の記録」に合わない', '外れた欄の値を、形のファイルが決める値に直す', 1 FROM 今の記録 WHERE CASE WHEN json_valid(中身) THEN ifnull(json_type(中身, '$.承認'), '') <> 'array' ELSE 0 END
    UNION ALL SELECT 5, '答えの文のファイル ' || 道 || ' を読めない', 'パスを確かめる', 2 FROM 答えのファイル WHERE 文 IS NULL
    UNION ALL SELECT 6, '答えの文を読めない: ' || group_concat(s, '、' ORDER BY 種, o), '「承認: 1、2」「却下: 3」「すべて承認」の形で、もう一度答えてもらう', 1 FROM 読めない文 HAVING count(*) > 0
  ) ORDER BY n;
CREATE VIEW 前の承認 AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS v FROM 今の記録, json_each(CASE WHEN json_valid(中身) THEN 中身 ELSE '{}' END, '$.承認') j;
CREATE VIEW 追加分 AS SELECT row_number() OVER (ORDER BY a.初) AS r, c.識別, c.ハッシュ値, a.答え FROM 答え a JOIN 案の行 c ON c.番号 = a.番号
  WHERE NOT EXISTS(SELECT 1 FROM 前の承認 p WHERE p.v ->> '案の識別' = c.識別 AND p.v ->> '内容のハッシュ' = c.ハッシュ値 AND p.v ->> '答え' = a.答え);
CREATE VIEW 次の承認 AS
  SELECT 0 AS 種, i, v AS v FROM 前の承認
  UNION ALL SELECT 1, r, json_object('識別', 'appr-' || substr(sha256(識別 || '|' || ハッシュ値 || '|' || 答え), 1, 16), '番号', printf('A%03d', (SELECT count(*) FROM 前の承認) + r), '案の識別', 識別, '内容のハッシュ', ハッシュ値, '答え', 答え, '決めた日', (SELECT d FROM 決めた日)) FROM 追加分;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 道, 'json', json_set(中身, '$.承認', json((SELECT json_group_array(json(v) ORDER BY 種, i) FROM 次の承認))), '形', '../references/承認の記録.schema.json')) FROM 今の記録 WHERE json_valid(中身)
  UNION ALL SELECT '形の外れ', json_object('理由', '承認の記録.json が形「承認の記録」に合わない({最初})', '次', '外れた欄の値を、形のファイルが決める値に直す', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '記録の置き場に書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array(json_object('記録した件数', (SELECT count(*) FROM 追加分), '答えのなかった案', json((SELECT json_group_array(番号 ORDER BY i) FROM 案の行 WHERE 番号 NOT IN (SELECT 番号 FROM 答え)))) || '');
