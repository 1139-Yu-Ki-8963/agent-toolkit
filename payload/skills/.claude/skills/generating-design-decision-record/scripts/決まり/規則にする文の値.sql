-- 目的: step 5-6 で、compose-rules.mjs が rules-<番号>.json を組み立てる前と後に、実行者が書いた values-<番号>.json の規則の値を、文の振り分けと、規則にした文に突き合わせる
-- 入力: 値([{文書, 規則}]。values-<番号>.json の規則を、文書の番号の順に)と、値 もう一度(選び直しを頼む文)。組み立てる前は 振り分け([{文書, 文}])を、組み立てたあとは 材料([{文書, 番号, 例, text, file, line}]。規則にした文の 1 件ごとの、値を引く文書と番号、例文の作り方、文と場所)を渡す
-- 問題: 組み立てる前は、番号が振り分けにない値(終了 1)か、それがないときの、確かめる場所が「決まらない」の文(終了 5)を 1 行にまとめる。組み立てたあとは、外れの 1 件ごとに 1 行(終了 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 規則 AS SELECT d.key AS 順, d.value ->> '文書' AS 文書, r.key AS i, r.value ->> '番号' AS 番号, r.value AS r FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.規則') r WHERE f.名前 = '値';
CREATE TABLE 文 AS SELECT d.value ->> '文書' AS 文書, x.key AS i, x.value ->> '番号' AS 番号, '文「' || (x.value ->> 'text') || '」' AS 名, '(' || (x.value ->> 'file') || ':' || (x.value ->> 'line') || ')' AS 所 FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.文') x WHERE f.名前 = '振り分け';
CREATE TABLE 材料 AS SELECT x.key AS i, x.value ->> '文書' AS 文書, x.value ->> '番号' AS 番号, x.value ->> '例' AS 例, '文「' || (x.value ->> 'text') || '」(' || (x.value ->> 'file') || ':' || (x.value ->> 'line') || ')' AS 名 FROM ファイル f, json_each(f.中身) x WHERE f.名前 = '材料';
CREATE VIEW ない番号(順, i, l) AS SELECT 順, i, 'values-' || 文書 || '.json の /規則/' || i || '/番号: 値 ' || 番号 || ' の指す番号 ' || 番号 || ' が 振り分け-' || 文書 || '.json にない。直し方: 値を 振り分け-' || 文書 || '.json の文の「番号」に直す'
  FROM 規則 WHERE NOT EXISTS (SELECT 1 FROM 文 WHERE 文.文書 = 規則.文書 AND 文.番号 = 規則.番号);
-- 確かめる場所が「決まらない」の文は、実行者が直せないので、文を出して、選び直しを頼む
CREATE VIEW 決まらない(順, i, 名, 所) AS SELECT 順, 規則.i, 名, 所 FROM 規則 JOIN 文 ON 文.文書 = 規則.文書 AND 文.番号 = 規則.番号 AND 文.i = (SELECT min(x.i) FROM 文 x WHERE x.文書 = 規則.文書 AND x.番号 = 規則.番号) WHERE r ->> '確かめる場所' = '決まらない';
-- 規則にした文の値がない外れと、実行者が書くはずの例文がない外れは、文の順に出す。値だけが書かれた番号は、人が規則にしていない文なので、書き間違いとして、そのあとに出す
CREATE VIEW 組み立ての外れ(段, 順, i, 理由) AS
  SELECT 0, 0, i, CASE WHEN v IS NULL THEN 'values-' || 文書 || '.json に、番号 ' || 番号 || ' の規則の値がない' ELSE 名 || 'の合格の例と違反の例が、values-' || 文書 || '.json にない(元の文から作れず、前の記録にもない)' END
    FROM (SELECT *, (SELECT r FROM 規則 WHERE 規則.文書 = 材料.文書 AND 規則.番号 = 材料.番号 ORDER BY 規則.i LIMIT 1) AS v FROM 材料) WHERE v IS NULL OR (例 = 'write' AND (ifnull(v ->> '合格の例', '') = '' OR ifnull(v ->> '違反の例', '') = ''))
  UNION ALL SELECT 1, 順, i, 'values-' || 文書 || '.json の番号 ' || 番号 || ' は、規則にする文の番号にない' FROM 規則 WHERE NOT EXISTS (SELECT 1 FROM 材料 WHERE 材料.文書 = 規則.文書 AND 材料.番号 = 規則.番号);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '番号', '規則にする文の値の番号が、文の振り分けにない(' || (SELECT group_concat(l, '。' ORDER BY 順, i) FROM (SELECT * FROM ない番号 ORDER BY 順, i LIMIT 10)) || ')。', 'values-<番号>.json を、標準エラーの直し方のとおりに直して、もう一度実行する。', 1
    WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '振り分け') AND EXISTS (SELECT 1 FROM ない番号)
  UNION ALL SELECT '確かめる場所', '確かめる場所が「決まらない」の文が ' || (SELECT count(*) FROM 決まらない) || ' 件ある(' || (SELECT group_concat(名 || 所, '。' ORDER BY 順, i) FROM 決まらない) || ')。',
      replace((SELECT 値 FROM 値 WHERE 名前 = 'もう一度'), '選び直す。', '選び直す(直す所: ' || (SELECT group_concat(名 || 'は、合否が 1 つに決まる文に直すか、入れなかった決まりにする', '、' ORDER BY i) FROM (SELECT 名, min(順) AS 順, min(順 * 1000000 + i) AS i FROM 決まらない GROUP BY 名 ORDER BY 3 LIMIT 10)) || ')。'), 5
    WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '振り分け') AND NOT EXISTS (SELECT 1 FROM ない番号) AND EXISTS (SELECT 1 FROM 決まらない)
  UNION ALL SELECT '組み立て', 理由, 'values-<番号>.json を、理由のとおりに直す', 1 FROM (SELECT * FROM 組み立ての外れ WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '材料') ORDER BY 段, 順, i);
