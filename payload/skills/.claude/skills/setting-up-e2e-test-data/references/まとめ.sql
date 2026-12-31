-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 上書きの確認.sql
-- 上書きの前にユーザーに聞くファイルを決める。test-data.mjs の finish-try と matching が judgeSync で読む
-- 入力: 比べ = {比べた: [{パス, 結果}], 聞かない: [--written のパス], 聞かず: 聞かずに進めるか}。パスは JSON の字(SQL で字が変わらないように)
-- 聞くのは、中身が違い、--written で渡されていないファイル。出す物「聞く」は、比べた の番号(0 始まり)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('比べ');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '聞く', (SELECT json_group_array(c.key ORDER BY c.key) FROM ファイル f, json_each(f.中身, '$."比べた"') c
  WHERE f.名前 = '比べ' AND NOT (f.中身 ->> '$."聞かず"') AND c.value ->> '$."結果"' = '違う'
    AND c.value ->> '$."パス"' NOT IN (SELECT value FROM json_each(f.中身, '$."聞かない"')));
-- ■ 仕組みがある.sql
-- setting-up-e2e-test-harness が作る仕組みのファイルが、アプリのリポジトリの e2e/ にあるかの合否。入力: リポジトリ:=<アプリのリポジトリのパス>
-- このスキルが読むか、なければ先へ進めないものだけを見る。準備情報は JSON として読めるかを見て、ほかはあるかだけを見る
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('リポジトリ', '引数の形が違う。', 'node ../共通/scripts/shared/確かめる.mjs references/まとめ.sql/仕組みがある.sql "リポジトリ:=<アプリのリポジトリのパス>" の形で実行する。');
CREATE VIEW 要る物(順, 名) AS VALUES (1, 'info/準備情報.json'), (2, 'e2e.config.ts'), (3, 'package.json'), (4, 'lib/users.mjs'), (5, 'lib/準備の確かめ.e2e.ts'), (6, 'node_modules');
CREATE VIEW 足りない AS
  SELECT 順, 'e2e/' || 名 AS 名 FROM 要る物, 値 WHERE 値.名前 = 'リポジトリ' AND NOT 在るか(つなぐ(値, 'e2e/' || 名))
  UNION ALL SELECT 0, 'e2e/info/準備情報.json(JSON として読めない)' FROM 値 WHERE 名前 = 'リポジトリ' AND 在るか(つなぐ(値, 'e2e/info/準備情報.json'))
    AND 読み解く(全文(つなぐ(値, 'e2e/info/準備情報.json'))) IS NULL;
-- 足りない物が node_modules だけのときは、仕組みはできているので、終了コード 127 で返し、step 2-8 が、入れてよいかを 1 回だけ聞く
CREATE VIEW 入れれば続く AS SELECT count(*) = 1 AND max(名) = 'e2e/node_modules' AS か FROM 足りない;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 名, 名 || ' がない', iif((SELECT か FROM 入れれば続く), 'step 2-8 で、入れてよいかを 1 回だけ聞く', 'setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する'), iif((SELECT か FROM 入れれば続く), 127, 1) FROM 足りない ORDER BY 順;
CREATE VIEW 知らせ(文) AS
  SELECT '理由: ' || group_concat(名, '、' ORDER BY 順) || ' がない。' FROM 足りない HAVING count(*) > 0
  UNION ALL SELECT 'ユーザーが次にすること: setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する。' WHERE EXISTS (SELECT 1 FROM 足りない) AND NOT (SELECT か FROM 入れれば続く);
