-- 目的: read-decisions.mjs の linkedLines が返す行を受け取る。つながりを確かめるファイルを読めないときは、突き合わせの行の代わりに「読めない」の 1 行にする。頭を渡したときは、外れの行で止まるかと、止まる文を決める(write-decisions.mjs が、決定の選択、既にある決定の記録、組み立てた決定の記録の合否に使う)
-- 入力: 読み(中身は {行: 外れの行, 誤り: 読めないときの誤りの文の 1 行目。読めたら null})。止まるかを決めるときは、中身に 頭(止まる文の頭)と 件(文に書く外れの行の数)と 場面(決定の選択、既にある記録、組み立てた記録)も持つ
-- 出す物: 行(外れの行の配列)。頭を渡して外れがあるときは、文(頭と、外れの行の先頭の件の数を持つ、止まる文)も出す。字は、NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
-- 問題の行: 頭を渡して外れがあるときの 1 件。終了は、場面が 既にある記録 のときは 2、ほかは 1。直し方は、決まった文がある場面だけ持つ(ほかは、呼ぶ側の案内の文を使う)
CREATE TABLE 要る入力 AS SELECT '読み' AS 名前;
CREATE TABLE 止め AS SELECT 中身, 中身 -> '$.頭' AS 頭, 中身 ->> '$.件' AS 件 FROM ファイル WHERE 名前 = '読み' AND json_type(中身, '$.頭') = 'text' AND json_array_length(中身, '$.行') > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, '外れの行がある',
  CASE WHEN 中身 ->> '$.場面' IS '既にある記録' THEN '前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。' END,
  CASE WHEN 中身 ->> '$.場面' IS '既にある記録' THEN 2 ELSE 1 END FROM 止め;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', CASE WHEN json_type(中身, '$.誤り') = 'null' THEN 中身 -> '$.行'
    ELSE '["/: つながりを確かめるファイルを読めない(' || substr(中身 -> '$.誤り', 2, length(中身 -> '$.誤り') - 2) || ')。直し方: 画面の見た目の現状調査結果.json のフォルダと、確かめる JSON を確かめる"]' END
  FROM ファイル WHERE 名前 = '読み'
  UNION ALL SELECT '文', '"' || substr(頭, 2, length(頭) - 2) || '(' || (SELECT group_concat(substr(中身 -> e.fullkey, 2, length(中身 -> e.fullkey) - 2), '。' ORDER BY e.key) FROM json_each(中身, '$.行') e WHERE e.key < 件) || ')。"' FROM 止め;
