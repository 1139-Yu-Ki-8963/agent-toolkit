-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 入力の確かめ.sql
-- 確定した入力、spec.db を開けたか、spec.db の中身が書いたあとに変わったかの合否。仕様台帳の検査.mjs が、確かめる入力だけを渡して流す
-- 入力: 引数({pos, named, 読める(3 つのフォルダを読めるか)}。形が違うときは null)、台帳({道, ある, 誤り(開けなかった理由)})、封({道, 書いた, 今(spec.db の中身の指紋)})
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS a, ifnull(json_array_length(中身, '$.pos') = 1 AND 中身 ->> '$.named."--docs"' <> '' AND 中身 ->> '$.named."--code"' <> '' AND 中身 ->> '$.named."--tests"' <> '', 0) AS 良 FROM ファイル WHERE 名前 = '引数';
CREATE TABLE 台 AS SELECT 中身 ->> '$."道"' AS p, 中身 ->> '$."ある"' AS ある, 中身 ->> '$."誤り"' AS 誤, json(全部の語('版\(schema_version (.+?)\)が、スキルの版\(.+?\)と違う', ifnull(中身 ->> '$."誤り"', ''))) ->> '$[0]' AS 版, 中身 ->> '$."スキルの版"' AS 正 FROM ファイル WHERE 名前 = '台帳';
CREATE TABLE 封 AS SELECT 中身 ->> '$."道"' AS p, 中身 ->> '$."書いた"' AS 書, 中身 ->> '$."今"' AS 今 FROM ファイル WHERE 名前 = '封';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '入力を確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の組でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" check-inputs "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" の形で、もう一度実行する', 2 FROM a WHERE NOT 良
  UNION ALL SELECT * FROM (SELECT 名, 名 || 'のフォルダ ' || (a ->> ('$.named."' || 欄 || '"')) || ' を読めない', 名 || 'のフォルダのパスを確かめてから、もう一度実行する', 1 FROM a, (SELECT column1 AS n, column2 AS 名, column3 AS 欄 FROM (VALUES (0, '設計の文書', '--docs'), (1, 'コード', '--code'), (2, 'テスト', '--tests'))) WHERE 良 AND NOT a ->> ('$."読める"[' || n || ']') ORDER BY n)
  UNION ALL SELECT p, iif(版 IS NULL, p || ' を読めない' || ifnull('(' || 誤 || ')', ''), 'spec.db の版 ' || 版 || ' がスキルの版 ' || 正 || ' と違う'), iif(版 IS NULL, 'generating-specification-ledger で spec.db を作ってから、もう一度実行する', 'spec.db の版に合うスキルの版を入れてから、もう一度実行する'), 1 FROM 台 WHERE NOT ある OR 誤 IS NOT NULL
  UNION ALL SELECT p, p || iif(書 IS NULL, ' の今の回が、欄「書いた中身の指紋」を持たない(前の版のスキルが書いた回か、ほかの作業が欄を消した回)', ' の中身が、今の回を書いたあとに変わった'), iif(書 IS NULL, 'もう一度スキルを実行し、step 3-1(今の文書、コード、テストの読み直し)からやり直す', 'ほかの作業が spec.db を変えていないかを確かめ、残したい変更があれば写しをとってから、もう一度実行する'), 1 FROM 封 WHERE 書 IS NOT 今;
