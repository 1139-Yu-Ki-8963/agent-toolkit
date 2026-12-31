-- 目的: secrets/users.env と secrets/generated.env が、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行をそろえて持つかと、テストケースの JSON の呼び名ごとに利用者がいるかを確かめ、JSON 1 つで出す
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/check-users-env.sql [--事実 ../../共通/scripts/環境の応答.mjs] 見る:=すべて e2e:=<e2e のフォルダ> [元:=<テストケースの JSON>] [下書き=<準備情報の下書きの JSON>]。追加した利用者のファイルだけを確かめ直すときは 見る:=追加
-- 元: は、assets/共通のスクリプトの値.json が受け取るとしたスキルだけが渡す。下書き= を渡すと、テスト用の環境の形と、起動済みの環境の応答も出す({"users", "shape", "running"})
-- 出すのは、<名前>、役割、呼び名、ファイルの名前、数、除いた利用者の行だけ。ID とパスワードの値は、どこにも出さない
-- 利用者の読み取りと呼び名の引き方は 決まり/秘密.sql が持つ。下書き= を渡すときだけ、--事実 で、起動済みの環境の応答を聞く
-- 終了コード: 0 は確かめた(問題は欄 problems に出し、止めない)。5 は、下書きの環境の形が「起動済みのテスト専用の環境を使う」(応答がないときも 5 で running.exitCode が 1)。2 は呼び出しの誤りか確かめられない
-- 先に: 秘密.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT value, '呼び出しの誤り: 決まり/check-users-env.sql の引数が足りない。', '見る:=すべて(か 見る:=追加)と e2e:=<e2e のフォルダ> を渡して実行し直す。' FROM json_each('["見る","e2e"]');
CREATE VIEW 値の AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = '元') AS 元, (SELECT 値 FROM 値 WHERE 名前 = '見る') AS 見る, (SELECT 値 FROM 値 WHERE 名前 = '余り') AS 余り, (SELECT 値 FROM 値 WHERE 名前 = '下書きのパス') AS 下書き, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 置き場;
CREATE VIEW 環境(形, 応答) AS SELECT 中身 -> '$.categories."環境".shape', (SELECT 中身 ->> 'ok' FROM ファイル WHERE 名前 = '応答') FROM ファイル WHERE 名前 = '下書き';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 引数の形が違う(' || ifnull(余り, '見る:=' || 見る) || ')。', '見る:=すべて か 見る:=追加、e2e:=<e2e のフォルダ>、元:=<テストケースの JSON>、下書き=<準備情報の下書きの JSON> の形で実行し直す。', 2 FROM 値の WHERE 余り IS NOT NULL OR 見る NOT IN ('すべて', '追加')
  UNION ALL SELECT '引数', '呼び出しの誤り: このスキルの利用者の確かめは、テストケースの JSON を受け取らない。', '元:= を付けずに実行し直す。', 2 FROM 値の WHERE 元 IS NOT NULL AND 置き場 IS NOT NULL AND ifnull(読み解く(全文(道(置き場, 'assets/共通のスクリプトの値.json'))) ->> '工程と元のJSONを受け取る', 0) = 0
  UNION ALL SELECT 'e2e', '呼び出しの誤り: e2e のフォルダがない: ' || e2e || '。', 'アプリのリポジトリの e2e/ のパスを渡して実行し直す。', 2 FROM 値の WHERE NOT フォルダか(e2e)
  UNION ALL SELECT '元', '呼び出しの誤り: テストケースの JSON がない: ' || 元 || '。', 'テストケースの JSON のパスを直して実行し直す。JSON を渡さないときは、元:= を付けない。', 2 FROM 値の WHERE 元 IS NOT NULL AND NOT 在るか(元)
  UNION ALL SELECT 'secrets', '利用者の定義のファイルを確かめられない: ' || e2e || '/secrets/ のファイルか、テストケースの JSON を読めない(' || ifnull(nullif(符号, ''), 'ファイルの形が .env の形でない') || ')。', '使う人が secrets/users.env と secrets/generated.env の権限と形(E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行)を直してから実行し直す。', 2 FROM 値の, 秘_誤り WHERE 符号 IS NOT NULL
  UNION ALL SELECT '下書き', '準備情報の下書き ' || 下書き || ' の 環境.shape を読めない(' || ifnull((SELECT 値 FROM 値 WHERE 名前 = '下書きの誤り'), '欄がない') || ')。', 下書き || ' を書いた step から、もう一度実行する。', 2 FROM 値の WHERE 下書き IS NOT NULL AND ifnull((SELECT json_type(形, '$.shape') FROM 環境), 'null') = 'null';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '利用者の結果', j FROM 秘_結果
  UNION ALL SELECT '表示', json_array(CASE WHEN 見る = '追加' THEN json_object('generatedFile', j ->> 'generatedFile', 'generated', j -> 'generated', 'problems', json((SELECT json_group_array(value ORDER BY key) FROM json_each(j, '$.problems') WHERE instr(value, 'generated.env'))))
    WHEN 下書き IS NULL THEN json(j)
    ELSE json((SELECT json_object('users', json(j), 'shape', 形 ->> '$.shape.value', 'running', iif(応答 IS NULL, NULL, json_patch('{}', json_object('url', 形 ->> '$.runningUrl.value', 'exitCode', 1 - 応答)))) FROM 環境)) END) FROM 秘_結果, 値の
  UNION ALL SELECT '終了', iif((SELECT 応答 FROM 環境) IS NULL, 0, 5)
  UNION ALL SELECT '後で中止', json_object('理由', (SELECT group_concat(文, char(10) ORDER BY i) FROM 秘_除いたの表), '次', '除いた利用者を使うときは、使う人が secrets/users.env に足りない行を書いてから、もう一度依頼する。使わないときは、そのまま進める。', '終了', 0) FROM 値の WHERE 見る = 'すべて' AND 下書き IS NULL AND EXISTS (SELECT 1 FROM 秘_除いたの表);
