-- 目的: 指摘の回の記録と書き戻しの記録から、単位ごとの回数と箇所数を数え、書き戻す、機械へ移す、剪定する、1 回だけ、変更なしの 5 つの状態に仕分けて、仕分け結果.json を書く。判断を頼む項目の閉じた選択肢も書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/classify-repeats.sql --事実 common.mjs プロジェクト:=<プロジェクトのフォルダ> 記録の置き場:=<記録の置き場> 出力:=<仕分け結果.json の書き先> [繰り返しの回数:=<整数。既定 2>] [剪定の回数:=<整数。既定 3>]
-- 終了コード: 0 は書いた。1 は入力の形の外れか、指摘の規則の番号が DESIGN.md にない。2 は引数の誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 基準 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '繰り返しの回数'), '2') r, ifnull((SELECT 値 FROM 値 WHERE 名前 = '剪定の回数'), '3') p;
CREATE VIEW 引数の誤り AS SELECT 1 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('プロジェクト', '記録の置き場', '出力')) < 3 OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 回 AS SELECT r.key ri, r.value ->> '回の識別' id, r.value ->> '日時' 日時, r.value ->> '出どころ' 出どころ, r.value v FROM ファイル f, json_each(f.中身, '$.回') r WHERE f.名前 = '入力';
CREATE TABLE 記録 AS SELECT r.key i, r.value ->> '単位' u, r.value ->> '種類' 種類, r.value ->> '回の日時' 日時, r.value ->> '回の識別' id, r.value ->> '規則の番号' 番号, r.value ->> '写し先' 写し先, r.value ->> '移した先' 移した先,
  json_object('種類', r.value ->> '種類', '回の識別', r.value ->> '回の識別', '規則の番号', r.value ->> '規則の番号', '写し先', r.value ->> '写し先', '移した先', r.value ->> '移した先') 件
  FROM ファイル f, json_each(f.中身, '$.記録') r WHERE f.名前 = '入力';
CREATE TABLE 当たり AS SELECT row_number() OVER (ORDER BY 回.ri, f.key) 順, 回.ri, 回.id, 回.日時, 回.出どころ, f.value ->> '単位' u, f.value ->> '識別' 識別, f.value ->> '重さ' 重さ, f.value ->> '画面の指摘' 画面,
  f.value ->> '規則の文' 文, json_object('ファイル', f.value ->> 'ファイル', '行', f.value ->> '行', '引用', f.value ->> '引用') 例 FROM 回, json_each(回.v, '$.指摘') f;
CREATE TABLE 規則 AS SELECT r.key i, r.value ->> '見出し' 見出し, r.value ->> '規則の文' 文, r.value ->> '消した' 消した FROM ファイル f, json_each(f.中身, '$.設計.rules') r WHERE f.名前 = '入力';
CREATE TABLE トークン AS SELECT r.key i, r.value v FROM ファイル f, json_each(f.中身, '$.設計.tokens') r WHERE f.名前 = '入力';
CREATE TABLE 数 AS SELECT CAST(r AS INTEGER) r, CAST(p AS INTEGER) p FROM 基準;
-- 単位が DESIGN.md の規則の番号の形(Colors-01 など)か。lint と axe-core と VRT の単位は、この形にならない
CREATE TABLE 単位 AS SELECT u, min(順) 順, regexp('^(Colors|Typography|Layout|Elevation|Shapes|Motion|Components|Accessibility)-[0-9]{2,}$', u) 規則の形,
  count(DISTINCT id) 回数, count(DISTINCT 識別) 箇所数, max(重さ = '直す') 直す, max(ifnull(画面, 0) NOT IN (0, '')) 画面,
  max(出どころ = 'checking-ui-against-design-md') ui, max(出どころ = 'axe-core') axe, max(出どころ = 'vrt') vrt, max(出どころ IN ('lint', 'checking-ui-against-design-md', 'axe-core')) コード
  FROM 当たり GROUP BY u;
CREATE TABLE 最新 AS SELECT 記録.* FROM 記録 WHERE i = (SELECT max(i) FROM 記録 m WHERE m.u = 記録.u);
CREATE TABLE 既 AS SELECT 単位.u, (SELECT max(i) FROM 規則 r WHERE r.見出し = 単位.u AND 単位.規則の形) i FROM 単位;
CREATE TABLE 止め AS SELECT 単位.u FROM 単位 JOIN 既 ON 既.u = 単位.u LEFT JOIN 規則 r ON r.i = 既.i LEFT JOIN 最新 l ON l.u = 単位.u
  WHERE 単位.規則の形 AND (r.i IS NULL OR r.消した) AND ifnull(l.種類, '') <> '剪定した' ORDER BY 単位.順 LIMIT 1;
