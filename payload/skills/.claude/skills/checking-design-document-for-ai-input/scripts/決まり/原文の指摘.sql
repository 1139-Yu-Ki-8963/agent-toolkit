-- 画面の側: 指摘の場所を、決まり/原文.sql が読む表に入れる
CREATE TABLE 指摘 AS SELECT CAST(f.key AS INTEGER) AS i, f.value ->> '$.file' AS file, f.value -> '$.line' AS line, f.value -> '$.endLine' AS endLine, f.value -> '$.sentence' AS sentence
  FROM 入力, json_each(入力.j, '$.findings') f;
