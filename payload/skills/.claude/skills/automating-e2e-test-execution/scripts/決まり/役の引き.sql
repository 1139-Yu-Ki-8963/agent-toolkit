-- 行ごとの「役」(呼び名に当たる役割と利用者の人数)と「許す呼び名」を出す(step 2-10 と 3-14 の材料)
-- 入力: 役の元(中身 = { 行: 行ごとの呼び名の配列, 役: 利用者の _ROLE の字の配列, 対応: [[呼び名, [役割, …]], …] })。e2e-facts.mjs の caseFacts が、決まり/行の材料.sql のあとに judgeSync で流す。ID とパスワードは渡さない
-- 引き方は test-cases.mjs の rolesForName と同じ: (1) 役割の名前が呼び名と同じ利用者、(2) 対応で引いた役割の利用者、(3)「A か B」の呼び名を分けた役割。分け方は splitNameByKa と同じ
-- 終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '役の元';
CREATE TABLE 行 AS SELECT x.key AS k, x.value AS 名ら FROM a, json_each(j, '$."行"') x;
CREATE TABLE 呼 AS SELECT 行.k, n.key AS i, n.value AS 名 FROM 行, json_each(行.名ら) n;
CREATE TABLE 利 AS SELECT u.value AS 役 FROM a, json_each(j, '$."役"') u;
CREATE TABLE 対応 AS SELECT m.value ->> '$[0]' AS 名, r.key AS o, r.value AS 役 FROM a, json_each(j, '$."対応"') m, json_each(m.value, '$[1]') r;
-- 括弧と鉤括弧の外の「か」で分ける
CREATE TABLE 分 AS WITH RECURSIVE w(名, n, 残, 深, 今, 出) AS (
    SELECT 名, 0, 名 || 'か', 0, '', NULL FROM (SELECT DISTINCT 名 FROM 呼)
    UNION ALL SELECT 名, n + 1, substr(残, 2), 深 + CASE WHEN instr('(（「', substr(残, 1, 1)) THEN 1 WHEN instr(')）」', substr(残, 1, 1)) AND 深 > 0 THEN -1 ELSE 0 END,
      iif(substr(残, 1, 1) = 'か' AND 深 = 0, '', 今 || iif(length(残) = 1, '', substr(残, 1, 1))), iif(length(残) = 1 OR substr(残, 1, 1) = 'か' AND 深 = 0, 今, NULL) FROM w WHERE 残 <> '')
  SELECT 名, row_number() OVER (PARTITION BY 名 ORDER BY n) - 1 AS p, 刈る(出) AS 語 FROM w WHERE 刈る(出) <> '';
-- 語ごとの引き方。種 1 は役割の名前がそのまま当たる、2 は対応の役割のどれかに利用者がいる、0 はどちらでもない
CREATE TABLE 引き AS SELECT 語, CASE WHEN 語 IN (SELECT 役 FROM 利) THEN 1 WHEN EXISTS (SELECT 1 FROM 対応 t WHERE t.名 = 語 AND t.役 IN (SELECT 役 FROM 利)) THEN 2 ELSE 0 END AS 種 FROM (SELECT 名 AS 語 FROM 呼 UNION SELECT 語 FROM 分);
-- 呼び名のままで引けるときはそれを、引けないときは、2 つ以上に分けた語のどれかが引けるときだけ分けた語を使う
CREATE TABLE 使う AS SELECT n.名, p.p, p.語 FROM (SELECT DISTINCT 名 FROM 呼) n JOIN 引き d ON d.語 = n.名 JOIN 分 p ON p.名 = n.名
    WHERE d.種 = 0 AND (SELECT count(*) FROM 分 WHERE 分.名 = n.名) >= 2 AND EXISTS (SELECT 1 FROM 分 JOIN 引き USING (語) WHERE 分.名 = n.名 AND 種 > 0)
  UNION ALL SELECT n.名, 0, n.名 FROM (SELECT DISTINCT 名 FROM 呼) n JOIN 引き d ON d.語 = n.名
    WHERE d.種 > 0 OR NOT ((SELECT count(*) FROM 分 WHERE 分.名 = n.名) >= 2 AND EXISTS (SELECT 1 FROM 分 JOIN 引き USING (語) WHERE 分.名 = n.名 AND 種 > 0));
CREATE TABLE 役割 AS SELECT u.名, u.p * 100000 AS o, u.語 AS 役 FROM 使う u JOIN 引き USING (語) WHERE 種 < 2
  UNION ALL SELECT u.名, u.p * 100000 + t.o, t.役 FROM 使う u JOIN 引き USING (語) JOIN 対応 t ON t.名 = u.語 WHERE 種 = 2;
CREATE TABLE 引いた AS SELECT 呼.k, 呼.i, 呼.名, (SELECT json_group_array(json_array(役, (SELECT count(*) FROM 利 WHERE 利.役 = r.役)) ORDER BY o) FROM 役割 r WHERE r.名 = 呼.名) AS 役ら FROM 呼;
-- 許す呼び名は、行の呼び名と分けた語、そのあとに引いた役割の名前。同じ字は、先のものを残す
CREATE TABLE 許 AS SELECT k, i * 1000 AS o, 名 AS 字 FROM 呼
  UNION ALL SELECT 呼.k, 呼.i * 1000 + 分.p + 1, 分.語 FROM 呼 JOIN 分 USING (名)
  UNION ALL SELECT 引いた.k, 1000000000 + 引いた.i * 1000 + x.key, x.value ->> '$[0]' FROM 引いた, json_each(引いた.役ら) x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json_object(
    '役', json((SELECT json_group_array(json_array(名, json(役ら)) ORDER BY i) FROM 引いた WHERE 引いた.k = 行.k)),
    '許す呼び名', json((SELECT json_group_array(字 ORDER BY o) FROM (SELECT 字, min(o) AS o FROM 許 WHERE 許.k = 行.k GROUP BY 字)))) ORDER BY k) FROM 行);
