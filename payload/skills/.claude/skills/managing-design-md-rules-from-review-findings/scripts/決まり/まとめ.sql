-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ classify-repeats.sql
-- 目的: 指摘の回の記録と書き戻しの記録から、単位ごとの回数と箇所数を数え、書き戻す、機械へ移す、剪定する、1 回だけ、変更なしの 5 つの状態に仕分けて、仕分け結果.json を書く。判断を頼む項目の閉じた選択肢も書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/classify-repeats.sql --事実 common.mjs プロジェクト:=<プロジェクトのフォルダ> 記録の置き場:=<記録の置き場> 出力:=<仕分け結果.json の書き先> [繰り返しの回数:=<整数。既定 2>] [剪定の回数:=<整数。既定 3>]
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
-- ■ つながりの止まり.sql
-- 目的: common.mjs のつながりの確かめが流す決まり。確かめる.mjs つながり の終了コードと標準エラーの字から、止まる理由、次にすること、終了コードを決める。理由は、確かめた JSON のファイル名の後ろに続ける文
-- 引数: 終了:=<子のプロセスの終了コード> 誤りの文:=<子のプロセスの標準エラーの字>
-- 終了コード: 1 はつながりが外れている。2 は確かめられない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('終了'), ('誤りの文');
CREATE TABLE 子 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '終了') AS 状, (SELECT 値 FROM 値 WHERE 名前 = '誤りの文') AS 文;
-- 確かめられないときは、子の「理由: 」と「ユーザーが次にすること: 」の行から、見出しを除いた文を取る
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 'のつながりを確かめられない: ' || coalesce(全部の語('(?:^|[\n\r\u2028\u2029])理由: ([^\n\r\u2028\u2029]*)', 文) ->> 0, 刈る(文)), coalesce(全部の語('(?:^|[\n\r\u2028\u2029])ユーザーが次にすること: ([^\n\r\u2028\u2029]*)', 文) ->> 0, 'パスとつながりの一覧を確かめる'), 2 FROM 子 WHERE 状 = '2'
  UNION ALL SELECT '', 'のつながりが外れている:' || char(10) || 刈る(文), '番号の欄を、指す先にある番号に直す', 1 FROM 子 WHERE 状 NOT IN ('0', '2');
