-- step 6-4、6-6: レビュアーの返り値の JSON を、形のファイル、欄どうしの関係、挙げた行への答え、ファイルの中身、CSS の変数の一覧と比べる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs ../references/返り値の確かめ.sql --確かめ 変数=<形>:<決まり> --確かめ 束=<形>:<決まり> [根:=<プロジェクトのフォルダ>] [変数=<CSSの変数.json>] [束=<照合の束の一覧.json>] と、次のどれか 1 つ
--   場所:=<返り値のフォルダ>(直下の .json の全部) / 返り値:=<パスの配列の JSON> / 値=<手順の進め方の値.json>(「形の崩れたレビュアー」のファイル。起動し直したあとの確かめ)
-- 外れは、標準エラーの「<パス>: <外れ>。直し方: <直し方>」の行。終了コード: 0 は合う。1 は形の崩れたファイルがある(起動し直し のときは、中止の 2 行も出す)。2 は呼び出しの誤りか、CSS の変数の一覧か束の一覧を読めない。5 は、定義のない CSS の変数を書く案だけがある
-- 先に: 読む物の確かめ.sql
-- 先に: 指摘の関係.sql
DROP VIEW 問題;
CREATE TABLE 読む物 AS SELECT 1 AS 順, '変数' AS 名, 'step 5-4' AS 書く元, 'CSSの変数' AS 形, 2 AS 形の終了, 0 AS 任意 UNION ALL SELECT 2, '束', 'step 5-5', '照合の束の一覧', 2, 0;
CREATE TABLE 値の列 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '根') AS 根, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 棚, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '起動し直し') OR EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '値') AS 二度目;
CREATE TABLE 返 AS SELECT row_number() OVER (ORDER BY 種, 順) AS 組, 道, 読み解く(全文(道)) AS j FROM (
  SELECT 1 AS 種, e.key AS 順, e.value AS 道 FROM 値 v, json_each(v.値) e WHERE v.名前 = '返り値'
  UNION ALL SELECT 2, row_number() OVER (ORDER BY e.value), 道(v.値, e.value) FROM 値 v, json_each(一覧(v.値, 0)) e WHERE v.名前 = '場所' AND e.value GLOB '*.json'
  UNION ALL SELECT 3, e.key, e.value ->> '$."ファイル"' FROM ファイル f, json_each(f.中身, '$."形の崩れたレビュアー"') e WHERE f.名前 = '値');
CREATE TABLE 形見 AS SELECT 組, 形の外れ(棚 || '/references/レビュアーの返り値.schema.json', 道) AS 果 FROM 返, 値の列 WHERE j IS NOT NULL AND json_type(j) <> 'array';
-- 選べる形(anyOf)の外れは、選べる形の数だけ行が並ぶので、同じ場所の型の行と、ほかの行が残るときの anyOf の行を除く
CREATE TABLE 形行 AS SELECT 組, e.key AS 順, e.value AS 字, substr(e.value, 1, instr(e.value, ': ') - 1) AS 場, instr(e.value, ': must match a schema in anyOf') > 0 AS 選 FROM 形見, json_each(果, '$.lines') e WHERE 果 ->> '$.code' <> 0;
DELETE FROM 形行 WHERE NOT 選 AND instr(字, ': 値の型が ') = length(場) + 1 AND EXISTS (SELECT 1 FROM 形行 b WHERE b.組 = 形行.組 AND b.選 AND b.場 = 形行.場);
DELETE FROM 形行 WHERE 選 AND EXISTS (SELECT 1 FROM 形行 b WHERE b.組 = 形行.組 AND NOT b.選 AND (b.場 = 形行.場 OR substr(b.場, 1, length(形行.場) + 1) = 形行.場 || '/'));
CREATE TABLE 合 AS SELECT 組, 道, j, 分ける(名前(道), '^(\d+)-\d+\.json$') ->> '$[1]' AS 束番 FROM 返 WHERE 組 IN (SELECT 組 FROM 形見 WHERE 果 ->> '$.code' = 0);
CREATE TABLE 判 AS SELECT 組, e.key + 1 AS 番, e.value AS j, json_array(e.value ->> '$.rule_id', e.value ->> '$.file', CAST(e.value ->> '$.line' AS INTEGER)) AS 鍵 FROM 合, json_each(j, '$."判定"') e;
INSERT INTO 指摘 SELECT 組, row_number() OVER (PARTITION BY 組 ORDER BY 種, 番), j, 1 FROM (
  SELECT 組, 1 AS 種, 番, j -> '$.finding' AS j FROM 判 WHERE j ->> '$.verdict' = '当たる' AND json_type(j, '$.finding') = 'object'
  UNION ALL SELECT 組, 2, e.key, e.value FROM 合, json_each(j, '$."指摘"') e);