-- ■ 元が読めない.sql
-- place の元のテストケースの JSON と、matching の前の写しと元の JSON を読めないときの、止まる理由と直し方と終了コードを決める。test-data.mjs の place と matching が judgeSync で読む
-- 入力: 誤り = 読み取りの文、突き合わせのe2e = matching のときだけ渡す e2e のフォルダのパス
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('誤り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', a.値,
    CASE WHEN e.値 IS NULL THEN 'テストケースの JSON のパスを直して実行し直す' ELSE e.値 || '/ の読み取りの権限と、ファイルの中身を確かめてから、もう一度依頼する' END,
    CASE WHEN e.値 IS NULL THEN 2 ELSE 1 END
  FROM 値 a LEFT JOIN 値 e ON e.名前 = '突き合わせのe2e' WHERE a.名前 = '誤り';
-- ■ 元を調べた後.sql
-- test-data.mjs の inspect の結果の欄と、中止の理由を決める。judgeSync で読む
-- 入力は 元(テストケースの JSON の値)、外れ(形とつながりの外れの字の配列)、道(テストケースの JSON のパス)
-- 字は NUL と片方だけのサロゲートを変えないように、JSON の書き方(-> で取った字)のままつなぐ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元'), ('外れ'), ('道');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '元';
CREATE TABLE ID AS SELECT c.key AS i, 元.j -> (c.fullkey || '.ID') AS t FROM 元, json_each(元.j, '$."テストケース"') c
  WHERE json_type(元.j, '$."テストケース"') = 'array' AND c.type = 'object' AND json_type(元.j, c.fullkey || '.ID') = 'text';
CREATE TABLE 根 AS SELECT b.key AS i, 元.j -> b.fullkey AS t FROM 元, json_each(元.j, '$."テストベース"') b
  WHERE json_type(元.j, '$."テストベース"') = 'array' AND b.type = 'text';
-- 中身は、引用符を除いた JSON の字
CREATE TABLE 外れ AS SELECT e.key AS i, substr(f.中身 -> e.fullkey, 2, length(f.中身 -> e.fullkey) - 2) AS 中身 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '外れ';
CREATE TABLE 道 AS SELECT substr(中身, 2, length(中身) - 2) AS 中身 FROM ファイル WHERE 名前 = '道';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '結果', json_object(
    '工程', json((SELECT CASE WHEN json_type(j, '$."工程"') = 'text' THEN j -> '$."工程"' ELSE '""' END FROM 元)),
    '形の問題', json(CASE WHEN EXISTS (SELECT 1 FROM 外れ)
      THEN '"' || (SELECT group_concat(中身, ' / ' ORDER BY i) FROM 外れ WHERE i < 5) || '"' ELSE '"なし"' END),
    'ID', json((SELECT json_group_array(json(t) ORDER BY i) FROM ID)),
    'テストベース', json((SELECT json_group_array(json(t) ORDER BY i) FROM 根)),
    '中止', json(CASE
      WHEN EXISTS (SELECT 1 FROM 外れ) THEN json_object(
        '理由', json('"テストケースの JSON ' || (SELECT 中身 FROM 道) || ' が、shared/まとめ.sql/テストケース.sql の決めた形と違う(' || (SELECT count(*) FROM 外れ) || ' 件。最初の外れ: ' || (SELECT 中身 FROM 外れ WHERE i = 0) || ')。"'),
        '次', 'designing-black-box-test-cases でテストケースの JSON を作り直し、ユーザーが承認してから、もう一度依頼する。')
      WHEN NOT EXISTS (SELECT 1 FROM ID) THEN json_object(
        '理由', json('"テストケースの JSON ' || (SELECT 中身 FROM 道) || ' のテストケースが 0 件である。"'),
        '次', 'designing-black-box-test-cases でテストケースの JSON を作ってから、もう一度依頼する。')
      ELSE 'null' END));
-- ■ 元を調べる前.sql
-- test-data.mjs の inspect が、テストケースの JSON を使えるかを judgeSync で決める
-- 入力は 道(テストケースの JSON のパス)、アプリ(アプリのリポジトリのパス)。読んだあとは、読めないとき 読めない(読み取りの文)、読めたとき git(git の終了コード)も渡す
-- 場所が「呼び出し」の行は呼び出しの誤り、ほかの行は「理由: 」と「ユーザーが次にすること: 」で出す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('道'), ('アプリ');
CREATE TABLE v AS SELECT max(値) FILTER (WHERE 名前 = '道') AS 道, max(値) FILTER (WHERE 名前 = 'アプリ') AS アプリ,
  max(値) FILTER (WHERE 名前 = '読めない') AS 読めない, max(値) FILTER (WHERE 名前 = 'git') AS git FROM 値;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', '引数が足りない', 'node test-data.mjs inspect "<テストケースの JSON のパス>" "<アプリのリポジトリのパス>" の形で実行し直す', 2
    FROM v WHERE 道 = '' OR アプリ = '' OR 道 = 'なし'
  UNION ALL SELECT '読めない', 'テストケースの JSON ' || 道 || ' を読めないか、' || アプリ || ' が git のリポジトリでない(' || ifnull(読めない, 'git のリポジトリでない: ' || アプリ) || ')。',
    'テストケースの JSON のパスとアプリのリポジトリのパスを確かめてから、もう一度依頼する。', 2
    FROM v WHERE 読めない IS NOT NULL OR git <> '0';
-- ■ 場所の止まる文.sql
-- place が中止するときの「理由」と「ユーザーが次にすること」の 2 行を選ぶ。test-data.mjs の place が judgeSync で読む
-- 入力: 事実 = {比べるだけ, 聞く, 終了}。{場所} {詳しい} {e2e} {元} は呼ぶ側が入れる。比べるだけのときは、ほかのスクリプトの部品として使うので出さない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 事 AS SELECT 中身 ->> '$."比べるだけ"' AS 比べるだけ, 中身 ->> '$."聞く"' AS 聞く, 中身 ->> '$."終了"' AS 終了 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS SELECT '文', CASE
  WHEN 比べるだけ THEN json_array()
  WHEN NOT 聞く THEN json_array('理由: 場所の JSON {場所} を書けない({詳しい})。', 'ユーザーが次にすること: {e2e} に書けるかを確かめてから、もう一度依頼する。')
  WHEN 終了 = 1 THEN json_array('理由: 元のテストケースの JSON {元} の形が違う({詳しい})。', 'ユーザーが次にすること: designing-black-box-test-cases で元のテストケースの JSON を作り直し、ユーザーが承認してから、もう一度依頼する。')
  ELSE json_array('理由: 元のテストケースの JSON {元} を読めないか、場所の JSON を今の中身と比べられない({詳しい})。', 'ユーザーが次にすること: 元のテストケースの JSON と、{e2e} を読めるかを確かめてから、もう一度依頼する。') END FROM 事;
-- ■ 場所の結果.sql
-- place の最後の行(問題あり、問題なし)と終了コードを決める。test-data.mjs の place が judgeSync で読む
-- 入力は 外れ(件数)、提案(件数)、比べ(--compare と --ask で比べた結果。ほかは空)、聞く(--ask のとき 1)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('外れ'), ('提案'), ('比べ'), ('聞く');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE v AS SELECT CAST(max(値) FILTER (WHERE 名前 = '外れ') AS INTEGER) AS 外れ, max(値) FILTER (WHERE 名前 = '提案') AS 提案,
  max(値) FILTER (WHERE 名前 = '比べ') AS 比べ, max(値) FILTER (WHERE 名前 = '聞く') AS 聞く FROM 値;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '結果', json_object(
    '誤り', CASE WHEN 外れ > 0 THEN '問題あり: ' || 外れ || ' 件(提案 ' || 提案 || ' 件)。直し方: 上の行が挙げた箇所を、designing-black-box-test-cases で元の JSON の側で直し、ユーザーが承認してから、もう一度依頼してもらう' END,
    '文', CASE WHEN 外れ = 0 THEN '問題なし(提案 ' || 提案 || ' 件)' END,
    '終了', CASE WHEN 外れ > 0 THEN 1 WHEN 比べ = '違う' AND 聞く = '1' THEN 4 ELSE 0 END) FROM v;
-- ■ 場所を書いた後.sql
-- 書いた場所の JSON を読み直した中身と、確かめの間に元の JSON が変わっていないかを決める。test-data.mjs の place が judgeSync で読む
-- 入力は 場所、書いた(読み直した中身)、期待、元、前(確かめの前の中身)、後。比べる中身の 4 つは JSON の字。外れがない欄は NULL
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('場所'), ('書いた'), ('期待'), ('元'), ('前'), ('後');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE v AS SELECT max(値) FILTER (WHERE 名前 = '場所') AS 場所, max(値) FILTER (WHERE 名前 = '書いた') AS 書いた,
  max(値) FILTER (WHERE 名前 = '期待') AS 期待, max(値) FILTER (WHERE 名前 = '元') AS 元,
  max(値) FILTER (WHERE 名前 = '前') AS 前, max(値) FILTER (WHERE 名前 = '後') AS 後 FROM 値;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '外れ', json_object(
    '中身', CASE WHEN 書いた IS NOT 期待 THEN 場所 || ': 中身が、元の JSON の絶対パスを持つ 1 欄の JSON でない' END,
    '元', CASE WHEN 前 IS NOT 後 THEN 元 || ': 確かめの間に、元の JSON が変わった' END) FROM v;
-- ■ 場所を書くか.sql
-- place が、今の場所の JSON と比べるかと、書くかを決める。test-data.mjs の place が judgeSync で読む
-- 入力: 事実 = {外れ: 元の JSON の外れの数, 比べるだけ: --compare か, 聞く: --ask か, 比べた結果: 「ない」「同じ」「違う」(比べる前と比べないときは null)}
-- 出す物「結果」: {比べる, 上書きを聞く, 書く}。外れがあるときは、比べも書きもしない。--ask は、ファイルがないときだけ書き、違うときは上書きするファイルを出す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE v AS SELECT 中身 ->> '$."外れ"' = 0 AS 無, 中身 ->> '$."比べるだけ"' AS 比べ, 中身 ->> '$."聞く"' AS 聞, 中身 ->> '$."比べた結果"' AS 結果 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_object(
    '比べる', json(iif(無 AND (比べ OR 聞), 'true', 'false')),
    '上書きを聞く', json(iif(聞 AND 結果 IS '違う', 'true', 'false')),
    '書く', json(iif(無 AND NOT 比べ AND NOT (聞 AND 結果 IS NOT 'ない'), 'true', 'false'))) FROM v);
