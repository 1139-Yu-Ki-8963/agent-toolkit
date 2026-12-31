-- 目的: 決めた結果の決まりに、元のテストケースの JSON の ID と字、利用者の <名前> と役割の結果を、表 事実(j)で渡す。決まり/秘密.sql のあとに流す
-- 値: 元(JSON の道。任意)と スキルのフォルダ(元を渡すとき)、利用者を調べる(渡すと、欄 secrets を作る)と リポジトリ
-- 元の JSON を読めないか、形が合わないときは、表 元の止め に理由と直し方を入れる。共通の後.sql が、これを読んで止める
CREATE TABLE 元の道 AS SELECT 解く(元) AS 道, 元, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 置き場 FROM 秘_場 WHERE 元 IS NOT NULL;
CREATE TABLE 元の外れ AS SELECT 決まりの結果(道(置き場, 'scripts/shared/テストケース.sql'), json_object('元', json_object('中身', json(j)), '元のパス', json_object('値', 道), 'スキルのフォルダ', json_object('値', 置き場)), 置き場) ->> '$."出す物"."行"[0]' AS 文 FROM 元の道, 秘_元の字 WHERE j IS NOT NULL;
CREATE TABLE 元の止め(理由 TEXT, 直し方 TEXT);
INSERT INTO 元の止め SELECT '呼び出しの誤り: 元の JSON を読めない: ' || 道 || '(' || CASE WHEN 全文(道) IS NULL THEN '読めない: ' || 道
    ELSE 道 || ' を JSON として読めない(' || ifnull((SELECT substr(s, 1, instr(s, ')。直し方: ') - 1) FROM (SELECT substr(t, instr(t, ' を読めない(') + 7) AS s FROM (SELECT 形の外れ(道, 道) ->> '$.lines[0]' AS t))), '') || ')' END || ')', '元の JSON のパスを直して実行し直す' FROM 元の道, 秘_元の字 WHERE j IS NULL;
INSERT INTO 元の止め SELECT '呼び出しの誤り: 元の JSON が、テストケースの JSON の形でない: ' || 道 || '(' || 文 || ')', 'designing-black-box-test-cases で、決まった形のテストケースの JSON に作り直してから実行し直す' FROM 元の道, 元の外れ WHERE 文 IS NOT NULL;
-- secrets/ を読めないまま、利用者がいないと読み違えないため
INSERT INTO 元の止め SELECT '確かめを実行できない(secrets/ のファイルを読めない: ' || 符号 || ')', '引数のパスと、スキルの決まりのファイルと前提ツールを確かめて、もう一度実行する。' FROM 秘_誤り WHERE ifnull(符号, '') <> '' AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '利用者を調べる');
-- 1 件の字は、表の列の字と、JSON の欄の字(空を除く)を「 | 」でつなぐ
CREATE TABLE 元の手順 AS SELECT c.i, row_number() OVER (PARTITION BY c.i ORDER BY s.key) AS n, ifnull(iif(json_type(s.value, '$."手順"') = 'text', s.value ->> '$."手順"'), '') AS 手順, ifnull(iif(json_type(s.value, '$."期待結果"') = 'text', s.value ->> '$."期待結果"'), '') AS 期待
  FROM 秘_件 c, json_each(iif(json_type(c.v, '$."手順"') = 'array', c.v -> '$."手順"', '[]')) s WHERE s.type = 'object';
CREATE TABLE 元の欄 AS SELECT c.i, k.key AS o, ifnull(iif(json_type(c.v, k.value) = 'text', c.v ->> k.value), '') AS 字 FROM 秘_件 c,
  json_each('["$.ID","$.\"対象\"","$.\"テスト観点\"","$.\"確かめること\"","$.\"準備\"","$.\"結果\".\"結果\"","$.\"前提条件\".\"実施する利用者\".\"役割\"","$.\"前提条件\".\"開始する画面\".\"名前\"","$.\"前提条件\".\"開始する画面\".URL","$.\"前提条件\".\"事前のデータ\".\"内容\""]') k;
CREATE TABLE 元の字ら(i INTEGER, o INTEGER, n INTEGER, 字 TEXT);
INSERT INTO 元の字ら SELECT i, CASE o WHEN 4 THEN 7 WHEN 5 THEN 10 ELSE o END, 0, 字 FROM 元の欄 WHERE o < 6;
INSERT INTO 元の字ら SELECT c.i, iif(k.o = 4, 4, 6), 0, ifnull((SELECT group_concat(ifnull(x.value, ''), '、' ORDER BY x.key) FROM json_each(iif(json_type(c.v, k.p) = 'array', c.v -> k.p, '[]')) x), iif(k.o = 4, '', 'なし')) FROM 秘_件 c, (SELECT 4 AS o, '$."テスト技法"' AS p UNION ALL SELECT 6, '$."先に行うテストケース"') k;
INSERT INTO 元の字ら SELECT i, 5, 0, 前提 FROM 秘_前提;
INSERT INTO 元の字ら SELECT c.i, 8, 0, ifnull((SELECT group_concat(n || '. ' || 手順, '<br>' ORDER BY n) FROM 元の手順 s WHERE s.i = c.i), '') FROM 秘_件 c;
INSERT INTO 元の字ら SELECT c.i, 9, 0, ifnull((SELECT group_concat(n || '. ' || 期待, '<br>' ORDER BY n) FROM 元の手順 s WHERE s.i = c.i AND 期待 <> ''), '') FROM 秘_件 c;
INSERT INTO 元の字ら SELECT i, 20 + o, 0, 字 FROM 元の欄 WHERE o >= 6 AND 字 <> '' UNION ALL SELECT i, 30, 0, 字 FROM 元の欄 WHERE o = 4 AND 字 <> '' UNION ALL SELECT i, 31, n * 2, 手順 FROM 元の手順 WHERE 手順 <> '' UNION ALL SELECT i, 31, n * 2 + 1, 期待 FROM 元の手順 WHERE 期待 <> '';
CREATE TABLE 事実(j TEXT);
INSERT INTO 事実 VALUES ('{}');
UPDATE 事実 SET j = json_set(j, '$.ids', json((SELECT json_group_array(字 ORDER BY i) FROM 元の欄 WHERE o = 0)), '$.text', (SELECT ifnull(group_concat(t, char(10) ORDER BY i), '') FROM (SELECT i, group_concat(字, ' | ' ORDER BY o, n) AS t FROM 元の字ら GROUP BY i))) WHERE EXISTS (SELECT 1 FROM 元の道) AND NOT EXISTS (SELECT 1 FROM 元の止め);
UPDATE 事実 SET j = json_set(j, '$.secrets', json((SELECT json_object('users', j -> '$.users', 'generated', j -> '$.generated', 'missingRoles', json(ifnull(j -> '$.missingRoles', '[]')), 'undecidedRoles', json(ifnull(j -> '$.undecidedRoles', '[]'))) FROM 秘_結果))) WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '利用者を調べる');