-- ■ 判断の確かめ.sql
-- 目的: 実行者が書いた 判断の結果.json を、つながり、閉じた選択肢、DESIGN.md の根拠の引用、単位の抜けで確かめる。「決まらない」が選ばれたときは、3 で止まる(形は --形 で確かめる)
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/判断の確かめ.sql --形 判断=<判断の結果.schema.json> --形 仕分け=<仕分け結果.schema.json> --終了 判断=2,1 --終了 仕分け=1,1 判断=<判断の結果.json> 仕分け=<仕分け結果.json> DESIGN:=<DESIGN.md>
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('判断', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('仕分け', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('DESIGN', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する');
CREATE TABLE 道 AS SELECT 値 d FROM 値 WHERE 名前 = 'DESIGN';
CREATE TABLE 単位 AS SELECT u.key k, u.value ->> '単位' u, u.value ->> '状態' 状態, u.value ->> '既にある規則の番号' 既 FROM ファイル f, json_each(f.中身, '$.単位') u WHERE f.名前 = '仕分け';
CREATE TABLE 規則 AS SELECT j.value v FROM ファイル f, json_each(f.中身, '$.規則の候補') j WHERE f.名前 = '仕分け';
CREATE TABLE トークン AS SELECT j.value v FROM ファイル f, json_each(f.中身, '$.トークンの候補') j WHERE f.名前 = '仕分け';
CREATE TABLE 戻し AS SELECT j.key i, j.value ->> '単位' u, j.value ->> '原因の規則の番号' 原因, j.value v, j.value ->> '$.根拠.ファイル' ef, j.value ->> '$.根拠.行' en, j.value ->> '$.根拠.引用' eq,
  j.value ->> '$.根拠' IS NULL 根拠なし, j.value ->> '規則の文' 文, j.value ->> '合格の例' 例 FROM ファイル f, json_each(f.中身, '$.書き戻し') j WHERE f.名前 = '判断';
CREATE TABLE 写し AS SELECT j.key i, j.value ->> '単位' u, j.value ->> '写し先' 先, j.value ->> '規則の文' 文, j.value ->> '$.根拠.ファイル' ef, j.value ->> '$.根拠.行' en, j.value ->> '$.根拠.引用' eq FROM ファイル f, json_each(f.中身, '$.写し先') j WHERE f.名前 = '判断';
-- 判断の単位が仕分け結果にないとき(つながりの外れ)は、ほかの確かめより先に、その行だけを出す
CREATE TABLE つながり AS SELECT '/書き戻し/' || i || '/単位' 所, u, i + 0 順 FROM 戻し WHERE u NOT IN (SELECT u FROM 単位)
  UNION ALL SELECT '/写し先/' || i || '/単位', u, 1000000 + i FROM 写し WHERE u NOT IN (SELECT u FROM 単位);
CREATE TABLE 決まらない AS SELECT i 順, '書き戻し ' || u 所 FROM 戻し WHERE 原因 = '決まらない' AND u IN (SELECT u FROM 単位)
  UNION ALL SELECT 1000000 + i, '写し先 ' || u FROM 写し WHERE 先 = '決まらない';
-- DESIGN.md の根拠。引用と行は、空白をそろえて比べる
CREATE TABLE 根拠 AS SELECT 種, i, 所, en, CASE
    WHEN ef <> 'DESIGN.md' THEN 所 || ': 根拠のファイルが DESIGN.md でない'
    WHEN 行の文((SELECT d FROM 道), en) IS NULL OR instr(そろえ(行の文((SELECT d FROM 道), en)), そろえ(eq)) = 0 THEN 所 || ': DESIGN.md の ' || en || ' 行目に引用「' || substr(そろえ(eq), 1, 30) || '」がない' END 外れ
  FROM (SELECT 1 種, i, '書き戻し ' || u 所, ef, en, eq FROM 戻し WHERE NOT 根拠なし UNION ALL SELECT 2, i, '写し先 ' || u, ef, en, eq FROM 写し);
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, d INTEGER, 理由 TEXT);
-- 抜けと、状態に当たらない単位と、重なり
CREATE TABLE 出た AS SELECT 1 種, i, u FROM 戻し UNION ALL SELECT 2, i, u FROM 写し;
CREATE TABLE 要る AS SELECT CASE 状態 WHEN '書き戻す' THEN 1 ELSE 2 END 種, k, u FROM 単位 WHERE 状態 IN ('書き戻す', '機械へ移す');
INSERT INTO 外れ SELECT 1, 種, 0, k, CASE 種 WHEN 1 THEN '書き戻し' ELSE '写し先' END || ': 単位 ' || u || ' の判断がない。直し方: 単位 ' || u || ' の項目を追加する' FROM 要る r WHERE NOT EXISTS(SELECT 1 FROM 出た x WHERE x.種 = r.種 AND x.u = r.u);
INSERT INTO 外れ SELECT 1, 種, 1, i * 2, CASE 種 WHEN 1 THEN '書き戻し' ELSE '写し先' END || ': 単位 ' || u || ' は、状態が ' || CASE 種 WHEN 1 THEN '書き戻す' ELSE '機械へ移す' END || ' の単位でない。直し方: その項目を消す' FROM 出た x WHERE NOT EXISTS(SELECT 1 FROM 要る r WHERE r.種 = x.種 AND r.u = x.u);
INSERT INTO 外れ SELECT 1, 種, 1, i * 2 + 1, CASE 種 WHEN 1 THEN '書き戻し' ELSE '写し先' END || ': 単位 ' || u || ' が 2 件以上ある。直し方: 1 件にする' FROM 出た x WHERE (SELECT count(*) FROM 出た y WHERE y.種 = x.種 AND y.u = x.u) > 1;
-- 書き戻し(仕分け結果にある単位で、決まらないでないもの)
CREATE TABLE 戻し2 AS SELECT 戻し.*, '書き戻し ' || 戻し.u 所, s.既 FROM 戻し JOIN 単位 s ON s.k = (SELECT max(k) FROM 単位 m WHERE m.u = 戻し.u) WHERE 原因 <> '決まらない';
INSERT INTO 外れ SELECT 2, i, 1, 0, 所 || ': 原因の規則の番号 ' || 原因 || ' が規則の候補にない。直し方: 仕分け結果の規則の候補の 1 つか、なしにする' FROM 戻し2 WHERE 原因 <> 'なし' AND 原因 NOT IN (SELECT v FROM 規則);
INSERT INTO 外れ SELECT 2, i, 2, 0, 所 || ': 原因の規則の番号が ' || 既 || ' でない(指摘の規則の番号が DESIGN.md にあるので、スクリプトが決めた値)。直し方: ' || 既 || ' にする' FROM 戻し2 WHERE ifnull(既, '') <> '' AND 原因 <> 既;
INSERT INTO 外れ SELECT 2, i, 3, 0, 所 || ': 根拠がない。直し方: DESIGN.md の規則の見出しの行を、ファイルと行と引用で書く' FROM 戻し2 WHERE 原因 <> 'なし' AND 根拠なし AND ifnull(既, '') = '';
INSERT INTO 外れ SELECT 2, r.i, 3, 0, e.外れ FROM 戻し2 r, 根拠 e WHERE e.種 = 1 AND e.i = r.i AND r.原因 <> 'なし' AND e.外れ IS NOT NULL;
INSERT INTO 外れ SELECT 2, r.i, 3, 0, r.所 || ': 根拠の行に規則の番号 ' || r.原因 || ' がない。直し方: 規則の見出しの行を引用する' FROM 戻し2 r, 根拠 e WHERE e.種 = 1 AND e.i = r.i AND r.原因 <> 'なし' AND e.外れ IS NULL AND instr(そろえ(行の文((SELECT d FROM 道), r.en)), r.原因) = 0;
INSERT INTO 外れ SELECT 2, i, 4, 0, 所 || ': 既にある規則 ' || 既 || ' があるのに、なしとしている' FROM 戻し2 WHERE 原因 = 'なし' AND ifnull(既, '') <> '';
INSERT INTO 外れ SELECT 2, r.i, 5, t.key, r.所 || ': トークン ' || t.value || ' がトークンの候補にない。直し方: 仕分け結果のトークンの候補から選ぶ' FROM 戻し2 r, json_each(r.v, '$.トークン') t WHERE t.value NOT IN (SELECT v FROM トークン);
-- 1 行で 200 字以内(字の数は、絵文字などを 2 と数える)
CREATE TABLE 一行 AS SELECT 2 a, i b, 6 c, 0 d, 所 || ' の規則の文' 所, 文 s FROM 戻し2 UNION ALL SELECT 2, i, 7, 0, 所 || ' の合格の例', 例 FROM 戻し2;
-- 写し先
CREATE TABLE 写し2 AS SELECT 写し.*, '写し先 ' || 写し.u 所 FROM 写し WHERE 先 <> '決まらない';
INSERT INTO 外れ SELECT 3, r.i, 1, 0, e.外れ FROM 写し2 r, 根拠 e WHERE e.種 = 2 AND e.i = r.i AND e.外れ IS NOT NULL;
INSERT INTO 外れ SELECT 3, r.i, 2, 0, r.所 || ': 根拠の行に規則の番号 ' || ifnull(s.既, 'null') || ' がない。直し方: 規則の見出しの行を引用する' FROM 写し2 r JOIN 単位 s ON s.k = (SELECT max(k) FROM 単位 m WHERE m.u = r.u)
  WHERE s.既 IS NULL OR instr(そろえ(行の文((SELECT d FROM 道), r.en)), s.既) = 0;
INSERT INTO 外れ SELECT 3, i, 3, 0, 所 || ': 写し先が ' || 先 || ' なのに規則の文がない。直し方: 値を限る形の 1 文を書く' FROM 写し2 WHERE 先 <> 'なし' AND 文 IS NULL;
INSERT INTO 外れ SELECT 3, i, 3, 0, 所 || ': 写し先がなしなのに規則の文がある。直し方: 規則の文を null にする' FROM 写し2 WHERE 先 = 'なし' AND 文 IS NOT NULL;
INSERT INTO 一行 SELECT 3, i, 4, 0, 所 || ' の規則の文', 文 FROM 写し2 WHERE 先 <> 'なし' AND 文 IS NOT NULL;
CREATE TABLE 形(先 TEXT, 頭 TEXT);
INSERT INTO 形 VALUES('color', 'colors.'), ('radius', 'rounded.'), ('spacing', 'spacing.'), ('font-size', 'typography.');
INSERT INTO 外れ SELECT 3, i, 5, 0, 所 || ': 規則の文が写し先 ' || 先 || ' の形でない。直し方: ' || CASE 先 WHEN 'inline-style' THEN '語「style 属性」' ELSE (SELECT 頭 FROM 形 WHERE 形.先 = 写し2.先) || ' で始まるトークンの名前' END || 'を文に入れる'
  FROM 写し2 WHERE 先 <> 'なし' AND 文 IS NOT NULL AND NOT CASE 先 WHEN 'inline-style' THEN instr(文, 'style 属性') > 0
    ELSE EXISTS(SELECT 1 FROM トークン t, 形 WHERE 形.先 = 写し2.先 AND substr(t.v, 1, length(形.頭)) = 形.頭 AND instr(写し2.文, t.v) > 0) END;
INSERT INTO 外れ SELECT a, b, c, d, 所 || ': 1 行で 200 字以内の文にする' FROM 一行 WHERE instr(s, char(10)) > 0 OR length(s) + json_array_length(全部の語('[\uD800-\uDBFF]', s)) > 200;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 'DESIGN.md' 場所, 'DESIGN.md ' || d || ' を読めない' 理由, 'パスを確かめる' 直し方, 2 終了, 0 a, 0 b, 0 c, 0 d FROM 道 WHERE 全文(d) IS NULL
  UNION ALL SELECT 所, '値 ' || u || ' が 仕分け結果.json の /単位/*/単位 にない', '値を先の値に直す', 1, 0, 順, 0, 0 FROM つながり
  UNION ALL SELECT '判断の結果', '実行者が決まらないを選んだ(' || (SELECT group_concat(所, '、') FROM (SELECT 所 FROM 決まらない ORDER BY 順)) || ')',
    '決まらない項目の材料(DESIGN.md と指摘の引用)を、ユーザーに見せて決めてもらうか、その単位を外してから、もう一度実行する', 3, 0, 0, 0, 0
    WHERE EXISTS(SELECT 1 FROM 決まらない) AND NOT EXISTS(SELECT 1 FROM つながり) AND EXISTS(SELECT 1 FROM 道 WHERE 全文(d) IS NOT NULL)
  UNION ALL SELECT '判断の結果', 理由, '外れた項目を直して、もう一度確かめる', 1, a, b, c, d FROM 外れ
    WHERE NOT EXISTS(SELECT 1 FROM 決まらない) AND NOT EXISTS(SELECT 1 FROM つながり) AND EXISTS(SELECT 1 FROM 道 WHERE 全文(d) IS NOT NULL)
) ORDER BY a, b, c, d;
-- ■ 取り込みの止まり.sql
-- common.mjs の動作「取り込む」が、止まるかを決める。渡す事実は、呼ぶ場所で分かる物だけで、渡さない事実の行は問題にしない
--   名前: 結果のフォルダの名前。 回({base, id})と 指摘([{番号, 合わない, 推し量り}]): 画面の指摘の一覧の引用の突き合わせ。 外部({file, id})と 合わない: 外部の検査の指摘の突き合わせ。 出どころ({ui, lint, external}): 取り込む出どころの数
-- 出す物「空にする」は、止めずに行と引用を空にして残す指摘の、指摘の並びの番目
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 事 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 指摘 AS SELECT e.key AS 番目, e.value ->> '$."番号"' AS 番号, e.value ->> '$."合わない"' AS 合わない,
  -- 推し量ったファイルの画面の指摘は、突き合わせの側が引用を確かめずに書くので、合わなくても止めない
  json_type(e.value, '$."推し量り"') IS 'true' AS 推し量り
  FROM 事, json_each(j, '$."指摘"') e WHERE ifnull(e.value ->> '$."合わない"', '') <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '結果のフォルダの名前 ' || (j ->> '$."名前"') || ' が <YYYY-MM-DD-HHMM> の形でない', '結果のフォルダを、名前が日時の形のフォルダにする', 2
    FROM 事 WHERE (j ->> '$."名前"') NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9][0-9][0-9][0-9]'
  UNION ALL SELECT '', (j ->> '$."回"."base"') || ' の指摘の一覧が、今のファイルと合わない:' || char(10) || (SELECT group_concat('指摘 ' || 番号 || ': ' || 合わない, char(10) ORDER BY 番目) FROM 指摘 WHERE NOT 推し量り), 'その回を --除く ' || (j ->> '$."回"."id"') || ' で外して実行し直す', 1
    FROM 事 WHERE EXISTS (SELECT 1 FROM 指摘 WHERE NOT 推し量り)
  UNION ALL SELECT '', (j ->> '$."外部"."file"') || ' の指摘が、今のファイルと合わない:' || char(10) || (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(j, '$."合わない"')), 'その回を --除く ' || (j ->> '$."外部"."id"') || ' で外して実行し直す', 1
    FROM 事 WHERE json_array_length(j, '$."合わない"') > 0 AND json_type(j, '$."外部"') IS 'object'
  UNION ALL SELECT '', '取り込む出どころが 0 件(結果の置き場に指摘の一覧.json を持つフォルダがない)', '--ui か --ui-root か --lint か --external に、指摘がある出どころを渡す', 2
    FROM 事 WHERE NOT (j ->> '$."出どころ"."ui"') AND NOT (j ->> '$."出どころ"."lint"') AND NOT (j ->> '$."出どころ"."external"');
