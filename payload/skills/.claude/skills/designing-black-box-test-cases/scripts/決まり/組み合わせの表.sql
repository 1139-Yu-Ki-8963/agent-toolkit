-- 2 つの因子の値の組のすべてを、少なくとも 1 回覆う行の並び(オールペア法)を、Markdown の表で出す
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/組み合わせの表.sql" 元:='<JSON>' か 入力=<JSON のファイル>(JSON の形: {"parameters": {"<因子の名前>": ["<水準>", …], …}})
-- 終了: 0 は表を出した。2 は入力の誤り
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 入(j TEXT, 有る);
INSERT INTO 入 SELECT coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '入力'), (SELECT 読み解く(値) FROM 値 WHERE 名前 = '元')), EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('入力のパス', '元'));
CREATE TABLE 因0 AS SELECT key AS 名, value AS v, type AS t, id, CASE WHEN CAST(CAST(key AS INTEGER) AS TEXT) = key AND CAST(key AS INTEGER) >= 0 THEN CAST(key AS INTEGER) END AS 数の名
  FROM 入, json_each(CASE WHEN json_valid(入.j) AND json_type(入.j, '$.parameters') = 'object' THEN 入.j ELSE '{"parameters":{}}' END, '$.parameters');
-- 因子の順は、数だけの名前を小さい順に先に置き、ほかは書いた順
CREATE TABLE 因 AS SELECT row_number() OVER (ORDER BY 数の名 IS NULL, 数の名, 初) - 1 AS i, 名, v, t FROM (SELECT g.名, a.v, a.t, g.数の名, g.初 FROM
  (SELECT 名, max(数の名) AS 数の名, min(id) AS 初, max(id) AS 後 FROM 因0 GROUP BY 名) g JOIN 因0 a ON a.名 = g.名 AND a.id = g.後);
CREATE TABLE 水 AS SELECT 因.i, CAST(x.key AS INTEGER) AS a, CASE x.type WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' WHEN 'object' THEN '[object Object]'
    WHEN 'array' THEN coalesce((SELECT group_concat(coalesce(y.value, ''), ',' ORDER BY CAST(y.key AS INTEGER)) FROM json_each(x.value) y), '') ELSE CAST(x.value AS TEXT) END AS s
  FROM 因, json_each(CASE WHEN 因.t = 'array' THEN 因.v ELSE '[]' END) x;
CREATE INDEX 水の順 ON 水(i, a);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, '入力の誤り: ' || 理由, NULL, 2 FROM (
  SELECT 0 AS o, '引数' AS 場所, '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/組み合わせの表.sql" 元:=''<JSON>'' か 入力=<JSON のファイル>' AS 理由 FROM 入 WHERE NOT 有る
  UNION ALL SELECT 1, パス.値, CASE WHEN 誤.値 GLOB 'E[A-Z]*:*' THEN パス.値 || ' を読めない(' || substr(誤.値, 1, instr(誤.値, ':') - 1) || ')' ELSE 'JSON として読めない(' || 誤.値 || ')' END FROM 値 パス, 値 誤 WHERE パス.名前 = '入力のパス' AND 誤.名前 = '入力の誤り'
  UNION ALL SELECT 2, '元', 'JSON として読めない' || coalesce('(' || 字のJSONの誤り((SELECT 値 FROM 値 WHERE 名前 = '元')) || ')', '') FROM 入 WHERE 有る AND j IS NULL
  UNION ALL SELECT 3, '元', '入力は {"parameters": {"因子の名前": ["水準", ...]}} の形にする' FROM 入 WHERE j IS NOT NULL AND coalesce(json_type(j, '$.parameters'), '') <> 'object'
  UNION ALL SELECT 4, '元', '因子は 2 つ以上にする' FROM 入 WHERE j IS NOT NULL AND (SELECT count(*) FROM 因) < 2
  UNION ALL SELECT 10 + i * 2, 名, '因子「' || 名 || '」の水準は、1 つ以上の値を持つ配列にする' FROM 因 WHERE t <> 'array' OR json_array_length(v) = 0
  UNION ALL SELECT 11 + i * 2, 名, '因子「' || 名 || '」に、同じ水準 ' || json_quote((SELECT s FROM 水 x WHERE x.i = 因.i AND EXISTS (SELECT 1 FROM 水 y WHERE y.i = x.i AND y.s = x.s AND y.a < x.a) ORDER BY x.a LIMIT 1)) || ' が 2 つ以上ある。水準は、因子の中で 1 回ずつにする'
    FROM 因 WHERE EXISTS (SELECT 1 FROM 水 x WHERE x.i = 因.i GROUP BY x.s HAVING count(*) > 1)
) ORDER BY o;

