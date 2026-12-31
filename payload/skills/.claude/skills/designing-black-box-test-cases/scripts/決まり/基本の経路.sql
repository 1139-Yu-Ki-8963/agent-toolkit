-- 先に: 経路元は元.sql
-- 先に: 基本の経路の共通.sql
-- シナリオの JSON から、基本の経路と、シナリオごとのテストケースにする段を決めて、結果の JSON を書く
-- 呼び方: 書き出す.mjs 決まり/基本の経路.sql 元=<シナリオの JSON> 出力:=<結果の JSON を書くパス>
-- 終了は 0(書けた)、1(JSON を読めないか、書けない)、2(引数の誤り)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> 出力:=<結果の JSON を書くパス> の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元のパス') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '出力') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, p.値, p.値 || ' から ' || ifnull((SELECT 値 FROM 値 WHERE 名前 = '出力'), '') || ' を書けない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', 'パスと JSON の中身を確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '元の誤り' AND p.名前 = '元のパス'
  UNION ALL SELECT 3, p.値, p.値 || ' から ' || (SELECT 値 FROM 値 WHERE 名前 = '出力') || ' を書けない(流れに null の段がある)', 'パスと JSON の中身を確かめてから、もう一度実行する', 1 FROM 値 p WHERE p.名前 = '元のパス' AND EXISTS (SELECT 1 FROM 経の段 WHERE 空)
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '出力'), 'json', json((SELECT j FROM 経路の結果))))
  UNION ALL SELECT '書けない', json_object('理由', (SELECT 値 FROM 値 WHERE 名前 = '元のパス') || ' から {先} を書けない({コード})', '次', 'パスと JSON の中身を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT 値 FROM 値 WHERE 名前 = '出力'));
