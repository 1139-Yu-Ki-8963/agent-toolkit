-- 目的: choice-answer.mjs が、ユーザーがチャットに貼った答えの文を読み、決定の候補と合わせるときに、止まるかと止まる文を決める
-- 入力: 次のどれか 1 つ。文(始まりと終わりは行の番号で、ないときは -1。行は、始まりと終わりの間の空でない行の配列 [{版か印, 項目, 字}])、版({答え, 今})、項目({項目: [{種, 番}], 候補: {種: [番]}})、印({答え, 今})。答えの文と決定の候補から取った字は、NUL と片方だけのサロゲートを変えないように、JSON の字の中身の形で渡す
-- 問題: 外れの先頭の 1 件(終了 1)。理由は JSON の字の中身の形で、呼ぶ側が戻す
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 文 AS SELECT 中身 ->> '始まり' AS 始まり, 中身 ->> '終わり' AS 終わり, 中身 ->> '始まりの行' AS 始まりの行, 中身 ->> '終わりの行' AS 終わりの行 FROM ファイル WHERE 名前 = '文';
CREATE TABLE 行 AS SELECT e.key AS i, e.value ->> '版か印' AS 版か印, e.value ->> '項目' AS 項目, e.value ->> '字' AS 字 FROM ファイル f, json_each(f.中身, '$.行') e WHERE f.名前 = '文';
CREATE TABLE 候補 AS SELECT k.key AS 種, v.value AS 番 FROM ファイル f, json_each(f.中身, '$.候補') k, json_each(k.value) v WHERE f.名前 = '項目';
CREATE VIEW 外れ(段, i, 理由) AS
  SELECT 1, 0, '答えの文に、始まりの行「' || 始まりの行 || '」がない' FROM 文 WHERE 始まり < 0
  UNION ALL SELECT 2, 0, '答えの文に、終わりの行「' || 終わりの行 || '」がない(文が途中で切れている)' FROM 文 WHERE 終わり < 0
  UNION ALL SELECT 3, i, '答えの文の行「' || 字 || '」が、決めた形でない' FROM 行 WHERE 版か印 IS NULL AND NOT 項目
  UNION ALL SELECT 4, 0, '答えの文に、「版: 」か「確かめの印: 」の行がない' FROM 文 WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 版か印 = '版') OR NOT EXISTS (SELECT 1 FROM 行 WHERE 版か印 = '確かめの印')
  UNION ALL SELECT 5, 0, '答えの文の版が、今の決定の候補と違う(前の画面で作った文である)' FROM ファイル WHERE 名前 = '版' AND 中身 ->> '答え' IS NOT 中身 ->> '今'
  UNION ALL SELECT 6, t.key, '答えの文の「' || (t.value ->> '種') || ' ' || (t.value ->> '番') || '」が、今の決定の候補にない' FROM ファイル f, json_each(f.中身, '$.項目') t WHERE f.名前 = '項目' AND (t.value ->> '種', t.value ->> '番') NOT IN (SELECT 種, 番 FROM 候補)
  UNION ALL SELECT 7, 0, '答えの文の確かめの印が、書かれた選びと合わない(文が欠けたか、書き換わっている)' FROM ファイル WHERE 名前 = '印' AND 中身 ->> '答え' IS NOT 中身 ->> '今';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, NULL, 1 FROM 外れ ORDER BY 段, i LIMIT 1;
