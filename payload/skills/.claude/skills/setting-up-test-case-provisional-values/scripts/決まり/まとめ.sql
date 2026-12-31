-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ make-answer-html.sql
-- 仮の材料を見る画面。入力は 仮ごとの材料の一覧.json(形は、定義の 形の確かめ で先に確かめる)
CREATE TABLE m AS SELECT key AS i, value AS v, value ->> '$."仮の番号"' AS n FROM 入力, json_each(j, '$."材料"');
CREATE TABLE fresh AS SELECT d.value ->> '$."仮の番号"' AS n, d.value ->> '$."決めた値"' AS x, d.key AS i FROM ファイル, json_each(本文, '$."決めた値"') d WHERE 名='決めた値' AND 本文 IS NOT NULL AND d.value ->> '$."由来"'='今回の答え';
CREATE VIEW card AS SELECT i, '<section class="card so-card" data-n="'||n||'">
<h2>仮-'||n||'</h2>
<dl>
<dt>テストベースのどこが読めなかったか</dt><dd>'||esc(v ->> '$."テストベースのどこが読めなかったか"')||'</dd>
<dt>今の仮に決めた中身</dt><dd>'||esc(v ->> '$."仮に決めた中身"')||'</dd>
<dt>確かめる相手</dt><dd>'||esc(v ->> '$."確かめる相手"')||'</dd>
<dt>使うテストケースの ID</dt><dd>'||coalesce(nullif((SELECT group_concat('<span class="tcid">'||esc(value)||'</span>', '、' ORDER BY key) FROM json_each(v, '$."使うテストケースの ID"')),''),'なし')||'</dd>
<dt>値が入る文</dt><dd>'||esc(v ->> '$."値が入る文"')||'</dd>'||CASE WHEN v ->> '$."前の決定"' IS NOT NULL THEN '
<dt>前の回に決めた値</dt><dd>'||esc(v ->> '$."前の決定"."決めた値"')||'</dd>
<dt>今回の新しい値</dt><dd>'||esc(coalesce((SELECT x FROM fresh f WHERE f.n=m.n ORDER BY f.i DESC LIMIT 1),'まだない'))||'</dd>' ELSE '' END||'
</dl>
</section>' AS h FROM m;
CREATE VIEW 出力 AS SELECT json_object(
  '中止', CASE WHEN NOT EXISTS (SELECT 1 FROM m) THEN json_object('理由','仮ごとの材料が 0 件である','次','聞く仮がないときは、この HTML を作らず次へ進む') END,
  'n', (SELECT count(*) FROM m),
  'cards', (SELECT group_concat(h, char(10) ORDER BY i) FROM card),
  'css', (SELECT rtrim(本文, ' '||char(9,10,13)) FROM ファイル WHERE 名='css'),
  'js', (SELECT rtrim(本文, ' '||char(9,10,13)) FROM ファイル WHERE 名='js')
) AS json;
-- ■ テストケースを読む.sql
-- テストケースの JSON から、仮の件数、未決の件数、決めた仮の番号、仮ごとのテストケースの ID を数え、元ファイルのハッシュを一時フォルダに書く(step 3-2)。
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ>。終了は 0、1(読めない、節が配列でない、書けない)、2(引数)、5(未決の仮が 0 件)
-- 先に: まとめ.sql/仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時,
  ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') = 'array' FROM テスト), 0) AS 配列;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が足りない' AS 理由, '<テストケースの JSON> <一時フォルダ> を渡す' AS 直し方, 2 AS 終了 FROM v WHERE p IS NULL OR 一時 IS NULL
  UNION ALL SELECT 2, 道, 理由, 次, 1 FROM 読めない WHERE 名 = 'テスト'
  UNION ALL SELECT 3, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/元のハッシュ.json', 'json', json_object('版', '1', '元のハッシュ', ハッシュ(p)))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '後で中止', CASE WHEN NOT 配列 THEN json_object('理由', '節「仮に決めた点」が配列でない', '次', 'テストケースの JSON の形を確かめる', '終了', 1)
    WHEN NOT EXISTS (SELECT 1 FROM 仮の行 WHERE 決めた = 0) THEN json_object('理由', '未決の仮が 0 件', '次', '決める仮がないので、このスキルの作業は要らない', '終了', 5)
    ELSE 'null' END FROM v
  UNION ALL SELECT '表示', CASE WHEN 配列 THEN json_array('' || json_patch(
    CASE WHEN (SELECT json_type(j, '$."工程"') FROM テスト) IS NULL THEN '{}' ELSE json_object('工程', json((SELECT json(j -> '$."工程"') FROM テスト))) END,
    json_object('仮の件数', (SELECT count(*) FROM 仮の行), '未決の件数', (SELECT count(*) FROM 仮の行 WHERE 決めた = 0),
      '決めた仮の番号', json((SELECT json_group_array(json(r -> '$."番号"') ORDER BY 順) FROM 仮の行 WHERE 決めた)),
      '仮ごとのテストケース', json((SELECT json_group_object('' || n.番号, json((SELECT json_group_array(u.id ORDER BY u.id, u.順) FROM 使う u WHERE u.番号 = n.番号)) ORDER BY n.番号) FROM 番号たち n))))) ELSE json_array() END FROM v;
-- ■ 仮の共通.sql
-- 仮に決めた点の読み取り、使うテストケース、中身のハッシュと識別、仮の値が入る文、入力の読みと形の外れ(決まりの行「-- 先に:」で読む)。テストケースの JSON は、表「ファイル」の名前「テスト」
-- 何度も引く行は表にする(ビューのままだと、引くたびに JSON を読み直し、200 件の資料で 10 秒を超える)
CREATE VIEW テスト AS SELECT 中身 AS j FROM ファイル WHERE 名前 = 'テスト';
-- 節「仮に決めた点」の全行。決めた は「決めた: 」で始まる行
CREATE TABLE 仮の行 AS SELECT e.key AS 順, e.value AS r, e.value ->> '$."番号"' AS 番号,
  ifnull(json_type(e.value, '$."仮に決めた中身"') = 'text' AND (e.value ->> '$."仮に決めた中身"') GLOB '決めた: *', 0) AS 決めた
  FROM テスト t, json_each(CASE WHEN json_type(t.j, '$."節"."仮に決めた点"') = 'array' THEN t.j -> '$."節"."仮に決めた点"' ELSE '[]' END) e;
CREATE INDEX 仮の行の索引 ON 仮の行(番号, 順);
CREATE TABLE ケース AS SELECT e.key AS 順, e.value AS tc, e.value ->> '$."ID"' AS id
  FROM テスト t, json_each(CASE WHEN json_type(t.j, '$."テストケース"') = 'array' THEN t.j -> '$."テストケース"' ELSE '[]' END) e;
CREATE INDEX ケースの索引 ON ケース(順);
-- テストケースの字。場所順は 前提条件、準備、手順、期待結果
CREATE TABLE ケースの字 AS
  SELECT k.順, 1 AS 場所順, t.id AS 項順, '前提条件' AS 場所, t.value AS 字 FROM ケース k, json_tree(k.tc, '$."前提条件"') t WHERE t.type = 'text'
  UNION ALL SELECT 順, 2, 0, '準備', tc ->> '$."準備"' FROM ケース WHERE json_type(tc, '$."準備"') = 'text'
  UNION ALL SELECT k.順, p.column1, s.key, p.column2, s.value ->> p.column3 FROM ケース k,
    json_each(CASE WHEN json_type(k.tc, '$."手順"') = 'array' THEN k.tc -> '$."手順"' ELSE '[]' END) s, (VALUES (3, '手順', '$."手順"'), (4, '期待結果', '$."期待結果"')) p
    WHERE s.type = 'object' AND json_type(s.value, p.column3) = 'text';
CREATE INDEX ケースの字の索引 ON ケースの字(順);
-- 仮 n を使うテストケース(前提条件の仮の番号の配列か、語「仮-<n>」。仮-1 が仮-10 に当たらないように、直後が数字でないときだけ)
CREATE VIEW 番号たち AS SELECT DISTINCT 番号 FROM 仮の行;
CREATE TABLE 使う AS SELECT n.番号, k.順, k.id, k.tc FROM 番号たち n, ケース k WHERE
  EXISTS (SELECT 1 FROM (VALUES ('実施する利用者'), ('開始する画面'), ('事前のデータ')) p, json_each(k.tc, '$."前提条件"."' || p.column1 || '"."仮の番号"') a WHERE a.type IN ('integer', 'real') AND a.value = n.番号)
  OR EXISTS (SELECT 1 FROM ケースの字 z WHERE z.順 = k.順 AND z.字 REGEXP ('仮-' || n.番号 || '(?![0-9])'));
CREATE INDEX 使うの索引 ON 使う(番号, id);
-- 中身のハッシュ: 節の行と、使うテストケース(ID の順)の、キーを辞書の順にそろえた JSON の sha256。ない欄は入れない。仮がないか決めた仮は出さない
CREATE TABLE 中身 AS SELECT r.番号, sha256('{"テストケース":['
    || ifnull((SELECT group_concat(鍵(u.tc, ifnull((SELECT group_concat(column1, ',') FROM (VALUES ('ID'), ('前提条件'), ('準備'), ('手順')) WHERE json_type(u.tc, '$."' || column1 || '"') IS NOT NULL), ''), ''), ',' ORDER BY u.id, u.順) FROM 使う u WHERE u.番号 = r.番号), '')
    || '],"節の行":' || 鍵(r.r, ifnull((SELECT group_concat(column1, ',') FROM (VALUES ('番号'), ('テストベースのどこが読めなかったか'), ('仮に決めた中身'), ('確かめる相手')) WHERE json_type(r.r, '$."' || column1 || '"') IS NOT NULL), ''), '') || '}') AS h
  FROM 仮の行 r WHERE r.決めた = 0 AND r.順 = (SELECT min(順) FROM 仮の行 m WHERE m.番号 = r.番号);
