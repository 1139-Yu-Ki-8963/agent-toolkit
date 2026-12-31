-- テストのファイルの案(step 3-1)の合否。事実(テストケースの ID、突き合わせ、計画の保留、置き場)は 決まり/案の事実.sql が出す
-- 入力は 案(案の JSON)と e2e:=(e2e のフォルダ)
-- 先に: テストケースを読む.sql
-- 先に: ../../../共通/scripts/準備の検査/表の形.sql
-- 先に: 案の事実.sql
-- 案内: {"名": ["案"], "読めない": "step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
-- 先頭に BOM を持つ案は、決まりが ID を 0 件と読み違えないように、渡っていない入力として中止にする
INSERT INTO 要る入力 SELECT '案(BOM なし)', パス || ' を JSON として読めない(' || replace(JSONの誤り(パス), char(10), ' ') || ')' || '。', 'step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する。' FROM ファイル WHERE 名前 = '案' AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '案' AND substr(全文(パス), 1, 1) = char(65279));
INSERT INTO 要る入力 SELECT column1, 'テストのファイルの案を確かめる呼び出しが誤っている(案= と e2e:= の 2 つがそろっていない)', '案="<案の JSON>" e2e:="<e2e のフォルダ>" の形で、作業フォルダで、もう一度実行する' FROM (VALUES ('案'), ('e2e'));
CREATE TABLE d AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '案';
CREATE TABLE f AS SELECT coalesce((SELECT 中身 FROM ファイル WHERE 名前 = '事実'), '{}') AS j;
CREATE TABLE 工 AS SELECT j ->> '$."工程"' AS s, (t = 'object' AND json_type(j, '$."工程"') IS 'text' AND (j ->> '$."工程"') <> '' AND instr(j ->> '$."工程"', '/') = 0 AND instr(j ->> '$."工程"', char(92)) = 0 AND substr(j ->> '$."工程"', 1, 1) <> '.') AS ok FROM d;
-- 中身を確かめるのは、工程があり、テストケースの ID と突き合わせが読めたときだけ
CREATE TABLE 中 AS SELECT d.j FROM d, 工, f WHERE 工.ok AND json_type(f.j, '$."IDの誤り"') IS NULL AND json_type(f.j, '$."突き合わせの誤り"') IS NULL;
CREATE TABLE ids AS SELECT x.value AS id FROM 中, f, json_each(f.j, '$.ID') x;
CREATE TABLE 欄(n TEXT, 任 INTEGER);
INSERT INTO 欄 VALUES ('テストのファイル', 0), ('部品', 0), ('実行しない行', 0), ('実行しない行の提案', 0), ('決まらない', 0), ('保留にした行', 1);
CREATE TABLE 外れ(場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT n, '欄「' || n || '」が配列でない', '欄「' || n || '」を配列にする(0 件のときは [])' FROM 欄, 中 WHERE json_type(中.j, '$."' || n || '"') IS NOT 'array' AND NOT (任 AND json_type(中.j, '$."' || n || '"') IS NULL);
CREATE TABLE 行 AS SELECT 欄.n, x.key AS k, x.type, x.value AS v, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 欄, 中, json_each(CASE WHEN json_type(中.j, '$."' || 欄.n || '"') = 'array' THEN 中.j -> ('$."' || 欄.n || '"') ELSE '[]' END) x;
CREATE TABLE 組 AS SELECT n, k, o ->> '$.ID' AS id, coalesce(o ->> '$.ID', 'ID なし') AS 名, n || '[' || k || '](' || coalesce(o ->> '$.ID', 'ID なし') || ')' AS 場, o,
    (json_type(o, '$.ID') IS 'text' AND (o ->> '$.ID') IN (SELECT id FROM ids)) AS ある FROM 行;
CREATE TABLE 飛 AS SELECT k, v AS id FROM 行 WHERE n = '実行しない行';
INSERT INTO 外れ SELECT '戻ったとき', '欄「戻ったとき」が true か false でない', 'step 3-15 から戻って書くときは true、ほかのときは false にする' FROM 中 WHERE coalesce(json_type(j, '$."戻ったとき"'), '') NOT IN ('true', 'false');
INSERT INTO 外れ SELECT '実行しない行[' || k || '](' || coalesce(id, 'null') || ')', 'ID「' || coalesce(id, 'null') || '」が元のテストケースの JSON の列「ID」にない', 'ID を、元のテストケースの JSON の列「ID」の値にする' FROM 飛 WHERE id IS NULL OR id NOT IN (SELECT id FROM ids);
INSERT INTO 外れ SELECT 場, 'ID「' || coalesce(id, 'undefined') || '」が元のテストケースの JSON の列「ID」にない', 'ID を、元のテストケースの JSON の列「ID」の値にする' FROM 組 WHERE n IN ('保留にした行', 'テストのファイル') AND NOT ある;
INSERT INTO 外れ SELECT 場, 'ID「' || id || '」が実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す' FROM 組 WHERE n = '保留にした行' AND ある AND id NOT IN (SELECT id FROM 飛 WHERE id IS NOT NULL);
INSERT INTO 外れ SELECT 場, '理由が空でない文字でない', '理由を書く(当たる利用者のいない呼び名の行は「呼び名の対応が無い」で始める)' FROM 組 WHERE n = '保留にした行' AND (json_type(o, '$."理由"') IS NOT 'text' OR 空か(o ->> '$."理由"'));
INSERT INTO 外れ SELECT 場, 'ID「' || id || '」が実行しない行にある', 'その行のテストのファイルを案から外すか、実行しない行から外す' FROM 組 WHERE n = 'テストのファイル' AND ある AND id IN (SELECT id FROM 飛);
INSERT INTO 外れ SELECT 場, 'ID「' || coalesce(id, 'undefined') || '」のテストのファイルが 2 件以上ある', '同じ ID のテストのファイルを 1 件にまとめる' FROM 組 a WHERE n = 'テストのファイル' AND EXISTS (SELECT 1 FROM 組 b WHERE b.n = a.n AND b.k < a.k AND b.id IS a.id);
CREATE TABLE 道 AS SELECT 場, o, CASE WHEN json_type(o, '$.ID') IS 'text' AND NOT 空か(id) THEN 'cases/' || s || '/' || s || '-' || id || '.e2e.ts' END AS want, s FROM 組, 工 WHERE n = 'テストのファイル';
INSERT INTO 外れ SELECT 場, 'パス「' || coalesce(o ->> '$."パス"', 'undefined') || '」が cases/' || s || '/' || s || '-<ID>.e2e.ts の形でない', 'パスを「' || coalesce(want, 'cases/' || s || '/' || s || '-<ID>.e2e.ts') || '」にする' FROM 道 WHERE want IS NULL OR (o ->> '$."パス"') IS NOT want;
INSERT INTO 外れ SELECT 場, '全文が空でない文字でない', 'テストのファイルの全文を、リファレンス references/書くファイルの形.md の「テストのファイルの雛形」の章の形で書く' FROM 道 WHERE json_type(o, '$."全文"') IS NOT 'text' OR 空か(o ->> '$."全文"');
CREATE TABLE 根拠の頭(s TEXT);
INSERT INTO 根拠の頭 VALUES ('テストケースの手順を、この e2e の道具ではそのまま行えない'), ('テストケースが画面の URL を決めていない');
INSERT INTO 外れ SELECT 場, 'ID「' || coalesce(id, 'undefined') || '」が実行しない行にない', 'その ID を実行しない行に追加するか、提案を外す' FROM 組 WHERE n = '実行しない行の提案' AND (id IS NULL OR id NOT IN (SELECT id FROM 飛 WHERE id IS NOT NULL));
INSERT INTO 外れ SELECT 場, x.column1 || 'が空でない文字でない', x.column1 || 'を書く' FROM 組, (VALUES ('元の文'), ('直す案'), ('根拠')) x WHERE n = '実行しない行の提案' AND (json_type(o, '$."' || x.column1 || '"') IS NOT 'text' OR 空か(o ->> ('$."' || x.column1 || '"')));
INSERT INTO 外れ SELECT 場, '根拠が「テストケースの手順を、この e2e の道具ではそのまま行えない」か「テストケースが画面の URL を決めていない」で始まらない', '根拠を「テストケースの手順を、この e2e の道具ではそのまま行えない」か「テストケースが画面の URL を決めていない」で始め、そのあとに理由を括弧で添える'
  FROM 組 WHERE n = '実行しない行の提案' AND json_type(o, '$."根拠"') IS 'text' AND NOT 空か(o ->> '$."根拠"') AND NOT EXISTS (SELECT 1 FROM 根拠の頭 WHERE substr(o ->> '$."根拠"', 1, length(s)) = s);
CREATE TABLE 部 AS SELECT '部品[' || k || '](' || coalesce(o ->> '$."パス"', 'パスなし') || ')' AS 場, o, o ->> '$."パス"' AS p FROM 行 WHERE n = '部品';
INSERT INTO 外れ SELECT 場, 'パス「' || coalesce(p, 'undefined') || '」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない', 'パスを、このスキルが改造してよいプロジェクトの部品の、e2e のフォルダからのパスにする'
  FROM 部 WHERE NOT EXISTS (SELECT 1 FROM f, json_each(f.j, '$."置き場"') x WHERE x.value ->> '$."パス"' = p AND x.value ->> '$."書部"');
INSERT INTO 外れ SELECT 場, '全文の頭の 5 行に、持ち主の行「' || (f.j ->> '$."持ち主の行"') || '」がない', '頭の持ち主の行を残して改造した全文にする' FROM 部, f
  WHERE NOT EXISTS (SELECT 1 FROM json_each(分ける(CASE WHEN json_type(o, '$."全文"') = 'text' THEN o ->> '$."全文"' ELSE '' END, '\r?\n')) x WHERE x.key < 5 AND 刈る(x.value) = f.j ->> '$."持ち主の行"');
INSERT INTO 外れ SELECT 場, '何を調べて書いたかが空でない 1 行でない', '何を調べて書いたかを 1 行で書く' FROM 部
  WHERE json_type(o, '$."何を調べて書いたか"') IS NOT 'text' OR 空か(o ->> '$."何を調べて書いたか"') OR 刈る(o ->> '$."何を調べて書いたか"') REGEXP '\r?\n';
-- 戻ったときが false のときは、全部の行が、テストのファイルか実行しない行のどちらか 1 つにある
CREATE TABLE 初 AS SELECT j FROM 中 WHERE json_type(j, '$."戻ったとき"') = 'false';
CREATE TABLE 数え AS SELECT id, EXISTS (SELECT 1 FROM 組 WHERE n = 'テストのファイル' AND 組.id = ids.id) + EXISTS (SELECT 1 FROM 飛 WHERE 飛.id = ids.id) AS c FROM ids, 初;
INSERT INTO 外れ SELECT '元のテストケースの JSON の行(' || id || ')', CASE c WHEN 0 THEN 'テストのファイルにも実行しない行にもない' ELSE 'テストのファイルと実行しない行の両方にある' END,
  CASE c WHEN 0 THEN 'その行のテストのファイルを追加するか、実行しない行に入れる' ELSE 'どちらか 1 つにする' END FROM 数え WHERE c <> 1;
INSERT INTO 外れ SELECT '部品', '戻ったときが false なのに、部品が 0 件でない', '部品を [] にする(部品は step 3-15 から戻ったときだけ持つ)' FROM 初 WHERE EXISTS (SELECT 1 FROM 行 WHERE n = '部品');
-- 実行しない行: 計画の今の欄「保留にした行」(「呼び名の対応が無い」はこの実行が決め直すので除く)と案の欄「保留にした行」、仮の番号の行、提案の根拠
CREATE TABLE 保 AS SELECT 刈る(x.value ->> '$.ID') AS id FROM 初, f, json_each(f.j, '$."計画の保留"') x
    WHERE json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text' AND 刈る(x.value ->> '$."理由"') <> '' AND substr(刈る(x.value ->> '$."理由"'), 1, 10) <> '呼び名の対応が無い'
  UNION SELECT 刈る(o ->> '$.ID') FROM 組, 初 WHERE n = '保留にした行' AND json_type(o, '$.ID') IS 'text' AND json_type(o, '$."理由"') IS 'text' AND NOT 空か(o ->> '$."理由"');
CREATE TABLE 仮 AS SELECT x.value AS id FROM 初, f, json_each(f.j, '$."仮"') x;
CREATE TABLE 案の根拠 AS SELECT x.value ->> '$.ID' AS id, min(x.key) AS k, x.value ->> '$."根拠"' AS 根 FROM 初, f, json_each(f.j, '$."提案"') x
  WHERE EXISTS (SELECT 1 FROM 根拠の頭 WHERE substr(x.value ->> '$."根拠"', 1, length(s)) = s) GROUP BY 1;
CREATE TABLE 残 AS SELECT id FROM ids, 初 WHERE id NOT IN (SELECT id FROM 飛 WHERE id IS NOT NULL);
INSERT INTO 外れ SELECT '保留にした行(' || id || ')', '欄「保留にした行」にあるのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す' FROM 残 WHERE id IN (SELECT id FROM 保);
INSERT INTO 外れ SELECT '元のテストケースの JSON の行(' || id || ')', '前提条件の「だれ:」の呼び名か「データ:」が仮の番号を持つのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す' FROM 残 WHERE id NOT IN (SELECT id FROM 保) AND id IN (SELECT id FROM 仮);
INSERT INTO 外れ SELECT '突き合わせの提案(' || 残.id || ')', '表「テストケースの修正の提案」の根拠が「' || (SELECT s FROM 根拠の頭 WHERE substr(根, 1, length(s)) = s) || '」で始まる行を持つのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す'
  FROM 残 JOIN 案の根拠 ON 案の根拠.id = 残.id WHERE 残.id NOT IN (SELECT id FROM 保) AND 残.id NOT IN (SELECT id FROM 仮);
INSERT INTO 外れ SELECT '決まらない', '決まらない: ' || coalesce(o ->> '$.ID', '[' || k || ']') || '(' || coalesce(o ->> '$."理由"', '理由なし') || ')', 'その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する' FROM 行 WHERE n = '決まらない';
-- 理由は「中身(直し方: …)」、直し方は、ユーザーが次にすること
CREATE VIEW 次(次の手) AS SELECT '標準出力の JSON の欄「問題」の「場所」と「理由」が指す箇所を、テストケースの JSON と突き合わせとテストデータの計画で確かめ、テストのファイルの案を直してから、もう一度実行する。決まらない行は、その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '案', '案の JSON がオブジェクトでない', 'step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する', 2 FROM d WHERE t <> 'object'
  UNION ALL SELECT '工程', '欄「工程」が、区切りの字を持たない文字の値でない(直し方: 欄「工程」に、確定した依頼の工程を書く)', 次の手, 1 FROM d, 工, 次 WHERE t = 'object' AND NOT ok
  UNION ALL SELECT 'テストケース', (f.j ->> '$."場所のファイル"') || ' か、それが指す元のテストケースの JSON を読めない(' || (f.j ->> '$."IDの誤り"') || ')', 'e2e のフォルダと案の JSON の工程を確かめてから、もう一度実行する', 2 FROM f, 工 WHERE ok AND json_type(f.j, '$."IDの誤り"') = 'text'
  UNION ALL SELECT '突き合わせ', f.j ->> '$."突き合わせの誤り"', 'setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する', 2 FROM f, 工 WHERE ok AND json_type(f.j, '$."突き合わせの誤り"') = 'text'
  UNION ALL SELECT 場所, 理由 || '(直し方: ' || 直し方 || ')', 次の手, 1 FROM 外れ, 次;
CREATE VIEW 知らせ(文) AS SELECT '合格: テストのファイル ' || json_array_length(j, '$."テストのファイル"') || ' 件、部品 ' || json_array_length(j, '$."部品"') || ' 件、実行しない行 ' || json_array_length(j, '$."実行しない行"') || ' 件、実行しない行の提案 ' || json_array_length(j, '$."実行しない行の提案"') || ' 件(' || (SELECT パス FROM ファイル WHERE 名前 = '案') || ')'
  FROM 中 WHERE NOT EXISTS (SELECT 1 FROM 問題);
