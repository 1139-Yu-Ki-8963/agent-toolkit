-- 準備情報の下書きの確かめ。決まり/順に動かす.json の行 check-preparation-draft が、組み立ての前(段 1)と後(段 2)の 2 回、書き出す.mjs で読む
-- 段 1: 下書き=<JSON> と e2e:=<e2e のフォルダ>(secrets/users.env の役割の一覧を読む)。アカウント.roles を書き直す。環境.shape.shape が「許す文がない」のときは、JSON を出して 3 で終わる(呼ぶ側が 0 にする)
-- 段 2: 下書き=<書き直した JSON> 控え=<警告を控える JSON> と、build-preparation-info.mjs の終了コードと出力。比べた結果と警告の JSON を出す
-- 先に: ../決まり/秘密.sql
CREATE TABLE 要る入力(名前 TEXT);
-- secrets/users.env の役割の一覧。ファイルがないか読めないときは NULL(読めないことは、ほかの確かめが知らせる)
CREATE TABLE 役の事実 AS SELECT iif((SELECT 在 FROM 秘_文書 WHERE n = 0) AND NOT EXISTS (SELECT 1 FROM 秘_誤り WHERE 符号 IS NOT NULL), (SELECT j -> '$.roles' FROM 秘_結果)) AS roles;
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段') AS 段, (SELECT 値 FROM 値 WHERE 名前 = '下書きのパス') AS 下書き, (SELECT 値 FROM 値 WHERE 名前 = '控えのパス') AS 控え,
  (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = '終了') AS 終了,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '起動の失敗'), '') AS 起動の失敗;
CREATE VIEW d AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '下書き') AS j;
CREATE VIEW 形の値 AS SELECT j -> '$.categories.環境.shape.shape.value' AS j2, j ->> '$.categories.環境.shape.shape.value' AS x,
  j -> '$.categories.環境.shape.runningUrl.value' AS url, json_type(j, '$.categories.環境.shape.runningUrl.value') AS t FROM d;
CREATE VIEW 許さない AS SELECT 1 AS x FROM 形の値 WHERE x = '許す文がない';

-- 役割の一覧(アカウント.roles)。事実の役割がないか、アカウントがオブジェクトでないときは、書き直さず、警告も足さない
CREATE VIEW 対象 AS SELECT 1 AS x FROM d, 役の事実 WHERE roles IS NOT NULL AND json_type(d.j, '$.categories.アカウント') IN ('object', 'array') AND NOT EXISTS (SELECT 1 FROM 許さない);
CREATE VIEW 役割 AS SELECT x.key AS n, x.value AS 名 FROM 役の事実, json_each(roles) x WHERE EXISTS (SELECT 1 FROM 対象);
CREATE VIEW 行 AS SELECT x.key AS i, x.type AS 組, x.value AS 値, CASE WHEN x.type = 'object' AND json_type(x.value, '$.name') = 'text' THEN x.value ->> '$.name' END AS 名,
    CASE WHEN x.type = 'object' AND json_type(x.value, '$.description') = 'text' THEN x.value ->> '$.description' ELSE '' END AS 仕事
  FROM d, json_each(CASE WHEN json_type(d.j, '$.categories.アカウント.roles') = 'array' THEN d.j -> '$.categories.アカウント.roles' ELSE '[]' END) x WHERE EXISTS (SELECT 1 FROM 対象);
CREATE VIEW 足りない AS SELECT n, 名 FROM 役割 r WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 行.名 = r.名);
CREATE VIEW 並べた行 AS SELECT r.n, json_set((SELECT 値 FROM 行 WHERE 行.名 = r.名 ORDER BY i LIMIT 1), '$.id', 'role-' || (r.n + 1)) AS 値 FROM 役割 r;
CREATE VIEW 並べた AS SELECT json_group_array(json(値) ORDER BY n) AS j FROM 並べた行;
CREATE VIEW 書き直す AS SELECT json_set(d.j, '$.categories.アカウント.roles', json((SELECT j FROM 並べた))) AS j FROM d
  WHERE (SELECT 段 FROM v) = '1' AND EXISTS (SELECT 1 FROM 対象) AND NOT EXISTS (SELECT 1 FROM 足りない)
    AND (SELECT j FROM 並べた) IS NOT CASE WHEN json_type(d.j, '$.categories.アカウント.roles') = 'array' THEN json(d.j -> '$.categories.アカウント.roles') ELSE '[]' END;

