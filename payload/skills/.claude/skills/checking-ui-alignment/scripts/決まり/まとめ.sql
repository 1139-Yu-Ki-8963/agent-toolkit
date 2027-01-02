-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-written.sql
-- 出力先に書いた一覧とレポートが、この回に組み立てた中身と同じで、一覧と、直さないと決めたずれの一覧(あるとき)が形のファイルに合うかを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-written.sql 記録=<一時フォルダ>/書いたファイルの記録.json 範囲=<一時フォルダ>/調べる範囲.json
--   調べ直しの結果を確かめるときは、記録=<一時フォルダ>/調べ直しの記録.json
-- 終了: 0 は同じ。1 は、ファイルがないか、中身が違うか、形に合わない。2 は呼び出しの誤りか、記録と範囲を読めないか形に合わない。127 は、形の確かめを動かせない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 文(次 TEXT, 再 TEXT, 直す TEXT);
INSERT INTO 文 VALUES ('出力先に書くほかの処理がないかを確かめてから、もう一度依頼する', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', '理由の行が示す原因を除いてから、もう一度依頼する');
CREATE VIEW 道(名, p) AS SELECT substr(名前, 1, length(名前) - 3), 値 FROM 値 WHERE 名前 IN ('記録のパス', '範囲のパス');
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記録';
CREATE VIEW 範 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '範囲';
CREATE VIEW 画(k, v) AS SELECT CAST(j.key AS INTEGER), j.value FROM 記, json_each(記.v, '$.画面') j;
-- 形を確かめるファイル。順は、記録 0、画面ごとの一覧 10 以降、範囲 900000、直さないと決めたずれの一覧 900002
CREATE VIEW 対象(順, 形, p, 型) AS
  SELECT 0, iif(p LIKE '%調べ直しの記録.json', '調べ直しの記録', '書いたファイルの記録'), p, '記録' FROM 道 WHERE 名 = '記録' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '記録の誤り')
  UNION ALL SELECT 10 + k * 10 + 4, '整列の指摘の一覧', v ->> '一覧', '一覧' FROM 画 WHERE 在るか(v ->> '一覧') AND 在るか(v ->> 'レポート')
  UNION ALL SELECT 900001, '調べる範囲', p, '記録' FROM 道 WHERE 名 = '範囲' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '範囲の誤り')
  UNION ALL SELECT 900002, '直さないと決めたずれの一覧', 道(道(v ->> '作業フォルダ', 'ui-check-results'), '直さないと決めたずれの一覧.json'), '一覧' FROM 範 WHERE 在るか(道(道(v ->> '作業フォルダ', 'ui-check-results'), '直さないと決めたずれの一覧.json'));
CREATE VIEW 形結果(順, 形, p, 型, r) AS
  SELECT 順, 形, p, 型, 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', p) FROM 対象;
CREATE VIEW 外れ字(順, s) AS SELECT 順, (SELECT group_concat(value, '、' ORDER BY CAST(key AS INTEGER)) FROM json_each(r, '$.lines') WHERE CAST(key AS INTEGER) < iif(r ->> 'code' > 1, 1000000, 3)) FROM 形結果;
CREATE VIEW 外(順, 場所, 理由, 直し方, 終了) AS
  SELECT -1, '引数', '引数が、使い方(記録=<記録の JSON> 範囲=<調べる範囲の JSON>)に合わない', 文.再, 2 FROM 文
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT COUNT(*) FROM 道) < 2
  UNION ALL SELECT iif(道.名 = '記録', 0, 900000), 道.p, 道.p || ' を JSON として読めない(' || e.値 || ')', 文.再, 2 FROM 道 JOIN 値 e ON e.名前 = 道.名 || 'の誤り', 文
  UNION ALL SELECT f.順, f.p,
      iif(f.r ->> 'code' > 1, f.p || ' の形を確かめられない(' || s.s || ')',
        iif(f.型 = '記録', f.p || ' が、形のファイル ' || f.形 || '.schema.json に合わない(' || s.s || ')', f.p || ' が形に合わない(' || s.s || ')')),
      iif(f.r ->> 'code' > 1, 文.直す, iif(f.型 = '記録', 文.再, 文.次)),
      CASE WHEN f.r ->> 'code' > 1 THEN 127 WHEN f.型 = '記録' THEN 2 ELSE 1 END
    FROM 形結果 f JOIN 外れ字 s ON s.順 = f.順, 文 WHERE json_array_length(f.r, '$.lines') > 0 OR f.r ->> 'code' > 1
  UNION ALL SELECT 10 + k * 10 + n, f, f || iif(在るか(f), ' の中身が、この回に書いた中身と違う', ' がない'), 文.次, 1
    FROM (SELECT k, 0 AS n, v ->> '一覧' AS f, v ->> '一覧のハッシュ' AS h FROM 画 UNION ALL SELECT k, 2, v ->> 'レポート', v ->> 'レポートのハッシュ' FROM 画), 文
    WHERE NOT 在るか(f) OR ハッシュ(f) IS NOT h;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, replace(replace(理由, char(13), ''), char(10), ' '), 直し方, 終了 FROM 外 ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', 0;
