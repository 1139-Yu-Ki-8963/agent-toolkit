-- 直さないと決めた記録のうち、今の回で当たらず、場所がなくなった物を決める。入力「記録」は [{指, 本, 引, 見}](指は指紋、本はファイルの全文で読めないときは null、引は引用、見は今回突き合わせたファイルなら真)、入力「候補」は今の回の指紋に当たらなかった指紋の配列。指、本、引は、NUL と片方だけのサロゲートを変えずに比べるため、UTF-16 の 1 単位ごとに「,」と 16 進 4 桁にした字(本と引は、空白をそろえたあと)。出す物は、当たらなくなった記録の位置の配列。list-sarif.mjs の goneRecords が渡して流す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('記録'), ('候補');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置', json_group_array(r.key ORDER BY r.key) FROM ファイル f, json_each(f.中身) r
  WHERE f.名前 = '記録'
    AND r.value ->> '$.指' IN (SELECT c.value FROM ファイル g, json_each(g.中身) c WHERE g.名前 = '候補')
    AND (r.value ->> '$.本' IS NULL OR (r.value ->> '$.見' AND instr(r.value ->> '$.本', r.value ->> '$.引') = 0));