-- 段 2。できる仕事が「リポジトリに書かれていない」役割の名前を、アプリのリポジトリ(e2e の 1 つ上)のファイルから探す
CREATE VIEW 未記入 AS SELECT r.n, r.名 FROM 役割 r WHERE 刈る(ifnull((SELECT 仕事 FROM 行 WHERE 行.名 = r.名 ORDER BY i LIMIT 1), '')) = 'リポジトリに書かれていない';
CREATE TABLE 探した AS SELECT CASE WHEN (SELECT 段 FROM v) = '2' AND EXISTS (SELECT 1 FROM 未記入) THEN
    探す(親(解く((SELECT e2e FROM v))), (SELECT json_group_array(名 ORDER BY n) FROM 未記入),
      json_object('除くフォルダ', json_array('.git', 'node_modules', 'e2e', '.claude', '.tools', '.npm-cache'),
        -- パスワードのことを書いたファイルと、秘密を持つ名前のファイルは読まない
        '除くファイル', '^\.env|\.pgpass$', '中身で除く', 'パスワード|password', '上限', 10000000, '件数', 5))
    ELSE '{}' END AS j;
CREATE VIEW 当たり AS SELECT u.n, u.名, (SELECT x.value FROM 探した, json_each(探した.j) x WHERE x.key = u.名) AS 所 FROM 未記入 u;
CREATE VIEW 出力 AS SELECT x.key AS i, x.value AS t FROM 値, json_each(分ける(値.値, '\n')) x WHERE 値.名前 = '出力' AND x.value <> '';
CREATE VIEW 失敗 AS SELECT x.key AS i, x.value AS t FROM 値, json_each(分ける(値.値, '\n')) x WHERE 値.名前 = '失敗' AND x.value <> '';
CREATE VIEW 警告 AS SELECT 0 AS o, i AS p, t FROM 出力 WHERE substr(t, 1, 3) = '警告:'
  UNION ALL SELECT 1, n, '警告: 役割「' || 名 || '」の できる仕事が「リポジトリに書かれていない」だが、アプリのファイルに役割の名前がある(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(所)) || ')'
    FROM 当たり WHERE json_array_length(所) > 0;
CREATE VIEW 比べた AS SELECT i, json_object('state', substr(t, 1, 2), 'path', substr(t, 5)) AS j FROM 出力 WHERE substr(t, 1, 4) IN ('同じ: ', '違う: ') OR substr(t, 1, 4) = 'ない: ';
CREATE VIEW 前 AS SELECT x.value AS t FROM ファイル f, json_each(CASE WHEN json_type(f.中身) = 'array' THEN f.中身 ELSE '[]' END) x WHERE f.名前 = '控え';
CREATE VIEW 控えの状態 AS SELECT 在るか(控え) AS 在る,
  EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '控え') AND ifnull((SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '控えの外れ'), 1) = 0 AS ok FROM v;
