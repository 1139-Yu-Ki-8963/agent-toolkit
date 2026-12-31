-- step 3-2 で、実行者が決めた部品の候補の JSON の名前の根拠から部品の作りの名前を作り、集めた部品と重なる候補を外し、残った候補に識別と番号を付けて 確かめた部品の候補.json に書き、10 件ずつの組の質問の文を出す(形とつながりは、決まり/部品の候補の表.sql が先に確かめる)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/部品の候補の確かめ.sql 動作:=候補 候補:=<部品の候補の JSON> プロジェクト:=<プロジェクトのフォルダ> 結果:=<結果のフォルダ>
-- 終了コード: 0 は確かめた(外した候補があってもよい)。1 は形かつながりに合わないか、名前の根拠から名前を作れない(直して、もう一度実行する)。2 は呼び出しの誤りか、「決まらない」が 1 件以上あるか、読めないか、書けない。8 は前提ツールの Ajv 一式がない
-- 先に: ../../../共通/scripts/決まり/調査結果を読む.sql
-- 先に: 部品の候補の表.sql
CREATE TABLE 案 AS SELECT c.key i, c.value v, c.value ->> 'ファイル' f, c.value ->> '行' n, c.value ->> '引用' q, c.value ->> '部品と見た理由' 理由 FROM 一覧, json_each(j, '$.候補') c WHERE 名 = '部品の候補';
CREATE TABLE 根拠 AS SELECT e.key k, e.value ->> 'ファイル' f, e.value ->> '候補の行' c, e.value ->> '行' n, e.value ->> '引用' q FROM 一覧, json_each(j, '$.名前の根拠') e WHERE 名 = '部品の候補';
CREATE TABLE 決まらない AS SELECT u.key k, (u.value ->> 'ファイル') || ':' || (u.value ->> '行') 所, u.value ->> '理由' 理由 FROM 一覧, json_each(j, '$.決まらない') u WHERE 名 = '部品の候補';
CREATE TABLE 文 AS SELECT i, ifnull((SELECT group_concat(e.q, char(10) ORDER BY k) FROM 根拠 e WHERE e.f = 案.f AND e.c = 案.n), '') t FROM 案;
-- タグは createElement と h の最初の引数と文字列の中の開きタグ、type は属性と代入と setAttribute、クラスは class と className への代入と setAttribute と classList.add の、決まった文字だけから取る
CREATE TABLE 語 AS SELECT i,
  (SELECT json_group_array(DISTINCT value) FROM json_each(全部の語('(?<=(?:createElement|\bh)\(\s*["''`])[A-Za-z][\w:-]*(?=["''`])|(?<=<)[A-Za-z][\w:-]*', t))) タグ,
  (SELECT json_group_array(DISTINCT value) FROM json_each(全部の語('(?:\btype["'']?\s*[=:]\s*|setAttribute\(\s*["'']type["'']\s*,\s*)["''`]([^"''`\s\]]+)["''`]', t))) 種類,
  (SELECT group_concat('.' || c, '' ORDER BY o) FROM (SELECT c, min(o) o FROM (
    SELECT w.value c, a.key * 1000 + w.key o FROM json_each(全部の語('(?:\bclass(?:Name)?["'']?\s*[=:]\s*|setAttribute\(\s*["'']class["'']\s*,\s*)(?:"(?=[^"''`]*")|''(?=[^"''`]*'')|`(?=[^"''`]*`))([^"''`]*)', t)) a, json_each(分ける(a.value, '\s+')) w
    UNION ALL SELECT w.value, 1000000000 + a.key * 1000000 + b.key * 1000 + w.key FROM json_each(全部の語('classList\.add\(([^)]*)\)', t)) a, json_each(全部の語('["''`]([^"''`]*)["''`]', a.value)) b, json_each(分ける(b.value, '\s+')) w) WHERE c <> '' GROUP BY c)) クラス
  FROM 文;
INSERT INTO 名 SELECT i, (タグ ->> 0) || ifnull('[type=' || (種類 ->> 0) || ']', '') || ifnull(クラス, '') FROM 語 WHERE json_array_length(タグ) = 1;
-- 文字の連結と埋め込みは、実行のときに値が変わるので、名前を作らない
CREATE TABLE 名の誤り AS SELECT i, CASE WHEN regexp('["''`]\s*\+|\+\s*["''`]|\$\{', t) THEN '引用が、文字の連結か埋め込みを持つ' WHEN json_array_length(タグ) <> 1 THEN '引用にタグを決める文が 1 つでない(' || json_array_length(タグ) || ' 種類)' WHEN json_array_length(種類) > 1 THEN '引用に type 属性の値が 2 種類以上ある'
  WHEN NOT regexp('^[A-Za-z][\w:-]*(?:\[type=[^\]\s]+\])?(?:\.[^.\s[\]]+)*$', 名前) THEN '引用から作った名前 ' || 名前 || ' が、「タグ[type=値].クラス.クラス」の形でない' END 誤り FROM 文 JOIN 語 USING (i) LEFT JOIN 名 USING (i);