CREATE INDEX 中身の索引 ON 中身(番号);
-- 識別(先頭 16 字)
CREATE VIEW 識別 AS SELECT 番号, h, substr(sha256('{"中身のハッシュ":"' || h || '","仮の番号":' || json_quote(番号) || '}'), 1, 16) AS id FROM 中身;
-- 仮 n の値が入る文: ID の小さいテストケースから順に、前提条件、準備、手順、期待結果の順で最初の「仮-<n>」を含む文。なければ、値が URL に入る旨か、値が文に入らない旨
CREATE VIEW 値の文 AS SELECT n.番号, coalesce(
    (SELECT u.id || ' の ' || z.場所 || '「' || z.字 || '」' FROM 使う u JOIN ケースの字 z ON z.順 = u.順 WHERE u.番号 = n.番号 AND z.字 REGEXP ('仮-' || n.番号 || '(?![0-9])') ORDER BY u.id, u.順, z.場所順, z.項順 LIMIT 1),
    (SELECT u.id || ' の 開始する画面の URL(値がそのまま URL になる)' FROM 使う u WHERE u.番号 = n.番号 AND json_type(u.tc, '$."前提条件"."開始する画面"."URL"') = 'text' AND u.tc ->> '$."前提条件"."開始する画面"."URL"' = ''
      AND EXISTS (SELECT 1 FROM json_each(u.tc, '$."前提条件"."開始する画面"."仮の番号"') a WHERE a.value = n.番号) ORDER BY u.id, u.順 LIMIT 1),
    'なし(前提条件の仮の番号だけで使われ、値は文に入らない)') AS 文 FROM 番号たち n;
-- 入力の読み。名前=<道> で渡した JSON が読めない(ない は ENOENT)
CREATE VIEW 読めない(名, 道, ない, 理由, 次) AS
  SELECT substr(e.名前, 1, length(e.名前) - 3), p.値, e.値 GLOB 'ENOENT:*',
    CASE WHEN e.値 GLOB 'E[A-Z]*:*' THEN 'ファイルを読めない: ' ELSE 'JSON として読めない: ' END || p.値,
    CASE WHEN e.名前 GLOB '*の一覧の誤り' THEN '外れた箇所のファイルを作った step を、もう一度実行する' WHEN e.値 GLOB 'E[A-Z]*:*' THEN 'パスを確かめて、もう一度実行する' ELSE 'ファイルの中身を確かめる' END
  FROM 値 e JOIN 値 p ON p.名前 = substr(e.名前, 1, length(e.名前) - 3) || 'のパス' WHERE e.名前 GLOB '*の誤り';
-- 「--確かめ」の形の外れ(入力の名前は、形のファイルの名前)
CREATE VIEW 外れ(名, 道, 文) AS SELECT substr(f.名前, 1, length(f.名前) - 3), p.値, (SELECT group_concat(replace(x.value, '中身 の ', '') || '。直し方: ' || CASE WHEN x.value GLOB '*: 必須の欄がない' THEN '欄を足す' WHEN x.value GLOB '*: 形にない欄がある' THEN '欄を消す(欄の名前が形と合うかも確かめる)' WHEN x.value GLOB '*: 値が空' OR x.value GLOB '*: 文字列が * 文字未満' THEN '値を直す(空にしない)' WHEN x.value GLOB '*: 配列の要素が * 件未満' THEN '要素を足す' ELSE '値を直す' END, ' / ' ORDER BY x.key) FROM json_each(f.中身) x)
  FROM ファイル f JOIN 値 p ON p.名前 = substr(f.名前, 1, length(f.名前) - 3) || 'のパス' WHERE f.名前 GLOB '*の外れ' AND json_array_length(f.中身) > 0;
CREATE VIEW 外れの問題(名, 理由, 次) AS SELECT 名, 道 || ' が形のファイル ' || 名 || '.schema.json に外れる(' || 文 || ')', '外れた箇所のファイルを作った step を、もう一度実行する' FROM 外れ;
-- ■ 仮を決めた表示.sql
-- 決めた値の一覧から件数を数え、前提条件の仮は決まったが文に決めていない仮が残るテストケースを挙げて、「仮を決めました」を出す(step 8-4)。
-- 入力は 一覧(決めた値の一覧.json。--形 で確かめる)、元(元のテストケースの JSON)、新(新しい版の JSON)、記録:=、HTML:=。書き直さなかった物は 変更なし:=1、記録の変更なし:=1、HTMLの変更なし:=1
-- 案内: {"名": ["一覧"], "読めない": "外れた箇所のファイルを作った step を、もう一度実行する", "形": "外れた箇所のファイルを作った step を、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数(名前 TEXT);
INSERT INTO 引数 VALUES('一覧のパス'), ('元のパス'), ('新のパス'), ('記録'), ('HTML');
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一覧のパス') AS 一覧, (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS 元, (SELECT 値 FROM 値 WHERE 名前 = '新のパス') AS 新, (SELECT 値 FROM 値 WHERE 名前 = '記録') AS 記録, (SELECT 値 FROM 値 WHERE 名前 = 'HTML') AS html,
  CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '変更なし') THEN '(変更なし)' ELSE '' END AS 新の印, CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '記録の変更なし') THEN '(変更なし)' ELSE '' END AS 記録の印, CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'HTMLの変更なし') THEN '(変更なし)' ELSE '' END AS html印;
CREATE VIEW 読めない(順, 理由, 次) AS
  SELECT 1, '元のテストケースの JSON ' || (SELECT 元 FROM v) || ' を読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')。', 'step 3-1 を実行したかを確かめてから、もう一度実行する。' FROM 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT 2, '新しい版のテストケースの JSON ' || (SELECT 新 FROM v) || ' を読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')。', 'step 7-1 を実行したかを確かめてから、もう一度実行する。' FROM 値 WHERE 名前 = '新の誤り';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 5 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/仮を決めた表示.sql --形 一覧=../references/決めた値の一覧.schema.json 一覧="<決めた値の一覧.json>" 元="<元のテストケースの JSON のパス>" 新="<新しい版の JSON のパス>" 記録:="<決めた記録のパス>" HTML:="<HTML のパス>" の形で、もう一度実行する。', 2
    WHERE EXISTS (SELECT 1 FROM 引数 WHERE 名前 NOT IN (SELECT 名前 FROM 値)) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT * FROM (SELECT '読み込み', 理由, 次, 1 FROM 読めない ORDER BY 順);
CREATE TABLE ケース AS SELECT f.名前 AS 版, t.key AS 順, t.value ->> 'ID' AS id, t.value AS o,
  ifnull(json_array_length(t.value, '$."前提条件"."実施する利用者"."仮の番号"'), 0) + ifnull(json_array_length(t.value, '$."前提条件"."開始する画面"."仮の番号"'), 0) + ifnull(json_array_length(t.value, '$."前提条件"."事前のデータ"."仮の番号"'), 0) AS 仮の数
  FROM ファイル f, json_each(f.中身, '$."テストケース"') t WHERE f.名前 IN ('元', '新');
CREATE VIEW 文 AS SELECT 順, id, o ->> '準備' AS s FROM ケース WHERE 版 = '新' AND json_type(o, '$."準備"') = 'text'
  UNION ALL SELECT k.順, k.id, s.value ->> j.column1 FROM ケース k, json_each(k.o, '$."手順"') s, (VALUES ('手順'), ('期待結果')) j WHERE k.版 = '新' AND json_type(s.value, '$."' || j.column1 || '"') = 'text';
CREATE VIEW 残る AS SELECT k.順, k.id FROM ケース k WHERE k.版 = '新' AND k.仮の数 = 0
  AND (SELECT 仮の数 FROM ケース b WHERE b.版 = '元' AND b.id IS k.id ORDER BY b.順 DESC LIMIT 1) > 0
  AND EXISTS (SELECT 1 FROM ファイル f, json_each(f.中身, '$."今は決めない"') n, 文 WHERE f.名前 = '一覧' AND 文.順 = k.順 AND 文.s REGEXP ('仮-' || n.value || '(?![0-9])'));
CREATE VIEW 件数 AS SELECT (SELECT count(*) FROM ファイル f, json_each(f.中身, '$."決めた値"') d WHERE f.名前 = '一覧' AND d.value ->> '由来' = '今回の答え') AS 今回,
  (SELECT count(*) FROM ファイル f, json_each(f.中身, '$."決めた値"') d WHERE f.名前 = '一覧' AND d.value ->> '由来' = '前の回の決定') AS 前回,
  (SELECT count(*) FROM ファイル f, json_each(f.中身, '$."今は決めない"') WHERE f.名前 = '一覧') AS 保留;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('**仮を決めました**', '- 決めた仮の件数: ' || 今回 || ' 件', '- 今は決めない仮の件数: ' || 保留 || ' 件', '- 前の回の決定を使った仮の件数: ' || 前回 || ' 件',
  '- 前提条件の仮は決まったが、文に決めていない仮が残るテストケース: ' || ifnull((SELECT group_concat(id, '、' ORDER BY 順) FROM 残る), 'なし'),
  '- 新しい版のテストケースの JSON: ' || 新 || 新の印, '- 決めた記録: ' || 記録 || 記録の印, '- テスト仕様書の HTML: ' || html || html印) FROM v, 件数;
-- ■ 使える決定.sql
-- 前の回の決めた記録のうち、仮が節に残り未決で、中身のハッシュが今と同じ行を、使える決定として一時フォルダに書く(step 4-1)。そういう行が 2 つ以上あるときは、後ろの行を使う。
-- 入力は テスト=<テストケースの JSON> 出力:=<出力先のフォルダ> 一時:=<一時フォルダ> 記録=<出力先のフォルダ>/決めた記録-<工程>.json 元の記録=<テストケースの JSON があるフォルダ>/決めた記録-<工程>.json(どちらもないときは、前の回の記録なし)
-- 先に: まとめ.sql/仮の共通.sql
-- 先に: まとめ.sql/前の記録.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 順, 場所, 理由, 直し方, 終了 FROM 記録の問題
  UNION ALL SELECT 6, 一時, '節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる', 1 FROM v WHERE 使う記録 IS NOT NULL AND 配列 = 0
  UNION ALL SELECT 7, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
