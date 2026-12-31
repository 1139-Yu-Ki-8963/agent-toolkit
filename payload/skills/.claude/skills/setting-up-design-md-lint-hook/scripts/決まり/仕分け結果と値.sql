-- 規則の仕分け結果が、値と規則の候補の規則と合うかの決まり。入力: 結果=<規則の仕分け結果>、値=<値と規則>
-- 食い違いは 1。食い違いがなく「決まらない」の答えがあるときは 5(JSON を直しても答えが出ないので、スキルを中止させる)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('結果'), ('値');
CREATE TABLE 候補 AS SELECT j.key i, j.value ->> '番号' n FROM ファイル, json_each(中身, '$.規則') j WHERE 名前 = '値' AND j.value ->> '候補';
CREATE TABLE 行 AS SELECT j.key i, j.value ->> '規則の番号' n, j.value ->> '答え' a, j.value ->> '写し先' d FROM ファイル, json_each(中身, '$.規則') j WHERE 名前 = '結果';
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, 理由 TEXT);
INSERT INTO 外れ SELECT 1, i, 0, '規則 ' || n || ' の行がない。候補の規則は 1 件ずつ答える' FROM 候補 WHERE n NOT IN (SELECT n FROM 行);
CREATE TABLE 回 AS SELECT n, min(i) i, count(*) k FROM 行 GROUP BY n;
INSERT INTO 外れ SELECT 2, i, 0, '規則 ' || n || ' は候補でない(確かめる場所に「コード」を持たない)。行を消す' FROM 回 WHERE n NOT IN (SELECT n FROM 候補);
INSERT INTO 外れ SELECT 2, i, 1, '規則 ' || n || ' の行が ' || k || ' 件ある。1 件にする' FROM 回 WHERE k > 1;
INSERT INTO 外れ SELECT 3, i, 0, '規則 ' || n || ': 答えが「はい」なのに写し先が「なし」。写し先を選ぶ' FROM 行 WHERE a = 'はい' AND d = 'なし';
INSERT INTO 外れ SELECT 3, i, 1, '規則 ' || n || ': 答えが「' || a || '」なのに写し先が「' || d || '」。写し先を「なし」にする' FROM 行 WHERE a IS NOT 'はい' AND d IS NOT 'なし';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '' 場所, 理由, '' 直し方, 1 終了, a, b, c FROM 外れ
  UNION ALL SELECT '', '規則 ' || group_concat(n, '、') || ' が、lint の規則のどれかで違反を出せるか決まらない', 'DESIGN.md のその規則の文を、値と合否が 1 つに決まる文に直してから、もう一度実行する', 5, 9, 0, 0
    FROM (SELECT n FROM 行 WHERE a = '決まらない' ORDER BY i) WHERE NOT EXISTS(SELECT 1 FROM 外れ) HAVING count(*) > 0
) ORDER BY a, b, c;
