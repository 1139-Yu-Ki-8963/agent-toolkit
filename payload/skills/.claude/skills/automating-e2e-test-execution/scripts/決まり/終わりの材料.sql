-- 決まり/終わりの条件.sql が「先に」で読む材料。読めない物は、その場所の「誤り」にする。静的な確かめと秘密の値は、e2e-facts.mjs の事実「終」の欄を使う
CREATE TABLE 終_段 AS SELECT s, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS 技, CASE WHEN s <> '' THEN 'cases/' || s END AS 場 FROM (SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '終わり'), '') AS s);
CREATE TABLE 終_読(名 TEXT, n INTEGER, 組 INTEGER, 道 TEXT, 外す INTEGER);
INSERT INTO 終_読 SELECT v.value ->> '$[0]', 0, v.value ->> '$[2]', CASE WHEN v.value ->> '$[1]' LIKE 'work/%' THEN '' ELSE 場 || '/' END || (v.value ->> '$[1]'), v.value ->> '$[3]' FROM 終_段, json_each('[["場所","テストケースの場所.json",0,1],["仕分け素","仕分け.json",0,0],["仕分け","仕分け.json",0,1],["突合","突き合わせ.json",0,1],["計画","テストデータの計画.json",0,1],["報","work/results/all-1/report.json",0,0],["報","work/results/all-2/report.json",1,0]]') v WHERE 場 IS NOT NULL;
CREATE TABLE 終_単 AS SELECT d.value AS 名 FROM 終_段, json_each(一覧('work/results/single', 0)) d WHERE 場 IS NOT NULL AND substr(d.value, 1, length(s) + 1) = s || '-';
INSERT INTO 終_読 SELECT '報', row_number() OVER (ORDER BY 名) - 1, 2, 'work/results/single/' || 名 || '/report.json', 0 FROM 終_単;
CREATE TABLE 終_中 AS SELECT 名, n, 組, 道, 全 IS NULL AS 無, 読み解く(CASE WHEN 外す AND substr(全, 1, 1) = char(65279) THEN substr(全, 2) ELSE 全 END) AS j FROM (SELECT *, 全文(道) AS 全 FROM 終_読);
-- 仕分けの行と提案。組でない要素は空の組にする(->> が止まらないように)
CREATE TABLE 終_要(名 TEXT, 欄 TEXT, key INTEGER, value TEXT);
INSERT INTO 終_要 SELECT 名, c.value, x.key, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END FROM 終_中, json_each('["行","テストケースの修正の提案"]') c,
  json_each(CASE WHEN json_type(終_中.j, '$."' || c.value || '"') = 'array' THEN 終_中.j -> ('$."' || c.value || '"') ELSE '[]' END) x WHERE 名 IN ('仕分け', '突合');
CREATE VIEW 終_誤(名, 道, 文) AS SELECT 名, 道, CASE WHEN 無 THEN '読めない: ' || 道 || '(' || CASE WHEN 在るか(道) THEN 'EACCES' ELSE 'ENOENT' END || ')' ELSE 'JSON の形でない: ' || 道 END FROM 終_中 WHERE j IS NULL;
CREATE VIEW 終_誤2(名, 文) AS SELECT 名, 道 || ' を JSON として読めない(' || CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END || ')' FROM 終_中 WHERE j IS NULL;
CREATE TABLE 終_本 AS SELECT p, 全 IS NULL AS 無, 読み解く(CASE WHEN substr(全, 1, 1) = char(65279) THEN substr(全, 2) ELSE 全 END) AS j FROM (
  SELECT p, 全文(p) AS 全 FROM (SELECT coalesce((SELECT CASE WHEN json_type(j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(j ->> '$."テストケースの JSON"'), '') END FROM 終_中 WHERE 名 = '場所'), 場 || '/テストケースの場所.json') AS p
    FROM 終_段 WHERE 場 IS NOT NULL));
CREATE TABLE 終_本誤 AS SELECT coalesce(
    (SELECT p || ' がスキーマの形を満たさない(' || p || ' を JSON として読めない(' || CASE WHEN 無 THEN 'ENOENT' ELSE '書き方の誤り' END || '))' FROM 終_本 WHERE j IS NULL),
    (SELECT p || ' がスキーマの形を満たさない(' || (決まりの結果(道(技, 'scripts/shared/テストケース.sql'),
       json_object('元', json_object('中身', json(j)), '元のパス', json_object('値', 解く(p)), 'スキルのフォルダ', json_object('値', 技)), NULL) ->> '$."出す物"."行"[0]') || ')' FROM 終_本, 終_段 WHERE j IS NOT NULL)) AS 文;