-- ■ 場所を書く前.sql
-- test-data.mjs の place が judgeSync で読む。入力は 元(元のテストケースの JSON の値)
-- 欄「工程」は、場所の JSON のフォルダの名前になるので、空でなく、パスの区切りを持たない字だけを通す
-- 出す物「前の行」は、前提条件の字が、別の行の ID か「前の行」を書く行の番号(違反にせず、提案にする)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元');
CREATE TABLE 工程 AS SELECT json_type(中身, '$."工程"') AS 型, 表示(中身 -> '$."工程"') AS 字 FROM ファイル WHERE 名前 = '元';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '元の JSON の欄「工程」が、単体、結合、総合のどれでもない', 'designing-black-box-test-cases で作り直し、ユーザーが承認してから、もう一度依頼してもらう', 2
    FROM 工程 WHERE ifnull(型, '') <> 'text' OR 字 = '' OR 字 REGEXP '[/\\]';
CREATE TABLE 行 AS SELECT x.key AS i, x.value AS o FROM ファイル f,
  json_each(CASE WHEN json_type(f.中身, '$."テストケース"') = 'array' THEN f.中身 -> '$."テストケース"' ELSE '[]' END) x
  WHERE f.名前 = '元' AND x.type = 'object';
CREATE TABLE 前提の字 AS SELECT 行.i, 表示(行.o -> p.column1) AS 字 FROM 行,
  (VALUES ('$."前提条件"."実施する利用者"."役割"'), ('$."前提条件"."開始する画面"."名前"'), ('$."前提条件"."事前のデータ"."内容"')) p
  WHERE json_type(行.o, p.column1) = 'text';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '前の行', json_object('文', '前提条件が前の行を指している', '行',
    json((SELECT json_group_array(i) FROM (SELECT DISTINCT i FROM 前提の字 WHERE 字 REGEXP '([A-Za-z]+-[0-9]+|前の行)' ORDER BY i))));
