-- 目的: sarif-findings.js の 事実 が読む JSON 1 件で止めるときの、理由、次にすること、終了コードを決める。文は 受け渡しの止め.sql と、直しを書く.mjs の failure と同じ
-- 任意の欄: 記録(直しの案、写真の判定、元のファイルの一覧、直した行 のどれか。読めるのに直すことがあるときの、次にすることを選ぶ。ないときは もう一度返事をする。)、ファイル(記録が 元のファイルの一覧 のときの、書いた画面のファイルの配列)、名(想定していない誤りの文での呼び名。ないときは 写真の記録)。出す物「行」は、止めるときに先に出す外れの行
-- 入力「材料」: {道, コード(読めないときの e.code)} か {道, 誤り(JSON.parse の誤りの文)} か {道, 形, 外れ(runShape の {code, lines})} か {想定外(誤りの文)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."コード"' AS コード, 中身 ->> '$."誤り"' AS 誤り, 中身 ->> '$."形"' AS 形, 中身 ->> '$."外れ".code' AS 結果, 中身 -> '$."外れ".lines' AS 全行, 中身 ->> '$."想定外"' AS 想定外, CASE 中身 ->> '$."記録"'
    WHEN '直しの案' THEN '直しの案を作り直す所から、もう一度依頼する。'
    WHEN '写真の判定' THEN '写真の判定から、もう一度実行する。'
    WHEN '元のファイルの一覧' THEN '書いた画面のファイル(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(中身, '$."ファイル"')), '') || ')を、手で元に戻す。'
    WHEN '直した行' THEN (中身 ->> '$."道"') || ' の外れの行の欄を直してから、もう一度実行する。'
    ELSE 'もう一度返事をする。' END AS 次, coalesce(中身 ->> '$."名"', '写真の記録') AS 名 FROM ファイル WHERE 名前 = '材料';
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 行 AS SELECT min(key) AS k, value AS 文 FROM 材, json_each(全行) WHERE NOT regexp('must match "(?:then|else)" schema', value) GROUP BY value;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 道 || ' がない。', 次, 2 FROM 材 WHERE コード = 'ENOENT'
  UNION ALL SELECT '', 道 || ' を読めない(' || コード || ')。', 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE コード <> 'ENOENT'
  UNION ALL SELECT '', 道 || ' を JSON として読めない(' || substr(誤り, 1, iif(instr(誤り, char(10)) = 0, length(誤り), instr(誤り, char(10)) - 1)) || ')。', 次, 2 FROM 材 WHERE 誤り IS NOT NULL
  UNION ALL SELECT '', 道 || ' の形の確かめを実行できない。', '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', 2 FROM 材 WHERE 結果 = 2
  UNION ALL SELECT '', 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない('
      || iif(EXISTS (SELECT 1 FROM 行), (SELECT count(*) FROM 行), json_array_length(全行)) || ' 件。'
      || iif(EXISTS (SELECT 1 FROM 行), (SELECT 文 FROM 行 ORDER BY k LIMIT 1), 全行 ->> 0) || ')。', 次, 2 FROM 材 WHERE 結果 NOT IN (0, 2)
  UNION ALL SELECT '', 名 || ' が、想定していない誤りで止まった(' || substr(想定外, 1, iif(instr(想定外, char(10)) = 0, length(想定外), instr(想定外, char(10)) - 1)) || ')。', '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE 想定外 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', CASE WHEN 結果 = 2 OR (結果 <> 0 AND NOT EXISTS (SELECT 1 FROM 行)) THEN 全行 WHEN 結果 <> 0 THEN (SELECT json_group_array(文 ORDER BY k) FROM 行) ELSE '[]' END FROM 材 UNION ALL SELECT '行', '[]' WHERE NOT EXISTS (SELECT 1 FROM 材)
  -- 直す対象の一覧を読めないとき(材料 {利用者の誤り, 有無})は、止めずに、画面の利用者を 0 件にする
  UNION ALL SELECT '利用者', '[]' FROM ファイル WHERE 名前 = '材料' AND json_type(中身, '$."利用者の誤り"') IS NOT NULL;