CREATE TABLE 終_前 AS SELECT c.key AS i, c.value AS o,
  (SELECT CASE WHEN nums IS NOT NULL AND NOT t REGEXP '仮-\d+' THEN t || '(' || nums || ')' ELSE t END FROM (SELECT rtrim(刈る(coalesce(c.value ->> '$."前提条件"."実施する利用者"."役割"', '')), '。') AS t,
     (SELECT group_concat('仮-' || value, '、' ORDER BY key) FROM json_each(coalesce(c.value -> '$."前提条件"."実施する利用者"."仮の番号"', '[]'))) AS nums)) AS 誰,
  (SELECT CASE WHEN nums IS NOT NULL AND NOT t REGEXP '仮-\d+' THEN t || '(' || nums || ')' ELSE t END FROM (SELECT rtrim(刈る(coalesce(c.value ->> '$."前提条件"."事前のデータ"."内容"', '')), '。') AS t,
     (SELECT group_concat('仮-' || value, '、' ORDER BY key) FROM json_each(coalesce(c.value -> '$."前提条件"."事前のデータ"."仮の番号"', '[]'))) AS nums)) AS 資,
  coalesce((SELECT group_concat((y.key + 1) || '. ' || (y.value ->> '$."期待結果"'), ' ' ORDER BY y.key) FROM json_each(coalesce(c.value -> '$."手順"', '[]')) y WHERE y.value ->> '$."期待結果"' IS NOT ''), '') AS 期
  FROM 終_本, 終_本誤, json_each(終_本.j, '$."テストケース"') c WHERE 終_本誤.文 IS NULL;
CREATE TABLE 終_行 AS SELECT i, json_object('ID', coalesce(o ->> '$.ID', ''),
    '仮', json(CASE WHEN coalesce(全部の語('だれ: ([^。]+)。', 'だれ: ' || 誰 || '。') ->> '$[0]', '') REGEXP '仮-\d+' OR coalesce(全部の語('データ: (.+)。\s*$', 'データ: ' || 資 || '。') ->> '$[0]', '') REGEXP '仮-\d+' THEN 'true' ELSE 'false' END),
    '番号', json(全部の語('(?:^|\s)(\d+)\. ', 期)),
    '値', json((SELECT json_group_object(n.value, json(全部の語('「([^「」]+)」', coalesce(全部の語('(?:^|\s)' || n.value || '\. ([\s\S]*?)(?=\s\d+\. |$)', 分ける(期, '(?:^|\s|(?<=。))外した項目: ') ->> '$[0]') ->> '$[0]', ''))))
      FROM json_each(全部の語('(?:^|\s)(\d+)\. ', 期)) n))) AS v FROM 終_前;
CREATE TABLE 終_名 AS SELECT d.value AS 名 FROM 終_段, json_each(一覧(場, 0)) d WHERE 場 IS NOT NULL;
CREATE TABLE 終_果 AS SELECT 道, 全 IS NULL AS 無, 読み解く(全) AS j FROM (SELECT 道, 全文(道) AS 全 FROM (SELECT 場 || '/' || 名 AS 道 FROM 終_名, 終_段 WHERE 名 REGEXP '^テストケース-結果-\d+\.json$' ORDER BY CAST(substr(名, length('テストケース-結果-') + 1) AS INTEGER) DESC LIMIT 1));
CREATE TABLE 終_比(側 TEXT, t TEXT);
INSERT INTO 終_比 SELECT 側, json_set(json_remove(j, '$."テスト環境"'), '$."テストケース"', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN type = 'object' THEN json_remove(value, '$."結果"') ELSE json_quote(value) END AS v FROM json_each(coalesce(j -> '$."テストケース"', '[]')) ORDER BY key))))
  FROM (SELECT '果' AS 側, j FROM 終_果 UNION ALL SELECT '本', j FROM 終_本) WHERE j IS NOT NULL AND json_type(j) = 'object';