-- ■ 承認を写す元.sql
-- 前の突き合わせの提案のうち、承認を写す元にする行の番号(0 始まり)を出す。test-data.mjs の matching が読む
-- 入力: 元(元のテストケースの JSON の中身)、前(前の突き合わせの写しの中身)
-- 写す元にする行: 元の文が、元の JSON の同じ ID の行にあり(<パスワードの字> は空でない字の並びに当たる)、画面の URL を決めていない提案は、元の JSON でまだ URL が決まっていない
-- 先に: ../../共通/scripts/準備の検査/まとめ.sql/表の形.sql
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('元'), ('前');
INSERT INTO 表の件 SELECT 'ケース', x.key, x.value, 'ケース' FROM ファイル f, json_each(iif(json_type(f.中身, '$."テストケース"') = 'array', f.中身 -> '$."テストケース"', '[]')) x WHERE f.名前 = '元' AND x.type = 'object';
INSERT INTO ファイル(名前, パス, 中身) SELECT 'ケース', '', json_object('行', json((SELECT ifnull(json_group_array(json(行) ORDER BY k), '[]') FROM 表の行 WHERE 名前 = 'ケース')));
-- 前の提案。ID と元の文は字にし、根拠は、ないときと null のときに空とする
CREATE TABLE 前の案 AS SELECT x.key AS i, 表示(x.value -> '$.ID') AS id, 表示(x.value -> '$."元の文"') AS 文, iif(ifnull(json_type(x.value, '$."根拠"'), 'null') = 'null', '', 表示(x.value -> '$."根拠"')) AS 根拠
  FROM ファイル f, json_each(iif(json_type(f.中身, '$."テストケースの修正の提案"') = 'array', f.中身 -> '$."テストケースの修正の提案"', '[]')) x WHERE f.名前 = '前' AND x.type IN ('object', 'array');
