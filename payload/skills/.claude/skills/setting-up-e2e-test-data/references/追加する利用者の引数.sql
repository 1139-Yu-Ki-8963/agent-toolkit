-- test-data.mjs の generated-env の引数を使えるかを judgeSync で決める。問題の 1 行目で止める
-- 入力は フォルダ(e2e のフォルダ)、引数(<名前> と呼び名を並べた配列)。users.env を読んだあとは、そこにある <名前> の配列「使用中」も渡す(値は渡さない)
-- 「=」を含む引数はパスワードの字なので、理由にも直し方にも入れない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('フォルダ'), ('引数');
CREATE TABLE 引数 AS SELECT e.key AS k, e.value AS a FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '引数';
CREATE TABLE 組 AS SELECT a.k AS i, a.a AS 名前, 刈る(b.a) AS 呼び名 FROM 引数 a JOIN 引数 b ON b.k = a.k + 1 WHERE a.k % 2 = 0;
CREATE TABLE 使用中 AS SELECT e.value AS 名前 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '使用中';
CREATE TABLE 外れ(順 INTEGER, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT -3, '引数が足りないか、<名前> と呼び名の組になっていない', 'node test-data.mjs generated-env "<e2e のフォルダ>" <名前> <呼び名> [<名前> <呼び名> ...] の形で実行し直す'
  FROM 値 WHERE 名前 = 'フォルダ' AND (値 = '' OR (SELECT count(*) FROM 引数) = 0 OR (SELECT count(*) FROM 引数) % 2 <> 0);
INSERT INTO 外れ SELECT -2, '「=」を含む引数(パスワードの字)を受け取った', '引数を <名前> と呼び名だけにして実行し直す。パスワードの字は渡さない'
  WHERE EXISTS (SELECT 1 FROM 引数 WHERE instr(a, '=') > 0);
INSERT INTO 外れ SELECT i, (i + 2) || ' 番目の引数: <名前> が E2E_ で始まる英大文字と数字と _ だけの字でない', '<名前> を E2E_ で始まる英大文字と数字と _ だけの字に直して実行し直す'
  FROM 組 WHERE NOT 名前 REGEXP '^E2E_[A-Z0-9_]+$';
INSERT INTO 外れ SELECT i + 1, (i + 3) || ' 番目の引数: 呼び名が空か、" か \ か改行を持つ', '呼び名を、テストケースの前提条件の「だれ:」の語のまま、これらの字を除いて渡し直す'
  FROM 組 WHERE 呼び名 = '' OR 呼び名 REGEXP '["\n\r\\]';
INSERT INTO 外れ SELECT 2147483647, 'users.env にある <名前> は追加しない: ' || group_concat(名前, '、' ORDER BY i), '引数から、その <名前> を除いて実行し直す'
  FROM (SELECT 名前, min(i) AS i FROM 組 WHERE 名前 IN (SELECT 名前 FROM 使用中) GROUP BY 名前) HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 理由, 直し方, 2 FROM 外れ ORDER BY 順;