CREATE VIEW 出す物(名前, 中身) AS SELECT '空にする', (SELECT json_group_array(番目) FROM 指摘 WHERE 推し量り);
-- ■ 引用の場所.sql
-- 指摘の引用が、今のファイルの行にあるかを確かめる。入力「引用」は指摘の全件の [{番, file, 始, 終, quote, 頭, kind}](番は指摘の並びの番号、頭は理由に出す引用の先頭)。確かめるのは、ファイルと行と引用がそろい、kind が insert でない指摘だけ。基準のフォルダは、プロジェクトのフォルダ。common.mjs の quoteProblems が渡して流す。場所は番、理由は、ファイルと行を持つ 1 行
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('引用');
-- 欠けの判定は JSON の字で行う(NUL で始まる字を、空の字と取り違えないため)。行の範囲 が欠けた file で呼ばれないように、先に表にする
CREATE TABLE 引用 AS SELECT e.key AS 順, e.value ->> '$.番' AS 番, e.value ->> '$.file' AS file, e.value ->> '$.始' AS 始, e.value ->> '$.終' AS 終, e.value ->> '$.quote' AS quote, e.value ->> '$.頭' AS 頭 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '引用'
  AND coalesce(e.value -> '$.file', 'null') NOT IN ('null', 'false', '0', '""') AND coalesce(e.value -> '$.始', 'null') NOT IN ('null', 'false', '0', '""')
  AND coalesce(e.value -> '$.quote', 'null') NOT IN ('null', 'false', '0', '""') AND e.value -> '$.kind' IS NOT '"insert"';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 番, iif(文 IS NULL, file || ' を読めない', file || ':' || 始 || ' に引用「' || 頭 || '」がない'), NULL, 1
  FROM (SELECT *, 行の範囲(file, 始, 終) AS 文 FROM 引用) WHERE 文 IS NULL OR instr(そろえ(文), そろえ(quote)) = 0 ORDER BY 順;