CREATE TABLE 終_結 AS SELECT CASE
  WHEN NOT 在るか(場) THEN json_object('読み誤り', '読めない: ' || 場 || '(ENOENT)')
  WHEN NOT EXISTS (SELECT 1 FROM 終_果) THEN json_object('読み誤り', 場 || '/テストケース-結果-<番号>.json がない')
  ELSE (SELECT CASE WHEN r.j IS NULL THEN json_object('読み誤り', CASE WHEN r.無 THEN '読めない: ' || r.道 || '(EACCES)' ELSE 'JSON の形でない: ' || r.道 END) ELSE
    json_patch(json_object('道', r.道, '外れ', json(決まりの結果(道(技, 'scripts/shared/テストケース.sql'),
        json_object('元', json_object('中身', json(r.j)), '元のパス', json_object('値', 解く(r.道)), 'スキルのフォルダ', json_object('値', 技)), NULL) -> '$."出す物"."行"')),
    CASE WHEN (SELECT 文 FROM 終_本誤) IS NOT NULL THEN json_object('元の誤り', (SELECT 文 FROM 終_本誤)) ELSE json_object(
      '違う', json(CASE WHEN (SELECT t FROM 終_比 WHERE 側 = '果') IS (SELECT t FROM 終_比 WHERE 側 = '本') THEN 'false' ELSE 'true' END),
      '環境がある', json(CASE WHEN json_type(r.j, '$."テスト環境"') = 'text' AND 刈る(r.j ->> '$."テスト環境"') <> '' THEN 'true' ELSE 'false' END),
      '行', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('ID', coalesce(x.value ->> '$.ID', 'undefined'), '結果', coalesce(x.value ->> '$."結果"."結果"', 'undefined'),
          '環境が空', json(CASE WHEN 刈る(coalesce(x.value ->> '$."結果"."実施した環境"', '')) = '' THEN 'true' ELSE 'false' END)) AS o FROM (SELECT key, CASE WHEN type = 'object' THEN value ELSE '{}' END AS value FROM json_each(coalesce(r.j -> '$."テストケース"', '[]'))) x ORDER BY x.key)))) END) END
    FROM 終_果 r) END AS o FROM 終_段;
CREATE TABLE 終_試中 AS SELECT d.value AS 名, 'work/.e2e/try-files/' || d.value AS 道, フォルダか('work/.e2e/try-files/' || d.value) AS フ, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', d.value) ->> '$[0]' AS 間 FROM json_each(一覧('work/.e2e/try-files', 0)) d WHERE substr(d.value, 1, 3) = '試し-';
CREATE TABLE 終_試 AS SELECT 名, CASE WHEN フ THEN json_object('道', 道, 'フォルダ', json('true')) ELSE json_object('道', 道, '持ち主', CASE WHEN 間 REGEXP '^(単体|結合|総合)-.+$' THEN substr(間, 1, 2)
    ELSE (SELECT CASE WHEN count(DISTINCT value) = 1 THEN min(value) END FROM json_each(全部の語('[''"`]試し (単体|結合|総合)-' || 逃がす(間) || '(?![^\s''"`()])', coalesce(全文(道), '')))) END) END AS o
  FROM 終_試中 WHERE フ OR 間 IS NOT NULL;
CREATE TABLE 終_仕行 AS SELECT x.key AS k, (SELECT json_group_object(c.value, coalesce(x.value ->> ('$."' || c.value || '"'), '')) FROM json_each('["ID","落ちた実行","分類","原因","4 点の点検","判定(はいの数/人数)","根拠","直したファイル","直したか","変える前の確かめる文","変えた後の確かめる文"]') c) AS o,
  場 || '/' || s || '-' || coalesce(x.value ->> '$.ID', '') || '.e2e.ts' AS 道 FROM 終_要 x, 終_段 WHERE x.名 = '仕分け' AND x.欄 = '行';
CREATE TABLE 終_文 AS SELECT 道, CASE WHEN 全 IS NOT NULL THEN coalesce((SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(全, '\s+')) WHERE value <> ''), '') END AS t FROM (SELECT 道, 全文(道) AS 全 FROM (SELECT DISTINCT 道 FROM 終_仕行));
CREATE TABLE 終_組 AS SELECT k, 側, i, 全部の語('^期待結果 (\d+): .+$', t) ->> '$[0]' AS num, 全部の語('^期待結果 \d+: (.+)$', t) ->> '$[0]' AS 文 FROM (
  SELECT r.k, c.value ->> '$[0]' AS 側, p.key AS i, 刈る(p.value) AS t FROM 終_仕行 r, json_each('[["前","$.\"変える前の確かめる文\""],["後","$.\"変えた後の確かめる文\""]]') c, json_each(分ける(r.o ->> (c.value ->> '$[1]'), ' / ')) p);