-- ■ 指摘の条件.sql
-- 目的: 仕様台帳の検査.mjs の collectFindings が指摘にする物(孤立、抜け、問い合わせ、ずれ)の条件と、指摘の引用を確かめの対象から外す条件(不在)を決める。指摘の中身(場所、引用、文)は JavaScript が組み立てる
-- 入力: 事実(中身){仕様: [{番, 状態, 記号: [列ごとの重さ]}], 問い中: [「同じ仕様か」の問い合わせ中の仕様の番号], 対象外: [工程の列の名前], 問い合わせ: [{種, 種の全部, 列, 要件の状態, 記載(今の記載があるか), 仕様}], つながり: [[上の工程, 下の工程]], 端: [つながりの組ごとに [{状態, 上状態, 下状態, 元指紋, 元今, 先指紋, 先今, 相手(下の端があるか), 試験(今のテストが番号を持つか), 文書(下の端の場所があるか), a, b}]]}
-- 出す物: 仕様(並びの順に {孤立, 不在, 抜け: [列の番号]})、問い合わせ(並びの順に {指摘, 不在})、つながり(並びの順に、指摘にするか)、端(組ごと、並びの順に、指摘にしないなら null、するなら {下, 何, 不在})
-- 名前に NUL の字があっても字が切れないように、列と番号は JSON の書き方のまま比べる。状態、指紋、種の全部と要件の状態は「型:全部のバイトの 16 進」で受け取る(node:sqlite が NUL の字の手前で切るため)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外 AS SELECT '"' || x.value || '"' AS 列 FROM 事, json_each(事.d, '$."対象外"') x;
CREATE TABLE 中 AS SELECT 事.d -> x.fullkey AS 番 FROM 事, json_each(事.d, '$."問い中"') x;
CREATE TABLE 仕 AS SELECT e.key AS k, e.value -> '$."番"' AS 番, e.value -> '$."状態"' IS NOT '"有効"' AS 無効, e.value AS v FROM 事, json_each(事.d, '$."仕様"') e;
-- 両端のハッシュ値がないつながりは、違うと数えない
CREATE TABLE 端 AS SELECT p.key AS g, r.key AS k, r.value AS v,
    r.value ->> '$."相手"' = 0 AS 消,
    ifnull(nullif(r.value -> '$."元指紋"', 'null') <> nullif(r.value -> '$."元今"', 'null'), 0) AS 元違,
    ifnull(nullif(r.value -> '$."先指紋"', 'null') <> nullif(r.value -> '$."先今"', 'null'), 0) AS 先違
  FROM 事, json_each(事.d, '$."端"') p, json_each(p.value) r;
CREATE VIEW 出す物(名前, 中身) AS
  -- 有効でない仕様は孤立とし、抜けは数えない。有効な仕様は、重さが 4(✕)の列を抜けにする。孤立と問い合わせ中の仕様は、今のファイルに文がないので、引用を確かめない
  SELECT '仕様', json_group_array(json(v) ORDER BY k) FROM (SELECT k, json_object('孤立', 無効, '不在', 無効 OR 番 IN (SELECT 番 FROM 中),
    '抜け', json((SELECT json_group_array(s.key ORDER BY s.key) FROM json_each(仕.v, '$."記号"') s WHERE s.value = 4))) AS v FROM 仕)
  -- 「同じ仕様か」は、要件が有効でなくても、対象外の工程でも指摘にする。ほかの種類の問い合わせは、要件が有効で、列が対象外でないときに指摘にする。今の記載がなく、仕様が問い合わせ中か有効でないときは、引用を確かめない
  UNION ALL SELECT '問い合わせ', json_group_array(json(v) ORDER BY k) FROM (SELECT e.key AS k, json_object(
      '指摘', (e.value ->> '$."種の全部"' IS 'text:' || hex('同じ仕様か') OR e.value ->> '$."要件の状態"' IS 'text:' || hex('有効'))
        AND (e.value -> '$."種"' IS '"同じ仕様か"' OR NOT EXISTS (SELECT 1 FROM 外 WHERE 列 = e.value -> '$."列"')),
      '不在', e.value ->> '$."記載"' = 0 AND (e.value -> '$."仕様"' IN (SELECT 番 FROM 中) OR EXISTS (SELECT 1 FROM 仕 WHERE 番 = e.value -> '$."仕様"' AND 無効))) AS v FROM 事, json_each(事.d, '$."問い合わせ"') e)
  -- つながりは、両端の工程のどちらかが対象外なら指摘にしない。下の端の「関数」は、列「コード」に当たる
  UNION ALL SELECT 'つながり', json_group_array(v ORDER BY k) FROM (SELECT e.key AS k, NOT EXISTS (SELECT 1 FROM 外 WHERE 列 IN (e.value -> '$[0]', iif(e.value ->> '$[1]' = '関数', '"コード"', e.value -> '$[1]'))) AS v FROM 事, json_each(事.d, '$."つながり"') e)
  -- 有効なつながりの両端が有効で、下の端が消えたか、どちらかの指紋が変わったものをずれにする。今のテストが同じ番号を持つつながりは除く。引用は、下の端が変わって場所があるときだけ下の端を使う
  UNION ALL SELECT '端', json_group_array(json(組) ORDER BY g) FROM (SELECT p.key AS g, (SELECT json_group_array(json(w) ORDER BY k) FROM (SELECT k, CASE
        WHEN v ->> '$."状態"' IS 'text:' || hex('有効') AND v ->> '$."上状態"' IS 'text:' || hex('有効') AND v ->> '$."下状態"' IS 'text:' || hex('有効') AND (消 OR 元違 OR 先違) AND v ->> '$."試験"' = 0
        THEN json_object('下', 下, '何', CASE WHEN 消 THEN '消えた' WHEN NOT 消 AND 先違 THEN '下' ELSE '上' END, '不在', v -> iif(下, '$."b"', '$."a"') IN (SELECT 番 FROM 中)) END AS w
      FROM (SELECT *, NOT 消 AND 先違 AND v ->> '$."文書"' = 1 AS 下 FROM 端 WHERE g = p.key)) ) AS 組 FROM 事, json_each(事.d, '$."端"') p);
