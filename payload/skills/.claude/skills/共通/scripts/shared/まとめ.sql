-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ つながり.sql
-- 使い方: node 確かめる.mjs つながり "<つながりの一覧>" "<確かめる JSON>" "<基準フォルダ>"(この決まりは つながり が読む)
-- つながりの合否をここで決める。入力は 一覧 と 中身。事実(ファイルの全文、行の数、行の文、JSON の値)は 確かめる.mjs の関数が集める
CREATE TABLE つ AS SELECT l.key AS li, l.value->>'種類' AS 種類, l.value->>'配列' AS 配列, l.value->>'欄' AS 欄, l.value->>'先の形式' AS 形式, l.value->>'先のファイル' AS 先, l.value->>'先の欄' AS 先の欄,
  l.value->>'ファイルの欄' AS f欄, l.value->>'行の欄' AS n欄, l.value->>'引用の欄' AS q欄, 指す(d.中身, l.value->>'配列') AS 配列の中身
  FROM ファイル a, json_each(a.中身, '$."つながり"') l, ファイル d WHERE a.名前 = '一覧' AND d.名前 = '中身';
CREATE TABLE 件 AS SELECT つ.li, つ.種類, つ.配列, つ.欄, つ.形式, つ.先, つ.先の欄, つ.f欄, つ.n欄, つ.q欄, j.key AS i, CASE WHEN j.type IN ('object', 'array') THEN j.value ELSE '{}' END AS o
  FROM つ, json_each(CASE WHEN json_type(つ.配列の中身) = 'array' THEN つ.配列の中身 ELSE '[]' END) j;
-- 先のファイルは、つながり 1 件につき 1 回だけ読み解く
CREATE TABLE 先の中身 AS SELECT li, 読み解く(全文(基準内(先))) AS 中身 FROM つ WHERE 種類 = '番号' AND 形式 = 'json' AND ifnull(先の欄, '') <> '';
CREATE TABLE 先の値 AS SELECT DISTINCT p.li, e.value AS 値 FROM 先の中身 p JOIN つ USING (li), json_each(ifnull(集める(p.中身, つ.先の欄), '[]')) e WHERE p.中身 IS NOT NULL AND p.中身 <> 'null';
CREATE INDEX 先の値の索引 ON 先の値(li, 値);
-- 欄の値は、名前が同じ 1 件を引く(欄の名前に点や引用符があってもよいように)
CREATE TABLE 番号の件 AS SELECT 件.*, (SELECT CASE WHEN e.type IN ('text', 'integer', 'real') THEN 字(e.value) END FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.欄) AS 値 FROM 件 WHERE 種類 = '番号';
CREATE TABLE 引用の件 AS SELECT 件.*, (SELECT e.value FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.f欄 AND e.type = 'text') AS f,
  (SELECT e.value FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.n欄 AND e.type IN ('integer', 'real') AND 整数か(e.value)) AS n,
  (SELECT e.value FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.q欄 AND e.type = 'text') AS q FROM 件 WHERE 種類 = '引用';
CREATE TABLE 外れ(li INTEGER, i INTEGER, 場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT li, -1, 配列, 'つながりの一覧 /つながり/' || li || ' が指す配列がない', '配列の場所を直すか、JSON に配列を追加する' FROM つ WHERE json_type(配列の中身) IS NOT 'array';
-- 番号。1 件につき、初めに当たる 1 つだけを出す
INSERT INTO 外れ SELECT li, i, 配列 || '/' || i || '/' || 欄の道(欄), 理由, 直し方 FROM (
  SELECT b.*, CASE
    WHEN 値 IS NULL THEN '欄がないか、文字列でも数でもない'
    WHEN 形式 = 'text' AND 全文(基準内(先)) IS NULL THEN '先のファイル ' || 先 || ' がない'
    WHEN 形式 = 'text' THEN CASE WHEN NOT 全文(基準内(先)) REGEXP ('(?<![A-Za-z0-9_\-])' || 逃がす(値) || '(?![A-Za-z0-9_\-])') THEN '値 ' || 値 || ' が ' || 先 || ' に語としてない' END
    WHEN ifnull(先の欄, '') = '' THEN 'つながりの一覧 /つながり/' || li || ' の先の形式が json なのに先の欄がない'
    WHEN (SELECT 中身 IS NULL OR 中身 = 'null' FROM 先の中身 p WHERE p.li = b.li) THEN '先のファイル ' || 先 || ' がないか、JSON として読めない'
    WHEN NOT EXISTS (SELECT 1 FROM 先の値 v WHERE v.li = b.li AND v.値 = b.値) THEN '値 ' || 値 || ' が ' || 先 || ' の ' || 先の欄 || ' にない' END AS 理由,
  CASE
    WHEN 値 IS NULL THEN '欄を追加するか値を直す'
    WHEN 形式 = 'text' AND 全文(基準内(先)) IS NULL THEN '基準フォルダにファイルを置くか、つながりの一覧のパスを直す'
    WHEN 形式 = 'text' THEN '値を ' || 先 || ' にある番号に直す'
    WHEN ifnull(先の欄, '') = '' THEN '先の欄を追加する'
    WHEN (SELECT 中身 IS NULL OR 中身 = 'null' FROM 先の中身 p WHERE p.li = b.li) THEN 'ファイルを置くか、JSON の書き方を直す'
    ELSE '値を先の値に直す' END AS 直し方
  FROM 番号の件 b) WHERE 理由 IS NOT NULL;
-- 引用
INSERT INTO 外れ SELECT li, i, 配列 || '/' || i || '/' || 欄の道(CASE 種 WHEN 1 THEN f欄 WHEN 2 THEN n欄 WHEN 3 THEN q欄 WHEN 4 THEN f欄 WHEN 5 THEN n欄 ELSE q欄 END),
  CASE 種 WHEN 1 THEN 'ファイルの欄がないか、空' WHEN 2 THEN '行の欄がないか、1 以上の整数でない' WHEN 3 THEN '引用の欄がないか、空' WHEN 4 THEN 'ファイル ' || f || ' がない'
    WHEN 5 THEN f || ' は ' || 字(行の数(基準内(f))) || ' 行で、' || 字(n) || ' 行がない' ELSE f || ' の ' || 字(n) || ' 行に引用がない' END,
  CASE 種 WHEN 1 THEN '基準フォルダからのパスを書く' WHEN 2 THEN '1 から数えた行の番号を書く' WHEN 3 THEN '行にある文を書く' WHEN 4 THEN 'パスを直す' WHEN 5 THEN '行の番号を直す' ELSE '行の番号か引用を直す' END
  FROM (SELECT b.*, CASE
    WHEN ifnull(f, '') = '' THEN 1
    WHEN n IS NULL OR n < 1 THEN 2
    WHEN そろえ(q) = '' THEN 3
    WHEN 全文(基準内(f)) IS NULL THEN 4
    WHEN n > 行の数(基準内(f)) THEN 5
    WHEN instr(そろえ(行の文(基準内(f), n)), そろえ(q)) = 0 THEN 6 END AS 種 FROM 引用の件 b) WHERE 種 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM 外れ ORDER BY li, i;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('一覧'), ('中身');
-- ■ つながりの一覧の形の外れ.sql
-- つながりの一覧の形の外れの文と終了コード。確かめる.mjs の runLinks が流す。材料は {外れ: [{道, 文}]}(外れの instancePath と message)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(iif(x.value ->> '$."道"' = '', '/', x.value ->> '$."道"') || ': つながりの一覧の形が違う(' || (x.value ->> '$."文"') || ')。直し方: 一覧の欄を内蔵の形に合わせる' ORDER BY x.key)
  FROM ファイル f, json_each(f.中身, '$."外れ"') x WHERE f.名前 = '材料'
UNION ALL SELECT '終了', '2'
-- つながりの一覧の形(JSON Schema)。欄の順は、外れの順になる。配列 と 先の欄 の pattern は、欄の名前だけを書いた誤りを先に見つけるため、「/」で始まる JSON のパスだけを受ける
UNION ALL SELECT '形', '{"type":"object","additionalProperties":false,"required":["つながり"],"properties":{"外れの案内":{"type":"object","additionalProperties":false,"required":["理由","次にすること"],"properties":{"理由":{"type":"string","minLength":1},"次にすること":{"type":"string","minLength":1}}},"つながり":{"type":"array","items":{"type":"object","oneOf":[{"type":"object","additionalProperties":false,"required":["種類","配列","欄","先のファイル","先の形式"],"properties":{"種類":{"const":"番号"},"配列":{"type":"string","pattern":"^/"},"欄":{"type":"string","minLength":1},"先のファイル":{"type":"string","minLength":1},"先の形式":{"enum":["text","json"]},"先の欄":{"type":"string","pattern":"^/"}}},{"type":"object","additionalProperties":false,"required":["種類","配列","ファイルの欄","行の欄","引用の欄"],"properties":{"種類":{"const":"引用"},"配列":{"type":"string","pattern":"^/"},"ファイルの欄":{"type":"string","minLength":1},"行の欄":{"type":"string","minLength":1},"引用の欄":{"type":"string","minLength":1}}}],"discriminator":{"propertyName":"種類"}}}}}';
-- ■ ひな形の確かめ.sql
-- ひな形の書き方の確かめ。HTMLを作る.mjs が流す。材料は {札: [[「印」, 名], …]}(始まりと終わりの札を、出てくる順に)、{ない名前}(入れる値がない名前)、{ない部品}(定めのない部品の名前) のどれか。
-- 出す物の「文」が NULL でなければ、HTMLを作る.mjs はその文で止まる
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
WITH RECURSIVE
  材料(j) AS (SELECT 中身 FROM ファイル WHERE 名前 = '材料'),
  札(i, 印, 名) AS MATERIALIZED (SELECT key, value ->> 0, value ->> 1 FROM 材料, json_each(j, '$."札"')),
  辿る(i, 積み, 外れ) AS (
    SELECT 0, '[]', NULL
    UNION ALL
    SELECT 辿る.i + 1,
      CASE WHEN 札.印 = '/' THEN json_remove(積み, '$[#-1]') ELSE json_insert(積み, '$[#]', 札.名) END,
      CASE WHEN 札.印 = '/' AND (積み ->> '$[#-1]') IS NOT 札.名 THEN 'ひな形の {{/' || 札.名 || '}} に対応する始まりがない' END
    FROM 辿る JOIN 札 ON 札.i = 辿る.i WHERE 辿る.外れ IS NULL)
SELECT '文', json_quote(COALESCE(
  (SELECT 'ひな形の ' || (j ->> '$."ない名前"') || ' に入れる値がない' FROM 材料),
  (SELECT 'ひな形の部品 ' || (j ->> '$."ない部品"') || ' がない' FROM 材料),
  (SELECT COALESCE(外れ, 'ひな形の {{' || (積み ->> '$[#-1]') || '}} が閉じていない') FROM 辿る ORDER BY i DESC LIMIT 1)));
-- ■ シナリオ.sql
-- シナリオの JSON の、形で書けない決まりの合否。check-scenarios-json.js の validate() が読む
-- 入力は 中身 と 事実(assignIdentities の値、テストの決めごと.json の工程の行、出典のファイルが資料の一覧に当たるか)。外れの 1 行は列「場所」の文
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE TABLE 実 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外れ(a INTEGER, i INTEGER, b INTEGER, c INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, '(全体): オブジェクトでない' FROM d WHERE json_type(j) <> 'object';
CREATE TABLE 行 AS SELECT t.表, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, (SELECT '場面' AS 表, '$."シナリオ"' AS p UNION ALL SELECT '決め', '$."テストの決めごと"' UNION ALL SELECT '流れ', '$."数えた流れ"' UNION ALL SELECT '網羅', '$."節"."網羅"'
    UNION ALL SELECT '足りない', '$."節"."足りない箇所"' UNION ALL SELECT '指摘', '$."節"."業務の資料への指摘"' UNION ALL SELECT '仮', '$."節"."仮に決めた点"'
    UNION ALL SELECT '候補', '$."節"."読んだ範囲"."候補"' UNION ALL SELECT '見出し', '$."節"."読んだ範囲"."見出しの分け方"') t,
  json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x WHERE json_type(d.j) = 'object';
CREATE INDEX 行の索引 ON 行(表, i);
CREATE TABLE ID AS SELECT DISTINCT o ->> '$.ID' AS id FROM 行 WHERE 表 = '場面' AND json_type(o, '$.ID') = 'text';
CREATE VIEW 工程 AS SELECT CASE WHEN json_type(j, '$."工程"') = 'text' THEN j ->> '$."工程"' ELSE '' END AS s FROM d;
CREATE VIEW 指摘がある AS SELECT 1 AS x FROM d WHERE json_type(j, '$."節"."業務の資料への指摘"') = 'array';
CREATE TABLE 指摘番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '指摘' AND json_type(o, '$."番号"') = 'integer';

-- シナリオ。工程ごとの欄
CREATE VIEW 欄の決まり(工程, 必要, k, 名) AS
  SELECT '結合', 1, key, value FROM json_each('["区分","受け渡すデータ"]') UNION ALL SELECT '総合', 1, key, value FROM json_each('["条件","業務の結果","前のシナリオ","次のシナリオ"]')
  UNION ALL SELECT '結合', 0, key, value FROM json_each('["条件","業務の結果","前のシナリオ","次のシナリオ","条件の文"]') UNION ALL SELECT '総合', 0, key, value FROM json_each('["区分","受け渡すデータ"]');
CREATE VIEW 対象 AS SELECT r.* FROM 行 r, 実 WHERE r.表 = '場面' AND r.組 AND 実.j ->> '$."工程の欄"';
INSERT INTO 外れ SELECT 10, i, 1, 0, 'シナリオ[' || i || '].シナリオ文: シナリオ文が無いか空(全工程で必ず持つ)' FROM 対象 WHERE CASE WHEN json_type(o, '$."シナリオ文"') = 'text' THEN 空か(o ->> '$."シナリオ文"') ELSE 1 END;
INSERT INTO 外れ SELECT 10, i, 2, k, 'シナリオ[' || i || '].' || 名 || ': ' || 工程.s || 'のシナリオに、欄 ' || 名 || ' が無い' FROM 対象, 工程, 欄の決まり q WHERE q.工程 = 工程.s AND q.必要 AND json_type(o, '$."' || 名 || '"') IS NULL;
INSERT INTO 外れ SELECT 10, i, 3, 0, 'シナリオ[' || i || '].出典の区分: 結合のシナリオに、欄 出典の区分 が無い' FROM 対象, 工程 WHERE 工程.s = '結合' AND json_type(o, '$."出典の区分"') IS NULL;
INSERT INTO 外れ SELECT 10, r.i, 3, 0, 'シナリオ[' || r.i || '].出典: 出典の区分が「詳細設計」なのに、出典にトップの欄 詳細設計の資料 のファイルと行の範囲がない'
  FROM 対象 r, 工程, 実 WHERE 工程.s = '結合' AND r.o ->> '$."出典の区分"' = '詳細設計' AND NOT ifnull(実.j ->> ('$."出典"[' || r.i || ']."詳"'), 0);
INSERT INTO 外れ SELECT 10, r.i, 3, 0, 'シナリオ[' || r.i || '].出典: 出典の区分が「業務の資料」なのに、出典に業務の資料のファイルがない'
  FROM 対象 r, 工程, 実 WHERE 工程.s = '結合' AND r.o ->> '$."出典の区分"' = '業務の資料' AND NOT ifnull(実.j ->> ('$."出典"[' || r.i || ']."業"'), 0);
INSERT INTO 外れ SELECT 10, i, 4, k, 'シナリオ[' || i || '].' || 名 || ': ' || 工程.s || 'のシナリオに、' || CASE 工程.s WHEN '結合' THEN '総合' ELSE '結合' END || 'の欄 ' || 名 || ' がある'
  FROM 対象, 工程, 欄の決まり q WHERE q.工程 = 工程.s AND NOT q.必要 AND json_type(o, '$."' || 名 || '"') IS NOT NULL;
INSERT INTO 外れ SELECT 10, i, 5, 0, 'シナリオ[' || i || '].ID: ID が重複している: ' || (o ->> '$.ID') FROM 行 r WHERE 表 = '場面' AND json_type(o, '$.ID') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = '場面' AND x.i < r.i AND json_type(x.o, '$.ID') = 'text' AND x.o ->> '$.ID' = r.o ->> '$.ID');
INSERT INTO 外れ SELECT 20, r.i, 0, 0, 'シナリオ[' || r.i || '].識別: 識別が、名前と業務と種類から作った値 ' || (実.j ->> ('$."場面"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '場面' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."場面"[' || r.i || ']');
INSERT INTO 外れ SELECT 30, i, 0, 0, 'シナリオ: 識別が重複している: ' || (o ->> '$."識別"') FROM 行 r WHERE 表 = '場面' AND json_type(o, '$."識別"') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = '場面' AND x.i < r.i AND json_type(x.o, '$."識別"') = 'text' AND x.o ->> '$."識別"' = r.o ->> '$."識別"');

-- テストの決めごと。工程の決めごとの全件を、1 回ずつ持つ
CREATE TABLE 定 AS SELECT x.key AS k, x.value ->> '$."決めごと"' AS 名, x.value AS v FROM 実, json_each(CASE WHEN json_type(実.j, '$."決めごと"') = 'array' THEN 実.j -> '$."決めごと"' ELSE '[]' END) x;
CREATE VIEW 決めがある AS SELECT 1 AS x FROM d, 実 WHERE json_type(実.j, '$."決めごと"') = 'array' AND json_type(d.j, '$."テストの決めごと"') = 'array';
CREATE VIEW 当たり AS SELECT 定.k, 定.名, 定.v, (SELECT count(*) FROM 行 r WHERE r.表 = '決め' AND json_type(r.o, '$."決めごと"') = 'text' AND r.o ->> '$."決めごと"' = 定.名) AS n,
  (SELECT min(r.i) FROM 行 r WHERE r.表 = '決め' AND json_type(r.o, '$."決めごと"') = 'text' AND r.o ->> '$."決めごと"' = 定.名) AS 初 FROM 定;
INSERT INTO 外れ SELECT 50, k, 0, 0, 'テストの決めごと: 決めごと「' || 名 || '」が ' || n || ' 件ある(1 件にする)' FROM 当たり, 決めがある WHERE n <> 1;
INSERT INTO 外れ SELECT 50, a.k, 0, 0, 'テストの決めごと: 決めごと「' || a.名 || '」の値が選べない: ' || 表示(r.o -> '$."値"')
  FROM 当たり a JOIN 行 r ON r.表 = '決め' AND r.i = a.初, 決めがある WHERE a.n = 1 AND NOT (json_type(r.o, '$."値"') IS 'text' AND r.o ->> '$."値"' IN (SELECT value FROM json_each(a.v, '$."選べる値"')));
INSERT INTO 外れ SELECT 51, r.i, 0, 0, 'テストの決めごと: ' || 工程.s || 'に無い決めごと: ' || 表示(r.o -> '$."決めごと"') FROM 行 r, 工程, 決めがある WHERE r.表 = '決め'
  AND NOT (json_type(r.o, '$."決めごと"') IS 'text' AND r.o ->> '$."決めごと"' IN (SELECT 名 FROM 定));

-- 数えた流れ。数える流れとシナリオは 1 対 1。値の比べは JSON の字で行う(欄がないときは「u」)
CREATE TABLE 流 AS SELECT i, o, json_type(o, '$."数える"') IS 'true' AS 数える, ifnull(o -> '$."シナリオ"', 'u') AS s, CASE WHEN json_type(o, '$."番号"') IN ('object', 'array') THEN NULL ELSE ifnull(o -> '$."番号"', 'u') END AS n FROM 行 WHERE 表 = '流れ';
INSERT INTO 外れ SELECT 60, i, 0, 0, '数えた流れ[' || i || '].番号: 番号が重複している: ' || 表示(o -> '$."番号"') FROM 流 a WHERE EXISTS (SELECT 1 FROM 流 b WHERE b.i < a.i AND b.n = a.n);
INSERT INTO 外れ SELECT 60, i, 1, 0, '数えた流れ[' || i || '].シナリオ: 数えない流れに、シナリオがある' FROM 流 WHERE NOT 数える AND s <> '""';
INSERT INTO 外れ SELECT 60, i, 2, 0, '数えた流れ[' || i || '].理由: 数えない流れに、理由が無い' FROM 流 WHERE NOT 数える AND CASE WHEN json_type(o, '$."理由"') = 'text' THEN 空か(o ->> '$."理由"') ELSE 1 END;
INSERT INTO 外れ SELECT 60, i, 1, 0, '数えた流れ[' || i || '].理由: 数える流れに、理由がある' FROM 流 WHERE 数える AND ifnull(o -> '$."理由"', 'u') <> '""';
CREATE TABLE 組 AS SELECT f.i, f.o, f.s, (SELECT min(r.i) FROM 行 r WHERE r.表 = '場面' AND r.組 AND CASE WHEN json_type(r.o, '$.ID') IN ('object', 'array') THEN 0 ELSE ifnull(r.o -> '$.ID', 'u') = f.s END) AS sc FROM 流 f WHERE f.数える;
INSERT INTO 外れ SELECT 60, i, 3, 0, '数えた流れ[' || i || '].シナリオ: 数える流れに当たるシナリオが無い: ' || CASE s WHEN 'u' THEN 'undefined' ELSE s END FROM 組 WHERE sc IS NULL;
INSERT INTO 外れ SELECT 60, a.i, 3, 0, '数えた流れ[' || a.i || '].シナリオ: 同じシナリオに、流れが 2 つ当たる: ' || 表示(r.o -> '$.ID')
  FROM 組 a JOIN 行 r ON r.表 = '場面' AND r.i = a.sc WHERE EXISTS (SELECT 1 FROM 組 b WHERE b.i < a.i AND b.sc IS NOT NULL AND b.s = a.s);
INSERT INTO 外れ SELECT 60, a.i, 4, 0, '数えた流れ[' || a.i || '].種類: シナリオ ' || 表示(r.o -> '$.ID') || ' の種類と違う'
  FROM 組 a JOIN 行 r ON r.表 = '場面' AND r.i = a.sc WHERE ifnull(r.o -> '$."種類"', 'u') <> ifnull(a.o -> '$."種類"', 'u');
INSERT INTO 外れ SELECT 60, a.i, 5, 0, '数えた流れ[' || a.i || '].区分: シナリオ ' || 表示(r.o -> '$.ID') || ' の区分と違う'
  FROM 組 a JOIN 行 r ON r.表 = '場面' AND r.i = a.sc WHERE CASE WHEN ifnull(r.o -> '$."区分"', 'null') = 'null' THEN '""' ELSE r.o -> '$."区分"' END <> ifnull(a.o -> '$."区分"', 'u');
INSERT INTO 外れ SELECT 61, r.i, 0, 0, 'シナリオ(' || 表示(r.o -> '$.ID') || '): 数えた流れに、このシナリオに当たる流れが無い'
  FROM 行 r, d WHERE r.表 = '場面' AND r.組 AND json_type(d.j, '$."数えた流れ"') = 'array'
    AND NOT CASE WHEN json_type(r.o, '$.ID') IN ('object', 'array') THEN 0 ELSE EXISTS (SELECT 1 FROM 組 g WHERE g.sc IS NOT NULL AND g.s = ifnull(r.o -> '$.ID', 'u')) END;
-- 識別が任意の欄(数えた流れ、網羅、足りない箇所)
INSERT INTO 外れ SELECT 70, t.a, r.i, 0, t.場所 || '[' || r.i || '].識別: 識別が、' || t.元 || 'から作った値 ' || (実.j ->> ('$."' || t.表 || '"[' || r.i || ']')) || ' と違う'
  FROM (SELECT 1 AS a, '流れ' AS 表, '数えた流れ' AS 場所, '流れと出典' AS 元 UNION ALL SELECT 2, '網羅', '節.網羅', '種類と確かめるべきもの' UNION ALL SELECT 3, '足りない', '節.足りない箇所', '種類と名前') t
  JOIN 行 r ON r.表 = t.表, 実 WHERE r.組 AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."' || t.表 || '"[' || r.i || ']');

-- 指摘
INSERT INTO 外れ SELECT 80, i, 0, 0, '節.業務の資料への指摘[' || i || '].番号: 番号が重複している: ' || 字(n) FROM 指摘番号 a WHERE EXISTS (SELECT 1 FROM 指摘番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 90, r.i, 0, 0, '節.業務の資料への指摘[' || r.i || '].識別: 識別が、ファイルと引用と種類から作った値 ' || (実.j ->> ('$."指摘"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '指摘' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."指摘"[' || r.i || ']');
INSERT INTO 外れ SELECT 100, k.key, x.key, 0, '節.今回の状態.' || k.value || '[' || x.key || ']: 節.業務の資料への指摘に無い番号: ' || x.value
  FROM d, 指摘がある, json_each('["増えた指摘","残った指摘","この工程に影響のある指摘"]') k, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."' || k.value || '"') = 'array' THEN d.j -> ('$."節"."今回の状態"."' || k.value || '"') ELSE '[]' END) x
  WHERE x.type = 'text' AND x.value REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value, 4)));
