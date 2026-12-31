-- make-bundles.mjs が、束を作る前に、画面のファイルと当てる節の組を束に入れられるかを確かめる。入力「組」は 画面のファイルと当てる節の組.json の中身 [{file, sections}]、入力「範囲」は確定した入力の調べる範囲。先頭の 1 件が止まる理由になる
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('組'), ('範囲');
CREATE TABLE 組 AS SELECT e.key AS 順, e.value ->> '$.file' AS file, json_type(e.value, '$.sections') AS 種, e.value ->> '$.sections' AS 節 FROM ファイル, json_each(中身) e WHERE 名前 = '組';
CREATE VIEW 外れ(順, 理由, 直し方) AS
  -- 当てる節が決まらないファイルは、形に合うが、束に入れられない
  SELECT 1, '当てる節が決まらない画面のファイルがある(' || group_concat(file, '、' ORDER BY 順) || ')', 'step 5-2 で当てる節を決めて組を書き直し、節の組の確かめ.sql に合格してから、もう一度実行する。' FROM 組
    WHERE 種 IS NULL OR 種 IN ('null', 'false') OR (種 = 'text' AND 節 = '') OR (種 IN ('integer', 'real') AND 節 = 0) HAVING count(*) > 0
  UNION ALL SELECT 2, '範囲の中に、画面のファイルがありません。範囲: ' || (SELECT 中身 ->> '$' FROM ファイル WHERE 名前 = '範囲'), '画面のファイルがある範囲を書いて、もう一度依頼する。' WHERE NOT EXISTS (SELECT 1 FROM 組);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, 直し方, 1 FROM 外れ ORDER BY 順;
