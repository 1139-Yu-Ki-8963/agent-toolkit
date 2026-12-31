-- 書く先のパスを聞くかを決め、聞かないときと、答えを受けたときは、確定した入力 confirmed-input.json を書いて中身を出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/confirm-write-to.sql tmp:=<一時フォルダ> [answer:=<「候補 <番号>」か、ユーザーが入れたパス>]
-- 読む: <一時フォルダ> の confirmed-request.json と target.json。書く: confirmed-input.json と、聞くかを決めたときの place-question.json({ needed, items: [{ key, words }], text })
-- 終了: 0 は確定した入力を書いた。5 は書く先のパスを聞く(標準出力に質問の文)。2 は中止(書く先が、画面を配るフォルダの外のときを含む)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 答え(a) AS SELECT 刈る(値) FROM 値 WHERE 名前 = 'answer';
CREATE TABLE 元 AS SELECT 読み解く(全文(d || '/confirmed-request.json')) AS r, 読み解く(全文(d || '/target.json')) AS g FROM 一時;
CREATE VIEW 欄(k, v) AS SELECT 'req.' || j.key, iif(j.value IN ('', 'ない', 'なし'), NULL, j.value) FROM 元, json_each(r) j UNION ALL SELECT j.key, iif(j.value IN ('', 'ない', 'なし'), NULL, j.value) FROM 元, json_each(g) j;
-- 候補の語の指すフォルダ。まだない対象のパスは、拡張子がなければフォルダとして扱う
CREATE VIEW 対象(p) AS SELECT 道(iif(iif(在るか(t), フォルダか(t), NOT regexp('\.[A-Za-z0-9]+$', t)), t, 親(t)), '') FROM (SELECT r ->> '$.target' AS t FROM 元);
CREATE VIEW 候補(n, 語, p) AS SELECT 1, 'ふだんのデータのファイルと同じフォルダ', COALESCE((SELECT 道(親(v), '') FROM 欄 WHERE k = 'dataFile' AND v IS NOT NULL), p) FROM 対象
  UNION ALL SELECT 2, '確かめる部品のファイルと同じフォルダ', p FROM 対象;
-- 書く先。DB の道は、点検のテストの置き場(work/worst-case/)。.json のデータは、並べて置く。NULL は、聞く
CREATE VIEW 決めた(p) AS SELECT CASE WHEN g ->> '$.route' = 'API' THEN 'なし'
  WHEN g ->> '$.route' = 'DB' THEN ltrim(replace('|' || rtrim(道((SELECT v FROM 欄 WHERE k = 'kitDir'), ''), '/') || '/work/worst-case', '|./', ''), '|')
  WHEN regexp('\.[jJ][sS][oO][nN]$', (SELECT v FROM 欄 WHERE k = 'dataFile')) THEN 道(親((SELECT v FROM 欄 WHERE k = 'dataFile')), '')
  ELSE (SELECT v FROM 欄 WHERE k = 'req.writeTo') END FROM 元;
-- 聞く候補。2 つが同じフォルダになるときは、1 つだけにする
CREATE VIEW 聞く(n, 語) AS SELECT n, 語 FROM 候補 WHERE (SELECT p FROM 決めた) IS NULL AND (n = 1 OR (SELECT COUNT(DISTINCT p) FROM 候補) = 2);
CREATE VIEW 番号(n) AS SELECT CAST(NFKC(全部の語('^候補\s*([0-9０-９]+)', a) ->> '$[0]') AS INTEGER) FROM 答え WHERE regexp('^候補\s*[0-9０-９]', a);
-- 前の形の「項目の名前=答え」の答えも受ける
CREATE VIEW 選んだ(語) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 番号) THEN (SELECT 語 FROM 聞く JOIN 番号 USING (n)) ELSE 刈る(iif(substr(a, 1, 7) = '書く先のパス=', substr(a, 8), a)) END FROM 答え;
CREATE VIEW 書く先(p) AS SELECT COALESCE((SELECT p FROM 決めた), (SELECT COALESCE((SELECT p FROM 候補 WHERE 候補.語 = 選んだ.語), 語) FROM 選んだ));
-- 配るフォルダ。点検の道が「ブラウザ側」で、測るページ measure.page と配るフォルダ measure.root があり、書く先を依頼か回答で決めるときだけ、書く先がこの中にあるかを確かめる
CREATE VIEW 配る(根) AS SELECT rtrim(replace(g ->> '$.measure.root', char(92), '/'), '/') FROM 元 WHERE g ->> '$.route' = 'ブラウザ側' AND json_type(g, '$.measure.page') = 'text' AND json_type(g, '$.measure.root') = 'text'
  AND r ->> '$.range' IS NOT '点検用のデータと切り替えだけ' AND NOT ifnull(regexp('\.[jJ][sS][oO][nN]$', g ->> '$.dataFile'), 0);