CREATE TABLE よい AS SELECT 1 AS y WHERE NOT EXISTS (SELECT 1 FROM 問題);
CREATE TABLE 数 AS SELECT (SELECT count(*) FROM 因) AS 因数;
-- 覆う組に、因子の番号、水準の番号の順で番号を付ける。need の字の k 番目が、番号 k の組がまだ覆えていないかを持つ
CREATE TABLE 対 AS SELECT row_number() OVER (ORDER BY x.i, y.i, x.a, y.a) AS idx, x.i AS i, y.i AS j, x.a AS a, y.a AS b FROM よい, 水 x JOIN 水 y ON y.i > x.i;
CREATE TABLE 組 AS SELECT i, j, min(idx) - 1 AS base, max(b) + 1 AS nj FROM 対 GROUP BY i, j;
CREATE INDEX 組の前 ON 組(i);
CREATE INDEX 組の後 ON 組(j);
-- 1 段ごとに、行の k 番目の因子の水準を決める。全部決まったら、その行が覆う組を need から消して、次の行を、覆えていない先頭の組から始める
CREATE TABLE 段 AS WITH RECURSIVE r(n, need, 行, k) AS (
  SELECT 0, coalesce((SELECT group_concat('1', '') FROM 対), ''), NULL, 0 FROM よい
  UNION ALL SELECT n + 1,
    CASE WHEN 行 IS NOT NULL AND k = 因数 THEN (SELECT group_concat(CASE WHEN r.行 ->> ('$[' || p.i || ']') = p.a AND r.行 ->> ('$[' || p.j || ']') = p.b THEN '0' ELSE substr(r.need, p.idx, 1) END, '' ORDER BY p.idx) FROM 対 p) ELSE need END,
    CASE WHEN 行 IS NULL THEN (SELECT (SELECT json_group_array(CASE f.i WHEN p.i THEN p.a WHEN p.j THEN p.b ELSE -1 END ORDER BY f.i) FROM 因 f) FROM 対 p WHERE p.idx = instr(r.need, '1'))
      WHEN k = 因数 THEN NULL
      WHEN 行 ->> ('$[' || k || ']') = -1 THEN json_set(行, '$[' || k || ']', (SELECT 999999 - max(
          ((SELECT count(*) FROM 組 g WHERE g.j = r.k AND r.行 ->> ('$[' || g.i || ']') >= 0 AND substr(r.need, g.base + (r.行 ->> ('$[' || g.i || ']')) * g.nj + v.a + 1, 1) = '1')
          + (SELECT count(*) FROM 組 g WHERE g.i = r.k AND r.行 ->> ('$[' || g.j || ']') >= 0 AND substr(r.need, g.base + v.a * g.nj + (r.行 ->> ('$[' || g.j || ']')) + 1, 1) = '1')) * 1000000 + 999999 - v.a) % 1000000 FROM 水 v WHERE v.i = r.k))
      ELSE 行 END,
    CASE WHEN 行 IS NULL OR k = 因数 THEN 0 ELSE k + 1 END
  FROM r, 数 WHERE 行 IS NOT NULL OR instr(need, '1') > 0)
  SELECT n, 行 FROM r, 数 WHERE 行 IS NOT NULL AND k = 因数;
CREATE VIEW 字(i, a, s) AS SELECT i, a, replace(replace(s, '|', '\|'), char(10), ' ') FROM 水;
CREATE TABLE 出(o INTEGER, s TEXT);
INSERT INTO 出 SELECT 0, '| No. | ' || (SELECT group_concat(replace(replace(名, '|', '\|'), char(10), ' '), ' | ' ORDER BY i) FROM 因) || ' |' FROM よい;
INSERT INTO 出 SELECT 1, '|---|' || (SELECT group_concat('---|', '') FROM 因) FROM よい;
INSERT INTO 出 SELECT 1 + no, '| ' || no || ' | ' || (SELECT group_concat(v.s, ' | ' ORDER BY f.i) FROM 因 f JOIN 字 v ON v.i = f.i AND v.a = x.行 ->> ('$[' || f.i || ']')) || ' |'
  FROM (SELECT row_number() OVER (ORDER BY n) AS no, 行 FROM 段) x;
INSERT INTO 出 SELECT 1000000000, '' FROM よい;
INSERT INTO 出 SELECT 1000000001, '組み合わせ: ' || (SELECT count(*) FROM 段) || ' 件(すべての組み合わせは ' || (WITH RECURSIVE m(i, x) AS (SELECT 0, 1 UNION ALL SELECT i + 1, x * (SELECT count(*) FROM 水 WHERE 水.i = m.i) FROM m, 数 WHERE i < 因数) SELECT x FROM m ORDER BY i DESC LIMIT 1) || ' 件)' FROM よい;
INSERT INTO 出 SELECT 1000000002, 'すべての 2 つの因子の値の組を、少なくとも 1 回覆っている。' FROM よい;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(s ORDER BY o) FROM 出;
