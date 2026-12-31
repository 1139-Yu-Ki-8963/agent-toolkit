-- 目的: 終わりの条件 9(秘密の値)の材料。secrets/ の 2 つのファイルの形の外れ(表 値_外れ)と、_ID と _PASSWORD の 6 文字以上の値を持つファイル(表 値_当たり)を作る。共通の 決まり/秘密.sql、決まり/秘密の当たり.sql、決まり/終わりの材料.sql のあとに流す。合否は 決まり/終わりの条件.sql が決める
-- 利用者は、名前が英大文字と数字と _ だけの全員(3 行がそろわない利用者を含む)。値と当たった字は、値_外れ と 値_当たり に入れない。元のテストケースの JSON(表 終_本 の p。実のパスで比べる)は探さない
CREATE TABLE 値_人 AS SELECT row_number() OVER (ORDER BY n, 名) - 1 AS i, 'secrets/' || file AS 所, n, 名, name, ifnull(id, '') AS id, ifnull(role, '') AS role, ifnull(password, '') AS password FROM 秘_全員 WHERE 名 NOT GLOB '*[^A-Z0-9_]*';
CREATE TABLE 値_外れ AS SELECT row_number() OVER (ORDER BY 大, i, 小) AS 順, 文 FROM (
  SELECT 0 AS 大, n * 100000 + i AS i, 0 AS 小, 'secrets/' || f || ': 変数 ' || 変数 || ' が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない' AS 文 FROM 秘_変数 WHERE NOT 変数 REGEXP '^E2E_USER_[A-Z0-9_]+_(ID|ROLE|PASSWORD)$'
  UNION ALL SELECT 1, i, 0, '利用者 ' || 名 || ': secrets/users.env と ' || 所 || ' の両方にある(1 つのファイルだけに置く)' FROM 値_人 WHERE n = 1 AND 名 IN (SELECT 名 FROM 値_人 WHERE n = 0)
  UNION ALL SELECT 1, i, k.o, 所 || ': 利用者 ' || 名 || ' の E2E_USER_' || 名 || '_' || k.欄 || ' がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)' FROM 値_人, (SELECT 1 AS o, 'ID' AS 欄 UNION ALL SELECT 2, 'ROLE' UNION ALL SELECT 3, 'PASSWORD') k WHERE CASE k.o WHEN 1 THEN id WHEN 2 THEN role ELSE password END = ''
  UNION ALL SELECT 1, i, 4, 所 || ': 利用者 ' || 名 || ' のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)' FROM 値_人 WHERE password <> '' AND length(password) + json_array_length(分ける(password, '[\u{10000}-\u{10FFFF}]')) - 1 < 6
  UNION ALL SELECT 1, i, 5, 所 || ': 追加した利用者 ' || 名 || ' の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない' FROM 値_人 WHERE n = 1 AND (substr(名, 1, 4) <> 'E2E_' OR id <> '' AND substr(id, 1, 4) <> 'e2e-'));
CREATE TABLE 値_値 AS SELECT DISTINCT v, id, role FROM (SELECT iif(id = name, '', id) AS v, id, role FROM 値_人 UNION ALL SELECT password, id, role FROM 値_人) WHERE length(v) + json_array_length(分ける(v, '[\u{10000}-\u{10FFFF}]')) - 1 >= 6;
CREATE TABLE 値_当たり AS SELECT 順, 道, (SELECT count(DISTINCT v) FROM 値_値 WHERE instr(replace(replace(t, iif(id <> v AND instr(id, v), id, ''), ''), iif(role <> v AND instr(role, v), role, ''), ''), v)) AS 種類
  FROM (SELECT 順, 道, 全文(道) AS t FROM 秘_探す先 WHERE ifnull(実体(道), 解く(道)) IS NOT (SELECT ifnull(実体(p), 解く(p)) FROM 終_本)) WHERE t IS NOT NULL;
