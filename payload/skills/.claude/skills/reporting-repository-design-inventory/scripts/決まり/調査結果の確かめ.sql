-- step 3-9 で、画面の見た目の現状調査結果.json が、プロジェクトの中身(ファイルごとの sha256、引用の行)と合い、id と内容の番号が重ならず中身と合い、回数、総数、組とまとまりの部品の id、出どころと部品と見た理由の対応、値の使いみちごとの見つかり方が合うかを確かめる。確かめた部品の候補が 11 件以上のときは、部品の候補の選択.html が候補から作り直した HTML と同じかも確かめる(形は、決まり/部品の候補の表.sql が先に確かめる)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/調査結果の確かめ.sql 動作:=調査結果 プロジェクト:=<プロジェクトのフォルダ> 結果:=<結果のフォルダ> [確かめた:=<確かめた部品の候補.json>]
-- 終了コード: 0 は合う。1 は合わない。2 は呼び出しの誤りか、読めないか、確かめた部品の候補.json か設定の JSON が形に合わない。8 は前提ツールの Ajv 一式がない
-- 先に: ../../../共通/scripts/決まり/調査結果を読む.sql
-- 先に: 部品の候補の表.sql
-- 先に: ../../../共通/scripts/決まり/値の使いみち.sql
-- 先に: ../../../共通/scripts/決まり/内容の番号.sql
CREATE TABLE 調 AS SELECT 戻した形 v FROM 調査 WHERE 戻した形 IS NOT NULL;
CREATE TABLE 項 AS SELECT 1 元, k.column1 順, k.column2 名, e.key i, e.value v FROM 調, (VALUES (1, '調べた範囲のファイル', '$.調べた範囲.ファイル'), (3, '部品', '$.部品'), (4, '部品のまとまり', '$.部品のまとまり'), (5, '組', '$.組'), (6, 'CSS変数', '$.CSS変数'), (7, '外部の読み込み', '$.外部.読み込み'), (8, '文書の候補', '$.文書の候補'), (9, '保留', '$.保留')) k, json_each(調.v, k.column3) e
  UNION ALL SELECT 1, 2, '値の ' || c.key, e.key, e.value FROM 調, json_each(調.v, '$.値') c, json_each(c.value) e;
