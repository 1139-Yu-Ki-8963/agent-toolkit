-- 出力先のフォルダと工程から、テストケースの JSON と HTML を書くフォルダを 1 つに決めて 1 行で出す(step 2-2)。単体は出力先そのもの、結合と総合は <出力先>/<業務の名前>。
-- 入力は 出力先:=<出力先のフォルダ>、工程:=<単体、結合、総合>、シナリオ=<シナリオの JSON のパス>(結合と総合で必須)。相対の出力先は相対のまま出す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '出力先' AND 値 <> '') AS o, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 工程, (SELECT 値 FROM 値 WHERE 名前 = 'シナリオのパス') AS s,
  (SELECT 中身 ->> '$."入力の定義"."業務の名前"' FROM ファイル WHERE 名前 = 'シナリオ' AND json_type(中身, '$."入力の定義"."業務の名前"') = 'text') AS 業務;
-- 道の整理(区切りの重なりと . と .. を片付ける。POSIX の path.normalize と同じ並び)。kind は 出力先 か 業務
CREATE VIEW 元の道(kind, p) AS SELECT '出力先', o FROM v WHERE o IS NOT NULL UNION ALL SELECT '業務', o || '/' || 業務 FROM v WHERE o IS NOT NULL AND 業務 IS NOT NULL;
CREATE VIEW 整えた道(kind, p) AS WITH RECURSIVE
  部(kind, i, s) AS (SELECT kind, j.key, j.value FROM 元の道, json_each(分ける(p, '/+')) j),
  r(kind, i, 積, abs) AS (
    SELECT kind, 0, '', substr(p, 1, 1) = '/' FROM 元の道
    UNION ALL SELECT r.kind, r.i + 1, CASE
      WHEN 部.s IN ('', '.') THEN 積
      WHEN 部.s <> '..' THEN CASE WHEN 積 = '' THEN 部.s ELSE 積 || '/' || 部.s END
      WHEN 積 = '' THEN CASE WHEN abs THEN '' ELSE '..' END
      WHEN 積 = '..' OR substr(積, -3) = '/..' THEN 積 || '/..'
      ELSE rtrim(rtrim(積, replace(積, '/', '')), '/') END, abs
    FROM r JOIN 部 ON 部.kind = r.kind AND 部.i = r.i)
  SELECT kind, CASE WHEN abs THEN '/' || 積 WHEN 積 = '' THEN '.' ELSE 積 END FROM r WHERE i = (SELECT count(*) FROM 部 WHERE 部.kind = r.kind);
-- macOS は、同じ名前を NFC と NFD の 2 通りで返すことがあるので、実体の道を NFC にそろえて比べる
CREATE VIEW 先 AS SELECT p AS f, NFC(ifnull(実体(p), 解く(p))) AS f実, NFC(ifnull(実体(親(解く((SELECT s FROM v)))), 解く(親(解く((SELECT s FROM v)))))) AS s実 FROM 整えた道 WHERE kind = '業務';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS 順, '引数' AS 場所, '引数が、出力先:=<出力先のフォルダ> 工程:=<工程> [シナリオ=<シナリオの JSON のパス>] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
      WHERE o IS NULL OR ifnull(工程, '') NOT IN ('単体', '結合', '総合') OR (工程 <> '単体' AND ifnull(s, '') = '')
        OR EXISTS (SELECT 1 FROM 値 WHERE 名前 NOT IN ('出力先', '工程', 'シナリオのパス', 'シナリオの誤り', 'シナリオの整形', 'スキルのフォルダ'))
    UNION ALL SELECT 2, s, s || ' を JSON として読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')', 'シナリオの JSON のパスを確かめてから、もう一度頼む', 1 FROM v, 値 WHERE 名前 = 'シナリオの誤り' AND 工程 <> '単体'
    UNION ALL SELECT 3, s, s || ' に、欄「入力の定義」の「業務の名前」がない(古い版で作ったシナリオの JSON)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度頼む', 1 FROM v WHERE 工程 <> '単体' AND (業務 IS NULL OR 空か(業務))
    UNION ALL SELECT 4, s, '業務の名前「' || 業務 || '」は、フォルダの名前にできない', '入力の定義の業務の名前を直し、シナリオを作り直してから、もう一度頼む', 1 FROM v WHERE 工程 <> '単体' AND (業務 REGEXP '[/\\]' OR 業務 IN ('.', '..'))
    UNION ALL SELECT 5, s, 'シナリオの JSON ' || s || ' が、出力先の下の業務の名前のフォルダ ' || f || ' にない', '出力先のフォルダに、シナリオを作ったときの出力先(業務の名前のフォルダの 1 つ上のフォルダ)を指定して、もう一度頼む', 1 FROM v, 先 WHERE 工程 <> '単体' AND f実 <> s実
  ) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE
    WHEN 工程 = '単体' THEN (SELECT CASE WHEN rtrim(p, '/\') = '' THEN substr(p, 1, 1) ELSE rtrim(p, '/\') END FROM 整えた道 WHERE kind = '出力先')
    ELSE (SELECT f FROM 先) END) FROM v;