-- 同じ ID の最初の行と、その行の字
CREATE TABLE 当たる行 AS SELECT a.i, a.文, a.根拠, s.k, s.字 AS 全, b.前提, b.手順, b.準備, b.種 FROM 前の案 a JOIN 元の字 s ON s.名前 = 'ケース' AND s.k = (SELECT min(k) FROM 元の字 m WHERE m.名前 = 'ケース' AND m.id = a.id) JOIN 始まり b ON b.k = s.k;
-- 元の文の、正規表現の記号をただの字にし、<パスワードの字> を任意の字の並びにした形
CREATE VIEW 文の形 AS SELECT i, replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(文, char(92), char(92, 92)), '.', '\.'), '*', '\*'), '+', '\+'), '?', '\?'), '^', '\^'), '$', '\$'), '{', '\{'), '}', '\}'), '(', '\('), ')', '\)'), '|', '\|'), '[', '\['), ']', '\]'), '<パスワードの字>', '.+?') AS 形 FROM 当たる行;
-- 画面の括弧の中(元の文の名前の画面の「(」から最初の「)」の前まで)
CREATE VIEW 括弧の中 AS SELECT i, iif(at = 0, NULL, iif(instr(後, ')') > 0, substr(後, 1, instr(後, ')') - 1), 後)) AS 中 FROM (SELECT i, instr(全, '画面: ' || 文 || '(') AS at, substr(全, instr(全, '画面: ' || 文 || '(') + length('画面: ' || 文 || '(')) AS 後 FROM 当たる行);
-- URL が決まった提案(画面の URL を決めていない提案だけ)
CREATE VIEW 決まった AS SELECT r.i FROM 当たる行 r JOIN 括弧の中 p USING (i) WHERE r.文 <> '' AND instr(r.根拠, 'テストケースが画面の URL を決めていない') = 1 AND CASE
    WHEN r.種 = 'external' THEN NOT EXISTS (SELECT 1 FROM (SELECT value FROM json_each(全部の語('「([^」]*)」', r.手順)) UNION ALL SELECT value FROM json_each(全部の語('URL: ([^。]*)。', r.準備))) WHERE regexp('仮-\d+|<決める値', value))
    WHEN r.種 = 'url' AND regexp('^テストケースが画面の URL を決めていない[(（]外部[::]', r.根拠) THEN NOT regexp('仮-\d+|<決める値', ifnull(全部の語('画面: ([^。]+)。', r.前提) ->> 0, ''))
    ELSE p.中 IS NOT NULL AND regexp('^(https?://|/)', 刈る(p.中)) AND NOT regexp('仮-\d+|<決める値', p.中) END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '写す元', ifnull((SELECT json_group_array(r.i ORDER BY r.i) FROM 当たる行 r JOIN 文の形 f USING (i) WHERE regexp(f.形, r.全) AND r.i NOT IN (SELECT i FROM 決まった)), '[]');
