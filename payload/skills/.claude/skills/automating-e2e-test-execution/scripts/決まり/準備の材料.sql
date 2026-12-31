-- 準備の検査(step 2-10)の材料のうち、保留にした行の ID と、試しのテストのファイルの ID と、JSON を読めないときの文と、prep:check を流すかと、試しのテストのファイルと、注記を空白にしたコードと、実行の結果のファイルがないかと、ほかの工程の要るデータの文と ID の組と、テストケースの JSON の形の外れと準備情報を読めないときに止める文と、npm の出力の印を決める
-- 先に: ../../../共通/scripts/準備の検査/前提条件の語.sql
-- 使い方: e2e-facts.mjs の gateFacts が、ファイルを読んだ中身を入力 材料 に渡して judgeSync で流し、出す物を out に重ねてから hidden() で伏せる。NUL と片方だけのサロゲートは、呼ぶ側が私用領域の字に替えて渡す
-- 終了コード: なし(合否は 決まり/準備の検査.sql が決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s FROM ファイル WHERE 名前 = '材料';
-- 保留にした行: ID と理由が、前後の空白を除いて空でない字の行。同じ ID は、先の行の位置に 1 つ
CREATE TABLE 保 AS SELECT min(x.key) AS k, 刈る(x.value ->> '$.ID') AS 件 FROM a, json_each(CASE WHEN j ->> '$."保留"."配列"' THEN j -> '$."保留"."行"' ELSE '[]' END) x
  WHERE json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text' AND 刈る(x.value ->> '$.ID') <> '' AND 刈る(x.value ->> '$."理由"') <> '' GROUP BY 件;
-- 試しのテストのファイル。工程のフォルダの物(文がない)は、名前の間の字が ID。試しの置き場の物は、持ち主の工程がこの工程のときだけ ID を持つ(e2e-layout.mjs の tryFileOwner と同じ決め方)
CREATE TABLE 試 AS SELECT x.key AS k, s, x.value ->> '$."場"' AS 場, x.value ->> '$."名"' AS 名, x.value ->> '$."文"' AS 文, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', x.value ->> '$."名"') ->> 0 AS 残 FROM a, json_each(j, '$."試し"') x;
CREATE TABLE 主 AS SELECT *, regexp('^(単体|結合|総合)-.+$', 残) AS 名で,
  CASE WHEN regexp('^(単体|結合|総合)-.+$', 残) THEN substr(残, 1, 2)
    ELSE (SELECT CASE WHEN count(DISTINCT substr(m.value, 1, 2)) = 1 THEN min(substr(m.value, 1, 2)) END FROM json_each(全部の語('[''"`]試し ((?:単体|結合|総合)-[^\s''"`()]+)', ifnull(文, ''))) m WHERE substr(m.value, 4) = 残) END AS 主工 FROM 試;
-- ほかの工程の行。このテストケースと同じファイルを指す工程は除く。出す物の 番 は行の番号で、呼ぶ側が ID に替えて重なりを除く。前提条件の形は、前提条件の語.sql の 前提の形 が見分ける
INSERT INTO 前提の行(工程, id, pre) SELECT x.key, r.value ->> '$."番"', r.value ->> '$."前提条件"' FROM a, json_each(j, '$."他"') x, json_each(x.value, '$."行"') r WHERE x.value ->> '$."誤り"' IS NULL AND NOT x.value ->> '$."同じ"' ORDER BY x.key, r.key;
-- 「データ:」の文。取り出し方は e2e-code-scan.mjs の needsFrom と同じで、うしろに改行のない最初の「データ: 」のあとを取る。「。」で分け、括弧と鉤括弧の中では分けない
CREATE VIEW 他の語 AS WITH RECURSIVE w(n, k, 残り, 深さ, 今, 出) AS (
    SELECT n, 0, 全部の語('データ: (.+)$', pre) ->> 0, 0, '', NULL FROM 前提の形 WHERE 合
    UNION ALL SELECT n, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = '。' AND 深さ = 0, '', 今 || substr(残り, 1, 1)), iif(substr(残り, 1, 1) = '。' AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT r.工程, 刈る(ifnull(出, 今)) AS 語, r.id AS 印, w.n * 1000000000 + k AS 位 FROM w JOIN 前提の行 r USING (n) WHERE (出 IS NOT NULL OR 残り = '') AND 刈る(ifnull(出, 今)) NOT IN ('', 'なし');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'prepを流す', iif(ifnull(j ->> '$."読めた"."計画の誤り"', '') = '' AND ifnull(j ->> '$."読めた"."元の誤り"', '') = '', 'true', 'false') FROM a WHERE json_type(j, '$."読めた"') IS NOT NULL
  UNION ALL SELECT '読みの誤り', json_quote(CASE WHEN j ->> '$."読み"."符号"' IS NULL THEN 'JSON の形でない: ' || (j ->> '$."読み"."道"') ELSE '読めない: ' || (j ->> '$."読み"."道"') || '(' || (j ->> '$."読み"."符号"') || ')' END) FROM a WHERE json_type(j, '$."読み"') IS NOT NULL
  UNION ALL SELECT '形の誤り', json_quote(CASE WHEN json_array_length(j, '$."形"."外れ"') > 0 THEN (j ->> '$."形"."道"') || ' がスキーマの形を満たさない(' || (j ->> '$."形"."外れ"[0]') || ')' END) FROM a WHERE json_type(j, '$."形"') IS NOT NULL
  UNION ALL SELECT '準備情報の誤り', json_quote(CASE WHEN NOT j ->> '$."準備情報の読み"."読めた"' THEN (j ->> '$."準備情報の読み"."道"') || ' が JSON でない' END) FROM a WHERE json_type(j, '$."準備情報の読み"') IS NOT NULL
  UNION ALL SELECT 'npm', json_object('止めた', json(iif(j ->> '$."npm"."出力"' REGEXP 'Status: disabled', 'true', 'false')), '印', CASE WHEN j ->> '$."npm"."終了"' IS NOT 0 THEN 全部の語('EPERM|Operation not permitted|ECONNREFUSED', j ->> '$."npm"."出力"') ->> 0 END) FROM a WHERE json_type(j, '$."npm"') IS NOT NULL
  UNION ALL SELECT '結果がない', iif(在るか(j ->> '$."結果の道"'), 'false', 'true') FROM a WHERE json_type(j, '$."結果の道"') IS NOT NULL
  UNION ALL SELECT '試しの名', (SELECT json_group_array(value ORDER BY key) FROM json_each(j, '$."名一覧"') WHERE regexp('^試し-.+\.e2e\.[a-z]+$', value)) FROM a WHERE json_type(j, '$."名一覧"') IS NOT NULL
  UNION ALL SELECT '試しのファイル', (SELECT json_group_array(value ->> '$."名"' ORDER BY key) FROM json_each(j, '$."調べ"') WHERE value ->> '$."ファイル"') FROM a WHERE json_type(j, '$."調べ"') IS NOT NULL
  UNION ALL SELECT c.value ->> 0, json_quote(JS空白(j ->> ('$."コード"."' || (c.value ->> 1) || '"'))) FROM a, json_each('[["設定のコード","設定"],["利用者のコード","利用者"],["認証のコード","認証"]]') c WHERE json_type(j, '$."コード"') IS NOT NULL
  UNION ALL SELECT 'ほかの工程', (SELECT json_group_array(json_object('名', 語, '番', json(ids)) ORDER BY 初) FROM (SELECT 語, json_group_array(印 ORDER BY 初) AS ids, min(初) AS 初 FROM (SELECT 工程, 語, 印, min(位) AS 初 FROM 他の語 GROUP BY 工程, 語, 印) GROUP BY 工程, 語)) FROM a WHERE json_type(j, '$."他"') IS NOT NULL
  UNION ALL SELECT '保留', (SELECT json_group_array(件 ORDER BY k) FROM 保)
  UNION ALL SELECT '試し', (SELECT json_group_array(json_object('道', 場 || '/' || 名, 'ID', CASE WHEN 文 IS NULL THEN 残 WHEN 主工 = s THEN CASE WHEN 名で THEN substr(残, 4) ELSE 残 END END) ORDER BY k) FROM 主);
