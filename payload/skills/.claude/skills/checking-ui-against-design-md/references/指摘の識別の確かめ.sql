-- 承認と直した行の 1 件ずつが、一覧の指摘を指すかを確かめる。入力「件」は {配列の名前: [{number, fingerprint, ruleId, plan?, value?}]}、入力「一覧」は [{number, fingerprint, ruleId, need?, options?}](need は欄「値が要る」、options は案の数)。list-sarif.mjs の linkProblems が渡して流す
-- 理由は、直し方と場所を含む 1 行。終了 1 は一覧の同じ 1 件を指さない件、終了 2 は、指す先は合うが、案の番号か値の指定が合わない件(配列 fix だけ)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('件'), ('一覧');
CREATE TABLE 先 AS SELECT e.key AS 順, e.value ->> '$.number' AS number, e.value ->> '$.fingerprint' AS fingerprint, e.value ->> '$.ruleId' AS ruleId, e.value ->> '$.need' AS need, ifnull(e.value ->> '$.options', 0) AS options FROM ファイル, json_each(中身) e WHERE 名前 = '一覧';
-- 直した行(配列 fixed_numbers)の、番号だけの前の形の件は、指紋と規則を持たないので確かめずに通す。外れの文の位置 i は、残った件を 0 から数える
CREATE TABLE 件 AS SELECT a.id AS 組, a.key AS 配列, iif(a.key = 'fixed_numbers', row_number() OVER (PARTITION BY a.id ORDER BY e.key) - 1, e.key) AS i, e.value AS j, e.value ->> '$.number' AS number, e.value ->> '$.fingerprint' AS fingerprint, e.value ->> '$.ruleId' AS ruleId FROM ファイル f, json_each(f.中身) a, json_each(a.value) e WHERE f.名前 = '件' AND (a.key <> 'fixed_numbers' OR e.type = 'object');
CREATE TABLE 同じ指摘 AS SELECT 組, i, group_concat(先.number, '、' ORDER BY 先.順) AS 番号, max(先.number = 件.number) AS 合う FROM 件 LEFT JOIN 先 USING (fingerprint, ruleId) GROUP BY 組, i;
-- 欄ごとの値が先にあるかは、NUL より前の字で調べて、その字を出す(SQL の字は NUL の後ろを理由の文につなげないので、切らないと文が途中で終わる)。指す指摘が同じかは、上の表で全部の字を比べる
CREATE VIEW 欄の値 AS SELECT 組, 配列, i, 1 AS 順, 'number' AS 名, number AS 値 FROM 件
  UNION ALL SELECT 組, 配列, i, 2, 'fingerprint', fingerprint FROM 件
  UNION ALL SELECT 組, 配列, i, 3, 'ruleId', ruleId FROM 件;
CREATE VIEW 欄 AS SELECT 組, 配列, i, 順, 名, 値, CASE 名 WHEN 'number' THEN 値 IN (SELECT number FROM 先) WHEN 'fingerprint' THEN 値 IN (SELECT fingerprint FROM 先) ELSE 値 IN (SELECT ruleId FROM 先) END AS ある
  FROM (SELECT 組, 配列, i, 順, 名, iif(instr(値, char(0)) > 0, substr(値, 1, instr(値, char(0)) - 1), 値) AS 値 FROM 欄の値);
-- 同じ番号の指摘が 2 件以上あるときは、後ろの 1 件を見る
CREATE VIEW 直す AS SELECT 件.組, 件.i, 件.number, json_type(j, '$.value') IS NOT NULL AS 値あり, j ->> '$.plan' AS plan, 先.need, 先.options FROM 件 JOIN 先 ON 先.順 = (SELECT max(順) FROM 先 WHERE number = 件.number) WHERE 配列 = 'fix';
CREATE VIEW 外れ(段, 組, 順, i, 文, 終了) AS
  SELECT 1, 組, 順, i, '/' || 配列 || '/' || i || '/' || 名 || ': ' || iif(値 IS NULL, '欄がないか、文字列でも数でもない。直し方: 欄を足すか値を直す', '値 ' || 値 || ' が 指摘の識別.json の /指摘/*/' || 名 || ' にない。直し方: 値を先の値に直す'), 1 FROM 欄 WHERE ある IS NOT 1
  -- 同じ指紋と規則の指摘が 2 件以上あるときも、その中に番号が同じ指摘がなければ、別の指摘を指さないように、外れとする
  UNION ALL SELECT 2, 組, 0, i, '/' || 配列 || '/' || i || ': 番号 ' || number || ' の指紋と規則が、一覧の指摘 ' || number || ' と合わない(同じ指紋と規則の指摘: ' || ifnull(番号, 'なし') || ')。直し方: 番号を選び直す', 1 FROM 件 JOIN 同じ指摘 USING (組, i) WHERE 合う IS NOT 1
  UNION ALL SELECT 3, 0, i, 1, iif(need = '手', '/fix/' || i || ': 指摘 ' || number || ' は、値の決まらない箇所を手で直す指摘なので、直す指摘にできない。直し方: fix から除く',
      '/fix/' || i || '/value: 指摘 ' || number || iif(need = '値', ' は値が要るのに value がない。直し方: 値を指定する', ' は値が要らないのに value がある。直し方: value を除く')), 2
    FROM 直す WHERE need = '手' OR (need = '値' AND NOT 値あり) OR (need IS NULL AND 値あり)
  UNION ALL SELECT 3, 0, i, 2, '/fix/' || i || '/plan: 案の番号 ' || plan || ' が、指摘 ' || number || ' の案の数 ' || options || ' を超える。直し方: 案の番号を直す', 2 FROM 直す WHERE plan > options;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 文, NULL, 終了 FROM 外れ ORDER BY 段, 組, 順, i;
