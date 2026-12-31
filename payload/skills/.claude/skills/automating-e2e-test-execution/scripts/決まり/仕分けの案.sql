-- 分類の案(step 5-2)と直し方の案(step 5-8)の合否。テストケースの ID と置き場に当たるかは 決まり/案の事実.sql が出す
-- 入力は 案(結果の JSON)、種類:=(classify か fix)、e2e:=(e2e のフォルダ)
-- 先に: テストケースを読む.sql
-- 先に: ../../../共通/scripts/準備の検査/表の形.sql
-- 先に: 案の事実.sql
-- 2 つ以上の step が使う理由: AI の結果の確かめ
-- 案内: {"名": ["案"], "読めない": "結果の JSON を書く step で、リファレンス references/仕分けの JSON の形.md の形の JSON を書き直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
-- 先頭に BOM を持つ案は、決まりが ID を 0 件と読み違えないように、渡っていない入力として中止にする
INSERT INTO 要る入力 SELECT '案(BOM なし)', CASE WHEN (SELECT 値 FROM 値 WHERE 名前 = '種類') = 'fix' THEN '直し方の案' ELSE '分類の案' END || 'が確かめに合わない(呼び出しの誤り: ' || パス || ' を JSON として読めない(' || replace(JSONの誤り(パス), char(10), ' ') || ')' || ')。', '標準エラーの行が指す根拠のファイルか、場所のファイル `cases/<工程>/テストケースの場所.json` が指す元のテストケースの JSON を直してから、もう一度実行する。' FROM ファイル WHERE 名前 = '案' AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '案' AND substr(全文(パス), 1, 1) = char(65279));
INSERT INTO 要る入力 SELECT column1, '呼び出しの誤り: 引数が足りない(案= と 種類:= と e2e:= の 3 つがそろっていない)', '案="<案の JSON>" 種類:=<classify か fix> e2e:="<e2e のフォルダ>" の形で、もう一度実行する' FROM (VALUES ('案'), ('種類'), ('e2e'));
CREATE TABLE d AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '案';
CREATE TABLE f AS SELECT coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '事実'), '{}') AS j;
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '種類') AS m, (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e;
CREATE TABLE 前 AS SELECT (a.m IN ('classify', 'fix')) AS 種, coalesce(d.t = 'object' AND json_type(d.j, '$."工程"') IS 'text' AND NOT 空か(d.j ->> '$."工程"'), 0) AS 工 FROM a, d;
CREATE TABLE 中 AS SELECT d.j, a.m, d.j ->> '$."工程"' AS s FROM d, a, 前, f WHERE 前.種 AND 前.工 AND json_type(f.j, '$."IDの誤り"') IS NULL;
CREATE TABLE ids AS SELECT x.value AS id FROM 中, f, json_each(f.j, '$.ID') x;
CREATE TABLE 置 AS SELECT x.value ->> '$."パス"' AS p, x.value ->> '$."場"' AS 場, x.value ->> '$."書"' AS 書, x.value ->> '$."書部"' AS 書部 FROM f, json_each(f.j, '$."置き場"') x GROUP BY 1;
CREATE TABLE 分 AS SELECT key AS i, value AS v FROM json_each('["コードの誤り","準備の不足","時々落ちる","アプリの不具合","保留(テストケースの修正の提案)","保留(設計書への質問)"]');
CREATE TABLE 点 AS SELECT key AS i, value AS v FROM json_each('["操作する人","事前データと場面","手順のとおり","確かめる文"]');
CREATE TABLE 外れ(場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT '行', '欄「行」が配列でない', '落ちたテスト 1 件ごとの組を、欄「行」の配列に並べる' FROM 中 WHERE m = 'classify' AND json_type(j, '$."行"') IS NOT 'array';
INSERT INTO 外れ SELECT x.column1, '欄「' || x.column1 || '」が配列でない', x.column2 FROM 中, (VALUES ('直すファイル', '直すファイルを { パス, ID, 根拠, 全文 } の配列にする(0 件のときは [])'), ('追加する提案', '追加する提案を { ID, 元の文, 直す案, 根拠 } の配列にする(0 件のときは [])'),
  ('改造した部品', '改造した部品を { パス, 何を調べて書いたか } の配列にする(0 件のときは [])'), ('仕分けの行', '今回追加する仕分けの行を、仕分けの表の 11 列の欄を持つ組の配列にする')) x WHERE m = 'fix' AND json_type(j, '$."' || x.column1 || '"') IS NOT 'array';
CREATE TABLE 欄(m TEXT, n TEXT);
INSERT INTO 欄 VALUES ('classify', '行'), ('fix', '直すファイル'), ('fix', '追加する提案'), ('fix', '改造した部品'), ('fix', '仕分けの行');
CREATE TABLE 行 AS SELECT 欄.n, x.key AS k, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 中 JOIN 欄 ON 欄.m = 中.m, json_each(CASE WHEN json_type(中.j, '$."' || 欄.n || '"') = 'array' THEN 中.j -> ('$."' || 欄.n || '"') ELSE '[]' END) x;
CREATE TABLE 組 AS SELECT n, k, o, o ->> '$.ID' AS id, o ->> '$."パス"' AS p,
  n || '[' || k || '](' || CASE WHEN n IN ('直すファイル', '改造した部品') THEN coalesce(o ->> '$."パス"', 'パスなし') ELSE coalesce(o ->> '$.ID', 'ID なし') END || ')' AS 所 FROM 行;
INSERT INTO 外れ SELECT 所, 'ID「' || coalesce(id, 'undefined') || '」が元のテストケースの JSON の欄「ID」にない', 'ID を、元のテストケースの JSON の欄「ID」の値にする' FROM 組 WHERE n IN ('行', '仕分けの行') AND (id IS NULL OR id NOT IN (SELECT id FROM ids));
INSERT INTO 外れ SELECT 所, '落ちた実行が work/results/ で始まるパスでない', '落ちた実行を、実行の結果の要約の output のパスにする' FROM 組 WHERE n = '行'
  AND (json_type(o, '$."落ちた実行"') IS NOT 'text' OR substr(o ->> '$."落ちた実行"', 1, 13) <> 'work/results/' OR instr('/' || (o ->> '$."落ちた実行"') || '/', '/../'));
INSERT INTO 外れ SELECT 所, '分類「' || coalesce(o ->> '$."分類"', 'undefined') || '」が ' || (SELECT group_concat(v, '、') FROM 分) || ' のどれでもない', '分類を、' || (SELECT group_concat(v, '、') FROM 分) || ' のどれかにする'
  FROM 組 WHERE n IN ('行', '仕分けの行') AND (o ->> '$."分類"' IS NULL OR o ->> '$."分類"' NOT IN (SELECT v FROM 分));
INSERT INTO 外れ SELECT 所, '原因がない', '原因に、アプリの動作か、落ちたときに画面で起きたことを書く' FROM 組 WHERE n = '行' AND (json_type(o, '$."原因"') IS NOT 'text' OR 空か(o ->> '$."原因"'));
CREATE TABLE 印 AS SELECT 組.k, 組.所, 点.v AS 点, (組.o -> '$."4 点の点検"') ->> ('$."' || 点.v || '"') AS 印 FROM 組, 点 WHERE 組.n = '行';
INSERT INTO 外れ SELECT 所, '4 点の点検の「' || 点 || '」が 通った、外れた、見ていない のどれでもない', '「' || 点 || '」を、通った、外れた、見ていない のどれかにする' FROM 印 WHERE 印 IS NULL OR 印 NOT IN ('通った', '外れた', '見ていない');
INSERT INTO 外れ SELECT 所, '分類がアプリの不具合なのに、4 点の点検に「通った」でない点がある', '4 点がすべて通ったときだけ、アプリの不具合にする' FROM 組 WHERE n = '行' AND o ->> '$."分類"' = 'アプリの不具合' AND EXISTS (SELECT 1 FROM 印 WHERE 印.k = 組.k AND 印.印 IS NOT '通った');
INSERT INTO 外れ SELECT 所, '分類が' || (o ->> '$."分類"') || 'なのに、4 点の点検に「外れた」点がない', '外れた点を点検の結果に書くか、分類を見直す' FROM 組 WHERE n = '行' AND o ->> '$."分類"' IN ('コードの誤り', '準備の不足') AND NOT EXISTS (SELECT 1 FROM 印 WHERE 印.k = 組.k AND 印.印 = '外れた');
INSERT INTO 外れ SELECT 所, '提案が、元の文、直す案、根拠の 3 つを持たない', '提案を { 元の文, 直す案, 根拠 } にするか、突き合わせに同じ行があるときは null にする' FROM 組 WHERE n = '行' AND o ->> '$."分類"' = '保留(テストケースの修正の提案)' AND json_type(o, '$."提案"') IS NOT 'null'
  AND EXISTS (SELECT 1 FROM (VALUES ('元の文'), ('直す案'), ('根拠')) x WHERE json_type(o, '$."提案"."' || x.column1 || '"') IS NOT 'text' OR 空か(o ->> ('$."提案"."' || x.column1 || '"')));
INSERT INTO 外れ SELECT 所, '分類が保留(テストケースの修正の提案)でないのに、提案が null でない', '提案を null にする' FROM 組 WHERE n = '行' AND o ->> '$."分類"' IS NOT '保留(テストケースの修正の提案)' AND json_type(o, '$."提案"') IS NOT 'null';
CREATE TABLE 文 AS SELECT 所, o, (o -> '$."4 点の点検"') ->> '$."確かめる文"' AS 印 FROM 組 WHERE n = '行';
INSERT INTO 外れ SELECT 所, '確かめる文が外れたのに、変える前の確かめる文か、照らした期待結果の番号(数字の字)がない', '落ちた expect の文と、それが確かめる期待結果の番号を書く' FROM 文 WHERE 印 = '外れた'
  AND (json_type(o, '$."変える前の確かめる文"') IS NOT 'text' OR 空か(o ->> '$."変える前の確かめる文"') OR json_type(o, '$."照らした期待結果の番号"') IS NOT 'text' OR (o ->> '$."照らした期待結果の番号"') = '' OR (o ->> '$."照らした期待結果の番号"') GLOB '*[^0-9]*');
INSERT INTO 外れ SELECT 所, '確かめる文が外れていないのに、変える前の確かめる文か、照らした期待結果の番号が null でない', '2 つを null にする' FROM 文 WHERE 印 IS NOT '外れた'
  AND (json_type(o, '$."変える前の確かめる文"') IS NOT 'null' OR json_type(o, '$."照らした期待結果の番号"') IS NOT 'null');
CREATE VIEW 不具合 AS SELECT json_group_array(id) AS s, group_concat(coalesce(id, ''), '、') AS 並 FROM (SELECT id FROM 組 WHERE n = '行' AND o ->> '$."分類"' = 'アプリの不具合' ORDER BY id);
CREATE VIEW 判定 AS SELECT CASE WHEN json_type(j, '$."判定にかける行"') = 'array' THEN (SELECT json_group_array(value) FROM (SELECT value FROM json_each(j, '$."判定にかける行"') ORDER BY value)) END AS s,
  (SELECT group_concat(value, '、') FROM (SELECT value FROM json_each(CASE WHEN json_type(j, '$."判定にかける行"') = 'array' THEN j -> '$."判定にかける行"' ELSE '[]' END) ORDER BY value)) AS 並 FROM 中 WHERE m = 'classify' AND json_type(j, '$."行"') = 'array';
INSERT INTO 外れ SELECT '判定にかける行', '判定にかける行(' || CASE WHEN 判定.s IS NULL THEN '配列でない' ELSE coalesce(nullif(判定.並, ''), 'なし') END || ')が、分類がアプリの不具合の行の ID(' || coalesce(nullif(不具合.並, ''), 'なし') || ')と同じでない',
  '判定にかける行を、分類がアプリの不具合の行の ID の配列にする' FROM 判定, 不具合 WHERE 判定.s IS NOT 不具合.s;
INSERT INTO 外れ SELECT 所, 'パス「' || coalesce(p, 'undefined') || '」が、定義 ../共通/assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない', 'パスを、e2e のフォルダからの相対のパスで、このスキルが作るか書き換える置き場にする'
  FROM 組 WHERE n = '直すファイル' AND NOT EXISTS (SELECT 1 FROM 置 WHERE 置.p = 組.p AND 置.書);
INSERT INTO 外れ SELECT 所, 'パス「' || 組.p || '」は突き合わせか仕分けなので、直すファイルに入れられない', '突き合わせに追加する行は欄「追加する提案」に、仕分けに追加する行は欄「仕分けの行」に書き、このパスを直すファイルから外す'
  FROM 組 JOIN 置 ON 置.p = 組.p WHERE 組.n = '直すファイル' AND 置.書 AND 置.場 IN ('cases/<工程>/突き合わせ.json', 'cases/<工程>/仕分け.json');
INSERT INTO 外れ SELECT 所, 'パス「' || 組.p || '」が、テストのファイル、lib/ の部品、テストデータの計画のどれでもない', 'パスを、cases/<工程>/<工程>-<ID>.e2e.ts か、lib/ の部品か、cases/<工程>/テストデータの計画.json にする'
  FROM 組 JOIN 置 ON 置.p = 組.p WHERE 組.n = '直すファイル' AND 置.書 AND 置.場 NOT IN ('cases/<工程>/突き合わせ.json', 'cases/<工程>/仕分け.json', 'cases/<工程>/<工程>-<ID>.e2e.ts', 'cases/<工程>/テストデータの計画.json') AND substr(置.場, 1, 4) <> 'lib/';
INSERT INTO 外れ SELECT 所, 'ID が、元のテストケースの JSON の欄「ID」の値の 1 件以上の配列でない', 'ID を、そのファイルを直す理由の行の ID の配列にする' FROM 組 WHERE n = '直すファイル'
  AND CASE WHEN json_type(o, '$.ID') IS NOT 'array' OR json_array_length(o, '$.ID') = 0 THEN 1 ELSE EXISTS (SELECT 1 FROM json_each(o, '$.ID') x WHERE x.value IS NULL OR x.value NOT IN (SELECT id FROM ids)) END;
INSERT INTO 外れ SELECT 所, '全文が空でない文字でない', '全文に、そのファイルに書く中身の全文を書く' FROM 組 WHERE n = '直すファイル' AND (json_type(o, '$."全文"') IS NOT 'text' OR 空か(o ->> '$."全文"'));
-- 根拠の行の引用(分類の案の行と、直すファイル)
CREATE TABLE 束 AS SELECT 所, o FROM 組 WHERE n IN ('行', '直すファイル');
INSERT INTO 外れ SELECT 所, '根拠が 1 件もない', '確かめた場所を { file, line, quote } の配列で 1 件以上書く' FROM 束 WHERE json_type(o, '$."根拠"') IS NOT 'array' OR json_array_length(o, '$."根拠"') = 0;
CREATE TABLE 引 AS SELECT 束.所 || '.根拠[' || x.key || ']' AS 場, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS v
  FROM 束, json_each(CASE WHEN json_type(束.o, '$."根拠"') = 'array' THEN 束.o -> '$."根拠"' ELSE '[]' END) x;
CREATE TABLE 形 AS SELECT 場, v ->> '$.file' AS file, v ->> '$.line' AS line, v ->> '$.quote' AS quote,
    coalesce(json_type(v, '$.file') IS 'text' AND NOT 空か(v ->> '$.file') AND json_type(v, '$.line') IN ('integer', 'real') AND v ->> '$.line' >= 1 AND v ->> '$.line' = CAST(v ->> '$.line' AS INTEGER) AND json_type(v, '$.quote') IS 'text' AND NOT 空か(v ->> '$.quote'), 0) AS ok FROM 引;
INSERT INTO 外れ SELECT 場, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(1 以上の整数)と、その行にある字 quote の 3 つにする' FROM 形 WHERE NOT ok;
CREATE TABLE 先 AS SELECT 場, file, CAST(line AS INTEGER) AS line, quote,
    CASE WHEN ファイルか(つなぐ(a.e, file)) THEN つなぐ(a.e, file) WHEN ファイルか(つなぐ(親(解く(a.e)), file)) THEN つなぐ(親(解く(a.e)), file) END AS 実 FROM 形, a WHERE ok;
INSERT INTO 外れ SELECT 場, '根拠のファイル ' || file || ' がない', 'file を、e2e のフォルダかアプリのリポジトリからのパスで、あるファイルにする' FROM 先 WHERE 実 IS NULL;
INSERT INTO 外れ SELECT 場, file || ' に ' || line || ' 行目がない', 'line を、' || file || ' の行の数以下にする' FROM 先 WHERE 実 IS NOT NULL AND 行の文(実, line) IS NULL;
CREATE TABLE 片 AS SELECT 先.場, row_number() OVER (PARTITION BY 先.場 ORDER BY x.key) AS n, x.value AS p FROM 先, json_each(分ける(先.quote, '<パスワードの字>')) x WHERE x.value <> '';
CREATE TABLE 進 AS WITH RECURSIVE r(場, n, 残り) AS (
    SELECT 場, 0, 行の文(実, line) FROM 先 WHERE 実 IS NOT NULL AND 行の文(実, line) IS NOT NULL
    UNION ALL SELECT r.場, r.n + 1, substr(r.残り, instr(r.残り, 片.p) + length(片.p)) FROM r JOIN 片 ON 片.場 = r.場 AND 片.n = r.n + 1 WHERE instr(r.残り, 片.p) > 0)
  SELECT 場, max(n) AS n FROM r GROUP BY 場;
INSERT INTO 外れ SELECT 場, file || ' の ' || line || ' 行目が、引用「' || quote || '」を持たない', 'quote を、' || file || ' の ' || line || ' 行目にある 2 字以上の字にするか、line を、引用がある行にする'
  FROM 先 JOIN 進 USING (場) WHERE 進.n < (SELECT count(*) FROM 片 WHERE 片.場 = 先.場)
    OR (SELECT length(coalesce(group_concat(p, ''), '')) < 2 AND coalesce(unicode(group_concat(p, '')), 0) <= 65535 FROM 片 WHERE 片.場 = 先.場);
CREATE TABLE 提欄 AS SELECT key AS i, value AS c FROM json_each('["ID","元の文","直す案","根拠"]');
CREATE TABLE 欠 AS SELECT 組.所, group_concat(提欄.c, '、') AS 並 FROM 組, 提欄 WHERE 組.n = '追加する提案' AND (json_type(組.o, '$."' || 提欄.c || '"') IS NOT 'text' OR 空か(組.o ->> ('$."' || 提欄.c || '"'))) GROUP BY 組.所;
INSERT INTO 外れ SELECT 所, '欄 ' || 並 || ' が空でない文字でない', 'ID、元の文、直す案、根拠の 4 つを、空でない文字にする' FROM 欠;
INSERT INTO 外れ SELECT 所, 'ID「' || id || '」が元のテストケースの JSON の欄「ID」にない', 'ID を、元のテストケースの JSON の欄「ID」の値にする' FROM 組 WHERE n = '追加する提案' AND json_type(o, '$.ID') IS 'text' AND NOT 空か(id) AND id NOT IN (SELECT id FROM ids);
INSERT INTO 外れ SELECT 所, 'パス「' || coalesce(p, 'undefined') || '」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない', 'パスを、このスキルが改造してよいプロジェクトの部品のパスにする'
  FROM 組 WHERE n = '改造した部品' AND NOT EXISTS (SELECT 1 FROM 置 WHERE 置.p = 組.p AND 置.書部);
INSERT INTO 外れ SELECT 所, 'パス「' || p || '」が、直すファイルにない', '改造した部品を、直すファイルにも入れる' FROM 組 WHERE n = '改造した部品' AND EXISTS (SELECT 1 FROM 置 WHERE 置.p = 組.p AND 置.書部) AND p NOT IN (SELECT p FROM 組 WHERE n = '直すファイル' AND p IS NOT NULL);
INSERT INTO 外れ SELECT 所, '何を調べて書いたかがない', '何を調べて書いたかを 1 行で書く' FROM 組 WHERE n = '改造した部品' AND (json_type(o, '$."何を調べて書いたか"') IS NOT 'text' OR 空か(o ->> '$."何を調べて書いたか"'));
INSERT INTO 外れ SELECT '直すファイル(' || 組.p || ')', 'プロジェクトの部品を直すのに、改造した部品にない', 'その部品を、改造した部品に { パス, 何を調べて書いたか } で追加する' FROM 組 JOIN 置 ON 置.p = 組.p
  WHERE 組.n = '直すファイル' AND 置.書部 AND 組.p NOT IN (SELECT p FROM 組 WHERE n = '改造した部品' AND p IS NOT NULL);
-- 仕分けの行
CREATE TABLE 列 AS SELECT x.key AS i, x.value AS c FROM f, json_each(f.j, '$."列"') x;
CREATE TABLE 空欄 AS SELECT 組.所, group_concat(列.c, '、') AS 並 FROM 組, 列 WHERE 組.n = '仕分けの行' AND (json_type(組.o, '$."' || 列.c || '"') IS NOT 'text' OR 空か(組.o ->> ('$."' || 列.c || '"'))) GROUP BY 組.所;
INSERT INTO 外れ SELECT 所, '欄 ' || 並 || ' が空でない文字でない', '仕分けの表の 11 列を、列の名前をそのまま欄の名前にして、空でない文字で書く(値のない列は「なし」)' FROM 空欄;
CREATE TABLE 仕 AS SELECT 所, o ->> '$."分類"' AS 類, o ->> '$."直したか"' AS 直, o ->> '$."直したファイル"' AS file,
  CASE WHEN o ->> '$."分類"' IN ('コードの誤り', '準備の不足', '時々落ちる') THEN 'はい' ELSE '不要' END AS want FROM 組 WHERE n = '仕分けの行' AND o ->> '$."分類"' IN (SELECT v FROM 分);
INSERT INTO 外れ SELECT 所, '分類が' || 類 || 'なのに、直したかが「' || coalesce(直, 'undefined') || '」', '直したかを「' || want || '」にする' FROM 仕 WHERE 直 IS NOT want;
INSERT INTO 外れ SELECT 所, '直したかが「不要」なのに、直したファイルが「なし」でない', '直したファイルを「なし」にする' FROM 仕 WHERE want = '不要' AND file IS NOT 'なし';
INSERT INTO 外れ SELECT 所, '直したファイル「' || coalesce(file, 'undefined') || '」が、直すファイルにない', '直したファイルを、直すファイルのパスのどれかにする' FROM 仕 WHERE want = 'はい' AND (file IS NULL OR file NOT IN (SELECT p FROM 組 WHERE n = '直すファイル' AND p IS NOT NULL));
-- 理由は「中身(直し方: …)」、直し方は、ユーザーが次にすること
CREATE VIEW 次(次の手) AS SELECT '標準出力の JSON の欄「問題」の「理由」が指す根拠のファイルか、場所のファイル `cases/' || coalesce((SELECT nullif(刈る(j ->> '$."工程"'), '') FROM d WHERE t = 'object' AND json_type(j, '$."工程"') = 'text'), '<工程>') || '/テストケースの場所.json` が指す元のテストケースの JSON を直してから、もう一度実行する';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 引数が足りないか、1 つ目が classify か fix でない。直し方: 種類:= を classify か fix にして実行し直す', 次の手, 2 FROM 前, 次 WHERE NOT 種
  UNION ALL SELECT '案', '呼び出しの誤り: ' || (SELECT パス FROM ファイル WHERE 名前 = '案') || ' に欄「工程」がない。直し方: 欄「工程」に、確定した依頼の工程を書く', 次の手, 2 FROM 前, 次 WHERE 種 AND NOT 工
  UNION ALL SELECT 'テストケース', iif(a.m = 'classify', '分類', '直し方') || 'の案が確かめに合わない: 呼び出しの誤り: 場所のファイルか、それが指す元のテストケースの JSON を読めない(' || (f.j ->> '$."IDの誤り"') || ')。直し方: e2e のフォルダと工程を確かめて実行し直す', 次の手, 2 FROM f, 前, 次, a WHERE 種 AND 工 AND json_type(f.j, '$."IDの誤り"') = 'text'
  UNION ALL SELECT 場所, iif(a.m = 'classify', '分類', '直し方') || 'の案が確かめに合わない: ' || 理由 || '(直し方: ' || 直し方 || ')', 次の手, 1 FROM 外れ, 次, a;
CREATE VIEW 知らせ(文) AS SELECT '合格: ' || m || ' ' || (SELECT パス FROM ファイル WHERE 名前 = '案') FROM 中 WHERE NOT EXISTS (SELECT 1 FROM 問題);
