-- 目的: secrets/ の 2 つのファイルの _ID と _PASSWORD の 6 文字以上の値を持つファイルを、表 秘_当たり(順, 道, 種類)にする。種類は、当たった値の種類の数。値と当たった字は、この表に入れない。決まり/秘密.sql のあとに流す
-- 探す先: いまのフォルダの info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/(node_modules、.npm-cache、.git、sessions と、10 MB 以上のファイルを除く)。値 引数 の 0 番目(確かめ secrets)のテストケースの JSON だけを外す
-- 名前と同じ ID は出してよい字なので除く。同じ利用者の ID と _ROLE の字の中の一致は数えない
CREATE TABLE 秘_値 AS SELECT DISTINCT v, id, role FROM (SELECT iif(id = name, '', id) AS v, id, role FROM 秘_人 UNION ALL SELECT password, id, role FROM 秘_人) WHERE length(v) + json_array_length(分ける(v, '[\u{10000}-\u{10FFFF}]')) - 1 >= 6;
CREATE TABLE 秘_探す先 AS WITH RECURSIVE w(順, 道) AS (
    SELECT printf('%04d', key), value FROM json_each('["info","lib","cases","reports","e2e.config.ts","work/.e2e/try-files"]')
    UNION ALL SELECT w.順 || printf('%06d', e.key), 道(w.道, e.value) FROM w, json_each(iif(フォルダか(w.道) AND NOT w.道 REGEXP '(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$', 一覧(w.道, 0), '[]')) e)
  SELECT 順, 道 FROM w WHERE 在るか(道) AND NOT フォルダか(道) AND 大きさ(道) < 10000000 AND 実体(道) IS NOT (SELECT ifnull(実体(nullif(v.値 ->> 0, '')), 解く(nullif(v.値 ->> 0, ''))) FROM 値 v, 値 c WHERE v.名前 = '引数' AND c.名前 = '確かめ' AND c.値 = 'secrets');
CREATE TABLE 秘_当たり AS SELECT 順, 道, (SELECT count(DISTINCT v) FROM 秘_値 WHERE instr(replace(replace(t, iif(id <> v AND instr(id, v), id, ''), ''), iif(role <> v AND instr(role, v), role, ''), ''), v)) AS 種類 FROM (SELECT 順, 道, 全文(道) AS t FROM 秘_探す先) WHERE t IS NOT NULL;
