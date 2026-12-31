-- 判定者ごとの返り値の表から、件(URL の判定はテストのファイル、アプリの不具合の判定は行の ID)ごとに「はい」と「いいえ」を数えて多数の答えを決める(step 3-19、5-6)
-- 入力は 判定:=<url か bug> 返り値1:=<判定者 1 の返り値のファイル> 返り値2:=… (番号を判定者の番号とする)。--伏せる ../../共通/scripts/read-masked.mjs:maskText を付ける
-- 答えが「はい」と「いいえ」の字のとおりの答えだけを数える。「決まらない」は数えず、別に出す。ほかの答えは「数えない」とする
-- 多数: はいの数が人数の半分より多いと「はい」、少ないと「いいえ」。はいの数の 2 倍が人数か、数えた答えが 2 つより少ない件は同数とし、判定者が 2 人のときは「判定者を 1 人追加する」、3 人以上のときは「判定が割れたまま」とする
-- 終了コード: 0 はすべての件の多数が決まり「決まらない」がない、1 は同数の件がある、2 は呼び出しの誤りか、返り値が決めた形でないか、判定者の間で件が食い違う、5 は「決まらない」を返した判定者がいる(同数の件があっても 5)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE p AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '判定'), '') AS m;
CREATE TABLE c AS SELECT m, m = 'url' AS u, CASE m WHEN 'url' THEN 'ファイル' ELSE 'ID' END AS k, CASE m WHEN 'url' THEN 'ファイル' ELSE ' ID ' END AS 語,
  CASE m WHEN 'url' THEN '「URL の判定者が返す書式」' ELSE '「サブエージェントが返す書式」' END AS 書式,
  CASE m WHEN 'url' THEN 'URL の判定者の返り値が決めた形と違うか、判定者の間でテストのファイルが食い違う' WHEN 'bug' THEN '判定者の返り値が決めた形と違うか、判定者の間で行の ID が食い違う'
    ELSE '判定者の返り値を数えるスクリプトの呼び出しが誤っている' END AS 形 FROM p;
-- 引数「返り値<番号>」の番号の順(数の順)を、判定者の番号の順にする
CREATE TABLE 入 AS SELECT row_number() OVER (ORDER BY CAST(substr(名前, 4) AS INTEGER), 値.rowid) AS n, 値 AS パス, 全文(値) AS 文, CASE m WHEN 'url' THEN 'ファイル' ELSE 'ID' END AS 件 FROM 値, p WHERE m IN ('url', 'bug') AND regexp('^返り値\d+$', 名前);
CREATE TABLE 文行 AS SELECT 入.n, x.key AS i, 刈る(x.value) AS t, x.value AS v FROM 入, json_each(分ける(入.文, '\r?\n')) x WHERE 入.文 IS NOT NULL;
CREATE INDEX 文行索引 ON 文行(n, i);
-- 行を、エスケープしていない | で区切る
CREATE TABLE 区 AS SELECT n, i, 分ける(t, '(?<!\\)\|') AS c FROM 文行 WHERE substr(t, 1, 1) = '|';
-- 列が <件の列>、答え、根拠の 3 列の最初の表。表の始まりは、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分ける。表の前後の文は読まない
CREATE TABLE 始 AS SELECT h.n, min(h.i) AS i FROM 区 h JOIN 入 ON 入.n = h.n JOIN 文行 s ON s.n = h.n AND s.i = h.i + 1
  WHERE regexp('^\s*\|[\s:|-]+\|\s*$', s.v) AND json_array_length(h.c) = 5 AND 刈る(h.c ->> '$[1]') = 入.件 AND 刈る(h.c ->> '$[2]') = '答え' AND 刈る(h.c ->> '$[3]') = '根拠' GROUP BY h.n;