INSERT INTO 番の元 SELECT 順, 名, i, v FROM 項;
INSERT INTO 項 SELECT 0, 順, 名, i, json_object('id', id, '内容の番号', 番) FROM 番号;
CREATE UNIQUE INDEX 項の鍵 ON 項(元, 名, i);
CREATE TABLE 範囲 AS SELECT v ->> 'パス' f, v ->> 'sha256' h, 道(プロジェクト, v ->> 'パス') p FROM 項, 引 WHERE 元 AND 順 = 1;
CREATE TABLE 部品の番 AS SELECT v ->> 'id' id FROM 項 WHERE 元 AND 順 = 3;
CREATE TABLE 変種 AS SELECT m.value id FROM 項, json_each(v, '$.変種') m WHERE 元 AND 順 = 4;
CREATE TABLE 外れ AS SELECT j.key a, 0 b, j.value t FROM 調査, json_each(引用の外れ) j
  UNION ALL SELECT 1000000, 0, 'ファイル ' || f || iif(在るか(p), ' の sha256 が違う', ' がない') FROM 範囲 WHERE ハッシュ(p) IS NOT h
  UNION ALL SELECT 1000001, 0, 名 || ' の ' || (i + 1) || ' 件目(' || (v ->> 'id') || ')の回数が出現の件数と違う' FROM 項 WHERE 元 AND 順 IN (2, 3) AND v ->> '回数' <> json_array_length(v, '$.出現')
  UNION ALL SELECT DISTINCT 1000002, 0, 名 || ' のファイル ' || f || ' が調べた範囲にない' FROM (SELECT 名 || ' の ' || (v ->> 'id') 名, o.value ->> 'ファイル' f FROM 項, json_each(v, '$.出現') o WHERE 元 AND 順 IN (2, 3) UNION ALL SELECT '保留 ' || (v ->> '何が'), v ->> 'ファイル' FROM 項 WHERE 元 AND 順 = 9 AND v ->> '行' >= 1) WHERE f NOT IN (SELECT f FROM 範囲)
  UNION ALL SELECT 1000003, 0, group_concat(名 || ' の ' || (i + 1) || ' 件目', '、') || ' の ' || 欄 || ' ' || 番 || ' が重なる' FROM (SELECT 名, i, 欄.value 欄, v ->> 欄.value 番 FROM 項, json_each('["id","内容の番号"]') 欄 WHERE 元 AND 順 IN (2, 3, 4)) GROUP BY 欄, 番 HAVING count(*) > 1
  UNION ALL SELECT 1000004, 0, '部品 ' || (v ->> 'id') || ' の部品と見た理由が、出どころと合わない(実行者が見つけ人が認めた部品だけが持つ)' FROM 項 WHERE 元 AND 順 = 3 AND (v ->> '出どころ' = '実行者が見つけ人が認めた') <> (v -> '部品と見た理由' IS NOT NULL)
  UNION ALL SELECT 1000005, 0, '部品のまとまりの変種が、部品の id と 1 回ずつ対応しない' WHERE (SELECT count(*) FROM 変種) <> (SELECT count(DISTINCT id) FROM 部品の番) OR EXISTS(SELECT 1 FROM 変種 WHERE id NOT IN (SELECT id FROM 部品の番))
  UNION ALL SELECT 1000006, 0, '組 ' || (v ->> 'id') || ' の部品の id がない' FROM 項 WHERE 元 AND 順 = 5 AND EXISTS(SELECT 1 FROM json_each(v, '$.部品') x WHERE x.value NOT IN (SELECT id FROM 部品の番))
  UNION ALL SELECT 1000007, 0, 名 || ' の ' || (o.i + 1) || ' 件目の id か内容の番号が、中身から作った番号と違う(作った番号: ' || (w.v ->> 'id') || '、' || (w.v ->> '内容の番号') || ')' FROM 項 o JOIN 項 w USING (名, i) WHERE o.元 AND NOT w.元 AND (o.v ->> 'id', o.v ->> '内容の番号') <> (w.v ->> 'id', w.v ->> '内容の番号')
  UNION ALL SELECT 1000009, 0, x || 'の総数が' || x || 'の件数と違う' FROM 調, (SELECT value x FROM json_each('["部品","文書の候補"]')) WHERE v ->> ('$.調べた範囲.' || x || 'の総数') <> json_array_length(v, '$.' || x)
  UNION ALL SELECT 1000010, 0, '値の使いみちごとの見つかり方が、値と部品から値の使いみちの表で計算し直した結果と違う' FROM 調 WHERE v -> '値の使いみちごとの見つかり方' <> (SELECT json_group_array(json(v) ORDER BY u) FROM 見つかり方);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/調査結果の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/調査結果の確かめ.sql" 動作:=調査結果 プロジェクト:="<プロジェクトのフォルダ>" 結果:="<結果のフォルダ>" 確かめた:="<確かめた部品の候補.json のパス>" の形で、もう一度実行する。', 2
    FROM 引 WHERE ifnull(プロジェクト, '') = '' OR ifnull(結果, '') = '' OR 確かめた = '' OR 動作 IS NOT '調査結果' OR 余り IS NOT NULL
  UNION ALL SELECT '調査結果', * FROM 調査の中止
  UNION ALL SELECT '値の使いみちの表', '../共通/assets/値の使いみちの表.json ' || iif(形 ->> 'code' = 1, 'が形のファイルに合わない(', 'を形のファイルで確かめられない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 3) || ')。', CASE WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')) THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。' WHEN 形 ->> 'code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE 'スキルを入れ直してから、もう一度実行する。' END, iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')), 8, 2) FROM 使いみちの表 WHERE 形 ->> 'code' > 0
  UNION ALL SELECT '調査結果', '画面の見た目の現状調査結果.json が形かプロジェクトの中身と合わない(' || group_concat(t, '、' ORDER BY r) FILTER (WHERE r <= 5) || iif(count(*) > 5, 'ほか ' || (count(*) - 5) || ' 件', '') || ')。', '調べている間にファイルを変えていないかを確かめてから、もう一度依頼する。', 1 FROM (SELECT t, row_number() OVER (ORDER BY a, rowid) r FROM 外れ) HAVING count(*) > 0
  UNION ALL SELECT '部品の候補', * FROM 一覧の中止
  UNION ALL SELECT 'HTML', '部品の候補の選択.html がないか、部品の候補から作った HTML と違う。', '結果のフォルダに書けるかを確かめてから、もう一度依頼する。', 1 FROM 見る, 引 WHERE (SELECT count(*) FROM 候補) > 10 AND 全文(つなぐ(結果, '部品の候補の選択.html')) IS NOT html;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('画面の見た目の現状調査結果.json は形とプロジェクトの中身に合う')
  UNION ALL SELECT '外れ', CASE WHEN 戻した形 IS NOT NULL THEN (SELECT json_group_array(t ORDER BY a, rowid) FROM 外れ) WHEN 古い形 IS NOT NULL THEN json_array(古い形 ->> 'reason') WHEN 形 ->> 'code' = 0 THEN 番号の外れ ELSE 形 -> 'lines' END FROM 調査;