-- ■ 形の止まり.sql
-- 目的: common.mjs の guardShape と guardRecordShape が流す決まり。JSON が形のファイルに合うかを確かめ、外れたときと確かめられないときの、止まる理由、次にすること、終了コードを決める
-- 引数: 形:=<形のファイル(JSON Schema)の道> 形の名:=<形の名前> 道:=<確かめる JSON の道> [中身の字:=<ファイルの代わりに確かめる値の JSON の字>]
-- 終了コード: 1 は形に合わない。2 は、読めないか、形を確かめられない
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '形の名' UNION ALL SELECT '道');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '形の名') AS 形の名, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '中身の字') AS 字;
CREATE TABLE 読 AS SELECT *, iif(字 IS NULL, 形の外れ(形, 道), 形の外れ(形, 道, 字)) AS 外れ FROM 入;
-- 確かめられないときの文は、改行を空白 1 つにしてから、理由と次にすることに分ける
CREATE TABLE 行 AS SELECT 読.*, 外れ ->> 'code' AS code, (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(外れ, '$.lines')) AS 全行,
  (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(外れ ->> '$.lines[0]', '\s*\n\s*'))) AS 一行 FROM 読;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
  名前(道) || CASE WHEN code = 2 THEN ' を確かめられない: ' || coalesce(全部の語('^(?:理由: )?(.*?)。(?:ユーザーが次にすること|直し方): ', 一行) ->> 0, 一行) || '。'
    ELSE ' が形「' || 形の名 || '」に合わない:' || char(10) || 刈る(全行) END,
  CASE WHEN code = 2 THEN coalesce(全部の語('。(?:ユーザーが次にすること|直し方): (.*)$', 一行) ->> 0, 'エラーの文が挙げるファイルと、スキルの前提ツールを確かめる') || '。そのあと、もう一度実行する。'
    ELSE '外れた欄の値を、形のファイルが決める値に直す' END, iif(code = 2, 2, 1) FROM 行 WHERE code <> 0;