-- 仮の番号の小さい順
CREATE VIEW 仮ごと AS SELECT g.n, (SELECT 1 FROM 仮の行 x WHERE x.番号 = g.n AND x.順 = (SELECT min(順) FROM 仮の行 m WHERE m.番号 = g.n) AND x.決めた = 0) AS 残る,
  (SELECT 記.d FROM 記録の行 記 WHERE 記.n = g.n AND 記.h = (SELECT h FROM 中身 WHERE 番号 = g.n) ORDER BY 記.順 DESC LIMIT 1) AS 当
  FROM (SELECT DISTINCT n FROM 記録の行) g;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/使える決定の一覧.json', 'json', json_object('版', '1',
    '使える決定', json((SELECT json_group_array(json_object('仮の番号', n, '決めた値', 当 ->> '$."決めた値"', '決めた人', 当 ->> '$."決めた人"', '決めた日', 当 ->> '$."決めた日"') ORDER BY n) FROM 仮ごと WHERE 残る AND 当 IS NOT NULL)),
    '使えなかった', json((SELECT json_group_array(json_object('仮の番号', n, '理由', CASE WHEN 残る IS NULL THEN '節に残っていない' ELSE 'ハッシュが違う' END) ORDER BY n) FROM 仮ごと WHERE 残る IS NULL OR 当 IS NULL))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('使える決定の件数', (SELECT count(*) FROM 仮ごと WHERE 残る AND 当 IS NOT NULL), '使えなかった件数', (SELECT count(*) FROM 仮ごと WHERE 残る IS NULL OR 当 IS NULL),
    '前の回の記録', ifnull(使う記録, '前の回の記録なし'))) FROM v;
-- ■ 元の書き換え.sql
-- 元のテストケースの JSON のバイト列が、step 3-2 で記録したハッシュと同じかを確かめる(step 7-4)。入力は 元(テストケースの JSON のパス)と 一時(一時フォルダのパス)
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/元の書き換え.sql" 元:="<テストケースの JSON>" 一時:="<一時フォルダ>" の形で、もう一度実行する。' FROM (VALUES ('元'), ('一時'));
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元') AS 元, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時;
CREATE VIEW 記録 AS SELECT rtrim(一時, '/') || '/元のハッシュ.json' AS パス, CASE WHEN json_valid(全文(つなぐ(一時, '元のハッシュ.json'))) THEN 全文(つなぐ(一時, '元のハッシュ.json')) END AS j FROM 引数;
CREATE VIEW 形に合う記録 AS SELECT j->>'元のハッシュ' AS h FROM 記録 WHERE json_type(j) = 'object' AND (SELECT count(*) FROM json_each(j) WHERE key NOT IN ('版', '元のハッシュ')) = 0
  AND json_type(j, '$."版"') = 'text' AND j->>'版' = '1' AND json_type(j, '$."元のハッシュ"') = 'text' AND (j->>'元のハッシュ') REGEXP '^[0-9a-f]{64}$';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/元の書き換え.sql" 元:="<テストケースの JSON>" 一時:="<一時フォルダ>" の形で、もう一度実行する。', 2 FROM 引数 WHERE 元 = '' OR 一時 = ''
  UNION ALL SELECT パス, パス || ' が形のファイル 元のハッシュ.schema.json に外れる(' || CASE WHEN j IS NULL THEN '確かめる JSON を読めない' WHEN json_type(j) <> 'object' THEN '/: 値の型が object でない'
      ELSE concat_ws(' / ', (SELECT group_concat('/' || key || ': 形にない欄がある', ' / ') FROM json_each(j) WHERE key NOT IN ('版', '元のハッシュ')), CASE WHEN j->>'版' IS NOT '1' THEN '/版: 値が "1" でない' END,
        CASE WHEN json_type(j, '$."元のハッシュ"') IS NULL THEN '/元のハッシュ: 必須の欄がない' WHEN json_type(j, '$."元のハッシュ"') <> 'text' OR (j->>'元のハッシュ') NOT REGEXP '^[0-9a-f]{64}$' THEN '/元のハッシュ: 値が正規表現 ^[0-9a-f]{64}$ に合わない' END) END || ')', '外れた箇所のファイルを作った step を、もう一度実行する', 1
    FROM 記録, 引数 WHERE 元 <> '' AND 一時 <> '' AND NOT EXISTS (SELECT 1 FROM 形に合う記録)
  UNION ALL SELECT 元, '元のハッシュか ' || 元 || ' を読めない。', 'step 3-2 を実行したか、ファイルの場所を確かめてから、もう一度実行する。', 1 FROM 引数, 形に合う記録 WHERE 元 <> '' AND ハッシュ(元) IS NULL
  UNION ALL SELECT 元, '元のテストケースの JSON ' || 元 || ' が、step 3-2 のあとに変わった。', '元の JSON を step 3-2 の時点の中身に戻してから、もう一度実行する。', 1 FROM 引数, 形に合う記録 WHERE ハッシュ(元) <> h;
-- ■ 前の記録.sql
-- 前の回の決めた記録(出力先のフォルダ、なければテストケースの JSON があるフォルダ)を選ぶ(決まりの行「-- 先に:」で読む)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE VIEW v0 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '出力' AND 値 <> '') AS 出力, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時,
  (SELECT 値 FROM 値 WHERE 名前 = '記録のパス') AS 記録, (SELECT 値 FROM 値 WHERE 名前 = '元の記録のパス') AS 元の記録,
  (SELECT j ->> '$."工程"' FROM テスト) AS 工程, ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') = 'array' FROM テスト), 0) AS 配列;
CREATE VIEW v1 AS SELECT *, '決めた記録-' || ifnull(工程, 'undefined') || '.json' AS 名 FROM v0;
CREATE VIEW v AS SELECT *, 出力 || '/' || 名 AS 記録の先,
  CASE WHEN NOT EXISTS (SELECT 1 FROM 読めない WHERE 名 = '記録' AND ない) THEN 出力 || '/' || 名
    WHEN NOT EXISTS (SELECT 1 FROM 読めない WHERE 名 = '元の記録' AND ない) THEN 親(p) || '/' || 名 END AS 使う記録,
  CASE WHEN NOT EXISTS (SELECT 1 FROM 読めない WHERE 名 = '記録' AND ない) THEN '記録' ELSE '元の記録' END AS 使う名 FROM v1;
CREATE VIEW 前 AS SELECT f.中身 AS j FROM ファイル f, v WHERE v.使う記録 IS NOT NULL AND f.名前 = v.使う名;
CREATE VIEW 記録の行 AS SELECT e.key AS 順, e.value AS d, e.value ->> '$."仮の番号"' AS n, e.value ->> '$."中身のハッシュ"' AS h FROM 前, json_each(前.j, '$."決めた記録"') e;
CREATE VIEW 記録の問題(順, 場所, 理由, 直し方, 終了) AS
  SELECT 1, '引数', '引数が足りない', '<テストケースの JSON> <出力先のフォルダ> <一時フォルダ> と、記録= 元の記録= を渡す', 2 FROM v WHERE p IS NULL OR 出力 IS NULL OR 一時 IS NULL OR 記録 IS NULL OR 元の記録 IS NULL
  UNION ALL SELECT 2, 道, 理由, 次, 1 FROM 読めない WHERE 名 = 'テスト'
  UNION ALL SELECT 3, '引数', '記録= と 元の記録= が、出力先のフォルダと、テストケースの JSON があるフォルダの「' || 名 || '」でない', '記録="' || 記録の先 || '" 元の記録="' || 親(p) || '/' || 名 || '" を渡して、もう一度実行する', 2 FROM v
    WHERE 解く(記録) <> 解く(記録の先) OR 解く(元の記録) <> 解く(親(p) || '/' || 名)
  UNION ALL SELECT 4, r.道, r.理由, r.次, 1 FROM 読めない r, v WHERE r.名 = v.使う名 AND v.使う記録 IS NOT NULL
  UNION ALL SELECT 5, x.道, '決めた記録の形に外れる: ' || CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '決めた値の一覧のパス') THEN v.使う記録 || '(' || x.文 || ')' ELSE x.文 || '(' || v.使う記録 || ')' END, '決めた記録のファイルを確かめる', 1 FROM 外れ x, v WHERE x.名 = v.使う名 AND v.使う記録 IS NOT NULL;
-- ■ 形だけ.sql
-- 書き出す.mjs の「--確かめ」で、形(JSON Schema)の確かめだけを行う決まり(外れは、呼んだ決まりが受け取る)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
CREATE TABLE 要る入力(名前 TEXT);
-- ■ 新しい版.sql
-- 決めた値の一覧の決めた値で、語「仮-<n>」を置き換え、前提条件の仮の番号を外し、節の決めた仮の行を書き換えた新しい版のテストケースの JSON を、一時フォルダの書く中身のフォルダと、出力先のフォルダに、同じ中身で書く(step 7-1)。
-- 出力先のフォルダにある、同じ形の名前の最も大きい番号の版と中身が同じときは書かず、その版を新しい版とする
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ> 出力:=<出力先のフォルダ> 決めた値の一覧=<一時フォルダ>/決めた値の一覧.json。終了は 0、1(読めない、仮が節にない、書けない)、2(引数)
-- 先に: まとめ.sql/仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時,
  (SELECT CASE WHEN substr(値, -1) = '/' THEN substr(値, 1, length(値) - 1) ELSE 値 END FROM 値 WHERE 名前 = '出力' AND 値 <> '') AS 出力,
  (SELECT j ->> '$."工程"' FROM テスト WHERE json_type(j, '$."工程"') = 'text') AS 工程;
