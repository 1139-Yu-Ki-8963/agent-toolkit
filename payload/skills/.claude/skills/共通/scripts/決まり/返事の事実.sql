-- 目的: 返事の文を 決まり/返事を読む.sql に渡し、直す番号(重なりを除く)、直さない番号と理由、案、値を、決まり/承認を選ぶ.sql の got と同じ形にそろえる
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/返事の事実.sql", "渡す": {"reply": <返事の全文>, "version": <一覧の版>}}
-- 出力: got は 決まり/返事を読む.sql の 答え の fix(番号の配列)、skip([番号, 理由] の配列)、plans と values(番号の字ごとの値)を持つ
-- NUL は SQL の字の終わりになるので、JSON の字のまま、文にない私用領域の字に替えて渡し、答えの中で戻す。\\ は先に別の字に避け、\u0000 の字そのものを替えない
CREATE TABLE 入 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'reply') AS 文, ifnull((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'version'), '') AS 版;
CREATE TABLE 空き AS WITH RECURSIVE c(n, k) AS (SELECT 57344, 0 UNION ALL SELECT n + 1, k + (instr((SELECT 文 FROM 入), char(n)) = 0) FROM c WHERE k < 2 AND n < 63743)
  SELECT char(n - 1) AS 字, k FROM c WHERE k > 0;
CREATE TABLE 替え AS SELECT (SELECT 字 FROM 空き WHERE k = 1 LIMIT 1) AS 避け, (SELECT 字 FROM 空き WHERE k = 2 LIMIT 1) AS nul;
CREATE TABLE 答 AS SELECT replace(決まりの結果(道(道(スキルのフォルダ(), '..'), '共通/scripts/決まり/返事を読む.sql'),
    json_object('返事', json_object('中身', json_object('文', json(replace(replace(replace(文, '\\', 避け), '\u0000', nul), 避け, '\\')), '版', 版))), NULL) -> '$."出す物"."答え"', nul, '\u0000') AS j
  FROM 入, 替え;
CREATE TABLE 直す AS SELECT e.value AS n, min(e.key) AS o FROM 答, json_each(答.j, '$.fix') e GROUP BY e.value;
-- 同じ番号の直さない指定は、理由は後ろ、並びは初めの位置
CREATE TABLE 直さない AS SELECT key AS o, value -> '$[0]' AS n, value AS 件 FROM 答, json_each(答.j, '$.skip');
CREATE VIEW 直さない1 AS SELECT min(o) AS o, (SELECT 件 FROM 直さない b WHERE b.n = a.n ORDER BY o DESC LIMIT 1) AS 件 FROM 直さない a GROUP BY n;
CREATE VIEW 欄(名, n, x) AS SELECT f.value, p.value ->> '$[0]', p.value -> '$[1]' FROM 答, json_each(json_array('plans', 'values')) f, json_each(答.j, '$.' || f.value) p
  WHERE p.key = (SELECT max(q.key) FROM json_each(答.j, '$.' || f.value) q WHERE q.value ->> '$[0]' IS p.value ->> '$[0]');
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'got', json_set(j,
  '$.fix', json((SELECT json_group_array(n ORDER BY o) FROM 直す)),
  '$.skip', json((SELECT json_group_array(json(件) ORDER BY o) FROM 直さない1)),
  '$.plans', json((SELECT json_group_object(n, json(x)) FROM 欄 WHERE 名 = 'plans')),
  '$.values', json((SELECT json_group_object(n, json(x)) FROM 欄 WHERE 名 = 'values'))) FROM 答;