-- ■ 承認の仕分け.sql
-- 目的: common.mjs の書き戻しが流す決まり。案ごとに、同じ案の識別の承認のうち内容のハッシュが合う最後の 1 件の答えを見て、書く、聞き直す、未回答、却下に分ける
-- 引数: 案(書き戻しの案の配列)、承認(承認の記録の配列)
-- 出す物: 書く、聞き直す、未回答、却下。どれも、案の配列の 0 始まりの番号を、案の順に並べた配列
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('案'), ('承認');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 値は JSON の字のまま(->)比べて、数と字を分ける
CREATE TABLE 件 AS SELECT p.key AS i, p.value -> '$."識別"' AS 識別, p.value -> '$."内容のハッシュ"' AS 版 FROM ファイル f, json_each(f.中身) p WHERE f.名前 = '案';
CREATE TABLE 承 AS SELECT a.key AS n, a.value -> '$."案の識別"' AS 識別, a.value -> '$."内容のハッシュ"' AS 版, a.value -> '$."答え"' AS 答え FROM ファイル f, json_each(f.中身) a WHERE f.名前 = '承認';
CREATE TABLE 仕 AS SELECT i, CASE
    WHEN EXISTS (SELECT 1 FROM 承 WHERE 承.識別 IS 件.識別 AND 承.版 IS 件.版) THEN iif((SELECT 答え FROM 承 WHERE 承.識別 IS 件.識別 AND 承.版 IS 件.版 ORDER BY n DESC LIMIT 1) IS '"承認"', '書く', '却下')
    WHEN EXISTS (SELECT 1 FROM 承 WHERE 承.識別 IS 件.識別) THEN '聞き直す'
    ELSE '未回答' END AS 欄 FROM 件;