INSERT INTO 外れ SELECT 110, x.key, 0, 0, '節.今回の状態.追加したシナリオ[' || x.key || ']: トップの シナリオ に無い ID: ' || x.value
  FROM d, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."追加したシナリオ"') = 'array' THEN d.j -> '$."節"."今回の状態"."追加したシナリオ"' ELSE '[]' END) x
  WHERE x.type = 'text' AND x.value REGEXP '^SC-\d+$' AND x.value NOT IN (SELECT id FROM ID);
INSERT INTO 外れ SELECT 115, x.key, 0, 0, '節.今回の状態.指摘の状態[' || x.key || '].番号: 節.業務の資料への指摘に無い番号: ' || (x.value ->> '$."番号"')
  FROM d, 指摘がある, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."指摘の状態"') = 'array' THEN d.j -> '$."節"."今回の状態"."指摘の状態"' ELSE '[]' END) x
  WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$."番号"') = 'text' AND (x.value ->> '$."状態"') IS NOT 'なくなった' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value ->> '$."番号"', 4))) ELSE 0 END;

-- 網羅
INSERT INTO 外れ SELECT 120, r.i, 0, x.key, '節.網羅[' || r.i || '].シナリオ[' || x.key || ']: トップの シナリオ に無い ID: ' || x.value
  FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."シナリオ"') = 'array' THEN r.o -> '$."シナリオ"' ELSE '[]' END) x WHERE r.表 = '網羅' AND r.組 AND x.type = 'text' AND x.value REGEXP '^SC-\d+$' AND x.value NOT IN (SELECT id FROM ID);
CREATE TABLE 網 AS SELECT i, o ->> '$."網羅"' AS m, CASE WHEN json_type(o, '$."シナリオ"') = 'array' THEN json_array_length(o, '$."シナリオ"') > 0 ELSE 0 END AS 有,
  CASE WHEN json_type(o, '$."確かめていない理由"') = 'text' THEN 空か(o ->> '$."確かめていない理由"') ELSE 1 END AS 理空 FROM 行 WHERE 表 = '網羅' AND 組;
INSERT INTO 外れ SELECT 120, i, 1, 0, '節.網羅[' || i || ']: 網羅が ○ なのに、シナリオが空' FROM 網 WHERE m = '○' AND NOT 有;
INSERT INTO 外れ SELECT 120, i, 2, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が ○ のとき、空でない値は外れ' FROM 網 WHERE m = '○' AND NOT 理空;
INSERT INTO 外れ SELECT 120, i, 1, 0, '節.網羅[' || i || ']: 網羅が × なのに、シナリオが空でない' FROM 網 WHERE m = '×' AND 有;
INSERT INTO 外れ SELECT 120, i, 2, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が × のとき、空の値は外れ' FROM 網 WHERE m = '×' AND 理空;

-- 指摘を 1 つ指す欄
CREATE VIEW 指摘欄(a, i, p, t, v, 字, 必須) AS
  SELECT 130, i, '節.仮に決めた点[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '仮' AND 組
  UNION ALL SELECT 150, i, '節.足りない箇所[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 1 FROM 行 WHERE 表 = '足りない'
  UNION ALL SELECT 180, i, '節.読んだ範囲.見出しの分け方[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '見出し';
INSERT INTO 外れ SELECT a, i, 1, 0, p || ': ' || CASE WHEN 必須 THEN '' ELSE '空の文字列か ' END || '指摘-<番号> の形でない: ' || 字 FROM 指摘欄
  WHERE t IS NOT NULL AND NOT (t = 'text' AND v = '' AND NOT 必須) AND NOT (t = 'text' AND v REGEXP '^指摘-\d+$');
INSERT INTO 外れ SELECT a, i, 1, 0, p || ': 節.業務の資料への指摘に無い番号: ' || v FROM 指摘欄, 指摘がある
  WHERE t = 'text' AND v REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(v, 4)));

