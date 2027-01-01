-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ e2eを動かす-trial.sql
-- 実行の方法の確認の report.json から、合格した試しのテストの題名と、落ちたテストを読む。読めない report は 0 件
CREATE VIEW 本文 AS SELECT CASE WHEN json_valid(t) THEN t ELSE '{}' END AS j FROM (SELECT json_extract(中身, '$') AS t FROM 値 WHERE 名前 = 'report');
CREATE VIEW 行 AS SELECT x.key AS n, json_extract(x.value, '$.status') AS status, json_extract(x.value, '$.titlePath') AS titles
  FROM 本文, json_each(CASE WHEN json_type(本文.j, '$.run.results') = 'array' THEN json_extract(本文.j, '$.run.results') ELSE '[]' END) AS x
  WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 文 AS
  SELECT 1 AS g, n, json_extract(titles, '$[#-1]') AS line FROM 行 WHERE status = 'passed'
  UNION ALL SELECT 2, n, (SELECT group_concat(value, ' > ') FROM (SELECT value FROM json_each(titles) ORDER BY key)) || ': ' || coalesce(status, 'undefined') FROM 行 WHERE status IS NOT 'passed';
CREATE VIEW 出力(名前, 値) AS
  SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 文 ORDER BY g, n))
  UNION ALL SELECT 'passedCount', CAST((SELECT count(*) FROM 文 WHERE g = 1) AS TEXT);
-- ■ lib-data.sql
-- lib/data.ts の作り直す全文(ビュー「本文」)と、今の lib/data.ts の状態(ビュー「今data」)。決まり/まとめ.sql/write-db-crud.sql と 決まり/まとめ.sql/write-prep-decision-files.sql が「-- 先に:」で読む
-- 全文は assets/ の lib-data- で始まるファイルの、頭の 2 行、DB の種類ごとの部分(sqlite と postgres は RETURNING の部分も)、種類によらない部分を、この順につないだ字
CREATE TABLE 雛形の部分(kind TEXT, o INTEGER, 名 TEXT);
INSERT INTO 雛形の部分 VALUES ('sqlite',1,'head'),('sqlite',2,'sqlite'),('sqlite',3,'returning'),('sqlite',4,'common'),
  ('postgres',1,'head'),('postgres',2,'postgres'),('postgres',3,'returning'),('postgres',4,'common'),
  ('mysql',1,'head'),('mysql',2,'mysql'),('mysql',4,'common'),('sqlserver',1,'head'),('sqlserver',2,'sqlserver'),('sqlserver',4,'common');