CREATE VIEW 出す物(名前, 中身) AS SELECT n.column1, (SELECT json_group_array(i ORDER BY i) FROM 仕 WHERE 欄 = n.column1) FROM (VALUES ('書く'), ('聞き直す'), ('未回答'), ('却下')) n;
-- ■ 承認を記録.sql
-- ユーザーの答えの文から、案ごとの承認か却下を、承認の記録.json に追記する。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/承認を記録.sql --形 案=../references/書き戻しの案.schema.json:1:2 置き場:=<記録の置き場> 案=<書き戻しの案.json> 答え1:=<答えの文のファイル> [答え2:=…] [決めた日:=<YYYY-MM-DD。既定は今日>]
-- 答えの文の書き方(ファイルごとに読む): 「承認: 1、2、4」「却下: 3」「すべて承認」「すべて却下」。番号は P001 か 1 か 1-3 の範囲。ファイルが 2 つ以上のとき、k 番目の「すべて」は k 番目の組(10 件ずつ)の案だけに当たる。
-- 承認の識別は案の識別と内容のハッシュと答えから作り、同じ組は 2 回書かない。表示は、記録した件数と、答えのなかった案の番号の JSON。
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 案の行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '番号' AS 番号, j.value ->> '識別' AS 識別, j.value ->> '内容のハッシュ' AS ハッシュ値 FROM ファイル f, json_each(f.中身, '$.案') j WHERE f.名前 = '案';
CREATE VIEW 答えのファイル AS SELECT CAST(substr(名前, 3) AS INTEGER) AS k, 値 AS 道, 全文(値) AS 文 FROM 値 WHERE 名前 GLOB '答え[0-9]*';
CREATE VIEW 決めた日 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '決めた日'), date('now', 'localtime')) AS d;
CREATE VIEW 記録の道 AS SELECT つなぐ(値, '承認の記録.json') AS 道 FROM 値 WHERE 名前 = '置き場';
CREATE VIEW 今の記録 AS SELECT CASE WHEN 在るか(道) THEN 全文(道) ELSE '{"承認":[]}' END AS 中身, 道 FROM 記録の道;
CREATE VIEW 行 AS SELECT k, CAST(j.key AS INTEGER) AS l, rtrim_句点 AS 文 FROM (SELECT k, j.key, CASE WHEN substr(刈る(j.value), -1) = '。' THEN substr(刈る(j.value), 1, length(刈る(j.value)) - 1) ELSE 刈る(j.value) END AS rtrim_句点 FROM 答えのファイル, json_each(分ける(文, '\n')) j) j WHERE rtrim_句点 <> '';
CREATE VIEW 全部の行 AS SELECT k, l, 文, substr(文, -2) AS 答え FROM 行 WHERE regexp('^(?:すべて|全部|全て)(承認|却下)$', 文);
CREATE VIEW 並びの行 AS SELECT k, l, 文, substr(文, 1, 2) AS 答え, 刈る(substr(文, CASE WHEN instr(文, ':') > 0 AND (instr(文, '：') = 0 OR instr(文, ':') < instr(文, '：')) THEN instr(文, ':') ELSE instr(文, '：') END + 1)) AS 番号の並び
  FROM 行 WHERE regexp('^(承認|却下)\s*[:：]\s*(.+)$', 文);
CREATE VIEW 語 AS SELECT k, l, CAST(j.key AS INTEGER) AS p, j.value AS w, 答え FROM 並びの行, json_each(分ける(番号の並び, '[、,\s]+')) j WHERE j.value <> '';
CREATE VIEW 読めない行 AS
  SELECT k, l, 文 FROM 行 r WHERE NOT EXISTS(SELECT 1 FROM 全部の行 a WHERE a.k = r.k AND a.l = r.l)
    AND (NOT EXISTS(SELECT 1 FROM 並びの行 n WHERE n.k = r.k AND n.l = r.l)
      OR EXISTS(SELECT 1 FROM 語 g WHERE g.k = r.k AND g.l = r.l AND NOT regexp('^[Pp]?0*\d+(?:[-〜~][Pp]?0*\d+)?$', g.w)));
CREATE VIEW 範囲(k, l, p, 答え, n, 末) AS
  WITH RECURSIVE r(k, l, p, 答え, n, 末) AS (
    SELECT k, l, p, 答え, CAST(全部の語('\d+', w) ->> 0 AS INTEGER), CAST(ifnull(全部の語('\d+', w) ->> 1, 全部の語('\d+', w) ->> 0) AS INTEGER) FROM 語 g
      WHERE NOT EXISTS(SELECT 1 FROM 読めない行 x WHERE x.k = g.k AND x.l = g.l)
    UNION ALL SELECT k, l, p, 答え, n + 1, 末 FROM r WHERE n < 末)
  SELECT k, l, p, 答え, n, 末 FROM r WHERE n <= 末;
-- 読んだ順(ファイル、行、語、番号)に並べた答え。同じ案は、最初に出た位置に並び、答えは最後のものになる
CREATE VIEW 読んだ答え AS
  SELECT k, l, p, n AS m, printf('P%03d', n) AS 番号, 答え FROM 範囲
  UNION ALL SELECT a.k, a.l, c.i, 0, c.番号, a.答え FROM 全部の行 a JOIN 案の行 c ON (SELECT count(*) FROM 答えのファイル) = 1 OR (c.i >= (a.k - 1) * 10 AND c.i < a.k * 10);
