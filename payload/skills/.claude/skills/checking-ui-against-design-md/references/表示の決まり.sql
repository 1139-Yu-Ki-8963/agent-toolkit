-- 指摘の表示の名前を決める 1 つの CASE。表示の決め方.sql と 調べ終わりの文.sql が「-- 先に:」で流し、表「表示の事実」に指摘の事実を入れて、ビュー「表示の名前」を読む
-- 照合 は直さない記録との照合、回 は前の回との比較(ないときは空の字)。ほかは、その印が true なら 1
CREATE TABLE 表示の事実(i INTEGER, 照合 TEXT, 回 TEXT, 書換 INTEGER, 外 INTEGER, 消 INTEGER, 直 INTEGER);
CREATE VIEW 表示の名前(i, 表示) AS SELECT i, CASE
    WHEN 照合 = '別の決まりの指摘' THEN '直さないと決めた箇所への、別の決まりの指摘'
    WHEN 照合 = '直さないと決めた' THEN '直さないと決めた'
    WHEN 回 = '新しく出た' THEN iif(書換, '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)')
    WHEN 回 IN ('変わらない', '変わった') THEN '残っている'
    WHEN 外 THEN '範囲の外'
    WHEN 消 THEN '規則が消えた'
    WHEN 直 THEN '直った'
    ELSE '残っている' END
  FROM 表示の事実;