CREATE TABLE 終_当 AS SELECT g.k, g.側, g.i, g.num, g.文, CASE WHEN g.num IS NOT NULL AND f.t IS NOT NULL AND instr(f.t, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(g.文, '\s+')) WHERE value <> '')) > 0 THEN 'true' ELSE 'false' END AS ある
  FROM 終_組 g JOIN 終_仕行 r ON r.k = g.k JOIN 終_文 f ON f.道 = r.道;
CREATE TABLE 終_仕 AS SELECT r.k, json_set(r.o,
    '$."前"', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN num IS NULL THEN 'null' ELSE json_array(num, 文) END AS v FROM 終_当 g WHERE g.k = r.k AND g.側 = '前' ORDER BY i))),
    '$."後"', json((SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN num IS NULL THEN 'null' ELSE json_array(num, 文) END AS v FROM 終_当 g WHERE g.k = r.k AND g.側 = '後' ORDER BY i))),
    '$."ファイル"', r.道, '$."読める"', json(CASE WHEN f.t IS NULL THEN 'false' ELSE 'true' END),
    '$."前にある"', json((SELECT json_group_array(json(ある)) FROM (SELECT ある FROM 終_当 g WHERE g.k = r.k AND g.側 = '前' ORDER BY i))),
    '$."後にある"', json((SELECT json_group_array(json(ある)) FROM (SELECT ある FROM 終_当 g WHERE g.k = r.k AND g.側 = '後' ORDER BY i)))) AS o
  FROM 終_仕行 r JOIN 終_文 f ON f.道 = r.道;
