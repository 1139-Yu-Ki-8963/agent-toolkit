-- まとめた指摘に、同じ箇所の同じ直しが 2 件ないかを確かめる。入力「指摘」は [{number, 画面, 案, 場所, file, line, end, occurrence, 引用, 前, 行}]。案は案の鍵を並べ替えた集まり、場所は画面の指摘の場所の鍵、引用と前は空白をそろえた引用と直す前の文、行は直す前の文がある行(決まらないときは null)。merge-findings.js の duplicates が渡して流す。問題は 1 組に 1 行で、理由は「<番号> と <番号>」
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('指摘');
CREATE TABLE 指摘 AS SELECT e.key AS 番, ifnull(e.value ->> '$.number', e.key + 1) AS number, e.value ->> '$.画面' AS 画面, e.value ->> '$.案' AS 案, e.value ->> '$.場所' AS 場所, e.value ->> '$.file' AS file, e.value ->> '$.line' AS line, e.value ->> '$.end' AS 終,
  e.value ->> '$.occurrence' AS 出現, e.value ->> '$.引用' AS 引用, e.value ->> '$.前' AS 前, e.value ->> '$.行' AS 行 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '指摘';
CREATE INDEX 案の索引 ON 指摘(案);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, a.number || ' と ' || b.number, NULL, 2 FROM 指摘 a JOIN 指摘 b ON b.案 = a.案 AND b.番 > a.番 AND b.画面 = a.画面
  WHERE iif(a.画面, a.場所 = b.場所, a.file = b.file AND a.line <= b.終 AND b.line <= a.終
    -- 同じ文を別の行で直す 2 件は、1 件にまとめると片方の行が直らずに残るので、別の直しとする。引用と出現の番号が同じ 2 件は、line の書き違いなので、同じ箇所とする
    AND NOT ifnull(a.行 <> b.行 AND a.前 = b.前 AND NOT (a.引用 = b.引用 AND a.出現 IS b.出現), 0)) ORDER BY a.番, b.番;