-- ■ make-fix-requests.sql
-- ユーザーの直すずれの答えの文を、画面ごとの fixing-ui-alignment への依頼の文に分けて、<一時フォルダ>/直しの依頼.json に書き、依頼の番号を出す
-- 入力: 範囲=<一時フォルダ>/調べる範囲.json、記録=<一時フォルダ>/書いたファイルの記録.json(どちらも形を確かめる)、tmp:=<一時フォルダ>
-- 読むもの: <一時フォルダ>/直すずれの答え.txt
-- 終了: 0 は書いた。6 は直さずに終える答え。8 は答えがどの画面の一覧を指すかが決まらない。2 は呼び出しの誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前='tmp') AS tmp;
CREATE VIEW 答え AS SELECT 全文(つなぐ(tmp, '直すずれの答え.txt')) AS 文, 在るか(つなぐ(tmp, '直すずれの答え.txt')) AS ある FROM 引数;
CREATE VIEW 作業 AS SELECT json_extract(中身, '$.作業フォルダ') AS 作業 FROM ファイル WHERE 名前='範囲';
CREATE VIEW 一覧 AS SELECT CAST(s.key AS INTEGER) AS 順, json_extract(s.value, '$.一覧') AS 一覧 FROM ファイル f, json_each(f.中身, '$.画面') s WHERE f.名前='記録';
-- 「直さない。」のように句点を付けた答えも、同じ答えとして読む
CREATE VIEW やめる AS SELECT 1 FROM (SELECT 刈る(文) AS t FROM 答え) WHERE CASE WHEN substr(t, -1)='。' THEN substr(t, 1, length(t)-1) ELSE t END IN ('直さない', 'あとで');
CREATE VIEW 行 AS SELECT CAST(j.key AS INTEGER) AS 順, j.value AS 生, 刈る(j.value) AS t, ' の指摘を直して。' AS 頭 FROM 答え, json_each(分ける(文, '\r?\n')) j;
CREATE VIEW 行と始まり AS SELECT 順, 生, t, 頭, (length(t)>=length(頭) AND substr(t, -length(頭))=頭) AS 始まり FROM 行;
CREATE VIEW 行と組 AS SELECT 順, 生, t, 頭, 始まり, SUM(始まり) OVER (ORDER BY 順) AS 組 FROM 行と始まり;
CREATE VIEW 前の文 AS SELECT 刈る(COALESCE(group_concat(生, char(10) ORDER BY 順), '')) AS typed FROM 行と組 WHERE 組=0;
CREATE VIEW 貼った組 AS SELECT 組,
  (SELECT つなぐ(作業, substr(h.t, 1, length(h.t)-length(h.頭))) FROM 行と組 h, 作業 WHERE h.組=g.組 AND h.始まり) AS 一覧,
  刈る(group_concat(CASE WHEN 始まり THEN t ELSE 生 END, char(10) ORDER BY 順)) AS 文 FROM 行と組 g WHERE 組>0 GROUP BY 組;
-- 番号だけを手で書いた答えは、調べた画面が 1 つのときだけ、その画面の一覧を指すとする
CREATE VIEW 見つけた AS
  SELECT 組 AS 番号, 一覧, 文 FROM 貼った組
  UNION ALL SELECT 1, l.一覧, 刈る(l.一覧 || ' の指摘を直して。' || char(10) || p.typed) FROM 前の文 p, 一覧 l
    WHERE NOT EXISTS(SELECT 1 FROM 貼った組) AND p.typed<>'' AND (SELECT COUNT(*) FROM 一覧)=1;
CREATE VIEW 決まらない AS SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM 見つけた)
  OR (EXISTS(SELECT 1 FROM 貼った組) AND (SELECT typed FROM 前の文)<>'')
  OR EXISTS(SELECT 1 FROM 見つけた WHERE 一覧 NOT IN (SELECT 一覧 FROM 一覧));
CREATE VIEW 中止 AS
  SELECT 1 AS 順, '引数「' || 名前 || '」が、使い方に合わない' AS 理由, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す' AS 直し方, 2 AS 終了 FROM 値 WHERE (名前 = '余り' OR 名前 NOT GLOB '*[^-A-Za-z0-9_]*') AND 名前 NOT IN ('tmp','範囲のパス','記録のパス')
  UNION ALL SELECT 2, '引数 --tmp が 1 つでない', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2 FROM 引数 WHERE tmp IS NULL
  UNION ALL SELECT 3, つなぐ(tmp, '直すずれの答え.txt') || ' がない', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2 FROM 引数, 答え WHERE NOT ある
  UNION ALL SELECT 4, つなぐ(tmp, '直すずれの答え.txt') || ' を読めない', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する', 2 FROM 引数, 答え WHERE ある AND 文 IS NULL
  UNION ALL SELECT 5, '答えが、どの画面の整列の指摘の一覧を指すかが決まらない', 'レポートの「チャットに貼る文をコピー」で作った文を、1 行目から変えずに貼る', 8 FROM 答え WHERE 文 IS NOT NULL AND NOT EXISTS(SELECT 1 FROM やめる) AND EXISTS(SELECT 1 FROM 決まらない);
CREATE VIEW 問題 AS SELECT '答え' AS 場所, 理由, 直し方, 終了 FROM 中止 ORDER BY 順;
CREATE VIEW 出す物 AS
  SELECT '終了' AS 名前, '6' AS 中身 WHERE EXISTS(SELECT 1 FROM やめる)
  UNION ALL SELECT '書く', json_array(json_object('先', つなぐ(tmp, '直しの依頼.json'), 'json', json_object('依頼',
    json((SELECT json_group_array(json_object('番号', 番号, '一覧', 一覧, '文', 文) ORDER BY 番号) FROM 見つけた))))) FROM 引数 WHERE NOT EXISTS(SELECT 1 FROM やめる)
  UNION ALL SELECT '表示', (SELECT json_group_array(番号 ORDER BY 番号) FROM 見つけた) WHERE NOT EXISTS(SELECT 1 FROM やめる)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する');
-- ■ render-report.sql
-- 整列のレポート。入力は {list: 整列の指摘の一覧, version, listPlace, photos: 番号→[{幅, data}], skipped: 指摘の識別コード→直さない理由, stale}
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
-- ■ save-fix-result.sql
-- fixing-ui-alignment の結果の行の文から、直したファイルの有無と、選んだ線の番号と案を取り出し、<一時フォルダ>/直しの結果-<依頼の番号>.json に書く
-- 入力: 依頼=<一時フォルダ>/直しの依頼.json(形を確かめる)、tmp:=<一時フォルダ>、number:=<依頼の番号>、files:=<「直したファイル: 」の後ろの文>、lines:=<「選んだ線: 」の後ろの文>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前='tmp') AS tmp, (SELECT 値 FROM 値 WHERE 名前='number') AS number,
  (SELECT 値 FROM 値 WHERE 名前='files') AS files, (SELECT 値 FROM 値 WHERE 名前='lines') AS lines;
