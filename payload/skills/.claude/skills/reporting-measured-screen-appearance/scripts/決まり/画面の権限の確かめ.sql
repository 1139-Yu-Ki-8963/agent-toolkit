-- 目的: AI が書いた 画面の権限.json が、依頼のすべての画面を 1 回ずつ持ち、権限のグループが準備情報の名前で、根拠が候補の行にあり、引用がアプリのリポジトリの行にあるかを確かめる
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/画面の権限の確かめ.sql --基準 <アプリのリポジトリ> --形 材料=<権限の材料.schema.json> --形 権限=<画面の権限.schema.json> --終了 材料=2,2 材料=<権限の材料.json> 権限=<画面の権限.json>
-- 依頼の画面は、決まり/権限の材料.sql が依頼の画面の順に書く、材料の「画面ごとの候補の行」の画面のパス
-- 案内: {"名": ["材料"], "読めない": "もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。", "形": "もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。"}
-- 案内: {"名": ["権限"], "読めない": "形のファイル 画面の権限.schema.json の形の JSON を書く"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('材料', '画面の権限の確かめの引数が足りない。', 'SKILL.md の step のコマンドの形で、もう一度実行する。'), ('権限', '画面の権限の確かめの引数が足りない。', 'SKILL.md の step のコマンドの形で、もう一度実行する。');
CREATE TABLE 依頼 AS SELECT c.key k, c.value ->> '画面のパス' 画面 FROM ファイル f, json_each(f.中身, '$.画面ごとの候補の行') c WHERE f.名前 = '材料';
CREATE TABLE 出た AS SELECT s.value ->> '画面のパス' 画面 FROM ファイル f, json_each(f.中身, '$.判定した画面') s WHERE f.名前 = '権限'
  UNION ALL SELECT s.value ->> '画面のパス' FROM ファイル f, json_each(f.中身, '$.決まらない画面') s WHERE f.名前 = '権限';
CREATE TABLE 組 AS SELECT g.key k, g.value ->> '名前' 名前 FROM ファイル f, json_each(f.中身, '$.権限のグループ') g WHERE f.名前 = '材料';
CREATE TABLE 候補 AS SELECT c.value ->> '画面のパス' 画面, x.value ->> 'ファイル' f, x.value ->> '行' n, x.value ->> '引用' q, x.value v
  FROM ファイル m, json_each(m.中身, '$.画面ごとの候補の行') c, json_each(c.value, '$.候補') x WHERE m.名前 = '材料';
CREATE TABLE 判 AS SELECT s.key i, s.value ->> '画面のパス' 画面, s.value ->> '権限のグループ' 組名, s.value ->> 'ファイル' f, s.value ->> '行' n, s.value ->> '引用' q, s.value v
  FROM ファイル m, json_each(m.中身, '$.判定した画面') s WHERE m.名前 = '権限';
CREATE TABLE つながり AS SELECT i, l.key j, l.value ->> 'ファイル' f, l.value ->> '行' n, l.value ->> '引用' q FROM 判, json_each(判.v, '$.つながりの行') l;
-- 引用が、アプリのリポジトリのファイルのその行にあるか(共有の つながり.sql の引用と同じ分け方。つながりの行は配列の中の配列なので、ここで見る)
CREATE TABLE 引用の件 AS SELECT 1 a, i b, 0 c, '/判定した画面/' || i 所, f, n, q FROM 判
  UNION ALL SELECT 2, i, j, '/判定した画面/' || i || '/つながりの行/' || j, f, n, q FROM つながり;
CREATE TABLE 引用の外れ AS SELECT a, b, c, 所, f, n, CASE
    WHEN そろえ(q) = '' THEN 1
    WHEN 全文(基準内(f)) IS NULL THEN 2
    WHEN n > 行の数(基準内(f)) THEN 3
    WHEN instr(そろえ(行の文(基準内(f), n)), そろえ(q)) = 0 THEN 4 END 種 FROM 引用の件;
CREATE TABLE 一つめ AS SELECT b.i, c.q, c.v FROM 判 b JOIN 候補 c ON c.rowid = (SELECT min(x.rowid) FROM 候補 x WHERE x.画面 = b.画面 AND x.f = b.f AND x.n = b.n);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 1 a, a b, b c, c d,
    所 || CASE 種 WHEN 1 THEN '/引用' WHEN 2 THEN '/ファイル' WHEN 3 THEN '/行' ELSE '/引用' END 場所,
    CASE 種 WHEN 1 THEN '引用の欄がないか、空' WHEN 2 THEN 'ファイル ' || f || ' がない' WHEN 3 THEN f || ' は ' || 字(行の数(基準内(f))) || ' 行で、' || 字(n) || ' 行がない' ELSE f || ' の ' || 字(n) || ' 行に引用がない' END 理由,
    CASE 種 WHEN 1 THEN '行にある文を書く' WHEN 2 THEN 'パスを直す' WHEN 3 THEN '行の番号を直す' ELSE '行の番号か引用を直す' END 直し方
    FROM 引用の外れ WHERE 種 IS NOT NULL
  UNION ALL SELECT 2, 1, k, 1, '画面 ' || 画面, 'が、判定した画面にも決まらない画面にもない', '判定した画面か決まらない画面に 1 件書く' FROM 依頼 WHERE 画面 NOT IN (SELECT 画面 FROM 出た)
  UNION ALL SELECT 2, 1, k, 2, '画面 ' || 画面, 'が ' || (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) || ' 回ある', '1 件にする' FROM 依頼 r WHERE (SELECT count(*) FROM 出た d WHERE d.画面 = r.画面) > 1
  UNION ALL SELECT DISTINCT 2, 2, 0, 0, '依頼にない画面 ' || 画面, 'がある', '消す' FROM 出た WHERE 画面 NOT IN (SELECT 画面 FROM 依頼)
  UNION ALL SELECT 2, 3, i, 1, '/判定した画面/' || i || '/権限のグループ「' || 組名 || '」', 'が、準備情報の権限のグループ(' || ifnull((SELECT group_concat(名前, '、' ORDER BY k) FROM (SELECT min(k) k, 名前 FROM 組 GROUP BY 名前)), 'なし') || ')にない', '準備情報の権限のグループの名前にする。決まらないときは、決まらない画面に移す' FROM 判 WHERE 組名 NOT IN (SELECT 名前 FROM 組)
  UNION ALL SELECT 2, 3, i, 2, '/判定した画面/' || i || '/引用', 'が複数行である', '1 行だけを引用する' FROM 判 WHERE instr(q, char(10)) > 0
  UNION ALL SELECT 2, 3, i, 3, '/判定した画面/' || i || ' の根拠(' || f || ':' || n || ')', 'が、権限の材料.json の候補の行にない', '候補の行から選ぶ。候補の行がない画面は、決まらない画面に移す' FROM 判 b
    WHERE NOT EXISTS(SELECT 1 FROM 候補 c WHERE c.画面 = b.画面 AND c.f = b.f AND c.n = b.n)
  -- 根拠の行が候補にあるときは、同じファイルと行の 1 つめの候補と、引用とつながりの行を比べる
  UNION ALL SELECT 2, 3, b.i, 4, '/判定した画面/' || b.i || '/引用', 'が、権限の材料.json の候補の行の引用と違う', '候補の行の引用を 1 字も変えずに写す' FROM 判 b, 一つめ c
    WHERE c.i = b.i AND b.q IS NOT c.q
  UNION ALL SELECT 2, 3, t.i, 5 + t.j, '/判定した画面/' || t.i || '/つながりの行/' || t.j, 'が、その候補の行のつながりの行にない', '権限の材料.json のつながりの行を 1 字も変えずに写す' FROM つながり t, 一つめ c
    WHERE c.i = t.i AND NOT EXISTS(SELECT 1 FROM json_each(c.v, '$.つながりの行') x WHERE x.value ->> 'ファイル' = t.f AND x.value ->> '行' = t.n AND x.value ->> '引用' = t.q)
) ORDER BY a, b, c, d;
