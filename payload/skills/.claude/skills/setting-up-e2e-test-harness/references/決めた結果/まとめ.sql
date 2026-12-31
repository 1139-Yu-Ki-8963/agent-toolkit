-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ add.sql
-- 決めた結果の add の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/秘密.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/元のテストケース.sql
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 物 AS SELECT e.key AS i, e.value AS o, e.value ->> '$."種類"' AS 種類, e.value ->> '$."手段"' AS 手段, e.value ->> '$."中身"' AS 中身 FROM r, json_each(r.j, '$."追加するもの"') e;
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '既にある利用者 ' || 中身 || ' が、secrets/users.env の利用者にない', '中身を、secrets/users.env の利用者の <名前> にする' FROM 物 WHERE 種類 = '既にある利用者' AND 中身 NOT IN (SELECT value FROM 事実, json_each(j, '$.secrets.users'));
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '既にある利用者を、パスワードを書く手段「' || 手段 || '」で追加する', '手段を「初期データの仕組み」(seed のファイルをそのまま流す)か「追加できない」にする' FROM 物 WHERE 種類 = '既にある利用者' AND 手段 NOT IN ('初期データの仕組み', '追加できない');
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '追加した利用者 ' || 中身 || ' が、secrets/generated.env の利用者にない', '中身を、secrets/generated.env の利用者の <名前> にする' FROM 物 WHERE 種類 = '追加した利用者' AND 中身 NOT IN (SELECT value FROM 事実, json_each(j, '$.secrets.generated'));
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '手段が「追加できない」なのに、理由が空か「なし」', '理由に、3 つの手段のどれでも追加できない理由を書く' FROM 物 WHERE 手段 = '追加できない' AND ifnull(o ->> '$."理由"', 'なし') IN ('', 'なし');
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', 'コマンドが空か、配列でない', 'コマンドに、追加する手段で実行するコマンドの名前と引数を、1 つずつ並べる' FROM 物 WHERE 手段 <> '追加できない' AND json_type(o, '$."コマンド"') IS NULL;
INSERT INTO 候補 SELECT '追加するもの[' || i || '] のコマンド', 'シェルの記号「' || a.value || '」を引数に持つ', 'コマンドの名前と引数だけを並べる(標準入力に渡すファイルは、欄「標準入力のファイル」に書く)' FROM 物, json_each(物.o, '$."コマンド"') a WHERE 手段 <> '追加できない' AND a.value IN ('|', '<', '>', '>>', '&&', '||', ';');
INSERT INTO 候補 SELECT '追加するもの[' || i || ']', '標準入力のファイル ' || (o ->> '$."標準入力のファイル"') || ' がない', '標準入力のファイルを、リポジトリのいちばん上からのパスにする' FROM 物, repo WHERE 手段 <> '追加できない' AND json_type(o, '$."標準入力のファイル"') IS NOT NULL AND NOT 在るか(つなぐ(repo.p, o ->> '$."標準入力のファイル"'));
INSERT INTO 根拠 SELECT '追加するもの[' || i || '] の根拠', o -> '$."根拠"' FROM 物 WHERE 手段 <> '追加できない';
CREATE VIEW 知らせ(文) AS SELECT '理由: 追加する利用者とデータの決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、secrets/users.env の利用者か、アプリの seed のファイルを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ browsers.sql
-- 決めた結果の browsers の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 置 AS SELECT r.j ->> '$."置き場"' AS p, r.j ->> '$."引用"' AS q FROM r;
INSERT INTO 候補 SELECT '引用', '置き場と引用が食い違う', '置き場が「示さない」のときだけ、引用を「なし」にする' FROM 置 WHERE (p = '示さない') <> (q = 'なし');
INSERT INTO 候補 SELECT '置き場', p || ' が、あるフォルダの絶対パスでない', '文書か依頼の文が示す置き場の絶対パスにするか、ないときは「示さない」にする' FROM 置 WHERE p <> '示さない' AND NOT (CASE WHEN substr(p, 1, 1) = '/' THEN 在るか(p) ELSE 0 END);
CREATE VIEW 知らせ(文) AS SELECT '理由: ブラウザの置き場が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、アプリの標準の文書か依頼の文の、ブラウザの置き場を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ find.sql
-- 決めた結果の find の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/秘密.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/元のテストケース.sql
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 利 AS SELECT e.value AS v, e.key AS i FROM r, json_each(r.j, '$."確かめる利用者"') e;
CREATE TABLE 読 AS SELECT e.value AS v, e.key AS i FROM r, json_each(r.j, '$."読むコマンド"') e;
INSERT INTO 候補 SELECT '確かめる利用者', '利用者 ' || v || ' が、secrets の 2 つのファイルにない', '「利用者の確かめの結果」の users か generated の <名前> にする' FROM 利 WHERE v NOT IN (SELECT value FROM 事実, json_each(j, '$.secrets.users') UNION ALL SELECT value FROM 事実, json_each(j, '$.secrets.generated'));
INSERT INTO 候補 SELECT '読むコマンド', '確かめる利用者と、読むコマンドの、片方だけがある', '確かめる利用者があるときだけ、利用者の表の ID を出すコマンドを書く' WHERE EXISTS (SELECT 1 FROM 利) <> EXISTS (SELECT 1 FROM 読);
INSERT INTO 候補 SELECT '読むコマンド', 'シェルの記号「' || v || '」を引数に持つ', 'コマンドの名前と引数だけを並べる(標準入力に渡すファイルは、欄「標準入力のファイル」に書く)' FROM 読 WHERE v IN ('|', '<', '>', '>>', '&&', '||', ';');
CREATE VIEW 知らせ(文) AS SELECT '理由: 利用者の確かめ方が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、secrets/users.env の利用者か、準備情報の データ.kinds の読む手段を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ login.sql
-- 決めた結果の login(ログインの手段)の合否。入力: 結果=<ログインの手段.json>。形は ログインの手段.schema.json で先に確かめる。step 4-16 と、test-env.mjs measure-login が使う
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('結果', '呼び出しの誤り: 引数が足りない', '結果=<ログインの手段.json> を付けて実行し直す');
CREATE TABLE r AS SELECT 中身 AS j, 中身 ->> '利用者' AS 人, 中身 ->> '名前' AS 名, 中身 ->> '利用者' = '一時の利用者' AS 一時 FROM ファイル WHERE 名前 = '結果';
-- コマンドが別の名前の利用者を作ると、消し残るので、環境変数で受けていることを確かめる。コマンドがスクリプトのファイルのときは、その中で受けてよい
CREATE TABLE 要る変数(o INTEGER, 欄 TEXT, 変数 TEXT);
INSERT INTO 要る変数 VALUES (1, '追加するコマンド', 'E2E_TEMP_ID'), (1, '追加するコマンド', 'E2E_TEMP_PASSWORD'), (2, '消すコマンド', 'E2E_TEMP_ID');
CREATE TABLE 令 AS SELECT o, 欄, group_concat(変数, ' と ' ORDER BY v.rowid) AS 変数, json_array_length(j, '$."' || 欄 || '"') > 0 AS ある, 人, 一時,
  EXISTS (SELECT 1 FROM json_each(j, '$."' || 欄 || '"') WHERE value REGEXP '-(?:c|e)$') AS 直書き, sum(NOT EXISTS (SELECT 1 FROM json_each(j, '$."' || 欄 || '"') WHERE instr(value, 変数) > 0)) AS 足りない FROM r, 要る変数 v GROUP BY o;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 0 AS o, e.id AS i, '/' || 欄の道(e.key) AS 場所, '値が「決まらない」で、決めていない' AS 理由, 'アプリのログインのコードと文書を追加で調べて決める' AS 直し方 FROM r, json_each(j) e WHERE e.type = 'text' AND e.value = '決まらない'
  UNION ALL SELECT 1, 0, '/名前', '利用者が「' || 人 || '」なのに、名前が「' || 名 || '」', '一時の利用者のときは「なし」、既にある利用者のときは secrets/users.env の利用者の <名前> にする' FROM r WHERE 一時 <> (名 = 'なし')
  UNION ALL SELECT 2, o, '/' || 欄, '利用者が「' || 人 || '」なのに、コマンドが' || iif(ある, 'ある', 'ない'), '一時の利用者のときだけ、コマンドと引数を書く' FROM 令 WHERE 一時 <> ある
  UNION ALL SELECT 2, o, '/' || 欄, 'コマンドの中に、環境変数 ' || 変数 || ' がない', '利用者の値を、環境変数で受ける形にする' FROM 令 WHERE 一時 AND ある AND 直書き AND 足りない) ORDER BY o, i;
