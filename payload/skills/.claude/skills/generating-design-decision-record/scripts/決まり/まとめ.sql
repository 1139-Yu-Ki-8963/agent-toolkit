-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-conflicts.sql
-- step 4-2 の 食い違い.json の組の 2 つの文が、違う番号で、振り分けの表で規則になった文にあり、組が重ならず、理由が 1 行かを確かめ、答えが「決まらない」の組があれば 5。
-- 形は呼び出しの --形 で確かめる(食い違い は終了コード 1、振り分け-<番号> は 2)。振り分け-<番号> は、一時フォルダにある件数だけ渡す。
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/check-conflicts.sql --BOMを残す --任意 食い違い --終了 食い違い=1,1 --形 食い違い=<食い違い.schema.json> --終了 振り分け-1=2,2 --形 振り分け-1=<文の振り分け.schema.json> 一時:=<フォルダ> 振り分け-1=<パス> 食い違い=<パス>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS dir;
-- 文の番号の一覧(ルールの文書の番号ごと)
CREATE VIEW 文 AS SELECT CAST(substr(f.名前, 6) AS INTEGER) AS doc, json_extract(j.value, '$.番号') AS n, json_extract(j.value, '$.案') AS 案, json_extract(j.value, '$.text') AS text
  FROM ファイル f, json_each(f.中身, '$.文') j WHERE f.名前 GLOB '振り分け-*';
CREATE VIEW 渡し忘れ AS SELECT j.value AS 名前 FROM 一時, json_each(一覧(dir, 0)) j
  WHERE regexp('^振り分け-[0-9]+\.json$', j.value) AND NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = substr(j.value, 1, length(j.value) - 5));
CREATE VIEW 組 AS SELECT j.key AS i, json_extract(j.value, '$.文[0]') AS a, json_extract(j.value, '$.文[1]') AS b,
  json_extract(j.value, '$.理由') AS 理由, json_extract(j.value, '$.答え') AS 答え
  FROM ファイル f, json_each(f.中身, '$.組') j WHERE f.名前 = '食い違い';
CREATE VIEW 指す番号 AS SELECT i, pos, v, CAST(substr(v, 1, instr(v, ':') - 1) AS INTEGER) AS doc, CAST(substr(v, instr(v, ':') + 1) AS INTEGER) AS n
  FROM (SELECT i, 0 AS pos, a AS v FROM 組 UNION ALL SELECT i, 1, b FROM 組);
CREATE VIEW つながりの外れ AS SELECT i, pos, '/組/' || i || '/文: 値 ' || v || ' の指す番号 ' || n || ' が 振り分け-' || doc || '.json に'
  || CASE WHEN EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '振り分け-' || doc) THEN 'ない' ELSE 'ない(ファイルがない)' END
  || '。直し方: 値を 振り分け-' || doc || '.json の文の「番号」に直す' AS t
  FROM 指す番号 x WHERE NOT EXISTS(SELECT 1 FROM 文 m WHERE m.doc = x.doc AND m.n = x.n);
CREATE VIEW 規則の文 AS SELECT doc || ':' || n AS k FROM 文 WHERE 案 GLOB '規則: *';
CREATE VIEW 中身の外れ(i, 順, t) AS
  SELECT i, 0, '組 ' || (i + 1) || ' の「文」が、違う 2 つの番号でない' FROM 組 WHERE a = b
  UNION ALL SELECT i, 1, '組 ' || (i + 1) || ' の文 ' || a || ' が、表で規則になった文にない' FROM 組 WHERE a <> b AND a NOT IN (SELECT k FROM 規則の文)
  UNION ALL SELECT i, 2, '組 ' || (i + 1) || ' の文 ' || b || ' が、表で規則になった文にない' FROM 組 WHERE a <> b AND b NOT IN (SELECT k FROM 規則の文)
  UNION ALL SELECT i, 3, '組 ' || (i + 1) || ' が、前の組と同じ' FROM 組 x WHERE a <> b
    AND EXISTS(SELECT 1 FROM 組 y WHERE y.i < x.i AND y.a <> y.b AND min(y.a, y.b) = min(x.a, x.b) AND max(y.a, y.b) = max(x.a, x.b))
  UNION ALL SELECT i, 4, '組 ' || (i + 1) || CASE WHEN 刈る(理由) = '' OR instr(刈る(理由), char(10)) > 0 THEN ' の「理由」が、空か改行を持つ' ELSE ' の「理由」が、決定の記録の区切りの文字の並びを持つ' END
    FROM 組 WHERE a <> b AND (刈る(理由) = '' OR instr(刈る(理由), char(10)) > 0 OR instr(理由, '」(入れなかった理由') > 0);
CREATE VIEW 外れの文 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM つながりの外れ)
  THEN (SELECT group_concat(t, '。' ORDER BY i, pos) FROM つながりの外れ)
  ELSE (SELECT group_concat(t, '。' ORDER BY i, 順) FROM 中身の外れ) END AS s;
CREATE VIEW 決まらない AS SELECT i, '「' || (SELECT text FROM 文 WHERE doc || ':' || n = a LIMIT 1) || '」と「' || (SELECT text FROM 文 WHERE doc || ':' || n = b LIMIT 1) || '」: ' || 理由 AS t
  FROM 組 WHERE 答え = '決まらない';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '一時フォルダ(一時:=)が渡されていない。', 'SKILL.md の step 4-2 の形で、もう一度実行する。', 2 FROM 一時 WHERE dir = ''
  UNION ALL SELECT 名前, '一時フォルダの ' || 名前 || ' が渡されていない。', 'SKILL.md の step 4-2 の形で、すべての 振り分け-<番号>.json を渡して、もう一度実行する。', 2 FROM 渡し忘れ
  UNION ALL SELECT dir || '/食い違い.json', dir || '/食い違い.json がない。', '食い違い.json を書いてから、もう一度実行する。', 2 FROM 一時
    WHERE dir <> '' AND NOT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '食い違い')
  UNION ALL SELECT '食い違い', '食い違う組が、決めた形と合わない(' || s || ')。', '食い違い.json を直して、もう一度実行する。', 1 FROM 外れの文 WHERE s IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 渡し忘れ)
  UNION ALL SELECT '食い違い', '食い違うかが「決まらない」の組が ' || (SELECT count(*) FROM 決まらない) || ' 件ある(' || (SELECT group_concat(t, '。' ORDER BY i) FROM 決まらない) || ')。',
    'ルールの文書の、挙がった組の文を、同じ対象の決まりかが分かる文に直してから、もう一度依頼する。', 5 FROM 外れの文 WHERE s IS NULL AND EXISTS(SELECT 1 FROM 決まらない) AND NOT EXISTS(SELECT 1 FROM 渡し忘れ);
-- ■ check-decision-record.sql
-- 目的: step 6-4 で、プロジェクトの直下に書いた DESIGN.mdの決定の記録.json を読み直し、形のファイル(../共通/references/DESIGN.mdの決定の記録.schema.json)とつながりの一覧(同名の .つながり.json。一時 を渡したとき)で確かめ、JSON の書き方(字下げ 2、末尾の改行 1 つ)、項目の並び、出典の番号、規則の番号、部品の決定と規則の対応、ルールの文書の文が規則の出典と採らなかった決まりと入れなかった決まりの 1 か所にだけあることを確かめ、一時 を渡したときは、状態が新規か版更新のルールの文書の、規則か入れなかった決まりに振り分けた文がすべて記録にあることと、強さの語を持つ行がすべて記録の文にあることも確かめる。ファイルを書くツールに掛かる hook(skill-guard.js と post-tool-use-write-file)は、.json のファイルを確かめないので、この確かめが、書いたあとの確かめになる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-decision-record.sql 記録:="<決定の記録.json のパス>" 結果:="<結果のフォルダ>" [一時:="<一時フォルダのパス>"]
-- 書くもの: なし(標準出力に JSON の 1 行({"problems": [食い違いの 1 文], "uncovered": [記録にない強さの語の行と振り分けた文]}))。終了コードが 0 でないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
-- 終了コード: 0 は食い違いも、記録にない行もない。1 は食い違いか記録にない行がある。2 は呼び出しの誤りか、ファイルを読めない
-- 形とつながりは、項目どうしの食い違いを見る前に確かめる。つながりの基準フォルダは、一時フォルダの 画面の見た目の現状調査結果の場所.json が指すフォルダとする
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数 AS SELECT *, file <> '' AND result <> '' AND ifnull(tmp, '-') <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') AS 良 FROM (SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '記録'), '') AS file, ifnull((SELECT 値 FROM 値 WHERE 名前 = '結果'), '') AS result, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill);
CREATE TABLE 記録の形 AS SELECT 全文(file) AS t, 読み解く(全文(file)) AS j, CASE WHEN 全文(file) IS NULL THEN NULL
    -- 先頭に BOM を持つ JSON は、読む側の JSON.parse が読めないので、「読めない」の外れにする
    WHEN JSONの誤り(file) IS NOT NULL THEN json_array('確かめる JSON ' || file || ' を読めない(' || JSONの誤り(file) || ')。直し方: パスと JSON の書き方を確かめる')
    ELSE 形の外れ(skill || '/references/DESIGN.mdの決定の記録.schema.json', file) -> '$.lines' END AS 形 FROM 引数 WHERE 良;