CREATE VIEW 決 AS SELECT ROW_NUMBER() OVER (ORDER BY e.key) AS k, e.value ->> '$."仮の番号"' AS n, e.value ->> '$."決めた値"' AS 値, e.value ->> '$."決めた人"' AS 人, e.value ->> '$."決めた日"' AS 日
  FROM ファイル f, json_each(f.中身, '$."決めた値"') e WHERE f.名前 = '決めた値の一覧';
CREATE VIEW ケ AS SELECT e.fullkey AS 道 FROM テスト t, json_each(t.j, '$."テストケース"') e WHERE json_type(t.j, '$."テストケース"') = 'array' AND e.type = 'object';
CREATE VIEW 部 AS SELECT b.fullkey AS 道, b.key AS 名 FROM ケ, テスト t, json_each(t.j, ケ.道 || '."前提条件"') b WHERE b.type IN ('object', 'array');
-- 置き換える字の欄(前提条件の各部の字、準備、手順、期待結果)
CREATE VIEW 欄(道, 元) AS
  SELECT x.fullkey, x.value FROM 部, テスト t, json_each(t.j, 部.道) x WHERE x.type = 'text'
  UNION ALL SELECT ケ.道 || '."準備"', t.j ->> (ケ.道 || '."準備"') FROM ケ, テスト t WHERE json_type(t.j, ケ.道 || '."準備"') = 'text'
  UNION ALL SELECT s.fullkey || '."' || f.column1 || '"', s.value ->> ('$."' || f.column1 || '"') FROM ケ, テスト t, json_each(t.j, ケ.道 || '."手順"') s, (VALUES ('手順'), ('期待結果')) f
    WHERE s.type = 'object' AND json_type(s.value, '$."' || f.column1 || '"') = 'text';
-- 開始する画面の URL が空で、仮の番号がすべて決まるときは、値がそのまま URL になる(k は、それを起こす決めた値)
CREATE VIEW URL(道, k, 値) AS SELECT 部.道 || '."URL"', d.k, d.値 FROM 部, テスト t, 決 d WHERE 部.名 = '開始する画面' AND json_type(t.j, 部.道 || '."URL"') = 'text' AND t.j ->> (部.道 || '."URL"') = ''
  AND json_type(t.j, 部.道 || '."仮の番号"') = 'array'
  AND NOT EXISTS (SELECT 1 FROM json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value NOT IN (SELECT n FROM 決))
  AND d.k = (SELECT max(m) FROM (SELECT min(x.k) AS m FROM 決 x, json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value = x.n GROUP BY x.n));
CREATE VIEW 置き換え(道, 元, s, 件) AS WITH RECURSIVE r(道, 元, k, s, 件) AS (
    SELECT 欄.道, 欄.元, 0, 欄.元, 0 FROM 欄 WHERE 欄.道 NOT IN (SELECT 道 FROM URL)
    UNION ALL SELECT 道, '', k, 値, 1 FROM URL
    UNION ALL SELECT r.道, r.元, d.k,
      (SELECT group_concat(x.value, d.値 || '(テストのために決めた値)' ORDER BY x.key) FROM json_each(分ける(r.s, '仮-' || d.n || '(?!\d)')) x),
      r.件 + (SELECT count(*) - 1 FROM json_each(分ける(r.s, '仮-' || d.n || '(?!\d)')))
    FROM r JOIN 決 d ON d.k = r.k + 1)
  SELECT 道, 元, s, 件 FROM r WHERE k = (SELECT count(*) FROM 決);
CREATE VIEW 直し(道, x, 型) AS
  SELECT 道, s, 0 FROM 置き換え WHERE s IS NOT 元
  UNION ALL SELECT 部.道 || '."仮の番号"', (SELECT json_group_array(a.value ORDER BY a.key) FROM json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value NOT IN (SELECT n FROM 決)), 1
    FROM 部, テスト t WHERE json_type(t.j, 部.道 || '."仮の番号"') = 'array' AND EXISTS (SELECT 1 FROM json_each(t.j, 部.道 || '."仮の番号"') a WHERE a.value IN (SELECT n FROM 決))
  UNION ALL SELECT '$."節"."仮に決めた点"[' || r.順 || ']."仮に決めた中身"', '決めた: ' || d.値 || '(決めた人: ' || d.人 || '、決めた日: ' || d.日 || '。テストのために決めた値)', 0
    FROM 決 d JOIN 仮の行 r ON r.番号 = d.n AND r.順 = (SELECT min(順) FROM 仮の行 m WHERE m.番号 = d.n)
    WHERE r.決めた = 0 AND d.k = (SELECT min(k) FROM 決 y WHERE y.n = d.n);
CREATE VIEW 新(j) AS WITH RECURSIVE e AS (SELECT ROW_NUMBER() OVER () AS i, 道, x, 型 FROM 直し),
  r(i, j) AS (SELECT 0, j FROM テスト UNION ALL SELECT e.i, json_set(r.j, e.道, CASE WHEN e.型 THEN json(e.x) ELSE e.x END) FROM r JOIN e ON e.i = r.i + 1)
  SELECT 読み直す(j) FROM r ORDER BY i DESC LIMIT 1;
-- 同じ工程の「テストケース-<工程>-仮を決めた版-<番号>.json」の、出力先と JSON があるフォルダの中の最大の番号
CREATE VIEW 版 AS SELECT d.順, d.dir, f.value AS 名, CAST(json_extract(全部の語('^テストケース-' || 逃がす(v.工程) || '-仮を決めた版-(\d+)\.json$', f.value), '$[0]') AS INTEGER) AS 番
  FROM v, (SELECT 0 AS 順, 出力 AS dir FROM v UNION ALL SELECT 1, 親(p) FROM v WHERE 親(p) <> 出力) d, json_each(一覧(d.dir, 0)) f
  WHERE f.value REGEXP ('^テストケース-' || 逃がす(v.工程) || '-仮を決めた版-\d+\.json$');
CREATE VIEW 最大 AS SELECT ifnull(max(番), 0) AS m, (SELECT dir FROM 版 ORDER BY 番 DESC, 順 LIMIT 1) AS dir, (SELECT 名 FROM 版 ORDER BY 番 DESC, 順 LIMIT 1) AS 名 FROM 版 WHERE 番 > 0;
CREATE VIEW 同じ AS SELECT ifnull((SELECT 解く(dir) = 解く((SELECT 出力 FROM v)) AND 全文(dir || '/' || 名) = json_pretty((SELECT j FROM 新), '  ') || char(10) FROM 最大 WHERE m > 0), 0) AS 同;
CREATE VIEW 先 AS SELECT 同, m + NOT 同 AS 番号, 'テストケース-' || v.工程 || '-仮を決めた版-' || (m + NOT 同) || '.json' AS 名, v.工程, v.出力, v.一時 FROM 同じ, 最大, v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が足りない。' AS 理由, 'テスト= 一時:= 出力:= 決めた値の一覧= の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM v
    WHERE p IS NULL OR 一時 IS NULL OR 出力 IS NULL OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '決めた値の一覧のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 道, 'テストケースの JSON ' || 道 || ' を JSON として読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')。', 'ファイルの場所と中身を確かめてから、もう一度実行する。', 1
    FROM 読めない, 値 WHERE 名 = 'テスト' AND 値.名前 = 'テストの誤り'
  UNION ALL SELECT 3, 道, 理由, 次, 1 FROM 読めない WHERE 名 = '決めた値の一覧'
  UNION ALL SELECT 3, 名, 理由, 次, 1 FROM 外れの問題
  UNION ALL SELECT 4, p, 'テストケースの JSON に 節.仮に決めた点 がない。', 'テストケースの JSON の形を確かめてから、もう一度実行する。', 1 FROM v WHERE ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') FROM テスト), '') <> 'array'
  UNION ALL SELECT 5 + k / 100000.0, p, '決めた値の仮の番号 ' || n || ' が、節.仮に決めた点 にない。', '決めた値の一覧と、テストケースの JSON の節の仮の番号を確かめてから、もう一度実行する。', 1 FROM 決, v WHERE n NOT IN (SELECT 番号 FROM 仮の行 WHERE 番号 IS NOT NULL)
  UNION ALL SELECT 6, p, 'テストケースの JSON の工程が読めない。', 'テストケースの JSON の工程を確かめてから、もう一度実行する。', 1 FROM v WHERE 工程 IS NULL) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', json_array(一時 || '/書く中身') FROM v
  UNION ALL SELECT '書く', CASE WHEN 同 THEN json_array() ELSE json_array(json_object('先', 一時 || '/書く中身/' || 名, 'json', json((SELECT j FROM 新))), json_object('先', 出力 || '/' || 名, 'json', json((SELECT j FROM 新)))) END FROM 先
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダと出力先のフォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('新しい版のファイル名', 名, '新しい版のパス', 出力 || '/' || 名, '新しい版の番号', 番号, 'テスト仕様書の HTML のパス', 出力 || '/テスト仕様書-' || 工程 || '-仮を決めた版-' || 番号 || '.html',
    '変更なし', json(CASE WHEN 同 THEN 'true' ELSE 'false' END), '置き換えた欄の件数', (SELECT ifnull(sum(件), 0) FROM 置き換え))) FROM 先;
-- ■ 書いた中身.sql
-- 書く中身のフォルダの下のすべてのファイルが、出力先のフォルダの同じ相対パスのファイルと 1 字も違わないかを確かめる。入力は 中身(書く中身のフォルダ)と 先(出力先のフォルダ)
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/書いた中身.sql" 中身:="<書く中身のフォルダ>" 先:="<出力先のフォルダ>" の形で、もう一度実行する。' FROM (VALUES ('中身'), ('先'));
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '中身') AS d, (SELECT 値 FROM 値 WHERE 名前 = '先') AS o;
CREATE TABLE ファイルの対 AS SELECT replace(e.value, char(92), '/') AS rel FROM 引数, json_each(一覧(d, 1)) e
  WHERE d <> '' AND o <> '' AND NOT (フォルダか(つなぐ(d, e.value)) AND NOT リンクか(つなぐ(d, e.value)));