-- ■ move.sql
-- 決めた結果の move の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
-- 後に: まとめ.sql/前の版がないの後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 前 AS SELECT 在るか(つなぐ(p, 'e2e/lib/data.ts')) AS 在る, p FROM repo;
CREATE TABLE 行 AS SELECT x.key AS i, x.value AS l FROM 前, json_each(分ける(全文(つなぐ(p, 'e2e/lib/data.ts')), '\r?\n')) x WHERE 在る;
CREATE TABLE 印 AS SELECT (SELECT min(i) FROM 行 WHERE 刈る(l) = '// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──') AS f, (SELECT min(i) FROM 行 WHERE 刈る(l) = '// ── 汎用の DB の操作、ここまで ──') AS t;
CREATE TABLE 欲 AS SELECT 分ける(l, '^export (?:async )?(?:function|const) ([\w$]+)') ->> '$[1]' AS n FROM 行, 印
  WHERE (f IS NULL OR i < f OR (t IS NOT NULL AND i > t)) AND l REGEXP '^export (?:async )?(?:function|const) [\w$]+';
DELETE FROM 欲 WHERE n IN ('addTestUsers', 'removeTestUsers');
CREATE TABLE 移 AS SELECT e.value AS n FROM r, json_each(r.j, '$."移す関数"') e;
CREATE TABLE 中 AS SELECT e.key AS f, e.value AS s, e.id AS o FROM r, json_each(r.j, '$."中身"') e;
CREATE TABLE app AS SELECT coalesce((SELECT s FROM 中 WHERE f = 'lib/services/app-data.ts'), CASE WHEN 在るか(つなぐ(p, 'e2e/lib/services/app-data.ts')) THEN 全文(つなぐ(p, 'e2e/lib/services/app-data.ts')) END, '') AS s FROM repo;
CREATE TABLE 持つ AS SELECT 分ける(x.value, '^export (?:async )?(?:function|const) ([\w$]+)') ->> '$[1]' AS n FROM app, json_each(分ける(app.s, '\r?\n')) x WHERE x.value REGEXP '^export (?:async )?(?:function|const) [\w$]+';
INSERT INTO 候補 SELECT '移す関数', '移す関数(' || ifnull((SELECT group_concat(n, '、') FROM 移), 'なし') || ')が、lib/data.ts の範囲の外の関数(' || ifnull((SELECT group_concat(n, '、' ORDER BY n) FROM 欲), 'なし') || ')と違う', '範囲の外の関数の名前を、すべて並べる' FROM 前 WHERE 在る AND (SELECT json_group_array(n ORDER BY n) FROM 欲) <> (SELECT json_group_array(n ORDER BY n) FROM 移);
INSERT INTO 候補 SELECT '中身', 'lib/services/app-data.ts が、移す関数 ' || n || ' を持たない', n || ' を export する全文を、中身の lib/services/app-data.ts に書く' FROM 欲 WHERE n NOT IN (SELECT n FROM 持つ) ORDER BY n;
INSERT INTO 候補 SELECT '中身', 'パス ' || f || ' が lib/ の外を指す', 'lib/ の下のパスにする' FROM 中 WHERE '/' || f || '/' GLOB '*/../*' ORDER BY o;
INSERT INTO 候補 SELECT '中身', f || ' が、前の版の利用者の関数の名前を持つ', 'addTestUsers を addUser に、removeTestUsers を removeUsers にする' FROM 中 WHERE s REGEXP '\b(?:addTestUsers|removeTestUsers)\b' ORDER BY o;
CREATE VIEW 知らせ(文) AS SELECT '理由: 前の版の data.ts の移し方が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、lib/data.ts と lib/services/app-data.tsを確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題 WHERE 終了 = 1);
-- ■ rows.sql
-- 決めた結果の rows の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON> 値=<同じ一時フォルダの 手順の進め方の値.json>
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('値', '呼び出しの誤り: 手順の進め方の値がない', '結果の JSON を、next.mjs に渡す一時フォルダに書いて実行し直す');
CREATE TABLE 値j AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '値';
CREATE TABLE 測 AS SELECT ifnull(v ->> '$."ログインの前とあとの件数"."ログイン"' = 'できた', 0) AS could FROM 値j;
CREATE TABLE 決 AS SELECT r.j ->> '$."決めたか"' AS d, r.j ->> '$."理由"' AS why FROM r;
CREATE TABLE 欲 AS SELECT e.key AS k FROM 値j, 測, json_each(値j.v, '$."ログインの前とあとの件数"."増えた表"') e WHERE could;
CREATE TABLE 得 AS SELECT e.key AS i, e.value ->> '$.name' AS name, e.value ->> '$.value' AS value FROM r, json_each(r.j, '$.cleanupRows') e;
CREATE TABLE 合 AS SELECT (d = '決めた') = could AS ok FROM 決, 測;
INSERT INTO 候補 SELECT '決めたか', '「' || d || '」が、ログインの前とあとの件数(' || iif(could, 'ログインできた', 'ないか、ログインできなかった') || ')と食い違う', '「' || iif(could, '決めた', '決めない') || '」にする' FROM 決, 測, 合 WHERE NOT ok;
INSERT INTO 候補 SELECT '理由', '決めた値と理由が食い違う', '決めたときは「なし」、決めないときは理由を書く' FROM 決, 測, 合 WHERE ok AND could <> (why = 'なし');
INSERT INTO 候補 SELECT 'cleanupRows', '表(' || ifnull((SELECT group_concat(name, '、' ORDER BY name) FROM 得), 'なし') || ')が、件数の増えた表(' || ifnull((SELECT group_concat(k, '、' ORDER BY k) FROM 欲), 'なし') || ')と違う', '増えた表ごとに 1 件だけを書く' FROM 合 WHERE ok AND (SELECT json_group_array(name ORDER BY name) FROM 得) <> (SELECT json_group_array(k ORDER BY k) FROM 欲);
INSERT INTO 候補 SELECT 'cleanupRows[' || i || ']', '条件が、既にある利用者の行の消し方を持たない', '「secrets/users.env の利用者」の行のうち、件数を数えるサービスの起動の時刻より後の行も、条件に書く' FROM 得, 合, 値j WHERE ok AND ifnull(json_array_length(値j.v, '$."利用者の確かめの結果"."users"'), 0) > 0 AND instr(value, 'secrets/users.env の利用者') = 0;
CREATE VIEW 知らせ(文) AS SELECT '理由: ログインが書く表の決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、準備情報の データ.cleanupRows と、アプリのログインの処理を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ running.sql
-- 決めた結果の running の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON> 下書き=<準備情報の下書き>(読めることだけを見る)
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('下書き', '呼び出しの誤り: running は準備情報の下書きが要る', '下書き=<一時フォルダのパス>/準備情報.json を付けて実行し直す');
INSERT INTO 候補 SELECT k.key, '決まっていない欄 ' || k.key || ' がある', '欄 ' || k.key || ' を消し、欄「答え」と欄「引用」だけにする' FROM r, json_each(r.j) k WHERE k.key NOT IN ('答え', '引用');
INSERT INTO 候補 SELECT '答え', '答えが 使う、使わない、聞く、聞けない のどれでもない', '答えを、使う、使わない、聞く、聞けない のどれか 1 つにする' FROM r WHERE NOT (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない','聞く','聞けない','決まらない'));
INSERT INTO 候補 SELECT '引用', '答えが「' || (j ->> '$."答え"') || '」なのに、引用がない', '引用に、依頼の文か会話の、その答えを書いた文の字そのまま(2 字以上)を書く' FROM r WHERE (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない')) AND NOT (ifnull(json_type(j, '$."引用"') = 'text', 0) AND length(刈る((j ->> '$."引用"'))) >= 2);
INSERT INTO 候補 SELECT '引用', '答えが「' || (j ->> '$."答え"') || '」なのに、引用がある', '引用を消す(引用は、答えが「使う」か「使わない」のときだけ書く)' FROM r WHERE (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない','聞く','聞けない','決まらない')) AND NOT (ifnull(json_type(j, '$."答え"') = 'text', 0) AND (j ->> '$."答え"') IN ('使う','使わない')) AND json_type(j, '$."引用"') IS NOT NULL;
CREATE VIEW 知らせ(文) AS SELECT '理由: 起動済みの環境の使い方の答えが確かめに合わない。ユーザーが次にすること: 依頼の文に、その環境をテストに使ってよいかを書いて、もう一度依頼する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ status.sql
-- 決めた結果の status の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 候補 SELECT '利用者', '欄「利用者」が配列でない', '欄「利用者」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."利用者"') = 'array', 0);
INSERT INTO 候補 SELECT '要るデータの行', '欄「要るデータの行」が配列でない', '欄「要るデータの行」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."要るデータの行"') = 'array', 0);
INSERT INTO 候補 SELECT '環境の不足', '欄「環境の不足」が配列でない', '欄「環境の不足」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."環境の不足"') = 'array', 0);
INSERT INTO 候補 SELECT '準備の確かめの違反', '欄「準備の確かめの違反」が配列でない', '欄「準備の確かめの違反」を、配列(なければ空の配列)にする' FROM r WHERE NOT ifnull(json_type(r.j, '$."準備の確かめの違反"') = 'array', 0);
CREATE TABLE 止 AS SELECT count(*) AS n FROM 候補;
CREATE TABLE 利用者 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."利用者"') = 'array', 0) THEN json_extract(r.j, '$."利用者"') ELSE '[]' END) e;
CREATE TABLE 要る行 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."要るデータの行"') = 'array', 0) THEN json_extract(r.j, '$."要るデータの行"') ELSE '[]' END) e;
CREATE TABLE 不足 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."環境の不足"') = 'array', 0) THEN json_extract(r.j, '$."環境の不足"') ELSE '[]' END) e;
CREATE TABLE 違反 AS SELECT e.key AS i, e.type AS t, e.value AS v, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS o FROM r, json_each(CASE WHEN ifnull(json_type(r.j, '$."準備の確かめの違反"') = 'array', 0) THEN json_extract(r.j, '$."準備の確かめの違反"') ELSE '[]' END) e;
CREATE TABLE tests AS SELECT x.value ->> '$.status' AS status, x.value ->> '$.titlePath[#-1]' AS last, x.value ->> '$.titlePath[0]' AS head
  FROM repo, json_each(json_array('work/results/setup/report.json', 'work/results/prep/report.json')) f,
    json_each(CASE WHEN json_type(読み解く(全文(つなぐ(repo.p, 'e2e/' || f.value))), '$.run.results') = 'array' THEN json_extract(読み解く(全文(つなぐ(repo.p, 'e2e/' || f.value))), '$.run.results') ELSE '[]' END) x
  WHERE x.type = 'object' AND ifnull(json_extract(x.value, '$.selected'), 0) NOT IN (0, '') AND json_type(x.value, '$.titlePath') = 'array';
