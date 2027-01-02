-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ DBの接続.sql
-- 目的: 準備情報の データ.db の種類とコマンドから、表の一覧を取り直せるかを決める。e2e-code-scan.mjs の listTablesFromDb が、DB のコマンドを動かす前に流す
-- 入力: 接(中身 = { 種類: kind が文字列のときの字, 名: kind を字にしたもの, 欄: 種類に対応する接続の欄の名前, 型: コマンドを JSON として読んだ配列の要素の型 })
-- 出すもの: 結果。{ skip } は取り直さない理由、{ error } は取り直せない理由、空の {} は取り直す
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '接';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', CASE
    WHEN j ->> '$."種類"' IS 'project' THEN json_object('skip', 'データ.db.kind が project(プロジェクトが lib/data.ts を書く DB)で、接続の形が決まらない')
    WHEN j ->> '$."種類"' IS 'sqlite' THEN json_object()
    WHEN j ->> '$."欄"' IS NULL THEN json_object('error', 'データ.db.kind「' || (j ->> '$."名"') || '」が、sqlite、postgres、mysql、sqlserver、project のどれでもない')
    WHEN json_array_length(j, '$."型"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."型"') WHERE value <> 'string') THEN json_object()
    ELSE json_object('error', 'データ.db.command が、コマンドと引数の JSON の配列(' || (j ->> '$."名"') || ' のクライアント)でない')
  END FROM a;
-- ■ DESIGN.mdの形の確かめ.sql
-- DESIGN.md を読み取った結果が、DESIGN.md の形に合うかを確かめる。read-design-md.mjs と build-html.mjs の readDesign が、入力「設計」({頭なし(front matter がないときに true。read-design-md.mjs だけが渡す), 読めない, front, 見出し: [{title, line}], 規則の見出し: [{line, 文, word, num, section}], 規則: [{id, line, rows}]})を渡して流す
-- 問題は、読み取りを中止する点(終了 1)。直し方は、read-design-md.mjs が出すユーザーが次にすること。出す物「合わない点」は、中止せずに一覧に書く点の文の並び
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('設計');
CREATE VIEW 設計 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '設計';
CREATE TABLE 頭の語(順 INTEGER PRIMARY KEY, 語 TEXT);
INSERT INTO 頭の語(語) VALUES('Colors'), ('Typography'), ('Layout'), ('Elevation'), ('Shapes'), ('Motion'), ('Components'), ('Accessibility');
-- 10 個の見出し。順 は @google/design.md 0.5.0 の節の順(Motion は Components の前)、前の順 は 0.4.0 の順(Components が Motion の前)。0.4.0 で作った DESIGN.md を読めるように、どちらの順も認める
CREATE TABLE 十(順 INTEGER, 前の順 INTEGER, 名 TEXT);
INSERT INTO 十 VALUES(1, 1, 'Overview'), (2, 2, 'Colors'), (3, 3, 'Typography'), (4, 4, 'Layout'), (5, 5, 'Elevation & Depth'), (6, 6, 'Shapes'), (7, 8, 'Motion'), (8, 7, 'Components'), (9, 9, 'Accessibility'), (10, 10, 'Sources');
-- Google の仕様の別名。既にある DESIGN.md から残した見出しを、10 個の見出しの 1 つとして数える
CREATE TABLE 別名(別 TEXT, 名 TEXT);
INSERT INTO 別名 SELECT 名, 名 FROM 十;
INSERT INTO 別名 VALUES('Brand & Style', 'Overview'), ('Layout & Spacing', 'Layout'), ('Elevation', 'Elevation & Depth'), ('Motion & Micro-interaction', 'Motion'), ('Motion & Micro-interactions', 'Motion');

CREATE VIEW 規則の見出し AS SELECT e.key AS 番, e.value ->> '$.line' AS line, e.value ->> '$.文' AS 文, e.value ->> '$.word' AS word, e.value ->> '$.num' AS num, e.value ->> '$.section' AS section FROM 設計, json_each(j, '$.規則の見出し') e;
CREATE VIEW 中止(順, 番, 文) AS
  SELECT 1, 0, 'DESIGN.md が front matter を持たない' FROM 設計 WHERE j ->> '$.頭なし'
  UNION ALL
  SELECT 1, 0, j ->> '$.読めない' FROM 設計 WHERE j ->> '$.読めない' IS NOT NULL
  UNION ALL SELECT 2, 番, iif(word NOT IN (SELECT 語 FROM 頭の語) OR length(num) < 2,
      line || ' 行目の規則の見出し「' || 文 || '」が「### <' || (SELECT group_concat(語, '、' ORDER BY 順) FROM 頭の語) || ' のどれか>-<2 桁以上の番号>: 」の形でない',
      line || ' 行目の規則 ' || word || '-' || num || ' の頭の語が、節の見出しの最初の語「' || iif(section = '', '節の見出しがない', section) || '」と違う')
    FROM 規則の見出し WHERE word NOT IN (SELECT 語 FROM 頭の語) OR length(num) < 2 OR word <> section
  UNION ALL SELECT 3, 0, '「(消した規則)」でない規則が 0 件である' FROM 設計 WHERE j ->> '$.読めない' IS NULL AND json_array_length(j, '$.規則') = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'DESIGN.md', 'DESIGN.md の形と違う(' || (SELECT group_concat(文, ' / ' ORDER BY 順, 番) FROM 中止) || ')', 'generating-design-decision-record で決めてから、generating-design-md-and-system-html で DESIGN.md を作り直して、もう一度依頼する。', 1 WHERE EXISTS (SELECT 1 FROM 中止);

CREATE VIEW 見出し AS SELECT e.key AS 番, e.value ->> '$.title' AS 題, e.value ->> '$.line' AS line, (SELECT 名 FROM 別名 WHERE 別 = e.value ->> '$.title') AS 名 FROM 設計, json_each(j, '$.見出し') e;
CREATE VIEW あった AS SELECT 十.名, 順, 前の順, min(番) AS 番 FROM 見出し JOIN 十 USING (名) GROUP BY 十.名;
CREATE VIEW 並び AS SELECT *, lag(順) OVER (ORDER BY 番) AS 前, lag(前の順) OVER (ORDER BY 番) AS 前の前 FROM あった;
-- 入れ子の組(colors.light.surface など)は、組の中の値を、組の名前をつないだ名前で確かめる
CREATE VIEW 色 AS WITH RECURSIVE t(並, 名, 種, 値) AS (
    SELECT printf('%06d', e.id), e.key, e.type, e.value FROM 設計, json_each(j, '$.front.colors') e WHERE json_type(j, '$.front.colors') = 'object'
    UNION ALL SELECT 並 || printf('%06d', e.id), 名 || '.' || e.key, e.type, e.value FROM t, json_each(iif(t.種 = 'object', t.値, '{}')) e)
  SELECT 並, 名, 値 FROM t WHERE 種 <> 'object'
    -- 認める色の書き方は、#RGB、#RRGGBB、#RRGGBBAA、rgb()、rgba()、transparent の 6 つ
    AND NOT (種 = 'text' AND (regexp('^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$', 値) OR regexp('^[rR][gG][bB][aA]?\([^()]*\)$', 値) OR 値 = 'transparent'));
CREATE VIEW 合わない点(順, 番, 番2, 文) AS
  -- Voice & Content Strategy は、10 個の見出しにない Google の仕様の節で、あってもなくてもよい。Do's のアポストロフィは、ASCII と全角の右引用符のどちらでもよい
  SELECT 1, 番, 0, line || ' 行目の本文の見出し「## ' || 題 || '」が、DESIGN.md の形の 10 個の見出しと、その別名と、残した「## Do''s and Don''ts」のどれでもない。' FROM 見出し WHERE 名 IS NULL AND 題 <> 'Voice & Content Strategy' AND NOT regexp('^Do[''’]s and Don[''’]ts$', 題)
  UNION ALL SELECT 2, 順, 0, 'DESIGN.md の形の見出し「## ' || 名 || '」がない。' FROM 十 WHERE 名 NOT IN (SELECT 名 FROM あった)
  UNION ALL SELECT 3, 0, 0, '10 個の見出しの順が、DESIGN.md の形の順と違う(' || (SELECT group_concat('## ' || 名, '、' ORDER BY 番) FROM あった) || ')。' WHERE EXISTS (SELECT 1 FROM 並び WHERE 順 < 前) AND EXISTS (SELECT 1 FROM 並び WHERE 前の順 < 前の前)
  UNION ALL SELECT 4, e.id, 0, 'front matter に、Google の仕様のキーにないキー「' || e.key || '」がある。' FROM 設計, json_each(j, '$.front') e WHERE e.key NOT IN ('version', 'name', 'description', 'colors', 'typography', 'rounded', 'spacing', 'components', 'motion', 'omitted')
  UNION ALL SELECT 5, 並, 0, 'front matter の colors.' || 名 || ' の値「' || 値 || '」が、DESIGN.md の形が認める色の書き方でない。' FROM 色
  UNION ALL SELECT 6, r.key, b.key, (r.value ->> '$.line') || ' 行目の規則 ' || (r.value ->> '$.id') || ' の塊が、「- ' || b.value || ':」の行を持たない。' FROM 設計, json_each(j, '$.規則') r, json_each('["出典","重さ","確かめる場所","合格の例","違反の例"]') b WHERE NOT EXISTS (SELECT 1 FROM json_each(r.value, '$.rows') x WHERE x.value = b.value);
CREATE VIEW 出す物(名前, 中身) AS SELECT '合わない点', (SELECT json_group_array(文 ORDER BY 順, 番, 番2) FROM 合わない点);
-- ■ JSONの欄.sql
-- test-cases.mjs が読む JSON の欄の確かめと、止まる文。入力は 種(値: 場所、突き合わせ、提案、計画、仕分け、利用者の呼び名、読むだけ。提案は突き合わせ.json の提案の欄だけを見る)、道(値: ファイルの道)、誤り(値: 読めないときだけ。誤りの符号か文)、中身(読めたときの JSON)
-- 出す物「判定」は {理由: 止まる文の配列(外れがなければ空), 行: 欄「対応」の使える行の番号}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '種') AS 種, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '誤り') AS 誤り, (SELECT 中身 FROM ファイル WHERE 名前 = '中身') AS j;
CREATE TABLE 要る配列(種 TEXT, 欄 TEXT, 文 TEXT);
INSERT INTO 要る配列 VALUES
  ('突き合わせ', '行', 'に、欄「行」か欄「テストケースの修正の提案」の配列がない'),
  ('突き合わせ', 'テストケースの修正の提案', 'に、欄「行」か欄「テストケースの修正の提案」の配列がない'),
  ('提案', 'テストケースの修正の提案', 'に、欄「テストケースの修正の提案」の配列がない'),
  ('計画', '行', 'に、欄「行」の配列がない'),
  ('仕分け', '行', 'に、欄「行」の配列がない'),
  ('利用者の呼び名', '対応', 'に、欄「対応」の配列がない');
CREATE TABLE 全体の外れ AS
  SELECT 道 || ' を JSON として読めない(' || 誤り || ')' AS 文 FROM a WHERE 誤り IS NOT NULL
  UNION ALL SELECT 道 || ' に、欄「テストケースの JSON」の値がない' FROM a
    WHERE 誤り IS NULL AND 種 = '場所' AND NOT (coalesce(json_type(j, '$."テストケースの JSON"'), '') = 'text' AND NOT 空か(j ->> '$."テストケースの JSON"'))
  UNION ALL SELECT DISTINCT a.道 || ' ' || r.文 FROM a JOIN 要る配列 r ON r.種 = a.種
    WHERE a.誤り IS NULL AND coalesce(json_type(a.j, '$."' || r.欄 || '"'), '') <> 'array';
-- 欄「対応」の 1 行は、空でない字の「呼び名」と、空でない字か、空でない字だけの 1 件以上の配列の「役割」を持つ
CREATE TABLE 対応 AS SELECT b.key AS n, b.fullkey AS 道, a.j AS j, a.道 AS ファイル FROM a, json_each(a.j, '$."対応"') b
  WHERE a.種 = '利用者の呼び名' AND NOT EXISTS (SELECT 1 FROM 全体の外れ);
CREATE TABLE 対応の合否 AS SELECT n, ファイル,
  coalesce(json_type(j, 道 || '."呼び名"') = 'text' AND NOT 空か(j ->> (道 || '."呼び名"')), 0)
  AND CASE WHEN coalesce(json_type(j, 道 || '."役割"'), '') = 'array'
    THEN json_array_length(j, 道 || '."役割"') > 0 AND NOT EXISTS (SELECT 1 FROM json_each(j, 道 || '."役割"') x WHERE x.type <> 'text' OR 空か(x.value))
    ELSE coalesce(json_type(j, 道 || '."役割"') = 'text' AND NOT 空か(j ->> (道 || '."役割"')), 0) END AS ok
  FROM 対応;
CREATE VIEW 出す物(名前, 中身) AS SELECT '判定', json_object(
  '理由', json((SELECT json_group_array(文) FROM (
    SELECT 文 FROM 全体の外れ
    UNION ALL SELECT * FROM (SELECT ファイル || ': 対応[' || n || '] の欄「呼び名」か欄「役割」が空か文字列でない' FROM 対応の合否 WHERE NOT ok ORDER BY n)))),
  '行', json((SELECT json_group_array(n) FROM (SELECT n FROM 対応の合否 WHERE ok ORDER BY n))));
-- ■ check-prep-passwords.sql
-- 準備の検査/まとめ.sql/passwords.sql の違反の行を、直せる物(標準出力の行)と、users.env の利用者のパスワードを含む物(中止)に分ける。値は扱わず、変数の名前の行だけを読む
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-prep-passwords.sql users:=<check-users-env の標準出力> first:=<その最初の行> errors:=<準備の検査/まとめ.sql/passwords.sql の標準エラー> dir:=<e2e のフォルダ> usersEnv:=<users.env の道> next:=<確かめを実行できないときの次にすること>
-- 終了: 1 は直せる違反がある。2 は確かめを実行できない。6 は users.env の利用者のパスワードが含まれる
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 値の(n, v) AS SELECT 名前, 値 FROM 値;
CREATE VIEW 利用者(j) AS SELECT CASE WHEN json_valid((SELECT v FROM 値の WHERE n = 'users')) THEN (SELECT v FROM 値の WHERE n = 'users') END;
CREATE VIEW 行(i, l) AS
  WITH RECURSIVE s(i, l, rest) AS (
    SELECT 0, '', (SELECT v FROM 値の WHERE n = 'errors') || char(10)
    UNION ALL SELECT i + 1, substr(rest, 1, instr(rest, char(10)) - 1), substr(rest, instr(rest, char(10)) + 1) FROM s WHERE rest <> '')
  SELECT i, l FROM s WHERE l LIKE 'パスワードの変数 %';
CREATE VIEW 持ち主(i, k) AS
  SELECT i, substr(r, 1, instr(r, '_PASSWORD ') - 1) FROM (SELECT i, substr(l, length('パスワードの変数 E2E_USER_') + 1) AS r FROM 行 WHERE substr(l, 1, length('パスワードの変数 E2E_USER_')) = 'パスワードの変数 E2E_USER_')
  WHERE instr(r, '_PASSWORD ') > 1;
CREATE VIEW 変えられない(k, i) AS
  SELECT k, min(i) FROM 持ち主 WHERE k IN (SELECT u.value FROM 利用者, json_each(利用者.j, '$.users') u) GROUP BY k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', 'パスワードの確かめを実行できない(' || (SELECT v FROM 値の WHERE n = 'first') || ')。', (SELECT v FROM 値の WHERE n = 'next'), 2
    FROM 利用者 WHERE ifnull(json_type(j), 'null') = 'null'
  UNION ALL
  SELECT '利用者', 'users.env の利用者 ' || group_concat(k, '、') || ' のパスワードが、準備情報か準備のファイルの値と同じ字を持つ。',
    'その利用者のパスワードを、' || (SELECT v FROM 値の WHERE n = 'usersEnv') || ' とアプリの両方で変えてから、もう一度依頼する。', 6
    FROM (SELECT k FROM 変えられない ORDER BY i) HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(l) FROM (SELECT l FROM 行 ORDER BY i))
  UNION ALL SELECT '終了', 1;
-- ■ check-users-env.sql
-- 目的: secrets/users.env と secrets/generated.env が、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行をそろえて持つかと、テストケースの JSON の呼び名ごとに利用者がいるかを確かめ、JSON 1 つで出す
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-users-env.sql [--事実 ../../共通/scripts/環境の応答.mjs] 見る:=すべて e2e:=<e2e のフォルダ> [元:=<テストケースの JSON>] [下書き=<準備情報の下書きの JSON>]。追加した利用者のファイルだけを確かめ直すときは 見る:=追加
-- 元: は、assets/共通のスクリプトの値.json が受け取るとしたスキルだけが渡す。下書き= を渡すと、テスト用の環境の形と、起動済みの環境の応答も出す({"users", "shape", "running"})
-- 出すのは、<名前>、役割、呼び名、ファイルの名前、数、除いた利用者の行だけ。ID とパスワードの値は、どこにも出さない
-- 利用者の読み取りと呼び名の引き方は 決まり/まとめ.sql/秘密.sql が持つ。下書き= を渡すときだけ、--事実 で、起動済みの環境の応答を聞く
-- 終了コード: 0 は確かめた(問題は欄 problems に出し、止めない)。5 は、下書きの環境の形が「起動済みのテスト専用の環境を使う」(応答がないときも 5 で running.exitCode が 1)。2 は呼び出しの誤りか確かめられない
-- 先に: まとめ.sql/秘密.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT value, '呼び出しの誤り: 決まり/まとめ.sql/check-users-env.sql の引数が足りない。', '見る:=すべて(か 見る:=追加)と e2e:=<e2e のフォルダ> を渡して実行し直す。' FROM json_each('["見る","e2e"]');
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
-- ■ e2eを動かす-doctor.sql
-- e2e の doctor --json の出力を読む。出力: 読めた、bad(ブラウザの確かめが fail か warn)、cmd(ブラウザを入れる npx のコマンド)
CREATE VIEW 本文 AS SELECT CASE WHEN instr(t, '{') > 0 THEN substr(t, instr(t, '{')) END AS j FROM (SELECT json_extract(中身, '$') AS t FROM 値 WHERE 名前 = 'out');
CREATE VIEW 報告 AS SELECT CASE WHEN json_valid(j) THEN j ELSE '{}' END AS j, coalesce(json_valid(j), 0) AS ok FROM 本文;
CREATE VIEW 項目 AS SELECT c.key AS n, json_extract(c.value, '$.status') AS status, json_extract(c.value, '$.message') AS message
  FROM 報告, json_each(報告.j, '$.checks') AS c WHERE c.type = 'object' AND json_extract(c.value, '$.id') = 'browser';
CREATE VIEW 出力(名前, 値) AS
  SELECT '読めた', CASE WHEN ok THEN 'true' ELSE 'false' END FROM 報告
  UNION ALL SELECT 'bad', CASE WHEN EXISTS(SELECT 1 FROM 項目 WHERE status IN ('fail', 'warn')) THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'cmd', json_quote((SELECT 取り出し(message, 'run "(npx [^"]+)"') FROM 項目 WHERE regexp('run "(npx [^"]+)"', coalesce(message, '')) ORDER BY n LIMIT 1));
-- ■ e2eを動かす-first.sql
-- 標準エラーの最初の空でない行
CREATE VIEW 出力(名前, 値) AS SELECT 'first', json_quote(coalesce((
  WITH RECURSIVE r(rest, line, n) AS (
    SELECT json_extract(中身, '$') || char(10), '', 0 FROM 値 WHERE 名前 = 'err'
    UNION ALL SELECT substr(rest, instr(rest, char(10)) + 1), substr(rest, 1, instr(rest, char(10)) - 1), n + 1 FROM r WHERE rest <> '')
  SELECT line FROM r WHERE line <> '' ORDER BY n LIMIT 1), '出力なし'));
-- ■ e2eを動かす-route.sql
-- 準備情報の下書き(login、stop)か、追加する利用者とデータの決定(ask)から、行き先を決める値を読む
CREATE VIEW d AS SELECT 中身 AS j FROM 値 WHERE 名前 = 'data';
-- 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける
CREATE VIEW 出力(名前, 値) AS
  SELECT 'cannot', CAST((SELECT count(*) FROM d, json_each(d.j, '$."追加するもの"') AS x WHERE x.type = 'object' AND json_extract(x.value, '$."手段"') = '追加できない') AS TEXT)
  UNION ALL SELECT 'eachRun', CASE WHEN (SELECT json_extract(j, '$.categories."環境".shape.shape.value') FROM d) = '実行のたびに立てて止める' THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'canAdd', CASE WHEN substr(coalesce((SELECT json_extract(j, '$.categories."アカウント".addMethod.value') FROM d), ''), 1, 8) = '追加できない: '
    OR coalesce((SELECT json_extract(j, '$.categories."アカウント".addMethod.value') FROM d), '') GLOB '足せない: *' THEN 'false' ELSE 'true' END;
-- ■ e2eを動かす-users.sql
-- check-users-env の出力の利用者の数
CREATE VIEW 出力(名前, 値) AS SELECT 'users', CAST((SELECT count(*) FROM 値, json_each(json_extract(値.中身, '$'), '$.users') WHERE 名前 = 'out') AS TEXT);
-- ■ front matterの読めない行.sql
-- 目的: design-md-parse.mjs が読んだ front matter の行に読めない行があるかと、そのときに投げる文を決める
-- 引数: 行:=<読んだ順の [{"番号": 行の番号の字, "文": 行の字, "分けた": 「キー: 値」に分けられたか, "並び": 「- 」で始まるか, "読み残し": 読み終えたあとに残ったか}] の JSON>
-- 出す物: 「文」= 投げる文。読めない行がないときは null
-- 読めない行は、読み残した行と、対応の中でキーと値に分けられないか「- 」で始まる行。最初の 1 行だけを出す
-- 字は -> で JSON の字のまま取り出してつなぐ。->> で取り出すと、NUL の後ろが切れ、片方だけのサロゲートが別の字になるため
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 読めない行(順, 文) AS
  SELECT j.key, '"front matter の ' || (j.value ->> '$."番号"') || ' 行目「' || substr(f.中身 -> ('$[' || j.key || ']."文"'), 2, length(f.中身 -> ('$[' || j.key || ']."文"')) - 2) || '」を読めない"'
  FROM ファイル f, json_each(f.中身) j
  WHERE f.名前 = '行' AND (j.value ->> '$."読み残し"' OR NOT (j.value ->> '$."分けた"') OR j.value ->> '$."並び"');
CREATE VIEW 出す物(名前, 中身) AS SELECT '文', coalesce((SELECT 文 FROM 読めない行 ORDER BY 順 LIMIT 1), 'null');
-- ■ make-result-folder.sql
-- 結果のフォルダと、直下の .gitignore(中身は * の 1 行)を作る。中身が同じなら書き直さない。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/make-result-folder.sql フォルダ:=<結果のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '') AS dir;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '結果のフォルダが渡されていない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-result-folder.sql" フォルダ:="<結果のフォルダ>" の形で、もう一度実行する。', 2 FROM v
  WHERE dir = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('フォルダ', 'スキルのフォルダ'));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN 全文(dir || '/.gitignore') IS '*' || char(10) THEN '[]' ELSE json_array(json_object('先', dir || '/.gitignore', '中身', '*' || char(10))) END FROM v
  UNION ALL SELECT '書けない', json_object('理由', '結果のフォルダ ' || dir || ' を作れない({先})。', '次', 'フォルダの権限を確かめてから、もう一度依頼する。') FROM v
  UNION ALL SELECT '表示', json_array(json_object('結果のフォルダ', dir) || '') FROM v;
-- ■ run-checks.sql
-- run-checks の行(決まり/e2eを動かす.json)が使う計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- 案 があるときは、書くファイルがあるか(write)と project。pkg があるときは、実行する scripts の名前(names)。
-- out(と err、notrun)があるときは、標準出力か標準エラーが 1 MiB を超えたか(over。超えたときは、移す前の spawnSync の既定の上限と同じく失敗にする)と、空でない行の最後の 20 行(tail)
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW 超え(x) AS SELECT EXISTS (SELECT 1 FROM v WHERE 名 IN ('out', 'err') AND length(CAST(j ->> '$' AS BLOB)) > 1048576);
CREATE VIEW 全部(t) AS SELECT ifnull((SELECT j ->> '$' FROM v WHERE 名 = 'out'), '') || ifnull((SELECT j ->> '$' FROM v WHERE 名 = 'err'), '')
  || CASE WHEN (SELECT x FROM 超え) THEN 'spawnSync npm ENOBUFS' ELSE ifnull((SELECT j ->> '$' FROM v WHERE 名 = 'notrun'), '') END;
-- 改行で分ける。JSON の字にしてから区切りに変える(字の \ は、いったん別の字にする)
CREATE VIEW 行(i, l) AS SELECT e.key, rtrim(e.value, char(13)) FROM 全部, json_each('[' || replace(replace(replace(json_quote(t), '\\', char(1)), '\n', '","'), char(1), '\\') || ']') e;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'write', CASE WHEN EXISTS (SELECT 1 FROM json_each(j, '$.files') f WHERE f.value ->> '$.status' = '書く') THEN 'true' ELSE 'false' END FROM v WHERE 名 = '案';
INSERT INTO 出力 SELECT 'project', json_quote(j ->> '$.project') FROM v WHERE 名 = '案';
INSERT INTO 出力 SELECT 'names', (SELECT json_group_array(value ORDER BY key) FROM json_each('["build","typecheck","test"]') WHERE json_type(v.j, '$.scripts.' || value) = 'text') FROM v WHERE 名 = 'pkg';
INSERT INTO 出力 SELECT 'over', CASE WHEN x THEN 'true' ELSE 'false' END FROM 超え WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'out');
INSERT INTO 出力 SELECT 'tail', json_quote(ifnull((SELECT group_concat(l, ' / ' ORDER BY i) FROM (SELECT i, l FROM 行 WHERE l REGEXP '\S' ORDER BY i DESC LIMIT 20)), '')) WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'out');
-- ■ show-prep-result.sql
-- 目的: step 6-4 の「準備の検査の結果」の表示を、手順の進め方の値と、info/準備情報.json から作る。表示の行の決まりは assets/手順の進め方/結果の表示.md
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-prep-result.sql "一時:=<一時フォルダのパス>" ["<値の名前>:=<値>"]...(後ろの引数は、手順の進め方の値に無い、実行者が持つ値を渡す。値が [ か { で始まるときは JSON として読む。値のファイルは書き換えない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 場所 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE VIEW 渡した値 AS SELECT 名前 AS k, 値 AS s, substr(値, 1, 1) IN ('[', '{') AS 解く FROM 値 WHERE 名前 NOT IN ('一時', 'スキルのフォルダ', '余り');
CREATE VIEW 元の字 AS SELECT 全文(tmp || '/手順の進め方の値.json') AS s FROM 場所;
CREATE VIEW 元 AS SELECT CASE WHEN json_valid(s) THEN json(s) END AS j FROM 元の字;
CREATE VIEW 項(k, j) AS
  SELECT e.key, CASE e.type WHEN 'text' THEN json_quote(e.value) WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN 'null' ELSE e.value END
    FROM 元, json_each(元.j) e WHERE e.key NOT IN (SELECT k FROM 渡した値)
  UNION ALL SELECT k, CASE WHEN 解く AND json_valid(s) THEN json(s) ELSE json_quote(s) END FROM 渡した値;
CREATE VIEW 全 AS SELECT json_group_object(k, json(j)) AS v FROM 項;
CREATE VIEW 要 AS SELECT v, v ->> 'アプリのリポジトリのパス' AS repo, v ->> '準備の検査のコマンドの終了コード' AS checks,
  ifnull(v ->> 'e2e', rtrim(v ->> 'アプリのリポジトリのパス', '/') || '/e2e') AS e2e FROM 全;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT * FROM (
    SELECT '引数' AS a, 'show-prep-result.mjs の引数が足りない' AS b, '"一時:=<一時フォルダのパス>" を渡して、もう一度実行する。' AS c, 2 AS d FROM 場所 WHERE ifnull(tmp, '') = ''
    UNION ALL SELECT '値', tmp || '/手順の進め方の値.json を読めない', '手順の進め方の next.mjs を step 6-1 まで実行してから、もう一度実行する。', 2 FROM 場所, 元 WHERE ifnull(tmp, '') <> '' AND j IS NULL
    UNION ALL SELECT '引数', '引数 ' || 値 || ' を読めない', '<値の名前>:=<値> の形で渡す。', 2 FROM 値 WHERE 名前 = '余り'
    UNION ALL SELECT '引数', k || ' の値が [ か { で始まるのに、JSON として読めない', '"' || k || ':=<JSON>" の形で渡し直す。', 2 FROM 渡した値 WHERE 解く AND NOT json_valid(s)
    UNION ALL SELECT '値', '手順の進め方の値に、アプリのリポジトリのパスか、準備の検査のコマンドの終了コードがない', '手順の進め方の next.mjs で step 6-1 を実行してから、もう一度実行する。', 2 FROM 要, 元 WHERE 元.j IS NOT NULL AND (ifnull(repo, '') = '' OR ifnull(checks, '') = '')
  );
-- 値が配列なら要素、ほかの空でない値は 1 件の並びとして読む欄
CREATE VIEW 並びの元(組, j, t) AS
  SELECT '確かめ', v -> '$."準備の検査のコマンドの終了コード"."checks"', json_type(v, '$."準備の検査のコマンドの終了コード"."checks"') FROM 全
  UNION ALL SELECT '部品', 準備 -> '$."プロジェクトが持つ部品"', json_type(準備, '$."プロジェクトが持つ部品"') FROM (SELECT CASE WHEN json_valid(s) THEN s ELSE '{}' END AS 準備 FROM (SELECT 全文(e2e || '/info/準備情報.json') AS s FROM 要))
  UNION ALL SELECT '雛形', v -> '$."雛形から書いた準備のファイルの結果"."templateNewer"', json_type(v, '$."雛形から書いた準備のファイルの結果"."templateNewer"') FROM 全
  UNION ALL SELECT '除いた', v -> '$."利用者の確かめの結果"."excluded"', json_type(v, '$."利用者の確かめの結果"."excluded"') FROM 全
  UNION ALL SELECT '直し', v -> '$."利用者の確かめの結果"."problems"', json_type(v, '$."利用者の確かめの結果"."problems"') FROM 全
  UNION ALL SELECT '呼び名', v -> '$."利用者の確かめの結果"."roleMapLines"', json_type(v, '$."利用者の確かめの結果"."roleMapLines"') FROM 全
  UNION ALL SELECT '手順', v -> '$."前の形の一式の移す手順"."移す手順"', json_type(v, '$."前の形の一式の移す手順"."移す手順"') FROM 全
  UNION ALL SELECT '伏せ', v -> '$."伏せ漏れ"', json_type(v, '$."伏せ漏れ"') FROM 全;
CREATE VIEW 並び(組, i, s, j) AS
  SELECT b.組, CAST(e.key AS INTEGER), CASE e.type WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE e.value END, CASE WHEN e.type = 'object' THEN e.value END
    FROM 並びの元 b, json_each(b.j) e WHERE b.t = 'array'
  UNION ALL SELECT 組, 0, j ->> '$', CASE WHEN t = 'object' THEN j END FROM 並びの元 WHERE t = 'object' OR (t = 'text' AND j ->> '$' <> '') OR t = 'true' OR (t IN ('integer', 'real') AND j ->> '$' <> 0);
-- 書いたファイルとフォルダは、「書く先の比べた結果」で「この実行で書いた」と書かれたパス。SKILL.md の step が書いたパスは、「書く先の比べた結果に加える」で受ける
CREATE VIEW 比べた(p, 順, 印) AS
  SELECT e.key, e.id, CASE e.type WHEN 'object' THEN ifnull(e.value ->> 'この実行で書いた', 0) NOT IN (0, '') ELSE 0 END FROM 全, json_each(全.v, '$."書く先の比べた結果"') e;
CREATE VIEW 加える(p, 順, 印) AS
  SELECT e.key, e.id, e.value = 'この実行で書いた' FROM 全, json_each(全.v, '$."書く先の比べた結果に加える"') e;
CREATE VIEW 書いた(組, 順, p) AS
  SELECT 0, 順, p FROM 比べた WHERE 印 OR p IN (SELECT p FROM 加える WHERE 印)
  UNION ALL SELECT 1, 順, p FROM 加える WHERE 印 AND p NOT IN (SELECT p FROM 比べた);
CREATE VIEW 雛形の行(i, n, s) AS SELECT x.i, CAST(l.key AS INTEGER), l.value FROM 並び x, json_each(x.j, '$."lines"') l WHERE x.組 = '雛形';
CREATE VIEW 除いた(i, 全部, 後) AS SELECT i, s, CASE WHEN instr(s, '除いた利用者: ') > 0 THEN substr(s, instr(s, '除いた利用者: ') + length('除いた利用者: ')) END FROM 並び WHERE 組 = '除いた';
CREATE VIEW 除いた分け AS SELECT *, instr(substr(後, 2), '。足りない行: ') AS n FROM 除いた;
CREATE VIEW 除いた行(i, 名, 足りない) AS
  SELECT i, CASE WHEN n > 0 AND length(substr(後, n + 1 + length('。足りない行: '))) > 0 THEN substr(後, 1, n) ELSE 全部 END,
    CASE WHEN n > 0 AND length(substr(後, n + 1 + length('。足りない行: '))) > 0 THEN substr(後, n + 1 + length('。足りない行: ')) ELSE '足りない行' END
  FROM 除いた分け;
CREATE VIEW 古い名前(f) AS SELECT value ->> 'from' FROM 場所, json_each(全文(skill || '/assets/e2e-layout.json'), '$."renamed"');
CREATE VIEW 注記 AS SELECT j ->> '名前を変えたファイルの移す手順の注記' AS 名前を変えた, j ->> '前の形のファイルの移す手順の注記' AS 前の形, j ->> '工程と元のJSONを受け取る' AS 工程を受け取る FROM (SELECT 全文(skill || '/assets/共通のスクリプトの値.json') AS j FROM 場所);
CREATE VIEW 手順の字(i, 文) AS
  SELECT i, CASE WHEN substr(s, 1, 5) = '移す手順:' THEN ltrim(substr(s, 6), char(32, 9, 10, 13, 12288)) ELSE s END FROM 並び WHERE 組 = '手順';
CREATE VIEW 手順の行(i, 文, 古い) AS SELECT i, 文, substr(文, 1, instr(文 || ' を ', ' を ') - 1) IN (SELECT f FROM 古い名前) FROM 手順の字;
-- 保留にした行は、テストデータの計画の欄「保留にした行」から出す。工程が決まらないときと、工程を受け取らないスキルは、出さない
CREATE VIEW 工程 AS SELECT ifnull(nullif(v ->> '工程', ''), CASE WHEN json_valid(t) THEN t ->> '工程' END) AS 名 FROM 全, (SELECT 全文(tmp || '/調べた結果.json') AS t FROM 場所);
CREATE VIEW 計画 AS SELECT CASE WHEN json_valid(s) THEN s ELSE '{}' END AS j FROM (SELECT 全文(e2e || '/cases/' || 名 || '/テストデータの計画.json') AS s FROM 要, 工程, 注記 WHERE 工程を受け取る AND 名 <> '');
CREATE VIEW 保留の元(i, id, 理由) AS SELECT CAST(e.key AS INTEGER), 刈る(e.value ->> 'ID'), 刈る(e.value ->> '理由') FROM 計画, json_each(計画.j, '$."保留にした行"') e
  WHERE e.type = 'object' AND json_type(e.value, '$."ID"') = 'text' AND json_type(e.value, '$."理由"') = 'text';
CREATE VIEW 保留(i, id, 理由) AS SELECT i, id, 理由 FROM 保留の元 a WHERE id <> '' AND 理由 <> '' AND i = (SELECT min(i) FROM 保留の元 b WHERE b.id = a.id AND b.理由 <> '');
CREATE VIEW 行(a, i, j, s) AS
  SELECT 0, 0, 0, '準備の検査の結果'
  UNION ALL SELECT 1, 0, 0, '- 書いたファイルとフォルダ: ' || ifnull((SELECT group_concat(p, '、' ORDER BY 組, 順) FROM 書いた), 'なし')
  UNION ALL SELECT 2, 0, 0, '- 準備の検査: ' || ifnull((SELECT group_concat(ifnull(j ->> 'name', 'undefined') || ' ' || ifnull(j ->> 'exitCode', CASE json_type(j, '$.exitCode') WHEN 'null' THEN 'null' ELSE 'undefined' END), '、' ORDER BY i) FROM 並び WHERE 組 = '確かめ'), '')
  UNION ALL SELECT 3, i, 0, '- プロジェクトが持つ部品: ' || ifnull(j ->> 'file', 'undefined') || '(雛形 ' || ifnull(j ->> 'template', 'undefined') || ' ' || ifnull(j ->> 'version', 'undefined') || '。' || ifnull(j ->> 'wrote', 'undefined') || '。最後に確かめた結果: ' || ifnull(j ->> 'lastCheck', 'undefined') || ')' FROM 並び WHERE 組 = '部品'
  UNION ALL SELECT 4, x.i, 0, '- 雛形の直す提案: ' || CASE WHEN substr(h, 1, 7) = '雛形が新しい:' THEN ltrim(substr(h, 8), char(32, 9, 10, 13, 12288)) ELSE h END
      || '(このスキルは上書きしない。+ の行を、改造を残して入れる提案: + ' || (SELECT count(*) FROM 雛形の行 l WHERE l.i = x.i AND l.n > 0 AND substr(l.s, 1, 1) = '+') || ' 行、- ' || (SELECT count(*) FROM 雛形の行 l WHERE l.i = x.i AND l.n > 0 AND substr(l.s, 1, 1) = '-') || ' 行)'
    FROM (SELECT i, ifnull((SELECT s FROM 雛形の行 l WHERE l.i = y.i AND l.n = 0), ifnull(j ->> 'file', '')) AS h FROM 並び y WHERE 組 = '雛形') x
  UNION ALL SELECT 5, 0, CAST(l.key AS INTEGER), '- プロジェクトが用意するもの: ' || ltrim(substr(l.value, length('用意してもらうもの:') + 1), char(32, 9, 13, 12288)) || '(スキルでは越えられないので、ユーザーが用意してから、このスキルをもう一度呼ぶ)'
    FROM 全, json_each(分ける(v ->> '利用者の追加の仕方の返り値', '\n')) l
    WHERE substr(l.value, 1, length('用意してもらうもの:')) = '用意してもらうもの:' AND EXISTS(SELECT 1 FROM 全, json_each(分ける(v ->> '利用者の追加の仕方の返り値', '\n')) m WHERE substr(m.value, 1, length('結果: 越えられない')) = '結果: 越えられない')
  UNION ALL SELECT 6, i, 0, '- 除いた利用者: ' || 名 || '(3 行がそろわないので、このスキルは使わない。ユーザーが、' || e2e || '/secrets/users.env に、' || 足りない || 'を追加し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする。値は、このスキルに見せない)' FROM 除いた行, 要
  UNION ALL SELECT 7, o, i, '- users.env の直し方: ' || prob || '(ユーザーが、' || e2e || '/secrets/users.env を、利用者ごとに E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行の形に直し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする)'
    FROM (SELECT 0 AS o, 0 AS i, 'secrets/users.env がない' AS prob FROM 全 WHERE v ->> '$."利用者の確かめの結果"."usersFile"' = 'ない' UNION ALL SELECT 1, i, s FROM 並び WHERE 組 = '直し'), 要
  UNION ALL SELECT 8, i, 0, '- 移す手順: ' || 文 || '(' || 名前を変えた || ')' FROM 手順の行, 注記, 全 WHERE 古い AND v ->> '$."前の形の一式の移す手順"."古い名前のファイル"' = 'ある'
  UNION ALL SELECT 9, i, 0, '- 移す手順: ' || 文 || '(' || 前の形 || ')' FROM 手順の行, 注記, 全 WHERE NOT 古い AND v ->> '$."前の形の一式の移す手順"."前の形の一式"' = 'ある'
  UNION ALL SELECT 10, 0, 0, '- 前のパスワードのファイル: リポジトリの外に置いた前のパスワードのファイル(1 行に 1 つ `E2E_USER_<名前>_PASSWORD=<値>`)があるときは、ユーザーが、利用者ごとに `_ID`、`_ROLE`、`_PASSWORD` の 3 行の形に書き直して ' || e2e || '/secrets/users.env に置く(このスキルは、そのファイルを読まず、動かさない)' FROM 全, 要 WHERE 全.v ->> '$."前の形の一式の移す手順"."前の形の一式"' = 'ある'
  UNION ALL SELECT 11, i, 0, '- 呼び名の対応が無い: ' || s || '(ユーザーが、' || e2e || '/info/利用者の呼び名.json の欄「対応」に、この行を追加してから、このスキルをもう一度呼ぶ。このファイルはプロジェクトが持つので、このスキルは書かない)' FROM 並び, 要 WHERE 組 = '呼び名'
  UNION ALL SELECT 12, i, 0, '- 保留にした行: ' || id || '(' || 理由 || ')' FROM 保留
  UNION ALL SELECT 13, i, 0, '- 伏せ漏れ: ' || CASE WHEN substr(s, 1, 5) = '伏せ漏れ:' THEN ltrim(substr(s, 6), char(32, 9, 10, 13, 12288)) ELSE s END FROM 並び WHERE 組 = '伏せ'
  UNION ALL SELECT 14, 0, 0, '- 次に使うスキル: テストケースの JSON ができたら、テストケースの JSON のパスとアプリのリポジトリのパス ' || repo || ' を添えて、setting-up-e2e-test-data を呼ぶ(場所のファイル、テストデータの計画、突き合わせ、行ごとの準備の確かめを作り、準備情報に requiredData と caseScreens の行を追加して、E2E テスト準備情報を作り直す)' FROM 要;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i, j) FROM 行));
-- ■ この実行で書いたファイルを読む.sql
-- 目的: この実行で書いたファイルの一覧の JSON が、空でない字の配列の形に合わないか JSON でないときに、write-prep-templates.mjs の readWritten を止めるかを決める
-- 入力: 値「形」(この実行で書いたファイル.schema.json の道)、「中身」(一覧の JSON の字。読めないときと JSON でないときは null の 4 字。先頭の BOM は除かないので、BOM を持つ一覧も null)。readWritten が流し、問題の理由と直し方を 2 行で出して、その終了コードで止まる。理由と直し方の {一覧} は、readWritten が一覧の道に置き換える
-- 出す物: 「確かめられない」は、形のファイルを読めないときの文(ほかは null)。readWritten は、この文の Error を投げる
-- 終了: 2 は一覧の JSON が形に合わない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('形'), ('中身');
CREATE TABLE 結果 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), NULL, (SELECT 値 FROM 値 WHERE 名前 = '中身')) AS 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '一覧の JSON', '{一覧} が、この実行で書いたファイルのパスの配列の JSON でない。', '{一覧} を消してから、もう一度依頼する。', 2 FROM 結果 WHERE 外れ ->> '$.code' = 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '確かめられない', json_quote(CASE WHEN 外れ ->> '$.code' = 2 THEN 外れ ->> '$.lines[0]' END) FROM 結果;
-- ■ シナリオの事実.sql
-- ../shared/まとめ.sql/シナリオ.sql が読む 中身 と 事実 を作る。呼ぶ決まりは「-- 先に:」で、この決まりと ../shared/まとめ.sql/シナリオ.sql をこの順に並べる
-- 対象は ファイル「元」。ほかの名前のときは、先の決まりが 表「呼び」に名前を入れる。形の外れ(<名前>の外れ)があるか、対象がないときは、中身を {} にする(形が合わない JSON には、形で書けない決まりを掛けない)
CREATE TABLE IF NOT EXISTS 呼び(名 TEXT);
CREATE VIEW 呼び名 AS SELECT ifnull((SELECT 名 FROM 呼び), '元') AS 名;
CREATE TABLE 元中身 AS SELECT CASE WHEN json_array_length(ifnull((SELECT 中身 FROM ファイル WHERE 名前 = 名 || 'の外れ'), '[]')) > 0 THEN '{}' ELSE ifnull((SELECT 中身 FROM ファイル WHERE 名前 = 名), '{}') END AS j FROM 呼び名;
INSERT INTO ファイル SELECT '中身', '(事実)', j FROM 元中身;
-- 識別(shared/確かめる.mjs の assignIdentities と同じ値)
CREATE TABLE 識元(表, 種類, 欄, p);
INSERT INTO 識元 VALUES ('場面', 'シナリオ', '名前,業務,種類', '$."シナリオ"'), ('流れ', '流れ', '流れ,出典', '$."数えた流れ"'), ('網羅', '網羅', '種類,確かめるべきもの', '$."節"."網羅"'),
  ('足りない', '足りない箇所', '種類,名前', '$."節"."足りない箇所"'), ('指摘', '指摘', 'ファイル,引用,種類', '$."節"."業務の資料への指摘"'), ('仮', '仮', 'テストベースのどこが読めなかったか', '$."節"."仮に決めた点"'),
  ('候補', '候補', '名前,出典', '$."節"."読んだ範囲"."候補"');
CREATE TABLE 識 AS SELECT 表, i, 指紋(種類, 鍵の字, row_number() OVER (PARTITION BY 表, 鍵の字 ORDER BY i) - 1) AS id FROM (
  SELECT t.表, t.種類, x.key AS i, 鍵(CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END, t.欄, '引用') AS 鍵の字
  FROM 識元 t, 元中身 d, json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x);
-- 出典のファイルが、詳細設計の資料と業務の資料の一覧(ファイルかフォルダ)に当たるか。結合のシナリオだけで見る
CREATE TABLE 一覧の道 AS SELECT k.k AS 側, ifnull(実体(つなぐ(r.根, 字(e.value))), つなぐ(r.根, 字(e.value))) AS 道
  FROM 元中身 d, (SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.') AS 根) r, (SELECT '詳' AS k, '$."詳細設計の資料"' AS p UNION ALL SELECT '業', '$."業務の資料"') k,
  json_each(CASE WHEN json_type(d.j, k.p) = 'array' THEN d.j -> k.p ELSE '[]' END) e;
CREATE TABLE 出典の道 AS SELECT s.key AS i, ifnull(実体(つなぐ(r.根, o.value ->> '$."ファイル"')), つなぐ(r.根, o.value ->> '$."ファイル"')) AS 道
  FROM 元中身 d, (SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.') AS 根) r, json_each(CASE WHEN json_type(d.j, '$."シナリオ"') = 'array' THEN d.j -> '$."シナリオ"' ELSE '[]' END) s,
  json_each(CASE WHEN s.type = 'object' AND json_type(s.value, '$."出典"') = 'array' THEN s.value -> '$."出典"' ELSE '[]' END) o
  WHERE d.j ->> '$."工程"' = '結合' AND o.type = 'object' AND json_type(o.value, '$."ファイル"') = 'text';
CREATE TABLE 出典の当たり AS SELECT f.i, f.道, EXISTS (SELECT 1 FROM 一覧の道 b WHERE b.側 = '詳' AND (f.道 = b.道 OR substr(f.道, 1, length(rtrim(b.道, '/')) + 1) = rtrim(b.道, '/') || '/')) AS 詳,
  EXISTS (SELECT 1 FROM 一覧の道 b WHERE b.側 = '業' AND (f.道 = b.道 OR substr(f.道, 1, length(rtrim(b.道, '/')) + 1) = rtrim(b.道, '/') || '/')) AS 業 FROM 出典の道 f;
-- テストの決めごとの、工程の行
CREATE TABLE 決めごとの元 AS SELECT 読み解く(全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/テストの決めごと.json')) AS j;
INSERT INTO ファイル SELECT '事実', '(事実)', json_object('工程の欄', json(CASE WHEN (SELECT 値 FROM 値 WHERE 名前 = '工程の欄') = '0' THEN 'false' ELSE 'true' END),
  '出典', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN d.j ->> '$."工程"' = '結合' THEN json_object('詳', json(CASE WHEN EXISTS (SELECT 1 FROM 出典の当たり a WHERE a.i = s.key AND a.詳) THEN 'true' ELSE 'false' END),
      '業', json(CASE WHEN EXISTS (SELECT 1 FROM 出典の当たり a WHERE a.i = s.key AND a.業 AND NOT a.詳) THEN 'true' ELSE 'false' END)) ELSE '{}' END AS v
    FROM json_each(CASE WHEN json_type(d.j, '$."シナリオ"') = 'array' THEN d.j -> '$."シナリオ"' ELSE '[]' END) s ORDER BY s.key))),
  '決めごと', json((SELECT CASE WHEN e.type IN ('array', 'object') THEN e.value END FROM 決めごとの元 k, json_each(k.j) e WHERE e.key = d.j ->> '$."工程"')),
  '場面', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '場面' ORDER BY i))),
  '流れ', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '流れ' ORDER BY i))),
  '網羅', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '網羅' ORDER BY i))),
  '足りない', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '足りない' ORDER BY i))),
  '指摘', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '指摘' ORDER BY i))),
  '仮', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '仮' ORDER BY i))),
  '候補', json((SELECT json_group_array(id) FROM (SELECT id FROM 識 WHERE 表 = '候補' ORDER BY i)))) FROM 元中身 d;
-- ■ シナリオの外れの行.sql
-- ../shared/まとめ.sql/シナリオ.sql のあとに並べる。シナリオの外れの行(形の外れがあるときは形の外れだけ)を、ビュー「シの文」(順, 行)にする
CREATE VIEW シの文(順, 行) AS SELECT row_number() OVER (ORDER BY g, a, i, b, c), 行 FROM (
  SELECT 0 AS g, e.key AS a, 0 AS i, 0 AS b, 0 AS c, substr(e.value, length('中身 の ') + 1) || '。直し方: ' || CASE WHEN e.value GLOB '*: 必須の欄がない' THEN '欄を追加する' WHEN e.value GLOB '*: 形にない欄がある' THEN '欄を消す(欄の名前が形と合うかも確かめる)'
      WHEN e.value GLOB '*: 値が空' OR e.value GLOB '*: 文字列が * 文字未満' THEN '値を直す(空にしない)' WHEN e.value GLOB '*: 配列の要素が * 件未満' THEN '要素を追加する' ELSE '値を直す' END AS 行
    FROM 呼び名 n, ファイル f, json_each(f.中身) e WHERE f.名前 = n.名 || 'の外れ'
  UNION ALL SELECT 1, a, i, b, c, 文 FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 呼び名 n, ファイル f WHERE f.名前 = n.名 || 'の外れ' AND json_array_length(f.中身) > 0));
-- ■ シナリオの確かめ.sql
-- 先に: まとめ.sql/シナリオの事実.sql
-- 先に: ../shared/まとめ.sql/シナリオ.sql
-- 先に: まとめ.sql/シナリオの外れの行.sql
-- シナリオの JSON の確かめ(形と、形で書けない決まり)。何も書かない
-- 呼び方: 書き出す.mjs 決まり/まとめ.sql/シナリオの確かめ.sql --確かめ "元=../references/シナリオの JSON の形.schema.json:決まり/まとめ.sql/形だけ.sql" 元=<シナリオの JSON> [作業:=<資料の相対パスを解くフォルダ>]
-- 終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<シナリオの JSON のパス> [作業:=<引用の基準のフォルダ>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, p.値, p.値 || ' を JSON として読めない(' || CASE WHEN e.値 GLOB 'E[A-Z]*: *' THEN substr(e.値, 1, instr(e.値, ':') - 1) ELSE e.値 END || ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 値 e, 値 p WHERE e.名前 = '元の誤り' AND p.名前 = '元のパス'
  UNION ALL SELECT 3, 'テストの決めごと', 'スキルの assets/テストの決めごと.json を読めない', 'スキルを入れ直してから、もう一度実行する', 2 FROM 決めごとの元 WHERE j IS NULL
  UNION ALL SELECT 4, '元', 'シナリオの JSON の形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(行, char(10) ORDER BY 順), '上の行の箇所を直してから、もう一度実行する', 1 FROM シの文 HAVING count(*) > 0
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || (SELECT 値 FROM 値 WHERE 名前 = '元のパス'))
  UNION ALL SELECT '行', (SELECT json_group_array(行) FROM (SELECT 行 FROM シの文 ORDER BY 順));
-- ■ 一覧の版.sql
-- 崩れの一覧の版の字を作る。版は一覧の字の sha256(16 進 64 桁)。parse-reply.js の breakListVersion が、欄「組み込み」を除いた一覧の字を渡して、judgeSync で動かす
-- 値「一覧」は、欄を除いた一覧の JSON の字。出す物の 版 は、版の字
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('一覧');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '版', json_quote(sha256(値)) FROM 値 WHERE 名前 = '一覧';
-- ■ 上書きの止まり.sql
-- 目的: write-prep-templates.mjs の判定。比べた行の状態、雛形の版が新しいか、この実行の前からあり中身が違うファイルを --yes がないときに書かずに止めるか、比べる子と書く子の終了コードで止めるかを決める
-- 入力「比べ」は、呼び出しごとに次のどれか 1 つの欄を持つ
--   状態の事実: {前: 書く先があるか, 持つ: プロジェクトが持つファイルか, 同じ: 今の中身と書く中身が同じか}。出す物「状態」は {状態: ない か 同じ か 違う, 添え: 行の末尾の添え書き}
--   版の事実: {今: 雛形の版を . で分けた配列, 書いた: ファイルの頭の版を . で分けた配列}。出す物「新しい」は、雛形の版が新しいとき 1
--   上書き可(--yes があるか)と 行: 雛形と比べた順の [{状態, 書いた: この実行で書いたファイルの一覧にあるか}]。問題の理由の {パス} を、呼ぶ側が場所の番号の行のパスに置き換えて出す。build-preparation-info.mjs の --write と --redraft も流し、行の頭の語を「頭」で渡す(ないときは「上書き」)
--   子: {段: 比べる か 書く, 終了コード(起動できないときとシグナルのときは null)}。理由と直し方の {一行}(子の出力の 1 行目)、{パス}、{先}(e2e のフォルダ)は呼ぶ側が置き換える
-- 終了: 2 は子が比べられないか書けない。4 は --yes がなく書かない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('比べ');
CREATE VIEW 事実 AS SELECT 中身 FROM ファイル WHERE 名前 = '比べ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT * FROM (
    SELECT e.key, coalesce(中身 ->> '$."頭"', '上書き') || ': {パス}', '', 4 FROM 事実, json_each(中身, '$."行"') e
    WHERE NOT (中身 ->> '$."上書き可"') AND e.value ->> '$."状態"' = '違う' AND NOT (e.value ->> '$."書いた"')
    ORDER BY e.key)
  UNION ALL
  SELECT '子',
    CASE 中身 ->> '$."子"."段"' WHEN '比べる' THEN '準備のファイルを雛形と比べられない({一行})。' ELSE '準備のファイル {パス} を雛形から書けない({一行})。' END,
    CASE 中身 ->> '$."子"."段"' WHEN '比べる' THEN '{先} を読めるかと、' ELSE '{先} に書けるかと、' END || 'スキルのフォルダに assets/ の雛形があるかを確かめてから、もう一度依頼する。',
    2
  FROM 事実 WHERE 中身 -> '$."子"' IS NOT NULL AND 中身 ->> '$."子"."終了コード"' IS NOT 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '状態', json_object(
    '状態', CASE WHEN NOT (中身 ->> '$."状態の事実"."前"') THEN 'ない' WHEN 中身 ->> '$."状態の事実"."持つ"' OR 中身 ->> '$."状態の事実"."同じ"' THEN '同じ' ELSE '違う' END,
    '添え', CASE WHEN 中身 ->> '$."状態の事実"."持つ"' AND 中身 ->> '$."状態の事実"."前"' THEN '(プロジェクトが持つ。書かない)' ELSE '' END)
  FROM 事実 WHERE 中身 -> '$."状態の事実"' IS NOT NULL
  UNION ALL
  -- 版は字のままでは 1.10.0 が 1.9.0 より古くなるので、数の組で比べる
  SELECT '新しい', json_quote(
    (CAST(中身 ->> '$."版の事実"."今"[0]' AS REAL), CAST(中身 ->> '$."版の事実"."今"[1]' AS REAL), CAST(中身 ->> '$."版の事実"."今"[2]' AS REAL))
    > (CAST(中身 ->> '$."版の事実"."書いた"[0]' AS REAL), CAST(中身 ->> '$."版の事実"."書いた"[1]' AS REAL), CAST(中身 ->> '$."版の事実"."書いた"[2]' AS REAL)))
  FROM 事実 WHERE 中身 -> '$."版の事実"' IS NOT NULL;
-- ■ 上限の差.sql
-- 入力の上限(maxlength、minlength、max、min、pattern)の指定を読み取り、直しで増えた指定と、その値の根拠にできない理由を出す。ほかの決まりが「-- 先に:」で読む
-- 使い方: 表「上限の対」(p, b, a)に直す前と直した後の文を入れると、ビュー「増えた上限」(p, at, name, value)に、後の文にだけ残る指定が出る。表「根拠の確かめ」(e=根拠の JSON, v=値, project)に入れると、欄「理由」に、根拠にできない理由が入る(NULL は根拠にできる)
-- 書き方は 3 つ。属性とオブジェクト(max、min、pattern は、同じ名前の変数を拾わないように「=」だけ)、[maxlength]="…" と [attr.maxlength]="…"、setAttribute("maxlength", …)。値は {値}、引用符の中、引用符のない並びの順に読み、JSX の {80} の波括弧は含めない
CREATE TABLE 上限の書き方(i INTEGER PRIMARY KEY, re TEXT);
INSERT INTO 上限の書き方(re) VALUES
  ('(?<![\w.\-])()(?:([mM][aA][xX][lL][eE][nN][gG][tT][hH]|[mM][iI][nN][lL][eE][nN][gG][tT][hH])(\s*:\s*\[\s*|\s*[=:]\s*(?:(?:\{\s*)?\{[^{}]*?(?<![\w$])["'']?[vV][aA][lL][uU][eE]["'']?\s*:\s*|\{\s*(?!["'']?[\w$]+["'']?\s*:)|))|([mM][aA][xX]|[mM][iI][nN]|[pP][aA][tT][tT][eE][rR][nN])(=(?:(?:\{\s*)?\{[^{}]*?(?<![\w$])["'']?[vV][aA][lL][uU][eE]["'']?\s*:\s*|\{\s*(?!["'']?[\w$]+["'']?\s*:)|)))(?=\{値\}|["''\w\[^.\-/$])(?:(")([^"]*)"|('')([^'']*)''|(\{値\})|([^\s>;,{}"'')]*))'),
  ('(\[(?:[aA][tT][tT][rR]\.)?)([mM][aA][xX][lL][eE][nN][gG][tT][hH]|[mM][iI][nN][lL][eE][nN][gG][tT][hH])(\]\s*=\s*\{?\s*)()()(?=\{値\}|["''\w\[^.\-/$])(?:(")([^"]*)"|('')([^'']*)''|(\{値\})|([^\s>;,{}"'')]*))'),
  ('([sS][eE][tT][aA][tT][tT][rR][iI][bB][uU][tT][eE]\(\s*["''])([mM][aA][xX][lL][eE][nN][gG][tT][hH]|[mM][iI][nN][lL][eE][nN][gG][tT][hH])(["'']\s*,\s*)()()(?=\{値\}|["''\w\[^.\-/$])(?:(")([^"]*)"|('')([^'']*)''|(\{値\})|([^\s>;,{}"'')]*))');
CREATE TABLE 上限の文(s TEXT PRIMARY KEY);
CREATE TABLE 上限(s TEXT, at INTEGER, i INTEGER, name TEXT, value TEXT);
CREATE INDEX 上限のs ON 上限(s);
-- 文を式で分けると、文と、式の 11 個の組が並ぶ(12 個で 1 回分)。長さを足して、値の位置を出す
CREATE TRIGGER 上限を読む AFTER INSERT ON 上限の文 BEGIN
  INSERT INTO 上限 SELECT NEW.s, 始 + 前, i, name, value FROM (
    SELECT *, sum(長) OVER (PARTITION BY i ORDER BY n) - 長 + length(文) AS 始 FROM (
      SELECT r.i, x.key / 12 AS n, max(x.value) FILTER (WHERE x.key % 12 = 0) AS 文, sum(length(x.value)) + count(x.value) FILTER (WHERE x.key % 12 IN (6, 8)) AS 長,
        lower(max(x.value) FILTER (WHERE x.key % 12 IN (2, 4) AND x.value <> '')) AS name, max(x.value) FILTER (WHERE x.key % 12 = 4 AND x.value <> '') AS 範,
        sum(length(x.value)) FILTER (WHERE x.key % 12 BETWEEN 1 AND 6 OR x.key % 12 = 8) AS 前,
        -- 引用符のない値は、次の空白か > まで読むので、<input max=5/> の閉じの「/」を外す
        coalesce(max(x.value) FILTER (WHERE x.key % 12 IN (7, 9, 10)), max(iif(substr(x.value, -1) = '/', substr(x.value, 1, length(x.value) - 1), x.value)) FILTER (WHERE x.key % 12 = 11)) AS value
      FROM 上限の書き方 r, json_each(分ける(NEW.s, r.re)) x GROUP BY r.i, x.key / 12))
  WHERE name IS NOT NULL
    -- 進み具合の表示や書式を変える部品の max と min は、入力の上限でないので、直前のタグの名前で除く
    AND NOT (範 IS NOT NULL AND ifnull(lower(全部の語('<([A-Za-z][\w.:-]*)', substr(NEW.s, 1, 始)) ->> '$[#-1]') REGEXP 'format|convert|^(?:progress|meter)$', 0));
END;
CREATE TABLE 上限の対(p, b TEXT, a TEXT);
CREATE TRIGGER 上限の対を読む AFTER INSERT ON 上限の対 BEGIN INSERT OR IGNORE INTO 上限の文 VALUES (NEW.b); INSERT OR IGNORE INTO 上限の文 VALUES (NEW.a); END;
-- 名前と値の組を 1 対 1 で消し込む
CREATE VIEW 増えた上限 AS SELECT p, at, i, name, value FROM (SELECT p, at, i, name, value, b, row_number() OVER (PARTITION BY p, name, value ORDER BY at, i) AS 番 FROM 上限の対 JOIN 上限 ON s = a) x WHERE 番 > (SELECT count(*) FROM 上限 o WHERE o.s = x.b AND o.name = x.name AND o.value = x.value);
CREATE TABLE 根拠の確かめ(e TEXT, v TEXT, project TEXT, 理由 TEXT, PRIMARY KEY (e, v));
CREATE TABLE 欄の書き方(字 INTEGER, re TEXT);
-- 値を決める定義でなく、画面の入力欄を写した引用を見分ける(字が 1 の行は、英字の大小を区別しない)
INSERT INTO 欄の書き方 VALUES (1, '<\/?\s*(?:input|textarea|select|imart)(?![\w\-])'), (1, '<\/?\s*[\w.:\-]*(?:input|textfield)(?![\w.:\-])'), (1, '(?<![\w\-])(?:maxlength|minlength)\]?\s*=\s*["''{]'), (1, '(?<![\w.\-])(?:max|min|pattern)=["''{]'), (1, 'setattribute\(\s*["''](?:maxlength|minlength|max|min|pattern)["'']'), (0, '(?<![\w\-])(?:inputProps|slotProps)(?![\w\-])');
CREATE TRIGGER 根拠を確かめる AFTER INSERT ON 根拠の確かめ BEGIN
  UPDATE 根拠の確かめ SET 理由 = (SELECT CASE
      WHEN 形 THEN '根拠が {file, line, quote} の形でない'
      WHEN ifnull(NEW.project, '') = '' OR file = '' THEN 'プロジェクトのフォルダかファイルがない'
      WHEN 実 = 根 OR substr(実, 1, length(根) + 1) <> rtrim(根, '/') || '/' AND 根 <> '/' THEN 'プロジェクトの外のファイル'
      WHEN '/' || rtrim(相, replace(相, '/', '')) REGEXP '/(?:ui-check-results|design-inventory-results|e2e|test|tests|__tests__|node_modules|\.git)/' THEN '結果か試験か外部の部品のフォルダのファイル'
      WHEN lower(全部の語('[^/]\.([^./]*)$', 相) ->> 0) IN ('html','htm','xhtml','jsp','vue','jsx','tsx','svelte','cshtml','erb','astro','ejs','hbs','handlebars','mustache','twig','njk','liquid','pug','haml','css','scss','sass','less','styl') THEN '画面と見た目のファイル'
      WHEN 全文(つなぐ(NEW.project, file)) IS NULL THEN 'ファイルを読めない'
      WHEN quote = '' THEN '引用が空'
      WHEN instr(ifnull(行の文(つなぐ(NEW.project, file), line), ''), quote) = 0 THEN 'その行に引用がない'
      WHEN EXISTS (SELECT 1 FROM 欄の書き方 WHERE iif(字, lower(quote), quote) REGEXP re) THEN '引用が画面の入力欄の書き方'
      WHEN NEW.v IN ('', '{値}') THEN '値がない'
      -- 数の値は、80 が 180 や 80.5 の一部に当たらないように、前後に数字と小数点がないことも見る
      WHEN NOT iif(NEW.v REGEXP '^\d+(?:\.\d+)?$', quote REGEXP '(?<![\d.])' || 逃がす(NEW.v) || '(?![\d.])', instr(quote, NEW.v) > 0) THEN '引用に値がない' END
    FROM (SELECT *, substr(実, length(rtrim(根, '/')) + 2) AS 相 FROM (SELECT ifnull(json_type(NEW.e), '') <> 'object' OR ifnull(json_type(NEW.e, '$.file'), '') <> 'text' OR ifnull(json_type(NEW.e, '$.line'), '') <> 'integer' OR ifnull(json_type(NEW.e, '$.quote'), '') <> 'text' AS 形,
      NEW.e ->> '$.file' AS file, NEW.e ->> '$.line' AS line, 刈る(NEW.e ->> '$.quote') AS quote, ifnull(実体(NEW.project), 解く(NEW.project)) AS 根, ifnull(実体(つなぐ(NEW.project, NEW.e ->> '$.file')), つなぐ(NEW.project, NEW.e ->> '$.file')) AS 実)))
  WHERE e = NEW.e AND v = NEW.v;
END;
-- ■ 上限の案.sql
-- 直し方の案の上限の値を、値の定義の根拠で確かめ、根拠のない値を {値} にする。入力: 件([{before, options: [{after, others: [{file, before, after}], evidence, …}], limit}])、値「project」
-- 出す物「結果」は、件の順の {items, needs, 穴, basis, conflicts} の並び。穴 は、上限の位置に {値} がある案が残るか。needs は、人が数を 1 つ決めれば埋まるときに「値」、ほかの空きがあるときに「手」、ないときに null
-- 先に: まとめ.sql/上限の差.sql
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('件');
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
CREATE TABLE 件 AS SELECT x.key AS g, ifnull(x.value ->> '$.before', '') AS b, ifnull(x.value ->> '$.limit', 0) AS 限 FROM ファイル, json_each(中身) x WHERE 名前 = '件';
-- 「段」の 0 は書かれたままの案、1 は根拠のない値を {値} にした案
CREATE TABLE 案(段, g, o, x TEXT, PRIMARY KEY (段, g, o));
CREATE VIEW 案の対 AS SELECT 段, g, o, 0 AS q, b, ifnull(x ->> '$.after', '') AS a FROM 案 JOIN 件 USING (g)
  UNION ALL SELECT 段, g, o, y.key + 1, ifnull(y.value ->> '$.before', ''), ifnull(y.value ->> '$.after', '') FROM 案, json_each(x, '$.others') y;
CREATE TRIGGER 案を読む AFTER INSERT ON 案 BEGIN
  INSERT INTO 上限の対 SELECT json_array(段, g, o, q), b, a FROM 案の対 WHERE 段 = NEW.段 AND g = NEW.g AND o = NEW.o;
END;
INSERT INTO 案 SELECT 0, x.key, o.key, o.value FROM ファイル, json_each(中身) x, json_each(x.value, '$.options') o WHERE 名前 = '件';
CREATE VIEW 増 AS SELECT p ->> 0 AS 段, p ->> 1 AS g, p ->> 2 AS o, p ->> 3 AS q, at, i, name, value FROM 増えた上限;
CREATE TABLE 増0 AS SELECT *, row_number() OVER (PARTITION BY g, o ORDER BY q, at, i) AS 順 FROM 増 WHERE 段 = 0;
CREATE TABLE 証(段, g, o, k, e TEXT);
INSERT INTO 証 SELECT 0, g, o, e.key, e.value FROM 案, json_each(x, '$.evidence') e;
INSERT OR IGNORE INTO 根拠の確かめ(e, v, project) SELECT 証.e, 増0.value, (SELECT 値 FROM 値 WHERE 名前 = 'project') FROM 増0 JOIN 証 USING (g, o);
CREATE TABLE 確か0 AS SELECT DISTINCT g, o, value FROM 増0 JOIN 証 USING (g, o) JOIN 根拠の確かめ c ON c.e = 証.e AND c.v = value AND c.理由 IS NULL;
-- 案どうしで根拠のある値が違う名前は、どの値も決めない
CREATE TABLE 名の値 AS SELECT g, name, value, min(o) AS 初, max(o) AS 終, min(順) AS 順 FROM (SELECT g, o, name, min(value) AS value, min(順) AS 順 FROM 増0 GROUP BY g, o, name HAVING count(*) = 1) JOIN 確か0 USING (g, o, value) GROUP BY g, name, value;
CREATE TABLE 食い違い AS SELECT g, name, min(初 * 100000 + 順) AS 順 FROM 名の値 GROUP BY g, name HAVING count(*) > 1;
-- 前の置き換えで後ろの位置がずれないように、位置の大きい順に {値} にする
CREATE TABLE 空ける AS SELECT g, o, q, at, value, row_number() OVER (PARTITION BY g, o, q ORDER BY at DESC, i) AS 番 FROM 増0 WHERE value <> '{値}' AND (EXISTS (SELECT 1 FROM 食い違い c WHERE c.g = 増0.g AND c.name = 増0.name) OR NOT EXISTS (SELECT 1 FROM 確か0 k WHERE k.g = 増0.g AND k.o = 増0.o AND k.value = 増0.value));
CREATE TABLE 空けた文 AS WITH RECURSIVE r(g, o, q, 番, a) AS (SELECT g, o, q, 0, a FROM 案の対 WHERE 段 = 0
  UNION ALL SELECT r.g, r.o, r.q, h.番, substr(a, 1, at) || '{値}' || substr(a, at + length(value) + 1) FROM r JOIN 空ける h ON h.g = r.g AND h.o = r.o AND h.q = r.q AND h.番 = r.番 + 1)
  SELECT g, o, q, a FROM r WHERE NOT EXISTS (SELECT 1 FROM 空ける h WHERE h.g = r.g AND h.o = r.o AND h.q = r.q AND h.番 > r.番);
INSERT INTO 案 SELECT 1, g, o, json_set(x, '$.after', (SELECT a FROM 空けた文 t WHERE t.g = 案.g AND t.o = 案.o AND q = 0),
    '$.others', json((SELECT json_group_array(json(json_set(y.value, '$.after', (SELECT a FROM 空けた文 t WHERE t.g = 案.g AND t.o = 案.o AND q = y.key + 1))) ORDER BY y.key) FROM json_each(x, '$.others') y)),
    '$.replaced', json((SELECT json_group_array(value ORDER BY 段, q, 番) FROM (SELECT 0 AS 段, 0 AS q, key AS 番, value FROM json_each(x, '$.replaced') UNION ALL SELECT 1, q, 番, value FROM 空ける h WHERE h.g = 案.g AND h.o = 案.o)))) FROM 案 WHERE 段 = 0;
CREATE TABLE 増1 AS SELECT * FROM 増 WHERE 段 = 1;
-- 読めない: 直す前の文にない日本語の名前の波括弧が残るか({画面名} のような置き字だけを拾い、${…} の式を除く)、上限でない位置に {値} が増える案
CREATE TABLE 案の様 AS SELECT g, o, 限, (SELECT count(*) FROM 増1 z WHERE z.g = 案.g AND z.o = 案.o) AS 増, (SELECT count(*) FROM 増1 z WHERE z.g = 案.g AND z.o = 案.o AND value = '{値}') AS 空, (SELECT min(name) FROM 増1 z WHERE z.g = 案.g AND z.o = 案.o AND value = '{値}') AS 空の名,
  EXISTS (SELECT 1 FROM 案の対 t WHERE t.段 = 1 AND t.g = 案.g AND t.o = 案.o AND (
    (length(a) - length(replace(a, '{値}', '')) - length(b) + length(replace(b, '{値}', ''))) / 3 > (SELECT count(*) FROM 増1 z WHERE z.g = t.g AND z.o = t.o AND z.q = t.q AND value = '{値}')
    OR EXISTS (SELECT 1 FROM json_each(分ける(a, '((?<!\$)\{[\p{L}\p{N}_]*[ぁ-んァ-ヶ一-龠々][\p{L}\p{N}_ー々]*\})')) n WHERE n.key % 2 = 1 AND n.value <> '{値}' AND instr(b, n.value) = 0))) AS 読めない,
  json_array(そろえ(x ->> '$.after'), json((SELECT json_group_array(json_array(y.value -> '$.file', そろえ(y.value ->> '$.before'), そろえ(y.value ->> '$.after')) ORDER BY y.key) FROM json_each(x, '$.others') y))) AS 鍵
  FROM 案 JOIN 件 USING (g) WHERE 段 = 1;
-- 空きのある案があるときは、値の決まった案、上限の規則なら空きのある案、ほかは空きのない案の順に、ある方だけを残す
CREATE TABLE 残1 AS SELECT *, row_number() OVER (PARTITION BY g, 鍵 ORDER BY o) AS 重, min(o) OVER (PARTITION BY g, 鍵) AS 代 FROM (SELECT *, max(空 > 0) OVER w AS 空あり, max(増 > 0 AND 空 = 0) OVER w AS 決まり, max(空 = 0) OVER w AS 空なし FROM 案の様 WINDOW w AS (PARTITION BY g))
  WHERE CASE WHEN NOT 空あり THEN 1 WHEN 決まり THEN 増 > 0 AND 空 = 0 WHEN 限 THEN 空 > 0 WHEN 空なし THEN 空 = 0 ELSE 1 END;
CREATE TABLE 残2 AS SELECT * FROM (SELECT *, max(NOT 読めない AND (NOT 限 OR 増 > 0)) OVER (PARTITION BY g) AS 読める FROM 残1 WHERE 重 = 1) WHERE NOT (読める AND 読めない);
-- 同じ案は、根拠を合わせて 1 つにする
INSERT INTO 証 SELECT 1, r.g, r.代, r.o * 100000 + k, e FROM 残1 r JOIN 証 USING (g, o) WHERE 段 = 0;
INSERT OR IGNORE INTO 根拠の確かめ(e, v, project) SELECT e, value, (SELECT 値 FROM 値 WHERE 名前 = 'project') FROM 増1 JOIN 証 ON 証.段 = 1 AND 証.g = 増1.g AND 証.o = 増1.o WHERE value <> '{値}';
CREATE TABLE 元の値 AS SELECT z.g, json_object('file', e ->> '$.file', 'line', e ->> '$.line', 'quote', e ->> '$.quote') AS j, min(printf('%08d%08d%08d%08d%012d', z.o, z.q, z.at, z.i, k)) AS 順 FROM 残2 JOIN 増1 z USING (g, o) JOIN 証 ON 証.段 = 1 AND 証.g = z.g AND 証.o = z.o JOIN 根拠の確かめ c USING (e) WHERE c.v = z.value AND c.理由 IS NULL AND z.value <> '{値}' GROUP BY z.g, j;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_group_array(json_object(
  'items', json((SELECT json_group_array(json(iif((SELECT count(*) FROM 残1 d WHERE d.g = r.g AND d.代 = r.o) > 1, json_set(x, '$.evidence', json((SELECT json_group_array(json(e) ORDER BY k) FROM 証 WHERE 証.段 = 1 AND 証.g = r.g AND 証.o = r.o))), x)) ORDER BY r.o) FROM 残2 r JOIN 案 ON 案.段 = 1 AND 案.g = r.g AND 案.o = r.o WHERE r.g = 件.g)),
  'needs', (SELECT CASE WHEN max(読めない) THEN '手' WHEN max(空 > 0) THEN iif(min(空 = 1 AND ifnull(空の名, '') IN ('maxlength', 'minlength')), '値', '手') END FROM 残2 r WHERE r.g = 件.g),
  '穴', json(iif((SELECT max(空) FROM 残2 r WHERE r.g = 件.g) > 0, 'true', 'false')),
  'basis', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 元の値 m WHERE m.g = 件.g)),
  'conflicts', json((SELECT json_group_array(json_object('name', name, 'evidence', json((SELECT json_group_array(json(証.e) ORDER BY v.初, v.順, 証.k) FROM 名の値 v JOIN 証 ON 証.段 = 0 AND 証.g = v.g AND 証.o = v.終 JOIN 根拠の確かめ c ON c.e = 証.e AND c.v = v.value AND c.理由 IS NULL WHERE v.g = f.g AND v.name = f.name))) ORDER BY 順) FROM 食い違い f WHERE f.g = 件.g))) ORDER BY g) FROM 件;
-- ■ 今の行.sql
-- 目的: 指摘の一覧の場所ごとに、引用と同じ行のうち、元の行番号に最も近い今の行の番号を求める(決まり/e2eを動かす.json の行 select-misalignments と select-breaks が使う)
-- 引数: 値(名前, 中身=JSON)の results(指摘の配列)、project(プロジェクトのフォルダ)、trim(true のときは、行と引用の両端の空白を除いて比べる)
-- 読むもの: project の下の、指摘の場所のファイル
-- 書くもの: なし。表「出力」の places に、{指摘の番号: [{file, line, quote}]} を返す(同じ行がないか、ファイルを読めないときの line は 0)
-- 終了コード: なし(手順 SQL が読む)
CREATE VIEW r AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS x FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'results')) j;
CREATE VIEW 場所 AS SELECT r.i, CAST(l.key AS INTEGER) AS k, l.value ->> '$.physicalLocation.artifactLocation.uri' AS uri, l.value ->> '$.physicalLocation.region.snippet.text' AS quote,
    l.value ->> '$.physicalLocation.region.startLine' AS at, つなぐ((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'project'), l.value ->> '$.physicalLocation.artifactLocation.uri') AS 道
  FROM r, json_each(r.x, '$.locations') l WHERE json_type(l.value, '$.physicalLocation') = 'object';
CREATE VIEW 当たり AS SELECT p.i, p.k, e.key + 1 AS n, abs(e.key + 1 - p.at) AS 差 FROM 場所 p, json_each(分ける(全文(p.道), '\r?\n')) e
  WHERE 全文(p.道) IS NOT NULL AND CASE WHEN (SELECT 中身 FROM 値 WHERE 名前 = 'trim') = 'true' THEN 刈る(e.value) = 刈る(p.quote) ELSE e.value = p.quote END;
CREATE VIEW 今 AS SELECT i, k, json_object('file', uri, 'line', ifnull((SELECT a.n FROM 当たり a WHERE a.i = 場所.i AND a.k = 場所.k ORDER BY a.差, a.n LIMIT 1), 0), 'quote', quote) AS j FROM 場所;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'places', ifnull(json_group_object(n, json(list)), '{}') FROM (SELECT r.x ->> '$.properties.number' AS n,
    ifnull((SELECT json_group_array(json(j) ORDER BY k) FROM 今 WHERE 今.i = r.i), '[]') AS list FROM r ORDER BY r.i);
-- ■ 仕様書の期待の頭.sql
-- テストケース 1 件のモーダルに出るはずの題と環境を決める。仕様書をブラウザで測る.js が judgeSync で読む
-- 入力: 材料 = {題: JSON の字, 環境, 結果}。実施したのに環境がないときは「記録なし」を出すはず
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材 AS SELECT 中身 ->> '$."題"' AS 題, 刈る(分ける(中身 ->> '$."環境"', '\s*\/\s*e2e.*$') ->> 0) AS 環境, 中身 ->> '$."結果"' AS 結果 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_object('題', replace(題, '`', ''), 'env', CASE WHEN 環境 <> '' THEN 環境 WHEN 結果 IN ('合格', '不合格') THEN '記録なし' ELSE '' END) FROM 材;
-- ■ 仕様書の期待値.sql
-- 仕様書の一覧を絞り込んだときに残るはずの件数と行を決める。仕様書をブラウザで測る.js が judgeSync で読む
-- 入力: 材料 = {結果の種類, 行: [{結果, シナリオ, 業務}], シナリオのファイル, シナリオ: [選ぶ字。'' はすべて], 業務: [同じ]}。字は JSON の字で、ない値は ''
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 行 AS SELECT v.key AS i, v.value ->> '$."結果"' AS 結果, v.value ->> '$."シナリオ"' AS シナリオ, v.value ->> '$."業務"' AS 業務 FROM 材, json_each(j, '$."行"') v;
CREATE TABLE 種 AS SELECT v.key AS k, v.value AS 名 FROM 材, json_each(j, '$."結果の種類"') v;
CREATE VIEW 有 AS SELECT j ->> '$."シナリオのファイル"' AS シナリオあり FROM 材;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_object(
  'total', (SELECT count(*) FROM 行),
  'counts', json((SELECT json_group_array((SELECT count(*) FROM 行 WHERE 結果 = 名) ORDER BY k) FROM 種)),
  'hasScn', (SELECT シナリオあり FROM 有),
  'hasBiz', (SELECT シナリオあり FROM 有) AND EXISTS (SELECT 1 FROM 行 WHERE 業務 <> ''),
  'シナリオ', json((SELECT json_group_array((SELECT count(*) FROM 行 WHERE s.value = '' OR シナリオ = s.value) ORDER BY s.key) FROM 材, json_each(j, '$."シナリオ"') s)),
  '業務', json((SELECT json_group_array(json_object(
      '行', json((SELECT json_group_array(i ORDER BY i) FROM 行 WHERE b.value = '' OR 業務 = b.value)),
      '結果', json((SELECT json_group_array((SELECT count(*) FROM 行 WHERE (b.value = '' OR 業務 = b.value) AND 結果 = 名) ORDER BY k) FROM 種))) ORDER BY b.key) FROM 材, json_each(j, '$."業務"') b)));
-- ■ 仕様書の画面の指摘.sql
-- 仕様書をブラウザで測る.js がブラウザで得た事実から、はみ出し、モーダルの頭の形、流す人向けの語、バッククォート、折り返し、Esc で閉じるかを決める。件数と並びの比べは 決まり/まとめ.sql/仕様書の確かめ.sql が持つ
-- 入力: 事実 の欄「行」は、事実の配列。欄「種」ごとの欄は下の各文のとおり。字は呼ぶ側に残し、文の中の {名} {字} の空欄は呼ぶ側が入れる
-- 出す物: 判定(事実と同じ順の配列)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."種"' AS 種, e.value ->> '$.w' AS w, e.value AS j FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '事実';
-- はみ出し: 欄「要素」は [[scrollWidth, clientWidth, 箱があるか, 横に動く枠の中か, overflow-x, text-overflow]]。外れは、中の幅があり、中の字の幅が 1px を超えて広い要素。名は 5 件まで出し、残りは数にする
-- 箱がない要素、横に動く枠(overflow-x が auto か scroll)とその中の要素は数えない。省略の記号(…)を出す要素も数えない(指摘の一覧の行は、押すと全文を開くので、1 行に収めて省略の記号(…)を出す)
CREATE TABLE 外れ AS SELECT 事.i AS i, CAST(e.key AS INTEGER) AS k, row_number() OVER (PARTITION BY 事.i ORDER BY CAST(e.key AS INTEGER)) AS n
  FROM 事, json_each(事.j, '$."要素"') e WHERE 事.種 = 'はみ出し' AND e.value ->> 0 > (e.value ->> 1) + 1 AND e.value ->> 1 > 0
    AND e.value ->> 2 AND NOT e.value ->> 3 AND e.value ->> 4 NOT IN ('auto', 'scroll') AND e.value ->> 5 <> 'ellipsis';
-- 折り返し: 欄「項目」は [[[top, bottom, width, height]]]。上から順に見て、前の箱の下(2px の重なりまで)に出た箱を新しい行と数え、2 行以上を出す
CREATE TABLE 箱 AS SELECT 事.i AS i, CAST(p.key AS INTEGER) AS k, r.value ->> 0 AS t, r.value ->> 1 AS b, CAST(r.key AS INTEGER) AS o
  FROM 事, json_each(事.j, '$."項目"') p, json_each(p.value) r WHERE 事.種 = '折り返し' AND r.value ->> 2 > 0 AND r.value ->> 3 > 0;
CREATE TABLE 行数 AS SELECT i, k, sum(前 IS NULL OR t >= 前 - 2) AS n FROM (SELECT i, k, t, max(b) OVER (PARTITION BY i, k ORDER BY t, o ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS 前 FROM 箱) GROUP BY i, k;
CREATE TABLE 語(o INTEGER, 語 TEXT);
INSERT INTO 語 SELECT key, value FROM json_each('["もう一度流す","回目","前の回","スキルを流し直す","チャットで伝える"]');
CREATE TABLE 判(i INTEGER, v TEXT);
INSERT INTO 判 SELECT i, json_object('bad', json((SELECT json_group_array(k ORDER BY n) FROM 外れ WHERE 外れ.i = 事.i AND n <= 5)), 'more', max(0, (SELECT count(*) FROM 外れ WHERE 外れ.i = 事.i) - 5)) FROM 事 WHERE 種 = 'はみ出し';
-- モーダルの頭: 対象の行は枠の内の幅いっぱい、結果、日付、人、環境は 1 行([高さ, 行の高さ])、操作のボタンは 3 個か 4 個、見える文にバッククォートがない、ID、確かめること、対象、結果の札、実施日、実施者、実施した環境が文書の中でこの順(欄「順」は各要素の番号)(外れかは 決まり/まとめ.sql/仕様書の確かめ.sql が決める)
INSERT INTO 判 SELECT i, json_object('objectFull', json(iif(j ->> '$."行の幅"' >= (j ->> '$."内の幅"') - 1, 'true', 'false')),
    'oneLine', json((SELECT json_group_array(json(iif(e.value ->> 0 <= (e.value ->> 1) * 1.5, 'true', 'false')) ORDER BY e.key) FROM json_each(j, '$."高さ"') e)),
    'tools', json(iif(j ->> '$."ボタン"' IN (3, 4), 'true', 'false')), 'backtick', json(iif(instr(j ->> '$."文"', '`') > 0, 'true', 'false')),
    'inOrder', json(iif(EXISTS (SELECT 1 FROM json_each(j, '$."順"') a, json_each(j, '$."順"') b WHERE b.key = a.key + 1 AND b.value <= a.value), 'false', 'true'))) FROM 事 WHERE 種 = '頭';
INSERT INTO 判 SELECT i, json((SELECT json_group_array('文: ' || w || 'px の {名} の見える文に、「' || 語 || '」がある' ORDER BY o) FROM 語 WHERE instr(事.j ->> '$."文"', 語) > 0)) FROM 事 WHERE 種 = '語';
INSERT INTO 判 SELECT i, iif(instr(j ->> '$."文"', '`') > 0, json_array('バッククォート: ' || w || 'px の画面「{名}」の見える文に、バッククォートの字が出る'), json_array()) FROM 事 WHERE 種 = '引用符';
INSERT INTO 判 SELECT i, json_object('項目', json((SELECT json_group_array(k ORDER BY k) FROM 行数 WHERE 行数.i = 事.i AND n > 1)), '文', '折り返し: ' || w || 'px の画面「{名}」で、{字} が 1 行に収まらない') FROM 事 WHERE 種 = '折り返し';
INSERT INTO 判 SELECT i, iif(j ->> '$."開"', json_array('モーダル: ' || w || 'px で Esc を押しても、モーダルが閉じない'), json_array()) FROM 事 WHERE 種 = '閉じる';
CREATE VIEW 出す物(名前, 中身) AS SELECT '判定', json_group_array(json(v) ORDER BY i) FROM (SELECT 事.i, coalesce(判.v, 'null') AS v FROM 事 LEFT JOIN 判 USING (i));
-- ■ 仕様書の確かめ.sql
-- HTMLを作る.mjs が書いたテスト仕様書の HTML が、元のテストケースの JSON と件数と並びで合い、リンクの先があるかを確かめる。幅と画面の動きは、事実のプログラム「仕様書をブラウザで測る.js」が測り、その外れを後ろに並べる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/仕様書の確かめ.sql --事実 ../../共通/scripts/仕様書をブラウザで測る.js 元=<テストケースの JSON> 画面:=<HTML のパス> [画像:=<画像を書くフォルダ>]
-- 終了: 0 は問題なし。1 は問題あり(標準出力に 1 行 1 件)。2 は呼び出しの誤り。5 はブラウザを起動できない。6 は時間切れかブラウザの停止。7 は Playwright がない。8 は JSON か HTML を読めないか、形が違う、または画像を書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 引 AS SELECT d.中身 AS d, h.値 AS h, p.値 AS 道, g.値 AS 画面, d.中身 ->> '$.工程' AS 工, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 根
  FROM ファイル d, 値 h, 値 p, 値 g WHERE d.名前 = '元' AND h.名前 = '画面の中身' AND p.名前 = '元のパス' AND g.名前 = '画面';
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS c, e.value ->> '$.ID' AS id, coalesce(e.value ->> '$.シナリオ', '') AS シ, coalesce(e.value ->> '$.業務', '') AS 業,
  e.value ->> '$.結果.結果' AS 果, coalesce(e.value ->> '$.テストの種類', '') AS 種 FROM 引, json_each(引.d, '$.テストケース') e;
CREATE TABLE 果(k INTEGER, r TEXT, n INTEGER);
INSERT INTO 果 SELECT key, value, (SELECT count(*) FROM 事 WHERE 果 = value) FROM json_each('["合格","不合格","保留","実行前"]');
-- 埋めた欄と、HTML の切り出し(ないときは空の字)
CREATE TABLE 埋 AS SELECT 全部の語('<script[^>]*id="summary"[^>]*>([\s\S]*?)</script>', h) ->> 0 AS s, 全部の語('<script[^>]*id="data"[^>]*>([\s\S]*?)</script>', h) ->> 0 AS v FROM 引;
CREATE TABLE 切 AS SELECT
  coalesce(全部の語('<section class="view" id="state-' || 工 || '"[\s\S]*?</section>', h) ->> 0, '') AS 概要,
  coalesce(全部の語('<table[^>]*data-sec="一覧"[\s\S]*?</table>', h) ->> 0, '') AS 一覧,
  coalesce(全部の語('<div class="sec so-card scopebar"[\s\S]*?</div>', h) ->> 0, '') AS 帯,
  coalesce(全部の語('<select class="scn-select sc-select"[\s\S]*?</select>', h) ->> 0, '') AS 選,
  coalesce(全部の語('<select class="scn-select biz-select"[\s\S]*?</select>', h) ->> 0, '') AS 業選,
  coalesce(全部の語('<table[^>]*data-sec="種類ごとの件数"[\s\S]*?</table>', h) ->> 0, '') AS 種表 FROM 引;
CREATE TABLE 外(m TEXT);
-- 件数の比べは、ここに 1 行ずつ積んで、違う行を文にする
CREATE TABLE 比(得, 望, m TEXT);
CREATE TRIGGER 比べる AFTER INSERT ON 比 WHEN NEW.得 IS NOT NEW.望 BEGIN INSERT INTO 外 VALUES(NEW.m); END;

INSERT INTO 外 SELECT 'データ: HTML に埋めたデータが、JSON と違う' FROM 引, 埋
  WHERE (SELECT json_group_array(json_array(fullkey, type, atom)) FROM json_tree(埋.v)) IS NOT (SELECT json_group_array(json_array(fullkey, type, atom)) FROM json_tree(引.d));
CREATE VIEW 数(全, 済, 合) AS SELECT (SELECT count(*) FROM 事), (SELECT sum(n) FROM 果 WHERE k < 2), (SELECT n FROM 果 WHERE k = 0);
INSERT INTO 比 SELECT s ->> '$.total', 全, '件数: summary の全件が ' || coalesce(s ->> '$.total', 'undefined') || ' 件で、JSON の ' || 全 || ' 件でない' FROM 埋, 数;
INSERT INTO 比 SELECT s ->> ('$.counts.' || r), n, '件数: summary の ' || r || ' が JSON の ' || n || ' 件でない' FROM 果, 埋 ORDER BY k;
CREATE VIEW 箱(o, l, 望) AS
  SELECT 0, '全件', 全 || ' 件 全件の ' || CASE 全 WHEN 0 THEN 'なし' ELSE '100%' END FROM 数
  UNION ALL SELECT 1, '消化率', CASE 全 WHEN 0 THEN 'なし' ELSE CAST(済 * 100.0 / 全 + 0.5 AS INTEGER) || '%' END || ' ' || 済 || ' / ' || 全 || ' 件' FROM 数
  UNION ALL SELECT 2, '合格率', CASE 済 WHEN 0 THEN 'なし' ELSE CAST(合 * 100.0 / 済 + 0.5 AS INTEGER) || '%' END || ' ' || 合 || ' / ' || 済 || ' 件' FROM 数
  UNION ALL SELECT 3 + k, r, n || ' 件 全件の ' || CASE 全 WHEN 0 THEN 'なし' ELSE CAST(n * 100.0 / 全 + 0.5 AS INTEGER) || '%' END FROM 果, 数;
CREATE TABLE 箱得 AS SELECT o, l, 望, (SELECT 刈る(group_concat(x.value, ' ' ORDER BY x.key)) FROM json_each(分ける((SELECT group_concat(y.value, ' ' ORDER BY y.key) FROM json_each(分ける(b, '<[^>]+>')) y), '\s+')) x) AS 得
  FROM (SELECT 箱.*, 全部の語('<div class="kpi" data-stat="' || l || '">([\s\S]*?)</div></div>', 概要) ->> 0 AS b FROM 箱, 切);
INSERT INTO 外 SELECT CASE WHEN 得 IS NULL THEN '集計: 箱「' || l || '」がない' ELSE '集計: 箱「' || l || '」が「' || 得 || '」で、JSON から求めた「' || 望 || '」でない' END FROM 箱得
  WHERE 得 IS NULL OR substr(得, -length(望)) <> 望 OR substr(得, 1, length(l)) <> l ORDER BY o;
INSERT INTO 外 SELECT '絞り込み: ボタン「' || f || ' ' || n || '」がない' FROM (SELECT -1 AS k, 'すべて' AS f, 全 AS n FROM 数 UNION ALL SELECT k, r, n FROM 果), 引
  WHERE NOT instr(h, 'data-f="' || f || '" aria-pressed="' || CASE WHEN f = 'すべて' THEN 'true' ELSE 'false' END || '">' || f || ' ' || n || '</button>') ORDER BY k;

-- 一覧の列と並び
CREATE TABLE 有 AS SELECT json_type(d, '$.シナリオのファイル') IS 'text' AS シ, json_type(d, '$.シナリオのファイル') IS 'text' AND EXISTS (SELECT 1 FROM 事 WHERE 業 <> '') AS 業,
  工 <> '単体' AND EXISTS (SELECT 1 FROM 事 WHERE 種 <> '') AS 種, d ->> '$.シナリオのファイル' AS 名 FROM 引;
CREATE TABLE 複 AS SELECT 業 AND (SELECT count(DISTINCT 業) FROM 事) > 1 AS 業 FROM 有;
CREATE TABLE 筋 AS SELECT CASE WHEN 有.名 IS NOT NULL AND 有.名 <> '' THEN 全文(道(親(引.道), 有.名)) END AS t FROM 引, 有;
CREATE TABLE 話 AS SELECT e.value AS x FROM 筋, json_each(CASE WHEN json_valid(t) AND json_type(t, '$.シナリオ') = 'array' THEN t -> '$.シナリオ' ELSE '[]' END) e;
CREATE TABLE 列(k INTEGER, n TEXT);
INSERT INTO 列 SELECT 0, 'ID' UNION ALL SELECT 1, '種類' FROM 有 WHERE 種 UNION ALL SELECT 2, '業務' FROM 複 WHERE 業 UNION ALL SELECT 3, 'シナリオ' FROM 有 WHERE シ
  UNION ALL SELECT 4, '条件の組み合わせ' FROM 有, 引 WHERE 有.種 AND 工 = '総合' AND EXISTS (SELECT 1 FROM 話 WHERE coalesce(x ->> '$.条件の文', x ->> '$.条件', '') NOT IN ('', 0))
  UNION ALL SELECT 5, CASE WHEN 有.種 AND 工 = '総合' AND EXISTS (SELECT 1 FROM 事) AND NOT EXISTS (SELECT 1 FROM 事 WHERE NOT EXISTS (SELECT 1 FROM 話 WHERE x ->> '$.ID' IS 事.c ->> '$.シナリオ' AND coalesce(x ->> '$.業務の結果', '') NOT IN ('', 0))) THEN '確かめる業務の結果' ELSE '確かめること' END FROM 有, 引
  UNION ALL SELECT 6, '結果';
CREATE VIEW 列字(s, n) AS SELECT group_concat(n, '、' ORDER BY k), count(*) FROM 列;
CREATE TABLE 行 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS r FROM 切, json_each(全部の語('<tr class="tc-row"[\s\S]*?</tr>', 一覧)) e;
CREATE TABLE 塊 AS SELECT CAST(e.key AS INTEGER) AS k, replace(e.value, '&amp;', '&') AS b FROM 切, json_each(全部の語('<tbody class="biz-group" data-biz="([^"]*)">', 一覧)) e;
CREATE TABLE 順 AS SELECT row_number() OVER (ORDER BY 塊.k, 事.i) - 1 AS n, 事.i FROM 有, 事 LEFT JOIN 塊 ON 有.業 AND 塊.b = 事.業 WHERE NOT 有.業 OR 塊.b IS NOT NULL;
INSERT INTO 外 SELECT '塊: 一覧の業務ごとの塊(' || coalesce((SELECT group_concat(b, '、' ORDER BY k) FROM 塊), '') || ')が、テストケースが持つ業務(' || (SELECT group_concat(業, '、' ORDER BY 業) FROM (SELECT DISTINCT 業 FROM 事)) || ')と違う' FROM 有
  WHERE 業 AND (coalesce((SELECT group_concat(b, '|' ORDER BY b) FROM 塊), '') <> (SELECT group_concat(業, '|' ORDER BY 業) FROM (SELECT DISTINCT 業 FROM 事)) OR (SELECT count(DISTINCT b) FROM 塊) <> (SELECT count(*) FROM 塊));
INSERT INTO 比 SELECT CAST(得 AS INTEGER), 望, '塊: 業務「' || b || '」の塊の頭の件数が ' || coalesce(得, 'undefined') || ' で、' || 望 || ' 件でない' FROM
  (SELECT k, b, (SELECT count(*) FROM 事 WHERE 業 = b) AS 望, 全部の語('<tbody class="biz-group" data-biz="' || b || '"><tr class="biz-head"' || CASE WHEN 複.業 THEN '' ELSE ' hidden' END || '><th colspan="\d+">[^<]*<span class="biz-n">(\d+)</span> 件</th>', 一覧) ->> 0 AS 得 FROM 塊, 切, 複, 有 WHERE 有.業) ORDER BY k;
INSERT INTO 外 SELECT '塊: 業務を持たない JSON の一覧に、業務ごとの塊がある' FROM 有, 切 WHERE NOT 業 AND regexp('biz-group|biz-head', 一覧);
INSERT INTO 比 SELECT (SELECT count(*) FROM 行), 全, '件数: 一覧の行が ' || (SELECT count(*) FROM 行) || ' 行で、JSON の ' || 全 || ' 件でない' FROM 数;
CREATE VIEW 行順(i, r, シ, 業, id) AS SELECT 行.i, 行.r, 事.シ, 事.業, 事.id FROM 行 LEFT JOIN 順 ON 順.n = 行.i LEFT JOIN 事 ON 事.i = 順.i;
INSERT INTO 外 SELECT m FROM (
  SELECT i, 0 AS o, '列: 一覧の ' || (i + 1) || ' 行目が ' || ((length(r) - length(replace(r, '<td', ''))) / 3) || ' 列で、' || n || ' 列(' || s || ')でない' AS m FROM 行, 列字 WHERE (length(r) - length(replace(r, '<td', ''))) / 3 <> n
  UNION ALL SELECT i, 1, '列: 一覧の ' || (i + 1) || ' 行目の列「シナリオ」が、JSON の ' || coalesce(nullif(行順.シ, ''), '(なし)') || ' でない' FROM 行順, 有 WHERE 有.シ AND id IS NOT NULL AND NOT instr(r, '<td class="nw c-scn mono">' || 行順.シ || '</td>')
  UNION ALL SELECT i, 2, '列: 一覧の ' || (i + 1) || ' 行目の列「業務」が、JSON の ' || coalesce(nullif(行順.業, ''), '(なし)') || ' でない' FROM 行順, 複 WHERE 複.業 AND id IS NOT NULL AND NOT instr(r, '<td class="nw c-biz">' || replace(行順.業, '&', '&amp;') || '</td>')
  UNION ALL SELECT i, 3, '並び: 一覧の ' || (i + 1) || ' 行目の ID が、JSON の ' || id || ' のリンクでない' FROM 行順, 引 WHERE id IS NOT NULL AND NOT instr(r, '<a class="mono" href="#' || 工 || '-' || lower(id) || '">')
) ORDER BY i, o;
CREATE TABLE 頭 AS SELECT coalesce((SELECT group_concat(e.value, ',' ORDER BY e.key) FROM json_each(分ける(coalesce(全部の語('<thead>[\s\S]*?</thead>', 一覧) ->> 0, ''), '(?:<[^>]+>|,)+')) e), '') AS s FROM 切;
INSERT INTO 外 SELECT '列: 一覧の見出しが「' || 頭.s || '」で、' || 列字.s || ' でない' FROM 頭, 列字 WHERE 頭.s <> ',' || replace(列字.s, '、', ',') || ',';
INSERT INTO 比 SELECT json_array_length(全部の語('<template id="[^"]+" class="tc">', h)), 全, '件数: モーダルの中身が ' || json_array_length(全部の語('<template id="[^"]+" class="tc">', h)) || ' 個で、JSON の ' || 全 || ' 件でない' FROM 引, 数;

-- サイドバーの項目の件数と、各画面の表の行の数
CREATE TABLE 節(k TEXT PRIMARY KEY, n INTEGER);
INSERT INTO 節 SELECT value, coalesce(json_array_length(d, '$.節.' || replace(value, '-', '.')), 0) FROM 引, json_each('["網羅","トレーサビリティ","テスト技法の選定","仮に決めた点","足りない箇所","テストしない範囲","読んだ範囲-ファイル","読んだ範囲-候補","見出しの分け方"]');
INSERT INTO 節 SELECT '指摘', coalesce(json_array_length(d, '$.節.テストベースへの指摘'), 0) FROM 引;
CREATE TABLE 項(o INTEGER, v TEXT, id TEXT, n INTEGER);
INSERT INTO 項 SELECT 0, 'cases', 'cases-' || 工, 全 FROM 引, 数 UNION ALL SELECT 1, 'tmp', 'tmp-' || 工, n FROM 引, 節 WHERE k = '仮に決めた点' UNION ALL SELECT 2, 'gaps', 'gaps-' || 工, n FROM 引, 節 WHERE k = '足りない箇所'
  UNION ALL SELECT 3, 'trace', 'trace-' || 工, (SELECT count(*) FROM json_each(d, '$.節.トレーサビリティ') WHERE value ->> '$.扱い' = '決まりを挙げた') FROM 引
  UNION ALL SELECT 4, 'heads', 'heads-' || 工, n FROM 引, 節 WHERE k = '見出しの分け方' UNION ALL SELECT 5, 'findings-' || 工, 'findings-' || 工, n FROM 引, 節 WHERE k = '指摘';
INSERT INTO 比 SELECT CAST(得 AS INTEGER), n, '件数: サイドバーの項目「' || v || '」が ' || coalesce(CAST(得 AS INTEGER), 'null') || ' で、JSON の ' || n || ' 件でない' FROM
  (SELECT 項.*, 全部の語('<a class="item[^"]*" href="#' || id || '"[^>]*data-n="(\d+)"', h) ->> 0 AS 得 FROM 項, 引) ORDER BY o;
CREATE TABLE 画(v TEXT, t TEXT);
INSERT INTO 画 SELECT value, coalesce(全部の語('<section class="view" id="' || value || '-' || 工 || '"[\s\S]*?</section>', h) ->> 0, '') FROM 引, json_each('["tmp","gaps"]');
CREATE VIEW 本体(v, o, n) AS SELECT v, e.key, (length(e.value) - length(replace(e.value, '<tr', ''))) / 3 FROM 画, json_each(全部の語('<tbody>[\s\S]*?</tbody>', t)) e;
CREATE VIEW 仮行(n) AS SELECT coalesce((SELECT sum(n) FROM 本体 WHERE v = 'tmp'), 0);
CREATE VIEW 足行(n) AS SELECT coalesce((SELECT n FROM 本体 WHERE v = 'gaps' AND o = 0), 0);
INSERT INTO 比 SELECT 仮行.n, 節.n, '件数: 画面「仮に決めた点」の表が ' || 仮行.n || ' 行で、JSON の ' || 節.n || ' 件でない' FROM 仮行, 節 WHERE k = '仮に決めた点';
INSERT INTO 比 SELECT 足行.n, 節.n, '件数: 画面「足りない箇所」の表が ' || 足行.n || ' 行で、JSON の ' || 節.n || ' 件でない' FROM 足行, 節 WHERE k = '足りない箇所' AND 節.n > 0;

-- シナリオと業務の選択、上の帯
CREATE TABLE 出(id TEXT, o INTEGER);
INSERT INTO 出 SELECT シ, min(i) FROM 事 WHERE シ <> '' GROUP BY シ;
CREATE TABLE 択 AS SELECT CAST(a.key AS INTEGER) AS k, a.value AS v, b.value AS l FROM 切, json_each(全部の語('<option value="([^"]*)"(?: data-biz="[^"]*")?>[^<]*</option>', 選)) a
  JOIN json_each(全部の語('<option value="[^"]*"(?: data-biz="[^"]*")?>([^<]*)</option>', 選)) b ON b.key = a.key;
CREATE TABLE 業択 AS SELECT CAST(a.key AS INTEGER) AS k, a.value AS v, b.value AS l FROM 切, json_each(全部の語('<option value="([^"]*)">[^<]*</option>', 業選)) a
  JOIN json_each(全部の語('<option value="[^"]*">([^<]*)</option>', 業選)) b ON b.key = a.key;
CREATE VIEW 塊数(k, b, n) AS SELECT k, b, (SELECT count(*) FROM 事 WHERE 業 = b) FROM 塊;
INSERT INTO 外 SELECT '選択: 業務の選択の先頭が「すべて」でない' FROM 有 WHERE 業 AND NOT EXISTS (SELECT 1 FROM 業択 WHERE k = 0 AND v = '' AND l = 'すべて');
INSERT INTO 外 SELECT '選択: 業務の選択に「' || b || '(' || n || ')」がない' FROM 塊数, 有 WHERE 有.業 AND NOT EXISTS (SELECT 1 FROM 業択 WHERE v = b AND l = b || '(' || n || ')') ORDER BY k;
INSERT INTO 外 SELECT '選択: 業務が 1 つだけなのに、業務の選択が隠れていない' FROM 有, 複, 引 WHERE 有.業 AND NOT 複.業 AND NOT regexp('<label class="scn-pick" hidden>業務 ', h);
INSERT INTO 外 SELECT '選択: 業務の選択の項目が ' || ((SELECT count(*) FROM 業択) - 1) || ' 個で、業務の数 ' || (SELECT count(*) FROM 塊) || ' 個でない' FROM 有 WHERE 業 AND (SELECT count(*) FROM 業択) <> (SELECT count(*) FROM 塊) + 1;
CREATE TABLE 業表 AS SELECT e.value AS t FROM 引, json_each(全部の語('<table[^>]*data-sec="業務ごとの件数"[\s\S]*?</table>', h)) e;
INSERT INTO 外 SELECT '表: 概要に、業務ごとの件数と結果の表がない' FROM 有 WHERE 業 AND (SELECT count(*) FROM 業表) <> 1;
-- 業務ごとの表と種類ごとの表の 1 行
CREATE VIEW 組(列, 名, 行) AS SELECT 列, 名, '<tr><td>' || 見 || '</td><td class="num">' || count(事.i) || '</td>' || (SELECT group_concat('<td class="num">' || (SELECT count(*) FROM 事 x WHERE CASE g.列 WHEN '業' THEN x.業 ELSE x.種 END = g.名 AND x.果 = 果.r) || '</td>', '' ORDER BY k) FROM 果) || '</tr>'
  FROM (SELECT '業' AS 列, b AS 名, coalesce(nullif(b, ''), '業務なし') AS 見 FROM 塊) g LEFT JOIN 事 ON 事.業 = g.名 GROUP BY g.名;
INSERT INTO 外 SELECT '表: 業務ごとの表の「' || 塊.b || '」の行が、JSON から求めた件数と違う' FROM 塊 JOIN 組 ON 組.名 = 塊.b, 業表, 有 WHERE 有.業 AND (SELECT count(*) FROM 業表) = 1 AND NOT instr(業表.t, 組.行) ORDER BY 塊.k;
INSERT INTO 外 SELECT '選択: 業務を持たない JSON の HTML に、業務の選択か業務ごとの表がある' FROM 有, 切, 引 WHERE 有.シ AND NOT 有.業 AND (業選 <> '' OR regexp('data-sec="業務ごとの件数"', h));
INSERT INTO 外 SELECT '選択: シナリオの選択の先頭が「すべて」でない' FROM 有 WHERE シ AND NOT EXISTS (SELECT 1 FROM 択 WHERE k = 0 AND v = '' AND l = 'すべて');
INSERT INTO 外 SELECT '選択: シナリオの選択の項目が、テストケースが持つシナリオの ID(' || coalesce((SELECT group_concat(id, '、' ORDER BY o) FROM 出), '') || ')と違う' FROM 有
  WHERE シ AND coalesce((SELECT group_concat(v, ',' ORDER BY v) FROM 択 WHERE k > 0), '') <> coalesce((SELECT group_concat(id, ',' ORDER BY id) FROM 出), '');
INSERT INTO 外 SELECT '選択: 項目「' || l || '」が、ID「' || v || '」で始まらない' FROM 択, 有 WHERE 有.シ AND k > 0 AND substr(l, 1, length(v)) <> v ORDER BY k;
CREATE TABLE 帯文 AS SELECT 全部の語('元にしたシナリオ: ([^(<]*)\(シナリオ \d+ 件\)', 帯) ->> 0 AS f, 全部の語('元にしたシナリオ: [^(<]*\(シナリオ (\d+) 件\)', 帯) ->> 0 AS n FROM 切;
INSERT INTO 外 SELECT '帯: 上の帯に「元にしたシナリオ: ' || 名 || '(シナリオ <件数> 件)」がない' FROM 有, 帯文 WHERE シ AND f IS NOT 名;
CREATE VIEW 帯望(n) AS SELECT CASE WHEN json_valid(t) AND json_type(t, '$.シナリオ') = 'array' THEN json_array_length(t, '$.シナリオ') ELSE (SELECT count(*) FROM 出) END FROM 筋;
INSERT INTO 比 SELECT CAST(帯文.n AS INTEGER), 帯望.n, '帯: 上の帯のシナリオが ' || 帯文.n || ' 件で、' || 帯望.n || ' 件でない' FROM 有, 帯文, 帯望 WHERE シ AND f IS 名;
INSERT INTO 外 SELECT 'リンク: 上の帯に、ほかのファイルへのリンクがある(帯は字だけで出す)' FROM 有, 切 WHERE シ AND regexp('<a[ >]', 帯);
INSERT INTO 外 SELECT '選択: シナリオのファイルを持たない JSON の HTML に、シナリオの選択がある' FROM 有, 切, 引 WHERE NOT シ AND (選 <> '' OR 業選 <> '' OR regexp('data-sec="業務ごとの件数"|biz-group|c-biz', h));
INSERT INTO 外 SELECT '帯: シナリオのファイルを持たない JSON の HTML の帯に、シナリオの文かリンクがある' FROM 有, 切 WHERE NOT シ AND (instr(帯, '元にしたシナリオ: ') OR instr(帯, 'シナリオの HTML を開く'));

-- テストの種類。結合は、テストの種類.md の表にある種類が、テストケースが 0 件でも出る
CREATE TABLE 表の行 AS SELECT CAST(e.key AS INTEGER) AS k, e.value AS l FROM 引, json_each(分ける(分ける(分ける(全文(道(道(根, 'references'), 'テストの種類.md')), '(?:^|\n)## 結合(?=\n|$)') ->> 1, '(?:^|\n)## ') ->> 0, '\n')) e WHERE substr(e.value, 1, 1) = '|';
CREATE TABLE 類 AS SELECT n, min(o) AS o FROM (SELECT 刈る(分ける(l, '\|') ->> 1) AS n, k AS o FROM (SELECT *, row_number() OVER (ORDER BY k) AS r FROM 表の行), 有, 引 WHERE r > 2 AND 有.種 AND 工 = '結合'
  UNION ALL SELECT 種, 100000 + i FROM 事 WHERE 種 <> '') GROUP BY n;
CREATE TABLE 札 AS SELECT json_array_length(全部の語('<button type="button" class="tcard"', h)) AS 枚, json_array_length(全部の語('<button type="button" class="tbtn"', h)) AS 個 FROM 引;
INSERT INTO 外 SELECT 'カード: テストの種類のカードが ' || 枚 || ' 枚ある(カードは出さない)' FROM 札, 有 WHERE 種 AND 枚;
INSERT INTO 外 SELECT '切り替え: 種類の切り替えが ' || 個 || ' 個で、すべてと種類 ' || (SELECT count(*) FROM 類) || ' 個の合計 ' || ((SELECT count(*) FROM 類) + 1) || ' 個でない' FROM 札, 有 WHERE 種 AND 個 <> (SELECT count(*) FROM 類) + 1;
INSERT INTO 外 SELECT '表: 概要に、テストの種類ごとの件数と結果の表がない' FROM 切, 有 WHERE 種 AND 種表 = '';
INSERT INTO 外 SELECT '表: 種類ごとの表の「' || 類.n || '」の行が、JSON から求めた件数と違う' FROM 類, 切, 有 WHERE 有.種 AND 種表 <> '' AND NOT instr(種表, '<tr><td>' || replace(類.n, '&', '&amp;') || '</td><td class="num">' || (SELECT count(*) FROM 事 WHERE 種 = 類.n) || '</td>'
  || (SELECT group_concat('<td class="num">' || (SELECT count(*) FROM 事 WHERE 種 = 類.n AND 果 = 果.r) || '</td>', '' ORDER BY k) FROM 果) || '</tr>') ORDER BY o;
INSERT INTO 外 SELECT 'カード: テストの種類を持たない JSON の HTML に、種類のカードか切り替えか表がある' FROM 札, 切, 有, 引 WHERE NOT 有.種 AND (枚 OR 個 OR 種表 <> '' OR regexp('class="tcards', h));
INSERT INTO 外 SELECT '切り替え: サイドバーに、単体・結合・総合の切り替えがある' FROM 引 WHERE regexp('class="sw[ "]|data-s="', h);
INSERT INTO 比 SELECT json_array_length(全部の語('<details class="frow"', h)), n, '件数: 指摘が ' || json_array_length(全部の語('<details class="frow"', h)) || ' 件で、JSON の ' || n || ' 件でない' FROM 引, 節 WHERE k = '指摘';
INSERT INTO 外 SELECT '件数: 指摘-' || (e.value ->> '$.番号') || ' の表示がない' FROM 引, json_each(d, '$.節.テストベースへの指摘') e WHERE NOT instr(h, 'id="指摘-' || (e.value ->> '$.番号') || '"') ORDER BY CAST(e.key AS INTEGER);
INSERT INTO 比 SELECT s ->> ('$.sections.' || j.value), n, '件数: summary の ' || k || ' が JSON の ' || n || ' 件でない' FROM 埋, json_each('["網羅","トレーサビリティ","テスト技法の選定","仮に決めた点","足りない箇所","テストしない範囲","読んだ範囲-ファイル","読んだ範囲-候補","見出しの分け方","指摘"]') j JOIN 節 ON 節.k = j.value
  WHERE coalesce(json_type(s, '$.sections'), 'null') <> 'null' ORDER BY CAST(j.key AS INTEGER);

-- リンクの先と、バッククォート。who- と findings は、画面の JS が絞り込みに読み替える行き先
CREATE TABLE 印 AS SELECT e.value AS id FROM 引, json_each(全部の語('\sid="([^"]+)"', h)) e UNION SELECT id FROM 事;
INSERT INTO 外 SELECT 'リンク: #' || e.value || ' の先がない' FROM 引, json_each(全部の語('href="#([^"]*)"', h)) e WHERE e.value <> '' AND e.value NOT IN (SELECT id FROM 印 WHERE id IS NOT NULL) AND NOT regexp('^who-|^findings(-|$)', e.value) ORDER BY CAST(e.key AS INTEGER);
INSERT INTO 外 SELECT 'バッククォート: HTML の本文に、バッククォートの字が残っている' FROM 引 WHERE instr((SELECT group_concat(b.value, '' ORDER BY b.key) FROM json_each(分ける((SELECT group_concat(a.value, '' ORDER BY a.key) FROM json_each(分ける(h, '<script[\s\S]*?</script>')) a), '<style[\s\S]*?</style>')) b), '`');

-- ブラウザで測った事実の並び。文の字はそのまま外れとし、組は、絞り込みの行数、シナリオの選択、モーダルの中身、はみ出しを比べて外れの行にする
CREATE TABLE 測(n INTEGER PRIMARY KEY, 組 INTEGER, j TEXT);
INSERT INTO 測 SELECT CAST(e.key AS INTEGER), e.type = 'object', e.value FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '測り';
CREATE TABLE 測りの外れ(n INTEGER, 順 INTEGER, 文 TEXT);
INSERT INTO 測りの外れ SELECT n, 0, j FROM 測 WHERE NOT 組;
CREATE TABLE 測り画面 AS SELECT n, j, (j ->> '$.w') || 'px の ' || (j ->> '$."名"') || ' で、' AS 所 FROM 測 WHERE 組 AND j ->> '$."種"' = '画面';
INSERT INTO 測りの外れ
  SELECT n, 1, '高さ: ' || 所 || '画面の高さが ' || (j ->> '$.height') || 'px あり、' || (j ->> '$."上限"') || 'px を超える' FROM 測り画面 WHERE j ->> '$.height' > j ->> '$."上限"'
  UNION ALL SELECT n, 2, '幅: ' || 所 || 'ページの幅が ' || (j ->> '$.page') || 'px あり、画面の幅 ' || (j ->> '$.view') || 'px を超える' FROM 測り画面 WHERE j ->> '$.page' > j ->> '$.view'
  UNION ALL SELECT n, 3 + b.key, '幅: ' || 所 || b.value || ' がはみ出す' FROM 測り画面, json_each(j, '$.bad') b
  UNION ALL SELECT n, 100, '幅: ' || 所 || 'ほかに ' || (j ->> '$.more') || ' 個がはみ出す' FROM 測り画面 WHERE j ->> '$.more' > 0
  UNION ALL SELECT n, 101, '幅: ' || 所 || 'モーダルが横に ' || (j ->> '$.dialogOver') || 'px はみ出す' FROM 測り画面 WHERE j ->> '$.dialogOver' > 1;
INSERT INTO 測りの外れ SELECT n, 0, '絞り込み: ' || (j ->> '$.w') || 'px で' || (j ->> '$."操作"') || ' ' || (j ->> '$.n') || ' 行が出て、' || (j ->> '$."前"') || (j ->> '$.want') || ' 行でない' FROM 測 WHERE 組 AND j ->> '$."種"' = '絞り込み' AND j ->> '$.n' IS NOT j ->> '$.want';
-- 選択の項目の並びによらず比べるため、両方を同じ順に並べる
INSERT INTO 測りの外れ SELECT n, 0, '選択: ' || (j ->> '$.w') || 'px で業務「' || (j ->> '$."業務"') || '」を選ぶと、シナリオの選択が「' || ifnull((SELECT group_concat(ifnull(value, ''), '、' ORDER BY key) FROM json_each(j, '$.opts')), '') || '」で、その業務のシナリオだけでない' FROM 測
  WHERE 組 AND j ->> '$."種"' = '選択' AND (SELECT json_group_array(ifnull(value, '') ORDER BY ifnull(value, '')) FROM json_each(j, '$.opts')) <> (SELECT json_group_array(ifnull(value, '') ORDER BY ifnull(value, '')) FROM json_each(j, '$.want'));
CREATE TABLE 測り窓 AS SELECT n, j, j ->> '$.ID' AS id, (j ->> '$.w') || 'px ' AS 幅 FROM 測 WHERE 組 AND j ->> '$."種"' = 'モーダル';
CREATE TABLE 測り開 AS SELECT * FROM 測り窓 WHERE ifnull(j ->> '$.h.missing', 0) = 0;
INSERT INTO 測りの外れ
  SELECT n, 1, 'モーダル: ' || 幅 || 'で ' || id || ' を # から開けないか、頭に ID、確かめること、対象、結果の札、実施日、実施者、実施した環境のどれかがない' FROM 測り窓 WHERE j ->> '$.h.missing'
  UNION ALL SELECT n, 2, 'モーダル: ' || id || ' の頭が、ID、確かめること、対象、結果の札、実施日、実施者、実施した環境の順でない' FROM 測り開 WHERE NOT ifnull(j ->> '$.h.inOrder', 0)
  UNION ALL SELECT n, 3, 'モーダル: ' || id || ' を開くと ID が「' || (j ->> '$.h.id') || '」になる' FROM 測り開 WHERE j ->> '$.h.id' IS NOT id
  UNION ALL SELECT n, 4, 'モーダル: ' || id || ' の題が「' || (j ->> '$.h.title') || '」で、JSON の確かめることでない' FROM 測り開 WHERE j ->> '$.h.title' IS NOT j ->> '$."題"'
  UNION ALL SELECT n, 5, 'モーダル: ' || id || ' の結果の札が「' || (j ->> '$.h.resultText') || '」で、JSON の「' || (j ->> '$."結果"') || '」でない' FROM 測り開 WHERE j ->> '$.h.resultText' IS NOT j ->> '$."結果"'
  UNION ALL SELECT n, 6, 'モーダル: ' || id || ' の実施日、実施者、ブラウザが JSON と違う(実行前の行は空にする)' FROM 測り開 WHERE j ->> '$.h.date' IS NOT j ->> '$."実施日"' OR j ->> '$.h.who' IS NOT j ->> '$."実施者"' OR j ->> '$.h.env' IS NOT j ->> '$.env'
  UNION ALL SELECT n, 7, 'モーダル: ' || 幅 || 'の ' || id || ' で、2 段目の対象が、モーダルの横幅いっぱいの幅を持たない' FROM 測り開 WHERE NOT ifnull(j ->> '$.h.objectFull', 0)
  UNION ALL SELECT n, 8, 'モーダル: ' || 幅 || 'の ' || id || ' で、3 段目の結果、実施日、実施者、ブラウザのどれかが 1 行で出ない' FROM 測り開 WHERE EXISTS (SELECT 1 FROM json_each(j, '$.h.oneLine') WHERE NOT value)
  UNION ALL SELECT n, 9, 'モーダル: ' || id || ' の確かめることが見出しでない' FROM 測り開 WHERE j ->> '$.h.titleTag' IS NOT 'H2'
  UNION ALL SELECT n, 10, 'モーダル: ' || id || ' の頭の右に、前へ、次へ、閉じるのボタンがない' FROM 測り開 WHERE NOT ifnull(j ->> '$.h.tools', 0)
  UNION ALL SELECT n, 11, 'バッククォート: ' || id || ' のモーダルの見える文に、バッククォートの字が出る' FROM 測り開 WHERE j ->> '$.h.backtick'
  UNION ALL SELECT n, 12, 'モーダル: 保留の ' || id || ' に、保留の箱がない' FROM 測り開 WHERE j ->> '$."結果"' = '保留' AND NOT j ->> '$.holdBox'
  UNION ALL SELECT n, 13, '件数: ' || id || ' の手順の表が ' || (j ->> '$.stepRows') || ' 行で、JSON の ' || (j ->> '$."手順数"') || ' 行でない' FROM 測り開 WHERE j ->> '$.stepRows' IS NOT j ->> '$."手順数"';
INSERT INTO 外 SELECT 文 FROM 測りの外れ ORDER BY n, 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE WHEN EXISTS (SELECT 1 FROM 外) THEN (SELECT json_group_array(m ORDER BY rowid) FROM 外) ELSE (SELECT json_array('問題なし: ' || 画面 || '(テストケース ' || 全 || ' 件、幅 375px と 1280px)') FROM 引, 数) END
  UNION ALL SELECT '後で中止', json_object('理由', 'テスト仕様書の HTML が確かめに外れた(' || (SELECT count(*) FROM 外) || ' 件。標準出力に 1 行 1 件で出した)', '次', '標準出力の外れの行を確かめて、HTMLを作る.mjs か JSON を直してから、もう一度実行する', '終了', 1) WHERE EXISTS (SELECT 1 FROM 外);
-- ■ 仕様書の読み取りの停止.sql
-- 仕様書をブラウザで測る.js が、JSON か HTML を読めないとき、HTML に埋めた欄がないか JSON でないときの止まる文を決める。道と誤りの字は、NUL を SQL に通さないため、{道} {HTML} {誤り} {欄} の差し込み位置にして呼ぶ側が入れる
-- 入力: 種(値: JSON、HTML、欄なし、欄の字)
-- 出す物: 停止([文, 次にすること, 終了コード])
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 停止(種 TEXT, 文 TEXT, 次 TEXT, 終了 INTEGER DEFAULT 8);
INSERT INTO 停止(種, 文, 次) VALUES
  ('JSON', '{道} を読めない({誤り})', 'テストケースの JSON のパスと読む権限を確かめてから、もう一度実行する'),
  ('HTML', '{HTML} を読めない({誤り})', 'HTML のパスと読む権限を確かめてから、もう一度実行する'),
  ('欄なし', '{HTML} に {欄} の欄がない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/HTMLを作る.mjs" で HTML を作り直してから、もう一度実行する'),
  ('欄の字', '{HTML} の {欄} の欄を JSON として読めない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/HTMLを作る.mjs" で HTML を作り直してから、もう一度実行する');
CREATE VIEW 出す物(名前, 中身) AS SELECT '停止', json_array(文, 次, 終了) FROM 停止 WHERE 種 = (SELECT 値 FROM 値 WHERE 名前 = '種');
-- ■ 仕様管理票の欄.sql
-- 仕様管理票の欄の中身と、要確認、対象外の列、一覧に出さない記載を決める。自由な文の列は substr(列, 1) で読み、NUL の手前で切る(SQL の 1 列を JavaScript で読むときと同じ字にするため)。台帳の部品.mjs が、仕様の表を持つ DB(spec.db か、空の表だけのメモリの DB)に temp の表「欄_入(種, a, b)」を作って事実を入れてから流す。種は、工程(a: source_file の工程、b: 状態)、重さ(a: 要件 1 件の 6 列の重さの JSON)、外(a: 対象外の列の名前)。作るのは temp の表と view だけで、DB のファイルは変えない
DROP VIEW IF EXISTS temp.問題; DROP VIEW IF EXISTS temp.要る入力;
DROP VIEW IF EXISTS temp.欄_要の重さ; DROP VIEW IF EXISTS temp.欄_要確認; DROP VIEW IF EXISTS temp.欄_対象外; DROP VIEW IF EXISTS temp.欄_空にする; DROP VIEW IF EXISTS temp.欄_行;
DROP TABLE IF EXISTS temp.欄_列; DROP TABLE IF EXISTS temp.欄_元; DROP TABLE IF EXISTS temp.欄_基; DROP TABLE IF EXISTS temp.欄_詳; DROP TABLE IF EXISTS temp.欄_テ; DROP TABLE IF EXISTS temp.欄_積;
CREATE TEMP VIEW 要る入力(名前) AS SELECT '' WHERE 0;
CREATE TEMP VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TEMP TABLE 欄_列(c INTEGER, 名 TEXT);
INSERT INTO 欄_列 VALUES (0, '基本設計'), (1, '詳細設計'), (2, 'コード'), (3, '単体テスト'), (4, '結合テスト'), (5, '総合テスト');

-- 表に ✕ を出す重さは 2(問い合わせ中)、3(承認のあとの変更)、4(抜け)
CREATE TEMP VIEW 欄_要の重さ(s) AS SELECT value FROM json_each('[0,1,2,3,4,5,6]') WHERE value BETWEEN 2 AND 4;
CREATE TEMP VIEW 欄_要確認(n) AS SELECT count(*) FROM 欄_入 r WHERE r.種 = '重さ' AND EXISTS (SELECT 1 FROM json_each(r.a) x WHERE x.value IN (SELECT s FROM 欄_要の重さ));
-- 読んだファイルが 1 本もない工程の列は、対象外
CREATE TEMP VIEW 欄_対象外(名) AS SELECT 名 FROM 欄_列 WHERE 名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '工程' AND b = '解析した' AND a IS NOT NULL) ORDER BY c;
-- 上流の工程が対象外の記載は、つなぐ先がないので、一覧に出さない
CREATE TEMP VIEW 欄_空にする(k) AS
  SELECT value FROM json_each('["詳細設計","結合テスト"]') WHERE EXISTS (SELECT 1 FROM 欄_入 WHERE 種 = '外' AND a = '基本設計')
  UNION ALL SELECT value FROM json_each('["コード","単体テスト"]') WHERE EXISTS (SELECT 1 FROM 欄_入 WHERE 種 = '外' AND a = '詳細設計');

-- 要件。「書かない」の承認は、入れた順の最初の 1 行を見る。承認の文の後ろの空白は、JavaScript の trimEnd と同じ字を除く
CREATE TEMP TABLE 欄_元 AS SELECT row_number() OVER (ORDER BY r.spec_no) AS i, r.spec_no AS no, r.status IS '有効' AS 有効, r.fp, substr(r.text, 1) AS text, substr(r.doc, 1) AS doc, r.line,
  n.rowid IS NOT NULL AS nd, n.rowid IS NOT NULL AND n.fp_at_approval IS r.fp AS nd合,
  rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) AS nd承認,
  (SELECT count(*) FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効') AS 基の数
  FROM requirement r LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = r.spec_no AND x.layer = '基本設計' ORDER BY x.rowid LIMIT 1);
CREATE INDEX temp.欄_元の番 ON 欄_元(i);
CREATE TEMP TABLE 欄_基 AS SELECT e.i, row_number() OVER (PARTITION BY e.i ORDER BY l.bd, l.rowid) AS b, l.bd, l.req_fp, l.bd_fp, l.approval_id, d.status, substr(d.doc, 1) AS doc, d.line, substr(d.text, 1) AS text, d.fp
  FROM 欄_元 e JOIN req_basic_link l ON l.req = e.no AND l.state = '有効' LEFT JOIN basic_design d ON d.spec_no = l.bd WHERE e.有効;
CREATE INDEX temp.欄_基の番 ON 欄_基(i, b);
CREATE TEMP TABLE 欄_詳 AS SELECT g.i, g.b, row_number() OVER (PARTITION BY g.i, g.b ORDER BY y.dd, y.rowid) AS d, g.bd, g.fp AS 上fp, g.text AS 上text,
  y.dd, y.bd_fp, y.dd_fp, y.approval_id, x.status, substr(x.doc, 1) AS doc, x.line, substr(x.text, 1) AS text, x.fp
  FROM 欄_基 g JOIN basic_detail_link y ON y.bd = g.bd AND y.state = '有効' LEFT JOIN detailed_design x ON x.spec_no = y.dd WHERE g.status IS '有効';
CREATE INDEX temp.欄_詳の番 ON 欄_詳(i, b);

-- 欄に積む行。並びは a(部分)、b(基本設計の順)、s、d(詳細設計の順)、t、n
CREATE TEMP TABLE 欄_積(i INTEGER, c INTEGER, a INTEGER, b INTEGER, s INTEGER, d INTEGER, t INTEGER, n INTEGER, x TEXT, y TEXT, z TEXT);
-- 今の文書にない要件
INSERT INTO 欄_積 SELECT i, c, 0, 0, 0, 0, 0, 0, no, CASE WHEN coalesce(doc, '') <> '' THEN doc || ' ' || coalesce(line, 'null') || ' 行' ELSE 'なし' END, 'この要件は、今の文書にない(文書から消えた仕様)' FROM 欄_元, 欄_列 WHERE NOT 有効;
-- 「下流を書かない」の承認
INSERT INTO 欄_積 SELECT i, c, 1, 0, 0, 0, 0, 0, no, nd承認, '書かないと承認済み' FROM 欄_元, 欄_列 WHERE 有効 AND nd合 AND 基の数 = 0 AND c < 5;
INSERT INTO 欄_積 SELECT i, 0, 1, 0, 0, 0, 0, 0, no, nd承認, '「書かない」と承認したあとに、要件の中身が変わった。承認は使わない' FROM 欄_元
  WHERE 有効 AND NOT (nd合 AND 基の数 = 0) AND nd AND NOT nd合;
-- 基本設計の行。中身は、今の中身に、承認のあとの変更(下流と上流)を続ける
INSERT INTO 欄_積 SELECT g.i, 0, 2, g.b, 0, 0, 0, 0, g.bd,
  CASE WHEN g.status IS NOT '有効' THEN 'なし' WHEN coalesce(g.doc, '') <> '' THEN g.doc || ' ' || coalesce(g.line, 'null') || ' 行' ELSE 'なし' END,
  CASE WHEN g.status IS NOT '有効' THEN g.bd || ' は、今の文書にない' ELSE coalesce(g.text, 'null')
    || CASE WHEN g.bd_fp IS g.fp THEN '' ELSE '(承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = g.bd AND v.fp = g.bd_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || CASE WHEN coalesce(g.approval_id, 0) <> 0 AND p.approval_id IS NOT NULL
         THEN rtrim('。承認 ' || coalesce(substr(p.approved_at, 1), '') || ' ' || coalesce(substr(p.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE '' END || ')' END
    || CASE WHEN coalesce(g.req_fp, '') = '' OR g.req_fp IS e.fp THEN '' ELSE '(上流 ' || e.no || ' が承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = e.no AND v.fp = g.req_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || '。今の中身: ' || coalesce(e.text, 'null') || ')' END END
  FROM 欄_基 g JOIN 欄_元 e ON e.i = g.i LEFT JOIN approval p ON p.approval_id = g.approval_id;
-- 詳細設計がない基本設計
INSERT INTO 欄_積 SELECT g.i, l.c, 2, g.b, 2, 0, 0, 0, g.bd,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE 'なし' END,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN '書かないと承認済み' ELSE g.bd || ' の下流の詳細設計がない' END
  FROM 欄_基 g JOIN 欄_列 l ON l.c IN (1, 2, 3) LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = g.bd AND x.layer = '詳細設計' ORDER BY x.rowid LIMIT 1)
  WHERE g.status IS '有効' AND NOT EXISTS (SELECT 1 FROM 欄_詳 q WHERE q.i = g.i AND q.b = g.b);
-- 詳細設計の行
INSERT INTO 欄_積 SELECT g.i, 1, 2, g.b, 3, g.d, 0, 0, g.dd,
  CASE WHEN g.status IS NOT '有効' THEN 'なし' WHEN coalesce(g.doc, '') <> '' THEN g.doc || ' ' || coalesce(g.line, 'null') || ' 行' ELSE 'なし' END,
  CASE WHEN g.status IS NOT '有効' THEN g.dd || ' は、今の文書にない' ELSE coalesce(g.text, 'null')
    || CASE WHEN g.dd_fp IS g.fp THEN '' ELSE '(承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = g.dd AND v.fp = g.dd_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || CASE WHEN coalesce(g.approval_id, 0) <> 0 AND p.approval_id IS NOT NULL
         THEN rtrim('。承認 ' || coalesce(substr(p.approved_at, 1), '') || ' ' || coalesce(substr(p.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE '' END || ')' END
    || CASE WHEN coalesce(g.bd_fp, '') = '' OR g.bd_fp IS g.上fp THEN '' ELSE '(上流 ' || g.bd || ' が承認のあとに変わった。承認したときの中身: '
      || coalesce((SELECT coalesce(substr(v.text, 1), 'null') FROM entry_version v WHERE v.spec_no = g.bd AND v.fp = g.bd_fp ORDER BY v.run_id DESC LIMIT 1), '残っていない')
      || '。今の中身: ' || coalesce(g.上text, 'null') || ')' END END
  FROM 欄_詳 g LEFT JOIN approval p ON p.approval_id = g.approval_id;
-- コードの行。関数がないときは、承認の合否で分ける
INSERT INTO 欄_積 SELECT g.i, 2, 2, g.b, 3, g.d, 1, 0, g.dd,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE 'なし' END,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS g.fp THEN '書かないと承認済み' ELSE g.dd || ' の番号を持つ関数がない' END
  FROM 欄_詳 g LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = g.dd AND x.layer = 'コード' ORDER BY x.rowid LIMIT 1)
  WHERE g.status IS '有効' AND NOT EXISTS (SELECT 1 FROM detail_code_link k WHERE k.dd = g.dd AND k.state = '有効');
INSERT INTO 欄_積 SELECT g.i, 2, 2, g.b, 3, g.d, 1, row_number() OVER (PARTITION BY g.i, g.b, g.d ORDER BY k.sym_key, k.rowid), g.dd,
  CASE WHEN coalesce(substr(m.file, 1), '') <> '' THEN substr(m.file, 1) || ' ' || coalesce(m.line, 'null') || ' 行' ELSE 'なし' END,
  CASE WHEN coalesce(substr(m.name, 1), '') <> '' THEN '関数 ' || substr(m.name, 1) || CASE WHEN m.fp IS NOT k.sym_fp THEN '(承認のあとに変わった)' ELSE '' END ELSE '関数が今のコードにない' END
  FROM 欄_詳 g JOIN detail_code_link k ON k.dd = g.dd AND k.state = '有効' LEFT JOIN code_symbol m ON m.sym_key = k.sym_key WHERE g.status IS '有効';
-- 下流の基本設計がない要件
INSERT INTO 欄_積 SELECT i, c, 3, 0, 0, 0, 0, 0, no, 'なし', CASE c WHEN 0 THEN no || ' の下流の基本設計がない' ELSE '上流の基本設計がないため、たどれない' END
  FROM 欄_元, 欄_列 WHERE 有効 AND 基の数 = 0 AND NOT nd合 AND c < 5;

-- テストの欄(単体、結合、総合)。番号を持つテスト、承認したつながり、どちらもないときの順
CREATE TEMP TABLE 欄_テ(i INTEGER, c INTEGER, a INTEGER, b INTEGER, s INTEGER, d INTEGER, t INTEGER, no TEXT, level TEXT, fp TEXT);
INSERT INTO 欄_テ SELECT i, 3, 2, b, 3, d, 2, dd, '単体', fp FROM 欄_詳 WHERE status IS '有効';
INSERT INTO 欄_テ SELECT i, 4, 2, b, 1, 0, 0, bd, '結合', fp FROM 欄_基 WHERE status IS '有効';
INSERT INTO 欄_テ SELECT i, 5, 4, 0, 0, 0, 0, no, '総合', fp FROM 欄_元 WHERE 有効;
INSERT INTO 欄_積 SELECT q.i, q.c, q.a, q.b, q.s, q.d, q.t, row_number() OVER (PARTITION BY q.rowid ORDER BY m.file, m.line, m.rowid), q.no, coalesce(substr(m.file, 1), 'null') || ' ' || coalesce(m.line, 'null') || ' 行', substr(m.name, 1)
  FROM 欄_テ q JOIN test_case m ON m.ref_no = q.no AND m.level = q.level;
INSERT INTO 欄_積 SELECT q.i, q.c, q.a, q.b, q.s, q.d, q.t, 1000000000 + row_number() OVER (PARTITION BY q.rowid ORDER BY k.test_key, k.rowid), q.no,
  CASE WHEN coalesce(substr(m.file, 1), '') <> '' THEN substr(m.file, 1) || ' ' || coalesce(m.line, 'null') || ' 行' ELSE 'なし' END,
  coalesce(substr(m.name, 1), 'テストが今の文書にない') || CASE WHEN coalesce(substr(m.name, 1), '') = '' OR m.fp IS NOT k.test_fp OR k.spec_fp IS NOT q.fp THEN '(承認のあとに変わった)' ELSE '(承認した)' END
  FROM 欄_テ q JOIN test_link k ON k.spec_no = q.no AND k.level = q.level AND k.state = '有効' LEFT JOIN test_case m ON m.test_key = k.test_key;
INSERT INTO 欄_積 SELECT q.i, q.c, q.a, q.b, q.s, q.d, q.t, 0, q.no,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS q.fp THEN rtrim('承認 ' || coalesce(substr(n.approved_at, 1), '') || ' ' || coalesce(substr(n.approved_by, 1), ''), char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)) ELSE 'なし' END,
  CASE WHEN n.rowid IS NOT NULL AND n.fp_at_approval IS q.fp THEN '書かないと承認済み' ELSE q.no || ' の番号を持つ' || q.level || 'テストがない' END
  FROM 欄_テ q LEFT JOIN no_downstream n ON n.rowid = (SELECT x.rowid FROM no_downstream x WHERE x.no = q.no AND x.layer = q.level || 'テスト' ORDER BY x.rowid LIMIT 1)
  WHERE NOT EXISTS (SELECT 1 FROM test_case m WHERE m.ref_no = q.no AND m.level = q.level)
    AND NOT EXISTS (SELECT 1 FROM test_link k WHERE k.spec_no = q.no AND k.level = q.level AND k.state = '有効');

-- 対象外の列は、ほかの中身を出さず、対象外の 1 行だけにする
DELETE FROM 欄_積 WHERE c IN (SELECT c FROM 欄_列 WHERE 名 IN (SELECT a FROM 欄_入 WHERE 種 = '外'));
INSERT INTO 欄_積 SELECT i, c, 5, 0, 0, 0, 0, 0, no, 'なし', 'この工程のファイルがないため、対象外' FROM 欄_元, 欄_列 WHERE 名 IN (SELECT a FROM 欄_入 WHERE 種 = '外');
-- 問い合わせ中。「同じ仕様か」は工程の抜けではないので、置く列が対象外のときは、対象外でない最初の列に出し、ほかの種類は出さない
INSERT INTO 欄_積 SELECT e.i, CASE WHEN l.名 IN (SELECT a FROM 欄_入 WHERE 種 = '外') THEN (SELECT min(c) FROM 欄_列 WHERE 名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '外')) ELSE l.c END,
  6, l.c, 0, 0, 0, p.pending_id, e.no, 'なし', '問い合わせ中(' || substr(p.kind, 1) || '): ' || coalesce(substr(p.question, 1), '')
  FROM pending p JOIN 欄_元 e ON e.no = p.req JOIN 欄_列 l ON l.名 = p.col
  WHERE e.有効 AND (l.名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '外')
    OR (p.kind = '同じ仕様か' AND EXISTS (SELECT 1 FROM 欄_列 x WHERE x.名 NOT IN (SELECT a FROM 欄_入 WHERE 種 = '外'))));

CREATE TEMP VIEW 欄_行(i, c, x, y, z) AS SELECT i, c, x, y, z FROM 欄_積 ORDER BY i, c, a, b, s, d, t, n;
-- ■ 仕様管理票の確かめ.sql
-- 仕様管理票の HTML が、決めた形(外のファイルを読まない、表の見出しと件数と機能の行が中の JSON と合う、表の外の文が題と 1 行だけ)かを確かめる。値「html」に全文を渡し、出す物に errors(外れの文の配列)、要確認、仕様 を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 票 AS SELECT 値 AS h FROM 値 WHERE 名前 = 'html';
CREATE TABLE 外(m TEXT);
CREATE TABLE 欄(k INTEGER, n TEXT);
INSERT INTO 欄 SELECT key, value FROM json_each('["基本設計","詳細設計","コード","単体テスト","結合テスト","総合テスト"]');
CREATE TABLE 切 AS SELECT
  coalesce(全部の語('<table id="main"[^>]*>([\s\S]*?)</table>', h) ->> 0, '') AS 表,
  coalesce(全部の語('<p class="so-sub" id="meta">([^<]*)</p>', h) ->> 0, '') AS 行1,
  全部の語('<script id="ledger-data" type="application/json">([\s\S]*?)</script>', h) ->> 0 AS v,
  coalesce(全部の語('<script[^>]*id="ledger-data"[^>]*>[\s\S]*?</script>', h) ->> 0, '') AS 埋 FROM 票;
CREATE TABLE 中 AS SELECT CASE WHEN json_valid(v) THEN v END AS d FROM 切;
CREATE TABLE 行 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$[0]' AS 番号, e.value ->> '$[1]' AS 機能, coalesce(json_type(e.value, '$[4]') = 'array', 0) AS 並, CASE WHEN json_type(e.value, '$[4]') = 'array' THEN e.value -> '$[4]' ELSE '[]' END AS a
  FROM 中, json_each(CASE WHEN json_type(d, '$.rows') = 'array' THEN d -> '$.rows' ELSE '[]' END) e;
CREATE TABLE 印 AS SELECT 行.i, CAST(x.key AS INTEGER) AS j, x.value AS v, x.type AS t FROM 行, json_each(行.a) x;
CREATE INDEX 印の位置 ON 印(i, j);
CREATE TABLE 要 AS SELECT DISTINCT i FROM 印 WHERE v BETWEEN 2 AND 4;

INSERT INTO 外 SELECT '外のファイルへの参照がある' FROM 票, 切 WHERE regexp('<script[^>]*\ssrc=|<link\s|<img\s|@import|url\(|https?://', CASE 埋 WHEN '' THEN h ELSE replace(h, 埋, '') END);
INSERT INTO 外 SELECT '詳細のモーダルの中身(JSON)が HTML の中にない' FROM 中
  WHERE d IS NULL OR coalesce(json_type(d, '$.rows'), '') <> 'array' OR coalesce(d ->> '$.detail', '') IN ('', 0) OR coalesce(d ->> '$.files', '') IN ('', 0);
CREATE TABLE 頭 AS SELECT 全部の語('<th[^>]*>(?:<span>)?([^<]+)', coalesce(全部の語('<tr>([\s\S]*?)</tr>', 表) ->> 0, '')) AS j FROM 切;
INSERT INTO 外 SELECT '表の見出しが 8 列(番号、機能 / 仕様、' || (SELECT group_concat(n, '、' ORDER BY k) FROM 欄) || ')でない: ' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j)), '')
  FROM 頭 WHERE j <> (SELECT json_group_array(n ORDER BY k) FROM (SELECT -2 AS k, '番号' AS n UNION ALL SELECT -1, '機能 / 仕様' UNION ALL SELECT k, n FROM 欄));
CREATE TABLE 件 AS SELECT regexp('^要確認 [0-9]+ 件\(仕様 [0-9]+ 件\)$', 行1) AS 形, CAST(全部の語('^要確認 ([0-9]+)', 行1) ->> 0 AS INTEGER) AS 要, CAST(全部の語('\(仕様 ([0-9]+)', 行1) ->> 0 AS INTEGER) AS 全, 行1 FROM 切;
INSERT INTO 外 SELECT '上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形でない: ' || 行1 FROM 件 WHERE NOT 形;
INSERT INTO 外 SELECT m FROM (
  SELECT i, -1 AS j, coalesce(番号, 'undefined') || ' の記号が 6 列の 0 から 6 の整数でない' AS m FROM 行
    WHERE NOT 並 OR json_array_length(a) <> 6 OR EXISTS (SELECT 1 FROM 印 WHERE 印.i = 行.i AND (t NOT IN ('integer', 'real') OR v <> CAST(v AS INTEGER) OR v NOT BETWEEN 0 AND 6))
  UNION ALL SELECT 印.i, 印.j, 番号 || ' の ' || n || ' が空なのに、左の列に ✕ も対象外もない' FROM 印 JOIN 行 USING (i) JOIN 欄 ON 欄.k = 印.j
    WHERE v = 5 AND t IN ('integer', 'real') AND NOT EXISTS (SELECT 1 FROM 印 y WHERE y.i = 印.i AND y.j < 印.j AND (y.v BETWEEN 2 AND 4 OR y.v = 6))
) ORDER BY i, j;
CREATE VIEW 数(要, 全) AS SELECT (SELECT count(*) FROM 要), (SELECT count(*) FROM 行);
CREATE VIEW 行あり(x) AS SELECT 1 FROM 中 WHERE json_type(d, '$.rows') = 'array';
INSERT INTO 外 SELECT '上の 1 行の件数(' || 件.要 || '、' || 件.全 || ')が、表の要確認 ' || 数.要 || ' 件、仕様 ' || 数.全 || ' 件と違う' FROM 件, 数, 行あり WHERE 形 AND (件.要 <> 数.要 OR 件.全 <> 数.全);

-- 機能の行(class が g の行)ごとの、名前、要確認の件数、6 つの欄の記号の数
CREATE TABLE 群 AS SELECT CAST(e.key AS INTEGER) AS i,
  replace(replace(replace(replace(全部の語('<td></td><td>([\s\S]*?) 要確認 [0-9]+ 件</td>', e.value) ->> 0, '&amp;', '&'), '&lt;', '<'), '&gt;', '>'), '&quot;', '"') AS 名,
  CAST(全部の語(' 要確認 ([0-9]+) 件</td>', e.value) ->> 0 AS INTEGER) AS n,
  json_array_length(全部の語('<td class="m (?:ng|ok|na)">(?:✕|●|−|対象外|)</td>', coalesce(全部の語(' 要確認 [0-9]+ 件</td>([\s\S]*?)</tr>', e.value) ->> 0, ''))) AS 欄数
  FROM 切, 行あり, json_each(全部の語('<tr class="g"[^>]*><td></td><td>[\s\S]*? 要確認 [0-9]+ 件</td>[\s\S]*?</tr>', 表)) e;
CREATE TABLE 機能 AS SELECT 機能 AS 名, sum(i IN (SELECT i FROM 要)) AS n FROM 行 GROUP BY 機能;
CREATE INDEX 機能の名 ON 機能(名);
INSERT INTO 外 SELECT '機能の行が ' || (SELECT count(*) FROM 群) || ' 件で、機能の数 ' || (SELECT count(*) FROM 機能) || ' と違う' FROM 行あり WHERE (SELECT count(*) FROM 群) <> (SELECT count(*) FROM 機能);
INSERT INTO 外 SELECT '機能の行が、要確認の多い順でない' FROM (SELECT i, n, lag(n) OVER (ORDER BY i) AS 前 FROM 群) WHERE 前 < n ORDER BY i;
INSERT INTO 外 SELECT m FROM (
  SELECT i, 0 AS o, '機能「' || 名 || '」の要確認の件数が、表と違う' AS m FROM 群 WHERE NOT EXISTS (SELECT 1 FROM 機能 f WHERE f.名 = 群.名 AND f.n = 群.n)
  UNION ALL SELECT i, 1, '機能「' || 名 || '」の欄の記号が 6 つでない' FROM 群 WHERE 欄数 <> 6
) ORDER BY i, o;

INSERT INTO 外 SELECT '検索欄の「探す」がない' FROM 票 WHERE NOT instr(h, 'placeholder="探す"');
INSERT INTO 外 SELECT '切り替えのボタンの JS がない' FROM 票 WHERE NOT instr(h, 'so-theme');
-- 表の外の文。style、script、table、dialog、最初の title の中身と、残りのタグと、続く空白を除く
CREATE TABLE 見1 AS SELECT (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(h, '<style>[\s\S]*?</style>'))), '<script[^>]*>[\s\S]*?</script>'))), '<table[\s\S]*?</table>'))), '<dialog[\s\S]*?</dialog>'))) AS s FROM 票;
CREATE TABLE 見2 AS SELECT CASE WHEN t IS NULL THEN s ELSE substr(s, 1, instr(s, t) - 1) || substr(s, instr(s, t) + length(t)) END AS s FROM (SELECT s, 全部の語('<title>[\s\S]*?</title>', s) ->> 0 AS t FROM 見1);
CREATE TABLE 見 AS SELECT 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(s, '<[^>]+>'))), '\s+')))) AS s FROM 見2;
INSERT INTO 外 SELECT '表の外の文が、題と上の 1 行だけでない: ' || substr(見.s, 1, 80) FROM 見, 切 WHERE 見.s IS NOT '仕様管理票 ' || 行1;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'errors', (SELECT json_group_array(m ORDER BY rowid) FROM 外)
  UNION ALL SELECT '要確認', 要 FROM 数
  UNION ALL SELECT '仕様', 全 FROM 数;
-- ■ 保留の行の採否.sql
-- 欄「保留にした行」の行のうち、保留にする行の番号を決める(test-cases.mjs の heldMap)。ID と理由がどちらも空でない行で、同じ ID は先の行だけ
-- 入力: 行 の欄「行」は [{ID, 理由}] の配列。ID は刈った ID の hex、理由 は理由が空でないか(0 か 1)
-- 出す物: 行(保留にする行の番号の配列)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."ID"' AS id, e.value ->> '$."理由"' AS 理 FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '行';
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_group_array(i ORDER BY i) FROM (SELECT min(i) AS i FROM 事 WHERE id <> '' AND 理 GROUP BY id);
-- ■ 候補の名前.sql
-- 崩れの候補の文を、読点で分けた名前の並びにする。かぎ括弧と丸括弧の中の読点では分けない。parse-reply.js の splitCandidates が、judgeSync で動かす
-- 値「文」は候補の文。出す物の labels は、前後の空白を除いた、空でない名前の並び
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('文');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- JavaScript の trim が除く空白の字
CREATE TABLE 空白 AS SELECT char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279) AS 字;
-- 深さは、開く括弧で 1 増え、閉じる括弧で 1 減る(0 より下げない)。深さ 0 の読点で切る
CREATE TABLE 字 AS WITH RECURSIVE 文(t) AS (SELECT 値 FROM 値 WHERE 名前 = '文'), 読む(i, c, 深さ, 組) AS (
  SELECT 0, '', 0, 0
  UNION ALL
  SELECT i + 1, substr(t, i + 1, 1),
    CASE WHEN instr('「(（', substr(t, i + 1, 1)) THEN 深さ + 1 WHEN instr('」)）', substr(t, i + 1, 1)) THEN max(0, 深さ - 1) ELSE 深さ END,
    組 + (深さ = 0 AND c = '、')
  FROM 読む, 文 WHERE i < length(t))
  SELECT i, c, 深さ = 0 AND c = '、' AS 切る, 組 FROM 読む WHERE i > 0;
CREATE VIEW 名前の並び(組, 名前) AS SELECT 組, trim(group_concat(c, '' ORDER BY i), (SELECT 字 FROM 空白)) FROM 字 WHERE NOT 切る GROUP BY 組;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'labels', json_group_array(名前 ORDER BY 組) FROM 名前の並び WHERE 名前 <> '';
-- ■ 値の使いみち.sql
-- 目的: 画面の見た目の現状調査結果の値と部品を、値の使いみちの表(assets/値の使いみちの表.json)で判定し、値の使いみちごとの見つかり方を作る
-- 使い方: 決まりの「-- 先に:」で、決まり/まとめ.sql/調査結果を読む.sql の次に読む。部品を足すときは、表「部品表」に行を足してから、ビュー「見つかり方」を読む。調査結果の値のほかの使われ方も判定するときは、先に、表「使い所」(性質, 選)に行を入れておく。調査結果にない値も同じ決まりでそろえるときは、先に、表「足す値」(種類, i, 値)に行を入れておく
-- 表を JavaScript から渡して判定だけに使うとき(決まり/まとめ.sql/値の使いみちの材料.sql)は、先に作った表を残すので、「IF NOT EXISTS」の表は、ここでは作らない
-- 出すもの: 表「使いみちの表」(形, j)、表「使い」(u, v, 種類)、表「値の候補」(種類, i, 値, 同, 数, 出現, 測。測 が 1 の行は、表「足す値」の値)、表「使い当たり」(u, 性質, 選)、ビュー「見つかり方」(u, v)
CREATE TABLE IF NOT EXISTS 使いみちの表 AS SELECT 形, CASE WHEN 形 ->> 'code' = 0 THEN 読み解く(全文(道(スキル, 'assets/値の使いみちの表.json'))) END j FROM (SELECT スキル, 形の外れ(スキル || '/references/値の使いみちの表.schema.json', 道(スキル, 'assets/値の使いみちの表.json')) 形 FROM 調査の引);
CREATE TABLE IF NOT EXISTS 使い AS SELECT key u, value v, value ->> '値の種類' 種類 FROM 使いみちの表, json_each(j, '$.使いみち');
-- 1 つに決まる値だけを候補にする。変数の参照、計算の式、形の違う値は候補にしない。空白と大文字小文字だけが違う値は、同じ値とする
CREATE TABLE IF NOT EXISTS 足す値(種類 TEXT, i INTEGER, 値 TEXT);
CREATE TABLE 値の候補 AS SELECT 種類, i, 値, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(lower(値), '\s+'))) 同, 数, 出現, 測 FROM (
  SELECT 種類, i, CASE WHEN regexp('var\(|calc\(|#\{|\$', lower(t)) THEN NULL WHEN 種類 = '書体' THEN nullif(replace(replace(t, '"', ''), '''', ''), '')
      WHEN 種類 IN ('文字の大きさ', '角の丸み', '余白') THEN iif(regexp('^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)$', lower(t)), t, NULL)
      WHEN 種類 = '色' THEN iif(regexp('^(#[0-9a-f]{3}|#[0-9a-f]{6}|(rgb|hsl)a?\([^()]*\))$', lower(t)), t, NULL)
      WHEN 種類 = '行の高さ' THEN iif(regexp('^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)?$', lower(t)), t, NULL)
      WHEN 種類 = '文字の太さ' THEN iif(lower(t) = 'normal', '400', iif(lower(t) = 'bold', '700', iif(regexp('^[1-9]00$', t), t, NULL))) ELSE nullif(t, '') END 値, 数, 出現, 測
  FROM (SELECT k.key 種類, e.key i, 刈る(e.value ->> '値') t, e.value ->> '回数' 数, e.value -> '出現' 出現, 0 測 FROM 調査, json_each(戻した形, '$.値') k, json_each(k.value) e
    UNION ALL SELECT 種類, i, 刈る(値), NULL, NULL, 1 FROM 足す値)) WHERE 値 IS NOT NULL;
CREATE TABLE 値の所 AS SELECT c.種類, c.同, c.i, o.key k, lower(ifnull(o.value ->> 'プロパティ', '')) 性質, ifnull(o.value ->> 'セレクタ', '') 選, o.value v FROM 値の候補 c, json_each(出現) o WHERE NOT 測 AND c.種類 IN (SELECT 種類 FROM 使い);
CREATE INDEX 値の所の鍵 ON 値の所(種類, 同);
CREATE TABLE IF NOT EXISTS 使い所(性質 TEXT, 選 TEXT);
INSERT INTO 使い所 SELECT DISTINCT 性質, 選 FROM 値の所;
-- セレクタを、括弧の外のカンマで 1 つずつに分け、括弧の外の空白と結合子で区切った最後の塊(最後の要素)を取る
CREATE TABLE 選の分け AS WITH RECURSIVE 字(選, p, 深, c) AS (
    SELECT 選, 0, 0, '' FROM (SELECT DISTINCT 選 FROM 使い所) WHERE instr(選, '(') OR instr(選, '[') OR instr(選, ')') OR instr(選, ']')
    UNION ALL SELECT 選, p + 1, CASE WHEN substr(選, p + 1, 1) IN ('(', '[') THEN 深 + 1 WHEN substr(選, p + 1, 1) IN (')', ']') THEN max(0, 深 - 1) ELSE 深 END, substr(選, p + 1, 1) FROM 字 WHERE p < length(選))
  SELECT 選, group_concat(iif(深 = 0 AND c = ',', char(1), c), '' ORDER BY p) a, group_concat(CASE WHEN 深 = 0 AND c = ',' THEN char(1) WHEN 深 = 0 AND p > 0 AND regexp('^[\s>+~]$', c) THEN char(2) ELSE c END, '' ORDER BY p) b FROM 字 GROUP BY 選
  UNION ALL SELECT 選, replace(選, ',', char(1)), (SELECT group_concat(value, char(2) ORDER BY key) FROM json_each(分ける(replace(選, ',', char(1)), '[\s>+~]'))) FROM (SELECT DISTINCT 選 FROM 使い所) WHERE NOT (instr(選, '(') OR instr(選, '[') OR instr(選, ')') OR instr(選, ']'));
CREATE TABLE 塊 AS SELECT 選, s, 尾, lower(ifnull(全部の語('^[a-zA-Z][\w-]*', 素) ->> 0, '')) タグ, lower(全部の語('\.([\w-]+)', 素)) クラス FROM (
  SELECT 選, s, 尾, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(尾, '\([^)]*\)'))), '\[[^\]]*\]'))) 素 FROM (
    SELECT 選, lower(刈る(x.value)) s, 刈る(ifnull((SELECT value FROM json_each(分ける(分ける(b, char(1)) ->> x.key, char(2))) WHERE value <> '' ORDER BY key DESC LIMIT 1), '')) 尾 FROM 選の分け, json_each(分ける(a, char(1))) x WHERE 刈る(x.value) <> ''));
-- 当たらないセレクタの形(「または」で並べた条件)に当たるセレクタを除き、使われ方(「または」で並べ、中の欄を「かつ」で結んだ条件)に当たる所を選ぶ。文字の並びは、大文字と小文字を区別しない
CREATE INDEX 塊の鍵 ON 塊(選);
CREATE TABLE 使い塊 AS SELECT u, 選, s, 尾, タグ FROM 使い, 塊 b WHERE NOT EXISTS(SELECT 1 FROM json_each(v, '$.当たらないセレクタの形') e WHERE
    b.タグ IN (SELECT value FROM json_each(e.value, '$.最後の要素のタグ'))
    OR (e.value -> 'どこかにある状態の語' IS NOT NULL AND regexp('(?::|\[|\.[\w-]*)(?:' || (SELECT group_concat(value, '|') FROM json_each(e.value, '$.どこかにある状態の語')) || ')', s))
    OR EXISTS(SELECT 1 FROM json_each(e.value, '$.最後の要素のクラスの名前に含む語') w, json_each(b.クラス) c WHERE instr(c.value, lower(w.value)) > 0)
    OR (e.value -> 'セレクタの文字の並び' IS NOT NULL AND regexp(e.value ->> 'セレクタの文字の並び', s)));
CREATE INDEX 使い所の鍵 ON 使い所(選);
CREATE TABLE 使い当たり AS SELECT DISTINCT t.u, p.性質, p.選 FROM 使い塊 t JOIN 使い USING (u), json_each(v, '$.使われ方') c JOIN 使い所 p ON p.選 = t.選 WHERE c.value <> '{}'
    AND (c.value -> 'プロパティが等しい' IS NULL OR 性質 IN (SELECT value FROM json_each(c.value, '$.プロパティが等しい')))
    AND (c.value -> 'プロパティの頭' IS NULL OR EXISTS(SELECT 1 FROM json_each(c.value, '$.プロパティの頭') h WHERE substr(性質, 1, length(h.value)) = h.value))
    AND (c.value -> '型のセレクタ' IS NULL OR regexp('(?<=^|[\s>+~,()])(?:' || (SELECT group_concat(value, '|') FROM json_each(c.value, '$.型のセレクタ')) || ')(?=$|[\s:.\[#>+~,()])', s))
    AND (c.value -> '最後の要素の型のセレクタ' IS NULL OR タグ IN (SELECT value FROM json_each(c.value, '$.最後の要素の型のセレクタ')))
    AND (c.value -> 'セレクタの文字の並び' IS NULL OR regexp(c.value ->> 'セレクタの文字の並び', s))
    AND (c.value -> '最後の要素の文字の並び' IS NULL OR regexp(c.value ->> '最後の要素の文字の並び', lower(尾)));
CREATE INDEX 使い当たりの鍵 ON 使い当たり(u, 性質, 選);
-- 使われ方の場所の多い値から並べる。同じ数の値は、全体の回数の多い順、値の文字の順とする。文字の順は、JavaScript と同じ UTF-16 の順にするため、U+E000 から U+FFFF の字を、補助の面の字のあとに置く
CREATE TABLE IF NOT EXISTS 使った値 AS SELECT u, 種類, 同, 値, 数, 当, row_number() OVER (PARTITION BY u ORDER BY 当 DESC, 数 DESC, (SELECT group_concat(printf('%06X', unicode(value) + iif(unicode(value) BETWEEN 57344 AND 65535, 1114112, 0)), '' ORDER BY key) FROM json_each(分ける(値, '')))) 位 FROM (
  SELECT u, 種類, 同, 値, 数, (SELECT count(*) FROM 値の所 o JOIN 使い当たり h ON h.u = 使い.u AND h.性質 = o.性質 AND h.選 = o.選 WHERE o.種類 = 使い.種類 AND o.同 = g.同) 当
  FROM 使い JOIN (SELECT 種類, 同, json_group_array(値 ORDER BY i) ->> 0 値, total(数) 数 FROM 値の候補 WHERE NOT 測 GROUP BY 種類, 同) g USING (種類)) WHERE 当 > 0;
CREATE TABLE 決まり AS SELECT u, EXISTS(SELECT 1 FROM 使った値 a WHERE a.u = 使い.u AND 位 = 1 AND 当 >= 2 AND 当 > ifnull((SELECT 当 FROM 使った値 b WHERE b.u = 使い.u AND 位 = 2), 0)) 決,
  (SELECT json_group_array(json_object('値', 値, '場所の数', 当, '場所', json((SELECT json_group_array(json(v) ORDER BY i, k) FROM (SELECT json_remove(json_object('ファイル', o.v -> 'ファイル', '行', o.v -> '行', 'セレクタ', o.v -> 'セレクタ'), iif(o.v -> 'ファイル' IS NULL, '$."ファイル"', '$."無"'), iif(o.v -> '行' IS NULL, '$."行"', '$."無"'), iif(o.v -> 'セレクタ' IS NULL, '$."セレクタ"', '$."無"')) v, i, k FROM 値の所 o JOIN 使い当たり h ON h.u = 使い.u AND h.性質 = o.性質 AND h.選 = o.選 WHERE o.種類 = x.種類 AND o.同 = x.同 ORDER BY i, k LIMIT 5)))) ORDER BY 位) FROM 使った値 x WHERE x.u = 使い.u AND 位 <= 5) 見 FROM 使い;
CREATE TABLE IF NOT EXISTS 部品表 AS SELECT key i, value v FROM 調査, json_each(戻した形, '$.部品');
CREATE TABLE IF NOT EXISTS 定義なし(名 TEXT PRIMARY KEY) WITHOUT ROWID;
INSERT OR IGNORE INTO 定義なし SELECT x.value FROM 調査, json_each(戻した形, '$.外部.定義のないクラス') x;
-- 使いみちに関係する部品は、タグ、種類の属性、クラスの名前に含む語のどれかが当たる部品とする
CREATE VIEW 使う部品 AS SELECT u, i, p.v ->> '回数' 数, p.v -> '回数' 回数, CASE json_type(p.v, '$.タグ') WHEN 'null' THEN 'null' ELSE ifnull(p.v ->> 'タグ', 'undefined') END || ifnull('[type=' || nullif(p.v ->> '種類の属性', '') || ']', '') || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(p.v, '$.クラス')), '') 名,
  (SELECT json_group_array(value ORDER BY key) FROM json_each(p.v, '$.クラス') WHERE value IN (SELECT 名 FROM 定義なし)) ない FROM 使い, 部品表 p
  WHERE EXISTS(SELECT 1 FROM json_each(使い.v, '$.関係する部品') r WHERE lower(p.v ->> 'タグ') IN (SELECT lower(value) FROM json_each(r.value, '$.タグ'))
    OR lower(p.v ->> '種類の属性') IN (SELECT lower(value) FROM json_each(r.value, '$.種類の属性'))
    OR EXISTS(SELECT 1 FROM json_each(r.value, '$.クラスの名前に含む語') w, json_each(p.v, '$.クラス') c WHERE instr(lower(c.value), lower(w.value)) > 0));
CREATE VIEW 見つかり方 AS SELECT u, json_object('id', printf('U%03d', u + 1), '内容の番号', 'u-' || substr(sha256(刈る(NFC(v ->> 'トークンの名前')) || iif(何 > 1, char(10) || 何, '')), 1, 16), '値の使いみち', json_object('説明', v ->> '説明', 'トークンの名前', v ->> 'トークンの名前'),
    '判定', iif(決, '案件の中で決まっている', '案件の中で決まっていない'), '見つかった値', json(見), '関係する部品', json(関),
    '見立て', CASE WHEN 決 THEN NULL WHEN 外 THEN '外の仕組みの CSS(画面が読み込む部品の仕組みの CSS)で決まると見られる' WHEN 関 = '[]' AND 見 = '[]' THEN 'この案件の画面では、この使いみちの値を使っていないと見られる' ELSE '案件の中の値が、1 つに決まらないと見られる' END,
    '人にしてほしいこと', iif(決, NULL, '外の CSS のファイルか、画面の URL を渡す')) v
  FROM (SELECT u, v, row_number() OVER (PARTITION BY 刈る(NFC(v ->> 'トークンの名前')) ORDER BY u) 何 FROM 使い) JOIN 決まり USING (u)
  JOIN (SELECT 使い.u, json_group_array(json_remove(json_object('部品', 名, '回数', json(回数), '定義がリポジトリにないクラス', json(ない)), iif(回数 IS NULL, '$."回数"', '$."無"')) ORDER BY 数 DESC, (SELECT group_concat(printf('%06X', unicode(value) + iif(unicode(value) BETWEEN 57344 AND 65535, 1114112, 0)), '' ORDER BY key) FROM json_each(分ける(名, ''))), i) FILTER (WHERE 名 IS NOT NULL) 関, ifnull(max(ない <> '[]'), 0) 外 FROM 使い LEFT JOIN 使う部品 USING (u) GROUP BY 1) USING (u);
-- ■ 値の使いみちの材料.sql
-- 目的: 決まり/まとめ.sql/値の使いみちを判定する.sql が、JavaScript(usage-table.mjs)の渡す材料を、決まり/まとめ.sql/値の使いみち.sql が読む表に入れる
-- 使い方: 決まり/まとめ.sql/値の使いみちを判定する.sql が「-- 先に:」で、決まり/まとめ.sql/値の使いみち.sql の前に読む。ファイル「材料」の欄は、使い(値の使いみち)、値([種類, 番号, 値])、所([プロパティ, セレクタ])、部品、定義なし(定義のないクラスの名前)、使った([使いみちの番号, 順位, 場所の数])。要らない欄はなくてよい
CREATE TABLE 材 AS SELECT 中身 j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 調査の引 AS SELECT NULL スキル;
CREATE TABLE 調査 AS SELECT '{}' 戻した形;
CREATE TABLE 使いみちの表 AS SELECT NULL 形, NULL j;
CREATE TABLE 使い AS SELECT key u, value v, value ->> '値の種類' 種類 FROM 材, json_each(j, '$.使い');
CREATE TABLE 足す値(種類 TEXT, i INTEGER, 値 TEXT);
INSERT INTO 足す値 SELECT value ->> 0, value ->> 1, value ->> 2 FROM 材, json_each(j, '$.値');
CREATE TABLE 使い所(性質 TEXT, 選 TEXT);
INSERT INTO 使い所 SELECT value ->> 0, value ->> 1 FROM 材, json_each(j, '$.所');
CREATE TABLE 部品表 AS SELECT key i, value v FROM 材, json_each(j, '$.部品');
CREATE TABLE 定義なし(名 TEXT PRIMARY KEY) WITHOUT ROWID;
INSERT OR IGNORE INTO 定義なし SELECT value FROM 材, json_each(j, '$.定義なし') WHERE type = 'text';
CREATE TABLE 使った値(u INTEGER, 種類 TEXT, 同 TEXT, 値 TEXT, 数 REAL, 当 REAL, 位 INTEGER);
-- 決まり/まとめ.sql/値の使いみち.sql の表「使った値」と同じく、当たる場所がある値だけを入れる
INSERT INTO 使った値(u, 当, 位) SELECT value ->> 0, value ->> 2, value ->> 1 FROM 材, json_each(j, '$.使った') WHERE value ->> 2 > 0;
-- ■ 値の使いみちを判定する.sql
-- 目的: usage-table.mjs の判定(候補にする値、当たらないセレクタの形、使われ方に当たるか、決まっているか、関係する部品、見立て、段の判定、推奨なしの理由)を、決まり/まとめ.sql/値の使いみち.sql で行って返す
-- 使い方: usage-table.mjs が judgeSync で流す。ファイル「材料」の欄は、決まり/まとめ.sql/値の使いみちの材料.sql の欄のほかに、段({名前の数, 数})と理由({使いみち, 測った, 段})
-- 出すもの: 渡した材料で決まる物だけに中身がある。候補値([番号, 値])、当([使いみちの番号, プロパティ, セレクタ])、並びの 1 件ずつ、塊(最後の要素)、外れ(当たらないセレクタの形に当たるか)、関係([使いみちの番号, 部品の番号, 定義がないクラス])、判定([使いみちの番号, 決まっているか, 判定, 見立て, 人にしてほしいこと])、段、理由
-- 先に: まとめ.sql/値の使いみちの材料.sql
-- 先に: まとめ.sql/値の使いみち.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 使いみちの理由 AS SELECT '理由' 名, CASE WHEN r ->> '有' = 0 OR r ->> '数' < 2
    THEN 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')が 2 か所以上ある値がない'
    ELSE 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')の場所の数が、1 番多い値と 2 番目の値で同じ' END
  || '。' || (r ->> '見立て') || '(調査の結果の「' || (r ->> '項目') || '」)' 文 FROM (SELECT j -> '$.理由.使いみち' r FROM 材) WHERE r IS NOT NULL;
-- 調査の結果の判定が「画面で測った(…)」のときは、見立てがないので、画面で測った要素を入れた場所の数から書く
CREATE VIEW 測った理由 AS SELECT '理由' 名, CASE WHEN r ->> '数' < 2
    THEN 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')が、画面で測った要素を入れても 2 か所未満'
    ELSE 'この使いみちらしい使われ方(' || (r ->> '呼び名') || ')の場所の数が、画面で測った要素を入れても、1 番多い値と 2 番目の値で同じ' END
  || '。(調査の結果の「' || (r ->> '項目') || '」の判定: ' || (r ->> '判定') || ')' 文 FROM (SELECT j -> '$.理由.測った' r FROM 材) WHERE substr(r ->> '判定', 1, 6) = '画面で測った';
CREATE VIEW 段の理由 AS SELECT '理由' 名, CASE WHEN json_array_length(r, '$.値') < r ->> '名前の数'
    THEN (r ->> '説明') || 'に当てる値が、段の名前の数(' || (r ->> '名前の数') || ' つ)そろわない(候補にできる値は ' || json_array_length(r, '$.値') || ' 種類)'
    ELSE (r ->> '説明') || 'に当てる値のうち、2 か所未満にしかない値がある(' || ifnull((SELECT group_concat(value ->> 0, '、' ORDER BY key) FROM json_each(r, '$.値') WHERE value ->> 1 < 2), '') || ')' END 文
  FROM (SELECT j -> '$.理由.段' r FROM 材) WHERE r IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '候補値', (SELECT json_group_array(json_array(i, 値)) FROM 値の候補 WHERE 測)
  UNION ALL SELECT '当', (SELECT json_group_array(json_array(u, 性質, 選)) FROM 使い当たり)
  UNION ALL SELECT '並び', (SELECT json_group_array(刈る(x.value) ORDER BY 選, x.key) FROM 選の分け, json_each(分ける(a, char(1))) x WHERE 刈る(x.value) <> '')
  UNION ALL SELECT '塊', (SELECT json_object('text', 尾, 'tag', タグ, 'classes', json(クラス)) FROM 塊 LIMIT 1)
  UNION ALL SELECT '外れ', json_quote((SELECT count(*) FROM 塊) > (SELECT count(*) FROM 使い塊))
  UNION ALL SELECT '関係', (SELECT json_group_array(json_array(u, i, json(ない))) FROM 使う部品)
  UNION ALL SELECT '判定', (SELECT json_group_array(json_array(u, 決, v ->> '判定', v ->> '見立て', v ->> '人にしてほしいこと') ORDER BY u) FROM 見つかり方 JOIN 決まり USING (u) WHERE j -> '$.使った' IS NOT NULL) FROM 材
  UNION ALL SELECT '段', json_quote(json_array_length(j, '$.段.数') = j ->> '$.段.名前の数' AND NOT EXISTS(SELECT 1 FROM json_each(j, '$.段.数') WHERE NOT ifnull(value >= 2, 0))) FROM 材
  UNION ALL SELECT '理由', json_quote((SELECT 文 FROM (SELECT * FROM 使いみちの理由 UNION ALL SELECT * FROM 測った理由 UNION ALL SELECT * FROM 段の理由)));
-- ■ 元のテストケース.sql
-- 目的: 決めた結果の決まりに、元のテストケースの JSON の ID と字、利用者の <名前> と役割の結果を、表 事実(j)で渡す。決まり/まとめ.sql/秘密.sql のあとに流す
-- 値: 元(JSON の道。任意)と スキルのフォルダ(元を渡すとき)、利用者を調べる(渡すと、欄 secrets を作る)と リポジトリ
-- 元の JSON を読めないか、形が合わないときは、表 元の止め に理由と直し方を入れる。まとめ.sql/共通の後.sql が、これを読んで止める
CREATE TABLE 元の道 AS SELECT 解く(元) AS 道, 元, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 置き場 FROM 秘_場 WHERE 元 IS NOT NULL;
CREATE TABLE 元の外れ AS SELECT 決まりの結果(道(置き場, 'scripts/shared/まとめ.sql/テストケース.sql'), json_object('元', json_object('中身', json(j)), '元のパス', json_object('値', 道), 'スキルのフォルダ', json_object('値', 置き場)), 置き場) ->> '$."出す物"."行"[0]' AS 文 FROM 元の道, 秘_元の字 WHERE j IS NOT NULL;
CREATE TABLE 元の止め(理由 TEXT, 直し方 TEXT);
INSERT INTO 元の止め SELECT '呼び出しの誤り: 元の JSON を読めない: ' || 道 || '(' || CASE WHEN 全文(道) IS NULL THEN '読めない: ' || 道
    ELSE 道 || ' を JSON として読めない(' || ifnull((SELECT substr(s, 1, instr(s, ')。直し方: ') - 1) FROM (SELECT substr(t, instr(t, ' を読めない(') + 7) AS s FROM (SELECT 形の外れ(道, 道) ->> '$.lines[0]' AS t))), '') || ')' END || ')', '元の JSON のパスを直して実行し直す' FROM 元の道, 秘_元の字 WHERE j IS NULL;
INSERT INTO 元の止め SELECT '呼び出しの誤り: 元の JSON が、テストケースの JSON の形でない: ' || 道 || '(' || 文 || ')', 'designing-black-box-test-cases で、決まった形のテストケースの JSON に作り直してから実行し直す' FROM 元の道, 元の外れ WHERE 文 IS NOT NULL;
-- secrets/ を読めないまま、利用者がいないと読み違えないため
INSERT INTO 元の止め SELECT '確かめを実行できない(secrets/ のファイルを読めない: ' || 符号 || ')', '引数のパスと、スキルの決まりのファイルと前提ツールを確かめて、もう一度実行する。' FROM 秘_誤り WHERE ifnull(符号, '') <> '' AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '利用者を調べる');
-- 1 件の字は、表の列の字と、JSON の欄の字(空を除く)を「 | 」でつなぐ
CREATE TABLE 元の手順 AS SELECT c.i, row_number() OVER (PARTITION BY c.i ORDER BY s.key) AS n, ifnull(iif(json_type(s.value, '$."手順"') = 'text', s.value ->> '$."手順"'), '') AS 手順, ifnull(iif(json_type(s.value, '$."期待結果"') = 'text', s.value ->> '$."期待結果"'), '') AS 期待
  FROM 秘_件 c, json_each(iif(json_type(c.v, '$."手順"') = 'array', c.v -> '$."手順"', '[]')) s WHERE s.type = 'object';
CREATE TABLE 元の欄 AS SELECT c.i, k.key AS o, ifnull(iif(json_type(c.v, k.value) = 'text', c.v ->> k.value), '') AS 字 FROM 秘_件 c,
  json_each('["$.ID","$.\"対象\"","$.\"テスト観点\"","$.\"確かめること\"","$.\"準備\"","$.\"結果\".\"結果\"","$.\"前提条件\".\"実施する利用者\".\"役割\"","$.\"前提条件\".\"開始する画面\".\"名前\"","$.\"前提条件\".\"開始する画面\".URL","$.\"前提条件\".\"事前のデータ\".\"内容\""]') k;
CREATE TABLE 元の字ら(i INTEGER, o INTEGER, n INTEGER, 字 TEXT);
INSERT INTO 元の字ら SELECT i, CASE o WHEN 4 THEN 7 WHEN 5 THEN 10 ELSE o END, 0, 字 FROM 元の欄 WHERE o < 6;
INSERT INTO 元の字ら SELECT c.i, iif(k.o = 4, 4, 6), 0, ifnull((SELECT group_concat(ifnull(x.value, ''), '、' ORDER BY x.key) FROM json_each(iif(json_type(c.v, k.p) = 'array', c.v -> k.p, '[]')) x), iif(k.o = 4, '', 'なし')) FROM 秘_件 c, (SELECT 4 AS o, '$."テスト技法"' AS p UNION ALL SELECT 6, '$."先に行うテストケース"') k;
INSERT INTO 元の字ら SELECT i, 5, 0, 前提 FROM 秘_前提;
INSERT INTO 元の字ら SELECT c.i, 8, 0, ifnull((SELECT group_concat(n || '. ' || 手順, '<br>' ORDER BY n) FROM 元の手順 s WHERE s.i = c.i), '') FROM 秘_件 c;
INSERT INTO 元の字ら SELECT c.i, 9, 0, ifnull((SELECT group_concat(n || '. ' || 期待, '<br>' ORDER BY n) FROM 元の手順 s WHERE s.i = c.i AND 期待 <> ''), '') FROM 秘_件 c;
INSERT INTO 元の字ら SELECT i, 20 + o, 0, 字 FROM 元の欄 WHERE o >= 6 AND 字 <> '' UNION ALL SELECT i, 30, 0, 字 FROM 元の欄 WHERE o = 4 AND 字 <> '' UNION ALL SELECT i, 31, n * 2, 手順 FROM 元の手順 WHERE 手順 <> '' UNION ALL SELECT i, 31, n * 2 + 1, 期待 FROM 元の手順 WHERE 期待 <> '';
CREATE TABLE 事実(j TEXT);
INSERT INTO 事実 VALUES ('{}');
UPDATE 事実 SET j = json_set(j, '$.ids', json((SELECT json_group_array(字 ORDER BY i) FROM 元の欄 WHERE o = 0)), '$.text', (SELECT ifnull(group_concat(t, char(10) ORDER BY i), '') FROM (SELECT i, group_concat(字, ' | ' ORDER BY o, n) AS t FROM 元の字ら GROUP BY i))) WHERE EXISTS (SELECT 1 FROM 元の道) AND NOT EXISTS (SELECT 1 FROM 元の止め);
UPDATE 事実 SET j = json_set(j, '$.secrets', json((SELECT json_object('users', j -> '$.users', 'generated', j -> '$.generated', 'missingRoles', json(ifnull(j -> '$.missingRoles', '[]')), 'undecidedRoles', json(ifnull(j -> '$.undecidedRoles', '[]'))) FROM 秘_結果))) WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '利用者を調べる');
-- ■ 内容の番号.sql
-- 目的: 画面の見た目の現状調査結果の項目に、中身から作る番号(欄 内容の番号)と、並びの順の番号(欄 id)を付ける。作り方は、content-id.mjs の頭の注釈「番号の決まり」が決める
-- 使い方: 決まりの「-- 先に:」で読み、表「番の元」に、引用の文を戻した形の項目を入れてから、ビュー「番号」(順, 名, i, id, 番)を読む。順は 1 調べた範囲のファイル、2 値の <分類>、3 部品、4 部品のまとまり、5 組、6 CSS変数、7 外部の読み込み、8 文書の候補、9 保留
CREATE TABLE 番の元(順 INTEGER, 名 TEXT, i INTEGER, v TEXT, PRIMARY KEY (順, 名, i)) WITHOUT ROWID;
CREATE VIEW 部品の番号 AS SELECT i, v ->> 'id' id, 'p-' || substr(sha256(刈る(NFC(v ->> 'タグ')) || char(10) || ifnull(刈る(NFC(v ->> '種類の属性')), '') || char(10) || ifnull((SELECT group_concat(c, ' ' ORDER BY c) FROM (SELECT DISTINCT 刈る(NFC(value)) c FROM json_each(v, '$.クラス'))), '')), 1, 16) 番 FROM 番の元 WHERE 順 = 3;
-- 材料が同じ項目が 2 件以上あるときは、2 件目から、何件目かを材料の末尾に付ける
CREATE VIEW 番号 AS WITH 部 AS MATERIALIZED (SELECT id, 番 FROM (SELECT *, row_number() OVER (PARTITION BY id ORDER BY i DESC) r FROM 部品の番号) WHERE r = 1)
  SELECT 3 順, '部品' 名, i, id, 番 FROM 部品の番号
  UNION ALL SELECT 順, 名, i, v ->> 'id', 'v-' || substr(sha256(刈る(NFC(substr(名, 4))) || char(10) || 刈る(NFC(v ->> '値'))), 1, 16) FROM 番の元 WHERE 順 = 2
  UNION ALL SELECT 順, 名, i, v ->> 'id', 'g-' || substr(sha256(ifnull((SELECT group_concat(ifnull(番, ''), char(10) ORDER BY 番 IS NULL, 番) FROM json_each(v, '$.変種') m LEFT JOIN 部 ON 部.id = m.value), '')), 1, 16) FROM 番の元 WHERE 順 = 4
  UNION ALL SELECT 順, 名, i, 字 || printf('%03d', i + 1), 頭 || substr(sha256(材 || iif(何 > 1, char(10) || 何, '')), 1, 16) FROM (SELECT *, row_number() OVER (PARTITION BY 順, 材 ORDER BY i) 何 FROM (
    SELECT 順, 名, i, substr('F---PDLWH', 順, 1) 字, substr('f---kdlwh', 順, 1) || '-' 頭, CASE 順
      WHEN 5 THEN (SELECT group_concat(ifnull(番, 'undefined'), char(10) ORDER BY 番 IS NULL, 番) FROM json_each(v, '$.部品') m LEFT JOIN 部 ON 部.id = m.value)
      ELSE (SELECT group_concat(刈る(NFC(v ->> k.value)), char(10) ORDER BY k.key) FROM json_each(CASE 順 WHEN 6 THEN '["名前","値","ファイル","セレクタ"]' WHEN 7 THEN '["種類","先","ファイル"]' WHEN 9 THEN '["種類","何が"]' ELSE '["パス"]' END) k) END 材 FROM 番の元 WHERE 順 NOT IN (2, 3, 4)));
-- ■ 写真の確定の止まり.sql
-- 目的: settle-photo-check.mjs が、呼び出しの誤り、直した行のつながりの外れ、元のファイルの写しがない、読めない、直しのあとの変更、元に戻したことで止まるときの、理由、次にすること、終了コードを決める決まり
-- 入力「材料」: {段: 引数} か {段: つながり, 道, 先, 結果(fixedLinks の code)} か {段: 写しなし, 道(元のファイルの一覧), 先(画面のファイル), 写しのある道(一覧にある画面のファイルの配列)} か {段: 写し読めない, 道(画面のファイル), 先(写し), コード} か {段: 変わった, 道(画面のファイル), 先(写し), 書いた(直しを書いた直後の sha256。ないこともある), 元と同じ(今の中身が写しと同じか), 今(今の中身の sha256)} か {段: 戻した, ファイル(戻したファイルの配列)} か {段: 確定できない, 道(上のどれかの理由)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."道"' AS 道, 中身 ->> '$."先"' AS 先, 中身 ->> '$."コード"' AS コード, 中身 ->> '$."結果"' AS 結果, 中身 -> '$."ファイル"' AS ファイル群, 中身 ->> '$."書いた"' AS 書いた, 中身 ->> '$."元と同じ"' AS 元と同じ, 中身 ->> '$."今"' AS 今, 中身 -> '$."写しのある道"' AS 写しのある道 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 'settle-photo-check.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/settle-photo-check.mjs" "<一時フォルダのパス>" --スキル "<SKILL.md があるフォルダ>" の形で、もう一度実行する。', 2 FROM 材 WHERE 段 = '引数'
  UNION ALL SELECT '', 道 || ' の直した指摘が、一覧 ' || 先 || ' の指摘とつながらない。', 先 || ' が直しのあとに変わっていないかを確かめ、' || 道 || ' の外れの行の欄を直してから、もう一度実行する。', 2 FROM 材 WHERE 段 = 'つながり' AND 結果 <> 0
  UNION ALL SELECT '', 道 || ' に、' || 先 || ' の元のファイルがない。', 先 || ' を、手で元に戻してから、もう一度実行する。', 2 FROM 材 WHERE 段 = '写しなし' AND 先 NOT IN (SELECT value FROM json_each(写しのある道))
  UNION ALL SELECT '', 道 || ' の元のファイルの写し ' || 先 || ' を読めない(' || コード || ')。', '写しの権限を確かめるか、' || 道 || ' を手で元に戻してから、もう一度実行する。', 2 FROM 材 WHERE 段 = '写し読めない'
  UNION ALL SELECT '', 道 || ' の中身が、直しを書いたあとに変わっているので、元に戻さない。', 道 || ' と ' || 先 || ' を比べて、残す中身を決めて手で直してから、もう一度依頼する。', 2 FROM 材 WHERE 段 = '変わった' AND ifnull(書いた, '') <> '' AND NOT 元と同じ AND 今 IS NOT 書いた
  UNION ALL SELECT '', '写真の確かめの結果を確定できない(' || 道 || ')。', '', 2 FROM 材 WHERE 段 = '確定できない'
  UNION ALL SELECT '', '写真の確かめで、' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(ファイル群)) || ' を元に戻した。', '元に戻した中身を画面に反映し直すので、することはない。', 5 FROM 材 WHERE 段 = '戻した' AND json_array_length(ファイル群) > 0;
-- ■ 写真の記録.sql
-- 画面の記録のスキル recording-screen-changes に渡す依頼を作り、その記録を画面と幅の組ごとの 写真の一覧.json に変える。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/写真の記録.sql --事実 ../../共通/scripts/sarif-findings.js 動作:=<前の依頼|前の結果|後の依頼|後の結果> 一時:=<一時フォルダ> [画面1:=<画面のパス> 画面2:=…](前の依頼) [証跡:=<証跡のフォルダ>](前の結果) [中止:=<中止の理由>](前の結果、後の結果)
-- 終了コード: 0 は進んでよい。5 は写真の確かめをしない。6 は直したあとに開けない画面がある。7 は反映されていない疑いで、後をもう 1 回だけ頼む。2 は呼び出しの誤りか、読む JSON の外れ
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '動作') AS 動作, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '証跡') AS 証跡, (SELECT 値 FROM 値 WHERE 名前 = '中止') AS 中止,
  (SELECT count(*) FROM 値 WHERE 名前 GLOB '画面[0-9]*') AS 画面の数, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 一覧の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '一覧';
CREATE VIEW 案の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '案';
CREATE VIEW 前の記録の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '前の記録';
CREATE VIEW 結果の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '結果';
CREATE VIEW 最新 AS SELECT CAST(ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '最新'), 0) AS INTEGER) AS n;
CREATE VIEW 道 AS SELECT つなぐ(一時, '写真の一覧.json') AS 一覧, つなぐ(一時, '記録の依頼-前.json') AS 前, つなぐ(一時, '記録の依頼-後.json') AS 後 FROM 引数 WHERE 一時 <> '';
CREATE VIEW 状態 AS SELECT v ->> '$.確かめる' AS 確かめる, v ->> '$.理由' AS 理由, json_array_length(v, '$.元に戻したファイル') > 0 AS 戻した, v ->> '$.証跡のフォルダ' AS 証跡, v ->> '$.頼む前の後の番号' AS 前の番号, v ->> '$.後を頼んだ回数' AS 回数, v ->> '$.反映の方法' AS 反映の方法, v FROM 一覧の中身;
-- 直した指摘の番号(status が「書く」のファイルの fixes の番号)
CREATE VIEW 直した番号 AS SELECT DISTINCT x.value ->> '$.number' AS n FROM 案の中身, json_each(v, '$.files') f, json_each(f.value, '$.fixes') x WHERE f.value ->> '$.status' = '書く';

-- 前の依頼
CREATE VIEW 画面 AS SELECT 値 AS p, min(CAST(substr(名前, 3) AS INTEGER)) AS o FROM 値 WHERE 名前 GLOB '画面[0-9]*' GROUP BY 値;
CREATE VIEW 依頼の理由 AS SELECT CASE
    WHEN NOT EXISTS(SELECT 1 FROM 直した番号) THEN '書き換えるファイルがない'
    WHEN NOT EXISTS(SELECT 1 FROM 画面) THEN '画面のパスが、依頼の文にない'
    WHEN EXISTS(SELECT 1 FROM 画面 WHERE substr(p, 1, 1) <> '/') THEN '画面のパス ' || (SELECT group_concat(p, '、' ORDER BY o) FROM 画面 WHERE substr(p, 1, 1) <> '/') || ' が、/ で始まらない(URL でなく、/app/orders/search の形のパスで書く)'
    WHEN NOT (在るか(つなぐ(v ->> '$.project', 'e2e/lib/run-e2e.mjs')) AND 在るか(つなぐ(v ->> '$.project', 'e2e/e2e.config.ts'))) THEN replace(つなぐ(v ->> '$.project', 'e2e'), char(92), '/') || ' に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)'
  END AS 理由, v FROM 案の中身;
CREATE VIEW 設定の文 AS SELECT 全文(つなぐ(v ->> '$.project', 'e2e/info/作業の前後の設定.json')) AS t FROM 案の中身;
CREATE VIEW 反映 AS SELECT (SELECT 刈る(t ->> '$.反映の方法') FROM 設定の文 WHERE CASE WHEN json_valid(t) THEN json_type(t, '$.反映の方法') = 'text' AND 刈る(t ->> '$.反映の方法') NOT IN ('', '未記入') ELSE 0 END) AS m;
CREATE VIEW 利用者 AS SELECT r.value ->> '$.画面' AS p, r.value ->> '$.利用者' AS u, CAST(r.key AS INTEGER) AS o FROM ファイル f, json_each(f.中身) r WHERE f.名前 = '利用者';

-- 前の結果
CREATE VIEW 記録の画面 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '$.パス' AS p, j.value ->> '$.状態' AS s, j.value ->> '$.利用者' AS u, j.value ->> '$.理由' AS 理由, j.value AS v FROM 前の記録の中身, json_each(v, '$.画面') j;
CREATE VIEW 写真 AS SELECT json_object('画面のパス', s.p, '幅', w.value ->> '$.幅', '利用者', s.u, '前の写真', replace(つなぐ(a.証跡, w.value ->> '$.ファイル'), char(92), '/'), '後の写真', NULL, '画面の結果', NULL, '幅の結果', NULL, '比べられない理由', NULL) AS v, s.i, CAST(w.key AS INTEGER) AS k
  FROM 記録の画面 s, 引数 a, json_each(s.v, '$.写真') w WHERE s.s <> '開けない';
CREATE VIEW 開けない前 AS SELECT i, p, '直す前に開けなかった(' || ifnull(理由, '理由の記録がない') || ')' AS 理由 FROM 記録の画面 WHERE s = '開けない';
CREATE VIEW 頼んだのにない AS SELECT CAST(j.key AS INTEGER) AS o, j.value AS p FROM 一覧の中身, json_each(v, '$.画面のパス') j WHERE EXISTS(SELECT 1 FROM 前の記録の中身) AND j.value NOT IN (SELECT p FROM 記録の画面);

-- 後の依頼
CREATE VIEW 直す番号 AS SELECT n FROM 直した番号 WHERE n NOT IN (SELECT j.value FROM 一覧の中身, json_each(v, '$.元に戻した番号') j);
CREATE VIEW 書いた直し AS SELECT x.value ->> '$.number' AS n, x.value ->> '$.change' AS c, ifnull(nullif(f.value ->> '$.file', ''), f.value ->> '$.path') AS file, CAST(f.key AS INTEGER) * 100000 + CAST(x.key AS INTEGER) AS o
  FROM 案の中身, json_each(v, '$.files') f, json_each(f.value, '$.fixes') x WHERE f.value ->> '$.status' = '書く' AND f.value ->> '$.path' NOT IN (SELECT j.value FROM 一覧の中身, json_each(v, '$.元に戻したファイル') j);
CREATE VIEW 指摘の画面 AS SELECT j.value ->> '$.number' AS n, j.value ->> '$.path' AS p FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '指摘';
CREATE VIEW 開いた AS SELECT j.value ->> '$.画面のパス' AS p FROM 一覧の中身, json_each(v, '$.画面') j;
CREATE VIEW 開けなかった AS SELECT j.value ->> '$.画面のパス' AS p FROM 一覧の中身, json_each(v, '$.開けなかった画面') j;
CREATE VIEW 修正 AS SELECT d.n, (SELECT p FROM 指摘の画面 i WHERE i.n = d.n) AS p,
  json_object('番号', d.n, '文', ifnull((SELECT group_concat(c, '、' ORDER BY o) FROM (SELECT c, min(o) AS o FROM 書いた直し w WHERE w.n = d.n GROUP BY c)), ''), 'ファイル', json((SELECT json_group_array(file ORDER BY o) FROM (SELECT file, min(o) AS o FROM 書いた直し w WHERE w.n = d.n GROUP BY file)))) AS v FROM 直す番号 d;
CREATE VIEW 画面のある修正 AS SELECT * FROM 修正 WHERE p IN (SELECT p FROM 開いた) OR p IN (SELECT p FROM 開けなかった);

-- 後の結果
CREATE VIEW 理由 AS SELECT coalesce(a.中止, CASE WHEN (SELECT n FROM 最新) > s.前の番号 THEN NULL ELSE '記録のスキルが、新しい記録を書かずに終わった' END) AS why FROM 引数 a, 状態 s;
CREATE VIEW 結果の画面 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '$.パス' AS p, j.value ->> '$.結果' AS 結果, j.value ->> '$.後の状態' AS 後の状態, j.value AS v FROM 結果の中身, json_each(v, '$.画面') j;
CREATE VIEW 閉じた AS SELECT i, p, '直したあとに開けなかった(' || ifnull((SELECT w.value ->> '$.理由' FROM json_each(r.v, '$.幅ごと') w WHERE ifnull(w.value ->> '$.理由', '') <> '' ORDER BY CAST(w.key AS INTEGER) LIMIT 1), '理由の記録がない') || ')' AS 理由
  FROM 結果の画面 r WHERE 後の状態 = '開けない' AND p IN (SELECT p FROM 開いた);
CREATE VIEW 組 AS SELECT CAST(j.key AS INTEGER) AS o, j.value AS v, j.value ->> '$.画面のパス' AS p, j.value ->> '$.幅' AS 幅,
  (SELECT i FROM 結果の画面 r WHERE r.p = j.value ->> '$.画面のパス' ORDER BY i LIMIT 1) AS i FROM 一覧の中身, json_each(v, '$.画面') j;
CREATE VIEW 組の結果 AS SELECT g.o, g.v, g.p, g.幅, r.結果, (SELECT w.value FROM json_each(r.v, '$.幅ごと') w WHERE w.value ->> '$.幅' = g.幅 ORDER BY CAST(w.key AS INTEGER) LIMIT 1) AS w FROM 組 g LEFT JOIN 結果の画面 r ON r.i = g.i;
CREATE VIEW 新しい組 AS SELECT g.o, json_set(g.v, '$.後の写真', CASE WHEN ifnull(w ->> '$.後の写真', '') <> '' THEN replace(つなぐ(s.証跡, w ->> '$.後の写真'), char(92), '/') END, '$.画面の結果', g.結果, '$.幅の結果', w ->> '$.結果', '$.比べられない理由', CASE WHEN w ->> '$.結果' = '比べられない' THEN ifnull(w ->> '$.理由', '理由の記録がない') END) AS v FROM 組の結果 g, 状態 s;
CREATE VIEW 見た結果 AS SELECT replace(つなぐ(s.証跡, '後-' || n || '/作業の前後のレポート.html'), char(92), '/') AS レポート,
  (r.v ->> '$.反映されていない疑い') AND (SELECT json_type(v, '$.same_look') IS NOT 'true' FROM 案の中身) AS 疑い FROM 状態 s, 最新, 結果の中身 r;

-- 行き先: 終了コードと、書く一覧、依頼、表示
CREATE VIEW 次の一覧(v, 中止の理由) AS
  SELECT json_object('確かめる', json(CASE WHEN r.理由 IS NULL THEN 'true' ELSE 'false' END), '理由', r.理由, '画面のパス', json((SELECT json_group_array(p ORDER BY o) FROM 画面 WHERE substr(p, 1, 1) = '/')), '反映の方法', (SELECT m FROM 反映), '証跡のフォルダ', NULL, '画面', json('[]'), '開けなかった画面', json('[]'), '直したあとに開けなかった画面', json('[]'),
      '反映されていない疑い', json('false'), '後を頼んだ回数', 0, '頼む前の後の番号', 0, '写真で確かめない番号', json('[]'), '元に戻した番号', json('[]'), '元に戻したファイル', json('[]'), 'レポート', NULL, '戻したあとの記録', NULL), r.理由
    FROM 依頼の理由 r, 引数 WHERE 動作 = '前の依頼'
  UNION ALL SELECT json_set(s.v, '$.確かめる', json('false'), '$.理由', '直す前の画面を記録できなかった(' || a.中止 || ')'), '直す前の画面を記録できなかった(' || a.中止 || ')' FROM 引数 a, 状態 s WHERE a.動作 = '前の結果' AND s.確かめる AND a.中止 IS NOT NULL
  UNION ALL SELECT CASE WHEN EXISTS(SELECT 1 FROM 写真) THEN x ELSE json_set(x, '$.確かめる', json('false'), '$.理由', y) END, CASE WHEN NOT EXISTS(SELECT 1 FROM 写真) THEN y END FROM (
      SELECT json_set(s.v, '$.証跡のフォルダ', replace(解く(a.証跡), char(92), '/'), '$.画面', json((SELECT json_group_array(json(v) ORDER BY i, k) FROM 写真)), '$.開けなかった画面', json((SELECT json_group_array(json_object('画面のパス', p, '理由', 理由) ORDER BY i) FROM 開けない前))) AS x,
        '直す前に開けた画面がない(' || ifnull((SELECT group_concat(p || ': ' || 理由, '。' ORDER BY i) FROM 開けない前), '') || ')' AS y
      FROM 引数 a, 状態 s WHERE a.動作 = '前の結果' AND s.確かめる AND a.中止 IS NULL AND EXISTS(SELECT 1 FROM 前の記録の中身))
  UNION ALL SELECT CASE WHEN s.戻した THEN json_set(s.v, '$.頼む前の後の番号', (SELECT n FROM 最新))
      ELSE json_set(s.v, '$.頼む前の後の番号', (SELECT n FROM 最新), '$.後を頼んだ回数', s.回数 + 1, '$.写真で確かめない番号', json((SELECT json_group_array(n ORDER BY n) FROM 修正 WHERE p IN (SELECT p FROM 開けなかった)))) END, NULL
    FROM 引数 a, 状態 s WHERE a.動作 = '後の依頼' AND s.確かめる
  UNION ALL SELECT CASE WHEN s.戻した THEN json_set(s.v, '$.戻したあとの記録', json_object('レポート', NULL, '理由', why, '開けない画面', json('[]')))
      ELSE json_set(s.v, '$.確かめる', json('false'), '$.理由', '直したあとの画面を記録できなかった(' || why || ')') END,
      CASE WHEN NOT s.戻した THEN '直したあとの画面を記録できなかった(' || why || ')' END
    FROM 引数 a, 状態 s, 理由 WHERE a.動作 = '後の結果' AND s.確かめる AND why IS NOT NULL
  UNION ALL SELECT json_set(s.v, '$.戻したあとの記録', json_object('レポート', m.レポート, '理由', NULL, '開けない画面', json((SELECT json_group_array(json_object('画面のパス', p, '理由', replace(理由, '直したあとに', '元に戻したあとに')) ORDER BY i) FROM 閉じた)))), NULL
    FROM 引数 a, 状態 s, 理由, 見た結果 m WHERE a.動作 = '後の結果' AND s.確かめる AND s.戻した AND why IS NULL
  UNION ALL SELECT json_set(s.v, '$.画面', json((SELECT json_group_array(json(v) ORDER BY o) FROM 新しい組)), '$.直したあとに開けなかった画面', json((SELECT json_group_array(json_object('画面のパス', p, '理由', 理由) ORDER BY i) FROM 閉じた)),
      '$.反映されていない疑い', json(CASE WHEN m.疑い THEN 'true' ELSE 'false' END), '$.レポート', m.レポート), NULL
    FROM 引数 a, 状態 s, 理由, 見た結果 m WHERE a.動作 = '後の結果' AND s.確かめる AND NOT s.戻した AND why IS NULL;
CREATE VIEW 中止(終了, 理由) AS
  SELECT 5, 理由 FROM 引数, 状態 WHERE 動作 <> '前の依頼' AND NOT 確かめる
  UNION ALL SELECT 5, 中止の理由 FROM 次の一覧 WHERE 中止の理由 IS NOT NULL
  UNION ALL SELECT 6, '直したあとに開けなくなった画面がある(' || (SELECT group_concat(p, '、' ORDER BY i) FROM 閉じた) || ')' FROM 引数, 状態, 理由 WHERE 動作 = '後の結果' AND 確かめる AND NOT 戻した AND why IS NULL AND EXISTS(SELECT 1 FROM 閉じた)
  UNION ALL SELECT 7, '直しが画面に反映されていない疑いがある' FROM 引数, 状態, 理由, 見た結果 WHERE 動作 = '後の結果' AND 確かめる AND NOT 戻した AND why IS NULL AND NOT EXISTS(SELECT 1 FROM 閉じた) AND 疑い AND 反映の方法 IS NOT NULL AND 回数 = 1;
CREATE VIEW 依頼のファイル(道, v) AS
  SELECT 道.前, json_object('動作', '前', 'アプリのリポジトリ', replace(解く(r.v ->> '$.project'), char(92), '/'), '画面', json((SELECT json_group_array(json(x) ORDER BY o) FROM (
      SELECT o, CASE WHEN EXISTS(SELECT 1 FROM 利用者 u WHERE u.p = s.p) THEN json_object('パス', p, '利用者の候補', json_array((SELECT u FROM 利用者 u WHERE u.p = s.p ORDER BY u.o DESC LIMIT 1))) ELSE json_object('パス', p) END AS x FROM 画面 s))))
    FROM 依頼の理由 r, 引数, 道 WHERE 動作 = '前の依頼' AND r.理由 IS NULL
  UNION ALL SELECT 道.後, json_object('動作', '後', '証跡のフォルダ', s.証跡, '呼び出し元', (SELECT 名前(値) FROM 値 WHERE 名前 = 'スキルのフォルダ'),
      '修正の一覧', json((SELECT json_group_array(json_object('パス', p, '修正', json(f)) ORDER BY 初) FROM (SELECT p, min(n) AS 初, (SELECT json_group_array(json(v) ORDER BY n) FROM 画面のある修正 y WHERE y.p = z.p) AS f FROM 画面のある修正 z GROUP BY p))),
      '画面が決まらない修正', json((SELECT json_group_array(json(v) ORDER BY n) FROM 修正 WHERE n NOT IN (SELECT n FROM 画面のある修正))))
    FROM 引数 a, 状態 s, 道 WHERE a.動作 = '後の依頼' AND s.確かめる;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS k, '引数' AS 場所, '写真の記録の引数が、動作と一時フォルダのパスの形でない。' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/写真の記録.sql" --事実 ../../共通/scripts/sarif-findings.js 動作:=<前の依頼|前の結果|後の依頼|後の結果> 一時:="<一時フォルダのパス>" [画面1:="<画面のパス>"… | 証跡:="<証跡のフォルダ>" | 中止:="<中止の理由>"] の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引数
      WHERE 余り OR ifnull(一時, '') = '' OR NOT CASE ifnull(動作, '')
        WHEN '前の依頼' THEN 証跡 IS NULL AND 中止 IS NULL
        WHEN '前の結果' THEN 画面の数 = 0 AND ((中止 IS NULL AND ifnull(証跡, '') <> '') OR (ifnull(中止, '') <> '' AND 証跡 IS NULL))
        WHEN '後の依頼' THEN 画面の数 = 0 AND 証跡 IS NULL AND 中止 IS NULL
        WHEN '後の結果' THEN 画面の数 = 0 AND 証跡 IS NULL AND 中止 IS NOT ''
        ELSE 0 END
    UNION ALL SELECT 2, '読む', 中身 ->> 0, 中身 ->> 1, 中身 ->> 2 FROM ファイル WHERE 名前 = '止める'
    UNION ALL SELECT 3, '前の記録', '証跡のフォルダ ' || a.証跡 || ' に、頼んだ画面 ' || group_concat(p, '、' ORDER BY o) || ' の記録がない。', '記録のスキルが返した証跡のフォルダを渡して、もう一度返事をする。', 2 FROM 頼んだのにない, 引数 a WHERE a.動作 = '前の結果' HAVING count(*) > 0
    UNION ALL SELECT 4, '結果', つなぐ(s.証跡, '後-' || n) || '/結果.json に、画面 ' || g.p || ' の幅 ' || g.幅 || ' の結果がない。', 'もう一度返事をする。', 2 FROM 組の結果 g, 状態 s, 最新, 引数 a, 理由 WHERE a.動作 = '後の結果' AND s.確かめる AND NOT s.戻した AND why IS NULL AND g.w IS NULL
  ) ORDER BY k;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json_object('先', 先, 'json', json(v), '形', 形) ORDER BY k) FROM (
    SELECT 1 AS k, 道 AS 先, v, '../references/記録の依頼.schema.json' AS 形 FROM 依頼のファイル
    UNION ALL SELECT 2, 道.一覧, n.v, '../references/写真の一覧.schema.json' FROM 次の一覧 n, 道)
  UNION ALL SELECT '表示', json_array(x) FROM (SELECT CASE WHEN r.理由 IS NULL THEN '写真の確かめ: する(' || (SELECT group_concat(p, '、' ORDER BY o) FROM 画面) || ')。直す前と直したあとの写真を、プロジェクトの e2e/reports/作業の前後/ に残します' || char(10) || '画面への反映の方法: ' || ifnull((SELECT m FROM 反映), '未記入(反映の操作をせずに、直したあとの写真を撮ります)') ELSE '写真の確かめ: しない。理由: ' || r.理由 END AS x FROM 依頼の理由 r, 引数 WHERE 動作 = '前の依頼') WHERE NOT EXISTS(SELECT 1 FROM 依頼のファイル)
  UNION ALL SELECT '表示', json_array('写真の確かめ: する(' || (SELECT group_concat(p, '、' ORDER BY o) FROM 画面) || ')。直す前と直したあとの写真を、プロジェクトの e2e/reports/作業の前後/ に残します', '画面への反映の方法: ' || ifnull((SELECT m FROM 反映), '未記入(反映の操作をせずに、直したあとの写真を撮ります)'), '依頼のファイル: ' || replace(道, char(92), '/')) FROM 依頼のファイル, 引数 WHERE 動作 = '前の依頼'
  UNION ALL SELECT '表示', json_array('依頼のファイル: ' || replace(道, char(92), '/')) FROM 依頼のファイル, 引数 WHERE 動作 = '後の依頼'
  UNION ALL SELECT '後で中止', json_object('理由', 理由 || '。', '次', CASE 終了 WHEN 5 THEN '写真で確かめるには、画面のパスと e2e/ の仕組みを用意してから、もう一度依頼する。' WHEN 6 THEN '直した画面のファイルを元に戻すので、することはない。' ELSE '画面に反映し直すので、することはない。' END, '終了', 終了) FROM 中止
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', '終了', 2);
-- ■ 写真の記録の読み.sql
-- 目的: sarif-findings.js の 事実 が読む JSON 1 件で止めるときの、理由、次にすること、終了コードを決める。文は まとめ.sql/受け渡しの止め.sql と、直しを書く.mjs の failure と同じ
-- 任意の欄: 記録(直しの案、写真の判定、元のファイルの一覧、直した行 のどれか。読めるのに直すことがあるときの、次にすることを選ぶ。ないときは もう一度返事をする。)、ファイル(記録が 元のファイルの一覧 のときの、書いた画面のファイルの配列)、名(想定していない誤りの文での呼び名。ないときは 写真の記録)。出す物「行」は、止めるときに先に出す外れの行
-- 入力「材料」: {道, コード(読めないときの e.code)} か {道, 誤り(JSON.parse の誤りの文)} か {道, 形, 外れ(runShape の {code, lines})} か {想定外(誤りの文)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."コード"' AS コード, 中身 ->> '$."誤り"' AS 誤り, 中身 ->> '$."形"' AS 形, 中身 ->> '$."外れ".code' AS 結果, 中身 -> '$."外れ".lines' AS 全行, 中身 ->> '$."想定外"' AS 想定外, CASE 中身 ->> '$."記録"'
    WHEN '直しの案' THEN '直しの案を作り直すところから、もう一度依頼する。'
    WHEN '写真の判定' THEN '写真の判定から、もう一度実行する。'
    WHEN '元のファイルの一覧' THEN '書いた画面のファイル(' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(中身, '$."ファイル"')), '') || ')を、手で元に戻す。'
    WHEN '直した行' THEN (中身 ->> '$."道"') || ' の外れの行の欄を直してから、もう一度実行する。'
    ELSE 'もう一度返事をする。' END AS 次, coalesce(中身 ->> '$."名"', '写真の記録') AS 名 FROM ファイル WHERE 名前 = '材料';
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 行 AS SELECT min(key) AS k, value AS 文 FROM 材, json_each(全行) WHERE NOT regexp('must match "(?:then|else)" schema', value) GROUP BY value;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 道 || ' がない。', 次, 2 FROM 材 WHERE コード = 'ENOENT'
  UNION ALL SELECT '', 道 || ' を読めない(' || コード || ')。', 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE コード <> 'ENOENT'
  UNION ALL SELECT '', 道 || ' を JSON として読めない(' || substr(誤り, 1, iif(instr(誤り, char(10)) = 0, length(誤り), instr(誤り, char(10)) - 1)) || ')。', 次, 2 FROM 材 WHERE 誤り IS NOT NULL
  UNION ALL SELECT '', 道 || ' の形の確かめを実行できない。', '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', 2 FROM 材 WHERE 結果 = 2
  UNION ALL SELECT '', 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない('
      || iif(EXISTS (SELECT 1 FROM 行), (SELECT count(*) FROM 行), json_array_length(全行)) || ' 件。'
      || iif(EXISTS (SELECT 1 FROM 行), (SELECT 文 FROM 行 ORDER BY k LIMIT 1), 全行 ->> 0) || ')。', 次, 2 FROM 材 WHERE 結果 NOT IN (0, 2)
  UNION ALL SELECT '', 名 || ' が、想定していない誤りで止まった(' || substr(想定外, 1, iif(instr(想定外, char(10)) = 0, length(想定外), instr(想定外, char(10)) - 1)) || ')。', '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE 想定外 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', CASE WHEN 結果 = 2 OR (結果 <> 0 AND NOT EXISTS (SELECT 1 FROM 行)) THEN 全行 WHEN 結果 <> 0 THEN (SELECT json_group_array(文 ORDER BY k) FROM 行) ELSE '[]' END FROM 材 UNION ALL SELECT '行', '[]' WHERE NOT EXISTS (SELECT 1 FROM 材)
  -- 直す対象の一覧を読めないとき(材料 {利用者の誤り, 有無})は、止めずに、画面の利用者を 0 件にする
  UNION ALL SELECT '利用者', '[]' FROM ファイル WHERE 名前 = '材料' AND json_type(中身, '$."利用者の誤り"') IS NOT NULL;
-- ■ 前の形の一式の呼び出し.sql
-- 目的: 前の形の一式の見分け(e2e-setup-common.mjs の findLegacyKit)の呼び出しが誤っているかと、前の形の一式があるかを決める
-- 入力: 引数=<渡された引数の並びの JSON>。値の フォルダでない(1 は、e2e のフォルダのパスがあるのにフォルダでない)。有(中身 = e2e のフォルダの { 設定, 今の準備情報, 前の準備情報, 前の実行スクリプト } の有無)
-- 終了コード: 2。誤りが 2 つ当たるときは、引数の数の 1 つだけを出す
CREATE TABLE 要る入力 AS SELECT '引数' AS 名前 UNION ALL SELECT 'フォルダでない' UNION ALL SELECT '有';
CREATE TABLE 入 AS SELECT 中身 ->> '$[0]' AS 道, json_array_length(中身) - 1 AS 残りの数, 中身 ->> '$[1]' AS 次, 中身 ->> '$[2]' AS 工程 FROM ファイル WHERE 名前 = '引数';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: ' || 文 || '。', '直し方: ' || 直, 2 FROM (
    SELECT 1 AS 順, '引数の数が違う' AS 文, 'node scripts/shared/e2eを動かす.mjs scripts/決まり/e2eを動かす.json find-legacy-kit "<e2e のフォルダ>" [--places [<工程>]] の形で実行し直す' AS 直
      FROM 入 WHERE coalesce(道, '') = '' OR 残りの数 > CASE WHEN 次 IS '--places' THEN 2 ELSE 0 END OR (次 IS '--places' AND 工程 IS '')
    UNION ALL SELECT 2, 'e2e のフォルダのパスがフォルダでない: ' || 道, 'アプリのリポジトリの e2e/ のフォルダのパスを渡して実行し直す'
      FROM 入 WHERE (SELECT 値 FROM 値 WHERE 名前 = 'フォルダでない') = '1'
    ORDER BY 順 LIMIT 1);
-- 前の形の一式: e2e.config.ts があり、info/ の下の準備情報がなく、直下の準備情報か tools/run-e2e.mjs があるときに「ある」
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '前の形', json_quote(CASE WHEN 中身 ->> '$."設定"' AND NOT 中身 ->> '$."今の準備情報"' AND (中身 ->> '$."前の準備情報"' OR 中身 ->> '$."前の実行スクリプト"') THEN 'ある' ELSE 'ない' END) FROM ファイル WHERE 名前 = '有';
-- ■ 単位の外れ.sql
-- 目的: classify-values.mjs の値が、px、em、rem のほかの長さの単位を持つ数(0 を除く)を含むかを決める
-- 引数: 値:=<{"数":[[数の字, 単位の字]]} の JSON>。値から色の関数と # の色を除いた残りの、単位を持つ数
-- 出す物: 「外れ」= true か false
-- 単位の並びは classify-values.mjs の OTHER_UNITS と同じ。大文字と小文字は区別しない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('値');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', iif(EXISTS (
  SELECT 1 FROM ファイル f, json_each(f.中身, '$."数"') n
  WHERE f.名前 = '値' AND CAST(n.value ->> 0 AS REAL) <> 0
    AND lower(n.value ->> 1) REGEXP '^(?:pt|pc|mm|cm|in|q|%|[sld]?v(?:h|w|i|b|min|max)|ex|rex|ch|rch|cap|rcap|ic|ric|lh|rlh|cq(?:w|h|i|b|min|max))$'
), 'true', 'false');
-- ■ 受け渡し.sql
-- 目的: スキルが作って読み直す JSON を、書いた直後と読む直前に、読めるか、形のファイルに合うかで確かめて、中身を返す
-- 引数: 形:=<形のファイル(JSON Schema)のパス> 道:=<確かめる JSON のパス> [呼び名:=<理由の文でのファイルの呼び名。渡すと、形のファイルの名前は出さない>] [次:=<読めないか形に合わないときの、ユーザーが次にすること>](ないときは、ファイルの名前と、一時フォルダの JSON のための文)
-- 終了コード: 2 は、読めないか、形に合わないか、形を確かめられない。原因ごとにユーザーがすることが違うので、理由と直し方を 3 つに分ける
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '道');
CREATE TABLE 読 AS SELECT *, CASE WHEN j IS NOT NULL THEN 形の外れ(形, 道) END AS 外れ
  FROM (SELECT 形, 道, CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '呼び名') THEN '' ELSE ' ' || 名前(形) || ' ' END AS 形の名, coalesce((SELECT 値 FROM 値 WHERE 名前 = '呼び名'), 名前(道)) AS 名, 読み解く(全文(道)) AS j FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
    名 || CASE WHEN j IS NULL THEN ' を読めない(' || coalesce(nullif(分ける(JSONの誤り(道), char(10)) ->> 0, ''), 生の読めない文(道) ->> '$."文"', '') || ')。'
      WHEN 外れ ->> 'code' = 1 THEN ' が形のファイル' || 形の名 || 'に合わない(' || 行 || ')。' ELSE ' を形のファイル' || 形の名 || 'で確かめられない(' || 行 || ')。' END,
    CASE WHEN 外れ ->> 'code' > 1 THEN '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度依頼する。' ELSE coalesce((SELECT 値 FROM 値 WHERE 名前 = '次'), 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。') END, 2
  FROM (SELECT *, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) AS 行 FROM 読) WHERE j IS NULL OR 外れ ->> 'code' <> 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '中身', j FROM 読;
-- ■ 受け渡しの止め.sql
-- 目的: 直しを書く.mjs と append-skip-list.mjs が受け渡す JSON を読めるか、JSON か、形のファイルに合うかの合否と、止まるときの文と、外れの行を決める
-- 引数: 材料(道、形の名前、終了コード、次にすること、読めないときの誤りの符号、JSON の誤りの文、確かめる.mjs の runShape の終了コードと行、止めない)
-- 終了コード: 読めない、JSON でない、形に合わないときは、材料の終了コード。形を確かめられないときは 2
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 元 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."形"' AS 形, 中身 ->> '$."終了"' AS 終了, 中身 ->> '$."次"' AS 次, 中身 ->> '$."読めない"' AS 読めない, 中身 ->> '$."JSONの誤り"' AS JSONの誤り, 中身 ->> '$."形の終了"' AS 形の終了, 中身 ->> '$."止めない"' AS 止めない, 中身 -> '$."行"' AS 行 FROM ファイル WHERE 名前 = '材料';
-- if と then を持つ形で 出る「must match "then" schema」の行は、直す場所を指さないので除き、同じ欄の外れは 1 行だけを残す
CREATE VIEW 除いた行 AS SELECT min(key) AS 順, value AS 行 FROM 元, json_each(元.行) WHERE 元.形の終了 = 1 AND instr(value, 'must match "then" schema') = 0 AND instr(value, 'must match "else" schema') = 0 GROUP BY value;
CREATE VIEW 外れ AS SELECT 順, 行 FROM 除いた行 UNION ALL SELECT key, value FROM 元, json_each(元.行) WHERE NOT EXISTS (SELECT 1 FROM 除いた行);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' がない。', 次, 終了 FROM 元 WHERE 読めない = 'ENOENT'
  UNION ALL SELECT 道, 道 || ' を読めない(' || 読めない || ')。', 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。', 終了 FROM 元 WHERE 読めない <> 'ENOENT'
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || JSONの誤り || ')。', 次, 終了 FROM 元 WHERE JSONの誤り IS NOT NULL
  UNION ALL SELECT 道, 道 || ' の形の確かめを実行できない。', '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', 2 FROM 元 WHERE 形の終了 = 2
  UNION ALL SELECT 道, 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || (SELECT count(*) FROM 外れ) || ' 件。' || (SELECT 行 FROM 外れ ORDER BY 順 LIMIT 1) || ')。', 次, 終了 FROM 元 WHERE 形の終了 = 1 AND 止めない IS NULL AND EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(行) FROM (SELECT 行 FROM 外れ ORDER BY 順));
-- ■ 台帳を開く確かめ.sql
-- 既にある spec.db を開けるかと、版がスキルの版と同じかを決める。台帳の部品.mjs の openLedger が、開いて調べた事実だけを渡す。値「道」(理由に出すパス)、「あるか」(ファイルがあれば 1)、「版の正」(スキルの版)、「版」(db_meta の schema_version の字。行がなければ渡さない)、「誤り」(開くか読むときの誤りの文の 1 行目)を受ける。「道」「版」「誤り」は、NUL と片方だけのサロゲートが SQL で変わらないように、JSON の字の中身の書き方で渡す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 道(p) AS SELECT 値 FROM 値 WHERE 名前 = '道';
CREATE VIEW 開けない(訳) AS
  SELECT 値 FROM 値 WHERE 名前 = '誤り'
  UNION ALL SELECT '版がない' WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('版', '誤り'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'spec.db', p || ' がない', 'spec.db のパスを確かめてから、もう一度実行する', 1 FROM 道 WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'あるか' AND 値 = '1')
  UNION ALL SELECT 'spec.db', p || ' を spec.db として開けない(' || 訳 || ')', 'spec.db のパスと中身を確かめてから、もう一度実行する', 1
    FROM 道, 開けない WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'あるか' AND 値 = '1')
  UNION ALL SELECT 'spec.db', p || ' の版(schema_version ' || v.値 || ')が、スキルの版(' || s.値 || ')と違う', 'この spec.db を作ったスキルの版に合わせるか、別の仕様管理のフォルダを指定してから、もう一度実行する', 1
    FROM 道, 値 v, 値 s WHERE v.名前 = '版' AND s.名前 = '版の正' AND v.値 <> s.値;
-- ■ 囲みの差.sql
-- 直す前と直した後の画面のファイルの中身の対ごとに、囲み(div、section、article)が持つ class の数の差と、囲みのほかが変わったかを出す
-- 入力: 対([{b: 直す前, a: 直した後}])。ほかの欄は、そのまま返す。出す物「結果」は、対の順に、欄「足」(持つ囲みが増えた class)、「消」(持つ囲みが減った class)、「入れ子」(同じ class の囲みの中にある囲みが増えた class)、「だけ」(囲みと class のほかが、空白を除いて同じか)を足した並び。「入れ子あり」は、そのうち「入れ子」がある物
-- 数え方: HTML の注記と JSX の {/* */} の中のタグを数えない。属性の値の引用符と { } の中の > で、タグを打ち切らない。閉じていないタグから後ろは読まない。余白の class(mt-10 など)は、囲みの役割を表さないので数えない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('対');
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
-- 逆向きの対は、p を -1 - p とする。改行の書き方の違いは、中身の違いとしない
CREATE TABLE 囲みの対 AS SELECT x.key AS p, x.value AS x, replace(replace(ifnull(x.value ->> 'b', ''), char(13, 10), char(10)), char(13), char(10)) AS b, replace(replace(ifnull(x.value ->> 'a', ''), char(13, 10), char(10)), char(13), char(10)) AS a FROM ファイル, json_each(中身) x WHERE 名前 = '対';
INSERT INTO 囲みの対 SELECT -1 - p, NULL, a, b FROM 囲みの対;
CREATE TABLE 囲みの字(s TEXT PRIMARY KEY);
INSERT INTO 囲みの字 SELECT b FROM 囲みの対 UNION SELECT a FROM 囲みの対;
-- 式の「波」は、入れ子を 20 段まで読む { } の式
CREATE TABLE 囲みの式 AS WITH RECURSIVE r(d, 波) AS (SELECT 0, '\{(?:' || '"(?:\\[\s\S]|[^"\\])*"|''(?:\\[\s\S]|[^''\\])*''|`(?:\\[\s\S]|[^`\\])*`|\/\*(?:(?!\*\/)[\s\S])*\*\/|\/\/[^\n]*\n|(?<=[{(,=:\[!&|?;]\s*)\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/|\/(?![*\/])(?!(?<=[{(,=:\[!&|?;]\s*\/)(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/)|[^{}"''`\/]' || ')*\}' UNION ALL SELECT d + 1, '\{(?:' || '"(?:\\[\s\S]|[^"\\])*"|''(?:\\[\s\S]|[^''\\])*''|`(?:\\[\s\S]|[^`\\])*`|\/\*(?:(?!\*\/)[\s\S])*\*\/|\/\/[^\n]*\n|(?<=[{(,=:\[!&|?;]\s*)\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/|\/(?![*\/])(?!(?<=[{(,=:\[!&|?;]\s*\/)(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\[\n])+\/)|[^{}"''`\/]' || '|' || 波 || ')*\}' FROM r WHERE d < 20)
  SELECT replace('(<!--[\s\S]*?(?:-->|$)|\{\/\*[\s\S]*?(?:\*\/[^}]*(?:\}|$)|$)|(?:<\/?(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])(?![A-Za-z0-9:\-])|(?<![\w$)\]])<\/?[A-Za-z][A-Za-z0-9:\-]*(?![A-Za-z0-9:\-]))(?:\s|波|=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))[\s\S]|(?!\{)(?:(?!\/>)[^\s=>])+(?=[\s=>]|\/>|$)(?:=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))|(?!=)))*\/?>)|((?:<\/?(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])(?![A-Za-z0-9:\-])|(?<![\w$)\]])<\/?[A-Za-z][A-Za-z0-9:\-]*(?![A-Za-z0-9:\-]))[\s\S]*)', '波', 波) AS 語, replace('(波|=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))[\s\S]|(?!\{)(?:(?!\/>)[^\s=>])+(?=[\s=>]|\/>|$)(?:=(?:"[^"]*"|''[^'']*''|波|(?!["''{])(?:(?!\/>)[^\s>])*(?=[\s>]|\/>|$))|(?!=)))', '波', 波) AS 属 FROM r WHERE d = 20;
-- 式の 2 つ目の組は、閉じていないタグから後ろ
CREATE TABLE 囲みの語 AS SELECT s, x.key AS k, x.value AS t, x.key % 3 = 1 AND x.value REGEXP '^<\/?(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])(?![A-Za-z0-9:\-])' AS 札 FROM 囲みの字, 囲みの式, json_each(分ける(s, 語)) x WHERE x.value IS NOT NULL;
CREATE TABLE 囲みの札 AS SELECT s, k, t, substr(t, 2, 1) = '/' AS 閉, substr(t, -2) = '/>' AS 自, lower(全部の語('^<\/?([A-Za-z]+)', t) ->> 0) AS 名 FROM 囲みの語 WHERE 札;
CREATE TABLE 囲みの属性 AS SELECT s, k, x.key AS i, x.value AS t, x.value REGEXP '^[cC][lL][aA][sS][sS](?:[nN][aA][mM][eE])?(?:=|$)' AS 級 FROM 囲みの札, 囲みの式, json_each(分ける(substr(t, 2 + 閉 + length(名)), 属)) x WHERE x.key % 2 = 1 AND substr(x.value, 1, 1) <> '=';
-- class の値は、最後の 1 つを読む。{ } の値は、中が文字列 1 つだけのときに読む
CREATE TABLE 囲みの級 AS SELECT s, k, min(x.key) AS i, x.value AS 名 FROM (SELECT s, k, max(i), CASE WHEN 値 GLOB '["'']*' THEN substr(値, 2, length(値) - 2) WHEN 値 GLOB '{*' THEN 分ける(値, '^\{\s*(["''`])((?:(?!\1)[\s\S])*)\1\s*\}$') ->> 2 ELSE 値 END AS 値 FROM (SELECT s, k, i, iif(instr(t, '='), substr(t, instr(t, '=') + 1), NULL) AS 値 FROM 囲みの属性 WHERE 級) GROUP BY s, k), json_each(分ける(ifnull(値, ''), '\s+')) x
  WHERE x.value <> '' AND NOT x.value REGEXP '^[mp][trblxy]?-\d+$' GROUP BY s, k, x.value;
CREATE INDEX 囲みの級のk ON 囲みの級(s, k);
CREATE INDEX 囲みの属性のk ON 囲みの属性(s, k);
CREATE TABLE 囲みの順 AS SELECT z.s, z.k, 閉, 自, 名, row_number() OVER (PARTITION BY z.s ORDER BY z.k) AS n, (SELECT json_group_array(c.名) FROM 囲みの級 c WHERE c.s = z.s AND c.k = z.k) AS 級 FROM 囲みの札 z;
CREATE UNIQUE INDEX 囲みの順のn ON 囲みの順(s, n);
-- 開いている囲みを積む。閉じるタグは、同じ名前の最も内側の囲みから後ろを下ろす
CREATE TABLE 囲みの積み AS WITH RECURSIVE r(s, n, 積) AS (SELECT s, 0, '[]' FROM 囲みの字 UNION ALL
  SELECT z.s, z.n, CASE WHEN 閉 THEN (SELECT json_group_array(json(x.value) ORDER BY x.key) FROM json_each(積) x WHERE x.key < ifnull((SELECT max(y.key) FROM json_each(積) y WHERE y.value ->> 0 = 名), json_array_length(積))) WHEN 自 THEN 積 ELSE json_insert(積, '$[#]', json_array(名, json(級))) END FROM r JOIN 囲みの順 z ON z.s = r.s AND z.n = r.n + 1) SELECT * FROM r;
CREATE UNIQUE INDEX 囲みの積みのn ON 囲みの積み(s, n);
CREATE TABLE 囲みの数 AS SELECT z.s, c.名, count(*) AS 総, sum(EXISTS (SELECT 1 FROM 囲みの積み u, json_each(積) o, json_each(o.value, '$[1]') m WHERE u.s = z.s AND u.n = z.n - 1 AND m.value = c.名)) AS 入, min(z.k * 100000 + c.i) AS 順 FROM 囲みの順 z JOIN 囲みの級 c ON c.s = z.s AND c.k = z.k WHERE NOT 閉 GROUP BY z.s, c.名;
CREATE UNIQUE INDEX 囲みの数の名 ON 囲みの数(s, 名);
CREATE TABLE 囲みの差 AS SELECT p, y.順, y.名, y.総 > ifnull(x.総, 0) AS 総, y.入 > ifnull(x.入, 0) AS 入 FROM 囲みの対 JOIN 囲みの数 y ON y.s = a LEFT JOIN 囲みの数 x ON x.s = b AND x.名 = y.名;
CREATE TABLE 囲みのほか AS SELECT s, (SELECT group_concat(value, '') FROM json_each(分ける(t, '\s+'))) AS 残 FROM (SELECT s, group_concat(iif(札, iif(t LIKE '</%', '', ifnull((SELECT group_concat(a.t, '') FROM 囲みの属性 a WHERE a.s = w.s AND a.k = w.k AND NOT 級), '')), t), '' ORDER BY k) AS t FROM 囲みの語 w GROUP BY s);
CREATE UNIQUE INDEX 囲みのほかのs ON 囲みのほか(s);
CREATE TABLE 結果 AS SELECT p, json_set(x, '$.足', json((SELECT json_group_array(名 ORDER BY 順) FROM 囲みの差 d WHERE d.p = t.p AND 総)), '$.消', json((SELECT json_group_array(名 ORDER BY 順) FROM 囲みの差 d WHERE d.p = -1 - t.p AND 総)), '$.入れ子', json((SELECT json_group_array(名 ORDER BY 順) FROM 囲みの差 d WHERE d.p = t.p AND 入)),
  '$.だけ', json(iif((SELECT 残 FROM 囲みのほか WHERE s = b) = (SELECT 残 FROM 囲みのほか WHERE s = a), 'true', 'false'))) AS j FROM 囲みの対 t WHERE p >= 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_group_array(json(j) ORDER BY p) FROM 結果 UNION ALL SELECT '入れ子あり', json_group_array(json(j) ORDER BY p) FROM 結果 WHERE j ->> '$.入れ子[0]' IS NOT NULL;
-- ■ 崩れの返事.sql
-- 崩れの組の返事の文から、直す番号、直さない番号と理由、選んだ候補、「全部」と「勧める候補で」の指定、読めない文を取り出す。parse-reply.js の parseBreakReply が、judgeSync で動かす
-- 返事(中身)は {文: 返事の全文, 版: 今の一覧の版か空の字, 件数: 直すところの件数}。出す物の 答え は {fix: [番号], skip: [[番号, 理由]], chosen: [[番号の字, 候補の名前]], all, recommended, bad: [文], stale}。並びは読んだ順
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 ->> '$."文"' AS 文, 中身 ->> '$."版"' AS 版, 中身 ->> '$."件数"' AS 件数 FROM ファイル WHERE 名前 = '返事';

-- 頭の行(結果のフォルダの行、画面のパスの行、一覧の版の行)を、行ごとに除く。パスと版の数字を番号として読まないため
CREATE TABLE 行1 AS SELECT e.key AS i, 分ける(e.value, '^(\s*["''`「]?(?:\/|\\\\|[A-Za-z]:[\\/]|~\/|\.{1,2}\/|[^\s、。()\d][^\s、。()]*\/).*?の(?:指摘|崩れ)を直して(?:。|$))') AS a
  FROM 元, json_each(分ける(replace(NFKC(CASE WHEN substr(文, 1, 1) = char(65279) THEN substr(文, 2) ELSE 文 END), char(13), ''), '\n')) e;
CREATE TABLE 行2 AS SELECT i, a ->> '$[1]' AS 頭, 分ける(CASE WHEN regexp('^\s*画面のパス\s*:.*$', s) THEN '' ELSE s END, '^\s*一覧の版\s*:\s*([^\s。、]*)。?') AS a
  FROM (SELECT i, a, CASE json_array_length(a) WHEN 1 THEN a ->> '$[0]' ELSE ifnull(a ->> '$[2]', '') END AS s FROM 行1);
CREATE TABLE 行 AS SELECT i, 頭, a ->> '$[1]' AS 版, CASE json_array_length(a) WHEN 1 THEN a ->> '$[0]' ELSE ifnull(a ->> '$[2]', '') END AS s FROM 行2;
CREATE TABLE 古い AS SELECT i, r.版 FROM 行 r, 元 WHERE r.版 IS NOT NULL AND NOT (regexp('^[0-9a-f]{12,64}$', r.版) AND substr(元.版, 1, length(r.版)) = r.版);
DELETE FROM 行 WHERE EXISTS (SELECT 1 FROM 古い);
CREATE TABLE 外れ(段, i, j, 文);
INSERT INTO 外れ SELECT 1, i, 0, 刈る(頭) FROM 行
  WHERE regexp('の\s*\d[\d\s、,~〜-]*番?\s*の(?:指摘|崩れ)を直して', 頭) AND NOT EXISTS (SELECT 1 FROM 行 WHERE 版 IS NOT NULL);

-- 頭の行を除いた全文から、パスが区切りを持たない形の依頼の行と、DESIGN.md の行を除いて、行に分け直す。空白が改行をまたぐので、行ごとに除かない
CREATE TABLE 全文 AS SELECT ifnull((SELECT group_concat(s, char(10) ORDER BY i) FROM 行), '') AS s;
UPDATE 全文 SET s = (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '(?<=^|[\n\u2028\u2029])[^\n]*\.json\s*の(?:崩れ|指摘)?を?\s*(?:直して)?[。,、]?')));
UPDATE 全文 SET s = (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '(?<=^|[\n\u2028\u2029])\s*DESIGN\.md\s*:.*')));
CREATE TABLE 本文 AS SELECT e.key AS i, e.value AS s FROM 全文, json_each(分ける(s, '\n')) e;

-- 丸括弧の深さを、行ごとの差(和)と一番低い所(底)で持ち、理由が何行かに続くかを決める
CREATE TABLE 深 AS SELECT i, s, regexp('直さない\s*\(', s) AS 開く, regexp('^\s*\d[\d\s、,~〜-]*(?:を?\s*直|は?\s*案|は\s*(?:直さない|\d+\s*(?:文字)?\s*で))', s) AS 指示,
  ifnull((SELECT sum(iif(value = '(', 1, -1)) FROM json_each(全部の語('[()]', s))), 0) AS 和,
  min(0, ifnull((SELECT min(w) FROM (SELECT sum(iif(value = '(', 1, -1)) OVER (ORDER BY key) AS w FROM json_each(全部の語('[()]', s)))), 0)) AS 底,
  分ける(s, '^([^()]*直さない)\s*\((.*)\)\s*。?\s*$') AS m FROM 本文;
CREATE UNIQUE INDEX i_深 ON 深(i);
-- 型は、前から続いていない行の扱い。足(文に分ける)、理(行の最後の「)」までが理由)、崩(終わりが決まらない)、開(次の行へ続く)。閉は、理由が閉じないまま次の指示が来た文
CREATE TABLE 行の型 AS SELECT *, 和 - 底 AS 次, CASE WHEN 開く AND (和 - 底 > 0 OR 底 < 0) AND json_array_length(m) > 1 THEN iif(regexp('\)\s*[。、]|直さない\s*\(', m ->> '$[2]'), '崩', '理') WHEN 和 - 底 > 0 THEN '開' ELSE '足' END AS 型 FROM 深;
CREATE UNIQUE INDEX i_行の型 ON 行の型(i);
CREATE TABLE 流れ AS WITH RECURSIVE f(i, 開, d, 閉, 種, 文, 理由) AS (
  SELECT -1, '', 0, NULL, NULL, NULL, NULL UNION ALL
  SELECT p.i, CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN iif((p.和 + max(f.d, -p.底)) > 0, f.開 || char(10) || p.s, '') WHEN p.型 = '開' THEN p.s ELSE '' END,
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN (p.和 + max(f.d, -p.底)) WHEN p.型 = '開' THEN p.次 ELSE 0 END, iif(f.開 <> '' AND NOT (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))), f.開, NULL),
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN iif((p.和 + max(f.d, -p.底)) = 0, '足', NULL) WHEN p.型 = '開' THEN NULL ELSE p.型 END,
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN f.開 || char(10) || p.s WHEN p.型 = '理' THEN p.m ->> '$[1]' ELSE p.s END, CASE WHEN NOT (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) AND p.型 = '理' THEN 刈る(p.m ->> '$[2]') END
  FROM f JOIN 行の型 p ON p.i = f.i + 1) SELECT * FROM f;
CREATE TABLE 出(i, 種, 文, 理由);
INSERT INTO 出 SELECT i, 種, 文, 理由 FROM 流れ WHERE 種 IS NOT NULL;
INSERT INTO 出 SELECT i + 0.5, iif(regexp('直さない\s*\(', 開), '崩', '足'), 開, NULL FROM (SELECT * FROM 流れ ORDER BY i DESC LIMIT 1) WHERE 開 <> '';
INSERT INTO 出 SELECT i - 0.5, '崩', 閉, NULL FROM 流れ WHERE 閉 IS NOT NULL;
INSERT INTO 外れ SELECT 2, i, 0, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(刈る(文), '\s+'))) FROM 出 WHERE 種 = '崩';

-- 「。」と改行で文に分ける(丸括弧の中では切らない)
CREATE TABLE 文章(段, id, s, 理由);
INSERT INTO 文章 WITH t AS (SELECT o.i, o.種, o.理由, e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (PARTITION BY o.i ORDER BY e.key) AS w
    FROM 出 o, json_each(全部の語('[()。\n]|[^()。\n]+', o.文)) e WHERE o.種 <> '崩'),
  u AS (SELECT *, w - min(0, min(w) OVER (PARTITION BY i ORDER BY k)) AS d FROM t),
  v AS (SELECT *, d = 0 AND c IN ('。', char(10)) AS 切る FROM u),
  g AS (SELECT *, sum(切る) OVER (PARTITION BY i ORDER BY k) AS n FROM v),
  h AS (SELECT i, 種, 理由, n, group_concat(c, '' ORDER BY k) AS s FROM g WHERE NOT 切る GROUP BY i, n)
  SELECT 1, row_number() OVER (ORDER BY i, n), 刈る(s), iif(種 = '理' AND n = max(n) OVER (PARTITION BY i), 理由, NULL) FROM h;

-- 番号の言い換えと候補の取り出しを、この順に、丸括弧の外だけに当てる。「段」の 1 と 2 は番号を文に残し、ほかは取り出した所を文から除く
CREATE TABLE 規則(段, 幅, re);
INSERT INTO 規則 VALUES (1, 2, '決めてほしいこと\s*(\d+)'), (2, 2, '直すところ\s*(\d+)'), (3, 3, '(\d+)\s*は?\s*候補\s*(\d+|「[^」]*」)\s*で?'), (4, 2, '(\d+)\s*は?\s*勧める候補\s*で?'), (5, 1, '(?:決めてほしいこと|決める件)?\s*は?[、,]?\s*勧める候補\s*で');
CREATE VIEW 塊(段, id, g, 中, s) AS WITH t AS (SELECT m.段, m.id, e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (PARTITION BY m.段, m.id ORDER BY e.key) AS w
    FROM 文章 m, json_each(全部の語('[()]|[^()]+', s)) e),
  u AS (SELECT *, w - min(0, min(w) OVER (PARTITION BY 段, id ORDER BY k)) AS d FROM t),
  v AS (SELECT *, ifnull(lag(d) OVER (PARTITION BY 段, id ORDER BY k), 0) AS 前 FROM u),
  x AS (SELECT *, 前 > 0 OR c = '(' AS 中, sum(前 = 0 AND c = '(') OVER (PARTITION BY 段, id ORDER BY k) AS g FROM v)
  SELECT 段, id, g, 中, group_concat(c, '' ORDER BY k) FROM x GROUP BY 段, id, g, 中;
CREATE TABLE 片(段, id, g, 中, k, 幅, v);
CREATE VIEW 次の片 AS SELECT b.段, b.id, b.g, b.中, e.key AS k, r.幅, iif(b.段 = 1 AND NOT b.中 AND e.key % 2 = 1, 刈る(数(e.value) + (SELECT 件数 FROM 元)), e.value) AS v FROM 塊 b JOIN 規則 r ON r.段 = b.段, json_each(iif(b.中, json_array(b.s), 分ける(b.s, r.re))) e;
CREATE VIEW 次の文 AS SELECT 段, id, ifnull((SELECT group_concat(v, '' ORDER BY g, 中 DESC, k) FROM 片 p WHERE p.段 = m.段 AND p.id = m.id AND (p.段 < 3 OR p.k % p.幅 = 0)), '') AS s, 理由 FROM 文章 m;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 1; INSERT INTO 文章 SELECT 2, id, s, 理由 FROM 次の文 WHERE 段 = 1;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 2; INSERT INTO 文章 SELECT 3, id, s, 理由 FROM 次の文 WHERE 段 = 2;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 3; INSERT INTO 文章 SELECT 4, id, s, 理由 FROM 次の文 WHERE 段 = 3;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 4; INSERT INTO 文章 SELECT 5, id, s, 理由 FROM 次の文 WHERE 段 = 4;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 5; INSERT INTO 文章 SELECT 6, id, s, 理由 FROM 次の文 WHERE 段 = 5;
CREATE TABLE 候補 AS SELECT a.id, a.段, a.g, a.k, a.v AS n, iif(a.段 = 4, '勧める候補', iif(substr(b.v, 1, 1) = '「', substr(b.v, 2, length(b.v) - 2), '候補 ' || b.v)) AS 名
  FROM 片 a LEFT JOIN 片 b ON a.段 = 3 AND b.段 = 3 AND b.id = a.id AND b.g = a.g AND b.中 = 0 AND b.k = a.k + 1 WHERE a.段 IN (3, 4) AND a.中 = 0 AND a.k % a.幅 = 1;

-- 「直さない」のある文を、前の部分と理由に分ける
CREATE TABLE 残り AS SELECT id, s, 理由, instr(s, '直さない') AS p, iif(instr(s, '直さない'), substr(s, 1, instr(s, '直さない') - 1), s) AS 前 FROM 文章 WHERE 段 = 6;
UPDATE 残り SET 理由 = ifnull((WITH t AS (SELECT e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (ORDER BY e.key) AS w FROM json_each(全部の語('[()]|[^()]+', substr(s, p + 4))) e WHERE regexp('^\s*\(', substr(s, p + 4))),
    z AS (SELECT min(k) AS 末 FROM t WHERE w = 0 AND c = ')')
  SELECT 刈る(ifnull(group_concat(c, '' ORDER BY k) FILTER (WHERE k < 末 AND k > (SELECT min(k) FROM t WHERE c = '(')), '')) FROM t, z WHERE 末 IS NOT NULL), '') WHERE p > 0 AND 理由 IS NULL;
-- 番号を読む所: 直すと直さないのどちらの番号か
CREATE TABLE 読む AS SELECT id, 1 AS 直す, iif(p, substr(前, 1, length(前) - length(後)), s) AS s FROM (SELECT *, (SELECT value FROM json_each(分ける(前, '直')) ORDER BY key DESC LIMIT 1) AS 後 FROM 残り) WHERE p OR regexp('直', s) OR regexp('^[\d\s、,~〜-]+$', s)
  UNION ALL SELECT id, 0, (SELECT value FROM json_each(分ける(前, '直')) ORDER BY key DESC LIMIT 1) FROM 残り WHERE p;
-- 「1〜3」は、間の番号に広げる
CREATE TABLE 番号 AS WITH RECURSIVE a AS (SELECT y.id, y.直す, e.key AS k, 数(e.value) AS n, 数(分ける(y.s, '(\d+)(?:\s*[~〜-]\s*(\d+))?') ->> ('$[' || (e.key + 1) || ']')) AS m FROM 読む y, json_each(分ける(y.s, '(\d+)(?:\s*[~〜-]\s*(\d+))?')) e WHERE e.key % 3 = 1),
  b(id, 直す, k, n, m) AS (SELECT id, 直す, k, n, ifnull(m, n) FROM a WHERE m IS NULL OR m >= n UNION ALL SELECT id, 直す, k, n + 1, m FROM b WHERE n < m) SELECT * FROM b;
INSERT INTO 外れ SELECT 3, id, 0, s FROM 残り WHERE p = 0 AND NOT regexp('直', s) AND NOT regexp('^[\d\s、,~〜-]+$', s) AND regexp('\d', s);
CREATE VIEW 全部か(v) AS SELECT EXISTS (SELECT 1 FROM 残り WHERE regexp('全部|すべて|全て', 前) AND regexp('直', s));
-- 直す番号は、候補を選んだ番号を先に並べ、直さない番号を除く
CREATE VIEW 直す番号(組, id, 段, g, k, n) AS SELECT * FROM (SELECT 1, id, 段, g, k, 数(n) AS n FROM 候補 UNION ALL SELECT 2, id, 0, 0, k, n FROM 番号 WHERE 直す) WHERE n NOT IN (SELECT n FROM 番号 WHERE NOT 直す);
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object(
  'fix', json((SELECT json_group_array(n ORDER BY 組, id, 段, g, k, n) FROM 直す番号)),
  'skip', json((SELECT json_group_array(json_array(b.n, r.理由) ORDER BY b.id, b.k, b.n) FROM 番号 b JOIN 残り r USING (id) WHERE NOT b.直す)),
  'chosen', json((SELECT json_group_array(json_array(n, 名) ORDER BY id, 段, g, k) FROM 候補)),
  'all', json(iif((SELECT v FROM 全部か), 'true', 'false')), 'recommended', json(iif(EXISTS (SELECT 1 FROM 片 WHERE 段 = 5 AND 中 = 0 AND k > 0), 'true', 'false')),
  'bad', json((SELECT json_group_array(文 ORDER BY 段, i, j) FROM 外れ)),
  'stale', ifnull((SELECT '貼られた文の「一覧の版: ' || group_concat(版, '、' ORDER BY i) || '」が、今の一覧の版 ' || (SELECT substr(版, 1, 12) FROM 元) || ' と合わないので、この文を使わない' FROM 古い HAVING count(*) > 0), ''));
-- ■ 引用の基準.sql
-- テストケースの JSON の引用を探す基準のフォルダを決める。JSON のフォルダから上へたどって、欄「テストベース」の字のファイルがすべてある最初のフォルダとし、なければ(欄の字が 0 件のときも)今のフォルダとする
-- 入力は 道(テストケースの JSON の道。値)と 中身(欄「テストベース」を持つ JSON)。出す物「基準」はフォルダの絶対パス。test-cases.mjs の linkProblems が流す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 底 AS SELECT b.value AS b FROM ファイル, json_each(CASE WHEN json_type(中身, '$."テストベース"') = 'array' THEN 中身 -> '$."テストベース"' ELSE '[]' END) b WHERE 名前 = '中身' AND b.type = 'text';
CREATE TABLE 上(n INTEGER, d TEXT);
INSERT INTO 上 WITH RECURSIVE u(n, d) AS (SELECT 0, 親(解く(値)) FROM 値 WHERE 名前 = '道' UNION ALL SELECT n + 1, 親(d) FROM u WHERE 親(d) <> d) SELECT n, d FROM u;
-- NUL の字を持つ名前のファイルはない。SQL の関数に渡すと字がそこで切れるので、先に外れにする
CREATE VIEW 出す物(名前, 中身) AS SELECT '基準', json_quote(coalesce((SELECT d FROM 上 WHERE EXISTS (SELECT 1 FROM 底) AND NOT EXISTS (SELECT 1 FROM 底 WHERE instr(CAST(b AS BLOB), x'00') > 0 OR NOT 在るか(つなぐ(上.d, b))) ORDER BY n LIMIT 1), 解く('.')));
-- ■ 形だけ.sql
-- 書き出す.mjs の「--確かめ」で、形(JSON Schema)の確かめだけを行う決まり(外れは、呼んだ決まりが受け取る)
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
CREATE TABLE 要る入力(名前 TEXT);
-- ■ 手順の進め方の値の形.sql
-- 目的: 手順の進め方の値.json(next.mjs の runFlow が読んで書く)が使える形かと、--set で渡した値が形に合うかを決める。step のスクリプトの出力のどこを JSON として使うかと、比べた結果の状態の字を受け取るかも決める
-- 入力: 値の 動作(読む か 渡した値 か 出力の読み方 か 状態)。出力の読み方 と 状態 は、材料(中身)を渡し、出す物の 答え を受け取る。材料は、出力の読み方 が { 空, 全文, 一行目 }(空の字か、全文と 1 行目を JSON として読めたか)、状態 が { 字 }(文字列でなければ null)。ほかの値は、道(手順の進め方の値.json のパス。読む のとき)、形(references/手順の進め方の値.schema.json のパス。形のファイルを持たないスキルは渡さない)、中身(--set を入れたあとの値の JSON の字。渡した値 のとき)
-- 終了コード: どちらも 2(渡した値 で形を確かめられないときだけ、直し方が NULL で 1。呼ぶ側が理由を誤りとして投げる)。読む は、読めない、JSON でない(先頭の BOM を含む)、形に合わない、形を確かめられない、を同じ 1 つの文にする(元の try/catch と同じ)
CREATE TABLE 要る入力 AS SELECT '動作' AS 名前;
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '動作') AS 動作, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '中身') AS 中身;
-- 読む: 形のファイルがあるときは、外れが 1 行でもあれば使えない。ないときは、オブジェクトでなければ使えない
CREATE TABLE 読 AS SELECT 道, 読み解く(全文(道)) AS j, JSONの誤り(道) AS 誤り FROM 入 WHERE 動作 = '読む';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 読.道, '読めないファイル: ' || 読.道 || '。', '渡し方: ' || 読.道 || ' を JSON の形に直すか消してから、--set で値を渡し直す。', 2 FROM 読, 入
    WHERE j IS NULL OR 誤り IS NOT NULL
      OR CASE WHEN 入.形 IS NULL THEN json_type(j) IS NOT 'object' ELSE 形の外れ(入.形, NULL, j) ->> 'code' <> 0 END
  UNION ALL
  SELECT '--set', '呼び出しの誤り: --set の値が、手順の進め方の値の形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形の外れ(形, NULL, 中身), '$.lines')) || ')。',
    '渡し方: 値の名前を、references/手順の進め方の値.schema.json の properties の名前と型に合わせて渡す。', 2 FROM 入
    WHERE 動作 = '渡した値' AND 形 IS NOT NULL AND 形の外れ(形, NULL, 中身) ->> 'code' <> 2 AND json_array_length(形の外れ(形, NULL, 中身), '$.lines') > 0
  UNION ALL
  -- 形を確かめられないとき(形のファイルを読めないなど)は、元と同じく、最初の行を誤りとして投げさせる(直し方が NULL、終了 1)
  SELECT '--set', 形の外れ(形, NULL, 中身) ->> '$.lines[0]', NULL, 1 FROM 入 WHERE 動作 = '渡した値' AND 形 IS NOT NULL AND 形の外れ(形, NULL, 中身) ->> 'code' = 2;
-- 出力の読み方: 全文を読めれば 全文、読めず 1 行目だけ読めれば 一行目、どちらでもなければ なし(呼ぶ側は黙って null にして進む)
-- 状態: 「同じ」「違う」「ない」か、それに「(」で始まる添え書きが続く字だけを受け取る。write-prep-templates.mjs は、プロジェクトが持つファイルに「(プロジェクトが持つ。書かない)」を添えて出し、step 7-20 がその添え書きで行き先を分けるので、添え書きつきの値もそのまま残す
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '答え', json_quote(CASE WHEN j ->> '$."空"' THEN 'なし' WHEN j ->> '$."全文"' THEN '全文' WHEN j ->> '$."一行目"' THEN '一行目' ELSE 'なし' END) FROM 材, 入 WHERE 動作 = '出力の読み方'
  UNION ALL
  SELECT '答え', CASE WHEN EXISTS(SELECT 1 FROM (SELECT '同じ' AS x UNION ALL SELECT '違う' UNION ALL SELECT 'ない') WHERE j ->> '$."字"' = x OR substr(j ->> '$."字"', 1, length(x) + 1) = x || '(') THEN 'true' ELSE 'false' END FROM 材, 入 WHERE 動作 = '状態';
-- ■ 承認を選ぶ.sql
-- 目的: 直す指摘の選択のファイルの中身(sel)から、使う承認 1 件(スクリプトが書き、すべての件が指摘の識別コードと規則を持ち、一覧の版と名前が今の一覧と合う最後の 1 件)と、ないときの使わない理由を決める。results を渡すと、承認から読んだ番号(got)と、一覧にある件(known)も作る
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/まとめ.sql/承認を選ぶ.sql", "渡す": {"sel": <選択のファイルの中身>, "version": "<一覧の版>", "name": "<一覧のファイルの名前>", "results": <結果の並び。任意>}}
-- 出力: chosen は {approval, why}。results を渡したときの ap は、{why} か {why: null, shaped: false} か {why: null, shaped: true, known, got}
-- 前の HTML が保存した形(欄「選んだもの」がない)と、番号だけの前の形の承認は、使わない
CREATE VIEW 入 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'sel') AS sel, (SELECT 中身 FROM 値 WHERE 名前 = 'version') AS version, (SELECT 中身 FROM 値 WHERE 名前 = 'name') AS name,
  (SELECT 中身 FROM 値 WHERE 名前 = 'results') AS results;
CREATE TABLE 承認 AS SELECT CAST(a.key AS INTEGER) AS i, a.value AS a,
    ifnull(json_type(a.value, '$.選んだもの') NOT IN ('null', 'false') AND a.value ->> '$.選んだもの' IS NOT 0 AND a.value ->> '$.選んだもの' IS NOT '', 0) AS 書いた
  FROM 入, json_each(入.sel, '$.承認') a
  WHERE json_type(入.sel) = 'object' AND json_type(入.sel, '$.承認') = 'array' AND a.type = 'object'
    AND json_type(入.version) = 'text' AND json_type(入.name) = 'text' AND a.value -> '$.一覧の版' IS 入.version AND a.value -> '$.一覧' IS 入.name;
-- 指摘の識別コードと規則を持たない件が 1 つでもある承認は、前の形
CREATE VIEW 前の形 AS SELECT i FROM 承認 WHERE json_type(a, '$.fix') IS NOT 'array' OR json_type(a, '$.skip') IS NOT 'array'
  UNION SELECT 承認.i FROM 承認, json_each(json_array('$.fix', '$.skip')) l, json_each(承認.a, l.value) x
    WHERE x.type <> 'object' OR NOT ifnull(json_type(x.value, '$.fingerprint') NOT IN ('null', 'false') AND x.value ->> '$.fingerprint' IS NOT 0 AND x.value ->> '$.fingerprint' IS NOT '', 0)
      OR NOT ifnull(json_type(x.value, '$.ruleId') NOT IN ('null', 'false') AND x.value ->> '$.ruleId' IS NOT 0 AND x.value ->> '$.ruleId' IS NOT '', 0);
CREATE TABLE 使う AS SELECT a FROM 承認 WHERE 書いた AND i NOT IN (SELECT i FROM 前の形) ORDER BY i DESC LIMIT 1;
CREATE TABLE 理由 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM 使う) THEN NULL
    WHEN EXISTS(SELECT 1 FROM 承認 WHERE 書いた) THEN '前の形で、直す指摘と直さない指摘の、識別コードと規則の番号を持たない'
    WHEN EXISTS(SELECT 1 FROM 承認) THEN '前の HTML が保存した形で、欄「選んだもの」がない'
    ELSE '一覧の名前か一覧の版が、今の一覧 ' || 表示(name) || '(版 ' || substr(version ->> '$', 1, 12) || ')と合わない' END AS why FROM 入;
-- 承認の件(種は fix か skip、o は並びの順)
CREATE TABLE 承認の件 AS SELECT l.value AS 種, CAST(x.key AS INTEGER) AS o, x.value AS x,
    ifnull(json_type(x.value, '$.number') IN ('integer', 'real') AND 整数か(x.value ->> '$.number'), 0) AS 番号あり
  FROM 使う, json_each(json_array('fix', 'skip')) l, json_each(使う.a, '$.' || l.value) x;
CREATE VIEW 一覧の番号 AS SELECT r.value ->> '$.properties.number' AS n FROM 入, json_each(入.results) r;
-- 案と値は、数に直して番号ごとに持つ(同じ番号は後ろの 1 件。欄の並びは、0 以上の整数の番号の小さい順、ほかは出た順)
CREATE VIEW 数の欄 AS SELECT f.value AS 欄, c.o, 表示(c.x -> '$.number') AS k, c.x ->> '$.number' AS n,
    CASE json_type(c.x, '$.' || f.value) WHEN 'null' THEN 0 WHEN 'true' THEN 1 WHEN 'false' THEN 0 ELSE 数(表示(c.x -> ('$.' || f.value))) END AS v
  FROM 承認の件 c, json_each(json_array('plan', 'value')) f WHERE c.種 = 'fix' AND json_type(c.x, '$.' || f.value) IS NOT NULL;
CREATE VIEW 数の組 AS SELECT 欄, json_group_object(k, v ORDER BY iif(n >= 0, 0, 1), iif(n >= 0, n, first)) AS j
  FROM (SELECT 欄, k, n, v, min(o) OVER (PARTITION BY 欄, k) AS first, max(o) OVER (PARTITION BY 欄, k) AS last, o FROM 数の欄) WHERE o = last GROUP BY 欄;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'chosen', json_object('approval', json((SELECT a FROM 使う)), 'why', why) FROM 理由;
INSERT INTO 出力 SELECT 'ap', CASE WHEN why IS NOT NULL THEN json_object('why', why)
    WHEN EXISTS(SELECT 1 FROM 承認の件 WHERE NOT 番号あり) THEN json_object('why', NULL, 'shaped', json('false'))
    ELSE json_object('why', NULL, 'shaped', json('true'),
      'known', json_object(
        'fix', json((SELECT json_group_array(json(x) ORDER BY o) FROM 承認の件 WHERE 種 = 'fix' AND x ->> '$.number' IN (SELECT n FROM 一覧の番号))),
        'skip', json((SELECT json_group_array(json(x) ORDER BY o) FROM 承認の件 WHERE 種 = 'skip' AND x ->> '$.number' IN (SELECT n FROM 一覧の番号)))),
      'got', json_object(
        'fix', json((SELECT json_group_array(x ->> '$.number' ORDER BY o) FROM 承認の件 WHERE 種 = 'fix')),
        'skip', json((SELECT json_group_array(json_array(x ->> '$.number', 刈る(iif(ifnull(json_type(x, '$.reason'), 'null') = 'null', '', 表示(x -> '$.reason')))) ORDER BY o) FROM 承認の件 WHERE 種 = 'skip')),
        'plans', json(ifnull((SELECT j FROM 数の組 WHERE 欄 = 'plan'), '{}')),
        'values', json(ifnull((SELECT j FROM 数の組 WHERE 欄 = 'value'), '{}')),
        'all', json('false'),
        'useRec', json(iif((SELECT json_type(a, '$.勧める案で') FROM 使う) IS 'true', 'true', 'false')),
        'allPlan', NULL,
        'bad', json('[]'))) END
  FROM 理由, 入 WHERE 入.results IS NOT NULL;
-- ■ 拡張子の扱い.sql
-- 解析のフォルダのファイルを、拡張子で、解析するか、読めなかった資料に数えるか、読み飛ばすかを決める。台帳の部品.mjs の parseSources が、ファイル「材料」に { 文書: 設計の文書のフォルダか, 拡張子, 読める: 読める拡張子の一覧, 別: 読めない言語のソースの拡張子の一覧 } を渡す。出す物の 扱い は、{ 解析: 真偽, 理由: 読めなかった理由か null }
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 元(文書, e, 読める, 別) AS SELECT 中身 ->> '$."文書"', 中身 ->> '$."拡張子"', 中身 -> '$."読める"', 中身 -> '$."別"' FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 出す物(名前, 中身) AS SELECT '扱い', json_object(
  '解析', json(CASE WHEN e IN (SELECT value FROM json_each(読める)) THEN 'true' ELSE 'false' END),
  '理由', CASE WHEN e IN (SELECT value FROM json_each(読める)) THEN NULL
    WHEN 文書 THEN CASE e WHEN '' THEN '拡張子がない' ELSE e END || ' は読めない'
    WHEN e IN (SELECT value FROM json_each(別)) THEN e || ' は読めない' END) FROM 元;
-- ■ 指摘の引用.sql
-- 指摘の行ごとに、ファイルの行の文から引用(空白の連続を 1 つの空白にして、前後を除いた字)を作り、行を読めない指摘を外れにする。designing-black-box-test-cases の write-test-cases-json.js と、designing-business-flow-test-scenarios の write-scenarios-json.js が、指摘に引用と識別コードを追加する前に呼ぶ
-- 入力(すべて中身): 指摘=[{番号, ファイル, 行}] の配列、探す=ファイルの相対パスを解くフォルダの配列(並びの先にあるフォルダの、読めるファイルを使う)、文={前, 後}(外れの文の、番号の前と、文の終わりに置く字)
-- 問題 は、行を読めない指摘ごとに 1 行(終了 1。指摘の並びの順)。出す物「引用」は、指摘と同じ並びの配列(行を読めない指摘は null)
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('指摘'), ('探す'), ('文'));
-- 行 は、JavaScript が数と比べるときと同じ読み方で数にする(true は 1、数の字は数)
CREATE TABLE 指 AS SELECT CAST(e.key AS INTEGER) AS i, e.value AS r, e.value -> '$.ファイル' AS f, e.value -> '$.行' AS l,
    CASE json_type(e.value, '$.行') WHEN 'true' THEN 1 WHEN 'false' THEN 0 WHEN 'null' THEN 0 ELSE 数(表示(e.value -> '$.行')) END AS n
  FROM ファイル x, json_each(x.中身) e WHERE x.名前 = '指摘';
CREATE TABLE 道 AS SELECT i, (SELECT つなぐ(d.value, 指.f ->> '$') FROM ファイル x, json_each(x.中身) d WHERE x.名前 = '探す' AND 行の数(つなぐ(d.value, 指.f ->> '$')) IS NOT NULL ORDER BY d.key LIMIT 1) AS 道 FROM 指 WHERE json_type(f) = 'text';
CREATE TABLE 引 AS SELECT 指.*, CASE WHEN 整数か(n) AND n BETWEEN 1 AND 行の数(道.道) THEN そろえ(行の文(道.道, n)) END AS 引用 FROM 指 LEFT JOIN 道 USING (i);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 表示(f), (SELECT 中身 ->> '$.前' FROM ファイル WHERE 名前 = '文') || 表示(r -> '$.番号') || ': ' || 表示(f) || ' の ' || 表示(l) || ' 行を読めない' || (SELECT 中身 ->> '$.後' FROM ファイル WHERE 名前 = '文'), NULL, 1 FROM 引 WHERE 引用 IS NULL ORDER BY i;
CREATE VIEW 出す物(名前, 中身) AS SELECT '引用', (SELECT json_group_array(引用 ORDER BY i) FROM 引);
-- ■ 指摘の旧欄.sql
-- 目的: SARIF 2.1.0 の指摘の一覧の字(text)から、指摘 1 件ごとの旧欄(number、weight、file、line、quote など)の並び(list)と、結果の並び(results)を作り、一覧として使えないときの理由(why)を決める
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/まとめ.sql/指摘の旧欄.sql", "渡す": {"text": "<一覧の全文>"}}。出力 found は {why, list, results}。使えないときは {why} だけ
-- 規則の文と行は、結果ではなく tool.driver.rules にあるので、規則の表から引く(同じ id の規則は、後ろの 1 件)。値のない欄は、欄ごと持たない
-- NUL の字を持つ全文は、JSON でないとする(関数に渡すと NUL で字が切れ、末尾に NUL がある全文が読めてしまうので、バイトで調べる)
CREATE TABLE 元 AS SELECT CASE WHEN instr(CAST(中身 ->> '$' AS BLOB), x'00') = 0 THEN 読み解く(中身 ->> '$') END AS j FROM 値 WHERE 名前 = 'text';
CREATE TABLE 規則の行 AS SELECT CAST(x.key AS INTEGER) AS i, x.type AS t, iif(x.type = 'object', x.value, NULL) AS r FROM 元, json_each(元.j, '$.runs[0].tool.driver.rules') x
  WHERE json_type(元.j, '$.runs[0].tool.driver.rules') = 'array';
-- 鍵は、id の種類と値(字の 1 と数の 1 を分ける)。id のない規則は 'undefined'。入れ物の id は、どの結果とも合わない
CREATE VIEW 規則の鍵 AS SELECT i, r, CASE WHEN json_type(r, '$.id') IN ('object', 'array') THEN NULL WHEN json_type(r, '$.id') IN ('true', 'false', 'null') THEN json_type(r, '$.id')
    WHEN json_type(r, '$.id') IS NULL THEN 'undefined' ELSE json_quote(r ->> '$.id') END AS k FROM 規則の行 WHERE t = 'object';
CREATE TABLE 規則 AS SELECT k, r -> '$.fullDescription.text' AS text, r -> '$.properties.rule_line' AS line, r -> '$.properties.重さ' AS weight
  FROM 規則の鍵 WHERE k IS NOT NULL AND i IN (SELECT max(i) FROM 規則の鍵 GROUP BY k);
CREATE TABLE 結果の行 AS SELECT CAST(x.key AS INTEGER) AS i, x.type AS t, iif(x.type = 'object', x.value, NULL) AS res FROM 元, json_each(元.j, '$.runs[0].results') x
  WHERE json_type(元.j, '$.runs[0].results') = 'array';
-- 場所(loc)は、locations が配列で、その 1 件目が空でないときの physicalLocation。region と properties と 画面 は、入れ物のときだけ欄を読む
CREATE TABLE 件1 AS SELECT i, res,
    iif(json_type(res, '$.properties') = 'object', res -> '$.properties', '{}') AS p,
    iif(json_type(res, '$.locations') = 'array' AND ifnull(json_type(res, '$.locations[0]') NOT IN ('null', 'false') AND res ->> '$.locations[0]' IS NOT 0 AND res ->> '$.locations[0]' IS NOT '', 0),
      res -> '$.locations[0].physicalLocation', NULL) AS loc,
    CASE WHEN json_type(res, '$.ruleId') IN ('object', 'array') THEN NULL WHEN json_type(res, '$.ruleId') IN ('true', 'false', 'null') THEN json_type(res, '$.ruleId')
      WHEN json_type(res, '$.ruleId') IS NULL THEN 'undefined' ELSE json_quote(res ->> '$.ruleId') END AS k
  FROM 結果の行 WHERE t = 'object';
CREATE TABLE 件2 AS SELECT *, ifnull(json_type(loc) NOT IN ('null', 'false') AND loc ->> '$' IS NOT 0 AND loc ->> '$' IS NOT '', 0) AS 場所あり FROM 件1;
CREATE TABLE 件 AS SELECT 件2.i, res, p, loc, 場所あり,
    iif(場所あり AND json_type(loc, '$.region') = 'object', loc -> '$.region', '{}') AS region,
    iif(json_type(p, '$.画面') = 'object', p -> '$.画面', '{}') AS s,
    ifnull(json_type(p, '$.画面') NOT IN ('null', 'false') AND p ->> '$.画面' IS NOT 0 AND p ->> '$.画面' IS NOT '', 0) AS 画面あり,
    r.k IS NOT NULL AS 規則あり, r.text, r.line
  FROM 件2 LEFT JOIN 規則 r ON r.k = 件2.k;
-- 一覧として読めない形。規則が fullDescription と properties を持たない、結果が message を持たない、場所が artifactLocation を持たない、のどれか
CREATE VIEW 壊れ AS SELECT 1 FROM 元 WHERE j IS NULL OR json_type(j, '$.runs[0].tool.driver.rules') IS NOT 'array' OR json_type(j, '$.runs[0].results') IS NOT 'array'
  UNION ALL SELECT 1 FROM 規則の行 WHERE t <> 'object' OR ifnull(json_type(r, '$.fullDescription'), 'null') = 'null' OR ifnull(json_type(r, '$.properties'), 'null') = 'null'
  UNION ALL SELECT 1 FROM 結果の行 WHERE t <> 'object' OR ifnull(json_type(res, '$.message'), 'null') = 'null'
  UNION ALL SELECT 1 FROM 件 WHERE 場所あり AND ifnull(json_type(loc, '$.artifactLocation'), 'null') = 'null'
  UNION ALL SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM 元);
CREATE VIEW 行の番号 AS SELECT i,
    ifnull(json_type(region, '$.startLine') IN ('integer', 'real') AND 整数か(region ->> '$.startLine'), 0) AS 始あり,
    ifnull(json_type(region, '$.endLine') IN ('integer', 'real') AND 整数か(region ->> '$.endLine'), 0) AS 終あり FROM 件;
-- 関連する規則の 1 件ごとの欄(idj は id の JSON の字)
CREATE VIEW 関連の元 AS SELECT 件.i, CAST(d.key AS INTEGER) AS ri,
    CASE WHEN d.type IN ('object', 'array') THEN d.value WHEN d.type IN ('true', 'false', 'null') THEN d.type ELSE json_quote(d.atom) END AS idj,
    CASE WHEN d.type IN ('object', 'array') THEN NULL WHEN d.type IN ('true', 'false', 'null') THEN d.type ELSE json_quote(d.atom) END AS k
  FROM 件, json_each(件.p, '$.related_rules') d WHERE json_type(件.p, '$.related_rules') = 'array';
CREATE VIEW 関連の欄(i, ri, o, k, v) AS
  SELECT a.i, a.ri, 1, 'rule_id', a.idj FROM 関連の元 a
  UNION ALL SELECT a.i, a.ri, 2, 'rule_line', iif(r.k IS NULL, '0', r.line) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k
  UNION ALL SELECT a.i, a.ri, 3, 'rule_viewpoint', json_quote(表示(a.idj) || ': ' || iif(r.k IS NULL, '', 表示(r.text))) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k
  UNION ALL SELECT a.i, a.ri, 4, 'rule_quote', iif(r.k IS NULL, '""', r.text) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k
  UNION ALL SELECT a.i, a.ri, 5, 'weight', iif(r.k IS NULL, '""', r.weight) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k;
CREATE VIEW 関連 AS SELECT i, json_group_array(json(x) ORDER BY ri) AS x FROM (SELECT i, ri, json_group_object(k, json(v) ORDER BY o) AS x FROM 関連の欄 WHERE v IS NOT NULL GROUP BY i, ri) GROUP BY i;
-- 指摘の識別コードは、作り方ごとの 3 つの名前のうち、欄がある最初の 1 つ
CREATE VIEW 指紋の値 AS SELECT i, CASE WHEN json_type(res, '$.partialFingerprints') IS NOT 'object' THEN NULL
    WHEN json_type(res, '$.partialFingerprints."fileQuote/v1"') IS NOT NULL THEN '$.partialFingerprints."fileQuote/v1"'
    WHEN json_type(res, '$.partialFingerprints."screenPlace/v1"') IS NOT NULL THEN '$.partialFingerprints."screenPlace/v1"'
    WHEN json_type(res, '$.partialFingerprints."fileLine/v1"') IS NOT NULL THEN '$.partialFingerprints."fileLine/v1"' END AS 道 FROM 件;
CREATE VIEW 欄(i, o, k, v) AS
  SELECT i, 1, 'number', p -> '$.number' FROM 件
  UNION ALL SELECT i, 2, 'weight', p -> '$.重さ' FROM 件
  UNION ALL SELECT i, 3, 'file', iif(場所あり, loc -> '$.artifactLocation.uri', '""') FROM 件
  UNION ALL SELECT 件.i, 4, 'line', iif(始あり, region -> '$.startLine', '0') FROM 件 JOIN 行の番号 n ON n.i = 件.i
  UNION ALL SELECT 件.i, 5, 'line_end', CASE WHEN 終あり THEN region -> '$.endLine' WHEN 始あり THEN region -> '$.startLine' ELSE '0' END FROM 件 JOIN 行の番号 n ON n.i = 件.i
  UNION ALL SELECT i, 6, 'quote', iif(ifnull(json_type(region, '$.snippet') NOT IN ('null', 'false') AND region ->> '$.snippet' IS NOT 0 AND region ->> '$.snippet' IS NOT '', 0), region -> '$.snippet.text', '""') FROM 件
  UNION ALL SELECT i, 7, 'occurrence', p -> '$.occurrence' FROM 件
  UNION ALL SELECT i, 8, 'rule_id', res -> '$.ruleId' FROM 件
  UNION ALL SELECT i, 9, 'rule_viewpoint', json_quote(表示(res -> '$.ruleId') || ': ' || iif(規則あり, 表示(text), '')) FROM 件
  UNION ALL SELECT i, 10, 'rule_quote', iif(規則あり, text, '""') FROM 件
  UNION ALL SELECT i, 11, 'rule_line', iif(規則あり, line, '0') FROM 件
  UNION ALL SELECT i, 12, 'problem', res -> '$.message.text' FROM 件
  UNION ALL SELECT i, 13, 'fix_before', iif(json_type(p, '$.fix_before') IS 'text', p -> '$.fix_before', '""') FROM 件
  UNION ALL SELECT i, 14, 'fix_after', p -> '$.fix_after' FROM 件
  UNION ALL SELECT i, 15, 'fix_reason', p -> '$.fix_reason' FROM 件
  UNION ALL SELECT i, 16, 'decision_needed', iif(json_type(p, '$.decision_needed') IS 'true', 'true', 'false') FROM 件
  UNION ALL SELECT i, 17, 'kind', p -> '$.kind' FROM 件
  UNION ALL SELECT i, 18, 'other_changes', iif(json_type(p, '$.other_changes') IS 'array', p -> '$.other_changes', '[]') FROM 件
  UNION ALL SELECT i, 19, 'after_look', ifnull(p -> '$.after_look', '""') FROM 件
  UNION ALL SELECT i, 20, 'split', iif(ifnull(json_type(p, '$.照合する人で分かれた') NOT IN ('null', 'false') AND p ->> '$.照合する人で分かれた' IS NOT 0 AND p ->> '$.照合する人で分かれた' IS NOT '', 0), 'true', 'false') FROM 件
  UNION ALL SELECT i, 21, 'insert_after', iif(json_type(p, '$.insert_after') IS 'text', p -> '$.insert_after', '""') FROM 件
  UNION ALL SELECT 件.i, 22, 'fingerprint', iif(ifnull(json_type(res, f.道) NOT IN ('null', 'false') AND res ->> f.道 IS NOT 0 AND res ->> f.道 IS NOT '', 0), res -> f.道, '""') FROM 件 JOIN 指紋の値 f ON f.i = 件.i
  UNION ALL SELECT i, 23, 'status', json_quote(CASE WHEN p ->> '$.直さない記録との照合' IS '別の決まりの指摘' AND json_type(p, '$.直さない記録との照合') = 'text' THEN '直さないと決めた箇所への、別の決まりの指摘'
    WHEN p ->> '$.前の回との比較' IS 'なくなった' AND json_type(p, '$.前の回との比較') = 'text' THEN 'なくなった'
    WHEN p ->> '$.直さない記録との照合' IS '直さないと決めた' AND json_type(p, '$.直さない記録との照合') = 'text' THEN '直さないと決めた' ELSE '' END) FROM 件
  UNION ALL SELECT i, 24, 'needs_value', iif(ifnull(json_type(p, '$.値が要る') NOT IN ('null', 'false') AND p ->> '$.値が要る' IS NOT 0 AND p ->> '$.値が要る' IS NOT '', 0), p -> '$.値が要る', 'null') FROM 件
  UNION ALL SELECT i, 25, 'limit_basis', iif(json_type(p, '$.上限の根拠') IS 'array', p -> '$.上限の根拠', '[]') FROM 件
  UNION ALL SELECT 件.i, 26, 'related_rules', ifnull(r.x, '[]') FROM 件 LEFT JOIN 関連 r ON r.i = 件.i WHERE json_type(p, '$.related_rules') = 'array'
  UNION ALL SELECT i, 27, 'url', s -> '$.url' FROM 件 WHERE 画面あり
  UNION ALL SELECT i, 28, 'width', s -> '$.width' FROM 件 WHERE 画面あり
  UNION ALL SELECT i, 29, 'file_guessed', iif(json_type(s, '$.file_guessed') IS 'true', 'true', 'false') FROM 件 WHERE 画面あり
  UNION ALL SELECT i, 30, 'selector', s -> '$.selector' FROM 件 WHERE 画面あり AND ifnull(json_type(s, '$.selector') NOT IN ('null', 'false') AND s ->> '$.selector' IS NOT 0 AND s ->> '$.selector' IS NOT '', 0)
  UNION ALL SELECT i, 31, 'photo_area', s -> '$.photo_area' FROM 件 WHERE 画面あり AND ifnull(json_type(s, '$.photo_area') NOT IN ('null', 'false') AND s ->> '$.photo_area' IS NOT 0 AND s ->> '$.photo_area' IS NOT '', 0);
CREATE TABLE 旧欄 AS SELECT i, json_group_object(k, json(v) ORDER BY o) AS x FROM 欄 WHERE v IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 壊れ) GROUP BY i;
-- 番号は、すべての指摘が整数で持つ
CREATE VIEW 番号なし AS SELECT 1 FROM 件 WHERE NOT ifnull(json_type(p, '$.number') IN ('integer', 'real') AND 整数か(p ->> '$.number'), 0);
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'found', CASE WHEN EXISTS(SELECT 1 FROM 壊れ) THEN json_object('why', 'json が SARIF の指摘の一覧でない')
  WHEN EXISTS(SELECT 1 FROM 番号なし) THEN json_object('why', 'json が番号を持つ指摘の一覧でない')
  ELSE json_object('why', NULL, 'list', json((SELECT json_group_array(json(x) ORDER BY i) FROM 旧欄)), 'results', json((SELECT j -> '$.runs[0].results' FROM 元))) END;
-- ■ 指摘の規則の番号.sql
-- 目的: 指摘の一覧の規則の番号が DESIGN.md にあるかの外れの行を作る(合否は shared/まとめ.sql/つながり.sql が決める)。外れの行の DESIGN.md のパスは、つながりの一覧の名前 DESIGN.md に戻す
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/まとめ.sql/指摘の規則の番号.sql", "渡す": {"design": <DESIGN.md のパス>, "target": <指摘の一覧のパス>, "中身": <指摘の一覧の中身>}}
-- 出力: linked は外れの行の配列(合うときは空)
CREATE TABLE 入 AS SELECT 解く((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'design')) AS design, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'target') AS target,
  (SELECT 中身 FROM 値 WHERE 名前 = '中身') AS 中身;
CREATE TABLE 一覧 AS SELECT json_object('つながり', json_group_array(json(CASE WHEN l.value ->> '$."先のファイル"' = 'DESIGN.md' THEN json_set(l.value, '$."先のファイル"', design) ELSE l.value END) ORDER BY l.key)) AS j
  FROM 入, json_each(全文(道(道(スキルのフォルダ(), 'references'), '指摘の一覧.つながり.json')), '$."つながり"') l;
CREATE TABLE 結果 AS SELECT 決まりの結果(道(道(道(スキルのフォルダ(), 'scripts'), 'shared'), 'まとめ.sql/つながり.sql'),
  json_object('一覧', json_object('中身', json((SELECT j FROM 一覧))), '中身', json_object('中身', json(中身))), 親(target)) AS r FROM 入;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'linked', json_group_array(replace((p.value ->> '$."場所"') || ': ' || (p.value ->> '$."理由"') || '。直し方: ' || (p.value ->> '$."直し方"'), design, 'DESIGN.md') ORDER BY p.key)
  FROM 入, json_each((SELECT r FROM 結果), '$."問題"') p;
-- ■ 指摘の識別.sql
-- 番号と指摘の識別コードと規則を持つ件(承認の件か、直した行の件)が、3 つの値で、指摘の一覧の同じ 1 件を指すかの合否。sarif-findings.js の identityLinks が、確かめる.mjs の judgeSync で動かす
-- 入力は 識別(一覧の指摘ごとの number、fingerprint、ruleId)と 件({欄の名前: 件の配列})。外れの 1 行は列「場所」の文
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('識別'), ('件');
CREATE TABLE 識 AS SELECT value ->> 'number' n, value ->> 'fingerprint' p, value ->> 'ruleId' r FROM ファイル, json_each(中身) WHERE 名前 = '識別';
CREATE TABLE 外 AS SELECT a.id a, x.key i, '/' || a.key || '/' || x.key 所, x.value ->> 'number' n, x.value ->> 'fingerprint' p, x.value ->> 'ruleId' r FROM ファイル, json_each(中身) a, json_each(a.value) x WHERE 名前 = '件'
  AND NOT EXISTS(SELECT 1 FROM 識 WHERE (識.n, 識.p, 識.r) = (x.value ->> 'number', x.value ->> 'fingerprint', x.value ->> 'ruleId'));
-- 値そのものが一覧にない欄を先に、そのあとに、3 つが同じ 1 件を指さないことを出す
-- 任意の入力 読めない は、一覧を読めないか SARIF の形でなかったとき。全件(fixed_numbers の全部)があるときは、確かめる件の位置を出す。番号だけの前の形の件は、指摘の識別コードと規則を持たないので除く
CREATE VIEW 出す物(名前, 中身) AS SELECT '確かめる位置', json_group_array(e.key ORDER BY e.key) FROM ファイル, json_each(中身) e WHERE 名前 = '全件' AND e.type IN ('object', 'array', 'null');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '/: 一覧 {0} を読めないか、SARIF の形でない。直し方: checking-ui-against-design-md で突き合わせ直す', '', '', 2 FROM ファイル WHERE 名前 = '読めない'
  UNION ALL SELECT * FROM (SELECT 文, '', '', 1 FROM (
  SELECT a, i, 1 k, 所 || '/number: 値 ' || ifnull(n, 'なし') || ' が一覧の指摘にない。直し方: 番号を選び直す' 文 FROM 外 WHERE n IS NULL OR n NOT IN (SELECT n FROM 識)
  UNION ALL SELECT a, i, 2, 所 || '/fingerprint: 値 ' || ifnull(p, 'なし') || ' が一覧の指摘にない。直し方: 番号を選び直す' FROM 外 WHERE NOT EXISTS(SELECT 1 FROM 識 WHERE 識.p = 外.p)
  UNION ALL SELECT a, i, 3, 所 || '/ruleId: 値 ' || ifnull(r, 'なし') || ' が一覧の指摘にない。直し方: 番号を選び直す' FROM 外 WHERE NOT EXISTS(SELECT 1 FROM 識 WHERE 識.r = 外.r)
  UNION ALL SELECT a, i, 4, 所 || ': 番号 ' || ifnull(n, 'なし') || ' の識別コードと規則が、一覧の指摘 ' || ifnull(n, 'なし') || ' と合わない(識別コードと規則が同じ指摘: ' || ifnull((SELECT group_concat(n, '、') FROM 識 WHERE 識.p = 外.p AND 識.r = 外.r), 'なし') || ')。直し方: 番号を選び直す' FROM 外) ORDER BY a, i, k);
-- ■ 指紋の入力の確かめ.sql
-- 目的: fingerprint.mjs の compare が読む前の回と今の回の SARIF、直さない記録の入力で止まるときの、止める文と終了コードを決める。ファイルごとに流し、問題は 順 の小さい物から並べる(呼ぶ側は 1 件目で止める)
-- 入力「材料」: {段: 読む, 名, 道, 誤り(読むときに投げられた文)} か {段: sarif, 名(前の回 か 今の回), 道, 中身} か {段: 記録, 道, 中身}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."名"' AS 名, 中身 ->> '$."道"' AS 道, 中身 ->> '$."誤り"' AS 誤り, coalesce(中身 -> '$."中身"', 'null') AS j FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 指摘の行 AS SELECT r.key AS ri, s.key AS i, CASE WHEN s.type = 'object' THEN json_type(s.value, '$.partialFingerprints."fileQuote/v1"') IS 'text' AND s.value ->> '$.partialFingerprints."fileQuote/v1"' <> '' ELSE 0 END AS 指紋あり
  FROM 材, json_each(j, '$.runs') AS r, json_each(CASE WHEN r.type = 'object' AND json_type(r.value, '$.results') IS 'array' THEN r.value -> '$.results' ELSE '[]' END) AS s
  WHERE 段 = 'sarif' AND json_type(j, '$.runs') IS 'array';
CREATE VIEW 記録の行 AS SELECT e.key AS i, f.順 AS f, f.欄, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS 行
  FROM 材, json_each(j, '$."記録"') AS e, (SELECT 0 AS 順, '指紋' AS 欄 UNION ALL SELECT 1, '理由' UNION ALL SELECT 2, '決めた日') AS f
  WHERE 段 = '記録' AND json_type(j, '$."記録"') IS 'array';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, '', 終了 FROM (
  SELECT 0 AS 順, 0 AS a, 0 AS b, 名 || ' ' || 道 || ' を読めない(' || 誤り || ')。直し方: パスと JSON の書き方を確かめる' AS 文, 2 AS 終了 FROM 材 WHERE 段 = '読む'
  UNION ALL SELECT 1, 0, 0, '/version: ' || 名 || 'の SARIF ' || 道 || ' の version が "2.1.0" でない。直し方: SARIF 2.1.0 の形で出す', 2 FROM 材 WHERE 段 = 'sarif' AND NOT (json_type(j, '$.version') IS 'text' AND j ->> '$.version' IS '2.1.0')
  UNION ALL SELECT 2, 0, 0, '/runs: ' || 名 || 'の SARIF ' || 道 || ' に runs の配列がない。直し方: runs を追加する', 1 FROM 材 WHERE 段 = 'sarif' AND json_type(j, '$.runs') IS NOT 'array'
  UNION ALL SELECT 3, ri, i, '/runs/' || ri || '/results/' || i || '/partialFingerprints/fileQuote~1v1: ' || 名 || 'の SARIF ' || 道 || ' の指摘に識別コードがない。直し方: 識別コードを fingerprint.mjs make で作って追加する', 1 FROM 指摘の行, 材 WHERE NOT 指紋あり
  UNION ALL SELECT 4, 0, 0, '/記録: 直さない記録 ' || 道 || ' に記録の配列がない。直し方: { "記録": [] } の形にする', 1 FROM 材 WHERE 段 = '記録' AND json_type(j, '$."記録"') IS NOT 'array'
  UNION ALL SELECT 5, i, f, '/記録/' || i || '/' || 欄 || ': 直さない記録の欄がないか、空。直し方: 欄を追加する', 1 FROM 記録の行 WHERE NOT (json_type(行, '$."' || 欄 || '"') IS 'text' AND 行 ->> ('$."' || 欄 || '"') <> '')
  -- 記録の日付の書き方が 1 つにそろうように、YYYY-MM-DD の形だけを受ける
  UNION ALL SELECT 5, i, 3, '/記録/' || i || '/決めた日: 日付が YYYY-MM-DD の形でない。直し方: 値を直す', 1 FROM 記録の行 WHERE f = 2 AND NOT (行 ->> '$."決めた日"' GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
) ORDER BY 順, a, b;
-- ■ 文書の読み方の確かめ.sql
-- 文書の読み方の設定の欄を確かめ、既定の値の上に置き換えた読み方を「出す物」の 読み方 に返す。値「設定の道」(理由に出すパス)、「読めない」(JSON として読めないときの理由)、ファイル「設定」、「既定」を受ける
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 原 AS SELECT 中身 AS r FROM ファイル WHERE 名前 = '設定';
CREATE TABLE 組 AS SELECT r FROM 原 WHERE json_type(r) = 'object';
CREATE TABLE 欄組(o INTEGER, 欄 TEXT, 名 TEXT, 並 TEXT);
INSERT INTO 欄組 VALUES (3, '文書のフォルダ', '["要件","基本設計","詳細設計"]', '要件、基本設計、詳細設計'), (4, 'テストのフォルダ', '["単体","結合","総合"]', '単体、結合、総合');
CREATE TABLE 外(o INTEGER, i INTEGER, m TEXT);
INSERT INTO 外 SELECT 0, 0, '全体が組でない' FROM 原 WHERE json_type(r) <> 'object';
INSERT INTO 外 SELECT 1, e.id, '欄「' || e.key || '」は、決めた欄にない' FROM 組, json_each(r) e WHERE e.key NOT IN ('版', '文書のフォルダ', 'テストのフォルダ', '見出しの深さ', '文書の番号の形');
INSERT INTO 外 SELECT 2, 0, '欄「版」が "1" でない' FROM 組 WHERE json_type(r, '$.版') IS NOT NULL AND (json_type(r, '$.版') <> 'text' OR r ->> '$.版' <> '1');
INSERT INTO 外 SELECT o, 0, '欄「' || 欄 || '」が組でない' FROM 組, 欄組 WHERE coalesce(json_type(r, '$.' || 欄), 'object') <> 'object';
INSERT INTO 外 SELECT o, e.id, CASE WHEN NOT EXISTS (SELECT 1 FROM json_each(名) WHERE value = e.key) THEN '欄「' || 欄 || '」の「' || e.key || '」は、決めた名前(' || 並 || ')にない'
    ELSE '欄「' || 欄 || '」の「' || e.key || '」が、空でない相対のフォルダの名前でない' END
  FROM 組, 欄組, json_each(r, '$.' || 欄) e WHERE json_type(r, '$.' || 欄) = 'object' AND (NOT EXISTS (SELECT 1 FROM json_each(名) WHERE value = e.key)
    OR e.type <> 'text' OR e.value = '' OR substr(e.value, 1, 1) = '/' OR regexp('(^|[\\/])\.\.([\\/]|$)', e.value));
INSERT INTO 外 SELECT 5, 0, '欄「見出しの深さ」が 1 から 6 の整数でない' FROM 組 WHERE json_type(r, '$.見出しの深さ') IS NOT NULL
  AND (json_type(r, '$.見出しの深さ') NOT IN ('integer', 'real') OR r ->> '$.見出しの深さ' <> CAST(r ->> '$.見出しの深さ' AS INTEGER) OR r ->> '$.見出しの深さ' NOT BETWEEN 1 AND 6);
INSERT INTO 外 SELECT 6, 0, '欄「文書の番号の形」が空でない文でない' FROM 組 WHERE json_type(r, '$.文書の番号の形') IS NOT NULL AND (json_type(r, '$.文書の番号の形') <> 'text' OR r ->> '$.文書の番号の形' = '');
INSERT INTO 外 SELECT 7, 0, '欄「文書の番号の形」が正規表現として読めない' FROM 組 WHERE json_type(r, '$.文書の番号の形') = 'text' AND NOT 正規表現か(r -> '$.文書の番号の形');
CREATE VIEW 道(p) AS SELECT 値 FROM 値 WHERE 名前 = '設定の道';
-- ファイル「形の外れ」は、形のファイルの外れの文の配列。渡したときは、これだけで止めるかを決める
CREATE VIEW 理(理由, 直し方) AS
  SELECT '文書の読み方の設定 ' || p || ' を JSON として読めない(' || 値 || ')', '依頼の文で文書の読み方を指定して、もう一度実行する' FROM 道, 値 WHERE 名前 = '読めない'
  UNION ALL SELECT '文書の読み方の設定 ' || p || ' が形に合わない(' || m || ')', '依頼の文で文書の読み方を指定して、もう一度実行する' FROM 道, (SELECT m FROM 外 ORDER BY o, i LIMIT 1)
  UNION ALL SELECT '文書の読み方の設定 ' || p || ' が形に合わない(' || group_concat(e.value, '、' ORDER BY e.key) || ')', '依頼の文の設定の値を直して、もう一度実行する'
    FROM 道, ファイル f, json_each(f.中身) e WHERE f.名前 = '形の外れ' GROUP BY p;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '設定', 理由, 直し方, 1 FROM 理;
CREATE VIEW 出す物(名前, 中身) AS SELECT '読み方', json_patch(d.中身, coalesce((SELECT r FROM 組), '{}')) FROM ファイル d WHERE d.名前 = '既定';
-- ■ 書き出す表の確かめ.sql
-- spec.db の表が、書き出しを決めた表だけかを決める。台帳の部品.mjs の dumpLedgerSql が、入力 表(中身 = { 知る: 書き出しを決めた表の名前, 表: DB の表の名前(作った順) })を渡す。表の名前は、NUL と片方だけのサロゲートが SQL で変わらないように、JSON の字の中身の書き方で渡す。場所は、はじめの知らない表の番号(0 から)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT t.key, 'spec.db に、書き出しを決めていない表 ' || t.value || ' がある', 'この spec.db を作ったスキルの版に合わせてから、もう一度実行する', 1
    FROM ファイル f, json_each(f.中身, '$."表"') t
    WHERE f.名前 = '表' AND t.value NOT IN (SELECT k.value FROM ファイル g, json_each(g.中身, '$."知る"') k WHERE g.名前 = '表')
    ORDER BY t.key LIMIT 1;
-- ■ 決定の記録の食い違い.sql
-- 先に: まとめ.sql/記録に番号を付ける.sql
-- 目的: DESIGN.mdの決定の記録.json の全文の、項目どうしの食い違いを決める。形(欄の抜け、型、選択肢、番号の書式)は、形のファイルが確かめる
-- 使い方: 値 記録の字(記録の全文)か 記録(記録の道)を渡し、出す物「食い違い」(文の配列。0 件なら、DESIGN.md を AI の判断なしに作れる)を読む。決まり/まとめ.sql/check-decision-record.sql は、この決まりを先に流す
DROP VIEW 出す物;
CREATE TABLE 出典 AS SELECT key AS i, value ->> '文書の id' AS id, value ->> '場所' AS 場所, value ->> '状態' AS 状態 FROM 記, json_each(j, '$.出典');
CREATE TABLE 規則 AS SELECT key AS i, value ->> '頭の語' AS 頭, value ->> '番号' AS 番, (value ->> '頭の語') || '-' || printf('%02d', value ->> '番号') AS id, value ->> '見出し' AS 見出し, value ->> '番号の由来' AS 由来, value -> '出典' AS 元, value -> '採らなかった決まり' AS 外した FROM 記, json_each(j, '$.規則');
-- 文を持つ所。並びは、規則ごとに出典、採らなかった決まり、最後に入れなかった決まり
CREATE TABLE 文 AS
  SELECT i AS a, -1 AS b, 元 AS o, '規則 ' || id || ' の出典' AS 所, NOT 由来 REGEXP '^(?:部品の決定|画面の見た目の決定)' AS 比べる FROM 規則
  UNION ALL SELECT i, key, value, '規則 ' || 規則.id || ' の採らなかった決まり', NOT 由来 REGEXP '^(?:部品の決定|画面の見た目の決定)' FROM 規則, json_each(外した)
  UNION ALL SELECT 1e9, key, value, '入れなかった決まり', 1 FROM 記, json_each(j, '$.入れなかった決まり');
-- 場所の名前: 文書の id、ファイル、行、文そのもの。文は、先頭の箇条書きの記号とすべての空白を除く。同じ行の別の文は、別の場所になる
CREATE TABLE 場所 AS SELECT a, b, 所, 比べる, o ->> '文書の id' AS 文書, ifnull(o ->> 'ファイル', '') AS f, o ->> '行' AS 行, o ->> '文' AS 文,
    (o ->> '文書の id') || ' ' || ifnull(o ->> 'ファイル', '') || ' ' || (o ->> '行') || ' ' || (SELECT group_concat(value, '') FROM json_each(分ける((SELECT group_concat(value, '') FROM json_each(分ける(o ->> '文', '^\s*(?:[-*+]|\d+\.)\s+'))), '\s+'))) AS 鍵 FROM 文;
CREATE TABLE 作り AS SELECT d.key AS i, b.key AS k, d.value ->> '決定の番号' AS 決定, b.value ->> '作りの名前' AS 名, b.value ->> '区分' <> '使わない' AND NOT ifnull(b.value ->> '別のまとまりに移った', 0) AS 使う,
    lower(b.value ->> 'タグ') || CASE WHEN ifnull(b.value ->> '種類の属性', '') = '' THEN '' ELSE '[type=' || (b.value ->> '種類の属性') || ']' END || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(b.value, '$.クラス')), '') AS 正
  FROM 記, json_each(j, '$.部品') d, json_each(d.value, '$.作り') b;
CREATE TABLE 見た目 AS SELECT key AS i, value ->> '決定の番号' AS 決定, value ->> '使いみち' AS 使いみち FROM 記, json_each(j, '$.画面に出た部品の見た目');
CREATE VIEW 規則の数 AS SELECT 由来, count(*) AS n FROM 規則 WHERE 頭 = 'Components' GROUP BY 由来;
CREATE VIEW 食い違い(段, a, b, c, l) AS
  SELECT 0, 0, 0, 0, 'JSON として読めない' FROM 記 WHERE j IS NULL
  UNION ALL SELECT 1, 0, 0, 0, '項目の並びが決めた順(値、部品、プロジェクト、出典、既にある DESIGN.md、ルールの文書のトークン、規則、消す規則、入れなかった決まり、雛形、規則の番号の最大。画面で測った見た目を使うときだけ、最後に 画面に出た部品の見た目)と違う'
    FROM (SELECT ifnull((SELECT group_concat(key, '|' ORDER BY id) FROM json_each(j)), '') AS 順 FROM 記 WHERE j <> 'null')
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '並びは見ない') AND 順 NOT IN ('値|部品|プロジェクト|出典|既にある DESIGN.md|ルールの文書のトークン|規則|消す規則|入れなかった決まり|雛形|規則の番号の最大', '値|部品|プロジェクト|出典|既にある DESIGN.md|ルールの文書のトークン|規則|消す規則|入れなかった決まり|雛形|規則の番号の最大|画面に出た部品の見た目')
  -- 識別を持たない前の版の項目は、番号を確かめない
  UNION ALL SELECT 2, n, i, k, l FROM 番号の外れ
  UNION ALL SELECT 3, 0, 0, 0, '状態が「決定の記録」の出典が、ちょうど 1 件でない' WHERE (SELECT count(*) FROM 出典 WHERE 状態 = '決定の記録') <> 1
  UNION ALL SELECT 4, 0, 0, 0, '出典の番号が重なっている' WHERE (SELECT count(*) <> count(DISTINCT id) FROM 出典)
  UNION ALL SELECT iif(EXISTS (SELECT 1 FROM 値 WHERE 名前 = '見出しも示す'), 1, 5), i, 0, 0, '規則 ' || id || ' の見出し' || iif(EXISTS (SELECT 1 FROM 値 WHERE 名前 = '見出しも示す'), '「' || ifnull(見出し, 'undefined') || '」', '') || 'が、頭の語と番号から作る見出しと違う' FROM 規則 WHERE 見出し IS NOT id
  UNION ALL SELECT 5, i, 1, 0, '規則の見出し ' || id || ' が重なっている' FROM 規則 r WHERE EXISTS (SELECT 1 FROM 規則 q WHERE q.id = r.id AND q.i < r.i)
  UNION ALL SELECT 5, a, 2, b, replace(所, ' の出典', '') || CASE b WHEN -1 THEN '' ELSE 'の出典' END || CASE b WHEN -1 THEN ' の出典 ' ELSE ' ' END || 文書 || ' が、項目「出典」にない' FROM 場所 WHERE a < 1e9 AND 文書 NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 5, i, 3, 0, '規則 ' || id || ' の番号が、項目「規則の番号の最大」の ' || 頭 || ' の最大 ' || 大 || ' より大きい' FROM (SELECT 規則.*, ifnull(j -> '規則の番号の最大' ->> 頭, 0) AS 大 FROM 規則, 記) WHERE 大 < 番
  -- 番号を引き継ぐ 3 つの出どころの規則は、既にある最大の番号以下でも誤りにしない
  UNION ALL SELECT 5, i, 4, 0, '規則 ' || id || ' の番号が、既にある DESIGN.md の最大 ' || 大 || ' 以下なのに、由来が「既にある規則」でない' FROM (SELECT 規則.*, j -> '既にある DESIGN.md' -> '規則の最大の番号' ->> 頭 AS 大 FROM 規則, 記) WHERE 大 >= 番 AND NOT 由来 REGEXP '^(?:既にある規則|部品の決定|画面の見た目の決定)'
  UNION ALL SELECT 6, key, 0, 0, 'ルールの文書のトークン ' || (value ->> 'トークンの名前') || ' の出典 ' || (value -> '出典' ->> '文書の id') || ' が、項目「出典」にない' FROM 記, json_each(j, '$.ルールの文書のトークン') WHERE value -> '出典' ->> '文書の id' NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 7, key, 0, 0, 'Overview の文の出典 ' || (value ->> '文書の id') || ' が、項目「出典」にない' FROM 記, json_each(j, '$.プロジェクト."Overview の文"') WHERE value ->> '文書の id' NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 8, b, 0, 0, '入れなかった決まりの出典 ' || 文書 || ' が、項目「出典」にない' FROM 場所 WHERE a = 1e9 AND 文書 NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 9, 0, 0, 0, '雛形の出典 ' || (j -> '雛形' ->> '文書の id') || ' が、項目「出典」にない' FROM 記 WHERE j -> '雛形' ->> '文書の id' IS NOT NULL AND j -> '雛形' ->> '文書の id' NOT IN (SELECT id FROM 出典)
  -- 値、部品、画面に出た見た目の決定の番号は、重ならない
  UNION ALL SELECT 10, 並, 0, 0, '決定の番号 ' || id || ' が重なっている' FROM (SELECT id, 並, row_number() OVER (PARTITION BY id ORDER BY 並) AS 何 FROM (
      SELECT v.value ->> '決定の番号' AS id, k.key * 1000000 + v.key AS 並 FROM 記, json_each('["値","部品","画面に出た部品の見た目"]') k, json_each(j, '$.' || k.value) v)) WHERE 何 = 2
  UNION ALL SELECT 11, i, k, 0, '部品の決定 ' || 決定 || ' の作りの名前「' || 名 || '」が、タグと種類の属性とクラスから作る名前「' || 正 || '」と違う' FROM 作り WHERE 名 IS NOT 正
  -- 使う作りがある部品の決定と、画面に出た見た目の決定は、対応する規則を 1 件ずつ持つ
  UNION ALL SELECT 12, i, 0, 0, '部品の決定 ' || 決定 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (SELECT i, 決定, ifnull((SELECT n FROM 規則の数 WHERE 由来 = '部品の決定 ' || 決定), 0) AS n FROM 作り WHERE 使う GROUP BY i) WHERE n <> 1
  UNION ALL SELECT 13, i, 0, 0, '画面に出た見た目の決定の使いみち「' || 使いみち || '」が重なっている' FROM (SELECT *, row_number() OVER (PARTITION BY 使いみち ORDER BY i) AS 何 FROM 見た目) WHERE 何 = 2
  UNION ALL SELECT 14, i, 0, 0, '画面に出た見た目の決定 ' || 決定 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (SELECT i, 決定, ifnull((SELECT n FROM 規則の数 WHERE 由来 = '画面の見た目の決定 ' || 決定), 0) AS n FROM 見た目) WHERE n <> 1
  -- ルールの文書の文は、規則の出典か、採らなかった決まりか、入れなかった決まりの、どれか 1 か所にだけある
  UNION ALL SELECT 15, a, b, 0, '文「' || substr(文, 1, 40) || '」(' || iif(f = '', 文書, f) || ':' || 行 || ')が、' || 先 || 'と' || 所 || 'の 2 か所にある(1 か所にする)' FROM (SELECT *, row_number() OVER w AS 何, first_value(所) OVER w AS 先 FROM 場所 WHERE 比べる AND 行 IS NOT NULL WINDOW w AS (PARTITION BY 鍵 ORDER BY a, b)) WHERE 何 > 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '食い違い', (SELECT json_group_array(l ORDER BY 段, a, b, c) FROM 食い違い);
-- ■ 渡すファイルの確かめ.sql
-- 目的: read-masked.mjs に渡されたファイルに、秘密の値を持つので読まないファイルがあるかと、止まる文と終了コードを決める
-- 引数: 渡すファイル:=<渡された順の [{"段": 絶対パスを区切りで分けた並び, "名前": ファイルの名前}] の JSON>
-- 出すもの: ビュー「問題」。渡された順で最初の 1 件だけを出す。1 つのファイルでは、secrets の段、.env で始まる名前、.env で終わる名前の順に見る
-- .env と見本の語は、英字の大文字と小文字を区別しない。secrets の段は区別する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('渡すファイル');
CREATE VIEW 渡した物(順, 段, 名前) AS
  SELECT j.key, j.value -> '$."段"', lower(j.value ->> '$."名前"') FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '渡すファイル';
CREATE VIEW 外れ(順, 決まり, 理由, 直し方) AS
  SELECT 順, 1, 'パスの段に secrets を持つので読めない', 'secrets/ の下のファイルを引数から除いて実行し直す'
  FROM 渡した物 WHERE EXISTS (SELECT 1 FROM json_each(段) WHERE value = 'secrets')
  UNION ALL
  SELECT 順, 2, '名前が .env で始まり見本でないので読めない', '.env.example のような見本のファイルだけを渡して実行し直す'
  FROM 渡した物 WHERE substr(名前, 1, 4) = '.env' AND NOT (instr(名前, 'example') OR instr(名前, 'sample') OR instr(名前, 'template'))
  UNION ALL
  SELECT 順, 3, '名前が .env で終わるので読めない', '.env で終わらない名前のファイルだけを渡して実行し直す'
  FROM 渡した物 WHERE substr(名前, -4) = '.env';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', (順 + 1) || ' 番目のファイルは、' || 理由, 直し方, 2 FROM 外れ ORDER BY 順, 決まり LIMIT 1;
-- ■ 準備の検査の一覧.sql
-- run-prep-checks の前半: references/記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」の最初の表を読み、順に動かすコマンドの並びを出す(決まり/e2eを動かす.json の行 run-prep-checks が流す)
-- 入力の表「値」(名前, 中身=JSON): argv、受け取る(工程と元の JSON を受け取るスキルか)、文書(表の文書のパス)、確かめ(<確かめ> の代わりに動かす語の並び)、見せる(<確かめ> の代わりに見せる字)
CREATE TABLE 入 AS SELECT argv ->> '$[0]' AS e, argv ->> '$[1]' AS 工程, argv ->> '$[2]' AS 元, json_array_length(argv) AS 数, 受 ->> '$' AS 受, 道 ->> '$' AS 道, 全文(道 ->> '$') AS 文, 確, 見 ->> '$' AS 見
  FROM (SELECT max(iif(名前 = 'argv', 中身, NULL)) AS argv, max(iif(名前 = '受け取る', 中身, NULL)) AS 受, max(iif(名前 = '文書', 中身, NULL)) AS 道, max(iif(名前 = '確かめ', 中身, NULL)) AS 確, max(iif(名前 = '見せる', 中身, NULL)) AS 見 FROM 値);
-- 最初の表の、1 列目が数字の行。次の見出しか、表の行のあとの表でない行で終える
CREATE TABLE 字 AS SELECT x.key AS i, x.value AS l FROM 入, json_each(分ける(文, '\r?\n')) x;
CREATE TABLE 章 AS SELECT a, ifnull((SELECT min(i) FROM 字 WHERE i > a AND l GLOB '#*'), 1e9) AS z FROM (SELECT min(i) AS a FROM 字 WHERE 刈る(l) = '## 準備の検査のコマンドと戻る phase') WHERE a IS NOT NULL;
CREATE TABLE 数行 AS SELECT i, 表のセル(l) AS c FROM 字, 章 WHERE i > a AND i < z AND l REGEXP '^\|\s*\d+\s*\|';
CREATE TABLE 検査 AS SELECT i, CAST(c ->> '$[0]' AS INTEGER) AS 番, c ->> '$[1]' AS 名, c ->> '$[2]' AS 命, c ->> '$[3]' AS 戻 FROM 数行 WHERE i < ifnull((SELECT min(i) FROM 字 WHERE i > (SELECT min(i) FROM 数行) AND l NOT GLOB '|*'), 1e9);
CREATE TABLE 命令 AS SELECT 検査.i, x.key AS k, x.value AS 字 FROM 検査, json_each(全部の語('`([^`]+)`', 命)) x;
-- 引用符で囲んだ字を 1 つの引数にまとめる(シェルを通さずに動かすため)。工程と元の JSON は、道に空白があっても 1 つの引数になるように、分けたあとで置き換える
CREATE TABLE 語 AS SELECT 命令.i, k, t.key AS n, ifnull((SELECT group_concat(iif(p.value GLOB '["'']*', substr(p.value, 2, length(p.value) - 2), p.value), '' ORDER BY p.key) FROM json_each(全部の語('"[^"]*"|''[^'']*''|[^"'']+', t.value)) p), '') AS w
  FROM 命令, json_each(全部の語('(?:"[^"]*"|''[^'']*''|[^\s"''])+', 字)) t;
CREATE VIEW 埋 AS SELECT i, k, n, iif(工程 IS NULL, w, replace(replace(w, '<元の JSON>', 元), '<工程>', 工程)) AS w FROM 語, 入;
CREATE VIEW 出力(名前, 値) AS
  SELECT '止め', (SELECT json_object('理由', 理由, '次', 次) FROM (
    SELECT 0 AS o, 'run-prep-checks の引数が足りないか多い' AS 理由, '"<e2e のフォルダ>" [<工程> "<元の JSON の絶対パス>"] を渡して、もう一度実行する。' AS 次 FROM 入 WHERE ifnull(e, '') = '' OR 数 > 3 OR (工程 IS NOT NULL AND (工程 = '' OR ifnull(元, '') = '' OR NOT 受))
    UNION ALL SELECT 1, e || ' がない', 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。' FROM 入 WHERE NOT 在るか(e)
    UNION ALL SELECT 2, 道 || ' を読めない', 'スキルのフォルダに references/記録と準備の検査.md があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。' FROM 入 WHERE 文 IS NULL
    UNION ALL SELECT 3, 道 || ' に章「準備の検査のコマンドと戻る phase」がない', 'スキルを入れ直してから、もう一度実行する。' FROM 入 WHERE NOT EXISTS (SELECT 1 FROM 章)
    UNION ALL SELECT 4, 道 || ' の章「準備の検査のコマンドと戻る phase」に最初の表の行がない', 'スキルを入れ直してから、もう一度実行する。' FROM 入 WHERE NOT EXISTS (SELECT 1 FROM 検査)) ORDER BY o LIMIT 1)
  UNION ALL SELECT '検査', (SELECT json_group_array(json_object('番', 番, '名', 名, '戻', 戻) ORDER BY i) FROM 検査)
  -- 確: 名前で呼ぶ確かめか。語: 動かす語の並び(1 つ目が実行ファイル)
  UNION ALL SELECT '命令', (SELECT json_group_array(json_object('番', 番, '確', json(iif(頭 = '<確かめ>', 'true', 'false')), '名', 頭, '見せる', 見せる, '語', json(語)) ORDER BY i, k) FROM (
    SELECT 命令.i, 命令.k, 番, (SELECT w FROM 語 g WHERE g.i = 命令.i AND g.k = 命令.k AND n = 0) AS 頭, replace(iif(工程 IS NULL, 字, replace(replace(字, '<元の JSON>', 元), '<工程>', 工程)), '<確かめ>', 見) AS 見せる,
      (SELECT json_group_array(w ORDER BY o, n) FROM (SELECT 0 AS o, x.key AS n, x.value AS w FROM json_each(確) x WHERE (SELECT w FROM 語 g WHERE g.i = 命令.i AND g.k = 命令.k AND n = 0) = '<確かめ>' UNION ALL SELECT 1, 埋.n, iif(埋.n = 0 AND 埋.w = 'node', 確 ->> '$[0]', 埋.w) FROM 埋 WHERE 埋.i = 命令.i AND 埋.k = 命令.k AND NOT (埋.n = 0 AND 埋.w = '<確かめ>'))) AS 語
      FROM 命令 JOIN 検査 USING (i), 入));
-- ■ 準備の検査の結果.sql
-- run-prep-checks の後半: コマンドごとの結果から、出す JSON と終了コード(0 はすべて 0、5 は 0 でない検査がある)を作る(決まり/e2eを動かす.json の行 run-prep-checks が流す)
-- 入力の表「値」(名前, 中身=JSON): 検査(番、名、戻 の並び)、結果(番、確、見せる、終了、出力、誤り出力 の並び。確かめでないコマンドの出力は、伏せた字)、工程、受け取る
CREATE TABLE 果 AS SELECT x.key AS i, x.value ->> '$."番"' AS 番, x.value ->> '$."確"' AS 確, x.value ->> '$."見せる"' AS 見せる, x.value ->> '$."終了"' AS 終, x.value ->> '$."出力"' AS 出, x.value ->> '$."誤り出力"' AS 誤 FROM 値, json_each(中身) x WHERE 名前 = '結果';
CREATE TABLE 行 AS SELECT i, 番, 確, 終, o, x.key AS n, x.value AS l, x.value REGEXP '^(承認が外れた提案|元の JSON で片づいた提案): ' AS 知 FROM (SELECT *, 0 AS o, 出 AS t FROM 果 UNION ALL SELECT *, 1, 誤 FROM 果), json_each(分ける(t, '\r?\n')) x WHERE 刈る(x.value) <> '';
-- 確かめは、標準エラーの行のうち提案の知らせのほか。ほかのコマンドは、終了コードの行と、伏せた出力の末尾の 20 行
CREATE TABLE 違反 AS SELECT i, 番, n, l FROM 行 WHERE 確 AND 終 <> 0 AND o = 1 AND NOT 知
  UNION ALL SELECT i, 番, -1, 見せる || ': 終了コード ' || 終 FROM 果 WHERE NOT 確 AND 終 <> 0
  UNION ALL SELECT i, 番, n, l FROM (SELECT *, row_number() OVER (PARTITION BY i ORDER BY o DESC, n DESC) AS 後ろから FROM 行 WHERE NOT 確 AND 終 <> 0) WHERE 後ろから <= 20;
CREATE TABLE まとめ AS SELECT x.key AS k, json_object('number', x.value ->> '$."番"', 'name', x.value ->> '$."名"', 'exitCode', ifnull((SELECT 終 FROM 果 WHERE 番 = x.value ->> '$."番"' AND 終 <> 0 ORDER BY i LIMIT 1), 0), 'returnPhase', x.value ->> '$."戻"',
    'commands', json((SELECT json_group_array(json_object('command', 見せる, 'exitCode', 終) ORDER BY i) FROM 果 WHERE 番 = x.value ->> '$."番"')), 'violations', json((SELECT json_group_array(l ORDER BY i, n) FROM 違反 WHERE 番 = x.value ->> '$."番"'))) AS j
  FROM 値, json_each(中身) x WHERE 名前 = '検査';
CREATE VIEW 出力(名前, 値) AS SELECT 'まとめ', CASE WHEN (SELECT 中身 FROM 値 WHERE 名前 = '受け取る') = 'true'
    THEN json_object('process', ifnull((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '工程'), 'なし'), 'checks', json(全), 'proposals', json((SELECT json_group_array(l ORDER BY i, o, n) FROM 行 WHERE 確 AND 知)), 'allPassed', json(合)) ELSE json_object('checks', json(全), 'allPassed', json(合)) END
    FROM (SELECT (SELECT json_group_array(json(j) ORDER BY k) FROM まとめ) AS 全, iif(EXISTS (SELECT 1 FROM 果 WHERE 終 <> 0), 'false', 'true') AS 合)
  UNION ALL SELECT '終了コード', iif(EXISTS (SELECT 1 FROM 果 WHERE 終 <> 0), '5', '0');
-- ■ 準備の止まりの文.sql
-- checking-ui-breakage の prepare-items-route.js の、止まる理由と次にすることの文。段を値で、材料を事実(中身)で渡して judgeSync で動かす。
-- 呼ぶ側が持つ字(失敗の文、道)は、ここでは前と後の文だけを返し、呼ぶ側がそのまま挟む。照らし合わせに渡す字は、NUL とサロゲートを U+E000 に替えてある
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 事(段, f) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 答(n INTEGER, 中身 TEXT);

-- prepare-items-route.js の captureStop
CREATE VIEW 準取(m) AS SELECT f ->> '$.line' FROM 事 WHERE 段 = '準備の応答の取得';
INSERT INTO 答 SELECT 1, json_object('前', 'ログインの状態で画面を開けない(', '後', ')', '次', 'プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。ログインの状態のファイルが「なし」のときは、プロジェクトの Playwright の設定の storageState にログインの状態のファイルを決めてから、もう一度実行する') FROM 準取 WHERE instr(m, 'ログインの状態で画面を開けない');
-- 「<API のパス> に当たる応答が <秒数> 秒で来ない」の文を、秒数によらずに見分けるため
INSERT INTO 答 SELECT 2, json_object('前', '', '後', '', '次', '開発サーバーと API のサーバーと開発 DB が動いているかと、依頼の文の URL が、その API を呼ぶ画面の URL かを確かめてから、もう一度実行する') FROM 準取 WHERE regexp('に当たる応答が .* 秒で来ない', m);
INSERT INTO 答 SELECT 3, json_object('前', '', '後', '', '次', '開発 DB に、この画面が描く行を 1 件以上入れてから、もう一度実行する') FROM 準取 WHERE instr(m, 'の応答に、オブジェクトの配列がない');
INSERT INTO 答 SELECT 4, json_object('前', 'API の応答を取れない(', '後', ')', '次', '理由の行が挙げたことを確かめてから、もう一度実行する。Claude Code のサンドボックスの中で「listen EPERM」か Chromium の起動の失敗が出るときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する') FROM 準取;

-- prepare-items-route.js の main: target.json が読めないとき
INSERT INTO 答 SELECT 1, json_object('前', 'target.json を読めない(', '後', ')', '次', '一時フォルダを読めるかを確かめてから、もう一度実行する', '終了', 2) FROM 事 WHERE 段 = '対象を読めない';
-- prepare-items-route.js の db: 前の実行のファイルを写せないとき。次は、置き場の後ろに続ける文
INSERT INTO 答 SELECT 1, json_object('前', '前の実行のアダプタと記録を一時フォルダに写せない(', '後', ')', '次', ' の adapter.ts、adapter-notes.json、adjust.json を読めるかを確かめてから、もう一度実行する', '終了', 2) FROM 事 WHERE 段 = '写せない';
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', COALESCE((SELECT 中身 FROM 答 ORDER BY n LIMIT 1), 'null');
-- ■ 準備情報の止まり.sql
-- 目的: 準備情報を読めないとき、形に合わない欄があるとき、build-preparation-info.mjs が呼ぶ子が終わったときの、止まるかと終了コードと文、前の番号を引き継ぐかを決める
-- 入力: ファイル「材料」(中身)。次のどれか 1 つ
--   {"読めない": {"道", "文"}}(読めなかった道と、誤りの文)か {"外れ": [決まり/まとめ.sql/準備情報の決まり.sql の外れの行]}
--   {"前": {"ある", "読めた"}}(今の準備情報.json があるかと、JSON として読めたか)
--   {"子": {"段", "status", "行"(出力の 1 行目。ないときは null), "redraft", "試した後", "道", "dir"}}。段は「比べる」「作る」(--write と --redraft)、「確かめの比べ」「確かめの作る」「確かめ」(--checked)
-- 出す物: 「止まり」= {"行": [標準エラーに出して止まる行(止まらないときは空)], "投げる": 外れを「、」でつないだ文か null, "終了": 終了コードか null(進む), "理由", "次": 中止のときの 2 行の中身, "引き継ぐ": 前の番号を引き継ぐか}
-- 字は -> で JSON の字のまま取り出してつなぐ。->> で取り出すと、NUL の後ろが切れ、片方だけのサロゲートが別の字になるため
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 読めない AS SELECT j -> '$."読めない"."道"' AS 道, j -> '$."読めない"."文"' AS 文 FROM 材 WHERE j -> '$."読めない"' IS NOT NULL;
CREATE TABLE 外 AS SELECT k.key AS i, j -> ('$."外れ"[' || k.key || ']') AS 字 FROM 材, json_each(j, '$."外れ"') k;
CREATE VIEW 行(行, 投げる) AS
  SELECT json_array(json('"' || substr(道, 2, length(道) - 2) || ': 読めないか、JSON でない(' || substr(文, 2, length(文) - 2) || ')。直し方: info/準備情報.json を、準備情報の雛形.md の形の JSON として書き直してから実行し直す"')), NULL FROM 読めない
  UNION ALL SELECT json_insert(j -> '$."外れ"', '$[#]', '問題あり: 準備情報.json が形に合わない欄 ' || (SELECT count(*) FROM 外) || ' 件。直し方: 上の行が挙げた欄を、準備情報の雛形.md の形に合わせて info/準備情報.json で直し、実行し直す'),
    json('"' || (SELECT group_concat(substr(字, 2, length(字) - 2), '、' ORDER BY i) FROM 外) || '"') FROM 材 WHERE EXISTS (SELECT 1 FROM 外)
  UNION ALL SELECT json_array(), NULL FROM 材 WHERE NOT EXISTS (SELECT 1 FROM 読めない) AND NOT EXISTS (SELECT 1 FROM 外);
-- 子の終了の事実。status は、シグナルで終わると null になるので、IS と IS NOT で比べる
CREATE TABLE 子 AS SELECT j ->> '$."子"."段"' AS 段, j ->> '$."子"."status"' AS s, coalesce(j ->> '$."子"."redraft"', 0) AS redraft, coalesce(j ->> '$."子"."試した後"', 0) AS 試した後,
  nullif(j -> '$."子"."行"', 'null') AS 行, j -> '$."子"."道"' AS 道, j -> '$."子"."dir"' AS dir FROM 材 WHERE j -> '$."子"' IS NOT NULL;
CREATE VIEW 子の終了 AS SELECT *, CASE
  WHEN 段 = '比べる' AND redraft AND s IS 1 THEN 1
  WHEN 段 = '確かめの比べ' AND s IS 1 THEN 1
  WHEN 段 = '確かめ' AND s IS 1 THEN 6
  WHEN s IS NOT 0 THEN 2
  WHEN 段 = '確かめ' THEN iif(試した後, 5, 0) END AS 終了,
  coalesce(substr(行, 2, length(行) - 2), iif(redraft, '', '出力なし')) AS 一,
  '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度依頼する。' AS 直す
  FROM 子;
CREATE VIEW 中止(理由, 次) AS SELECT
  CASE 段
    WHEN '比べる' THEN iif(redraft, 'build-preparation-info.mjs を実行できない(', '準備情報と E2E テスト準備情報を今の中身と比べられない(') || 一 || ')。'
    WHEN '作る' THEN 'E2E テスト準備情報を作れない(' || 一 || ')。'
    WHEN '確かめ' THEN '準備の確かめの結果と準備情報が合うかを確かめられない(' || 一 || ')'
    ELSE 'E2E テスト準備情報を作れない(' || 一 || ')' END,
  CASE
    WHEN 段 = '確かめ' THEN substr(道, 2, length(道) - 2) || ' と work/results/ の 2 つの report.json があり、スキルのフォルダに scripts/準備の検査/まとめ.sql/verified.sql があるかを確かめてから、もう一度依頼する。'
    ELSE 直す END
  FROM 子の終了 WHERE 終了 = 2;
CREATE VIEW 引き継ぎ(引き継ぐ) AS SELECT coalesce(j ->> '$."前"."ある"' AND j ->> '$."前"."読めた"', 0) FROM 材;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止まり', (SELECT json_object(
  '行', json(行), '投げる', json(投げる),
  '終了', coalesce((SELECT 終了 FROM 子の終了), iif(json_array_length(行) > 0 AND EXISTS (SELECT 1 FROM 材 WHERE j -> '$."子"' IS NULL), 1, NULL)),
  '理由', json((SELECT '"' || 理由 || '"' FROM 中止)), '次', json((SELECT '"' || 次 || '"' FROM 中止)),
  '引き継ぐ', json(iif((SELECT 引き継ぐ FROM 引き継ぎ), 'true', 'false'))) FROM 行);
-- ■ 準備情報の比べ.sql
-- 目的: 下書きから作る準備情報.json と HTML を、今のファイルと比べて、「同じ」「違う」「ない」を決める
-- 入力: ファイル「材料」(中身)。{"json": {"道", "ある", "組": [番号を補った今の値の字, 番号を補った下書きの値の字] か null(今のファイルを読めない)}, "html": {"道", "今": 今のファイルの字か null(ない), "作る": 作る字}}
-- 出す物: 「行」= ["<結果>: <道>"](準備情報.json、HTML の順)
-- 字は -> で JSON の字のまま比べる。->> で取り出すと、NUL の後ろが切れて、違う字が同じになるため
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 比べ(順, 結果, 道) AS
  SELECT 1, CASE WHEN NOT j ->> '$.json."ある"' THEN 'ない' WHEN j -> '$.json."組"[0]' = j -> '$.json."組"[1]' THEN '同じ' ELSE '違う' END, j -> '$.json."道"' FROM 材
  UNION ALL SELECT 2, CASE WHEN j -> '$.html."今"' = 'null' THEN 'ない' WHEN j -> '$.html."今"' = j -> '$.html."作る"' THEN '同じ' ELSE '違う' END, j -> '$.html."道"' FROM 材;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json('"' || 結果 || ': ' || substr(道, 2, length(道) - 2) || '"') ORDER BY 順) FROM 比べ);
-- ■ 準備情報の決まり.sql
-- 目的: 準備情報.json の、形のファイル(references/準備情報.schema.json)では書けない決まりを確かめる。人が読む欄の手順書の番号、題名、DB に入るコマンドの形、公開パスの頭と画面のパス、起動済みの環境をテストに使う許し
-- 入力: ファイル「準備情報」(中身)。build-preparation-info.mjs の validate が流し、出す物「外れ」を返す。形のファイルに合わない欄の行も、ここで作る
-- 形の確かめを流せないとき(形のファイルを読めないなど)は、外れなしと読まず、出す物「流せない」に文を入れ、build-preparation-info.mjs の validate が投げる
-- 題名と欄の間の決まりは、欠けた欄の行と重ねて出さないように、それまでの外れがないときだけ確かめる
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報');
CREATE TABLE 外れ(文 TEXT);
CREATE TABLE 情 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '準備情報';
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM 情, json_tree(j) t;
CREATE INDEX 木の親 ON 木(parent);
CREATE TABLE 形結果 AS SELECT 形の外れ(スキルのフォルダ() || '/references/準備情報.schema.json', NULL, j) AS r FROM 情;
CREATE TABLE 流せない AS SELECT (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(r, '$.lines')) AS 文 FROM 形結果 WHERE r ->> '$.code' <> 0 AND json_type(r, '$.errors') IS NULL;
INSERT INTO 外れ SELECT 文 FROM 流せない;
-- 形のファイルに合わない欄(形の制約が返す外れ)を、場所と理由の 1 行にする。場所は、数だけの要素を [数]、ほかの要素を .名前 と書く。どちらか 1 つの形(oneOf)の外れは、その下の外れを重ねて出さず、1 行にする
CREATE TABLE 形誤 AS SELECT e.key AS i, e.value ->> '$.keyword' AS 語, e.value ->> '$.instancePath' AS 所, e.value -> '$.params' AS p, e.value ->> '$.message' AS 文,
    '$' || ifnull((SELECT group_concat(iif(regexp('^\d+$', s.value), '[' || s.value || ']', '.' || replace(replace(s.value, '~1', '/'), '~0', '~')), '' ORDER BY s.key) FROM json_each(分ける(substr(e.value ->> '$.instancePath', 2), '/')) s WHERE e.value ->> '$.instancePath' <> ''), '') AS 道
  FROM 形結果, json_each(r, '$.errors') e;
CREATE TABLE 形値 AS WITH RECURSIVE 道筋(id, 道, type, atom) AS (SELECT id, '$', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT k.id, 道 || iif(p.type = 'array', '[' || k.key || ']', '.' || k.key), k.type, k.atom FROM 道筋 p JOIN 木 k ON k.parent = p.id)
  SELECT 道, CASE WHEN type IN ('object', 'array', 'null') THEN type WHEN type IN ('true', 'false') THEN 'boolean' WHEN type = 'text' THEN 'string' ELSE 'number' END AS 型,
    CASE WHEN type IN ('object', 'array') THEN (SELECT t.value FROM 情, json_tree(j) t WHERE t.id = 道筋.id) WHEN type = 'text' THEN (SELECT j -> t.fullkey FROM 情, json_tree(j) t WHERE t.id = 道筋.id) WHEN type IN ('true', 'false', 'null') THEN type ELSE json_quote(atom) END AS 字 FROM 道筋 WHERE 道 IN (SELECT 道 FROM 形誤 WHERE 語 IN ('type', 'enum'));
INSERT INTO 外れ SELECT 道 || ': ' || CASE 語 WHEN 'required' THEN '欄 ' || (p ->> '$.missingProperty') || ' がない' WHEN 'additionalProperties' THEN '決まっていない欄 ' || (p ->> '$.additionalProperty')
    WHEN 'type' THEN '型が ' || (SELECT group_concat(value, ',') FROM json_each(p, '$.type')) || ' でない(' || ifnull((SELECT 型 FROM 形値 v WHERE v.道 = 形誤.道), 'undefined') || ')'
    WHEN 'enum' THEN ifnull((SELECT 字 FROM 形値 v WHERE v.道 = 形誤.道), 'undefined') || ' は ' || (SELECT group_concat(ifnull(value, ''), '、' ORDER BY key) FROM json_each(p, '$.allowedValues')) || ' のどれでもない'
    WHEN 'pattern' THEN '形 ' || (p ->> '$.pattern') || ' に合わない' WHEN 'minimum' THEN (p ->> '$.limit') || ' より小さい' WHEN 'minItems' THEN '要素が ' || (p ->> '$.limit') || ' 個より少ない'
    WHEN 'minLength' THEN '値がない(空の字)。直し方: アプリのリポジトリを調べて値を書く' WHEN 'oneOf' THEN 'source か verified のどちらか 1 つだけを持つ形に合わない' ELSE 文 END
  FROM 形誤 WHERE 語 = 'oneOf' OR NOT EXISTS (SELECT 1 FROM 形誤 o WHERE o.語 = 'oneOf' AND (形誤.所 = o.所 OR substr(形誤.所, 1, length(o.所) + 1) = o.所 || '/')) ORDER BY i;
INSERT INTO 外れ SELECT 道 || ': 人が読む欄に手順書の番号「' || (全部の語('step \d+-\d+', atom) ->> '$[0]') || '」がある(番号を消し、何で確かめるかを書く)' FROM (
  WITH RECURSIVE 道筋(id, 道, type, atom) AS (SELECT id, '$', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT k.id, 道 || iif(p.type = 'array', '[' || k.key || ']', '.' || k.key), k.type, k.atom FROM 道筋 p JOIN 木 k ON k.parent = p.id)
  SELECT * FROM 道筋 WHERE type = 'text' AND regexp('step \d+-\d+', atom)) ORDER BY id;
INSERT INTO 外れ SELECT '$.meta.title: 「' || (j ->> '$.meta.title') || '」が「' || (j ->> '$.meta.app') || ' E2E テスト準備情報」でない' FROM 情 WHERE NOT EXISTS (SELECT 1 FROM 外れ) AND j ->> '$.meta.title' <> (j ->> '$.meta.app') || ' E2E テスト準備情報';
-- 欄の間の決まり
CREATE TABLE 欄 AS SELECT j, j ->> '$.categories."データ".db.kind.value' AS 種, 読み解く(j ->> '$.categories."データ".db.command.value') AS 命令 FROM 情 WHERE NOT EXISTS (SELECT 1 FROM 外れ);
INSERT INTO 外れ SELECT '$.categories.データ.db.command.value: DB の種類が ' || 種 || ' なのに、DB に入るコマンドが JSON の配列として読めない。直し方: コマンドと引数を、二重引用符の JSON の配列(例: ["docker", "exec", "-i", "<コンテナの名前>", "psql"])で書き、準備情報.json の中では二重引用符を \" と書く(単引用符の配列 [''docker'', …] は JSON として読めない)'
  FROM 欄 WHERE 種 IN ('postgres', 'mysql', 'sqlserver') AND (json_type(命令) IS NOT 'array' OR json_array_length(命令) = 0 OR EXISTS (SELECT 1 FROM json_each(iif(json_type(命令) = 'array', 命令, '[]')) WHERE type <> 'text' OR value = ''));
CREATE TABLE 頭 AS SELECT x.value ->> '$.value' AS h FROM 欄, json_each(j, '$.categories."画面".facts') x WHERE x.value ->> '$.name' = '公開パスの頭';
INSERT INTO 外れ SELECT '$.categories.画面.facts: 行「公開パスの頭」が ' || (SELECT count(*) FROM 頭) || ' 行ある(1 行のはず)。直し方: アプリの設定かリポジトリから調べた公開パスの頭(例: /app)か「なし」を、根拠のファイルと行とともに 1 行で書く' FROM 欄 WHERE (SELECT count(*) FROM 頭) <> 1;
-- 公開パスの頭は、/ で始まり / で終わらない、空白とクエリを持たないパス
CREATE VIEW 使う頭 AS SELECT h, regexp('^\/[^\s?#]*[^\/\s?#]$', h) AS 可 FROM 頭 WHERE h <> 'なし' AND (SELECT count(*) FROM 頭) = 1;
INSERT INTO 外れ SELECT '$.categories.画面.facts: 行「公開パスの頭」の値「' || h || '」が、/ で始まり / で終わらないパス(例: /app)か「なし」でない。直し方: 頭の最後の / を外すか、頭がないときは「なし」と書く' FROM 使う頭 WHERE NOT 可;
INSERT INTO 外れ SELECT 場 || ': 「' || u || '」が、公開パスの頭 ' || h || ' で始まらない。直し方: 公開パスの頭 ' || h || ' を道筋の定義の字の前に付けた、ブラウザで実際に開ける形で書く' FROM 使う頭, (
  SELECT x.key AS o, '$.categories.画面.screens[' || x.key || '].url' AS 場, x.value ->> '$.url' AS u FROM 欄, json_each(j, '$.categories."画面".screens') x
  UNION ALL SELECT 1e9 + k.key, '$.categories.ログイン.urls.' || k.value || '.value', nullif(j ->> ('$.categories."ログイン".urls.' || k.value || '.value'), 'なし') FROM 欄, json_each('["loginUrl","homeUrl"]') k)
  WHERE 可 AND u IS NOT NULL AND URLの道(u) <> h AND substr(URLの道(u), 1, length(h) + 1) NOT IN (h || '/', h || '?', h || '#') ORDER BY o;
-- 許しは、依頼の文の引用、決まりのファイルの行の引用、会話の引用、ユーザーの答えの 4 つの形
INSERT INTO 外れ SELECT '$.categories.環境.facts: 起動済みのテスト専用の環境を使う形なのに、行「起動済みの環境をテストに使う許し」が、「依頼の文: 「<引用>」」「<ファイル>:<行>: 「<引用>」」「会話: 「<引用>」」「ユーザーの答え: 使う」のどれも持たない。直し方: 依頼の文か決まりのファイルが起動済みの環境をテストに使うことを許す文を引用して書き、どちらにもないときは「実行のたびに立てて止める」にするか、ユーザーに聞いて決める'
  FROM 欄 WHERE j ->> '$.categories."環境".shape.shape.value' = '起動済みのテスト専用の環境を使う'
  AND NOT ifnull(regexp('^(依頼の文: 「.+」|\S+:\d+: 「.+」|会話: 「.+」|ユーザーの答え: 使う)$', (SELECT x.value ->> '$.value' FROM json_each(j, '$.categories."環境".facts') x WHERE x.value ->> '$.name' = '起動済みの環境をテストに使う許し' ORDER BY x.key LIMIT 1)), 0);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '準備情報', 文, '上の行が挙げた欄を直す', 1 FROM 外れ;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', (SELECT json_group_array(文 ORDER BY rowid) FROM 外れ)
  UNION ALL SELECT '流せない', json_quote((SELECT 文 FROM 流せない));
-- ■ 準備情報の読みの止まり.sql
-- 目的: 手順の進め方が「準備情報の中身」の JSON を読むときに止めるかと、止める文を決める。step の値かファイルを読めないときの文と終了コードも決める。e2e-setup-common.mjs の baseCtx と runFlow が流し、checkPrep はスキルの next.mjs も呼ぶ
-- 入力: 材料(中身 = { 段, step, 道 })。段 が 読む のときの 道 は読めなかったファイル(読めないか、JSON でないか、null)。段 が shape か node か dbKind のときは、有(値か行があるか)を足し、道 は書く先のファイル。dbKind は、どの呼ぶ側でも step 5-8 を渡す。段 が 想定外 のときは、誤り(誤りの文の 1 行目)を足し、道 は一時フォルダ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."step"' AS step, 中身 ->> '$."道"' AS 道, 中身 ->> '$."有"' AS 有, 中身 ->> '$."誤り"' AS 誤り FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '読めないファイル: ' || 道 || '。渡し方: step ' || step || ' で JSON の形で書き直してから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = '読む'
  UNION ALL SELECT '', '足りない値: 「準備情報の中身」の 環境.shape.shape。渡し方: step ' || step || ' で ' || 道 || ' に書いてから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = 'shape' AND 有 IS NOT 1
  UNION ALL SELECT '', '足りない値: 「準備情報の中身」の 環境.facts の行「使う node のパスと版」。渡し方: step ' || step || ' で ' || 道 || ' に書いてから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = 'node' AND 有 IS NOT 1
  UNION ALL SELECT '', '足りない値: 「準備情報の中身」の データ.db.kind。渡し方: step ' || step || ' で ' || 道 || ' に書いてから、もう一度実行する。', '', 2 FROM 材 WHERE 段 = 'dbKind' AND 有 IS NOT 1
  UNION ALL SELECT '', '理由: step ' || step || ' の値かファイルを読めない(' || 誤り || ')。', 'ユーザーが次にすること: ' || 道 || ' の、step ' || step || ' が読む JSON のファイルを確かめてから、もう一度実行する。', 1 FROM 材 WHERE 段 = '想定外';
-- ■ 準備情報の警告.sql
-- 目的: 準備情報の HTML を作るときと、下書きを今の中身と比べるときに出す警告の行を決める。前の版が空の字で書いた欄、根拠のファイル(source.file)がないか行(source.line)がファイルの行の数を超える根拠、行き先のファイルがない ref
-- 入力: ファイル「準備情報」(空の字を埋めたあとの中身)と「空の欄」(read-preparation-info.mjs の fillEmpty が返した filled と none)。基準のフォルダは、アプリのリポジトリ(e2e のフォルダの親)。相対パスはそこから探し、絶対パスはそのまま確かめる
-- 出す物: 「警告」(文の配列。空の字の欄、「なし」を入れた欄、準備情報の中に出る順の根拠と ref の順)。build-preparation-info.mjs が「警告: 」を頭に付けて標準出力に出す。警告は合否を変えないので、ビュー「問題」は行を持たない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報'), ('空の欄');
CREATE TABLE 警告(文 TEXT);
INSERT INTO 警告 SELECT '空の字の欄: ' || x.value FROM ファイル, json_each(中身, '$.filled') x WHERE 名前 = '空の欄' ORDER BY x.key;
INSERT INTO 警告 SELECT '空の字の欄に「なし」を入れた: ' || (x.value ->> '$.at') || '。理由: ' || (x.value ->> '$.reason') FROM ファイル, json_each(中身, '$.none') x WHERE 名前 = '空の欄' ORDER BY x.key;
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM ファイル, json_tree(中身) t WHERE 名前 = '準備情報';
CREATE INDEX 木の親 ON 木(parent, key);
-- 根拠のファイルの行の数。ファイルでないときは 0
CREATE TABLE 根拠 AS SELECT s.parent AS 持ち主, f.atom AS 道, l.type AS 行の型, l.atom AS 行, iif(ファイルか(f.atom), 行の数(f.atom), 0) AS 数
  FROM 木 s JOIN 木 f ON f.parent = s.id AND f.key = 'file' AND f.type = 'text' LEFT JOIN 木 l ON l.parent = s.id AND l.key = 'line' WHERE s.key = 'source' AND s.type = 'object';
-- 空の字の ref は、基準のフォルダそのものを指す
INSERT INTO 警告 SELECT 文 FROM (
  SELECT 持ち主 AS o, 0 AS k, iif(数 = 0, '根拠のファイルがない: ' || 道, '根拠の行がファイルの行の数を超える: ' || 道 || ':' || 行) AS 文 FROM 根拠 WHERE 数 = 0 OR (行の型 IN ('integer', 'real') AND 行 > 数)
  UNION ALL SELECT parent, 1, 'ref の行き先がない: ' || atom FROM 木 WHERE key = 'ref' AND type = 'text' AND atom <> 'リポジトリに書かれていない' AND NOT 在るか(iif(atom = '', '.', atom))
) ORDER BY o, k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '警告', (SELECT json_group_array(文 ORDER BY rowid) FROM 警告);
-- ■ 点検の道の準備の確かめ.sql
-- prepare-items-route.js が、点検の道ごとの準備の前に、中止にする target.json の外れを挙げる決まり。問題は判定の順に並び、prepare-items-route.js は先頭の 1 件の理由と直し方で中止する
-- 入力: 材(欄 route は点検の道の字で、字でないときは null。欄 kitDir と componentName は、その欄の型の名前)
-- route は JSON の字のまま比べる(NUL の字を持つ値が、SQL の字の終わりで切れて、知っている道と同じにならないように)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'target.json', 理由, '理由の行が挙げたことを確かめてから、もう一度実行する', 2 FROM (
    SELECT 'target.json の点検の道 route が、ブラウザ側、DB、API のどれでもない' AS 理由 FROM ファイル WHERE 名前 = '材' AND (中身 -> '$.route') NOT IN ('"ブラウザ側"', '"DB"', '"API"')
    UNION ALL SELECT 'target.json に準備の一式のフォルダ kitDir か部品の名前 componentName がない' FROM ファイル WHERE 名前 = '材' AND (中身 -> '$.route') = '"DB"' AND (中身 ->> '$.kitDir' <> 'string' OR 中身 ->> '$.componentName' <> 'string'));
-- ■ 画面のURLの採否.sql
-- 準備情報の画面の一覧の行のうち、画面の一覧に入れる行の番号を決める(test-cases.mjs の screenUrlMap)。入れるのは、名前が空でなく、URL が http(s) か / で始まる行で、同じ名前は先の行だけ
-- 入力: 行 の欄「行」は [{名, 頭}] の配列。名 は刈った画面の名前の hex、頭 は刈った URL の頭(NUL と片方だけのサロゲートは x)
-- 出す物: 行(入れる行の番号の配列)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."名"' AS 名, e.value ->> '$."頭"' AS 頭 FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '行';
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_group_array(i ORDER BY i) FROM (SELECT min(i) AS i FROM 事 WHERE 名 <> '' AND regexp('^(https?://|/)', 頭) GROUP BY 名);
-- ■ 画面を開く呼び出し.sql
-- TypeScript のコードの字から、画面を開く呼び出しと、読む部品を集める一般の事実。合否は読む側の決まりが決める
-- 入力(読む側が先に作る): 表 コード(f INTEGER PRIMARY KEY, 道 TEXT, 本文 TEXT)。出力や理由に出してはいけない値は、伏せた本文を入れる
-- 伏せた字(任意): 表 伏字(f INTEGER PRIMARY KEY, 本文 TEXT)。出してはいけない値を、字の位置を変えずに別の字にした本文。呼び出しは 本文 から読み、出る url、字、部品は 伏字 から取る
-- 出る表: 開呼(f, 位, 行, url, 字) と 読部(f, 位, 行, 部品, 元, 字)。元は伏せていない部品の字で、判定だけに使い、出さない。位は字の位置(0 始まり)、行は 1 始まり。どちらも (f, 位) の順がファイルの中の順
-- 開呼: url は、第 1 引数が文字列のリテラルだけのときの字(${…} は U+F8FF の 1 字)。違反の形(呼び出しでない参照、式の URL、history、setContent ほか)は url が NULL
-- 読部: 型だけの import と export は入れない。部品は、文字列のリテラルでないときと createRequire のときは NULL
-- 位置を JavaScript の字とそろえるため、2 単位の字は 1 字に置き換えて読む
CREATE TABLE IF NOT EXISTS 伏字(f INTEGER PRIMARY KEY, 本文 TEXT);
CREATE TABLE 原(f INTEGER PRIMARY KEY, t TEXT, s TEXT, b TEXT, 行 TEXT, 隠 TEXT, 隠行 TEXT);
INSERT INTO 原 SELECT f, 本文, JS空白(q), JS空白(q, 1), 分ける(本文, '\n'), 隠, 分ける(隠, '\n') FROM (SELECT f, コード.本文, coalesce(伏字.本文, コード.本文) AS 隠,
  (SELECT group_concat(value, char(65533) ORDER BY key) FROM json_each(分ける(コード.本文, '[\u{10000}-\u{10FFFF}]'))) AS q FROM コード LEFT JOIN 伏字 USING (f));

-- 型ごとの当たり。型は外側の括弧 1 つだけを持つので、分けた結果の奇数番目が当たりになる
CREATE TABLE 型(種 TEXT PRIMARY KEY, re TEXT);
INSERT INTO 型 VALUES
  ('宣言', '(\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:await\s+)?[^;\n]*)'),
  ('分割', '(\{[^{}]*\}\s*(?:=(?![=>])\s*(?:await\s+)?(?:[A-Za-z_$][\w$.]*)?|\)\s*=>|\)\s*\{|,))'),
  ('呼', '(\.\s*(?:open|goto|navigate|visit)(?![\w$])|\[\s*(?:''(?:open|goto|navigate|visit)''|"(?:open|goto|navigate|visit)"|`(?:open|goto|navigate|visit)`)\s*\]|(?<![.\w$])(?:open|goto)(?![\w$])|\blocation\s*\.\s*(?:assign|replace)(?![\w$]))'),
  ('添字', '(\[[^\]\n]*\]\s*\()'),
  ('代入', '(\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>]))'),
  ('添代', '(\[\s*(?:''location''|"location"|`location`)\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>]))'),
  ('履歴', '(\bhistory\s*\.\s*(?:pushState|replaceState)\s*\()'),
  ('差替', '(\.\s*(?:setContent|route)\s*\()'),
  ('中で', '(\b(?:evaluate|addInitScript)\s*\()'),
  ('受分', '(\{[^{}]*\}\s*=(?![=>])\s*(?:await\s+)?[A-Za-z_$][\w$.]*)'),
  ('読', '(\b(?:import|export)\b[^;''"`]*?\bfrom\s*(?:''[^''"\n]*''|"[^''"\n]*")|\bimport\s*(?:''[^''"\n]*''|"[^''"\n]*")|\b(?:import|require)\s*\(\s*(?:(?:''[^''"\n]*''|"[^''"\n]*")\s*,?\s*\)|(?![''"]))|\bcreateRequire\s*\()'),
  ('括', '([()])');
CREATE TABLE 字当(種 TEXT, f INTEGER, p INTEGER, m TEXT, PRIMARY KEY(種, f, p));
INSERT INTO 字当 SELECT 種, f, p, m FROM (
  SELECT 型.種, 原.f, x.key AS k, x.value AS m, sum(length(x.value)) OVER (PARTITION BY 型.種, 原.f ORDER BY x.key) - length(x.value) AS p
  FROM 原, 型, json_each(分ける(原.s, 型.re)) x WHERE 型.種 <> '括') WHERE k % 2 = 1;
-- 括弧は、文字列の中を空白にした字で数える
INSERT INTO 字当 SELECT '括', f, p, m FROM (
  SELECT 原.f, x.key AS k, x.value AS m, sum(length(x.value)) OVER (PARTITION BY 原.f ORDER BY x.key) - length(x.value) AS p
  FROM 原, 型, json_each(分ける(原.b, 型.re)) x WHERE 型.種 = '括') WHERE k % 2 = 1;

-- 画面の受け手の名前。宣言と分割代入を、書かれた順に 3 回たどる(宣言は名前を外すこともあるので順番が要る)
CREATE TABLE 名項(f INTEGER, n INTEGER, 足 TEXT, 根 TEXT, 消 TEXT, 常 INTEGER, PRIMARY KEY(f, n));
INSERT INTO 名項 SELECT f, row_number() OVER (PARTITION BY f ORDER BY 段, p, k), 足, 根, 消, 常 FROM (
  SELECT f, 0 AS 段, p, 0 AS k, 名 AS 足,
      CASE WHEN NOT 初 REGEXP '^\s*[A-Za-z_$][\w$]*\s*\(' THEN 全部の語('^\s*([A-Za-z_$][\w$]*)', 初) ->> 0 END AS 根,
      CASE WHEN 名 IN ('app', 'page', 'window', 'location') AND 初 REGEXP '^\s*([''"`\d\[{]|true\b|false\b|null\b)' THEN 名 END AS 消, 0 AS 常
    FROM (SELECT f, p, 全部の語('^(?:const|let|var)\s+([A-Za-z_$][\w$]*)', m) ->> 0 AS 名, 全部の語('^(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:await\s+)?([^;\n]*)', m) ->> 0 AS 初 FROM 字当 WHERE 種 = '宣言')
  UNION ALL
  SELECT f, 1, p, k, coalesce(全部の語('^[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*)', part) ->> 0, 鍵), 全部の語('^\s*([A-Za-z_$][\w$]*)', coalesce(元, '')) ->> 0, NULL, 鍵 IN ('app', 'page')
    FROM (SELECT f, p, x.key AS k, 刈る(x.value) AS part, 全部の語('^([A-Za-z_$][\w$]*)', 刈る(x.value)) ->> 0 AS 鍵,
        全部の語('^\{[^{}]*\}\s*=\s*(?:await\s+)?([A-Za-z_$][\w$.]*)', m) ->> 0 AS 元
      FROM 字当, json_each(分ける(全部の語('^\{([^{}]*)\}', m) ->> 0, ',')) x WHERE 種 = '分割')
    WHERE 鍵 IS NOT NULL);
CREATE TABLE 名(f INTEGER PRIMARY KEY, 列 TEXT);
INSERT INTO 名 WITH RECURSIVE 数(f, n) AS (SELECT f, count(*) FROM 名項 GROUP BY f),
  歩(f, i, 列) AS (
    SELECT f, 0, ',app,page,window,location,' FROM 原
    UNION ALL
    SELECT 歩.f, 歩.i + 1, CASE
        WHEN 名項.常 OR instr(歩.列, ',' || 名項.根 || ',') THEN CASE WHEN instr(歩.列, ',' || 名項.足 || ',') THEN 歩.列 ELSE 歩.列 || 名項.足 || ',' END
        WHEN 名項.消 IS NOT NULL THEN replace(歩.列, ',' || 名項.消 || ',', ',')
        ELSE 歩.列 END
      FROM 歩 JOIN 数 ON 数.f = 歩.f JOIN 名項 ON 名項.f = 歩.f AND 名項.n = 歩.i % 数.n + 1 WHERE 歩.i < 3 * 数.n)
  SELECT f, 列 FROM 歩 WHERE i = 3 * coalesce((SELECT n FROM 数 WHERE 数.f = 歩.f), 0);

-- 当たりの位置の前の「.」でつないだ名前の列。受: 画面の操作の受け手か。場: location の持ち主が画面の受け手か大域の名前か。添: ['location'] の代入の受け手か
CREATE TABLE 鎖 AS SELECT 種, f, p, CASE WHEN 前 REGEXP '[)\]]\??\s*$' THEN NULL ELSE 全部の語('[A-Za-z_$][\w$]*',
    coalesce(全部の語('((?:[A-Za-z_$][\w$]*\??\s*(?<!\.)\.\s*)*[A-Za-z_$][\w$]*\??\s*)$', 前) ->> 0, '')) END AS c
  FROM (SELECT 字当.種, 字当.f, 字当.p, substr(原.s, max(1, 字当.p - 399), min(字当.p, 400)) AS 前 FROM 字当 JOIN 原 USING (f) WHERE 字当.種 IN ('呼', '添字', '代入', '添代'));
CREATE TABLE 受(種 TEXT, f INTEGER, p INTEGER, 受 INTEGER, 場 INTEGER, 添 INTEGER, PRIMARY KEY(種, f, p));
INSERT INTO 受 SELECT 種, f, p,
    c IS NULL OR (json_array_length(c) > 0 AND (instr(列, ',' || (c ->> 0) || ',') > 0 OR EXISTS (SELECT 1 FROM json_each(c) WHERE key > 0 AND value IN ('app', 'page')))),
    c IS NOT NULL AND CASE WHEN json_array_length(c) = 0 THEN instr(列, ',location,') > 0 ELSE instr(列, ',' || (c ->> 0) || ',') > 0 OR (c ->> 0) IN ('window', 'document', 'globalThis', 'self') END,
    c IS NULL OR coalesce(instr(列, ',' || (c ->> 0) || ',') > 0 OR (c ->> 0) IN ('window', 'document', 'globalThis', 'self'), 0)
  FROM 鎖 JOIN 名 USING (f);

-- 画面を開く呼び出し。at から後ろを順に読む
CREATE TABLE 呼前 AS SELECT 字当.f, 字当.p, 字当.m, 字当.p + length(字当.m) AS e FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p)
  WHERE 字当.種 = '呼' AND substr(原.b, 字当.p + 1, 1) = substr(原.s, 字当.p + 1, 1)
    AND CASE WHEN substr(字当.m, 1, 1) IN ('.', '[') THEN 受.受 WHEN 字当.m GLOB 'location*' THEN 受.場 ELSE (SELECT instr(列, ',' || 字当.m || ',') > 0 FROM 名 WHERE 名.f = 字当.f) END;
CREATE TABLE 呼括 AS SELECT f, p, m, e + length(全部の語('^\s*', substr(s, e + 1)) ->> 0) AS a FROM 呼前 JOIN 原 USING (f);
CREATE TABLE 呼引 AS SELECT f, p, m, a, substr(s, a + 1, 1) = '(' AS 括,
    a + 1 + length(全部の語('^\s*', substr(s, a + 2)) ->> 0) AS g FROM 呼括 JOIN 原 USING (f)
  WHERE NOT (m IN ('open', 'goto') AND substr(s, a + 1) REGEXP '^\??\s*:(?!:)');
CREATE TABLE 呼頭 AS SELECT f, p, a, 括, g + length(coalesce(全部の語('^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*', substr(s, g + 1)) ->> 0, '')) AS h FROM 呼引 JOIN 原 USING (f);
CREATE TABLE 呼字 AS SELECT f, p, a, 括, h, substr(s, h + 1, 1) AS q,
    全部の語(CASE substr(s, h + 1, 1) WHEN '''' THEN '^''(?:\\[\s\S]|[^''\\])*''' WHEN '"' THEN '^"(?:\\[\s\S]|[^"\\])*"' WHEN '`' THEN '^`(?:\\[\s\S]|[^`\\])*`' ELSE '(?!)' END, substr(s, h + 1)) ->> 0 AS 全
  FROM 呼頭 JOIN 原 USING (f);
CREATE TABLE 呼中 AS SELECT f, p, a, 括, q, 全, h + length(全) AS 後,
    h + 1 + length(coalesce(全部の語('^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}', coalesce(substr(全, 2, length(全) - 2), '')) ->> 0, '')) AS 始,
    length(全) - 2 - length(coalesce(全部の語('^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}', coalesce(substr(全, 2, length(全) - 2), '')) ->> 0, '')) AS 長
  FROM 呼字;
CREATE TABLE 呼判 AS SELECT f, p, a, 括, q, substr(t, 始 + 1, 長) AS lit,
    括 AND (全 IS NULL OR NOT substr(s, 後 + 1) REGEXP '^\s*,?\s*\)'
      OR (q = '`' AND EXISTS (SELECT 1 FROM json_each(全部の語('\$\{([^}]*)\}', coalesce(substr(t, 始 + 1, 長), ''))) WHERE value REGEXP '[''"`?#&]'))) AS 式
  FROM 呼中 JOIN 原 USING (f);

-- 違反と呼び出し。段は、同じ位置に 2 つの形が当たったときに先に取る順。始と長は、字として出す範囲(1 始まり)。始が NULL の行は、あとで行の字を入れる
CREATE TABLE 候(f INTEGER, p INTEGER, 段 INTEGER, url TEXT, 始 INTEGER, 長 INTEGER);
INSERT INTO 候 SELECT f, p, 1, NULL, NULL, NULL FROM 呼判 WHERE NOT 括;
INSERT INTO 候 SELECT f, p, 1, NULL, g + 1 + length(全部の語('^\s*', x) ->> 0), length(刈る(x)) FROM (
  SELECT f, p, g, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(分ける(substr(s, g + 1), '\n') ->> 0, '\)\s*;?\s*$'))) AS x
  FROM (SELECT f, p, s, a + 1 + length(全部の語('^\s*', substr(s, a + 2)) ->> 0)
        + length(coalesce(全部の語('^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*', substr(s, a + 2 + length(全部の語('^\s*', substr(s, a + 2)) ->> 0))) ->> 0, '')) AS g
      FROM 呼判 JOIN 原 USING (f) WHERE 括 AND 式));
-- 文字列の URL。テンプレートの ${…} は、伏せていない字で範囲を決めて、U+F8FF の 1 字にする
INSERT INTO 候 SELECT f, p, 1, CASE WHEN q = '`' THEN
    (SELECT group_concat(CASE WHEN key % 2 THEN char(63743) ELSE substr(隠, 始 + 1 + 前, length(value)) END, '' ORDER BY key)
      FROM (SELECT key, value, sum(length(value)) OVER (ORDER BY key) - length(value) AS 前 FROM json_each(分ける(lit, '(\$\{[^}]*\})'))))
    ELSE substr(隠, 始 + 1, 長) END, 始 + 1, 長 FROM 呼判 JOIN (SELECT f, p, 始, 長 FROM 呼中) USING (f, p) JOIN 原 USING (f) WHERE 括 AND NOT 式;
-- 組み立てた添字の呼び出し
INSERT INTO 候 SELECT f, p, 2, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p)
  WHERE 種 = '添字' AND 受 AND substr(b, p + 1, 1) = substr(s, p + 1, 1)
    AND NOT substr(b, p + 2, length(全部の語('^\[([^\]\n]*)\]', m) ->> 0)) REGEXP '^\s*(?:''[^''"`]*''|"[^''"`]*"|`[^''"`]*`)\s*$';
-- location への代入(宣言を除く)
INSERT INTO 候 SELECT f, p, 3, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p)
  WHERE 種 = '代入' AND 場 AND substr(b, p + 1, 1) = substr(s, p + 1, 1) AND NOT substr(s, 1, p) REGEXP '\b(?:const|let|var)\s+$';
INSERT INTO 候 SELECT f, p, 4, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p) WHERE 種 = '添代' AND 添 AND substr(b, p + 1, 1) = substr(s, p + 1, 1);
INSERT INTO 候 SELECT f, p, CASE 種 WHEN '履歴' THEN 5 ELSE 6 END, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) WHERE 種 IN ('履歴', '差替') AND substr(b, p + 1, 1) = substr(s, p + 1, 1);
-- ブラウザの中で動かす字。呼び出しの括弧の中の、文字列の中身だけを残した字に、画面を動かす語があるか
CREATE TABLE 深(f INTEGER, p INTEGER, m TEXT, d INTEGER, PRIMARY KEY(f, p));
INSERT INTO 深 SELECT f, p, m, sum(CASE m WHEN '(' THEN 1 ELSE -1 END) OVER (PARTITION BY f ORDER BY p) FROM 字当 WHERE 種 = '括';
CREATE TABLE 中 AS SELECT 字当.f, 字当.p, 字当.p + length(字当.m) - 1 AS a FROM 字当 JOIN 原 USING (f) WHERE 字当.種 = '中で' AND substr(b, 字当.p + 1, 1) = substr(s, 字当.p + 1, 1);
INSERT INTO 候 SELECT f, p, 7, NULL, NULL, NULL FROM (
  SELECT 中.f, 中.p, 中.a, 原.s, 原.b, coalesce((SELECT min(z.p) + 1 FROM 深 o, 深 z WHERE o.f = 中.f AND o.p = 中.a AND z.f = 中.f AND z.p > 中.a AND z.d = o.d - 1), length(原.b)) AS z FROM 中 JOIN 原 USING (f)) c
  WHERE (SELECT group_concat(CASE WHEN substr(c.b, c.a + x.key + 1, 1) = x.value THEN ' ' ELSE x.value END, '' ORDER BY x.key) FROM json_each(分ける(substr(c.s, c.a + 1, c.z - c.a), '')) x) REGEXP 'location|goto\s*\(|open\s*\(';
-- open、goto、location を受ける分割代入
INSERT INTO 候 SELECT f, p, 8, NULL, NULL, NULL FROM (
  SELECT f, p, 列, 分ける(全部の語('([A-Za-z_$][\w$.]*)$', m) ->> 0, '\.') AS c FROM 字当 JOIN 原 USING (f) JOIN 名 USING (f)
  WHERE 種 = '受分' AND substr(b, p + 1, 1) = substr(s, p + 1, 1) AND substr(b, p + 1, length(m)) REGEXP '(?<![.\w$])(?:open|goto|location)(?![\w$])')
  WHERE instr(列, ',' || 刈る(c ->> 0) || ',') > 0 OR EXISTS (SELECT 1 FROM json_each(c) WHERE key > 0 AND 刈る(value) IN ('app', 'page'));

-- 字は、伏せた本文の同じ範囲から取る。注記を空白にした位置は空白にする
CREATE TABLE 開呼(f INTEGER, 位 INTEGER, 行 INTEGER, url TEXT, 字 TEXT, PRIMARY KEY(f, 位));
INSERT OR IGNORE INTO 開呼 SELECT f, p, 行, url, CASE WHEN 始 IS NULL THEN 刈る(隠行 ->> (行 - 1)) ELSE
    (SELECT coalesce(group_concat(CASE WHEN value = ' ' AND substr(t, 始 + key, 1) <> ' ' THEN ' ' ELSE substr(隠, 始 + key, 1) END, '' ORDER BY key), '') FROM json_each(分ける(substr(s, 始, 長), ''))) END FROM (
  SELECT 候.f, 候.p, 候.段, 候.url, 候.始, 候.長, 原.t, 原.s, 原.隠, 原.隠行, length(substr(原.s, 1, 候.p)) - length(replace(substr(原.s, 1, 候.p), char(10), '')) + 1 AS 行 FROM 候 JOIN 原 USING (f)) ORDER BY f, p, 段;

CREATE TABLE 読部(f INTEGER, 位 INTEGER, 行 INTEGER, 部品 TEXT, 元 TEXT, 字 TEXT, PRIMARY KEY(f, 位));
INSERT INTO 読部 SELECT f, p, length(substr(s, 1, p)) - length(replace(substr(s, 1, p), char(10), '')) + 1,
    CASE WHEN 元 IS NOT NULL THEN substr(隠, p + 2 + length(全部の語('^[^''"]*', m) ->> 0), length(元)) END, 元,
    (SELECT coalesce(group_concat(CASE WHEN value = ' ' AND substr(t, p + 1 + key, 1) <> ' ' THEN ' ' ELSE substr(隠, p + 1 + key, 1) END, '' ORDER BY key), '') FROM json_each(分ける(刈る(分ける(substr(s, p + 1), '\n') ->> 0), '')))
  FROM (SELECT f, p, m, s, t, 隠, CASE WHEN m NOT GLOB 'createRequire*' THEN 全部の語('[''"]([^''"\n]*)[''"]', m) ->> 0 END AS 元
    FROM 字当 JOIN 原 USING (f) WHERE 種 = '読' AND NOT m REGEXP '^(?:import|export)\s+type\b');
-- ■ 番号と引用の先.sql
-- 先に: ../shared/まとめ.sql/つながり.sql
-- つながりの一覧の行のうち、shared/まとめ.sql/つながり.sql が指せない行(入れ子の配列、分類ごとの値、画面の測定の見た目、入れ子の根拠)の番号と引用が、指す先にあるかを確かめる。ほかの行の外れは、shared/まとめ.sql/つながり.sql のまま先に出す
-- 使い方: judgeSync の base に 画面の見た目の現状調査結果.json があるフォルダを渡し、入力に 一覧({つながり})、中身、プロジェクト(根拠のファイルの基準の道。NULL でもよい)を渡す
CREATE TABLE 別 AS SELECT * FROM つ WHERE 種類 = '引用' OR 配列 LIKE '%*%' OR 先の欄 LIKE '/値/*/%' OR 先の欄 LIKE '/画面の測定/%';
DELETE FROM 外れ WHERE li IN (SELECT li FROM 別);
INSERT INTO 先の値 SELECT li, e.value ->> '内容の番号' FROM 別 JOIN 先の中身 p USING (li), json_each(p.中身, '$.値') c, json_each(c.value) e WHERE 先の欄 LIKE '/値/*/%';
CREATE TABLE 別の件 AS SELECT li, i, 配列 || '/' || i AS 所, o FROM 件 WHERE li IN (SELECT li FROM 別)
  UNION ALL SELECT li, a.key * 1000000 + b.key, 外 || '/' || a.key || 内 || '/' || b.key, b.value FROM (SELECT li, 分ける(配列, '/\*') ->> 0 AS 外, 分ける(配列, '/\*') ->> 1 AS 内 FROM 別 WHERE 配列 LIKE '%*%'), ファイル d, json_each(ifnull(指す(d.中身, 外), '[]')) a, json_each(ifnull(指す(a.value, 内), '[]')) b WHERE d.名前 = '中身';
-- 決定の選択の見た目の番号の null は「使わない」の選びなので、飛ばす。見た目の番号は、同じ使いみちの見た目の種類だけを見る
INSERT INTO 外れ SELECT li, i, 所 || '/' || 欄, '値 ' || 表示(指す(o, '/' || 欄)) || ' が ' || 先 || ' の' || CASE WHEN 見 THEN ' 使いみち ' || 表示(指す(o, '/使いみち')) || ' の見た目の種類に' WHEN 先の欄 LIKE '/値/%' THEN 'どの分類の値にも' ELSE ' ' || 先の欄 || ' に' END || 'ない', '値を ' || 先 || ' の「内容の番号」に直す'
  FROM (SELECT *, 先の欄 LIKE '/画面の測定/%' AS 見 FROM 別 JOIN 別の件 USING (li)) x WHERE 種類 = '番号' AND NOT (見 AND ifnull(指す(o, '/' || 欄), '') = 'null') AND NOT iif(見,
    EXISTS (SELECT 1 FROM json_each((SELECT u.value -> '見た目の種類' FROM 先の中身 p, json_each(p.中身, '$.画面の測定.画面に出た部品') u WHERE p.li = x.li AND u.value ->> '使いみち' = o ->> '使いみち' ORDER BY u.key DESC LIMIT 1)) k WHERE k.value ->> '内容の番号' = 指す(o, '/' || 欄) ->> '$'),
    EXISTS (SELECT 1 FROM 先の値 v WHERE v.li = x.li AND v.値 = 指す(o, '/' || 欄) ->> '$'));
-- 出現がない決定の根拠は null なので、飛ばす
INSERT INTO 外れ SELECT li, i, 所 || '/' || CASE 種 WHEN 1 THEN f欄 WHEN 2 THEN n欄 ELSE q欄 END, CASE 種 WHEN 1 THEN 'ファイル ' || f || ' がない' WHEN 2 THEN f || ' は ' || 字(行の数(道)) || ' 行で、' || n || ' 行がない' ELSE f || ' の ' || n || ' 行に引用がない' END, '根拠を、今の画面のファイルの行と引用に直す'
  FROM (SELECT *, CASE WHEN 全文(道) IS NULL THEN 1 WHEN n > 行の数(道) THEN 2 WHEN instr(そろえ(行の文(道, n)), そろえ(q)) = 0 THEN 3 END AS 種 FROM (SELECT x.*, iif(値.値 IS NULL, NULL, つなぐ(値.値, f)) AS 道 FROM (SELECT 別.*, i, 所, 指す(o, '/' || f欄) ->> '$' AS f, 指す(o, '/' || n欄) ->> '$' AS n, 指す(o, '/' || q欄) ->> '$' AS q FROM 別 JOIN 別の件 USING (li) WHERE 種類 = '引用') x JOIN 値 ON 値.名前 = 'プロジェクト') WHERE q IS NOT NULL) WHERE 種 IS NOT NULL;
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM 外れ ORDER BY li IN (SELECT li FROM 別), li, i;
INSERT INTO 要る入力 VALUES ('プロジェクト');
-- ■ 直しの組を読む.sql
-- 目的: apply-fixes.js が読む画面のファイルと直しの組の json を、読めるか、JSON か、直しの組の配列の形かで確かめて、中身を返す
-- 引数: 画面:=<画面のファイルのパス> 組:=<直しの組の json のパス>
-- 終了コード: 2 は、読めないか、JSON でないか、直しの組の配列の形と違う。場所は、理由の行の前に出す 1 行
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '画面' AS 名前 UNION ALL SELECT '組');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '画面') AS 画面, (SELECT 値 FROM 値 WHERE 名前 = '組') AS 組;
CREATE TABLE 読 AS SELECT 画面, 組, 全文(画面) AS 画面の字, 全文(組) AS 組の字, CASE WHEN 全文(組) IS NOT NULL AND JSONの誤り(組) IS NULL THEN 読み解く(全文(組)) END AS j FROM 入;
-- 組の形: numbers(1 つ以上の整数)、kind(省くか replace か insert)、文字列の after。追加する組は、空白だけでない after と文字列の insert_after。置き換えの組は、空でない quote と before(末尾の CR 1 字だけの文は、改行をそろえると空になるので、空とする)、1 以上の整数の occurrence
CREATE VIEW 外れた組(i) AS SELECT e.key FROM 読, json_each(読.j) e WHERE json_type(読.j) = 'array' AND NOT coalesce(CASE WHEN e.type <> 'object' THEN 0 ELSE
  json_type(e.value, '$.numbers') = 'array' AND json_array_length(e.value, '$.numbers') > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(e.value, '$.numbers') n WHERE n.type NOT IN ('integer', 'real') OR NOT 整数か(n.value))
  AND (json_type(e.value, '$.kind') IS NULL OR (json_type(e.value, '$.kind') = 'text' AND e.value ->> '$.kind' IN ('replace', 'insert')))
  AND json_type(e.value, '$.after') = 'text'
  AND CASE WHEN json_type(e.value, '$.kind') = 'text' AND e.value ->> '$.kind' = 'insert' THEN 刈る(e.value ->> '$.after') <> '' AND json_type(e.value, '$.insert_after') = 'text'
    ELSE json_type(e.value, '$.quote') = 'text' AND json_type(e.value, '$.before') = 'text' AND e.value ->> '$.quote' NOT IN ('', char(13)) AND e.value ->> '$.before' NOT IN ('', char(13))
      AND json_type(e.value, '$.occurrence') IN ('integer', 'real') AND 整数か(e.value ->> '$.occurrence') AND e.value ->> '$.occurrence' >= 1 END END, 0);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読めない: ' || 画面, '画面のファイル ' || 画面 || ' を読めない(' || coalesce(読めない理由(画面), 'ENOENT') || ')。', 'ファイルの場所と権限を確かめてから、もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NULL
  UNION ALL SELECT '読めない: ' || 組, '直しの組の json ' || 組 || ' を読めない(' || coalesce(読めない理由(組), 'ENOENT') || ')。', 'もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NOT NULL AND 組の字 IS NULL
  UNION ALL SELECT '読めない: ' || 組, '直しの組の json ' || 組 || ' を JSON として読めない(' || (分ける(JSONの誤り(組), char(10)) ->> 0) || ')。', 'もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NOT NULL AND 組の字 IS NOT NULL AND j IS NULL
  UNION ALL SELECT '直しの組の配列でない: ' || 組, 組 || ' が直しの組の配列の形と違う。', 'もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NOT NULL AND j IS NOT NULL AND (json_type(j) <> 'array' OR EXISTS (SELECT 1 FROM 外れた組));
CREATE VIEW 出す物(名前, 中身) AS SELECT '画面', json_quote(画面の字) FROM 読 UNION ALL SELECT '組', j FROM 読;
-- ■ 直しの重なり.sql
-- 目的: apply-fixes.js が決めた直しの組の位置から、同じ前の文、重なる前の文、同じオブジェクトの同じキーを見つけ、組ごとの status(書く、変更なし、ない)と、ファイルに書くかと終了コードを決める。位置を決める前に、当たった数から、位置を使う組も決める
-- 引数: 組:=<{"パス","書く指定","組":[{"始","終","後始","後終"}],"キー":[[{"名","位置"}]],"位置":[{"有","後あり"}]} の JSON>。位置を使う組を決めるときは {"当たり":[組ごとの、位置の候補の数]} だけを渡し、出す物「採る」に、候補がちょうど 1 つの組の番号を返す。「位置」は直しの組の配列の順で、有は位置が決まったか、後ありは位置が決まらない組の後の文が今の中身にあるか。「組」は位置の決まった組を、始まり、終わり、配列の順に並べたもの。「キー」は当てたあとの中身の { } ごとのキー(名は UTF-16 の hex)
-- 終了コード: 出す物「判定」の「終了」が、重なりか「ない」の組があれば 1、なければ 0
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '組';
CREATE TABLE 組(i INTEGER PRIMARY KEY, 始 INTEGER, 終 INTEGER, 後始 INTEGER, 後終 INTEGER);
INSERT INTO 組 SELECT e.key, e.value ->> '$."始"', e.value ->> '$."終"', e.value ->> '$."後始"', e.value ->> '$."後終"' FROM 元, json_each(元.j, '$."組"') e;
-- CSS の同じプロパティは、前のプロパティの代わりの値として書けるので、重なりとしない。JavaScript と TypeScript の名前のファイルだけで、同じキーを見る
CREATE TABLE キー(塊 INTEGER, 順 INTEGER, 名 TEXT, 位置 INTEGER);
INSERT INTO キー SELECT b.key, k.key, k.value ->> '$."名"', k.value ->> '$."位置"' FROM 元, json_each(元.j, '$."キー"') b, json_each(b.value) k
  WHERE (元.j ->> '$."パス"') REGEXP '\.(?:[cm]?[jt]sx?)$';
CREATE INDEX キーの名 ON キー(塊, 名);
-- 同じ箇所に 2 つの後の文を当てず、置き換える範囲の中に CSS を追加しないために、後の組の始まりが前の組の終わりより前なら重なりとする
CREATE TABLE 重なり(群 INTEGER, 一 INTEGER, 二 INTEGER, 中身 TEXT);
INSERT INTO 重なり SELECT 0, a.i, b.i, json_object('kind', CASE WHEN a.始 = b.始 AND a.終 = b.終 THEN '同じ前の文' ELSE '重なる前の文' END, '組', json_array(a.i, b.i))
  FROM 組 a JOIN 組 b ON b.i > a.i AND b.始 < a.終;
-- TypeScript の TS1117 になる直しを書く前に見つけるために、同じ名前のキーが 2 つ以上あり、どれかが後の文の中にあれば「同じキー」とする。直しに当たらない元からある同じキーは、直しの誤りとしない
INSERT INTO 重なり SELECT 1, g.塊, g.初, json_object('kind', '同じキー', '塊', g.塊, '順', g.初, '組',
    json((SELECT json_group_array(r.i ORDER BY k.順, r.i) FROM キー k JOIN 組 r ON r.後始 <= k.位置 AND k.位置 < r.後終 WHERE k.塊 = g.塊 AND k.名 = g.名)))
  FROM (SELECT 塊, 名, min(順) AS 初 FROM キー GROUP BY 塊, 名 HAVING count(*) > 1) g
  WHERE EXISTS (SELECT 1 FROM キー k JOIN 組 r ON r.後始 <= k.位置 AND k.位置 < r.後終 WHERE k.塊 = g.塊 AND k.名 = g.名);
-- 位置が決まれば「書く」、決まらず後の文が中身にあれば「変更なし」、どちらでもなければ「ない」
CREATE TABLE 状態 AS SELECT s.key AS i, CASE WHEN s.value ->> '$."有"' THEN '書く' WHEN s.value ->> '$."後あり"' THEN '変更なし' ELSE 'ない' END AS 状 FROM 元, json_each(元.j, '$."位置"') s;
-- 前の文も後の文もない組は、終了コードで返す。重なりを持つ中身と、変えない中身は書かない
CREATE TABLE 全体 AS SELECT EXISTS (SELECT 1 FROM 重なり) AS 重, EXISTS (SELECT 1 FROM 状態 WHERE 状 = 'ない') AS 無,
  (SELECT j ->> '$."書く指定"' FROM 元) AS 指定, EXISTS (SELECT 1 FROM 組) AS 有;
-- 2 回以上当たる箇所は直さないので、ちょうど 1 回当たる組だけ、位置を使う
CREATE VIEW 出す物(名前, 中身) AS SELECT '採る', (SELECT json_group_array(h.key) FROM 元, json_each(元.j, '$."当たり"') h WHERE h.value = 1)
  UNION ALL SELECT '判定', json_object(
  '状態', json((SELECT json_group_array(状 ORDER BY i) FROM 状態)),
  '重なり', json((SELECT json_group_array(json(中身) ORDER BY 群, 一, 二) FROM 重なり)),
  '書く', json(iif(指定 AND NOT 重 AND NOT 無 AND 有, 'true', 'false')),
  '終了', iif(重 OR 無, 1, 0)) FROM 全体;
-- ■ 直しを書くの確かめ.sql
-- 画面の直しの、記入の外れ(段 記入)と、直しを写しに当てた結果(段 決まらない、当てた、当てられない)と、書く前の承認との突き合わせ(段 承認)と、指摘の直しの査読と番号のつながり(段 査読、組と案、組と一覧、記録とつながり)と、報告のあとの結果のフォルダの直下の名前(段 直下)と、書いたあとの中身(段 確かめる)と、書き換える物がないか(段 書き換えなし)と、報告の --checks の値の形(段 checks、checks の要素)を確かめる。直しを書く.mjs が、値「段」とファイル「事実」を渡す。段 記入、当てた、組と案、組と一覧は出す物「外れ」(文の配列)、「段」がほかの値のときは問題(1 件目で止める)を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 段(名) AS SELECT 値 FROM 値 WHERE 名前 = '段';
CREATE TABLE 事 AS SELECT n.key AS 名, e.key AS i, e.value AS v FROM ファイル, json_each(中身) n, json_each(CASE WHEN n.type IN ('array', 'object') THEN n.value ELSE '[]' END) e WHERE 名前 = '事実';
CREATE VIEW 定(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外(o INTEGER, a INTEGER, b INTEGER, c INTEGER, m TEXT);
-- 段 記入: 番号は、直し方を書く欄のどれか 1 つに 1 件だけある
INSERT INTO 外 SELECT 1, i, 0, 0, '番号 ' || v || ' が、' || iif(j ->> '$.align', 'fixes と human と undecided', 'fixes と human') || ' に合わせて ' || k || ' 件ある。直し方: ' || iif(j ->> '$.align', 'どれか 1 つ', 'どちらか') || 'に 1 件だけ書く'
  FROM (SELECT i, v, (SELECT count(*) FROM 事 r WHERE r.名 = 'rows' AND r.v = 事.v) AS k FROM 事 WHERE 名 = 'items'), 定 WHERE k <> 1;
INSERT INTO 外 SELECT 2, i, 0, 0, '番号 ' || v || ' は、直す指摘にない。直し方: 選んだ指摘の中身.json の番号にする' FROM 事 WHERE 名 = 'rows' AND v NOT IN (SELECT v FROM 事 WHERE 名 = 'items');
CREATE TABLE 直し AS SELECT i, v ->> '$.number' AS 番, v ->> '$.result' AS 結果, v ->> '$.quote' AS 引用, v ->> '$.quoteEmpty' AS 引用が空, v -> '$.changes' AS 変更 FROM 事 WHERE 名 = 'fixes';
INSERT INTO 外 SELECT 3, i, 0, 0, '番号 ' || 番 || ' の design.result が、DESIGN.md の有無(' || (j ->> '$.design') || ')と合わない。直し方: DESIGN.md を読んで「合う」か「合わない」を書く。ないときは「DESIGN.md がない」にする'
  FROM 直し, 定 WHERE (結果 = 'DESIGN.md がない') IS NOT (j ->> '$.text' IS NULL);
INSERT INTO 外 SELECT 3, i, 1, 0, '番号 ' || 番 || ' の design.quote が、DESIGN.md の文にない。直し方: 反する決まりの文を、DESIGN.md からそのまま写す'
  FROM 直し, 定 WHERE 結果 = '合わない' AND j ->> '$.text' IS NOT NULL AND (引用が空 OR NOT instr(j ->> '$.text', 引用));
CREATE TABLE 変更の件 AS SELECT 直し.i, 番, c.key AS k, c.value ->> '$.file' AS f, c.value ->> '$.中にある' AS 中, c.value ->> '$.消す文がない' AS 無, c.value ->> '$.own' AS 点検用, c.value ->> '$.before' AS 前, c.value ->> '$.after' AS 後 FROM 直し, json_each(直し.変更) c;
-- 変えた名: 直す前と後で、組「名前: 値」か class の語が片方だけにある物。組は CSS の指定と JSX の style の書き方(fontSize)を同じ名前で比べ、変数(--、$、@)の名前は変えない。名前の並びは、前だけの物、後だけの物の順で、同じ名前は 1 回
CREATE TABLE 前後 AS SELECT i, k, 0 AS 側, 前 AS 文 FROM 変更の件 WHERE 前 IS NOT NULL UNION ALL SELECT i, k, 1, 後 FROM 変更の件 WHERE 前 IS NOT NULL
  UNION ALL SELECT i, -1, 0, v ->> '$.before' FROM 事 WHERE 名 = 'pairs' UNION ALL SELECT i, -1, 1, v ->> '$.after' FROM 事 WHERE 名 = 'pairs';
CREATE TABLE 指定 AS SELECT i, k, 側, n, iif(regexp('^(?:--|[$@])', 元名), 元名, (SELECT group_concat(iif(c.value GLOB '[A-Z]', '-' || lower(c.value), c.value), '' ORDER BY c.key) FROM json_each(全部の語('.', 元名)) c)) AS 語, iif(substr(値, -1) = ',', substr(値, 1, length(値) - 1), 値) AS 値
  FROM (SELECT i, k, 側, d.key AS n, 刈る(substr(d.value, 1, instr(d.value, ':') - 1)) AS 元名, 刈る(substr(d.value, instr(d.value, ':') + 1)) AS 値
    FROM 前後, json_each(全部の語('(?<![\w-])((?:--[\w-]+|\$[\w-]+|@[\w-]+|[a-zA-Z][\w-]*)\s*:\s*[^;{}\n]+)', 文)) d);
CREATE TABLE クラス AS SELECT i, k, 側, d.key * 1000000 + w.key AS n, w.value AS 語 FROM 前後, json_each(全部の語('class(?:Name)?\s*=\s*\{?["''`]([^"''`]*)["''`]', 文)) d, json_each(分ける(d.value, '\s+')) w WHERE w.value <> '';
CREATE TABLE 変えた名 AS SELECT i, k, 0 AS 群, 語, min(側 * 1000000000000 + n) AS 順 FROM 指定 a WHERE NOT EXISTS (SELECT 1 FROM 指定 b WHERE b.i = a.i AND b.k = a.k AND b.側 <> a.側 AND b.語 = a.語 AND b.値 = a.値) GROUP BY i, k, 語
  UNION ALL SELECT i, k, 1, 語, min(側 * 1000000000000 + n) FROM クラス a WHERE NOT EXISTS (SELECT 1 FROM クラス b WHERE b.i = a.i AND b.k = a.k AND b.側 <> a.側 AND b.語 = a.語) GROUP BY i, k, 語;
-- 禁止の名: 行の高さ、押せる範囲、文字の大きさ、色、角の丸みを変える CSS の指定(群 0)と、同じ指定を変える Tailwind の class(群 1)。文字の寄せ(text-left など)は位置の指定なので除く
CREATE TABLE 禁止の名 AS SELECT * FROM 変えた名 WHERE CASE 群 WHEN 0 THEN regexp('^(?:height|min-height|max-height|block-size|min-block-size|line-height|font|font-size|color|background|background-color|border-color|fill|stroke|border-radius|border-(?:top|bottom)-(?:left|right)-radius)$', 語)
  ELSE regexp('^(?:[\w-]+:)*(?:(?:h|min-h|max-h|size|leading|bg|rounded|fill|stroke)-|text-(?!left$|right$|center$|start$|end$|justify$))', 語) END;
INSERT INTO 外 SELECT 3, i, 2, k * 10, '番号 ' || 番 || ' の変更のファイル ' || f || ' が、プロジェクトのフォルダの中にない。直し方: ' || (j ->> '$.project') || ' からの相対パスで書く' FROM 変更の件, 定 WHERE NOT 中;
INSERT INTO 外 SELECT 3, i, 2, k * 10 + 1, '番号 ' || 番 || ' の before が、' || f || ' にない。直し方: 消す文を、今のファイルの文字のとおりに書く' FROM 変更の件 WHERE 中 AND 無;
INSERT INTO 外 SELECT 3, i, 2, k * 10 + 2, '番号 ' || 番 || ' の変更のファイル ' || f || ' は、点検のスキルが書いた点検用のファイルである。直し方: 元の画面のファイルを直す' FROM 変更の件 WHERE 点検用;
INSERT INTO 外 SELECT 3, i, 2, k * 10 + 3, '番号 ' || 番 || ' の変更が、整列の直しで変えない指定(' || (SELECT group_concat(語, '、' ORDER BY 群, 順) FROM 禁止の名 x WHERE x.i = c.i AND x.k = c.k) || ')を変えている。直し方: 余白か位置の指定だけで直す。直せないときは、human に移して、変える指定を candidates に書く'
  FROM 変更の件 c WHERE EXISTS (SELECT 1 FROM 禁止の名 x WHERE x.i = c.i AND x.k = c.k);

-- 段 決まらない: 決まらないまま書き換えると、頼まれていない見た目になるので、整列は 1 件でもあれば、書く前に止まる
CREATE TABLE 決まらない件 AS SELECT group_concat((v ->> '$.number') || ': ' || (v ->> '$.reason'), '、' ORDER BY i) AS 並び FROM 事 WHERE 名 = 'undecided' HAVING count(*) > 0;
-- 段 当てた: apply-fixes.js を写しに当てた結果を、ファイル 1 つごとに見る
CREATE TABLE 当てた件 AS SELECT v ->> '$.status' AS 終了コード, v ->> '$.path' AS 道, v ->> '$.file' AS f, v ->> '$.conflicts' AS 重なり FROM 事 WHERE 名 = 'applied';
INSERT INTO 外 SELECT 4, 0, 0, 0, f || ' の直しの位置が決まらないか重なる(' || 重なり || '。位置が決まらない番号: ' || coalesce(nullif((SELECT group_concat(n.value, '、' ORDER BY p.i, n.key) FROM 事 p, json_each(p.v, '$.numbers') n WHERE p.名 = 'places' AND p.v ->> '$.status' = 'ない'), ''), 'なし') || ')。直し方: before を今のファイルの文字のとおりに書き、同じ箇所の 2 件は 1 つの変更にまとめる'
  FROM 当てた件 WHERE 終了コード IS NOT 0 AND 終了コード IS NOT 2;
INSERT INTO 外 SELECT 4, p.i, 1, 0, f || ' の直しが、点検のスキルが組み込んだ切り替えの文字を変える。直し方: 切り替えの行を残す。調べ直しが、この行を使う'
  FROM 当てた件, 事 p WHERE p.名 = 'pieces' AND (p.v ->> '$.inNow') AND NOT (p.v ->> '$.inNext');

-- 段 査読: 書くファイルがあるときは、査読の合格の記録が読めて、「直し」が今の直しの案の値と同じ
-- 段 組と案、組と一覧: 直しの組の番号が、直しの案の fixes と、直す対象の一覧にある(同じ番号は 1 回だけ出す)
INSERT INTO 外 SELECT 5, p.i, min(n.key), 0, (p.v ->> '$.edits') || ' の番号 ' || n.value || ' が、直しの案の ' || (p.v ->> '$.path') || ' の fixes にない。直し方: 直しの組の numbers と fixes の番号をそろえる'
  FROM 事 p, json_each(p.v, '$.numbers') n WHERE p.名 = 'loose' AND n.value NOT IN (SELECT value FROM json_each(p.v, '$.fixes')) GROUP BY p.i, n.value;
INSERT INTO 外 SELECT 6, p.i, min(n.key), 0, (p.v ->> '$.edits') || ' の番号 ' || n.value || ' が、直す対象の一覧 ' || (j ->> '$.target') || ' にない。直し方: 直しの組の numbers を、一覧の番号にそろえる'
  FROM 事 p, json_each(p.v, '$.numbers') n, 定 WHERE p.名 = 'unlisted' AND n.value NOT IN (SELECT v FROM 事 WHERE 名 = 'listed') GROUP BY p.i, n.value;

-- 段 直下: 結果のフォルダの直下が、決まった名前だけを持つ。直しの写真 は、前の版のスキルが写真を置いたフォルダで、前の版が直した結果のフォルダに残る。調べ直しのフォルダは、回の数で名前が増えるため、名前の形で見分ける。.DS_Store は、macOS の Finder がフォルダを開くだけで作るため、数えない
CREATE VIEW 余分な物 AS SELECT group_concat(v, '、' ORDER BY i) AS 並び FROM 事 WHERE 名 = 'entries'
  AND v NOT IN ('.gitignore', '指摘の一覧.json', '指摘の一覧.html', '直した行.json', '直す指摘の選択.json', '直しの写真', '.DS_Store') AND NOT regexp('^調べ直し-\d+$', v) HAVING count(*) > 0;

-- 段 確かめる: 書いたファイル、直さないと決めたずれ、承認の記録が、この回のものである
CREATE TABLE 止(o INTEGER, i INTEGER, m TEXT);
-- 書いたファイルは、対象の順に見て、最初の 1 件で決める。読めないファイル(文が NULL)は、呼ぶ側がその誤りを投げる
CREATE TABLE 書いた外れ AS SELECT i, CASE WHEN NOT (v ->> '$.exists') THEN '書いた ' || (v ->> '$.path') || ' がない。' WHEN v ->> '$.now' IS NOT NULL THEN (v ->> '$.path') || ' の中身が、この回に書いた中身と違う。' END AS 文
  FROM 事 WHERE 名 = 'targets' AND (NOT (v ->> '$.exists') OR v ->> '$.now' IS NULL OR v ->> '$.now' IS NOT (v ->> '$.written')) ORDER BY i LIMIT 1;
INSERT INTO 止 SELECT 1, i, 文 FROM 書いた外れ WHERE 文 IS NOT NULL;
INSERT INTO 止 SELECT 2, 0, (j ->> '$.skipFile') || ' に、直さないと決めたずれ ' || group_concat(l.v ->> '$.number', '、' ORDER BY l.i) || ' がない。'
  FROM 事 l, 定 WHERE l.名 = 'skip' AND NOT EXISTS (SELECT 1 FROM 事 r WHERE r.名 = 'skipRows' AND (r.v ->> '$.画面のパス') IS (j ->> '$.screen') AND (r.v ->> '$.指紋') IS (l.v ->> '$.fingerprint')) GROUP BY j;
INSERT INTO 止 SELECT 3, 0, (j ->> '$.recordFile') || ' の最後の件が、この回に承認した直しと違う。' FROM 定
  WHERE j ->> '$.recordFile' IS NOT NULL AND coalesce((SELECT group_concat(v, ',' ORDER BY i) FROM 事 WHERE 名 = 'hashes'), '') IS NOT coalesce((SELECT group_concat(v, ',' ORDER BY i) FROM 事 WHERE 名 = 'approved'), '');
-- 段 承認: 書く前に、承認した中身と今の中身が同じかを対象の順に見て、最初の 1 件で決める。読めないファイルは、呼ぶ側がその誤りを投げる
CREATE TABLE 承認の件 AS SELECT i, v ->> '$.path' AS 道,
    CASE WHEN NOT (v ->> '$.approved') OR NOT (v ->> '$.exists') THEN '違う'
         WHEN v ->> '$.now' IS NULL THEN 'now'
         WHEN v ->> '$.now' IS NOT (v ->> '$.before') THEN '違う'
         WHEN v ->> '$.nowEdits' IS NULL THEN 'nowEdits'
         WHEN v ->> '$.nowEdits' IS NOT (v ->> '$.edits') THEN '違う' END AS 結果
  FROM 事 WHERE 名 = 'approvals';
CREATE VIEW 承認の外れ AS SELECT * FROM 承認の件 WHERE 結果 IS NOT NULL ORDER BY i LIMIT 1;
-- 段 書き換えなし: 整列の案で、書き換えるファイルも、直さないと決めたずれもないときは止まる。段 checks、checks の要素: 報告の --checks の値の形
CREATE VIEW "checks の直し方"(文) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/直しを書く.mjs" --スキル "<SKILL.md があるフォルダ>" <整列|崩れ|指摘> 報告 "<一時フォルダのパス>" --checks ''<JSON の配列>'' の形で、もう一度実行する。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '書き換えなし', '書き換える画面のファイルも、直さないと決めたずれもない。', '直しの報告の「人が決める件」の候補から選んで、もう一度依頼する。', 6 FROM 事, 段 WHERE 段.名 = '書き換えなし' AND 事.名 = 'nothing' AND (v ->> '$.align') AND (v ->> '$.changes') = 0 AND (v ->> '$.skip') = 0
  UNION ALL
  SELECT 'checks', '直しを書く.mjs の --checks の値が、JSON の配列でない。', d.文, 2 FROM 定, 段, "checks の直し方" d WHERE 段.名 = 'checks' AND NOT (j ->> '$.array')
  UNION ALL
  SELECT 'checks の要素', '--checks の値が、command と code を持つ要素の JSON の配列でない。', d.文, 2 FROM 定, 段, "checks の直し方" d WHERE 段.名 = 'checks の要素'
    AND (NOT (j ->> '$.array') OR EXISTS (SELECT 1 FROM 事 WHERE 名 = 'elements' AND NOT ((v ->> '$.command') = 'string' AND (v ->> '$.integer'))))
  UNION ALL
  SELECT * FROM (SELECT '確かめる', m, '同じファイルに書くほかの処理がないかを確かめてから、もう一度依頼する。', 1 FROM 止, 段 WHERE 段.名 = '確かめる' ORDER BY o, i)
  UNION ALL
  SELECT '決まらない', '直し方か、DESIGN.md との突き合わせが決まらないずれがある(' || 並び || ')。', '決まらない理由を確かめて、その番号を除くか、直し方を書いて、もう一度依頼する。', 2 FROM 決まらない件, 段 WHERE 段.名 = '決まらない'
  UNION ALL
  SELECT '当てた', 道 || ' の直しを確かめられない。', '直す番号を書いて、もう一度依頼する。', 2 FROM 当てた件, 段 WHERE 段.名 = '当てた' AND 終了コード IS 2
  UNION ALL
  SELECT '当てられない', '直しの記入.json の変更を当てられない。', '', 1 FROM 段 WHERE 段.名 = '当てられない' AND EXISTS (SELECT 1 FROM 事 WHERE 名 = 'wrong')
  UNION ALL
  SELECT '査読', '直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わった(それまでに書いたファイル: なし)。', 'step 3-3 の査読から、もう一度実行する。', 1 FROM 事, 段 WHERE 段.名 = '査読' AND 事.名 = 'review' AND (v ->> '$.writes')
    AND NOT coalesce((v ->> '$.exists') AND (v ->> '$.outside') = 0 AND (v ->> '$.read') AND (v ->> '$.got') IS (v ->> '$.want'), 0)
  UNION ALL
  SELECT '組と案', '直しの組の番号が、直しの案の fixes とつながらない(それまでに書いたファイル: なし)。', 'step 3-2 から、もう一度返事をする。', 2 FROM 段 WHERE 段.名 = '組と案' AND EXISTS (SELECT 1 FROM 外 WHERE o = 5)
  UNION ALL
  SELECT '組と一覧', '直しの組の番号が、直す対象の一覧にない(それまでに書いたファイル: なし)。', 'step 3-2 から、もう一度返事をする。', 2 FROM 段 WHERE 段.名 = '組と一覧' AND EXISTS (SELECT 1 FROM 外 WHERE o = 6)
  UNION ALL
  SELECT '記録とつながり', (v ->> '$.file') || ' の直した指摘が、一覧 ' || (v ->> '$.target') || ' の指摘とつながらない',
    iif(v ->> '$.candidate', 'step 3-2 から、もう一度返事をする。', (v ->> '$.file') || ' の外れの行の欄を直すか、別の名前に退避してから、もう一度返事をする。'), iif(v ->> '$.code' = 2, 2, 1)
    FROM 事, 段 WHERE 段.名 = '記録とつながり' AND 事.名 = 'linked' AND (v ->> '$.code') <> 0
  UNION ALL
  SELECT '直下', '結果のフォルダ ' || (j ->> '$.folder') || ' の中身を読めない(' || (j ->> '$.error') || ')。', '結果のフォルダの権限を確かめる。直しは、上の報告のとおり済んでいる。', 5 FROM 定, 段 WHERE 段.名 = '直下' AND (j ->> '$.exists') AND j ->> '$.error' IS NOT NULL
  UNION ALL
  SELECT '直下', '結果のフォルダ ' || (j ->> '$.folder') || ' の直下に、スキルの出力でないものがある(' || 並び || ')。', '自分で置いたファイルは、ほかのフォルダへ移す。覚えのないファイルは、中身を確かめてから消す。直しは、上の報告のとおり済んでいる。', 5 FROM 余分な物, 定, 段 WHERE 段.名 = '直下'
  UNION ALL
  SELECT '承認', '承認のあとに、' || 道 || ' か、その直しの中身が変わった(それまでに書いたファイル: なし)。', '直す番号を書いて、もう一度依頼する。', 1 FROM 承認の外れ, 段 WHERE 段.名 = '承認' AND 結果 = '違う';
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', (SELECT json_group_array(m ORDER BY o, a, b, c, rowid) FROM 外)
  UNION ALL SELECT '禁止', (SELECT json_group_array(語 ORDER BY 群, 順) FROM 禁止の名 WHERE k = -1)
  -- 名前の頭で、CSS の変数(--)、Sass の変数($)、Less の変数(@)を見分ける
  UNION ALL SELECT '変数', (SELECT json_group_array(語 ORDER BY 順) FROM 変えた名 WHERE k = -1 AND 群 = 0 AND regexp('^(?:--|[$@])', 語))
  UNION ALL SELECT '読めない', coalesce((SELECT json_array(i, 結果) FROM 承認の外れ WHERE 結果 <> '違う'), (SELECT json_array(i) FROM 書いた外れ WHERE 文 IS NULL));
-- ■ 秘密.sql
-- 目的: 利用者のファイル secrets/users.env と secrets/generated.env の読み取りと、呼び名を利用者の役割に引く決まり。使う決まりが「-- 先に:」で流す。合否は、使う決まりが決める
-- 場所: 値 e2e(e2e のフォルダ)か、値 リポジトリ の下の e2e。どちらもないときは、いまのフォルダ。値 元(テストケースの JSON)があるときは、呼び名も引く
-- 表 秘_人 と 秘_全員 は ID とパスワードの値を持つ。使う決まりは、その値を理由と出す物に入れない。表 秘_実 と、ビュー 秘_結果 は値を持たない
CREATE TABLE 秘_場 AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = 'e2e'), (SELECT つなぐ(値, 'e2e') FROM 値 WHERE 名前 = 'リポジトリ'), '.') AS 場, coalesce((SELECT 値 FROM 値 WHERE 名前 = '元'), (SELECT nullif(nullif(v.値 ->> k.i, ''), '-') FROM 値 v, 値 c, (SELECT 'accounts' AS 名, 0 AS i UNION ALL SELECT 'verified', 4 UNION ALL SELECT 'prep', 3) k WHERE v.名前 = '引数' AND c.名前 = '確かめ' AND c.値 = k.名 AND NOT (k.名 = 'verified' AND v.値 ->> 1 IS '-'))) AS 元;
CREATE TABLE 秘_文書 AS SELECT n, 道(場, 'secrets/' || f) AS 道, f, 在るか(道(場, 'secrets/' || f)) AS 在, env読む(道(場, 'secrets/' || f)) AS j FROM 秘_場, (SELECT 0 AS n, 'users.env' AS f UNION ALL SELECT 1, 'generated.env');
CREATE TABLE 秘_変数 AS SELECT n, f, e.id AS i, e.key AS 変数, e.value AS 値, e.key REGEXP '^E2E_USER_[A-Za-z0-9_]+_(ID|ROLE|PASSWORD)$' AS 形,
  CASE WHEN substr(e.key, -9) = '_PASSWORD' THEN 'PASSWORD' WHEN substr(e.key, -5) = '_ROLE' THEN 'ROLE' ELSE 'ID' END AS 欄 FROM 秘_文書, json_each(ifnull(j, '{}')) e;
-- 利用者。ファイルの中は <名前> の順。そろう は、3 行に空でない値があること
CREATE TABLE 秘_全員 AS SELECT n, f AS file, 名, replace(lower(名), '_', '-') AS name, max(iif(欄 = 'ID', 値, NULL)) AS id, max(iif(欄 = 'ROLE', 値, NULL)) AS role, max(iif(欄 = 'PASSWORD', 値, NULL)) AS password, count(nullif(値, '')) = 3 AS そろう
  FROM (SELECT *, substr(変数, 10, length(変数) - 10 - length(欄)) AS 名 FROM 秘_変数 WHERE 形) GROUP BY n, 名 ORDER BY n, 名;
-- users.env の利用者のうち 3 行がそろわないものは除く
CREATE TABLE 秘_人 AS SELECT row_number() OVER (ORDER BY n, 名) - 1 AS i, file, 名, name, id, role, password FROM 秘_全員 WHERE n = 1 OR そろう ORDER BY n, 名;

-- テストケースの前提条件の字(test-cases-json.mjs の preconditionText と同じ)。字(道) は、文字列でない値を空とする
CREATE TABLE 秘_元の字 AS SELECT 読み解く(全文(元)) AS j FROM 秘_場;
CREATE TABLE 秘_件 AS SELECT c.key AS i, c.value AS v FROM 秘_元の字, json_each(iif(json_type(j, '$."テストケース"') = 'array', j -> '$."テストケース"', '[]')) c WHERE c.type = 'object';
CREATE TABLE 秘_欄 AS SELECT i, k.o, 刈る(ifnull(iif(json_type(v, k.字) = 'text', v ->> k.字), '')) AS 字,
    ifnull((SELECT group_concat('仮-' || n.value, '、' ORDER BY n.key) FROM json_each(iif(json_type(v, k.仮) = 'array', v -> k.仮, '[]')) n WHERE n.type = 'integer'), '') AS 仮, 刈る(ifnull(iif(json_type(v, '$."前提条件"."開始する画面".URL') = 'text', v ->> '$."前提条件"."開始する画面".URL'), '')) AS url
  FROM 秘_件, (SELECT 0 AS o, '$."前提条件"."実施する利用者"."役割"' AS 字, '$."前提条件"."実施する利用者"."仮の番号"' AS 仮 UNION ALL SELECT 1, '$."前提条件"."開始する画面"."名前"', '$."前提条件"."開始する画面"."仮の番号"' UNION ALL SELECT 2, '$."前提条件"."事前のデータ"."内容"', '$."前提条件"."事前のデータ"."仮の番号"') k;
UPDATE 秘_欄 SET 字 = substr(字, 1, length(字) - 1) WHERE substr(字, -1) = '。';
UPDATE 秘_欄 SET 字 = 字 || '(' || 仮 || ')' WHERE o <> 1 AND 仮 <> '' AND NOT 字 REGEXP '仮-\d+';
UPDATE 秘_欄 SET 字 = 字 || '(' || url || iif(url <> '' AND 仮 <> '', '、', '') || 仮 || ')' WHERE o = 1 AND substr(字, 1, 2) <> 'なし' AND url || 仮 <> '';
CREATE TABLE 秘_前提 AS SELECT i, 'だれ: ' || max(iif(o = 0, 字, NULL)) || '。画面: ' || max(iif(o = 1, 字, NULL)) || '。データ: ' || max(iif(o = 2, 字, NULL)) || '。' AS 前提 FROM 秘_欄 GROUP BY i;

-- 呼び名。前提条件の「だれ: 〜。」を、括弧と鉤括弧の外の「、」で分ける(空の語と「ログインしていない」を除く)
CREATE TABLE 秘_呼び名 AS WITH RECURSIVE w(i, k, 残り, 深さ, 今, 出) AS (
    SELECT i, 0, 全部の語('だれ: ([^。]+)。', 前提) ->> 0 || '、', 0, '', NULL FROM 秘_前提 WHERE 全部の語('だれ: ([^。]+)。', 前提) <> '[]'
    UNION ALL SELECT i, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = '、' AND 深さ = 0, '', 今 || iif(length(残り) = 1, '', substr(残り, 1, 1))), iif(length(残り) = 1 OR substr(残り, 1, 1) = '、' AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT row_number() OVER (ORDER BY min(i * 1000000 + k)) - 1 AS i, 刈る(出) AS 名 FROM w WHERE 刈る(出) NOT IN ('', 'ログインしていない') GROUP BY 刈る(出);
-- 「A か B」の呼び名を、括弧と鉤括弧の外の「か」で分けた語(p は 0 から)。p が -1 の行は、呼び名のまま
CREATE TABLE 秘_語 AS WITH RECURSIVE w(i, k, 残り, 深さ, 今, 出) AS (
    SELECT i, 0, 名 || 'か', 0, '', NULL FROM 秘_呼び名
    UNION ALL SELECT i, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = 'か' AND 深さ = 0, '', 今 || iif(length(残り) = 1, '', substr(残り, 1, 1))), iif(length(残り) = 1 OR substr(残り, 1, 1) = 'か' AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT i, row_number() OVER (PARTITION BY i ORDER BY k) - 1 AS p, 刈る(出) AS 語 FROM w WHERE 刈る(出) <> '' UNION ALL SELECT i, -1, 名 FROM 秘_呼び名;
-- 呼び名の対応(info/利用者の呼び名.json)。同じ呼び名は、先の行を使う
CREATE TABLE 秘_対応の字 AS SELECT 道, 在るか(道) AS 在, 読み解く(ltrim(全文(道), char(65279))) AS j FROM (SELECT 道(場, 'info/利用者の呼び名.json') AS 道 FROM 秘_場 WHERE 元 IS NOT NULL);
CREATE TABLE 秘_対応 AS SELECT e.key AS i, iif(e.type = 'object' AND json_type(e.value, '$."呼び名"') = 'text', 刈る(e.value ->> '$."呼び名"'), '') AS 名,
    CASE WHEN e.type <> 'object' THEN '[null]' WHEN json_type(e.value, '$."役割"') = 'array' THEN e.value -> '$."役割"' ELSE json_array(json(ifnull(e.value -> '$."役割"', 'null'))) END AS 役ら
  FROM 秘_対応の字, json_each(iif(json_type(j, '$."対応"') = 'array', j -> '$."対応"', '[]')) e;
CREATE TABLE 秘_対応の外れ AS SELECT i FROM 秘_対応 WHERE 名 = '' OR 役ら = '[]' OR EXISTS (SELECT 1 FROM json_each(役ら) WHERE type <> 'text' OR 刈る(value) = '');
CREATE VIEW 秘_対応の誤り(i, 文) AS
  SELECT 0, 道 || ' を JSON として読めない(' || coalesce(読めない理由(道), (SELECT substr(s, 1, instr(s, ')。直し方: ') - 1) FROM (SELECT substr(t, instr(t, ' を読めない(') + 7) AS s FROM (SELECT 形の外れ(道, 道) ->> '$.lines[0]' AS t)))) || ')' FROM 秘_対応の字 WHERE 在 AND j IS NULL
  UNION ALL SELECT 0, 道 || ' に、欄「対応」の配列がない' FROM 秘_対応の字 WHERE 在 AND j IS NOT NULL AND json_type(j, '$."対応"') IS NOT 'array'
  UNION ALL SELECT i, 道 || ': 対応[' || i || '] の欄「呼び名」か欄「役割」が空か文字列でない' FROM 秘_対応の字, 秘_対応の外れ;
CREATE TABLE 秘_対応の役 AS SELECT d.名, r.key AS k, 刈る(r.value) AS 役 FROM (SELECT 名, 役ら, min(i) FROM 秘_対応 WHERE i NOT IN (SELECT i FROM 秘_対応の外れ) GROUP BY 名) d, json_each(役ら) r;
-- 語ごとの引き方。同じ字の _ROLE の利用者がいるときは 1、対応の役割のどれかに利用者がいるときは 2、どちらもないときは 0
CREATE TABLE 秘_引き AS SELECT i, p, 語, CASE WHEN EXISTS (SELECT 1 FROM 秘_人 h WHERE h.role = 語) THEN 1 WHEN EXISTS (SELECT 1 FROM 秘_対応の役 t JOIN 秘_人 h ON h.role = t.役 WHERE t.名 = 語) THEN 2 ELSE 0 END AS 種 FROM 秘_語;
-- 呼び名のままで引けるときはそれを、引けないときは、2 つ以上に分けた語のどれかが引けるときだけ、分けた語を使う
CREATE TABLE 秘_使う AS SELECT q.*, iif(q.p < 0, q.種 > 0, 1) AS 当 FROM 秘_引き q JOIN (SELECT i, max(iif(p < 0, 種, 0)) > 0 AS 直, count(*) > 2 AND max(iif(p >= 0, 種, 0)) > 0 AS 分 FROM 秘_引き GROUP BY i) z USING (i) WHERE iif(z.直 OR NOT z.分, q.p < 0, q.p >= 0);
CREATE TABLE 秘_役割 AS SELECT i, p * 1000 AS o, 語 AS 役, 当 FROM 秘_使う WHERE 種 < 2 UNION ALL SELECT u.i, u.p * 1000 + t.k, t.役, 1 FROM 秘_使う u JOIN 秘_対応の役 t ON t.名 = u.語 WHERE u.種 = 2;

-- 読めないファイルの理由。NULL は、すべて読めた
CREATE VIEW 秘_誤り AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 秘_文書 WHERE 在 AND j IS NULL) THEN (SELECT 読めない理由(道) FROM 秘_文書 WHERE 在 AND j IS NULL ORDER BY n LIMIT 1) WHEN 元 IS NOT NULL AND (SELECT j FROM 秘_元の字) IS NULL THEN '' END AS 符号 FROM 秘_場;

-- 値を持たない事実。行 は「ある」「空」「ない」。長さは、JavaScript の数え方(絵文字は 2)
CREATE TABLE 秘_実 AS SELECT json_object(
    'files', json((SELECT json_group_object(f, json_object('exists', json(iif(在, 'true', 'false')), 'other', (SELECT count(*) FROM 秘_変数 v WHERE v.n = d.n AND NOT 形)) ORDER BY n) FROM 秘_文書 d)),
    '除いた', json((SELECT json_group_array(json_object('key', 名, 'name', name, 'missing', json((SELECT json_group_array('E2E_USER_' || 名 || '_' || c.value ORDER BY c.key) FROM json_each('["ID","ROLE","PASSWORD"]') c WHERE ifnull(CASE c.value WHEN 'ID' THEN h.id WHEN 'ROLE' THEN h.role ELSE h.password END, '') = ''))) ORDER BY 名) FROM 秘_全員 h WHERE n = 0 AND NOT そろう)),
    '人', json((SELECT json_group_array(json_object('file', file, 'key', 名, 'role', role, '行', json_object('ID', CASE WHEN id IS NULL THEN 'ない' WHEN id = '' THEN '空' ELSE 'ある' END, 'ROLE', CASE WHEN role IS NULL THEN 'ない' WHEN role = '' THEN '空' ELSE 'ある' END, 'PASSWORD', CASE WHEN password IS NULL THEN 'ない' WHEN password = '' THEN '空' ELSE 'ある' END),
      '短い', json(iif(ifnull(password, '') <> '' AND length(password) + json_array_length(分ける(password, '[\u{10000}-\u{10FFFF}]')) - 1 < 6, 'true', 'false')), '追加のID', json(iif(substr(id, 1, 4) = 'e2e-', 'true', 'false'))) ORDER BY i) FROM 秘_人))) AS j;
UPDATE 秘_実 SET j = json_set(j, '$."対応の誤り"', json((SELECT json_group_array(文 ORDER BY i) FROM 秘_対応の誤り)), '$."呼び名"', json((SELECT json_group_array(json_object('名', 名, '当たる', json(iif((SELECT max(当) FROM 秘_使う u WHERE u.i = n.i), 'true', 'false')),
      '役割', json((SELECT json_group_array(json_object('role', 役, 'users', json((SELECT json_group_array(h.名 ORDER BY h.i) FROM 秘_人 h WHERE h.role = 役))) ORDER BY o) FROM 秘_役割 r WHERE r.i = n.i)),
      '分けた', json((SELECT json_group_array(語 ORDER BY p) FROM 秘_語 g WHERE g.i = n.i AND p >= 0)), '行', '呼び名の対応が無い: ' || 名 || '。追加する行: { "呼び名": ' || json_quote(名) || ', "役割": "<利用者のファイルの役割の名前>" }') ORDER BY i) FROM 秘_呼び名 n))) WHERE (SELECT 元 FROM 秘_場) IS NOT NULL;
CREATE TABLE 秘_人の表 AS SELECT key AS i, value AS v, value ->> 'file' AS file, value ->> 'key' AS 名, nullif(value ->> 'role', '') AS role, (value ->> 'file') || ' の ' || (value ->> 'key') AS 所, replace(replace(nullif(value ->> 'role', ''), '（', '('), '）', ')') AS 半 FROM 秘_実, json_each(j, '$."人"');
CREATE TABLE 秘_呼の表 AS SELECT key AS i, value AS v, value ->> '名' AS 名, value ->> '当たる' AS 当たる, value ->> '名' REGEXP '仮-\d+' AS 仮, EXISTS (SELECT 1 FROM 秘_人の表 WHERE 半 = replace(replace(value ->> '名', '（', '('), '）', ')')) AS 幅だけ FROM 秘_実, json_each(j, '$."呼び名"');
-- 呼び名ごとの、利用者のいない役割。どの順でも当たらない呼び名は、括弧の幅だけが違う利用者がいるときは分けず、いないときは「A か B」を分けた役割ごとに見る
CREATE TABLE 秘_欠の表 AS SELECT 秘_呼の表.i, 秘_呼の表.名, r.key AS k, r.value ->> 'role' AS 役 FROM 秘_呼の表, json_each(v, '$."役割"') r WHERE NOT 仮 AND 当たる AND json_array_length(r.value, '$.users') = 0
  UNION ALL SELECT i, 名, 0, 名 FROM 秘_呼の表 WHERE NOT 仮 AND NOT 当たる AND 幅だけ
  UNION ALL SELECT 秘_呼の表.i, 秘_呼の表.名, p.key, p.value FROM 秘_呼の表, json_each(v, '$."分けた"') p WHERE NOT 仮 AND NOT 当たる AND NOT 幅だけ;
CREATE TABLE 秘_欠けた役割の表 AS SELECT 役, min(i * 1000 + k) AS 順, (SELECT json_group_array(所 ORDER BY 秘_人の表.i) FROM 秘_人の表 WHERE 半 = replace(replace(役, '（', '('), '）', ')')) AS 近い FROM 秘_欠の表 GROUP BY 役;
CREATE VIEW 秘_不備の表(大, i, 小, 文) AS
  SELECT 0, f.id, 0, f.key || ': E2E_USER_<名前>_ID、_ROLE、_PASSWORD の形でない変数が ' || (f.value ->> 'other') || ' 個' FROM 秘_実, json_each(j, '$.files') f WHERE f.value ->> 'other' > 0
  UNION ALL SELECT 1, i, 0, 所 || ': 名前が英大文字と数字と _ だけの字でない' FROM 秘_人の表 WHERE 名 GLOB '*[^A-Z0-9_]*'
  UNION ALL SELECT 1, i, 1 + (r.key = 'ROLE') + 2 * (r.key = 'PASSWORD'), 所 || ': _' || r.key || iif(r.value = '空', ' の値が空', ' の行がない') FROM 秘_人の表, json_each(v, '$."行"') r WHERE r.value <> 'ある'
  UNION ALL SELECT 1, i, 4, 所 || ': パスワードが 6 字より短い' FROM 秘_人の表 WHERE v ->> '短い'
  UNION ALL SELECT 1, i, 5, 所 || ': 名前が E2E_ で始まらない' FROM 秘_人の表 WHERE file = 'generated.env' AND 名 NOT GLOB 'E2E_*'
  UNION ALL SELECT 1, i, 6, 所 || ': ID が e2e- で始まらない' FROM 秘_人の表 WHERE file = 'generated.env' AND v ->> '$."行".ID' = 'ある' AND NOT v ->> '追加のID'
  UNION ALL SELECT 2, i, 0, 名 || ': users.env と generated.env の両方にある' FROM 秘_人の表 g WHERE file = 'generated.env' AND 名 IN (SELECT 名 FROM 秘_人の表 WHERE file = 'users.env')
  UNION ALL SELECT 3, key, 0, value FROM 秘_実, json_each(j, '$."対応の誤り"');
CREATE VIEW 秘_除いたの表(i, 文) AS SELECT key, '除いた利用者: ' || (value ->> 'key') || '。足りない行: ' || (SELECT group_concat(m.value, '、' ORDER BY m.key) FROM json_each(x.value, '$.missing') m) FROM 秘_実, json_each(j, '$."除いた"') x;
CREATE VIEW 秘_結果(j) AS SELECT CASE WHEN json_type(j, '$."呼び名"') IS NULL THEN o ELSE json_set(o,
    '$.roleUsers', json((SELECT json_group_object(名, json((SELECT json_group_array(u) FROM (SELECT u.value AS u FROM json_each(v, '$."役割"') r, json_each(r.value, '$.users') u GROUP BY u.value ORDER BY min(r.key * 1000 + u.key)))) ORDER BY i) FROM 秘_呼の表 WHERE NOT 仮)),
    '$.missingRoles', json((SELECT json_group_array(役 ORDER BY 順) FROM 秘_欠けた役割の表 WHERE 近い = '[]')),
    '$.missingByName', json((SELECT json_group_object(名, json(足) ORDER BY i) FROM (SELECT i, 名, json_group_array(役 ORDER BY k) AS 足 FROM 秘_欠の表 GROUP BY i))),
    '$.undecidedRoles', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_呼の表 WHERE 仮)),
    '$.widthByRole', json((SELECT json_group_object(役, json(近い) ORDER BY 順) FROM 秘_欠けた役割の表 WHERE 近い <> '[]')),
    '$.unmappedNames', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_呼の表 WHERE NOT 仮 AND NOT 当たる AND NOT 幅だけ)),
    '$.roleMapLines', json((SELECT json_group_array(v ->> '行' ORDER BY i) FROM 秘_呼の表 WHERE NOT 仮 AND NOT 当たる AND NOT 幅だけ))) END
  FROM (SELECT j, json_object(
    'usersFile', iif(j ->> '$.files."users.env".exists', 'ある', 'ない'), 'generatedFile', iif(j ->> '$.files."generated.env".exists', 'ある', 'ない'),
    'users', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_人の表 WHERE file = 'users.env')),
    'roles', json((SELECT json_group_array(role ORDER BY 順) FROM (SELECT role, min(i) AS 順 FROM 秘_人の表 WHERE file = 'users.env' AND role IS NOT NULL GROUP BY role))),
    'generated', json((SELECT json_group_array(名 ORDER BY i) FROM 秘_人の表 WHERE file = 'generated.env')),
    'excluded', json((SELECT json_group_array(文 ORDER BY i) FROM 秘_除いたの表)),
    'problems', json((SELECT json_group_array(文 ORDER BY 大, i, 小) FROM 秘_不備の表))) AS o FROM 秘_実);
-- ■ 秘密の当たり.sql
-- 目的: secrets/ の 2 つのファイルの _ID と _PASSWORD の 6 文字以上の値を持つファイルを、表 秘_当たり(順, 道, 種類)にする。種類は、当たった値の種類の数。値と当たった字は、この表に入れない。決まり/まとめ.sql/秘密.sql のあとに流す
-- 探す先: いまのフォルダの info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/(node_modules、.npm-cache、.git、sessions と、10 MB 以上のファイルを除く)。値 引数 の 0 番目(確かめ secrets)のテストケースの JSON だけを外す
-- 名前と同じ ID は出してよい字なので除く。同じ利用者の ID と _ROLE の字の中の一致は数えない
CREATE TABLE 秘_値 AS SELECT DISTINCT v, id, role FROM (SELECT iif(id = name, '', id) AS v, id, role FROM 秘_人 UNION ALL SELECT password, id, role FROM 秘_人) WHERE length(v) + json_array_length(分ける(v, '[\u{10000}-\u{10FFFF}]')) - 1 >= 6;
CREATE TABLE 秘_探す先 AS WITH RECURSIVE w(順, 道) AS (
    SELECT printf('%04d', key), value FROM json_each('["info","lib","cases","reports","e2e.config.ts","work/.e2e/try-files"]')
    UNION ALL SELECT w.順 || printf('%06d', e.key), 道(w.道, e.value) FROM w, json_each(iif(フォルダか(w.道) AND NOT w.道 REGEXP '(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$', 一覧(w.道, 0), '[]')) e)
  SELECT 順, 道 FROM w WHERE 在るか(道) AND NOT フォルダか(道) AND 大きさ(道) < 10000000 AND 実体(道) IS NOT (SELECT ifnull(実体(nullif(v.値 ->> 0, '')), 解く(nullif(v.値 ->> 0, ''))) FROM 値 v, 値 c WHERE v.名前 = '引数' AND c.名前 = '確かめ' AND c.値 = 'secrets');
CREATE TABLE 秘_当たり AS SELECT 順, 道, (SELECT count(DISTINCT v) FROM 秘_値 WHERE instr(replace(replace(t, iif(id <> v AND instr(id, v), id, ''), ''), iif(role <> v AND instr(role, v), role, ''), ''), v)) AS 種類 FROM (SELECT 順, 道, 全文(道) AS t FROM 秘_探す先) WHERE t IS NOT NULL;
-- ■ 空の字を埋める.sql
-- 目的: 前の版が書いた準備情報.json の空の字の欄を、どう扱うか決める。説明の必須の欄は「前の版が空で書いた値」、値をそのまま使う必須の欄は空のまま、なくてもよい欄と一覧の要素は除き、作りによって値がない欄は「なし」にする
-- 入力: ファイル「準備情報」(中身)と「形」(references/準備情報.schema.json の中身)
-- 出す物: 「埋め方」= {"data": 埋めたあとの値, "filled": [埋めたか除いた欄の場所], "none": [{"at", "reason"}: 「なし」を入れた欄]}。read-preparation-info.mjs の fillEmpty と、準備の検査/まとめ.sql/info.sql が使う
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報'), ('形');
-- 欄の名前 __proto__ は、値から落とす
CREATE TABLE 情 AS
  WITH RECURSIVE 落とす(n, doc) AS (
    SELECT 0, (SELECT 中身 FROM ファイル WHERE 名前 = '準備情報')
    UNION ALL SELECT n + 1, json_remove(doc, (SELECT fullkey FROM json_tree(doc) WHERE key = '__proto__' ORDER BY id DESC LIMIT 1)) FROM 落とす WHERE EXISTS (SELECT 1 FROM json_tree(doc) WHERE key = '__proto__'))
  SELECT doc AS j FROM 落とす ORDER BY n DESC LIMIT 1;
CREATE TABLE 形 AS SELECT 中身 AS s FROM ファイル WHERE 名前 = '形';
CREATE TABLE 木 AS SELECT t.id, t.parent, t.key, t.type, t.atom FROM 情, json_tree(j) t;
CREATE INDEX 木の親 ON 木(parent);
-- 形の中の #/$defs/ の参照(1 段)を、参照先の欄に、参照する側の欄を上書きした形にする
CREATE TABLE 参照 AS SELECT '#/$defs/' || d.key AS 名, d.value AS v FROM 形, json_each(s, '$."$defs"') d;
CREATE TABLE 節 AS
  WITH RECURSIVE 道(id, 親, raw, 場, 路, 順) AS (
    SELECT (SELECT id FROM 木 WHERE parent IS NULL), NULL, (SELECT s FROM 形), '$', '[]', ''
    UNION ALL
    SELECT k.id, p.id,
      iif(親.type = 'array',
        coalesce(p.raw -> '$.items', (SELECT v -> '$.items' FROM 参照 WHERE 名 = p.raw ->> '$."$ref"')),
        (SELECT pr.value FROM json_each(coalesce(
            (SELECT o.value FROM json_each(coalesce(p.raw -> '$.oneOf', (SELECT v -> '$.oneOf' FROM 参照 WHERE 名 = p.raw ->> '$."$ref"'))) o
              WHERE EXISTS (SELECT 1 FROM json_each(o.value, '$.properties') q WHERE q.key = k.key) ORDER BY o.key LIMIT 1),
            iif(p.raw -> '$.properties' IS NOT NULL, p.raw, (SELECT v FROM 参照 WHERE 名 = p.raw ->> '$."$ref"'))), '$.properties') pr WHERE pr.key = k.key)),
      p.場 || iif(親.type = 'array', '[' || k.key || ']', '.' || k.key), json_insert(p.路, '$[#]', k.key), p.順 || printf('.%09d', k.id)
    FROM 道 p JOIN 木 親 ON 親.id = p.id JOIN 木 k ON k.parent = p.id WHERE p.raw IS NOT NULL AND 親.type IN ('object', 'array'))
  SELECT * FROM 道;
CREATE INDEX 節の親 ON 節(親);
CREATE INDEX 節のid ON 節(id);
-- 参照を開いた、欄ごとの決まり
CREATE VIEW 開く AS SELECT n.id, n.親, n.場, n.路, n.順, n.raw, r.v AS 先,
    coalesce(n.raw ->> '$.minLength', r.v ->> '$.minLength') AS 短, coalesce(n.raw ->> '$.minItems', r.v ->> '$.minItems') AS 少, coalesce(n.raw ->> '$."$comment"', r.v ->> '$."$comment"') AS 注
  FROM 節 n LEFT JOIN 参照 r ON r.名 = n.raw ->> '$."$ref"';
-- 空の字で、形が 1 字以上を求める欄
CREATE TABLE 空 AS SELECT o.id, o.親, o.場, o.路, o.順, o.注, k.key, p.type AS 親の型 FROM 開く o JOIN 木 k ON k.id = o.id JOIN 木 p ON p.id = o.親
  WHERE k.type = 'text' AND o.raw IS NOT NULL AND k.atom = '' AND o.短 >= 1;
-- 欄の名前を持つ側の形の、必須の欄
CREATE TABLE 欄 AS SELECT e.*, EXISTS (SELECT 1 FROM json_each(coalesce(
      (SELECT o.value FROM json_each(coalesce(h.raw -> '$.oneOf', h.先 -> '$.oneOf')) o WHERE EXISTS (SELECT 1 FROM json_each(o.value, '$.properties') q WHERE q.key = e.key) ORDER BY o.key LIMIT 1),
      iif(h.raw -> '$.required' IS NOT NULL, h.raw, h.先)), '$.required') x WHERE x.value = e.key) AS 必須
  FROM 空 e JOIN 開く h ON h.id = e.親 WHERE e.親の型 = 'object';
-- 作りによって値がないのが正しい欄の「なし」の理由(JSON の字の中身)
CREATE TABLE 作り AS SELECT ifnull(j -> '$.categories."環境".shape.shape.value' = json_quote('起動済みのテスト専用の環境を使う'), 0) AS 起動済み,
    ifnull(json_type(j, '$.categories."ログイン".facts') = 'array' AND json_array_length(j, '$.categories."ログイン".facts') = 0 AND json_type(j, '$.categories."ログイン".elements') = 'array' AND json_array_length(j, '$.categories."ログイン".elements') = 0
      AND json_type(j, '$.categories."アカウント".roles') = 'array' AND json_array_length(j, '$.categories."アカウント".roles') = 0, 0) AS 画面なし FROM 情;
CREATE TABLE なし AS SELECT 欄.id, 欄.場, 欄.順, CASE
    WHEN 場 = '$.categories.データ.counting.dbFile.value' THEN (SELECT json_quote(iif(起動済み, '起動済みのテスト専用の環境を使う形なので、表の写しを残さない', '')) FROM 作り)
    WHEN 場 = '$.categories.環境.shape.runningUrl.value' THEN (SELECT json_quote(iif(起動済み, '', '起動済みの環境を使わない形なので、つなぐ URL がない')) FROM 作り)
    WHEN instr(場, '$.categories.ログイン.urls.') = 1 THEN (SELECT json_quote(iif(画面なし, 'ログインの仕方、ログインで使う部品、役割が 1 行もないので、ログインを持たないアプリとみなした(推測)。ログインがあるときは、URL を書く', '')) FROM 作り)
    WHEN instr(場, '$.categories.データ.kinds[') = 1 AND key IN ('create', 'read', 'remove') THEN (
      SELECT '"「' || 名字 || '」は、ないことを確かめるデータなので、作る、読む、消す手段がない"'
      FROM (SELECT CASE json_type(名)
            WHEN 'text' THEN substr(名, 2, length(名) - 2)
            WHEN 'array' THEN (SELECT group_concat(CASE a.type WHEN 'text' THEN substr(名 -> a.fullkey, 2, length(名 -> a.fullkey) - 2) WHEN 'null' THEN '' WHEN 'object' THEN '[object Object]' ELSE 名 -> a.fullkey END, ',' ORDER BY a.key) FROM json_each(名) a)
          END AS 名字 FROM (SELECT (SELECT j FROM 情) -> (SELECT t.fullkey || '.name' FROM 情, json_tree(j) t WHERE t.id = 欄.親) AS 名))
      WHERE instr(名字, 'がない') OR instr(名字, '0 件'))
  END AS 理由 FROM 欄;
DELETE FROM なし WHERE 理由 IS NULL OR 理由 = '""';
CREATE TABLE 結果 AS
  -- 必須でなしでない欄のうち、値をそのまま使う欄は残す
  SELECT 欄.id, 欄.順, 欄.場, 欄.路, CASE WHEN なし.id IS NOT NULL THEN 'なし' WHEN 必須 AND instr(欄.場, '.evidence[') = 0 AND key <> 'healthUrl'
      AND (key IN ('cwd', 'stop', 'create', 'read', 'remove', 'count', 'file') OR 注 IS 'HTML では、コマンドや URL と同じ、等幅の字で出す' OR regexp('\.cleanupRows\[\d+\]\.(name|value)$', 欄.場)) THEN '残す'
    WHEN 必須 THEN '埋める' ELSE '除く' END AS 扱い FROM 欄 LEFT JOIN なし ON なし.id = 欄.id
  UNION ALL SELECT id, 順, 場, 路, '要素' FROM 空 WHERE 親の型 = 'array';
-- 空の字を除くと要素が足りなくなる一覧は、1 つの要素を「前の版が空で書いた値」にする
CREATE TABLE 足りない AS SELECT o.id, o.路 FROM 開く o JOIN 木 k ON k.id = o.id
  WHERE k.type = 'array' AND o.少 >= 1 AND EXISTS (SELECT 1 FROM 木 c WHERE c.parent = o.id) AND (SELECT count(*) FROM 空 e WHERE e.親 = o.id) = (SELECT count(*) FROM 木 c WHERE c.parent = o.id);
-- 場所を出す順は、欄を文書の順にたどる順。一覧は、空の要素をまとめて先に出し、残りの要素の中をあとでたどる
CREATE TABLE 並び AS
  WITH RECURSIVE 道(id, 順) AS (SELECT id, '' FROM 節 WHERE 親 IS NULL UNION ALL
    SELECT n.id, p.順 || printf('.%d%09d', NOT (k.type = 'array' AND EXISTS (SELECT 1 FROM 空 e WHERE e.id = n.id)), n.id) FROM 道 p JOIN 節 n ON n.親 = p.id JOIN 木 k ON k.id = p.id)
  SELECT * FROM 道;
CREATE INDEX 並びのid ON 並び(id);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
-- 置く操作を先に、除く操作を文書の後ろの物から当てる(一覧の番号がずれないように)
CREATE TABLE 操作(n INTEGER PRIMARY KEY, 路 TEXT, 値 TEXT);
INSERT INTO 操作(路, 値) SELECT 路, json_quote(iif(扱い = 'なし', 'なし', '前の版が空で書いた値')) FROM 結果 WHERE 扱い IN ('なし', '埋める');
INSERT INTO 操作(路, 値) SELECT 路, json_array('前の版が空で書いた値') FROM 足りない;
INSERT INTO 操作(路, 値) SELECT 路, NULL FROM 結果 WHERE 扱い = '除く' OR (扱い = '要素' AND NOT EXISTS (SELECT 1 FROM 足りない t WHERE t.id = (SELECT 親 FROM 空 e WHERE e.id = 結果.id))) ORDER BY id DESC;
CREATE VIEW 道付き AS SELECT n, 値, '$' || ifnull((SELECT group_concat(iif(s.type = 'integer', '[' || s.value || ']', '."' || s.value || '"'), '' ORDER BY s.key) FROM json_each(路) s), '') AS 道 FROM 操作;
CREATE TABLE 埋めた AS
  WITH RECURSIVE 当て(n, doc) AS (
    SELECT 0, (SELECT j FROM 情)
    UNION ALL SELECT o.n, iif(o.値 IS NULL, json_remove(a.doc, o.道), json_set(a.doc, o.道, json(o.値))) FROM 当て a JOIN 道付き o ON o.n = a.n + 1)
  SELECT doc FROM 当て ORDER BY n DESC LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '埋め方', json_object(
  'data', json((SELECT doc FROM 埋めた)),
  'filled', json((SELECT json_group_array(場 ORDER BY 並び.順) FROM 結果 JOIN 並び USING (id) WHERE 扱い IN ('埋める', '除く', '要素'))),
  'none', json((SELECT json_group_array(json_object('at', 場, 'reason', json(理由)) ORDER BY 並び.順) FROM なし JOIN 並び USING (id))));
-- ■ 表の一覧の部品の形.sql
-- 目的: プロジェクトの lib/data.ts が、表の一覧を取り直す部品 listColumns を持つかを決める。e2e-code-scan.mjs の listTablesFromDb が、lib/data.ts を読み込んだあとに流す
-- 入力: 部品(中身 = { 道: lib/data.ts の道, 型: listColumns の typeof })
-- 出すもの: 結果。{ error } は取り直せない理由、空の {} は取り直す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', CASE
    WHEN 中身 ->> '$."型"' IS 'function' THEN json_object()
    ELSE json_object('error', (中身 ->> '$."道"') || ' が、listColumns を export しない')
  END FROM ファイル WHERE 名前 = '部品';
-- ■ 表の受け渡し.sql
-- 目的: 決まり/e2eを動かす.json の行が受け渡す JSON を、読む直前と書いた直後に、読めるか、形のファイルに合うか、書くはずだった中身と同じかで確かめる(手順 {"SQL": "../../共通/scripts/決まり/まとめ.sql/表の受け渡し.sql", "渡す": {…}})
-- 引数(表「値」): 動作(読む、形、字、書いた)、パス(JSON のパス。表の「渡す」では、名前「道」は道をつなぐ式として読まれるので使わない)、形(references/ の形の名前。読む では任意)、スキル(SKILL.md があるフォルダ)、次(止めるときの、ユーザーが次にすること)、終了(止めるときの終了コード。ないときは 2)、値(字 のときの、書く値)、字(書いた のときの、書くはずだった字)
-- 出力: 受け({中身, 止める})。止める は null か {終了, 理由, 次, 行}。字 のときは、字(字下げ 2 の JSON と改行)と 同じ(今のファイルの中身と同じなら 1)も出す
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 入 AS SELECT (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '動作') AS 動作, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'パス') AS 道,
  (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '形') AS 形, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'スキル') AS スキル,
  coalesce((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '次'), 'もう一度返事をする。') AS 次, coalesce((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '終了'), 2) AS 終了,
  (SELECT 中身 FROM 値 WHERE 名前 = '値') AS 値, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '字') AS 字;
-- 読めるか。ない、読めない、JSON でない、を別の理由にする。先頭に BOM を持つ JSON は、JSON でないとする
CREATE TABLE 読 AS SELECT CASE WHEN 道 = '' OR (全文(道) IS NULL AND 読めない理由(道) IS NULL) THEN 道 || ' がない。'
    WHEN 全文(道) IS NULL THEN 道 || ' を読めない(' || 読めない理由(道) || ')。'
    ELSE 道 || ' を JSON として読めない(' || (分ける(JSONの誤り(道), char(10)) ->> 0) || ')。' END AS 理由,
  CASE WHEN 道 <> '' AND 全文(道) IS NULL AND 読めない理由(道) IS NOT NULL THEN 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。' ELSE 次 END AS 次
  FROM 入 WHERE 動作 = '読む' AND (道 = '' OR 全文(道) IS NULL OR JSONの誤り(道) IS NOT NULL);
-- 書いた中身が、書くはずだった字と同じか
CREATE TABLE 書 AS SELECT 道 || ' に書いた中身が、書くはずだった中身と違う。' AS 理由, 'ほかのプログラムが ' || 道 || ' を書き換えていないかと、ディスクの空きを確かめ、' || 道 || ' の中身を見てから、もう一度返事をする。' AS 次
  FROM 入 WHERE 動作 = '書いた' AND 全文(道) IS NOT 字;
-- 形に合うか。if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 外れ AS SELECT 形の外れ(道(道(スキル, 'references'), 形 || '.schema.json'), 道) AS r FROM 入
  WHERE 形 IS NOT NULL AND 動作 IN ('読む', '形', '書いた') AND NOT EXISTS (SELECT 1 FROM 読) AND NOT EXISTS (SELECT 1 FROM 書);
CREATE TABLE 行 AS SELECT min(key) AS k, value AS 文 FROM 外れ, json_each(r, '$.lines') WHERE NOT regexp('must match "(?:then|else)" schema', value) GROUP BY value;
CREATE VIEW 出す行(j, 数, 最初) AS SELECT CASE WHEN (SELECT count(*) FROM 行) > 0 THEN (SELECT json_group_array(文 ORDER BY k) FROM 行) ELSE r -> '$.lines' END,
  CASE WHEN (SELECT count(*) FROM 行) > 0 THEN (SELECT count(*) FROM 行) ELSE json_array_length(r, '$.lines') END,
  CASE WHEN (SELECT count(*) FROM 行) > 0 THEN (SELECT 文 FROM 行 ORDER BY k LIMIT 1) ELSE r ->> '$.lines[0]' END FROM 外れ;
CREATE VIEW 止める(j) AS
  SELECT json_object('終了', 終了, '理由', 理由, '次', 読.次, '行', json_array()) FROM 読, 入
  UNION ALL SELECT json_object('終了', 2, '理由', 理由, '次', 次, '行', json_array()) FROM 書
  UNION ALL SELECT json_object('終了', 2, '理由', 道 || ' の形の確かめを実行できない。', '次', '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', '行', json(r -> '$.lines')) FROM 外れ, 入 WHERE r ->> 'code' = 2
  UNION ALL SELECT json_object('終了', 終了, '理由', 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || 数 || ' 件。' || 最初 || ')。', '次', 次, '行', json(j)) FROM 外れ, 入, 出す行 WHERE r ->> 'code' = 1 AND 数 > 0;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT '受け', json_object('中身', CASE WHEN 動作 = '読む' AND NOT EXISTS (SELECT 1 FROM 読) THEN json(読み解く(全文(道))) END, '止める', json((SELECT j FROM 止める LIMIT 1))) FROM 入;
INSERT INTO 出力 SELECT '字', json_quote(json_pretty(値, '  ') || char(10)) FROM 入 WHERE 動作 = '字';
INSERT INTO 出力 SELECT '同じ', iif(全文(道) IS json_pretty(値, '  ') || char(10), 1, 0) FROM 入 WHERE 動作 = '字';
-- ■ 解析の結果の確かめ.sql
-- 解析のあとに止まるかと、仕様の番号を書いた場所を決める。台帳の部品.mjs が、入力 解析(中身 = { 要件: 要件の記載の件数, 前の回: 前の回の spec.db があるか, 形: 仕様の番号の形の正規表現, 参照: コードとテストに書いた番号を [ファイル, 行, 字] にした一覧 })を渡す。要件の記載が 0 件のときは、番号は見ない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 原 AS SELECT 中身 AS m FROM ファイル WHERE 名前 = '解析';
-- 仕様の番号(REQ-、BD-、DD-)だけを数え、文書の番号は数えない
-- 形は先に 1 回だけ取り出す(番号の 1 件ごとに 中身の全体を読み直さないため)
CREATE TABLE 形 AS SELECT m ->> '$."形"' AS re FROM 原;
CREATE TABLE 番 AS SELECT e.key AS k, (e.value ->> 0) || ':' || coalesce(e.value ->> 1, 'null') || ' の ' || (e.value ->> 2) AS v
  FROM 原, json_each(m, '$."参照"') e WHERE regexp((SELECT re FROM 形), e.value ->> 2);
CREATE TABLE 元 AS SELECT m ->> '$."要件"' AS 要件, m ->> '$."前の回"' AS 前の回, (SELECT json_group_array(v ORDER BY k) FROM 番) AS 番号 FROM 原;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '要件', '要件の記載が 0 件', '設計の文書のフォルダの下の要件のフォルダに、要件の文書を置くか、文書の読み方の設定の「文書のフォルダ」を確かめてから、もう一度実行する', 1 FROM 元 WHERE 要件 = 0
  UNION ALL SELECT '番号', '前の回の spec.db がないのに、コードかテストに仕様の番号がある('
      || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(番号) WHERE key < 5)
      || CASE WHEN json_array_length(番号) > 5 THEN '、ほか ' || (json_array_length(番号) - 5) || ' 件' ELSE '' END || ')',
    '前の回の spec.db を仕様管理のフォルダの直下に置くか、コードとテストの番号を設計の文書に書いた番号に直してから、もう一度実行する', 1
    FROM 元 WHERE 要件 <> 0 AND NOT 前の回 AND json_array_length(番号) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', 番号 FROM 元;
-- ■ 記録に番号を付ける.sql
-- 目的: DESIGN.mdの決定の記録.json の項目(値、部品、画面に出た部品の見た目、Overview の文、出典、既にある DESIGN.md の出典、ルールの文書のトークン、規則、採らなかった決まり、入れなかった決まり)に、中身から作る番号(欄 識別)と、ほかの番号を持たない項目の通し番号(欄 番号)を付ける。何度流しても同じ結果になる
-- 使い方: 値 記録の字(記録の全文)か 記録(記録の道)を渡し、前の版の記録の欄「行」を補わないときは 値 行を補わない も渡す。出す物「番号を付けた記録」(組でない項目は、番号の欄だけの組)「止まる」(番号を付けられないときの文)「古い」(識別をどの項目も持たない前の版の記録か)「番号の外れ」(付いている番号が中身から作った番号と違う項目の文)を読む。record-ids.mjs が動かし、決まり/まとめ.sql/決定の記録の食い違い.sql などが先に流す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
-- 生の NUL を持つ字は、JSON でない(読み解く は、NUL の手前だけを受け取る)
CREATE TABLE 記 AS SELECT iif(instr(CAST(t AS BLOB), x'00'), NULL, 読み解く(t)) AS j FROM (SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '記録の字'), 全文((SELECT 値 FROM 値 WHERE 名前 = '記録'))) AS t);
-- NUL と片方だけのサロゲートは、SQL の字と関数を通すと別の字になるので、番号を付ける間は、記録にない私用領域の字(空の1、空の2)に替える。NUL は 空の1、サロゲートは 空の2 || 'udxxx' || 空の2
CREATE TABLE 空き AS WITH RECURSIVE c(n, 空, 数) AS (SELECT 57343, 0, 0 UNION ALL SELECT n + 1, instr(ifnull(j, ''), char(n + 1)) = 0, 数 + (instr(ifnull(j, ''), char(n + 1)) = 0) FROM c, 記 WHERE 数 < 2 AND n < 63743)
  SELECT char(n) AS 字, 数 AS 順 FROM c WHERE 空;
CREATE VIEW 代わり AS SELECT (SELECT 字 FROM 空き WHERE 順 = 1) AS p, (SELECT 字 FROM 空き WHERE 順 = 2) AS q;
CREATE TABLE 代理 AS WITH RECURSIVE c(n) AS (SELECT 55296 FROM 記 WHERE instr(j, '\ud') UNION ALL SELECT n + 1 FROM c WHERE n < 57343) SELECT row_number() OVER (ORDER BY n) AS 順, printf('u%04x', n) AS 符 FROM c, 記 WHERE instr(j, '\' || printf('u%04x', n));
-- 字の「\\」は、逃がしの始まりと取り違えないように、先に別の字(JSON の字に生では現れない char(2))に退ける
CREATE TABLE 替えた記 AS WITH RECURSIVE r(x, c) AS (SELECT replace(replace(j, '\\', char(2)), '\u0000', p), 0 FROM 記, 代わり
    UNION ALL SELECT replace(x, '\' || 符, q || 符 || q), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり)
  SELECT replace(x, char(2), '\\') AS j FROM r ORDER BY c DESC LIMIT 1;
-- 頭は識別の接頭辞、字は通し番号の字(ないときは、人が読む番号を別に持つ項目)、欄は識別の材料
CREATE TABLE 並び(n INTEGER, 名 TEXT, 道 TEXT, 頭 TEXT, 字 TEXT, 欄 TEXT);
INSERT INTO 並び VALUES (1, '値', '$.値', 'dv-', NULL, '["$.トークンの名前"]'), (2, '部品', '$.部品', 'dp-', NULL, '["$.タグ","$.まとまりの内容の番号"]'), (3, '画面に出た部品の見た目', '$.画面に出た部品の見た目', 'dl-', NULL, '["$.使いみち"]'),
  (4, 'Overview の文', '$.プロジェクト."Overview の文"', 'o-', 'O', '["$.\"文書の id\"","$.ファイル","$.文"]'), (5, '出典', '$.出典', 's-', NULL, '["$.場所"]'), (6, '既にある DESIGN.md の出典', '$."既にある DESIGN.md".出典', 's-', NULL, '["$.場所"]'),
  (7, 'ルールの文書のトークン', '$.ルールの文書のトークン', 't-', 'T', '["$.トークンの名前","$.出典.\"文書の id\"","$.出典.ファイル","$.出典.文"]'), (8, '規則', '$.規則', 'r-', NULL, '["$.頭の語","$.出典.\"文書の id\"","$.出典.ファイル","$.出典.文"]'),
  (9, '入れなかった決まり', '$.入れなかった決まり', 'e-', 'E', '["$.\"文書の id\"","$.ファイル","$.文"]'), (10, NULL, NULL, 'j-', 'R', '["$.\"文書の id\"","$.ファイル","$.文"]');
-- 番号を付ける項目を、記録の中の順(n, i, k)に並べる。採らなかった決まりは、規則の n と、並び 10 の決め方を持つ。組でない項目は、欄を持たない組として数える(型に、元の型と値が残る)
CREATE TABLE 元の件 AS SELECT n, n AS 決, e.key AS i, -1 AS k, 名 || ' の ' || (e.key + 1) || ' 件目' AS 所, iif(e.type = 'object', e.value, '{}') AS o, e.type AS 型, e.value AS 値 FROM 替えた記, 並び, json_each(j, 道) e WHERE 道 IS NOT NULL AND json_type(j, 道) = 'array'
  UNION ALL SELECT 8, 10, r.i, x.key, '規則 の ' || (r.i + 1) || ' 件目の採らなかった決まり の ' || (x.key + 1) || ' 件目', iif(x.type = 'object', x.value, '{}'), x.type, x.value FROM (SELECT e.key AS i, e.value AS o FROM 替えた記, json_each(j, '$.規則') e WHERE json_type(j, '$.規則') = 'array' AND e.type = 'object') r, json_each(r.o, '$.採らなかった決まり') x WHERE json_type(r.o, '$.採らなかった決まり') = 'array';
-- 前の版の記録は、どの項目も識別を持たない。1 件でも識別を持つ記録の、番号が抜けた項目は、形のファイルが外れにする
CREATE TABLE 版 AS SELECT NOT EXISTS (SELECT 1 FROM 元の件 WHERE CASE WHEN 型 <> 'object' THEN 1 ELSE json_type(o, '$.識別') IS NOT NULL END) AS 古い;
-- 改行や字下げが違うだけの同じ文を、同じ番号にするため、NFC にして空白をそろえる。材料が同じ項目は、2 件目から、何件目かを材料の末尾に付ける
-- 材料の字は、JavaScript の String(値 ?? '') と同じ字にする。数と真偽は JSON の字のまま、組は [object Object]、配列は中の値を「,」でつなぐ
CREATE TABLE 欄の値 AS SELECT 件.n, 件.i, 件.k, 列.key AS 列, 件.o -> 列.value AS v FROM 元の件 件 JOIN 並び ON 並び.n = 決, json_each(欄) 列;
CREATE TABLE 欄の葉 AS WITH RECURSIVE r(n, i, k, 列, 順, v) AS (SELECT n, i, k, 列, '', v FROM 欄の値
    UNION ALL SELECT n, i, k, 列, 順 || printf('.%09d', e.key), r.v -> e.fullkey FROM r, json_each(iif(json_type(r.v) = 'array', r.v, '[]')) e)
  SELECT n, i, k, 列, 順, CASE ifnull(json_type(v), 'null') WHEN 'null' THEN '' WHEN 'object' THEN '[object Object]' WHEN 'text' THEN v ->> '$' WHEN 'array' THEN '' ELSE v END AS 字 FROM r WHERE ifnull(json_type(v), 'null') <> 'array' OR json_array_length(v) = 0;
CREATE TABLE 欄の字 AS SELECT n, i, k, 列, group_concat(字, ',' ORDER BY 順) AS 字 FROM 欄の葉 GROUP BY n, i, k, 列;
CREATE INDEX 欄の字の索引 ON 欄の字(n, i, k);
CREATE TABLE 材の件 AS SELECT n, i, k, 決, 所, o, 頭, 字, 材, row_number() OVER (PARTITION BY 決, 材 ORDER BY i, k) AS 何 FROM (
    SELECT 件.*, 頭, 字, (SELECT group_concat(そろえ(NFC(x.字)), char(10) ORDER BY x.列) FROM 欄の字 x WHERE x.n = 件.n AND x.i = 件.i AND x.k = 件.k) AS 材 FROM 元の件 件 JOIN 並び ON 並び.n = 決);
-- ハッシュに入れる字。UTF-8 にすると、片方だけのサロゲートは 1 つの U+FFFD になる。材料が同じかは、替えたままの字(違うサロゲートは違う字)で比べる
CREATE TABLE 文の件 AS SELECT n, i, k, (WITH RECURSIVE r(x, c) AS (SELECT 材 || iif(何 > 1, char(10) || 何, ''), 0 UNION ALL SELECT replace(x, q || 符 || q, char(65533)), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1) AS 文 FROM 材の件;
-- SQL の関数へ渡す字は NUL で切れるので、NUL を持つ材料だけは、SHA-256(FIPS 180-4)の先頭 8 バイトをここで計算する。窓は、これから使う 16 語の 16 進
CREATE TABLE 手計算 AS WITH RECURSIVE
  元(文, x, 長) AS (SELECT DISTINCT 文, hex(CAST(replace(文, p, char(0)) AS BLOB)), length(hex(CAST(replace(文, p, char(0)) AS BLOB))) / 2 FROM 文の件, 代わり WHERE instr(文, p)),
  詰(文, x) AS (SELECT 文, x || '80' || hex(zeroblob(((55 - 長) % 64 + 64) % 64)) || printf('%016X', 長 * 8) FROM 元),
  定(K) AS (SELECT '428a2f9871374491b5c0fbcfe9b5dba53956c25b59f111f1923f82a4ab1c5ed5d807aa9812835b01243185be550c7dc372be5d7480deb1fe9bdc06a7c19bf174e49b69c1efbe47860fc19dc6240ca1cc2de92c6f4a7484aa5cb0a9dc76f988da983e5152a831c66db00327c8bf597fc7c6e00bf3d5a7914706ca63511429296727b70a852e1b21384d2c6dfc53380d13650a7354766a0abb81c2c92e92722c85a2bfe8a1a81a664bc24b8b70c76c51a3d192e819d6990624f40e3585106aa07019a4c1161e376c082748774c34b0bcb5391c0cb34ed8aa4a5b9cca4f682e6ff3748f82ee78a5636f84c878148cc7020890befffaa4506cebbef9a3f7c67178f2'),
  算(文, x, 番, t, 窓, a, b, c, d, e, f, g, h, h0, h1, h2, h3, h4, h5, h6, h7) AS (
    SELECT 文, x, 0, 0, substr(x, 1, 128), 1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225, 1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225 FROM 詰
    UNION ALL
    SELECT 文, x, 番, t + 1, substr(窓, 9) || printf('%08X', ((('0x' || substr(窓, 1, 8)) ->> '$') + (('0x' || substr(窓, 73, 8)) ->> '$')
        + ((((((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) | ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295)) - (((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) & ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295))) | ((('0x' || substr(窓, 9, 8)) ->> '$') >> 3)) - (((((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) | ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295)) - (((((('0x' || substr(窓, 9, 8)) ->> '$') >> 7) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 25)) & 4294967295) & ((((('0x' || substr(窓, 9, 8)) ->> '$') >> 18) | ((('0x' || substr(窓, 9, 8)) ->> '$') << 14)) & 4294967295))) & ((('0x' || substr(窓, 9, 8)) ->> '$') >> 3)))
        + ((((((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) | ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295)) - (((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) & ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295))) | ((('0x' || substr(窓, 113, 8)) ->> '$') >> 10)) - (((((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) | ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295)) - (((((('0x' || substr(窓, 113, 8)) ->> '$') >> 17) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 15)) & 4294967295) & ((((('0x' || substr(窓, 113, 8)) ->> '$') >> 19) | ((('0x' || substr(窓, 113, 8)) ->> '$') << 13)) & 4294967295))) & ((('0x' || substr(窓, 113, 8)) ->> '$') >> 10)))) & 4294967295),
      ((h + (((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) | (((e >> 25) | (e << 7)) & 4294967295)) - ((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) & (((e >> 25) | (e << 7)) & 4294967295))) + ((e & f) | (~e & g)) + (('0x' || substr((SELECT K FROM 定), t * 8 + 1, 8)) ->> '$') + (('0x' || substr(窓, 1, 8)) ->> '$'))
        + (((((((a >> 2) | (a << 30)) & 4294967295) | (((a >> 13) | (a << 19)) & 4294967295)) - ((((a >> 2) | (a << 30)) & 4294967295) & (((a >> 13) | (a << 19)) & 4294967295))) | (((a >> 22) | (a << 10)) & 4294967295)) - ((((((a >> 2) | (a << 30)) & 4294967295) | (((a >> 13) | (a << 19)) & 4294967295)) - ((((a >> 2) | (a << 30)) & 4294967295) & (((a >> 13) | (a << 19)) & 4294967295))) & (((a >> 22) | (a << 10)) & 4294967295))) + ((a & b) | (a & c) | (b & c))) & 4294967295, a, b, c,
      (d + (h + (((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) | (((e >> 25) | (e << 7)) & 4294967295)) - ((((((e >> 6) | (e << 26)) & 4294967295) | (((e >> 11) | (e << 21)) & 4294967295)) - ((((e >> 6) | (e << 26)) & 4294967295) & (((e >> 11) | (e << 21)) & 4294967295))) & (((e >> 25) | (e << 7)) & 4294967295))) + ((e & f) | (~e & g)) + (('0x' || substr((SELECT K FROM 定), t * 8 + 1, 8)) ->> '$') + (('0x' || substr(窓, 1, 8)) ->> '$'))) & 4294967295, e, f, g, h0, h1, h2, h3, h4, h5, h6, h7 FROM 算 WHERE t < 64 AND length(窓) = 128
    UNION ALL
    SELECT 文, x, 番 + 1, 0, substr(x, (番 + 1) * 128 + 1, 128), (h0 + a) & 4294967295, (h1 + b) & 4294967295, (h2 + c) & 4294967295, (h3 + d) & 4294967295, (h4 + e) & 4294967295, (h5 + f) & 4294967295, (h6 + g) & 4294967295, (h7 + h) & 4294967295,
      (h0 + a) & 4294967295, (h1 + b) & 4294967295, (h2 + c) & 4294967295, (h3 + d) & 4294967295, (h4 + e) & 4294967295, (h5 + f) & 4294967295, (h6 + g) & 4294967295, (h7 + h) & 4294967295 FROM 算 WHERE t = 64)
  SELECT 文, printf('%08x%08x', h0, h1) AS 値 FROM 算 WHERE t = 0 AND 番 * 128 = length(x);
CREATE TABLE 番号の件 AS SELECT n, i, k, 所, o, 頭 || iif(instr(文, p), (SELECT 値 FROM 手計算 h WHERE h.文 = 文の件.文), substr(sha256(文), 1, 16)) AS 識別, 字 || printf('%03d', iif(決 = 10, row_number() OVER (PARTITION BY 決 ORDER BY i, k), i + 1)) AS 番号
  FROM 材の件 JOIN 文の件 USING (n, i, k), 代わり;
-- 番号を付けられない記録。JavaScript の TypeError の文と、付ける順(n, i, 段, k)で最初の 1 件。record-ids.mjs は投げ、決まり/まとめ.sql/決定の記録の食い違い.sql は食い違いにする
CREATE TABLE 停止 AS SELECT n, i, k, 文 FROM (
  SELECT n, i, k, iif(決 = 10, 1, 0) AS 段, 'Cannot destructure property ''識別'' of ''' || iif(決 = 8, 'r', 'x') || ''' as it is null.' AS 文 FROM 元の件 WHERE 型 = 'null'
  UNION ALL SELECT x.n, x.i, x.k, 2, 'Cannot convert object to primitive value' FROM 欄の葉 x WHERE x.字 = '[object Object]' AND EXISTS (SELECT 1 FROM 欄の値 v WHERE v.n = x.n AND v.i = x.i AND v.k = x.k AND v.列 = x.列 AND iif(x.順 = '', json_type(v.v, '$.toString') IS NOT NULL, instr(v.v, '"toString":')))
  UNION ALL SELECT n, i, k, 3, 'Cannot use ''in'' operator to search for ''採らなかった決まり'' in ' || CASE 型 WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'text' THEN 値 ELSE (SELECT j -> ('$.規則[' || i || ']') FROM 替えた記) END FROM 元の件 WHERE 決 = 8 AND 型 NOT IN ('object', 'array', 'null'))
  ORDER BY n, i, 段, k LIMIT 1;
-- 番号を付けられない記録は、JSON として読めない記録と同じに、この後の確かめに中身を渡さない
DELETE FROM 記 WHERE EXISTS (SELECT 1 FROM 停止);
-- 付いている番号は、JSON の字で比べる(NUL の後ろまで比べる)
CREATE VIEW 番号の外れ(n, i, k, l) AS SELECT n, i, k, 'JSON として読めない(' || (WITH RECURSIVE r(x, c) AS (SELECT replace(文, p, char(0)), 0 FROM 代わり UNION ALL SELECT replace(x, q || 符 || q, char(65533)), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1) || ')' FROM 停止
  UNION ALL SELECT n, i, k, 所 || CASE WHEN o -> '$.識別' IS NOT json_quote(識別) THEN 'の識別が、中身から作った識別 ' || 識別 ELSE 'の番号が、並びの順の番号 ' || 番号 END || ' と違う'
  FROM 番号の件 WHERE NOT EXISTS (SELECT 1 FROM 停止) AND json_type(o, '$.識別') IS NOT NULL AND (o -> '$.識別' IS NOT json_quote(識別) OR (番号 IS NOT NULL AND o -> '$.番号' IS NOT json_quote(番号)));
-- 識別と番号は、項目の先頭に置く。前の版の記録が持たない、Overview の文とトークンの出典の欄「行」は、行が分からないこと(null)で補う
CREATE TABLE 付けた件 AS SELECT n, i, k, '{"識別":"' || 識別 || '"' || ifnull(',"番号":"' || 番号 || '"', '') || iif(残 = '{}', '}', ',' || substr(残, 2)) AS o FROM (
  SELECT n, i, k, 識別, 番号, iif(番号 IS NULL, json_remove(o, '$.識別'), json_remove(o, '$.識別', '$.番号')) AS 残 FROM (
    SELECT n, i, k, 識別, 番号, CASE WHEN 補う AND n = 4 THEN json_insert(o, '$.行', NULL) WHEN 補う AND n = 7 AND json_type(o, '$.出典') = 'object' THEN json_insert(o, '$.出典.行', NULL) ELSE o END AS o FROM 番号の件, (SELECT 古い AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '行を補わない') AS 補う FROM 版)));
CREATE INDEX 付けた件の索引 ON 付けた件(n, i, k);
UPDATE 付けた件 AS r SET o = json_set(o, '$.採らなかった決まり', json((SELECT json_group_array(json(x.o) ORDER BY x.k) FROM 付けた件 x WHERE x.n = 8 AND x.i = r.i AND x.k >= 0))) WHERE n = 8 AND k = -1 AND json_type(o, '$.採らなかった決まり') IS NOT NULL;
CREATE VIEW 付けた並び AS SELECT n, 道, (SELECT json_group_array(json(o) ORDER BY i) FROM 付けた件 x WHERE x.n = 並び.n AND k = -1) AS l FROM 並び WHERE EXISTS (SELECT 1 FROM 付けた件 x WHERE x.n = 並び.n);
CREATE TABLE 付けた記録 AS WITH RECURSIVE 重ね(n, j) AS (SELECT 0, j FROM 替えた記 UNION ALL SELECT 重ね.n + 1, ifnull((SELECT json_replace(重ね.j, 道, json(l)) FROM 付けた並び x WHERE x.n = 重ね.n + 1), 重ね.j) FROM 重ね WHERE 重ね.n < 9) SELECT j FROM 重ね WHERE n = 9;
-- 替えた字を、元の逃がしの字に戻す
CREATE VIEW 戻した記録(j) AS WITH RECURSIVE r(x, c) AS (SELECT replace(j, p, '\u0000'), 0 FROM 付けた記録, 代わり UNION ALL SELECT replace(x, q || 符 || q, '\' || 符), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1;
CREATE VIEW 戻した停止(j) AS WITH RECURSIVE r(x, c) AS (SELECT replace(json_quote(文), p, '\u0000'), 0 FROM 停止, 代わり UNION ALL SELECT replace(x, q || 符 || q, '\' || 符), c + 1 FROM r JOIN 代理 ON 順 = c + 1, 代わり) SELECT x FROM r ORDER BY c DESC LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号を付けた記録', j FROM 戻した記録 WHERE j IS NOT NULL
  UNION ALL SELECT '古い', iif(古い, 'true', 'false') FROM 版
  UNION ALL SELECT '止まる', j FROM 戻した停止 WHERE j IS NOT NULL
  UNION ALL SELECT '番号の外れ', (SELECT json_group_array(l ORDER BY n, i, k) FROM 番号の外れ);
-- ■ 記録の入力.sql
-- 決まり/まとめ.sql/write-record.sql が shared/まとめ.sql/記録.sql を流す前に、確かめる値(今の記録の節に、足す節を続けた記録)と単位を、まとめ.sql/記録.sql の入力の名前で置く
INSERT INTO ファイル
WITH 値行 AS (SELECT
  (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir,
  (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage,
  ifnull((SELECT json_extract(読み解く(全文(s.値 || '/assets/共通のスクリプトの値.json')), '$."工程と元のJSONを受け取る"') FROM 値 s WHERE s.名前 = 'スキルのフォルダ'), 0) AS 工程あり),
今 AS (SELECT *, rtrim(dir, '/') || CASE WHEN 工程あり THEN '/cases/' || stage || '/記録.json' ELSE '/info/記録.json' END AS 先 FROM 値行),
前 AS (SELECT CASE WHEN 工程あり AND json_valid(全文(先)) THEN 全文(先) END AS t FROM 今)
SELECT '元', '', json(CASE
  WHEN t IS NOT NULL AND (json_type(t) IS NOT 'object' OR json_type(t, '$."節"') IS NOT 'array') THEN t
  ELSE json_object('工程', CASE WHEN 工程あり THEN ifnull(json_extract(t, '$."工程"'), stage) ELSE 'なし' END, '節', json((SELECT json_group_array(json(v)) FROM (
    SELECT 0 AS o, j.key AS i, CASE WHEN j.type IN ('object', 'array') THEN j.value ELSE json_quote(j.value) END AS v FROM json_each(ifnull(json_extract(t, '$."節"'), '[]')) j
    UNION ALL SELECT 1, 0, 中身 FROM ファイル WHERE 名前 = '節' ORDER BY o, i)))) END) FROM 今, 前;
INSERT INTO 値 VALUES ('単位', '全体');
-- ■ 記録の形の外れ.sql
-- prepare-e2e-workspace.mjs の、記録を JSON として読めないかと、記録が記録の形に合わないかの合否と、止めるときの文と終了コードを決める
-- 入力(中身): 事実 = {bad: 記録の形の外れの文の並び, 記録: 今の記録, stage: 渡した工程, 道: 今の記録のパス}。記録の初めを確かめるときは bad だけ。今の記録を読めないときは {読めない: true, 道} だけ
-- 理由: 記録の初めは、かっこの中の文(直し方は使わない)。今の記録は、理由と直し方の全文
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE TABLE 引 AS SELECT 中身 AS d, 中身 ->> '$."道"' AS 道, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(中身, '$.bad') WHERE key < 3) AS 文 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 道 || ' を JSON として読めない。', 道 || ' を直すか別の場所に写してから、もう一度依頼する。', 1 FROM 引 WHERE json_type(d, '$."読めない"') IS 'true'
  UNION ALL
  SELECT '', CASE WHEN json_type(d, '$.stage') IS NULL THEN 文 ELSE 道 || ' が記録の形に合わない(' || CASE WHEN ifnull(文, '') <> '' THEN 文 ELSE '欄「工程」が ' || (d ->> '$.stage') || ' でない' END || ')。' END, 道 || ' を直すか別の場所に写してから、もう一度依頼する。', 1 FROM 引
  WHERE json_array_length(d, '$.bad') > 0 OR (json_type(d, '$.stage') IS NOT NULL AND (json_type(d, '$."記録"."工程"') IS NOT 'text' OR d ->> '$."記録"."工程"' <> d ->> '$.stage'));
-- ■ 試しの持ち主.sql
-- 目的: 試しのテストのファイルの持ち主の工程を 1 つに決め、決まらないときの違反と案内の文を持つ。e2e-layout.mjs の tryFileOwner と tryUnknown が judgeSync で読む
-- 入力: 事実 = {名前の工程: 名前が 試し-<工程>-<ID> のときの工程(ほかは null), テスト名の工程: [旧い名前のファイルの中の、ID が同じテスト名の工程]}
-- 出す物: 持ち主 = 名前の工程。ないときは、テスト名の工程が 1 種類ならその工程、ほかは null。案内 = 決まらないときの文(スキルは、このファイルを消さない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '持ち主', json_quote(coalesce(j ->> '$."名前の工程"',
    (SELECT CASE WHEN count(DISTINCT value) = 1 THEN min(value) END FROM json_each(元.j, '$."テスト名の工程"')))) FROM 元
  UNION ALL SELECT '案内', json_quote('試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)');
-- ■ 調査結果の引用の確かめ.sql
-- 画面の見た目の現状調査結果の、古い形の欄、引用の番号の外れ、引用の行の外れを決める。inventory-file.mjs が、judgeSync で動かす
-- データ(調査結果の中身)を渡すと、出す物の 欄(前の版の形が持たない欄の名前)を返す。引用も=1 の値を足すと、出す物の 外れ(引用の番号の外れ)も返す
-- 外れの行(つながりの確かめの外れの行の字の配列)を渡すと、出す物の 見直す(同じ並びで、Shift_JIS でも読んで見直す行は引用の一覧の何番目か、ほかは null)を返す
-- 行(外れの行と同じ並びの配列。見直す行は {引用, 行の文}、ほかは {})を渡すと、出す物の 残る(Shift_JIS で読んでも引用がない行と、見直さない行の番号)と 終了(残る行があれば 1、なければ 0)を返す。引用と行の文は、呼ぶ側が 1 符号単位ずつの 16 進にする
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 票 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = 'データ' AND json_type(中身) = 'object';

-- 前の版の形が持たない欄。番号のない項目は、欄 id と 内容の番号 のどちらかを持たないオブジェクト
CREATE VIEW ファイルの項目(v) AS SELECT CASE e.type WHEN 'object' THEN e.value END FROM 票, json_each(d, '$.調べた範囲.ファイル') e WHERE json_type(d, '$.調べた範囲.ファイル') = 'array';
CREATE VIEW 見た目の項目(v) AS SELECT CASE k.type WHEN 'object' THEN k.value END FROM 票, json_each(d, '$.画面の測定.画面に出た部品') u, json_each(CASE u.type WHEN 'object' THEN u.value ELSE '{}' END, '$.見た目の種類') k
  WHERE json_type(d, '$.画面の測定.画面に出た部品') = 'array' AND json_type(CASE u.type WHEN 'object' THEN u.value ELSE '{}' END, '$.見た目の種類') = 'array';
CREATE TABLE 欄(n INTEGER, 名 TEXT);
INSERT INTO 欄 SELECT 1, '欄「引用の一覧」' FROM 票 WHERE NOT EXISTS (SELECT 1 FROM json_each(d) WHERE key = '引用の一覧');
INSERT INTO 欄 SELECT 2, '「調べた範囲」の「ファイル」の項目の欄「id」か「内容の番号」' WHERE EXISTS (SELECT 1 FROM ファイルの項目 WHERE v IS NOT NULL AND (json_type(v, '$.id') IS NULL OR json_type(v, '$.内容の番号') IS NULL));
INSERT INTO 欄 SELECT 3, '「画面に出た部品」の「見た目の種類」の項目の欄「id」か「内容の番号」' WHERE EXISTS (SELECT 1 FROM 見た目の項目 WHERE v IS NOT NULL AND (json_type(v, '$.id') IS NULL OR json_type(v, '$.内容の番号') IS NULL));

-- 引用を指す場所を、引用の一覧の並びを決める順(値、CSS の変数、部品、外部の読み込み、保留、画面の利用者の根拠)で並べる
CREATE TABLE 対象 AS SELECT d FROM 票 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '引用も');
CREATE TABLE 場所(o TEXT, 保留 INTEGER);
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.値') k, json_each(k.value) e, json_each(e.value, '$.出現') p ORDER BY k.id, e.key, p.key;
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.CSS変数') p ORDER BY p.key;
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.部品') e, json_each(e.value, '$.出現') p ORDER BY e.key, p.key;
INSERT INTO 場所 SELECT p.value, 0 FROM 対象, json_each(d, '$.外部.読み込み') p ORDER BY p.key;
INSERT INTO 場所 SELECT p.value, 1 FROM 対象, json_each(d, '$.保留') p ORDER BY p.key;
INSERT INTO 場所 SELECT json_extract(p.value, '$.利用者.根拠'), 0 FROM 対象, json_each(d, '$.画面の測定.測った画面') p WHERE json_type(p.value, '$.利用者.根拠') = 'object' ORDER BY p.key;
CREATE TABLE 引用 AS SELECT key AS k, value ->> '$.id' AS id, value ->> '$.ファイル' AS f, value ->> '$.行' AS l FROM 対象, json_each(d, '$.引用の一覧');
-- 同じ id が 2 件以上あるときは、後の 1 件を引く
CREATE TABLE 引く AS SELECT id, f, l, max(k) AS k FROM 引用 GROUP BY id;
CREATE TABLE 指し AS SELECT s.rowid AS n, i.key AS i, i.value AS id, q.k IS NULL AS ない, q.f, q.l FROM 場所 s, json_each(s.o, '$.引用の番号') i LEFT JOIN 引く q ON q.id = i.value;
CREATE VIEW 番号の外れ(n, 文) AS SELECT s.rowid, '引用の番号 ' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(s.o, '$.引用の番号')), '') || CASE
  WHEN EXISTS (SELECT 1 FROM 指し x WHERE x.n = s.rowid AND x.ない) THEN ' が、引用の一覧の id にない'
  WHEN EXISTS (SELECT 1 FROM 指し a JOIN 指し b ON b.n = a.n AND b.i = a.i - 1, 指し z ON z.n = a.n AND z.i = 0 WHERE a.n = s.rowid AND (a.f IS NOT z.f OR a.l <= b.l)) THEN ' が、同じファイルの行の順に並ばない'
  WHEN s.保留 AND EXISTS (SELECT 1 FROM 指し z WHERE z.n = s.rowid AND z.i = 0 AND (z.f IS NOT s.o ->> '$.ファイル' OR z.l IS NOT s.o ->> '$.行')) THEN ' のファイルと行が、保留 ' || ifnull(s.o ->> '$.何が', 'undefined') || ' のファイルと行と違う'
END FROM 場所 s;
CREATE TABLE 外(g INTEGER, n INTEGER, 文 TEXT);
INSERT INTO 外 SELECT 1, n, 文 FROM 番号の外れ WHERE 文 IS NOT NULL;
INSERT INTO 外 SELECT 2, min(k), '引用の一覧の ' || id || ' を、どの項目も指さない' FROM 引用 WHERE id NOT IN (SELECT id FROM 指し) GROUP BY id;
INSERT INTO 外 SELECT 3, 0, '引用の一覧の id が重なる' WHERE (SELECT count(*) <> count(DISTINCT id) FROM 引用);

-- つながりの確かめの外れの行のうち、「/引用の一覧/<何番目か>/引用: 」で始まる行だけを見直す
CREATE VIEW 見直す(n, i) AS SELECT e.key, CASE WHEN e.value REGEXP '^/引用の一覧/[0-9]+/引用: ' THEN CAST(substr(e.value, length('/引用の一覧/') + 1) AS INTEGER) END
  FROM ファイル, json_each(中身) e WHERE 名前 = '外れの行';

-- つながりの確かめは UTF-8 だけを読むので、引用がないとした行を、呼ぶ側が Shift_JIS でも読んだ行の文で見直す
CREATE VIEW 残る(n) AS SELECT e.key FROM ファイル, json_each(中身) e WHERE 名前 = '行' AND (e.value ->> '$.行の文' IS NULL OR (e.value ->> '$.引用' <> '' AND instr(e.value ->> '$.行の文', e.value ->> '$.引用') = 0));

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '欄', json_group_array(名 ORDER BY n) FROM 欄
  UNION ALL SELECT '外れ', json_group_array(文 ORDER BY g, n) FROM 外
  UNION ALL SELECT '残る', json_group_array(n ORDER BY n) FROM 残る
  UNION ALL SELECT '終了', EXISTS (SELECT 1 FROM 残る)
  UNION ALL SELECT '見直す', json_group_array(i ORDER BY n) FROM 見直す;
-- ■ 調査結果の読み書きの止まり.sql
-- 目的: 画面の見た目の現状調査結果.json を読み書きするときに止めるかと、止める理由、種類、次にすること、呼んだスクリプトの終了コードを決める。inventory-file.mjs の oldFormStop、readInventory、writeInventory が流す
-- 入力: 材料(中身 = { 段, 道, 作り直し(次にすることの字), コード(形の確かめの終了コード), 読めた(古い形のとき。偽なら止めず、形の段が読めない理由を出す), 呼び元(読むスクリプトの名前。ないこともある), 行 })
--   段 が 古い形 のときの 行 はない欄の名前、形 と 書いた のときは形の確かめの外れの行、引用 のときは引用の番号の外れ(理由に並べるのは、古い形のほかは頭の 3 件)
-- 出すもの: 問題。場所 は止まりの種類(read、old、shape)、直し方 は次にすること、終了 は呼んだスクリプトの終了コード(呼び元 が 測定の事実 なら 1、ほかは 2)。止めないときは 0 行
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."道"' AS 道, 中身 ->> '$."作り直し"' AS 作り直し, 中身 ->> '$."コード"' AS コード, 中身 ->> '$."読めた"' AS 読めた,
  (SELECT count(*) FROM json_each(中身, '$."行"')) AS 数,
  (SELECT group_concat(coalesce(value, ''), 'と、' ORDER BY key) FROM json_each(中身, '$."行"')) AS 欄,
  coalesce((SELECT group_concat(coalesce(value, ''), '、' ORDER BY key) FROM json_each(中身, '$."行"') WHERE key < 3), '') AS 頭
  FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 止まり(場所, 理由, 直し方) AS
  SELECT 'old', 道 || ' は、古い形の画面の見た目の現状調査結果である(' || 欄 || 'がない)。', 作り直し FROM 材 WHERE 段 = '古い形' AND 読めた IS NOT 0 AND 数 > 0
  UNION ALL SELECT 'read', 道 || ' を確かめられない(' || 頭 || ')。', 作り直し FROM 材 WHERE 段 = '形' AND コード = 2
  UNION ALL SELECT 'shape', 道 || ' が形のファイルに合わない(' || 頭 || ')。', 作り直し FROM 材 WHERE 段 = '形' AND コード NOT IN (0, 2)
  UNION ALL SELECT 'shape', 道 || ' の引用の番号が、引用の一覧と合わない(' || 頭 || ')。', 作り直し FROM 材 WHERE 段 = '引用' AND 数 > 0
  UNION ALL SELECT CASE コード WHEN 2 THEN 'read' ELSE 'shape' END, '書いた ' || 道 || ' が形のファイルに合わない(' || 頭 || ')。',
    CASE WHEN コード = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE '外れの行が挙げる欄の値を、その値の元の JSON で直してから、もう一度実行する。' END
    FROM 材 WHERE 段 = '書いた' AND コード <> 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, iif((SELECT 中身 ->> '$."呼び元"' FROM ファイル WHERE 名前 = '材料') IS '測定の事実', 1, 2) FROM 止まり;
-- ■ 調査結果を読む.sql
-- 目的: 画面の見た目の現状調査結果.json を、古い形か、形のファイルに合うか、引用の番号が引用の一覧と合うか、引用がプロジェクトのファイルのその行にあるかで確かめ、引用の文を元の場所に戻した形にする
-- 使い方: 決まりの「-- 先に:」で読む。値 調査結果(JSON の道。ないときは、値 元 か 結果 のフォルダの 画面の見た目の現状調査結果.json)、プロジェクト(引用の基準のフォルダ。ないか空のときは、引用を確かめない)、スキルのフォルダ(references/ の形のファイルを読む)
-- 出すもの: 1 行の表「調査」。中身(JSON。読めないときは NULL)、古い形({reason, next} か NULL)、形({code, lines}。古い形のときは NULL)、番号の外れと引用の外れ(文の配列)、戻した形(古いか、形か番号に外れるときは NULL)。止めるかは、読む側の決まりが決める
CREATE TABLE 調査の引 AS SELECT 道, 案件, スキル, 読み解く(全文(道)) j FROM (SELECT ifnull(max(iif(名前 = '調査結果', 値, NULL)), 道(ifnull(max(iif(名前 = '元', 値, NULL)), max(iif(名前 = '結果', nullif(値, ''), NULL))), '画面の見た目の現状調査結果.json')) 道, max(iif(名前 = 'プロジェクト', 値, NULL)) 案件, max(iif(名前 = 'スキルのフォルダ', 値, NULL)) スキル FROM 値);
CREATE TABLE 調査の古 AS SELECT group_concat(t, 'と、' ORDER BY i) 欠 FROM (
  SELECT 1 i, '欄「引用の一覧」' t FROM 調査の引 WHERE json_type(j) = 'object' AND json_type(j, '$.引用の一覧') IS NULL
  UNION ALL SELECT 2, '「調べた範囲」の「ファイル」の項目の欄「id」か「内容の番号」' FROM 調査の引 WHERE json_type(j) = 'object' AND json_type(j, '$.調べた範囲.ファイル') = 'array' AND EXISTS(SELECT 1 FROM json_each(j, '$.調べた範囲.ファイル') x WHERE x.type = 'object' AND (json_type(x.value, '$.id') IS NULL OR json_type(x.value, '$.内容の番号') IS NULL))
  UNION ALL SELECT 3, '「画面に出た部品」の「見た目の種類」の項目の欄「id」か「内容の番号」' FROM 調査の引 WHERE json_type(j) = 'object' AND json_type(j, '$.画面の測定.画面に出た部品') = 'array' AND EXISTS(SELECT 1 FROM json_each(j, '$.画面の測定.画面に出た部品') u, json_each(iif(u.type = 'object' AND json_type(u.value, '$.見た目の種類') = 'array', u.value -> '見た目の種類', '[]')) x WHERE x.type = 'object' AND (json_type(x.value, '$.id') IS NULL OR json_type(x.value, '$.内容の番号') IS NULL)));
CREATE TABLE 調査の形 AS SELECT CASE WHEN (SELECT 欠 FROM 調査の古) IS NULL AND ifnull(道, '') <> '' THEN 形の外れ(スキル || '/references/画面の見た目の現状調査結果.schema.json', 道) END 形 FROM 調査の引;
CREATE TABLE 調査の良 AS SELECT j FROM 調査の引, 調査の形 WHERE 形 ->> 'code' = 0;
-- 引用を番号で指す場所。引用の一覧の並びは、この順(値、CSS の変数、部品、外の読み込み、保留、測った画面の利用者の根拠)で決まる
CREATE TABLE 調査の所(番 INTEGER PRIMARY KEY, 類 INTEGER, a, b INTEGER, c INTEGER, o TEXT);
INSERT INTO 調査の所(類, a, b, c, o) SELECT 1, k.key, e.key, x.key, x.value FROM 調査の良, json_each(j, '$.値') k, json_each(k.value) e, json_each(e.value, '$.出現') x ORDER BY k.id, e.key, x.key;
INSERT INTO 調査の所(類, b, o) SELECT 2, x.key, x.value FROM 調査の良, json_each(j, '$.CSS変数') x ORDER BY x.key;
INSERT INTO 調査の所(類, b, c, o) SELECT 3, e.key, x.key, x.value FROM 調査の良, json_each(j, '$.部品') e, json_each(e.value, '$.出現') x ORDER BY e.key, x.key;
INSERT INTO 調査の所(類, b, o) SELECT 4, x.key, x.value FROM 調査の良, json_each(j, '$.外部.読み込み') x ORDER BY x.key;
INSERT INTO 調査の所(類, b, o) SELECT 5, x.key, x.value FROM 調査の良, json_each(j, '$.保留') x ORDER BY x.key;
INSERT INTO 調査の所(類, b, o) SELECT 6, x.key, x.value -> '$.利用者.根拠' FROM 調査の良, json_each(j, '$.画面の測定.測った画面') x WHERE json_type(x.value, '$.利用者.根拠') = 'object' ORDER BY x.key;
CREATE TABLE 調査の引用 AS SELECT id, f, n, q, min(k) OVER (PARTITION BY id) 初 FROM (SELECT key k, value ->> 'id' id, value ->> 'ファイル' f, value ->> '行' n, value ->> '引用' q, row_number() OVER (PARTITION BY value ->> 'id' ORDER BY key DESC) 後 FROM 調査の良, json_each(j, '$.引用の一覧')) WHERE 後 = 1;
UPDATE 調査の引用 SET 初 = (SELECT min(x.key) FROM 調査の良, json_each(j, '$.引用の一覧') x WHERE x.value ->> 'id' = 調査の引用.id) WHERE (SELECT count(*) FROM 調査の引用) < (SELECT json_array_length(j, '$.引用の一覧') FROM 調査の良);
CREATE UNIQUE INDEX 調査の引用の鍵 ON 調査の引用(id);
CREATE TABLE 調査の指 AS SELECT 番, i.key k, i.value id, f, n, q, first_value(f) OVER w 初f, first_value(n) OVER w 初n, lag(n) OVER w 前n FROM 調査の所, json_each(o, '$.引用の番号') i LEFT JOIN 調査の引用 u ON u.id = i.value WINDOW w AS (PARTITION BY 番 ORDER BY i.key);
CREATE INDEX 調査の指の鍵 ON 調査の指(番);
CREATE INDEX 調査の指の番号 ON 調査の指(id);
CREATE TABLE 調査の番外 AS SELECT 0 a, 番 b, '引用の番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(o, '$.引用の番号')) || 訳 t FROM (SELECT 番, o, CASE
    WHEN EXISTS(SELECT 1 FROM 調査の指 x WHERE x.番 = s.番 AND f IS NULL) THEN ' が、引用の一覧の id にない'
    WHEN EXISTS(SELECT 1 FROM 調査の指 x WHERE x.番 = s.番 AND k > 0 AND (f <> 初f OR n <= 前n)) THEN ' が、同じファイルの行の順に並ばない'
    WHEN 類 = 5 AND EXISTS(SELECT 1 FROM 調査の指 x WHERE x.番 = s.番 AND k = 0 AND (f <> o ->> 'ファイル' OR n <> o ->> '行')) THEN ' のファイルと行が、保留 ' || (o ->> '何が') || ' のファイルと行と違う' END 訳 FROM 調査の所 s) WHERE 訳 IS NOT NULL
  UNION ALL SELECT 1, 初, '引用の一覧の ' || id || ' を、どの項目も指さない' FROM 調査の引用 WHERE id NOT IN (SELECT id FROM 調査の指)
  UNION ALL SELECT 2, 0, '引用の一覧の id が重なる' FROM 調査の良 WHERE json_array_length(j, '$.引用の一覧') <> (SELECT count(*) FROM 調査の引用);
-- 引用がその行にあるか。空白の並びは 1 つにそろえて比べる。UTF-8 で外れた引用は、調べるスキルと同じく、Shift_JIS でも読んで見直す
CREATE TABLE 調査の引外 AS SELECT i, f, n, q, 種 FROM (SELECT *, CASE WHEN そろえ(q) = '' THEN 3 WHEN 全文(p) IS NULL THEN 4 WHEN n > 行の数(p) THEN 5 WHEN instr(そろえ(行の文(p, n)), そろえ(q)) = 0 THEN 6 END 種
  FROM (SELECT x.key i, x.value ->> 'ファイル' f, x.value ->> '行' n, x.value ->> '引用' q, CASE WHEN substr(x.value ->> 'ファイル', 1, 1) = '/' THEN x.value ->> 'ファイル' WHEN substr(つなぐ(案件, x.value ->> 'ファイル') || '/', 1, length(解く(案件)) + 1) = 解く(案件) || '/' THEN つなぐ(案件, x.value ->> 'ファイル') ELSE '' END p FROM 調査の良, 調査の引, json_each(調査の良.j, '$.引用の一覧') x WHERE ifnull(案件, '') <> '')) WHERE 種 IS NOT NULL;
CREATE TABLE 調査の別読み AS SELECT f, 分ける(字コードの全文(つなぐ(案件, f)), '\r?\n') t FROM (SELECT DISTINCT f FROM 調査の引外 WHERE 種 IN (3, 6)), 調査の引;
DELETE FROM 調査の引外 WHERE 種 IN (3, 6) AND instr((SELECT ifnull(t ->> (n - 1), '') FROM 調査の別読み y WHERE y.f = 調査の引外.f), q) > 0;
-- 引用の文を、番号が指す行から元の場所に戻す。間の行がないときは、空の行を入れる
CREATE TABLE 調査の戻 AS SELECT 番, 類, a, b, c, CASE WHEN f IS NULL THEN json_set(json_remove(o, '$.引用の番号'), '$.引用', '') ELSE json_set(json_remove(o, '$.引用の番号'), '$.ファイル', f, '$.行', n, '$.引用', t) END v
  FROM 調査の所 s LEFT JOIN (SELECT 番, max(初f) f, max(初n) n, group_concat(ifnull(replace(hex(zeroblob(n - 前n)), '00', char(10)), '') || q, '' ORDER BY k) t FROM 調査の指 GROUP BY 番) USING (番) WHERE NOT EXISTS(SELECT 1 FROM 調査の番外);
CREATE INDEX 調査の戻の鍵 ON 調査の戻(類, a, b);
CREATE TABLE 調査 AS SELECT 道, 調査の引.j 中身,
  (SELECT json_object('reason', iif(substr(スキル, 1, 1) = '/', 道, replace(道, char(92), '/')) || ' は、古い形の画面の見た目の現状調査結果である(' || 欠 || 'がない)。', 'next', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。') FROM 調査の古 WHERE 欠 IS NOT NULL) 古い形,
  形, (SELECT json_group_array(t ORDER BY a, b) FROM 調査の番外) 番号の外れ,
  (SELECT json_group_array('/引用の一覧/' || i || '/' || CASE 種 WHEN 3 THEN '引用: 引用の欄がないか、空。直し方: 行にある文を書く' WHEN 4 THEN 'ファイル: ファイル ' || f || ' がない。直し方: パスを直す' WHEN 5 THEN '行: ' || f || ' は ' || CAST(行の数(iif(substr(f, 1, 1) = '/', f, つなぐ(案件, f))) AS INTEGER) || ' 行で、' || n || ' 行がない。直し方: 行の番号を直す' ELSE '引用: ' || f || ' の ' || n || ' 行に引用がない。直し方: 行の番号か引用を直す' END ORDER BY i) FROM 調査の引外) 引用の外れ,
  (SELECT json_set(json_remove(j, '$.引用の一覧'),
      '$.値', json((SELECT json_group_object(key, json(w) ORDER BY id) FROM (SELECT k.key, k.id, (SELECT json_group_array(json_set(e.value, '$.出現', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 t WHERE 類 = 1 AND a = k.key AND b = e.key))) ORDER BY e.key) FROM json_each(k.value) e) w FROM json_each(j, '$.値') k))),
      '$.CSS変数', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 WHERE 類 = 2)),
      '$.部品', json((SELECT json_group_array(json_set(e.value, '$.出現', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 t WHERE 類 = 3 AND a IS NULL AND b = e.key))) ORDER BY e.key) FROM json_each(j, '$.部品') e)),
      '$.外部.読み込み', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 WHERE 類 = 4)),
      '$.保留', json((SELECT json_group_array(json(v) ORDER BY 番) FROM 調査の戻 WHERE 類 = 5))) FROM 調査の良 WHERE NOT EXISTS(SELECT 1 FROM 調査の番外)) 戻した形 FROM 調査の引, 調査の形;
UPDATE 調査 SET 戻した形 = json_set(戻した形, '$.画面の測定.測った画面', json((SELECT json_group_array(iif(v IS NULL, json(e.value), json_set(e.value, '$.利用者.根拠', json(v))) ORDER BY e.key) FROM json_each(戻した形, '$.画面の測定.測った画面') e LEFT JOIN 調査の戻 ON 類 = 6 AND b = e.key))) WHERE json_type(戻した形, '$.画面の測定.測った画面') = 'array';
-- ■ 返事の事実.sql
-- 目的: 返事の文を 決まり/まとめ.sql/返事を読む.sql に渡し、直す番号(重なりを除く)、直さない番号と理由、案、値を、決まり/まとめ.sql/承認を選ぶ.sql の got と同じ形にそろえる
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/まとめ.sql/返事の事実.sql", "渡す": {"reply": <返事の全文>, "version": <一覧の版>}}
-- 出力: got は 決まり/まとめ.sql/返事を読む.sql の 答え の fix(番号の配列)、skip([番号, 理由] の配列)、plans と values(番号の字ごとの値)を持つ
-- NUL は SQL の字の終わりになるので、JSON の字のまま、文にない私用領域の字に替えて渡し、答えの中で戻す。\\ は先に別の字に避け、\u0000 の字そのものを替えない
CREATE TABLE 入 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'reply') AS 文, ifnull((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'version'), '') AS 版;
CREATE TABLE 空き AS WITH RECURSIVE c(n, k) AS (SELECT 57344, 0 UNION ALL SELECT n + 1, k + (instr((SELECT 文 FROM 入), char(n)) = 0) FROM c WHERE k < 2 AND n < 63743)
  SELECT char(n - 1) AS 字, k FROM c WHERE k > 0;
CREATE TABLE 替え AS SELECT (SELECT 字 FROM 空き WHERE k = 1 LIMIT 1) AS 避け, (SELECT 字 FROM 空き WHERE k = 2 LIMIT 1) AS nul;
CREATE TABLE 答 AS SELECT replace(決まりの結果(道(道(スキルのフォルダ(), '..'), '共通/scripts/決まり/まとめ.sql/返事を読む.sql'),
    json_object('返事', json_object('中身', json_object('文', json(replace(replace(replace(文, '\\', 避け), '\u0000', nul), 避け, '\\')), '版', 版))), NULL) -> '$."出す物"."答え"', nul, '\u0000') AS j
  FROM 入, 替え;
CREATE TABLE 直す AS SELECT e.value AS n, min(e.key) AS o FROM 答, json_each(答.j, '$.fix') e GROUP BY e.value;
-- 同じ番号の直さない指定は、理由は後ろ、並びは初めの位置
CREATE TABLE 直さない AS SELECT key AS o, value -> '$[0]' AS n, value AS 件 FROM 答, json_each(答.j, '$.skip');
CREATE VIEW 直さない1 AS SELECT min(o) AS o, (SELECT 件 FROM 直さない b WHERE b.n = a.n ORDER BY o DESC LIMIT 1) AS 件 FROM 直さない a GROUP BY n;
CREATE VIEW 欄(名, n, x) AS SELECT f.value, p.value ->> '$[0]', p.value -> '$[1]' FROM 答, json_each(json_array('plans', 'values')) f, json_each(答.j, '$.' || f.value) p
  WHERE p.key = (SELECT max(q.key) FROM json_each(答.j, '$.' || f.value) q WHERE q.value ->> '$[0]' IS p.value ->> '$[0]');
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'got', json_set(j,
  '$.fix', json((SELECT json_group_array(n ORDER BY o) FROM 直す)),
  '$.skip', json((SELECT json_group_array(json(件) ORDER BY o) FROM 直さない1)),
  '$.plans', json((SELECT json_group_object(n, json(x)) FROM 欄 WHERE 名 = 'plans')),
  '$.values', json((SELECT json_group_object(n, json(x)) FROM 欄 WHERE 名 = 'values'))) FROM 答;
-- ■ 返事の外れ.sql
-- 選ぶ画面の返事の外れ(直さない理由、値、案の番号、一覧にない番号)を決める。parse-reply.js の parseAnswer が、judgeSync で動かす
-- 返事(中身)は {items, fix: [{n, 字, 頼んだ(番号を書いて頼んだか)}], skip: [{n, 字, 理由}], 値: {番号の字: 値}, 案: {番号の字: 値がある番号の案}, 案の組: [{番号, 案, 直す}], 先の外れ(読み取りで出た外れの数)}
-- 出す物の bad は足す外れの文の並び、unknown は一覧にない番号の並び
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 返 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '返事';
-- 同じ番号の指摘が 2 件あるときは、後の 1 件を引く
CREATE TABLE 指摘 AS SELECT number, needs_value, decision_needed, options, max(k) AS k FROM (
  SELECT e.key AS k, e.value ->> '$.number' AS number, e.value ->> '$.needs_value' AS needs_value, json_type(e.value, '$.decision_needed') = 'true' AS decision_needed, e.value ->> '$.options' AS options FROM 返, json_each(f, '$.items') e) GROUP BY number;
CREATE INDEX i_指摘 ON 指摘(number);
CREATE VIEW 直す(i, n, 字, 頼んだ) AS SELECT e.key, e.value ->> '$.n', e.value ->> '$."字"', e.value ->> '$."頼んだ"' FROM 返, json_each(f, '$.fix') e;
CREATE VIEW 直さない(i, n, 字, 理由) AS SELECT e.key, e.value ->> '$.n', e.value ->> '$."字"', e.value ->> '$."理由"' FROM 返, json_each(f, '$.skip') e;
CREATE TABLE 値の表 AS SELECT e.key AS 字, e.value AS v FROM 返, json_each(f, '$."値"') e;
CREATE TABLE 案の表 AS SELECT e.key AS 字 FROM 返, json_each(f, '$."案"') e;
CREATE TABLE 先(段, i, 文);
INSERT INTO 先 SELECT 1, i, 字 || ' は直さない理由が要る(「' || 字 || ' は直さない(理由)」の形)' FROM 直さない WHERE 理由 = '';
INSERT INTO 先 SELECT 2, x.i, CASE
  WHEN p.needs_value = '手' AND x.頼んだ THEN x.字 || ' は、値の決まらない箇所を手で直す指摘なので、番号で頼めない'
  WHEN p.needs_value = '値' AND v.字 IS NULL THEN x.字 || ' は値が要る指摘なので、「' || x.字 || ' は (値) で直して」の形で値を添える'
  WHEN ifnull(p.needs_value, '') = '' AND v.字 IS NOT NULL THEN x.字 || ' は値が要らない指摘なので、値を指定できない'
  WHEN v.v < 1 THEN x.字 || ' の値は 1 以上の整数にする' END AS 文
  FROM 直す x JOIN 指摘 p ON p.number = x.n LEFT JOIN 値の表 v ON v.字 = x.字;
DELETE FROM 先 WHERE 文 IS NULL;
INSERT INTO 先 SELECT 3, 0, '直す指摘がない。値が要る指摘は「' || n || ' は (値) で直して」の形で値を添える'
  FROM 返, (SELECT e.value ->> '$.number' AS n FROM 返, json_each(f, '$.items') e WHERE e.value ->> '$.needs_value' = '値' ORDER BY e.key LIMIT 1)
  WHERE json_array_length(f, '$.fix') = 0 AND json_array_length(f, '$.skip') = 0 AND f ->> '$."先の外れ"' = 0 AND NOT EXISTS (SELECT 1 FROM 先);
INSERT INTO 先 SELECT 4, x.i, x.字 || ' は、決めてもらう指摘なので、案の番号か「勧める案で」が要る'
  FROM 直す x JOIN 指摘 p ON p.number = x.n WHERE p.decision_needed AND x.字 NOT IN (SELECT 字 FROM 案の表);
CREATE VIEW 案の組(i, n, 字, 案, 直す) AS SELECT e.key, e.value ->> '$.n', e.value ->> '$."番号"', e.value ->> '$."案"', e.value ->> '$."直す"' FROM 返, json_each(f, '$."案の組"') e;
INSERT INTO 先 SELECT 5, a.i, a.字 || ' は案 ' || a.案 FROM 案の組 a JOIN 指摘 p ON p.number = a.n
  WHERE a.直す AND (ifnull(p.decision_needed, 0) = 0 OR CAST(a.案 AS REAL) < 1 OR CAST(a.案 AS REAL) > p.options);
CREATE VIEW 番号(n) AS SELECT n FROM 直す UNION SELECT n FROM 直さない UNION SELECT n FROM 案の組;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'bad', json_group_array(文 ORDER BY 段, i) FROM 先
  UNION ALL SELECT 'unknown', json_group_array(n ORDER BY n) FROM 番号 WHERE n NOT IN (SELECT number FROM 指摘);
-- ■ 返事を読む.sql
-- 選ぶ画面の返事の文から、直す番号、直さない番号と理由、案、値、「全部」と「勧める案で」の指定、読めない文を取り出す。parse-reply.js の collectAnswer が、judgeSync で動かす
-- 返事(中身)は {文: 返事の全文, 版: 今の一覧の版か空の字}。出す物の 答え は {fix: [番号], skip: [[番号, 理由]], plans: [[番号の字, 案]], values: [[番号の字, 値]], all, useRec, allPlan, bad: [文], stale}。並びは読んだ順
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 ->> '$."文"' AS 文, 中身 ->> '$."版"' AS 版 FROM ファイル WHERE 名前 = '返事';

-- 頭の行(結果のフォルダの行、画面のパスの行、一覧の版の行)を、行ごとに除く。パスと版の数字を番号として読まないため
CREATE TABLE 行1 AS SELECT e.key AS i, 分ける(e.value, '^(\s*["''`「]?(?:\/|\\\\|[A-Za-z]:[\\/]|~\/|\.{1,2}\/|[^\s、。()\d][^\s、。()]*\/).*?の(?:指摘|崩れ)を直して(?:。|$))') AS a
  FROM 元, json_each(分ける(replace(NFKC(CASE WHEN substr(文, 1, 1) = char(65279) THEN substr(文, 2) ELSE 文 END), char(13), ''), '\n')) e;
CREATE TABLE 行2 AS SELECT i, a ->> '$[1]' AS 頭, 分ける(CASE WHEN regexp('^\s*画面のパス\s*:.*$', s) THEN '' ELSE s END, '^\s*一覧の版\s*:\s*([^\s。、]*)。?') AS a
  FROM (SELECT i, a, CASE json_array_length(a) WHEN 1 THEN a ->> '$[0]' ELSE ifnull(a ->> '$[2]', '') END AS s FROM 行1);
CREATE TABLE 行 AS SELECT i, 頭, a ->> '$[1]' AS 版, CASE json_array_length(a) WHEN 1 THEN a ->> '$[0]' ELSE ifnull(a ->> '$[2]', '') END AS s FROM 行2;
CREATE TABLE 古い AS SELECT i, r.版 FROM 行 r, 元 WHERE r.版 IS NOT NULL AND NOT (regexp('^[0-9a-f]{12,64}$', r.版) AND substr(元.版, 1, length(r.版)) = r.版);
DELETE FROM 行 WHERE EXISTS (SELECT 1 FROM 古い);
CREATE TABLE 外れ(段, i, j, 文);
INSERT INTO 外れ SELECT 1, i, 0, 刈る(頭) || '(番号は、パスの行と分けて「1、3 を直して」の形で書く)' FROM 行
  WHERE regexp('の\s*\d[\d\s、,~〜-]*番?\s*の(?:指摘|崩れ)を直して', 頭) AND NOT EXISTS (SELECT 1 FROM 行 WHERE 版 IS NOT NULL);

-- 丸括弧の深さを、行ごとの差(和)と一番低い所(底)で持ち、理由が何行かに続くかを決める
CREATE TABLE 深 AS SELECT i, s, regexp('直さない\s*\(', s) AS 開く, regexp('^\s*\d[\d\s、,~〜-]*(?:を?\s*直|は?\s*案|は\s*(?:直さない|\d+\s*(?:文字)?\s*で))', s) AS 指示,
  ifnull((SELECT sum(iif(value = '(', 1, -1)) FROM json_each(全部の語('[()]', s))), 0) AS 和,
  min(0, ifnull((SELECT min(w) FROM (SELECT sum(iif(value = '(', 1, -1)) OVER (ORDER BY key) AS w FROM json_each(全部の語('[()]', s)))), 0)) AS 底,
  分ける(s, '^([^()]*直さない)\s*\((.*)\)\s*。?\s*$') AS m FROM 行;
CREATE UNIQUE INDEX i_深 ON 深(i);
-- 型は、前から続いていない行の扱い。足(文に分ける)、理(行の最後の「)」までが理由)、崩(終わりが決まらない)、開(次の行へ続く)。閉は、理由が閉じないまま次の指示が来た文
CREATE TABLE 行の型 AS SELECT *, 和 - 底 AS 次, CASE WHEN 開く AND (和 - 底 > 0 OR 底 < 0) AND json_array_length(m) > 1 THEN iif(regexp('\)\s*[。、]|直さない\s*\(', m ->> '$[2]'), '崩', '理') WHEN 和 - 底 > 0 THEN '開' ELSE '足' END AS 型 FROM 深;
CREATE UNIQUE INDEX i_行の型 ON 行の型(i);
CREATE TABLE 流れ AS WITH RECURSIVE f(i, 開, d, 閉, 種, 文, 理由) AS (
  SELECT -1, '', 0, NULL, NULL, NULL, NULL UNION ALL
  SELECT p.i, CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN iif((p.和 + max(f.d, -p.底)) > 0, f.開 || char(10) || p.s, '') WHEN p.型 = '開' THEN p.s ELSE '' END,
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN (p.和 + max(f.d, -p.底)) WHEN p.型 = '開' THEN p.次 ELSE 0 END, iif(f.開 <> '' AND NOT (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))), f.開, NULL),
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN iif((p.和 + max(f.d, -p.底)) = 0, '足', NULL) WHEN p.型 = '開' THEN NULL ELSE p.型 END,
    CASE WHEN (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) THEN f.開 || char(10) || p.s WHEN p.型 = '理' THEN p.m ->> '$[1]' ELSE p.s END, CASE WHEN NOT (f.開 <> '' AND NOT (p.指示 AND regexp('直さない\s*\(', f.開))) AND p.型 = '理' THEN 刈る(p.m ->> '$[2]') END
  FROM f JOIN 行の型 p ON p.i = f.i + 1) SELECT * FROM f;
CREATE TABLE 出(i, 種, 文, 理由);
INSERT INTO 出 SELECT i, 種, 文, 理由 FROM 流れ WHERE 種 IS NOT NULL;
INSERT INTO 出 SELECT i + 0.5, iif(regexp('直さない\s*\(', 開), '崩', '足'), 開, NULL FROM (SELECT * FROM 流れ ORDER BY i DESC LIMIT 1) WHERE 開 <> '';
INSERT INTO 出 SELECT i - 0.5, '崩', 閉, NULL FROM 流れ WHERE 閉 IS NOT NULL;
INSERT INTO 外れ SELECT 2, i, 0, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(刈る(文), '\s+'))) || '(理由の丸括弧の対が合わない。理由の中の丸括弧を「」に替える)' FROM 出 WHERE 種 = '崩';

-- 「。」と改行で文に分ける(丸括弧の中では切らない)
CREATE TABLE 文章(段, id, s, 理由);
INSERT INTO 文章 WITH t AS (SELECT o.i, o.種, o.理由, e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (PARTITION BY o.i ORDER BY e.key) AS w
    FROM 出 o, json_each(全部の語('[()。\n]|[^()。\n]+', o.文)) e WHERE o.種 <> '崩'),
  u AS (SELECT *, w - min(0, min(w) OVER (PARTITION BY i ORDER BY k)) AS d FROM t),
  v AS (SELECT *, d = 0 AND c IN ('。', char(10)) AS 切る FROM u),
  g AS (SELECT *, sum(切る) OVER (PARTITION BY i ORDER BY k) AS n FROM v),
  h AS (SELECT i, 種, 理由, n, group_concat(c, '' ORDER BY k) AS s FROM g WHERE NOT 切る GROUP BY i, n)
  SELECT 1, row_number() OVER (ORDER BY i, n), 刈る(s), iif(種 = '理' AND n = max(n) OVER (PARTITION BY i), 理由, NULL) FROM h;

-- 案、値、「決めて…案 N」、「勧める案で」を、この順に取り出して文から除く。前の 2 つと、「直さない」のある文では、丸括弧の外だけを見る
CREATE TABLE 規則(段, 幅, re);
INSERT INTO 規則 VALUES (1, 3, '(\d+)\s*は?\s*案\s*(\d+)'), (2, 3, '(\d+)\s*は\s*(\d+)\s*(?:文字)?\s*で'), (3, 2, '決めて[^\d。]*?案\s*(\d+)\s*で?'), (4, 2, '((?:決めて[^。]*?)?(?:勧める|おすすめ|お勧め|推奨)\s*の?\s*案\s*で?)');
CREATE VIEW 塊(段, id, g, 中, s) AS WITH t AS (SELECT m.段, m.id, e.key AS k, e.value AS c, m.段 > 2 AND instr(m.s, '直さない') = 0 AS 全体, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (PARTITION BY m.段, m.id ORDER BY e.key) AS w
    FROM 文章 m, json_each(全部の語('[()]|[^()]+', s)) e),
  u AS (SELECT *, w - min(0, min(w) OVER (PARTITION BY 段, id ORDER BY k)) AS d FROM t),
  v AS (SELECT *, ifnull(lag(d) OVER (PARTITION BY 段, id ORDER BY k), 0) AS 前 FROM u),
  x AS (SELECT *, NOT 全体 AND (前 > 0 OR c = '(') AS 中, iif(全体, 0, sum(前 = 0 AND c = '(') OVER (PARTITION BY 段, id ORDER BY k)) AS g FROM v)
  SELECT 段, id, g, 中, group_concat(c, '' ORDER BY k) FROM x GROUP BY 段, id, g, 中;
CREATE TABLE 片(段, id, g, 中, k, 幅, v);
CREATE VIEW 次の片 AS SELECT b.段, b.id, b.g, b.中, e.key AS k, r.幅, e.value AS v FROM 塊 b JOIN 規則 r ON r.段 = b.段, json_each(iif(b.中, json_array(b.s), 分ける(b.s, r.re))) e;
CREATE VIEW 次の文 AS SELECT 段, id, ifnull((SELECT group_concat(v, '' ORDER BY g, 中 DESC, k) FROM 片 p WHERE p.段 = m.段 AND p.id = m.id AND p.k % p.幅 = 0), '') AS s, 理由 FROM 文章 m;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 1; INSERT INTO 文章 SELECT 2, id, s, 理由 FROM 次の文 WHERE 段 = 1;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 2; INSERT INTO 文章 SELECT 3, id, s, 理由 FROM 次の文 WHERE 段 = 2;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 3; INSERT INTO 文章 SELECT 4, id, s, 理由 FROM 次の文 WHERE 段 = 3;
INSERT INTO 片 SELECT * FROM 次の片 WHERE 段 = 4; INSERT INTO 文章 SELECT 5, id, s, 理由 FROM 次の文 WHERE 段 = 4;
CREATE TABLE 組 AS SELECT a.段, a.id, a.g, a.k, a.v AS n, b.v AS x FROM 片 a LEFT JOIN 片 b ON b.段 = a.段 AND b.id = a.id AND b.g = a.g AND b.中 = 0 AND b.k = a.k + 1 WHERE a.中 = 0 AND a.k % a.幅 = 1;

-- 「直さない」のある文を、前の部分と理由に分ける
CREATE TABLE 残り AS SELECT id, s, 理由, instr(s, '直さない') AS p, iif(instr(s, '直さない'), substr(s, 1, instr(s, '直さない') - 1), s) AS 前 FROM 文章 WHERE 段 = 5;
UPDATE 残り SET 理由 = ifnull((WITH t AS (SELECT e.key AS k, e.value AS c, sum(CASE e.value WHEN '(' THEN 1 WHEN ')' THEN -1 ELSE 0 END) OVER (ORDER BY e.key) AS w FROM json_each(全部の語('[()]|[^()]+', substr(s, p + 4))) e WHERE regexp('^\s*\(', substr(s, p + 4))),
    z AS (SELECT min(k) AS 末 FROM t WHERE w = 0 AND c = ')')
  SELECT 刈る(ifnull(group_concat(c, '' ORDER BY k) FILTER (WHERE k < 末 AND k > (SELECT min(k) FROM t WHERE c = '(')), '')) FROM t, z WHERE 末 IS NOT NULL), '') WHERE p > 0 AND 理由 IS NULL;
-- 番号を読む所: 直すと直さないのどちらの番号か
CREATE TABLE 読む AS SELECT id, 1 AS 直す, iif(p, substr(前, 1, length(前) - length(後)), s) AS s FROM (SELECT *, (SELECT value FROM json_each(分ける(前, '直')) ORDER BY key DESC LIMIT 1) AS 後 FROM 残り) WHERE p OR regexp('直', s) OR regexp('^[\d\s、,~〜-]+$', s)
  UNION ALL SELECT id, 0, (SELECT value FROM json_each(分ける(前, '直')) ORDER BY key DESC LIMIT 1) FROM 残り WHERE p;
-- 「1〜3」は、間の番号に広げる
CREATE TABLE 番号 AS WITH RECURSIVE a AS (SELECT y.id, y.直す, e.key AS k, 数(e.value) AS n, 数(分ける(y.s, '(\d+)(?:\s*[~〜-]\s*(\d+))?') ->> ('$[' || (e.key + 1) || ']')) AS m FROM 読む y, json_each(分ける(y.s, '(\d+)(?:\s*[~〜-]\s*(\d+))?')) e WHERE e.key % 3 = 1),
  b(id, 直す, k, n, m) AS (SELECT id, 直す, k, n, ifnull(m, n) FROM a WHERE m IS NULL OR m >= n UNION ALL SELECT id, 直す, k, n + 1, m FROM b WHERE n < m) SELECT * FROM b;
INSERT INTO 外れ SELECT 3, id, 0, s FROM 残り WHERE p = 0 AND NOT regexp('直', s) AND NOT regexp('^[\d\s、,~〜-]+$', s) AND regexp('\d', s);
CREATE VIEW 全部か(v) AS SELECT EXISTS (SELECT 1 FROM 残り WHERE regexp('全部|すべて|全て', 前) AND regexp('直', s));
CREATE VIEW 直す番号(id, 段, g, k, n) AS SELECT id, 段, g, k, 数(n) FROM 組 WHERE 段 < 3 UNION ALL SELECT id, 9, k, n, n FROM 番号 WHERE 直す;
INSERT INTO 外れ SELECT 4, 0, 0, 刈る(文) FROM 元 WHERE NOT EXISTS (SELECT 1 FROM 古い) AND NOT (SELECT v FROM 全部か) AND NOT EXISTS (SELECT 1 FROM 直す番号) AND NOT EXISTS (SELECT 1 FROM 番号) AND NOT EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object(
  'fix', json((SELECT json_group_array(n ORDER BY id, 段, g, k) FROM 直す番号)),
  'skip', json((SELECT json_group_array(json_array(b.n, r.理由) ORDER BY b.id, b.k, b.n) FROM 番号 b JOIN 残り r USING (id) WHERE NOT b.直す)),
  'plans', json((SELECT json_group_array(json_array(n, 数(x)) ORDER BY id, g, k) FROM 組 WHERE 段 = 1)),
  'values', json((SELECT json_group_array(json_array(n, 数(x)) ORDER BY id, g, k) FROM 組 WHERE 段 = 2)),
  'all', json(iif((SELECT v FROM 全部か), 'true', 'false')), 'useRec', json(iif(EXISTS (SELECT 1 FROM 組 WHERE 段 = 4), 'true', 'false')),
  'allPlan', (SELECT 数(n) FROM 組 WHERE 段 = 3 ORDER BY id DESC, g DESC, k DESC LIMIT 1),
  'bad', json((SELECT json_group_array(文 ORDER BY 段, i, j) FROM 外れ)),
  'stale', ifnull((SELECT '貼られた文の「一覧の版: ' || group_concat(版, '、' ORDER BY i) || '」が、今の一覧の版 ' || (SELECT substr(版, 1, 12) FROM 元) || ' と合わないので、この文を使わない' FROM 古い HAVING count(*) > 0), ''));
-- ■ 途中で開けるURL.sql
-- 総合の手順の途中で開いてよい URL の行を決める(test-cases.mjs の middleUrlsOf)。工程が総合で、手順の「」の字が画面の一覧の名前と同じときだけ出し、1 つの手順の同じ名前は 1 回にする
-- 入力: 手順 の欄「工程」は工程の字(字でなければ空)、「画面」は画面の一覧の名前の hex の配列、「名」は [{手順, 名}] の配列(手順は 0 からの番号、名は「」の中の刈った字の hex。出た順)
-- 出す物: 対象(工程が総合か)、行(開いてよい名の、配列の中の番号)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j, 中身 ->> '$."工程"' = '総合' AS 対象 FROM ファイル WHERE 名前 = '手順';
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."手順"' AS t, e.value ->> '$."名"' AS 名 FROM 元, json_each(元.j, '$."名"') e;
CREATE TABLE 画面 AS SELECT e.value AS 名 FROM 元, json_each(元.j, '$."画面"') e;
CREATE VIEW 出す物(名前, 中身) AS SELECT '対象', iif((SELECT 対象 FROM 元), 'true', 'false')
  UNION ALL SELECT '行', (SELECT json_group_array(i ORDER BY i) FROM (SELECT min(i) AS i FROM 事, 元 WHERE 元.対象 AND 名 IN (SELECT 名 FROM 画面) GROUP BY t, 名));
-- ■ 部品の件の形.sql
-- 準備情報の欄「プロジェクトが持つ部品」の件が、形(スキルの references/準備情報.schema.json)に合うかの合否。入力: 準備情報(確かめる値)。ほかの欄の外れ(前の版の形で、足りない欄がある)は出さない。理由は、外れの 1 行の全文
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('準備情報');
CREATE TABLE r AS SELECT 形の外れ(道(スキルのフォルダ(), 'references/準備情報.schema.json'), NULL, 中身) AS 形 FROM ファイル WHERE 名前 = '準備情報';
-- 形のファイルを読めないとき(code が 2)は、判定できないので、終了を 2 にする。形のファイルの不備(外れの場所を持たない)は、全部を出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT * FROM (
  SELECT '形', l.value, NULL, iif(形 ->> 'code' = 2, 2, 1) FROM r, json_each(形, '$.lines') l
  WHERE 形 ->> 'code' = 2 OR json_type(形, '$.errors') IS NULL
    OR instr((形 ->> ('$.errors[' || l.key || '].instancePath')) || '/', '/プロジェクトが持つ部品/') = 1
  ORDER BY l.key);
-- ■ 開けたかの判定.sql
-- 画面が開けたかを決める。screen-collect.mjs の judgeOpened が、judgeSync で動かす。状態(stateScript の結果)を中身で、依頼(依頼の画面のパス)を値で渡す。開く途中で止まったときは、状態と依頼の代わりに、途中(例外の字を JSON の字の中身にした物)を値で渡す。出す物の 理由 は、開けたときは null、開けなかったときは理由の文。open-screen.mjs は、e2e を流したあとに judgeValue で動かし、材料(中身: 結果がある、起動の誤り、終了コード、末尾)を渡す。出す物の 止まり は、結果があるときは null、ないときは {理由, 次, 終了}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 状 AS SELECT 中身 ->> '$.応答の状態' AS 応答, 中身 ->> '$.最終のパス' AS 最終, 中身 ->> '$.パスワード欄あり' AS 欄, lower(ifnull(中身 ->> '$.見出し', '')) AS 見出し FROM ファイル WHERE 名前 = '状態';
CREATE TABLE 依 AS SELECT 値 AS 依頼 FROM 値 WHERE 名前 = '依頼';
-- 検索の条件や末尾の / だけが違う同じ画面を、別の画面に移ったと取り違えないため、外してから比べる
CREATE VIEW 比べ(最終, 依頼) AS SELECT
  coalesce(nullif(rtrim(分ける(ifnull(最終, 'undefined'), '[?#]') ->> 0, '/'), ''), '/'),
  coalesce(nullif(rtrim(分ける(依頼, '[?#]') ->> 0, '/'), ''), '/') FROM 状, 依;
CREATE VIEW 出す物(名前, 中身) AS SELECT '理由', json_quote(CASE
  WHEN ifnull(数(応答) >= 400, 0) THEN '応答の状態が ' || 応答 || ' だった'
  WHEN (SELECT 最終 IS NOT 依頼 FROM 比べ) THEN '別の画面(' || ifnull(最終, 'undefined') || ')に移った'
  -- ログインの画面そのものを頼まれたときは、パスワードの欄があっても正しく開けているため、除く
  WHEN ifnull(欄, 0) NOT IN (0, '') AND NOT regexp('login|signin|sign-in|ログイン', lower(依頼)) THEN 'ログインの画面が出た'
  -- 権限の誤りを、応答の状態 200 のまま文だけで出すアプリがあるので、文でも見分ける。403 は、金額などの数字の一部に当てないため、語の境目を付ける
  WHEN regexp('権限がありません|権限がない|アクセスできません|アクセス権|許可されていません|閲覧できません|forbidden|access denied|not authorized|unauthorized|\b403\b', 見出し) THEN '権限の誤りの画面が出た'
END) FROM 状, 依
UNION ALL SELECT '理由', '"画面を開く途中で止まった(' || 値 || ')"' FROM 値 WHERE 名前 = '途中'
UNION ALL SELECT '止まり', CASE WHEN 中身 ->> '$."結果がある"' THEN 'null' ELSE json_object(
  '理由', CASE WHEN 中身 ->> '$."起動の誤り"' IS NOT NULL THEN 'e2e を実行できなかった(' || (中身 ->> '$."起動の誤り"') || ')'
    ELSE 'e2e の実行が結果を書かずに終わった(終了コード ' || ifnull(中身 ->> '$."終了コード"', 'null') || '。' || (中身 ->> '$."末尾"') || ')' END,
  '次', 'e2e/ の準備の検査を確かめてから、もう一度実行する', '終了', 2) END FROM ファイル WHERE 名前 = '材料';
-- ■ 雛形の値の確かめ.sql
-- 目的: 雛形の {{名前}} のうち、入れる値がないものがあれば、build-report.mjs の fillTemplate が止まる文を決める
-- 入力「雛形」: 雛形に出る順の、名前ごとに入れる値があるかの真偽の配列。fillTemplate が流し、理由の {名前} を、場所の番号の名前に置き換えて Error を投げる
-- 名前は SQL を通すと字が変わることがあるので、渡さない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('雛形');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT e.key, '雛形の {{{名前}}} に入れる値がない', '', 2 FROM ファイル, json_each(中身) e WHERE 名前 = '雛形' AND e.value = 0 ORDER BY e.key LIMIT 1;