CREATE VIEW 順の答え AS SELECT *, row_number() OVER (ORDER BY k, l, p, m) AS o FROM 読んだ答え;
CREATE VIEW 答え AS SELECT 番号, min(o) AS 初, (SELECT 答え FROM 順の答え b WHERE b.番号 = a.番号 ORDER BY o DESC LIMIT 1) AS 答え FROM 順の答え a GROUP BY 番号;
CREATE VIEW 読めない文 AS SELECT 0 AS 種, k * 1000000 + l AS o, '「' || 文 || '」' AS s FROM 読めない行
  UNION ALL SELECT 1, 初, '案 ' || 番号 || ' はない' FROM 答え WHERE 番号 NOT IN (SELECT 番号 FROM 案の行);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 理由, 直し方, 終了 FROM (
    SELECT 1 AS n, '引数が足りない' AS 理由, 'node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/承認を記録.sql --形 案=../references/書き戻しの案.schema.json:1:2 置き場:="<記録の置き場>" 案="<書き戻しの案.json>" 答え1:="<答えの文のファイル>" の形で実行する' AS 直し方, 2 AS 終了
      WHERE NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '置き場') OR NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '案') OR NOT EXISTS(SELECT 1 FROM 答えのファイル) OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
    UNION ALL SELECT 2, '--決めた日 の値 ' || d || ' が YYYY-MM-DD の形でない', '日付を YYYY-MM-DD の形で渡す', 2 FROM 決めた日 WHERE NOT regexp('^\d{4}-\d{2}-\d{2}$', d)
    UNION ALL SELECT 3, '承認の記録.json を確かめられない: ' || 道 || ' を読めないか、JSON として読めない', 'パスと JSON の書き方を確かめる', 2
      FROM 今の記録 WHERE 中身 IS NULL OR NOT json_valid(中身)
    UNION ALL SELECT 4, '承認の記録.json が形「承認の記録」に合わない', '外れた欄の値を、形のファイルが決める値に直す', 1 FROM 今の記録 WHERE CASE WHEN json_valid(中身) THEN ifnull(json_type(中身, '$.承認'), '') <> 'array' ELSE 0 END
    UNION ALL SELECT 5, '答えの文のファイル ' || 道 || ' を読めない', 'パスを確かめる', 2 FROM 答えのファイル WHERE 文 IS NULL
    UNION ALL SELECT 6, '答えの文を読めない: ' || group_concat(s, '、' ORDER BY 種, o), '「承認: 1、2」「却下: 3」「すべて承認」の形で、もう一度答えてもらう', 1 FROM 読めない文 HAVING count(*) > 0
  ) ORDER BY n;
CREATE VIEW 前の承認 AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS v FROM 今の記録, json_each(CASE WHEN json_valid(中身) THEN 中身 ELSE '{}' END, '$.承認') j;
CREATE VIEW 追加分 AS SELECT row_number() OVER (ORDER BY a.初) AS r, c.識別, c.ハッシュ値, a.答え FROM 答え a JOIN 案の行 c ON c.番号 = a.番号
  WHERE NOT EXISTS(SELECT 1 FROM 前の承認 p WHERE p.v ->> '案の識別' = c.識別 AND p.v ->> '内容のハッシュ' = c.ハッシュ値 AND p.v ->> '答え' = a.答え);
