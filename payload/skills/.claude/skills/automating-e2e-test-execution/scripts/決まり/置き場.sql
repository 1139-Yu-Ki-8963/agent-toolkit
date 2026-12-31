-- パスごとに、このスキルが作るか書き換える置き場に当たるか(書)と、そのうち持ち主がプロジェクトの置き場か(書部)を決める。当たる置き場は、<…> と ** の数が少なく、次に固定の字が長いもの。字でないパス(null)と、絶対パスと、..、.、空の区切りを持つパスは、どの置き場にも当てない
-- 入力は 元({道: [パス], 置き場: 定義の places, 値: {<名前> に当てる字}})。出す物は 当たり([{書, 書部}]、道の順)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '元';
CREATE TABLE 置型 AS SELECT x.key AS n, x.value AS o,
  '^' || (SELECT group_concat(CASE
      WHEN s.value = '**' THEN '.+'
      WHEN regexp('^<[^>]+>$', s.value) THEN coalesce((SELECT 逃がす(v.value) FROM 元, json_each(元.j, '$."値"') v WHERE v.key = substr(s.value, 2, length(s.value) - 2)), '[^/]+')
      ELSE 逃がす(s.value) END, '' ORDER BY s.key) FROM json_each(分ける(x.value ->> '$.path', '(<[^>]+>|\*\*)')) s) || '$' AS re,
  json_array_length(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) AS 広,
  length(x.value ->> '$.path') - (SELECT coalesce(sum(length(m.value)), 0) FROM json_each(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) m) AS 固
  FROM 元, json_each(元.j, '$."置き場"') x;
CREATE TABLE 当たり AS SELECT d.key AS k, (SELECT o FROM 置型 WHERE d.type = 'text' AND NOT regexp('(^|/)(\.\.|\.|)(/|$)', d.value) AND regexp(re, d.value) ORDER BY 広, 固 DESC, n LIMIT 1) AS o
  FROM 元, json_each(元.j, '$."道"') d;
CREATE TABLE 判 AS SELECT k, EXISTS (SELECT 1 FROM json_each(o, '$.create') WHERE value = 'automating-e2e-test-execution' UNION ALL SELECT 1 FROM json_each(o, '$.rewrite') WHERE value = 'automating-e2e-test-execution') AS 書, o ->> '$.owner' AS 主 FROM 当たり;
CREATE VIEW 出す物(名前, 中身) AS SELECT '当たり', (SELECT json_group_array(json_object('書', json(iif(書, 'true', 'false')), '書部', json(iif(書 AND 主 IS 'プロジェクト', 'true', 'false'))) ORDER BY k) FROM 判);
