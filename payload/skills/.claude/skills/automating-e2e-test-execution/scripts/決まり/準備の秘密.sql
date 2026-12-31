-- 目的: 準備の検査 9(秘密の値)の材料。secrets/ の形の外れの文、秘密の値を持つファイルと種類の数、パスワードの値を含む場所の番号を返す。値と当たった字は返さない。合否は 決まり/準備の検査.sql が決める
-- 先に: ../../../共通/scripts/決まり/秘密.sql
-- 先に: 準備の秘密の元.sql
-- 先に: 秘密の値.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 題名は字のまま探し、ほかの場所は、同じ利用者の ID と _ROLE の字の中の一致を除いて探す
CREATE TABLE 秘_場所 AS SELECT p.key AS k, p.value ->> '$[0]' AS 字, p.value ->> '$[1]' AS 題 FROM ファイル, json_each(中身, '$."場所"') p WHERE 名前 = '秘の材料';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '形の外れ', (SELECT json_group_array(文 ORDER BY 順) FROM 値_外れ)
  UNION ALL SELECT '当たり', (SELECT json_group_array(json_object('ファイル', 道, '種類', 種類) ORDER BY 順) FROM 値_当たり WHERE 種類 > 0)
  UNION ALL SELECT '含む', (SELECT json_group_array(json_array(i, k) ORDER BY i, k) FROM 値_人, 秘_場所 WHERE password <> ''
    AND instr(iif(題, 字, replace(replace(字, iif(id <> password AND instr(id, password), id, ''), ''), iif(role <> password AND instr(role, password), role, ''), '')), password));
