-- 仮に決めた点の読み取り、使うテストケース、中身のハッシュと識別、仮の値が入る文、入力の読みと形の外れ(決まりの行「-- 先に:」で読む)。テストケースの JSON は、表「ファイル」の名前「テスト」
-- 何度も引く行は表にする(ビューのままだと、引くたびに JSON を読み直し、200 件の資料で 10 秒を超える)
CREATE VIEW テスト AS SELECT 中身 AS j FROM ファイル WHERE 名前 = 'テスト';
-- 節「仮に決めた点」の全行。決めた は「決めた: 」で始まる行
CREATE TABLE 仮の行 AS SELECT e.key AS 順, e.value AS r, e.value ->> '$."番号"' AS 番号,
  ifnull(json_type(e.value, '$."仮に決めた中身"') = 'text' AND (e.value ->> '$."仮に決めた中身"') GLOB '決めた: *', 0) AS 決めた
  FROM テスト t, json_each(CASE WHEN json_type(t.j, '$."節"."仮に決めた点"') = 'array' THEN t.j -> '$."節"."仮に決めた点"' ELSE '[]' END) e;
CREATE INDEX 仮の行の索引 ON 仮の行(番号, 順);
CREATE TABLE ケース AS SELECT e.key AS 順, e.value AS tc, e.value ->> '$."ID"' AS id
  FROM テスト t, json_each(CASE WHEN json_type(t.j, '$."テストケース"') = 'array' THEN t.j -> '$."テストケース"' ELSE '[]' END) e;
CREATE INDEX ケースの索引 ON ケース(順);
-- テストケースの字。場所順は 前提条件、準備、手順、期待結果
CREATE TABLE ケースの字 AS
  SELECT k.順, 1 AS 場所順, t.id AS 項順, '前提条件' AS 場所, t.value AS 字 FROM ケース k, json_tree(k.tc, '$."前提条件"') t WHERE t.type = 'text'
  UNION ALL SELECT 順, 2, 0, '準備', tc ->> '$."準備"' FROM ケース WHERE json_type(tc, '$."準備"') = 'text'
  UNION ALL SELECT k.順, p.column1, s.key, p.column2, s.value ->> p.column3 FROM ケース k,
    json_each(CASE WHEN json_type(k.tc, '$."手順"') = 'array' THEN k.tc -> '$."手順"' ELSE '[]' END) s, (VALUES (3, '手順', '$."手順"'), (4, '期待結果', '$."期待結果"')) p
    WHERE s.type = 'object' AND json_type(s.value, p.column3) = 'text';
CREATE INDEX ケースの字の索引 ON ケースの字(順);
-- 仮 n を使うテストケース(前提条件の仮の番号の配列か、語「仮-<n>」。仮-1 が仮-10 に当たらないように、直後が数字でないときだけ)
CREATE VIEW 番号たち AS SELECT DISTINCT 番号 FROM 仮の行;
CREATE TABLE 使う AS SELECT n.番号, k.順, k.id, k.tc FROM 番号たち n, ケース k WHERE
  EXISTS (SELECT 1 FROM (VALUES ('実施する利用者'), ('開始する画面'), ('事前のデータ')) p, json_each(k.tc, '$."前提条件"."' || p.column1 || '"."仮の番号"') a WHERE a.type IN ('integer', 'real') AND a.value = n.番号)
  OR EXISTS (SELECT 1 FROM ケースの字 z WHERE z.順 = k.順 AND z.字 REGEXP ('仮-' || n.番号 || '(?![0-9])'));
CREATE INDEX 使うの索引 ON 使う(番号, id);
-- 中身のハッシュ: 節の行と、使うテストケース(ID の順)の、キーを辞書の順にそろえた JSON の sha256。ない欄は入れない。仮がないか決めた仮は出さない
CREATE TABLE 中身 AS SELECT r.番号, sha256('{"テストケース":['
    || ifnull((SELECT group_concat(鍵(u.tc, ifnull((SELECT group_concat(column1, ',') FROM (VALUES ('ID'), ('前提条件'), ('準備'), ('手順')) WHERE json_type(u.tc, '$."' || column1 || '"') IS NOT NULL), ''), ''), ',' ORDER BY u.id, u.順) FROM 使う u WHERE u.番号 = r.番号), '')
    || '],"節の行":' || 鍵(r.r, ifnull((SELECT group_concat(column1, ',') FROM (VALUES ('番号'), ('テストベースのどこが読めなかったか'), ('仮に決めた中身'), ('確かめる相手')) WHERE json_type(r.r, '$."' || column1 || '"') IS NOT NULL), ''), '') || '}') AS h
  FROM 仮の行 r WHERE r.決めた = 0 AND r.順 = (SELECT min(順) FROM 仮の行 m WHERE m.番号 = r.番号);
