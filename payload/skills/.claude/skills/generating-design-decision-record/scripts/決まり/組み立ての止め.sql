-- 目的: compose-rules.mjs が、組み立てを止めるかと、止まるときの終了コード、理由、次にすることの文を受け取る
-- 入力: 止め(中身は {種, 行: [{名, 行: [外れの文, …]}], 作り直し}。種は 元(組み立てる元の JSON を読めない。行は読めない訳の 1 件)、選択(決定の選択の外れ)、形(values-<番号>.json の形の外れ)、結果(値か組み立てた結果の外れ)。名は、文の頭に書くファイルの名前か null。作り直し は、選択の画面を作り直すよう頼む文)
-- 出す物: 止め(外れの文が 1 件もないときは null。あるときは {終了, 理由, 直し方})。形と結果の理由は、文の先頭 10 件を持つ。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '止め' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE TABLE 文 AS SELECT row_number() OVER (ORDER BY d.key, l.key) AS 順,
    iif(json_type(d.value, '$.名') = 'text', substr(d.value -> '$.名', 2, length(d.value -> '$.名') - 2) || ' の ', '') AS 頭,
    f.中身 -> l.fullkey AS 字
  FROM ファイル f, json_each(f.中身, '$.行') d, json_each(f.中身, d.fullkey || '.行') l WHERE f.名前 = '止め';
CREATE VIEW 出す物(名前, 中身) AS
  WITH 全(理) AS (SELECT group_concat(頭 || substr(字, 2, length(字) - 2), '。' ORDER BY 順) FROM 文 WHERE 順 <= 10),
    元(種, 直) AS (SELECT 中身 ->> '$.種', substr(中身 -> '$.作り直し', 2, length(中身 -> '$.作り直し') - 2) FROM ファイル WHERE 名前 = '止め')
  SELECT '止め', CASE WHEN NOT EXISTS (SELECT 1 FROM 文) THEN 'null' ELSE
    CASE 種
      WHEN '元' THEN '{"終了":2,"理由":"組み立てる元の JSON を読めない(' || 理 || ')。","直し方":"' || 直 || '"}'
      WHEN '選択' THEN '{"終了":2,"理由":"決定の選択が、決定の候補と合わない。","直し方":"' || 直 || '"}'
      WHEN '形' THEN '{"終了":1,"理由":"規則にする文の値が、形のファイルと合わない(' || 理 || ')。","直し方":"values-<番号>.json を、標準エラーの直し方のとおりに直して、もう一度実行する。"}'
      WHEN '結果' THEN '{"終了":1,"理由":"決まりの取り出しの結果が、決めた形と合わない(' || 理 || ')。","直し方":"values-<番号>.json を、標準エラーの理由のとおりに直して、もう一度実行する。"}'
    END END FROM 全, 元;