CREATE VIEW 組立 AS SELECT 終了 AS s FROM v WHERE 段 = '2';

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '下書き', '準備情報の下書きの アカウント.roles に、secrets/users.env の役割の行がない(' || group_concat(名, '、' ORDER BY n) || ')。',
    '決まり/check-users-env.sql の出力の roles のすべてを、役割の名前、できる仕事、根拠を持つ 1 行ずつにして、下書きの アカウント.roles に追加してから、もう一度依頼する。', 1 FROM 足りない HAVING count(*) > 0
  UNION ALL SELECT '下書き', '準備情報の下書きが、形(references/準備情報.schema.json)に合わない(' || ifnull((SELECT group_concat(t, '、' ORDER BY i) FROM 失敗), '') || ')。',
    '出力の行が指す欄の値を決める材料(アプリの文書とコード)を確かめてから、もう一度依頼する。', 1 FROM 組立 WHERE s = '1'
  UNION ALL SELECT '下書き', 'build-preparation-info.mjs を実行できない(' || coalesce((SELECT t FROM 失敗 ORDER BY i LIMIT 1), nullif((SELECT 起動の失敗 FROM v), ''), '出力なし') || ')。',
    'スキルのフォルダに ../共通/scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。', 2 FROM 組立 WHERE s NOT IN ('0', '1')
  UNION ALL SELECT '控え', (SELECT 控え FROM v) || ' が、警告の行の配列の JSON でない。', (SELECT 控え FROM v) || ' を消してから、もう一度実行する。', 2
    FROM 組立, 控えの状態 WHERE s = '0' AND 在る AND NOT ok AND EXISTS (SELECT 1 FROM 警告)
  -- 控えを初めて書く先のフォルダがないときは、移す前と同じく書けないとして 1(書き出す はフォルダを作るので、先に止める)
  UNION ALL SELECT '控え', (SELECT 控え FROM v) || ' を書けない。', 'フォルダの権限を確かめてから、もう一度実行する。', 1
    FROM 組立, 控えの状態 WHERE s = '0' AND NOT 在る AND EXISTS (SELECT 1 FROM 警告) AND (SELECT 控え FROM v) LIKE '/%' AND NOT 在るか(rtrim((SELECT 控え FROM v), replace((SELECT 控え FROM v), '/', '')));

-- 5: 警告を初めて出した。6: 前の回の警告がすべて同じ字で残り、増えも減りもしない(直しても進まなかった)
CREATE VIEW 終わり AS SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM 警告) THEN 0
    WHEN NOT 在る THEN 5
    WHEN (SELECT count(*) FROM 前) = (SELECT count(*) FROM 警告) AND NOT EXISTS (SELECT 1 FROM 前 WHERE t NOT IN (SELECT t FROM 警告)) THEN 6
    ELSE 0 END AS x FROM 控えの状態;
CREATE VIEW 警告の配列 AS SELECT json_group_array(t ORDER BY o, p) AS j FROM 警告;
CREATE VIEW 出す物(名前, 中身) AS
  -- 下書きと控えを書けないときは、移す前と同じ終了コード 1
  SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書く', CASE
    WHEN EXISTS (SELECT 1 FROM 書き直す) THEN (SELECT json_array(json_object('先', (SELECT 下書き FROM v), 'json', json(j))) FROM 書き直す)
    WHEN (SELECT 段 FROM v) = '2' AND (SELECT x FROM 終わり) = 5 THEN json_array(json_object('先', (SELECT 控え FROM v), 'json', json((SELECT j FROM 警告の配列))))
    ELSE '[]' END
  UNION ALL SELECT '表示', CASE
    WHEN (SELECT 段 FROM v) = '1' THEN CASE WHEN EXISTS (SELECT 1 FROM 許さない) THEN (SELECT json_array(json_object('compared', json('[]'), 'warnings', json('[]'), 'shape', '許す文がない',
        'runningUrl', CASE WHEN ifnull(t, 'null') = 'null' THEN 'なし' ELSE json(url) END)) FROM 形の値) ELSE '[]' END
    ELSE json_array(json_object('compared', json((SELECT json_group_array(json(j) ORDER BY i) FROM 比べた)), 'warnings', json((SELECT j FROM 警告の配列)),
        'shape', json(ifnull((SELECT j2 FROM 形の値), 'null')))) END
  UNION ALL SELECT '終了', CASE WHEN (SELECT 段 FROM v) = '2' THEN (SELECT x FROM 終わり) WHEN EXISTS (SELECT 1 FROM 許さない) THEN 3 ELSE 0 END;