CREATE INDEX 中身の索引 ON 中身(番号);
-- 識別(先頭 16 字)
CREATE VIEW 識別 AS SELECT 番号, h, substr(sha256('{"中身のハッシュ":"' || h || '","仮の番号":' || json_quote(番号) || '}'), 1, 16) AS id FROM 中身;
-- 仮 n の値が入る文: ID の小さいテストケースから順に、前提条件、準備、手順、期待結果の順で最初の「仮-<n>」を含む文。なければ、値が URL に入る旨か、値が文に入らない旨
CREATE VIEW 値の文 AS SELECT n.番号, coalesce(
    (SELECT u.id || ' の ' || z.場所 || '「' || z.字 || '」' FROM 使う u JOIN ケースの字 z ON z.順 = u.順 WHERE u.番号 = n.番号 AND z.字 REGEXP ('仮-' || n.番号 || '(?![0-9])') ORDER BY u.id, u.順, z.場所順, z.項順 LIMIT 1),
    (SELECT u.id || ' の 開始する画面の URL(値がそのまま URL になる)' FROM 使う u WHERE u.番号 = n.番号 AND json_type(u.tc, '$."前提条件"."開始する画面"."URL"') = 'text' AND u.tc ->> '$."前提条件"."開始する画面"."URL"' = ''
      AND EXISTS (SELECT 1 FROM json_each(u.tc, '$."前提条件"."開始する画面"."仮の番号"') a WHERE a.value = n.番号) ORDER BY u.id, u.順 LIMIT 1),
    'なし(前提条件の仮の番号だけで使われ、値は文に入らない)') AS 文 FROM 番号たち n;
-- 入力の読み。名前=<道> で渡した JSON が読めない(ない は ENOENT)
CREATE VIEW 読めない(名, 道, ない, 理由, 次) AS
  SELECT substr(e.名前, 1, length(e.名前) - 3), p.値, e.値 GLOB 'ENOENT:*',
    CASE WHEN e.値 GLOB 'E[A-Z]*:*' THEN 'ファイルを読めない: ' ELSE 'JSON として読めない: ' END || p.値,
    CASE WHEN e.名前 GLOB '*の一覧の誤り' THEN '外れた箇所のファイルを作った step を、もう一度実行する' WHEN e.値 GLOB 'E[A-Z]*:*' THEN 'パスを確かめて、もう一度実行する' ELSE 'ファイルの中身を確かめる' END
  FROM 値 e JOIN 値 p ON p.名前 = substr(e.名前, 1, length(e.名前) - 3) || 'のパス' WHERE e.名前 GLOB '*の誤り';
-- 「--確かめ」の形の外れ(入力の名前は、形のファイルの名前)
CREATE VIEW 外れ(名, 道, 文) AS SELECT substr(f.名前, 1, length(f.名前) - 3), p.値, (SELECT group_concat(replace(x.value, '中身 の ', '') || '。直し方: ' || CASE WHEN x.value GLOB '*: 必須の欄がない' THEN '欄を足す' WHEN x.value GLOB '*: 形にない欄がある' THEN '欄を消す(欄の名前が形と合うかも確かめる)' WHEN x.value GLOB '*: 値が空' OR x.value GLOB '*: 文字列が * 文字未満' THEN '値を直す(空にしない)' WHEN x.value GLOB '*: 配列の要素が * 件未満' THEN '要素を足す' ELSE '値を直す' END, ' / ' ORDER BY x.key) FROM json_each(f.中身) x)
  FROM ファイル f JOIN 値 p ON p.名前 = substr(f.名前, 1, length(f.名前) - 3) || 'のパス' WHERE f.名前 GLOB '*の外れ' AND json_array_length(f.中身) > 0;
CREATE VIEW 外れの問題(名, 理由, 次) AS SELECT 名, 道 || ' が形のファイル ' || 名 || '.schema.json に外れる(' || 文 || ')', '外れた箇所のファイルを作った step を、もう一度実行する' FROM 外れ;