CREATE VIEW data先 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '種類') AS kind, rtrim((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '/') || '/lib/data.ts' AS 先, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE VIEW 本文 AS SELECT (SELECT group_concat(t, '') FROM (SELECT 全文(skill || '/assets/lib-data-' || 名 || '.ts') AS t FROM 雛形の部分, data先 d WHERE 雛形の部分.kind = d.kind ORDER BY o)) AS t;
-- 今の中身の行。頭の 5 行のどれかがプロジェクトの行なら、プロジェクトが持つ。前の版が書いた行を持てば、前の版
CREATE VIEW data行 AS SELECT j.key AS i, trim(j.value, char(32, 9, 10, 11, 12, 13, 160, 12288, 65279)) AS l FROM data先, json_each(分ける(全文(先), char(10))) j WHERE 全文(先) IS NOT NULL;
CREATE VIEW 今data AS SELECT 先, 在るか(先) AS ある, 全文(先) AS t,
  EXISTS(SELECT 1 FROM data行 WHERE i < 5 AND l = '// プロジェクトが持つ。スキルは上書きしない') AS project,
  (SELECT l FROM data行 WHERE l IN ('// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──', '// ── 汎用の DB の操作、ここまで ──') ORDER BY i LIMIT 1) AS 印
  FROM data先;
-- ■ write-db-crud.sql
-- 目的: lib/data.ts の全体を、DB の種類に合う汎用の操作で作り直す。プロジェクトが持つ lib/data.ts と、前の版が書いた行を持つ lib/data.ts は書かない
-- 引数: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/write-db-crud.sql" フォルダ:="<e2e のフォルダ>" 種類:=<sqlite か postgres か mysql か sqlserver>
-- 終了コード: 0 は書けたか、中身が同じで書かなかった。2 は呼び出しの誤りか、書けない。5 はプロジェクトが持つので書かなかった。6 は前の版が書いた行があるので書かなかった
-- 先に: まとめ.sql/lib-data.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, kind FROM data先;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: e2e のフォルダか DB の種類が渡されていない。直し方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/write-db-crud.sql" フォルダ:="<e2e のフォルダ>" 種類:=<sqlite か postgres か mysql か sqlserver> の形で実行し直す(4 つ以外の DB は、スキルが lib/data.ts を書かないので、プロジェクトが書き、頭の 2 行目を「// プロジェクトが持つ。スキルは上書きしない」にする)', NULL, 2 FROM 引 WHERE ifnull(dir, '') = '' OR ifnull(kind, '') NOT IN ('sqlite', 'postgres', 'mysql', 'sqlserver')
  UNION ALL SELECT 'フォルダ', '呼び出しの誤り: フォルダがない: ' || dir || '。直し方: アプリのリポジトリの e2e/ のパスを渡して実行し直す', NULL, 2 FROM 引 WHERE NOT フォルダか(dir)
  UNION ALL SELECT '持ち主', '書かなかった: lib/data.ts はプロジェクトが持つ(頭に「// プロジェクトが持つ。スキルは上書きしない」の行がある)。汎用の操作の 7 つの関数を、プロジェクトの lib/data.ts が書き出すかは、準備の検査 crud で確かめる。直し方: スキルに書かせるときは、頭の行を消して実行し直す。プロジェクトが持つままにするときは、何もせずに次へ進む', NULL, 5 FROM 今data WHERE project
  UNION ALL SELECT '印', '前の版が書いた行: ' || 印 || '。そのほかの行を lib/services/app-data.ts に移してから流し直す。直し方: リファレンス「準備のファイルの書き方」の章「古い方法」の手順で、lib/data.ts を移して消してから、同じコマンドを実行し直す', NULL, 6 FROM 今data WHERE 印 IS NOT NULL AND NOT project;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', (SELECT t FROM 本文))) FROM 今data WHERE t IS NOT (SELECT t FROM 本文)
  UNION ALL SELECT '表示', json_array(CASE WHEN t IS (SELECT t FROM 本文) THEN '変更なし: lib/data.ts(' || (SELECT kind FROM 引) || ')' ELSE '書いた: lib/data.ts(' || (SELECT kind FROM 引) || '。全体を作り直した)' END) FROM 今data
  UNION ALL SELECT '書けない', json_object('理由', '呼び出しの誤り: lib/data.ts を書けない', '次', 'e2e/lib/ の書き込みの権限を直して実行し直す');
-- ■ write-prep-decision-files.sql
-- 目的: 準備のファイルの決定の JSON の欄「中身」のファイルと、DB の種類が project でないときの lib/data.ts を、今の中身と比べて書く。この実行の前からあり中身が違うファイルがあるときは、yes がなければ書かずに上書きするパスを出す。前の版が書いた行を持つ lib/data.ts は、移し方の中身を書いて、同じ回に作り直す
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-prep-decision-files.sql 決定="<準備のファイルの決定の JSON>" フォルダ:="<e2e のフォルダ>" 種類:=<sqlite か postgres か mysql か sqlserver か project> 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] [移し方="<前の版の data.ts の移し方の JSON>"]
-- 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、読めないか書けない。4 は上書きするファイルがあり yes がないので書かなかった。6 は lib/data.ts が前の版が書いた行を持ち、移し方がないので、どのファイルも書かなかった
-- 先に: まとめ.sql/lib-data.sql
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '控え') AS 控え, (SELECT 値 FROM 値 WHERE 名前 = '決定のパス') AS 決定, (SELECT 値 FROM 値 WHERE 名前 = '移し方のパス') AS 移し方, kind, ifnull(kind, '') <> 'project' AS crud, EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes' AND 値 = '1') AS yes FROM data先;
-- 前の版が書いた行を持つ lib/data.ts だけは、移し方の中身を決定の中身に重ねる
CREATE VIEW 古い AS SELECT crud AND EXISTS(SELECT 1 FROM 今data WHERE 印 IS NOT NULL AND NOT project) AS y FROM v;
-- 前の版が書いた行があり移し方がないときは、どのファイルも書かずに 6
CREATE VIEW 止め AS SELECT y AND (SELECT 移し方 FROM v) IS NULL AS y FROM 古い;
CREATE VIEW 中身の欄 AS SELECT CAST(j.key AS TEXT) AS rel, j.type AS 型, j.value AS body, 1 AS o, j.id AS id FROM ファイル f, json_each(f.中身, '$."中身"') j WHERE f.名前 = '決定' AND json_type(f.中身, '$."中身"') IN ('object', 'array')
  UNION ALL SELECT CAST(j.key AS TEXT), j.type, j.value, 2, j.id FROM 古い, ファイル f, json_each(f.中身, '$."中身"') j WHERE 古い.y AND f.名前 = '移し方' AND json_type(f.中身, '$."中身"') IN ('object', 'array');
