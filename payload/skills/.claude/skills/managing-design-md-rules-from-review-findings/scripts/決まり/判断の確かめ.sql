-- 目的: 実行者が書いた 判断の結果.json を、つながり、閉じた選択肢、DESIGN.md の根拠の引用、単位の抜けで確かめる。「決まらない」が選ばれたときは、3 で止まる(形は --形 で確かめる)
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/判断の確かめ.sql --形 判断=<判断の結果.schema.json> --形 仕分け=<仕分け結果.schema.json> --終了 判断=2,1 --終了 仕分け=1,1 判断=<判断の結果.json> 仕分け=<仕分け結果.json> DESIGN:=<DESIGN.md>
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