-- ■ 承認を引き継ぐ行.sql
-- 突き合わせの提案ごとに、承認を引き継ぐ前の行を決める。test-data.mjs の matching が judgeSync で読む
-- 入力: 事実 = {提案: [[ID, 元の文, 直す案]], 前: [[ID, 元の文, 直す案]](承認を写す元の行)}。3 つはどれも JSON の字(型と字を、SQL で変えないため。欄がないときは null)
-- 出す物「同じ行」: 提案の順の、3 つが同じ最初の前の行の番号(0 始まり)。ないときは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 前の行 AS SELECT p.key AS i, p.value ->> 0 AS id, p.value ->> 1 AS 文, p.value ->> 2 AS 案 FROM ファイル f, json_each(f.中身, '$."前"') p WHERE f.名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS SELECT '同じ行', (SELECT json_group_array((SELECT min(i) FROM 前の行 y WHERE y.id = x.value ->> 0 AND y.文 = x.value ->> 1 AND y.案 = x.value ->> 2) ORDER BY x.key)
  FROM ファイル f, json_each(f.中身, '$."提案"') x WHERE f.名前 = '事実');
-- ■ 準備の外れ.sql
-- 準備の JSON の、形の外れと行をまたぐ外れを、この順に「問題」に並べる。test-data.mjs が judgeSync で読む。入力は 中身(確かめる値)と 形(形のファイルの絶対の道)
-- 場所が NULL の行は形の外れで、理由が外れの文の全体。終了 2 は、形のファイルを読めないとき
-- 先に: まとめ.sql/準備の3つのJSON.sql
INSERT INTO 要る入力 VALUES ('形');
CREATE TABLE 形の結果 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), NULL, 中身) AS j FROM ファイル WHERE 名前 = '中身';
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT NULL, e.value, '値を直す', CASE WHEN r.j ->> '$.code' = 2 THEN 2 ELSE 1 END FROM 形の結果 r, json_each(r.j, '$.lines') e
  UNION ALL SELECT 場所, 理由, '値を直す', 1 FROM 外れ;