CREATE VIEW 違い AS SELECT rtrim(o, '/') || '/' || rel AS パス FROM ファイルの対, 引数 WHERE ハッシュ(つなぐ(d, rel)) IS NULL OR ハッシュ(つなぐ(o, rel)) IS NOT ハッシュ(つなぐ(d, rel)) ORDER BY rel;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 個でない。', (SELECT 直し方 FROM 要る入力 LIMIT 1), 2 FROM 引数 WHERE d = '' OR o = ''
  UNION ALL SELECT d, '書く中身のフォルダ ' || d || ' を読めない。', 'step 6-4 と step 7-1 が書く中身をこのフォルダに作ったかを確かめてから、もう一度実行する。', 2 FROM 引数 WHERE d <> '' AND o <> '' AND NOT フォルダか(d)
  UNION ALL SELECT o, group_concat(パス, '、') || ' が、書く中身のフォルダの中身と違うか、ない。', '書く中身のフォルダのファイルが、書く先に同じ中身で書かれているか(step 6-6 は、全文をそのまま書く)を確かめてから、もう一度実行する。', 1 FROM 違い, 引数 HAVING count(*) > 0;
-- ■ 決めた値.sql
-- 聞いた組ごとの使う人の答えの文を、組の順に 1 つにまとめ、前の回の決定と合わせて、決めた値の一覧を一時フォルダに書く(step 6-1)。
-- 答えの文に番号の行がない仮は、今は決めない仮にする。同じ仮は、あとの組の答えを使う。決め直す仮(材料に前の決定がある仮)は、前と違う値の答えがあるときだけ今回の答えにして前の値を添える
-- 入力は 一時:=<一時フォルダ> 決めた人:=<名前> [日:=YYYY-MM-DD] 仮ごとの材料の一覧=<一時>/仮ごとの材料の一覧.json 使える決定の一覧=<一時>/使える決定の一覧.json 聞いた組の一覧=<一時>/聞いた組の一覧.json(材料と組の一覧は、ファイルがなくてよい)
-- 終了は 0、1(読めない、形の外れ、書けない)、2(引数)、5(答えの文の誤り)
-- 先に: まとめ.sql/仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '決めた人') AS 人, (SELECT 値 FROM 値 WHERE 名前 = '日') AS 日;
CREATE VIEW 材 AS SELECT e.value ->> '$."仮の番号"' AS n, e.value ->> '$."前の決定"."決めた値"' AS 前, json_type(e.value, '$."前の決定"') IS NOT NULL AS 前あり
  FROM ファイル f, json_each(f.中身, '$."材料"') e WHERE f.名前 = '仮ごとの材料の一覧';
CREATE VIEW 持ち越し AS SELECT e.key AS 順, e.value AS c, e.value ->> '$."仮の番号"' AS n FROM ファイル f, json_each(f.中身, '$."使える決定"') e WHERE f.名前 = '使える決定の一覧';
CREATE VIEW 組 AS SELECT e.key AS 組順, e.value ->> '$."組の番号"' AS 番, e.value AS g FROM ファイル f, json_each(f.中身, '$."聞いた組"') e WHERE f.名前 = '聞いた組の一覧';
CREATE VIEW 答えの文 AS SELECT 組順, g, (SELECT 一時 FROM v) || '/使う人の答えの文-' || 番 || '.txt' AS 道 FROM 組;
CREATE VIEW 行 AS SELECT a.組順, l.key AS 行順, 刈る(l.value) AS t FROM 答えの文 a, json_each(分ける(全文(a.道), '\r?\n')) l WHERE 全文(a.道) IS NOT NULL;
CREATE VIEW 名の行 AS SELECT 組順, 行順, 刈る(json_extract(全部の語('^決めた人\s*[:：]\s*(.*)$', t), '$[0]')) AS 名 FROM 行 WHERE t REGEXP '^決めた人\s*[:：]';
CREATE VIEW 番号の行 AS SELECT 組順, 行順, CAST(json_extract(全部の語('^(?:仮-)?([0-9]+)\s*[:：]', t), '$[0]') AS INTEGER) AS n,
  刈る(json_extract(全部の語('^(?:仮-)?[0-9]+\s*[:：]\s*(.*)$', t), '$[0]')) AS 値 FROM 行 WHERE t REGEXP '^(?:仮-)?[0-9]+\s*[:：]\s*.*$';
-- 組ごとの、番号ごとの答え(同じ番号の行は後ろの行)。組で聞いた仮で行がないものは、今は決めない
CREATE VIEW 組の答え AS
  SELECT 組順, n, 値, 行順 FROM 番号の行 a WHERE 値 <> '' AND 行順 = (SELECT max(行順) FROM 番号の行 b WHERE b.組順 = a.組順 AND b.n = a.n AND b.値 <> '')
  UNION ALL SELECT 組.組順, x.value, '今は決めない', 100000 + x.key FROM 組, json_each(組.g, '$."仮の番号"') x WHERE NOT EXISTS (SELECT 1 FROM 番号の行 b WHERE b.組順 = 組.組順 AND b.n = x.value AND b.値 <> '');
CREATE VIEW 最後 AS SELECT n, 値, 組順, 行順 FROM 組の答え a WHERE 組順 = (SELECT max(組順) FROM 組の答え b WHERE b.n = a.n);
CREATE VIEW 今回 AS SELECT n, 値 FROM 最後 a WHERE 値 <> '今は決めない' AND NOT EXISTS (SELECT 1 FROM 材 m WHERE m.n = a.n AND m.前あり AND m.前 IS a.値);
CREATE VIEW 見送り AS SELECT n FROM (SELECT n FROM 最後 WHERE 値 = '今は決めない' UNION SELECT n FROM 材 WHERE n NOT IN (SELECT n FROM 最後))
  WHERE n NOT IN (SELECT n FROM 材 WHERE 前あり);
CREATE VIEW 残す AS SELECT 順, n, c FROM 持ち越し WHERE n NOT IN (SELECT n FROM 今回);
CREATE VIEW 名前 AS SELECT CASE WHEN ifnull(w, '') <> '' THEN w WHEN 刈る(人) <> '' THEN 刈る(人) ELSE '名乗りなし' END AS 名
  FROM (SELECT (SELECT 名 FROM 名の行 ORDER BY 組順 DESC, 行順 DESC LIMIT 1) AS w), v;
CREATE VIEW 決めた行(n, k, d) AS
  SELECT a.n, 0, json_patch(json_object('仮の番号', a.n, '決めた値', a.値, '決めた人', (SELECT 名 FROM 名前), '決めた日', ifnull(v.日, date('now', 'localtime')), '由来', '今回の答え'),
    ifnull((SELECT json_object('前の値', m.前) FROM 材 m WHERE m.n = a.n AND m.前あり LIMIT 1), '{}')) FROM 今回 a, v
  UNION ALL SELECT n, 1, json_object('仮の番号', c -> '$."仮の番号"', '決めた値', c ->> '$."決めた値"', '決めた人', c ->> '$."決めた人"', '決めた日', c ->> '$."決めた日"', '由来', '前の回の決定') FROM 残す;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '--日 の値が YYYY-MM-DD の形でない' AS 理由, '--日 2026-01-31 の形で渡す' AS 直し方, 2 AS 終了 FROM v WHERE 日 IS NOT NULL AND NOT (日 REGEXP '^\d{4}-\d{2}-\d{2}$')
  UNION ALL SELECT 2, '引数', '引数が足りないか、多い', '一時:= 決めた人:= [日:=] 仮ごとの材料の一覧= 使える決定の一覧= 聞いた組の一覧= の形で渡す', 2 FROM v
    WHERE 一時 IS NULL OR 人 IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
      OR (SELECT count(*) FROM 値 WHERE 名前 IN ('仮ごとの材料の一覧のパス', '使える決定の一覧のパス', '聞いた組の一覧のパス')) < 3
  UNION ALL SELECT CASE r.名 WHEN '仮ごとの材料の一覧' THEN 3 WHEN '使える決定の一覧' THEN 4 ELSE 5 END, r.道, r.理由, r.次, 1 FROM 読めない r WHERE r.ない = 0 OR r.名 = '使える決定の一覧'
  UNION ALL SELECT CASE 名 WHEN '仮ごとの材料の一覧' THEN 3 WHEN '使える決定の一覧' THEN 4 ELSE 5 END, 名, 理由, 次, 1 FROM 外れの問題
  UNION ALL SELECT 6, '答え', '聞く仮があるのに、聞いた組がない', '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5 WHERE NOT EXISTS (SELECT 1 FROM 組) AND EXISTS (SELECT 1 FROM 材)
  UNION ALL SELECT 7 + 組順 / 100000.0, 道, CASE WHEN 全文(道) IS NULL THEN '答えの文を読めない: ' ELSE '答えの文に、仮の番号の行も「すべて今は決めない」の行もない: ' END || 道,
      '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5 FROM 答えの文 a
    WHERE 全文(道) IS NULL OR (NOT EXISTS (SELECT 1 FROM 番号の行 b WHERE b.組順 = a.組順 AND b.値 <> '') AND NOT EXISTS (SELECT 1 FROM 行 l WHERE l.組順 = a.組順 AND l.t = 'すべて今は決めない'))
  UNION ALL SELECT 8 + (a.値 = '今は決めない') / 10.0 + a.組順 / 100000.0 + a.行順 / 10000000000.0, '答え', '答えの仮 ' || a.n || ' が、聞いた仮にない', '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5
    FROM 最後 a WHERE a.n NOT IN (SELECT n FROM 材)
  UNION ALL SELECT 9, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/決めた値の一覧.json', 'json', json_object('版', '1',
    '決めた値', json((SELECT json_group_array(json(d) ORDER BY n, k) FROM 決めた行)), '今は決めない', json((SELECT json_group_array(n ORDER BY n) FROM 見送り))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('決めた件数', (SELECT count(*) FROM 今回), '今は決めない件数', (SELECT count(*) FROM 見送り), '前の回の決定の件数', (SELECT count(*) FROM 残す)));
