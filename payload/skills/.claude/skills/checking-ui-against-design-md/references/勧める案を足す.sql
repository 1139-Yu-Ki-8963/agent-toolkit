-- 先に: 一覧の確かめ.sql
-- step 8-3: 決めてもらう指摘(直し方の案が 2 つ以上あり、選べる表示の指摘)ごとに、勧める案の番号と理由を、一覧の JSON の結果の properties に書き足す
-- 呼び方は SKILL.md の step 8-3(assets/手順の進め方/流れ.md)。足すのは 2 つの欄だけなので、一覧の形、規則の番号、引用は、書く前の中身で確かめる(外れたときは何も書かない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 一 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時;
CREATE TABLE 読 AS SELECT n.順, n.名, n.書く元, n.形, (SELECT 値 FROM 値 WHERE 名前 = n.名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = n.名 || 'の誤り') AS 誤り,
  (SELECT group_concat(e.value, ' / ') FROM ファイル f, json_each(f.中身) e WHERE f.名前 = n.名 || 'の外れ') AS 点
  FROM (SELECT 1 AS 順, '入力' AS 名, 'step 2-4 の resolve-inputs.mjs' AS 書く元, '確定した入力' AS 形 UNION ALL SELECT 2, '規則', 'step 4-2 の read-design-md.mjs', 'DESIGN.mdの規則の一覧' UNION ALL SELECT 3, '案', 'step 8-2', '勧める案' UNION ALL SELECT 4, '一覧', 'step 8-1', '指摘の一覧') n;
CREATE TABLE 入 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '入力';
CREATE TABLE 一覧 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '一覧';
CREATE TABLE 路 AS SELECT v ->> '$."プロジェクトのフォルダ"' AS 根, v ->> '$."DESIGN.md のパス"' AS 設計,
  基準内((v ->> CASE WHEN v ->> '$."調べ直しか"' = '調べ直し' THEN '$."書く先のフォルダ"' ELSE '$."結果のフォルダ"' END) || '/' || CASE WHEN v ->> '$."調べ直しか"' = '調べ直し' THEN '調べ直しの結果.json' ELSE '指摘の一覧.json' END) AS 先,
  (SELECT 値 FROM 値 WHERE 名前 = '一覧のパス') AS 渡 FROM 入;

CREATE TABLE 指 AS SELECT j.key AS i, j.value AS r, j.value -> '$.properties' AS p FROM 一覧, json_each(一覧.v, '$.runs[0].results') j;
-- 決めてもらう指摘で、選べる表示(残っている、新しく出た)のもの
CREATE TABLE 決 AS SELECT i, p -> '$.number' AS 番号 FROM 指 WHERE json_type(p, '$.decision_needed') = 'true' AND ifnull(p ->> '$."直さない記録との照合"', '') NOT IN ('別の決まりの指摘', '直さないと決めた')
  AND (ifnull(p ->> '$."前の回との比較"', '') IN ('新しく出た', '変わらない', '変わった')
    OR (ifnull(json_type(p, '$."範囲の外"'), '') <> 'true' AND ifnull(json_type(p, '$."規則が消えた"'), '') <> 'true' AND ifnull(json_type(p, '$."直した記録にある"'), '') <> 'true'));
CREATE TABLE 案 AS SELECT 決.i, 決.番号, (SELECT a.value FROM ファイル f, json_each(f.中身) a WHERE f.名前 = '案' AND a.value -> '$.number' = 決.番号 ORDER BY a.key LIMIT 1) AS v FROM 決;

-- 勧める案の理由。勧める案とほかの案の値が違う最初の観点(a)(b)(c)を書き、比のある案の比を添える
CREATE TABLE 肢 AS SELECT 案.i, o.key AS k, o.value ->> '$.option' AS n, ifnull(json_type(o.value, '$.uses_known_values') = 'true', 0) AS a, ifnull(json_type(o.value, '$.changes_design_md') <> 'true', 1) AS b,
  o.value -> '$.ratio' AS 比, ifnull(json_type(o.value, '$.ratio_ok'), 'なし') AS 可, (o.value ->> '$.option' = 案.v ->> '$.recommended') AS 勧 FROM 案, json_each(案.v, '$.options') o;
CREATE TABLE 勧 AS SELECT * FROM 肢 WHERE 勧 AND (i, k) IN (SELECT i, min(k) FROM 肢 WHERE 勧 GROUP BY i);
CREATE TABLE 理 AS SELECT 案.i, ifnull(CASE WHEN r.i IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM 肢 x WHERE x.i = 案.i AND x.a <> r.a) THEN '(a) 定義のある値だけを使う案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.a), '') || '、使わない案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND NOT x.a), '')
    WHEN EXISTS (SELECT 1 FROM 肢 x WHERE x.i = 案.i AND x.b <> r.b) THEN '(b) DESIGN.md を書き換えない案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.b), '') || '、書き換える案は 案 ' || ifnull((SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND NOT x.b), '')
    WHEN EXISTS (SELECT 1 FROM 肢 x WHERE x.i = 案.i AND x.可 <> r.可) THEN '(c) 色の比が ' || concat_ws('、',
      '4.5:1 以上の案は 案 ' || (SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.可 = 'true'),
      '4.5:1 より低い案は 案 ' || (SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.可 = 'false'),
      '比を出せない案は 案 ' || (SELECT group_concat(n, '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.可 IN ('null', 'なし'))) END,
    '(a)、(b)、(c) で案の差がないので、案の番号の小さい案が先になった')
  || ifnull('。(c) の比: ' || (SELECT group_concat('案 ' || n || ' は ' || 比 || ':1', '、' ORDER BY k) FROM 肢 x WHERE x.i = 案.i AND x.比 IS NOT NULL AND x.比 <> 'null'), '') AS 理由
  FROM 案 LEFT JOIN 勧 r ON r.i = 案.i;
CREATE TABLE 足す AS SELECT row_number() OVER (ORDER BY 案.i) AS n, 案.i, 案.v -> '$.recommended' AS 勧める, 理.理由 FROM 案 JOIN 理 ON 理.i = 案.i;
CREATE TABLE 新 AS WITH RECURSIVE r(n, v) AS (
    SELECT 0, v FROM 一覧
    UNION ALL SELECT s.n, json_set(r.v, '$.runs[0].results[' || s.i || '].properties."勧める案"', json(s.勧める), '$.runs[0].results[' || s.i || '].properties."勧める理由"', s.理由) FROM r JOIN 足す s ON s.n = r.n + 1)
  SELECT v FROM r ORDER BY n DESC LIMIT 1;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '一時フォルダのパスか一覧の JSON のパスが渡されていない。' AS 理由, 'SKILL.md の step 8-3 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 一
    WHERE ifnull(一時, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT count(*) FROM 読 WHERE 路 IS NULL) > 0
  UNION ALL SELECT 順, 路, 路 || ' を読めない(' || 誤り || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 2 FROM 読 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 順, 路, 路 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || replace(点, '中身 の ', '') || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 1 FROM 読 WHERE 点 IS NOT NULL
  UNION ALL SELECT 5, 渡, 渡 || ' は、この回の一覧の JSON(' || 先 || ')でない。', 'step 8-1 が書いた一覧の JSON のパスを 一覧= に渡して、もう一度実行する。', 2 FROM 路 WHERE 基準内(渡) IS NOT 先
  UNION ALL SELECT 6, '勧める案', '勧める案.json に指摘 ' || 番号 || ' の recommended がない。', 'step 8-2 を実行し直してから、もう一度実行する。', 2 FROM 案 WHERE v IS NULL
  UNION ALL SELECT 7, 設計, 'DESIGN.md ' || 設計 || ' を読めない。', 'パスを確かめてから、もう一度実行する。', 1 FROM 路 WHERE 全文(設計) IS NULL
  UNION ALL SELECT 8, 先, '勧める案を足した ' || 先 || ' が一覧の JSON の確かめに合わない(' || (SELECT group_concat(行, ' / ') FROM (SELECT 行 FROM 外 ORDER BY 群, k LIMIT 3)) || ')。',
    'このスクリプトか形のファイル(../共通/references/指摘の一覧.schema.json)の誤りなので、その理由の行を添えて知らせる。', 1 FROM 路 WHERE EXISTS (SELECT 1 FROM 外)
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT 先 FROM 路), 'json', json((SELECT v FROM 新))))
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '結果のフォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('指摘の数', (SELECT count(*) FROM 指), '決めてもらうことの数', (SELECT count(*) FROM 足す)) || '');
