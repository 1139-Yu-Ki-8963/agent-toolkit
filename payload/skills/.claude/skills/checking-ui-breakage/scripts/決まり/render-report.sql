-- 崩れのレポート(1 ファイルの HTML)に入れる値を作る。入力の JSON は report.json。画面の定義は assets/崩れのレポート.json
-- 使い方: node ../共通/scripts/shared/HTMLを作る.mjs <定義> <report.json> <書く HTML> photos=<photos.json> [list=<崩れの指摘の一覧> place:=<貼る文に書く一覧の場所>] --yes
-- 画面写真のパスは、カレントのフォルダからの道。base:=<フォルダ> を渡すと、そのフォルダからの道。project:=<フォルダ> は、直さないと決めた崩れの一覧を読むプロジェクト(既定はカレントのフォルダ)
-- 終了: 0 は書いた(「書いた: …」の 1 行)。2 は入力を読めないか形が違うか書けない(標準エラーに「失敗: …」)
CREATE VIEW D(j) AS SELECT j FROM 入力;
CREATE VIEW 外の(名, パス, 本文) AS SELECT 名, パス, 本文 FROM ファイル;
CREATE VIEW P(j) AS SELECT CASE WHEN json_valid((SELECT 本文 FROM 外の WHERE 名 = 'photos')) THEN (SELECT 本文 FROM 外の WHERE 名 = 'photos') END;
CREATE VIEW 基(b) AS SELECT (SELECT 本文 FROM 外の WHERE 名 = 'base');
CREATE VIEW 雛(名, s) AS SELECT 名, CASE WHEN substr(本文, -1) = char(10) THEN substr(本文, 1, length(本文) - 1) ELSE 本文 END FROM 外の WHERE 名 IN ('css', 'js');
CREATE VIEW 重さ(w, o, c) AS VALUES ('使う人が困る', 0, 'w1'), ('読みにくい', 1, 'w2'), ('気になる', 2, 'w3');
CREATE VIEW 結果色(k, c) AS VALUES ('直す', 'r-fix'), ('決める', 'r-decide'), ('問題なし', 'r-ok'), ('対象外', 'r-out'), ('別の観点に記載', 'r-out'), ('一部だけ点検', 'r-out');
-- 並びの欄
CREATE VIEW F(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.fixes') e WHERE json_type(D.j, '$.fixes') = 'array';
CREATE VIEW K(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.decisions') e WHERE json_type(D.j, '$.decisions') = 'array';
CREATE VIEW V(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.viewpoints') e WHERE json_type(D.j, '$.viewpoints') = 'array';
CREATE VIEW C(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.conditions') e WHERE json_type(D.j, '$.conditions') = 'array';
CREATE VIEW B(i, v) AS SELECT e.key, e.value FROM D, json_each(D.j, '$.baseline') e WHERE json_type(D.j, '$.baseline') = 'array';
-- 直すところの 1 件ごとの写真と枠
CREATE VIEW FP(i, v, no, s, 枠) AS
  SELECT i, v, COALESCE(v ->> '$.no', 'undefined'), (SELECT json_extract(P.j, '$.fixes."' || (v ->> '$.no') || '"') FROM P),
    json_type(v, '$.photo.frames') IS 'array' AND json_array_length(v, '$.photo.frames') > 0 FROM F;
CREATE VIEW 写真の道(順, f) AS
  SELECT 0, (SELECT j ->> '$.overview.sample' FROM P) UNION ALL SELECT 1, (SELECT j ->> '$.overview.worst' FROM P)
  UNION ALL SELECT 2 + i * 4 + k.o, s ->> k.p FROM FP, (SELECT 0 AS o, '$.sample.crop' AS p UNION ALL SELECT 1, '$.sample.full' UNION ALL SELECT 2, '$.worst.crop' UNION ALL SELECT 3, '$.worst.full') k;
CREATE VIEW 写真の実(順, 道の, 実) AS SELECT 順, f, CASE WHEN b IS NULL THEN f ELSE 道(b, f) END FROM 写真の道, 基 WHERE f IS NOT NULL;
CREATE VIEW 形の問題(順, 理由) AS
  SELECT 1, 'target、conclusion、counts、viewpoints、fixes、decisions、conditions のどれかがない' FROM D WHERE NOT COALESCE(
    json_type(j, '$.target') = 'text' AND 刈る(j ->> '$.target') <> '' AND json_type(j, '$.conclusion') = 'text' AND 刈る(j ->> '$.conclusion') <> ''
    AND COALESCE(j ->> '$.counts', 0) NOT IN (0, '') AND json_type(j, '$.viewpoints') = 'array' AND json_type(j, '$.fixes') = 'array' AND json_type(j, '$.decisions') = 'array' AND json_type(j, '$.conditions') = 'array', 0)
  UNION ALL SELECT 2, 'viewpoints が 12 の観点を持たない' FROM D WHERE COALESCE(json_array_length(j, '$.viewpoints'), 0) <> 12
  UNION ALL SELECT 3, (SELECT 道の || ' を JSON として読めない' FROM (SELECT パス AS 道の, 本文 FROM 外の WHERE 名 = 'photos') WHERE 本文 IS NOT NULL AND NOT json_valid(本文))
    WHERE EXISTS (SELECT 1 FROM 外の WHERE 名 = 'photos' AND 本文 IS NOT NULL AND NOT json_valid(本文))
  UNION ALL SELECT 3, COALESCE((SELECT パス FROM 外の WHERE 名 = 'photos'), '写真の一覧') || ' を読めない' WHERE NOT EXISTS (SELECT 1 FROM 外の WHERE 名 = 'photos' AND 本文 IS NOT NULL)
  UNION ALL SELECT 4, '写真の一覧が、まとめの 1 組か fixes を持たない' FROM P WHERE NOT COALESCE(
    json_type(j, '$.overview.sample') = 'text' AND 刈る(j ->> '$.overview.sample') <> '' AND json_type(j, '$.overview.worst') = 'text' AND 刈る(j ->> '$.overview.worst') <> '' AND json_type(j, '$.fixes') IN ('object', 'array'), 0)
  UNION ALL SELECT 100 + i * 2, '直すところ ' || no || ' の文の欄が空か、重さが違う' FROM FP WHERE NOT COALESCE(
    json_type(v, '$.title') = 'text' AND 刈る(v ->> '$.title') <> '' AND json_type(v, '$.expected') = 'text' AND 刈る(v ->> '$.expected') <> ''
    AND json_type(v, '$.actual') = 'text' AND 刈る(v ->> '$.actual') <> '' AND json_type(v, '$.fix') = 'text' AND 刈る(v ->> '$.fix') <> ''
    AND json_type(v, '$.where') = 'array' AND json_array_length(v, '$.where') > 0
    AND NOT EXISTS (SELECT 1 FROM json_each(FP.v, '$.where') w WHERE NOT COALESCE(w.type = 'object' AND json_type(w.value, '$.file') = 'text' AND 刈る(w.value ->> '$.file') <> ''
      AND (json_type(w.value, '$.line') = 'integer' OR (json_type(w.value, '$.line') = 'real' AND w.value ->> '$.line' = CAST(w.value ->> '$.line' AS INTEGER))) AND w.value ->> '$.line' >= 1 AND json_type(w.value, '$.text') = 'text', 0))
    AND ((json_type(v, '$.frameLabel') = 'text' AND 刈る(v ->> '$.frameLabel') <> '') OR NOT 枠 OR (json_type(s, '$.frames') IN ('integer', 'real') AND s ->> '$.frames' = 0))
    AND v ->> '$.weight' IN (SELECT w FROM 重さ), 0)
  UNION ALL SELECT 101 + i * 2, '直すところ ' || no || ' の写真が、ふだんのデータと点検用のデータの 1 組を持たない' FROM FP WHERE NOT COALESCE(
    json_type(s, '$.sample.full') = 'text' AND 刈る(s ->> '$.sample.full') <> '' AND json_type(s, '$.sample.crop') = 'text' AND 刈る(s ->> '$.sample.crop') <> ''
    AND json_type(s, '$.worst.full') = 'text' AND 刈る(s ->> '$.worst.full') <> '' AND json_type(s, '$.worst.crop') = 'text' AND 刈る(s ->> '$.worst.crop') <> '', 0)
  UNION ALL SELECT 100000 + i, '決めてほしいこと ' || COALESCE(v ->> '$.no', 'undefined') || ' の文の欄が空' FROM K WHERE NOT COALESCE(
    json_type(v, '$.title') = 'text' AND 刈る(v ->> '$.title') <> '' AND json_type(v, '$.expected') = 'text' AND 刈る(v ->> '$.expected') <> '' AND json_type(v, '$.actual') = 'text' AND 刈る(v ->> '$.actual') <> ''
    AND json_type(v, '$.candidates') = 'text' AND 刈る(v ->> '$.candidates') <> '' AND json_type(v, '$.recommend') = 'text' AND 刈る(v ->> '$.recommend') <> '', 0)
  UNION ALL SELECT 200000 + i, '観点 ' || (i + 1) || ' の result、values、rejected のどれかがない' FROM V WHERE NOT COALESCE(json_type(v, '$.result') = 'object' AND json_type(v, '$.values') = 'array' AND json_type(v, '$.rejected') = 'array', 0)
  UNION ALL SELECT 300000 + i, '直すところ ' || no || ' の photo、conditions、values のどれかがない' FROM FP WHERE NOT COALESCE(json_type(v, '$.photo') = 'object' AND json_type(v, '$.conditions') = 'array' AND (v ->> '$.viewpoint' IS '画面の条件' OR json_type(v, '$.values') = 'array'), 0)
  UNION ALL SELECT 400000 + i, '決めてほしいこと ' || COALESCE(v ->> '$.no', 'undefined') || ' の conditions か values がない' FROM K WHERE NOT COALESCE(json_type(v, '$.conditions') = 'array' AND json_type(v, '$.values') = 'array', 0)
  UNION ALL SELECT 500000 + i, 'ふだんの状態からある見た目 ' || (i + 1) || ' の conditions がない' FROM B WHERE json_type(v, '$.conditions') IS NOT 'array';
CREATE VIEW 問題(順, 理由) AS
  SELECT * FROM 形の問題
  UNION ALL SELECT 600000 + 順, 実 || ' を読めない(' || 読めない理由(実) || ')' FROM 写真の実 WHERE NOT EXISTS (SELECT 1 FROM 形の問題) AND 読めない理由(実) IS NOT NULL;
CREATE VIEW 絵(f, u) AS SELECT DISTINCT 道の, 画像(実) FROM 写真の実;
-- 文の中の「直すところ N」「決めてほしいこと N」を分ける
CREATE VIEW 文(s) AS
  SELECT COALESCE(v ->> k.p, '') FROM F, (SELECT '$.expected' AS p UNION ALL SELECT '$.actual' UNION ALL SELECT '$.fix') k
  UNION SELECT COALESCE(v ->> k.p, '') FROM K, (SELECT '$.expected' AS p UNION ALL SELECT '$.actual' UNION ALL SELECT '$.candidates' UNION ALL SELECT '$.recommend') k
  UNION SELECT COALESCE(v ->> '$.answer', '') FROM V;
CREATE VIEW 参照(s, a) AS SELECT s, (SELECT json_group_array(json_object('text', t, 'isRef', json(iif(kind IS '直すところ', 'true', 'false')), 'n', n) ORDER BY o) FROM (
    SELECT e.key AS o, CASE e.key % 3 WHEN 0 THEN e.value ELSE e.value || ' ' || (SELECT value FROM json_each(分ける(文.s, '(直すところ|決めてほしいこと) (\d+)')) WHERE key = e.key + 1) END AS t,
      iif(e.key % 3 = 1, e.value, NULL) AS kind, iif(e.key % 3 = 1, (SELECT value FROM json_each(分ける(文.s, '(直すところ|決めてほしいこと) (\d+)')) WHERE key = e.key + 1), '') AS n
    FROM json_each(分ける(文.s, '(直すところ|決めてほしいこと) (\d+)')) e WHERE e.key % 3 < 2) WHERE t <> '') FROM 文;
-- 「入れた値」の字
CREATE VIEW 値元(組, i, vs, 画面の条件) AS
  SELECT 'fix', i, v -> '$.values', v ->> '$.viewpoint' IS '画面の条件' FROM F
  UNION ALL SELECT 'dec', i, v -> '$.values', 0 FROM K;
CREATE VIEW 値字(組, i, t) AS SELECT 組, i, CASE WHEN 画面の条件 THEN 'なし(値によらない)' WHEN COALESCE(json_array_length(vs), 0) = 0 THEN 'なし' ELSE
    concat_ws('。',
      (SELECT group_concat(COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')', '、' ORDER BY e.key) FROM json_each(vs) e WHERE COALESCE(e.value ->> '$.sameRow', 0) IN (0, '')),
      '同じ行に入れた値: ' || (SELECT group_concat(COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')', '、' ORDER BY e.key) FROM json_each(vs) e WHERE COALESCE(e.value ->> '$.sameRow', 0) NOT IN (0, ''))) END FROM 値元;
CREATE VIEW 条件字(組, i, t) AS
  SELECT 'fix', i, COALESCE((SELECT group_concat(COALESCE(e.value, ''), '、' ORDER BY e.key) FROM json_each(v, '$.conditions') e), '') FROM F
  UNION ALL SELECT 'dec', i, COALESCE((SELECT group_concat(COALESCE(e.value, ''), '、' ORDER BY e.key) FROM json_each(v, '$.conditions') e), '') FROM K
  UNION ALL SELECT 'base', i, COALESCE((SELECT group_concat(COALESCE(e.value, ''), '、' ORDER BY e.key) FROM json_each(v, '$.conditions') e), '') FROM B;
CREATE VIEW 直す札(i, 観点, j) AS SELECT i, v ->> '$.viewpoint', json_object(
    'no', v -> '$.no', 'weight', v ->> '$.weight', 'weightClass', (SELECT c FROM 重さ WHERE w = v ->> '$.weight'), 'title', v ->> '$.title',
    'expected', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.expected', ''))), 'actual', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.actual', ''))),
    'valueText', (SELECT t FROM 値字 x WHERE x.組 = 'fix' AND x.i = FP.i), 'conditionLabel', v ->> '$.photo.conditionLabel',
    'sampleAlt', '直すところ ' || no || ' のふだんのデータの画面写真', 'sampleCrop', (SELECT u FROM 絵 WHERE f = s ->> '$.sample.crop'), 'sampleFull', (SELECT u FROM 絵 WHERE f = s ->> '$.sample.full'),
    'worstTag', COALESCE(NULLIF(v ->> '$.photo.stateLabel', ''), '点検用のデータ'), 'worstAlt', '直すところ ' || no || ' の点検用のデータの画面写真',
    'worstCrop', (SELECT u FROM 絵 WHERE f = s ->> '$.worst.crop'), 'worstFull', (SELECT u FROM 絵 WHERE f = s ->> '$.worst.full'),
    'frameText', CASE WHEN NOT 枠 THEN '赤い枠なし(画面の全体)' WHEN json_type(s, '$.frames') IN ('integer', 'real') AND s ->> '$.frames' = 0 THEN '赤い枠なし(隠れて写らない所)' ELSE v ->> '$.frameLabel' END,
    'fix', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.fix', ''))),
    'whereText', (SELECT group_concat((w.value ->> '$.file') || ':' || CAST(w.value ->> '$.line' AS INTEGER) || iif(w.value ->> '$.text' <> '', '(' || (w.value ->> '$.text') || ')', ''), '、' ORDER BY w.key) FROM json_each(FP.v, '$.where') w)) FROM FP;
CREATE VIEW 決める札(i, 観点, j) AS SELECT i, v ->> '$.viewpoint', json_object('no', v -> '$.no', 'title', v ->> '$.title',
    'expected', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.expected', ''))), 'actual', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.actual', ''))),
    'valueText', (SELECT t FROM 値字 x WHERE x.組 = 'dec' AND x.i = K.i), 'conditionsText', (SELECT t FROM 条件字 x WHERE x.組 = 'dec' AND x.i = K.i),
    'candidates', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.candidates', ''))), 'recommend', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.recommend', '')))) FROM K;