-- ■ 決めた値の表示.sql
-- 決めた値の一覧から、決めた仮と今は決めない仮を、仮の番号の順の塊にして出す(step 6-2)。入力は 一覧(決めた値の一覧.json。--形 で確かめる)
-- 案内: {"名": ["一覧"], "読めない": "外れた箇所のファイルを作った step を、もう一度実行する", "形": "外れた箇所のファイルを作った step を、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 1 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/決めた値の表示.sql --形 一覧=../references/決めた値の一覧.schema.json 一覧="<決めた値の一覧.json>" の形で、もう一度実行する。', 2
  WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '一覧のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 塊 AS
  SELECT v.value ->> '仮の番号' AS n, '**仮-' || (v.value ->> '仮の番号') || '**' || char(10)
    || CASE WHEN json_type(v.value, '$."前の値"') IS NULL THEN '- 値: ' || (v.value ->> '決めた値') ELSE '- 前の値: ' || (v.value ->> '前の値') || char(10) || '- 新しい値: ' || (v.value ->> '決めた値') END
    || char(10) || '- 決めた人: ' || (v.value ->> '決めた人') || char(10) || '- 決めた日: ' || (v.value ->> '決めた日') || char(10) || '- 由来: ' || (v.value ->> '由来') AS 字
  FROM ファイル f, json_each(f.中身, '$."決めた値"') v WHERE f.名前 = '一覧'
  UNION ALL SELECT v.value, '**仮-' || v.value || '**' || char(10) || '- 値: 今は決めない' FROM ファイル f, json_each(f.中身, '$."今は決めない"') v WHERE f.名前 = '一覧';
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(ifnull((SELECT group_concat(字, char(10, 10) ORDER BY n) FROM 塊), '決めた仮も、今は決めない仮もありません。'));
-- ■ 聞き方.sql
-- 聞く仮の件数から聞き方を決め、仮を番号の順に 10 件ずつに分けた組ごとに質問の文を作り、聞いた組を一時フォルダに書く(step 5-1)。聞き方の境は 4 件と 10 件
-- 入力は 一時:=<一時フォルダ> 仮ごとの材料の一覧=<一時>/仮ごとの材料の一覧.json 聞いた組の一覧=<一時>/聞いた組の一覧.json 決めた値の一覧=<一時>/決めた値の一覧.json(後の 2 つは、ファイルがなくてよい) [仮:=<番号をコンマで区切った並び>]
-- 仮 を渡したときは、その番号の仮だけを聞き、聞いた組の一覧に組を追加する。渡さないときは、一覧を作り直す。終了は 0、1(読めない、形の外れ、書けない)、2(引数)
-- 先に: まとめ.sql/仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '仮') AS 仮;
CREATE VIEW 挙げた AS SELECT DISTINCT CAST(x.value AS INTEGER) AS n, min(x.key) OVER (PARTITION BY CAST(x.value AS INTEGER)) AS 順 FROM v, json_each(分ける(v.仮, ',')) x WHERE v.仮 REGEXP '^[0-9]+(,[0-9]+)*$';
CREATE VIEW 材 AS SELECT e.key AS 順, e.value AS m, e.value ->> '$."仮の番号"' AS n FROM ファイル f, json_each(f.中身, '$."材料"') e WHERE f.名前 = '仮ごとの材料の一覧';
CREATE VIEW 聞く AS SELECT ROW_NUMBER() OVER (ORDER BY n, 順) - 1 AS i, m, n FROM 材, v WHERE v.仮 IS NULL OR n IN (SELECT n FROM 挙げた);
CREATE VIEW 件 AS SELECT (SELECT count(*) FROM 聞く) AS n, ((SELECT count(*) FROM 聞く) + 9) / 10 AS 組数;
CREATE VIEW 新しい値 AS SELECT e.key AS 順, e.value ->> '$."仮の番号"' AS n, e.value ->> '$."決めた値"' AS x FROM ファイル f, json_each(f.中身, '$."決めた値"') e WHERE f.名前 = '決めた値の一覧' AND e.value ->> '$."由来"' = '今回の答え';
CREATE VIEW 前の組 AS SELECT e.key AS 順, e.value AS g, e.value ->> '$."組の番号"' AS 番 FROM v, ファイル f, json_each(f.中身, '$."聞いた組"') e WHERE v.仮 IS NOT NULL AND f.名前 = '聞いた組の一覧';
CREATE VIEW 始め AS SELECT ifnull((SELECT max(番) FROM 前の組), 0) + 1 AS k;
-- 仮の種類の行。確かめる相手が「テストを行う人」の仮は、テストを行うときに決める値。それ以外は、テストベースに書かれていない仕様
CREATE VIEW 札 AS SELECT q.i, q.i / 10 AS g, concat_ws(char(10),
    '**仮-' || q.n || '**',
    '- テストベースのどこが読めなかったか: ' || (q.m ->> '$."テストベースのどこが読めなかったか"'),
    '- 今の仮に決めた中身: ' || (q.m ->> '$."仮に決めた中身"'),
    '- 確かめる相手: ' || (q.m ->> '$."確かめる相手"'),
    CASE WHEN q.m ->> '$."確かめる相手"' = 'テストを行う人' THEN '- 仮の種類: テストを行うときに決める具体の値'
      ELSE '- 仮の種類: テストベースに書かれていない仕様。決めた値はテストのための値で、'
        || CASE WHEN q.m ->> '$."指摘"' REGEXP '^指摘-[0-9]+$' THEN 'テストベースへの' || (q.m ->> '$."指摘"') || ' は残る。' ELSE '' END
        || (q.m ->> '$."確かめる相手"') || ' に確かめる。' END,
    '- 使うテストケース: ' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(q.m, '$."使うテストケースの ID"')), 'なし'),
    '- 値が入る文: ' || (q.m ->> '$."値が入る文"'),
    CASE WHEN json_type(q.m, '$."前の決定"') IS NOT NULL THEN '- 前の回に決めた値: ' || (q.m ->> '$."前の決定"."決めた値"') || char(10)
      || '- 今回の新しい値: ' || ifnull((SELECT x FROM 新しい値 f WHERE f.n = q.n ORDER BY f.順 DESC LIMIT 1), 'まだない') END) AS s FROM 聞く q;
CREATE VIEW 説明 AS SELECT concat_ws(char(10), '答えの書き方:', '- 1 行に 1 つ、「仮-<番号>: <決めた値>」の形で書く。', '- 値は、文の「仮-<番号>」の所にそのまま入る語句で書く。',
  '- 今は決めない仮は、「仮-<番号>: 今は決めない」と書く。すべて今は決めないときは、「すべて今は決めない」の 1 行でよい。', '- 決めた人の名前を残すときは、「決めた人: <名前>」の 1 行を足す。', '- 書かなかった仮は、今は決めない仮になる。',
  CASE WHEN EXISTS (SELECT 1 FROM 聞く WHERE json_type(m, '$."前の決定"') IS NOT NULL) THEN '- 「前の回に決めた値」がある仮は、「今は決めない」と書くか、書かなかったときは、前の回に決めた値のままになる。' END) AS s;
CREATE VIEW 組 AS SELECT g, json_group_array(json(m -> '$."仮の番号"') ORDER BY i) AS 番号, (SELECT group_concat(s, char(10) || char(10) ORDER BY i) FROM 札 WHERE 札.g = q.g) AS 札の文
  FROM (SELECT i, i / 10 AS g, m FROM 聞く) q GROUP BY g;
CREATE VIEW 質問 AS SELECT g, (SELECT k FROM 始め) + g AS 番, CASE WHEN 件.組数 > 1 THEN '決めてほしい仮が ' || 件.n || ' 件あります。10 件ずつ聞きます。これは ' || (g + 1) || ' 組目で、全 ' || 件.組数 || ' 組です。' ELSE '決めてほしい仮が ' || 件.n || ' 件あります。' END
  || char(10) || char(10) || 札の文 || char(10) || char(10) || (SELECT s FROM 説明) AS 文, 番号 FROM 組, 件;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '--仮 の値が、番号をコンマで区切った並びでない' AS 理由, '--仮 1,3,5 の形で渡す' AS 直し方, 2 AS 終了 FROM v WHERE 仮 IS NOT NULL AND NOT (仮 REGEXP '^[0-9]+(,[0-9]+)*$')
  UNION ALL SELECT 2, '引数', '引数が足りない', '一時:= 仮ごとの材料の一覧= 聞いた組の一覧= 決めた値の一覧= を渡す', 2 FROM v
    WHERE 一時 IS NULL OR (SELECT count(*) FROM 値 WHERE 名前 IN ('仮ごとの材料の一覧のパス', '聞いた組の一覧のパス', '決めた値の一覧のパス')) < 3
  UNION ALL SELECT 3, r.道, r.理由, r.次, 1 FROM 読めない r, v WHERE r.名 = '仮ごとの材料の一覧' OR (r.ない = 0 AND (r.名 <> '聞いた組の一覧' OR v.仮 IS NOT NULL))
  UNION ALL SELECT CASE 名 WHEN '仮ごとの材料の一覧' THEN 3 ELSE 6 END, 名, 理由, 次, 1 FROM 外れの問題 x, v WHERE x.名 <> '聞いた組の一覧' OR v.仮 IS NOT NULL
  UNION ALL SELECT 5 + 順 / 100000.0, '引数', '聞く仮の番号 ' || n || ' が、材料の一覧にない', '直したい点の仮の番号を、材料の一覧の仮の番号から選び直す', 2 FROM 挙げた WHERE n NOT IN (SELECT n FROM 材)
  UNION ALL SELECT 9, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/聞いた組の一覧.json', 'json', json_object('版', '1', '聞いた組', json((SELECT json_group_array(json(o) ORDER BY k) FROM (
    SELECT 順 AS k, g AS o FROM 前の組 UNION ALL SELECT 100000 + g, json_object('組の番号', 番, '仮の番号', json(番号)) FROM 質問)))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '表示', json_array('' || json_object('聞き方', CASE WHEN n <= 4 THEN '4件まで' WHEN n <= 10 THEN '5件から10件' ELSE '11件以上' END, '件数', n,
    '質問の文の一覧', json((SELECT json_group_array(json_object('組の番号', 番, '質問の文', 文) ORDER BY g) FROM 質問)))) FROM 件;
