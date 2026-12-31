-- 先に: adjust-common.sql
-- facts.json と values.json から、合わせたあとの合格を決める。AI は決めない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/adjust-check-result.sql tmp:=<一時フォルダ>
-- 終了: 0 は合格。1 は外れ(「外れ: <道>: <理由>」を 1 行ずつ)。2 は読めないファイルか引数の誤り
INSERT INTO 中止の語 VALUES ('測った結果を確かめる');
INSERT INTO 読むもの VALUES (1, 'facts.json', 1), (2, 'values.json', 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '結果', '合わせたあとの測った結果を確かめられない(' || 理由 || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (SELECT * FROM 呼び UNION ALL SELECT * FROM 読めない) ORDER BY 順;
CREATE VIEW J AS SELECT (SELECT j FROM 本 WHERE 名 = 'facts.json') AS f, (SELECT j FROM 本 WHERE 名 = 'values.json') AS v;
CREATE VIEW 走(i, c, s, r) AS SELECT j.key, j.value ->> '$.condition', j.value ->> '$.state', j.value FROM J, json_each(J.f, '$.runs') j WHERE json_type(J.f, '$.runs') = 'array' AND j.type = 'object';
CREATE VIEW 点(r) AS SELECT DISTINCT COALESCE(j.value -> '$.row', 'u') FROM J, json_each(J.v, '$.values') j WHERE json_type(J.v, '$.values') = 'array' AND j.type = 'object' AND j.value ->> '$.state' = 'worst' AND json_type(j.value, '$.search') = 'array' AND json_array_length(j.value, '$.search') > 0;
CREATE VIEW 断(x, i, state) AS SELECT j.value, j.key, j.value ->> '$.state' FROM J, json_each(J.f, '$.rejected') j WHERE json_type(J.f, '$.rejected') = 'array' AND j.type = 'object';
CREATE VIEW 可(n) AS SELECT COUNT(*) FROM 点 WHERE r NOT IN (SELECT COALESCE(x -> '$.row', 'u') FROM 断 WHERE state = 'worst');
CREATE VIEW 悪(r) AS SELECT r FROM 走 WHERE c = 'normal' AND s = 'worst' ORDER BY i LIMIT 1;
CREATE VIEW 出(n) AS SELECT CASE WHEN json_type(r, '$.rowsFound') IN ('integer', 'real') THEN r ->> '$.rowsFound' ELSE 0 END FROM 悪;
CREATE VIEW ふ(r) AS SELECT r FROM 走 WHERE c = 'normal' AND s = 'sample' ORDER BY i LIMIT 1;
CREATE VIEW 生(i, s) AS SELECT e.id, CASE WHEN e.type = 'text' THEN e.value ELSE 字(e.value) END FROM J, json_each(J.v, '$.sets.sample[0]') e WHERE json_type(J.v, '$.sets.sample') = 'array' AND json_type(J.v, '$.sets.sample[0]') = 'object' AND e.type IN ('text', 'integer', 'real');
CREATE VIEW 詰(i, s) AS SELECT i, 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(生.s, '[ \t\r\n]+')))) FROM 生;
CREATE VIEW 画(i, s) AS SELECT i, (SELECT group_concat(value, '0' ORDER BY key) FROM json_each(分ける(詰.s, '\d+'))) FROM 詰;
CREATE VIEW 針(i, s) AS SELECT MIN(i), s FROM 画 WHERE s <> '' AND NOT regexp('^[0\s.,:/+\-]*$', s) GROUP BY s;
CREATE VIEW 文(t) AS SELECT CASE WHEN instr(e.value, char(9)) > 0 THEN substr(e.value, instr(e.value, char(9)) + 1) ELSE CAST(e.value AS TEXT) END FROM ふ, json_each(ふ.r, '$.texts') e WHERE json_type(ふ.r, '$.texts') = 'array';
CREATE VIEW 欄(順, 道, 理由) AS
  SELECT 1, 'facts.json', 'condition normal、state worst の測った結果がない' WHERE NOT EXISTS (SELECT 1 FROM 悪)
  UNION ALL SELECT 1, 'values.json', '値の文字を持つ点検用の行がない' WHERE EXISTS (SELECT 1 FROM 悪) AND NOT EXISTS (SELECT 1 FROM 点)
  UNION ALL SELECT 1, 'facts.json', 'DB が、値の文字を持つ点検用の行を 1 行も受け付けなかった' FROM 可 WHERE EXISTS (SELECT 1 FROM 悪) AND EXISTS (SELECT 1 FROM 点) AND 可.n = 0
  UNION ALL SELECT 1, 'facts.json', '画面に出た点検用の行が ' || 字(出.n) || ' 行で、DB が受け付けた ' || 可.n || ' 行と違う' || iif(出.n > 0 AND 出.n < 可.n, '(一部だけ出た)', '') FROM 出, 可 WHERE EXISTS (SELECT 1 FROM 点) AND 可.n > 0 AND 出.n <> 可.n
  UNION ALL SELECT 2, 'facts.json', 'condition normal、state sample の測った結果がない' WHERE NOT EXISTS (SELECT 1 FROM ふ)
  UNION ALL SELECT 2, 'values.json', 'sets.sample[0] に、画面の文字で確かめられる文字か数の値がない' WHERE EXISTS (SELECT 1 FROM ふ) AND NOT EXISTS (SELECT 1 FROM 針)
  UNION ALL SELECT 2, 'facts.json', 'ふだんのデータの画面に、ふだんの 1 行の値の文字(' || (SELECT group_concat('「' || s || '」', '、' ORDER BY i) FROM (SELECT i, s FROM 針 ORDER BY i LIMIT 3)) || ')が出ていない' WHERE EXISTS (SELECT 1 FROM ふ) AND EXISTS (SELECT 1 FROM 針) AND NOT EXISTS (SELECT 1 FROM 文, 針 WHERE instr(文.t, 針.s) > 0);