CREATE TABLE 終_表誤 AS SELECT coalesce((SELECT 文 FROM 終_誤2 WHERE 名 = '仕分け'), (SELECT 道 || ' に、欄「行」の配列がない' FROM 終_中 WHERE 名 = '仕分け' AND json_type(j, '$."行"') IS NOT 'array')) AS 文 FROM 終_段 WHERE 場 IS NOT NULL;
CREATE TABLE 終_案誤 AS SELECT coalesce((SELECT 文 FROM 終_誤2 WHERE 名 = '突合'), (SELECT 道 || ' に、欄「行」か欄「テストケースの修正の提案」の配列がない' FROM 終_中 WHERE 名 = '突合' AND (json_type(j, '$."行"') IS NOT 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT 'array'))) AS 文 FROM 終_段 WHERE 場 IS NOT NULL;
INSERT INTO 保名 SELECT 場 || '/仕分け.json', 場 || '/突き合わせ.json' FROM 終_段 WHERE 場 IS NOT NULL;
INSERT INTO 保仕 SELECT k, o ->> '$.ID', o ->> '$."分類"', o ->> '$."4 点の点検"' FROM 終_仕行 WHERE (SELECT 文 FROM 終_案誤) IS NULL;
INSERT INTO 保案 SELECT coalesce(x.value ->> '$.ID', ''), coalesce(x.value ->> '$."根拠"', '') FROM 終_要 x, 終_案誤 WHERE x.名 = '突合' AND x.欄 = 'テストケースの修正の提案' AND 終_案誤.文 IS NULL;
CREATE VIEW 終_材料(j) AS SELECT json_object('場', 場, '仕分けの道', 場 || '/仕分け.json', '突き合わせの道', 場 || '/突き合わせ.json',
  '報', json((SELECT json_group_array(json(g)) FROM (SELECT (SELECT json_group_array(json(v)) FROM (SELECT CASE WHEN r.j IS NULL THEN json_object('パス', r.道, '誤り', (SELECT 文 FROM 終_誤 e WHERE e.道 = r.道 LIMIT 1)) ELSE json_object('パス', r.道,
        'status', r.j ->> '$.run.status', 'summary', json(coalesce(r.j -> '$.run.summary', '{}')), '誤りの件数', coalesce(json_array_length(r.j, '$.run.errors'), 0),
        'results', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('kind', x.value ->> '$.kind', 'file', x.value ->> '$.file', 'status', x.value ->> '$.status', 'title', coalesce(x.value ->> '$.titlePath[#-1]', '')) AS o
          FROM json_each(coalesce(r.j -> '$.run.results', '[]')) x WHERE coalesce(x.value ->> '$.selected', 0) NOT IN (0, '') ORDER BY x.key)))) END AS v
      FROM 終_中 r WHERE r.名 = '報' AND r.組 = g.value ORDER BY r.n)) AS g FROM json_each('[0,1,2]') g ORDER BY g.key))),
  '単体の一覧の誤り', CASE WHEN NOT 在るか('work/results/single') THEN '読めない: work/results/single(ENOENT)' WHEN NOT EXISTS (SELECT 1 FROM 終_単) THEN 'work/results/single/' || s || '-*/report.json がない' END,
  '元の誤り', (SELECT 文 FROM 終_本誤),
  '元の行', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 終_行 ORDER BY i))),
  '一覧の誤り', CASE WHEN NOT 在るか(場) THEN '読めない: ' || 場 || '(ENOENT)' END,
  'ファイル', json((SELECT json_group_array(名) FROM 終_名)),
  '案の誤り', (SELECT 文 FROM 終_案誤),
  '案', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('ID', coalesce(x.value ->> '$.ID', ''), '元の文', coalesce(x.value ->> '$."元の文"', ''), '直す案', coalesce(x.value ->> '$."直す案"', ''), '根拠', coalesce(x.value ->> '$."根拠"', ''),
      '承認', CASE WHEN x.value ->> '$."承認"' = '未承認' THEN '' ELSE coalesce(x.value ->> '$."承認"', '') END) AS o FROM 終_要 x, 終_案誤 WHERE x.名 = '突合' AND x.欄 = 'テストケースの修正の提案' AND 終_案誤.文 IS NULL ORDER BY x.key))),
  '保留にした行', json((SELECT json_group_array(id) FROM (SELECT id, min(n) AS 初 FROM (SELECT x.key AS n, 刈る(x.value ->> '$.ID') AS id, 刈る(x.value ->> '$."理由"') AS 理
      FROM 終_中, json_each(coalesce(終_中.j -> '$."保留にした行"', '[]')) x WHERE 名 = '計画' AND json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text') WHERE id <> '' AND 理 <> '' GROUP BY id ORDER BY 初))),
  '仕分けの読み誤り', (SELECT 文 FROM 終_誤 WHERE 名 = '仕分け素'),
  '仕分けの形の外れ', json(coalesce((SELECT 決まりの結果(道(技, 'scripts/shared/仕分け.sql'), json_object('元', json_object('中身', json(j))), NULL) -> '$."出す物"."行"' FROM 終_中 WHERE 名 = '仕分け素' AND j IS NOT NULL), '[]')),
  '仕分けの表の誤り', (SELECT 文 FROM 終_表誤),
  '仕分けの行', json((SELECT json_group_array(json(o)) FROM (SELECT o FROM 終_仕 ORDER BY k))),
  '保留の行の違反', json((SELECT json_group_array(文) FROM (SELECT 文 FROM 保違 ORDER BY n, k))),
  '落ち', json((SELECT json_group_array(json(o)) FROM (SELECT json_object('パス', r.道, 'file', x.value ->> '$.file') AS o FROM 終_中 r, json_each(coalesce(r.j -> '$.run.results', '[]')) x
      WHERE r.名 = '報' AND r.j IS NOT NULL AND coalesce(x.value ->> '$.selected', 0) NOT IN (0, '') AND x.value ->> '$.kind' = 'test' AND x.value ->> '$.status' IS NOT 'passed' ORDER BY r.組, r.n, x.key))),
  '静的', json((SELECT 中身 -> '$."静的"' FROM ファイル WHERE 名前 = '終')), '秘密', json((SELECT 中身 -> '$."秘密"' FROM ファイル WHERE 名前 = '終')),
  '結果', json((SELECT o FROM 終_結)),
  '試し', json((SELECT json_group_array(json(o)) FROM (SELECT o FROM 終_試 ORDER BY 名))),
  '決まらない', '試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)') FROM 終_段;
