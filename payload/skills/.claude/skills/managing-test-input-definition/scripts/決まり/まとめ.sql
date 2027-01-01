-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ find-definition.sql
-- この定義のファイルがファイル名だけのときに、作業フォルダの下から同じ名前のファイルを探し、使う定義のパスを決める(.git と node_modules は探さない)
-- 使い方(作業フォルダで実行する): node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/find-definition.sql すること:=<確かめる|新しく作る|直す|画面を作り直す> 定義:=<この定義のファイル>
-- 終了: 0 は決まった(同じ名前が 1 件もないときと、新しく作るときは、渡された値のまま)。2 は引数の誤りか、フォルダを読めない。5 は同じ名前の定義が 2 件以上あり、決まらない
-- 読めないフォルダ: {"終了": 2, "理由": "作業フォルダの下を探せない({コード}: {道})", "次": "この定義のファイルを、フォルダを含むパスで書いて、もう一度依頼する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(すること, 定義) AS SELECT a.値, b.値 FROM 値 a, 値 b
  WHERE a.名前 = 'すること' AND b.名前 = '定義' AND a.値 IN ('確かめる', '新しく作る', '直す', '画面を作り直す') AND b.値 <> ''
    AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
-- 区切りの字を持つ指定は、フォルダまで決まっているので、探さない。新しく作るときは、渡された場所に作るので、探さない
CREATE VIEW 当たり(f) AS
  WITH RECURSIVE t(道, 相対, 深い) AS (
    SELECT 解く('.'), '', 1 FROM 引数 WHERE すること <> '新しく作る' AND instr(定義, '/') = 0 AND instr(定義, '\') = 0
    UNION ALL SELECT つなぐ(t.道, j.value), iif(t.相対 = '', '', t.相対 || '/') || j.value, フォルダか(つなぐ(t.道, j.value)) AND NOT リンクか(つなぐ(t.道, j.value))
      FROM t, json_each(一覧(t.道, 0)) j WHERE t.深い AND j.value NOT IN ('.git', 'node_modules'))
  -- macOS の名前は、濁点を分けた形で返ることがあるので、そろえてから比べる
  SELECT 相対 FROM t, 引数 WHERE NOT 深い AND NFC(名前(道)) = NFC(定義);
-- 2 件以上のとき、作業フォルダの直下の候補は、選んだあとにもう一度探さないように、./ を付ける
CREATE VIEW 候補(順, p) AS SELECT f, iif(instr(f, '/'), f, './' || f) FROM 当たり;
CREATE VIEW 決(f) AS SELECT COALESCE((SELECT f FROM 当たり), 定義) FROM 引数 WHERE (SELECT count(*) FROM 当たり) <= 1;
-- 定義のフォルダは、作業フォルダからの相対パス。同じ先頭の段を飛ばし、残りの作業フォルダの段の数だけ .. を置く
CREATE VIEW 根(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM json_each(分ける(解く('.'), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 段(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 決, json_each(分ける(親(解く(決.f)), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 別れ(n) AS SELECT COALESCE(
  (SELECT MIN(根.i) FROM 根 WHERE NOT EXISTS (SELECT 1 FROM 段 d WHERE d.i = 根.i AND d.s = 根.s)),
  (SELECT COALESCE(MAX(i), 0) + 1 FROM 根));
CREATE VIEW 相対(f) AS SELECT COALESCE((SELECT group_concat(s, '/' ORDER BY 組, i) FROM (
  SELECT 0 AS 組, 根.i, '..' AS s FROM 根, 別れ WHERE 根.i >= 別れ.n UNION ALL SELECT 1, 段.i, 段.s FROM 段, 別れ WHERE 段.i >= 別れ.n)), '.');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、すること:=<確かめる|新しく作る|直す|画面を作り直す> 定義:=<この定義のファイル> の形でない', 'することとこの定義のファイルを添えて、もう一度依頼する', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数);
CREATE VIEW 出す物(名前, 中身)  AS
  SELECT '表示', json_array(json_object('定義の候補の一覧', json((SELECT json_group_array(p ORDER BY 順) FROM 候補)))) WHERE (SELECT count(*) FROM 当たり) > 1
  UNION ALL SELECT '表示', json_array(json_object('使う定義のパス', f, '定義のフォルダ', (SELECT f FROM 相対), '定義のファイルの名前', 名前(解く(f)))) FROM 決
  UNION ALL SELECT '後で中止', json_object('理由', '同じ名前の定義が 2 件以上あるので、使う定義が決まらない。次の候補から 1 つを選ぶ' || (SELECT group_concat(char(10) || '- ' || p, '' ORDER BY 順) FROM 候補), '次', '候補から 1 つを選んで、答える', '終了', 5) WHERE (SELECT count(*) FROM 当たり) > 1;
-- ■ 定義の確かめ.sql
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
-- ■ 実行の確かめ.sql
-- run.mjs の合否と止まる文を決める。問題 の 理由 が出す文、直し方 は、止まるときに次にすること
-- 入力: 段(値)、事実(中身)
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('段'), ('事実'));
CREATE TABLE 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段') AS 段, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS d;
CREATE TABLE 形 AS SELECT e.key AS n, e.value ->> '$.text' AS 文, e.value ->> '$.rule' AS 決, e.value ->> '$.kind' AS 種, e.value -> '$.choices' AS 選 FROM 引, json_each(引.d, '$.errors') e;
CREATE TABLE 直し AS SELECT e.key AS i, d -> ('$.fixes[' || e.key || ']') AS f FROM 引, json_each(引.d, '$.fixes') e WHERE 段 = '直しの形';
CREATE TABLE 当 AS SELECT 直し.i, f, json_type(f, '$."直し"') AS 型, f ->> '$."直し"' AS 種, f -> '$."直し"' AS 種の字,
  (SELECT k.key FROM 引, json_each(引.d, '$.kinds') k WHERE k.value = f ->> '$."直し"' AND json_type(f, '$."直し"') = 'text') AS 番
  FROM 直し WHERE EXISTS (SELECT 1 FROM 形 WHERE instr(文, '/' || 直し.i || ':') = 1 OR instr(文, '/' || 直し.i || '/') = 1);
CREATE TABLE 欄の外れ AS SELECT 当.i, 形.n, 当.f, 当.種, 形.選, substr(文, length('/' || i || '/') + 1) AS 字 FROM 当 JOIN 形 ON (instr(文, '/' || i || ':') = 1 OR instr(文, '/' || i || '/') = 1)
  WHERE 番 IS NOT NULL AND instr(決, '#/items/oneOf/' || 番 || '/') = 1 AND instr(決, '/anyOf/0/') = 0 AND 形.種 IS NOT 'anyOf';
CREATE TABLE 欄 AS SELECT *, CASE WHEN instr(字, ': ') > 0 THEN substr(字, 1, instr(字, ': ') - 1) ELSE 字 END AS 鍵 FROM 欄の外れ;
CREATE TABLE 値の字 AS SELECT i, n, CASE e.type WHEN 'text' THEN e.value WHEN 'integer' THEN CAST(e.value AS TEXT) WHEN 'real' THEN CAST(e.value AS TEXT) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' WHEN 'object' THEN '[object Object]'
  WHEN 'array' THEN (SELECT ifnull(group_concat(ifnull(a.value, ''), ',' ORDER BY a.key), '') FROM json_each(e.value) a) END AS 値 FROM 欄, json_each(欄.f) e WHERE e.key = 欄.鍵;

CREATE TABLE 外れ(順 INTEGER, 次順 INTEGER, 文 TEXT, 次 TEXT);
INSERT INTO 外れ SELECT 0, 0, '定義のファイル名に、画面の名前「' || (d ->> '$.screen') || '」は使えない。直し方: 別のファイル名で、もう一度依頼する', '' FROM 引 WHERE 段 = '定義の前' AND d ->> '$.name' = d ->> '$.screen';
INSERT INTO 外れ SELECT 1, 0, '定義がすでにあるので、書き換えない: ' || (d ->> '$.defPath') || '。直し方: 別のパスで依頼するか、「直す」で依頼する', '' FROM 引 WHERE 段 = '定義の前' AND d ->> '$.name' <> d ->> '$.screen' AND d ->> '$.action' = '新しく作る' AND d ->> '$.exists';
INSERT INTO 外れ SELECT 0, 0, '直しがないか、JSON の配列でない', '「直し:」の後ろに JSON の配列を貼って、もう一度依頼する' FROM 引 WHERE 段 = '直しの字' AND json_type(d) IS NOT 'array';
INSERT INTO 外れ SELECT 0, 0, '直しが、1 件以上の JSON の配列でない。直し方: 確認の画面で「直し」を 1 件以上作って貼る', '' FROM 引 WHERE 段 = '直しの形' AND json_array_length(d, '$.fixes') = 0 AND EXISTS (SELECT 1 FROM 形);
INSERT INTO 外れ SELECT i, 0, '直しの ' || (i + 1) || ' 件目: 知らない直し「' || CASE WHEN 型 IS NULL THEN 'undefined' WHEN 型 = 'text' THEN 種 ELSE 種の字 END || '」。直し方: 次の直しから選ぶ: ' || (SELECT group_concat(k.value, '、' ORDER BY k.key) FROM 引, json_each(引.d, '$.kinds') k), '' FROM 当 WHERE 番 IS NULL;
INSERT INTO 外れ SELECT i, n, '直しの ' || (i + 1) || ' 件目の「' || 種 || '」: ' || CASE WHEN 選 IS NULL THEN 字
  ELSE 鍵 || '「' || ifnull((SELECT 値 FROM 値の字 v WHERE v.i = 欄.i AND v.n = 欄.n), 'undefined') || '」は選べない。直し方: 次の値から選ぶ: ' || (SELECT group_concat(c.value, '、' ORDER BY c.key) FROM json_each(欄.選) c) END, '' FROM 欄;
-- 定義の形の外れのうち、言う物。型: 直しを当てる前に止める型の外れ。欄: 定義の確かめが外れを出したときは、形にない欄だけ
INSERT INTO 外れ SELECT n, 0, 文, '' FROM 形, 引 WHERE (段 = '型の外れ' AND d ->> '$.isObject' AND 種 = 'type') OR (段 = '欄の外れ' AND (d ->> '$.checked' = 0 OR 種 = 'additionalProperties'));
INSERT INTO 外れ SELECT 0, 0, '中身の違う確認の画面がすでにあるので、書き換えない: ' || (d ->> '$.screen') || '。直し方: この画面を移すか、別のフォルダのパスで、もう一度依頼する', '' FROM 引 WHERE 段 = '画面' AND d ->> '$.differs';
-- 言葉の一覧が古いかの知らせ。読めないときは、比べていないことだけを言う
INSERT INTO 外れ SELECT -1, 0, '確かめていない: 隣のシナリオのスキルの値を読めないので、言葉の一覧と比べていない(' || (p.value ->> '$."理由"') || ')', '' FROM 引, json_each(引.d, '$."問題"') p WHERE 段 = '古さ' AND p.value ->> '$."終了"' = 2 ORDER BY p.key LIMIT 1;
INSERT INTO 外れ SELECT k.key, 0, k.value, '' FROM 引, json_each(引.d, '$."知らせ"') k WHERE 段 = '古さ' AND NOT EXISTS (SELECT 1 FROM 外れ);
INSERT INTO 外れ SELECT 0, 0, '引数', '' FROM 引 WHERE 段 = '引数' AND (NOT EXISTS (SELECT 1 FROM json_each(d, '$.actions') a WHERE a.value = d ->> '$.args[0]')
  OR ifnull(d ->> '$.args[1]', '') = ''
  OR CASE WHEN d ->> '$.args[0]' = '直す' THEN d ->> '$.args[2]' IS NOT '--fixes' OR ifnull(d ->> '$.args[3]', '') = '' OR json_array_length(d, '$.args') > 4 ELSE json_array_length(d, '$.args') > 2 END);

-- スキルが持つ assets の JSON が形に合わないとき。文は {name, 文: [外れの文の hex]} で受けて、理由は hex で返す
INSERT INTO 外れ SELECT 0, 0, hex('assets/' || (d ->> '$.name') || '.json が形に合わない(') || (SELECT group_concat(t.value, hex(' / ') ORDER BY t.key) FROM json_each(引.d, '$."文"') t) || hex(')'), 'スキルを入れ直して、もう一度依頼する' FROM 引 WHERE 段 = '資料の形' AND json_array_length(d, '$."文"') > 0;
-- 定義を読んで JSON にできないとき。誤りは、読むときの誤りの文の hex。理由は hex で返す
INSERT INTO 外れ SELECT 0, 0, hex('定義を JSON として読めない: ') || (d ->> '$."誤り"'), '別のパスで「新しく作る」を依頼する' FROM 引 WHERE 段 = '定義の字';
-- 定義を読めないときは、終了コード 2 で止める
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, 次, iif((SELECT 段 FROM 引) = '定義の字', 2, 1) FROM 外れ ORDER BY 順, 次順;
-- ■ 書いた定義と画面.sql
-- 目的: run.mjs が書いたあとに、定義と確認の画面があり、定義が JSON として読めて形に合うかを確かめる
-- 使い方(2 つとも実行する。形の外れと読めないときは決まりが動かないので、ファイルの有無は 1 つめで見る):
--   node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/書いた定義と画面.sql 定義の道:=<定義のパス>
--   node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/書いた定義と画面.sql --形 定義=<形のファイル> 定義の道:=<定義のパス> 定義=<定義のパス>
-- 画面の名前は definition.mjs の SCREEN_NAME と同じ字にする
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('定義の道', '引数の定義のファイルがない', 'もう一度依頼する');
CREATE TABLE 道 AS SELECT 値 AS def, CASE 親(値) WHEN '.' THEN '' ELSE rtrim(親(値), '/') || '/' END || '入力の定義を確かめる.html' AS screen FROM 値 WHERE 名前 = '定義の道';
CREATE TABLE 外れ AS
  SELECT 1 順, def || '(検査: ファイルがあるか)' 文 FROM 道 WHERE def <> '' AND NOT 在るか(def)
  UNION ALL SELECT 1, def || '(検査: JSON として読めるか。' || 字のJSONの誤り(ltrim(全文(def), char(65279))) || ')' FROM 道 WHERE def <> '' AND 全文(def) IS NOT NULL AND 字のJSONの誤り(ltrim(全文(def), char(65279))) IS NOT NULL
  UNION ALL SELECT 2, screen || '(検査: ファイルがあるか)' FROM 道 WHERE def <> '' AND NOT 在るか(screen)
  UNION ALL SELECT 2, screen || '(検査: 空でないか)' FROM 道 WHERE def <> '' AND 在るか(screen) AND 大きさ(screen) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の定義のファイルが空', 'もう一度依頼する', 2 FROM 道 WHERE def = ''
  UNION ALL SELECT (SELECT def FROM 道), '書いたファイルが確かめに合わない: ' || (SELECT group_concat(文, '、') FROM (SELECT 文 FROM 外れ ORDER BY 順)),
    '挙がったファイルと定義のフォルダを確かめて、もう一度依頼する', 1 WHERE EXISTS(SELECT 1 FROM 外れ);
-- ■ 直しの確かめ.sql
-- 直しの 1 件が、今の定義に当てられるかを決める。definition.mjs の repair と applyFixes が、直しを 1 件当てる前に呼ぶ(直しは 直し.schema.json の形に合う物だけが来る)
-- 入力(すべて中身): 定義、直し(1 件)、言葉(assets/言葉の一覧.json)。問題 は多くて 1 行。場所 は、断る前に作っておく並びの数(definition.mjs の TOUCH)で、0 は、並びを見る前に断る直し
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('定義'), ('直し'), ('言葉'));
CREATE TABLE 引 AS SELECT d, x, w, x ->> '$.直し' AS 種, x ->> '$.工程' AS 工程, x ->> '$.情報' AS 情報, x ->> '$.種類' AS 種類, x ->> '$.パス' AS パス, ifnull(x ->> '$.見出し', '') AS 見出し, x ->> '$.決めごと' AS 決めごと, ifnull(x ->> '$.決め', '') AS 決め, x ->> '$.値' AS 値
  FROM (SELECT max(中身) FILTER (WHERE 名前 = '定義') AS d, max(中身) FILTER (WHERE 名前 = '直し') AS x, max(中身) FILTER (WHERE 名前 = '言葉') AS w FROM ファイル);
-- 定義の場所(JSON ポインタ)
CREATE TABLE 場所 AS WITH RECURSIVE 木 AS (SELECT t.id, t.parent, t.key FROM 引, json_tree(引.d) t), 下 AS (SELECT id, '' AS p, NULL AS k, 0 AS 深さ FROM 木 WHERE parent IS NULL
  UNION ALL SELECT 木.id, p || '/' || 欄の道(木.key), 木.key, 深さ + 1 FROM 下 JOIN 木 ON 木.parent = 下.id) SELECT p, k, 深さ FROM 下;
-- 資料との対応の、工程、行、資料
CREATE TABLE 行 AS SELECT p.key AS 工程, r.key AS k, r.value AS r, p.type = 'array' AS 並び FROM 引, json_each(引.d, '$.資料との対応') p, json_each(CASE p.type WHEN 'array' THEN p.value WHEN 'object' THEN json_array(json(p.value)) ELSE '[]' END) r WHERE r.type = 'object';
CREATE TABLE 資料 AS SELECT 行.工程, 行.並び, 行.r ->> '$.情報' AS 情報, e.value ->> '$.種類' AS 種類, e.value ->> '$.パス' AS パス, 表示(e.value -> '$.パス') AS 道の字, ifnull(e.value ->> '$.見出し', '') AS 見出し
  FROM 行, json_each(CASE json_type(行.r, '$.資料') WHEN 'array' THEN 行.r -> '$.資料' ELSE '[]' END) e WHERE e.type = 'object';
CREATE TABLE 同じ AS SELECT 資料.* FROM 資料, 引 WHERE 資料.並び AND 資料.工程 = 引.工程 AND 資料.情報 = 引.情報 AND 資料.パス = 引.パス AND 資料.見出し = 引.見出し;
CREATE TABLE 決 AS SELECT e.key AS k, e.value ->> '$.名前' AS 名, e.value AS r FROM 引, json_each(w -> '$.決めごと' -> 引.工程) e;
CREATE TABLE 値たち AS SELECT e.value ->> '$.値' AS 値 FROM 引, json_each(引.d, '$.パスの中の値') e WHERE e.type = 'object';
CREATE TABLE 欄 AS SELECT key AS k, value AS 名 FROM json_each('["チャットで渡す情報","資料のフォルダ","パスの中の値","資料との対応","テストの決めごと"]');

CREATE VIEW 外れ(順, 作る, 文) AS
  SELECT 0, 0, '定義が JSON のオブジェクトでない。直し方: 別のパスで「新しく作る」を依頼する' FROM 引 WHERE 種 IS NULL AND json_type(d) IS NOT 'object'
  UNION ALL SELECT 1, 0, '欄「' || (x ->> '$.欄') || '」が、定義に無い。直し方: 次の欄から選ぶ: ' || (SELECT group_concat(名, '、' ORDER BY k) FROM 欄) FROM 引
    WHERE 種 = '欄を作り直す' AND x ->> '$.欄' NOT IN (SELECT 名 FROM 欄 UNION ALL SELECT k FROM 場所 WHERE 深さ = 1)
  UNION ALL SELECT 1, 0, '場所「' || (x ->> '$.場所') || '」が、定義に無い。直し方: 「確かめる」の外れの行にある場所を、そのまま書く' FROM 引 WHERE 種 = '場所を消す' AND ifnull((SELECT group_concat('/' || 欄の道(replace(replace(value, '~1', '/'), '~0', '~')), '' ORDER BY key) FROM json_each(分ける(x ->> '$.場所', '/')) WHERE key > 0), '') NOT IN (SELECT p FROM 場所 WHERE 深さ > 1 AND k <> 'length')
  UNION ALL SELECT 1, 0, '情報「' || 情報 || '」が、言葉の一覧の ' || 工程 || ' に無い。直し方: 次の名前から選ぶ: ' || ifnull((SELECT group_concat(value ->> '$.名前', '、' ORDER BY key) FROM json_each(w -> '$.求める情報' -> 工程)), '') FROM 引
    WHERE 情報 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(w -> '$.求める情報' -> 工程) WHERE value ->> '$.名前' = 情報)
  UNION ALL SELECT 2, 1, '同じ資料がすでにある: ' || パス || '。直し方: この直しを消す' FROM 引 WHERE 種 = '資料を足す' AND 種類 IN (SELECT 種類 FROM 同じ)
  UNION ALL SELECT 2, 1, '消す資料が無い: ' || パス || '。直し方: 定義にある資料のパスと見出しを、そのまま書く' FROM 引 WHERE 種 = '資料を消す' AND NOT EXISTS (SELECT 1 FROM 同じ WHERE ifnull(引.種類, '') IN ('', 同じ.種類))
  -- 種類まで同じ資料はどれを消しても同じなので、種類が 2 つ以上あるときだけ断る
  UNION ALL SELECT 3, 1, '同じパスと見出しの資料が ' || (SELECT count(*) FROM 同じ) || ' 件あるので、どれを消すかが決まらない: ' || パス || '。直し方: この直しに、消す資料の「種類」を書く' FROM 引
    WHERE 種 = '資料を消す' AND ifnull(種類, '') = '' AND (SELECT count(DISTINCT ifnull(種類, char(0))) FROM 同じ) > 1
  UNION ALL SELECT 2, 0, '決めごと「' || 決めごと || '」が、言葉の一覧の ' || 工程 || ' に無い。直し方: 次の決めごとから選ぶ: ' || ifnull((SELECT group_concat(名, '、' ORDER BY k) FROM 決), '') FROM 引 WHERE 種 = '決めを替える' AND 決めごと NOT IN (SELECT 名 FROM 決)
  UNION ALL SELECT 3, 1, '「' || 決めごと || '」の値「' || 決め || '」は選べない。直し方: 次の値から選ぶ: ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.選べる値')) FROM 引 JOIN 決 ON 名 = 決めごと
    WHERE 種 = '決めを替える' AND 決め <> '' AND 決め IS NOT r ->> '$.既定' AND 決め NOT IN (SELECT value FROM json_each(r, '$.選べる値'))
  UNION ALL SELECT 2, 1, '種類「' || 種類 || '」を使っている資料が残っている。直し方: 先に「資料を消す」で、この種類の資料をすべて消す' FROM 引 WHERE 種 = '種類を消す' AND 種類 IN (SELECT 種類 FROM 資料)
  UNION ALL SELECT 3, 2, '資料のフォルダ に種類「' || 種類 || '」が無い。直し方: この直しを消す' FROM 引 WHERE 種 = '種類を消す' AND NOT EXISTS (SELECT 1 FROM json_each(d, '$.資料のフォルダ') WHERE key = 種類)
  -- パスに書く形と同じ、波かっこの囲みが 1 つだけの形かを見る
  UNION ALL SELECT 2, 1, '値「' || 値 || '」が {名前} の形でない。直し方: 名前を波かっこ 1 組で囲んで書く' FROM 引 WHERE 種 = 'パスの中の値を足す' AND NOT regexp('^\{[^\{\}]+\}$', 値)
  UNION ALL SELECT 3, 1, '値「' || 値 || '」はすでにある。直し方: この直しを消す' FROM 引 WHERE 種 = 'パスの中の値を足す' AND 値 IN (SELECT 値 FROM 値たち)
  UNION ALL SELECT 2, 1, '値「' || 値 || '」が無い。直し方: 定義にある値の名前を書く' FROM 引 WHERE 種 = 'パスの中の値を消す' AND NOT EXISTS (SELECT 1 FROM 値たち v WHERE v.値 = 引.値)
  UNION ALL SELECT 3, 2, '値「' || 値 || '」は、資料のパスで使われている。直し方: 先に「資料を消す」で、この値を使う資料をすべて消す' FROM 引 WHERE 種 = 'パスの中の値を消す' AND EXISTS (SELECT 1 FROM 資料 WHERE instr(道の字, 引.値));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 作る, 文, NULL, 1 FROM 外れ ORDER BY 順 LIMIT 1;
-- ■ 言葉の一覧.sql
-- 目的: シナリオのスキルの、情報の項目と決めごとの JSON から、言葉の一覧と、その言葉を選択肢に持つ入力の定義と直しの形のファイルを作るか、今の 3 ファイルと比べる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/言葉の一覧.sql [シナリオ:=<シナリオのスキルのフォルダ>] [すること:=比べる](比べるは、書かずに今の 3 ファイルと同じかだけを見る)。run.mjs は、一覧が古くないかを、judgeSync で動かして知らせる
-- 読むもの: シナリオのスキルの「シナリオに要る情報の項目.json」と「テストの決めごと.json」(assets に無ければ、前の版の置き場の references。決めごとは無くてもよい)、このスキルの assets/表示の名前.json と、書くものの 3 ファイル、references の形のファイル
-- 書くもの: assets/言葉の一覧.json、../共通/references/入力の定義.schema.json、references/直し.schema.json(形のファイルは、選択肢の並びだけを替える)
-- 終了コード: 0 は書けた(同じだった)。1 は表示の名前の不足か、形の外れか、食い違い。2 は引数か読み込みの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 所(自, シ) AS SELECT v.値, つなぐ(v.値, ifnull((SELECT 値 FROM 値 WHERE 名前 = 'シナリオ'), '../designing-business-flow-test-scenarios')) FROM 値 v WHERE 名前 = 'スキルのフォルダ';
-- 元の 2 つと表示の名前を、形に合うときだけ読む
CREATE TABLE 元 AS SELECT 名, 置き場, 道, 形の外れ(自 || '/references/' || 名 || '.schema.json', 道) AS 形 FROM (
  SELECT 自, 名, iif(ファイルか(シ || '/assets/' || 名 || '.json'), 'assets', 'references') AS 置き場, シ || '/' || iif(ファイルか(シ || '/assets/' || 名 || '.json'), 'assets', 'references') || '/' || 名 || '.json' AS 道 FROM 所, (SELECT 'シナリオに要る情報の項目' AS 名 UNION ALL SELECT 'テストの決めごと')
  UNION ALL SELECT 自, '表示の名前', 'assets', 自 || '/assets/表示の名前.json' FROM 所) WHERE ファイルか(道);
CREATE VIEW 中身(名, j) AS SELECT 名, 読み解く(replace(全文(道), char(65279), '')) FROM 元 WHERE 形 ->> 'code' = 0;
CREATE TABLE 工程 AS SELECT column1 AS n, column2 AS 工程 FROM (VALUES (1, '結合'), (2, '総合'));
CREATE TABLE 項目 AS SELECT row_number() OVER (ORDER BY n, e.key) AS 番, n, 工程, e.value ->> '項目' AS 名, e.value ->> '何に使うか' AS 文, e.value ->> '出どころの区分' AS 種 FROM 工程, 中身, json_each(j -> 工程 -> '項目') e WHERE 中身.名 = 'シナリオに要る情報の項目';
CREATE TABLE 決め AS SELECT row_number() OVER (ORDER BY n, e.key) AS 番, n, 工程, e.value ->> '決めごと' AS 名, e.value -> '既定' AS 既定, e.value -> '選べる値' AS 値 FROM 工程, 中身, json_each(j -> 工程) e WHERE 中身.名 = 'テストの決めごと';
-- 同じ使いみちの文は 1 件だけが持ち、求める情報の項目は、その番号で指す。行は、文がある元のファイルの行
CREATE TABLE 使いみち AS SELECT row_number() OVER (ORDER BY min(番)) AS 番, 文, (SELECT min(l.key) + 1 FROM 元, json_each(分ける(全文(道), '\n')) l WHERE 元.名 = 'シナリオに要る情報の項目' AND instr(l.value, json_quote(文))) AS 行 FROM 項目 GROUP BY 文;
CREATE TABLE 種類 AS SELECT min(番) AS 番, 種 FROM 項目 GROUP BY 種;
CREATE VIEW 表示(j) AS SELECT j FROM 中身 WHERE 名 = '表示の名前';
CREATE TABLE 言葉 AS SELECT json_object('工程', json((SELECT json_group_array(工程 ORDER BY n) FROM 工程)),
  '求める情報', json((SELECT json_group_object(工程, json(a)) FROM (SELECT 工程, (SELECT json_group_array(json_object('識別', 工程 || '/' || NFC(trim(名)), '番号', printf('I%03d', 項目.番), '名前', 名, '表示の名前', (SELECT value FROM 表示, json_each(j, '$.求める情報') WHERE key = 名), '使いみちの番号', printf('U%03d', u.番)) ORDER BY 項目.番) FROM 項目 JOIN 使いみち u USING (文) WHERE 項目.n = 工程.n) AS a FROM 工程 ORDER BY n))),
  '使いみちの文', json((SELECT json_group_array(json_object('識別', '使いみち/' || substr(sha256(NFC(文)), 1, 12), '番号', printf('U%03d', 番), '文', 文, 'ファイル', 名前(シ) || '/' || 置き場 || '/' || 名 || '.json', '行', 行) ORDER BY 番) FROM 使いみち, 元, 所 WHERE 名 = 'シナリオに要る情報の項目')),
  '決めごと', json((SELECT json_group_object(工程, json(a)) FROM (SELECT 工程, (SELECT json_group_array(json_object('識別', 工程 || '/' || NFC(trim(名)), '番号', printf('R%03d', 番), '名前', 名, '既定', json(既定), '選べる値', json(値)) ORDER BY 番) FROM 決め WHERE 決め.n = 工程.n) AS a FROM 工程 ORDER BY n))),
  '決めごとの取得元', iif(EXISTS(SELECT 1 FROM 元 WHERE 名 = 'テストの決めごと'), 'テストの決めごと.json', 'なし'),
  '資料の種類', json((SELECT json_group_array(種 ORDER BY 番) FROM 種類)),
  'チャットで渡す情報', json((SELECT json_group_array(json_patch(json_object('識別', 'チャット/' || NFC(trim(value ->> '情報')), '番号', printf('C%03d', key + 1)), value) ORDER BY key) FROM 表示, json_each(j, '$.チャットで渡す情報')))) AS w;
-- 形のファイルの選択肢。値がないときは、空でない文字列とする
CREATE VIEW 選び(欄, 工程, 値) AS SELECT '情報', 工程, json_group_array(DISTINCT 名 ORDER BY 番) FROM 項目 GROUP BY 工程 UNION ALL SELECT '決めごと', 工程, json_group_array(DISTINCT 名 ORDER BY 番) FROM 決め GROUP BY 工程
  UNION ALL SELECT '決め', 工程, json_group_array(v ORDER BY i) FROM (SELECT 工程, value AS v, min(番 * 100 + key) AS i FROM 決め, json_each(値) GROUP BY 工程, value) GROUP BY 工程 UNION ALL SELECT '種類', NULL, json_group_array(種 ORDER BY 番) FROM 種類 UNION ALL SELECT '工程', NULL, json_group_array(工程 ORDER BY n) FROM 工程;
CREATE TABLE 欄の形 AS SELECT 欄, 工程, json_object('enum', json(値)) AS 形 FROM 選び WHERE 工程 IS NOT NULL OR 欄 IN ('種類', '工程')
  UNION ALL SELECT 欄, '全部', json_object('enum', json((SELECT json_group_array(value ORDER BY i) FROM (SELECT e.value, min(n * 1000 + e.key) AS i FROM 選び s JOIN 工程 USING (工程), json_each(s.値) e WHERE s.欄 = 選び.欄 GROUP BY e.value)))) FROM 選び WHERE 工程 IS NOT NULL GROUP BY 欄;
INSERT INTO 欄の形 SELECT c, p, '{"type":"string","minLength":1}' FROM (SELECT '決めごと' AS c UNION ALL SELECT '決め'), (SELECT 工程 AS p FROM 工程 UNION ALL SELECT '全部') WHERE NOT EXISTS(SELECT 1 FROM 欄の形 k WHERE k.欄 = c AND k.工程 = p);
CREATE TABLE 先 AS SELECT 1 AS n, 自 || '/assets/言葉の一覧.json' AS 道, NULL AS 前 FROM 所 UNION ALL SELECT n, 自 || '/references/' || f || '.schema.json', 読み解く(全文(自 || '/references/' || f || '.schema.json')) FROM 所, (SELECT 2 AS n, '入力の定義' AS f UNION ALL SELECT 3, '直し');
CREATE TABLE 替える AS SELECT n, row_number() OVER (PARTITION BY n) AS i, 場所, 形 FROM (
  SELECT 2 AS n, '$.properties.チャットで渡す情報.items.properties.情報' AS 場所, json_object('enum', json((SELECT json_group_array(DISTINCT value ->> '情報' ORDER BY key) FROM 表示, json_each(j, '$.チャットで渡す情報')))) AS 形
  UNION ALL SELECT 2, '$.properties.資料のフォルダ.properties', json_group_object(種, json('{"type":"string","minLength":1}') ORDER BY 番) FROM 種類
  UNION ALL SELECT 2, '$.properties.' || iif(欄 = '情報', '資料との対応', 'テストの決めごと') || '.properties.' || 工程 || '.items.properties.' || iif(欄 = '決め', '値', 欄), 形 FROM 欄の形 WHERE 工程 <> '全部'
  UNION ALL SELECT 2, '$.properties.資料との対応.properties.' || 工程.工程 || '.items.properties.資料.items.properties.種類', 形 FROM 欄の形, 工程 WHERE 欄 = '種類'
  -- 種類を消す直しは、受け付けない種類の名前も消せるように、名前を限らない
  UNION ALL SELECT 3, '$.items.oneOf[' || o.key || '].properties.' || p.key || iif(p.value ->> 'anyOf' IS NULL, '', '.anyOf[1]'), 形 FROM 先, json_each(前, '$.items.oneOf') o, json_each(o.value, '$.properties') p JOIN 欄の形 ON 欄 = p.key AND ifnull(工程, '全部') = '全部' WHERE 先.n = 3 AND o.value ->> '$.properties.直し.const' <> '種類を消す');
CREATE TABLE 作る AS WITH RECURSIVE 順(n, i, j) AS (SELECT n, 0, 前 FROM 先 WHERE n > 1 UNION ALL SELECT 順.n, 順.i + 1, json_set(順.j, 場所, json(形)) FROM 順 JOIN 替える ON 替える.n = 順.n AND 替える.i = 順.i + 1)
  SELECT 先.n, 道, CASE 先.n WHEN 1 THEN (SELECT w FROM 言葉) ELSE (SELECT j FROM 順 WHERE 順.n = 先.n ORDER BY i DESC LIMIT 1) END AS j FROM 先;
CREATE VIEW 比べる AS SELECT 1 FROM 値 WHERE 名前 = 'すること' AND 値 = '比べる';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数の誤り: ' || 値, '[シナリオ:=<フォルダ>] [すること:=比べる] の形で実行する', 2 FROM 値 WHERE 名前 NOT IN ('スキルのフォルダ', 'シナリオ', 'すること') OR 名前 = 'すること' AND 値 <> '比べる'
  UNION ALL SELECT シ, '「シナリオに要る情報の項目.json」が、' || 名前(シ) || ' の assets/ にも references/ にも無い', 'シナリオのスキル designing-business-flow-test-scenarios を入れ直して、もう一度実行する', 2 FROM 所 WHERE NOT EXISTS(SELECT 1 FROM 元 WHERE 名 = 'シナリオに要る情報の項目')
  UNION ALL SELECT * FROM (SELECT 道, 名 || '.json が形に合わない: ' || (SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(形, '$.lines')), iif(名 = '表示の名前', 'assets/表示の名前.json を、外れのとおりに直す', 'シナリオのスキルのフォルダを確かめて、もう一度実行する'), iif(名 = '表示の名前' AND 形 ->> 'code' = 1, 1, 2) AS e FROM 元 WHERE 形 ->> 'code' <> 0 ORDER BY e DESC)
  UNION ALL SELECT '表示の名前', '表示の名前が無い項目があるので、一覧を作らない: ' || group_concat(名, '、' ORDER BY 番), 'assets/表示の名前.json に、この名前を追加する', 1 FROM 項目, 表示 WHERE 名 NOT IN (SELECT key FROM json_each(j, '$.求める情報')) HAVING count(*) > 0
  UNION ALL SELECT '使いみちの文', '使いみちの文が、元のファイルの 1 行に見つからない: ' || 文, 'シナリオのスキルの、情報の項目の JSON を確かめる', 1 FROM 使いみち WHERE 行 IS NULL
  UNION ALL SELECT '形のファイル', group_concat(名前(道), '、' ORDER BY n) || ' がないか、JSON として読めない', 'スキルを入れ直してから、もう一度実行する', 1 FROM 先 WHERE n > 1 AND ifnull(json_type(前), '') <> 'object' HAVING count(*) > 0
  UNION ALL SELECT '食い違い', group_concat(名前(道), '、' ORDER BY n) || ' が、シナリオのスキルと食い違う', 'すること:=比べる を付けずに実行して作り直す', 1 FROM 作る WHERE EXISTS(SELECT 1 FROM 比べる) AND 読み解く(全文(道)) IS NOT json(j) HAVING count(*) > 0;
-- 元のファイルの置き場は、前の版のシナリオのスキルでは違うが、画面と定義に使う言葉は変わらないので、比べない
CREATE VIEW 知らせ(文) AS WITH 比べ(a) AS (SELECT w FROM 言葉 UNION ALL SELECT 読み解く(全文(道)) FROM 先 WHERE n = 1) SELECT '確かめていない: 言葉の一覧が、隣のシナリオのスキルと食い違う。node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/言葉の一覧.sql で作り直す'
  WHERE (SELECT count(DISTINCT json_set(a, '$.使いみちの文', json((SELECT json_group_array(json_remove(value, '$.ファイル') ORDER BY key) FROM json_each(a, '$.使いみちの文'))))) FROM 比べ) <> 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '書く', json_group_array(json_patch(json_object('先', 道, 'json', json(j)), iif(n = 1, '{"形":"../references/言葉の一覧.schema.json"}', '{}')) ORDER BY n) FROM 作る WHERE NOT EXISTS(SELECT 1 FROM 比べる)
  UNION ALL SELECT '形の外れ', '{"理由":"作った言葉の一覧が形に合わないので、書かない({件数} 件。{最初})","次":"シナリオのスキルの、情報の項目と決めごとの JSON を確かめる","終了":1}'
  -- 改行や引用符を持つ文は、JSON の行の字と違うので、つながりの確かめで見つからない
  UNION ALL SELECT '後で中止', json_object('理由', '書いた言葉の一覧の使いみちの文が、元のファイルの行の字と違う: ' || group_concat(文, ' / ' ORDER BY 番), '次', 'シナリオのスキルの、情報の項目の JSON の文から、改行と引用符を除く', '終了', 1) FROM 使いみち WHERE json_quote(文) <> '"' || 文 || '"' AND NOT EXISTS(SELECT 1 FROM 比べる) HAVING count(*) > 0
  UNION ALL SELECT '表示', json_array(iif(EXISTS(SELECT 1 FROM 比べる), '言葉の一覧と形のファイルは、シナリオのスキルと同じ', '書いた: ' || group_concat(道, '、' ORDER BY n) || '(決めごとの取得元: ' || (SELECT w ->> '決めごとの取得元' FROM 言葉) || ')')) FROM 作る;