-- 仮に決めた点
CREATE TABLE 仮番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '仮' AND json_type(o, '$."番号"') = 'integer';
INSERT INTO 外れ SELECT 130, i, 0, 0, '節.仮に決めた点[' || i || '].番号: 番号が重複している: 仮-' || 字(n) FROM 仮番号 a WHERE EXISTS (SELECT 1 FROM 仮番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 140, r.i, 0, 0, '節.仮に決めた点[' || r.i || '].識別: 識別が、テストベースのどこが読めなかったかから作った値 ' || (実.j ->> ('$."仮"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '仮' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."仮"[' || r.i || ']');
CREATE TABLE 仮参照 AS SELECT n.value AS n, r.i AS i, n.key AS k FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."仮の番号"') = 'array' THEN r.o -> '$."仮の番号"' ELSE '[]' END) n WHERE r.表 = '場面' AND r.組 AND n.type = 'integer';
INSERT INTO 外れ SELECT 145, i, k, 0, 'シナリオ.仮の番号: 節.仮に決めた点に無い番号: 仮-' || 字(n) FROM 仮参照 a WHERE n NOT IN (SELECT n FROM 仮番号)
  AND NOT EXISTS (SELECT 1 FROM 仮参照 b WHERE b.n = a.n AND (b.i, b.k) < (a.i, a.k));

-- 読んだ範囲の候補
CREATE TABLE 候番 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '候補' AND json_type(o, '$."番号"') = 'integer';
INSERT INTO 外れ SELECT 160, i, 0, 0, '節.読んだ範囲.候補[' || i || '].番号: 番号が重複している: 候補-' || 字(n) FROM 候番 a WHERE EXISTS (SELECT 1 FROM 候番 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 170, r.i, 0, 0, '節.読んだ範囲.候補[' || r.i || '].識別: 識別が、名前と出典から作った値 ' || (実.j ->> ('$."候補"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '候補' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."候補"[' || r.i || ']');

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 文, '', '', 1 FROM 外れ ORDER BY a, i, b, c;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身'), ('事実');
-- ■ ツールのフォルダを消す.sql
-- 書き出す.mjs の「ツールのフォルダを消す」の合否。消せるのは、このスキルの中の .tools と .npm-cache だけ。材料は {消すツール: [{道, 名, 親}], スキル, 区切り}(親とスキルは実体の道。ないときは null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 外れ(番, 道) AS
SELECT t.key, t.value ->> '$."道"' FROM ファイル f, json_each(f.中身, '$."消すツール"') t
WHERE f.名前 = '材料' AND (t.value ->> '$."名"' NOT IN ('.tools', '.npm-cache')
  OR (t.value ->> '$."親"' IS NOT NULL AND t.value ->> '$."親"' IS NOT f.中身 ->> '$."スキル"'
    AND instr(t.value ->> '$."親"', coalesce(f.中身 ->> '$."スキル"', 'null') || (f.中身 ->> '$."区切り"')) IS NOT 1));
CREATE VIEW 出す物(名前, 中身) AS
SELECT '理由', json_quote(iif(count(*) > 0, '消せるのは、このスキルの中の .tools と .npm-cache だけで、' || group_concat(道, '、' ORDER BY 番) || ' は消さない', NULL)) FROM 外れ;
-- ■ テストケース.sql
-- テストケースの JSON(結果入りを含む)の合否。形(references/テストケースの JSON の形.schema.json)に合うときだけ、形で書けない決まりを確かめる。何も書かない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs shared/まとめ.sql/テストケース.sql 元=<テストケースの JSON>。引用がファイルの行にあるかは、確かめる.mjs つながり で確かめる
-- JavaScript からは、judgeSync に 元、スキルのフォルダと、形も確かめるときは 元のパス(元の外れ を渡したときは、それを形の外れとする)を渡し、出す物の「行」(外れの文の配列)を受け取る
-- 終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '元';
-- HTMLを作る.mjs は、画面の定義の 2 つ上(scripts/shared)を スキルのフォルダ に入れるので、その 2 段を除く
CREATE TABLE 語 AS SELECT (分ける((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), '/scripts/shared$') ->> '$[0]') || '/references/' AS 参照, (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS 道;
CREATE TABLE 形 AS SELECT j.key AS n, j.value AS 文 FROM 語, json_each(CASE WHEN EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '元の外れ') THEN (SELECT 中身 FROM ファイル WHERE 名前 = '元の外れ')
  WHEN 道 IS NOT NULL AND EXISTS (SELECT 1 FROM d) THEN 形の外れ(参照 || 'テストケースの JSON の形.schema.json', 道) -> '$.lines' ELSE '[]' END) j;
-- 工程の章の表の 1 列目(見出しと区切りの 2 行を除く)。単体は表がない
CREATE TABLE 種類の行 AS SELECT key AS n, value AS l FROM d, 語, json_each(分ける(全文(参照 || 'テストの種類.md'), '\r?\n')) WHERE j ->> '$."工程"' IN ('結合', '総合');
CREATE TABLE 種 AS SELECT n, 刈る(分ける(l, '\|') ->> '$[1]') AS v FROM 種類の行, (SELECT min(n) AS 始 FROM 種類の行, d WHERE l = '## ' || (j ->> '$."工程"'))
  WHERE l LIKE '|%' AND n > 始 AND n < ifnull((SELECT min(n) FROM 種類の行 WHERE n > 始 AND l LIKE '## %'), 1e9) ORDER BY n LIMIT -1 OFFSET 2;
CREATE TABLE 外れ(a INTEGER, i INTEGER, b INTEGER, c INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, '(全体): オブジェクトでない' FROM d WHERE json_type(j) <> 'object';
-- 節の配列の行。組でない行は o を空の組にする(番号 i は配列の番号のまま)
CREATE TABLE 行 AS SELECT t.表, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, (SELECT 'ケース' AS 表, '$."テストケース"' AS p UNION ALL SELECT '指摘', '$."節"."テストベースへの指摘"' UNION ALL SELECT '網羅', '$."節"."網羅"' UNION ALL SELECT '追跡', '$."節"."トレーサビリティ"'
    UNION ALL SELECT '技法', '$."節"."テスト技法の選定"' UNION ALL SELECT '仮', '$."節"."仮に決めた点"' UNION ALL SELECT '足りない', '$."節"."足りない箇所"' UNION ALL SELECT '外', '$."節"."テストしない範囲"'
    UNION ALL SELECT '候補', '$."節"."読んだ範囲"."候補"' UNION ALL SELECT '見出し', '$."節"."見出しの分け方"' UNION ALL SELECT '追加', '$."節"."今回の状態"."追加したテストケース"') t,
  json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x WHERE json_type(d.j) = 'object';
INSERT INTO 行 SELECT '決まり', row_number() OVER (ORDER BY i) - 1, 1, o -> '$."決まり"' FROM 行 WHERE 表 = '追跡' AND json_type(o, '$."決まり"') = 'object' AND json_type(o, '$."決まり"."文"') = 'text';
CREATE INDEX 行の索引 ON 行(表, i);
-- 識別の値。同じ中身が 2 件以上あるときは、2 件目から出現の順の番号で分ける
CREATE TABLE 識 AS SELECT 表, i, 指紋(種, k, row_number() OVER (PARTITION BY 表, k ORDER BY i) - 1) AS v FROM (SELECT 行.表, i, column2 AS 種, 鍵(o, column3, '引用') AS k
  FROM 行 JOIN (VALUES ('ケース', 'テストケース', '対象,テスト観点,確かめること,テスト技法'), ('指摘', '指摘', 'ファイル,引用,種類'), ('仮', '仮', 'テストベースのどこが読めなかったか'), ('候補', '候補', '名前,出典'), ('決まり', '決まり', '文')) ON column1 = 行.表);
CREATE INDEX 識の索引 ON 識(表, i);
CREATE TABLE ID AS SELECT DISTINCT o ->> '$.ID' AS id FROM 行 WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text';
CREATE TABLE 指摘番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '指摘' AND json_type(o, '$."番号"') = 'integer';
CREATE TABLE 仮番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '仮' AND json_type(o, '$."番号"') = 'integer';
CREATE VIEW 指摘がある AS SELECT 1 AS x FROM d WHERE json_type(j, '$."節"."テストベースへの指摘"') = 'array';

-- テストケース
INSERT INTO 外れ SELECT 10, r.i, 1, 0, 'テストケース[' || r.i || '].テストの種類: ' || CASE WHEN json_type(r.o, '$."テストの種類"') IS NULL
    THEN (d.j ->> '$."工程"') || 'のテストケースは、この欄が必須。references/テストの種類.md の' || (d.j ->> '$."工程"') || 'の表の種類の名前を書く'
    ELSE 'references/テストの種類.md の' || (d.j ->> '$."工程"') || 'の表にない名前: ' || (r.o -> '$."テストの種類"') || '(' || ifnull((SELECT group_concat(v, '、' ORDER BY n) FROM 種), '') || ' のどれかを書く)' END
  FROM 行 r, d WHERE r.表 = 'ケース' AND r.組 AND j ->> '$."工程"' IN ('結合', '総合')
    AND (json_type(r.o, '$."テストの種類"') IS NOT 'text' OR (r.o ->> '$."テストの種類"') NOT IN (SELECT v FROM 種));
INSERT INTO 外れ SELECT 10, i, 2, 0, 'テストケース[' || i || '].ID: ID が重複している: ' || (o ->> '$.ID') FROM 行 r WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = 'ケース' AND x.i < r.i AND json_type(x.o, '$.ID') = 'text' AND x.o ->> '$.ID' = r.o ->> '$.ID');
INSERT INTO 外れ SELECT 10, i, 3, 0, 'テストケース[' || i || '].前提条件.開始する画面: URL と 仮の番号 の両方が空' FROM 行 WHERE 表 = 'ケース' AND 組
  AND CASE WHEN json_type(o, '$."前提条件"."開始する画面"."URL"') = 'text' THEN 空か(o ->> '$."前提条件"."開始する画面"."URL"') ELSE 0 END
  AND CASE WHEN json_type(o, '$."前提条件"."開始する画面"."仮の番号"') = 'array' THEN json_array_length(o, '$."前提条件"."開始する画面"."仮の番号"') ELSE 0 END = 0;
INSERT INTO 外れ SELECT 10, r.i, 4, 0, 'テストケース[' || r.i || '].手順: 空でない期待結果を持つ手順が 1 つもない' FROM 行 r WHERE r.表 = 'ケース' AND r.組 AND json_type(r.o, '$."手順"') = 'array' AND json_array_length(r.o, '$."手順"') > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(r.o, '$."手順"') s WHERE CASE WHEN s.type = 'object' THEN CASE WHEN json_type(s.value, '$."期待結果"') = 'text' THEN NOT 空か(s.value ->> '$."期待結果"') ELSE 0 END ELSE 0 END);
INSERT INTO 外れ SELECT 20, r.i, 0, 0, 'テストケース[' || r.i || '].識別: 識別が、対象とテスト観点と確かめることとテスト技法から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = 'ケース' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;
INSERT INTO 外れ SELECT 30, i, 0, 0, 'テストケース: 識別が重複している: ' || (o ->> '$."識別"') FROM 行 r WHERE 表 = 'ケース' AND json_type(o, '$."識別"') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = 'ケース' AND x.i < r.i AND json_type(x.o, '$."識別"') = 'text' AND x.o ->> '$."識別"' = r.o ->> '$."識別"');
-- 先に行うテストケース。同じ ID が 2 件あるときは後の件の値を使い、並びは初めの件の順
CREATE TABLE 先の元 AS SELECT o ->> '$.ID' AS id, min(i) AS 初, max(i) AS 後 FROM 行 WHERE 表 = 'ケース' AND json_type(o, '$.ID') = 'text' GROUP BY 1;
INSERT INTO 外れ SELECT 40, p.初, q.key, 0, 'テストケース ' || p.id || '.先に行うテストケース: 存在しない ID を指す: ' || q.value
  FROM 先の元 p JOIN 行 r ON r.表 = 'ケース' AND r.i = p.後, json_each(CASE WHEN json_type(r.o, '$."先に行うテストケース"') = 'array' THEN r.o -> '$."先に行うテストケース"' ELSE '[]' END) q
  WHERE q.type = 'text' AND q.value REGEXP '^TC-\d+$' AND q.value NOT IN (SELECT id FROM ID);
-- 循環。先を持つ件だけを深さ優先でたどる。待は後ろから取り出す積み重ね([ID, 来た道]。道が null の行は、たどり終えたことを示す)、済は ID ごとの 1(たどっている)と 2(終えた)
CREATE TABLE 先 AS SELECT p.id, p.初, (SELECT json_group_array(value ORDER BY key DESC) FROM json_each(r.o, '$."先に行うテストケース"') WHERE type = 'text') AS 次 FROM 先の元 p JOIN 行 r ON r.表 = 'ケース' AND r.i = p.後 WHERE json_type(r.o, '$."先に行うテストケース"') = 'array' AND json_array_length(r.o, '$."先に行うテストケース"') > 0;
CREATE INDEX 先の索引 ON 先(id);
INSERT INTO 外れ WITH RECURSIVE 歩(n, 待, 済, 輪, 印) AS (SELECT 0, (SELECT json_group_array(json_array(id, ' → ') ORDER BY 初 DESC) FROM 先), '{}', NULL, NULL
  UNION ALL SELECT n + 1, CASE WHEN 道.value IS NOT NULL AND 状.value IS NULL THEN (SELECT json_group_array(json(v) ORDER BY g, k) FROM (SELECT 0 AS g, key AS k, value AS v FROM json_each(json_remove(待, '$[#-1]')) UNION ALL SELECT 1, 0, json_array(x.value, NULL)
      UNION ALL SELECT 2, c.key, json_array(c.value, 道.value || x.value || ' → ') FROM 先, json_each(先.次) c WHERE 先.id = x.value AND c.value IN (SELECT id FROM 先))) ELSE json_remove(待, '$[#-1]') END,
    CASE WHEN 道.value IS NULL THEN json_set(済, '$."' || x.value || '"', 2) WHEN 状.value IS NULL THEN json_set(済, '$."' || x.value || '"', 1) ELSE 済 END, CASE WHEN 道.value IS NOT NULL AND 状.value = 1 THEN substr(道.value, instr(道.value, ' → ' || x.value || ' → ') + 3) || x.value END, x.value
  FROM 歩, json_each(json_array(待 ->> '$[#-1][0]')) x, json_each(json_array(待 ->> '$[#-1][1]')) 道, json_each(json_array(済 ->> ('$."' || x.value || '"'))) 状 WHERE 待 <> '[]')
  SELECT 50, n, 0, 0, 'テストケース ' || 印 || '.先に行うテストケース: 循環している: ' || 輪 FROM 歩 WHERE 輪 IS NOT NULL;
-- テストケースの ID を並べる欄
CREATE VIEW ID欄(a, i, b, c, p, v) AS
  SELECT 80, r.i, 0, x.key, '節.今回の状態.追加したテストケース', x.value FROM (SELECT 0 AS i) r, d, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."追加したテストケース"') = 'array' THEN d.j -> '$."節"."今回の状態"."追加したテストケース"' ELSE '[]' END) x WHERE x.type = 'text'
  UNION ALL SELECT 90, r.i, 1, x.key, '節.網羅[' || r.i || '].テストケース', x.value FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."テストケース"') = 'array' THEN r.o -> '$."テストケース"' ELSE '[]' END) x WHERE r.表 = '網羅' AND r.組 AND x.type = 'text'
  UNION ALL SELECT 100, r.i, 2, x.key, '節.トレーサビリティ[' || r.i || '].テストケース', x.value FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."テストケース"') = 'array' THEN r.o -> '$."テストケース"' ELSE '[]' END) x WHERE r.表 = '追跡' AND r.組 AND x.type = 'text';
INSERT INTO 外れ SELECT a, i, b, c, p || '[' || c || ']: 存在しないテストケースの ID: ' || v FROM ID欄 WHERE v NOT IN (SELECT id FROM ID);

-- テストベースへの指摘
INSERT INTO 外れ SELECT 60, i, 0, 0, '節.テストベースへの指摘[' || i || '].番号: 番号が重複している: ' || 字(n) FROM 指摘番号 a WHERE EXISTS (SELECT 1 FROM 指摘番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 60, r.i, 1, k.key, '節.テストベースへの指摘[' || r.i || '].' || k.value || ': 末尾が「。」でない' FROM 行 r, json_each('["問題","直し方の案","影響"]') k
  WHERE r.表 = '指摘' AND r.組 AND CASE WHEN json_type(r.o, '$."' || k.value || '"') = 'text' THEN 刈る(r.o ->> ('$."' || k.value || '"')) <> '' AND substr(刈る(r.o ->> ('$."' || k.value || '"')), -1) <> '。' ELSE 0 END;
INSERT INTO 外れ SELECT 70, r.i, 0, 0, '節.テストベースへの指摘[' || r.i || '].識別: 識別が、ファイルと引用と種類から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '指摘' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;
-- 今回の状態
INSERT INTO 外れ SELECT 75, k.key, x.key, 0, '節.今回の状態.' || k.value || '[' || x.key || ']: 節.テストベースへの指摘に無い番号: ' || x.value
  FROM d, 指摘がある, json_each('["増えた指摘","残った指摘","この工程に影響のある指摘"]') k, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."' || k.value || '"') = 'array' THEN d.j -> ('$."節"."今回の状態"."' || k.value || '"') ELSE '[]' END) x
  WHERE x.type = 'text' AND x.value REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value, 4)));
INSERT INTO 外れ SELECT 85, x.key, 0, 0, '節.今回の状態.中身が変わったテストケース[' || x.key || '].ID: 存在しないテストケースの ID: ' || (x.value ->> '$.ID')
  FROM d, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."中身が変わったテストケース"') = 'array' THEN d.j -> '$."節"."今回の状態"."中身が変わったテストケース"' ELSE '[]' END) x
  WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$.ID') = 'text' AND (x.value ->> '$.ID') NOT IN (SELECT id FROM ID) ELSE 0 END;
INSERT INTO 外れ SELECT 86, x.key, 0, 0, '節.今回の状態.指摘の状態[' || x.key || '].番号: 節.テストベースへの指摘に無い番号: ' || (x.value ->> '$."番号"')
  FROM d, 指摘がある, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."指摘の状態"') = 'array' THEN d.j -> '$."節"."今回の状態"."指摘の状態"' ELSE '[]' END) x
  WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$."番号"') = 'text' AND (x.value ->> '$."状態"') IS NOT 'なくなった' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value ->> '$."番号"', 4))) ELSE 0 END;

-- 網羅
CREATE TABLE 網 AS SELECT i, o ->> '$."網羅"' AS m, CASE WHEN json_type(o, '$."テストケース"') = 'array' THEN json_array_length(o, '$."テストケース"') > 0 ELSE 0 END AS 有,
  CASE WHEN json_type(o, '$."確かめていない理由"') = 'text' THEN 空か(o ->> '$."確かめていない理由"') ELSE 1 END AS 理空 FROM 行 WHERE 表 = '網羅' AND 組;
INSERT INTO 外れ SELECT 90, i, 2, 0, '節.網羅[' || i || ']: 網羅が ○ なのに、テストケースが空' FROM 網 WHERE m = '○' AND NOT 有;
INSERT INTO 外れ SELECT 90, i, 3, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が ○ のとき、空でない値は外れ' FROM 網 WHERE m = '○' AND NOT 理空;
INSERT INTO 外れ SELECT 90, i, 2, 0, '節.網羅[' || i || ']: 網羅が × なのに、テストケースが空でない' FROM 網 WHERE m = '×' AND 有;
INSERT INTO 外れ SELECT 90, i, 3, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が × のとき、空の値は外れ' FROM 網 WHERE m = '×' AND 理空;

-- トレーサビリティ
INSERT INTO 外れ SELECT 100, i, 1, 0, '節.トレーサビリティ[' || i || '].終了行: 開始行より小さい' FROM 行 WHERE 表 = '追跡' AND 組 AND json_type(o, '$."開始行"') = 'integer' AND json_type(o, '$."終了行"') = 'integer' AND (o ->> '$."終了行"') < (o ->> '$."開始行"');
CREATE TABLE 追 AS SELECT i, o ->> '$."扱い"' AS h, json_type(o, '$."決まり"') IS 'object' AS 決,
  CASE WHEN json_type(o, '$."挙げた人"') = 'text' THEN 空か(o ->> '$."挙げた人"') ELSE 1 END AS 人空,
  CASE WHEN json_type(o, '$."原文"') = 'text' THEN 空か(o ->> '$."原文"') ELSE 1 END AS 原空,
  CASE WHEN json_type(o, '$."期待結果の導き方か理由"') = 'text' THEN 空か(o ->> '$."期待結果の導き方か理由"') ELSE 1 END AS 理空,
  CASE WHEN json_type(o, '$."テストケース"') = 'array' THEN json_array_length(o, '$."テストケース"') > 0 ELSE 0 END AS 有 FROM 行 WHERE 表 = '追跡' AND 組;
CREATE VIEW 扱い AS SELECT value AS h FROM json_each('["見出し","空の行","決まりを挙げた","決まりを含まない","テストケースにしていない候補","別の工程で扱う(単体)","別の工程で扱う(結合)","別の工程で扱う(総合)","候補の外"]');
INSERT INTO 外れ SELECT 100, i, 3, 1, '節.トレーサビリティ[' || i || '].決まり: 扱いが 決まりを挙げた のとき、null は外れ' FROM 追 WHERE h = '決まりを挙げた' AND NOT 決;
INSERT INTO 外れ SELECT 100, i, 3, 2, '節.トレーサビリティ[' || i || '].挙げた人: 扱いが 決まりを挙げた のとき、空の値は外れ' FROM 追 WHERE h = '決まりを挙げた' AND 人空;
INSERT INTO 外れ SELECT 100, i, 3, 3, '節.トレーサビリティ[' || i || '].原文: 扱いが 決まりを挙げた のとき、空の値は外れ' FROM 追 WHERE h = '決まりを挙げた' AND 原空;
INSERT INTO 外れ SELECT 100, i, 3, 4, '節.トレーサビリティ[' || i || '].期待結果の導き方か理由: 扱いが 決まりを挙げた のとき、空の値は外れ' FROM 追 WHERE h = '決まりを挙げた' AND 理空;
INSERT INTO 外れ SELECT 100, i, 3, 1, '節.トレーサビリティ[' || i || ']: 決まりと挙げた人は、両方を書くか両方を空にする' FROM 追 WHERE h = '参照の見出しの決まり(候補の外)' AND (json_type((SELECT o FROM 行 r WHERE r.表 = '追跡' AND r.i = 追.i), '$."決まり"') IS 'null' OR NOT 決) IS NOT 人空;
INSERT INTO 外れ SELECT 100, i, 3, 2, '節.トレーサビリティ[' || i || '].テストケース: 扱いが 参照の見出しの決まり(候補の外) のとき、空でない値は外れ' FROM 追 WHERE h = '参照の見出しの決まり(候補の外)' AND 有;
INSERT INTO 外れ SELECT 100, i, 3, 3, '節.トレーサビリティ[' || i || '].期待結果の導き方か理由: 空の値' FROM 追 WHERE h = '参照の見出しの決まり(候補の外)' AND 理空;
INSERT INTO 外れ SELECT 100, i, 3, 1, '節.トレーサビリティ[' || i || '].決まり: 扱いが ' || h || ' のとき、null でない値は外れ' FROM 追 WHERE h <> '決まりを挙げた' AND h IN (SELECT h FROM 扱い) AND 決;
INSERT INTO 外れ SELECT 100, i, 3, 2, '節.トレーサビリティ[' || i || '].挙げた人: 扱いが ' || h || ' のとき、空でない値は外れ' FROM 追 WHERE h <> '決まりを挙げた' AND h IN (SELECT h FROM 扱い) AND NOT 人空;
INSERT INTO 外れ SELECT 100, i, 3, 3, '節.トレーサビリティ[' || i || '].テストケース: 扱いが ' || h || ' のとき、空でない値は外れ' FROM 追 WHERE h <> '決まりを挙げた' AND h IN (SELECT h FROM 扱い) AND 有;
INSERT INTO 外れ SELECT 100, i, 3, 4, '節.トレーサビリティ[' || i || '].期待結果の導き方か理由: 扱いが ' || h || ' のとき、空の値は外れ' FROM 追 WHERE h NOT IN ('決まりを挙げた', '見出し', '空の行') AND h IN (SELECT h FROM 扱い) AND 理空;
INSERT INTO 外れ SELECT 110, r.i, 0, 0, '節.トレーサビリティ.決まり: ' || 表示(r.o -> '$."番号"') || ' の識別が、文から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '決まり' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;

-- 指摘を 1 つ指す欄
CREATE VIEW 指摘欄(a, i, b, p, t, v, 字, 必須) AS
  SELECT 120, r.i, k.key, '節.テスト技法の選定[' || r.i || '].技法.' || k.value || '.指摘', json_type(r.o, '$."技法"."' || k.value || '"."指摘"'), r.o ->> ('$."技法"."' || k.value || '"."指摘"'), r.o -> ('$."技法"."' || k.value || '"."指摘"'), 1
    FROM 行 r, json_each('["境界値分析","同値分割法","デシジョンテーブルテスト","状態遷移テスト","直交表","シナリオテスト"]') k WHERE r.表 = '技法' AND r.o ->> ('$."技法"."' || k.value || '"."判定"') = '使えなかった'
  UNION ALL SELECT 130, i, 0, '節.仮に決めた点[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '仮' AND 組
  UNION ALL SELECT 150, i, 0, '節.足りない箇所[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 1 FROM 行 WHERE 表 = '足りない'
  UNION ALL SELECT 190, i, 0, '節.見出しの分け方[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '見出し';
INSERT INTO 外れ SELECT a, i, b, 0, p || ': ' || CASE WHEN 必須 THEN '' ELSE '空の文字列か ' END || '指摘-<番号> の形でない: ' || 字 FROM 指摘欄
  WHERE t IS NOT NULL AND NOT (t = 'text' AND v = '' AND NOT 必須) AND NOT (t = 'text' AND v REGEXP '^指摘-\d+$');
INSERT INTO 外れ SELECT a, i, b, 0, p || ': 節.テストベースへの指摘に無い番号: ' || v FROM 指摘欄, 指摘がある
  WHERE t = 'text' AND v REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(v, 4)));