-- ■ 書いたファイル.sql
-- 仕様管理のフォルダに書いた 4 つのファイルと、指摘の引用の合否。仕様台帳の検査.mjs の write-results --verify が流す
-- 入力: 引数({pos, named}。形が違うときは null)、指摘(spec.db から決め直した抜けとずれの一覧)、事実(票の外れ、要確認、仕様、記録(今の回の検査の結果)、sarif の誤り(JSON として読めないとき)、開けない、つながりの一覧と一覧の外れ)、値の dump、票、sarif(spec.db から作り直した字。ファイルがそろわないときは渡さない)、スキルのフォルダ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT q, j, 形, ifnull(json_array_length(q, '$.pos') = 1 AND q ->> '$.named."--docs"' <> '' AND q ->> '$.named."--code"' <> '' AND q ->> '$.named."--tests"' <> '', 0) AS 良, EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'dump') AS 済
  FROM (SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '引数') AS q, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/検査の指摘.schema.json' AS 形);
CREATE TABLE 道 AS SELECT column1 AS n, 道(q ->> '$.pos[0]', column2) AS p, 道(q ->> '$.pos[0]', 'spec.db') AS 台帳, column3 AS 元 FROM a, (VALUES (1, 'spec.db', NULL), (2, 'spec.sql', 'dump'), (3, '仕様管理票.html', '票'), (4, '検査の指摘.sarif.json', 'sarif')) WHERE 良;
CREATE TABLE 形の答 AS SELECT p, 読み解く(全文(p)) AS v, 形の外れ(形, p) AS r FROM a, 道 WHERE n = 4 AND 済 AND j ->> '$."sarif の誤り"' IS NULL;
-- 引用は、SARIF が形に合うときだけ確かめる。引用を 1 件も確かめないまま合格しないように、つながりの一覧が外れたら止まる
CREATE TABLE 一覧 AS SELECT v, l ->> '配列' AS 配列, l ->> 'ファイルの欄' AS f欄, l ->> '行の欄' AS n欄, l ->> '引用の欄' AS q欄, CASE WHEN 外 <> '[]' THEN (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(外)) WHEN 数 <> 1 OR l ->> '種類' <> '引用' THEN '/つながり: 種類が「引用」の 1 件でない' END AS 外れ
  FROM (SELECT v, j -> '$."一覧"."つながり"[0]' AS l, json_array_length(j, '$."一覧"."つながり"') AS 数, j -> '$."一覧の外れ"' AS 外 FROM a, 形の答 WHERE r ->> '$.code' = 0);
CREATE TABLE 結果 AS SELECT e.key AS k, e.value ->> '$.properties."番号"' AS 番, e.value ->> 'baselineState' IS 'absent' AS 前, e.value ->> '$.properties."引用の番号"' AS 元, 指す(e.value, f欄) AS f, 指す(e.value, n欄) ->> '$' AS n, 指す(e.value, q欄) ->> '$' AS q
  FROM (SELECT *, 指す(v, 配列) AS 件 FROM 一覧 WHERE 外れ IS NULL), json_each(iif(json_type(件) = 'array', 件, '[]')) e;
