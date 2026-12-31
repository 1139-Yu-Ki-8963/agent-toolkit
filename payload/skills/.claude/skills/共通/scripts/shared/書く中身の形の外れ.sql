-- 書く中身が形に合わないときに、出す行と、中止の理由、次にすること、終了コードを決める。書き出す.mjs が流す。材料は {外れ: [文], 先, 形: 形のファイルの名前, 指定: 「形の外れ」({理由, 次, 終了})}。書く中身を JSON として読めないときは {誤り: 解析の文の 1 行目, 先} で、指定は使わない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材料(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 全部(順, 文) AS SELECT x.key, x.value FROM 材料, json_each(j, '$."外れ"') x;
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除く。同じ行は 1 つにする
CREATE VIEW 絞り(順, 文) AS SELECT min(順), 文 FROM 全部 WHERE instr(文, 'must match "then" schema') = 0 AND instr(文, 'must match "else" schema') = 0 GROUP BY 文;
CREATE VIEW 出す行(順, 文) AS SELECT 順, 文 FROM 絞り UNION ALL SELECT 順, 文 FROM 全部 WHERE NOT EXISTS(SELECT 1 FROM 絞り);
CREATE VIEW 置き換え(理由, 次) AS
SELECT replace(replace(replace(replace(coalesce(j ->> '$."指定"."理由"', '{先} に書く中身が、形のファイル {形} に合わない({件数} 件。{最初})。'),
    '{先}', j ->> '$."先"'), '{形}', j ->> '$."形"'), '{件数}', (SELECT count(*) FROM 出す行)), '{最初}', (SELECT 文 FROM 出す行 ORDER BY 順 LIMIT 1)),
  replace(replace(replace(replace(coalesce(j ->> '$."指定"."次"', 'スキルを最初から実行し直す。'),
    '{先}', j ->> '$."先"'), '{形}', j ->> '$."形"'), '{件数}', (SELECT count(*) FROM 出す行)), '{最初}', (SELECT 文 FROM 出す行 ORDER BY 順 LIMIT 1))
FROM 材料 WHERE j ->> '$."誤り"' IS NULL
UNION ALL SELECT (j ->> '$."先"') || ' の形の確かめを実行できない(' || (j ->> '$."誤り"') || ')', '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。' FROM 材料 WHERE j ->> '$."誤り"' IS NOT NULL;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(文 ORDER BY 順) FROM 出す行
UNION ALL SELECT '理由', json_quote(理由) FROM 置き換え
UNION ALL SELECT '次', json_quote(次) FROM 置き換え
UNION ALL SELECT '終了', json_quote(coalesce(j ->> '$."指定"."終了"', 2)) FROM 材料;
