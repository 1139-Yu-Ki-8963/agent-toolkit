-- 目的: make-sample.mjs が見本を作る途中で止めるかと、終了コード、理由、次にすることの文を決める
-- 入力: 事実(中身は、段と、段ごとの事実)。段 子 は {役, 終了: 子の終了コードの字}(通らないときに 1 行)。役が 出典 の子は、5(既にある DESIGN.md が同じ版の出典を持つ)も通る。段 途中 は {何: 失敗した子の名前と出力。失敗がないときは空}。段 組み立て は {何: 組み立ての外れの文。外れがないときは空}
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE TABLE 事 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."役"' AS 役, 中身 ->> '$."終了"' AS 終了, 中身 ->> '$."何"' AS 何 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 段, CASE 段 WHEN '途中' THEN '見本の途中で ' || 何 || ' が失敗した。' WHEN '組み立て' THEN '見本の結果を組み立てられない(' || 何 || ')。' ELSE '' END,
    'scripts/tests/sample/ の見本の入力を確かめてから、もう一度実行する。', 1
  FROM 事 WHERE CASE 段 WHEN '子' THEN NOT (終了 = '0' OR (役 = '出典' AND 終了 = '5')) ELSE 何 <> '' END;
