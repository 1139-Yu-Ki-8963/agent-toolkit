-- 決まり/check-users-env.sql(見る:=追加)の出力に、追加する利用者の名前(names)のうち generated にない物の欄 missing を足して出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-generated-users.sql status:=<check-users-env の終了コード> found:=<その標準出力> first:=<出力の最初の行> dir:=<e2e のフォルダ> names:=<名前の JSON の配列>
-- 終了: 0 は追加する利用者がすべてあり generated.env の問題がない。5 は足りないか問題がある。2 は確かめられない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 値の(n, v) AS SELECT 名前, 値 FROM 値;
CREATE VIEW 入(f) AS SELECT CASE WHEN (SELECT v FROM 値の WHERE n = 'status') = '0' AND json_valid((SELECT v FROM 値の WHERE n = 'found')) THEN json((SELECT v FROM 値の WHERE n = 'found')) END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', '追加した利用者のファイルを確かめられない(' || (SELECT v FROM 値の WHERE n = 'first') || ')。',
    'スキルのフォルダに ../共通/scripts/決まり/check-users-env.sql があるかと、' || (SELECT v FROM 値の WHERE n = 'dir') || ' を読めるかを確かめてから、もう一度依頼する。', 2
  FROM 入 WHERE ifnull(json_type(f), '') <> 'object';
CREATE VIEW 足りない(m) AS SELECT json_group_array(value) FROM (
  SELECT x.value FROM json_each((SELECT v FROM 値の WHERE n = 'names')) x
  WHERE x.value NOT IN (SELECT g.value FROM 入, json_each(入.f, '$.generated') g) ORDER BY x.key);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_array(json_set(f, '$.missing', json((SELECT m FROM 足りない)))) FROM 入)
  UNION ALL SELECT '終了', (SELECT CASE WHEN json_array_length((SELECT m FROM 足りない)) = 0 AND ifnull(json_array_length(f, '$.problems'), 0) = 0 THEN 0 ELSE 5 END FROM 入);
