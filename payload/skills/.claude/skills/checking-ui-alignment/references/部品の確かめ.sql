-- 実行者が書いた画面の部品の記入が、調べる画面を 1 件ずつ持ち、「決まらない」の要素を持たず、引用が今のファイルの行にあるかを確かめ、開閉の属性がない部品を押す操作を挙げる
-- 入力: 記入=<画面の部品の記入.json>(形を確かめる。終了 1)、範囲=<調べる範囲.json>(形を確かめる。終了 2)
-- 終了: 0 は合う。1 は外れ。6 は合い、開閉の属性がない操作がある(問題の欄「理由」が 1 件 1 行の一覧)。2 は読めないファイルか「決まらない」の要素
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('記入'), ('範囲');
CREATE VIEW 範囲の画面 AS SELECT CAST(s.key AS INTEGER) AS 順, json_extract(s.value, '$.id') AS id FROM ファイル f, json_each(f.中身, '$.画面の一覧') s WHERE f.名前='範囲';
CREATE VIEW 作業 AS SELECT 解く(json_extract(中身, '$.作業フォルダ')) AS 作業 FROM ファイル WHERE 名前='範囲';
CREATE VIEW 画面 AS SELECT CAST(s.key AS INTEGER) AS n, json_extract(s.value, '$.id') AS id, s.value AS 画面 FROM ファイル f, json_each(f.中身, '$.画面') s WHERE f.名前='記入';
CREATE VIEW 欄(順, 名) AS VALUES (0, '開く部品'), (1, '見出し'), (2, '入れ子'), (3, '上部の帯'), (4, 'DESIGNの線');
CREATE VIEW 引用 AS SELECT g.n, g.id, k.順 AS 欄順, k.名 AS 欄, CAST(x.key AS INTEGER) AS k, x.value AS x,
  json_extract(x.value, '$.ファイル') AS ファイル, json_extract(x.value, '$.行') AS 行, json_extract(x.value, '$.引用') AS 引用文,
  つなぐ(作業, json_extract(x.value, '$.ファイル')) AS 道, 作業
  FROM 画面 g, 欄 k, 作業, json_each(g.画面, '$.' || k.名) x;
CREATE VIEW 引用の外れ AS SELECT n, 欄順, k, 欄,
  CASE
    WHEN NOT (道=作業 OR (substr(道, 1, length(作業))=作業 AND substr(道, length(作業)+1, 1) IN ('/', char(92)) AND substr(道, length(作業)+2, 2)<>'..'))
      THEN 'ファイル ' || ファイル || ' が、作業フォルダの外にある。直し方: 作業フォルダからの相対パスで書く'
    WHEN 全文(道) IS NULL THEN 'ファイル ' || ファイル || ' を読めない。直し方: 作業フォルダからの相対パスで書く'
    WHEN instr(COALESCE(行の文(道, 行), ''), 引用文)=0
      THEN ファイル || ':' || 行 || ' に引用「' || 引用文 || '」がない。直し方: ' ||
        COALESCE('行を ' || (SELECT MIN(CAST(l.key AS INTEGER))+1 FROM json_each(分ける(全文(道), '\r?\n')) l WHERE instr(l.value, 引用文)>0) || ' にする', 'その行の文字を、そのまま写す')
  END AS 文 FROM 引用;
CREATE VIEW 外れ AS
  SELECT '/画面' AS 場所, id || ' が 1 件でない。直し方: 調べる範囲の画面ごとに 1 件書く' AS 理由, 0 AS 順, 順 AS n, 0 AS 欄順, 0 AS k
    FROM 範囲の画面 r WHERE (SELECT COUNT(*) FROM 画面 g WHERE g.id=r.id)<>1
  UNION ALL SELECT '/画面/' || n || '/id', id || ' は、調べる範囲にない。直し方: ' || (SELECT group_concat(id, '、' ORDER BY 順) FROM 範囲の画面) || ' のどれかにする', 1, n, -1, 0
    FROM 画面 WHERE id NOT IN (SELECT id FROM 範囲の画面)
  UNION ALL SELECT '/画面/' || n || '/' || 欄 || '/' || k, 文, 1, n, 欄順, k FROM 引用の外れ WHERE 文 IS NOT NULL
  UNION ALL SELECT '/画面/' || n || '/開く部品/' || k || '/キー', '操作が「キー」のときだけキーの名前を書く。直し方: ほかの操作では null にする', 1, n, 欄順, k
    FROM 引用 q WHERE 欄='開く部品' AND (json_extract(x, '$.操作')='キー') <> (COALESCE(json_type(x, '$.キー'), 'undefined')<>'null')
      AND EXISTS(SELECT 1 FROM 引用の外れ e WHERE e.n=q.n AND e.欄順=q.欄順 AND e.k=q.k AND e.文 IS NULL);
