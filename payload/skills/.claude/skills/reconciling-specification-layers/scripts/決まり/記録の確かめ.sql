-- spec.db の回の検査の記録、前の回の読み方、「同じ仕様か」の問い合わせの中身の合否と止まる文。仕様台帳の検査.mjs が、確かめる入力だけを渡して流す
-- 入力: 検査の記録({回: [{id, 文: reading_config}], 記録の回: [形を確かめる回の番号], 値: 形を確かめる値の JSON の字})、前の回({id, 文, 値} か {id, 文, 誤り(読み方の確かめの理由)})、
--   問い合わせ({行: [{id, 文: detail}], 値, 仕様: {工程: [番号]}, 記載: [{entry_id, layer}]})。値が null か無いときは、形を確かめない
-- 終了コード 127 は、前提ツール(Ajv 一式)を読めない。本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く。形のファイルを読めないときは 1 のまま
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
  -- 形のファイルか Ajv を読めないときは、回の文の外れのあと、形の外れより先に止まる
  UNION ALL SELECT 2, -1, 0, '形', '形の確かめを行えない(' || (SELECT group_concat(e.value, ' ' ORDER BY e.key) FROM json_each(x.j) e) || ')', iif(instr(x.j, '(Ajv を入れていない)') + instr(x.j, ' から Ajv 一式を読めない(') > 0, 'step 1-2 へ進む(前提ツール(ajv、ajv-formats、ajv-keywords)を入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 'スキルを入れ直してから、もう一度実行する'), iif(instr(x.j, '(Ajv を入れていない)') + instr(x.j, ' から Ajv 一式を読めない(') > 0, 127, 1) FROM 形の答 a, 外れ x WHERE a.源 = x.源 AND a.r ->> '$.code' = 2
  UNION ALL SELECT 2, 0, 0, '回 ' || id, 'spec.db の回 ' || id || ' の検査の記録が形に合わない(' || 内容 || ')', 'spec.db を、版の記録(git など)で壊れる前に戻すか、generating-specification-ledger で作り直してから、もう一度実行する', 1 FROM 記録の形
  UNION ALL SELECT 2, 0, 0, '回 ' || id, 'spec.db の回 ' || id || ' の文書の読み方が形に合わない(' || 内容 || ')', 'spec.db を、版の記録(git など)で壊れる前に戻すか、generating-specification-ledger で作り直してから、もう一度実行する', 1 FROM 前の形
  UNION ALL SELECT 段, n, m, '問い合わせ ' || id, 'spec.db の問い合わせ ' || id || ' の中身が形に合わない(' || 内容 || ')。前の版のスキルが書いた問い合わせのときも、この形に合わない', 'もう一度スキルを実行し、step 3-1(今の文書、コード、テストの読み直し)からやり直す', 1 FROM 問い合わせの外れ
) ORDER BY 段, n, m;
