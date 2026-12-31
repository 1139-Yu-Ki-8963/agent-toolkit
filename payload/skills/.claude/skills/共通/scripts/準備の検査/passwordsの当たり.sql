-- passwords.sql の「先に」(決まり/秘密.sql のあと): パスワードの値を含む場所を、表 パスワードの当たり(順, 変数, 場所)にする。値と当たった字は、この表に入れない。合否は passwords.sql が決める
-- 場所は、利用者の名前と _ROLE、lib/ と cases/ の下の *.e2e.ts のテストの題名、準備情報のすべての文字の値の順
CREATE TABLE 秘_準備 AS SELECT 読み解く(全文((SELECT nullif(値 ->> 0, '') FROM 値 WHERE 名前 = '引数'))) AS j;
CREATE TABLE 秘_場所(順 INTEGER PRIMARY KEY, 場所 TEXT, 字 TEXT, 題名 INTEGER);
INSERT INTO 秘_場所(場所, 字, 題名) SELECT 場所, 字, 0 FROM (SELECT i, 0 AS k, file || ' の ' || 名 || ' の利用者の名前' AS 場所, name AS 字 FROM 秘_人
  UNION ALL SELECT i, 1, file || ' の ' || 名 || ' の _ROLE', role FROM 秘_人 WHERE role <> '') ORDER BY i, k;
INSERT INTO 秘_場所(場所, 字, 題名) SELECT 道 || ':' || (t.value ->> 0) || ' のテストの題名', t.value ->> 1, 1
  FROM (SELECT d.key AS d, d.value || '/' || f.value AS 道 FROM json_each('["lib","cases"]') d, json_each(一覧(d.value, 1)) f), json_each(題名(道)) t
  WHERE 道 REGEXP '\.e2e\.ts$' AND ファイルか(道) AND 大きさ(道) < 10000000 AND NOT 親(道) REGEXP '(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$' ORDER BY d, replace(道, '/', char(1)), t.key;
INSERT INTO 秘_場所(場所, 字, 題名) WITH RECURSIVE w(順, 道, 型, v) AS (
    SELECT '', '$', json_type(j), iif(json_type(j) IN ('object', 'array'), j, j ->> '$') FROM 秘_準備 WHERE j IS NOT NULL
    UNION ALL SELECT w.順 || printf('%08d', e.id), w.道 || iif(w.型 = 'array', '[' || e.key || ']', '.' || e.key), e.type, e.value FROM w, json_each(iif(w.型 IN ('object', 'array'), w.v, '[]')) e)
  SELECT '準備情報の文字 ' || 道, v, 0 FROM w WHERE 型 = 'text' AND v <> '' ORDER BY 順;
CREATE TABLE パスワードの当たり AS SELECT h.i * 1000000 + s.順 AS 順, 'E2E_USER_' || h.名 || '_PASSWORD' AS 変数, s.場所 AS 場所 FROM 秘_人 h, 秘_場所 s WHERE h.password <> ''
  AND instr(iif(s.題名, s.字, replace(replace(s.字, iif(h.id <> h.password AND instr(h.id, h.password), h.id, ''), ''), iif(h.role <> h.password AND instr(h.role, h.password), h.role, ''), '')), h.password);