CREATE TABLE j AS SELECT n, json_object('パス', パス, '誤り', CASE WHEN 文 IS NULL THEN '読めない' WHEN NOT EXISTS (SELECT 1 FROM 始 WHERE 始.n = 入.n) THEN '表がない' END) AS v FROM 入;
CREATE TABLE 表行 AS SELECT q.n, q.i - 始.i - 2 AS i, q.c, json_array_length(q.c) - 2 AS 幅 FROM 区 q JOIN 始 ON 始.n = q.n AND q.i >= 始.i + 2
  WHERE NOT EXISTS (SELECT 1 FROM 文行 x WHERE x.n = q.n AND x.i >= 始.i + 2 AND x.i < q.i AND substr(x.t, 1, 1) <> '|');
CREATE TABLE r AS SELECT n, i, CASE WHEN 幅 > 0 THEN 刈る(c ->> '$[1]') ELSE '' END AS k, CASE WHEN 幅 > 1 THEN 刈る(c ->> '$[2]') ELSE '' END AS a,
  CASE WHEN 幅 > 2 THEN 伏せる(刈る(c ->> '$[3]')) ELSE '' END AS w FROM 表行;
CREATE INDEX r索引 ON r(n, k);
CREATE TABLE 呼 AS SELECT m IN ('url', 'bug') AND (SELECT count(*) FROM j) >= 2 AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') AS ok FROM p;
-- 返り値の誤り。組は (後の段か, 判定者, 種類)
CREATE TABLE 誤(段 INTEGER, n INTEGER, 文 TEXT, 直 TEXT);
INSERT INTO 誤 SELECT 0, n, '判定者 ' || n || ' の返り値のファイル ' || (v ->> '$."パス"') || ' を読めない', '判定者の最終の報告の文をファイルに書いてから、そのパスを渡す' FROM j WHERE v ->> '$."誤り"' = '読めない';
INSERT INTO 誤 SELECT 0, n, '判定者 ' || n || ' の返り値 ' || (v ->> '$."パス"') || ' に、列が ' || c.k || '、答え、根拠の 3 列の表がない',
  'リファレンス references/判定の委任の指示文.md の' || c.書式 || 'の章の形かを確かめる' FROM j, c WHERE v ->> '$."誤り"' = '表がない';
INSERT INTO 誤 SELECT 0, r.n, '判定者 ' || r.n || ' の返り値 ' || (j.v ->> '$."パス"') || ' の表に、' || c.語 || 'が空か、同じ' || c.語 || 'の行が 2 つ以上ある(' || r.k || ')',
  'リファレンス references/判定の委任の指示文.md の' || c.書式 || 'の章のとおり、件ごとに 1 行かを確かめる' FROM r JOIN j ON j.n = r.n, c
  WHERE r.i = (SELECT min(x.i) FROM r x WHERE x.n = r.n AND (x.k = '' OR EXISTS (SELECT 1 FROM r y WHERE y.n = x.n AND y.k = x.k AND y.i < x.i)));
CREATE TABLE 食 AS SELECT j.n,
  (SELECT group_concat(a.k, '、' ORDER BY a.i) FROM r a WHERE a.n = 1 AND NOT EXISTS (SELECT 1 FROM r b WHERE b.n = j.n AND b.k = a.k)) AS ない,
  (SELECT group_concat(a.k, '、' ORDER BY a.i) FROM r a WHERE a.n = j.n AND NOT EXISTS (SELECT 1 FROM r b WHERE b.n = 1 AND b.k = a.k)) AS 多 FROM j;
INSERT INTO 誤 SELECT 1, n, '判定者 ' || n || ' の返り値の' || c.語 || 'が、判定者 1 と食い違う(ない: ' || coalesce(ない, 'なし') || '。多い: ' || coalesce(多, 'なし') || ')',
  '判定者に同じ委任の指示文を渡したかと、返り値がすべての件の行を持つかを確かめる' FROM 食, c WHERE ない IS NOT NULL OR 多 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', c.形 || '(呼び出しの誤り: 引数が <url か bug> と 2 つ以上の判定者の返り値のファイルでない)。',
    'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度依頼する。直し方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/多数を決める.sql" --伏せる ../../共通/scripts/read-masked.mjs:maskText 判定:=<url か bug> 返り値1:="<判定者 1 の返り値のファイル>" 返り値2:="<判定者 2 の返り値のファイル>" の形で実行する', 2 FROM c, 呼 WHERE NOT ok
  UNION ALL SELECT * FROM (SELECT '返り値', c.形 || '(' || 誤.文 || ')。', 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度依頼する。直し方: ' || 誤.直, 2
    FROM 誤, c, 呼 WHERE ok ORDER BY 誤.段, 誤.n);
