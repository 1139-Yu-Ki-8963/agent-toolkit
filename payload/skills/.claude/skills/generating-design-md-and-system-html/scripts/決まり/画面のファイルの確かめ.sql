-- 画面の見た目の現状調査結果の調べた範囲と今の画面のファイルが合うか、決定の記録の食い違いがないか、css の読み込みの先がプロジェクトの中にあるかを確かめ、画面のファイルを選ぶ。find-inputs.mjs の findInputs が、値「決め直す」「調べ直す」と、ファイル「事実」を渡して動かす。事実の欄は、呼ぶたびに要るものだけを渡す
--   記録の道、記録の外れ(決定の記録の食い違いの文の配列)
--   書き方(../共通/assets/画面のファイルの書き方.json の中身)。出す物「外すフォルダ」は、これから決める
--   記録([パス, 今の sha256(ファイルがないときは null), 記録した sha256] の配列)、調べた候補 と 今の候補([パス, 判定に使う拡張子] の、パスの字の順の配列)
--   css(種類が stylesheet でリポジトリの中の読み込みの {ファイル, 行, 先, 見つけた先} の配列)
CREATE TABLE 要る入力 AS SELECT value 名前 FROM json_each('["決め直す","調べ直す","事実"]');
CREATE VIEW 事(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '事実';
-- 外すフォルダ: 依存と作った物のフォルダ、結果のフォルダ、見本とテストのフォルダ
CREATE TABLE 外すフォルダ AS SELECT e.value 名 FROM 事, json_each(j, '$.書き方.依存と作った物のフォルダ') e
  UNION SELECT e.value FROM 事, json_each(j, '$.書き方.見本とテストのフォルダ') e
  UNION SELECT value FROM 事, json_each('["design-inventory-results","design-system-results","design-md-results","design-decision-results","ui-check-results"]') WHERE json_type(j, '$.書き方') IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外すフォルダ', json_group_array(名) FROM 外すフォルダ;
CREATE TABLE 拡張子 AS SELECT lower(e.value) 拡 FROM 事, json_each(j, '$.書き方.画面のファイルの拡張子') k, json_each(k.value) e;
-- 名前の形は、大文字と小文字を分けないものは、名前を英字だけ小文字にして当てる(形は小文字で書く)
CREATE TABLE 形 AS SELECT '設定' 種, e.value 形 FROM 事, json_each(j, '$.書き方.値を決める設定のファイルの名前の形') e
  UNION ALL SELECT '見本', e.value FROM 事, json_each(j, '$.書き方.見本とテストのファイルの名前の形') e;
CREATE TABLE 候補 AS SELECT n.value 名, e.key i, e.value ->> 0 v, 分ける(e.value ->> 0, '/') 段, e.value ->> 1 拡 FROM 事, json_each('["調べた候補","今の候補"]') n, json_each(j, '$.' || n.value) e;
-- 画面のファイル: 外すフォルダの下でなく、秘密の情報のファイルの名前(開かないように、名前だけで見分ける)でなく、値を決める設定のファイル(名前の形に合うものと、名前に token か theme を持つ JSON)でなく、拡張子が画面のファイルのもので、見本とテストの名前の形でない
CREATE TABLE 画面 AS SELECT c.名, c.i, c.v FROM (SELECT *, 段 ->> '$[#-1]' f FROM 候補) c
  WHERE NOT EXISTS (SELECT 1 FROM json_each(c.段) d WHERE d.key < json_array_length(c.段) - 1 AND d.value IN (SELECT 名 FROM 外すフォルダ))
    AND NOT regexp('^\.env|\.([pP][eE][mM]|[kK][eE][yY]|[pP]12|[pP][fF][xX])$|^id_(rsa|ed25519|ecdsa|dsa)|^[cC][rR][eE][dD][eE][nN][tT][iI][aA][lL][sS]', f)
    AND NOT EXISTS (SELECT 1 FROM 形 WHERE 種 = '設定' AND regexp(形, f))
    AND NOT (拡 = '.json' AND regexp('token|theme', lower(f)))
    AND 拡 IN (SELECT 拡 FROM 拡張子)
    AND NOT EXISTS (SELECT 1 FROM 形 WHERE 種 = '見本' AND regexp(形, lower(f)));
CREATE VIEW 列(名, i, v) AS SELECT iif(名 = '今の候補', '今', '調べた'), i, v FROM 画面;
CREATE TABLE 記録 AS SELECT e.key i, e.value v FROM 事, json_each(j, '$.記録') e;
CREATE TABLE 読み込み AS SELECT e.key i, e.value v FROM 事, json_each(j, '$.css') e;
CREATE TABLE 追加 AS SELECT i, v FROM 列 WHERE 名 = '今' AND v NOT IN (SELECT v FROM 列 WHERE 名 = '調べた');
CREATE TABLE 消えた AS SELECT i, v FROM 列 WHERE 名 = '調べた' AND v NOT IN (SELECT v FROM 列 WHERE 名 = '今');
CREATE TABLE 変わった AS SELECT i, v ->> '$[0]' AS f FROM 記録 WHERE v ->> '$[1]' IS NULL OR v ->> '$[1]' IS NOT (v ->> '$[2]');
CREATE VIEW 次(n) AS SELECT 値 FROM 値 WHERE 名前 = '調べ直す';
CREATE TABLE 外れ(o INTEGER, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 0, '決定の記録 ' || (j ->> '記録の道') || ' が、決めた形と合わない(' || (SELECT group_concat(value, '。' ORDER BY key) FROM json_each(j, '$.記録の外れ') WHERE key < 3) || ')。', (SELECT 値 FROM 値 WHERE 名前 = '決め直す')
  FROM 事 WHERE json_array_length(j, '$.記録の外れ') > 0;
INSERT INTO 外れ SELECT 1, '画面のファイルが、画面の見た目の現状調査結果の調べた範囲と違う(追加されたファイル: ' || coalesce((SELECT group_concat(v, '、' ORDER BY i) FROM 追加), 'なし') || '。消えたファイル: ' || coalesce((SELECT group_concat(v, '、' ORDER BY i) FROM 消えた), 'なし') || ')。', n
  FROM 次 WHERE EXISTS (SELECT 1 FROM 追加) OR EXISTS (SELECT 1 FROM 消えた);
INSERT INTO 外れ SELECT 2, '画面の見た目の現状調査結果.json の sha256 が今の画面のファイルと違う(' || (SELECT group_concat(f, '、' ORDER BY i) FROM (SELECT * FROM 変わった ORDER BY i LIMIT 5)) || CASE WHEN count(*) > 5 THEN 'ほか ' || (count(*) - 5) || ' 件' ELSE '' END || ')。', (SELECT n FROM 次)
  FROM 変わった HAVING count(*) > 0;
INSERT INTO 外れ SELECT 3, 'css ' || (v ->> '先') || '(' || (v ->> 'ファイル') || ':' || (v ->> '行') || ')がプロジェクトの中に見つからない。', '画面の見た目の現状調査結果.json の外部の読み込みの ' || (v ->> '先') || ' と、そのファイルがプロジェクトの中にあるかを確かめる。'
  FROM 読み込み WHERE coalesce(v ->> '見つけた先', '') = '' ORDER BY i LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '入力', 理由, 直し方, 1 FROM 外れ ORDER BY o;