-- 選んだ線は「5 は案 2」の形を「、」で並べた文。「なし」は 0 件
CREATE VIEW 語 AS SELECT CAST(j.key AS INTEGER) AS 順, j.value AS 語
  FROM 引数, json_each(分ける(刈る(lines), '、')) j WHERE 空か(lines)=0 AND 刈る(lines)<>'なし';
CREATE VIEW 線 AS SELECT 順, 語, regexp('^\d+ は案 \d+$', 語) AS 合う, 分ける(語, '^(\d+) は案 (\d+)$') AS 組 FROM 語;
CREATE VIEW 中止 AS
  SELECT 1 AS 順, 0 AS 内, '引数「' || 名前 || '」が、使い方に合わない' AS 理由, NULL AS 次 FROM 値 WHERE (名前 = '余り' OR 名前 NOT GLOB '*[^-A-Za-z0-9_]*') AND 名前 NOT IN ('tmp','number','files','lines','依頼のパス')
  UNION ALL SELECT 2, 0, '引数 --tmp が 1 つでない', NULL FROM 引数 WHERE tmp IS NULL
  UNION ALL SELECT 3, 0, '依頼の番号「' || COALESCE(number, 'undefined') || '」が、直しの依頼.json にない', NULL FROM 引数
    WHERE NOT EXISTS(SELECT 1 FROM ファイル f, json_each(f.中身, '$.依頼') r WHERE f.名前='依頼' AND json_extract(r.value, '$.番号') = 数(number))
  UNION ALL SELECT 4, 0, '直しの結果の行の「直したファイル: 」か「選んだ線: 」の後ろに、文がない', 'fixing-ui-alignment の結果の行が出たかを確かめてから、もう一度依頼する' FROM 引数 WHERE 空か(files) OR 空か(lines)
  UNION ALL SELECT 5, 順, '直しの結果の選んだ線「' || replace(replace(語, char(13), ' '), char(10), ' ') || '」が、「<番号> は案 <案の番号>」の形でない', 'fixing-ui-alignment の結果の行が出たかを確かめてから、もう一度依頼する' FROM 線 WHERE NOT 合う
  -- 書く値が、直しの結果の形(番号と案は 1 以上)に合わないとき
  UNION ALL SELECT 6, 順, '直しの結果の選んだ線「' || 語 || '」の番号か案が 1 未満である', NULL FROM 線 WHERE 合う AND (数(json_extract(組, '$[1]')) < 1 OR 数(json_extract(組, '$[2]')) < 1);
CREATE VIEW 問題 AS SELECT '引数' AS 場所, 理由, COALESCE(次, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す') AS 直し方, 2 AS 終了 FROM 中止 ORDER BY 順, 内;
CREATE VIEW 出す物 AS
  SELECT '書く' AS 名前, json_array(json_object('先', つなぐ(tmp, '直しの結果-' || CAST(数(number) AS INTEGER) || '.json'), 'json',
    json_object('直したファイルがある', json(CASE WHEN 刈る(files)<>'なし' THEN 'true' ELSE 'false' END),
      '選んだ線', json((SELECT json_group_array(json_object('番号', CAST(json_extract(組, '$[1]') AS INTEGER), '案', CAST(json_extract(組, '$[2]') AS INTEGER)) ORDER BY 順) FROM 線))))) AS 中身 FROM 引数
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する');
-- ■ settle-judgement.sql
-- 判定者に渡す指示文を書き(step:=指示文)、判定者の答えを候補ごとに数えて決まった候補の一覧を書く。2 人の答えが割れた候補は、3 人目の指示文を書き、3 人目の答えがあれば多数で決める
-- 使い方(指示文): node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/settle-judgement.sql --形 候補=../references/ずれの候補の一覧.schema.json:2 --事実 alignment-list.mjs step:=指示文 tmp:=<一時> 候補=<一時>/ずれの候補の一覧.json
-- 使い方(確定): node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/settle-judgement.sql --形 候補=…:2 --確かめ 答1=../references/判定者の答え.schema.json:決まり/まとめ.sql/形だけ.sql --確かめ 答2=(同じ) --確かめ 答3=(同じ) --事実 alignment-list.mjs tmp:=<一時> 候補=… 答1=<一時>/判定者の答え-1.json 答2=…-2.json 答3=…-3.json
-- 終了: 0 は決まり(指摘が 1 件以上)か指示文を書いた。6 は答えが割れ、3 人目の答えがない。7 は決まり、指摘が 0 件。1 は答えの番号が合わない。2 は呼び出しの誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 指示(yes) AS SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'step' AND 値 = '指示文');
CREATE VIEW 一時(d) AS SELECT 値 FROM 値 WHERE 名前 = 'tmp' AND 値 <> '';
CREATE VIEW 候(k, 番, c) AS SELECT CAST(j.key AS INTEGER), j.value ->> '番号', j.value FROM ファイル f, json_each(f.中身, '$.候補') j WHERE f.名前 = '候補';
CREATE VIEW 塊(番, 文) AS SELECT j.value ->> '番号', j.value ->> '文' FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '塊';
CREATE VIEW 答(n, i, 番, 答, 理由) AS
  SELECT CAST(substr(f.名前, 2) AS INTEGER), CAST(j.key AS INTEGER), j.value ->> '番号', j.value ->> '答え', j.value ->> '理由'
  FROM ファイル f, json_each(f.中身, '$.判定') j
  WHERE f.名前 IN ('答1', '答2', '答3') AND NOT EXISTS (SELECT 1 FROM ファイル x, json_each(x.中身) WHERE x.名前 = f.名前 || 'の外れ');
CREATE VIEW 割れ(k, 番) AS SELECT c.k, c.番 FROM 候 c
  WHERE (SELECT 答 FROM 答 WHERE n = 1 AND 答.番 = c.番) IS NOT (SELECT 答 FROM 答 WHERE n = 2 AND 答.番 = c.番);
