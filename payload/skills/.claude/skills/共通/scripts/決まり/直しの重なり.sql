-- 目的: apply-fixes.js が決めた直しの組の位置から、同じ前の文、重なる前の文、同じオブジェクトの同じキーを見つけ、組ごとの status(書く、変更なし、ない)と、ファイルに書くかと終了コードを決める。位置を決める前に、当たった数から、位置を使う組も決める
-- 引数: 組:=<{"パス","書く指定","組":[{"始","終","後始","後終"}],"キー":[[{"名","位置"}]],"位置":[{"有","後あり"}]} の JSON>。位置を使う組を決めるときは {"当たり":[組ごとの、位置の候補の数]} だけを渡し、出す物「採る」に、候補がちょうど 1 つの組の番号を返す。「位置」は直しの組の配列の順で、有は位置が決まったか、後ありは位置が決まらない組の後の文が今の中身にあるか。「組」は位置の決まった組を、始まり、終わり、配列の順に並べたもの。「キー」は当てたあとの中身の { } ごとのキー(名は UTF-16 の hex)
-- 終了コード: 出す物「判定」の「終了」が、重なりか「ない」の組があれば 1、なければ 0
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '組';
CREATE TABLE 組(i INTEGER PRIMARY KEY, 始 INTEGER, 終 INTEGER, 後始 INTEGER, 後終 INTEGER);
INSERT INTO 組 SELECT e.key, e.value ->> '$."始"', e.value ->> '$."終"', e.value ->> '$."後始"', e.value ->> '$."後終"' FROM 元, json_each(元.j, '$."組"') e;
-- CSS の同じプロパティは、前のプロパティの代わりの値として書けるので、重なりとしない。JavaScript と TypeScript の名前のファイルだけで、同じキーを見る
CREATE TABLE キー(塊 INTEGER, 順 INTEGER, 名 TEXT, 位置 INTEGER);
INSERT INTO キー SELECT b.key, k.key, k.value ->> '$."名"', k.value ->> '$."位置"' FROM 元, json_each(元.j, '$."キー"') b, json_each(b.value) k
  WHERE (元.j ->> '$."パス"') REGEXP '\.(?:[cm]?[jt]sx?)$';
CREATE INDEX キーの名 ON キー(塊, 名);
-- 同じ箇所に 2 つの後の文を当てず、置き換える範囲の中に CSS を追加しないために、後の組の始まりが前の組の終わりより前なら重なりとする
CREATE TABLE 重なり(群 INTEGER, 一 INTEGER, 二 INTEGER, 中身 TEXT);
INSERT INTO 重なり SELECT 0, a.i, b.i, json_object('kind', CASE WHEN a.始 = b.始 AND a.終 = b.終 THEN '同じ前の文' ELSE '重なる前の文' END, '組', json_array(a.i, b.i))
  FROM 組 a JOIN 組 b ON b.i > a.i AND b.始 < a.終;
-- TypeScript の TS1117 になる直しを書く前に見つけるために、同じ名前のキーが 2 つ以上あり、どれかが後の文の中にあれば「同じキー」とする。直しに当たらない元からある同じキーは、直しの誤りとしない
INSERT INTO 重なり SELECT 1, g.塊, g.初, json_object('kind', '同じキー', '塊', g.塊, '順', g.初, '組',
    json((SELECT json_group_array(r.i ORDER BY k.順, r.i) FROM キー k JOIN 組 r ON r.後始 <= k.位置 AND k.位置 < r.後終 WHERE k.塊 = g.塊 AND k.名 = g.名)))
  FROM (SELECT 塊, 名, min(順) AS 初 FROM キー GROUP BY 塊, 名 HAVING count(*) > 1) g
  WHERE EXISTS (SELECT 1 FROM キー k JOIN 組 r ON r.後始 <= k.位置 AND k.位置 < r.後終 WHERE k.塊 = g.塊 AND k.名 = g.名);
-- 位置が決まれば「書く」、決まらず後の文が中身にあれば「変更なし」、どちらでもなければ「ない」
CREATE TABLE 状態 AS SELECT s.key AS i, CASE WHEN s.value ->> '$."有"' THEN '書く' WHEN s.value ->> '$."後あり"' THEN '変更なし' ELSE 'ない' END AS 状 FROM 元, json_each(元.j, '$."位置"') s;
-- 前の文も後の文もない組は、終了コードで返す。重なりを持つ中身と、変えない中身は書かない
CREATE TABLE 全体 AS SELECT EXISTS (SELECT 1 FROM 重なり) AS 重, EXISTS (SELECT 1 FROM 状態 WHERE 状 = 'ない') AS 無,
  (SELECT j ->> '$."書く指定"' FROM 元) AS 指定, EXISTS (SELECT 1 FROM 組) AS 有;
-- 2 回以上当たる箇所は直さないので、ちょうど 1 回当たる組だけ、位置を使う
CREATE VIEW 出す物(名前, 中身) AS SELECT '採る', (SELECT json_group_array(h.key) FROM 元, json_each(元.j, '$."当たり"') h WHERE h.value = 1)
  UNION ALL SELECT '判定', json_object(
  '状態', json((SELECT json_group_array(状 ORDER BY i) FROM 状態)),
  '重なり', json((SELECT json_group_array(json(中身) ORDER BY 群, 一, 二) FROM 重なり)),
  '書く', json(iif(指定 AND NOT 重 AND NOT 無 AND 有, 'true', 'false')),
  '終了', iif(重 OR 無, 1, 0)) FROM 全体;
