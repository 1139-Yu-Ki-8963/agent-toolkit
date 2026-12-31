-- make-db-tests.js が、項目が決まったあと(items.json か values.json があるとき)に、点検用の行を見分けられるかと、一意の列に 1,000 行の連番が入るかを確かめる決まり
-- 入力: 値 tmp(一時フォルダ。items.json、values.json、ふだんの 1 行を読むテストが書いた kit-rows.json を読む)、KIT(記入から作った値)
-- 問題の終了: 7 は調べて合わせるに回す(目印の列も主キーの控えも使えない。主キーの列の記入の誤りは、書き直して直せる)、2 は中止、1 は kit-rows.json を読めない。出す物: 控えで見分ける(目印の列がなく、主キーの控えを使えるとき 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT K, 読み解く(全文(tmp || '/items.json')) AS I, 読み解く(全文(tmp || '/values.json')) AS V, 在るか(tmp || '/kit-rows.json') AS ある, 読み解く(全文(tmp || '/kit-rows.json')) AS R, tmp FROM (SELECT 中身 AS K, (SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp') AS tmp FROM ファイル WHERE 名前 = 'KIT');
DELETE FROM 材 WHERE COALESCE(I, 'null') IN ('null', '0', 'false', '""') AND COALESCE(V, 'null') IN ('null', '0', 'false', '""');
CREATE TABLE 項目の名 AS SELECT i.value ->> '$.name' AS 名 FROM 材, json_each(I, '$.items') i WHERE json_type(I, '$.items') = 'array' AND i.type = 'object' AND json_type(i.value, '$.name') = 'text'
  UNION SELECT k.key FROM 材, json_each(V, '$.sets') s, json_each(iif(s.type = 'array', s.value, '[]')) r, json_each(iif(r.type = 'object', r.value, '{}')) k WHERE json_type(V, '$.sets') IN ('object', 'array');
CREATE TABLE 目印 AS SELECT m.key AS n, m.value ->> '$.name' AS 名, iif(m.value ->> '$.side' = 'parent' AND json_type(K, '$.parent') = 'object', K ->> '$.parent.table', K ->> '$.child.table') || '.' || (m.value ->> '$.column') AS 列 FROM 材, json_each(R, '$.marks') m WHERE json_type(R, '$.marks') = 'array' AND m.type = 'object' AND json_type(m.value, '$.name') = 'text' AND json_type(m.value, '$.column') = 'text';
CREATE VIEW 目印がない AS SELECT K, R FROM 材 WHERE json_type(R, '$.marks') = 'array' AND NOT EXISTS (SELECT 1 FROM 目印 WHERE 名 NOT IN (SELECT 名 FROM 項目の名));
CREATE VIEW 主キーがない(n, 列) AS SELECT p.key, (T ->> '$.table') || '.' || (T ->> '$.primaryKey') FROM (SELECT p.key, R, K -> ('$.' || p.value) AS T, p.value AS 側 FROM 目印がない, json_each('["child","parent"]') p) p
  WHERE json_type(T) = 'object' AND NOT EXISTS (SELECT 1 FROM json_each(iif(json_type(R, '$.' || 側 || '.row') = 'object', R -> ('$.' || 側 || '.row'), '{}')) k WHERE k.key = T ->> '$.primaryKey');
-- 項目が親の表の列のときの名前は「<親の表>__<列>」。子の表に同じ名前の列があるときだけ、この名前になる
CREATE VIEW 一意(側, n, 列, 桁, 長さ, 項目か) AS SELECT 側, n, 列, 桁, 長さ, CASE WHEN 側 = 0 THEN 列 IN (SELECT 名 FROM 項目の名) WHEN 子 IS NULL THEN 列 IN (SELECT 名 FROM 項目の名) OR 頭 || 列 IN (SELECT 名 FROM 項目の名)
    ELSE iif(EXISTS (SELECT 1 FROM json_each(子) c WHERE c.key = 列), 頭 || 列, 列) IN (SELECT 名 FROM 項目の名) END
  FROM (SELECT p.key AS 側, u.key AS n, u.value ->> '$.column' AS 列, u.value ->> '$.digits' AS 桁, u.value ->> '$.maxLength' AS 長さ, (分ける(K ->> '$.parent.table', '\.') ->> '$[#-1]') || '__' AS 頭, iif(json_type(R, '$.child.row') = 'object', R -> '$.child.row', NULL) AS 子 FROM 材, json_each('["child","parent"]') p, json_each(K, '$.' || p.value || '.unique') u);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'kit-rows.json', 理由, 次, 終了 FROM (
  SELECT 0 AS 順, 0 AS n, 'kit-rows.json を JSON として読めない(' || tmp || '/kit-rows.json)' AS 理由, '' AS 次, 1 AS 終了 FROM 材 WHERE ある AND R IS NULL
  UNION ALL SELECT 1, 0, '目印を入れられる文字の列(' || COALESCE((SELECT group_concat(列, '、' ORDER BY n) FROM 目印), 'なし') || ')が、すべて項目の列か、なく、kit-rows.json のふだんの 1 行が主キーの列(' || group_concat(列, '、' ORDER BY n) || ')を持たないので、主キーの控えでも点検用の行を見分けられない', '', 7 FROM 主キーがない HAVING count(*)
  UNION ALL SELECT 2 + 側, n, '一意の列 ' || 列 || ' の長さが ' || 長さ || ' 文字で、1,000 行の連番が入らない(連番の桁が ' || 桁 || ' になる)', '一意の列の長さを 12 文字以上にするか、別の画面を選んで、もう一度実行する', 2 FROM 一意 WHERE NOT 項目か AND 桁 < 3 ORDER BY 1, 2);
CREATE VIEW 出す物(名前, 中身) AS SELECT '控えで見分ける', 1 FROM 目印がない;
