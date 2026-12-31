CREATE TABLE 行(行 TEXT);
CREATE TABLE 置き AS SELECT n, fi AS 所 FROM 直 UNION ALL SELECT u.value ->> 'number', '未決' FROM 案, json_each(j, '$.unresolved') u;
CREATE VIEW 並べた(名, 案の, 選の) AS SELECT 'skip', (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(案.j, '$.skip'))), (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT s.value ->> 'number' AS value FROM json_each(選.j, '$.skip') s)) FROM 案, 選
  UNION ALL SELECT 'no_recommended', (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(案.j, '$.no_recommended'))), (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(選.j, '$.no_recommended'))) FROM 案, 選;
INSERT INTO 行
  SELECT 'files[' || fi || '].fixes[' || i || '].number: 番号 ' || n || ' が、直しの組の json ' || 先 || ' のどの組の numbers にもない(直し方: 直しの組の numbers に番号を入れるか、fixes の番号を直しの組の番号にそろえる)' FROM 直 JOIN 頁 USING (fi) WHERE (fi, n) NOT IN (SELECT fi, n FROM 組の番号)
  UNION ALL SELECT 'skip_rows[' || r.key || '].number: number が skip の番号でない(直し方: 直さない指摘の番号を書く)' FROM 案, json_each(j, '$.skip_rows') r WHERE r.value ->> 'number' NOT IN (SELECT value FROM json_each(j, '$.skip'))
  -- 変更の組が 2 つ以上のファイルにまたがる指摘は、ファイルごとに 1 回ずつ files の fixes に入る
  UNION ALL SELECT '番号 ' || n || ': 選んだ指摘の直す番号が、files の fixes(' || count(所) FILTER (WHERE 所 <> '未決') || ' 回)と unresolved(' || count(所) FILTER (WHERE 所 = '未決') || ' 回)に入った回数が決まりと違う(直し方: 直す番号を、files の fixes にファイルごとに 1 回ずつ入れるか、unresolved に 1 回だけ入れる(両方には入れない))'
    FROM 直す LEFT JOIN 置き USING (n) GROUP BY n HAVING count(所) = 0 OR count(DISTINCT 所) < count(所) OR (count(所) > 1 AND total(所 = '未決') > 0)
  UNION ALL SELECT DISTINCT '番号 ' || n || ': 選んだ指摘の直す番号にない番号が、files の fixes か unresolved にある(直し方: 選んだ指摘の直す番号だけを入れる)' FROM 置き WHERE n NOT IN (SELECT n FROM 直す)
  UNION ALL SELECT 名 || ': ' || 名 || '(' || ifnull(案の, 'なし') || ')が、選んだ指摘の' || iif(名 = 'skip', '直さない番号', ' no_recommended') || '(' || ifnull(選の, 'なし') || ')と違う(直し方: ' || 名 || ' を、選んだ指摘の' || iif(名 = 'skip', '直さない番号', ' no_recommended ') || 'にする)' FROM 並べた WHERE 案の IS NOT 選の
  UNION ALL SELECT 'skip_rows: 直さない番号 ' || (s.value ->> 'number') || ' の行がない(直し方: 直さない指摘ごとに、番号、規則、理由の行を入れる)' FROM 選, 案, json_each(選.j, '$.skip') s WHERE s.value ->> 'number' NOT IN (SELECT r.value ->> 'number' FROM json_each(案.j, '$.skip_rows') r)
  UNION ALL SELECT iif(n IN (SELECT n FROM 未決), 'files[' || fi || '].edits: 番号 ' || n || ' は unresolved に入っているのに、直しの組の json ' || 先 || ' に書いてある(直し方: 変更の組を書けない指摘は、どのファイルの直しの組にも入れない(unresolved の指摘は、直しの組から除く))',
      'files[' || fi || '].fixes: 直しの組の json ' || 先 || ' の番号 ' || n || ' が、そのファイルの fixes にない(直し方: そのファイルで直した番号ごとに、fixes に {number, line, change} を 1 件入れる)') FROM 組の番号 JOIN 頁 USING (fi) WHERE n IN (SELECT n FROM 未決) OR (fi, n) NOT IN (SELECT fi, n FROM 直)
  UNION ALL SELECT '番号 ' || n || ': 変更の組の ' || file || ' の変更(直す前「' || substr(before, 1, 40) || '」)が、files の直しの組に書かれていない(直し方: ' || file || ' の直しの組に、numbers に ' || n || ' を持ち、quote と before が変更の before、occurrence が変更の occurrence、after が変更の after の置き換えの組を追加する。書けない変更があるときは、この指摘を unresolved に入れ、どのファイルの直しの組にも入れない。同じ箇所をほかの指摘も直すときは、numbers に番号をまとめた組の before に変更の before を含め、after に変更が追加する指定をすべて持たせ、変更が消す指定を残さない。)'
    FROM 足りない JOIN 変更 USING (n, c) WHERE (n, c) NOT IN (SELECT n, c FROM 後始末でよい)
  -- 査読のあとに中身を変えた番号は、変えた直しに合わせた見た目の文を持つ
  UNION ALL SELECT 'looks.' || l.key || ': 直したあとの見た目が、選んだ指摘の looks と違うか、直しの案にない(直し方: 直しの案の looks に、番号 ' || l.key || ' の見た目として「' || l.value || '」を書く)' FROM 案, 選, json_each(選.j, '$.looks') l
    WHERE CAST(l.key AS INTEGER) IN (SELECT n FROM 直す) AND CAST(l.key AS INTEGER) NOT IN (SELECT n FROM 未決) AND iif(CAST(l.key AS INTEGER) IN (SELECT n FROM 書直), 空か(案.j ->> ('$.looks."' || l.key || '"')), 案.j ->> ('$.looks."' || l.key || '"') IS NOT l.value);
CREATE VIEW 問題 AS SELECT '直しの案' AS 場所, 行 AS 理由, '行の直し方のとおりに直す' AS 直し方, 1 AS 終了 FROM 行;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止め', json_object('終了', 1, '理由', '直しの案.json が確かめに合わない(' || count(*) || ' 件)。', '次', '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。') FROM 行 HAVING count(*) > 0;