-- 3 人目の答えは、割れた候補があり、ファイルがあるときだけ読む
CREATE VIEW 三(yes) AS SELECT EXISTS (SELECT 1 FROM 割れ) AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '答3のパス' AND ファイルか(値));
CREATE VIEW 読む(n) AS SELECT 1 WHERE NOT (SELECT yes FROM 指示) UNION ALL SELECT 2 WHERE NOT (SELECT yes FROM 指示) UNION ALL SELECT 3 WHERE NOT (SELECT yes FROM 指示) AND (SELECT yes FROM 三);
CREATE VIEW 聞く(n, k, 番) AS SELECT 読む.n, 候.k, 候.番 FROM 読む, 候 WHERE 読む.n < 3 UNION ALL SELECT 3, k, 番 FROM 割れ WHERE (SELECT yes FROM 三);
CREATE VIEW 違う番(n, 組, i, 文) AS
  SELECT n, 0, k, '番号 ' || 番 || ' の答えが 1 件でない' FROM 聞く q WHERE (SELECT COUNT(*) FROM 答 a WHERE a.n = q.n AND a.番 = q.番) <> 1
  UNION ALL SELECT n, 1, i, '番号 ' || 番 || ' は、判定する候補にない' FROM 答 a WHERE a.n IN (SELECT n FROM 読む) AND NOT EXISTS (SELECT 1 FROM 聞く q WHERE q.n = a.n AND q.番 = a.番);
CREATE VIEW 本文(t) AS SELECT substr(b, 1, instr(b, '````') - 1) FROM (
  SELECT substr(a, instr(a, '````text' || char(10)) + 9) AS b FROM (
    SELECT substr(t, instr(t, '## 委任の指示文')) AS a FROM (SELECT 全文(値 || '/references/整列の判定.md') AS t FROM 値 WHERE 名前 = 'スキルのフォルダ') WHERE instr(t, '## 委任の指示文') > 0)
  WHERE instr(a, '````text' || char(10)) > 0) WHERE instr(b, '````') > 1;
CREATE VIEW 外(n, 順, 理由, 直し方, 終了) AS
  SELECT 0, 0, '引数が、settle-judgement の使い方に合わない', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り' OR (名前 = 'step' AND 値 <> '指示文') OR (名前 NOT GLOB '*[^-A-Za-z0-9_]*' AND 名前 NOT IN ('step', 'tmp')))
       OR NOT EXISTS (SELECT 1 FROM 一時) OR NOT EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '候補')
       OR (NOT (SELECT yes FROM 指示) AND (SELECT COUNT(*) FROM 値 WHERE 名前 IN ('答1のパス', '答2のパス', '答3のパス')) <> 3)
  UNION ALL SELECT n, 1, p.値 || ' を JSON として読めない(' || e.値 || ')', '判定者の返り値を取り直すために、もう一度依頼する', 2
    FROM 読む JOIN 値 e ON e.名前 = '答' || n || 'の誤り' JOIN 値 p ON p.名前 = '答' || n || 'のパス'
  UNION ALL SELECT n, 2, p.値 || ' が、形のファイル 判定者の答え.schema.json に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(f.中身) WHERE key < 3) || ')', '判定者の返り値を取り直すために、もう一度依頼する', 2
    FROM 読む JOIN ファイル f ON f.名前 = '答' || n || 'の外れ' JOIN 値 p ON p.名前 = '答' || n || 'のパス' WHERE json_array_length(f.中身) > 0
  UNION ALL SELECT n, 3, '判定者の答え-' || n || '.json の番号が合わない(' || group_concat(文, '、' ORDER BY 組, i) || ')', '判定者の返り値を取り直すために、もう一度依頼する', 1
    FROM 違う番 GROUP BY n
  UNION ALL SELECT 4, 0, 'references/整列の判定.md に、委任の指示文がない', 'スキルを入れ直してから、もう一度依頼する', 2
    WHERE ((SELECT yes FROM 指示) OR (EXISTS (SELECT 1 FROM 割れ) AND NOT (SELECT yes FROM 三))) AND NOT EXISTS (SELECT 1 FROM 本文);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '判定', 理由, 直し方, 終了 FROM 外 ORDER BY n, 順;
CREATE VIEW 対象(k, 番) AS SELECT k, 番 FROM 候 WHERE (SELECT yes FROM 指示) UNION ALL SELECT k, 番 FROM 割れ WHERE NOT (SELECT yes FROM 指示);
CREATE VIEW 指示文(t) AS SELECT substr(t, 1, instr(t, '<候補の一覧>') - 1)
    || COALESCE((SELECT group_concat(塊.文, char(10) ORDER BY 対象.k) FROM 対象 JOIN 塊 ON 塊.番 = 対象.番), '')
    || substr(t, instr(t, '<候補の一覧>') + length('<候補の一覧>')) FROM 本文;
CREATE VIEW 票(k, 番, 答) AS SELECT c.k, c.番, a.答 FROM 候 c JOIN 答 a ON a.番 = c.番 AND (a.n < 3 OR (SELECT yes FROM 三));
CREATE VIEW 決(k, 番, 指紋, 答) AS SELECT k, 番, c ->> '指紋', COALESCE(
  (SELECT 答 FROM 票 WHERE 票.番 = 候.番 AND 答 = 'はい' GROUP BY 答 HAVING COUNT(*) >= 2),
  (SELECT 答 FROM 票 WHERE 票.番 = 候.番 AND 答 = 'いいえ' GROUP BY 答 HAVING COUNT(*) >= 2), '決まらない') FROM 候;
CREATE VIEW 指摘(a) AS SELECT json_group_array(番 ORDER BY k) FROM 決 WHERE 答 = 'はい';
CREATE VIEW 人(a) AS SELECT json_group_array(番 ORDER BY k) FROM 決 WHERE 答 = '決まらない';
CREATE VIEW 外れた(a) AS SELECT json_group_array(json_object('番号', 番, '指紋', 指紋, '理由',
  (SELECT 理由 FROM 答 WHERE 答.番 = 決.番 AND 答.答 = 'いいえ' AND (n < 3 OR (SELECT yes FROM 三)) ORDER BY n LIMIT 1)) ORDER BY k) FROM 決 WHERE 答 = 'いいえ';