INSERT INTO 外れ SELECT 120, r.i, k.key, 1, '節.テスト技法の選定[' || r.i || '].技法.' || k.value || '.指摘: 判定が ' || 表示(r.o -> ('$."技法"."' || k.value || '"."判定"')) || ' のとき、空の文字列でない値は外れ'
  FROM 行 r, json_each('["境界値分析","同値分割法","デシジョンテーブルテスト","状態遷移テスト","直交表","シナリオテスト"]') k WHERE r.表 = '技法'
    AND ifnull(r.o ->> ('$."技法"."' || k.value || '"."判定"'), '') NOT IN ('', 0, '使えなかった')
    AND NOT (json_type(r.o, '$."技法"."' || k.value || '"."指摘"') IS 'text' AND r.o ->> ('$."技法"."' || k.value || '"."指摘"') = '');

-- 仮に決めた点
INSERT INTO 外れ SELECT 130, i, -1, 0, '節.仮に決めた点[' || i || '].番号: 番号が重複している: 仮-' || 字(n) FROM 仮番号 a WHERE EXISTS (SELECT 1 FROM 仮番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 140, r.i, 0, 0, '節.仮に決めた点[' || r.i || '].識別: 識別が、テストベースのどこが読めなかったかから作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '仮' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;
CREATE TABLE 仮参照 AS SELECT n.value AS n, r.i AS i, t.key AS t, n.key AS k FROM 行 r, json_each('["実施する利用者","開始する画面","事前のデータ"]') t,
  json_each(CASE WHEN json_type(r.o, '$."前提条件"."' || t.value || '"."仮の番号"') = 'array' THEN r.o -> ('$."前提条件"."' || t.value || '"."仮の番号"') ELSE '[]' END) n WHERE r.表 = 'ケース' AND r.組 AND n.type = 'integer';
INSERT INTO 外れ SELECT 145, i, t, k, 'テストケース.前提条件.仮の番号: 節.仮に決めた点に無い番号: 仮-' || 字(n) FROM 仮参照 a WHERE n NOT IN (SELECT n FROM 仮番号)
  AND NOT EXISTS (SELECT 1 FROM 仮参照 b WHERE b.n = a.n AND (b.i, b.t, b.k) < (a.i, a.t, a.k));
-- テストしない範囲
INSERT INTO 外れ SELECT 160, k.key, 0, 0, '節.テストしない範囲: 決まった行がない: ' || k.value FROM d, json_each('["ホワイトボックステスト","経験ベースの技法","受け入れテスト","移行と業務(運用など)の領域","システム統合テスト(結合に仮に置いた)"]') k
  WHERE json_type(d.j) = 'object' AND NOT EXISTS (SELECT 1 FROM 行 WHERE 表 = '外' AND json_type(o, '$."範囲の外と決めたもの"') = 'text' AND o ->> '$."範囲の外と決めたもの"' = k.value);
-- 読んだ範囲の候補
CREATE TABLE 候番 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '候補' AND json_type(o, '$."番号"') = 'integer';
INSERT INTO 外れ SELECT 170, i, 0, 0, '節.読んだ範囲.候補[' || i || '].番号: 番号が重複している: 候補-' || 字(n) FROM 候番 a WHERE EXISTS (SELECT 1 FROM 候番 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 180, r.i, 0, 0, '節.読んだ範囲.候補[' || r.i || '].識別: 識別が、名前と出典から作った値 ' || 識.v || ' と違う'
  FROM 行 r JOIN 識 USING (表, i) WHERE r.表 = '候補' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' <> 識.v;

INSERT INTO 外れ SELECT -1, 0, 0, 0, 'スキルの references/テストの種類.md を読めない' FROM d, 語 WHERE j ->> '$."工程"' IN ('結合', '総合') AND 全文(参照 || 'テストの種類.md') IS NULL;
CREATE TABLE 行の文 AS SELECT n, 文 FROM 形 UNION ALL SELECT row_number() OVER (ORDER BY a, i, b, c), 文 FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 形);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が、元=<テストケースの JSON のパス> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM (SELECT 1) WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り' UNION ALL SELECT 1 FROM d)
  UNION ALL SELECT '元', 道 || ' を JSON として読めない(' || (SELECT 値 FROM 値 WHERE 名前 = '元の誤り') || ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 語 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り')
  UNION ALL SELECT '元', 'テストケースの JSON の形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY n), '上の行の箇所を直してから、もう一度実行する', 1 FROM 行の文 HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || 道) FROM 語 UNION ALL SELECT '行', (SELECT json_group_array(文 ORDER BY n) FROM 行の文);
CREATE TABLE 要る入力(名前 TEXT);
-- ■ ファイルがある.sql
-- 使い方: node 確かめる.mjs まとめ.sql/ファイルがある.sql ファイル:=<確かめるファイルのパス>
-- check-file-exists.mjs の置き換え(setting-up-e2e-test-data と setting-up-e2e-test-harness で同じ)。入力: ファイル:=<パス>。ファイルは開かない
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'ファイルのパスがない', 'ファイル:=<ファイルのパス> を渡す', 2 WHERE ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ファイル'), '') = ''
  UNION ALL SELECT 値, 'ない', 'パスを確かめる', 1 FROM 値 WHERE 名前 = 'ファイル' AND 値 <> '' AND NOT 在るか(値);
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('ファイル');
-- ■ 下書き.sql
-- 準備情報の下書きの確かめ。決まり/順に動かす.json の行 check-preparation-draft が、組み立ての前(1 回目)と後(2 回目)の 2 回、書き出す.mjs で読む
-- 1 回目: 下書き=<JSON> と e2e:=<e2e のフォルダ>(secrets/users.env の役割の一覧を読む)。アカウント.roles を書き直す。環境.shape.shape が「許す文がない」のときは、JSON を出して 3 で終わる(呼ぶ側が 0 にする)
-- 2 回目: 下書き=<書き直した JSON> 控え=<警告を控える JSON> と、build-preparation-info.mjs の終了コードと出力。比べた結果と警告の JSON を出す
-- 先に: ../決まり/まとめ.sql/秘密.sql
CREATE TABLE 要る入力(名前 TEXT);
-- secrets/users.env の役割の一覧。ファイルがないか読めないときは NULL(読めないことは、ほかの確かめが知らせる)
CREATE TABLE 役の事実 AS SELECT iif((SELECT 在 FROM 秘_文書 WHERE n = 0) AND NOT EXISTS (SELECT 1 FROM 秘_誤り WHERE 符号 IS NOT NULL), (SELECT j -> '$.roles' FROM 秘_結果)) AS roles;
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段') AS 段, (SELECT 値 FROM 値 WHERE 名前 = '下書きのパス') AS 下書き, (SELECT 値 FROM 値 WHERE 名前 = '控えのパス') AS 控え,
  (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = '終了') AS 終了,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '起動の失敗'), '') AS 起動の失敗;
CREATE VIEW d AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '下書き') AS j;
CREATE VIEW 形の値 AS SELECT j -> '$.categories.環境.shape.shape.value' AS j2, j ->> '$.categories.環境.shape.shape.value' AS x,
  j -> '$.categories.環境.shape.runningUrl.value' AS url, json_type(j, '$.categories.環境.shape.runningUrl.value') AS t FROM d;
CREATE VIEW 許さない AS SELECT 1 AS x FROM 形の値 WHERE x = '許す文がない';

-- 役割の一覧(アカウント.roles)。事実の役割がないか、アカウントがオブジェクトでないときは、書き直さず、警告も足さない
CREATE VIEW 対象 AS SELECT 1 AS x FROM d, 役の事実 WHERE roles IS NOT NULL AND json_type(d.j, '$.categories.アカウント') IN ('object', 'array') AND NOT EXISTS (SELECT 1 FROM 許さない);
CREATE VIEW 役割 AS SELECT x.key AS n, x.value AS 名 FROM 役の事実, json_each(roles) x WHERE EXISTS (SELECT 1 FROM 対象);
CREATE VIEW 行 AS SELECT x.key AS i, x.type AS 組, x.value AS 値, CASE WHEN x.type = 'object' AND json_type(x.value, '$.name') = 'text' THEN x.value ->> '$.name' END AS 名,
    CASE WHEN x.type = 'object' AND json_type(x.value, '$.description') = 'text' THEN x.value ->> '$.description' ELSE '' END AS 仕事
  FROM d, json_each(CASE WHEN json_type(d.j, '$.categories.アカウント.roles') = 'array' THEN d.j -> '$.categories.アカウント.roles' ELSE '[]' END) x WHERE EXISTS (SELECT 1 FROM 対象);
CREATE VIEW 足りない AS SELECT n, 名 FROM 役割 r WHERE NOT EXISTS (SELECT 1 FROM 行 WHERE 行.名 = r.名);
CREATE VIEW 並べた行 AS SELECT r.n, json_set((SELECT 値 FROM 行 WHERE 行.名 = r.名 ORDER BY i LIMIT 1), '$.id', 'role-' || (r.n + 1)) AS 値 FROM 役割 r;
CREATE VIEW 並べた AS SELECT json_group_array(json(値) ORDER BY n) AS j FROM 並べた行;
CREATE VIEW 書き直す AS SELECT json_set(d.j, '$.categories.アカウント.roles', json((SELECT j FROM 並べた))) AS j FROM d
  WHERE (SELECT 段 FROM v) = '1' AND EXISTS (SELECT 1 FROM 対象) AND NOT EXISTS (SELECT 1 FROM 足りない)
    AND (SELECT j FROM 並べた) IS NOT CASE WHEN json_type(d.j, '$.categories.アカウント.roles') = 'array' THEN json(d.j -> '$.categories.アカウント.roles') ELSE '[]' END;

-- 2 回目。できる仕事が「リポジトリに書かれていない」役割の名前を、アプリのリポジトリ(e2e の 1 つ上)のファイルから探す
CREATE VIEW 未記入 AS SELECT r.n, r.名 FROM 役割 r WHERE 刈る(ifnull((SELECT 仕事 FROM 行 WHERE 行.名 = r.名 ORDER BY i LIMIT 1), '')) = 'リポジトリに書かれていない';
CREATE TABLE 探した AS SELECT CASE WHEN (SELECT 段 FROM v) = '2' AND EXISTS (SELECT 1 FROM 未記入) THEN
    探す(親(解く((SELECT e2e FROM v))), (SELECT json_group_array(名 ORDER BY n) FROM 未記入),
      json_object('除くフォルダ', json_array('.git', 'node_modules', 'e2e', '.claude', '.tools', '.npm-cache'),
        -- パスワードのことを書いたファイルと、秘密を持つ名前のファイルは読まない
        '除くファイル', '^\.env|\.pgpass$', '中身で除く', 'パスワード|password', '上限', 10000000, '件数', 5))
    ELSE '{}' END AS j;
CREATE VIEW 当たり AS SELECT u.n, u.名, (SELECT x.value FROM 探した, json_each(探した.j) x WHERE x.key = u.名) AS 所 FROM 未記入 u;
CREATE VIEW 出力 AS SELECT x.key AS i, x.value AS t FROM 値, json_each(分ける(値.値, '\n')) x WHERE 値.名前 = '出力' AND x.value <> '';
CREATE VIEW 失敗 AS SELECT x.key AS i, x.value AS t FROM 値, json_each(分ける(値.値, '\n')) x WHERE 値.名前 = '失敗' AND x.value <> '';
CREATE VIEW 警告 AS SELECT 0 AS o, i AS p, t FROM 出力 WHERE substr(t, 1, 3) = '警告:'
  UNION ALL SELECT 1, n, '警告: 役割「' || 名 || '」の できる仕事が「リポジトリに書かれていない」だが、アプリのファイルに役割の名前がある(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(所)) || ')'
    FROM 当たり WHERE json_array_length(所) > 0;
