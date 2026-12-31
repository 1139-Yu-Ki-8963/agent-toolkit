-- テストのファイルの案と分類の案と直し方の案の事実(置き場、テストケースの ID、仮の番号の行、計画の保留、突き合わせの提案)を、表「ファイル」の「事実」に入れる
-- 使い方: 決まり/テストケースを読む.sql と 共通/scripts/準備の検査/表の形.sql のあとに読む。入力は 案のパス と e2e。読めない案のときは、事実を入れない
CREATE TABLE 案引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e, (SELECT パス FROM ファイル WHERE 名前 = '案') AS f, スキルのフォルダ() AS スキル;
CREATE TABLE 案読 AS SELECT *, 全文(f) AS 字, 読み解く(全文(f)) AS r FROM 案引 WHERE e <> '' AND f <> '';
CREATE TABLE 案工 AS SELECT *, CASE WHEN json_type(r, '$."工程"') = 'text' THEN r ->> '$."工程"' END AS s FROM 案読 WHERE r IS NOT NULL;
CREATE TABLE 定義 AS SELECT 読み解く(ltrim(全文(スキル || '/assets/e2e-layout.json'), char(65279))) AS j FROM 案引;
CREATE TABLE 案道 AS SELECT DISTINCT p.value ->> '$."パス"' AS p FROM 案工, json_each(json_array('直すファイル', '改造した部品', '部品')) k,
  json_each(CASE WHEN json_type(r, '$."' || k.value || '"') = 'array' THEN r -> ('$."' || k.value || '"') ELSE '[]' END) p
  WHERE p.type = 'object' AND json_type(p.value, '$."パス"') = 'text' AND NOT 空か(p.value ->> '$."パス"');
-- パスに当たる置き場のうち、<…> と ** の数が少なく、次に固定の字が長いもの。絶対パスと、..、.、空の区切りを持つパスは、どの置き場にも当てない
CREATE TABLE 置型 AS SELECT x.key AS n, x.value AS o, x.value ->> '$.path' AS path,
  '^' || replace(replace(replace(replace(replace(replace(replace(replace(逃がす(x.value ->> '$.path'), '\*\*', '.+'), '<工程>', coalesce((SELECT 逃がす(s) FROM 案工), '[^/]+')),
    '<ID>', '[^/]+'), '<乱数>', '[^/]+'), '<画面>', '[^/]+'), '<番号>', '[^/]+'), '<補助の設定ファイル>', '[^/]+'), '<部品>', '[^/]+') || '$' AS re,
  json_array_length(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) AS 広,
  length(x.value ->> '$.path') - (SELECT coalesce(sum(length(m.value)), 0) FROM json_each(全部の語('<[^>]+>|\*\*', x.value ->> '$.path')) m) AS 固 FROM 定義, json_each(定義.j, '$.places') x;
CREATE TABLE 当たり AS SELECT p, (SELECT o FROM 置型 WHERE regexp(re, p) AND substr(p, 1, 1) <> '/' AND NOT regexp('(^|/)(\.\.|\.|)(/|$)', p) ORDER BY 広, 固 DESC, n LIMIT 1) AS o FROM 案道;
CREATE TABLE 置き場 AS SELECT p, o ->> '$.path' AS 場, coalesce(EXISTS (SELECT 1 FROM json_each(o, '$.create') WHERE value = 'automating-e2e-test-execution' UNION ALL SELECT 1 FROM json_each(o, '$.rewrite') WHERE value = 'automating-e2e-test-execution'), 0) AS 書,
  o ->> '$.owner' AS 主 FROM 当たり;
-- 元のテストケースの JSON の ID。場所のファイルか JSON を読めないか、形を満たさないときは IDの誤り
INSERT INTO 元を読む SELECT 道(e, 'cases/' || s || '/テストケースの場所.json'), NULL, スキル FROM 案工 WHERE NOT 空か(s);
CREATE TABLE 案ID誤 AS SELECT coalesce(置の理由, CASE WHEN json_array_length(外れ) > 0 THEN 道 || ' がスキーマの形を満たさない(' || (外れ ->> '$[0]') || ')' END) AS 文 FROM 元;
CREATE TABLE 戻 AS SELECT e, s FROM 案工, 案ID誤 WHERE 文 IS NULL AND json_type(r, '$."戻ったとき"') = 'false';
-- 仮の番号の行。利用者か事前のデータが仮の番号の行の ID
INSERT INTO 表の件 SELECT 'ケース', x.key, x.value, 'ケース' FROM 元, 戻, json_each(元.j -> '$."テストケース"') x;
CREATE TABLE 仮行 AS SELECT k, 行 ->> '$.ID' AS id, 行 ->> '$."前提条件"' AS pre FROM 表の行 WHERE 名前 = 'ケース';
CREATE TABLE 合 AS SELECT 道(e, 'cases/' || s || '/突き合わせ.json') AS m, 道(e, 'cases/' || s || '/テストデータの計画.json') AS 計 FROM 戻;
CREATE TABLE 合読 AS SELECT m, 全文(m) AS 字, 読み解く(全文(m)) AS j, 読み解く(ltrim(全文(計), char(65279))) AS 計j FROM 合;
INSERT INTO ファイル(名前, パス, 中身)
SELECT '事実', '(決まり)', json_patch(json_patch(
    json_object('持ち主の行', (SELECT j ->> '$.projectHeader[1]' FROM 定義), '列', json('["ID","落ちた実行","分類","原因","4 点の点検","判定(はいの数/人数)","根拠","直したファイル","直したか","変える前の確かめる文","変えた後の確かめる文"]'),
      '置き場', json((SELECT json_group_array(json_object('パス', p, '場', 場, '書', json(iif(書, 'true', 'false')), '書部', json(iif(書 AND 主 IS 'プロジェクト', 'true', 'false')))) FROM 置き場))),
    coalesce((SELECT CASE WHEN 文 IS NOT NULL THEN json_object('IDの誤り', 文, '場所のファイル', (SELECT 道(e, 'cases/' || s || '/テストケースの場所.json') FROM 案工))
      ELSE json_object('ID', json((SELECT json_group_array(x.value ->> '$.ID') FROM 元, json_each(元.j -> '$."テストケース"') x))) END FROM 案ID誤), '{}')),
    coalesce((SELECT json_patch(json_object('仮', json((SELECT json_group_array(id ORDER BY k) FROM 仮行 WHERE regexp('仮-\d+', coalesce(全部の語('だれ: ([^。]+)。', pre) ->> 0, '')) OR regexp('仮-\d+', coalesce(全部の語('データ: (.+)。\s*$', pre) ->> 0, '')))),
        '計画の保留', json(CASE WHEN json_type(計j, '$."保留にした行"') = 'array' THEN 計j -> '$."保留にした行"' ELSE '[]' END)),
      CASE WHEN 字 IS NULL OR j IS NULL THEN json_object('突き合わせの誤り', m || ' を JSON として読めない(' || coalesce(読めない理由(m), JSONの誤り(m), 'ENOENT') || ')')
        WHEN json_type(j, '$."テストケースの修正の提案"') = 'array' THEN json_object('提案', json((SELECT json_group_array(json_object('ID', coalesce(t.value ->> '$.ID', ''), '根拠', coalesce(t.value ->> '$."根拠"', ''))) FROM json_each(j, '$."テストケースの修正の提案"') t)))
        ELSE json_object('突き合わせの誤り', m || ' に、欄「テストケースの修正の提案」の配列がない') END) FROM 合読), '{}'))
FROM 案工;