CREATE VIEW 並び(j) AS SELECT json_object(
  '指摘', COALESCE((SELECT group_concat(value, '、' ORDER BY key) FROM json_each((SELECT a FROM 指摘))), 'なし'),
  '人', COALESCE((SELECT group_concat(value, '、' ORDER BY key) FROM json_each((SELECT a FROM 人))), 'なし'),
  '外', COALESCE((SELECT group_concat(value ->> '番号', '、' ORDER BY key) FROM json_each((SELECT a FROM 外れた))), 'なし'));
CREATE VIEW 場(m) AS SELECT CASE WHEN (SELECT yes FROM 指示) THEN '指示' WHEN EXISTS (SELECT 1 FROM 割れ) AND NOT (SELECT yes FROM 三) THEN '割れ' ELSE '決定' END;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT d FROM 一時) || '/判定者の指示文.md', '中身', (SELECT t FROM 指示文))) FROM 場 WHERE m = '指示'
  UNION ALL SELECT '書く', json_array(json_object('先', (SELECT d FROM 一時) || '/割れた候補の指示文.md', '中身', (SELECT t FROM 指示文))) FROM 場 WHERE m = '割れ'
  UNION ALL SELECT '書く', json_array(json_object('先', (SELECT d FROM 一時) || '/決まった候補の一覧.json', '形', '../references/決まった候補の一覧.schema.json',
      'json', json_object('指摘', json((SELECT a FROM 指摘)), '人が決める件', json((SELECT a FROM 人)), '対象外', json((SELECT a FROM 外れた))))) FROM 場 WHERE m = '決定'
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する')
  UNION ALL SELECT '表示', json_array('答えが割れた候補: ' || (SELECT group_concat(番, '、' ORDER BY k) FROM 割れ)) FROM 場 WHERE m = '割れ'
  UNION ALL SELECT '表示', json_array('指摘: ' || (j ->> '指摘') || '。人が決める件: ' || (j ->> '人') || '。ずれでない: ' || (j ->> '外')) FROM 並び, 場 WHERE m = '決定'
  UNION ALL SELECT '終了', 6 FROM 場 WHERE m = '割れ'
  UNION ALL SELECT '終了', 7 FROM 場 WHERE m = '決定' AND json_array_length((SELECT a FROM 指摘)) + json_array_length((SELECT a FROM 人)) = 0;
-- ■ show-recheck.sql
-- 調べ直しの結果の、4 つの状態の件数と、残ったずれの番号と理由と、書いた 2 つのファイルのパス(作業フォルダからの相対パス)を、チャットに出す形で出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-recheck.sql 記録=<一時フォルダ>/調べ直しの記録.json
-- 終了: 0 は出した。2 は、引数がないか、記録か結果を読めない。127 は、形の確かめを動かせない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 文(再 TEXT, 直す TEXT, 一覧 TEXT);
INSERT INTO 文 VALUES ('もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', '理由の行が示す原因を除いてから、もう一度依頼する',
  'checking-ui-alignment が書いた、名前が .整列の指摘の一覧.json か 調べ直しの結果.json で終わる一覧のパスを渡して、もう一度依頼する');
CREATE VIEW 記道(p) AS SELECT 値 FROM 値 WHERE 名前 = '記録のパス';
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記録';
CREATE VIEW 画(k, f) AS SELECT CAST(j.key AS INTEGER), j.value ->> '一覧' FROM 記, json_each(記.v, '$.画面') j;
CREATE VIEW 対象(順, 形, p) AS
  SELECT -1, '調べ直しの記録', p FROM 記道 WHERE EXISTS (SELECT 1 FROM 記)
  UNION ALL SELECT k, '整列の指摘の一覧', f FROM 画 WHERE json_valid(全文(f));
CREATE VIEW 形結果(順, p, r) AS
  SELECT 順, p, 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', p) FROM 対象;