CREATE VIEW ファイルの行 AS SELECT a.rel, a.型, a.body, rtrim(v.dir, '/') || '/' || a.rel AS 先, a.o * 1000000 + a.id AS n FROM v, 中身の欄 a
  WHERE a.o = (SELECT max(o) FROM 中身の欄 b WHERE b.rel = a.rel) AND NOT (v.crud AND a.rel = 'lib/data.ts');
CREATE VIEW 比べた AS SELECT rel, 型, body, 先, n, CASE WHEN NOT 在るか(先) THEN 'ない' WHEN 全文(先) IS NULL THEN '読めない' WHEN 型 = 'text' AND 全文(先) = body THEN '同じ' ELSE '違う' END AS s FROM ファイルの行
  UNION ALL SELECT 'lib/data.ts', 'text', (SELECT t FROM 本文), d.先, 9000000000, CASE WHEN NOT d.ある THEN 'ない' WHEN d.project THEN '同じ' WHEN d.t IS (SELECT t FROM 本文) THEN '同じ' ELSE '違う' END FROM v, 今data d WHERE v.crud;
CREATE VIEW 控えの行 AS SELECT j.value AS rel, j.type AS 型 FROM v, json_each(CASE WHEN json_type(読み解く(全文(控え))) = 'array' THEN 全文(控え) ELSE '[]' END) j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, 'write-prep-decision-files の引数の形が違う' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/write-prep-decision-files.sql" 決定="<準備のファイルの決定の JSON>" フォルダ:="<e2e のフォルダ>" 種類:=<DB の種類> 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] [移し方="<前の版の data.ts の移し方の JSON>"] の形で実行し直す。' AS 直し方, 2 AS 終了 FROM v WHERE ifnull(決定, '') = '' OR ifnull(dir, '') = '' OR ifnull(kind, '') = '' OR ifnull(控え, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 決定, 決定 || ' を読めない(' || e.値 || ')。', '準備のファイルの中身を決める step からやり直す。', 2 FROM v, 値 e WHERE e.名前 = '決定の誤り'
  UNION ALL SELECT 3, 'DB の種類', d.先 || ' を今の中身と比べられない(呼び出しの誤り: e2e のフォルダがないか、DB の種類 ' || v.kind || ' が分からない)。', '準備情報の `データ.db.kind` と、' || rtrim(dir, '/') || '/lib を読めるかを確かめてから、もう一度依頼する。', 2 FROM v, data先 d WHERE crud AND (v.kind NOT IN ('sqlite', 'postgres', 'mysql', 'sqlserver') OR NOT フォルダか(dir))
  UNION ALL SELECT 4, 移し方, 移し方 || ' を読めない(' || e.値 || ')。', '前の版の lib/data.ts の移し方を決める step からやり直す。', 2 FROM v, 古い, 値 e WHERE 古い.y AND e.名前 = '移し方の誤り'
  UNION ALL SELECT 6, 'フォルダ', (SELECT group_concat(先, '、') FROM (SELECT 先 FROM 比べた WHERE s = '読めない' ORDER BY n)) || ' を読めない。', dir || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM v WHERE EXISTS(SELECT 1 FROM 比べた WHERE s = '読めない') AND NOT (SELECT y FROM 止め)
  UNION ALL SELECT 7, 控え, 控え || ' が、この実行で書いたファイルのパスの配列の JSON でない。', 控え || ' を消してから、もう一度依頼する。', 2 FROM v WHERE NOT (SELECT y FROM 止め) AND 在るか(控え) AND (ifnull(json_type(読み解く(全文(控え))), '') <> 'array' OR EXISTS(SELECT 1 FROM 控えの行 WHERE 型 <> 'text' OR rel = '') OR (SELECT count(*) - count(DISTINCT rel) FROM 控えの行) > 0)
) ORDER BY o;
-- この実行の前からあり中身が違うファイルだけを、書く前に聞く
CREATE VIEW 聞く AS SELECT rel, n FROM 比べた, v WHERE s = '違う' AND NOT yes AND rel NOT IN (SELECT rel FROM 控えの行);
CREATE VIEW 書く行 AS SELECT * FROM 比べた WHERE s <> '同じ' ORDER BY n;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array('前の版が書いた行: lib/data.ts') FROM 止め WHERE y
  UNION ALL SELECT '終了', '6' FROM 止め WHERE y
  UNION ALL
