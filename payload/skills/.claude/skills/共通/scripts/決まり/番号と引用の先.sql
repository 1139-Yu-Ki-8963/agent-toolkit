-- 先に: ../shared/つながり.sql
-- つながりの一覧の行のうち、shared/つながり.sql が指せない行(入れ子の配列、分類ごとの値、画面の測定の見た目、入れ子の根拠)の番号と引用が、指す先にあるかを確かめる。ほかの行の外れは、shared/つながり.sql のまま先に出す
-- 使い方: judgeSync の base に 画面の見た目の現状調査結果.json があるフォルダを渡し、入力に 一覧({つながり})、中身、プロジェクト(根拠のファイルの基準の道。NULL でもよい)を渡す
CREATE TABLE 別 AS SELECT * FROM つ WHERE 種類 = '引用' OR 配列 LIKE '%*%' OR 先の欄 LIKE '/値/*/%' OR 先の欄 LIKE '/画面の測定/%';
DELETE FROM 外れ WHERE li IN (SELECT li FROM 別);
INSERT INTO 先の値 SELECT li, e.value ->> '内容の番号' FROM 別 JOIN 先の中身 p USING (li), json_each(p.中身, '$.値') c, json_each(c.value) e WHERE 先の欄 LIKE '/値/*/%';
CREATE TABLE 別の件 AS SELECT li, i, 配列 || '/' || i AS 所, o FROM 件 WHERE li IN (SELECT li FROM 別)
  UNION ALL SELECT li, a.key * 1000000 + b.key, 外 || '/' || a.key || 内 || '/' || b.key, b.value FROM (SELECT li, 分ける(配列, '/\*') ->> 0 AS 外, 分ける(配列, '/\*') ->> 1 AS 内 FROM 別 WHERE 配列 LIKE '%*%'), ファイル d, json_each(ifnull(指す(d.中身, 外), '[]')) a, json_each(ifnull(指す(a.value, 内), '[]')) b WHERE d.名前 = '中身';
-- 決定の選択の見た目の番号の null は「使わない」の選びなので、飛ばす。見た目の番号は、同じ使いみちの見た目の種類だけを見る
INSERT INTO 外れ SELECT li, i, 所 || '/' || 欄, '値 ' || 表示(指す(o, '/' || 欄)) || ' が ' || 先 || ' の' || CASE WHEN 見 THEN ' 使いみち ' || 表示(指す(o, '/使いみち')) || ' の見た目の種類に' WHEN 先の欄 LIKE '/値/%' THEN 'どの分類の値にも' ELSE ' ' || 先の欄 || ' に' END || 'ない', '値を ' || 先 || ' の「内容の番号」に直す'
  FROM (SELECT *, 先の欄 LIKE '/画面の測定/%' AS 見 FROM 別 JOIN 別の件 USING (li)) x WHERE 種類 = '番号' AND NOT (見 AND ifnull(指す(o, '/' || 欄), '') = 'null') AND NOT iif(見,
    EXISTS (SELECT 1 FROM json_each((SELECT u.value -> '見た目の種類' FROM 先の中身 p, json_each(p.中身, '$.画面の測定.画面に出た部品') u WHERE p.li = x.li AND u.value ->> '使いみち' = o ->> '使いみち' ORDER BY u.key DESC LIMIT 1)) k WHERE k.value ->> '内容の番号' = 指す(o, '/' || 欄) ->> '$'),
    EXISTS (SELECT 1 FROM 先の値 v WHERE v.li = x.li AND v.値 = 指す(o, '/' || 欄) ->> '$'));
-- 出現がない決定の根拠は null なので、飛ばす
INSERT INTO 外れ SELECT li, i, 所 || '/' || CASE 種 WHEN 1 THEN f欄 WHEN 2 THEN n欄 ELSE q欄 END, CASE 種 WHEN 1 THEN 'ファイル ' || f || ' がない' WHEN 2 THEN f || ' は ' || 字(行の数(道)) || ' 行で、' || n || ' 行がない' ELSE f || ' の ' || n || ' 行に引用がない' END, '根拠を、今の画面のファイルの行と引用に直す'
  FROM (SELECT *, CASE WHEN 全文(道) IS NULL THEN 1 WHEN n > 行の数(道) THEN 2 WHEN instr(そろえ(行の文(道, n)), そろえ(q)) = 0 THEN 3 END AS 種 FROM (SELECT x.*, iif(値.値 IS NULL, NULL, つなぐ(値.値, f)) AS 道 FROM (SELECT 別.*, i, 所, 指す(o, '/' || f欄) ->> '$' AS f, 指す(o, '/' || n欄) ->> '$' AS n, 指す(o, '/' || q欄) ->> '$' AS q FROM 別 JOIN 別の件 USING (li) WHERE 種類 = '引用') x JOIN 値 ON 値.名前 = 'プロジェクト') WHERE q IS NOT NULL) WHERE 種 IS NOT NULL;
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM 外れ ORDER BY li IN (SELECT li FROM 別), li, i;
INSERT INTO 要る入力 VALUES ('プロジェクト');