CREATE VIEW 観点の値(i, o, t) AS
  SELECT V.i, e.key, COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')' FROM V, json_each(V.v, '$.values') e WHERE V.v ->> '$.id' IS NOT '画面の条件'
  UNION ALL SELECT V.i, 1000000 + e.key, COALESCE(e.value ->> '$.label', 'undefined') || '(' || COALESCE(e.value ->> '$.item', 'undefined') || ')、' || COALESCE(e.value ->> '$.reason', 'undefined') FROM V, json_each(V.v, '$.rejected') e WHERE V.v ->> '$.id' IS NOT '画面の条件';
CREATE VIEW 観(i, j) AS SELECT i, json_object(
    'viewId', 'vp' || (i + 1), 'label', v ->> '$.label', 'question', v ->> '$.question', 'answerText', v ->> '$.answer', 'answer', json((SELECT a FROM 参照 WHERE s = COALESCE(v ->> '$.answer', ''))),
    'resultClass', COALESCE((SELECT c FROM 結果色 WHERE k = v ->> '$.result.kind'), ''),
    'resultText', CASE WHEN v ->> '$.result.kind' IN ('問題なし', '一部だけ点検') OR (v ->> '$.result.kind' = '対象外' AND v ->> '$.result.n' = 0) THEN v ->> '$.result.kind' ELSE (v ->> '$.result.kind') || ' ' || (v ->> '$.result.n') END,
    'valuesNoneLayout', json(iif(v ->> '$.id' IS '画面の条件', 'true', 'false')),
    'valuesList', json(iif(v ->> '$.id' IS NOT '画面の条件' AND EXISTS (SELECT 1 FROM 観点の値 x WHERE x.i = V.i), 'true', 'false')),
    'valuesNone', json(iif(v ->> '$.id' IS NOT '画面の条件' AND NOT EXISTS (SELECT 1 FROM 観点の値 x WHERE x.i = V.i), 'true', 'false')),
    'valueItems', json((SELECT json_group_array(t ORDER BY o) FROM 観点の値 x WHERE x.i = V.i)),
    'hasPager', json(iif((SELECT COUNT(*) FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id') >= 2, 'true', 'false')),
    'pagerCount', (SELECT COUNT(*) FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id'),
    'pagerNos', COALESCE((SELECT group_concat(F.v ->> '$.no', '、' ORDER BY F.i) FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id'), ''),
    'pagerButtons', json((SELECT json_group_array(json_object('no', no, 'index', k) ORDER BY k) FROM (SELECT F.v -> '$.no' AS raw, F.v ->> '$.no' AS no, row_number() OVER (ORDER BY F.i) AS k FROM F WHERE F.v ->> '$.viewpoint' IS V.v ->> '$.id'))),
    'fixCards', json((SELECT json_group_array(json(x.j) ORDER BY x.i) FROM 直す札 x WHERE x.観点 IS V.v ->> '$.id')),
    'decisionCards', json((SELECT json_group_array(json(x.j) ORDER BY x.i) FROM 決める札 x WHERE x.観点 IS V.v ->> '$.id'))) FROM V;
CREATE VIEW 名前の(screen) AS SELECT CASE WHEN json_type(j, '$.name') = 'text' AND 刈る(j ->> '$.name') <> '' THEN j ->> '$.name' ELSE j ->> '$.target' END FROM D;
CREATE VIEW 組(made, stop) AS SELECT CASE WHEN json_type(j, '$.data.made') = 'array' THEN j -> '$.data.made' ELSE json_array('0 件', '1 件', '1,000 件') END,
    CASE WHEN COALESCE(j ->> '$.data.stopRows', 0) IN (0, '') THEN NULL ELSE j ->> '$.data.stopRows' END FROM D;
CREATE VIEW 組の字(s) AS SELECT COALESCE((SELECT group_concat(e.value, '、' ORDER BY e.key) FROM json_each(made) e), '') || COALESCE(iif(json_array_length(made) > 0, 'と、', '') || '値がない行 ' || stop || ' 行の処理が止まる値', '') FROM 組;
CREATE VIEW した(t) AS SELECT 'ふだんのデータは、画面がふだん読むデータです。点検用のデータは、観点ごとに決まった値を入れた ' || COALESCE(j ->> '$.data.worstRows', 'undefined') || ' 行のデータです。'
    || (SELECT iif(s <> '', 'このほかに、' || s || 'の組を入れ、', '') FROM 組の字) || (SELECT COUNT(*) FROM C) || ' つの条件で、画面の要素ごとの位置と大きさを測りました。'
    || COALESCE((SELECT group_concat(e.value, 'と ' ORDER BY e.key) FROM json_each(D.j, '$.data.unmade') e WHERE json_type(D.j, '$.data.unmade') = 'array') || 'の状態は、作れないので測っていません(理由は、その観点の答えに書きました)。', '')
    || COALESCE(iif(COALESCE(j ->> '$.data.limit', 0) IN (0, ''), NULL, COALESCE(j ->> '$.data.limit.state', 'undefined') || 'の組は、画面が' || COALESCE(j ->> '$.data.limit.reason', 'undefined') || 'ため、画面に出た行を測りました。'), '') FROM D;
CREATE VIEW 一覧(file, place) AS SELECT パス, (SELECT 本文 FROM 外の WHERE 名 = 'place') FROM 外の WHERE 名 = 'list';
CREATE VIEW 中身(json) AS SELECT json_object(
  'f', COALESCE(j ->> '$.counts.fixes', 'undefined'), 'd', COALESCE(j ->> '$.counts.decisions', 'undefined'), 'o', COALESCE(j ->> '$.counts.okValues', 'undefined'),
  'baseCss', (SELECT s FROM 雛 WHERE 名 = 'css'), 'baseJs', (SELECT s FROM 雛 WHERE 名 = 'js'),
  '選ぶ', json((SELECT json_object('file', file, 'place', place, 'project', COALESCE((SELECT 本文 FROM 外の WHERE 名 = 'project'), 絶対の道('.')), 'fixCount', (SELECT COUNT(*) FROM F),
      'pictures', json((SELECT json_group_object(no, (SELECT u FROM 絵 WHERE 絵.f = FP.s ->> '$.worst.crop')) FROM FP))) FROM 一覧)),
  'selectable', json(iif(EXISTS (SELECT 1 FROM 一覧), 'true', 'false')),
  'screenName', (SELECT screen FROM 名前の), 'conclusion', j ->> '$.conclusion',
  'showTarget', json(iif(j ->> '$.target' IS NOT (SELECT screen FROM 名前の), 'true', 'false')),
  'targetLabel', COALESCE(NULLIF(j ->> '$.targetLabel', ''), '場所'), 'target', j ->> '$.target', 'scope', j ->> '$.scope',
  'conditionLabels', COALESCE((SELECT group_concat(COALESCE(v ->> '$.label', ''), '、' ORDER BY i) FROM C), ''),
  'hasFixes', json(iif(EXISTS (SELECT 1 FROM F), 'true', 'false')),
  'sortedFixes', json((SELECT json_group_array(json_object('no', v -> '$.no', 'weight', v ->> '$.weight', 'weightClass', 重さ.c, 'title', v ->> '$.title', 'conditionsText', (SELECT t FROM 条件字 x WHERE x.組 = 'fix' AND x.i = F.i), 'viewpointLabel', v ->> '$.viewpointLabel') ORDER BY 重さ.o, v ->> '$.no', F.i) FROM F LEFT JOIN 重さ ON 重さ.w = F.v ->> '$.weight')),
  'viewpoints', json((SELECT json_group_array(json(観.j) ORDER BY 観.i) FROM 観)),
  'didText', (SELECT t FROM した),
  'hasBaseline', json(iif(EXISTS (SELECT 1 FROM B), 'true', 'false')),
  'baseline', json((SELECT json_group_array(json_object('kind', v ->> '$.kind',
      'where', CASE WHEN COALESCE(json_array_length(v, '$.texts'), 0) > 0 THEN (SELECT group_concat('「' || e.value || '」', '、' ORDER BY e.key) FROM json_each(B.v, '$.texts') e) || '(' || COALESCE(v ->> '$.place', 'undefined') || ')' ELSE v ->> '$.place' END,
      'conditionsText', (SELECT t FROM 条件字 x WHERE x.組 = 'base' AND x.i = B.i)) ORDER BY B.i) FROM B)),
  'overviewSample', (SELECT u FROM 絵, P WHERE 絵.f = P.j ->> '$.overview.sample'), 'overviewWorst', (SELECT u FROM 絵, P WHERE 絵.f = P.j ->> '$.overview.worst'),
  'conditions', json((SELECT json_group_array(json_object('label', v ->> '$.label', 'fixCount', v -> '$.fixes') ORDER BY i) FROM C)),
  'hasAdjusted', json(iif(EXISTS (SELECT 1 FROM json_each(D.j, '$.adjusted') e WHERE json_type(D.j, '$.adjusted') = 'array' AND e.type = 'text'), 'true', 'false')),
  'adjusted', json((SELECT json_group_array(e.value ORDER BY e.key) FROM json_each(D.j, '$.adjusted') e WHERE json_type(D.j, '$.adjusted') = 'array' AND e.type = 'text'))) FROM D;
CREATE VIEW 出力(json) AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 問題)
  THEN json_object('中止', json_object('理由', (SELECT 理由 FROM 問題 ORDER BY 順 LIMIT 1)))
  ELSE (SELECT json FROM 中身) END;