SELECT '表示', json_group_array('上書き: ' || rel) FROM (SELECT rel FROM 聞く ORDER BY n) WHERE NOT (SELECT y FROM 止め) HAVING count(*) > 0
  UNION ALL SELECT '終了', '4' WHERE NOT (SELECT y FROM 止め) AND EXISTS(SELECT 1 FROM 聞く)
  UNION ALL SELECT '書く', (SELECT json_group_array(json_object('先', 先, '中身', CASE WHEN 型 = 'text' THEN body END, '控え', rel)) FROM 書く行) WHERE NOT EXISTS(SELECT 1 FROM 聞く) AND NOT (SELECT y FROM 止め)
  UNION ALL SELECT '控え', json_quote(控え) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', dir || ' に書けるかを確かめてから、もう一度依頼する。', '止める', json('true')) FROM v
  UNION ALL SELECT '表示', json_array(json_object('compared', json((SELECT json_group_object(rel, s) FROM (SELECT rel, s FROM 比べた ORDER BY n))), 'written', json((SELECT json_group_array(rel) FROM 書く行)), 'notes', json('[]'))) WHERE NOT EXISTS(SELECT 1 FROM 聞く) AND NOT (SELECT y FROM 止め);
-- ■ write-record.sql
-- 目的: 実行者が一時フォルダに書いた記録の節 1 つを記録の形で確かめて、記録へ書く。工程を受け取るスキルは cases/<工程>/記録.json の欄「節」の末尾に追加し(末尾が同じ節なら書かない)、受け取らないスキルは info/記録.json を {工程: なし, 節: [節]} にする(同じ中身なら書かない)
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-record.sql 節="<記録の節のパス>" フォルダ:="<e2e のフォルダ>" [工程:=<工程>]
-- 書くもの: 記録のファイル。標準出力に「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 1 行
-- 終了コード: 0 は書いたか、同じで書かなかった。1 は節か今の記録が記録の形に合わない。2 は呼び出しの誤りか、読めないか書けない
-- 先に: まとめ.sql/記録の入力.sql
-- 先に: ../shared/まとめ.sql/記録.sql
DROP VIEW 問題;
DROP VIEW 出す物;
DROP TABLE 要る入力;
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = '節のパス') AS 節のパス, (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage,
  ifnull((SELECT json_extract(読み解く(全文(s.値 || '/assets/共通のスクリプトの値.json')), '$."工程と元のJSONを受け取る"') FROM 値 s WHERE s.名前 = 'スキルのフォルダ'), 0) AS 工程あり;
CREATE VIEW 先の道 AS SELECT *, rtrim(dir, '/') || CASE WHEN 工程あり THEN '/cases/' || stage || '/記録.json' ELSE '/info/記録.json' END AS 先 FROM 引;
CREATE VIEW 今の AS SELECT *, 在るか(先) AS ある, 全文(先) AS t FROM 先の道;
CREATE VIEW 足す AS SELECT json(中身) AS s FROM ファイル WHERE 名前 = '節';
CREATE VIEW 状態 AS SELECT *, CASE WHEN NOT ある THEN 'ない' WHEN 工程あり THEN CASE WHEN (SELECT json(j.value) FROM json_each(t, '$."節"') j ORDER BY j.key DESC LIMIT 1) IS (SELECT s FROM 足す) THEN '同じ' ELSE '違う' END
    WHEN t = (SELECT 中身 FROM 書く中身) THEN '同じ' ELSE '違う' END AS 状 FROM 今の;
CREATE VIEW 書く中身 AS SELECT json_pretty(json_object('工程', 'なし', '節', json_array(json(s))), '  ') || char(10) AS 中身 FROM 足す;
-- 足す節の番号(確かめる記録の最後)。これより前の番号の外れは、今の記録のもの
CREATE VIEW 末 AS SELECT ifnull(json_array_length(中身, '$."節"'), 0) - 1 AS n FROM ファイル WHERE 名前 = '元';
CREATE VIEW 節の外れ AS SELECT CASE WHEN (SELECT 工程あり FROM 引) AND 文 GLOB '節[[]*' THEN substr(文, instr(文, '.') + 1) ELSE 文 END AS 文, s, a, b, c, e FROM 外れ, 末 WHERE s = n;
CREATE VIEW 前の外れ AS SELECT 文, s, a, b, c, e FROM 外れ, 末 WHERE s < n OR n < 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, '決まり/まとめ.sql/write-record.sql の引数が足りないか多い' AS 理由, CASE WHEN 工程あり THEN '"<記録の節のパス>" "<e2e のフォルダ>" <工程> を渡して、もう一度実行する。' ELSE '"<記録の節のファイルのパス>" "<e2e のフォルダ>" を渡して、もう一度実行する。' END AS 直し方, 2 AS 終了 FROM 引
    WHERE ifnull(節のパス, '') = '' OR ifnull(dir, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') OR CASE WHEN 工程あり THEN ifnull(stage, '') = '' OR stage GLOB '.*' OR instr(stage, '/') OR instr(stage, '\') ELSE stage IS NOT NULL END
  UNION ALL SELECT 2, 節のパス, 節のパス || ' を JSON として読めない(' || e.値 || ')', CASE WHEN 工程あり THEN 'references/記録と準備の検査.md の章「記録の雛形」の形の節 1 つの JSON を一時フォルダに書いてから、もう一度実行する。' ELSE '記録の節の JSON を一時フォルダに書いてから、もう一度実行する。' END, 2 FROM 引, 値 e WHERE e.名前 = '節の誤り'
  UNION ALL SELECT 3, '節', (SELECT group_concat(CASE WHEN 工程あり THEN '記録の節の形の外: ' || 文 ELSE '記録の節が記録の形に合わない: ' || 文 || '。references/記録と準備の検査.md の章「記録の雛形」の形で書き直す。' END, char(10)) FROM (SELECT * FROM 節の外れ ORDER BY s, a, b, c, e)) || CASE WHEN 工程あり THEN char(10) || 'references/記録と準備の検査.md の章「記録の雛形」の形で節を書き直す。' ELSE '' END, NULL, 1 FROM 引 WHERE EXISTS(SELECT 1 FROM 節の外れ)
  UNION ALL SELECT 4, 先, 先 || ' を JSON として読めない', 先 || ' を直すか別の場所に写してから、もう一度依頼する。', 2 FROM 今の WHERE 工程あり AND ある AND ifnull(json_valid(t), 0) = 0
  UNION ALL SELECT 4, 先, 先 || ' を読めない', 先 || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 今の WHERE NOT 工程あり AND ある AND t IS NULL
  UNION ALL SELECT 5, 先, ifnull((SELECT group_concat('今の記録.json の形の外: ' || 文, char(10)) || char(10) FROM (SELECT * FROM 前の外れ ORDER BY s, a, b, c, e)), '') || 先 || ' が記録の形に合わない。' || 先 || ' を直すか別の場所に写してから、もう一度依頼する。', NULL, 1 FROM 今の
    WHERE 工程あり AND ある AND (EXISTS(SELECT 1 FROM 前の外れ) OR json_extract(t, '$."工程"') IS NOT stage OR (SELECT count(*) FROM json_each(t) WHERE key NOT IN ('工程', '節')) > 0)
  ) ORDER BY o;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', CASE WHEN 工程あり THEN json_pretty(CASE WHEN ある THEN json_insert(t, '$."節"[#]', json((SELECT s FROM 足す))) ELSE json_object('工程', stage, '節', json_array(json((SELECT s FROM 足す)))) END, '  ') || char(10) ELSE (SELECT 中身 FROM 書く中身) END)) FROM 状態 WHERE 状 <> '同じ'
  UNION ALL SELECT '表示', json_array(状 || ': ' || 先) FROM 状態
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', dir || '/ に書けるかを確かめてから、もう一度依頼する。') FROM 引;
-- ■ 依存の入れ方.sql
-- 依存と e2e の入れ方の JSON(step 5-4)の合否。入力: 結果(decide-e2e-install.mjs が読んだ JSON の値)。形は references/依存と e2e の入れ方.schema.json。理由は、標準エラーに出す行の全文
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果');
CREATE TABLE r AS SELECT 中身 AS j, 形の外れ(道(スキルのフォルダ(), 'references/依存と e2e の入れ方.schema.json'), NULL, 中身) AS 形 FROM ファイル WHERE 名前 = '結果';
-- 形のファイルを読めないとき(形の code が 2)は、判定できないので、終了を 2 にして、その行だけを出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '形', (SELECT value FROM json_each(形, '$.lines') LIMIT 1), NULL, 2 FROM r WHERE 形 ->> 'code' = 2
  UNION ALL SELECT * FROM (SELECT '形', e.value, NULL, 1 FROM r, json_each(形, '$.lines') e WHERE 形 ->> 'code' <> 2 ORDER BY e.key)
  UNION ALL SELECT '/アプリの依存の入れ方', '欄「アプリの依存の入れ方」が「決まらない」。準備情報の 環境.facts の行「依存のパッケージの入れ方と、使う実行ファイルのパス」を確かめて決める。直し方: 入れるコマンドか「入れない」を書く。', '入れるコマンドか「入れない」を書く', 1
    FROM r WHERE 形 ->> 'code' <> 2 AND json_type(j) = 'object' AND j ->> 'アプリの依存の入れ方' = '決まらない';
-- 任意の入力 入れ方({app, removes, how})があるときの終了コード。0 は入れる前に聞く、5 は聞くものがない
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', iif(中身 ->> '$.app' IS NOT '入れない' OR 中身 ->> '$.removes' OR 中身 ->> '$.how' IN ('npm install', 'npm ci'), 0, 5) FROM ファイル WHERE 名前 = '入れ方';
