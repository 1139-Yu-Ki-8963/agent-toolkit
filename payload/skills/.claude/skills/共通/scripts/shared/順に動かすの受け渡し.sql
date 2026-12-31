-- 目的: 順に動かす.mjs が受け渡す JSON(手順 {"形を確かめて読む"} と、流れの「値の形」が 受け渡し の値のファイル)が、読めるか、JSON か、形のファイルに合うかを決める
-- 引数(表「ファイル」の 材料): 道(JSON のパス)、形(形のファイルの名前)、次(止めるときの、ユーザーが次にすること。ないときは、もう一度返事をする文)と、次のどれか 1 つ。符号(読めなかったときの e.code)、誤り(JSON として読めなかったときの e.message)、外れ(確かめる.mjs の runShape が返した {code, lines})。
--   NUL と片方だけのサロゲートは、呼ぶ側が私用領域の字に替えて渡し、戻った字で元に戻す
--   手順と流れの合否のときは、材料は 種(どの合否か)と、その事実(下の表「事実」の欄)
-- 出力: 問題があるときだけ 1 行。出す物の 行 は、理由の前に出す外れの行の配列
-- 終了コード: 2 は、読めないか、JSON でないか、形に合わないか、形を確かめられない。手順と流れの合否の終了コードは、ビュー「手順の問題」の行が持つ
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE TABLE 入 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."形"' AS 形, coalesce(中身 ->> '$."次"', 'もう一度返事をする。') AS 次,
  中身 ->> '$."符号"' AS 符号, 中身 ->> '$."誤り"' AS 誤り, 中身 ->> '$."外れ"."code"' AS 結果, 中身 -> '$."外れ"."lines"' AS 元の行 FROM ファイル WHERE 名前 = '材料';
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 除いた AS SELECT min(e.key) AS k, e.value AS 文 FROM 入, json_each(入.元の行) e
  WHERE instr(e.value, 'must match "then" schema') = 0 AND instr(e.value, 'must match "else" schema') = 0 GROUP BY e.value;
CREATE TABLE 行 AS SELECT k, 文 FROM 除いた UNION ALL SELECT e.key, e.value FROM 入, json_each(入.元の行) e WHERE NOT EXISTS (SELECT 1 FROM 除いた);
-- 手順と流れの合否。材料の 種 ごとの事実を受ける。理由が空の行は「止める」だけを決め、文と終了コードは表(決まり/順に動かす.json)の止め方が持つ
CREATE TABLE 事実 AS SELECT 中身 ->> '$."種"' AS 種, 中身 ->> '$."道"' AS 道, 中身 ->> '$."読めた"' AS 読めた, 中身 ->> '$."型"' AS 型,
  中身 ->> '$."当たった"' AS 当たった, 中身 ->> '$."既定"' AS 既定, 中身 ->> '$."ある"' AS ある, 中身 ->> '$."大きさ"' AS 大きさ,
  中身 ->> '$."回数"' AS 回数, 中身 ->> '$."上限"' AS 上限, 中身 ->> '$."名"' AS 名, 中身 ->> '$."値"' AS 値, coalesce(中身 ->> '$."表示"', '') AS 表示,
  中身 -> '$."一覧"' AS 一覧, 中身 ->> '$."件数"' AS 件数, coalesce(中身 ->> '$."文"', '') AS 文, 中身 ->> '$."使い方"' AS 使い方 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 手順の問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '', '', 1 FROM 事実 WHERE (種 = 'JSONを読む' AND 読めた = 0) OR (種 = 'nullなら' AND 型 = 'null') OR (種 = '取る' AND 当たった = 0 AND 既定 = 0)
    OR (種 = 'ない' AND ある = 1) OR (種 = '空でない' AND (ある = 0 OR 大きさ = 0)) OR (種 = '回数' AND NOT coalesce(回数 < 上限, 0))
  UNION ALL SELECT 道, '読めないファイル: ' || 道 || '。', '渡し方: ' || 道 || ' を JSON の形に直すか消してから、--set で値を渡し直す。', 2 FROM 事実 WHERE 種 = '値のファイル' AND 読めた = 0
  UNION ALL SELECT 名, '値の誤り: ' || 名 || ' が ' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(一覧)), '') || ' のどれでもない(' || 表示 || ')。渡し方: --set ' || 名 || '=<' || coalesce((SELECT group_concat(value, ' か ' ORDER BY key) FROM json_each(一覧)), '') || '> を付けて、もう一度実行する。', '', 2
    FROM 事実 WHERE 種 = 'どれか' AND NOT EXISTS (SELECT 1 FROM json_each(一覧) WHERE value IS 事実.値)
  UNION ALL SELECT '', 文, '', 1 FROM 事実 WHERE 種 = '頭' AND 件数 = 0
  UNION ALL SELECT '', CASE WHEN instr(文, '{{v}}') > 0 THEN substr(文, 1, instr(文, '{{v}}') - 1) || 表示 || substr(文, instr(文, '{{v}}') + 5) ELSE 文 END, '', 1
    FROM 事実 WHERE 種 = 'ファイルの欄' AND NOT EXISTS (SELECT 1 FROM json_each(一覧) WHERE value IS 事実.値)
  UNION ALL SELECT '', '呼び出しの誤り: --set で渡した値が、決めた形と違う(' || 文 || ')。', '渡し方: 値の名前は、確定した入力.json の欄の名前か、手順の進め方の値.json の欄の名前とし、' || 使い方, 2 FROM 事実 WHERE 種 = '渡した値の形' AND 件数 > 0
  UNION ALL SELECT '', 名 || ' の出力から決めた値が、決めた形と違う(' || 文 || ')', 名 || ' の標準出力を確かめてから、もう一度実行する。', 1 FROM 事実 WHERE 種 = '決めた値の形' AND 件数 > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, CASE WHEN 符号 = 'ENOENT' THEN 道 || ' がない。' ELSE 道 || ' を読めない(' || 符号 || ')。' END,
    CASE WHEN 符号 = 'ENOENT' THEN 次 ELSE 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。' END, 2 FROM 入 WHERE 符号 IS NOT NULL
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || CASE WHEN instr(誤り, char(10)) > 0 THEN substr(誤り, 1, instr(誤り, char(10)) - 1) ELSE 誤り END || ')。', 次, 2 FROM 入 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 道, 道 || ' の形の確かめを実行できない。', '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', 2 FROM 入 WHERE 結果 = 2
  UNION ALL SELECT 道, 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || (SELECT count(*) FROM 行) || ' 件。' || (SELECT 文 FROM 行 ORDER BY k LIMIT 1) || ')。', 次, 2
    FROM 入 WHERE 結果 NOT IN (0, 2) AND EXISTS (SELECT 1 FROM 行)
  UNION ALL SELECT * FROM 手順の問題;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', CASE WHEN 結果 = 2 THEN 元の行 WHEN 結果 <> 0 THEN (SELECT json_group_array(文 ORDER BY k) FROM 行) ELSE '[]' END FROM 入;
