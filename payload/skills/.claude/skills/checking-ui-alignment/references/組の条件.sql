-- そろえる組の候補のうち、作る組と、線を決める行を決める。measure-screens.mjs の findCandidates が judgeSync で動かす。入力: 組 {一覧: [{種, 上部, 項目の数, 数える数}]}
--   種 は 帯、行、列、入れ子。数える数 は、行の組の、見出しを除いた行の数。上部 は、帯が上部の帯か
-- 2 つ以上の step が使う理由: 引数の違い
-- 項目が 2 件未満の組は作らない。列は、同じ形の行が 3 件以上のときだけ作る。行の組は、見出しを除いた行が 2 件未満なら、全部の行で線を決める
-- 出す物の 組 は、候補ごとの null(作らない)か、見出しを除いた行で線を決めるか(1 か 0)
CREATE TABLE 要る入力 AS SELECT '組' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '組', json_group_array(CASE
    WHEN e.value ->> '$.項目の数' < iif(e.value ->> '$.種' = '列', 3, 2) THEN NULL
    ELSE iif(e.value ->> '$.数える数' >= 2, 1, 0) END ORDER BY CAST(e.key AS INTEGER))
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '組'
  UNION ALL SELECT 名前, 中身 FROM 帯;
-- 上部の帯は、1 本の中心の線にそろえる(gridlines の決まり)。ほかの帯は、上端か下端でそろえてもよい。出す物の 帯の位置 は、帯でない候補は null
CREATE VIEW 帯 AS SELECT '帯の位置' AS 名前, json_group_array(json(CASE WHEN e.value ->> '$.種' <> '帯' THEN 'null'
    WHEN e.value ->> '$.上部' THEN json_array('上下の中心') ELSE json_array('上下の中心', '上端', '下端') END) ORDER BY CAST(e.key AS INTEGER)) AS 中身
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '組';
