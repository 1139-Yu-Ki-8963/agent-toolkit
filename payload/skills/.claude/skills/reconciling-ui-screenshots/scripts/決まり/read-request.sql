-- 依頼の記入 request.json を依頼の文 request.txt の引用で確かめ、既定の値を入れた確定した依頼 confirmed-request.json を書いて表示する。
-- 先に shared/確かめる.mjs の 形 で request.json を references/依頼の記入.schema.json に通してから使う。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/read-request.sql" 一時:=<一時フォルダ> [cwd:=<今のフォルダ>]
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull(nullif((SELECT 値 FROM 値 WHERE 名前 = 'cwd'), ''), '.') AS cwd;
CREATE VIEW 入 AS SELECT *, tmp || '/request.json' AS jf, tmp || '/request.txt' AS tf FROM v;
CREATE VIEW 中 AS SELECT *, 読み解く(全文(jf)) AS r, そろえ(全文(tf)) AS 本文 FROM 入;
CREATE VIEW 欄(順, 名, 無い, 引用) AS
  SELECT 1, 'repo', json_extract(r, '$.repo.answer') = 'ない', json_extract(r, '$.repo.quote') FROM 中
  UNION ALL SELECT 2, 'screens', json_array_length(r, '$.screens.answers') = 0, json_extract(r, '$.screens.quote') FROM 中
  UNION ALL SELECT 3, 'mode', json_extract(r, '$.mode.answer') = 'ない', json_extract(r, '$.mode.quote') FROM 中
  UNION ALL SELECT 4, 'widths', json_array_length(r, '$.widths.answers') = 0, json_extract(r, '$.widths.quote') FROM 中
  UNION ALL SELECT 5, 'schemes', json_array_length(r, '$.schemes.answers') = 0, json_extract(r, '$.schemes.quote') FROM 中
  UNION ALL SELECT 6, 'user', json_extract(r, '$.user.answer') = 'ない', json_extract(r, '$.user.quote') FROM 中;
CREATE VIEW 外れ(順, 行) AS
  SELECT 順, '外れ: ' || 名 || '.quote: 値がないのに引用が「ない」でない。直し方: 引用を「ない」にする' FROM 欄 WHERE 無い AND 引用 <> 'ない'
  UNION ALL SELECT 順, '外れ: ' || 名 || '.quote: 引用が依頼の文にない。直し方: 依頼の文の文字をそのまま写す' FROM 欄, 中 WHERE NOT 無い AND (引用 = 'ない' OR instr(本文, そろえ(引用)) = 0)
  UNION ALL SELECT 10 + j.key, '外れ: screens.answers: 「' || j.value || '」が / で始まらない。直し方: アプリの公開パス(例: /orders)で書く' FROM 中, json_each(中.r, '$.screens.answers') j WHERE substr(j.value, 1, 1) <> '/';
CREATE VIEW 決まらない AS SELECT group_concat(s, 'と') AS s FROM (SELECT '動作' AS s FROM 中 WHERE json_extract(r, '$.mode.answer') = '決まらない' UNION ALL SELECT '配色' FROM 中 WHERE EXISTS(SELECT 1 FROM json_each(r, '$.schemes.answers') WHERE value = '決まらない'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数 一時 がない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/read-request.sql" 一時:="<一時フォルダ>" の形で実行する', 2 FROM v WHERE tmp = ''
  UNION ALL SELECT tmp, tmp || ' に request.json か request.txt がない', '依頼の記入を書いてから、もう一度実行する', 2 FROM 入 WHERE tmp <> '' AND NOT (在るか(jf) AND 在るか(tf))
  UNION ALL SELECT jf, 'request.json を読めない', 'JSON の書き方を直してから、もう一度実行する', 2 FROM 中 WHERE tmp <> '' AND 在るか(jf) AND 在るか(tf) AND r IS NULL
  UNION ALL SELECT 'request.json', (SELECT group_concat(行, char(10)) FROM (SELECT 行 FROM 外れ ORDER BY 順)), '外れの行が挙げた欄を直して、もう一度実行する', 1 WHERE EXISTS(SELECT 1 FROM 外れ)
  UNION ALL SELECT '依頼', '依頼の文が、' || s || 'を決めていない(問いの答えが「決まらない」)', '動作は「比べる」「基準を作る」「基準を作り直す」のどれか、配色は明るい配色か暗い配色かを依頼に書いてから、もう一度実行する', 3 FROM 決まらない WHERE s IS NOT NULL;
CREATE VIEW 確定 AS SELECT json_object(
    'repo', 解く(CASE WHEN json_extract(r, '$.repo.answer') = 'ない' THEN cwd ELSE json_extract(r, '$.repo.answer') END),
    'screens', json((SELECT json_group_array(value) FROM (SELECT value, min(key) AS k FROM json_each(中.r, '$.screens.answers') GROUP BY value ORDER BY k))),
    'mode', CASE json_extract(r, '$.mode.answer') WHEN 'ない' THEN '比べる' ELSE json_extract(r, '$.mode.answer') END,
    'widths', json(CASE WHEN json_array_length(r, '$.widths.answers') = 0 THEN '[1280,375]' ELSE (SELECT json_group_array(value) FROM (SELECT DISTINCT value FROM json_each(中.r, '$.widths.answers') ORDER BY value DESC)) END),
    'schemes', json(CASE WHEN json_array_length(r, '$.schemes.answers') = 0 THEN '["light"]' ELSE (SELECT json_group_array(value) FROM (SELECT value, min(key) AS k FROM json_each(中.r, '$.schemes.answers') GROUP BY value ORDER BY k)) END),
    'user', CASE json_extract(r, '$.user.answer') WHEN 'ない' THEN '既定' ELSE json_extract(r, '$.user.answer') END) AS j FROM 中;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 解く(tmp) || '/confirmed-request.json', 'json', json(j))) FROM v, 確定
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array(json(j)) FROM 確定;
