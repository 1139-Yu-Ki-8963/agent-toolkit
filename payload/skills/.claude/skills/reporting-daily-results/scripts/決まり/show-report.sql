-- 当日の成果の JSON から、チャットの報告を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-report.sql" --形 成果=../references/当日の成果.schema.json 成果=<当日の成果の JSON>
-- 案内: {"名": ["成果"], "読めない": "一時フォルダのファイルを確かめてから、もう一度実行する。", "形": "一時フォルダのファイルを確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-report.sql" --形 成果=../references/当日の成果.schema.json 成果="<当日の成果の JSON のパス>" の形で実行する。', 2 WHERE NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '成果') OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り');
-- 上限の 6 個を超えるときは、読む人の次の作業を変える成果を先に残し、種類の順に並べる。同じ中では JSON の順のまま
CREATE VIEW 選んだ AS SELECT CAST(j.key AS INTEGER) AS n, json_extract(j.value, '$."種類"') AS 種類, json_extract(j.value, '$."文"') AS 文, json_extract(j.value, '$."作業した人"') AS 人, json_extract(j.value, '$."次の作業を変えるか"') = 'はい' AS 先
  FROM ファイル f, json_each(f.中身, '$."成果"') j WHERE f.名前 = '成果' ORDER BY 先 DESC, n LIMIT 6;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('**本日の成果**' || ifnull((SELECT group_concat(char(10) || '- ' || 文 || CASE WHEN 人 = '判別できない' THEN '(だれの作業かは、材料から判別できない)' ELSE '' END, '' ORDER BY instr('調べたこと 問題点 優先順位 改善の方向', 種類), 先 DESC, n) FROM 選んだ), ''));
