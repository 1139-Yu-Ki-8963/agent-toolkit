-- 目的: 仕分け結果と判断の結果から、書き戻しの案(規則の追加、規則の強化、機械へ移す、剪定)を作り、案の JSON と見るだけの HTML を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/書き戻しの案.sql --事実 common.mjs プロジェクト:=<プロジェクトのフォルダ> 記録の置き場:=<記録の置き場> 仕分け:=<仕分け結果.json> 判断:=<判断の結果.json> 結果:=<結果のフォルダ>
-- 書くもの: <結果のフォルダ> の 書き戻しの案.json と 書き戻しの案.html。案の規則の形は、決定の記録の規則の形から、中身から作る番号を除いた形で、書く前に確かめる
-- 終了コード: 0 は書いた。1 は入力の形の外れか、規則が見つからない。2 は引数の誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 入力 AS SELECT t.key AS k, t.value AS j FROM ファイル, json_each(中身) t WHERE 名前 = '入力';
CREATE TABLE 出典 AS SELECT e.key AS i, e.value ->> '文書の id' AS id, e.value ->> '状態' = '決定の記録' AS 決定 FROM 入力, json_each(j, '$.出典') e WHERE k = '決定';
CREATE TABLE 元 AS SELECT (SELECT id FROM 出典 WHERE 決定 ORDER BY i LIMIT 1) AS id;
CREATE TABLE 設計 AS SELECT r.key AS i, r.value ->> '見出し' AS 見出し, r.value AS v FROM 入力, json_each(j, '$.rules') r WHERE k = '設計' AND NOT r.value ->> '消した';
-- 規則の元の形。決定の記録にある規則は、案の承認が番号の付け直しで古くならないように、中身から作る番号を外す
CREATE TABLE 規則 AS SELECT 0 AS 元, r.key AS i, r.value ->> '見出し' AS 見出し, json_set(json_remove(r.value, '$.識別'), '$.採らなかった決まり', json((SELECT json_group_array(json_remove(x.value, '$.識別', '$.番号') ORDER BY x.key) FROM json_each(r.value, '$.採らなかった決まり') x))) AS v FROM 入力, json_each(j, '$.規則') r WHERE k = '決定'
  UNION ALL SELECT 1, i, 見出し, json_remove(json_object('頭の語', v ->> '頭の語', '番号', v ->> '番号', '見出し', 見出し, '規則の文', v ->> '規則の文',
    '出典', CASE WHEN v ->> '$.出典.文書の id' IN (SELECT id FROM 出典) THEN json_object('文書の id', v ->> '$.出典.文書の id', 'ファイル', v ->> '$.出典.ファイル', '行', NULL, '文', v ->> '$.出典.文') ELSE json_object('文書の id', (SELECT id FROM 元), 'ファイル', NULL, '行', NULL, '文', '既にある DESIGN.md の規則 ' || 見出し) END,
    '重さ', v ->> '$.項目.重さ', '確かめる場所', v ->> '$.項目.確かめる場所', '決まりの対象', v ->> '$.項目.決まりの対象', '合格の例', v ->> '$.項目.合格の例', '違反の例', v ->> '$.項目.違反の例',
    'トークン', json((SELECT json_group_array(trim(value) ORDER BY key) FROM json_each(分ける(v ->> '$.項目.トークン', '、')) WHERE v ->> '$.項目.トークン' <> 'なし')), '番号の由来', '既にある規則 ' || 見出し, '採らなかった決まり', json_array()), iif(ifnull(v ->> '$.項目.決まりの対象', '') = '', '$.決まりの対象', '$.なし')) FROM 設計;