CREATE VIEW 比べた AS SELECT i, json_object('state', substr(t, 1, 2), 'path', substr(t, 5)) AS j FROM 出力 WHERE substr(t, 1, 4) IN ('同じ: ', '違う: ') OR substr(t, 1, 4) = 'ない: ';
CREATE VIEW 前 AS SELECT x.value AS t FROM ファイル f, json_each(CASE WHEN json_type(f.中身) = 'array' THEN f.中身 ELSE '[]' END) x WHERE f.名前 = '控え';
CREATE VIEW 控えの状態 AS SELECT 在るか(控え) AS 在る,
  EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '控え') AND ifnull((SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '控えの外れ'), 1) = 0 AS ok FROM v;
CREATE VIEW 組立 AS SELECT 終了 AS s FROM v WHERE 段 = '2';

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '下書き', '準備情報の下書きの アカウント.roles に、secrets/users.env の役割の行がない(' || group_concat(名, '、' ORDER BY n) || ')。',
    '決まり/まとめ.sql/check-users-env.sql の出力の roles のすべてを、役割の名前、できる仕事、根拠を持つ 1 行ずつにして、下書きの アカウント.roles に追加してから、もう一度依頼する。', 1 FROM 足りない HAVING count(*) > 0
  UNION ALL SELECT '下書き', '準備情報の下書きが、形(references/準備情報.schema.json)に合わない(' || ifnull((SELECT group_concat(t, '、' ORDER BY i) FROM 失敗), '') || ')。',
    '出力の行が指す欄の値を決める材料(アプリの文書とコード)を確かめてから、もう一度依頼する。', 1 FROM 組立 WHERE s = '1'
  UNION ALL SELECT '下書き', 'build-preparation-info.mjs を実行できない(' || coalesce((SELECT t FROM 失敗 ORDER BY i LIMIT 1), nullif((SELECT 起動の失敗 FROM v), ''), '出力なし') || ')。',
    'スキルのフォルダに ../共通/scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。', 2 FROM 組立 WHERE s NOT IN ('0', '1')
  UNION ALL SELECT '控え', (SELECT 控え FROM v) || ' が、警告の行の配列の JSON でない。', (SELECT 控え FROM v) || ' を消してから、もう一度実行する。', 2
    FROM 組立, 控えの状態 WHERE s = '0' AND 在る AND NOT ok AND EXISTS (SELECT 1 FROM 警告)
  -- 控えを初めて書く先のフォルダがないときは、移す前と同じく書けないとして 1(書き出す はフォルダを作るので、先に止める)
  UNION ALL SELECT '控え', (SELECT 控え FROM v) || ' を書けない。', 'フォルダの権限を確かめてから、もう一度実行する。', 1
    FROM 組立, 控えの状態 WHERE s = '0' AND NOT 在る AND EXISTS (SELECT 1 FROM 警告) AND (SELECT 控え FROM v) LIKE '/%' AND NOT 在るか(rtrim((SELECT 控え FROM v), replace((SELECT 控え FROM v), '/', '')));

-- 5: 警告を初めて出した。6: 前の回の警告がすべて同じ字で残り、増えも減りもしない(直しても進まなかった)
CREATE VIEW 終わり AS SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM 警告) THEN 0
    WHEN NOT 在る THEN 5
    WHEN (SELECT count(*) FROM 前) = (SELECT count(*) FROM 警告) AND NOT EXISTS (SELECT 1 FROM 前 WHERE t NOT IN (SELECT t FROM 警告)) THEN 6
    ELSE 0 END AS x FROM 控えの状態;
CREATE VIEW 警告の配列 AS SELECT json_group_array(t ORDER BY o, p) AS j FROM 警告;
CREATE VIEW 出す物(名前, 中身) AS
  -- 下書きと控えを書けないときは、移す前と同じ終了コード 1
  SELECT '書けない', json_object('理由', '{先} を書けない。', '次', 'フォルダの権限を確かめてから、もう一度実行する。', '終了', 1)
  UNION ALL SELECT '書く', CASE
    WHEN EXISTS (SELECT 1 FROM 書き直す) THEN (SELECT json_array(json_object('先', (SELECT 下書き FROM v), 'json', json(j))) FROM 書き直す)
    WHEN (SELECT 段 FROM v) = '2' AND (SELECT x FROM 終わり) = 5 THEN json_array(json_object('先', (SELECT 控え FROM v), 'json', json((SELECT j FROM 警告の配列))))
    ELSE '[]' END
  UNION ALL SELECT '表示', CASE
    WHEN (SELECT 段 FROM v) = '1' THEN CASE WHEN EXISTS (SELECT 1 FROM 許さない) THEN (SELECT json_array(json_object('compared', json('[]'), 'warnings', json('[]'), 'shape', '許す文がない',
        'runningUrl', CASE WHEN ifnull(t, 'null') = 'null' THEN 'なし' ELSE json(url) END)) FROM 形の値) ELSE '[]' END
    ELSE json_array(json_object('compared', json((SELECT json_group_array(json(j) ORDER BY i) FROM 比べた)), 'warnings', json((SELECT j FROM 警告の配列)),
        'shape', json(ifnull((SELECT j2 FROM 形の値), 'null')))) END
  UNION ALL SELECT '終了', CASE WHEN (SELECT 段 FROM v) = '2' THEN (SELECT x FROM 終わり) WHEN EXISTS (SELECT 1 FROM 許さない) THEN 3 ELSE 0 END;
-- ■ 仕分け.sql
-- 仕分け.json の合否。使い方: node ../共通/scripts/shared/書き出す.mjs shared/まとめ.sql/仕分け.sql 元=<仕分け.json>。何も書かない。終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)。e2e-facts.mjs は、出す物の「行」(外れの文の配列)を読む
CREATE TABLE 定 AS SELECT '行' AS 行, '{"列":["ID","落ちた実行","分類","原因","4 点の点検","判定(はいの数/人数)","根拠","直したファイル","直したか","変える前の確かめる文","変えた後の確かめる文"]}' AS j;
CREATE TABLE 全 AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '元';
CREATE TABLE 頭 AS SELECT e.key AS k, e.type AS t, e.value AS v, 全.j -> e.fullkey AS 字 FROM 全, json_each(CASE WHEN 全.t = 'object' THEN 全.j ELSE '{}' END) e;
CREATE TABLE 行 AS SELECT x.key AS i, x.type AS t, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS r FROM 頭, 定, json_each(CASE WHEN 頭.t = 'array' THEN 頭.v ELSE '[]' END) x WHERE 頭.k = 定.行;
CREATE TABLE 欄 AS SELECT 行.i, e.key AS k, e.type AS t, e.value AS v, 行.r -> e.fullkey AS 字 FROM 行, json_each(行.r) e;
CREATE TABLE 列 AS SELECT c.key AS o, c.value AS c FROM 定, json_each(定.j, '$.列') c;
CREATE VIEW 種類 AS SELECT c.key AS o, c.value AS v, c.key < 3 AS 直す FROM json_each('["コードの誤り","準備の不足","時々落ちる","アプリの不具合","保留(テストケースの修正の提案)","保留(設計書への質問)"]') c;
CREATE VIEW 段 AS SELECT value AS v FROM json_each('["単体","結合","総合"]');
CREATE VIEW 外れ(a, i, b, c, 文) AS
  SELECT 0, 0, 0, 0, '仕分けがオブジェクトでない' FROM 全 WHERE t <> 'object'
  UNION ALL SELECT 1, 0, n.o, 0, n.k || ': 欄がない' FROM 全, (SELECT 0 AS o, '工程' AS k UNION ALL SELECT 1, 行 FROM 定) n WHERE 全.t = 'object' AND n.k NOT IN (SELECT k FROM 頭)
  UNION ALL SELECT 2, 0, 頭.rowid, 0, k || ': 決まった欄の外の欄' FROM 頭, 定 WHERE k <> '工程' AND k <> 定.行
  UNION ALL SELECT 3, 0, 0, 0, '工程: 決まった値(単体、結合、総合)の外: ' || 字 FROM 頭 WHERE k = '工程' AND (t <> 'text' OR v NOT IN (SELECT v FROM 段))
  UNION ALL SELECT 4, 0, 0, 0, k || ': 配列でない' FROM 頭, 定 WHERE k = 定.行 AND t <> 'array'
  UNION ALL SELECT 5, i, x, y, 定.行 || '[' || i || ']' || 文 FROM 定, (
    SELECT i, 0 AS x, 0 AS y, ': オブジェクトでない' AS 文 FROM 行 WHERE t <> 'object'
    UNION ALL SELECT 行.i, 1, 列.o, '.' || 列.c || ': 欄がない' FROM 行, 列 WHERE 行.t = 'object' AND NOT EXISTS (SELECT 1 FROM 欄 f WHERE f.i = 行.i AND f.k = 列.c)
    UNION ALL SELECT f.i, 1, 列.o, '.' || 列.c || ': 空の値か文字列でない' FROM 欄 f JOIN 列 ON f.k = 列.c WHERE f.t <> 'text' OR 空か(f.v)
    UNION ALL SELECT i, 2, 欄.rowid, '.' || k || ': 決まった欄の外の欄' FROM 欄 WHERE k NOT IN (SELECT c FROM 列)
    UNION ALL SELECT i, 3, 0, '.ID: 形が TC-<番号> でない: ' || 字 FROM 欄 WHERE k = 'ID' AND t = 'text' AND NOT v REGEXP '^TC-[0-9]+$'
    UNION ALL SELECT i, 4, 0, '.分類: 決まった値(' || (SELECT group_concat(v, '、' ORDER BY o) FROM 種類) || ')の外: ' || 字 FROM 欄 WHERE k = '分類' AND t = 'text' AND v <> '' AND v NOT IN (SELECT v FROM 種類)
    UNION ALL SELECT a.i, 5, 0, '.直したか: 分類が ' || a.v || ' なので「' || CASE WHEN s.直す THEN 'はい' ELSE '不要' END || '」のはずが ' || d.字 FROM 欄 a JOIN 種類 s ON a.v = s.v JOIN 欄 d ON d.i = a.i AND d.k = '直したか' WHERE a.k = '分類' AND a.t = 'text' AND d.t = 'text' AND d.v <> CASE WHEN s.直す THEN 'はい' ELSE '不要' END
    UNION ALL SELECT i, 6, 0, '.4 点の点検: 決まった形の外: ' || 字 FROM 欄 WHERE k = '4 点の点検' AND t = 'text' AND v <> '' AND v <> 'なし' AND NOT v REGEXP '^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$'
    UNION ALL SELECT i, 7, 0, '.判定(はいの数/人数): 「なし」か「<はいの数>/<人数>」の形の外: ' || 字 FROM 欄 WHERE k = '判定(はいの数/人数)' AND t = 'text' AND v <> '' AND v <> 'なし'
      AND NOT (v REGEXP '^[0-9]+/[0-9]+$' AND CAST(substr(v, 1, instr(v, '/') - 1) AS REAL) <= CAST(substr(v, instr(v, '/') + 1) AS REAL))
  );
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が、元=<仕分け.json のパス> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM (SELECT 1) WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り' UNION ALL SELECT 1 FROM 全)
  UNION ALL SELECT '元', (SELECT 値 FROM 値 WHERE 名前 = '元のパス') || ' を JSON として読めない(' || 値 || ')', 'パスと、JSON の書き方を確かめて、もう一度実行する', 1 FROM 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT '元', '仕分けの形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY a, i, b, c), '上の行の箇所を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || (SELECT 値 FROM 値 WHERE 名前 = '元のパス')) UNION ALL SELECT '行', (SELECT json_group_array(文 ORDER BY a, i, b, c) FROM 外れ);
CREATE TABLE 要る入力(名前 TEXT);
-- ■ 写真の判定.sql
-- 写真の判定の合否と、画面の記録で決まる判定の置き換え。確かめる.mjs で流す。入力は 判定、一覧、案(置き換えだけのときは、案はなくてよい)
-- 外れの 1 行は「場所 || 理由 || '。直し方: ' || 直し方」
CREATE TABLE 写 AS SELECT (s.value ->> '画面のパス') || '(幅 ' || (s.value ->> '幅') || ')' AS 所, s.key AS k, s.value AS v FROM ファイル f, json_each(f.中身, '$.画面') s WHERE f.名前 = '一覧';
CREATE TABLE 後あり AS SELECT 所, k FROM 写 WHERE ifnull(v ->> '後の写真', '') <> '';
CREATE TABLE 写の最後 AS SELECT * FROM 写 w WHERE k = (SELECT max(k) FROM 写 x WHERE x.所 = w.所);
CREATE TABLE 判 AS SELECT j.key AS i, (j.value ->> '画面のパス') || '(幅 ' || (j.value ->> '幅') || ')' AS 所, j.value ->> '判定' AS 判定, j.value -> '指摘の番号' AS 番号, j.value AS v FROM ファイル f, json_each(f.中身, '$.判定') j WHERE f.名前 = '判定';
CREATE TABLE 直した AS SELECT DISTINCT x.value ->> 'number' AS n FROM ファイル f, json_each(f.中身, '$.files') d, json_each(d.value, '$.fixes') x WHERE f.名前 = '案' AND d.value ->> 'status' = '書く';
CREATE TABLE 指した AS SELECT b.i, x.key AS k, x.value AS n FROM 判 b, json_each(b.番号) x;
CREATE VIEW 除く AS SELECT n.value AS n FROM ファイル f, json_each(f.中身, '$.写真で確かめない番号') n WHERE f.名前 = '一覧';
-- 直しが画面に出ていないときと、写真が 2 回の撮影で違うときは、写真を見た判定を、直しの結果として使えないので「決まらない」に置き換える
CREATE VIEW 書換 AS SELECT b.i, b.v, CASE
   WHEN ifnull(s.v ->> '後の写真', '') = '' THEN NULL
   WHEN (SELECT f.中身 ->> '反映されていない疑い' FROM ファイル f WHERE f.名前 = '一覧') THEN '直す前と直したあとで変わった画面がなく、直しが画面に反映されていない疑いがある'
   WHEN s.v ->> '幅の結果' = '比べられない' THEN s.v ->> '比べられない理由'
   WHEN b.判定 = '崩れている' AND s.v ->> '画面の結果' = '変わらない' THEN '直す前と直したあとの写真が同じで、直しが画面に出ていない' END AS 理由
  FROM 判 b LEFT JOIN 写の最後 s USING (所);
CREATE VIEW 変わる AS SELECT i FROM 書換 WHERE 理由 IS NOT NULL AND NOT (ifnull(v ->> '判定', '') = '決まらない' AND (v ->> '理由') IS 理由);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 1 AS a, i AS b, 1 AS c, 0 AS d, '/判定/' || i || '/画面のパス ' || 所 AS 場所, ' が、直したあとの写真がある画面と幅の組にない' AS 理由, '写真の一覧.json の画面の、画面のパスと幅にする' AS 直し方 FROM 判 WHERE 所 NOT IN (SELECT 所 FROM 後あり)
  UNION ALL SELECT 1, i, 2, k, '/判定/' || i || '/指摘の番号 ' || n, ' が、直した指摘にない(直した指摘: ' || ifnull((SELECT group_concat(n, '、' ORDER BY n) FROM 直した), 'なし') || ')', '直した指摘の番号にする' FROM 指した WHERE n NOT IN (SELECT n FROM 直した)
  UNION ALL SELECT 1, i, 3, 0, '/判定/' || i, ' が「崩れている」なのに指摘の番号が空である', '崩れた原因と考える直した指摘の番号を書く。決まらないときは、判定を「決まらない」にする' FROM 判 WHERE 判定 = '崩れている' AND i NOT IN (SELECT i FROM 変わる) AND json_array_length(番号) = 0
  UNION ALL SELECT 2, a.k, 1, 0, '画面 ' || a.所, ' の判定がない', '判定に 1 件書く' FROM 後あり a WHERE a.所 NOT IN (SELECT 所 FROM 判)
  UNION ALL SELECT 2, a.k, 2, 0, '画面 ' || a.所, ' の判定が ' || (SELECT count(*) FROM 判 x WHERE x.所 = a.所) || ' 件ある', '1 件にする' FROM 後あり a WHERE (SELECT count(*) FROM 判 x WHERE x.所 = a.所) > 1
  UNION ALL SELECT 3, n, 0, 0, '直した指摘 ' || n, ' が、どの判定の指摘の番号にもない', 'その指摘の直したあとの見た目を確かめた判定の指摘の番号に入れる' FROM 直した WHERE n NOT IN (SELECT n FROM 指した) AND n NOT IN (SELECT n FROM 除く)
) ORDER BY a, b, c, d;
CREATE VIEW 出す物(名前, 中身) AS SELECT '判定', json_set(f.中身, '$.判定', json((SELECT json_group_array(json(CASE WHEN i IN (SELECT i FROM 変わる) THEN json_set(v, '$."判定"', '決まらない', '$."理由"', 理由) ELSE v END) ORDER BY i) FROM 書換)))
  FROM ファイル f WHERE f.名前 = '判定' AND EXISTS (SELECT 1 FROM 変わる);
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('判定'), ('一覧');
-- ■ 前提ツールの版.sql
-- 使い方: node 確かめる.mjs 前提ツール "<SKILL.md があるフォルダ>" [--prepare|--installed|--installed-again](この決まりは 前提ツール が読む)
-- 前提ツールが足りないか、版が違うかを決める。事実は 確かめる.mjs が書く(表 ツール、ツールのファイル、ブラウザ)
CREATE VIEW 足りない(順, 名前) AS
  SELECT t.順, t.名前 FROM ツール t
  WHERE (t.区分 = '前提' AND t.コマンド IS NOT 1)
     OR (t.区分 <> '前提' AND (
          t.見つかった版 IS NOT t.要る版
          OR NOT EXISTS (SELECT 1 FROM ツールのファイル f WHERE f.順 = t.順 AND f.在る = 1)
          -- ブラウザの本体を要るのは、ブラウザのパッケージと、そのパッケージが表にないときの playwright
          OR ((t.名前 = '@playwright/browser-chromium' OR (t.名前 = 'playwright' AND NOT EXISTS (SELECT 1 FROM ツール b WHERE b.名前 = '@playwright/browser-chromium')))
              AND NOT EXISTS (SELECT 1 FROM ブラウザ w WHERE w.順 = t.順 AND w.本体 = 1 AND (t.名前 <> '@playwright/browser-chromium' OR w.画面なし = 1)))
        ));