CREATE VIEW 次の承認 AS
  SELECT 0 AS 種, i, v AS v FROM 前の承認
  UNION ALL SELECT 1, r, json_object('識別', 'appr-' || substr(sha256(識別 || '|' || ハッシュ値 || '|' || 答え), 1, 16), '番号', printf('A%03d', (SELECT count(*) FROM 前の承認) + r), '案の識別', 識別, '内容のハッシュ', ハッシュ値, '答え', 答え, '決めた日', (SELECT d FROM 決めた日)) FROM 追加分;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 道, 'json', json_set(中身, '$.承認', json((SELECT json_group_array(json(v) ORDER BY 種, i) FROM 次の承認))), '形', '../references/承認の記録.schema.json')) FROM 今の記録 WHERE json_valid(中身)
  UNION ALL SELECT '形の外れ', json_object('理由', '承認の記録.json が形「承認の記録」に合わない({最初})', '次', '外れた欄の値を、形のファイルが決める値に直す', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '記録の置き場に書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array(json_object('記録した件数', (SELECT count(*) FROM 追加分), '答えのなかった案', json((SELECT json_group_array(番号 ORDER BY i) FROM 案の行 WHERE 番号 NOT IN (SELECT 番号 FROM 答え)))) || '');
-- ■ 書き戻しの案.sql
-- 目的: 仕分け結果と判断の結果から、書き戻しの案(規則の追加、規則の強化、機械へ移す、剪定)を作り、案の JSON と見るだけの HTML を書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/書き戻しの案.sql --事実 common.mjs プロジェクト:=<プロジェクトのフォルダ> 記録の置き場:=<記録の置き場> 仕分け:=<仕分け結果.json> 判断:=<判断の結果.json> 結果:=<結果のフォルダ>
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
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が足りない', '書き出す.mjs 決まり/まとめ.sql/書き戻しの案.sql --事実 common.mjs プロジェクト:=<プロジェクトのフォルダ> 記録の置き場:=<記録の置き場> 仕分け:=<仕分け結果.json> 判断:=<判断の結果.json> 結果:=<結果のフォルダ> の形で実行する', 2 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('プロジェクト', '記録の置き場', '仕分け', '判断', '結果')) < 5 OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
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
-- ■ 書き戻す記録のつながり.sql
-- 目的: common.mjs の書き戻す前のつながりの確かめが流す決まり。書き戻す記録の番号と引用が指す先にあるかを 決まり/まとめ.sql/番号と引用の先.sql で確かめ、止まる理由、次にすること、終了コードを決める。書き戻す前の記録からある引用の外れは除く
-- 引数: 一覧(つながりの一覧の行の配列)、記録(書き戻す記録)、前の記録、プロジェクト(根拠のファイルの基準の道。NULL でもよい)、突き合わせ(決まり/まとめ.sql/番号と引用の先.sql の道)。judgeSync の base は 画面の見た目の現状調査結果.json があるフォルダ
-- 終了コード: 1 はつながりが外れている
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('一覧'), ('記録'), ('前の記録'), ('プロジェクト'), ('突き合わせ');
-- 順 0 は、除く外れを集める回。順 1 と 2 の外れが、この順に理由の行になる
CREATE TABLE 回(順 INTEGER, 種類 TEXT, 名 TEXT);
INSERT INTO 回 VALUES (0, '引用', '前の記録'), (1, '番号', '記録'), (2, '引用', '記録');
CREATE TABLE 結果 AS SELECT 順, 決まりの結果((SELECT 値 FROM 値 WHERE 名前 = '突き合わせ'), json_object(
    '一覧', json_object('中身', json_object('つながり', json((SELECT json_group_array(json(l.value) ORDER BY l.key) FROM ファイル f, json_each(f.中身) l WHERE f.名前 = '一覧' AND l.value ->> '種類' = 回.種類)))),
    '中身', json_object('中身', json((SELECT 中身 FROM ファイル WHERE 名前 = 回.名))),
    'プロジェクト', json_object('値', (SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'))), NULL) AS r FROM 回;
CREATE TABLE 行 AS SELECT 順, e.key AS i, ifnull(e.value ->> '場所', 'null') || ': ' || ifnull(e.value ->> '理由', 'null') || '。直し方: ' || ifnull(e.value ->> '直し方', 'null') AS 行 FROM 結果, json_each(r, '$.問題') e;
-- 項目が増えると配列の番号がずれるので、外れの行の場所を除いた文で、書き戻す前と比べる。前の決定の根拠は、決めた時点の画面の行を指し、指摘を直すと今のファイルから消える
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 'DESIGN.mdの決定の記録.json のつながりが外れている:' || char(10) || group_concat(行, char(10) ORDER BY 順, i), '外れの行の直し方のとおりに決定の記録を直すか、スキル generating-design-decision-record を流し直す', 1
  FROM 行 WHERE 順 > 0 AND NOT (順 = 2 AND substr(行, instr(行, ': ') + 2) IN (SELECT substr(行, instr(行, ': ') + 2) FROM 行 WHERE 順 = 0)) HAVING count(*) > 0;
-- ■ 決定の記録の止まり.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/記録に番号を付ける.sql
-- 目的: common.mjs の readRecord が流す決まり。決定の記録に、中身と合わない番号があるときの、止まる理由、次にすること、終了コードを決める。理由は、記録のファイル名の後ろに続ける文
-- 引数: 記録の字:=<形を確かめた記録の JSON の字。前の版の記録は、番号を補ったあとの字>
-- 終了コード: 1 は、中身と合わない番号がある
INSERT INTO 要る入力 VALUES ('記録の字');
DROP VIEW 出す物;
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 'の番号が中身と合わない:' || char(10) || 行, 'スキル generating-design-decision-record を流して、決定の記録を作り直す', 1
  FROM (SELECT group_concat(l, char(10) ORDER BY n, i, k) AS 行 FROM 番号の外れ) WHERE 行 IS NOT NULL;
-- ■ 読みの止まり.sql
-- common.mjs の readJson と readText が、読めないか JSON でないときに渡す事実から、止まる理由、次にすること、終了コードを決める。読めないは 2、JSON として読めないは 1
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE TABLE 事 AS SELECT 中身 ->> '$."何"' AS 何, 中身 ->> '$."道"' AS 道, 中身 ->> '$."読めない"' AS 読めない, 中身 ->> '$."JSONの誤り"' AS JSONの誤り FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 何 || ' ' || 道 || ' を読めない(' || 読めない || ')', 'パスを確かめる', 2 FROM 事 WHERE 読めない IS NOT NULL
  UNION ALL SELECT '', 何 || ' ' || 道 || ' が JSON として読めない(' || JSONの誤り || ')', 'JSON の書き方を直す', 1 FROM 事 WHERE JSONの誤り IS NOT NULL;