-- 束の番号は、返り値の中身になく、ファイルの名前「<束の番号>-<レビュアーの番号>.json」が持つ
CREATE TABLE 挙 AS SELECT 組, h.key AS 順, h.value ->> '$.rule_id' AS 規則, h.value ->> '$.file' AS file, h.value ->> '$.line' AS line, json_array(h.value ->> '$.rule_id', h.value ->> '$.file', CAST(h.value ->> '$.line' AS INTEGER)) AS 鍵
  FROM 合, ファイル f, json_each(f.中身) b, json_each(b.value, '$.hits') h WHERE f.名前 = '束' AND 束番 IS NOT NULL AND b.value ->> '$.number' = CAST(束番 AS INTEGER);
CREATE TABLE 束あり AS SELECT 組, (SELECT count(DISTINCT 鍵) FROM 挙 a WHERE a.組 = 合.組) AS 数 FROM 合 WHERE EXISTS (SELECT 1 FROM ファイル f, json_each(f.中身) b WHERE f.名前 = '束' AND 束番 IS NOT NULL AND b.value ->> '$.number' = CAST(束番 AS INTEGER));
CREATE TABLE 欠 AS SELECT 組, row_number() OVER (PARTITION BY 組 ORDER BY min(順)) AS 番, 規則 || ' ' || file || ':' || line AS 字 FROM 挙 WHERE NOT EXISTS (SELECT 1 FROM 判 WHERE 判.組 = 挙.組 AND 判.鍵 = 挙.鍵) GROUP BY 組, 鍵;
CREATE TABLE 所 AS SELECT 組, 番, j, kind, file, line, quote, つなぐ((SELECT 根 FROM 値の列), file) AS 全道 FROM 関係 WHERE 組 > 0;
-- 引用がファイルにあるかを、空白の連なりを 1 つの空白にそろえて比べる
CREATE TABLE 引き AS SELECT 組, 番, file, line, 行の数(全道) AS 行数, 分ける(行の範囲(全道, line, line - 1 + json_array_length(分ける(quote, '\r?\n'))), '[ \t\r\n]+') AS 前後, 分ける(quote, '[ \t\r\n]+') AS 引 FROM 所
  WHERE (SELECT 根 FROM 値の列) IS NOT NULL AND kind <> 'insert' AND file <> '' AND 刈る(quote) <> '' AND line >= 1 AND ifnull(j ->> '$.file_guessed', 0) <> 1 AND ファイルか(全道);
CREATE TABLE 変 AS SELECT 組, 番, g.key AS 群, c.key AS 位, c.value ->> '$.file' AS file, つなぐ((SELECT 根 FROM 値の列), c.value ->> '$.file') AS 全道, replace(c.value ->> '$.before', char(13) || char(10), char(10)) AS 前, ifnull(c.value ->> '$.occurrence', 1) AS 目 FROM 所, json_each(j, '$.other_changes') g, json_each(g.value) c;
CREATE TABLE 使う変数 AS SELECT 組, 番, o.key + 1 AS 案, group_concat(DISTINCT u.value) AS 名 FROM 関係, json_each(案) o, json_each(全部の語('var\(\s*(--[A-Za-z0-9_-]+)', o.value)) u
  WHERE 組 > 0 AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '変数') AND u.value NOT IN (SELECT v.key FROM ファイル f, json_each(f.中身, '$.vars') v WHERE f.名前 = '変数') AND u.value NOT IN (SELECT value FROM json_each(全部の語('(?<![\w-])(--[A-Za-z0-9_-]+)\s*:', o.value))) GROUP BY 組, 番, o.key;