-- 断るのは 合格.sql のトリガー。ビュー「問題」に行があるあいだ、表「合格」に行は入らない
CREATE VIEW 問題(順, 理由) AS SELECT 順, 'ツールが足りないか、版が違う' FROM 足りない;
-- ■ 同じ中身.sql
-- 使い方: node 確かめる.mjs まとめ.sql/同じ中身.sql 下書き:=<書く中身のパス> 書いた:=<書いた先のパス> [下書きがないなら合格:=はい] [直し方:=<文>]
-- check-published.mjs と check-written-setting.mjs の置き換え。書いた先のファイルが、書く中身と同じ字かを確かめる
CREATE TABLE 対 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '下書き') AS a, (SELECT 値 FROM 値 WHERE 名前 = '書いた') AS b,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '直し方'), '同じファイルに書くほかの処理がないかと、ファイルを読めるかを確かめてから、もう一度実行する') AS 直し方;
CREATE TABLE 読む AS SELECT a, b, 直し方, 全文(a) AS x, 全文(b) AS y FROM 対
  WHERE NOT (EXISTS (SELECT 1 FROM 値 WHERE 名前 = '下書きがないなら合格' AND 値 = 'はい') AND NOT 在るか(a));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT a, a || ' を読めない', 直し方, 1 FROM 読む WHERE x IS NULL
  UNION ALL SELECT b, b || ' を読めない', 直し方, 1 FROM 読む WHERE x IS NOT NULL AND y IS NULL
  UNION ALL SELECT b, b || ' の中身が、書く中身と違う', 直し方, 1 FROM 読む WHERE x <> y;
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('下書き'), ('書いた');
-- ■ 引用.sql
-- 指摘の一覧(SARIF)と「直さないと決めた箇所の一覧」の引用が、ファイルの行にあるかの合否。sarif-findings.js が読む。基準は、プロジェクトのフォルダ
-- 入力は 中身(SARIF か一覧)と 定数(どちらを確かめるか。一覧では、ここで確かめる件の番号)。外れの 1 行は列「場所」の文
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE TABLE 定 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '定数';
CREATE TABLE 件 AS SELECT x.key AS i, x.value AS o FROM d, 定, json_each(CASE WHEN 定.j ->> '$."種類"' = 'sarif' AND json_type(d.j, '$.runs[0].results') = 'array' THEN d.j -> '$.runs[0].results' ELSE '[]' END) x WHERE x.type = 'object';
CREATE TABLE 場 AS SELECT i, o -> '$.locations[0].physicalLocation' AS p FROM 件
  WHERE (o ->> '$.properties."前の回との比較"') IS NOT 'なくなった' AND json_type(o, '$.properties."画面".file_guessed') IS NOT 'true';
CREATE TABLE 指 AS SELECT i, p ->> '$.artifactLocation.uri' AS uri, p ->> '$.region.startLine' AS 始,
  CASE WHEN json_type(p, '$.region.endLine') = 'integer' THEN p ->> '$.region.endLine' ELSE p ->> '$.region.startLine' END AS 終, p ->> '$.region.snippet.text' AS 引用
  FROM 場 WHERE json_type(p, '$.region.startLine') = 'integer' AND json_type(p, '$.region.snippet') IS NOT NULL AND json_type(p, '$.region.snippet') <> 'null';
CREATE TABLE 外れ(i INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT i, '/runs/0/results/' || i || '/locations/0/physicalLocation' || CASE
    WHEN 全文(uri) IS NULL THEN '/artifactLocation/uri: ファイル ' || uri || ' がない。直し方: プロジェクトのフォルダを確かめるか、checking-ui-against-design-md で調べ直す'
    WHEN 始 > 行の数(uri) THEN '/region/startLine: ' || uri || ' は ' || 字(行の数(uri)) || ' 行で、' || 字(始) || ' 行がない。直し方: checking-ui-against-design-md で調べ直す'
    ELSE '/region/snippet/text: ' || uri || ' の ' || 字(始) || ' 行から ' || 字(終) || ' 行に引用がない。直し方: ファイルが突き合わせのあとに変わっている。checking-ui-against-design-md で調べ直す' END
  FROM 指 WHERE CASE WHEN 全文(uri) IS NULL OR 始 > 行の数(uri) THEN 1 ELSE instr(そろえ(行の範囲(uri, 始, 終)), そろえ(引用)) = 0 AND そろえ(引用) <> '' END;
-- 直さないと決めた箇所。引用の行の数は、改行の数に 1 を足した数
CREATE TABLE 記 AS SELECT x.key AS i, x.value ->> '$."ファイル"' AS f, x.value ->> '$."行"' AS 行, x.value ->> '$."引用"' AS 引用,
    length(x.value ->> '$."引用"') - length(replace(x.value ->> '$."引用"', char(10), '')) + 1 AS n
  FROM d, 定, json_each(CASE WHEN 定.j ->> '$."種類"' = 'skip' THEN d.j -> '$."記録"' ELSE '[]' END) x WHERE x.key IN (SELECT value FROM json_each(定.j, '$."番号"'));
INSERT INTO 外れ SELECT i, '/記録/' || i || CASE
    WHEN 全文(f) IS NULL THEN '/ファイル: ファイル ' || f || ' がない。直し方: パスを直す'
    WHEN 行 > 行の数(f) THEN '/行: ' || f || ' は ' || 字(行の数(f)) || ' 行で、' || 字(行) || ' 行がない。直し方: 行の番号を直す'
    ELSE '/引用: ' || f || ' の ' || 字(行) || ' 行から ' || 字(行 + n - 1) || ' 行に引用がない。直し方: 行の番号か引用を直す' END
  FROM 記 WHERE CASE WHEN 全文(f) IS NULL OR 行 > 行の数(f) THEN 1 ELSE instr(そろえ(行の範囲(f, 行, 行 + n - 1)), そろえ(引用)) = 0 AND そろえ(引用) <> '' END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 文, '', '', 1 FROM 外れ ORDER BY i;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身'), ('定数');
-- ■ 形のファイルの不備.sql
-- 形のファイル(JSON Schema)の不備。確かめる.mjs の checkSchemaShape が流す。材料は {節: [{場所, 中}]}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 節は、形のファイルの中のオブジェクト。順は、たどった順。中の入れ子は空
CREATE VIEW 節(順, 場所, 中) AS
SELECT n.key, n.value ->> '$."場所"', n.value -> '$."中"' FROM ファイル f, json_each(f.中身, '$."節"') n WHERE f.名前 = '材料';
CREATE VIEW 見る(順, 場所, 中, 型が物, 型が字) AS
SELECT 順, iif(場所 = '', '/', 場所), 中,
  EXISTS(SELECT 1 FROM json_each(中) k, json_each(iif(k.type = 'array', k.value, json_array(k.value))) t WHERE k.key = 'type' AND k.type IN ('text', 'array') AND t.type = 'text' AND t.value = 'object')
    OR EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'properties' AND k.type IN ('object', 'array')),
  EXISTS(SELECT 1 FROM json_each(中) k, json_each(iif(k.type = 'array', k.value, json_array(k.value))) t WHERE k.key = 'type' AND k.type IN ('text', 'array') AND t.type = 'text' AND t.value = 'string')
FROM 節;
CREATE VIEW 不備(順, 番, 行) AS
SELECT 順, 1, 場所 || ': 形のファイルの ' || 場所 || ' が閉じていない。直し方: additionalProperties: false を追加する' FROM 見る
  WHERE 型が物 AND NOT EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'additionalProperties' AND k.type = 'false')
UNION ALL
SELECT 順, 2, 場所 || ': 形のファイルの ' || 場所 || ' に必須がない。直し方: required に必須の欄の名前を並べる' FROM 見る
  WHERE 型が物 AND EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'properties' AND (k.type IN ('object', 'array', 'true') OR (k.type = 'text' AND k.value <> '') OR (k.type IN ('integer', 'real') AND k.value <> 0)))
    AND NOT EXISTS(SELECT 1 FROM json_each(中) k WHERE k.key = 'required' AND k.type = 'array')
UNION ALL
SELECT 順, 3, 場所 || ': 形のファイルの ' || 場所 || ' が空の文字列を許す。直し方: minLength: 1 か enum か pattern か const を追加する' FROM 見る
  WHERE 型が字 AND NOT EXISTS(SELECT 1 FROM json_each(中) k WHERE (k.key = 'minLength' AND k.type IN ('integer', 'real') AND k.value >= 1)
    OR (k.key = 'enum' AND k.type = 'array') OR (k.key = 'pattern' AND k.type = 'text') OR k.key = 'const');
-- 材料が {読めない: 形を組むときの誤りの文} のときは、runShape の行(文)と終了コードも出す
CREATE VIEW 組めない(文) AS SELECT 中身 ->> '$."読めない"' FROM ファイル WHERE 名前 = '材料' AND 中身 -> '$."読めない"' IS NOT NULL;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(行 ORDER BY 順, 番) FROM 不備
UNION ALL SELECT '文', json_quote('/: 形のファイルを読めない(' || 文 || ')。直し方: 形のファイルの書き方を直す') FROM 組めない
UNION ALL SELECT '終了', '1' FROM 組めない;
-- ■ 形の外れの問題.sql
-- 形の外れの文を、問題の行にする。確かめる.mjs の shapeProblems が流す。材料は {名, 形: 形のファイルの道, 不備: [文], 外れ: [describeError の文], 案内: 次にすること(あるときは、これを直し方にし、欄ごとの直し方は理由に添える)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材料(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '材料';
-- 外れの文は「場所: 理由。直し方: 直し方」。最初の「: 」で場所を分け、残りを「。直し方: 」で分ける
CREATE VIEW 分け1(順, 場所, 残り) AS
SELECT x.key, iif(instr(x.value, ': '), substr(x.value, 1, instr(x.value, ': ') - 1), x.value), iif(instr(x.value, ': '), substr(x.value, instr(x.value, ': ') + 2), '')
FROM 材料, json_each(j, '$."外れ"') x;
CREATE VIEW 分け2(順, 場所, 理由, 後) AS
SELECT 順, 場所, iif(instr(残り, '。直し方: '), substr(残り, 1, instr(残り, '。直し方: ') - 1), 残り),
  iif(instr(残り, '。直し方: '), substr(残り, instr(残り, '。直し方: ') + length('。直し方: ')), NULL)
FROM 分け1;
CREATE VIEW 行(順, 場所, 理由, 直し方) AS
SELECT x.key, j ->> '$."形"', x.value, '形のファイルを直す' FROM 材料, json_each(j, '$."不備"') x
UNION ALL
SELECT 順, (SELECT j ->> '$."名"' FROM 材料) || ' の ' || 場所, iif(案内 IS NULL, 理由, 理由 || '(直し方: ' || 直し方 || ')'), coalesce(案内, 直し方)
FROM (SELECT 順, 場所, 理由, coalesce(iif(instr(後, '。直し方: '), substr(後, 1, instr(後, '。直し方: ') - 1), 後), '値を直す') AS 直し方, (SELECT j ->> '$."案内"' FROM 材料) AS 案内 FROM 分け2);
-- 形の制約が返す外れ 1 件を、場所と文にする
CREATE VIEW 原(順, 語, 道, 場所, 欠け, 余分, 型, 値, 限, 正規, 文) AS
SELECT x.key, x.value ->> '$."語"', x.value ->> '$."道"', iif(x.value ->> '$."道"' = '', '/', x.value ->> '$."道"'),
  x.value ->> '$."欠け"', x.value ->> '$."余分"', x.value -> '$."型"', x.value ->> '$."値"', x.value ->> '$."限"', x.value ->> '$."正規"', x.value ->> '$."文"'
FROM 材料, json_each(j, '$."原"') x;
CREATE VIEW 原の行(順, 行) AS SELECT 順, CASE 語
  WHEN 'required' THEN 道 || '/' || 欠け || ': 必須の欄がない。直し方: 欄を追加する'
  WHEN 'additionalProperties' THEN 道 || '/' || 余分 || ': 形にない欄がある。直し方: 欄を消す(欄の名前が形と合うかも確かめる)'
  WHEN 'type' THEN 場所 || ': 値の型が ' || (SELECT group_concat(ifnull(t.value, ''), ' か ' ORDER BY t.key) FROM json_each(型) t) || ' でない。直し方: 値を直す'
  WHEN 'enum' THEN 場所 || ': 値が ' || 値 || ' のどれでもない。直し方: 値を直す'
  WHEN 'const' THEN 場所 || ': 値が ' || 値 || ' でない。直し方: 値を直す'
  WHEN 'minLength' THEN 場所 || ': 文字列が ' || 限 || ' 文字未満。直し方: 値を直す(空にしない)'
  WHEN 'pattern' THEN 場所 || iif(正規 = '\S', ': 値が空。直し方: 値を直す(空にしない)', ': 値が正規表現 ' || 正規 || ' に合わない。直し方: 値を直す')
  WHEN 'minItems' THEN 場所 || ': 配列の要素が ' || 限 || ' 件未満。直し方: 要素を追加する'
  ELSE 場所 || ': ' || 文 || '。直し方: 値を直す' END
FROM 原;
-- 材料が {読めない: {道, 誤り, 種, 案内, 終了}} のときは、読めない入力の文も出す。種(何のファイルか)があれば runShape と runLinks の行(文)と終了コード、なければ judgeSync の問題の行(入力)
CREATE VIEW 読めない(種, 道, 誤り, 案内, 終了) AS
SELECT j ->> '$."読めない"."種"', j ->> '$."読めない"."道"', j ->> '$."読めない"."誤り"', j ->> '$."読めない"."案内"', j ->> '$."読めない"."終了"'
FROM 材料 WHERE j -> '$."読めない"' IS NOT NULL;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(json_object('場所', 場所, '理由', 理由, '直し方', 直し方, '終了', 1) ORDER BY 順) FROM 行
UNION ALL SELECT '文', json_quote(種 || ' ' || 道 || ' を読めない(' || 誤り || ')。直し方: パスと JSON の書き方を確かめる') FROM 読めない WHERE 種 IS NOT NULL
UNION ALL SELECT '終了', '2' FROM 読めない WHERE 種 IS NOT NULL
UNION ALL SELECT '入力', json_object('場所', 道, '理由', 'JSON として読めない(' || 誤り || ')', '直し方', coalesce(案内, 'パスと JSON の書き方を確かめて直す'), '終了', 終了) FROM 読めない WHERE 種 IS NULL
-- 材料が {原: [形の制約が返す外れ]} のときは、外れ 1 件ごとの文と終了コード
UNION ALL SELECT '原の行', (SELECT json_group_array(行 ORDER BY 順) FROM 原の行) FROM 材料 WHERE j -> '$."原"' IS NOT NULL
UNION ALL SELECT '原の終了', iif(EXISTS(SELECT 1 FROM 原の行), '1', '0') FROM 材料 WHERE j -> '$."原"' IS NOT NULL
-- 材料が {基準: {道, 根, 区切り, 絶対}} のときは、その道を読むか。基準フォルダの外へ出る相対パスは読まない
UNION ALL SELECT '読む', iif(j ->> '$."基準"."絶対"' OR j ->> '$."基準"."道"' = j ->> '$."基準"."根"'
    OR substr(j ->> '$."基準"."道"', 1, length((j ->> '$."基準"."根"') || (j ->> '$."基準"."区切り"'))) = (j ->> '$."基準"."根"') || (j ->> '$."基準"."区切り"'), '1', '0')
  FROM 材料 WHERE j -> '$."基準"' IS NOT NULL
-- 材料が {表: {行, 道}} のときは、前提ツールの表がないときの停止
UNION ALL SELECT '停止', iif(j ->> '$."表"."行"' = 0, json_object('理由', (j ->> '$."表"."道"') || '/SKILL.md の章「## 前提ツール」に、ツールの表がない', '次', 'スキルを入れ直してから、もう一度実行する', '終了', 2), 'null')
  FROM 材料 WHERE j -> '$."表"' IS NOT NULL;
-- ■ 書いた中身.sql
-- 目的: 確かめる.mjs の writeChanged が、ファイルをその場に書いたあとに、書けたか、読み直した中身が書くはずだった中身と同じかを決める
-- 引数: 道:=<書いたファイルのパス> 親:=<そのフォルダ> 誤り:=<書けなかったときの誤りの符号か文。書けたときは空> 同じ:=<読み直した中身が、書くはずだった中身とバイト単位で同じなら 1>
-- 出す物: 符号 は、書けたのに中身が違うときは「読み直した中身が違う」、ほかは null。書き出す.mjs が「書けない」の {コード} に使う
-- 終了コード: 2 は、書けないか、書いた中身が違う
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '道' AS 名前 UNION ALL SELECT '親' UNION ALL SELECT '誤り' UNION ALL SELECT '同じ');
CREATE VIEW 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '親') AS 親, (SELECT 値 FROM 値 WHERE 名前 = '誤り') AS 誤り, (SELECT 値 FROM 値 WHERE 名前 = '同じ') AS 同じ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' を書けない(' || 誤り || ')。', 親 || ' に書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', 2 FROM 入 WHERE 誤り <> ''
  UNION ALL SELECT 道, 道 || ' に書いた中身が、書くはずだった中身と違う。', 'ほかのプログラムが ' || 道 || ' を書き換えていないかと、ディスクの空きを確かめ、' || 道 || ' の中身を見てから、もう一度返事をする。', 2 FROM 入 WHERE 誤り = '' AND 同じ <> '1';
