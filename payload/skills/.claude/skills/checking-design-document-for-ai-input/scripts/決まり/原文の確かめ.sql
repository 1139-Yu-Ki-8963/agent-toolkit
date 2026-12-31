-- 確かめの側: HTML に埋めた点検の結果を D(j) に取り出し、指摘の場所を、決まり/原文.sql が読む表に入れる
CREATE TABLE H AS SELECT v.値 AS 道, 全文(v.値) AS t FROM 値 v WHERE v.名前 = 'html';
CREATE TABLE D AS SELECT (全部の語('<script id="data" type="application/json">([\s\S]*?)</script>', t)) ->> 0 AS j FROM H WHERE t IS NOT NULL;
CREATE TABLE 指摘 AS SELECT CAST(f.key AS INTEGER) AS i, f.value ->> '$.file' AS file, f.value -> '$.line' AS line, f.value -> '$.endLine' AS endLine, f.value -> '$.sentence' AS sentence
  FROM D, json_each(D.j, '$.findings') f;