CREATE TABLE 判断 AS SELECT 種, 単位, v FROM (SELECT b.key AS 種, e.value ->> '単位' AS 単位, e.value AS v, row_number() OVER (PARTITION BY b.key, e.value ->> '単位' ORDER BY e.key) AS 回目 FROM 入力, json_each(j) b, json_each(b.value) e WHERE k = '判断' AND b.key IN ('書き戻し', '写し先')) WHERE 回目 = 1;
CREATE TABLE 単位 AS SELECT u.key AS i, u.value ->> '単位' AS 単位, u.value AS u, u.value ->> '状態' AS 状態, d.v AS d, CASE u.value ->> '状態' WHEN '書き戻す' THEN nullif(d.v ->> '原因の規則の番号', 'なし') WHEN '機械へ移す' THEN u.value ->> '既にある規則の番号' ELSE ifnull(u.value ->> '$.書き戻しの記録の最新の件.規則の番号', u.value ->> '既にある規則の番号') END AS 番
  FROM 入力, json_each(j, '$.単位') u LEFT JOIN 判断 d ON d.単位 = u.value ->> '単位' AND d.種 = iif(u.value ->> '状態' = '書き戻す', '書き戻し', '写し先') WHERE k = '仕分け' AND u.value ->> '状態' IN ('書き戻す', '機械へ移す', '剪定する');
CREATE TABLE 移せない AS SELECT i, 単位 FROM 単位 WHERE 状態 = '機械へ移す' AND d ->> '写し先' = 'なし';
DELETE FROM 単位 WHERE i IN (SELECT i FROM 移せない);
-- 頭の語ごとに、決定の記録と DESIGN.md の最大の番号の次から付ける
CREATE TABLE 新しい番号 AS SELECT i, d ->> '頭の語' AS 頭, row_number() OVER (PARTITION BY d ->> '頭の語' ORDER BY i) + max(ifnull((SELECT value FROM 入力, json_each(j, '$.規則の番号の最大') WHERE k = '決定' AND key = d ->> '頭の語'), 0), ifnull((SELECT value FROM 入力, json_each(j, '$.max') WHERE k = '設計' AND key = d ->> '頭の語'), 0)) AS 番号 FROM 単位 WHERE 状態 = '書き戻す' AND 番 IS NULL;
CREATE TABLE 作り AS SELECT x.*, CASE 状態 WHEN '書き戻す' THEN iif(番 IS NULL, 0, 1) WHEN '機械へ移す' THEN 2 ELSE 3 END AS 種, そろえ(ifnull(u ->> '$.違反の例.引用', u ->> '規則の文')) AS 違反,
  (SELECT v FROM 規則 WHERE 見出し = 番 ORDER BY 元, 規則.i LIMIT 1) AS 元の, iif(番 IS NULL, 頭 || printf('-%02d', 番号), 番) AS 見出し, 頭, 番号 FROM 単位 x LEFT JOIN 新しい番号 USING (i);
CREATE TABLE 案 AS SELECT 単位, u, d, 種, 見出し, (SELECT value FROM json_each('["規則の追加","規則の強化","機械へ移す","剪定"]') WHERE key = 種) AS 種類, CASE 種
  WHEN 0 THEN json_object('頭の語', 頭, '番号', 番号, '見出し', 見出し, '規則の文', そろえ(d ->> '規則の文'), '出典', json_object('文書の id', (SELECT id FROM 元), 'ファイル', NULL, '行', NULL, '文', '繰り返した指摘(単位 ' || 単位 || '、別の回 ' || (u ->> '回数') || ' 回、' || (u ->> '箇所数') || ' 箇所)から書き戻した規則'),
    '重さ', u ->> '重さ', '確かめる場所', u ->> '確かめる場所', '合格の例', そろえ(d ->> '合格の例'), '違反の例', 違反, '例文の出どころ', '実行者が書いた', 'トークン', d -> 'トークン', '番号の由来', '新規', '採らなかった決まり', json_array())
  WHEN 1 THEN json_set(元の, '$.規則の文', そろえ(d ->> '規則の文'), '$.合格の例', そろえ(d ->> '合格の例'), '$.違反の例', 違反, '$.トークン', d -> 'トークン', '$.重さ', iif(u ->> '重さ' = '直す' AND 元の ->> '重さ' = 'できれば直す', '直す', 元の ->> '重さ'), '$.例文の出どころ', '実行者が書いた')
  WHEN 2 THEN json_set(元の, '$.規則の文', そろえ(d ->> '規則の文'), '$.確かめる場所', iif(元の ->> '確かめる場所' = '画面', 'コードと画面', 元の ->> '確かめる場所'), '$.トークン', json((SELECT json_group_array(t ORDER BY n) FROM (SELECT t, min(n) AS n FROM (SELECT value AS t, key AS n FROM json_each(元の, '$.トークン')
    UNION ALL SELECT c.value, 100000 + c.key FROM 入力, json_each(j, '$.トークンの候補') c WHERE k = '仕分け' AND instr(そろえ(d ->> '規則の文'), c.value)) GROUP BY t)))) END AS 規則 FROM 作り;