CREATE INDEX 結果の番 ON 結果(番, k);
-- 欄「引用の番号」を持つ結果の引用は、その番号の結果が持つ文にする
CREATE TABLE 引用 AS SELECT k, 番, 前, 元, iif(json_type(f) = 'text', f ->> '$', '') AS f, n, iif(元 IS NULL, q, (SELECT q FROM 結果 x WHERE x.番 = 結果.元 ORDER BY k DESC LIMIT 1)) AS q FROM 結果;
CREATE INDEX 引用の番 ON 引用(番, 前, k);
-- ファイルのパスは「指定されたフォルダの名前/中の相対パス」の形なので、先頭の名前が合うフォルダの親を、パスの起点にする
CREATE TABLE 起点 AS SELECT e.key AS o, 名前(e.value) || '/' AS 頭, 親(解く(e.value)) AS 親 FROM a, json_each(json_array(q ->> '$.named."--docs"', q ->> '$.named."--code"', q ->> '$.named."--tests"')) e WHERE 良;
-- 今の文書にない仕様、「同じ仕様か」の問い合わせ中の仕様、場所か引用を持たない指摘と、前の回だけの結果(absent)は、突き合わせる行がないので除く
CREATE TABLE 突 AS SELECT k, 番, f, n, q, iif(f <> '' AND n <> 0 AND そろえ(q) <> '', 1, 0) AS 有, (SELECT 道(親, f) FROM 起点 WHERE substr(f, 1, length(頭)) = 頭 AND 在るか(道(親, f)) ORDER BY o LIMIT 1) AS p
  FROM (SELECT x.key AS k, x.value ->> '番号' AS 番, y.f, y.n, y.q FROM 一覧, ファイル i, json_each(i.中身) x LEFT JOIN 引用 y ON y.k = (SELECT max(k) FROM 引用 z WHERE z.番 = x.value ->> '番号' AND z.前 = 0)
    WHERE 外れ IS NULL AND i.名前 = '指摘' AND NOT ifnull(x.value ->> '不在', 0) AND ifnull(x.value ->> 'file', '') <> '' AND ifnull(x.value ->> 'line', 0) <> 0 AND そろえ(x.value ->> 'quote') <> '');
-- 表の行はセルごとに、続きの行がある箇条書きは先頭の行の文と比べる
CREATE TABLE 片 AS SELECT k, 番, f, n, p, 行, row_number() OVER (PARTITION BY k ORDER BY c.key) - 1 AS i, c.value AS q
  FROM (SELECT *, 全部の語('^\s*(?:[-*+]|\d+[.)])\s+(.*)$', 行) ->> '$[0]' AS 本 FROM (SELECT *, ifnull(行の文(p, n), '') AS 行 FROM 突 WHERE 有 AND p IS NOT NULL)),
  json_each(CASE WHEN substr(刈る(行), 1, 1) = '|' THEN 分ける(q, ' \| ') WHEN instr(そろえ(行), そろえ(q)) = 0 AND そろえ(本) <> '' AND instr(そろえ(q), そろえ(本)) = 1 THEN json_array(本) ELSE json_array(q) END) c WHERE そろえ(c.value) <> '';
CREATE TABLE 件数 AS SELECT p, (SELECT count(*) FROM json_each(v, '$.runs[0].results') WHERE type <> 'object' OR value ->> 'baselineState' IS NOT 'absent') AS 数, (SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '指摘') AS 全, json_type(j, '$."記録"') = 'object' AS 記, j ->> '$."記録"."抜け"' AS 抜, j ->> '$."記録"."ずれ"' AS ず
  FROM a, 形の答 WHERE v ->> '$.version' = '2.1.0' AND json_type(v, '$.runs[0].results') = 'array';