-- ■ 確かめるだけ.sql
-- 書き出す.mjs の --確かめ で、形の外れだけを調べる(問題は出さない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
-- ■ 突き合わせの決定.sql
-- 突き合わせの決定の JSON を使えるかを決める。test-data.mjs の matching が judgeSync で読む
-- 入力は 道(決定の JSON のパス)と、読めないときは 誤り(読み取りの文)、読めたときは 決定(最上位の欄だけを持ち、配列とオブジェクトは空にした値)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('道');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', p.値 || ' を JSON として読めない(' || e.値 || ')', '決める step で書いた JSON があるかを確かめてから、もう一度実行する', 2
    FROM 値 p, 値 e WHERE p.名前 = '道' AND e.名前 = '誤り'
  UNION ALL SELECT '', p.値 || ' が欄「行」と欄「提案」の配列を持たない', '決める step で、リファレンスの「突き合わせの決定の JSON の形」の章の形で書き直す', 2
    FROM 値 p, ファイル f WHERE p.名前 = '道' AND f.名前 = '決定'
    AND (ifnull(json_type(f.中身, '$."行"'), '') <> 'array' OR ifnull(json_type(f.中身, '$."提案"'), '') <> 'array');
-- ■ 追加する利用者の引数.sql
-- test-data.mjs の generated-env の引数を使えるかを judgeSync で決める。問題の 1 行目で止める
-- 入力は フォルダ(e2e のフォルダ)、引数(<名前> と呼び名を並べた配列)。users.env を読んだあとは、そこにある <名前> の配列「使用中」も渡す(値は渡さない)
-- 「=」を含む引数はパスワードの字なので、理由にも直し方にも入れない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('フォルダ'), ('引数');
CREATE TABLE 引数 AS SELECT e.key AS k, e.value AS a FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '引数';
CREATE TABLE 組 AS SELECT a.k AS i, a.a AS 名前, 刈る(b.a) AS 呼び名 FROM 引数 a JOIN 引数 b ON b.k = a.k + 1 WHERE a.k % 2 = 0;
CREATE TABLE 使用中 AS SELECT e.value AS 名前 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '使用中';
CREATE TABLE 外れ(順 INTEGER, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT -3, '引数が足りないか、<名前> と呼び名の組になっていない', 'node test-data.mjs generated-env "<e2e のフォルダ>" <名前> <呼び名> [<名前> <呼び名> ...] の形で実行し直す'
  FROM 値 WHERE 名前 = 'フォルダ' AND (値 = '' OR (SELECT count(*) FROM 引数) = 0 OR (SELECT count(*) FROM 引数) % 2 <> 0);
INSERT INTO 外れ SELECT -2, '「=」を含む引数(パスワードの字)を受け取った', '引数を <名前> と呼び名だけにして実行し直す。パスワードの字は渡さない'
  WHERE EXISTS (SELECT 1 FROM 引数 WHERE instr(a, '=') > 0);
INSERT INTO 外れ SELECT i, (i + 2) || ' 番目の引数: <名前> が E2E_ で始まる英大文字と数字と _ だけの字でない', '<名前> を E2E_ で始まる英大文字と数字と _ だけの字に直して実行し直す'
  FROM 組 WHERE NOT 名前 REGEXP '^E2E_[A-Z0-9_]+$';
INSERT INTO 外れ SELECT i + 1, (i + 3) || ' 番目の引数: 呼び名が空か、" か \ か改行を持つ', '呼び名を、テストケースの前提条件の「だれ:」の語のまま、これらの字を除いて渡し直す'
  FROM 組 WHERE 呼び名 = '' OR 呼び名 REGEXP '["\n\r\\]';
INSERT INTO 外れ SELECT 2147483647, 'users.env にある <名前> は追加しない: ' || group_concat(名前, '、' ORDER BY i), '引数から、その <名前> を除いて実行し直す'
  FROM (SELECT 名前, min(i) AS i FROM 組 WHERE 名前 IN (SELECT 名前 FROM 使用中) GROUP BY 名前) HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 理由, 直し方, 2 FROM 外れ ORDER BY 順;