-- 1,000 件の状態(状態 many)で、画面の一覧に出た行の数(listRows)が、DB が受け付けた行より少ないときの、受け付けた行の数。画面に出た行の数は、実行ごとに変わるので出さない
CREATE VIEW 多(n) AS SELECT inserted FROM (SELECT (SELECT r ->> '$.listRows' FROM 走 WHERE c = 'normal' AND s = 'many' AND json_type(r, '$.listRows') IN ('integer', 'real') AND i = (SELECT MIN(i) FROM 走 WHERE c = 'normal' AND s = 'many')) AS shown,
    json_array_length(v, '$.sets.many') - (SELECT COUNT(DISTINCT CASE WHEN json_type(x, '$.index') IS NULL THEN 'n' || i ELSE x -> '$.index' END) FROM 断 WHERE state = 'many' AND COALESCE(x ->> '$.unmakeable', 0) IN (0, '')) AS inserted
  FROM J WHERE json_type(v, '$.sets.many') = 'array') WHERE shown < inserted;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array('外れ: ' || 道 || ': ' || 理由 ORDER BY 順) FROM 欄) WHERE EXISTS (SELECT 1 FROM 欄)
  UNION ALL SELECT '表示', (SELECT json_group_array(s ORDER BY k) FROM (SELECT 1 AS k, '合格: 点検用の行 ' || n || ' 行がすべて画面に出て、ふだんの 1 行の値の文字も出た' AS s FROM 可
      UNION ALL SELECT 2, '一部だけ: 1,000 件の状態は、DB が受け付けた ' || n || ' 行のすべては画面に出なかった(画面が一度に出す数に上限がある(ページ分けか API の上限)。崩れではないので合わせず、レポートに理由を載せる)' FROM 多)) WHERE NOT EXISTS (SELECT 1 FROM 欄)
  UNION ALL SELECT '終了', 1 WHERE EXISTS (SELECT 1 FROM 欄);
