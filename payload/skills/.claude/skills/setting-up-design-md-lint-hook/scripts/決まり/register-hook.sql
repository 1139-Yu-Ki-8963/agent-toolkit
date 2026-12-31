-- プロジェクトの .claude/settings.json の hooks.PostToolUse に、.design-md-lint/check-file.mjs を呼ぶ登録を追加した下書きを作る。同じ登録が既にあるときは、今の中身のままの下書きを作る。ほかの設定と、ほかの hook は、そのまま残す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/register-hook.sql current=<settings.json(なくてもよい)> out:=<書く中身のフォルダ> result:=<登録結果の JSON を書くパス>
-- 終了コード: 0 は書いた。1 は settings.json が読めないか、hooks の形が想定と違うか、書けない。2 は引数の誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'currentのパス') AS file, (SELECT 値 FROM 値 WHERE 名前 = 'out') AS out,
  (SELECT 値 FROM 値 WHERE 名前 = 'result') AS result, (SELECT 値 FROM 値 WHERE 名前 = 'currentの誤り') AS none;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE file IS NULL OR out IS NULL OR ifnull(result, '') = '';
CREATE VIEW 今(j) AS SELECT CASE WHEN 在るか(file) THEN (SELECT 中身 FROM ファイル WHERE 名前 = 'current') ELSE '{}' END FROM a;
-- hooks と PostToolUse は、ないか偽の値(null、false、0、空の字)のときに作る
CREATE VIEW h(t, v) AS SELECT json_type(j, '$.hooks'), json_extract(j, '$.hooks') FROM 今;
CREATE VIEW p(t) AS SELECT json_type(j, '$.hooks.PostToolUse') FROM 今;
CREATE VIEW 群(i, v, t) AS SELECT g.key, g.value, g.type FROM 今, json_each(今.j, '$.hooks.PostToolUse') g WHERE (SELECT t FROM p) = 'array';
CREATE VIEW 中の群(i, k, t, type, command) AS SELECT 群.i, k.key, k.type, CASE WHEN k.type = 'object' THEN json_extract(k.value, '$.type') END, CASE WHEN k.type = 'object' THEN json_extract(k.value, '$.command') END
  FROM 群, json_each(群.v, '$.hooks') k WHERE 群.t = 'object' AND json_type(群.v, '$.hooks') = 'array' AND json_extract(群.v, '$.matcher') = 'Write|Edit';
CREATE VIEW 同じ(i, k) AS SELECT i, k FROM 中の群 WHERE type = 'command' AND command = 'node "$CLAUDE_PROJECT_DIR/.design-md-lint/check-file.mjs"';
CREATE VIEW 形の違い(why) AS
  SELECT '最上位がオブジェクトでない' FROM 今 WHERE j IS NOT NULL AND json_type(j) NOT IN ('object', 'array')
  UNION ALL SELECT 'hooks がオブジェクトでない' FROM h WHERE (t = 'text' AND v <> '') OR t = 'true' OR (t IN ('integer', 'real') AND v <> 0)
  UNION ALL SELECT 'hooks.PostToolUse が配列でない' FROM p WHERE t NOT IN ('array', 'null')
  UNION ALL SELECT 'hooks.PostToolUse に null がある' FROM 群 WHERE t = 'null' AND i < ifnull((SELECT min(i) FROM 同じ), i + 1)
  UNION ALL SELECT 'hooks に null がある' FROM 中の群 WHERE t = 'null' AND i * 100000 + k < ifnull((SELECT min(i * 100000 + k) FROM 同じ), i * 100000 + k + 1);
CREATE VIEW 足した(j) AS SELECT json_set(j1, '$.hooks.PostToolUse', json_insert(CASE WHEN json_type(j1, '$.hooks.PostToolUse') = 'array' THEN j1 -> '$.hooks.PostToolUse' ELSE json('[]') END, '$[#]',
    json_object('matcher', 'Write|Edit', 'hooks', json_array(json_object('type', 'command', 'command', 'node "$CLAUDE_PROJECT_DIR/.design-md-lint/check-file.mjs"')))))
  FROM (SELECT CASE WHEN json_type(j) = 'object' AND ifnull((SELECT t FROM h), 'null') IN ('null', 'false', 'integer', 'real', 'text') THEN json_set(j, '$.hooks', json('{}')) ELSE j END AS j1 FROM 今);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 3 つない。', 'settings.json のパス、書く中身のフォルダ、登録結果の JSON を書くパスを渡す。', 2 FROM 呼び誤り
  UNION ALL SELECT file, file || ' を JSON として読めない(' || none || ')。', 'settings.json を JSON の形に直してから、もう一度実行する。', 1 FROM a WHERE ファイルか(file) AND none IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 呼び誤り)
  UNION ALL SELECT file, '処理の途中で止まった(' || file || ' がファイルでない)。', 'settings.json を読めるかと、一時フォルダに書けるかを確かめてから、もう一度実行する。', 1 FROM a WHERE 在るか(file) AND NOT ファイルか(file) AND NOT EXISTS(SELECT 1 FROM 呼び誤り)
  UNION ALL SELECT file, file || ' の形が想定と違う(' || why || ')。', 'settings.json の hooks.PostToolUse を配列に直してから、もう一度実行する。', 1 FROM a, (SELECT why FROM 形の違い LIMIT 1) WHERE none IS NULL OR NOT 在るか(file);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(
      CASE WHEN EXISTS(SELECT 1 FROM 同じ) THEN json_object('先', 下書き, '元', file) ELSE json_object('先', 下書き, 'json', json((SELECT j FROM 足した))) END,
      json_object('先', result, 'json', json_object('変更', json(CASE WHEN EXISTS(SELECT 1 FROM 同じ) THEN 'false' ELSE 'true' END), 'パス', file), '形', '../references/登録結果.schema.json'))
    FROM (SELECT file, result, rtrim(out, '/') || '/.claude/settings.json' AS 下書き FROM a)
  UNION ALL SELECT '書けない', json_object('理由', '処理の途中で止まった({先} を書けない)。', '次', 'settings.json を読めるかと、一時フォルダに書けるかを確かめてから、もう一度実行する。', '終了', 1);