CREATE TABLE 外れ AS SELECT 0 a, k b, CASE WHEN NOT EXISTS(SELECT 1 FROM 案 WHERE f = e.f AND n = e.c) THEN '/名前の根拠/' || k || '/候補の行: ' || f || ':' || c || ' の候補がない。直し方: 候補の欄「ファイル」と「行」と同じ値にする'
    WHEN abs(n - c) > 10 THEN '/名前の根拠/' || k || '/行: ' || n || ' が、候補の行 ' || c || ' の前後 10 行にない。直し方: 前後 10 行の中の文にする' END t FROM 根拠 e
  UNION ALL SELECT 1, i, '/候補/' || i || ' の名前の根拠: ' || 誤り || '。直し方: タグ、type 属性、クラスを決める文だけを写す。決まった文字で書いた文がないときは、この箇所を候補から外す' FROM 名の誤り;
DELETE FROM 外れ WHERE t IS NULL;
CREATE TABLE 集めた部品 AS SELECT p.value ->> 'タグ' タグ, p.value ->> '種類の属性' 種類, (SELECT json_group_array(value ORDER BY value) FROM json_each(p.value, '$.クラス')) クラス, p.value -> '出現' 出現 FROM 調査, json_each(戻した形, '$.部品') p;
CREATE TABLE 場所 AS SELECT DISTINCT o.value ->> 'ファイル' f, o.value ->> '行' n FROM 集めた部品, json_each(出現) o;
CREATE TABLE 分け AS SELECT i, 作り.名前, v, f, n, q, 理由, CASE WHEN f NOT IN (SELECT x.value ->> 'パス' FROM 調査, json_each(戻した形, '$.調べた範囲.ファイル') x) THEN 'ファイルが調べた範囲にない'
    WHEN (f, n) IN (SELECT f, n FROM 場所) THEN 'collect-inventory.mjs が集めた部品と同じ場所'
    WHEN EXISTS(SELECT 1 FROM 集めた部品 p WHERE p.タグ = 作り.タグ AND p.種類 IS 作り.種類 AND p.クラス = 作り.クラス) THEN 'collect-inventory.mjs が集めた部品と同じ作りの名前' END 外す FROM 案 JOIN 作り USING (i);
UPDATE 分け SET 外す = '同じ場所の候補が前にある' WHERE 外す IS NULL AND i > (SELECT min(x.i) FROM 分け x WHERE x.f = 分け.f AND x.n = 分け.n AND x.外す IS NULL);
INSERT INTO 候補 SELECT i, 'c-' || substr(sha256(concat_ws(char(10), f, n, q, 名前)), 1, 16), row_number() OVER (ORDER BY i), 名前, f, n, q, 理由, NULL FROM 分け WHERE 外す IS NULL;
INSERT INTO 聞く SELECT 番号, 番号, 名前, f, n, 理由 FROM 候補;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/部品の候補の確かめ.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/部品の候補の確かめ.sql" 動作:=候補 候補:="<部品の候補の JSON のパス>" プロジェクト:="<プロジェクトのフォルダ>" 結果:="<結果のフォルダ>" の形で、もう一度実行する。', 2
    FROM 引 WHERE ifnull(候補道, '') = '' OR ifnull(プロジェクト, '') = '' OR ifnull(結果, '') = '' OR 動作 IS NOT '候補' OR 余り IS NOT NULL
  UNION ALL SELECT '部品の候補', * FROM 一覧の中止
  UNION ALL SELECT '調査結果', * FROM 調査の中止
  UNION ALL SELECT '決まらない', '部品かが決まらない箇所がある(' || group_concat(所 || ' ' || 理由, '、' ORDER BY k) || ')。', '挙がった箇所を部品とするかを決めて、「' || (SELECT 所 FROM 決まらない WHERE k = 0) || ' は部品とする」か「部品としない」のように、すべての箇所の答えを依頼の文に書いて、もう一度依頼する。', 2 FROM 決まらない HAVING count(*) > 0
  UNION ALL SELECT '名前の根拠', '名前の根拠が合わない(' || group_concat(t, '、' ORDER BY a, b) || ')。', 'リファレンスの「結果の形」の章のとおりに、候補の JSON を直してから、同じコマンドをもう一度実行する。', 1 FROM (SELECT * FROM 外れ ORDER BY a, b LIMIT 20) HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 道(親(候補道), '確かめた部品の候補.json'), 'json', json_object('候補', json((SELECT json_group_array(json_patch(json_object('識別', c.識別, '番号', c.番号, '名前', c.名前), v) ORDER BY i) FROM 分け JOIN 候補 c ON 順 = i)),
    '外した候補', json((SELECT json_group_array(json_object('名前', 名前, '理由', 外す) ORDER BY i) FROM 分け WHERE 外す IS NOT NULL))), '形', '../references/確かめた部品の候補.schema.json')) FROM 引
  UNION ALL SELECT '表示', json_array(json_object('確かめに合った候補の件数', (SELECT count(*) FROM 候補), '外した候補の件数', (SELECT count(*) FROM 分け WHERE 外す IS NOT NULL), '聞く候補の件数', (SELECT count(*) FROM 候補), '聞く候補の番号', json((SELECT json_group_array(番号 ORDER BY 番号) FROM 候補)), '質問の文の一覧', json((SELECT json_group_array(json(v) ORDER BY 組) FROM 質問))) || '')
  UNION ALL SELECT '形の外れ', json_object('理由', '書く 確かめた部品の候補.json が形のファイルに合わない({最初})。', '次', '外れの行が挙げる欄の値を、部品の候補の JSON で直してから、もう一度実行する。', '終了', 2)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 2);