CREATE VIEW 出す物(名前, 中身) AS SELECT '符号', json_quote(CASE WHEN 誤り = '' AND 同じ <> '1' THEN '読み直した中身が違う' END) FROM 入;
-- ■ 書き出しの消すファイル.sql
-- 書き出す.mjs の「消す」の合否。消せるのは、決まりの「-- 消してよい:」の行が宣言したフォルダの直下の、名前が合う普通のファイルだけ
-- 材料は {宣言: [{値: [{型, 字, NUL}], 固定, フォルダ}], 消す: [{道, 型, 区切りで分けた物, 末尾が区切り, 合う: [{宣言, 親}], 親, 誤り, 有る, ファイル, リンク}]}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '材料';
-- 使える宣言: 置き換える値がどれも区切りを持たない 1 つの名前で、フォルダと、名前の決まった字がある
CREATE VIEW 使う宣言(番) AS
SELECT d.key FROM 材, json_each(j, '$."宣言"') d WHERE d.value ->> '$."固定"' AND d.value ->> '$."フォルダ"'
  AND NOT EXISTS(SELECT 1 FROM json_each(d.value, '$."値"') v
    WHERE v.value ->> '$."型"' <> 'string' OR v.value ->> '$."字"' IN ('', '.', '..') OR instr(v.value ->> '$."字"', '/') > 0 OR instr(v.value ->> '$."字"', '\') > 0 OR v.value ->> '$."NUL"');
CREATE VIEW 見る(番, m) AS SELECT m.key, m.value FROM 材, json_each(j, '$."消す"') m;
CREATE VIEW 合う(番, 親が合う) AS
SELECT x.番, a.value ->> '$."親"' IS NOT NULL AND a.value ->> '$."親"' IS x.m ->> '$."親"' FROM 見る x, json_each(x.m, '$."合う"') a WHERE a.value ->> '$."宣言"' IN (SELECT 番 FROM 使う宣言);
CREATE VIEW 外れ(番, 道, 実の道, 誤り, 訳) AS
SELECT 番, m ->> '$."道"', m ->> '$."実の道"', m ->> '$."誤り"', CASE
  WHEN m ->> '$."型"' <> 'string' OR m ->> '$."道"' = '' OR m ->> '$."末尾が区切り"'
    OR instr('/' || replace(m ->> '$."道"', '\', '/') || '/', '/../') > 0 THEN '道の形が違う'
  WHEN NOT EXISTS(SELECT 1 FROM 合う a WHERE a.番 = x.番) THEN '消してよいフォルダの直下の、決まった名前のファイルでない'
  WHEN m ->> '$."誤り"' IS NOT NULL THEN m ->> '$."誤り"'
  WHEN NOT m ->> '$."有る"' THEN NULL
  WHEN NOT m ->> '$."ファイル"' THEN iif(m ->> '$."リンク"', 'リンク', '普通のファイルでない')
  WHEN NOT EXISTS(SELECT 1 FROM 合う a WHERE a.番 = x.番 AND a.親が合う) THEN 'リンクをたどった先が、消してよいフォルダの外'
END FROM 見る x;
CREATE VIEW 初め(理由) AS
SELECT (m ->> '$."道"') || ' は消さない(決まりに、消してよいフォルダの宣言がない)' FROM 見る WHERE 番 = 0 AND NOT EXISTS(SELECT 1 FROM 使う宣言)
-- ファイルを調べられないとき(訳が誤りの符号)の文は、絶対の道を出す
UNION ALL SELECT * FROM (SELECT iif(訳 IS 誤り, 実の道, 道) || ' は消さない(' || 訳 || ')' FROM 外れ WHERE 訳 IS NOT NULL AND EXISTS(SELECT 1 FROM 使う宣言) ORDER BY 番 LIMIT 1);
CREATE VIEW 出す物(名前, 中身) AS
SELECT '理由', json_quote((SELECT 理由 FROM 初め))
UNION ALL SELECT '使う宣言', (SELECT json_group_array(番) FROM 使う宣言);
-- ■ 書く中身の形の外れ.sql
-- 書く中身が形に合わないときに、出す行と、中止の理由、次にすること、終了コードを決める。書き出す.mjs が流す。材料は {外れ: [文], 先, 形: 形のファイルの名前, 指定: 「形の外れ」({理由, 次, 終了})}。書く中身を JSON として読めないときは {誤り: 解析の文の 1 行目, 先} で、指定は使わない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材料(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 全部(順, 文) AS SELECT x.key, x.value FROM 材料, json_each(j, '$."外れ"') x;
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除く。同じ行は 1 つにする
CREATE VIEW 絞り(順, 文) AS SELECT min(順), 文 FROM 全部 WHERE instr(文, 'must match "then" schema') = 0 AND instr(文, 'must match "else" schema') = 0 GROUP BY 文;
CREATE VIEW 出す行(順, 文) AS SELECT 順, 文 FROM 絞り UNION ALL SELECT 順, 文 FROM 全部 WHERE NOT EXISTS(SELECT 1 FROM 絞り);
CREATE VIEW 置き換え(理由, 次) AS
SELECT replace(replace(replace(replace(coalesce(j ->> '$."指定"."理由"', '{先} に書く中身が、形のファイル {形} に合わない({件数} 件。{最初})。'),
    '{先}', j ->> '$."先"'), '{形}', j ->> '$."形"'), '{件数}', (SELECT count(*) FROM 出す行)), '{最初}', (SELECT 文 FROM 出す行 ORDER BY 順 LIMIT 1)),
  replace(replace(replace(replace(coalesce(j ->> '$."指定"."次"', 'スキルを最初から実行し直す。'),
    '{先}', j ->> '$."先"'), '{形}', j ->> '$."形"'), '{件数}', (SELECT count(*) FROM 出す行)), '{最初}', (SELECT 文 FROM 出す行 ORDER BY 順 LIMIT 1))
FROM 材料 WHERE j ->> '$."誤り"' IS NULL
UNION ALL SELECT (j ->> '$."先"') || ' の形の確かめを実行できない(' || (j ->> '$."誤り"') || ')', '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。' FROM 材料 WHERE j ->> '$."誤り"' IS NOT NULL;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(文 ORDER BY 順) FROM 出す行
UNION ALL SELECT '理由', json_quote(理由) FROM 置き換え
UNION ALL SELECT '次', json_quote(次) FROM 置き換え
UNION ALL SELECT '終了', json_quote(coalesce(j ->> '$."指定"."終了"', 2)) FROM 材料;
-- ■ 最終出力.sql
-- 使い方: node 確かめる.mjs まとめ.sql/最終出力.sql skill:=<SKILL.md> 作業:=<作業フォルダ> [埋:<名前>:=<値>]
-- check-final-outputs.mjs の置き換え(配るスキルの全部で使う)。入力: skill:=<SKILL.md> 作業:=<作業フォルダ> 埋:<名前>:=<値>…
CREATE VIEW 文書の行 AS SELECT j.key AS n, j.value AS s FROM 値 v, json_each(全部の語('(?:^|\n)([^\r\n]*)', 全文(v.値))) j WHERE v.名前 = 'skill';
CREATE VIEW 見出し AS SELECT min(n) AS a FROM 文書の行 WHERE 刈る(s) = '### 最終出力';
CREATE VIEW 表 AS SELECT n, 表のセル(s) AS c FROM 文書の行, 見出し WHERE n > a AND n < ifnull((SELECT min(n) FROM 文書の行 x WHERE x.n > a AND x.s LIKE '#%'), 1000000000);
CREATE VIEW 出力の行 AS SELECT n, c ->> 0 AS 名, c ->> 1 AS 種類, c ->> 2 AS 見分け, c ->> 3 AS ゼロ可 FROM 表 WHERE json_array_length(c) = 4 AND c ->> 1 IN ('ファイル', 'フォルダ');
-- 逆引用符の中の字(1 つ目がパス)。逆引用符がないときは、括弧の前まで
CREATE VIEW 引用符 AS SELECT o.n, j.key AS k, j.value AS t FROM 出力の行 o, json_each(全部の語('`([^`]+)`', o.見分け)) j;
CREATE VIEW 元の型 AS SELECT o.n, ifnull((SELECT t FROM 引用符 q WHERE q.n = o.n AND k = 0), 刈る((全部の語('^([^(（]*)', o.見分け)) ->> 0)) AS t FROM 出力の行 o;
CREATE VIEW 埋める値 AS SELECT row_number() OVER () AS i, '<' || substr(名前, 3) || '>' AS k, 値 AS v FROM 値 WHERE 名前 LIKE '埋:%';
CREATE VIEW 埋めた AS WITH RECURSIVE r(n, i, t) AS (SELECT n, 0, t FROM 元の型 UNION ALL SELECT r.n, e.i, replace(r.t, e.k, e.v) FROM r JOIN 埋める値 e ON e.i = r.i + 1)
  SELECT n, t FROM r WHERE i = (SELECT count(*) FROM 埋める値);
CREATE VIEW 行き先 AS SELECT o.*, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '作業'), e.t) AS 全, e.t AS 型 FROM 出力の行 o JOIN 埋めた e USING (n);
CREATE VIEW 当たり AS SELECT g.n FROM 行き先 g, json_each(一覧(親(全), 0)) f WHERE 型に合う(名前(全), f.value);
-- 表「前提ツール」に区分「スキルごとのツール」の行がないスキルは、ツールを入れないので、ツールのフォルダを作らない
CREATE VIEW 入れないツール AS SELECT n FROM 元の型 WHERE t = '<ツールのフォルダのパス>/' AND NOT EXISTS (SELECT 1 FROM 文書の行 WHERE s LIKE '|%| スキルごとのツール |%');
CREATE VIEW 中身 AS SELECT g.n, g.名, g.全, f.value AS 子 FROM 行き先 g, json_each(一覧(g.全, 0)) f
  WHERE g.種類 = 'フォルダ' AND instr(g.見分け, '(既にあるファイルと並べて書く)') = 0 AND instr(g.見分け, '(別のスキルを動かす作業用のフォルダ)') = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'skill と 作業 の 2 つの値がない', 'skill:=<SKILL.md のパス> 作業:=<作業フォルダ> を渡す', 2 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('skill', '作業')) < 2
  UNION ALL SELECT '引数', 'SKILL.md を読めない', 'SKILL.md のパスを直す', 2 FROM 値 WHERE 名前 = 'skill' AND 全文(値) IS NULL
  UNION ALL SELECT '最終出力の表の行「' || 名 || '」', '見分け方 ' || 型 || ' の山かっこを埋める値がない', '埋:<名前>:=<値> を引数に追加する', 2 FROM 行き先 WHERE 型 REGEXP '<[^<>]+>'
  UNION ALL SELECT '最終出力の表の行「' || 名 || '」', 全 || ' に当たるものがない', 'このパスに書いたかを確かめる', 1 FROM 行き先 g WHERE ゼロ可 = 'いいえ' AND NOT 型 REGEXP '<[^<>]+>' AND NOT EXISTS (SELECT 1 FROM 当たり a WHERE a.n = g.n) AND NOT EXISTS (SELECT 1 FROM 入れないツール d WHERE d.n = g.n)
  UNION ALL SELECT '最終出力の表の行「' || 名 || '」', つなぐ(全, 子) || ' が最終出力の表のどの行にも当たらない', '表の行を追加するか、このファイルを書く手順を直す', 1 FROM 中身 c
    WHERE NOT EXISTS (SELECT 1 FROM 引用符 q WHERE q.n = c.n AND k > 0 AND rtrim(t, '/') = 子) AND NOT EXISTS (SELECT 1 FROM 行き先 o WHERE o.n <> c.n AND 親(o.全) = c.全 AND 型に合う(名前(o.全), c.子));
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('skill'), ('作業');
-- ■ 表の消す先.sql
-- 決まり/e2eを動かす.json の表の手順の中の合否。e2eを動かす.mjs が流し、材料の欄で、次の 4 つのどれかを決める
--   手順の条件の葉: 材料は {条件, 値の型, 値の字, 当たり, 在, 同じ, 条件の字} のうち、条件に要る欄。結果は 成り立つ。知らない条件は 条件の文 に出す
--   消す先と張る先の合否: 材料は {型, 先, 絶対, 親が空}。外れは 文 に 1 つ出す
--   「読む」の JSON を読めないとき: 材料は {解析に失敗, 止め方(表の「読めないとき」)}。止めるときの止め方を 止め に出す(止めないときは null)
--   「テストを動かす」の report.json がこの実行で新しく書かれたか: 材料は {新しさ, 前, 後}。前と後は、実行の前後の更新時刻(ナノ秒の整数の字。ファイルがないときは null)。結果は 新しい
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
WITH 材(型, 先, 絶対, 親が空) AS (SELECT 中身 ->> '$."型"', 中身 ->> '$."先"', 中身 ->> '$."絶対"', 中身 ->> '$."親が空"' FROM ファイル WHERE 名前 = '材料')
SELECT '文', json_quote(CASE
  WHEN 型 <> 'string' OR 先 = '' OR 先 = '.' OR instr(先, '{{') > 0 OR 絶対 OR instr('/' || replace(先, '\', '/') || '/', '/../') > 0 THEN '消す先が、表に字で書いた相対パスでない: ' || 先
  WHEN 親が空 THEN '消す先の親が空' END) FROM 材
UNION ALL SELECT '止め', iif(中身 ->> '$."解析に失敗"', 中身 -> '$."止め方"', 'null') FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '新しい', iif(中身 ->> '$."後"' IS NOT NULL AND (中身 ->> '$."前"' IS NULL OR CAST(中身 ->> '$."後"' AS INTEGER) > CAST(中身 ->> '$."前"' AS INTEGER)), 'true', 'false') FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '条件の文', json_quote(iif(中身 ->> '$."条件"' = '知らない', '知らない条件 ' || (中身 ->> '$."条件の字"'), NULL)) FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '成り立つ', CASE 中身 ->> '$."条件"'
  WHEN '字' THEN iif(中身 ->> '$."値の型"' = 'string', 'true', 'false')
  WHEN '空' THEN iif(中身 ->> '$."値の型"' IN ('undefined', 'null') OR ifnull(中身 ->> '$."値の型"' = 'string' AND 中身 ->> '$."値の字"' = '', 0), 'true', 'false')
  WHEN '値' THEN iif(中身 ->> '$."値の型"' IN ('undefined', 'null')
    OR ifnull(中身 ->> '$."値の型"' = 'string' AND 中身 ->> '$."値の字"' = '', 0)
    OR ifnull(中身 ->> '$."値の型"' = 'boolean' AND 中身 ->> '$."値の字"' = 'false', 0)
    OR ifnull(中身 ->> '$."値の型"' IN ('number', 'bigint') AND 中身 ->> '$."値の字"' IN ('0', 'NaN'), 0), 'false', 'true')
  WHEN '合う' THEN iif(中身 ->> '$."値の型"' NOT IN ('undefined', 'null') AND NOT ifnull(中身 ->> '$."値の型"' = 'string' AND 中身 ->> '$."値の字"' = '', 0) AND 中身 ->> '$."当たり"', 'true', 'false')
  WHEN 'ある' THEN iif(中身 ->> '$."在"', 'true', 'false')
  WHEN 'ない' THEN iif(中身 ->> '$."在"', 'false', 'true')
  WHEN '等しい' THEN iif(中身 ->> '$."同じ"', 'true', 'false')
  ELSE 'null' END FROM ファイル WHERE 名前 = '材料';
-- ■ 記録.sql
-- 記録.json(単位が「全体」か「ファイル」)と、その 1 節(単位が「節」)の合否。「ファイル」は、欄の外の欄と工程の値と、形(references/記録.schema.json)も確かめる。何も書かない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs shared/まとめ.sql/記録.sql 元=<記録.json> 単位:=ファイル。終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
-- JavaScript からは、test-cases.mjs の validateRecord と validateRecordSection が、出す物の「行」(外れの文の配列)を受け取る
CREATE TABLE d AS SELECT json_object('v', json(中身)) AS j FROM ファイル WHERE 名前 = '元';
CREATE TABLE 語 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '単位') AS 単位, (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS 道, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS スキル;
CREATE TABLE 定 AS SELECT '{"節の名":"節","スキル":"スキル","欄":["スキル","手順ごとの時刻","実行したコマンド","判定","手順書で進められなかった点"],"空にしない表":["手順ごとの時刻","実行したコマンド"],
  "表":{"手順ごとの時刻":["段","始めた時刻","終えた時刻"],"実行したコマンド":["時刻","コマンド","サンドボックスの中か外か","終了コード"],"判定":["ID","判定者ごとの答え","多数の答え"],"手順書で進められなかった点":["段","起きたこと","どう進めたか"]}}' AS j;
CREATE VIEW 全体 AS SELECT 単位 <> '節' AS y FROM 語;
CREATE TABLE 外れ(s INTEGER, a INTEGER, b INTEGER, c INTEGER, e INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, 0, '記録がオブジェクトでない' FROM d, 全体 WHERE y AND json_type(d.j, '$.v') IS NOT 'object';
INSERT INTO 外れ SELECT 0, 0, 0, 0, 0, (定.j ->> '$."節の名"') || ': 配列でない' FROM d, 定, 全体 WHERE y AND json_type(d.j, '$.v') IS 'object' AND json_type(d.j, '$.v."' || (定.j ->> '$."節の名"') || '"') IS NOT 'array';
-- 節。頭は、外れの文の前に付ける場所
CREATE TABLE 節 AS
  SELECT x.key AS s, (定.j ->> '$."節の名"') || '[' || x.key || '].' AS 頭, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, 定, 全体, json_each(CASE WHEN json_type(d.j, '$.v."' || (定.j ->> '$."節の名"') || '"') = 'array' THEN d.j -> ('$.v."' || (定.j ->> '$."節の名"') || '"') ELSE '[]' END) x WHERE y
  UNION ALL SELECT 0, '', json_type(d.j, '$.v') IS 'object', CASE WHEN json_type(d.j, '$.v') IS 'object' THEN d.j -> '$.v' ELSE '{}' END FROM d, 全体 WHERE NOT y;
INSERT INTO 外れ SELECT s, 0, 0, 0, 0, 頭 || '節がオブジェクトでない' FROM 節 WHERE NOT 組;
CREATE TABLE 欄 AS SELECT 節.s, x.key AS k, x.type, x.value AS v FROM 節, json_each(節.o) x;
CREATE INDEX 欄の索引 ON 欄(s, k);
CREATE TABLE 決 AS SELECT x.key AS n, x.value AS 名 FROM 定, json_each(定.j, '$."欄"') x;
INSERT INTO 外れ SELECT s, 1, n, 0, 0, 頭 || 名 || ': 欄がない' FROM 節, 決 WHERE 組 AND NOT EXISTS (SELECT 1 FROM 欄 WHERE 欄.s = 節.s AND k = 名);
INSERT INTO 外れ SELECT 節.s, 2, 欄.rowid, 0, 0, 頭 || k || ': 決まった欄の外の欄' FROM 節 JOIN 欄 ON 欄.s = 節.s WHERE k NOT IN (SELECT 名 FROM 決);
INSERT INTO 外れ SELECT 節.s, 3, 0, 0, 0, 頭 || k || ': 空の値' FROM 節 JOIN 欄 ON 欄.s = 節.s, 定 WHERE k = 定.j ->> '$."スキル"' AND CASE WHEN type = 'text' THEN 空か(v) ELSE 1 END;
CREATE TABLE 表 AS SELECT x.id AS t, x.key AS 名, x.value AS 列 FROM 定, json_each(定.j, '$."表"') x;
INSERT INTO 外れ SELECT 節.s, 4, t, 0, 0, 頭 || 名 || ': 配列でない' FROM 節 JOIN 欄 ON 欄.s = 節.s JOIN 表 ON 名 = k WHERE type <> 'array';
CREATE TABLE 行 AS SELECT 節.s, 表.t, 表.名, 表.列, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 節 JOIN 欄 ON 欄.s = 節.s JOIN 表 ON 名 = k, json_each(CASE WHEN 欄.type = 'array' THEN 欄.v ELSE '[]' END) x;
INSERT INTO 外れ SELECT s, 4, t, i, 0, 頭 || 名 || '[' || i || ']: オブジェクトでない' FROM 行 JOIN 節 USING (s) WHERE NOT 行.組;
INSERT INTO 外れ SELECT s, 4, t, i, 1 + c.key, 頭 || 名 || '[' || i || '].' || c.value || ': 空の値か文字列でない' FROM 行 JOIN 節 USING (s), json_each(行.列) c
  WHERE 行.組 AND NOT EXISTS (SELECT 1 FROM json_each(行.o) x WHERE x.key = c.value AND x.type = 'text' AND NOT 空か(x.value));
INSERT INTO 外れ SELECT s, 4, t, i, 1000 + x.id, 頭 || 名 || '[' || i || '].' || x.key || ': 決まった欄の外の欄' FROM 行 JOIN 節 USING (s), json_each(行.o) x
  WHERE 行.組 AND x.key NOT IN (SELECT value FROM json_each(行.列));
INSERT INTO 外れ SELECT 節.s, 5, m.key, 0, 0, 頭 || m.value || ': 空の配列' FROM 定, json_each(定.j, '$."空にしない表"') m, 節 JOIN 欄 ON 欄.s = 節.s
  WHERE 欄.k = m.value AND 欄.type = 'array' AND json_array_length(欄.v) = 0;
-- 工程を持たない準備の記録(info/記録.json)のために、記録だけは工程「なし」を許す
CREATE TABLE 頭の欄 AS SELECT x.id AS n, x.key AS k, x.type, d.j -> x.fullkey AS 字, x.value AS v FROM d, 語, json_each(d.j, '$.v') x WHERE 単位 = 'ファイル' AND json_type(d.j, '$.v') = 'object';
INSERT INTO 外れ SELECT 1e9, key, 0, 0, 0, value || ': 欄がない' FROM d, 語, json_each('["工程","節"]') WHERE 単位 = 'ファイル' AND json_type(d.j, '$.v') = 'object' AND value NOT IN (SELECT k FROM 頭の欄);
INSERT INTO 外れ SELECT 1e9, 2, n, 0, 0, k || ': 決まった欄の外の欄' FROM 頭の欄 WHERE k NOT IN ('工程', '節');
INSERT INTO 外れ SELECT 1e9, 3, 0, 0, 0, '工程: 決まった値(単体、結合、総合、なし)の外: ' || 字 FROM 頭の欄 WHERE k = '工程' AND (type <> 'text' OR v NOT IN ('単体', '結合', '総合', 'なし'));
INSERT INTO 外れ SELECT 2e9, x.key, 0, 0, 0, x.value FROM 語, json_each(CASE WHEN 単位 = 'ファイル' AND 道 IS NOT NULL AND EXISTS (SELECT 1 FROM d) AND NOT EXISTS (SELECT 1 FROM 外れ) THEN 形の外れ(スキル || '/references/記録.schema.json', 道) -> '$.lines' ELSE '[]' END) x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が、元=<記録.json のパス> 単位:=<全体、節、ファイルのどれか> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM 語 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR ifnull(単位, '') NOT IN ('全体', '節', 'ファイル') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り' UNION ALL SELECT 1 FROM d)
  UNION ALL SELECT '元', 道 || ' を JSON として読めない(' || (SELECT 値 FROM 値 WHERE 名前 = '元の誤り') || ')', 'パスと、JSON の書き方を確かめて、もう一度実行する', 1 FROM 語 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り')
  UNION ALL SELECT '元', '記録の形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY s, a, b, c, e), '上の行の箇所を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || 道) FROM 語 UNION ALL SELECT '行', (SELECT json_group_array(文 ORDER BY s, a, b, c, e) FROM 外れ);
CREATE TABLE 要る入力(名前 TEXT);
-- ■ 読めない入力.sql
-- HTML にする入力の JSON を読めないときの止まる文と終了コード。HTMLを作る.mjs が流す。材料は {道, 誤り(読み手の誤りの符号か文), 読めないとき(定義の次にすること), 中止の終了(定義の 終了 の 中止)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '理由', json_quote((中身 ->> '$."道"') || ' を読めない(' || (中身 ->> '$."誤り"') || ')') FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '次', json_quote(COALESCE(中身 ->> '$."読めないとき"', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する')) FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '終了', json_quote(COALESCE(中身 ->> '$."中止の終了"', 1)) FROM ファイル WHERE 名前 = '材料';
-- ■ 順に動かすの受け渡し.sql
-- 目的: 順に動かす.mjs が受け渡す JSON(手順 {"形を確かめて読む"} と、流れの「値の形」が 受け渡し の値のファイル)が、読めるか、JSON か、形のファイルに合うかを決める
-- 引数(表「ファイル」の 材料): 道(JSON のパス)、形(形のファイルの名前)、次(止めるときの、ユーザーが次にすること。ないときは、もう一度返事をする文)と、次のどれか 1 つ。符号(読めなかったときの e.code)、誤り(JSON として読めなかったときの e.message)、外れ(確かめる.mjs の runShape が返した {code, lines})。
--   NUL と片方だけのサロゲートは、呼ぶ側が私用領域の字に替えて渡し、戻った字で元に戻す
--   手順と流れの合否のときは、材料は 種(どの合否か)と、その事実(下の表「事実」の欄)
-- 出力: 問題があるときだけ 1 行。出す物の 行 は、理由の前に出す外れの行の配列
-- 終了コード: 2 は、読めないか、JSON でないか、形に合わないか、形を確かめられない。手順と流れの合否の終了コードは、ビュー「手順の問題」の行が持つ
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE TABLE 入 AS SELECT 中身 ->> '$."道"' AS 道, 中身 ->> '$."形"' AS 形, coalesce(中身 ->> '$."次"', 'もう一度返事をする。') AS 次,
  中身 ->> '$."符号"' AS 符号, 中身 ->> '$."誤り"' AS 誤り, 中身 ->> '$."外れ"."code"' AS 結果, 中身 -> '$."外れ"."lines"' AS 元の行 FROM ファイル WHERE 名前 = '材料';
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 除いた AS SELECT min(e.key) AS k, e.value AS 文 FROM 入, json_each(入.元の行) e
  WHERE instr(e.value, 'must match "then" schema') = 0 AND instr(e.value, 'must match "else" schema') = 0 GROUP BY e.value;
CREATE TABLE 行 AS SELECT k, 文 FROM 除いた UNION ALL SELECT e.key, e.value FROM 入, json_each(入.元の行) e WHERE NOT EXISTS (SELECT 1 FROM 除いた);
-- 手順と流れの合否。材料の 種 ごとの事実を受ける。理由が空の行は「止める」だけを決め、文と終了コードは表(決まり/順に動かす.json)の止め方が持つ
CREATE TABLE 事実 AS SELECT 中身 ->> '$."種"' AS 種, 中身 ->> '$."道"' AS 道, 中身 ->> '$."読めた"' AS 読めた, 中身 ->> '$."型"' AS 型,
  中身 ->> '$."当たった"' AS 当たった, 中身 ->> '$."既定"' AS 既定, 中身 ->> '$."ある"' AS ある, 中身 ->> '$."大きさ"' AS 大きさ,
  中身 ->> '$."回数"' AS 回数, 中身 ->> '$."上限"' AS 上限, 中身 ->> '$."名"' AS 名, 中身 ->> '$."値"' AS 値, coalesce(中身 ->> '$."表示"', '') AS 表示,
  中身 -> '$."一覧"' AS 一覧, 中身 ->> '$."件数"' AS 件数, coalesce(中身 ->> '$."文"', '') AS 文, 中身 ->> '$."使い方"' AS 使い方 FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 手順の問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '', '', 1 FROM 事実 WHERE (種 = 'JSONを読む' AND 読めた = 0) OR (種 = 'nullなら' AND 型 = 'null') OR (種 = '取る' AND 当たった = 0 AND 既定 = 0)
    OR (種 = 'ない' AND ある = 1) OR (種 = '空でない' AND (ある = 0 OR 大きさ = 0)) OR (種 = '回数' AND NOT coalesce(回数 < 上限, 0))
  UNION ALL SELECT 道, '読めないファイル: ' || 道 || '。', '渡し方: ' || 道 || ' を JSON の形に直すか消してから、--set で値を渡し直す。', 2 FROM 事実 WHERE 種 = '値のファイル' AND 読めた = 0
  UNION ALL SELECT 名, '値の誤り: ' || 名 || ' が ' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(一覧)), '') || ' のどれでもない(' || 表示 || ')。渡し方: --set ' || 名 || '=<' || coalesce((SELECT group_concat(value, ' か ' ORDER BY key) FROM json_each(一覧)), '') || '> を付けて、もう一度実行する。', '', 2
    FROM 事実 WHERE 種 = 'どれか' AND NOT EXISTS (SELECT 1 FROM json_each(一覧) WHERE value IS 事実.値)
  UNION ALL SELECT '', 文, '', 1 FROM 事実 WHERE 種 = '頭' AND 件数 = 0
  UNION ALL SELECT '', CASE WHEN instr(文, '{{v}}') > 0 THEN substr(文, 1, instr(文, '{{v}}') - 1) || 表示 || substr(文, instr(文, '{{v}}') + 5) ELSE 文 END, '', 1
    FROM 事実 WHERE 種 = 'ファイルの欄' AND NOT EXISTS (SELECT 1 FROM json_each(一覧) WHERE value IS 事実.値)
  UNION ALL SELECT '', '呼び出しの誤り: --set で渡した値が、決めた形と違う(' || 文 || ')。', '渡し方: 値の名前は、確定した入力.json の欄の名前か、手順の進め方の値.json の欄の名前とし、' || 使い方, 2 FROM 事実 WHERE 種 = '渡した値の形' AND 件数 > 0
  UNION ALL SELECT '', 名 || ' の出力から決めた値が、決めた形と違う(' || 文 || ')', 名 || ' の標準出力を確かめてから、もう一度実行する。', 1 FROM 事実 WHERE 種 = '決めた値の形' AND 件数 > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, CASE WHEN 符号 = 'ENOENT' THEN 道 || ' がない。' ELSE 道 || ' を読めない(' || 符号 || ')。' END,
    CASE WHEN 符号 = 'ENOENT' THEN 次 ELSE 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。' END, 2 FROM 入 WHERE 符号 IS NOT NULL
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || CASE WHEN instr(誤り, char(10)) > 0 THEN substr(誤り, 1, instr(誤り, char(10)) - 1) ELSE 誤り END || ')。', 次, 2 FROM 入 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 道, 道 || ' の形の確かめを実行できない。', '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', 2 FROM 入 WHERE 結果 = 2
  UNION ALL SELECT 道, 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || (SELECT count(*) FROM 行) || ' 件。' || (SELECT 文 FROM 行 ORDER BY k LIMIT 1) || ')。', 次, 2
    FROM 入 WHERE 結果 NOT IN (0, 2) AND EXISTS (SELECT 1 FROM 行)
  UNION ALL SELECT * FROM 手順の問題;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', CASE WHEN 結果 = 2 THEN 元の行 WHEN 結果 <> 0 THEN (SELECT json_group_array(文 ORDER BY k) FROM 行) ELSE '[]' END FROM 入;