-- 種類の順、同じ種類は単位の名前の順に並べ、実行のたびに案の番号が同じになるようにする
CREATE TABLE 並び AS SELECT *, row_number() OVER (ORDER BY 種, 単位) AS n, CASE 種 WHEN 2 THEN d ->> '写し先' WHEN 3 THEN u ->> '$.書き戻しの記録の最新の件.写し先' ELSE 'なし' END AS 写し先, CASE 種 WHEN 2 THEN 'lint' WHEN 3 THEN u ->> '$.書き戻しの記録の最新の件.移した先' ELSE 'なし' END AS 移す先, iif(種 = 3, 見出し, NULL) AS 消す FROM 案;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が足りない', '書き出す.mjs 決まり/書き戻しの案.sql --事実 common.mjs プロジェクト:=<プロジェクトのフォルダ> 記録の置き場:=<記録の置き場> 仕分け:=<仕分け結果.json> 判断:=<判断の結果.json> 結果:=<結果のフォルダ> の形で実行する', 2 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('プロジェクト', '記録の置き場', '仕分け', '判断', '結果')) < 5 OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT '入力', 中身 ->> '理由', 中身 ->> '直し方', 中身 ->> '終了' FROM ファイル WHERE 名前 = '読みの誤り'
  UNION ALL SELECT '出典', '決定の記録に、状態が「決定の記録」の出典がない', 'スキル generating-design-decision-record を流し直す', 1 FROM 元 WHERE id IS NULL AND EXISTS(SELECT 1 FROM 入力)
  UNION ALL SELECT * FROM (SELECT 単位, iif(種 = 3, '剪定する規則 ' || 番 || ' が DESIGN.md にない', '規則 ' || 番 || ' が、決定の記録にも DESIGN.md にもない'), iif(種 = 3, 'DESIGN.md を確かめる', 'DESIGN.md を、指摘を出した版に戻すか、その単位を外す'), 1 FROM 作り WHERE 種 IN (1, 2) AND 元の IS NULL OR 種 = 3 AND 番 NOT IN (SELECT 見出し FROM 設計) ORDER BY i);
CREATE VIEW 字(n, i, 名, 値) AS SELECT n, key, substr(value, 1, instr(value, '=') - 1), CASE substr(value, instr(value, '=') + 1) WHEN '消す' THEN 消す WHEN '写' THEN 写し先 WHEN '移' THEN 移す先 WHEN 'トークン' THEN ifnull((SELECT group_concat(t.value, '、' ORDER BY t.key) FROM json_each(規則, '$.トークン') t), 'なし') ELSE 規則 ->> substr(value, instr(value, '=') + 1) END
  FROM 並び, json_each(CASE 種 WHEN 3 THEN '["消す規則=消す","写し先=写","移した先=移"]' WHEN 2 THEN '["規則の文=規則の文","重さ=重さ","確かめる場所=確かめる場所","合格の例=合格の例","違反の例=違反の例","トークン=トークン","写し先=写","移す先=移"]' ELSE '["規則の文=規則の文","重さ=重さ","確かめる場所=確かめる場所","合格の例=合格の例","違反の例=違反の例","トークン=トークン"]' END);
