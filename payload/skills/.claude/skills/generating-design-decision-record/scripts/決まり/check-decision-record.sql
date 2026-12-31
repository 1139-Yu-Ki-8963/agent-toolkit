-- 目的: step 6-4 で、プロジェクトの直下に書いた DESIGN.mdの決定の記録.json を読み直し、形のファイル(../共通/references/DESIGN.mdの決定の記録.schema.json)とつながりの一覧(同名の .つながり.json。一時 を渡したとき)で確かめ、JSON の書き方(字下げ 2、末尾の改行 1 つ)、項目の並び、出典の番号、規則の番号、部品の決定と規則の対応、ルールの文書の文が規則の出典と採らなかった決まりと入れなかった決まりの 1 か所にだけあることを確かめ、一時 を渡したときは、状態が新規か版更新のルールの文書の、規則か入れなかった決まりに振り分けた文がすべて記録にあることと、強さの語を持つ行がすべて記録の文にあることも確かめる。ファイルを書くツールに掛かる hook(skill-guard.js と post-tool-use-write-file)は、.json のファイルを確かめないので、この確かめが、書いたあとの確かめになる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-decision-record.sql 記録:="<決定の記録.json のパス>" 結果:="<結果のフォルダ>" [一時:="<一時フォルダのパス>"]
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
CREATE TABLE 場所の読み AS SELECT 決まりの結果(skill || '/../共通/scripts/決まり/受け渡し.sql', json_object('形', json_object('値', skill || '/references/画面の見た目の現状調査結果の場所.schema.json'), '道', json_object('値', rtrim(tmp, '/') || '/画面の見た目の現状調査結果の場所.json')), '') AS r FROM 引数, 記録の形 WHERE tmp IS NOT NULL AND 形 = '[]';
CREATE TABLE つながりの外れ AS SELECT CASE WHEN 読み解く(全文(inv)) IS NULL THEN json_array('/: つながりを確かめるファイルを読めない(' || (分ける(ifnull(JSONの誤り(inv), ifnull(読めない理由(inv), 'ENOENT: no such file or directory, open ''' || inv || '''')), '\n') ->> 0) || ')。直し方: 画面の見た目の現状調査結果.json のフォルダと、確かめる JSON を確かめる')
    ELSE (SELECT json_group_array((p.value ->> '場所') || ': ' || (p.value ->> '理由') || '。直し方: ' || (p.value ->> '直し方') ORDER BY p.key) FROM json_each(決まりの結果(skill || '/scripts/決まり/番号と引用の先.sql', json_object(
      '一覧', json_object('中身', json_object('つながり', 読み解く(全文(skill || '/references/DESIGN.mdの決定の記録.つながり.json')) -> '$.つながり')), '中身', json_object('中身', json(j)), 'プロジェクト', json_object('値', 親(解く(file)))), place), '$.問題') p) END AS l
  FROM (SELECT r ->> '$.出す物.中身.フォルダ' AS place, つなぐ(r ->> '$.出す物.中身.フォルダ', '画面の見た目の現状調査結果.json') AS inv FROM 場所の読み WHERE json_array_length(r, '$.問題') = 0), 引数, 記録の形;
CREATE TABLE 進む AS SELECT 1 AS x FROM 記録の形 WHERE 形 = '[]' AND NOT EXISTS (SELECT 1 FROM つながりの外れ WHERE l <> '[]') AND NOT EXISTS (SELECT 1 FROM 場所の読み WHERE json_array_length(r, '$.問題') > 0);
-- 状態が新規か版更新のルールの文書の、読み取りと、決まりの取り出しの結果。確かめの外れを、いつも同じ順に出すため、ファイルの名前の順に読む
CREATE TABLE 出典の読み AS SELECT *, 決まりの結果(skill || '/../共通/scripts/決まり/受け渡し.sql', json_object('形', json_object('値', skill || '/references/ルールの文書の出典.schema.json'), '道', json_object('値', dir || 名)), '') AS r
  FROM (SELECT value AS 名, substr(value, 8, length(value) - 12) AS 番, rtrim(tmp, '/') || '/' AS dir, skill FROM 引数, 進む, json_each(一覧(tmp, 0)) WHERE tmp IS NOT NULL AND value REGEXP '^source-[0-9]+\.json$');
CREATE TABLE 文書の読み AS SELECT 名, 種, r ->> '$.出す物.中身.出典の場所' AS 場所, 決まりの結果(skill || '/../共通/scripts/決まり/受け渡し.sql', json_object('形', json_object('値', skill || '/references/' || 形 || '.schema.json'), '道', json_object('値', dir || 頭 || 番 || '.json')), '') AS r
  FROM 出典の読み, (SELECT 1 AS 種, 'ルールの文書の読み取り' AS 形, 'rule-' AS 頭 UNION ALL SELECT 2, '決まりの取り出しの結果', 'rules-') WHERE json_array_length(r, '$.問題') = 0 AND r ->> '$.出す物.中身.状態' IN ('新規', '版更新') AND (種 = 1 OR 在るか(dir || 頭 || 番 || '.json'));
CREATE TABLE 文書の誤り AS SELECT v FROM (SELECT 名, 0 AS 種, r ->> '$.問題[0].理由' AS v FROM 出典の読み UNION ALL SELECT 名, 種, r ->> '$.問題[0].理由' FROM 文書の読み) WHERE v IS NOT NULL ORDER BY 名, 種 LIMIT 1;
-- ルールの文書が 2 つ以上のファイルを持つとき、記録の欄「ファイル」は、すべてのファイルを持つフォルダからの相対パスになる
CREATE TABLE 文書のフォルダ AS WITH RECURSIVE 上(名, d, r) AS (SELECT 名, 親(r ->> '$.出す物.中身.texts[0].file'), r FROM 文書の読み WHERE 種 = 1 AND json_array_length(r, '$.出す物.中身.texts') > 1
    UNION ALL SELECT 名, 親(d), r FROM 上 WHERE d <> 親(d) AND EXISTS (SELECT 1 FROM json_each(r, '$.出す物.中身.texts') f WHERE substr(解く(f.value ->> 'file'), 1, length(rtrim(解く(d), '/')) + 1) <> rtrim(解く(d), '/') || '/'))
  SELECT 名, rtrim(解く(d), '/') || '/' AS d FROM 上 GROUP BY 名 HAVING min(length(解く(d)));
CREATE TABLE 文書 AS SELECT json_group_array(json_object('場所', 場所, '文', ifnull(json(s ->> '$.sentences'), json('[]')), '候補', json((SELECT json_group_array(json_object('番号', c.value -> '番号', 'file', c.value ->> 'file', 'line', c.value -> 'line', 'text', c.value ->> 'text', '記録のファイル', ifnull(substr(解く(c.value ->> 'file'), length(d) + 1), '')) ORDER BY c.key) FROM json_each(s, '$.candidates') c)),
    '振り分けた番号', json(ifnull((SELECT json_group_array(n.value ORDER BY k, x.key, n.key) FROM 文書の読み y, (SELECT 0 AS k, '$.出す物.中身.規則' AS p UNION ALL SELECT 1, '$.出す物.中身.入れなかった決まり'), json_each(y.r, p) x, json_each(x.value, '$.番号') n WHERE y.名 = z.名 AND y.種 = 2), '[]'))) ORDER BY 名) AS d
  FROM (SELECT 文書の読み.名, 場所, r -> '$.出す物.中身' AS s, d FROM 文書の読み LEFT JOIN 文書のフォルダ USING (名) WHERE 種 = 1) z WHERE NOT EXISTS (SELECT 1 FROM 文書の誤り);
CREATE TABLE 比べ AS SELECT 決まりの結果(skill || '/scripts/決まり/記録にない文.sql', json_object('記録の字', json_object('値', t), '文書', json_object('中身', json(d))), '') -> '$.出す物' AS r FROM 引数, 進む, 記録の形, 文書 WHERE NOT EXISTS (SELECT 1 FROM 文書の誤り);
CREATE TABLE 行 AS SELECT '形の行' AS 種, j.key AS i, j.value AS l FROM (SELECT 形 AS s FROM 記録の形 UNION ALL SELECT l FROM つながりの外れ), json_each(s) j
  -- 書き方が決まった形(字下げは空白 2 つ、末尾は改行 1 つ)かは、JSON にし直した全文と比べる
  UNION ALL SELECT '食い違い', -1, '書き方が決まった形(字下げは空白 2 つ、末尾は改行 1 つ)でない' FROM 比べ, 記録の形 WHERE t <> json_pretty(j, '  ') || char(10)
  UNION ALL SELECT iif(k.key = '直す文', '直す所', k.key), x.key, x.value FROM 比べ, json_each(r) k, json_each(k.value) x;
CREATE TABLE 事実 AS SELECT '読めない' AS k, ifnull(読めない理由(file), 'ENOENT') AS v FROM 引数, 記録の形 WHERE t IS NULL
  UNION ALL SELECT '場所の誤り', r ->> '$.問題[0].理由' FROM 場所の読み WHERE json_array_length(r, '$.問題') > 0
  UNION ALL SELECT '文書の誤り', v FROM 文書の誤り
  UNION ALL SELECT '作り直し', '決定の記録を作るスキルをもう一度依頼して、決定の選択の HTML を作り直す。'
  UNION ALL SELECT 'もう一度', '決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す。前の選びは、今の候補にある分だけ、画面の初めの選択に入る。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/check-decision-record.sql の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/check-decision-record.sql" 記録:="<決定の記録.json のパス>" 結果:="<結果のフォルダ>" [一時:="<一時フォルダのパス>"] の形で、もう一度実行する。', 2 FROM 引数
    WHERE file = '' OR result = '' OR tmp = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT file, '決定の記録 ' || file || ' を読めない(' || v || ')。', 'ファイルのパスと権限を確かめてから、もう一度実行する。', 2 FROM 引数, 事実 WHERE k = '読めない'
  UNION ALL SELECT tmp, 'つながりを確かめる基準のフォルダを読めない(' || v || ')。', (SELECT v FROM 事実 WHERE k = '作り直し'), 2 FROM 引数, 事実 WHERE k = '場所の誤り'
  UNION ALL SELECT tmp, '一時フォルダ ' || tmp || ' の source-<番号>.json か rule-<番号>.json か rules-<番号>.json を読めない(' || v || ')。', (SELECT v FROM 事実 WHERE k = '作り直し'), 2 FROM 引数, 事実 WHERE k = '文書の誤り';
CREATE VIEW 中止(順, 理由, 次) AS
  SELECT 1, '決定の記録 ' || file || '(検査: 書いたあとの確かめ)が、形のファイルかつながりの一覧と合わない(' || (SELECT group_concat(l, '。' ORDER BY i) FROM 行 WHERE 種 = '形の行' AND i < 10) || ')。', (SELECT v FROM 事実 WHERE k = 'もう一度')
    FROM 引数 WHERE EXISTS(SELECT 1 FROM 行 WHERE 種 = '形の行')
  UNION ALL SELECT 2, '決定の記録 ' || file || '(検査: 書いたあとの確かめ)が、決めた形と合わない(' || (SELECT group_concat(t, '。' ORDER BY a, i) FROM (
      SELECT CASE 種 WHEN '食い違い' THEN 0 ELSE 1 END AS a, i, CASE 種 WHEN '食い違い' THEN l ELSE '記録にない行 ' || l END AS t FROM 行 WHERE 種 IN ('食い違い', '記録にない') ORDER BY a, i LIMIT 10)) || ')。',
    (SELECT replace(v, '選び直す。', '選び直す' || ifnull('(直す所: ' || (SELECT group_concat(l, '、' ORDER BY i) FROM 行 WHERE 種 = '直す所') || ')', '') || '。') FROM 事実 WHERE k = 'もう一度')
    FROM 引数 WHERE EXISTS(SELECT 1 FROM 行 WHERE 種 IN ('食い違い', '記録にない'));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
      'problems', json((SELECT json_group_array(l ORDER BY i) FROM 行 WHERE 種 = CASE WHEN EXISTS(SELECT 1 FROM 行 WHERE 種 = '形の行') THEN '形の行' ELSE '食い違い' END)),
      'uncovered', json((SELECT json_group_array(l ORDER BY i) FROM 行 WHERE 種 = '記録にない'))) || '')
  UNION ALL SELECT '後で中止', json_object('理由', 理由, '次', 次, '終了', 1) FROM (SELECT * FROM 中止 ORDER BY 順 LIMIT 1);