-- 件の並びは判定者 1 の表の順
CREATE TABLE t AS SELECT a.i AS ord, a.k, sum(x.a IN ('はい', 'いいえ')) AS 数, sum(x.a = 'はい') AS はい, group_concat(
    '判定者 ' || x.n || ': ' || CASE WHEN x.a IN ('はい', 'いいえ', '決まらない') THEN x.a || CASE WHEN x.w = '' THEN '' ELSE '(' || x.w || ')' END ELSE '数えない' END, '、' ORDER BY x.n) AS 内
  FROM r a JOIN r x ON x.k = a.k WHERE a.n = 1 GROUP BY a.i, a.k;
CREATE TABLE s AS SELECT ord, k, 数, はい, 内, 数 < 2 OR はい * 2 = 数 AS 同, CASE WHEN 数 < 2 OR はい * 2 = 数 THEN CASE WHEN (SELECT count(*) FROM j) >= 3 THEN '判定が割れたまま' ELSE '判定者を 1 人追加する' END
  WHEN はい * 2 > 数 THEN 'はい' ELSE 'いいえ' END AS 答 FROM t;
-- 「決まらない」を返した判定者は、件の順、判定者の順に見て、最初に現れた順に並べる
CREATE TABLE 決 AS SELECT x.n, s.ord, s.k FROM s JOIN r x ON x.k = s.k WHERE x.a = '決まらない';
CREATE TABLE 決一覧 AS SELECT (SELECT group_concat(t, '、' ORDER BY 初) FROM (SELECT min(ord * 1000 + n) AS 初, '判定者 ' || n || '(' || group_concat(k, '、' ORDER BY ord) || ')' AS t FROM 決 GROUP BY n)) AS v;
CREATE TABLE 行(順 INTEGER, 文 TEXT);
INSERT INTO 行 SELECT ord, k || ': 多数 ' || 答 || '(はいの数/人数 ' || はい || '/' || 数 || ')。' || 内 FROM s;
INSERT INTO 行 SELECT 1000000, '多数が「はい」: ' || coalesce((SELECT group_concat(k, '、' ORDER BY ord) FROM s WHERE 答 = 'はい'), 'なし');
INSERT INTO 行 SELECT 1000001, '同数: ' || coalesce((SELECT group_concat(k, '、' ORDER BY ord) FROM s WHERE 同), 'なし');
INSERT INTO 行 SELECT 1000002, '「決まらない」を返した判定者: ' || coalesce(v, 'なし') FROM 決一覧;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(文) FROM (SELECT 文 FROM 行 ORDER BY 順))
  UNION ALL SELECT '終了', CASE WHEN EXISTS (SELECT 1 FROM s WHERE 同) THEN '1' ELSE '0' END
  UNION ALL SELECT '後で中止', CASE WHEN v IS NULL THEN 'null' ELSE json_object('理由', CASE WHEN u THEN 'URL の' ELSE '' END || '判定者が、答え「決まらない」を返した(' || v || ')。',
    '次', CASE WHEN u THEN '判定者の根拠が指すテストのファイルと `lib/` の部品の行を見て、画面を開く呼び出しが開く URL を、ファイルから読み取れる形に直してから、もう一度依頼する。'
      ELSE '判定者の根拠が指すテストベースとアプリのコードを見て、テストケースの期待結果を designing-black-box-test-cases で直すか、アプリの担当者に確かめてから、もう一度依頼する。' END,
    '終了', 5) END FROM 決一覧, c;