CREATE VIEW 決まらない AS SELECT g.n, CAST(d.key AS INTEGER) AS k, g.id || ' の「' || json_extract(d.value, '$.要素') || '」が' || json_extract(d.value, '$.問い') || 'か(' || json_extract(d.value, '$.理由') || ')' AS 文
  FROM 画面 g, json_each(g.画面, '$.決まらない') d;
-- 引用の行を含むタグの始まり(<)から終わり(>)まで(前後 15 行まで)を見る。1 つのタグが 2 行以上に分かれていても、属性を見つけるため
CREATE VIEW 押す部品 AS SELECT q.n, q.id, q.k, q.x, q.ファイル, q.行, q.引用文, q.道, q.行-1 AS at, 行の数(q.道) AS 行数
  FROM 引用 q JOIN 引用の外れ e ON e.n=q.n AND e.欄順=q.欄順 AND e.k=q.k AND e.文 IS NULL
  WHERE q.欄='開く部品' AND json_extract(q.x, '$.操作')<>'ポインタを重ねる';
CREATE VIEW タグの行 AS SELECT p.n, p.k, CAST(l.key AS INTEGER) AS i, l.value AS 行の字, p.at, p.行数
  FROM 押す部品 p, json_each(分ける(全文(p.道), '\r?\n')) l WHERE CAST(l.key AS INTEGER) BETWEEN p.at-15 AND p.at+15;
CREATE VIEW 範 AS SELECT n, k,
  COALESCE(MAX(CASE WHEN i<=at AND regexp('<[A-Za-z]', 行の字) THEN i END), MAX(at-15, 0)) AS から,
  COALESCE(MIN(CASE WHEN i>=at AND instr(行の字, '>')>0 THEN i END), MIN(行数-1, at+15)) AS まで FROM タグの行 GROUP BY n, k;
CREATE VIEW 属性なし AS SELECT p.n, p.k, p.id || ' ' || json_extract(p.x, '$.名前') || '(' || json_extract(p.x, '$.操作') || '。' || p.ファイル || ':' || p.行 || '「' || substr(刈る(p.引用文), 1, 80) || '」)' AS 文
  FROM 押す部品 p JOIN 範 r ON r.n=p.n AND r.k=p.k
  WHERE NOT regexp('aria-haspopup|aria-expanded|role\s*[=:]\s*\{?["''`]tab["''`]|<summary\b',
    (SELECT group_concat(t.行の字, char(10) ORDER BY t.i) FROM タグの行 t WHERE t.n=p.n AND t.k=p.k AND t.i BETWEEN r.から AND r.まで));
CREATE VIEW 問題 AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 組, 順, n, 欄順, k, 場所, substr(理由, 1, instr(理由, '。直し方: ')-1) AS 理由, substr(理由, instr(理由, '。直し方: ')+length('。直し方: ')) AS 直し方, 1 AS 終了 FROM 外れ
  UNION ALL SELECT 2, 0, 0, 0, 0, '決まらない', '画面の部品の判定が決まらない要素がある: ' || (SELECT group_concat(文, '、' ORDER BY n, k) FROM 決まらない),
    '開く部品か決まらないときは、開いてよい部品の名前を依頼の文に書く。ほかのときは、その要素の役割がコードから分かるように直す。そのあと、もう一度依頼する', 2
    WHERE NOT EXISTS(SELECT 1 FROM 外れ) AND EXISTS(SELECT 1 FROM 決まらない)
  UNION ALL SELECT 3, 0, n, 0, k, '属性がない操作', '- ' || 文, '押してよいかをユーザーに聞く', 6 FROM 属性なし
    WHERE NOT EXISTS(SELECT 1 FROM 外れ) AND NOT EXISTS(SELECT 1 FROM 決まらない)
) ORDER BY 組, 順, n, 欄順, k;