CREATE VIEW 文字参照(元, 後) AS SELECT s, replace(replace(replace(replace(s, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') FROM (SELECT 値 AS s FROM 字 UNION SELECT 単位 FROM 並び UNION SELECT 見出し FROM 並び UNION SELECT group_concat(単位, '、' ORDER BY i) FROM 移せない);
CREATE TABLE いつ AS SELECT json_extract(j, '$[#-1].日時') AS t FROM 入力 WHERE k = '回';
CREATE TABLE 頁 AS SELECT '<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>書き戻しの案</title>
<style>
' || 全文(値 || '/assets/skill-output.css') || '
</style>
<script>
' || 全文(値 || '/assets/skill-output-theme.js') || '
</script>
</head>
<body>
<main>
<h1>書き戻しの案</h1>
<p class="so-sub">最新の回の日時: ' || (SELECT t FROM いつ) || '。案は ' || (SELECT count(*) FROM 並び) || ' 件。答えはチャットで伝える。</p>
' || ifnull((SELECT '<p class="so-sub">機械へ移せない単位: ' || 後 || '(規則の文が値を限る形にならない)。</p>' FROM 文字参照 WHERE 元 = (SELECT group_concat(単位, '、' ORDER BY i) FROM 移せない)), '') || '
' || ifnull((SELECT group_concat('<section class="so-card"><h2>' || printf('P%03d', n) || ' ' || 種類 || ' ' || (SELECT 後 FROM 文字参照 WHERE 元 = 見出し) || '</h2><p class="so-sub">単位 ' || (SELECT 後 FROM 文字参照 WHERE 元 = 単位) || '。別の回 ' || (u ->> '回数') || ' 回、' || (u ->> '箇所数') || ' 箇所で出た。</p><table class="so-table"><tbody>'
  || (SELECT group_concat('<tr><th>' || 名 || '</th><td>' || (SELECT 後 FROM 文字参照 WHERE 元 = 字.値) || '</td></tr>', '' ORDER BY i) FROM 字 WHERE 字.n = 並び.n) || '</tbody></table></section>', char(10) ORDER BY n) FROM 並び), '<p>書き戻す案はありません。</p>') || '
</main>
</body>
</html>
' AS h FROM 値 WHERE 名前 = 'スキルのフォルダ';
CREATE VIEW 出す物(名前, 中身) AS SELECT '書く', json_array(json_object('先', つなぐ(値, '書き戻しの案.json'), '形', '../references/書き戻しの案.schema.json', 'json', json_object('作った日時', (SELECT t FROM いつ), '案', json((SELECT json_group_array(json_object('単位', 単位, '種類', 種類, '規則の番号', 見出し, '写し先', 写し先, '移す先', 移す先, '決定の記録に書く規則', json(規則), '消す規則', 消す,
    '根拠', json_object('回数', u ->> '回数', '箇所数', u ->> '箇所数', '回の識別', u -> '回の識別'), '識別', 'plan-' || substr(sha256(単位 || '|' || 種類), 1, 16), '番号', printf('P%03d', n), '内容のハッシュ', sha256(json_object('種類', 種類, '規則', json(規則), '消す', 消す))) ORDER BY n) FROM 並び)))),
    json_object('先', つなぐ(値, '書き戻しの案.html'), '中身', (SELECT h FROM 頁))) FROM 値 WHERE 名前 = '結果'
  UNION ALL SELECT '形の外れ', '{"理由":"書き戻しの案.json が形「書き戻しの案」に合わない","次":"外れた欄の値を、形のファイルが決める値に直す","終了":1}'
  UNION ALL SELECT '表示', json_array(json_object('案の件数', (SELECT count(*) FROM 並び), '聞き取りの組', json((SELECT json_group_array(json(g) ORDER BY m) FROM (SELECT (n - 1) / 10 AS m, json_group_array(printf('P%03d', n) || ' ' || 種類 || ' ' || 見出し || '(単位 ' || 単位 || '、別の回 ' || (u ->> '回数') || ' 回): ' || iif(種 = 3, 見出し || ' を消す', 規則 ->> '規則の文') ORDER BY n) AS g FROM 並び GROUP BY m))), '機械へ移せない単位', json((SELECT json_group_array(単位 ORDER BY i) FROM 移せない))) || '');
