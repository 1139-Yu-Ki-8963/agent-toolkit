-- 目的: 入力の定義の欄、名前、値、資料のパスの外れを、JSON を開かずに直せる直し方を付けて、全件出す
-- 使い方: run.mjs が、judgeSync で、定義(ファイル 定義)、assets/言葉の一覧.json の中身(ファイル 言葉)、定義のフォルダ(値 場所)を渡して動かす
-- 読むもの: 資料のフォルダの下の名前(中身は読まない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 言葉 AS SELECT 中身 AS w FROM ファイル WHERE 名前 = '言葉';
-- 定義の値を、JSON ポインタ(p)と、欄、工程か行、行の中の場所を持つ行にする
CREATE TABLE 節 AS WITH 木 AS (SELECT t.id, t.parent, t.key, t.type, t.atom, iif(t.type IN ('array', 'object'), t.value, NULL) AS j FROM ファイル f, json_tree(f.中身) t WHERE f.名前 = '定義'), 下 AS (
  SELECT id, NULL AS 上, NULL AS k, '' AS p, type, atom AS v, j FROM 木 WHERE parent IS NULL UNION ALL SELECT 木.id, p, 木.key, p || '/' || 欄の道(木.key), 木.type, 木.atom, 木.j FROM 下 JOIN 木 ON 木.parent = 下.id) SELECT * FROM 下;
CREATE INDEX 節の場所 ON 節(p); CREATE INDEX 節の上 ON 節(上);
CREATE VIEW 消す(p, s) AS SELECT p, '直し「場所を消す」(' || json_object('直し', '場所を消す', '場所', p) || ')で消す' FROM 節;
CREATE TABLE 欄 AS SELECT column1 AS n, column2 AS f, column3 AS 型, '直し「欄を作り直す」(' || json_object('直し', '欄を作り直す', '欄', column2) || ')で、欄「' || column2 || '」を、新しく作ったときの中身に戻す' AS 戻す FROM (VALUES (1, 'チャットで渡す情報', 'array'), (2, '資料のフォルダ', 'object'), (3, 'パスの中の値', 'array'), (4, '資料との対応', 'object'), (5, 'テストの決めごと', 'object'));
CREATE TABLE 外れ(n, i, m, 起きたこと, 直し方);
INSERT INTO 外れ SELECT 0, n, 0, '欄「' || f || '」が無い', 戻す FROM 欄 WHERE '/' || f NOT IN (SELECT p FROM 節)
  UNION ALL SELECT 欄.n, 0, 0, '欄「' || f || '」が ' || iif(型 = 'array', '並び', 'オブジェクト') || ' でない', 戻す FROM 欄 JOIN 節 ON p = '/' || f WHERE type <> 型;
-- 欄が決まった形のときだけ、その中を見る
CREATE VIEW 行 AS SELECT 節.*, n, f, 戻す, s FROM 欄 JOIN 節 AS 親 ON 親.p = '/' || f AND 親.type = 型 JOIN 節 ON 節.上 = 親.p JOIN 消す ON 消す.p = 節.p;
INSERT INTO 外れ SELECT 1, id, 0, CASE WHEN ifnull(a.type, '') <> 'text' OR a.v = '' OR ifnull(b.type, '') NOT IN ('true', 'false') THEN f || ' の ' || (行.k + 1) || ' 件目が {情報, 必須} でない' ELSE f || ' の情報「' || a.v || '」が、言葉の一覧に無い' END, 戻す
  FROM 行 LEFT JOIN (SELECT p AS q, type, v FROM 節) a ON a.q = 行.p || '/情報' LEFT JOIN (SELECT p AS q, type FROM 節) b ON b.q = 行.p || '/必須' WHERE n = 1 AND (ifnull(a.type, '') <> 'text' OR ifnull(b.type, '') NOT IN ('true', 'false') OR a.v NOT IN (SELECT value ->> '情報' FROM 言葉, json_each(w, '$.チャットで渡す情報')));
CREATE TABLE 種類 AS SELECT value AS v, (SELECT group_concat(value, '、' ORDER BY key) FROM 言葉, json_each(w, '$.資料の種類')) AS 並び FROM 言葉, json_each(w, '$.資料の種類');
INSERT INTO 外れ SELECT 2, id, 0, f || ' の資料の種類「' || k || '」は受け付けない', s || '、「フォルダを書く」で次の種類から選んで書き直す: ' || (SELECT 並び FROM 種類) FROM 行 WHERE n = 2 AND k NOT IN (SELECT v FROM 種類)
  UNION ALL SELECT 2, id, 1, f || ' の「' || k || '」のフォルダが文字列でない', s FROM 行 WHERE n = 2 AND (type <> 'text' OR v = '');
-- 値は、パスに書く {名前} とそのまま照らし合わせるので、波かっこの囲みが 1 つだけの形かを見る
CREATE TABLE 値の行 AS SELECT 行.id, 行.k, f, s, a.v AS 値, a.type = 'text' AND regexp('^\{[^{}]+\}$', a.v) AS 形, ifnull(b.v, 'undefined') AS 方 FROM 行 LEFT JOIN 節 a ON a.p = 行.p || '/値' LEFT JOIN 節 b ON b.p = 行.p || '/決まり方' WHERE n = 3;
INSERT INTO 外れ SELECT 3, id, 0, f || ' の ' || (k + 1) || ' 件目の値が {名前} の形でない', s FROM 値の行 WHERE 形 IS NOT 1
  UNION ALL SELECT 3, id, 0, f || ' の値「' || 値 || '」が 2 回ある', s FROM 値の行 a WHERE 形 AND EXISTS(SELECT 1 FROM 値の行 b WHERE b.形 AND b.値 = a.値 AND b.id < a.id)
  UNION ALL SELECT 3, id, 1, f || ' の「' || 値 || '」の決まり方「' || 方 || '」は選べない', s || '、「パスの中の値を足す」で次の決まり方から選んで書き直す: チャットで渡す、業務の流れのページから、フォルダにあるものを全部' FROM 値の行 WHERE 形 AND 方 NOT IN ('チャットで渡す', '業務の流れのページから', 'フォルダにあるものを全部');
-- 工程ごとの行(資料との対応と、テストの決めごと)。名 は、言葉の一覧にある名前の欄
INSERT INTO 外れ SELECT n, id, 0, f || CASE WHEN k NOT IN (SELECT value FROM 言葉, json_each(w, '$.工程')) THEN ' の工程「' || k || '」が、言葉の一覧に無い' ELSE ' の ' || k || ' が並びでない' END, s FROM 行 WHERE n > 3 AND (type <> 'array' OR k NOT IN (SELECT value FROM 言葉, json_each(w, '$.工程')));
CREATE TABLE 工程の行 AS SELECT 節.*, 行.n, f, 行.k AS 工程, 消す.s, ifnull((SELECT v FROM 節 a WHERE a.p = 節.p || iif(行.n = 4, '/情報', '/決めごと')), 'undefined') AS 名, w ->> '求める情報' ->> 行.k AS 情報, w ->> '決めごと' ->> 行.k AS 決め FROM 行, 言葉 JOIN 節 ON 節.上 = 行.p JOIN 消す ON 消す.p = 節.p WHERE 行.n > 3 AND 行.type = 'array' AND 行.k IN (SELECT value FROM json_each(w, '$.工程'));
CREATE TABLE 決め AS SELECT r.id, e.value ->> '選べる値' AS 値 FROM 工程の行 r, json_each(r.決め) e WHERE r.n = 5 AND e.value ->> '名前' = 名;
INSERT INTO 外れ SELECT n, id, 0, f || ' の ' || 工程 || ' の ' || (k + 1) || ' 件目がオブジェクトでない', s FROM 工程の行 WHERE type <> 'object'
  UNION ALL SELECT n, 工程の行.id, 0, f || ' の ' || 工程 || ' の ' || (k + 1) || ' 件目の' || iif(n = 4, '情報', '決めごと') || '「' || 名 || '」が、言葉の一覧に無い', s || iif(n = 4, '、「資料を足す」で次の名前から選んで書き直す: ', '、「決めを替える」で次の決めごとから選んで書き直す: ') || (SELECT ifnull(group_concat(value ->> '名前', '、' ORDER BY key), '') FROM json_each(iif(n = 4, 情報, 決め)))
    FROM 工程の行 WHERE type = 'object' AND 名 NOT IN (SELECT value ->> '名前' FROM json_each(iif(n = 4, 情報, 決め)))
  UNION ALL SELECT 5, r.id, 1, f || ' の ' || 工程 || ' の「' || 名 || '」の値「' || ifnull(a.v, 'undefined') || '」は選べない', '「決めを替える」で、次の値から選ぶ: ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(値)) FROM 工程の行 r JOIN 決め USING (id) LEFT JOIN 節 a ON a.p = r.p || '/値' WHERE a.v IS NULL OR a.v NOT IN (SELECT value FROM json_each(値))
  UNION ALL SELECT n, r.id, 2, f || ' の ' || 工程 || ' の「' || 名 || iif(n = 4, '」 の', '」の') || a.k || 'が文字列でない', (SELECT s FROM 消す WHERE p = a.p) || iif(n = 4, '、「備考を書く」で書き直す', '') FROM 工程の行 r JOIN 節 a ON a.上 = r.p AND a.k = iif(n = 4, '備考', '根拠') WHERE a.type <> 'text' AND (n = 4 OR r.id IN (SELECT id FROM 決め))
  UNION ALL SELECT 4, id, 3, f || ' の ' || 工程 || ' の「' || 名 || '」 の資料が並びでない', s || '、「資料を足す」で書き直す' FROM 工程の行 r WHERE n = 4 AND type = 'object' AND NOT EXISTS(SELECT 1 FROM 節 a WHERE a.p = r.p || '/資料' AND a.type = 'array');
CREATE TABLE 資料 AS SELECT d.id, r.id AS 行, r.f || ' の ' || 工程 || ' の「' || 名 || '」' AS 所, 消す.s, iif(a.type = 'text' AND a.v <> '' AND b.type = 'text' AND b.v <> '', a.v, NULL) AS 種, b.v AS 道, (SELECT x.p FROM 節 x WHERE x.p = d.p || '/見出し' AND x.type <> 'text') AS 見出し
  FROM 工程の行 r JOIN 節 d ON d.上 = r.p || '/資料' JOIN 節 o ON o.p = d.上 AND o.type = 'array' JOIN 消す ON 消す.p = d.p LEFT JOIN 節 a ON a.p = d.p || '/種類' LEFT JOIN 節 b ON b.p = d.p || '/パス' WHERE r.n = 4;
-- 「C:」のようなドライブの名前で始まるパスも、Windows では絶対パスなので外れにする
CREATE VIEW 道の誤り(id, m, 文, 直) AS SELECT id, 3, 'が、資料のフォルダからの相対でない', '、「資料を足す」で、資料のフォルダから数えた相対パスを書く' FROM 資料 WHERE 種 IS NOT NULL AND regexp('^(\/|[A-Za-z]:)', 道)
  UNION ALL SELECT id, 4, 'が「\」を含む', '、「資料を足す」で、区切りを「/」にしたパスを書く' FROM 資料 WHERE 種 IS NOT NULL AND instr(道, '\') UNION ALL SELECT id, 5, 'が「..」を含む', '、「資料を足す」で、資料のフォルダの下のパスを書く' FROM 資料 WHERE 種 IS NOT NULL AND instr(道, '..');
-- パスに当たるファイルを、フォルダを 1 段ずつ下りて探す。{名前} は何にでも当たる。濁点の表し方をそろえて比べる
CREATE TABLE 探す所 AS SELECT id, 所, s, 道, 種, 行, (SELECT v FROM 節 WHERE 上 = '/資料のフォルダ' AND k = 種 AND type = 'text' AND v <> '') AS 元 FROM 資料 WHERE 種 IN (SELECT v FROM 種類) AND id NOT IN (SELECT id FROM 道の誤り);
CREATE TABLE 段 AS SELECT 探す所.id, row_number() OVER (PARTITION BY 探す所.id ORDER BY e.key) AS i, count(*) OVER (PARTITION BY 探す所.id) AS 数, '^' || (SELECT group_concat(逃がす(value), '.*' ORDER BY key) FROM json_each(分ける(NFC(e.value), '\{[^{}]*\}'))) || '$' AS re FROM 探す所, json_each(分ける(道, '\/')) e WHERE 元 IS NOT NULL AND e.value NOT IN ('', '.');
CREATE TABLE 当たる AS WITH RECURSIVE 下り(id, d, i) AS (SELECT 探す所.id, つなぐ(値, 元), 0 FROM 探す所, 値 WHERE 名前 = '場所' AND 元 IS NOT NULL
  UNION SELECT 下り.id, d || '/' || e.value, 段.i FROM 下り JOIN 段 ON 段.id = 下り.id AND 段.i = 下り.i + 1, json_each(一覧(d, 0)) e WHERE regexp(re, NFC(e.value)) AND iif(段.i = 数, ファイルか(d || '/' || e.value), フォルダか(d || '/' || e.value))) SELECT DISTINCT 下り.id FROM 下り JOIN 段 USING (id, i) WHERE i = 数;
INSERT INTO 外れ SELECT 4, 行, id * 100, 所 || ' の資料が {種類, パス} でない', s FROM 資料 WHERE 種 IS NULL
  UNION ALL SELECT 4, 行, id * 100 + 1, 所 || ' の見出しが文字列でない', (SELECT s FROM 消す WHERE p = 見出し) FROM 資料 WHERE 種 IS NOT NULL AND 見出し IS NOT NULL
  UNION ALL SELECT 4, 行, id * 100 + 2, 所 || ' の資料の種類「' || 種 || '」は受け付けない', s || '、「資料を足す」で次の種類から選んで書き直す: ' || (SELECT 並び FROM 種類) FROM 資料 WHERE 種 NOT IN (SELECT v FROM 種類)
  UNION ALL SELECT 4, 行, id * 100 + m, 所 || ' のパス「' || 道 || '」' || 文, s || 直 FROM 資料 JOIN 道の誤り USING (id)
  UNION ALL SELECT 4, 行, 資料.id * 100 + 6 + e.key, 所 || ' のパス「' || 道 || '」の ' || e.value || ' が、パスの中の値 の表に無い', iif(e.value = '{}', s, '「パスの中の値を足す」で ' || e.value || ' を書く') FROM 資料, json_each(全部の語('\{[^{}]*\}', 道)) e WHERE 種 IS NOT NULL AND e.value NOT IN (SELECT 値 FROM 値の行 WHERE 形)
  UNION ALL SELECT 4, 行, id * 100 + 99, 所 || ' のパス「' || 道 || '」に当たるファイルが、フォルダ「' || 元 || '」に無い', s || '、「資料を足す」であるファイルのパスを書くか、「フォルダを書く」でフォルダのパスを直す' FROM 探す所 WHERE 元 IS NOT NULL AND id NOT IN (SELECT id FROM 当たる);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '定義', '定義が JSON のオブジェクトでない', '別のパスで「新しく作る」を依頼する', 1 FROM 節 WHERE p = '' AND type <> 'object'
  UNION ALL SELECT * FROM (SELECT '定義', 起きたこと, 直し方, 1 FROM 外れ WHERE (SELECT type FROM 節 WHERE p = '') = 'object' GROUP BY 起きたこと, 直し方 ORDER BY min(n), min(i), min(m));
CREATE VIEW 知らせ(文) AS SELECT '確かめていない: ' || 所 || ' の「' || 道 || '」(種類「' || 種 || '」のフォルダが書かれていない)' FROM 探す所 WHERE 元 IS NULL ORDER BY id;
