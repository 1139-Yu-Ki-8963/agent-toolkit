-- 目的: 準備情報を読めないとき、形に合わない欄があるとき、build-preparation-info.mjs が呼ぶ子が終わったときの、止まるかと終了コードと文、前の番号を引き継ぐかを決める
-- 入力: ファイル「材料」(中身)。次のどれか 1 つ
--   {"読めない": {"道", "文"}}(読めなかった道と、誤りの文)か {"外れ": [決まり/準備情報の決まり.sql の外れの行]}
--   {"前": {"ある", "読めた"}}(今の準備情報.json があるかと、JSON として読めたか)
--   {"子": {"段", "status", "行"(出力の 1 行目。ないときは null), "redraft", "試した後", "道", "dir"}}。段は「比べる」「作る」(--write と --redraft)、「確かめの比べ」「確かめの作る」「確かめ」(--checked)
-- 出す物: 「止まり」= {"行": [標準エラーに出して止まる行(止まらないときは空)], "投げる": 外れを「、」でつないだ文か null, "終了": 終了コードか null(進む), "理由", "次": 中止のときの 2 行の中身, "引き継ぐ": 前の番号を引き継ぐか}
-- 字は -> で JSON の字のまま取り出してつなぐ。->> で取り出すと、NUL の後ろが切れ、片方だけのサロゲートが別の字になるため
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 読めない AS SELECT j -> '$."読めない"."道"' AS 道, j -> '$."読めない"."文"' AS 文 FROM 材 WHERE j -> '$."読めない"' IS NOT NULL;
CREATE TABLE 外 AS SELECT k.key AS i, j -> ('$."外れ"[' || k.key || ']') AS 字 FROM 材, json_each(j, '$."外れ"') k;
CREATE VIEW 行(行, 投げる) AS
  SELECT json_array(json('"' || substr(道, 2, length(道) - 2) || ': 読めないか、JSON でない(' || substr(文, 2, length(文) - 2) || ')。直し方: info/準備情報.json を、準備情報の雛形.md の形の JSON として書き直してから実行し直す"')), NULL FROM 読めない
  UNION ALL SELECT json_insert(j -> '$."外れ"', '$[#]', '問題あり: 準備情報.json が形に合わない欄 ' || (SELECT count(*) FROM 外) || ' 件。直し方: 上の行が挙げた欄を、準備情報の雛形.md の形に合わせて info/準備情報.json で直し、実行し直す'),
    json('"' || (SELECT group_concat(substr(字, 2, length(字) - 2), '、' ORDER BY i) FROM 外) || '"') FROM 材 WHERE EXISTS (SELECT 1 FROM 外)
  UNION ALL SELECT json_array(), NULL FROM 材 WHERE NOT EXISTS (SELECT 1 FROM 読めない) AND NOT EXISTS (SELECT 1 FROM 外);
-- 子の終了の事実。status は、シグナルで終わると null になるので、IS と IS NOT で比べる
CREATE TABLE 子 AS SELECT j ->> '$."子"."段"' AS 段, j ->> '$."子"."status"' AS s, coalesce(j ->> '$."子"."redraft"', 0) AS redraft, coalesce(j ->> '$."子"."試した後"', 0) AS 試した後,
  nullif(j -> '$."子"."行"', 'null') AS 行, j -> '$."子"."道"' AS 道, j -> '$."子"."dir"' AS dir FROM 材 WHERE j -> '$."子"' IS NOT NULL;
CREATE VIEW 子の終了 AS SELECT *, CASE
  WHEN 段 = '比べる' AND redraft AND s IS 1 THEN 1
  WHEN 段 = '確かめの比べ' AND s IS 1 THEN 1
  WHEN 段 = '確かめ' AND s IS 1 THEN 6
  WHEN s IS NOT 0 THEN 2
  WHEN 段 = '確かめ' THEN iif(試した後, 5, 0) END AS 終了,
  coalesce(substr(行, 2, length(行) - 2), iif(redraft, '', '出力なし')) AS 一,
  '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度依頼する。' AS 道具
  FROM 子;
CREATE VIEW 中止(理由, 次) AS SELECT
  CASE 段
    WHEN '比べる' THEN iif(redraft, 'build-preparation-info.mjs を実行できない(', '準備情報と E2E テスト準備情報を今の中身と比べられない(') || 一 || ')。'
    WHEN '作る' THEN 'E2E テスト準備情報を作れない(' || 一 || ')。'
    WHEN '確かめ' THEN '準備の確かめの結果と準備情報が合うかを確かめられない(' || 一 || ')'
    ELSE 'E2E テスト準備情報を作れない(' || 一 || ')' END,
  CASE
    WHEN 段 = '確かめ' THEN substr(道, 2, length(道) - 2) || ' と work/results/ の 2 つの report.json があり、スキルのフォルダに scripts/準備の検査/verified.sql があるかを確かめてから、もう一度依頼する。'
    ELSE 道具 END
  FROM 子の終了 WHERE 終了 = 2;
CREATE VIEW 引き継ぎ(引き継ぐ) AS SELECT coalesce(j ->> '$."前"."ある"' AND j ->> '$."前"."読めた"', 0) FROM 材;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止まり', (SELECT json_object(
  '行', json(行), '投げる', json(投げる),
  '終了', coalesce((SELECT 終了 FROM 子の終了), iif(json_array_length(行) > 0 AND EXISTS (SELECT 1 FROM 材 WHERE j -> '$."子"' IS NULL), 1, NULL)),
  '理由', json((SELECT '"' || 理由 || '"' FROM 中止)), '次', json((SELECT '"' || 次 || '"' FROM 中止)),
  '引き継ぐ', json(iif((SELECT 引き継ぐ FROM 引き継ぎ), 'true', 'false'))) FROM 行);