-- 種 1 は形の崩れ、種 2 は定義のない変数。返り値 1 本に、先に見つかる 1 つだけを出す
CREATE TABLE 外れ AS SELECT 組, 種, 文 FROM (SELECT *, row_number() OVER (PARTITION BY 組 ORDER BY 段, 番, 順, 細) AS n FROM (
  SELECT 組, 1 AS 種, 0 AS 段, 0 AS 番, 0 AS 順, 0 AS 細, iif(在るか(道), 'JSON として読めない', 'ファイルがない') AS 文 FROM 返 WHERE j IS NULL
  UNION ALL SELECT 組, 1, 1, 0, 0, 0, group_concat(iif(目 < 6, 字, 'ほか ' || (全 - 5) || ' 件'), ' / ' ORDER BY 目) FROM (SELECT 組, 字, row_number() OVER (PARTITION BY 組 ORDER BY 順) AS 目, count(*) OVER (PARTITION BY 組) AS 全 FROM 形行) WHERE 目 < 7 GROUP BY 組
  UNION ALL SELECT 組, 1, 2, 0, 0, 0, '返り値が指摘だけの配列で、配列「判定」と配列「指摘」を持つオブジェクトでない' FROM 返 WHERE json_type(j) = 'array'
  UNION ALL SELECT 組, 1, 3, 番, 0, 0, '判定 ' || 番 || ' 件目の ' || iif(j ->> '$.verdict' = '当たる', 'verdict が「当たる」なのに finding(今の指摘の欄)がない', 'verdict が「当たる」でないのに finding がある(指摘の欄を返すのは「当たる」のときだけ)') FROM 判 WHERE (j ->> '$.verdict' = '当たる') <> (json_type(j, '$.finding') IS NOT NULL)
  UNION ALL SELECT 組, 1, 4, 0, 0, 0, '挙げた行 ' || 数 || ' 件のうち ' || (SELECT count(*) FROM 欠 WHERE 欠.組 = 束あり.組) || ' 件に答えがない(' || (SELECT group_concat(字, '、' ORDER BY 番) FROM 欠 WHERE 欠.組 = 束あり.組 AND 番 <= 3) || iif((SELECT count(*) FROM 欠 WHERE 欠.組 = 束あり.組) > 3, ' ほか', '') || ')。挙げた行の 1 件ずつに「当たる」「当たらない」「決まらない」の判定を返す' FROM 束あり WHERE 組 IN (SELECT 組 FROM 欠)
  UNION ALL SELECT 組, 1, 5, 番, 0, 0, '挙げた行にない ' || (鍵 ->> '$[0]') || ' ' || (鍵 ->> '$[1]') || ':' || (鍵 ->> '$[2]') || ' に答えている。挙げた行の規則の番号、ファイル、行をそのまま写す' FROM 判 WHERE 組 IN (SELECT 組 FROM 束あり) AND NOT EXISTS (SELECT 1 FROM 挙 WHERE 挙.組 = 判.組 AND 挙.鍵 = 判.鍵)
  UNION ALL SELECT 組, 1, 6, 番, 順, 0, 番 || ' 件目の ' || 理由 FROM 関係の外れ WHERE 組 > 0
  UNION ALL SELECT 組, 1, 6, 番, 20, 0, 番 || ' 件目の after_look(直したあとの見た目)がない' FROM 所 WHERE json_type(j, '$.after_look') IS NULL
  UNION ALL SELECT 組, 1, 6, 番, 21, 0, 番 || ' 件目の kind が insert の指摘の file ' || file || ' がない' FROM 所 WHERE kind = 'insert' AND NOT ファイルか(全道)
  UNION ALL SELECT 組, 1, 6, 番, 22, 0, 番 || ' 件目の insert_after の行が ' || file || ' に ' || 回 || ' 回ある(1 回であること)' FROM (SELECT *, (SELECT count(*) FROM json_each(分ける(全文(全道), '\r?\n')) l WHERE l.value = j ->> '$.insert_after') AS 回 FROM 所 WHERE kind = 'insert' AND ファイルか(全道) AND j ->> '$.insert_after' <> '') WHERE 回 <> 1
  UNION ALL SELECT 組, 1, 6, 番, 23, 群 * 10000 + 位, 番 || ' 件目の other_changes の変更の file ' || file || ' がない' FROM 変 WHERE NOT ファイルか(全道)
  UNION ALL SELECT 組, 1, 6, 番, 23, 群 * 10000 + 位, 番 || ' 件目の other_changes の変更の before が ' || file || ' に ' || 目 || ' 回目まである必要があるのに ' || 回 || ' 回しかない。before をファイルの文字の並びのとおりに直す'
    FROM (SELECT 変.*, (length(字) - length(replace(字, 前, ''))) / length(前) AS 回 FROM (SELECT *, replace(全文(全道), char(13) || char(10), char(10)) AS 字 FROM 変 WHERE ファイルか(全道)) 変) WHERE 回 < 目
  UNION ALL SELECT 組, 1, 6, 番, 24, 0, 番 || ' 件目の ' || iif(line > 行数, 'line ' || line || ' が ' || file || ' の行の数 ' || 行数 || ' を超える。引用の行の番号を直す', 'quote が ' || file || ' の ' || line || ' 行目からの行にない。line を quote がある行の番号に直す') FROM 引き
    WHERE line > 行数 OR instr((SELECT 刈る(group_concat(value, ' ' ORDER BY key)) FROM json_each(前後)), (SELECT 刈る(group_concat(value, ' ' ORDER BY key)) FROM json_each(引))) = 0
  UNION ALL SELECT 組, 2, 7, 番, 案, 0, 番 || ' 件目の fix_after の案 ' || 案 || ' が、定義のない CSS の変数 ' || replace(名, ',', '、') || ' を書く' FROM 使う変数
)) WHERE n = 1;
CREATE TABLE 行 AS SELECT 組, 種, 道 || ': ' || 文 || CASE WHEN 種 = 2 THEN '。直し方: 案の CSS の変数を、CSS の変数の一覧にある名前に直す' WHEN 組 IN (SELECT 組 FROM 形見 WHERE 果 ->> '$.code' <> 0) THEN '' WHEN json_type(j) = 'array' THEN '。直し方: 返り値のファイルを {"判定": [<判定の配列>], "指摘": [<指摘の配列>]} の形で書き直す(挙げた行がないときは、判定を空の配列にする)' ELSE '。直し方: 返り値のファイルのその件の欄を、理由に合わせて直して書き直す' END AS 字 FROM 外れ JOIN 返 USING (組);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '呼び出しの誤り: 返り値のファイルのパスが 1 つ以上要る。' AS 理由, 'assets/手順の進め方/流れ.md の step 6-4 の形で、もう一度実行する。' AS 直し方, 2 AS 終了 WHERE NOT EXISTS (SELECT 1 FROM 返) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 順, 場所, 理由, 直し方, 終了 FROM 読めない物
  UNION ALL SELECT 10, '返り値', (SELECT group_concat(字, char(10) ORDER BY 組) FROM 行) || iif(二度目, char(10) || '理由: レビュアーの返り値が、起動し直しても決めた形と違う(' || (SELECT group_concat(字, ' / ' ORDER BY 組) FROM 行) || ')。' || char(10) || 'ユーザーが次にすること: 突き合わせの委任の指示文を確かめてから、もう一度依頼する。', ''), NULL, 1 FROM 値の列 WHERE EXISTS (SELECT 1 FROM 行 WHERE 種 = 1)
  UNION ALL SELECT 11, '返り値', group_concat(字, char(10) ORDER BY 組), NULL, 5 FROM 行 HAVING count(*) > 0
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('形が合う: ' || (SELECT count(*) FROM 返) || ' 件');
