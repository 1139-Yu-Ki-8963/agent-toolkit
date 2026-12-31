-- step 7-1: 直す場所の記入の確かめ。入力: 記入=直す場所の記入.json、範囲=調べる範囲.json、候補=決まった候補の一覧.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('記入'), ('範囲'), ('候補');
CREATE TABLE 作業 AS SELECT 解く(中身 ->> '作業フォルダ') AS 元 FROM ファイル WHERE 名前 = '範囲';
CREATE TABLE 番 AS SELECT 1 AS a, n.key AS k, n.value AS n FROM ファイル f, json_each(f.中身, '$.指摘') n WHERE f.名前 = '候補'
  UNION ALL SELECT 2, n.key, n.value FROM ファイル f, json_each(f.中身, '$.人が決める件') n WHERE f.名前 = '候補';
CREATE TABLE 件 AS SELECT x.key AS k, x.value ->> '番号' AS n, x.value ->> '答え' AS 答え, json_type(x.value, '$.場所') = 'object' AS 場所あり, json_type(x.value, '$.決まらない理由') = 'null' AS 理由なし,
  x.value ->> '決まらない理由' AS 決まらない理由, x.value ->> '$.場所.ファイル' AS 相対, x.value ->> '$.場所.行' AS 行, x.value ->> '$.場所.引用' AS 引用
  FROM ファイル f, json_each(f.中身, '$.件') x WHERE f.名前 = '記入';
CREATE TABLE 引 AS SELECT k, 相対, 行, 引用, つなぐ((SELECT 元 FROM 作業), 相対) AS 先 FROM 件 WHERE 場所あり;
CREATE VIEW 外れ AS SELECT * FROM (
  SELECT 1 AS a, 番.a AS b, 番.k AS c, '/件' AS 場所, '番号 ' || n || ' が 1 件でない' AS 理由, '決まった候補ごとに 1 件書く' AS 直し方 FROM 番 WHERE (SELECT count(*) FROM 件 WHERE 件.n = 番.n) <> 1
  UNION ALL SELECT 2, k, 1, '/件/' || k || '/番号', n || ' は、決まった候補にない', 'その件を消す' FROM 件 WHERE n NOT IN (SELECT n FROM 番)
  UNION ALL SELECT 2, k, 2, '/件/' || k, '答えと、場所と、決まらない理由が合わない', '答えが「はい」のときは場所を書いて決まらない理由を null に、ほかのときは場所を null にして決まらない理由を書く' FROM 件 WHERE (答え = 'はい') <> 場所あり OR (答え = 'はい') <> 理由なし
  UNION ALL SELECT 2, k, 3, '/件/' || k || '/場所', 'ファイル ' || 相対 || ' が、作業フォルダの外にある', '作業フォルダからの相対パスで書く' FROM 引, 作業 WHERE 先 <> 元 AND substr(先, 1, length(元) + 1) <> 元 || '/'
  UNION ALL SELECT 2, k, 3, '/件/' || k || '/場所', 'ファイル ' || 相対 || ' を読めない', '作業フォルダからの相対パスで書く' FROM 引, 作業 WHERE (先 = 元 OR substr(先, 1, length(元) + 1) = 元 || '/') AND 行の数(先) IS NULL
  UNION ALL SELECT 2, k, 3, '/件/' || k || '/場所', 相対 || ':' || 行 || ' に引用「' || 引用 || '」がない',
    ifnull('行を ' || (SELECT min(l.key) + 1 FROM json_each(分ける(全文(先), '\r?\n')) l WHERE instr(l.value, 引用) > 0) || ' にする', 'その行の文字を、そのまま写す')
    FROM 引, 作業 WHERE (先 = 元 OR substr(先, 1, length(元) + 1) = 元 || '/') AND 行の数(先) IS NOT NULL AND instr(ifnull(行の文(先, 行), ''), 引用) = 0
);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT a, b, c, 場所, 理由, 直し方, 1 AS 終了 FROM 外れ
  UNION ALL SELECT 3, k, 0, '番号 ' || n, '直す場所の判定が決まらない(' || 決まらない理由 || ')', '理由の行が挙げたファイルを読めるようにしてから、もう一度依頼する', 2 FROM 件 WHERE 答え = '決まらない' AND NOT EXISTS (SELECT 1 FROM 外れ)
) ORDER BY a, b, c;