CREATE TABLE 場所の読み AS SELECT 決まりの結果(skill || '/../共通/scripts/決まり/まとめ.sql/受け渡し.sql', json_object('形', json_object('値', skill || '/references/画面の見た目の現状調査結果の場所.schema.json'), '道', json_object('値', rtrim(tmp, '/') || '/画面の見た目の現状調査結果の場所.json')), '') AS r FROM 引数, 記録の形 WHERE tmp IS NOT NULL AND 形 = '[]';
CREATE TABLE つながりの外れ AS SELECT CASE WHEN 読み解く(全文(inv)) IS NULL THEN json_array('/: つながりを確かめるファイルを読めない(' || (分ける(ifnull(JSONの誤り(inv), ifnull(読めない理由(inv), 'ENOENT: no such file or directory, open ''' || inv || '''')), '\n') ->> 0) || ')。直し方: 画面の見た目の現状調査結果.json のフォルダと、確かめる JSON を確かめる')
    ELSE (SELECT json_group_array((p.value ->> '場所') || ': ' || (p.value ->> '理由') || '。直し方: ' || (p.value ->> '直し方') ORDER BY p.key) FROM json_each(決まりの結果(skill || '/scripts/決まり/まとめ.sql/番号と引用の先.sql', json_object(
      '一覧', json_object('中身', json_object('つながり', 読み解く(全文(skill || '/references/DESIGN.mdの決定の記録.つながり.json')) -> '$.つながり')), '中身', json_object('中身', json(j)), 'プロジェクト', json_object('値', 親(解く(file)))), place), '$.問題') p) END AS l
  FROM (SELECT r ->> '$.出す物.中身.フォルダ' AS place, つなぐ(r ->> '$.出す物.中身.フォルダ', '画面の見た目の現状調査結果.json') AS inv FROM 場所の読み WHERE json_array_length(r, '$.問題') = 0), 引数, 記録の形;
CREATE TABLE 進む AS SELECT 1 AS x FROM 記録の形 WHERE 形 = '[]' AND NOT EXISTS (SELECT 1 FROM つながりの外れ WHERE l <> '[]') AND NOT EXISTS (SELECT 1 FROM 場所の読み WHERE json_array_length(r, '$.問題') > 0);
-- 状態が新規か版更新のルールの文書の、読み取りと、決まりの取り出しの結果。確かめの外れを、いつも同じ順に出すため、ファイルの名前の順に読む
CREATE TABLE 出典の読み AS SELECT *, 決まりの結果(skill || '/../共通/scripts/決まり/まとめ.sql/受け渡し.sql', json_object('形', json_object('値', skill || '/references/ルールの文書の出典.schema.json'), '道', json_object('値', dir || 名)), '') AS r
  FROM (SELECT value AS 名, substr(value, 8, length(value) - 12) AS 番, rtrim(tmp, '/') || '/' AS dir, skill FROM 引数, 進む, json_each(一覧(tmp, 0)) WHERE tmp IS NOT NULL AND value REGEXP '^source-[0-9]+\.json$');
CREATE TABLE 文書の読み AS SELECT 名, 種, r ->> '$.出す物.中身.出典の場所' AS 場所, 決まりの結果(skill || '/../共通/scripts/決まり/まとめ.sql/受け渡し.sql', json_object('形', json_object('値', skill || '/references/' || 形 || '.schema.json'), '道', json_object('値', dir || 頭 || 番 || '.json')), '') AS r
  FROM 出典の読み, (SELECT 1 AS 種, 'ルールの文書の読み取り' AS 形, 'rule-' AS 頭 UNION ALL SELECT 2, '決まりの取り出しの結果', 'rules-') WHERE json_array_length(r, '$.問題') = 0 AND r ->> '$.出す物.中身.状態' IN ('新規', '版更新') AND (種 = 1 OR 在るか(dir || 頭 || 番 || '.json'));
CREATE TABLE 文書の誤り AS SELECT v FROM (SELECT 名, 0 AS 種, r ->> '$.問題[0].理由' AS v FROM 出典の読み UNION ALL SELECT 名, 種, r ->> '$.問題[0].理由' FROM 文書の読み) WHERE v IS NOT NULL ORDER BY 名, 種 LIMIT 1;
-- ルールの文書が 2 つ以上のファイルを持つとき、記録の欄「ファイル」は、すべてのファイルを持つフォルダからの相対パスになる
CREATE TABLE 文書のフォルダ AS WITH RECURSIVE 上(名, d, r) AS (SELECT 名, 親(r ->> '$.出す物.中身.texts[0].file'), r FROM 文書の読み WHERE 種 = 1 AND json_array_length(r, '$.出す物.中身.texts') > 1
    UNION ALL SELECT 名, 親(d), r FROM 上 WHERE d <> 親(d) AND EXISTS (SELECT 1 FROM json_each(r, '$.出す物.中身.texts') f WHERE substr(解く(f.value ->> 'file'), 1, length(rtrim(解く(d), '/')) + 1) <> rtrim(解く(d), '/') || '/'))
  SELECT 名, rtrim(解く(d), '/') || '/' AS d FROM 上 GROUP BY 名 HAVING min(length(解く(d)));
CREATE TABLE 文書 AS SELECT json_group_array(json_object('場所', 場所, '文', ifnull(json(s ->> '$.sentences'), json('[]')), '候補', json((SELECT json_group_array(json_object('番号', c.value -> '番号', 'file', c.value ->> 'file', 'line', c.value -> 'line', 'text', c.value ->> 'text', '記録のファイル', ifnull(substr(解く(c.value ->> 'file'), length(d) + 1), '')) ORDER BY c.key) FROM json_each(s, '$.candidates') c)),
    '振り分けた番号', json(ifnull((SELECT json_group_array(n.value ORDER BY k, x.key, n.key) FROM 文書の読み y, (SELECT 0 AS k, '$.出す物.中身.規則' AS p UNION ALL SELECT 1, '$.出す物.中身.入れなかった決まり'), json_each(y.r, p) x, json_each(x.value, '$.番号') n WHERE y.名 = z.名 AND y.種 = 2), '[]'))) ORDER BY 名) AS d
  FROM (SELECT 文書の読み.名, 場所, r -> '$.出す物.中身' AS s, d FROM 文書の読み LEFT JOIN 文書のフォルダ USING (名) WHERE 種 = 1) z WHERE NOT EXISTS (SELECT 1 FROM 文書の誤り);
CREATE TABLE 比べ AS SELECT 決まりの結果(skill || '/scripts/決まり/まとめ.sql/記録にない文.sql', json_object('記録の字', json_object('値', t), '文書', json_object('中身', json(d))), '') -> '$.出す物' AS r FROM 引数, 進む, 記録の形, 文書 WHERE NOT EXISTS (SELECT 1 FROM 文書の誤り);
CREATE TABLE 行 AS SELECT '形の行' AS 種, j.key AS i, j.value AS l FROM (SELECT 形 AS s FROM 記録の形 UNION ALL SELECT l FROM つながりの外れ), json_each(s) j
  -- 書き方が決まった形(字下げは空白 2 つ、末尾は改行 1 つ)かは、JSON にし直した全文と比べる
  UNION ALL SELECT '食い違い', -1, '書き方が決まった形(字下げは空白 2 つ、末尾は改行 1 つ)でない' FROM 比べ, 記録の形 WHERE t <> json_pretty(j, '  ') || char(10)
  UNION ALL SELECT iif(k.key = '直す文', '直すところ', k.key), x.key, x.value FROM 比べ, json_each(r) k, json_each(k.value) x;
CREATE TABLE 事実 AS SELECT '読めない' AS k, ifnull(読めない理由(file), 'ENOENT') AS v FROM 引数, 記録の形 WHERE t IS NULL
  UNION ALL SELECT '場所の誤り', r ->> '$.問題[0].理由' FROM 場所の読み WHERE json_array_length(r, '$.問題') > 0
  UNION ALL SELECT '文書の誤り', v FROM 文書の誤り
  UNION ALL SELECT '作り直し', '決定の記録を作るスキルをもう一度依頼して、決定の選択の HTML を作り直す。'
  UNION ALL SELECT 'もう一度', '決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す。前の選びは、今の候補にある分だけ、画面の初めの選択に入る。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/check-decision-record.sql の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-decision-record.sql" 記録:="<決定の記録.json のパス>" 結果:="<結果のフォルダ>" [一時:="<一時フォルダのパス>"] の形で、もう一度実行する。', 2 FROM 引数
    WHERE file = '' OR result = '' OR tmp = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT file, '決定の記録 ' || file || ' を読めない(' || v || ')。', 'ファイルのパスと権限を確かめてから、もう一度実行する。', 2 FROM 引数, 事実 WHERE k = '読めない'
  UNION ALL SELECT tmp, 'つながりを確かめる基準のフォルダを読めない(' || v || ')。', (SELECT v FROM 事実 WHERE k = '作り直し'), 2 FROM 引数, 事実 WHERE k = '場所の誤り'
  UNION ALL SELECT tmp, '一時フォルダ ' || tmp || ' の source-<番号>.json か rule-<番号>.json か rules-<番号>.json を読めない(' || v || ')。', (SELECT v FROM 事実 WHERE k = '作り直し'), 2 FROM 引数, 事実 WHERE k = '文書の誤り';
CREATE VIEW 中止(順, 理由, 次) AS
  SELECT 1, '決定の記録 ' || file || '(検査: 書いたあとの確かめ)が、形のファイルかつながりの一覧と合わない(' || (SELECT group_concat(l, '。' ORDER BY i) FROM 行 WHERE 種 = '形の行' AND i < 10) || ')。', (SELECT v FROM 事実 WHERE k = 'もう一度')
    FROM 引数 WHERE EXISTS(SELECT 1 FROM 行 WHERE 種 = '形の行')
  UNION ALL SELECT 2, '決定の記録 ' || file || '(検査: 書いたあとの確かめ)が、決めた形と合わない(' || (SELECT group_concat(t, '。' ORDER BY a, i) FROM (
      SELECT CASE 種 WHEN '食い違い' THEN 0 ELSE 1 END AS a, i, CASE 種 WHEN '食い違い' THEN l ELSE '記録にない行 ' || l END AS t FROM 行 WHERE 種 IN ('食い違い', '記録にない') ORDER BY a, i LIMIT 10)) || ')。',
    (SELECT replace(v, '選び直す。', '選び直す' || ifnull('(直すところ: ' || (SELECT group_concat(l, '、' ORDER BY i) FROM 行 WHERE 種 = '直すところ') || ')', '') || '。') FROM 事実 WHERE k = 'もう一度')
    FROM 引数 WHERE EXISTS(SELECT 1 FROM 行 WHERE 種 IN ('食い違い', '記録にない'));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
      'problems', json((SELECT json_group_array(l ORDER BY i) FROM 行 WHERE 種 = CASE WHEN EXISTS(SELECT 1 FROM 行 WHERE 種 = '形の行') THEN '形の行' ELSE '食い違い' END)),
      'uncovered', json((SELECT json_group_array(l ORDER BY i) FROM 行 WHERE 種 = '記録にない'))) || '')
  UNION ALL SELECT '後で中止', json_object('理由', 理由, '次', 次, '終了', 1) FROM (SELECT * FROM 中止 ORDER BY 順 LIMIT 1);
-- ■ check-existing-record.sql
-- 目的: step 3-3 で、プロジェクトの直下に DESIGN.mdの決定の記録.json があるとき、読む直前に、形のファイル(../共通/references/DESIGN.mdの決定の記録.schema.json)で確かめる(前の決定の引き継ぎが、形の違う項目を黙って落とさないため)。ファイルがないときは、前の決定がないものとして、何もせずに終わる。前の記録が指す番号は、前の画面の見た目の現状調査結果の番号なので、今の画面の見た目の現状調査結果とのつながりは、ここでは確かめない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-existing-record.sql プロジェクト:="<プロジェクトのフォルダ>"
-- 書くもの: なし(標準出力に JSON の 1 行({"記録": あるか、"値": 件数、"部品": 件数}))
-- 終了コード: 0 は読める(記録がないときを含む)。1 は読めない項目がある。2 は呼び出しの誤りか、記録を読めない
-- 字を守る
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'), '') AS project;
CREATE VIEW 記録 AS SELECT rtrim(project, '/') || '/DESIGN.mdの決定の記録.json' AS file FROM 引数;
-- 前の版の記録は、欄の名前「役割」を「値の使いみち」に読み替え、番号を付けてから確かめる。先頭に BOM を持つ記録は、「読めない」の外れにする
CREATE TABLE 前 AS SELECT file, skill, j, iif(json_type(j) = 'object', 決まりの結果(skill || '/../共通/scripts/決まり/まとめ.sql/記録に番号を付ける.sql', json_object('記録', json_object('値', file)), '') -> '$.出す物', NULL) AS r
  FROM (SELECT file, 読み解く(全文(file)) AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill FROM 記録, 引数 WHERE project <> '');
CREATE TABLE 読み替え AS SELECT iif(json_type(j, '$.値') = 'array', json_set(j, '$.値', json((SELECT json_group_array(iif(e.type = 'object', iif(json_type(o, '$.役割') IS NOT NULL AND json_type(o, '$.値の使いみち') IS NULL, json_set(json_remove(o, '$.役割'), '$.値の使いみち', o -> '役割'), json(o)), e.value) ORDER BY e.key)
    FROM (SELECT key, type, value, iif(type = 'object', value, '{}') AS o FROM json_each(j, '$.値')) e))), j) AS j FROM (SELECT iif(r ->> '古い', r -> '番号を付けた記録', j) AS j FROM 前 WHERE r IS NOT NULL);
-- 元の版の行は、欄の名前が NUL の手前で切れ、理由は全部が残る。NUL の字は「字を守る」が替えた字で探す
CREATE TABLE 行 AS SELECT l.key AS i, substr(iif(instr(l.value, 読み解く('["\u0000"]') ->> 0), substr(l.value, 1, instr(l.value, 読み解く('["\u0000"]') ->> 0) - 1) || substr(l.value, instr(l.value, 読み解く('["\u0000"]') ->> 0) + instr(substr(l.value, instr(l.value, 読み解く('["\u0000"]') ->> 0)), ': ') - 1), l.value), 1, 120) AS l FROM (SELECT CASE WHEN JSONの誤り(file) IS NOT NULL THEN json_array('確かめる JSON ' || file || ' を読めない(' || JSONの誤り(file) || ')。直し方: パスと JSON の書き方を確かめる')
    WHEN r IS NOT NULL THEN 形の外れ(形, file, (SELECT j FROM 読み替え)) -> '$.lines' WHEN j IS NOT NULL THEN 形の外れ(形, file) -> '$.lines' ELSE '[]' END AS s FROM (SELECT *, skill || '/references/DESIGN.mdの決定の記録.schema.json' AS 形 FROM 前)), json_each(s) l;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/check-existing-record.sql の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-existing-record.sql" プロジェクト:="<プロジェクトのフォルダ>" の形で、もう一度実行する。', 2 FROM 引数
    WHERE project = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT file, file || ' を読めない(' || 読めない理由(file) || ')。', 'そのファイルの権限を確かめてから、もう一度依頼する。', 2 FROM 記録 WHERE 読めない理由(file) IS NOT NULL
  UNION ALL SELECT file, file || ' の ' || (SELECT count(*) FROM 行) || ' 件が、形のファイルと合わない(' || (SELECT l FROM 行 WHERE i = 0) || ')。', 'その項目を、標準エラーの直し方のとおりに直すか、前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。', 1 FROM 記録 WHERE EXISTS(SELECT 1 FROM 行);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('記録', json(iif(在るか(file), 'true', 'false')),
    '値', ifnull((SELECT json_array_length(j, '$.値') FROM 読み替え), 0), '部品', ifnull((SELECT json_array_length(j, '$.部品') FROM 読み替え), 0)) || '') FROM 記録;
-- ■ check-extracted-rules.sql
-- step 5-6: compose-rules.mjs が組み立てた、ルールの文書 1 件の決まりの取り出しの結果の、空と改行、引用が本文にあるか、重さ、トークンの名前、すべての候補の文がどれか 1 つの欄にあるかを確かめる(形と選択肢は、references/決まりの取り出しの結果.schema.json が先に確かめる)
-- 入力: 結果(rules-<番号>.json の中身)、文書(rule-<番号>.json の中身)、照合({ 平: [[文, 記号とタグを外した字]], ある: [本文にある引用] }。rule-examples.mjs の quoteFacts が作る)と、値 トークンの名前(正規表現)
-- 問題の「理由」が、外れの 1 件。番号の抜けと重なりは、ほかの問題がないときだけ見る
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 件 AS SELECT t.key AS 節, j.key + 1 AS i, t.key || ' ' || (j.key + 1) AS 所, j.value AS r FROM ファイル f, json_each(f.中身) t, json_each(t.value) j WHERE f.名前 = '結果';
CREATE TABLE 平 AS SELECT DISTINCT j.value ->> '$[0]' AS s, j.value ->> '$[1]' AS k FROM ファイル f, json_each(f.中身, '$."平"') j WHERE f.名前 = '照合';
CREATE INDEX 平の索引 ON 平(s);
CREATE TABLE 候補 AS SELECT c.value ->> '$."番号"' AS n, c.value ->> '$.weight' AS w, k FROM ファイル f, json_each(f.中身, '$.candidates') c JOIN 平 ON s = c.value ->> '$.text' WHERE f.名前 = '文書';
-- 改行: 0 は許す、1 は前後の改行だけを許す、2 は許さない(決定の記録の 1 行に書くため)
CREATE TABLE 欄(節 TEXT, 名 TEXT, 改行 INTEGER, 引用 INTEGER);
INSERT INTO 欄 VALUES ('規則', '規則の文', 1, 0), ('規則', '引用', 1, 1), ('規則', '合格の例', 1, 0), ('規則', '違反の例', 1, 0), ('トークンの定義', '値', 2, 0), ('トークンの定義', '引用', 2, 1), ('Overview の文', '引用', 2, 1),
  ('入れなかった決まり', '引用', 0, 0), ('入れなかった決まり', '理由', 0, 0), ('食い違う決まりの組', '勧める側の引用', 0, 1), ('食い違う決まりの組', '採らなかった側の引用', 0, 1), ('食い違う決まりの組', '理由', 0, 0);
CREATE VIEW 番(節, i, 所, r, 順, n, 回) AS SELECT 節, i, 所, r, v.key, v.value, row_number() OVER (PARTITION BY v.value ORDER BY 節 DESC, i, v.key) FROM 件, json_each(r, '$."番号"') v WHERE 節 IN ('規則', '入れなかった決まり');
CREATE VIEW 採らない(n) AS SELECT n FROM 候補 WHERE k <> '' AND EXISTS (SELECT 1 FROM 件 JOIN 平 ON s = r ->> '$."採らなかった側の引用"' WHERE 平.k <> '' AND (instr(候補.k, 平.k) OR instr(平.k, 候補.k)));
CREATE VIEW 中身の外れ(順, 理由) AS
  SELECT 1, 所 || ' の「' || 名 || CASE WHEN 改行 = 2 THEN '」が、空か改行を持つ' WHEN 刈る(v) = '' THEN '」が空' ELSE '」が改行を持つ(1 行にする)' END FROM (SELECT *, r ->> ('$."' || 名 || '"') AS v FROM 件 JOIN 欄 USING (節)) WHERE 刈る(v) = '' OR (改行 = 1 AND instr(刈る(v), char(10))) OR (改行 = 2 AND instr(v, char(10)))
  UNION ALL SELECT 2, 所 || ' の' || iif(名 = '引用', '引用', '「' || 名 || '」') || '「' || v || '」が、ルールの文書の本文にない' FROM (SELECT *, r ->> ('$."' || 名 || '"') AS v FROM 件 JOIN 欄 USING (節) WHERE 引用)
    WHERE 刈る(v) <> '' AND NOT (改行 = 2 AND instr(v, char(10))) AND v NOT IN (SELECT j.value FROM ファイル f, json_each(f.中身, '$."ある"') j WHERE f.名前 = '照合')
  UNION ALL SELECT 3, 所 || ' の重さ「' || (r ->> '$."重さ"') || '」が、強さの語で決まる重さ「' || COALESCE(NULLIF(w, ''), '直す') || '」と違う' FROM 件 JOIN 候補 ON n = r ->> '$."番号"[0]' WHERE 節 = '規則' AND 刈る(r ->> '$."引用"') <> '' AND r ->> '$."重さ"' <> COALESCE(NULLIF(w, ''), '直す')
  UNION ALL SELECT 4, 所 || ' の' || 種 || ' "' || t || '" が、トークンの名前の形' || iif(種 = '名前', '', '(colors.<名前>、typography.<名前>.<プロパティ>、rounded.<名前>、spacing.<名前>、components.<名前>.<プロパティ>)') || 'でない'
    FROM (SELECT 所, 'トークン' AS 種, v.value AS t FROM 件, json_each(r, '$."トークン"') v UNION ALL SELECT 所, '名前', r ->> '$."名前"' FROM 件 WHERE 節 = 'トークンの定義') WHERE NOT regexp((SELECT 値 FROM 値 WHERE 名前 = 'トークンの名前'), t)
  UNION ALL SELECT 5, 所 || ' の名前 ' || (r ->> '$."名前"') || ' が重なっている' FROM 件 WHERE 節 = 'トークンの定義' AND regexp((SELECT 値 FROM 値 WHERE 名前 = 'トークンの名前'), r ->> '$."名前"') AND EXISTS (SELECT 1 FROM 件 x WHERE x.節 = 件.節 AND x.i < 件.i AND x.r ->> '$."名前"' = 件.r ->> '$."名前"')
  UNION ALL SELECT 6, 所 || ' の「理由」が「決まらない」' FROM 件 WHERE 節 = '入れなかった決まり' AND r ->> '$."理由"' = '決まらない';
-- 決まりが黙って落ちないように、すべての候補の文を、規則、入れなかった決まり、決まりでない文のどれか 1 つに入れさせる
CREATE VIEW 番号の外れ(順, 理由) AS
  SELECT 1, 所 || ' が ' || count(*) || ' 文を持つ(番号 ' || group_concat(n, '、' ORDER BY 順) || '。規則は 1 文を 1 件にする)' FROM 番 WHERE 節 = '規則' AND n NOT IN (SELECT n FROM 採らない) GROUP BY i HAVING count(*) > 1
  UNION ALL SELECT 2, '番号 ' || n || ' の文が、規則か入れなかった決まりに 2 回ある' FROM 番 WHERE 回 > 1
  UNION ALL SELECT 3, 所 || ' の番号 ' || n || ' の文が、引用にない' FROM 番 JOIN 候補 USING (n) JOIN 平 q ON q.s = r ->> '$."引用"' WHERE NOT (q.k <> '' AND (instr(候補.k, q.k) OR instr(q.k, 候補.k)))
  UNION ALL SELECT 4, 所 || '(番号 ' || (r ->> '$."番号"') || ')' || x.value FROM (SELECT *, r ->> '$."番号"' AS n FROM 件 WHERE 節 = '決まりでない') k, json_each(json_array(
    iif(r ->> '$."理由"' IN ('背景・由来', '印象', '部品の名前の一覧', '使う場所だけ', 'トークンの説明の文', '例', '目次・案内', '点検の問い'), NULL, ' の理由「' || (r ->> '$."理由"') || '」が、選択肢(背景・由来、印象、部品の名前の一覧、使う場所だけ、トークンの説明の文、例、目次・案内、点検の問い)にない'),
    iif(EXISTS (SELECT 1 FROM 候補 c WHERE c.n = k.n AND w <> ''), ' は強さの語を持つので、規則か入れなかった決まりにする', NULL), iif(EXISTS (SELECT 1 FROM 番 b WHERE b.n = k.n), ' が、規則か入れなかった決まりにもある', NULL))) x WHERE x.value IS NOT NULL
  UNION ALL SELECT 5, 'ない番号 ' || group_concat(DISTINCT n) || ' を書いている' FROM (SELECT n FROM 番 UNION SELECT r ->> '$."番号"' FROM 件 WHERE 節 = '決まりでない') WHERE n NOT IN (SELECT n FROM 候補) HAVING count(*) > 0
  UNION ALL SELECT 6, 'どの欄にもない番号が ' || count(*) || ' 件ある(' || group_concat(iif(m <= 30, n, NULL), '、') || ')' FROM (SELECT n, row_number() OVER () AS m FROM 候補 WHERE n NOT IN (SELECT n FROM 番) AND n NOT IN (SELECT r ->> '$."番号"' FROM 件 WHERE 節 = '決まりでない')) HAVING count(*) > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '結果', 理由, 'values-<番号>.json を、理由のとおりに直す', 1 FROM (
  SELECT 0 AS 段, 順, 理由 FROM 中身の外れ UNION ALL SELECT 1, 順, 理由 FROM 番号の外れ WHERE NOT EXISTS (SELECT 1 FROM 中身の外れ) ORDER BY 1, 2);
-- ■ check-result-files.sql
-- 結果のフォルダに直接書いたファイルがあり、空でないことを確かめる。対象:=answer の JSON の形は、呼び出しの --形 で確かめる。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-result-files.sql 対象:=page フォルダ:=<結果のフォルダ>
--         node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-result-files.sql --形 決定の選択.json=../references/決定の選択.schema.json:1 --形 承認の記録.json=../references/承認の記録.schema.json:1 対象:=answer フォルダ:=<結果のフォルダ> 決定の選択.json=<結果のフォルダ>/決定の選択.json 承認の記録.json=<結果のフォルダ>/承認の記録.json
-- 2 つ以上の step が使う理由: 引数の違い
-- 案内: {"読めない": "結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。", "形": "結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '対象'), '') AS kind,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '') AS dir;
CREATE VIEW 対象のファイル(順, f, kind) AS
  SELECT n.column1, dir || '/' || n.column2, kind FROM v, (VALUES (1, '.gitignore'), (2, '決定の選択.html')) n WHERE kind = 'page'
  UNION ALL SELECT n.column1, dir || '/' || n.column2, kind FROM v, (VALUES (1, '決定の選択.json'), (2, '承認の記録.json')) n WHERE kind = 'answer';
CREATE VIEW 外れ(順, t) AS
  SELECT 順, CASE WHEN NOT ファイルか(f) THEN f || ' がない' ELSE f || ' が空である' END FROM 対象のファイル
  WHERE NOT ファイルか(f) OR ifnull(刈る(全文(f)), '') = ''
  -- JSON は、先頭に BOM があると読めないものとする
  UNION ALL SELECT 順, f || ' の先頭に BOM があり、JSON として読めない' FROM 対象のファイル WHERE kind = 'answer' AND substr(全文(f), 1, 1) = char(65279);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、結果のフォルダと、対象:=page か answer でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/check-result-files.sql" 対象:=page(か answer) フォルダ:="<結果のフォルダ>" の形で、もう一度実行する。', 2 FROM v
  WHERE dir = '' OR kind NOT IN ('page', 'answer') OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
    OR (kind = 'answer' AND (SELECT count(*) FROM ファイル WHERE 名前 IN ('決定の選択.json', '承認の記録.json')) < 2)
  UNION ALL SELECT dir, '結果のフォルダに書いたファイルが、確かめに外れた(' || (SELECT group_concat(t, '。' ORDER BY 順) FROM 外れ) || ')。', '結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。', 1 FROM v WHERE EXISTS(SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('確かめたファイル: ' || (SELECT count(*) FROM 対象のファイル) || ' 件');
-- ■ classify-sentences.sql
-- step 4-1: ルールの文書 1 件の候補の文を、assets/文の振り分けの表.json の 2 つの表で振り分けの案に分けて、一時フォルダの 振り分け-<番号>.json に書く(AI は振り分けを決めない)。案が選べる振り分けにあることは、書く前に references/文の振り分け.schema.json の選択肢で確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/classify-sentences.sql --確かめ rule=../references/ルールの文書の読み取り.schema.json:決まり/まとめ.sql/形だけ.sql 一時:=<一時フォルダ> 番号:=<番号> "rule=<一時フォルダ>/rule-<番号>.json"
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、表か rule-<番号>.json か先の振り分けを読めないか、書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull((SELECT 値 FROM 値 WHERE 名前 = '番号'), '') AS num,
  (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/assets/文の振り分けの表.json' AS 表の道;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE tmp = '' OR NOT regexp('^\d+$', num)
  OR (SELECT count(*) FROM 値 WHERE 名前 = 'ruleのパス') <> 1
  OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('一時', '番号', 'スキルのフォルダ', 'ruleのパス', 'ruleの整形', 'ruleの誤り'));
CREATE VIEW 表(j) AS SELECT 読み解く(全文(表の道)) FROM a;
CREATE VIEW 行(i, 順, 条件, 値, 案) AS SELECT key, value ->> '$."順"', value ->> '$."条件"', value -> '$."値"', value ->> '$."案"' FROM 表, json_each(j, '$."振り分けの表"');
CREATE VIEW 節(i, 節, 語) AS SELECT key, value ->> '$."節"', value -> '$."当たる語"' FROM 表, json_each(j, '$."節の語の表"');
-- 先に読んだ振り分け(番号の小さい順)
CREATE VIEW 先の名(m, 道) AS SELECT CAST(substr(value, 6, length(value) - 10) AS INTEGER), rtrim(tmp, '/') || '/' || value
  FROM a, json_each(一覧(tmp, 0)) WHERE regexp('^振り分け-\d+\.json$', value) AND CAST(substr(value, 6, length(value) - 10) AS INTEGER) < CAST(num AS INTEGER);
CREATE VIEW 先の中身(m, 道, j) AS SELECT m, 道, 読み解く(全文(道)) FROM 先の名;
CREATE VIEW 先の誤り(m, why) AS
  SELECT m, 名前(道) || ' が、形のファイルと合わない(JSON として読めない)' FROM 先の中身 WHERE j IS NULL
  UNION ALL SELECT m, 名前(道) || ' が、形のファイルと合わない(/文: 配列でない)' FROM 先の中身 WHERE j IS NOT NULL AND ifnull(json_type(j, '$."文"'), '') <> 'array'
  UNION ALL SELECT m, 名前(道) || ' が、形のファイルと合わない(/文/' || v.key || ': 欄の抜けか型の違いがある)' FROM 先の中身, json_each(j, '$."文"') v
    WHERE json_type(j, '$."文"') = 'array' AND CASE WHEN v.type <> 'object' THEN 1 ELSE
      ifnull(json_type(v.value, '$."番号"'), '') <> 'integer' OR ifnull(json_type(v.value, '$.text'), '') <> 'text' OR ifnull(json_type(v.value, '$."順"'), '') <> 'integer'
      OR ifnull(json_type(v.value, '$."重複元"'), '') NOT IN ('null', 'object') END;
-- 重複を見分けるための、空白、記号、句読点を除いた文字。4.5 と 45、-1 と 1、3 以上の記号のように、数の意味を変える小数点、負の号、不等号は、消えない文字(1 から 6 の番号の字)に替えて残す
CREATE TABLE 文(i INTEGER, c TEXT, text TEXT, weight TEXT, 見出し行 INTEGER, 表 INTEGER);
INSERT INTO 文 SELECT v.key, v.value, v.value ->> '$.text', ifnull(v.value ->> '$.weight', ''),
  ifnull(v.value ->> '$."見出し行"', 0) NOT IN (0, ''), ifnull(v.value ->> '$."表"', 0) NOT IN (0, '')
  FROM ファイル f, json_each(f.中身, '$.candidates') v WHERE f.名前 = 'rule';
CREATE INDEX 文の索引 ON 文(i);
CREATE VIEW 全部の字(s) AS SELECT text FROM 文 UNION SELECT v.value ->> '$.text' FROM 先の中身, json_each(j, '$."文"') v WHERE v.type = 'object';
CREATE TABLE 鍵の表(s TEXT, k TEXT);
INSERT INTO 鍵の表   WITH t1 AS (SELECT s, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '^\s*(?:[-*+]|\d+\.)\s+'))) AS k FROM 全部の字),
  t2 AS (SELECT s, (SELECT group_concat(value, char(1) ORDER BY key) FROM json_each(分ける(k, '(?<=\d)\.(?=\d)'))) AS k FROM t1),
  t3 AS (SELECT s, (SELECT group_concat(value, char(2) ORDER BY key) FROM json_each(分ける(k, '[-−](?=\d)'))) AS k FROM t2),
  t4 AS (SELECT s, (SELECT group_concat(value, char(3) ORDER BY key) FROM json_each(分ける(k, '>=|≥'))) AS k FROM t3),
  t5 AS (SELECT s, (SELECT group_concat(value, char(4) ORDER BY key) FROM json_each(分ける(k, '<=|≤'))) AS k FROM t4),
  t6 AS (SELECT s, (SELECT group_concat(value, char(5) ORDER BY key) FROM json_each(分ける(k, '>'))) AS k FROM t5),
  t7 AS (SELECT s, (SELECT group_concat(value, char(6) ORDER BY key) FROM json_each(分ける(k, '<'))) AS k FROM t6)
  SELECT s, ifnull((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(k, '[^\p{L}\p{N}\u0001-\u0006]'))), '') FROM t7;
CREATE INDEX 鍵の表の索引 ON 鍵の表(s);
-- 「0 件」と「0件」を同じに見るため、空白を除き、英字の大文字と小文字をそろえる
CREATE VIEW 語の元(s) AS SELECT text FROM 文
  UNION SELECT h.value FROM 文, json_each(c, '$."見出し"') h
  UNION SELECT w.value FROM 行, json_each(値) w WHERE 条件 = '画面の外'
  UNION SELECT w.value FROM 節, json_each(語) w;
CREATE TABLE 平(s TEXT, f TEXT);
INSERT INTO 平 SELECT s, lower(ifnull((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '\s+'))), '')) FROM 語の元;
CREATE INDEX 平の索引 ON 平(s);
-- 文末の形を見るため、強調とコードの記号を外し、後ろの記号、句読点、丸括弧の注記を外す
CREATE TABLE 文末の元(i INTEGER, t TEXT);
INSERT INTO 文末の元 SELECT i, 刈る((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(
  CASE WHEN 表 THEN ifnull((SELECT 刈る(value) FROM json_each(分ける(text, '\|')) WHERE 刈る(value) <> '' ORDER BY key DESC LIMIT 1), '') ELSE text END, '\*\*|__|`')))) FROM 文;
CREATE INDEX 文末の元の索引 ON 文末の元(i);
CREATE TABLE 文末(i INTEGER, t TEXT);
INSERT INTO 文末 WITH RECURSIVE r(i, t, n) AS (
  SELECT i, t, 0 FROM 文末の元
  UNION ALL SELECT i, ifnull(ifnull(分ける(ifnull(分ける(t, '[\s|。．.、,!?！？:：」』】\]]+$') ->> '$[0]', ''), '[(（][^()（）]*[)）]$') ->> '$[0]', ''), ''), n + 1 FROM r
    WHERE t <> ifnull(分ける(ifnull(分ける(t, '[\s|。．.、,!?！？:：」』】\]]+$') ->> '$[0]', ''), '[(（][^()（）]*[)）]$') ->> '$[0]', ''))
  SELECT i, t FROM r WHERE n = (SELECT max(n) FROM r x WHERE x.i = r.i);
CREATE INDEX 文末の索引 ON 文末(i);
-- 先に読んだ文(番号の小さい文書から)と、この文書の見出しでない文。同じ鍵の最初の 1 件が重複元になる
CREATE TABLE 覚え(k TEXT, 段 INTEGER, m INTEGER, i INTEGER, doc INTEGER, 番号 INTEGER);
INSERT INTO 覚え   SELECT 鍵の表.k, 0, 先の中身.m, v.key, 先の中身.m, v.value ->> '$."番号"' FROM 先の中身, json_each(j, '$."文"') v JOIN 鍵の表 ON 鍵の表.s = v.value ->> '$.text'
    WHERE v.value ->> '$."重複元"' IS NULL AND v.value ->> '$."順"' <> 0
  UNION ALL SELECT 鍵の表.k, 1, 0, 文.i, CAST(num AS INTEGER), 文.c ->> '$."番号"' FROM a, 文 JOIN 鍵の表 ON 鍵の表.s = 文.text WHERE NOT 見出し行;
CREATE INDEX 覚えの索引 ON 覚え(k, 段, m, i);
CREATE TABLE 重複(i INTEGER, doc INTEGER, 番号 INTEGER);
INSERT INTO 重複 SELECT 文.i, o.doc, o.番号 FROM 文 JOIN 鍵の表 ON 鍵の表.s = 文.text
  JOIN 覚え o ON o.rowid = (SELECT rowid FROM 覚え WHERE k = 鍵の表.k ORDER BY 段, m, i LIMIT 1) AND (o.段 = 0 OR o.i < 文.i);
CREATE INDEX 重複の索引 ON 重複(i);
CREATE TABLE 節の当たり(i INTEGER, 節 TEXT);
INSERT INTO 節の当たり SELECT i, 節 FROM (
  SELECT t.i, 節.節, row_number() OVER (PARTITION BY t.i ORDER BY t.n, 節.i) AS r
  FROM (SELECT i, 0 AS n, text AS s FROM 文 UNION ALL SELECT i, h.key + 1, h.value FROM 文, json_each(c, '$."見出し"') h) t
  JOIN 平 ON 平.s = t.s JOIN 節 ON EXISTS(SELECT 1 FROM json_each(節.語) w JOIN 平 wf ON wf.s = w.value WHERE instr(平.f, wf.f) > 0)) WHERE r = 1;
CREATE INDEX 節の当たりの索引 ON 節の当たり(i);
-- 表の上の行から見て、最初に当たった行
CREATE TABLE 当たり(i INTEGER, r INTEGER);
INSERT INTO 当たり SELECT 文.i, min(行.i) FROM 文, 行 LEFT JOIN 文末 ON 文末.i = 文.i WHERE CASE 行.条件
  WHEN '見出しの行' THEN 文.見出し行
  WHEN '重複' THEN length((SELECT k FROM 鍵の表 WHERE s = 文.text)) >= CAST(行.値 ->> '$[0]' AS INTEGER) AND EXISTS(SELECT 1 FROM 重複 WHERE 重複.i = 文.i)
  WHEN '点検の問い' THEN 文.weight = '' AND EXISTS(SELECT 1 FROM json_each(行.値) w WHERE substr(文末.t, -length(w.value)) = w.value)
  WHEN '画面の外' THEN EXISTS(SELECT 1 FROM json_each(行.値) w JOIN 平 wf ON wf.s = w.value JOIN 平 tf ON tf.s = 文.text WHERE instr(tf.f, wf.f) > 0)
  WHEN '背景' THEN 文.weight = '' AND NOT 文.表 AND (EXISTS(SELECT 1 FROM json_each(行.値) w WHERE substr(文末.t, -length(w.value)) = w.value)
    -- 「です」は文末が「す」だが動詞でないので、先に外す
    OR NOT (regexp('(ない|こと)$', 文末.t) OR (regexp('[うくぐすつぬぶむる]$', 文末.t) AND NOT regexp('です$', 文末.t))))
  WHEN '節の語' THEN EXISTS(SELECT 1 FROM 節の当たり n WHERE n.i = 文.i)
  WHEN '決まらない' THEN 1 ELSE 0 END GROUP BY 文.i;
CREATE INDEX 当たりの索引 ON 当たり(i);
CREATE TABLE 結果(i INTEGER, j TEXT, 案 INTEGER, 重複 INTEGER);
INSERT INTO 結果 SELECT 文.i,
  json_object('番号', c -> '$."番号"', 'file', c ->> '$.file', 'line', c -> '$.line', 'text', 文.text, 'weight', 文.weight, '決まりの対象', ifnull(c ->> '$."決まりの対象"', ''),
    '案', CASE 行.条件 WHEN '重複' THEN NULL WHEN '節の語' THEN '規則: ' || (SELECT 節 FROM 節の当たり n WHERE n.i = 文.i) WHEN '決まらない' THEN '保留' ELSE 行.案 END,
    '順', 行.順, '重複元', CASE WHEN 行.条件 = '重複' THEN json((SELECT json_object('doc', doc, '番号', 番号) FROM 重複 WHERE 重複.i = 文.i)) END),
  CASE 行.条件 WHEN '決まらない' THEN 1 ELSE 0 END, 行.条件 = '重複'
  FROM 文 JOIN 当たり ON 当たり.i = 文.i JOIN 行 ON 行.i = 当たり.r;
CREATE INDEX 結果の索引 ON 結果(i);
CREATE VIEW できない(順, why) AS
  SELECT 1, CASE WHEN NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = 'ruleのパス')) THEN 'rule-' || CAST(num AS INTEGER) || '.json がない'
    WHEN EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'ruleの誤り') THEN 'rule-' || CAST(num AS INTEGER) || '.json が、形のファイルと合わない(JSON として読めない)'
    ELSE 'rule-' || CAST(num AS INTEGER) || '.json が、形のファイルと合わない(' || (SELECT group_concat(replace(value, '中身 の ', ''), '。' ORDER BY key) FROM ファイル x, json_each(x.中身) WHERE x.名前 = 'ruleの外れ' AND key < 5) || ')' END
    FROM a WHERE NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = 'ruleのパス')) OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'ruleの誤り') OR EXISTS(SELECT 1 FROM ファイル x, json_each(x.中身) WHERE x.名前 = 'ruleの外れ')
  UNION ALL SELECT 2, why FROM (SELECT why FROM 先の誤り ORDER BY m LIMIT 1)
  UNION ALL SELECT 0, '文の振り分けの表.json が、形のファイルと合わない' FROM 表 WHERE j IS NULL OR NOT EXISTS(SELECT 1 FROM 節)
    OR NOT EXISTS(SELECT 1 FROM 行 WHERE 条件 = '決まらない') OR EXISTS(SELECT 1 FROM 行 WHERE 条件 NOT IN ('見出しの行', '重複', '点検の問い', '画面の外', '背景', '節の語', '決まらない'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/classify-sentences.sql の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" read-rule-documents "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。', 2 FROM 呼び誤り
  UNION ALL SELECT '入力', '文の振り分けができない(' || why || ')。', 'スキルのフォルダの assets/文の振り分けの表.json と、一時フォルダの rule-<番号>.json を確かめてから、もう一度実行する。', 2
    FROM (SELECT why FROM できない ORDER BY 順 LIMIT 1) WHERE NOT EXISTS(SELECT 1 FROM 呼び誤り);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', rtrim(tmp, '/') || '/振り分け-' || CAST(num AS INTEGER) || '.json', 'json', json_object('文', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM 結果 ORDER BY i)))), '形', '../references/文の振り分け.schema.json')) FROM a
  UNION ALL SELECT '形の外れ', json_object('理由', '文の振り分けができない(振り分け-の形の外れ: {最初})。', '次', 'スキルのフォルダの assets/文の振り分けの表.json と、一時フォルダの rule-<番号>.json を確かめてから、もう一度実行する。')
  UNION ALL SELECT '書けない', json_object('理由', '文の振り分けができない({先} を書けない)。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('文', (SELECT count(*) FROM 結果), '決まらない', (SELECT count(*) FROM 結果 WHERE 案), '重複', (SELECT count(*) FROM 結果 WHERE 重複)) || '');
-- ■ compare-existing-source.sql
-- step 4-1: 読んだルールの文書の出典を、既にある DESIGN.md の出典の行と比べ、新規、版更新、作り直さないのどれかを決めて、source-<番号>.json に題名、出典の場所、version、状態、既にある出典の番号を追加する。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/compare-existing-source.sql --確かめ source=../references/ルールの文書の出典.schema.json:決まり/まとめ.sql/形だけ.sql --確かめ rule=../references/ルールの文書の読み取り.schema.json:決まり/まとめ.sql/形だけ.sql --確かめ existing=../references/既にあるDESIGN.md.schema.json:決まり/まとめ.sql/形だけ.sql 番号:=<番号> "source=<一時>/source-<番号>.json" "rule=<一時>/rule-<番号>.json" "existing=<一時>/既にある DESIGN.md.json"
-- 終了コード: 0 は新規か版更新。5 は作り直さない。2 は呼び出しの誤りか、読めないか書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '番号'), '') AS num,
  (SELECT 値 FROM 値 WHERE 名前 = 'sourceのパス') AS source;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE NOT regexp('^\d+$', num)
  OR (SELECT count(*) FROM 値 WHERE 名前 IN ('sourceのパス', 'ruleのパス', 'existingのパス')) <> 3
  OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('番号', 'スキルのフォルダ') AND NOT regexp('^(source|rule|existing)の(パス|整形|誤り)$', 名前));
CREATE VIEW 名(順, k, f) AS SELECT 1, 'source', 'source-' || num || '.json' FROM a
  UNION ALL SELECT 2, 'rule', 'rule-' || num || '.json' FROM a
  UNION ALL SELECT 3, 'existing', '既にある DESIGN.md.json';
CREATE VIEW 読み(順, why) AS SELECT 順,
  CASE WHEN NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = k || 'のパス')) THEN f || ' がない'
    WHEN EXISTS(SELECT 1 FROM 値 WHERE 名前 = k || 'の誤り') THEN f || ' が、形のファイルと合わない(JSON として読めない)'
    WHEN EXISTS(SELECT 1 FROM ファイル x, json_each(x.中身) WHERE x.名前 = k || 'の外れ')
      THEN f || ' が、形のファイルと合わない(' || (SELECT group_concat(replace(value, '中身 の ', ''), '。' ORDER BY key) FROM ファイル x, json_each(x.中身) WHERE x.名前 = k || 'の外れ' AND key < 5) || ')' END
  FROM 名;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/compare-existing-source.sql の引数が、番号と 3 つの JSON でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" read-rule-documents "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。', 2 FROM 呼び誤り
  UNION ALL SELECT '入力', '一時フォルダの source-' || num || '.json、rule-' || num || '.json、既にある DESIGN.md.json のどれかを読めない(' || why || ')。', '決定の記録を作るスキルをもう一度依頼する。', 2
    FROM (SELECT why FROM 読み WHERE why IS NOT NULL ORDER BY 順 LIMIT 1), a WHERE NOT EXISTS(SELECT 1 FROM 呼び誤り);
CREATE VIEW 中身(s, r, e) AS SELECT
  (SELECT 中身 FROM ファイル WHERE 名前 = 'source'), (SELECT 中身 FROM ファイル WHERE 名前 = 'rule'), (SELECT 中身 FROM ファイル WHERE 名前 = 'existing');
CREATE VIEW 場所(loc) AS SELECT CASE WHEN s ->> '$."種類"' = 'URL' THEN s ->> '$."場所"' ELSE ifnull(r ->> '$.source', s ->> '$."場所"') END FROM 中身;
CREATE VIEW 前(id, ver, ある) AS SELECT h.value ->> '$.id', h.value ->> '$.version', h.value IS NOT NULL
  FROM 場所 LEFT JOIN (SELECT v.value, v.key FROM 中身, json_each(e, '$."出典"') v, 場所 WHERE v.value ->> '$.location' = 場所.loc ORDER BY v.key LIMIT 1) h;
CREATE VIEW 結果(j, 状態) AS SELECT json_set(s, '$."題名"', r ->> '$.title', '$."出典の場所"', loc, '$.version', r ->> '$.version', '$."既にある番号"', id, '$."状態"', 状態), 状態
  FROM (SELECT *, CASE WHEN NOT ある THEN '新規' WHEN ver IS r ->> '$.version' THEN '作り直さない' ELSE '版更新' END AS 状態 FROM 中身, 場所, 前);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', source, 'json', json(j), '形', '../references/ルールの文書の出典.schema.json')) FROM 結果, a
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} を書けない({最初})。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(j || '') FROM 結果
  UNION ALL SELECT '終了', CASE WHEN 状態 = '作り直さない' THEN 5 ELSE 0 END FROM 結果;
-- ■ decide-input.sql
-- 依頼の引数から、ルールの場所の一覧、プロジェクトのフォルダ、開始日時、結果のフォルダを決めて、JSON の 1 行で出す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/decide-input.sql cwd:=<作業のフォルダ> ホーム:=<ホームのフォルダ> ルール1:=<場所> [ルール2:=<場所> …] [project:=<フォルダ>] [result:=<フォルダ>]
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'cwd'), '') AS cwd,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ホーム'), '') AS home,
  (SELECT 値 FROM 値 WHERE 名前 = 'project') AS project,
  (SELECT 値 FROM 値 WHERE 名前 = 'result') AS result;
CREATE VIEW ルール AS SELECT CAST(substr(名前, 4) AS INTEGER) AS n, 値 AS p FROM 値 WHERE regexp('^ルール[1-9][0-9]*$', 名前);
-- 「~」と「~/」で始まるパスは、ホームのフォルダに直す
CREATE VIEW 引数の道(名, n, p) AS SELECT 'rule', n, p FROM ルール WHERE NOT regexp('^[hH][tT][tT][pP][sS]?://', p)
  UNION ALL SELECT 'project', 0, project FROM v WHERE project <> '' UNION ALL SELECT 'result', 0, result FROM v WHERE result <> '';
CREATE VIEW 絶対(名, n, p) AS SELECT 名, n, つなぐ(cwd, CASE WHEN p = '~' THEN home WHEN substr(p, 1, 2) IN ('~/', '~\') THEN home || '/' || substr(p, 3) ELSE p END) FROM 引数の道, v;
-- 作業のフォルダから上へたどって、.git のあるフォルダ。なければ作業のフォルダ
CREATE VIEW 上(d, 段) AS WITH RECURSIVE t(d, 段) AS (
  SELECT 解く(cwd), 0 FROM v WHERE cwd <> ''
  UNION ALL SELECT 親(d), 段 + 1 FROM t WHERE NOT 在るか(つなぐ(d, '.git')) AND 親(d) <> d)
  SELECT d, 段 FROM t;
CREATE VIEW 決めた AS SELECT
  ifnull((SELECT p FROM 絶対 WHERE 名 = 'project'),
    ifnull((SELECT d FROM 上 WHERE 在るか(つなぐ(d, '.git')) ORDER BY 段 LIMIT 1), (SELECT d FROM 上 WHERE 段 = 0))) AS project,
  strftime('%Y-%m-%d-%H%M', 'now', 'localtime') AS started;
CREATE VIEW 結果 AS SELECT project, started,
  regexp_replace_slash AS result FROM (SELECT project, started,
    CASE WHEN r IS NULL THEN project || '/design-decision-results/' || started || '/' WHEN substr(r, -1) = '/' THEN r ELSE r || '/' END AS regexp_replace_slash
    FROM (SELECT project, started, (SELECT p FROM 絶対 WHERE 名 = 'result') AS r FROM 決めた));
CREATE VIEW 使い方(s) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/decide-input.sql" cwd:="<作業のフォルダ>" ホーム:="$HOME" ルール1:="<ルールの場所>" [ルール2:="<ルールの場所>" …] の形で、もう一度実行する。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '呼び出しの誤り: 知らない引数 ' || CASE WHEN 名前 = '余り' THEN 値 ELSE 名前 END || '。', (SELECT s FROM 使い方), 2 FROM 値
    WHERE 名前 NOT IN ('cwd', 'ホーム', 'project', 'result', 'スキルのフォルダ') AND NOT regexp('^ルール[1-9][0-9]*$', 名前)
  UNION ALL SELECT '引数', '呼び出しの誤り: ' || 名前 || ' の値がない。', 名前 || ' のあとに値を渡して、もう一度実行する。', 2 FROM 値 WHERE 値 = '' AND 名前 <> 'スキルのフォルダ'
  UNION ALL SELECT '引数', '呼び出しの誤り: cwd と ホーム と、1 つ以上のルールの場所が要る。', (SELECT s FROM 使い方), 2 FROM v WHERE cwd = '' OR home = '' OR NOT EXISTS(SELECT 1 FROM ルール)
  UNION ALL SELECT result, '結果のフォルダ ' || result || ' が既にある。', '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。', 1 FROM 結果 WHERE フォルダか(result);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object(
  'ルールの場所の一覧', json((SELECT json_group_array(x) FROM (SELECT ifnull((SELECT a.p FROM 絶対 a WHERE a.名 = 'rule' AND a.n = r.n), r.p) AS x FROM ルール r ORDER BY r.n))),
  'プロジェクトのフォルダ', project, '開始日時', started, '結果のフォルダ', result) || '') FROM 結果;
-- ■ decide-rule-source.sql
-- step 4-1: ルールの場所 1 件が雛形の一覧の雛形(ZIP のファイル、展開したフォルダ、トップの URL)かを見分け、雛形を使うか、作り直さないか、使わないかを決めて、一時フォルダの source-<番号>.json に書く。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/decide-rule-source.sql --確かめ existing=../references/既にあるDESIGN.md.schema.json:決まり/まとめ.sql/形だけ.sql 場所:=<場所> 一時:=<一時フォルダ> 番号:=<番号> "existing=<一時フォルダ>/既にある DESIGN.md.json"
-- 終了コード: 0 はルールの文書として読む。5 は雛形を使うか作り直さない。1 は雛形の元と違う ZIP かトップの URL、場所がない。2 は呼び出しの誤りか、読めないか書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW a AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '場所'), '') AS loc,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '番号'), '') AS num;
CREATE VIEW 呼び誤り(x) AS SELECT 1 FROM a WHERE loc = '' OR tmp = '' OR NOT regexp('^\d+$', num)
  OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('場所', '一時', '番号', '一覧', 'スキルのフォルダ', 'existingのパス', 'existingの整形', 'existingの誤り'));
CREATE VIEW 既に(path, why) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'existingのパス'),
  CASE WHEN NOT 在るか((SELECT 値 FROM 値 WHERE 名前 = 'existingのパス')) THEN '既にある DESIGN.md.json がない'
    WHEN EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'existingの誤り') THEN '既にある DESIGN.md.json が、形のファイルと合わない(JSON として読めない)'
    WHEN EXISTS(SELECT 1 FROM ファイル f, json_each(f.中身) WHERE f.名前 = 'existingの外れ')
      THEN '既にある DESIGN.md.json が、形のファイルと合わない(' || (SELECT group_concat(replace(value, '中身 の ', ''), '。' ORDER BY key) FROM ファイル f, json_each(f.中身) WHERE f.名前 = 'existingの外れ' AND key < 5) || ')' END;
-- ページは、決まり/順に動かす.json が、この決まりの前に read-rule-document.js --雛形のページ で一時フォルダに書く。読めなかったときは、ファイルがない
CREATE TABLE 一覧の中身 AS SELECT json_object('ファイル', file, '外れ', iif(s ->> 'code' = 0, NULL, (SELECT group_concat(value, '。' ORDER BY key) FROM json_each(s, '$.lines') WHERE key < 5)), '一覧', iif(s ->> 'code' = 0, 読み解く(全文(file)) -> '$.雛形', NULL), 'ページ', 全文(page)) AS j
  FROM (SELECT file, page, 形の外れ(skill || '/references/雛形の一覧.schema.json', file) AS s FROM (SELECT skill, ifnull((SELECT 値 FROM 値 WHERE 名前 = '一覧'), skill || '/assets/雛形の一覧.json') AS file, rtrim(tmp, '/') || '/雛形のページ-' || num || '.txt' AS page FROM a, (SELECT 値 AS skill FROM 値 WHERE 名前 = 'スキルのフォルダ')));
CREATE VIEW 行(i, 題, 形, 名, 場, sha, top, res) AS SELECT key, value ->> '$."題名"', value ->> '$."ZIP の名前の形"', value ->> '$."ZIP の名前"', value ->> '$."ZIP の場所"', value ->> '$.sha256', value ->> '$."トップの URL の形"', value ->> '$."リソースの URL"'
  FROM 一覧の中身, json_each(j, '$."一覧"');
CREATE VIEW 一覧の誤り(why) AS
  SELECT (j ->> '$."ファイル"') || ' が、形のファイルと合わない(' || (j ->> '$."外れ"') || ')。' FROM 一覧の中身 WHERE j ->> '$."外れ"' IS NOT NULL
  UNION ALL SELECT (SELECT j ->> '$."ファイル"' FROM 一覧の中身) || ' の雛形の ' || (i + 1) || ' 行目の ZIP の名前が、ZIP の名前の形に合わない。'
    FROM (SELECT i FROM 行 WHERE NOT regexp('^(?:' || 形 || ')$', 名) ORDER BY i LIMIT 1);
CREATE VIEW 場(loc, isurl, ある, dir, base) AS SELECT loc, regexp('^[hH][tT][tT][pP][sS]?://', loc), 在るか(loc), フォルダか(loc), 名前(loc) FROM a;
-- 当たった雛形の行(なければ NULL の 1 行)
CREATE VIEW 当たり(i) AS SELECT (SELECT i FROM 行, 場 WHERE CASE
    WHEN 場.isurl THEN regexp(行.top, 場.loc)
    WHEN 場.dir THEN regexp('^(?:' || substr(行.形, 1, length(行.形) - 5) || ')$', 場.base)
    ELSE regexp('^(?:' || 行.形 || ')$', 場.base) END ORDER BY i LIMIT 1);
CREATE VIEW 見分け AS SELECT 場.*, 行.i, 行.題, 行.形, 行.名, 行.場 AS 雛形の場所, 行.sha, 行.res,
  CASE WHEN 場.isurl THEN CASE WHEN 行.i IS NULL THEN 'URL' ELSE 'トップの URL' END
    WHEN 行.i IS NOT NULL THEN CASE WHEN 場.dir THEN 'ZIP を展開したフォルダ' ELSE 'ZIP のファイル' END
    WHEN 場.dir THEN 'フォルダ' ELSE 'ファイル' END AS kind
  FROM 場, 当たり LEFT JOIN 行 ON 行.i = 当たり.i;
CREATE VIEW 決め AS SELECT *,
  CASE WHEN kind = 'ZIP のファイル' THEN ハッシュ(loc) END AS hash,
  CASE WHEN kind = 'トップの URL' AND (SELECT j ->> '$."ページ"' FROM 一覧の中身) IS NOT NULL
    THEN (SELECT max(value) FROM json_each(全部の語('(' || 形 || ')', (SELECT j ->> '$."ページ"' FROM 一覧の中身)))) END AS latest,
  i IS NULL OR (kind = 'ZIP を展開したフォルダ' AND base || '.zip' <> 名) AS plain,
  EXISTS(SELECT 1 FROM ファイル f, json_each(f.中身, '$."出典"') s WHERE f.名前 = 'existing' AND s.value ->> '$.location' = 雛形の場所 AND s.value ->> '$.version' = sha) AS same
  FROM 見分け;
CREATE VIEW 中止(順, 理由, 直し方, 終了) AS
  SELECT 1, '決まり/まとめ.sql/decide-rule-source.sql の引数が、場所、一時フォルダ、番号の 3 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" read-rule-documents "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。', 2 FROM 呼び誤り
  UNION ALL SELECT 2, path || ' を読めない(' || why || ')。', '決定の記録を作るスキルをもう一度依頼する。', 2 FROM 既に WHERE why IS NOT NULL
  UNION ALL SELECT 3, '雛形の一覧 ../共通/assets/雛形の一覧.json を読めない(' || why || ')。', 'スキルを入れ直してから、もう一度依頼する。', 2 FROM 一覧の誤り
  UNION ALL SELECT 4, 'ルールの場所 ' || loc || ' がない。', 'ルールの場所を書き直して、もう一度依頼する。', 1 FROM 場 WHERE NOT isurl AND NOT ある
  UNION ALL SELECT 5, 'ZIP のファイル ' || loc || ' を読めない。', 'ZIP のファイルの場所と権限を確かめてから、もう一度依頼する。', 1 FROM 決め WHERE ある AND kind = 'ZIP のファイル' AND hash IS NULL
  UNION ALL SELECT 6, 'ZIP のファイル ' || base || ' が、雛形の元の ZIP ' || 名 || '(sha256 ' || sha || ')と違う。', 'ZIP のファイルを展開し、展開したフォルダの場所を書いて、もう一度依頼する。', 1 FROM 決め WHERE ある AND kind = 'ZIP のファイル' AND hash IS NOT NULL AND (base <> 名 OR hash <> sha)
  UNION ALL SELECT 7, 題 || 'のリソースのページ ' || res || ' を読めないか、ページに ZIP の名前の形(' || 形 || ')に合う名前がない。', 'ネットワークにつながるかを確かめてから、もう一度依頼する。ネットワークにつながらないときは、つながる場所でリソースのページから最新の ZIP を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。', 1 FROM 決め WHERE kind = 'トップの URL' AND latest IS NULL
  UNION ALL SELECT 8, 題 || 'の最新の ZIP ' || latest || ' が、雛形の元の ZIP ' || 名 || ' と違う。', res || ' から ' || latest || ' を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。', 1 FROM 決め WHERE kind = 'トップの URL' AND latest <> 名;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '決定', 理由, 直し方, 終了 FROM 中止 ORDER BY 順;
CREATE VIEW 出す(j, t, 先) AS SELECT
  CASE WHEN plain THEN json_object('番号', CAST(num AS INTEGER), '場所', 決め.loc, '種類', kind, '雛形', '使わない')
    ELSE json_object('番号', CAST(num AS INTEGER), '場所', 決め.loc, '種類', kind, '雛形', CASE WHEN same THEN '作り直さない' ELSE '使う' END, '題名', 題, '出典の場所', 雛形の場所, 'version', sha, '状態', CASE WHEN same THEN '作り直さない' ELSE '雛形を使う' END) END,
  plain, rtrim(tmp, '/') || '/source-' || num || '.json' FROM 決め, a;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json(j), '形', '../references/ルールの文書の出典.schema.json')) FROM 出す
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} を書けない({最初})。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(j || '') FROM 出す
  UNION ALL SELECT '終了', CASE WHEN t THEN 0 ELSE 5 END FROM 出す;
-- ■ find-inventory.sql
-- 先に: まとめ.sql/調査結果を選ぶ.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/調査結果を読む.sql
-- 目的: step 2-4 で、プロジェクトのフォルダの名前が最も新しい画面の見た目の現状調査結果のフォルダの 画面の見た目の現状調査結果.json を決め、読む直前に、形のファイル(../共通/references/画面の見た目の現状調査結果.schema.json)と、引用の番号と、引用がプロジェクトのファイルのその行にあることを確かめ、ファイルごとの sha256 が今のファイルと合うか、外部の読み込みのうち種類が stylesheet でリポジトリの中が true の css がプロジェクトの中にあるかを確かめる。build-choices.mjs も、書く直前に同じ決まりで確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/find-inventory.sql プロジェクト:="<プロジェクトのフォルダ>"
-- 書くもの: なし(標準出力に {"画面の見た目の現状調査結果.json", "フォルダ"(その親のフォルダ), "css"(パスの配列)} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
-- 終了コード: 0 は決めた。1 は画面の見た目の現状調査結果がないか読めない、古い形である、形かつながりの確かめに外れる、画面の見た目の現状調査結果の sha256 が今のファイルと違う、css の読み込みの先がプロジェクトの中にない。2 は呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 外れの行 AS SELECT key AS i, value AS l FROM (SELECT CASE WHEN 形 -> '$.lines' <> '[]' THEN 形 -> '$.lines' WHEN 番号の外れ <> '[]' THEN 番号の外れ ELSE 引用の外れ END AS s FROM 調査 WHERE 中身 IS NOT NULL AND 古い形 IS NULL), json_each(s);
CREATE TABLE 変わったファイル AS SELECT e.key AS i, e.value ->> 'パス' AS p FROM 調査, 選んだ所, json_each(戻した形, '$.調べた範囲.ファイル') e WHERE ハッシュ(つなぐ(project, e.value ->> 'パス')) IS NOT e.value ->> 'sha256';
-- 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す
CREATE TABLE 読み込み AS SELECT i, f, n, 先, project, 道1, 道2, 裸, CASE WHEN ファイルか(道1) AND substr(道1, 1, length(根)) = 根 THEN 道1 WHEN ファイルか(道2) AND substr(道2, 1, length(根)) = 根 THEN 道2 END AS 直
  FROM (SELECT *, つなぐ(project, './' || 親(ifnull(f, '.')) || '/' || 的) AS 道1, つなぐ(project, './' || 裸) AS 道2, rtrim(project, '/') || '/' AS 根 FROM (SELECT *, 分ける(的, '^(?:[.]/|/)+') ->> '$[#-1]' AS 裸 FROM (
    SELECT e.key AS i, e.value ->> 'ファイル' AS f, e.value ->> '行' AS n, e.value ->> '先' AS 先, 分ける(e.value ->> '先', '[?#]') ->> 0 AS 的, project FROM 調査, 選んだ所, json_each(戻した形, '$.外部.読み込み') e WHERE e.value ->> '種類' = 'stylesheet' AND json_type(e.value, '$.リポジトリの中') = 'true')));
-- 名前の順に調べるように、フォルダの区切りを、どの字よりも小さい字にして並べる
CREATE TABLE すべてのファイル AS SELECT value AS f, replace(value, '/', char(1)) AS 順 FROM (SELECT DISTINCT project FROM 読み込み WHERE 直 IS NULL AND 裸 <> ''), json_each(一覧(project, 1))
  WHERE NOT value REGEXP '(^|/)(node_modules|[.]git|design-inventory-results|design-system-results|design-decision-results|design-md-results)/' AND ファイルか(project || '/' || value) AND NOT リンクか(project || '/' || value);
CREATE TABLE css AS SELECT i, f, n, 先, ifnull(直, iif(裸 = '', NULL, project || '/' || (SELECT a.f FROM すべてのファイル a WHERE substr('/' || a.f, -length(裸) - 1) = '/' || 裸 ORDER BY 順 LIMIT 1))) AS p FROM 読み込み;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/find-inventory.sql の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/find-inventory.sql" プロジェクト:="<プロジェクトのフォルダ>" の形で、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 選んだ所) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 置き場, '画面の見た目の現状調査結果のフォルダ ' || 置き場 || ' の下にフォルダがない。', 'reporting-repository-design-inventory で画面の見た目の現状調査をしてから、もう一度依頼する。', 1 FROM 選んだ所 WHERE フォルダ IS NULL
  UNION ALL SELECT フォルダ, '最も新しい画面の見た目の現状調査結果のフォルダ ' || フォルダ || ' に 画面の見た目の現状調査結果.json がない。', 'reporting-repository-design-inventory で画面の見た目の現状調査をしてから、もう一度依頼する。', 1 FROM 選んだ所, 調査 WHERE NOT 在るか(道)
  UNION ALL SELECT 道, '画面の見た目の現状調査結果.json ' || 道 || ' を JSON として読めない(' || (分ける(ifnull(JSONの誤り(道), 読めない理由(道)), '\n') ->> 0) || ')。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。', 1 FROM 調査 WHERE 在るか(道) AND 中身 IS NULL
  UNION ALL SELECT 道, 古い形 ->> 'reason', 古い形 ->> 'next', 1 FROM 調査 WHERE 古い形 IS NOT NULL
  UNION ALL SELECT 道, '画面の見た目の現状調査結果.json ' || 道 || ' が、形のファイルかつながりの一覧と合わない(' || (SELECT group_concat(l, '。' ORDER BY i) FROM 外れの行 WHERE i < 5) || iif(件 > 5, '。ほか ' || (件 - 5) || ' 件', '') || ')。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。', 1 FROM 調査, (SELECT count(*) AS 件 FROM 外れの行) WHERE 件 > 0
  UNION ALL SELECT 道, '画面の見た目の現状調査結果.json の sha256 が今のファイルと違う(' || (SELECT group_concat(p, '、' ORDER BY i) FROM (SELECT * FROM 変わったファイル ORDER BY i LIMIT 5)) || iif(件 > 5, 'ほか ' || (件 - 5) || ' 件', '') || ')。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直してから、もう一度依頼する。', 1 FROM 調査, (SELECT count(*) AS 件 FROM 変わったファイル) WHERE 件 > 0
  UNION ALL SELECT * FROM (SELECT f, 'css ' || 先 || '(' || f || ':' || n || ')がプロジェクトの中に見つからない。', '画面の見た目の現状調査結果.json の外部の読み込みの ' || 先 || ' と、そのファイルがプロジェクトの中にあるかを確かめる。', 1 FROM css WHERE p IS NULL ORDER BY i);
CREATE VIEW 決めた所 AS SELECT json_object('画面の見た目の現状調査結果.json', 道, 'フォルダ', フォルダ, 'css', json((SELECT json_group_array(p ORDER BY i) FROM (SELECT p, min(i) AS i FROM css GROUP BY p)))) AS o FROM 調査, 選んだ所 WHERE 戻した形 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(o) FROM 決めた所 UNION ALL SELECT '所', o FROM 決めた所 UNION ALL SELECT '調査', 戻した形 FROM 調査 WHERE 戻した形 IS NOT NULL;
-- ■ read-existing-design.sql
-- 目的: step 3-2 で、プロジェクトの直下の DESIGN.md を読み、形(なし、前の版の形、front matter のトークンの形、文章の形)、name と description、ファイルの sha256、出典の一覧、規則の見出し、頭の語ごとの最も大きい規則の番号を、<一時>/既にある DESIGN.md.json に書く
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/read-existing-design.sql プロジェクト:="<プロジェクトのフォルダ>" 一時:="<一時フォルダのパス>"
-- 書くもの: <一時>/既にある DESIGN.md.json(形は references/既にあるDESIGN.md.schema.json)。標準出力に JSON の 1 行(形、出典の件数、規則の件数)
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、DESIGN.md を読めないか、書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト'), '') AS project,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp;
CREATE TABLE 本文(t TEXT, sha TEXT, file TEXT);
INSERT INTO 本文 SELECT 全文(f), ハッシュ(f), f FROM (SELECT rtrim(project, '/') || '/DESIGN.md' AS f FROM 引数 WHERE project <> '');
-- 行。改行が CRLF でも LF でも同じ行に分ける。front の行は、先頭の BOM を除いて数える。
CREATE TABLE 行(i INTEGER PRIMARY KEY, l TEXT, b TEXT);
INSERT INTO 行 SELECT j.key, j.value, CASE WHEN j.key = 0 AND substr(j.value, 1, 1) = char(65279) THEN substr(j.value, 2) ELSE j.value END
  FROM 本文, json_each(分ける(t, '\r?\n')) j WHERE t IS NOT NULL;
-- front matter の中の行。1 行目が --- で、閉じる --- があるときだけ。
CREATE TABLE front(i INTEGER PRIMARY KEY, l TEXT);
INSERT INTO front SELECT i, b FROM 行
  WHERE i > 0 AND (SELECT 刈る(b) FROM 行 WHERE i = 0) = '---' AND i < (SELECT min(i) FROM 行 WHERE i > 0 AND 刈る(b) = '---');
CREATE VIEW front有 AS SELECT (SELECT 刈る(b) FROM 行 WHERE i = 0) = '---' AND EXISTS(SELECT 1 FROM 行 WHERE i > 0 AND 刈る(b) = '---') AS ある FROM 本文;
-- 前の版の形の見分け。全文の中の行の頭と終わりは、改行の字の前後とする。
CREATE VIEW 古い節 AS SELECT
  regexp('(?<![^\n\r\u2028\u2029])##\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)\s*(?![^\n\r\u2028\u2029])', t)
  OR regexp('(?<![^\n\r\u2028\u2029])###\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)-\d{2,}: ', t) AS v FROM 本文;
CREATE VIEW 古いfront AS SELECT
  EXISTS(SELECT 1 FROM front WHERE regexp('^(?:sources|radii):', l) OR regexp('^spacing:\s*\[', l))
  OR EXISTS(SELECT 1 FROM front a JOIN front b ON b.i = a.i + 1 WHERE regexp('^spacing:\s*$', a.l) AND regexp('^\s*-\s', b.l))
  OR (EXISTS(SELECT 1 FROM front WHERE regexp('^typography:', l)) AND EXISTS(SELECT 1 FROM front WHERE regexp('^\s+(?:font-family:\s*\S|sizes:)', l))) AS v;
CREATE TABLE 形(v TEXT);
INSERT INTO 形 SELECT CASE
  WHEN (SELECT file IS NULL OR NOT 在るか(file) FROM 本文) IS NOT 0 THEN 'なし'
  WHEN (SELECT ある FROM front有) THEN CASE
    WHEN (SELECT v FROM 古いfront) OR (SELECT v FROM 古い節) THEN '前の版の形'
    WHEN EXISTS(SELECT 1 FROM front WHERE regexp('^[^\s#-][^:]*:', l)) THEN 'front matter のトークンの形'
    ELSE '文章の形' END
  WHEN (SELECT v FROM 古い節) THEN '前の版の形'
  ELSE '文章の形' END;
-- name と description。front matter の行の頭の欄の名前で取り出し、値を囲む同じ引用符の組を除く。空は null。
CREATE VIEW 欄(k, v) AS
  SELECT k.column1, 刈る(substr((SELECT l FROM front WHERE regexp('^' || k.column1 || ':\s*(.*)$', l) ORDER BY i LIMIT 1), length(k.column1) + 2))
  FROM (VALUES ('name'), ('description')) k;
CREATE VIEW 欄の値(k, v) AS SELECT k, nullif(CASE WHEN regexp('^(["''])(.*)\1$', v) THEN substr(v, 2, length(v) - 2) ELSE v END, '') FROM 欄;
-- 出典 1: 前の版の形の front matter の sources。字下げのない行で終わる。
CREATE TABLE 出典の行(i INTEGER PRIMARY KEY, l TEXT);
INSERT INTO 出典の行 SELECT f.i, f.l FROM front f, (SELECT min(i) AS at FROM front WHERE regexp('^sources:', l)) s
  WHERE (SELECT v FROM 形) = '前の版の形' AND (SELECT ある FROM front有) AND f.i > s.at
    AND NOT EXISTS(SELECT 1 FROM front x WHERE x.i > s.at AND x.i <= f.i AND regexp('^\S', x.l));
CREATE TABLE 出典の欄(i INTEGER, k TEXT, v TEXT, 始め INTEGER);
INSERT INTO 出典の欄 SELECT i, k, CASE WHEN regexp('^(["''])(.*)\1$', v) THEN substr(v, 2, length(v) - 2) ELSE v END,
    k = 'id' AND regexp('^\s*-\s', l)
  FROM (SELECT i, l, json_extract(全部の語('^\s*(?:-\s+)?(id|title|location|version):', l), '$[0]') AS k,
    刈る(json_extract(全部の語('^\s*(?:-\s+)?(?:id|title|location|version):\s*(.*)$', l), '$[0]')) AS v FROM 出典の行)
  WHERE k IS NOT NULL AND v IS NOT NULL;
CREATE VIEW 出典の組 AS SELECT i, k, v, sum(始め) OVER (ORDER BY i) AS g FROM 出典の欄;
CREATE TABLE 出典(順 INTEGER, id TEXT, title TEXT, location TEXT, version TEXT);
INSERT INTO 出典 SELECT g,
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'id' ORDER BY i DESC LIMIT 1), ''),
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'title' ORDER BY i DESC LIMIT 1), ''),
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'location' ORDER BY i DESC LIMIT 1), ''),
    ifnull((SELECT v FROM 出典の組 x WHERE x.g = o.g AND k = 'version' ORDER BY i DESC LIMIT 1), '')
  FROM (SELECT DISTINCT g FROM 出典の組 WHERE g > 0) o;
-- 出典 2: 本文の章 Sources の行。次の章の見出しで終わる。
INSERT INTO 出典 SELECT 1000000 + n.i,
    json_extract(全部の語('^- (S\d+): (?:.*)\(場所: (?:.*)、version: (?:.*)\)\s*$', n.l), '$[0]'),
    json_extract(全部の語('^- S\d+: (.*)\(場所: (?:.*)、version: (?:.*)\)\s*$', n.l), '$[0]'),
    json_extract(全部の語('^- S\d+: (?:.*)\(場所: (.*)、version: (?:.*)\)\s*$', n.l), '$[0]'),
    json_extract(全部の語('^- S\d+: (?:.*)\(場所: (?:.*)、version: (.*)\)\s*$', n.l), '$[0]')
  FROM 行 n, (SELECT min(i) AS at FROM 行 WHERE regexp('^##\s+Sources\s*$', l)) s
  WHERE n.i > s.at AND regexp('^- S\d+: (?:.*)\(場所: (?:.*)、version: (?:.*)\)\s*$', n.l)
    AND NOT EXISTS(SELECT 1 FROM 行 x WHERE x.i > s.at AND x.i <= n.i AND regexp('^##\s', x.l));
DELETE FROM 出典 WHERE NOT regexp('^S\d+$', id);
CREATE TABLE 頭(順 INTEGER, p TEXT);
INSERT INTO 頭 VALUES (1, 'Colors'), (2, 'Typography'), (3, 'Layout'), (4, 'Elevation'), (5, 'Shapes'), (6, 'Motion'), (7, 'Components'), (8, 'Accessibility');
-- 規則の見出し「### Colors-01: 文」。前の版の形の頭の語は、今の形に直す。
CREATE TABLE 見出し(i INTEGER PRIMARY KEY, h TEXT, number INTEGER, text TEXT);
INSERT INTO 見出し SELECT i,
    json_extract(全部の語('^###\s+(\S+?)-(?:\d{2,}): (?:.*?)\s*$', l), '$[0]'),
    CAST(json_extract(全部の語('^###\s+(?:\S+?)-(\d{2,}): (?:.*?)\s*$', l), '$[0]') AS INTEGER),
    json_extract(全部の語('^###\s+(?:\S+?)-(?:\d{2,}): (.*?)\s*$', l), '$[0]')
  FROM 行 WHERE regexp('^###\s+(\S+?)-(\d{2,}): (.*?)\s*$', l);
UPDATE 見出し SET h = CASE h WHEN '色' THEN 'Colors' WHEN '文字組み' THEN 'Typography' WHEN '余白とレイアウト' THEN 'Layout' WHEN '動き' THEN 'Motion' WHEN '部品' THEN 'Components' WHEN 'アクセシビリティ' THEN 'Accessibility' ELSE h END
  WHERE (SELECT v FROM 形) = '前の版の形';
DELETE FROM 見出し WHERE h NOT IN (SELECT p FROM 頭);
-- 出典の行は、次の見出しより前の最初の 1 行。
CREATE TABLE 規則(i INTEGER PRIMARY KEY, prefix TEXT, number INTEGER, text TEXT, source TEXT, quote TEXT);
INSERT INTO 規則 SELECT m.i, m.h, m.number, m.text,
    ifnull(json_extract(全部の語('^- 出典: (S\d+) (?:[^「]*? )?「(?:.*)」\s*$', ifnull(s.l, '')), '$[0]'), ''),
    ifnull(json_extract(全部の語('^- 出典: S\d+ (?:[^「]*? )?「(.*)」\s*$', ifnull(s.l, '')), '$[0]'), '')
  FROM 見出し m LEFT JOIN 行 s ON s.i = (SELECT min(n.i) FROM 行 n WHERE n.i > m.i AND regexp('^- 出典: (S\d+) (?:[^「]*? )?「(.*)」\s*$', n.l)
    AND n.i < ifnull((SELECT min(x.i) FROM 行 x WHERE x.i > m.i AND regexp('^#{1,6}\s', x.l)), 9223372036854775807));
CREATE VIEW 結果 AS SELECT json_object(
  '形', (SELECT v FROM 形),
  'name', (SELECT v FROM 欄の値 WHERE k = 'name'),
  'description', (SELECT v FROM 欄の値 WHERE k = 'description'),
  'sha256', CASE (SELECT v FROM 形) WHEN 'なし' THEN 'なし' ELSE (SELECT sha FROM 本文) END,
  '出典', json((SELECT json_group_array(json_object('id', id, 'title', title, 'location', location, 'version', version) ORDER BY 順) FROM 出典)),
  '規則', json((SELECT json_group_array(json_object('prefix', prefix, 'number', number, 'text', text, 'source', source, 'quote', quote,
      'removed', json(CASE text WHEN '(消した規則)' THEN 'true' ELSE 'false' END),
      'decision', CASE WHEN prefix = 'Components' THEN ifnull(json_extract(全部の語('^(D\d+): ', quote), '$[0]'), '') ELSE '' END) ORDER BY i) FROM 規則)),
  '最大', json((SELECT json_group_object(p, ifnull((SELECT max(0, max(number)) FROM 規則 WHERE prefix = p), 0) ORDER BY 順) FROM 頭))
) AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/まとめ.sql/read-existing-design.sql の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/read-existing-design.sql" プロジェクト:="<プロジェクトのフォルダ>" 一時:="<一時フォルダのパス>" の形で、もう一度実行する。', 2 FROM 引数
  WHERE project = '' OR tmp = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT file, file || ' を読めない。', 'そのファイルの権限を確かめてから、もう一度依頼する。', 2 FROM 本文 WHERE 在るか(file) AND t IS NULL
  UNION ALL SELECT tmp, tmp || '/既にある DESIGN.md.json を書けない(フォルダがない)。', '一時フォルダに書けるかを確かめてから、もう一度実行する。', 2 FROM 引数 WHERE tmp <> '' AND NOT フォルダか(tmp);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', rtrim(tmp, '/') || '/既にある DESIGN.md.json', 'json', json(j), '形', '../references/既にあるDESIGN.md.schema.json')) FROM 引数, 結果
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} を書けない(形のファイルと合わない: {最初})。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_array(json_object('形', json_extract(j, '$.形'), '出典', json_array_length(j, '$.出典'), '規則', json_array_length(j, '$.規則')) || '') FROM 結果;
-- ■ show-result.sql
-- 決定の記録の書き出しの結果の 3 行を出す。形の確かめは呼び出しの --形 で行う。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-result.sql --形 記録=../../共通/references/DESIGN.mdの決定の記録.schema.json:2 記録=<決定の記録> status:=<新しく書いた|上書きした|変更なし>
-- 案内: {"名": ["記録"], "読めない": "決定の記録のパスを確かめてから、もう一度実行する。", "形": "決定の記録のパスを確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  (SELECT 中身 FROM ファイル WHERE 名前 = '記録') AS j,
  (SELECT 値 FROM 値 WHERE 名前 = '記録のパス') AS file,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'status'), '') AS status;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、記録=<決定の記録のパス> と status:=<新しく書いた|上書きした|変更なし> の形でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-result.sql" --形 記録=../references/DESIGN.mdの決定の記録.schema.json:2 記録="<決定の記録のパス>" status:=<新しく書いた|上書きした|変更なし> の形で、もう一度実行する。', 2 FROM v
  WHERE j IS NULL OR status NOT IN ('新しく書いた', '上書きした', '変更なし') OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT (SELECT 値 FROM 値 WHERE 名前 = '記録のパス'), '決定の記録の先頭に BOM があり、JSON として読めない。', '決定の記録のパスを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = '記録のパス' AND substr(全文(値), 1, 1) = char(65279);
CREATE VIEW 出典(state) AS SELECT json_extract(s.value, '$."状態"') FROM v, json_each(v.j, '$."出典"') s;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(
    CASE status WHEN '新しく書いた' THEN '決定の記録を新しく書きました。' WHEN '上書きした' THEN '決定の記録を上書きしました。' ELSE '決定の記録は、今の選択から変わる箇所がなく、書き換えませんでした。' END
      || '値 ' || json_array_length(j, '$."値"') || ' 件、部品 ' || json_array_length(j, '$."部品"') || ' 件'
      || CASE WHEN ifnull(json_array_length(j, '$."画面に出た部品の見た目"'), 0) > 0 THEN '、画面に出た見た目 ' || json_array_length(j, '$."画面に出た部品の見た目"') || ' 件' ELSE '' END
      || '、規則 ' || json_array_length(j, '$."規則"') || ' 件、入れなかった決まり ' || json_array_length(j, '$."入れなかった決まり"') || ' 件です。決定の記録: ' || file,
    '規則の出典: ' || (SELECT count(*) FROM 出典 WHERE state IS NOT '決定の記録') || ' 件(新規 ' || (SELECT count(*) FROM 出典 WHERE state = '新規') || ' 件、版更新 ' || (SELECT count(*) FROM 出典 WHERE state = '版更新') || ' 件、作り直さない ' || (SELECT count(*) FROM 出典 WHERE state = '作り直さない') || ' 件、雛形を使う ' || (SELECT count(*) FROM 出典 WHERE state = '雛形を使う') || ' 件)',
    '次は、generating-design-md-and-system-html で、この決定の記録から DESIGN.md とデザインシステムの HTML を作れます。') FROM v;
-- ■ つながりの行.sql
-- 目的: read-decisions.mjs の linkedLines が返す行を受け取る。つながりを確かめるファイルを読めないときは、突き合わせの行の代わりに「読めない」の 1 行にする。頭を渡したときは、外れの行で止まるかと、止まる文を決める(write-decisions.mjs が、決定の選択、既にある決定の記録、組み立てた決定の記録の合否に使う)
-- 入力: 読み(中身は {行: 外れの行, 誤り: 読めないときの誤りの文の 1 行目。読めたら null})。止まるかを決めるときは、中身に 頭(止まる文の頭)と 件(文に書く外れの行の数)と 場面(決定の選択、既にある記録、組み立てた記録)も持つ
-- 出す物: 行(外れの行の配列)。頭を渡して外れがあるときは、文(頭と、外れの行の先頭の件の数を持つ、止まる文)も出す。字は、NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
-- 問題の行: 頭を渡して外れがあるときの 1 件。終了は、場面が 既にある記録 のときは 2、ほかは 1。直し方は、決まった文がある場面だけ持つ(ほかは、呼ぶ側の案内の文を使う)
CREATE TABLE 要る入力 AS SELECT '読み' AS 名前;
CREATE TABLE 止め AS SELECT 中身, 中身 -> '$.頭' AS 頭, 中身 ->> '$.件' AS 件 FROM ファイル WHERE 名前 = '読み' AND json_type(中身, '$.頭') = 'text' AND json_array_length(中身, '$.行') > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, '外れの行がある',
  CASE WHEN 中身 ->> '$.場面' IS '既にある記録' THEN '前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。' END,
  CASE WHEN 中身 ->> '$.場面' IS '既にある記録' THEN 2 ELSE 1 END FROM 止め;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', CASE WHEN json_type(中身, '$.誤り') = 'null' THEN 中身 -> '$.行'
    ELSE '["/: つながりを確かめるファイルを読めない(' || substr(中身 -> '$.誤り', 2, length(中身 -> '$.誤り') - 2) || ')。直し方: 画面の見た目の現状調査結果.json のフォルダと、確かめる JSON を確かめる"]' END
  FROM ファイル WHERE 名前 = '読み'
  UNION ALL SELECT '文', '"' || substr(頭, 2, length(頭) - 2) || '(' || (SELECT group_concat(substr(中身 -> e.fullkey, 2, length(中身 -> e.fullkey) - 2), '。' ORDER BY e.key) FROM json_each(中身, '$.行') e WHERE e.key < 件) || ')。"' FROM 止め;
-- ■ ルールの文書の場所.sql
-- 目的: read-rule-document.js が、ルールの文書の場所 1 件を読む形式のファイルに広げるときに、止まるかと、止まる文を決める
-- 引数(表「値」): 道(ルールの文書の場所)、種類(調べられたときは フォルダ か ファイル。調べられなかったときは空)、件数(フォルダのときの、その下の全階層の読む形式のファイルの数)
-- 終了コード: 2 は、場所を調べられないか、フォルダの下に読む形式のファイルがないか、ファイルが読む形式でない
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '道' AS 名前 UNION ALL SELECT '種類' UNION ALL SELECT '件数');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '種類') AS 種類, (SELECT 値 FROM 値 WHERE 名前 = '件数') AS 件数;
-- 調べられないときの理由は、fs.statSync の誤りの符号(ないときは文)
CREATE TABLE 調 AS SELECT 生の読めない文(道, 1) AS e FROM 入 WHERE 種類 = '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 'ルールの文書 ' || 道 || ' を読めない(' || coalesce(e ->> '符号', e ->> '文') || ')', 'ルールの文書の場所と権限を確かめてから、もう一度依頼する。', 2 FROM 入, 調 WHERE e IS NOT NULL
  UNION ALL SELECT 道, 'ルールの文書のフォルダ ' || 道 || ' の下に、読む形式(.md、.markdown、.txt、.html、.htm)のファイルがない', 'ルールの文書の場所を書いて、もう一度依頼する。', 2 FROM 入 WHERE 種類 = 'フォルダ' AND 件数 = '0'
  -- 拡張子は、英字の大小を区別しない(lower は ASCII の字だけを小文字にする)
  UNION ALL SELECT 道, 'ルールの文書 ' || 道 || ' は、読む形式(.md、.markdown、.txt、.html、.htm)のファイルでない', 'ルールの文書を .md か .txt に書き出すか、ZIP のときは展開し、そのファイルか展開したフォルダの場所を書いて、もう一度依頼する。', 2 FROM 入
    WHERE 種類 = 'ファイル' AND NOT (lower(道) GLOB '*.md' OR lower(道) GLOB '*.markdown' OR lower(道) GLOB '*.txt' OR lower(道) GLOB '*.html' OR lower(道) GLOB '*.htm');
-- ■ 問題の行.sql
-- 目的: read-decisions.mjs の shapeLinesMigrated と recordLinkLines が返す行を、決まりが返した問題の一覧から受け取る。parseDecisions と readDecisionItems が、決定の記録を外れにするかと、どの欄を読むかも決める
-- 入力: 問題(中身は {問題: [{場所, 理由, 直し方}]})。決定の記録を読むときは、中身に 記録({誤り: JSON の誤りの文の 1 行目か null, 組: JSON の組か, 配列: [値、部品、画面に出た部品の見た目の欄が配列か]})も持つ
-- 出す物: 行(「<場所>: <理由>。直し方: <直し方>」の配列)。記録 を渡したときは、読み({外れ: 外れの文の配列, 使う: 配列の欄ごとに読むか})。場所の「前 の 」(読み替えた値を確かめたときの入力の名前)は除く。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '問題' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', '[' || ifnull(group_concat('"' || iif(instr(場, '前 の ') > 0, substr(場, 1, instr(場, '前 の ') - 1) || substr(場, instr(場, '前 の ') + 4), 場) || ': ' || 理 || '。直し方: ' || 直 || '"', ',' ORDER BY 順), '') || ']'
  FROM (SELECT e.key AS 順, substr(e.value -> '$.場所', 2, length(e.value -> '$.場所') - 2) AS 場, substr(e.value -> '$.理由', 2, length(e.value -> '$.理由') - 2) AS 理, substr(e.value -> '$.直し方', 2, length(e.value -> '$.直し方') - 2) AS 直
    FROM ファイル f, json_each(f.中身, '$.問題') e WHERE f.名前 = '問題')
  -- 配列でない欄は、外れにせず、読まない。誤りの文は、片方だけのサロゲートを変えないように、JSON の字のままつなぐ
  UNION ALL SELECT '読み', '{"外れ":' || CASE WHEN json_type(中身, '$.記録.誤り') = 'text' THEN '["JSON として読めない(' || substr(中身 -> '$.記録.誤り', 2, length(中身 -> '$.記録.誤り') - 2) || ')"]'
      WHEN NOT 中身 ->> '$.記録.組' THEN '["決定の記録が、JSON の組(オブジェクト)でない"]' ELSE '[]' END || ',"使う":' || (中身 -> '$.記録.配列') || '}'
    FROM ファイル WHERE 名前 = '問題' AND json_type(中身, '$.記録') = 'object';
-- ■ 引用の照合.sql
-- 抜き出した決まりの引用のうち、ルールの文書の本文にあるものを決める。rule-examples.mjs の quoteFacts が、judgeSync で動かす
-- 照合(中身): {原文: 本文そのまま, 本文: [記号とタグを外した本文 2 つ], 引用: [{形: 前後の空白を除いた文, 刈: 同じ文, 字: 記号とタグを外した文}]}
-- 原文、本文、刈、字は、UTF-16 の 1 単位に U+10000 を足した 1 字にしてある。本文の代わりの文字 U+FFFC は U+1FFFC(131068)になる
-- 出す物の ある: 本文にある引用の、引用の中の順番(0 始まり)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 本 AS SELECT DISTINCT e.value AS 文 FROM ファイル, json_each(中身, '$."本文"') e WHERE 名前 = '照合';
CREATE TABLE 引 AS SELECT e.key AS 番, e.value ->> '$."形"' AS 形, e.value ->> '$."刈"' AS 刈, e.value ->> '$."字"' AS 字 FROM ファイル, json_each(中身, '$."引用"') e WHERE 名前 = '照合';
-- 代わりの文字がある本文を、1 字ずつに分ける
CREATE TABLE 本の字(本 INTEGER, 位 INTEGER, 符 INTEGER, 次 INTEGER, PRIMARY KEY (本, 位)) WITHOUT ROWID;
INSERT INTO 本の字 SELECT 本.rowid, e.key, unicode(e.value), lead(unicode(e.value)) OVER (PARTITION BY 本.rowid ORDER BY e.key) FROM 本, json_each(分ける(本.文, '')) e WHERE instr(本.文, char(131068)) > 0;
CREATE INDEX 本の字の符 ON 本の字(本, 符);
-- 引用の字を進める数
CREATE TABLE 歩(n INTEGER);
INSERT INTO 歩 VALUES (1), (2);
-- 同じ字の引用は、1 回だけ調べる。本文にそのまま並んでいれば当たり
CREATE TABLE 字(字 TEXT PRIMARY KEY, 長 INTEGER, 当 INTEGER);
INSERT INTO 字 SELECT DISTINCT 字, length(字), EXISTS (SELECT 1 FROM 本 WHERE instr(本.文, 引.字) > 0) FROM 引 WHERE 字 <> '';
-- 代わりの文字がある本文では、代わりの文字が引用の 1 字か 2 字に当たる。本文の位置 i と引用の位置 k を並べて進め、引用の終わりに届く道が 1 つ見つかった時点で打ち切る(先へ進んだ道から試す。同じ位置の組は 2 度調べない)
UPDATE 字 SET 当 = 1 WHERE NOT 当 AND EXISTS (SELECT 1 FROM 本 WHERE EXISTS (
  WITH RECURSIVE 道(i, k) AS (
    SELECT 位, 0 FROM 本の字 WHERE 本の字.本 = 本.rowid AND (符 = 131068 OR (符 = unicode(字.字) AND (字.長 = 1 OR 次 = 131068 OR 次 = unicode(substr(字.字, 2, 1)))))
    UNION SELECT i + 1, k + n FROM 道 CROSS JOIN 本の字 b ON b.本 = 本.rowid AND b.位 = 道.i CROSS JOIN 歩
      WHERE k + n <= 字.長 AND (b.符 = 131068 OR (n = 1 AND b.符 = unicode(substr(字.字, k + 1, 1))))
        AND (k + n = 字.長 OR b.次 = 131068 OR b.次 = unicode(substr(字.字, k + n + 1, 1)))
    ORDER BY 2 DESC)
  SELECT 1 FROM 道 WHERE k = 字.長));
-- 図や画像だけの決まりの引用は、リファレンスの「図「<説明の文>」(<ファイルの名前か URL>)」の形で書き、本文の文ではないので、本文と照らさない(alt が空の画像の説明の文も、この形の「」の中に書く)。ほかは、一字一句の写しか、記号とタグを外した字の並びが本文にあれば当たり
CREATE VIEW 出す物(名前, 中身) AS SELECT 'ある', json_group_array(番) FROM 引
  WHERE 形 REGEXP '^図「[^」]*」[(（][^)）]*[)）]$'
    OR (刈 <> '' AND instr((SELECT 中身 ->> '$."原文"' FROM ファイル WHERE 名前 = '照合'), 刈) > 0)
    OR 字 IN (SELECT 字 FROM 字 WHERE 当);
-- ■ 形の行.sql
-- 目的: read-decisions.mjs の shapeLines が、JSON のファイルを形のファイル(references/<名前>.schema.json)で確かめた外れの行(場所と直し方)を受け取る。値 呼び名 を渡したときは、外れがあるかと、止まる文を決める(approval-record.mjs が、承認の記録の合否に使う)
-- 入力: 値 形(形のファイルの道)と、値 道(確かめる JSON の道)。呼び名を渡すときは、値 呼び名(止まる文の頭に書く、ファイルの呼び方)と、値 道の字(道の JSON の字)
-- 出す物: 行(外れの行の配列。合うときは空)。読めないファイルは「読めない」の外れにする。先頭に BOM を持つ JSON は、中身を読む側の JSON.parse が読めず、決定が 0 件に見えるので、形を確かめる前に「読めない」の外れにする。読めるかは、渡された道のまま読んで決め、行の中の道も、渡されたまま出す。呼び名を渡して外れがあるときは、文(呼び名と道と、外れの行の先頭 5 件を持つ、止まる文)も出す
-- 問題の行: 呼び名を渡して外れがあるときの 1 件。終了は 1
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '道');
CREATE TABLE 元 AS SELECT 道, 誤り, CASE WHEN 誤り IS NULL THEN 形の外れ(形, 道) END AS 外れ
  FROM (SELECT 形, 道, coalesce(生の読めない文(道) ->> '文', CASE WHEN substr(生の全文(道), 1, 1) = char(65279) THEN JSONの誤り(道) END) AS 誤り FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道));
-- 行の字は、JSON の字のまま持つ(字に戻すと、片方だけのサロゲートが別の字になる)
CREATE TABLE 外れの行(n, 字);
INSERT INTO 外れの行 SELECT 0, json_quote('確かめる JSON ' || 道 || ' を読めない(' || 誤り || ')。直し方: パスと JSON の書き方を確かめる') FROM 元 WHERE 誤り IS NOT NULL;
INSERT INTO 外れの行 SELECT e.key, replace(元.外れ -> e.fullkey, substr(json_quote(解く(道)), 2, length(json_quote(解く(道))) - 2), substr(json_quote(道), 2, length(json_quote(道)) - 2)) FROM 元, json_each(元.外れ, '$.lines') e;
CREATE TABLE 文 AS SELECT '"' || substr(頭, 2, length(頭) - 2) || substr(道の字, 2, length(道の字) - 2) || ' が、形のファイルと合わない(' || (SELECT group_concat(replace(substr(字, 2, length(字) - 2), (SELECT substr(json_quote(道), 2, length(json_quote(道)) - 2) FROM 元), substr(道の字, 2, length(道の字) - 2)), '。' ORDER BY n) FROM 外れの行 WHERE n < 5) || ')"' AS 字
  FROM (SELECT (SELECT json_quote(値 || ' ') FROM 値 WHERE 名前 = '呼び名') AS 頭, (SELECT 値 FROM 値 WHERE 名前 = '道の字') AS 道の字) WHERE 頭 IS NOT NULL AND EXISTS (SELECT 1 FROM 外れの行);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, '形のファイルと合わない', NULL, 1 FROM 文;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json(字) ->> '$' ORDER BY n) FROM 外れの行)
  UNION ALL SELECT '文', 字 FROM 文;
-- ■ 決定の選択の中身.sql
-- 目的: 決定の選択(決定の選択.json の中身)が、決定の候補と合うかを決める。値 一時 を渡したときは、一時フォルダの決まりの取り出しの結果(rules-<番号>.json)の振り分けが、選択と同じかも決める。choices.mjs の selectionFaults が呼び、find-choices.mjs、write-decisions.mjs、compose-rules.mjs が使う
-- 使い方: judgeSync の入力に、候補(決定の候補)、選択(決定の選択)、表({振り分け: [[選べる振り分けの名前, {kind}], …], 区分: [区分の名前, …]})を中身で渡す。振り分けも比べるときは、値 一時(一時フォルダ)と 値 スキル(SKILL.md があるフォルダ)も渡す。入力 取り出し({<文書の番号>: 決まりの取り出しの結果})は、読み込み済みの結果の振り分けだけを出すときに渡す
-- 値 版(今の決定の候補の版)と 値「印」(今の選択から作った確認用のコード)を渡したときは、選択の版と確認用のコードが同じかも決める。入力 承認(承認の記録の承認の配列)も渡したときは、版が合う最後の承認の確認用のコードが、選択の確認用のコードと同じかも決める
-- 問題の行: 場所は、直す文か値の名前(ないときは NULL)。理由は、外れ 1 件の文。終了は 1。版か確認用のコードの外れは、直し方を「版」にして、最初に出す。承認がない外れは、終了 5。rules-<番号>.json を読めないか形に合わないときは、最初の 1 件だけを終了 2 で出し、振り分けの違いは出さない
-- 出す物: 振り分け({<文書の番号>: {<候補の番号>: 規則 | 入れなかった決まり | 決まりでない}})
CREATE TABLE 要る入力 AS SELECT value AS 名前 FROM json_each('["候補","選択","表"]');
CREATE TABLE 材 AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '候補') AS 候, (SELECT 中身 FROM ファイル WHERE 名前 = '選択') AS 選, (SELECT 中身 FROM ファイル WHERE 名前 = '表') AS 表, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = 'スキル') AS スキル;
-- 値: 使いみちのキーごとに、選んだ値の内容の番号の組(並びによらない)が、そのキーの候補にあるか。同じキーの候補が 2 件あるときは、後の件を見る
CREATE TABLE 値の選び AS SELECT x.*, (SELECT c.value FROM 材, json_each(候, '$.values') v, json_each(v.value, '$.candidates') c
    WHERE v.key = (SELECT max(w.key) FROM 材, json_each(候, '$.values') w WHERE 表示(w.value -> 'key') = x.k)
      AND (SELECT group_concat(ifnull(字(value), ''), '+' ORDER BY 字(value)) FROM json_each(c.value, '$.ids')) = x.組 ORDER BY c.key LIMIT 1) AS 当
  FROM (SELECT k, min(i) AS i, json_group_array(json(n) ORDER BY i) AS 番号, group_concat(ifnull(字(n ->> '$'), ''), '+' ORDER BY 字(n ->> '$')) AS 組
    FROM (SELECT e.key AS i, 表示(e.value -> '値の使いみちのキー') AS k, e.value -> '値の内容の番号' AS n FROM 材, json_each(選, '$.値') e) GROUP BY k) x;
-- 部品: 候補のまとまりの作りごとの、選んだ区分。同じ作りの選びが 2 件あるときは、後の件を見る
CREATE TABLE 作り AS SELECT g.key AS gi, 表示(g.value -> 'id') AS g, v.key AS vi, 表示(v.value -> 'build') AS build,
    (SELECT e.value ->> '区分' FROM 材, json_each(選, '$.部品') e WHERE 表示(e.value -> 'まとまりの内容の番号') = 表示(g.value -> 'id') AND 表示(e.value -> '部品の内容の番号') = 表示(v.value -> 'id') ORDER BY e.key DESC LIMIT 1) AS 区
  FROM 材, json_each(候, '$.parts') g, json_each(g.value, '$.variants') v;
-- 文: 文の番号ごとに選んだ振り分けの種類(規則、入れなかった決まり、決まりでない)。選べる振り分けにない値は、種類を持たない
CREATE TABLE 文の選び AS SELECT f.key AS k, (SELECT t.value ->> '$[1].kind' FROM json_each(表, '$.振り分け') t WHERE t.value ->> 0 = f.value) AS 種類 FROM 材, json_each(選, '$.文') f WHERE f.type = 'text';
CREATE TABLE 文 AS SELECT e.key AS i, e.value ->> 'key' AS k, 全部の語('^\d+:\d+', ifnull(e.value ->> 'key', '')) ->> 0 AS 頭, e.value ->> 'strong' AS 強, e.value ->> 'target' AS 対象, '文「' || 表示(e.value -> 'text') || '」' AS 場,
    (SELECT 種類 FROM 文の選び c WHERE c.k = e.value ->> 'key') AS 種類 FROM 材, json_each(候, '$.sentences') e;
-- 直すところに書く文。同じ番号の文が 2 件あるときは、後の件
CREATE TABLE 本文 AS SELECT k, 場, max(i) AS i FROM 文 GROUP BY k;
-- 食い違う組: 採る文の選びが組の 2 つの文のどちらかのときだけ、もう一方が採らなかった文になる
CREATE TABLE 組 AS SELECT *, EXISTS (SELECT 1 FROM json_each(keys) WHERE type = 'text' AND value = 採) AS 有, '食い違う組 ' || (全部の語('^\d+', id) ->> 0) AS 場
  FROM (SELECT p.key AS i, 表示(p.value -> 'id') AS id, p.value -> 'keys' AS keys, (SELECT f.value FROM json_each(選, '$.食い違い') f WHERE f.key = p.value ->> 'id' AND f.type = 'text') AS 採 FROM 材, json_each(候, '$.conflicts') p);
CREATE TABLE 採らない AS SELECT DISTINCT e.value AS k FROM 組, json_each(keys) e WHERE 有 AND e.value <> 採;
-- 画面に出た見た目: 候補の使いみちと、選びの使いみち
CREATE TABLE 見 AS SELECT l.key AS i, 表示(l.value -> 'use') AS use, l.value -> 'options' AS options FROM 材, json_each(候, '$.looks') l;
CREATE TABLE 選んだ見 AS SELECT e.key AS i, 表示(e.value -> '使いみち') AS use, e.value -> '見た目の番号' AS n FROM 材, json_each(選, '$.画面に出た見た目') e;
-- 決まりの取り出しの結果: 文と重複の文の番号ごとに、選択から決まる振り分け。重複の文は元の文の振り分けと同じになり、食い違う組で採らなかった文は入れなかった決まりになる
CREATE TABLE 見込み AS SELECT s.*, 分ける(k, ':') ->> 0 AS doc, 数(分ける(k, ':') ->> 1) AS n, CASE WHEN 元 IN (SELECT k FROM 採らない) THEN '入れなかった決まり' ELSE (SELECT 種類 FROM 文の選び c WHERE c.k = 元) END AS 要る
  FROM (SELECT i, k, k AS 元 FROM 文 UNION ALL SELECT 1000000000 + d.key, d.value ->> 'key', d.value ->> 'of' FROM 材, json_each(候, '$.duplicates') d) s, 材 WHERE 一時 IS NOT NULL;
-- rules-<番号>.json は、文書の番号ごとに 1 回、共通の 決まり/まとめ.sql/受け渡し.sql で、読めるかと形に合うかを確かめて読む
CREATE TABLE 取り出し AS SELECT key AS doc, 0 AS i, NULL AS 道, NULL AS 読めない, json(value) AS 結果 FROM ファイル, json_each(中身) WHERE 名前 = '取り出し'
  UNION ALL SELECT doc, i, 道, r ->> '$.問題[0].理由', r -> '$.出す物.中身' FROM (SELECT doc, min(i) AS i, 道(一時, 'rules-' || doc || '.json') AS 道,
    決まりの結果(道(スキル, '../共通/scripts/決まり/まとめ.sql/受け渡し.sql'), json_object('形', json_object('値', 道(スキル, 'references/決まりの取り出しの結果.schema.json')), '道', json_object('値', 道(一時, 'rules-' || doc || '.json'))), NULL) AS r FROM 見込み, 材 GROUP BY doc);
-- 候補の番号ごとの振り分け。同じ番号が 2 つの項目にあるときは、規則、入れなかった決まり、決まりでないの順に採る
CREATE TABLE 結果の振り分け AS SELECT doc, n, 種類, max(段) AS 段 FROM (
  SELECT doc, e.value ->> '番号' AS n, '決まりでない' AS 種類, 0 AS 段 FROM 取り出し, json_each(結果, '$.決まりでない') e
  UNION ALL SELECT doc, n.value, '入れなかった決まり', 1 FROM 取り出し, json_each(結果, '$.入れなかった決まり') e, json_each(e.value, '$.番号') n
  UNION ALL SELECT doc, n.value, '規則', 2 FROM 取り出し, json_each(結果, '$.規則') e, json_each(e.value, '$.番号') n) GROUP BY doc, n;
-- 外れは、値、部品、文、決まりの対象、画面に出た見た目(候補の順、そのあと候補にない使いみち)、食い違う組、決まりの取り出しの結果の順に出す
CREATE VIEW 外れ(段, a, b, 場所, 理由, 終了) AS
  SELECT -1, 0, 0, NULL, '版か確認用のコードが、決定の候補と合わない', 1 FROM 材, (SELECT 値 AS 版 FROM 値 WHERE 名前 = '版'), (SELECT 値 AS 印 FROM 値 WHERE 名前 = '印')
    WHERE (選 ->> '$."版"') IS NOT 版 OR (選 ->> '$."確かめの印"') IS NOT 印
  UNION ALL SELECT 9, 0, 0, NULL, '承認の記録に、今の決定の候補と今の選択の承認がない', 5 FROM 材, (SELECT 中身 AS 承認 FROM ファイル WHERE 名前 = '承認'), (SELECT 値 AS 版 FROM 値 WHERE 名前 = '版')
    WHERE (SELECT a.value ->> '$."選択の確かめの印"' FROM json_each(承認) a WHERE a.value ->> '$."一覧"' = '決定の候補.json' AND a.value ->> '$."一覧の版"' = 版 ORDER BY a.key DESC LIMIT 1) IS NOT (選 ->> '$."確かめの印"')
  UNION ALL
  SELECT 0, i, -1, iif(regexp('^\S+$', k), '値 ' || k, NULL), '値 ' || k || ' の選び ' || 番号 || ' が、値の内容の番号の候補にない', 1 FROM 値の選び WHERE 当 IS NULL
  -- DESIGN.md のコードの文字の中に書くと形が崩れる、逆引用符と改行
  UNION ALL SELECT 0, i, t.key, iif(regexp('^\S+$', t.value ->> 'token'), '値 ' || (t.value ->> 'token'), NULL), 表示(t.value -> 'token') || ' の値に逆引用符か改行があり、DESIGN.md に書けない', 1 FROM 値の選び, json_each(当, '$.tokens') t WHERE regexp('[`\n]', t.value ->> 'value')
  UNION ALL SELECT 1, gi, vi, '部品のまとまり ' || (全部の語('^g-[0-9a-f]{16}', g) ->> 0), g || ' の作り ' || build || ' の区分がない', 1 FROM 作り, 材 WHERE NOT ifnull(区 IN (SELECT value FROM json_each(表, '$.区分')), 0)
  UNION ALL SELECT 1, gi, 1000000000, '部品のまとまり ' || (全部の語('^g-[0-9a-f]{16}', g) ->> 0), g || ' に基本の作りがない(基本を選ぶか、すべて使わないにする)', 1 FROM 作り GROUP BY gi HAVING sum(ifnull(区, '') NOT IN ('', '使わない')) > 0 AND sum(ifnull(区, '') = '基本') = 0
  UNION ALL SELECT 2, i, 0, iif(頭 IS NULL, NULL, ifnull((SELECT 場 FROM 本文 b WHERE b.k = 頭), '文「undefined」')), '文 ' || ifnull(k, 'undefined') || CASE WHEN 種類 IS NULL THEN ' の振り分けがない' ELSE ' は強さの語を持つので、決まりでないにできない' END, 1 FROM 文 WHERE 種類 IS NULL OR (種類 = '決まりでない' AND 強 = 1)
  -- 決まりの対象は、決まりの対象が分からない文にだけ、人が書き入れる
  UNION ALL SELECT 3, f.id, 0, NULL, '決まりの対象 ' || f.key || ' が、決まりの対象が分からない文の番号にない', 1 FROM 材, json_each(選, '$.決まりの対象') f WHERE NOT EXISTS (SELECT 1 FROM 文 WHERE k = f.key AND ifnull(対象, '') IN ('', 0))
  -- 画面に出た見た目は、候補の使いみちごとに、候補の見た目の番号か使わない(null)を 1 件ずつ選ぶ
  UNION ALL SELECT 4, i, 0, '画面に出た見た目 ' || (全部の語('^\S+', use) ->> 0), '画面に出た見た目 ' || use || ' の選びが、' || 件 || ' 件ある(1 件にする)', 1 FROM (SELECT *, (SELECT count(*) FROM 選んだ見 e WHERE e.use = 見.use) AS 件 FROM 見) WHERE 件 <> 1
  UNION ALL SELECT 4, l.i, 0, '画面に出た見た目 ' || (全部の語('^\S+', l.use) ->> 0), '画面に出た見た目 ' || l.use || ' の選び ' || 表示(e.n) || ' が、見た目の番号の候補にない', 1 FROM 見 l JOIN 選んだ見 e ON e.use = l.use
    WHERE (SELECT count(*) FROM 選んだ見 x WHERE x.use = l.use) = 1 AND ifnull(e.n, '') <> 'null' AND NOT EXISTS (SELECT 1 FROM json_each(l.options) o WHERE o.value -> 'id' = e.n)
  UNION ALL SELECT 5, i, 0, '画面に出た見た目 ' || (全部の語('^\S+', use) ->> 0), '画面に出た見た目 ' || use || ' が、候補にない使いみち', 1 FROM 選んだ見 e WHERE NOT EXISTS (SELECT 1 FROM 見 l WHERE l.use = e.use)
  UNION ALL SELECT 6, i, 0, 場, '食い違う組 ' || id || ' で、どちらの文を採るかが選ばれていない', 1 FROM 組 WHERE NOT 有
  -- 採る文が、ほかの組で採らなかった文のときは、規則にならないので挙げない
  UNION ALL SELECT 6, i, 0, iif(regexp('^\d+$', id) AND regexp('^\d+:\d+', 採), ifnull((SELECT b.場 FROM 本文 b WHERE b.k = 全部の語('^\d+:\d+', 採) ->> 0), '文「undefined」'), 場), '食い違う組 ' || id || ' で採る文 ' || 採 || ' が、規則になっていない', 1 FROM 組
    WHERE 有 AND 採 NOT IN (SELECT k FROM 採らない) AND (SELECT 種類 FROM 文の選び c WHERE c.k = 採) IS NOT '規則'
  UNION ALL SELECT 7, i, 0, 道, 道 || ' を読めない(' || 読めない || ')。', 2 FROM 取り出し WHERE 読めない IS NOT NULL AND i = (SELECT min(i) FROM 取り出し WHERE 読めない IS NOT NULL)
  UNION ALL SELECT 8, v.i, 0, ifnull((SELECT b.場 FROM 本文 b WHERE b.k = v.元), '文「undefined」'), v.k || ' は「' || v.要る || '」', 1 FROM 見込み v
    WHERE NOT EXISTS (SELECT 1 FROM 取り出し WHERE 読めない IS NOT NULL) AND (SELECT 種類 FROM 結果の振り分け r WHERE r.doc = v.doc AND r.n = v.n) IS NOT v.要る;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, CASE 段 WHEN -1 THEN '版' END, 終了 FROM 外れ ORDER BY 段, a, b;
CREATE VIEW 出す物(名前, 中身) AS SELECT '振り分け', (SELECT json_group_object(doc, json(m)) FROM (SELECT doc, json_group_object(n, 種類) AS m FROM 結果の振り分け GROUP BY doc));
-- ■ 答えの文の外れ.sql
-- 目的: choice-answer.mjs が、ユーザーがチャットに貼った答えの文を読み、決定の候補と合わせるときに、止まるかと止まる文を決める
-- 入力: 次のどれか 1 つ。文(始まりと終わりは行の番号で、ないときは -1。行は、始まりと終わりの間の空でない行の配列 [{「版か印」, 項目, 字}])、版({答え, 今})、項目({項目: [{種, 番}], 候補: {種: [番]}})、値「印」({答え, 今})。答えの文と決定の候補から取った字は、NUL と片方だけのサロゲートを変えないように、JSON の字の中身の形で渡す
-- 問題: 外れの先頭の 1 件(終了 1)。理由は JSON の字の中身の形で、呼ぶ側が戻す
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 文 AS SELECT 中身 ->> '始まり' AS 始まり, 中身 ->> '終わり' AS 終わり, 中身 ->> '始まりの行' AS 始まりの行, 中身 ->> '終わりの行' AS 終わりの行 FROM ファイル WHERE 名前 = '文';
CREATE TABLE 行 AS SELECT e.key AS i, e.value ->> '版か印' AS 版か印, e.value ->> '項目' AS 項目, e.value ->> '字' AS 字 FROM ファイル f, json_each(f.中身, '$.行') e WHERE f.名前 = '文';
CREATE TABLE 候補 AS SELECT k.key AS 種, v.value AS 番 FROM ファイル f, json_each(f.中身, '$.候補') k, json_each(k.value) v WHERE f.名前 = '項目';
CREATE VIEW 外れ(段, i, 理由) AS
  SELECT 1, 0, '答えの文に、始まりの行「' || 始まりの行 || '」がない' FROM 文 WHERE 始まり < 0
  UNION ALL SELECT 2, 0, '答えの文に、終わりの行「' || 終わりの行 || '」がない(文が途中で切れている)' FROM 文 WHERE 終わり < 0
  UNION ALL SELECT 3, i, '答えの文の行「' || 字 || '」が、決めた形でない' FROM 行 WHERE 版か印 IS NULL AND NOT 項目
  UNION ALL SELECT 4, 0, '答えの文に、「版: 」か「確認用のコード: 」の行がない' FROM 文 WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 版か印 = '版') OR NOT EXISTS (SELECT 1 FROM 行 WHERE 版か印 = '確認用のコード')
  UNION ALL SELECT 5, 0, '答えの文の版が、今の決定の候補と違う(前の画面で作った文である)' FROM ファイル WHERE 名前 = '版' AND 中身 ->> '答え' IS NOT 中身 ->> '今'
  UNION ALL SELECT 6, t.key, '答えの文の「' || (t.value ->> '種') || ' ' || (t.value ->> '番') || '」が、今の決定の候補にない' FROM ファイル f, json_each(f.中身, '$.項目') t WHERE f.名前 = '項目' AND (t.value ->> '種', t.value ->> '番') NOT IN (SELECT 種, 番 FROM 候補)
  UNION ALL SELECT 7, 0, '答えの文の確認用のコードが、書かれた選びと合わない(文が欠けたか、書き換わっている)' FROM ファイル WHERE 名前 = '印' AND 中身 ->> '答え' IS NOT 中身 ->> '今';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, NULL, 1 FROM 外れ ORDER BY 段, i LIMIT 1;
-- ■ 組み立ての外れの文.sql
-- 目的: compose-rules.mjs の resultProblems が、決まり 決まり/まとめ.sql/check-extracted-rules.sql が返した問題の一覧から、外れの文を受け取る
-- 入力: 問題(中身は {問題: [{場所, 理由, 直し方}]})
-- 出す物: 行(場所が「結果」の問題は理由だけ、ほかは「<場所>: <理由>。直し方: <直し方>」の配列)。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '問題' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', '[' || ifnull(group_concat('"' || iif(所 = '"結果"', 理, substr(所, 2, length(所) - 2) || ': ' || 理 || '。直し方: ' || 直) || '"', ',' ORDER BY 順), '') || ']'
  FROM (SELECT e.key AS 順, e.value -> '$.場所' AS 所, substr(e.value -> '$.理由', 2, length(e.value -> '$.理由') - 2) AS 理, substr(e.value -> '$.直し方', 2, length(e.value -> '$.直し方') - 2) AS 直
    FROM ファイル f, json_each(f.中身, '$.問題') e WHERE f.名前 = '問題');
-- ■ 組み立ての止め.sql
-- 目的: compose-rules.mjs が、組み立てを止めるかと、止まるときの終了コード、理由、次にすることの文を受け取る
-- 入力: 止め(中身は {種, 行: [{名, 行: [外れの文, …]}], 作り直し}。種は 元(組み立てる元の JSON を読めない。行は読めない訳の 1 件)、選択(決定の選択の外れ)、形(values-<番号>.json の形の外れ)、結果(値か組み立てた結果の外れ)。名は、文の頭に書くファイルの名前か null。作り直し は、選択の画面を作り直すよう頼む文)
-- 出す物: 止め(外れの文が 1 件もないときは null。あるときは {終了, 理由, 直し方})。形と結果の理由は、文の先頭 10 件を持つ。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '止め' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE TABLE 文 AS SELECT row_number() OVER (ORDER BY d.key, l.key) AS 順,
    iif(json_type(d.value, '$.名') = 'text', substr(d.value -> '$.名', 2, length(d.value -> '$.名') - 2) || ' の ', '') AS 頭,
    f.中身 -> l.fullkey AS 字
  FROM ファイル f, json_each(f.中身, '$.行') d, json_each(f.中身, d.fullkey || '.行') l WHERE f.名前 = '止め';
CREATE VIEW 出す物(名前, 中身) AS
  WITH 全(理) AS (SELECT group_concat(頭 || substr(字, 2, length(字) - 2), '。' ORDER BY 順) FROM 文 WHERE 順 <= 10),
    元(種, 直) AS (SELECT 中身 ->> '$.種', substr(中身 -> '$.作り直し', 2, length(中身 -> '$.作り直し') - 2) FROM ファイル WHERE 名前 = '止め')
  SELECT '止め', CASE WHEN NOT EXISTS (SELECT 1 FROM 文) THEN 'null' ELSE
    CASE 種
      WHEN '元' THEN '{"終了":2,"理由":"組み立てる元の JSON を読めない(' || 理 || ')。","直し方":"' || 直 || '"}'
      WHEN '選択' THEN '{"終了":2,"理由":"決定の選択が、決定の候補と合わない。","直し方":"' || 直 || '"}'
      WHEN '形' THEN '{"終了":1,"理由":"規則にする文の値が、形のファイルと合わない(' || 理 || ')。","直し方":"values-<番号>.json を、標準エラーの直し方のとおりに直して、もう一度実行する。"}'
      WHEN '結果' THEN '{"終了":1,"理由":"決まりの取り出しの結果が、決めた形と合わない(' || 理 || ')。","直し方":"values-<番号>.json を、標準エラーの理由のとおりに直して、もう一度実行する。"}'
    END END FROM 全, 元;
-- ■ 見本の止まり.sql
-- 目的: make-sample.mjs が見本を作る途中で止めるかと、終了コード、理由、次にすることの文を決める
-- 入力: 事実(中身は、段と、「段」の値ごとの事実)。段 子 は {役, 終了: 子の終了コードの字}(通らないときに 1 行)。役が 出典 の子は、5(既にある DESIGN.md が同じ版の出典を持つ)も通る。段 途中 は {何: 失敗した子の名前と出力。失敗がないときは空}。段 組み立て は {何: 組み立ての外れの文。外れがないときは空}
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE TABLE 事 AS SELECT 中身 ->> '$."段"' AS 段, 中身 ->> '$."役"' AS 役, 中身 ->> '$."終了"' AS 終了, 中身 ->> '$."何"' AS 何 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 段, CASE 段 WHEN '途中' THEN '見本の途中で ' || 何 || ' が失敗した。' WHEN '組み立て' THEN '見本の結果を組み立てられない(' || 何 || ')。' ELSE '' END,
    'scripts/tests/sample/ の見本の入力を確かめてから、もう一度実行する。', 1
  FROM 事 WHERE CASE 段 WHEN '子' THEN NOT (終了 = '0' OR (役 = '出典' AND 終了 = '5')) ELSE 何 <> '' END;
-- ■ 規則にする文の値.sql
-- 目的: step 5-6 で、compose-rules.mjs が rules-<番号>.json を組み立てる前と後に、実行者が書いた values-<番号>.json の規則の値を、文の振り分けと、規則にした文に突き合わせる
-- 入力: 値([{文書, 規則}]。values-<番号>.json の規則を、文書の番号の順に)と、値 もう一度(選び直しを頼む文)。組み立てる前は 振り分け([{文書, 文}])を、組み立てたあとは 材料([{文書, 番号, 例, text, file, line}]。規則にした文の 1 件ごとの、値を引く文書と番号、例文の作り方、文と場所)を渡す
-- 問題: 組み立てる前は、番号が振り分けにない値(終了 1)か、それがないときの、確かめる場所が「決まらない」の文(終了 5)を 1 行にまとめる。組み立てたあとは、外れの 1 件ごとに 1 行(終了 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 規則 AS SELECT d.key AS 順, d.value ->> '文書' AS 文書, r.key AS i, r.value ->> '番号' AS 番号, r.value AS r FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.規則') r WHERE f.名前 = '値';
CREATE TABLE 文 AS SELECT d.value ->> '文書' AS 文書, x.key AS i, x.value ->> '番号' AS 番号, '文「' || (x.value ->> 'text') || '」' AS 名, '(' || (x.value ->> 'file') || ':' || (x.value ->> 'line') || ')' AS 所 FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.文') x WHERE f.名前 = '振り分け';
CREATE TABLE 材料 AS SELECT x.key AS i, x.value ->> '文書' AS 文書, x.value ->> '番号' AS 番号, x.value ->> '例' AS 例, '文「' || (x.value ->> 'text') || '」(' || (x.value ->> 'file') || ':' || (x.value ->> 'line') || ')' AS 名 FROM ファイル f, json_each(f.中身) x WHERE f.名前 = '材料';
CREATE VIEW ない番号(順, i, l) AS SELECT 順, i, 'values-' || 文書 || '.json の /規則/' || i || '/番号: 値 ' || 番号 || ' の指す番号 ' || 番号 || ' が 振り分け-' || 文書 || '.json にない。直し方: 値を 振り分け-' || 文書 || '.json の文の「番号」に直す'
  FROM 規則 WHERE NOT EXISTS (SELECT 1 FROM 文 WHERE 文.文書 = 規則.文書 AND 文.番号 = 規則.番号);
-- 確かめる場所が「決まらない」の文は、実行者が直せないので、文を出して、選び直しを頼む
CREATE VIEW 決まらない(順, i, 名, 所) AS SELECT 順, 規則.i, 名, 所 FROM 規則 JOIN 文 ON 文.文書 = 規則.文書 AND 文.番号 = 規則.番号 AND 文.i = (SELECT min(x.i) FROM 文 x WHERE x.文書 = 規則.文書 AND x.番号 = 規則.番号) WHERE r ->> '確かめる場所' = '決まらない';
-- 規則にした文の値がない外れと、実行者が書くはずの例文がない外れは、文の順に出す。値だけが書かれた番号は、人が規則にしていない文なので、書き間違いとして、そのあとに出す
CREATE VIEW 組み立ての外れ(段, 順, i, 理由) AS
  SELECT 0, 0, i, CASE WHEN v IS NULL THEN 'values-' || 文書 || '.json に、番号 ' || 番号 || ' の規則の値がない' ELSE 名 || 'の合格の例と違反の例が、values-' || 文書 || '.json にない(元の文から作れず、前の記録にもない)' END
    FROM (SELECT *, (SELECT r FROM 規則 WHERE 規則.文書 = 材料.文書 AND 規則.番号 = 材料.番号 ORDER BY 規則.i LIMIT 1) AS v FROM 材料) WHERE v IS NULL OR (例 = 'write' AND (ifnull(v ->> '合格の例', '') = '' OR ifnull(v ->> '違反の例', '') = ''))
  UNION ALL SELECT 1, 順, i, 'values-' || 文書 || '.json の番号 ' || 番号 || ' は、規則にする文の番号にない' FROM 規則 WHERE NOT EXISTS (SELECT 1 FROM 材料 WHERE 材料.文書 = 規則.文書 AND 材料.番号 = 規則.番号);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '番号', '規則にする文の値の番号が、文の振り分けにない(' || (SELECT group_concat(l, '。' ORDER BY 順, i) FROM (SELECT * FROM ない番号 ORDER BY 順, i LIMIT 10)) || ')。', 'values-<番号>.json を、標準エラーの直し方のとおりに直して、もう一度実行する。', 1
    WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '振り分け') AND EXISTS (SELECT 1 FROM ない番号)
  UNION ALL SELECT '確かめる場所', '確かめる場所が「決まらない」の文が ' || (SELECT count(*) FROM 決まらない) || ' 件ある(' || (SELECT group_concat(名 || 所, '。' ORDER BY 順, i) FROM 決まらない) || ')。',
      replace((SELECT 値 FROM 値 WHERE 名前 = 'もう一度'), '選び直す。', '選び直す(直すところ: ' || (SELECT group_concat(名 || 'は、合否が 1 つに決まる文に直すか、入れなかった決まりにする', '、' ORDER BY i) FROM (SELECT 名, min(順) AS 順, min(順 * 1000000 + i) AS i FROM 決まらない GROUP BY 名 ORDER BY 3 LIMIT 10)) || ')。'), 5
    WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '振り分け') AND NOT EXISTS (SELECT 1 FROM ない番号) AND EXISTS (SELECT 1 FROM 決まらない)
  UNION ALL SELECT '組み立て', 理由, 'values-<番号>.json を、理由のとおりに直す', 1 FROM (SELECT * FROM 組み立ての外れ WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '材料') ORDER BY 段, 順, i);
-- ■ 記録にない文.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/記録に番号を付ける.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/決定の記録の食い違い.sql
-- 目的: ルールの文書の文のうち、決定の記録の文(規則の出典、採らなかった決まり、入れなかった決まり)にない物を、項目どうしの食い違いと一緒に出す。決まり/まとめ.sql/check-decision-record.sql が、形の合う記録にだけ使う
-- 使い方: 値 記録の字(記録の全文)と、ファイル 文書([{場所, 文, 候補, 振り分けた番号}])を渡す
DROP VIEW 出す物;
-- 引用と文を比べる形にする。コードの外のタグを外し、空白をそろえ、行の頭の箇条書きの記号を除く(引)。さらに、強調とコードの記号を除く(素)
CREATE TABLE 字の件 AS SELECT DISTINCT 文 AS s FROM 場所
  UNION SELECT e.value ->> 'text' FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.文') e WHERE f.名前 = '文書'
  UNION SELECT e.value ->> 'text' FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.候補') e WHERE f.名前 = '文書';
CREATE TABLE そろえた字 AS SELECT s, 引, 刈る((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(引, '\*\*|__|`')))) AS 素 FROM (
  SELECT s, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(t, '^(?:[-*+]|\d+\.) '))) AS 引 FROM (
    SELECT s, 刈る((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける((
      SELECT group_concat(iif(p.key % 2, p.value, (SELECT group_concat(q.value, '' ORDER BY q.key) FROM json_each(分ける(p.value, '<[/!]?[A-Za-z][^<>]*>')) q)), '' ORDER BY p.key) FROM json_each(分ける(s, '(`[^`]*`)')) p), '\s+')))) AS t FROM 字の件));
CREATE UNIQUE INDEX そろえた字の鍵 ON そろえた字(s);
CREATE TABLE 引用の文 AS SELECT DISTINCT 素 FROM 場所 JOIN そろえた字 ON s = 文 WHERE 素 <> '';
-- 引用は中心の 1 文を写すため、引用が行の一部か、行が引用の一部なら、引用にある行とする
CREATE TABLE 引用にない文 AS SELECT d.key AS a, e.key AS b, e.value AS o FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.文') e JOIN そろえた字 t ON t.s = e.value ->> 'text'
  WHERE f.名前 = '文書' AND NOT EXISTS (SELECT 1 FROM 引用の文 q WHERE instr(t.素, q.素) OR instr(q.素, t.素));
-- 振り分けた文(規則か入れなかった決まり)は、すべて記録の文書の id と行にある
CREATE TABLE 振り分けて消えた文 AS SELECT d.key AS a, n.key AS b, c.value AS o FROM ファイル f, json_each(f.中身) d, json_each(d.value, '$.振り分けた番号') n
  JOIN json_each(d.value, '$.候補') c ON c.key = (SELECT max(k.key) FROM json_each(d.value, '$.候補') k WHERE k.value ->> '番号' = n.value) JOIN そろえた字 t ON t.s = c.value ->> 'text'
  JOIN (SELECT 場所, id, min(i) FROM 出典 GROUP BY 場所) s ON s.場所 = d.value ->> '場所'
  WHERE f.名前 = '文書' AND s.id || ' ' || (c.value ->> '記録のファイル') || ' ' || (c.value ->> 'line') || ' ' || (SELECT group_concat(value, '') FROM json_each(分ける((SELECT group_concat(value, '') FROM json_each(分ける(t.引, '^\s*(?:[-*+]|\d+\.)\s+'))), '\s+'))) NOT IN (SELECT 鍵 FROM 場所 WHERE 行 IS NOT NULL);
CREATE VIEW 記録にない(段, a, b, l) AS
  SELECT 0, a, b, (o ->> 'file') || ':' || (o ->> 'line') || ' 「' || (o ->> 'text') || '」' FROM 引用にない文
  UNION ALL SELECT 1, a, b, (o ->> 'file') || ':' || (o ->> 'line') || ' 「' || (o ->> 'text') || '」(規則か入れなかった決まりに振り分けたのに、記録の文にない)' FROM 振り分けて消えた文;
-- 直すところは、同じ文を 1 つにして、10 件まで挙げる
CREATE VIEW 直す文(i, l) AS SELECT min(a * 1000000 + b) AS i, '文「' || (o ->> 'text') || '」' AS l FROM 引用にない文 GROUP BY 2 ORDER BY 1 LIMIT 10;
CREATE VIEW 出す物(名前, 中身) AS SELECT '食い違い', (SELECT json_group_array(l ORDER BY 段, a, b, c) FROM 食い違い)
  UNION ALL SELECT '記録にない', (SELECT json_group_array(l ORDER BY 段, a, b) FROM 記録にない)
  UNION ALL SELECT '直す文', (SELECT json_group_array(l ORDER BY i) FROM 直す文);
-- ■ 調査結果を選ぶ.sql
-- 目的: プロジェクトのフォルダの design-inventory-results/ の、名前が最も新しいフォルダの 画面の見た目の現状調査結果.json の道を、値 調査結果 に入れる。決まり/まとめ.sql/find-inventory.sql が、共通の 決まり/まとめ.sql/調査結果を読む.sql の前に流す
UPDATE 値 SET 値 = 解く(値) WHERE 名前 = 'プロジェクト' AND 値 <> '';
CREATE TABLE 選んだ所 AS SELECT project, 置き場, 置き場 || '/' || (SELECT max(value) FROM json_each(一覧(置き場, 0)) WHERE フォルダか(置き場 || '/' || value) AND NOT リンクか(置き場 || '/' || value)) AS フォルダ
  FROM (SELECT 値 AS project, rtrim(値, '/') || '/design-inventory-results' AS 置き場 FROM 値 WHERE 名前 = 'プロジェクト' AND 値 <> '');
INSERT INTO 値 SELECT '調査結果', フォルダ || '/画面の見た目の現状調査結果.json' FROM 選んだ所 WHERE フォルダ IS NOT NULL;
-- ■ 選ぶ画面の確かめ.sql
-- 目的: build-choices.mjs が、前の決定の選択を初めの選択に使うかと、既にある決定の記録の外れで止めるときの文と、書いた 決定の選択.html が中身を持つかを受け取る
-- 入力: 前の選択(任意。中身は {行: 形の外れの行})、記録(任意。中身は {記録: 決定の記録の道, 行: 形の外れの行})、値 画面(任意。決定の選択.html の道)
-- 出す物: 前を使う(外れがない)、記録の止め(外れがあるときは {理由, 直し方}。文は 5 行目まで。ないときは null。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ)、画面がある(道に、大きさが 0 でない物がある)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '前を使う', iif(json_array_length(中身, '$.行') = 0, 'true', 'false') FROM ファイル WHERE 名前 = '前の選択'
  UNION ALL SELECT '記録の止め', iif(json_array_length(f.中身, '$.行') > 0, '{"理由":"既にある決定の記録 ' || substr(f.中身 -> '$.記録', 2, length(f.中身 -> '$.記録') - 2) || ' が、形のファイルと合わない('
    || ifnull((SELECT group_concat(substr(f.中身 -> ('$.行[' || e.key || ']'), 2, length(f.中身 -> ('$.行[' || e.key || ']')) - 2), '。' ORDER BY e.key) FROM json_each(f.中身, '$.行') e WHERE e.key < 5), '') || ')。","直し方":"前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。"}', 'null') FROM ファイル f WHERE f.名前 = '記録'
  UNION ALL SELECT '画面がある', iif(在るか(値) AND 大きさ(値) <> 0, 'true', 'false') FROM 値 WHERE 名前 = '画面';
-- ■ 選択の止まり方.sql
-- 目的: 決定の選択の中身の外れ(決まり/まとめ.sql/決定の選択の中身.sql の問題の行)で止まるか、終了コード、止まる理由、直すところ、案内の種類を決める。find-choices.mjs と write-decisions.mjs が、read-decisions.mjs の selectionStop で使う
-- 入力: 止まり(中身は {場面, 問題: 外れの行, 道: 選択のファイル, 「印」: 選択の確認用のコード, 版: 決定の候補の版の先頭 12 字})。場面は、中身、承認(find-choices.mjs の確かめ)、振り分け、書く中身、書く承認(write-decisions.mjs)
-- 出す物: 止まり。外れがないときは null。あるときは {終了, 理由, 場所(直すところの配列か null), 案内(直し、頼み直し、選び直し、作り直し)}。字は、NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '止まり' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS d, 中身 ->> '$."場面"' AS 場面 FROM ファイル WHERE 名前 = '止まり';
CREATE TABLE 行 AS SELECT q.key AS n, q.value AS v FROM 元, json_each(d, '$."問題"') q;
CREATE TABLE 字 AS SELECT substr(d -> '$."道"', 2, length(d -> '$."道"') - 2) AS 道, substr(d -> '$."印"', 2, length(d -> '$."印"') - 2) AS 印, substr(d -> '$."版"', 2, length(d -> '$."版"') - 2) AS 版 FROM 元;
CREATE TABLE 版違い AS SELECT 1 AS x FROM 行 WHERE v ->> '$."直し方"' IS '版';
CREATE TABLE 読めない AS SELECT v FROM 行 WHERE n = 0 AND v ->> '$."終了"' IS 2;
-- 場所のある外れの、直すところ(外れの順)。振り分けの場面は、場所のない行もそのまま渡す
CREATE VIEW 場所の列 AS SELECT '[' || coalesce((SELECT group_concat(v -> '$."場所"', ',' ORDER BY n) FROM 行, 元 WHERE 場面 = '振り分け' OR json_type(v, '$."場所"') <> 'null'), '') || ']' AS 列;
CREATE VIEW 理由の列(区切り, 件) AS SELECT '。', 10 FROM 元 WHERE 場面 = '中身' UNION ALL SELECT '、', 20 FROM 元 WHERE 場面 = '振り分け';
CREATE VIEW 並び AS SELECT group_concat(substr(v -> '$."理由"', 2, length(v -> '$."理由"') - 2), 区切り ORDER BY n) AS 字 FROM 行, 理由の列 WHERE n < 件;
CREATE VIEW 決め(終了, 理由, 場所, 案内) AS
  SELECT 1, '"選択のファイル ' || 道 || ' の版(決定の候補の sha256)か確認用のコードが、今の決定の候補と合わない。"', 'null', '直し' FROM 元, 字 WHERE 場面 = '中身' AND EXISTS (SELECT 1 FROM 版違い)
  UNION ALL SELECT 1, '"選択の中身が合わない(' || 並び.字 || ')。"', 列, '直し' FROM 元, 並び, 場所の列 WHERE 場面 = '中身' AND NOT EXISTS (SELECT 1 FROM 版違い)
  UNION ALL SELECT 5, '"承認の記録に、今の決定の選択(確認用のコード ' || 印 || ')の承認がない(選択が承認のあとに書き直されたか、承認の版が今の決定の候補と違う)。"', 'null', '頼み直し' FROM 元, 字 WHERE 場面 = '承認'
  UNION ALL SELECT 2, v -> '$."理由"', 'null', '作り直し' FROM 元, 読めない WHERE 場面 = '振り分け'
  UNION ALL SELECT 1, '"決まりの取り出しの結果の振り分けが、選択と違う(' || 並び.字 || ')。"', 列, '直し' FROM 元, 並び, 場所の列 WHERE 場面 = '振り分け' AND NOT EXISTS (SELECT 1 FROM 読めない)
  UNION ALL SELECT 1, '"選択の版(決定の候補の sha256)か確認用のコードか中身が、決定の候補と合わない。"', 列, '選び直し' FROM 元, 場所の列 WHERE 場面 = '書く中身'
  UNION ALL SELECT 5, '"承認の記録に、今の決定の候補(版 ' || 版 || ')と今の選択(確認用のコード ' || 印 || ')の承認がない。"', 'null', '頼み直し' FROM 元, 字 WHERE 場面 = '書く承認';
CREATE VIEW 出す物(名前, 中身) AS SELECT '止まり', coalesce((SELECT '{"終了":' || 終了 || ',"理由":' || 理由 || ',"場所":' || 場所 || ',"案内":"' || 案内 || '"}' FROM 決め WHERE EXISTS (SELECT 1 FROM 行)), 'null');
