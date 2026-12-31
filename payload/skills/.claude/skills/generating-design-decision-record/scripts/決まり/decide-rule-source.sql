-- step 4-1: ルールの場所 1 件が雛形の一覧の雛形(ZIP のファイル、展開したフォルダ、トップの URL)かを見分け、雛形を使うか、作り直さないか、使わないかを決めて、一時フォルダの source-<番号>.json に書く。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/decide-rule-source.sql --確かめ existing=../references/既にあるDESIGN.md.schema.json:決まり/形だけ.sql 場所:=<場所> 一時:=<一時フォルダ> 番号:=<番号> "existing=<一時フォルダ>/既にある DESIGN.md.json"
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
  SELECT 1, '決まり/decide-rule-source.sql の引数が、場所、一時フォルダ、番号の 3 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" read-rule-documents "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。', 2 FROM 呼び誤り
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
