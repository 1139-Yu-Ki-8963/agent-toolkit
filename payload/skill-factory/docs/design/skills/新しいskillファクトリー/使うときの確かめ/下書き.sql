-- 準備情報の下書きの確かめの合否と警告。check-preparation-draft.mjs が、役割(段 1)と、組み立ての後(段 2)の 2 回読む
-- 入力は 中身(段と、スクリプトが集めた事実)。問題の 理由 が空の行は、終了コードだけを返す
CREATE TABLE f AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE VIEW 段(n) AS SELECT j ->> '$."段"' FROM f;
-- 段 1。secrets/users.env の役割の全部が、下書きの アカウント.roles に行を持つ
CREATE TABLE 役割 AS SELECT x.key AS n, x.value AS 名 FROM f, json_each(CASE WHEN (SELECT n FROM 段) = 1 THEN f.j -> '$."役割"' ELSE '[]' END) x;
CREATE TABLE 行 AS SELECT x.key AS i, x.value ->> '$."名"' AS 名, json_type(x.value, '$."名"') AS 型, x.value ->> '$."仕事"' AS 仕事
  FROM f, json_each(CASE WHEN (SELECT n FROM 段) = 1 THEN f.j -> '$."行"' ELSE '[]' END) x;
CREATE VIEW 足りない AS SELECT n, 名 FROM 役割 r WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 型 = 'text' AND 行.名 = r.名);
-- できる仕事が「書かれていない」役割
CREATE VIEW 未記入 AS SELECT r.n, r.名 FROM 役割 r WHERE 刈る(ifnull((SELECT 仕事 FROM 行 WHERE 型 = 'text' AND 行.名 = r.名 ORDER BY i LIMIT 1), '')) = 'リポジトリに書かれていない';

-- 段 2。警告は、組み立ての出力の「警告:」の行と、役割の名前がアプリのファイルにある「書かれていない」役割
CREATE TABLE 出力 AS SELECT x.key AS i, x.value AS t FROM f, json_each(CASE WHEN (SELECT n FROM 段) = 2 THEN f.j -> '$."出力"' ELSE '[]' END) x;
CREATE TABLE 当たり AS SELECT x.key AS n, x.value ->> '$."名"' AS 名, x.value -> '$."所"' AS 所 FROM f, json_each(CASE WHEN (SELECT n FROM 段) = 2 THEN f.j -> '$."役割の当たり"' ELSE '[]' END) x;
CREATE TABLE 警告 AS SELECT 0 AS o, i AS p, t FROM 出力 WHERE substr(t, 1, 3) = '警告:'
  UNION ALL SELECT 1, n, '警告: 役割「' || 名 || '」の できる仕事が「リポジトリに書かれていない」だが、アプリのファイルに役割の名前がある(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(所)) || ')'
    FROM 当たり WHERE json_array_length(所) > 0;
CREATE TABLE 前 AS SELECT x.value AS t FROM f, json_each(CASE WHEN json_type(f.j, '$."前"') = 'array' THEN f.j -> '$."前"' ELSE '[]' END) x;
CREATE VIEW 組立 AS SELECT j ->> '$."終了"' AS s FROM f WHERE (SELECT n FROM 段) = 2;
CREATE VIEW 控え AS SELECT j ->> '$."控えあり"' AS 在る, j ->> '$."控えの形が合う"' AS ok FROM f;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '下書き', '準備情報の下書きの アカウント.roles に、secrets/users.env の役割の行がない(' || group_concat(名, '、' ORDER BY n) || ')。',
    'check-users-env.mjs の出力の roles のすべてを、役割の名前、できる仕事、根拠を持つ 1 行ずつにして、下書きの アカウント.roles に追加してから、もう一度依頼する。', 1 FROM 足りない HAVING count(*) > 0
  UNION ALL SELECT '下書き', '準備情報の下書きが、形(references/準備情報.schema.json)に合わない(' || ifnull((SELECT group_concat(x.value, '、' ORDER BY x.key) FROM f, json_each(f.j, '$."失敗"') x), '') || ')。',
    '出力の行が指す欄の値を決める材料(アプリの文書とコード)を確かめてから、もう一度依頼する。', 1 FROM 組立 WHERE s = 1
  UNION ALL SELECT '下書き', 'build-preparation-info.mjs を実行できない(' || (SELECT coalesce(j ->> '$."失敗"[0]', j ->> '$."起動の失敗"', '出力なし') FROM f) || ')。',
    'スキルのフォルダに scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。', 2 FROM 組立 WHERE s IS NOT 0 AND s IS NOT 1
  UNION ALL SELECT '控え', '', '', 5 FROM 組立, 控え WHERE s = 0 AND NOT 在る AND EXISTS (SELECT 1 FROM 警告)
  UNION ALL SELECT '控え', (SELECT j ->> '$."控えのパス"' FROM f) || ' が、警告の行の配列の JSON でない。', (SELECT j ->> '$."控えのパス"' FROM f) || ' を消してから、もう一度実行する。', 2
    FROM 組立, 控え WHERE s = 0 AND 在る AND NOT ok AND EXISTS (SELECT 1 FROM 警告)
  -- 前の回の警告がすべて同じ字で残り、増えも減りもしないときを、直しても進まなかったとする
  UNION ALL SELECT '控え', '', '', 6 FROM 組立, 控え WHERE s = 0 AND 在る AND ok AND EXISTS (SELECT 1 FROM 警告)
    AND (SELECT count(*) FROM 前) = (SELECT count(*) FROM 警告) AND NOT EXISTS (SELECT 1 FROM 前 WHERE t NOT IN (SELECT t FROM 警告));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '未記入', (SELECT json_group_array(名 ORDER BY n) FROM 未記入)
  UNION ALL SELECT '警告', (SELECT json_group_array(t ORDER BY o, p) FROM 警告);
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身');
