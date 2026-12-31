-- 目的: スクリプトが一時フォルダで受け渡す JSON(書く先、読むファイルの一覧、利用者の一覧、書いた結果)が、あるか、references/ の同じ名前の形に合うかを確かめて、中身を返す。書いた直後と読む直前に流す。利用者の結果の確かめの事実(list-account-files.mjs)が読むファイルの一覧を読めないときは、先頭に BOM があれば中止にする
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 件:=<[{道, 書けない}] の JSON>(書けない は、書くのに失敗したときの誤りの記号)。読めない一覧:=<{道, 先頭, 文} の JSON>(任意。先頭 はファイルの最初の 1 字、文 は読めなかった誤りの文)
-- 先頭に BOM を持つが形に合うファイルは、問題にせず、中身を NULL で返す(handOver が JSON.parse の誤りを投げる)
-- 終了コード: 2 は、書けないか、ないか、形に合わないか、形を確かめられないか、読むファイルの一覧が BOM を持って読めない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('件');
CREATE TABLE 読 AS SELECT *, 読み解く(全文(道)) AS j, 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || replace(名前(道), '.json', '.schema.json'), 道) AS 外れ
  FROM (SELECT key AS i, value ->> '道' AS 道, value ->> '書けない' AS 書けない FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '件')));
CREATE VIEW 読めない AS SELECT value ->> '道' AS 道, value ->> '先頭' AS 先頭, value ->> '文' AS 文 FROM (SELECT 値 AS value FROM 値 WHERE 名前 = '読めない一覧');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道, 理由, 直し方, 2 FROM (
  SELECT i, 道, 道 || ' を書けない(' || 書けない || ')。' AS 理由, '一時フォルダがあって、書ける権限があるかと、ディスクに空きがあるかを確かめてから、もう一度依頼する。' AS 直し方 FROM 読 WHERE 書けない IS NOT NULL
  UNION ALL SELECT i, 道, 道 || ' がない。', '前の step がこのファイルを書いたかを確かめてから、もう一度依頼する。' FROM 読 WHERE 書けない IS NULL AND NOT 在るか(道)
  UNION ALL SELECT i, 道, 道 || ' が形の確かめに合わないか、確かめられない(' || iif(ifnull(json_array_length(外れ, '$.lines'), 0) > 0, '{行}', 'JSON の書き方でない') || ')。', iif(instr(外れ, '(Ajv を入れていない)') + instr(外れ, ' から Ajv 一式を読めない(') > 0, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「Ajv を入れていない」の行)。', '前提ツール(ajv、ajv-formats、ajv-keywords)が入っているかと、一時フォルダのファイルを手で変えていないかを確かめてから、もう一度依頼する。')
    FROM 読 WHERE 書けない IS NULL AND 在るか(道) AND (外れ ->> 'code' <> 0 OR (j IS NULL AND ifnull(substr(全文(道), 1, 1), '') <> char(65279)))
  UNION ALL SELECT 0, 道, 道 || ' が形の確かめに合わないか、確かめられない(確かめる JSON ' || 道 || ' を読めない(' || 文 || ')。直し方: パスと JSON の書き方を確かめる)。', '前提ツール(ajv、ajv-formats、ajv-keywords)が入っているかと、一時フォルダのファイルを手で変えていないかを確かめてから、もう一度依頼する。'
    FROM 読めない WHERE 先頭 = char(65279)
  ORDER BY i);
-- 「行:<道>」は、形の外れの行の配列。理由の {行} の所に、handOver が「、」でつないで入れる
CREATE VIEW 出す物(名前, 中身) AS SELECT 道, j FROM 読 UNION ALL SELECT '行:' || 道, ifnull(外れ -> '$.lines', '[]') FROM 読
  -- 「投げる」は、中身が NULL で、最初の問題のファイルより前にあるファイル。handOver が、並びの順に JSON.parse の誤りを投げる
  UNION ALL SELECT '投げる', json_group_array(道 ORDER BY i) FROM 読 WHERE j IS NULL AND i < ifnull((SELECT min(i) FROM 読 WHERE 道 = (SELECT 場所 FROM 問題 LIMIT 1)), 9e999);