CREATE VIEW 先の絶対(p) AS SELECT rtrim(replace(道(iif(p GLOB '/*' OR p GLOB '?:*', p, 実体('.') || '/' || p), ''), char(92), '/'), '/') FROM 書く先 WHERE p <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書く先のパスを決められない(引数の形が違う)', 'step の引数の形を確かめてから、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 一時)
  UNION ALL SELECT '入力', iif(EXISTS (SELECT 1 FROM 答え), '確定した入力を作れない(', '書く先のパスを聞く質問の文を作れない(') || x || ')', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (
    SELECT 'confirmed-request.json を読めない' AS x FROM 元 WHERE r IS NULL UNION ALL SELECT 'target.json を読めない' FROM 元 WHERE g IS NULL
    UNION ALL SELECT 'confirmed-request.json に対象のパス target がない' FROM 元 WHERE json_type(r, '$.target') IS NOT 'text'
    UNION ALL SELECT 'target.json に、崩れのレポートを書くフォルダ reportsDir がない' FROM 元 WHERE r ->> '$.range' IS NOT '点検用のデータと切り替えだけ' AND json_type(g, '$.reportsDir') IS NOT 'text')
  UNION ALL SELECT '答え', '書く先のパスの答えを読めない(回答の候補 ' || n || ' が、質問の候補にない)', '書く先のパスの質問に、候補の番号か、フォルダのパスで答え直して、もう一度実行する。', 2 FROM 番号 WHERE n NOT IN (SELECT n FROM 聞く)
  UNION ALL SELECT '答え', '確定した入力を作れない(答えが空: 書く先のパス)', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 選んだ WHERE 語 = '' AND (SELECT p FROM 決めた) IS NULL
  UNION ALL SELECT '書く先', '確定した入力を作れない(書く先が、画面を配るフォルダ ' || 根 || ' の外: ' || p || ')', '書く先のパスを、' || 根 || ' の中のフォルダにして、もう一度実行する。', 2 FROM 配る, 先の絶対 WHERE substr(p || '/', 1, length(根) + 1) <> 根 || '/';
CREATE VIEW 整えた(k, v) AS SELECT k, 道(v, '') FROM 欄 WHERE k IN ('reportsDir', 'kitDir', 'screensDir') AND v IS NOT NULL;
CREATE VIEW 入力(j) AS SELECT json_object('対象のパス', r ->> '$.target', '書く先のパス', (SELECT p FROM 書く先), 'レポートの置き場', iif(短い, 'なし', (SELECT v FROM 整えた WHERE k = 'reportsDir')), '作る範囲', iif(短い, '点検用のデータと切り替えだけ', 'すべての流れ'),
  '開発サーバーの URL', COALESCE((SELECT v FROM 欄 WHERE k = 'req.devUrl'), 'なし'), '点検する範囲', (SELECT v FROM 欄 WHERE k = 'req.scope'), '点検の道', g ->> '$.route', 'ふだんのデータのファイルのパス', COALESCE((SELECT v FROM 欄 WHERE k = 'dataFile'), 'なし'),
  'プロジェクトの有無', NULLIF(g ->> '$.project', ''), 'プロジェクトのフォルダ', NULLIF(g ->> '$.projectDir', ''), '部品の名前', g ->> '$.componentName', '対象のファイル', json(iif(json_type(g, '$.readFiles') = 'array', g -> '$.readFiles', '[]')),
  '準備の一式のフォルダ', COALESCE((SELECT v FROM 整えた WHERE k = 'kitDir'), 'なし'), '準備の一式の形', COALESCE(NULLIF(g ->> '$.kitLayout', ''), 'なし'), '移す手順', json(iif(json_type(g, '$.kitMigrate') = 'array', g -> '$.kitMigrate', '[]')), 'アダプタの置き場', COALESCE((SELECT v FROM 整えた WHERE k = 'screensDir'), 'なし'))
  FROM (SELECT *, r ->> '$.range' IS '点検用のデータと切り替えだけ' AS 短い FROM 元);
CREATE VIEW 文(n, t) AS SELECT 0, '点検用のデータを書くフォルダを教えてください。' WHERE EXISTS (SELECT 1 FROM 聞く)
  UNION ALL SELECT n, iif(n = 1, '候補 1(推奨): ' || 語 || '。理由: ふだんのデータと並べて置くと、切り替えからふだんのデータと同じ形で読み込めるため。', '候補 2: ' || 語 || '。') FROM 聞く;
CREATE VIEW 止まる(x) AS SELECT 1 WHERE EXISTS (SELECT 1 FROM 聞く) AND NOT EXISTS (SELECT 1 FROM 答え);
CREATE VIEW 書き(n, o) AS
  SELECT 1, json_object('先', d || '/place-question.json', 'json', json_object('needed', json(iif(EXISTS (SELECT 1 FROM 聞く), 'true', 'false')),
    'items', json(iif(EXISTS (SELECT 1 FROM 聞く), json_array(json_object('key', '書く先のパス', 'words', json((SELECT json_group_array(語 ORDER BY n) FROM 聞く)))), '[]')), 'text', COALESCE((SELECT group_concat(t, char(10) ORDER BY n) FROM 文), ''))) FROM 一時 WHERE NOT EXISTS (SELECT 1 FROM 答え)
  UNION ALL SELECT 2, json_object('先', d || '/confirmed-input.json', 'json', json(j)) FROM 一時, 入力 WHERE NOT EXISTS (SELECT 1 FROM 止まる);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(o) ORDER BY n) FROM 書き
  UNION ALL SELECT '書けない', json_object('理由', '確定した入力を作れない({先} を書けない)', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', iif(EXISTS (SELECT 1 FROM 止まる), (SELECT json_group_array(t ORDER BY n) FROM 文), (SELECT json_array(json(j)) FROM 入力))
  UNION ALL SELECT '終了', 5 FROM 止まる;