CREATE TABLE 回の後 AS SELECT l.u, count(*) FILTER (WHERE 回.出どころ = 'checking-ui-against-design-md') ui数,
  EXISTS(SELECT 1 FROM 当たり a WHERE a.u = l.u AND a.日時 > l.日時) また,
  EXISTS(SELECT 1 FROM 当たり a WHERE a.u = l.u AND a.日時 > l.日時 AND a.出どころ = 'checking-ui-against-design-md') uiに出た
  FROM 最新 l LEFT JOIN 回 ON 回.日時 > l.日時 GROUP BY l.u;
CREATE TABLE 状態 AS SELECT 単位.u,
  CASE WHEN l.u IS NULL THEN iif(単位.回数 >= 数.r, '書き戻す', '1 回だけ')
    WHEN l.種類 = '書き戻した' THEN iif(n.また AND 単位.ui AND 既.i IS NOT NULL, '機械へ移す', '変更なし')
    WHEN l.種類 = '移した' THEN iif(n.ui数 >= 数.p AND NOT n.uiに出た AND ifnull(l.写し先, '') IN ('color', 'radius', 'spacing', 'font-size') AND l.移した先 = 'lint', '剪定する', '変更なし')
    ELSE iif(n.また, '書き戻す', '変更なし') END 状態,
  CASE WHEN l.u IS NULL THEN iif(単位.回数 >= 数.r, '別の回 ' || 単位.回数 || ' 回に出た(基準 ' || 数.r || ' 回)', '別の回 1 回にだけ出た(基準 ' || 数.r || ' 回)')
    WHEN l.種類 = '書き戻した' THEN CASE WHEN n.また AND 単位.ui AND 既.i IS NOT NULL THEN '書き戻した回(' || l.日時 || ')より後の回にも出た'
      WHEN n.また THEN '書き戻したあとも出たが、出どころが機械の検査か、DESIGN.md の規則がないので、機械へ移す対象にならない' ELSE '書き戻した回より後の回に出ていない' END
    WHEN l.種類 = '移した' THEN CASE WHEN n.ui数 >= 数.p AND NOT n.uiに出た AND ifnull(l.写し先, '') IN ('color', 'radius', 'spacing', 'font-size') AND l.移した先 = 'lint' THEN '移した回より後の ' || n.ui数 || ' 回で出ていない(基準 ' || 数.p || ' 回)'
      WHEN n.ui数 >= 数.p AND NOT n.uiに出た THEN '写し先が inline-style なので、規則を消すと lint の規則も消える'
      WHEN n.uiに出た THEN '移したあとも出ている' ELSE '移した回より後の回が ' || n.ui数 || ' 回で、基準 ' || 数.p || ' 回に足りない' END
    ELSE iif(n.また, '剪定したあとに、また出た', '剪定したあとに出ていない') END 理由
  FROM 単位 JOIN 数 JOIN 既 ON 既.u = 単位.u LEFT JOIN 最新 l ON l.u = 単位.u LEFT JOIN 回の後 n ON n.u = 単位.u;
-- 回の識別は、指摘が出た順。その識別の日時は、同じ識別の最初の回のもの
CREATE TABLE 回の順 AS SELECT a.u, a.id, min(a.順) 順, (SELECT 日時 FROM 回 WHERE 回.id = a.id ORDER BY ri LIMIT 1) 日時 FROM 当たり a GROUP BY a.u, a.id;
CREATE TABLE 出力の単位(u TEXT, v TEXT, 状態 TEXT);
INSERT INTO 出力の単位 SELECT 単位.u, json_object('単位', 単位.u,
  '出どころ', json((SELECT json_group_array(出どころ) FROM (SELECT DISTINCT 出どころ FROM 当たり a WHERE a.u = 単位.u ORDER BY 1))),
  '規則の文', (SELECT 文 FROM 当たり a WHERE a.u = 単位.u ORDER BY 順 LIMIT 1), '回数', 単位.回数, '箇所数', 単位.箇所数,
  '回の識別', json((SELECT json_group_array(id) FROM (SELECT id FROM 回の順 g WHERE g.u = 単位.u ORDER BY 順))),
  '最初の回', (SELECT id FROM 回の順 g WHERE g.u = 単位.u ORDER BY 日時, 順 LIMIT 1),
  '最後の回', (SELECT id FROM 回の順 g WHERE g.u = 単位.u ORDER BY 日時 DESC, 順 LIMIT 1),
  '状態', s.状態, '状態の理由', s.理由, '既にある規則の番号', iif(既.i IS NULL, NULL, 単位.u), '重さ', iif(単位.直す, '直す', 'できれば直す'),
  '確かめる場所', CASE WHEN 単位.コード AND (単位.画面 OR 単位.axe OR 単位.vrt) THEN 'コードと画面' WHEN 単位.画面 OR 単位.axe OR 単位.vrt THEN '画面' ELSE 'コード' END,
  '違反の例', json((SELECT 例 FROM 当たり a WHERE a.u = 単位.u ORDER BY 日時 DESC, 順 DESC LIMIT 1)),
  '書き戻しの記録の最新の件', json(l.件)), s.状態
  FROM 単位 JOIN 状態 s ON s.u = 単位.u JOIN 既 ON 既.u = 単位.u LEFT JOIN 最新 l ON l.u = 単位.u;