CREATE TABLE 外れ AS SELECT n AS o, 0 AS i, 0 AS i2, p || ' がない' AS 文 FROM 道 WHERE NOT 在るか(p)
  UNION ALL SELECT 5, 0, 0, p || ' を開けない(' || (j ->> '$."開けない"') || ')' FROM a, 道 WHERE n = 1 AND j ->> '$."開けない"' IS NOT NULL
  UNION ALL SELECT 7, 0, 0, p || ' の今の回に、検査の結果がない' FROM a, 道 WHERE n = 1 AND 済 AND json_type(j, '$."記録"') = 'null'
  UNION ALL SELECT 8, e.key, 0, p || ': ' || e.value FROM a, 道, json_each(j, '$."票の外れ"') e WHERE n = 3
  -- 同じ spec.db なら同じ字になる。作り直した字と比べる
  UNION ALL SELECT CASE n WHEN 2 THEN 6 WHEN 3 THEN 9 ELSE 16 END, 0, 0, p || ' が、' || 台帳 || iif(n = 2, ' の .dump の文字と違う', ' から作り直した中身と違う') FROM a, 道 JOIN 値 ON 名前 = 元 WHERE 全文(p) <> 値 AND (n < 4 OR j ->> '$."sarif の誤り"' IS NULL)
  UNION ALL SELECT 10, 0, 0, p || ' を JSON として読めない(' || (j ->> '$."sarif の誤り"') || ')' FROM a, 道 WHERE n = 4 AND j ->> '$."sarif の誤り"' IS NOT NULL
  UNION ALL SELECT 11, e.key, 0, p || e.value FROM 形の答, json_each(r, '$.lines') e WHERE r ->> '$.code' = 1
  UNION ALL SELECT 12, k, 0, '指摘 ' || 番 || ' の欄「引用の番号」が指す ' || 元 || ' が、引用の文を持たない' FROM 引用 WHERE 元 IS NOT NULL AND ifnull(q, '') = ''
  UNION ALL SELECT 13, k, 0, '指摘 ' || 番 || iif(有, ' のファイル ' || f || ' が、指定されたフォルダにない', ' のファイル、行、引用のどれかが、検査の指摘.sarif.json の、つながりの一覧の場所にない') FROM 突 WHERE NOT 有 OR p IS NULL
  UNION ALL SELECT 13, k, i, '指摘 ' || 番 || ' の引用(/runs/0/results/' || i || '/' || 欄の道(iif(多, n欄, q欄)) || ': ' || f || iif(多, ' は ' || 字(行の数(p)) || ' 行で、' || 字(n) || ' 行がない。直し方: 行の番号を直す)', ' の ' || 字(n) || ' 行に引用がない。直し方: 行の番号か引用を直す)')
    FROM (SELECT *, n > 行の数(p) AS 多 FROM 片), 一覧 WHERE 多 OR instr(そろえ(行), そろえ(q)) = 0
  UNION ALL SELECT 14, 0, 0, p || ' が SARIF 2.1.0 の形(version と runs[0].results)でない' FROM 形の答 WHERE v ->> '$.version' IS NOT '2.1.0' OR json_type(v, '$.runs[0].results') IS NOT 'array'
  UNION ALL SELECT 15, c.column1, 0, p || ' の results の件数 ' || 数 || iif(c.column1, ' が、spec.db から決め直した抜けとずれの合計 ' || 全 || ' 件と違う', ' が、検査の結果の抜け ' || ifnull(抜, 'undefined') || ' 件とずれ ' || ifnull(ず, 'undefined') || ' 件の合計と違う(absent の結果を除いて数えた)')
    FROM 件数, (VALUES (0), (1)) c WHERE iif(c.column1, 数 <> 全, 記 AND 数 IS NOT 抜 + ず);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の 3 つのフォルダでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" write-results --verify "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダのパス>" --code "<コードのフォルダのパス>" --tests "<テストのフォルダのパス>" の形で、もう一度実行する', 2 FROM a WHERE NOT 良
  -- 形のファイルを読めないときは、書いたファイルの外れにしない
  UNION ALL SELECT '形', '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')', 'スキルを入れ直してから、もう一度実行する', 1 FROM 形の答 WHERE r ->> '$.code' = 2
  UNION ALL SELECT 'つながりの一覧', 'references/検査の指摘.つながり.json の形の確かめに外れた(' || 外れ || ')', 'スキルを入れ直してから、もう一度実行する', 1 FROM 一覧 WHERE 外れ IS NOT NULL
  UNION ALL SELECT '書いたファイル', '書いたファイルが決めた形に合わない(' || (SELECT group_concat(文, '、' ORDER BY o, i, i2) FROM 外れ) || ')', '外れた箇所が指すファイルを確かめ、疎通、抜け、ずれを決める step から、もう一度実行する', 1 WHERE EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('要確認の件数', j -> '$."要確認"', '仕様の件数', j -> '$."仕様"')) FROM a;