-- ■ 聞く材料.sql
-- 未決で、使える決定にもない仮と、使う人が決め直すと挙げた仮ごとに、使う人へ聞く材料を一時フォルダに書く(step 4-2)。前に挙げた決め直す仮は残す
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ> 使える決定の一覧=<一時>/使える決定の一覧.json 仮ごとの材料の一覧=<一時>/仮ごとの材料の一覧.json(なくてよい) [依頼の文:=<パス>] [直す点の文:=<パス>]
-- 終了は 0、5(材料が 0 件。書く)、1(読めない、形の外れ、書けない)、2(引数)、3(挙げた番号が節にないか、決めた仮)、6(決め直す番号を読み取れない)
-- 先に: まとめ.sql/仮の共通.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'テストのパス') AS p, (SELECT 値 FROM 値 WHERE 名前 = '一時' AND 値 <> '') AS 一時;
-- 依頼の文と直す点の文から、決め直す仮の番号を読む。全角の数字と記号でも読めるように、NFKC でそろえる
CREATE TABLE 文 AS SELECT 名前 AS 名, 値 AS 道, CASE WHEN 値 = '' THEN '' ELSE NFKC(全文(値)) END AS 字 FROM 値 WHERE 名前 IN ('依頼の文', '直す点の文');
-- 頭 は「仮-4」「仮の番号 4」「仮の4」の数の前の字。一覧 は、頭の付いた数と、それに続けて並べた数(「仮-4、7」「仮-4 と 仮-7」)と範囲(「仮-4〜6」)。ファイル名の中の数字は拾わない
-- 「仮」の付かない続きの数は、後ろに単位などがないときだけ番号にする(「仮-4、30分にして」の 30 は拾わない)
CREATE TABLE 形 AS SELECT 頭, 頭 || '\d+(?:\s*(?:[、,・]|と|および|及び|[~〜])\s*(?:' || 頭 || '\d+|\d+(?=\s*(?:番|[、,・。)」~〜]|と|を|も|は|の|および|及び|決|(?![^\n\r\u2028\u2029])))))*' AS 一覧
  FROM (SELECT '仮(?:の番号|番号|の)?\s*[-−‐‑–]?\s*' AS 頭);
-- 依頼は文ごとに見る。「決め直して:」の次の行からの箇条書きは、同じ文として読む。「決め直さないで」「決め直しは不要」のような打ち消しの文は読まない
CREATE TABLE 読む文 AS SELECT '依頼' AS 名, t.key AS 文順, t.value AS 字 FROM json_each(分ける((SELECT group_concat(x.value, '、' ORDER BY x.key) FROM 文, json_each(分ける(文.字, '(?<=:(?:\s*\n\s*[-・*]?\s*仮[^\n]*)*)\s*\n\s*[-・*]?\s*(?=仮)')) x WHERE 名 = '依頼の文'), '[。\r\n]+')) t
    WHERE t.value REGEXP '決め直|決めなお' AND NOT t.value REGEXP '決め(?:直|なお)(?:さな|さず|し(?:は|も)?(?:不要|しな|せず|いらな|なし))'
  UNION ALL SELECT '直し', 0, 刈る(字) FROM 文 WHERE 名 = '直す点の文' AND 字 IS NOT NULL;
-- 一覧の中の範囲は、間の番号も入れる(1 つの一覧で 1000 件まで)
CREATE TABLE 範囲 AS SELECT b.名, b.文順, m.key AS 一覧順, r.key AS 範囲順, 全部の語('\d+', r.value) AS 端
  FROM 読む文 b, 形, json_each(全部の語(形.一覧, b.字)) m, json_each(全部の語('\d+(?:\s*[~〜]\s*(?:' || 形.頭 || ')?\d+)?', m.value)) r;
CREATE TABLE 並べた AS WITH RECURSIVE 展開(名, 文順, 一覧順, 範囲順, n, 終, 数) AS (
    SELECT 名, 文順, 一覧順, 範囲順, 読み解く(coalesce(nullif(ltrim(端 ->> 0, '0'), ''), '0')) ->> '$', 読み解く(coalesce(nullif(ltrim(coalesce(端 ->> 1, 端 ->> 0), '0'), ''), '0')) ->> '$', 1 FROM 範囲
    UNION ALL SELECT 名, 文順, 一覧順, 範囲順, n + 1, 終, 数 + 1 FROM 展開 WHERE n < 終 AND 数 < 1000)
  SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY 名, 文順, 一覧順 ORDER BY 範囲順, 数) AS 位 FROM 展開 WHERE n <= 終) WHERE 位 <= 1000;
-- 「4番」は「決め直」の文の中でだけ番号にする
CREATE TABLE 依頼の番号 AS SELECT row_number() OVER (ORDER BY 文順, 種, a, b) AS 順, n FROM (
  SELECT 文順, 0 AS 種, 一覧順 AS a, 位 AS b, n FROM 並べた WHERE 名 = '依頼'
  UNION ALL SELECT 文順, 1, x.key, 0, 読み解く(coalesce(nullif(ltrim(x.value, '0'), ''), '0')) ->> '$' FROM 読む文, json_each(全部の語('(\d+)\s*番', 字)) x WHERE 名 = '依頼');
-- 「仮」のない回答は、番号だけの並びか、「4番」か、行の先頭の「4:」「4 を」の番号を読む
CREATE TABLE 直しの番号 AS SELECT row_number() OVER (ORDER BY n) AS 順, n FROM (
  SELECT n FROM 並べた WHERE 名 = '直し'
  UNION SELECT 読み解く(coalesce(nullif(ltrim((全部の語('\d+', x.value) ->> 0), '0'), ''), '0')) ->> '$' FROM 読む文, json_each(全部の語(CASE WHEN 字 REGEXP '^[\d\s、,・と番]+$' THEN '\d+' ELSE '\d+\s*番|(?<![^\n\r\u2028\u2029])\s*\d+\s*(?::|を)' END, 字)) x
    WHERE 名 = '直し' AND NOT EXISTS (SELECT 1 FROM 並べた WHERE 名 = '直し'));
CREATE VIEW 持ち越し AS SELECT e.key AS 順, e.value AS c, e.value ->> '$."仮の番号"' AS n FROM ファイル f, json_each(f.中身, '$."使える決定"') e WHERE f.名前 = '使える決定の一覧';
CREATE VIEW 挙げた(n, 順) AS SELECT n, min(順) FROM (
    SELECT e.value ->> '$."仮の番号"' AS n, e.key AS 順 FROM ファイル f, json_each(f.中身, '$."材料"') e WHERE f.名前 = '仮ごとの材料の一覧' AND json_type(e.value, '$."前の決定"') IS NOT NULL
    UNION ALL SELECT n, 100000 + 順 FROM 依頼の番号
    UNION ALL SELECT n, 200000 + 順 FROM 直しの番号) GROUP BY n;
CREATE VIEW 材料 AS SELECT r.番号 AS n, r.順, json_patch(json_object('仮の番号', r.番号),
    json_patch((SELECT json_group_object(column1, json(r.r -> ('$."' || column1 || '"'))) FROM (VALUES ('テストベースのどこが読めなかったか'), ('仮に決めた中身'), ('確かめる相手'), ('指摘')) WHERE json_type(r.r, '$."' || column1 || '"') IS NOT NULL),
      json_patch(json_object('使うテストケースの ID', json((SELECT json_group_array(u.id ORDER BY u.id, u.順) FROM 使う u WHERE u.番号 = r.番号)), '値が入る文', (SELECT 文 FROM 値の文 x WHERE x.番号 = r.番号)),
        ifnull((SELECT json_object('前の決定', json_object('決めた値', c ->> '$."決めた値"', '決めた人', c ->> '$."決めた人"', '決めた日', c ->> '$."決めた日"')) FROM 持ち越し m WHERE m.n = r.番号 AND r.番号 IN (SELECT n FROM 挙げた) ORDER BY m.順 DESC LIMIT 1), '{}')))) AS m
  FROM 仮の行 r WHERE r.決めた = 0 AND (r.番号 NOT IN (SELECT n FROM 持ち越し) OR r.番号 IN (SELECT n FROM 挙げた));