CREATE VIEW 外(順, 場所, 理由, 直し方, 終了) AS
  SELECT -3, '引数', '引数が、使い方(記録=<調べ直しの記録.json>)に合わない', 文.再, 2 FROM 文
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 記道)
  UNION ALL SELECT -2, 記道.p, 記道.p || ' を JSON として読めない(' || e.値 || ')', 文.再, 2 FROM 記道 JOIN 値 e ON e.名前 = '記録の誤り', 文
  UNION ALL SELECT k, f, '一覧 ' || f || ' を読めない(' || iif(在るか(f), 'JSON として読めない', 'ENOENT: no such file or directory, open ''' || f || '''') || ')', 文.一覧, 2
    FROM 画, 文 WHERE json_valid(全文(f)) IS NOT 1
  UNION ALL SELECT f.順, f.p,
      iif(f.r ->> 'code' > 1, f.p || ' の形を確かめられない(', f.p || iif(f.順 < 0, ' が、形のファイル 調べ直しの記録.schema.json に合わない(', ' が、整列の指摘の一覧の形に合わない('))
        || (SELECT group_concat(value, '、' ORDER BY CAST(key AS INTEGER)) FROM json_each(f.r, '$.lines') WHERE CAST(key AS INTEGER) < iif(f.r ->> 'code' > 1, 1000000, 3)) || ')',
      iif(f.r ->> 'code' > 1, 文.直す, iif(f.順 < 0, 文.再, 文.一覧)), iif(f.r ->> 'code' > 1, 127, 2)
    FROM 形結果 f, 文 WHERE json_array_length(f.r, '$.lines') > 0 OR f.r ->> 'code' > 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, replace(replace(理由, char(13), ''), char(10), ' '), 直し方, 終了 FROM 外 ORDER BY 順;
CREATE VIEW 中(k, f, v) AS SELECT k, f, 全文(f) FROM 画 WHERE json_valid(全文(f));
CREATE VIEW 件(k, i, 状態, 失, 番, 文) AS
  SELECT k, CAST(j.key AS INTEGER), j.value ->> '$.properties.状態', ifnull(j.value ->> '$.properties.測れなかった', 0), j.value ->> '$.properties.number', j.value ->> '$.message.text'
  FROM 中, json_each(中.v, '$.runs[0].results') j;
CREATE TABLE 状(n INTEGER, s TEXT);
INSERT INTO 状 VALUES (0, 'なくなった'), (1, '変わらない'), (2, '変わった'), (3, '新しく出た');
CREATE VIEW 道々(k, 種, f) AS
  SELECT k, 'html', 道(親(f), '調べ直しの結果.html') FROM 中 UNION ALL SELECT k, 'json', f FROM 中;
-- 作業フォルダからの相対パス。同じ先頭の段を飛ばし、残りの作業フォルダの段の数だけ .. を置く
CREATE VIEW 根(k, i, s) AS SELECT 中.k, CAST(j.key AS INTEGER), j.value FROM 中, json_each(分ける(つなぐ(親(中.f), 中.v ->> '$.runs[0].properties.プロジェクトの場所'), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 段(k, 種, i, s) AS SELECT 道々.k, 道々.種, CAST(j.key AS INTEGER), j.value FROM 道々, json_each(分ける(解く(道々.f), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 別れ(k, 種, n) AS SELECT 道々.k, 道々.種, COALESCE(
    (SELECT MIN(r.i) FROM 根 r WHERE r.k = 道々.k AND (NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道々.k AND d.種 = 道々.種 AND d.i = r.i AND d.s = r.s)
       OR EXISTS (SELECT 1 FROM 根 p WHERE p.k = r.k AND p.i < r.i AND NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道々.k AND d.種 = 道々.種 AND d.i = p.i AND d.s = p.s)))),
    (SELECT COALESCE(MAX(i), 0) + 1 FROM 根 r WHERE r.k = 道々.k)) FROM 道々;
CREATE VIEW 相対(k, 種, f) AS SELECT k, 種, COALESCE((SELECT group_concat(s, '/' ORDER BY 組, i) FROM (
    SELECT 0 AS 組, r.i, '..' AS s FROM 根 r WHERE r.k = 別れ.k AND r.i >= 別れ.n UNION ALL SELECT 1, d.i, d.s FROM 段 d WHERE d.k = 別れ.k AND d.種 = 別れ.種 AND d.i >= 別れ.n)), '') FROM 別れ;
CREATE VIEW 行(k, 組, j, i, 文) AS
  SELECT -1, 0, 0, 0, '**調べ直しの結果**'
  UNION ALL SELECT k, 0, 0, 0, '' FROM 中
  UNION ALL SELECT k, 1, 0, 0, '**' || (v ->> '$.runs[0].properties.画面のパス') || '(' || (v ->> '$.runs[0].properties.回') || ' 回目)**' FROM 中
  UNION ALL SELECT k, 2, 0, 0, '- 件数: ' || (SELECT group_concat(状.s || ' ' || (SELECT COUNT(*) FROM 件 WHERE 件.k = 中.k AND 件.状態 = 状.s) || ' 件'
      || iif(状.s = '変わらない' AND EXISTS (SELECT 1 FROM 件 WHERE 件.k = 中.k AND 件.失), '(うち測れなかった ' || (SELECT COUNT(*) FROM 件 WHERE 件.k = 中.k AND 件.失) || ' 件)', ''), '、' ORDER BY 状.n) FROM 状) FROM 中
  UNION ALL SELECT k, 3, 0, 0, '- 残ったずれ: ' || iif(EXISTS (SELECT 1 FROM 件, 状 WHERE 件.k = 中.k AND 件.状態 = 状.s AND 状.n > 0), '', 'なし') FROM 中
  UNION ALL SELECT k, 4, 状.n, 件.i, '  - ' || 件.番 || '(' || 件.状態 || iif(件.失, '。今回は測れなかった', '') || '): ' || 件.文 FROM 件 JOIN 状 ON 状.s = 件.状態 AND 状.n > 0
  UNION ALL SELECT k, 5, 0, 0, '- 調べ直しの結果.html: ' || (SELECT f FROM 相対 r WHERE r.k = 中.k AND r.種 = 'html') FROM 中
  UNION ALL SELECT k, 6, 0, 0, '- 調べ直しの結果.json: ' || (SELECT f FROM 相対 r WHERE r.k = 中.k AND r.種 = 'json') FROM 中;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY k, 組, j, i) FROM 行);
-- ■ show-summary.sql
-- 調べた画面ごとの、ずれ、決めてほしい線、参考の件数と、レポートと一覧のパス(作業フォルダからの相対パス)を出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-summary.sql --形 範囲=../references/調べる範囲.schema.json:2 --形 記録=../references/書いたファイルの記録.schema.json:2 範囲=<一時>/調べる範囲.json 記録=<一時>/書いたファイルの記録.json
-- 終了: 0 は出した。6 は出し、終わり方が「修正まで」で、選べる指摘が 1 件以上ある。2 は呼び出しの誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 範 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '範囲';
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記録';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'show-summary の呼び出しの形が違う', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 範) OR NOT EXISTS (SELECT 1 FROM 記);
CREATE VIEW 画(k, v) AS SELECT CAST(j.key AS INTEGER), j.value FROM 記, json_each(記.v, '$.画面') j;
CREATE VIEW 道(k, 種, f) AS SELECT k, 'レポート', v ->> 'レポート' FROM 画 UNION ALL SELECT k, '一覧', v ->> '一覧' FROM 画;
-- 作業フォルダからの相対パス。同じ先頭の段を飛ばし、残りの作業フォルダの段の数だけ .. を置く
CREATE VIEW 根(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 範, json_each(分ける(解く(範.v ->> '作業フォルダ'), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 段(k, 種, i, s) AS SELECT 道.k, 道.種, CAST(j.key AS INTEGER), j.value FROM 道, json_each(分ける(解く(道.f), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 別れ(k, 種, n) AS SELECT 道.k, 道.種, COALESCE(
    (SELECT MIN(根.i) FROM 根 WHERE NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道.k AND d.種 = 道.種 AND d.i = 根.i AND d.s = 根.s)
       OR EXISTS (SELECT 1 FROM 根 p WHERE p.i < 根.i AND NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道.k AND d.種 = 道.種 AND d.i = p.i AND d.s = p.s))),
    (SELECT COALESCE(MAX(i), 0) + 1 FROM 根)) FROM 道;
CREATE VIEW 相対(k, 種, f) AS SELECT k, 種, COALESCE((SELECT group_concat(s, '/' ORDER BY 組, i) FROM (
    SELECT 0 AS 組, 根.i, '..' AS s FROM 根 WHERE 根.i >= 別れ.n UNION ALL SELECT 1, d.i, d.s FROM 段 d WHERE d.k = 別れ.k AND d.種 = 別れ.種 AND d.i >= 別れ.n)), '') FROM 別れ;
CREATE VIEW 行(組, k, i, 文) AS
  SELECT 0, 0, 0, '**画面の整列のずれ**'
  UNION ALL SELECT 1, k, 0, '' FROM 画
  UNION ALL SELECT 1, k, 1, '**' || (v ->> 'パス') || '**' FROM 画
  UNION ALL SELECT 1, k, 2, '- 件数: ずれ ' || (v ->> 'ずれ') || ' 件、決めてほしい線 ' || (v ->> '決めてほしい線') || ' 件、参考 ' || (v ->> '参考') || ' 件' FROM 画
  UNION ALL SELECT 1, k, 3, '- 整列のレポート: ' || (SELECT f FROM 相対 r WHERE r.k = 画.k AND r.種 = 'レポート') || iif(v ->> 'レポートの状態' = '変更なし', '(変更なし)', '') FROM 画
  UNION ALL SELECT 1, k, 4, '- 整列の指摘の一覧: ' || (SELECT f FROM 相対 r WHERE r.k = 画.k AND r.種 = '一覧') || iif(v ->> '一覧の状態' = '変更なし', '(変更なし)', '') FROM 画
  UNION ALL SELECT 2, CAST(j.key AS INTEGER), 0, '' FROM 記, json_each(記.v, '$.調べなかった画面') j
  UNION ALL SELECT 2, CAST(j.key AS INTEGER), 1, '**' || (j.value ->> 'パス') || '**' FROM 記, json_each(記.v, '$.調べなかった画面') j
  UNION ALL SELECT 2, CAST(j.key AS INTEGER), 2, '- 調べていない理由: ' || (j.value ->> '理由') FROM 記, json_each(記.v, '$.調べなかった画面') j;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(文 ORDER BY 組, k, i) FROM 行)
  UNION ALL SELECT '終了', 6 FROM 範 WHERE v ->> '終わり方' = '修正まで' AND EXISTS (SELECT 1 FROM 画 WHERE 画.v ->> '選べる指摘' > 0);
-- ■ 上書きの確認.sql
-- 目的: 中身の違う同名のファイルがあり、上書きの許可がないときに、書かずに止めるかを決める(write-outputs.mjs が動かす)
-- 入力: 上書き(真偽)、状態(書くファイルごとの「新しく書いた」「変更なし」「上書きした」の並び)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 違い AS SELECT s.key AS 番号 FROM ファイル f, json_each(f.中身, '$."状態"') s
  WHERE f.名前 = '入力' AND s.value = '上書きした' AND NOT (f.中身 ->> '$."上書き"');
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める',
  json_object('終了', 4, '番号', json((SELECT json_group_array(番号 ORDER BY 番号) FROM 違い)));
-- ■ 当たらなくなった記録.sql
-- 今回の計測で見つからなくなった「直さない」の記録を決める。write-outputs.mjs の staleRecords が画面ごとに流す
-- 入力(中身): 材料={開けない: 開けなかった部品の数, 画面: 画面のパス, 記録: 直さないと決めたずれの一覧の記録の配列, 今回: 今回の候補の指摘の識別コードの配列}
-- 出す物: 位置=見つからなくなった記録の位置の配列。開けなかった部品がある画面では、見つからない理由が決まらないので 0 件
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置', json_group_array(r.key ORDER BY r.key) FROM ファイル f, json_each(f.中身, '$.記録') r
  WHERE f.名前 = '材料' AND f.中身 ->> '$.開けない' = 0 AND r.value ->> '$.画面のパス' = f.中身 ->> '$.画面'
    AND NOT EXISTS (SELECT 1 FROM json_each(f.中身, '$.今回') n WHERE n.value = r.value ->> '$.指紋');
-- ■ 整列の受け渡し.sql
-- 目的: スクリプトが受け渡す JSON を、読めるか、references/ の形に合うかで確かめて、中身を返す。書いた直後と読む直前に流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 件:=<[{形, 道, 次, 一覧}] の JSON>(次 は、読めないか形に合わないときにユーザーがすること。一覧 が 1 の件は、整列の指摘の一覧と調べ直しの結果で、文が違う)
-- 終了コード: 2 は、読めないか、形に合わない。127 は、形の確かめを動かせない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('件');
CREATE TABLE 読 AS SELECT *, CASE WHEN j IS NOT NULL THEN 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', 道) END AS 外れ
  FROM (SELECT key AS i, value ->> '形' AS 形, value ->> '道' AS 道, ifnull(value ->> '次', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す') AS 次, ifnull(value ->> '一覧', 0) AS 一覧, 読み解く(全文(value ->> '道')) AS j FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '件')));
-- 原因ごとにユーザーがすることが違うので、読めない、形に合わない、確かめるパッケージがない、を分ける
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
    CASE WHEN j IS NULL THEN iif(一覧, '一覧 ' || 道 || ' を読めない(', 道 || ' を JSON として読めない(') || ifnull(生の読めない文(道) ->> '$."文"', iif(在るか(道), 'JSON の書き方でないか、読む権限がない', 'ファイルがない')) || ')'
      WHEN 外れ ->> 'code' > 1 THEN 道 || ' の形を確かめられない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines')) || ')'
      ELSE 道 || iif(一覧, ' が、整列の指摘の一覧の形に合わない(', ' が、形のファイル ' || 形 || '.schema.json に合わない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) || ')' END,
    CASE WHEN 外れ ->> 'code' > 1 THEN '理由の行が示す原因を除いてから、もう一度依頼する' ELSE 次 END, iif(外れ ->> 'code' > 1, 127, 2)
  FROM 読 WHERE j IS NULL OR 外れ ->> 'code' <> 0 ORDER BY i;
CREATE VIEW 出す物(名前, 中身) AS SELECT i, j FROM 読;
-- ■ 見本の止まり.sql
-- make-sample.mjs が子として流したスクリプトの終了コードで止めるかと、その理由、直し方、終了コードを決める
-- 入力(中身): 材料={段: 件数|判定|調べ直し, 終了: 子の終了コード(シグナルで終わったときは null), 文: 理由に使う子の標準エラー}
-- 通す終了コードは、件数が 0 と 6、判定が 0 と 7、調べ直しが 0
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '見本', CASE 段 WHEN '件数' THEN 'チャットの件数を作れない(' || 文 || ')' WHEN '判定' THEN '判定を決められない(' || 文 || ')' ELSE 文 END,
    'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
  FROM (SELECT 中身 ->> '$.段' AS 段, 中身 ->> '$.終了' AS 子, 中身 ->> '$.文' AS 文 FROM ファイル WHERE 名前 = '材料')
  WHERE 子 IS NULL OR (子 <> 0 AND NOT (段 = '件数' AND 子 = 6) AND NOT (段 = '判定' AND 子 = 7));
-- ■ 調べる入力の確かめ.sql
-- 目的: 確定した入力から、調べる範囲を決められるかを確かめる。decide-inputs.mjs が、前の一覧を読む前、e2e/ の利用者を読む前、読んだあとの 3 回流す。まだ分からない値は NULL で渡し、その値の確かめは行わない
-- 引数: 作業フォルダ:=<絶対パス> 終わり方:=<字> 線:=<選んだ線の字の配列の JSON> 画面:=<画面のパスの配列の JSON か NULL> e2e:=<絶対パスか NULL> 足りない:=<e2e/ にないファイルの名前の配列の JSON か NULL> 名簿:=<e2e/ の利用者の名前の配列の JSON か NULL> 利用者:=<依頼の利用者の名前か NULL> 前の利用者:=<前の一覧の利用者の名前か NULL> DESIGN:=<依頼の DESIGN.md の絶対パスか NULL>
-- 終了コード: 2 は、入力が足りないか、形でないか、ファイルか利用者がない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('作業フォルダ'), ('終わり方'), ('線'), ('画面'), ('e2e'), ('足りない'), ('名簿'), ('利用者'), ('前の利用者'), ('DESIGN');
CREATE TABLE 入 AS SELECT max(iif(名前 = '作業フォルダ', 値, NULL)) AS 作業, max(iif(名前 = '終わり方', 値, NULL)) AS 終わり方, max(iif(名前 = '線', 値, NULL)) AS 線, max(iif(名前 = '画面', 値, NULL)) AS 画面, max(iif(名前 = 'e2e', 値, NULL)) AS e2e,
  max(iif(名前 = '足りない', 値, NULL)) AS 足りない, max(iif(名前 = '名簿', 値, NULL)) AS 名簿, max(iif(名前 = '利用者', 値, NULL)) AS 利用者, max(iif(名前 = '前の利用者', 値, NULL)) AS 前の利用者, max(iif(名前 = 'DESIGN', 値, NULL)) AS design FROM 値;
CREATE VIEW 外のパス AS SELECT key AS k, value AS 道 FROM 入, json_each(画面) WHERE substr(value, 1, 1) <> '/';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 1 AS 順, 0 AS k, '作業フォルダ' AS 場所, '作業フォルダ ' || 作業 || ' がない' AS 理由, '作業フォルダを確かめてから、もう一度依頼する' AS 直し方 FROM 入 WHERE NOT 在るか(作業)
  UNION ALL SELECT 2, 0, '終わり方', '終わり方「' || 終わり方 || '」が、「報告まで」と「修正まで」のどちらでもない', '終わり方を「報告まで」か「修正まで」で書いて、もう一度依頼する' FROM 入 WHERE 終わり方 NOT IN ('報告まで', '修正まで')
  -- 「5=2」のように、数字だけの番号と案を「=」でつないだ形だけを受ける
  UNION ALL SELECT 3, key, '選んだ線', '選んだ線「' || value || '」が、「<番号>=<案の番号>」の形でない', '「選んだ線: 5 は案 2」の形で、もう一度依頼する' FROM 入, json_each(線) WHERE NOT value REGEXP '^[0-9]+=[0-9]+$'
  UNION ALL SELECT 4, 0, '画面', ifnull('画面のパス ' || (SELECT group_concat(道, '、' ORDER BY k) FROM 外のパス) || ' が、/ で始まらない', '画面のパスがない'), '画面のパスを、/orders の形で書いて、もう一度依頼する' FROM 入 WHERE 画面 = '[]' OR EXISTS (SELECT 1 FROM 外のパス)
  UNION ALL SELECT 5, 0, 'e2e', e2e || ' に、' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(足りない)) || ' がない', 'setting-up-e2e-test-harness で e2e/ を作ってから、もう一度頼む' FROM 入 WHERE 足りない <> '[]'
  UNION ALL SELECT 6, 0, '利用者', '利用者「' || 利用者 || '」が、' || e2e || '/lib/users.mjs にいない', '利用者の名前を ' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(名簿)), '') || ' のどれかにして、もう一度依頼する' FROM 入 WHERE 名簿 IS NOT NULL AND 利用者 IS NOT NULL AND 利用者 NOT IN (SELECT value FROM json_each(名簿))
  UNION ALL SELECT 7, 0, '利用者', e2e || '/lib/users.mjs に、利用者が 1 人もいない', 'generating-e2e-users-template で利用者を用意してから、もう一度依頼する' FROM 入 WHERE 名簿 = '[]' AND 利用者 IS NULL AND 前の利用者 IS NULL
  UNION ALL SELECT 8, 0, 'DESIGN.md', 'DESIGN.md ' || design || ' がない', 'DESIGN.md のパスを確かめてから、もう一度依頼する' FROM 入 WHERE 名簿 IS NOT NULL AND design IS NOT NULL AND NOT 在るか(design)
) ORDER BY 順, k;
