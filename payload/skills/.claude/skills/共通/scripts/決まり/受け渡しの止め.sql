-- 目的: 直しを書く.mjs と append-skip-list.mjs が受け渡す JSON を読めるか、JSON か、形のファイルに合うかの合否と、止まるときの文と、外れの行を決める
-- 引数: 材料(道、形の名前、終了コード、次にすること、読めないときの誤りの符号、JSON の誤りの文、確かめる.mjs の runShape の終了コードと行、止めない)
-- 終了コード: 読めない、JSON でない、形に合わないときは、材料の終了コード。形を確かめられないときは 2
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."形"' AS 形, 中身 ->> '$."終了"' AS 終了, 中身 ->> '$."次"' AS 次, 中身 ->> '$."読めない"' AS 読めない, 中身 ->> '$."JSONの誤り"' AS JSONの誤り, 中身 ->> '$."形の終了"' AS 形の終了, 中身 ->> '$."止めない"' AS 止めない, 中身 -> '$."行"' AS 行 FROM ファイル WHERE 名前 = '材料';
-- if と then を持つ形で Ajv が出す「must match "then" schema」の行は、直す場所を指さないので除き、同じ欄の外れは 1 行だけを残す
CREATE VIEW 除いた行 AS SELECT min(key) AS 順, value AS 行 FROM 元, json_each(元.行) WHERE 元.形の終了 = 1 AND instr(value, 'must match "then" schema') = 0 AND instr(value, 'must match "else" schema') = 0 GROUP BY value;
CREATE VIEW 外れ AS SELECT 順, 行 FROM 除いた行 UNION ALL SELECT key, value FROM 元, json_each(元.行) WHERE NOT EXISTS (SELECT 1 FROM 除いた行);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' がない。', 次, 終了 FROM 元 WHERE 読めない = 'ENOENT'
  UNION ALL SELECT 道, 道 || ' を読めない(' || 読めない || ')。', 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。', 終了 FROM 元 WHERE 読めない <> 'ENOENT'
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || JSONの誤り || ')。', 次, 終了 FROM 元 WHERE JSONの誤り IS NOT NULL
  UNION ALL SELECT 道, 道 || ' の形の確かめを実行できない。', '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', 2 FROM 元 WHERE 形の終了 = 2
  UNION ALL SELECT 道, 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || (SELECT count(*) FROM 外れ) || ' 件。' || (SELECT 行 FROM 外れ ORDER BY 順 LIMIT 1) || ')。', 次, 終了 FROM 元 WHERE 形の終了 = 1 AND 止めない IS NULL AND EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(行) FROM (SELECT 行 FROM 外れ ORDER BY 順));