INSERT INTO 候補 SELECT '利用者[' || i || ']', '名前「' || 表示(o -> '$."名前"') || '」が英大文字と数字と _ の字でない', '名前を、利用者の <名前> にする' FROM 利用者, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."名前"') = 'text', 0) AND (o ->> '$."名前"') REGEXP '^[A-Z0-9_]+$');
INSERT INTO 候補 SELECT '利用者[' || i || ']', 'lib/users.mjs の ADDED_IN_TEST が true なのに、テストの中で作る利用者 ' || (o ->> '$."名前"') || ' を持つ', (o ->> '$."名前"') || ' を欄「利用者」から消す(ログインの setup は、users.env の利用者だけでログインする)' FROM 利用者, repo, 止 WHERE n = 0 AND (ifnull(json_type(o, '$."名前"') = 'text', 0) AND (o ->> '$."名前"') REGEXP '^[A-Z0-9_]+$') AND instr((o ->> '$."名前"'), 'E2E_') = 1 AND ifnull(instr(全文(つなぐ(repo.p, 'e2e/lib/users.mjs')), 'const ADDED_IN_TEST = true;'), 0) > 0;
INSERT INTO 候補 SELECT '利用者[' || i || ']', 'テストが「' || (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする') || '」でない', 'テストを「' || (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする') || '」にする' FROM 利用者, 止 WHERE n = 0 AND (ifnull(json_type(o, '$."名前"') = 'text', 0) AND (o ->> '$."名前"') REGEXP '^[A-Z0-9_]+$') AND NOT (ifnull(json_type(o, '$."テスト"') = 'text', 0) AND (o ->> '$."テスト"') = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする'));
INSERT INTO 候補 SELECT '利用者[' || i || ']', '合格が「はい」か「いいえ」でない', '合格を「はい」か「いいえ」にする' FROM 利用者, 止 WHERE n = 0 AND (ifnull(json_type(o, '$."名前"') = 'text', 0) AND (o ->> '$."名前"') REGEXP '^[A-Z0-9_]+$') AND NOT (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') IN ('はい','いいえ','決まらない'));
INSERT INTO 候補 SELECT '利用者[' || i || ']', '合格「' || (o ->> '$."合格"') || '」が、report.json の「' || (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする') || '」の結果(' || CASE WHEN (EXISTS (SELECT 1 FROM tests WHERE last = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする')) AND NOT EXISTS (SELECT 1 FROM tests WHERE last = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする') AND status IS NOT 'passed')) THEN 'すべて合格' ELSE '合格していないかテストがない' END || ')と違う', '合格を「' || CASE WHEN (EXISTS (SELECT 1 FROM tests WHERE last = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする')) AND NOT EXISTS (SELECT 1 FROM tests WHERE last = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする') AND status IS NOT 'passed')) THEN 'はい' ELSE 'いいえ' END || '」にする' FROM 利用者, 止 WHERE n = 0 AND (ifnull(json_type(o, '$."名前"') = 'text', 0) AND (o ->> '$."名前"') REGEXP '^[A-Z0-9_]+$') AND (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') IN ('はい','いいえ','決まらない')) AND (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') = 'はい') <> (EXISTS (SELECT 1 FROM tests WHERE last = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする')) AND NOT EXISTS (SELECT 1 FROM tests WHERE last = (replace(lower((o ->> '$."名前"')), '_', '-') || ' でログインする') AND status IS NOT 'passed'));
INSERT INTO 候補 SELECT '要るデータの行', 'このスキルは確かめないのに、要るデータの行がある', '要るデータの行を空の配列にする' FROM 止 WHERE n = 0 AND NOT EXISTS (SELECT 1 FROM 元あり) AND EXISTS (SELECT 1 FROM 要る行);
INSERT INTO 候補 SELECT 'DB の操作', 'DB の操作が「はい」か「いいえ」でない', 'DB の操作を「はい」か「いいえ」にする' FROM r, 止 WHERE n = 0 AND NOT (ifnull(json_type(j, '$."DB の操作"') = 'text', 0) AND (j ->> '$."DB の操作"') IN ('はい','いいえ','決まらない'));
INSERT INTO 候補 SELECT 'DB の操作', 'DB の操作「' || json_extract(j, '$."DB の操作"') || '」が、report.json の群「[準備] テスト用の DB の操作」の結果と違う', 'DB の操作を「' || CASE WHEN ((SELECT count(*) FROM tests WHERE head = '[準備] テスト用の DB の操作') >= 5 AND (EXISTS (SELECT 1 FROM tests WHERE head = '[準備] テスト用の DB の操作') AND NOT EXISTS (SELECT 1 FROM tests WHERE head = '[準備] テスト用の DB の操作' AND status IS NOT 'passed'))) THEN 'はい' ELSE 'いいえ' END || '」にする(「はい」は、群の 5 つ以上のテストがすべて合格したとき)' FROM r, 止 WHERE n = 0 AND (ifnull(json_type(j, '$."DB の操作"') = 'text', 0) AND (j ->> '$."DB の操作"') IN ('はい','いいえ','決まらない')) AND (ifnull(json_type(j, '$."DB の操作"') = 'text', 0) AND (j ->> '$."DB の操作"') = 'はい') <> ((SELECT count(*) FROM tests WHERE head = '[準備] テスト用の DB の操作') >= 5 AND (EXISTS (SELECT 1 FROM tests WHERE head = '[準備] テスト用の DB の操作') AND NOT EXISTS (SELECT 1 FROM tests WHERE head = '[準備] テスト用の DB の操作' AND status IS NOT 'passed')));
INSERT INTO 候補 SELECT '確認の方法', '確認の方法がオブジェクトでない', '確認の方法を、アプリが応答する、ログインできる、DB の操作ができるごとの状態にする' FROM r, 止 WHERE n = 0 AND ifnull(json_type(j, '$."確認の方法"') NOT IN ('object', 'array'), 1);
INSERT INTO 候補 SELECT '確認の方法.アプリが応答する', '状態が「できている」か「まだ」でない', '状態を「できている」か「まだ」にする' FROM r, 止 WHERE n = 0 AND json_type(j, '$."確認の方法"') IN ('object', 'array') AND NOT (ifnull(json_type(j, '$."確認の方法"."アプリが応答する"') = 'text', 0) AND (j ->> '$."確認の方法"."アプリが応答する"') IN ('できている','まだ','決まらない'));
INSERT INTO 候補 SELECT '確認の方法.ログインできる', '状態が「できている」か「まだ」でない', '状態を「できている」か「まだ」にする' FROM r, 止 WHERE n = 0 AND json_type(j, '$."確認の方法"') IN ('object', 'array') AND NOT (ifnull(json_type(j, '$."確認の方法"."ログインできる"') = 'text', 0) AND (j ->> '$."確認の方法"."ログインできる"') IN ('できている','まだ','決まらない'));
INSERT INTO 候補 SELECT '確認の方法.DB の操作ができる', '状態が「できている」か「まだ」でない', '状態を「できている」か「まだ」にする' FROM r, 止 WHERE n = 0 AND json_type(j, '$."確認の方法"') IN ('object', 'array') AND NOT (ifnull(json_type(j, '$."確認の方法"."DB の操作ができる"') = 'text', 0) AND (j ->> '$."確認の方法"."DB の操作ができる"') IN ('できている','まだ','決まらない'));
INSERT INTO 候補 SELECT '確認の方法.ログインできる', 'ログインできるの状態が、欄「利用者」の合格と食い違う', 'ログインできるを「' || CASE WHEN (EXISTS (SELECT 1 FROM 利用者) AND NOT EXISTS (SELECT 1 FROM 利用者 WHERE NOT (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') = 'はい'))) THEN 'できている' ELSE 'まだ' END || '」にする(「できている」は、利用者が 1 件以上あり、すべての合格が「はい」のとき)' FROM r, 止 WHERE n = 0 AND (ifnull(json_type(j, '$."確認の方法"."ログインできる"') = 'text', 0) AND (j ->> '$."確認の方法"."ログインできる"') IN ('できている','まだ','決まらない')) AND (ifnull(json_type(j, '$."確認の方法"."ログインできる"') = 'text', 0) AND (j ->> '$."確認の方法"."ログインできる"') = 'できている') <> (EXISTS (SELECT 1 FROM 利用者) AND NOT EXISTS (SELECT 1 FROM 利用者 WHERE NOT (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') = 'はい')));
INSERT INTO 候補 SELECT '確認の方法.DB の操作ができる', 'DB の操作ができるの状態が、欄「DB の操作」と食い違う', 'DB の操作ができるを「' || CASE WHEN (ifnull(json_type(j, '$."DB の操作"') = 'text', 0) AND (j ->> '$."DB の操作"') = 'はい') THEN 'できている' ELSE 'まだ' END || '」にする' FROM r, 止 WHERE n = 0 AND (ifnull(json_type(j, '$."確認の方法"."DB の操作ができる"') = 'text', 0) AND (j ->> '$."確認の方法"."DB の操作ができる"') IN ('できている','まだ','決まらない')) AND (ifnull(json_type(j, '$."確認の方法"."DB の操作ができる"') = 'text', 0) AND (j ->> '$."確認の方法"."DB の操作ができる"') = 'できている') <> (ifnull(json_type(j, '$."DB の操作"') = 'text', 0) AND (j ->> '$."DB の操作"') = 'はい');
INSERT INTO 候補 SELECT '利用者の追加の仕方の委任が要るか', '値が「要る」か「要らない」でない', '値を「要る」か「要らない」にする' FROM r, 止 WHERE n = 0 AND NOT (ifnull(json_type(j, '$."利用者の追加の仕方の委任が要るか"') = 'text', 0) AND (j ->> '$."利用者の追加の仕方の委任が要るか"') IN ('要る','要らない','決まらない'));
INSERT INTO 候補 SELECT '利用者の追加の仕方の委任が要るか', '「要る」なのに、名前が E2E_ で始まる利用者のログインが落ちていない', '値を「要らない」にするか、落ちた E2E_ の利用者の合格を「いいえ」にする' FROM r, 止 WHERE n = 0 AND (ifnull(json_type(j, '$."利用者の追加の仕方の委任が要るか"') = 'text', 0) AND (j ->> '$."利用者の追加の仕方の委任が要るか"') = '要る') AND NOT EXISTS (SELECT 1 FROM 利用者 WHERE instr(表示(o -> '$."名前"'), 'E2E_') = 1 AND (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') = 'いいえ'));
INSERT INTO 候補 SELECT '環境の不足[' || i || ']', 'ID ' || 表示(o -> '$."ID"') || ' が、利用者の名前でない', 'ID を、欄「利用者」の名前にする' FROM 不足, 止 WHERE n = 0 AND (NOT (ifnull(json_type(o, '$."ID"') = 'text', 0) AND (o ->> '$."ID"') <> '') OR NOT ((o ->> '$."ID"') IN (SELECT o ->> '$."名前"' FROM 利用者 WHERE ifnull(json_type(o, '$."名前"') = 'text', 0)) OR (o ->> '$."ID"') IN (SELECT id FROM ids)));
INSERT INTO 候補 SELECT '環境の不足[' || i || ']', '理由が空か「なし」', '理由に、ない利用者かデータを書く' FROM 不足, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."理由"') = 'text', 0) AND (o ->> '$."理由"') NOT IN ('', 'なし'));
INSERT INTO 根拠 SELECT '環境の不足[' || i || ']' || ' の根拠', o -> '$."根拠"' FROM 不足, 止 WHERE n = 0;
INSERT INTO 候補 SELECT '準備の確かめの違反[' || i || ']', 'ファイルが、e2e/ からのパスでない', 'ファイルを、直す準備のファイルの e2e/ からのパスにする' FROM 違反, 止 WHERE n = 0 AND (NOT (ifnull(json_type(o, '$."ファイル"') = 'text', 0) AND (o ->> '$."ファイル"') <> '') OR instr((o ->> '$."ファイル"'), '/') = 1);
INSERT INTO 候補 SELECT '準備の確かめの違反[' || i || ']', '理由が空か「なし」', '理由に、落ちた理由を書く' FROM 違反, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."理由"') = 'text', 0) AND (o ->> '$."理由"') NOT IN ('', 'なし'));
INSERT INTO 根拠 SELECT '準備の確かめの違反[' || i || ']' || ' の根拠', o -> '$."根拠"' FROM 違反, 止 WHERE n = 0 AND NOT (ifnull(json_type(o, '$."根拠"') = 'text', 0) AND (o ->> '$."根拠"') = 'なし');
INSERT INTO 候補 SELECT '準備の確かめの違反', '合格が「いいえ」のテストがあるのに、環境の不足も準備の確かめの違反もなく、委任も「要らない」', '落ちたテストを、環境の不足か準備の確かめの違反に入れるか、委任を「要る」にする' FROM r, 止 WHERE n = 0 AND (EXISTS (SELECT 1 FROM 利用者 WHERE (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') = 'いいえ')) OR EXISTS (SELECT 1 FROM 要る行 WHERE (ifnull(json_type(o, '$."合格"') = 'text', 0) AND (o ->> '$."合格"') = 'いいえ')) OR (ifnull(json_type(j, '$."DB の操作"') = 'text', 0) AND (j ->> '$."DB の操作"') = 'いいえ')) AND NOT EXISTS (SELECT 1 FROM 不足) AND NOT EXISTS (SELECT 1 FROM 違反) AND NOT (ifnull(json_type(j, '$."利用者の追加の仕方の委任が要るか"') = 'text', 0) AND (j ->> '$."利用者の追加の仕方の委任が要るか"') = '要る');
CREATE VIEW 知らせ(文) AS SELECT '理由: 準備の確かめの結果の決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、work/results/setup/ と work/results/prep/ の report.json と trace.md を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ trial.sql
-- 決めた結果の trial の合否。入力: リポジトリ:=<アプリのリポジトリ> 結果=<結果の JSON>
-- 先に: まとめ.sql/共通の前.sql
-- 後に: まとめ.sql/共通の後.sql
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 要る字(f TEXT, s TEXT, why TEXT);
INSERT INTO 要る字 VALUES ('e2e.config.ts', '../../e2e.config.ts', 'e2e/ の設定を読み込む行'), ('tests/auth.setup.e2e.ts', '../../../lib/auth.setup.e2e.ts', 'ログインの setup を読み込む行'), ('tests/試し-最初の画面.e2e.ts', 'ログインのあとの最初の画面を開ける', '題名「ログインのあとの最初の画面を開ける」のテスト'), ('tests/試し-最初の画面.e2e.ts', 'toHaveURL', '開いた画面の URL の確かめ');
INSERT INTO 候補 SELECT '中身の ' || f, why || 'がない', '「' || s || '」を持つ' || why || 'を書く' FROM 要る字 n, r WHERE instr((SELECT e.value FROM json_each(r.j, '$."中身"') e WHERE e.key = n.f), s) = 0;
CREATE VIEW 知らせ(文) AS SELECT '理由: 実行の方法の確認の決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、準備情報の ログイン.urls.homeUrl と lib/users.mjs の利用者を確かめてから、もう一度実行する。' WHERE EXISTS (SELECT 1 FROM 問題);
-- ■ 共通の前.sql
-- 決めた結果の 10 の決まりが、前に流す。表「r」(結果の JSON)、「候補」(外れ)、「根拠」(引用を確かめる物)、「元」(元のテストケースの JSON の事実)を作る
CREATE TABLE r AS SELECT CASE WHEN json_type(中身) = 'object' THEN 中身 ELSE '{}' END AS j, 中身 AS all_ FROM ファイル WHERE 名前 = '結果';
CREATE TABLE repo AS SELECT 解く(値) AS p FROM 値 WHERE 名前 = 'リポジトリ';
CREATE TABLE 候補(場所 TEXT, 理由 TEXT, 直し方 TEXT);
CREATE TABLE 根拠(場所 TEXT, ev TEXT);
-- 決まり/まとめ.sql/元のテストケース.sql を先に流さない決まりでは、空の表になる
CREATE TABLE IF NOT EXISTS 事実(j TEXT);
CREATE TABLE IF NOT EXISTS 元の止め(理由 TEXT, 直し方 TEXT);
CREATE VIEW 元あり AS SELECT 1 AS x FROM 事実 WHERE json_type(j, '$.ids') = 'array';
CREATE VIEW ids AS SELECT e.key AS k, e.value AS id FROM 事実, json_each(j, '$.ids') e;
CREATE VIEW ids列 AS SELECT ifnull(group_concat(id, '、' ORDER BY k), '') AS s FROM ids;
CREATE VIEW 元の字 AS SELECT ifnull((SELECT j ->> '$.text' FROM 事実), '') AS s;
-- ■ 共通の後.sql
-- 決めた結果の 10 の決まりが、後に流す。値が「決まらない」の欄があれば、その行だけを出し、ほかは、候補の外れと、根拠の引用の外れを出す
CREATE TABLE 根拠実 AS SELECT b.rowid AS n, 場所, ev,
  ifnull(json_type(ev) = 'object' AND json_type(ev, '$.file') = 'text' AND ev ->> '$.file' <> '' AND json_type(ev, '$.line') IN ('integer', 'real') AND 整数か(ev ->> '$.line')
    AND json_type(ev, '$.quote') = 'text' AND ev ->> '$.quote' <> '', 0) AS 形, ev ->> '$.file' AS file, ev ->> '$.line' AS line, ev ->> '$.quote' AS quote FROM 根拠 b;
INSERT INTO 候補 SELECT 場所, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(整数)と、その行にある字 quote の 3 つにする' FROM 根拠実 WHERE NOT 形;
CREATE TABLE 根拠読 AS SELECT g.*, repo.p AS base, 在るか(つなぐ(repo.p, file)) AS 在る FROM 根拠実 g, repo WHERE 形;
INSERT INTO 候補 SELECT 場所, '根拠のファイル ' || file || ' がない', 'file を、' || base || ' からのパスで、あるファイルにする' FROM 根拠読 WHERE NOT 在る;
CREATE TABLE 根拠行 AS SELECT g.*, (SELECT x.value FROM json_each(分ける(全文(つなぐ(g.base, g.file)), '\r?\n')) x WHERE x.key = g.line - 1) AS 文 FROM 根拠読 g WHERE 在る;
INSERT INTO 候補 SELECT 場所, file || ' に ' || 字(line) || ' 行目がない', 'line を、' || file || ' の行の数以下にする' FROM 根拠行 WHERE 文 IS NULL;
INSERT INTO 候補 SELECT 場所, file || ' の ' || 字(line) || ' 行目が、引用「' || quote || '」を持たない', 'quote を、' || file || ' の ' || 字(line) || ' 行目にある字にするか、line を、引用がある行にする' FROM 根拠行
  WHERE 文 IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(分ける(quote, '<パスワードの字>')) p WHERE p.value <> '' AND instr(文, p.value) = 0);
CREATE TABLE 未決 AS SELECT rtrim(replace(substr(t.fullkey, 3), '"', ''), '.') AS 場所 FROM r, json_tree(r.all_) t WHERE t.type = 'text' AND t.atom = '決まらない';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, '値が「決まらない」で、決めていない', '決めるのに要る材料(アプリのコード、アプリの文書)を追加して、決める step からやり直す', 1 FROM 未決
  UNION ALL SELECT 場所, 理由, 直し方, 1 FROM 候補 WHERE NOT EXISTS (SELECT 1 FROM 未決);
INSERT INTO 要る入力 SELECT '元の中身', 理由, 直し方 FROM 元の止め;
INSERT INTO 要る入力 VALUES ('リポジトリ', '呼び出しの誤り: 引数が足りない', 'リポジトリ:=<アプリのリポジトリのパス> と 結果=<結果の JSON> を付けて実行し直す'), ('結果', '呼び出しの誤り: 引数が足りない', 'リポジトリ:=<アプリのリポジトリのパス> と 結果=<結果の JSON> を付けて実行し直す');
-- ■ 前の版がないの後.sql
-- 前の版の lib/data.ts がないときは、呼び出しの誤り(終了コード 2)だけを出す
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 前の版の lib/data.ts がない: ' || p, 'アプリのリポジトリのパスを直して実行し直す', 2 FROM 前 WHERE NOT 在る
  UNION ALL SELECT 場所, '値が「決まらない」で、決めていない', '決めるのに要る材料(アプリのコード、アプリの文書)を追加して、決める step からやり直す', 1 FROM 未決 WHERE EXISTS (SELECT 1 FROM 前 WHERE 在る)
  UNION ALL SELECT 場所, 理由, 直し方, 1 FROM 候補 WHERE NOT EXISTS (SELECT 1 FROM 未決) AND EXISTS (SELECT 1 FROM 前 WHERE 在る);