-- 書く材料が、形(仮ごとの材料の一覧.schema.json)の字の欄を満たすか
CREATE VIEW 欠け AS SELECT n FROM 材料 WHERE EXISTS (SELECT 1 FROM (VALUES ('テストベースのどこが読めなかったか'), ('仮に決めた中身'), ('確かめる相手')) WHERE ifnull(json_type(m, '$."' || column1 || '"'), '') <> 'text' OR m ->> ('$."' || column1 || '"') = '')
  OR ifnull(json_type(m, '$."指摘"'), '') <> 'text' OR NOT (m ->> '$."指摘"' REGEXP '^(指摘-[0-9]+)?$');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が足りないか、多い' AS 理由, 'テスト= 一時:= 使える決定の一覧= 仮ごとの材料の一覧= [依頼の文:=<パス>] [直す点の文:=<パス>] を渡す' AS 直し方, 2 AS 終了 FROM v
    WHERE p IS NULL OR 一時 IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT count(*) FROM 値 WHERE 名前 IN ('使える決定の一覧のパス', '仮ごとの材料の一覧のパス')) < 2
      OR EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('依頼の文', '直す点の文') AND 値 = '')
  UNION ALL SELECT * FROM (SELECT 2, 道, 'ファイルを読めない: ' || 道, 'パスを確かめて、もう一度実行する', 1 FROM 文 WHERE 字 IS NULL ORDER BY 名 = '直す点の文' LIMIT 1)
  UNION ALL SELECT 3, '依頼の文', '決め直す仮の番号を読み取れない', '「仮-<番号> を決め直して」の形で、決め直す番号を挙げて、もう一度依頼する', 6 FROM v
    WHERE EXISTS (SELECT 1 FROM 読む文 WHERE 名 = '依頼') AND (NOT EXISTS (SELECT 1 FROM 依頼の番号) OR EXISTS (SELECT 1 FROM 読む文 WHERE 名 = '依頼' AND instr(字, '以外')))
  UNION ALL SELECT 4, 道, 理由, 次, 1 FROM 読めない WHERE 名 = 'テスト' OR 名 = '使える決定の一覧' OR ない = 0
  UNION ALL SELECT 5, 名, 理由, 次, 1 FROM 外れの問題
  UNION ALL SELECT 6, p, '節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる', 1 FROM v WHERE ifnull((SELECT json_type(j, '$."節"."仮に決めた点"') FROM テスト), '') <> 'array'
  UNION ALL SELECT 7, p, '挙げた仮の番号が、テストケースの JSON の仮にない: ' || (SELECT group_concat('仮-' || n, '、' ORDER BY 順) FROM 挙げた WHERE n NOT IN (SELECT 番号 FROM 仮の行 WHERE 番号 IS NOT NULL)), '節「仮に決めた点」の番号を確かめて、挙げ直す', 3
    FROM v WHERE EXISTS (SELECT 1 FROM 挙げた WHERE n NOT IN (SELECT 番号 FROM 仮の行 WHERE 番号 IS NOT NULL))
  UNION ALL SELECT 8, p, '挙げた仮は、このテストケースの JSON では決めた値が文に書き込まれていて、決め直せない: ' || (SELECT group_concat('仮-' || n, '、' ORDER BY 順) FROM 挙げた WHERE n IN (SELECT 番号 FROM 仮の行 WHERE 決めた)),
    '仮を決める前のテストケースの JSON(名前に「仮を決めた版」がないもの)を渡して、もう一度依頼する', 3 FROM v WHERE EXISTS (SELECT 1 FROM 挙げた WHERE n IN (SELECT 番号 FROM 仮の行 WHERE 決めた))
  UNION ALL SELECT 9, p, '書く仮ごとの材料の一覧が形に外れる(仮-' || (SELECT group_concat(n, '、仮-') FROM 欠け) || ' の欄)', 'テストケースの JSON の節「仮に決めた点」を確かめる', 1 FROM v WHERE EXISTS (SELECT 1 FROM 欠け)
  UNION ALL SELECT 10, 一時, '一時フォルダがない: ' || 一時, '一時フォルダの道を確かめて、もう一度実行する', 1 FROM v WHERE NOT フォルダか(一時)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 一時 || '/仮ごとの材料の一覧.json', 'json', json_object('版', '1', '材料', json((SELECT json_group_array(json(m) ORDER BY n, 順) FROM 材料))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '終了', CASE WHEN EXISTS (SELECT 1 FROM 材料) THEN 0 ELSE 5 END
  UNION ALL SELECT '表示', json_array('' || json_object('件数', (SELECT count(*) FROM 材料), '聞き直す番号', json((SELECT json_group_array(n ORDER BY 順) FROM 直しの番号))));
-- ■ 見本の失敗.sql
-- 目的: make-sample.mjs が流したスクリプトが失敗したときの、止まる文と終了コードを決める
-- 入力: 失敗=<{ 文: 失敗の文(前後の空白を除く) }>
-- 終了コード: 1
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('失敗');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '失敗', '流したスクリプトが失敗した(' || (中身 ->> '$."文"') || ')。', '上の標準エラーの理由を直してから、もう一度実行してください。', 1
    FROM ファイル WHERE 名前 = '失敗';
-- ■ 記録の追記.sql
-- 今回の答えで決めた仮を、中身のハッシュと識別と番号を付けて、決めた記録に追記した全文を、一時フォルダの書く中身のフォルダに作る(step 6-4)。前の行は書き換えず消さない。追記が 0 件で出力先に記録があるときは書かない。
-- 入力は テスト=<テストケースの JSON> 一時:=<一時フォルダ> 出力:=<出力先のフォルダ> 記録=<出力先のフォルダ>/決めた記録-<工程>.json 元の記録=<テストケースの JSON があるフォルダ>/決めた記録-<工程>.json 決めた値の一覧=<一時フォルダ>/決めた値の一覧.json
-- 終了は 0、4(書く先に今ある決めた記録を書き換える)、1(読めない、形の外れ、仮が節にないか決めた仮、書けない)、2(引数)
-- 先に: まとめ.sql/仮の共通.sql
-- 先に: まとめ.sql/前の記録.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 答え AS SELECT e.key AS 順, e.value ->> '$."仮の番号"' AS n, e.value AS d, e.value ->> '$."決めた値"' AS 値
  FROM ファイル f, json_each(f.中身, '$."決めた値"') e WHERE f.名前 = '決めた値の一覧' AND e.value ->> '$."由来"' = '今回の答え';
-- 同じ (仮の番号, 中身のハッシュ) の有効な行(後ろの行)と値が同じ答えは、行を追加しない
CREATE VIEW 追記 AS SELECT ROW_NUMBER() OVER (ORDER BY a.順) AS 連, a.順, a.n, a.d, x.h, x.id FROM 答え a JOIN 識別 x ON x.番号 = a.n
  WHERE a.値 IS NOT ifnull((SELECT b.値 FROM 答え b WHERE b.n = a.n AND b.順 < a.順 ORDER BY b.順 DESC LIMIT 1),
    (SELECT 記.d ->> '$."決めた値"' FROM 記録の行 記 WHERE 記.n = a.n AND 記.h = x.h ORDER BY 記.順 DESC LIMIT 1));
CREATE VIEW 最大 AS SELECT ifnull((SELECT max(CAST(substr(d ->> '$."番号"', 2) AS INTEGER)) FROM 記録の行), 0) AS m;
CREATE VIEW 全部(順, d) AS SELECT 順, d FROM 記録の行
  UNION ALL SELECT 1000000 + 連, json_object('識別', id, '番号', printf('D%03d', m + 連), '仮の番号', n, '決めた値', d ->> '$."決めた値"', '決めた人', d ->> '$."決めた人"', '決めた日', d ->> '$."決めた日"', '中身のハッシュ', h) FROM 追記, 最大;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 順, 場所, 理由, 直し方, 終了 FROM 記録の問題
  UNION ALL SELECT 1.5, '引数', '引数が足りない', '決めた値の一覧= を渡す', 2 WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '決めた値の一覧のパス')
  UNION ALL SELECT 3.5, p, '工程が読めない', 'テストケースの JSON の工程を確かめる', 1 FROM v WHERE ifnull((SELECT json_type(j, '$."工程"') FROM テスト), '') <> 'text' OR 工程 = ''
  UNION ALL SELECT 6, 道, 理由, 次, 1 FROM 読めない WHERE 名 = '決めた値の一覧'
  UNION ALL SELECT 6, 名, 理由, 次, 1 FROM 外れの問題 WHERE 名 = '決めた値の一覧'
  UNION ALL SELECT 7, p, '節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる', 1 FROM v WHERE 配列 = 0
  UNION ALL SELECT 8 + a.順 / 100000.0, p,
      CASE WHEN NOT EXISTS (SELECT 1 FROM 仮の行 r WHERE r.番号 = a.n) THEN '仮 ' || a.n || ' が節「仮に決めた点」にない' ELSE '仮 ' || a.n || ' は既に決めた仮で、中身のハッシュを作れない' END,
      CASE WHEN NOT EXISTS (SELECT 1 FROM 仮の行 r WHERE r.番号 = a.n) THEN '答えの仮の番号を確かめる' ELSE '決めた仮を答えに入れない' END, 1
    FROM 答え a, v WHERE NOT EXISTS (SELECT 1 FROM 中身 x WHERE x.番号 = a.n)
  UNION ALL SELECT 9, p, '番号が D999 を超える', '決めた記録のファイルを確かめる', 1 FROM v, 最大 WHERE (SELECT count(*) FROM 追記) > 0 AND m + (SELECT count(*) FROM 追記) > 999) ORDER BY 順;
CREATE VIEW w AS SELECT v.*, 一時 || '/書く中身' AS 下書きのフォルダ, 一時 || '/書く中身/' || 名 AS 下書き,
  (SELECT count(*) FROM 追記) AS 追記数, 在るか(記録の先) AS 先がある FROM v;
CREATE VIEW x AS SELECT *, 追記数 = 0 AND 先がある AS 変更なし FROM w;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'フォルダ', json_array(下書きのフォルダ) FROM x
  UNION ALL SELECT '書く', CASE WHEN 変更なし THEN json_array() ELSE json_array(json_object('先', 下書き, 'json', json_object('版', '1', '工程', 工程, '決めた記録', json((SELECT json_group_array(json(d) ORDER BY 順) FROM 全部))))) END FROM x
  UNION ALL SELECT '書けない', json_object('理由', (SELECT 下書きのフォルダ FROM x) || ' に書けない', '次', '一時フォルダの権限を確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '終了', CASE WHEN NOT 変更なし AND 先がある THEN 4 ELSE 0 END FROM x
  UNION ALL SELECT '表示', json_array('' || json_object('記録のパス', 記録の先, '追記した件数', 追記数, '記録の件数', (SELECT count(*) FROM 全部), '変更なし', json(CASE WHEN 変更なし THEN 'true' ELSE 'false' END),
    '書く一覧', json(CASE WHEN 変更なし THEN '[]' ELSE json_array(json_object('書く先', 記録の先, '一時フォルダの中のパス', 下書き)) END),
    '上書きするパスの一覧', json(CASE WHEN NOT 変更なし AND 先がある THEN json_array(記録の先) ELSE '[]' END))) FROM x;