-- ■ 止まる条件.sql
-- 目的: 仕様台帳の検査.mjs の read-current-entries、check-layers、write-results が、書く前に止まる条件と、止まる文を決める
-- 入力: 事実(中身)。「段」の値ごとに要る欄だけを持つ
--   上書き: {段, 上書き(--overwrite があるか), 違うファイル: [書くと中身が変わる、今あるファイルの表示の道]}。--overwrite がないときに、出す物の 止める に道を返す
--   要件の記載: {段, 件数, 文書: 設計の文書のフォルダ}。今の回: {段, 道: spec.db, ある}。検査の結果: {段, 道, ある}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 事 AS SELECT 中身 AS d, 中身 ->> '$."段"' AS 段 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '要件の記載', '今の文書に要件の記載がない(' || (d ->> '$."文書"') || ')', '文書のフォルダのパスを確かめてから、もう一度実行する(要件の文書は、前の回の spec.db に残る読み方が決める要件のフォルダに置く)', 1 FROM 事 WHERE 段 = '要件の記載' AND d ->> '$."件数"' = 0
  UNION ALL SELECT '今の回', (d ->> '$."道"') || ' に今の回がない(今の文書、コード、テストを読み直していない)', '今の文書、コード、テストを読み直す step を行ってから、もう一度実行する', 1 FROM 事 WHERE 段 = '今の回' AND NOT d ->> '$."ある"'
  UNION ALL SELECT '検査の結果', (d ->> '$."道"') || ' に今の回の検査の結果がない(疎通、抜け、ずれを決めていない)', '疎通、抜け、ずれを決める step を行ってから、もう一度実行する', 1 FROM 事 WHERE 段 = '検査の結果' AND NOT d ->> '$."ある"';
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める', json_group_array(f.value ORDER BY f.key) FROM 事, json_each(事.d, '$."違うファイル"') f WHERE 段 = '上書き' AND NOT d ->> '$."上書き"';
-- ■ 表示の結果.sql
-- 仕様管理票の結果の表示。値: 先=<仕様管理のフォルダ> 要確認=<件数> 仕様=<件数> 変更なし1..=<変更なしのファイルのパス>(0 個以上)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '先') dir, (SELECT 値 FROM 値 WHERE 名前 = '要確認') n, (SELECT 値 FROM 値 WHERE 名前 = '仕様') t;
-- OS と渡されたパスの書き方によらず同じ形で表示するため、末尾の区切りを除き、「\」を「/」にそろえる
CREATE TABLE b AS SELECT replace(rtrim(coalesce(dir, ''), '/\'), '\', '/') base FROM v;
CREATE TABLE 同 AS SELECT replace(値, '\', '/') p FROM 値 WHERE 名前 GLOB '変更なし*';
CREATE TABLE 名(順 INTEGER, x TEXT);
INSERT INTO 名 VALUES (1, 'spec.db'), (2, 'spec.sql'), (3, '仕様管理票.html'), (4, '検査の指摘.sarif.json');
CREATE TABLE 行 AS SELECT 順, '- ' || x || ': ' || base || '/' || x || CASE WHEN EXISTS(SELECT 1 FROM 同 WHERE p = base || '/' || x OR substr(p, -length(x) - 1) = '/' || x) THEN '(変更なし)' ELSE '' END l FROM 名, b;
INSERT INTO 行 SELECT 0, '**仕様管理票を検査しました**';
INSERT INTO 行 SELECT 8, '- 要確認の件数: ' || CAST(n AS INTEGER) || ' 件' FROM v;
INSERT INTO 行 SELECT 9, '- 仕様の件数: ' || CAST(t AS INTEGER) || ' 件' FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '表示の引数が、先:= と、0 以上の整数の 要確認:= と 仕様:= と、変更なし<番号>:=(書き出すファイルのパス。0 個以上)の形でない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/表示の結果.sql" 先:="<仕様管理のフォルダ>" 要確認:=<要確認の件数> 仕様:=<仕様の件数> [変更なし1:="<パス>"...] の形で、もう一度実行する', 2
  FROM v WHERE coalesce(dir, '') = '' OR NOT regexp('^[0-9]+$', coalesce(n, '')) OR NOT regexp('^[0-9]+$', coalesce(t, ''));
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(l) FROM (SELECT l FROM 行 ORDER BY 順);
-- ■ 見本の先の確かめ.sql
-- 見本の書く先が既にあるかと、見本を作る途中の子が止まったかを決める。make-sample.mjs が、値「先」(書く先の 仕様管理/ のパス)と「あるか」(あれば 1)か、値「子」(子の名前)と「終了」(終了コード)と「文」(子の出力)を渡す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '書く先', p.値 || ' が既にある', '見本のフォルダを、仕様管理/ を持たない別のフォルダにして、もう一度実行する', 2
    FROM 値 p, 値 e WHERE p.名前 = '先' AND e.名前 = 'あるか' AND e.値 = '1'
  UNION ALL SELECT '途中', '見本を作る途中の ' || n.値 || ' が終了コード ' || c.値 || ' で終わった(' || t.値 || ')', '見本のもとのスクリプトと scripts/tests/ のテストを確かめてから、もう一度実行する', iif(n.値 = 'write-results.mjs --verify', 1, 5)
    FROM 値 n, 値 c, 値 t WHERE n.名前 = '子' AND c.名前 = '終了' AND t.名前 = '文' AND c.値 <> '0';
-- ■ 記録の確かめ.sql
-- spec.db の回の検査の記録、前の回の読み方、「同じ仕様か」の問い合わせの中身の合否と止まる文。仕様台帳の検査.mjs が、確かめる入力だけを渡して流す
-- 入力: 検査の記録({回: [{id, 文: reading_config}], 記録の回: [形を確かめる回の番号], 値: 形を確かめる値の JSON の字})、前の回({id, 文, 値} か {id, 文, 誤り(読み方の確かめの理由)})、
--   問い合わせ({行: [{id, 文: detail}], 値, 仕様: {工程: [番号]}, 記載: [{entry_id, layer}]})。値が null か無いときは、形を確かめない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 記 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '検査の記録';
CREATE TABLE 前 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '前の回';
CREATE TABLE 問 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '問い合わせ';
-- 渡された値を、references/ の形のファイルで確かめる
CREATE TABLE 形の答 AS SELECT 源, 形の外れ(道(道(スキルのフォルダ(), 'references'), 形 || '.schema.json'), NULL, v) AS r FROM (
  SELECT '記録' AS 源, '検査の記録' AS 形, f ->> '$."値"' AS v FROM 記
  UNION ALL SELECT '前', '文書の読み方の設定', f ->> '$."値"' FROM 前
  UNION ALL SELECT '問', '問い合わせの中身', f ->> '$."値"' FROM 問) WHERE v IS NOT NULL;
-- NUL と片方だけのサロゲートは、SQL の字で切れるか別の字になるので、外れの行の JSON の中の書き方を「U+E000 と 16 進 4 字」に替える(U+E000 と U+E001 の字そのものも同じ形にする)。仕様台帳の検査.mjs が、理由を出すときに戻す
CREATE VIEW 外れ(源, j) AS SELECT 源,
  replace(replace(replace(replace(replace(replace(r -> '$.lines', char(57344), char(57344) || 'e000'), char(57345), char(57344) || 'e001'),
    '\\', char(57345)), '\u0000', char(57344) || '0000'), '\ud', char(57344) || 'd'), char(57345), '\\')
  FROM 形の答;

-- 回の文が JSON として読めないか、組でないときの外れの内容。json_valid は 1,000 段を超える入れ子を読めないので、JSON.parse と同じ読み方の 読み解く で見る
CREATE VIEW 回の文(源, n, id, 内容) AS
  SELECT 源, n, id, CASE WHEN 読み解く(文) IS NULL THEN 'JSON として読めない' WHEN 読み解く(文) NOT GLOB '{*' THEN '全体が組でない' END FROM (
    SELECT '記録' AS 源, e.key AS n, e.value ->> '$.id' AS id, e.value ->> '$."文"' AS 文 FROM 記, json_each(f, '$."回"') e
    UNION ALL SELECT '前', 0, f ->> '$.id', f ->> '$."文"' FROM 前);
-- 形の外れの文は「/<一覧の中の位置>」で始まるので、最初の文の位置を、見せる番号に直すために取り出す
CREATE VIEW 外れの位置(源, i) AS
  SELECT 源, ifnull(json(全部の語('^/([0-9]+)', j ->> '$[0]')) ->> '$[0]', 0) + 0 FROM 外れ WHERE 源 <> '前' AND json_array_length(j) > 0;
-- 検査の記録の外れの内容は、その回の文だけを残し、ユーザーにない一覧の中の位置を先頭から除く
CREATE VIEW 記録の形(id, 内容) AS
  SELECT f ->> ('$."記録の回"[' || i || ']'), coalesce(nullif((
      SELECT group_concat(CASE WHEN substr(e.value, 1, length(i) + 1) = '/' || i THEN substr(e.value, length(i) + 2) ELSE e.value END, ' ' ORDER BY e.key)
      FROM json_each(j) e WHERE substr(e.value, 1, length(i) + 2) IN ('/' || i || '/', '/' || i || ':')), ''),
    (SELECT group_concat(e.value, ' ' ORDER BY e.key) FROM json_each(j) e))
  FROM 記, 外れ x, 外れの位置 p WHERE x.源 = '記録' AND p.源 = '記録';
-- 読み方の確かめの理由は一時のファイルのパスを含むので、括弧の中の外れの内容だけを残す
CREATE VIEW 前の形(id, 内容) AS
  SELECT f ->> '$.id', CASE WHEN json_array_length(j) > 0 THEN (SELECT group_concat(e.value, ' ' ORDER BY e.key) FROM json_each(j) e)
    ELSE replace(coalesce(json(全部の語('が形に合わない\((.*)\)$', f ->> '$."誤り"')) ->> '$[0]', f ->> '$."誤り"'), char(57344), char(57344) || 'e000') END
  FROM 前 LEFT JOIN 外れ ON 源 = '前' WHERE json_array_length(j) > 0 OR f ->> '$."誤り"' IS NOT NULL;

-- 問い合わせの中身に同じ名前の欄が 2 回あるとき、SQLite は前の値を、JSON.parse は後ろの値を使うので、読み直す で JSON.parse が読んだ値を書き直した字にしてから読む
CREATE VIEW 問い合わせの行(i, id, 文, d) AS SELECT e.key, e.value ->> '$.id', e.value ->> '$."文"', CASE WHEN json_valid(e.value ->> '$."文"') THEN 読み直す(e.value ->> '$."文"') ELSE '{}' END FROM 問, json_each(f, '$."行"') e;
CREATE TABLE 仕様(layer TEXT, no TEXT);
INSERT INTO 仕様 SELECT l.key, e.value FROM 問, json_each(f, '$."仕様"') l, json_each(l.value) e;
CREATE TABLE 記載(id, layer TEXT);
INSERT INTO 記載 SELECT e.value ->> '$.entry_id', e.value ->> '$.layer' FROM 問, json_each(f, '$."記載"') e;
CREATE INDEX i_仕様 ON 仕様(layer, no);
CREATE INDEX i_記載 ON 記載(id, layer);
CREATE VIEW 問い合わせの外れ(段, n, m, id, 内容) AS
  SELECT 1, i, 0, id, 'JSON として読めない' FROM 問い合わせの行 WHERE 読み解く(文) IS NULL
  UNION ALL SELECT 2, 0, 0, (SELECT id FROM 問い合わせの行 r WHERE r.i = p.i), (SELECT group_concat(e.value, ' ' ORDER BY e.key) FROM 外れ x, json_each(x.j) e WHERE x.源 = '問') FROM 外れの位置 p WHERE 源 = '問'
  UNION ALL SELECT 3, r.i, p.key, r.id, '仕様 ' || (p.value ->> '$.spec_no') || ' が' || (r.d ->> '$.layer') || 'の表にない' FROM 問い合わせの行 r, json_each(r.d, '$.prev') p
    WHERE NOT EXISTS (SELECT 1 FROM 仕様 s WHERE s.layer = r.d ->> '$.layer' AND s.no = p.value ->> '$.spec_no')
  -- 大きい entry_id の書き方を JavaScript の字にそろえるため、表示 で字にする
  UNION ALL SELECT 3, r.i, 1000000 + c.key, r.id, '記載 ' || 表示(c.value -> '$.entry_id') || ' が今の記載の表にない' FROM 問い合わせの行 r, json_each(r.d, '$.cur') c
    WHERE NOT EXISTS (SELECT 1 FROM 記載 k WHERE k.id = c.value ->> '$.entry_id' AND k.layer = r.d ->> '$.layer');

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 段, n, 0 AS m, '回 ' || id AS 場所, 'spec.db の回 ' || id || iif(源 = '前', ' の文書の読み方が形に合わない(', ' の検査の記録が形に合わない(') || 内容 || ')' AS 理由, 'spec.db を、版の記録(git など)で壊れる前に戻すか、generating-specification-ledger で作り直してから、もう一度実行する' AS 直し方, 1 AS 終了 FROM 回の文 WHERE 内容 IS NOT NULL
  -- 形のファイルを読めないときは、回の文の外れのあと、形の外れより先に止まる
  UNION ALL SELECT 2, -1, 0, '形', '形の確かめを行えない(' || (SELECT group_concat(e.value, ' ' ORDER BY e.key) FROM json_each(x.j) e) || ')', 'スキルを入れ直してから、もう一度実行する', 1 FROM 形の答 a, 外れ x WHERE a.源 = x.源 AND a.r ->> '$.code' = 2
  UNION ALL SELECT 2, 0, 0, '回 ' || id, 'spec.db の回 ' || id || ' の検査の記録が形に合わない(' || 内容 || ')', 'spec.db を、版の記録(git など)で壊れる前に戻すか、generating-specification-ledger で作り直してから、もう一度実行する', 1 FROM 記録の形
  UNION ALL SELECT 2, 0, 0, '回 ' || id, 'spec.db の回 ' || id || ' の文書の読み方が形に合わない(' || 内容 || ')', 'spec.db を、版の記録(git など)で壊れる前に戻すか、generating-specification-ledger で作り直してから、もう一度実行する', 1 FROM 前の形
  UNION ALL SELECT 段, n, m, '問い合わせ ' || id, 'spec.db の問い合わせ ' || id || ' の中身が形に合わない(' || 内容 || ')。前の版のスキルが書いた問い合わせのときも、この形に合わない', 'もう一度スキルを実行し、step 3-1(今の文書、コード、テストの読み直し)からやり直す', 1 FROM 問い合わせの外れ
) ORDER BY 段, n, m;