-- 剪定の単位は、指摘が 0 件のため、指摘の回の記録に現れない。書き戻しの記録の最新の件が「移した」の単位を足す
CREATE TABLE 剪定 AS SELECT l.u, l.id, l.件, n.ui数, (SELECT min(i) FROM 規則 r WHERE r.見出し = l.番号 AND l.番号 <> '') ri,
  n.ui数 >= 数.p AND ifnull(l.写し先, '') IN ('color', 'radius', 'spacing', 'font-size') AND l.移した先 = 'lint' 条件
  FROM 最新 l JOIN 回の後 n ON n.u = l.u JOIN 数 WHERE l.種類 = '移した' AND l.u NOT IN (SELECT u FROM 単位);
INSERT INTO 出力の単位 SELECT t.u, json_object('単位', t.u, '出どころ', json_array('checking-ui-against-design-md'), '規則の文', ifnull(r.文, t.u), '回数', 1, '箇所数', 1,
  '回の識別', json_array(t.id), '最初の回', t.id, '最後の回', t.id,
  '状態', iif(t.条件 AND r.i IS NOT NULL AND NOT r.消した, '剪定する', '変更なし'),
  '状態の理由', iif(t.条件 AND r.i IS NOT NULL AND NOT r.消した, '移した回より後の ' || t.ui数 || ' 回で出ていない(基準 ' || 数.p || ' 回)', '移した回より後の回が ' || t.ui数 || ' 回で、基準 ' || 数.p || ' 回に足りないか、剪定できない写し先'),
  '既にある規則の番号', iif(r.i IS NOT NULL AND NOT r.消した, r.見出し, NULL), '重さ', '直す', '確かめる場所', 'コード',
  '違反の例', json_object('ファイル', NULL, '行', NULL, '引用', NULL), '書き戻しの記録の最新の件', json(t.件)), iif(t.条件 AND r.i IS NOT NULL AND NOT r.消した, '剪定する', '変更なし')
  FROM 剪定 t JOIN 数 LEFT JOIN 規則 r ON r.i = t.ri;
CREATE VIEW 入力の問題(順, 場所, 理由, 直し方, 終了) AS
  SELECT 0, '引数', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する', 2 FROM 引数の誤り
  UNION ALL SELECT 1, '入力', 中身 ->> '理由', 中身 ->> '直し方', 中身 ->> '終了' FROM ファイル WHERE 名前 = '読みの誤り'
  UNION ALL SELECT 6 + (名前 = '剪定の回数'), 名前, '--' || 名前 || ' の値 ' || 値 || ' が正の整数でない', '正の整数を渡す', 2 FROM 値 WHERE 名前 IN ('繰り返しの回数', '剪定の回数') AND NOT regexp('^[1-9][0-9]*$', 値)
  UNION ALL SELECT 8, u, '単位 ' || u || ' は規則の番号の形だが、DESIGN.md に生きた規則がない', 'DESIGN.md を、指摘を出した版に戻すか、その回を記録から外す', 1 FROM 止め;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM 入力の問題 ORDER BY 順;
CREATE VIEW 並び AS SELECT v, 状態, row_number() OVER (ORDER BY u) 順 FROM 出力の単位;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 解く((SELECT 値 FROM 値 WHERE 名前 = '出力')), '形', '../references/仕分け結果.schema.json', 'json', json_object(
    '基準', json((SELECT json_object('繰り返しの回数', r, '剪定の回数', p) FROM 数)),
    '単位', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 並び ORDER BY 順))),
    '規則の候補', json((SELECT json_group_array(見出し) FROM (SELECT 見出し FROM 規則 WHERE NOT 消した ORDER BY i))),
    'トークンの候補', json((SELECT json_group_array(v) FROM (SELECT v FROM トークン ORDER BY i))))))
  UNION ALL SELECT '形の外れ', json_object('理由', '仕分け結果.json が形「仕分け結果」に合わない', '次', '外れた欄の値を、形のファイルが決める値に直す', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'フォルダの権限を確かめる', '終了', 1)
  UNION ALL SELECT '表示', json_array((SELECT '{' || ifnull(group_concat(json_quote(状態) || ':' || n, ','), '') || '}' FROM (SELECT 状態, count(*) n, min(順) m FROM 並び GROUP BY 状態 ORDER BY m)));
