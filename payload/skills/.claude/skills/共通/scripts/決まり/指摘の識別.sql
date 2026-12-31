-- 番号と指紋と規則を持つ件(承認の件か、直した行の件)が、3 つの値で、指摘の一覧の同じ 1 件を指すかの合否。sarif-findings.js の identityLinks が、確かめる.mjs の judgeSync で動かす
-- 入力は 識別(一覧の指摘ごとの number、fingerprint、ruleId)と 件({欄の名前: 件の配列})。外れの 1 行は列「場所」の文
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('識別'), ('件');
CREATE TABLE 識 AS SELECT value ->> 'number' n, value ->> 'fingerprint' p, value ->> 'ruleId' r FROM ファイル, json_each(中身) WHERE 名前 = '識別';
CREATE TABLE 外 AS SELECT a.id a, x.key i, '/' || a.key || '/' || x.key 所, x.value ->> 'number' n, x.value ->> 'fingerprint' p, x.value ->> 'ruleId' r FROM ファイル, json_each(中身) a, json_each(a.value) x WHERE 名前 = '件'
  AND NOT EXISTS(SELECT 1 FROM 識 WHERE (識.n, 識.p, 識.r) = (x.value ->> 'number', x.value ->> 'fingerprint', x.value ->> 'ruleId'));
-- 値そのものが一覧にない欄を先に、そのあとに、3 つが同じ 1 件を指さないことを出す
-- 任意の入力 読めない は、一覧を読めないか SARIF の形でなかったとき。全件(fixed_numbers の全部)があるときは、確かめる件の位置を出す。番号だけの前の形の件は、指紋と規則を持たないので除く
CREATE VIEW 出す物(名前, 中身) AS SELECT '確かめる位置', json_group_array(e.key ORDER BY e.key) FROM ファイル, json_each(中身) e WHERE 名前 = '全件' AND e.type IN ('object', 'array', 'null');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '/: 一覧 {0} を読めないか、SARIF の形でない。直し方: checking-ui-against-design-md で突き合わせ直す', '', '', 2 FROM ファイル WHERE 名前 = '読めない'
  UNION ALL SELECT * FROM (SELECT 文, '', '', 1 FROM (
  SELECT a, i, 1 k, 所 || '/number: 値 ' || ifnull(n, 'なし') || ' が一覧の指摘にない。直し方: 番号を選び直す' 文 FROM 外 WHERE n IS NULL OR n NOT IN (SELECT n FROM 識)
  UNION ALL SELECT a, i, 2, 所 || '/fingerprint: 値 ' || ifnull(p, 'なし') || ' が一覧の指摘にない。直し方: 番号を選び直す' FROM 外 WHERE NOT EXISTS(SELECT 1 FROM 識 WHERE 識.p = 外.p)
  UNION ALL SELECT a, i, 3, 所 || '/ruleId: 値 ' || ifnull(r, 'なし') || ' が一覧の指摘にない。直し方: 番号を選び直す' FROM 外 WHERE NOT EXISTS(SELECT 1 FROM 識 WHERE 識.r = 外.r)
  UNION ALL SELECT a, i, 4, 所 || ': 番号 ' || ifnull(n, 'なし') || ' の指紋と規則が、一覧の指摘 ' || ifnull(n, 'なし') || ' と合わない(同じ指紋と規則の指摘: ' || ifnull((SELECT group_concat(n, '、') FROM 識 WHERE 識.p = 外.p AND 識.r = 外.r), 'なし') || ')。直し方: 番号を選び直す' FROM 外) ORDER BY a, i, k);
