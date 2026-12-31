-- 整列のレポート。入力は {list: 整列の指摘の一覧, version, listPlace, photos: 番号→[{幅, data}], skipped: 指紋→直さない理由, stale}
CREATE TABLE r AS SELECT e.key AS i, e.value AS v, json_extract(e.value,'$.properties') AS p, json_extract(e.value,'$.locations[0].physicalLocation') AS at FROM 入力, json_each(j,'$.list.runs[0].results') e;
CREATE TABLE P AS SELECT json_extract(j,'$.list.runs[0].properties') AS p, json_extract(j,'$.list.runs[0].properties.回')>0 AS again FROM 入力;
CREATE VIEW 状態名(o, s) AS VALUES (1,'なくなった'),(2,'変わらない'),(3,'変わった'),(4,'新しく出た');
CREATE VIEW 数(o, k, v, more) AS
 SELECT s.o, s.s, (SELECT count(*) FROM r WHERE json_extract(r.p,'$.状態')=s.s),
   CASE WHEN s.s='変わらない' AND (SELECT count(*) FROM r WHERE json_extract(r.p,'$.測れなかった'))>0 THEN '(うち測れなかった '||(SELECT count(*) FROM r WHERE json_extract(r.p,'$.測れなかった'))||' 件)' ELSE '' END
   FROM 状態名 s, P WHERE P.again
 UNION ALL SELECT 1, 'ずれ', (SELECT count(*) FROM r WHERE json_extract(v,'$.ruleId')='ずれ'), '' FROM P WHERE NOT P.again
 UNION ALL SELECT 2, '決めてほしい線', (SELECT count(*) FROM r WHERE json_extract(v,'$.ruleId')='決めてほしい線'), '' FROM P WHERE NOT P.again
 UNION ALL SELECT 3, '参考', json_array_length(P.p,'$.参考'), '' FROM P WHERE NOT P.again;
CREATE TABLE open AS SELECT r.*, r.p ->> '$.number' AS number FROM r WHERE coalesce(json_extract(r.p,'$.状態'),'')<>'なくなった';
CREATE VIEW 指摘 AS SELECT o.i, json_object(
  'number', o.number,
  'title', (o.p ->> '$.呼び名') || CASE WHEN json_type(o.p,'$.px')='null' THEN '' ELSE ' '||ltrim(o.p -> '$.px','-')||'px' END,
  'weight', '重さ: '||(o.p ->> '$.重さ'),
  'where', concat_ws(' / ', nullif(CASE WHEN o.at IS NOT NULL THEN (o.at ->> '$.artifactLocation.uri')||':'||(o.at ->> '$.region.startLine') END,''),
     CASE WHEN coalesce(o.p ->> '$.状態','')<>'' THEN '状態: '||(o.p ->> '$.状態')||CASE WHEN json_extract(o.p,'$.測れなかった') THEN '。今回は測れなかった' ELSE '' END END),
  'picture', coalesce((SELECT '<div class="al-photos">'||group_concat('<figure><figcaption class="so-sub">幅 '||(w.value ->> '$.幅')||'px。線は青(決めてほしい線の案は茶)、ずれた項目は赤い点線</figcaption><img alt="幅 '||(w.value ->> '$.幅')||'px の容器の写真" src="data:image/png;base64,'||(w.value ->> '$.data')||'"></figure>','' ORDER BY w.key)||'</div>'
     FROM 入力, json_each(j,'$.photos."'||o.number||'"') w HAVING count(*)>0),''),
  'detail', (SELECT '<dl>'||group_concat('<dt>'||esc(k)||'</dt><dd>'||esc(v)||'</dd>','' ORDER BY n)||'</dl>' FROM (
     SELECT 0 AS n, '開いた部品' AS k, o.p ->> '$.開いた部品' AS v WHERE coalesce(o.p ->> '$.開いた部品','')<>''
     UNION ALL SELECT 1, '測った値', o.p ->> '$.実際の表示' UNION ALL SELECT 2, '直し方の案', o.p ->> '$.直し方' UNION ALL SELECT 3, '直したあとの見た目', o.p ->> '$.after_look'
     UNION ALL SELECT 4, '直す場所', CASE WHEN o.at IS NOT NULL THEN (o.at ->> '$.artifactLocation.uri')||':'||(o.at ->> '$.region.startLine')||'「'||trim(o.at ->> '$.region.snippet.text', ' '||char(9,10,11,12,13,160,12288,65279))||'」' ELSE '直すときに探す' END
     UNION ALL SELECT 5, '要素', o.p ->> '$.要素')),
  'options', json(CASE WHEN json_extract(o.p,'$.decision_needed') AND json_type(o.p,'$.選んだ案')='null' THEN (SELECT json_group_array(json_object('n',c.key+1,'label',c.value) ORDER BY c.key) FROM json_each(o.p,'$.候補') c) ELSE '[]' END),
  'recommended', json_extract(o.p,'$.勧め'),
  'locked', (SELECT '直さないと決めたずれ('||s.value||')' FROM 入力, json_each(j,'$.skipped') s WHERE s.key=(SELECT f.value FROM json_each(o.v,'$.partialFingerprints') f WHERE f.key='uiAlignment/v1') AND coalesce(s.value,'')<>''),
  'manual', nullif(o.p ->> '$.直せない理由','')) AS j FROM open o;
CREATE VIEW 出力 AS SELECT json_object(
  'title', CASE WHEN P.again THEN '整列の調べ直しの結果('||(P.p ->> '$.回')||' 回目)' ELSE '整列のレポート' END||': '||(P.p ->> '$.画面のパス'),
  'again', P.again, 'user', P.p ->> '$.利用者',
  'widths', (SELECT group_concat(value||'px','、' ORDER BY key) FROM json_each(P.p,'$.幅の一覧')),
  'counts', json((SELECT json_group_array(json_object('k',k,'v',v,'more',more,'cls', CASE WHEN v=0 THEN '' WHEN k='なくなった' THEN ' so-tag-ok' WHEN k IN ('ずれ','変わらない','新しく出た') THEN ' so-tag-fix' ELSE ' so-tag-warn' END) ORDER BY o) FROM 数)),
  'openAny', EXISTS (SELECT 1 FROM open),
  '選ぶ', json_object('items', json((SELECT json_group_array(json(j) ORDER BY i) FROM 指摘)), 'listPlace', (SELECT j ->> '$.listPlace' FROM 入力), 'version', (SELECT j ->> '$.version' FROM 入力), 'kind', 'design'),
  'goneAny', EXISTS (SELECT 1 FROM r WHERE p ->> '$.状態'='なくなった'),
  'gone', json((SELECT json_group_array((p ->> '$.number')||'. '||(p ->> '$.呼び名') ORDER BY i) FROM r WHERE p ->> '$.状態'='なくなった')),
  'notesAny', json_array_length(P.p,'$.参考')>0,
  'notes', json((SELECT json_group_array((value ->> '$.呼び名')||': '||(value ->> '$.実際の表示') ORDER BY key) FROM json_each(P.p,'$.参考'))),
  'unseenAny', json_array_length(P.p,'$.確かめていない')>0,
  'unseen', json((SELECT json_group_array(value ORDER BY key) FROM json_each(P.p,'$.確かめていない'))),
  'staleAny', EXISTS (SELECT 1 FROM 入力, json_each(j,'$.stale')),
  'stale', json((SELECT json_group_array((value ->> '$.呼び名')||': '||(value ->> '$.理由')||'(決めた日: '||(value ->> '$.決めた日')||')' ORDER BY key) FROM 入力, json_each(j,'$.stale')))
) AS json FROM P;
