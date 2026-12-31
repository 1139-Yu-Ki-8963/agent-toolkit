-- 先に: 調査結果を選ぶ.sql
-- 先に: ../../../共通/scripts/決まり/調査結果を読む.sql
-- 目的: step 2-4 で、プロジェクトのフォルダの名前が最も新しい画面の見た目の現状調査結果のフォルダの 画面の見た目の現状調査結果.json を決め、読む直前に、形のファイル(../共通/references/画面の見た目の現状調査結果.schema.json)と、引用の番号と、引用がプロジェクトのファイルのその行にあることを確かめ、ファイルごとの sha256 が今のファイルと合うか、外部の読み込みのうち種類が stylesheet でリポジトリの中が true の css がプロジェクトの中にあるかを確かめる。build-choices.mjs も、書く直前に同じ決まりで確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/find-inventory.sql プロジェクト:="<プロジェクトのフォルダ>"
-- 書くもの: なし(標準出力に {"画面の見た目の現状調査結果.json", "フォルダ"(その親のフォルダ), "css"(パスの配列)} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
-- 終了コード: 0 は決めた。1 は画面の見た目の現状調査結果がないか読めない、古い形である、形かつながりの確かめに外れる、画面の見た目の現状調査結果の sha256 が今のファイルと違う、css の読み込みの先がプロジェクトの中にない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 外れの行 AS SELECT key AS i, value AS l FROM (SELECT CASE WHEN 形 -> '$.lines' <> '[]' THEN 形 -> '$.lines' WHEN 番号の外れ <> '[]' THEN 番号の外れ ELSE 引用の外れ END AS s FROM 調査 WHERE 中身 IS NOT NULL AND 古い形 IS NULL), json_each(s);
CREATE TABLE 変わったファイル AS SELECT e.key AS i, e.value ->> 'パス' AS p FROM 調査, 選んだ所, json_each(戻した形, '$.調べた範囲.ファイル') e WHERE ハッシュ(つなぐ(project, e.value ->> 'パス')) IS NOT e.value ->> 'sha256';
-- 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す
CREATE TABLE 読み込み AS SELECT i, f, n, 先, project, 道1, 道2, 裸, CASE WHEN ファイルか(道1) AND substr(道1, 1, length(根)) = 根 THEN 道1 WHEN ファイルか(道2) AND substr(道2, 1, length(根)) = 根 THEN 道2 END AS 直
  FROM (SELECT *, つなぐ(project, './' || 親(ifnull(f, '.')) || '/' || 的) AS 道1, つなぐ(project, './' || 裸) AS 道2, rtrim(project, '/') || '/' AS 根 FROM (SELECT *, 分ける(的, '^(?:[.]/|/)+') ->> '$[#-1]' AS 裸 FROM (
    SELECT e.key AS i, e.value ->> 'ファイル' AS f, e.value ->> '行' AS n, e.value ->> '先' AS 先, 分ける(e.value ->> '先', '[?#]') ->> 0 AS 的, project FROM 調査, 選んだ所, json_each(戻した形, '$.外部.読み込み') e WHERE e.value ->> '種類' = 'stylesheet' AND json_type(e.value, '$.リポジトリの中') = 'true')));
-- 名前の順に調べるように、フォルダの区切りを、どの字よりも小さい字にして並べる
CREATE TABLE すべてのファイル AS SELECT value AS f, replace(value, '/', char(1)) AS 順 FROM (SELECT DISTINCT project FROM 読み込み WHERE 直 IS NULL AND 裸 <> ''), json_each(一覧(project, 1))
  WHERE NOT value REGEXP '(^|/)(node_modules|[.]git|design-inventory-results|design-system-results|design-decision-results|design-md-results)/' AND ファイルか(project || '/' || value) AND NOT リンクか(project || '/' || value);
CREATE TABLE css AS SELECT i, f, n, 先, ifnull(直, iif(裸 = '', NULL, project || '/' || (SELECT a.f FROM すべてのファイル a WHERE substr('/' || a.f, -length(裸) - 1) = '/' || 裸 ORDER BY 順 LIMIT 1))) AS p FROM 読み込み;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/find-inventory.sql の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/find-inventory.sql" プロジェクト:="<プロジェクトのフォルダ>" の形で、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 選んだ所) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 置き場, '画面の見た目の現状調査結果のフォルダ ' || 置き場 || ' の下にフォルダがない。', 'reporting-repository-design-inventory で画面の見た目の現状調査をしてから、もう一度依頼する。', 1 FROM 選んだ所 WHERE フォルダ IS NULL
  UNION ALL SELECT フォルダ, '最も新しい画面の見た目の現状調査結果のフォルダ ' || フォルダ || ' に 画面の見た目の現状調査結果.json がない。', 'reporting-repository-design-inventory で画面の見た目の現状調査をしてから、もう一度依頼する。', 1 FROM 選んだ所, 調査 WHERE NOT 在るか(道)
  UNION ALL SELECT 道, '画面の見た目の現状調査結果.json ' || 道 || ' を JSON として読めない(' || (分ける(ifnull(JSONの誤り(道), 読めない理由(道)), '\n') ->> 0) || ')。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。', 1 FROM 調査 WHERE 在るか(道) AND 中身 IS NULL
  UNION ALL SELECT 道, 古い形 ->> 'reason', 古い形 ->> 'next', 1 FROM 調査 WHERE 古い形 IS NOT NULL
  UNION ALL SELECT 道, '画面の見た目の現状調査結果.json ' || 道 || ' が、形のファイルかつながりの一覧と合わない(' || (SELECT group_concat(l, '。' ORDER BY i) FROM 外れの行 WHERE i < 5) || iif(件 > 5, '。ほか ' || (件 - 5) || ' 件', '') || ')。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。', 1 FROM 調査, (SELECT count(*) AS 件 FROM 外れの行) WHERE 件 > 0
  UNION ALL SELECT 道, '画面の見た目の現状調査結果.json の sha256 が今のファイルと違う(' || (SELECT group_concat(p, '、' ORDER BY i) FROM (SELECT * FROM 変わったファイル ORDER BY i LIMIT 5)) || iif(件 > 5, 'ほか ' || (件 - 5) || ' 件', '') || ')。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。', 1 FROM 調査, (SELECT count(*) AS 件 FROM 変わったファイル) WHERE 件 > 0
  UNION ALL SELECT * FROM (SELECT f, 'css ' || 先 || '(' || f || ':' || n || ')がプロジェクトの中に見つからない。', '画面の見た目の現状調査結果.json の外部の読み込みの ' || 先 || ' と、そのファイルがプロジェクトの中にあるかを確かめる。', 1 FROM css WHERE p IS NULL ORDER BY i);
CREATE VIEW 決めた所 AS SELECT json_object('画面の見た目の現状調査結果.json', 道, 'フォルダ', フォルダ, 'css', json((SELECT json_group_array(p ORDER BY i) FROM (SELECT p, min(i) AS i FROM css GROUP BY p)))) AS o FROM 調査, 選んだ所 WHERE 戻した形 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(o) FROM 決めた所 UNION ALL SELECT '所', o FROM 決めた所 UNION ALL SELECT '調査', 戻した形 FROM 調査 WHERE 戻した形 IS NOT NULL;
