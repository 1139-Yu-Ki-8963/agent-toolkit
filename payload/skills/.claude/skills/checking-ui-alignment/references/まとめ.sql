-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ ずれの分類.sql
-- 組と項目を、ずれの候補に分ける。measure-screens.mjs の findCandidates が judgeSync で動かす。入力: 差 {合格, ずれ, 一覧: [{有, 候補の線の数, 差: [線からの px]}]}
--   有 は基準の線が決まった組。差 は、有 の組の項目ごとの、線からの px
-- 2 つ以上の step が使う理由: 引数の違い
-- 線が決まらない組は、候補の線が 2 本以上なら「決めてほしい線」、少なければ「決まらない」。項目は、差が 合格 以下なら候補にせず(null)、ずれ 以上なら「ずれ」、間は「参考」
CREATE TABLE 要る入力 AS SELECT '差' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 組 AS SELECT CAST(e.key AS INTEGER) AS g, e.value ->> '$.有' AS 有, e.value ->> '$.候補の線の数' AS 本, e.value AS 中身,
    f.中身 ->> '$.合格' AS 合格, f.中身 ->> '$.ずれ' AS ずれ
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '差';
CREATE VIEW 出す物(名前, 中身) AS SELECT '分類', json_group_array(json(o) ORDER BY g) FROM (
  SELECT g, CASE WHEN NOT 有 THEN json_quote(iif(本 >= 2, '決めてほしい線', '決まらない'))
    ELSE (SELECT json_group_array(CASE WHEN abs(d.value) <= 合格 THEN NULL WHEN abs(d.value) >= ずれ THEN 'ずれ' ELSE '参考' END ORDER BY d.key) FROM json_each(組.中身, '$.差') d) END AS o
  FROM 組);
-- ■ 候補のまとめ.sql
-- 同じ場所にまとめた候補を「ずれ」にするかを決める。build-candidates.mjs の mergeCandidates が judgeSync で動かす。入力: 候補 {一覧: [{組: まとめた先の番号, 種類: 種類の JSON の字}]}
-- どれか 1 つの幅が「ずれ」なら、まとめた 1 件も「ずれ」にする。出す物の ずれ は、「ずれ」にする組の番号
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '候補' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'ずれ', json_group_array(組) FROM (
  SELECT DISTINCT e.value ->> '$.組' AS 組 FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '候補' AND e.value ->> '$.種類' = '"ずれ"');
-- ■ 基準の線.sql
-- 組ごとの基準の線を決める。measure-screens.mjs の decideLines が judgeSync で動かす。入力: 組 {合格: 線に乗るとみなす px, 一覧: [{箱, 容器, 名, 親の列, 行の数, 前, 設, 位}]}
--   名と親の列は組の名前の番号。前 は、位置ごとの前の一覧の線(なければ null)。設 は DESIGN.md の線(なければ null)。位 は位置ごとの {鍵, 左, 行: [[線に乗れる位置]], 値: [{値, 画面}]}
-- 2 つ以上の step が使う理由: 引数の違い
-- 線は、同じ容器の親の列の左端の線、前の一覧の線、DESIGN.md の線、隣の容器と共有する線、半分を超える項目が乗る線の順に決める。どれもなければ決まらない
-- 1 回目は、隣の容器の線を使わずに全部の組を決め、2 回目に、1 回目の線を隣の容器の線として使う。出す物の 線 は 2 回目の結果
CREATE TABLE 要る入力 AS SELECT '組' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 合格の幅 AS SELECT 中身 ->> '$.合格' AS px FROM ファイル WHERE 名前 = '組';
CREATE TABLE 組 AS SELECT CAST(e.key AS INTEGER) AS g, e.value ->> '$.箱' AS 箱, e.value ->> '$.容器' AS 容器, e.value ->> '$.名' AS 名,
    e.value ->> '$.親の列' AS 親の列, e.value ->> '$.行の数' AS 行の数, e.value ->> '$.設' AS 設, e.value -> '$.前' AS 前, e.value -> '$.位' AS 位
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '組';
CREATE INDEX 組の番号 ON 組(g);
CREATE TABLE 位置 AS SELECT z.g, CAST(e.key AS INTEGER) AS p, e.value ->> '$.鍵' AS 鍵, e.value ->> '$.左' AS 左, e.value -> '$.行' AS 行, e.value -> '$.値' AS 値の一覧 FROM 組 z, json_each(z.位) e;
CREATE INDEX 位置の番号 ON 位置(g, p);
CREATE TABLE 値の組 AS SELECT z.g, z.p, CAST(e.key AS INTEGER) AS v, e.value ->> '$.値' AS 値, e.value ->> '$.画面' AS 画面 FROM 位置 z, json_each(z.値の一覧) e;
-- 行ごとの、線に乗れる位置。k が 0 は行の始まり(中身の端)
CREATE TABLE 端(g INTEGER, p INTEGER, x REAL, r INTEGER, k INTEGER, PRIMARY KEY(g, p, x, r, k)) WITHOUT ROWID;
INSERT INTO 端 SELECT z.g, z.p, a.value, CAST(r.key AS INTEGER), CAST(a.key AS INTEGER) FROM 位置 z, json_each(z.行) r, json_each(r.value) a;
-- 線に乗る行と、線からの離れ。索引の範囲は広めに取り、合否は差で決める
CREATE TABLE 乗り(g INTEGER, p INTEGER, v INTEGER, n INTEGER, 離れ REAL, 始まり INTEGER, PRIMARY KEY(g, p, v, n)) WITHOUT ROWID;
INSERT INTO 乗り SELECT z.g, z.p, z.v, row_number() OVER (PARTITION BY z.g, z.p, z.v ORDER BY a.r), min(abs(a.x - z.値)), max(a.k = 0 AND abs(a.x - z.値) <= k.px)
  FROM 合格の幅 k CROSS JOIN 値の組 z CROSS JOIN 端 a
  WHERE a.g = z.g AND a.p = z.p AND a.x BETWEEN z.値 - k.px - 0.001 AND z.値 + k.px + 0.001 AND abs(a.x - z.値) <= k.px
  GROUP BY z.g, z.p, z.v, a.r;
-- 離れの和は、行の順に 1 つずつ足す(SUM は誤差を補正するので、同じ数の線の順が変わる)
CREATE TABLE 和 AS
  WITH RECURSIVE s(g, p, v, n, 離れ) AS (
    SELECT g, p, v, 0, 0.0 FROM 値の組
    UNION ALL
    SELECT s.g, s.p, s.v, h.n, s.離れ + h.離れ FROM s JOIN 乗り h ON h.g = s.g AND h.p = s.p AND h.v = s.v AND h.n = s.n + 1)
  SELECT g, p, v, max(n) AS 数, 離れ FROM s GROUP BY g, p, v;
CREATE INDEX 和の番号 ON 和(g, p, v);
CREATE TABLE 始 AS SELECT g, p, v, sum(始まり) AS 始 FROM 乗り GROUP BY g, p, v;
CREATE INDEX 始の番号 ON 始(g, p, v);
CREATE TABLE 線の数 AS SELECT z.g, z.p, z.v, w.数, h.始, w.離れ, z.画面, z.値 FROM 値の組 z JOIN 和 w USING (g, p, v) JOIN 始 h USING (g, p, v);
CREATE TABLE 並び AS SELECT g, p, v, 数, 画面, 値, row_number() OVER (PARTITION BY g, p ORDER BY 数 DESC, 始 DESC, 離れ, 値) AS n FROM 線の数;
CREATE UNIQUE INDEX 並びの順 ON 並び(g, p, n);
-- 上から順に、残した線のどれとも合格の幅より離れた線を残す。近い組を先に引き、先の線と近い線だけを順に調べて、落とした順の番号を持つ
CREATE TABLE 値の順 AS SELECT g, p, n, 値 FROM 並び;
CREATE INDEX 値の順の値 ON 値の順(g, p, 値);
CREATE TABLE 近い(g INTEGER, p INTEGER, n INTEGER, 先 INTEGER, PRIMARY KEY(g, p, n, 先)) WITHOUT ROWID;
INSERT INTO 近い SELECT x.g, x.p, x.n, o.n FROM 合格の幅 k CROSS JOIN 値の順 x CROSS JOIN 値の順 o
  WHERE o.g = x.g AND o.p = x.p AND o.値 BETWEEN x.値 - k.px - 0.001 AND x.値 + k.px + 0.001 AND abs(o.値 - x.値) <= k.px AND o.n < x.n;
CREATE TABLE 争い AS SELECT g, p, n, row_number() OVER (PARTITION BY g, p ORDER BY n) AS 番 FROM (SELECT DISTINCT g, p, n FROM 近い);
CREATE UNIQUE INDEX 争いの順 ON 争い(g, p, 番);
CREATE TABLE 落ち AS
  WITH RECURSIVE 進み(g, p, 番, n, 落とした, 落) AS (
    SELECT g, p, 0, 0, ',', 0 FROM (SELECT DISTINCT g, p FROM 争い)
    UNION ALL
    SELECT s.g, s.p, x.番, x.n,
        iif(EXISTS(SELECT 1 FROM 近い o WHERE o.g = x.g AND o.p = x.p AND o.n = x.n AND instr(s.落とした, ',' || o.先 || ',') = 0), s.落とした || x.n || ',', s.落とした),
        EXISTS(SELECT 1 FROM 近い o WHERE o.g = x.g AND o.p = x.p AND o.n = x.n AND instr(s.落とした, ',' || o.先 || ',') = 0)
      FROM 進み s JOIN 争い x ON x.g = s.g AND x.p = s.p AND x.番 = s.番 + 1)
  SELECT g, p, n FROM 進み WHERE 落;
CREATE UNIQUE INDEX 落ちの番号 ON 落ち(g, p, n);
CREATE TABLE 線 AS SELECT g, p, n, v, 数, 画面 FROM 並び x WHERE NOT EXISTS(SELECT 1 FROM 落ち o WHERE o.g = x.g AND o.p = x.p AND o.n = x.n);
CREATE INDEX 線の順 ON 線(g, p, n);
-- 乗る項目が最も多い線を持つ位置。同じ数のときは、先の位置
CREATE TABLE 選び AS SELECT g, p, 数 AS 最大 FROM (SELECT g, p, 数, row_number() OVER (PARTITION BY g ORDER BY 数 DESC, p) AS 順 FROM 線 WHERE n = 1) WHERE 順 = 1;
CREATE INDEX 選びの番号 ON 選び(g);
CREATE TABLE 前の線 AS SELECT g, p, 有, 左, 画面 FROM (SELECT z.g, CAST(e.key AS INTEGER) AS p, e.value ->> '$.有' AS 有, e.value ->> '$.左' AS 左, e.value ->> '$.画面' AS 画面,
    row_number() OVER (PARTITION BY z.g ORDER BY CAST(e.key AS INTEGER)) AS 順 FROM 組 z, json_each(z.前) e WHERE e.type = 'object') WHERE 順 = 1;
CREATE INDEX 前の番号 ON 前の線(g);
-- 隣の容器と共有する線を使わないときの決め方。種: 前、設、過半、なし。画面 は線の画面の上の位置(なしは NULL)
CREATE TABLE 一回目の元 AS
  SELECT z.g, CASE WHEN f.g IS NOT NULL THEN '前' WHEN z.設 IS NOT NULL THEN '設' WHEN t.数 * 2 > z.行の数 THEN '過半' ELSE 'なし' END AS 種, s.p, t.v, t.数,
    CASE WHEN f.g IS NOT NULL THEN f.有 WHEN z.設 IS NOT NULL THEN z.設 ->> '$.有' ELSE t.数 * 2 > z.行の数 END AS 有,
    CASE WHEN f.g IS NOT NULL THEN f.左 WHEN z.設 IS NOT NULL THEN z.設 ->> '$.左' ELSE x.左 END AS 左,
    CASE WHEN f.g IS NOT NULL THEN f.画面 WHEN z.設 IS NOT NULL THEN z.設 ->> '$.画面' ELSE t.画面 END AS 画面,
    CASE WHEN f.g IS NOT NULL THEN (SELECT 鍵 FROM 位置 y WHERE y.g = z.g AND y.p = f.p) WHEN z.設 IS NOT NULL THEN z.設 ->> '$.鍵' ELSE x.鍵 END AS 鍵,
    f.p AS 前
  FROM 組 z JOIN 選び s ON s.g = z.g JOIN 線 t ON t.g = s.g AND t.p = s.p AND t.n = 1 JOIN 位置 x ON x.g = s.g AND x.p = s.p LEFT JOIN 前の線 f ON f.g = z.g;
CREATE INDEX 一回目の元の番号 ON 一回目の元(g);
-- 親の列がある組は、同じ容器の先の親の列の組が左端で決まっていれば、その最後の線を使う
CREATE TABLE 親一 AS SELECT c.g, (SELECT max(o.g) FROM 組 o JOIN 一回目の元 d ON d.g = o.g WHERE o.箱 = c.箱 AND o.g < c.g AND o.名 = c.親の列 AND d.有 AND d.左) AS 親
  FROM 組 c WHERE c.親の列 IS NOT NULL;
CREATE INDEX 親一の番号 ON 親一(g);
CREATE TABLE 隣 AS
  SELECT d.鍵, z.容器, d.画面 FROM 一回目の元 d JOIN 組 z ON z.g = d.g LEFT JOIN 親一 p ON p.g = d.g WHERE p.親 IS NULL AND d.有
  UNION ALL
  SELECT (SELECT 鍵 FROM 位置 y WHERE y.g = p.g AND y.p = 0), z.容器, d.画面 FROM 親一 p JOIN 一回目の元 d ON d.g = p.親 JOIN 組 z ON z.g = p.g;
CREATE INDEX 隣の鍵 ON 隣(鍵);
-- 2 回目。最も多い数に並ぶ線(2 件以上)のうち、隣の容器の線と合う最初の線を、半分を超える線より先に使う
CREATE TABLE 共有 AS SELECT g, v, 数 FROM (
  SELECT t.g, t.v, t.数, row_number() OVER (PARTITION BY t.g ORDER BY t.n) AS 順
    FROM 選び s JOIN 線 t ON t.g = s.g AND t.p = s.p AND t.数 = s.最大 AND t.数 >= 2
      JOIN 位置 x ON x.g = s.g AND x.p = s.p JOIN 組 z ON z.g = s.g, 合格の幅 k
    WHERE EXISTS(SELECT 1 FROM 隣 v WHERE v.鍵 = x.鍵 AND abs(v.画面 - t.画面) <= k.px AND v.容器 <> z.容器)) WHERE 順 = 1;
CREATE INDEX 共有の番号 ON 共有(g);
CREATE TABLE 二回目の元 AS SELECT d.g, iif(d.種 IN ('過半', 'なし') AND k.g IS NOT NULL, '隣', d.種) AS 種, d.p, iif(d.種 IN ('過半', 'なし'), ifnull(k.v, d.v), d.v) AS v,
    iif(d.種 IN ('過半', 'なし'), ifnull(k.数, d.数), d.数) AS 数, d.有 OR (d.種 = 'なし' AND k.g IS NOT NULL) AS 有, d.左, d.前
  FROM 一回目の元 d LEFT JOIN 共有 k ON k.g = d.g;
CREATE INDEX 二回目の元の番号 ON 二回目の元(g);
CREATE TABLE 親二 AS SELECT c.g, (SELECT max(o.g) FROM 組 o JOIN 二回目の元 d ON d.g = o.g WHERE o.箱 = c.箱 AND o.g < c.g AND o.名 = c.親の列 AND d.有 AND d.左) AS 親
  FROM 組 c WHERE c.親の列 IS NOT NULL;
CREATE INDEX 親二の番号 ON 親二(g);
CREATE VIEW 出す物(名前, 中身) AS SELECT '線', json_group_array(json(o) ORDER BY g) FROM (
  SELECT d.g, CASE WHEN p.親 IS NOT NULL THEN json_object('親', p.親)
      WHEN d.種 = '前' THEN json_object('前', d.前)
      WHEN d.種 = '設' THEN json_object('設', 1)
      WHEN d.種 = 'なし' THEN json_object('p', d.p, '候', json((SELECT json_group_array(json_array(v, 数) ORDER BY n) FROM (SELECT v, 数, n FROM 線 t WHERE t.g = d.g AND t.p = d.p AND t.数 >= 2 ORDER BY n LIMIT 3))))
      ELSE json_object('p', d.p, 'v', d.v, '数', d.数, '隣', d.種 = '隣') END AS o
    FROM 二回目の元 d LEFT JOIN 親二 p ON p.g = d.g);
-- ■ 止まる条件.sql
-- 整列の計測と調べ直しが、止まるかと終了コードを決める。build-candidates.mjs、measure-screens.mjs、recheck.mjs が、measure-screens.mjs の stopOf で動かす。入力: 条件 {場面, 場面ごとの事実}
-- 場面: 候補(数: 判定する候補の数)、直し(数: 直したファイルがある一覧の数)、前の一覧(直した、一覧あり)、拒み(拒んだ: 拒んだ行か null、外: --outside yes か)、選んだ線(指摘あり、案あり、番号、案)、画面(開けた、パス、理由)、候補の一覧(道、誤り、次、BOM)
-- 2 つ以上の step が使う理由: 引数の違い
-- 終了: 問題の行は、理由と次にすることを出して止まる。出す物の 終了 は、表示だけで終わるときの終了コード(6 は対象が 0 件)で、それ以外は null
CREATE TABLE 要る入力 AS SELECT '条件' AS 名前;
CREATE TABLE 事実 AS SELECT 中身 AS f, 中身 ->> '$.場面' AS 場面 FROM ファイル WHERE 名前 = '条件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '前の一覧', '前の一覧がない', '整列の指摘の一覧のパスを添えて、もう一度依頼する', 2 FROM 事実 WHERE 場面 = '前の一覧' AND NOT (f ->> '$.直した') AND NOT (f ->> '$.一覧あり')
  UNION ALL SELECT '拒み', 'OS がポートの待ち受けかブラウザの起動を拒んだ(' || (f ->> '$.拒んだ') || ')', 'サンドボックスの外でポートの待ち受けとブラウザの起動ができる環境で、もう一度依頼する', iif(f ->> '$.外', 7, 5) FROM 事実 WHERE 場面 = '拒み' AND f ->> '$.拒んだ' IS NOT NULL
  UNION ALL SELECT '選んだ線', '選んだ線「' || (f ->> '$.番号') || ' は案 ' || (f ->> '$.案') || '」が、前の一覧にない', '前の一覧の「決めてほしい線」の番号と案を書いて、もう一度依頼する', 2 FROM 事実 WHERE 場面 = '選んだ線' AND NOT (f ->> '$.指摘あり' AND f ->> '$.案あり')
  UNION ALL SELECT '画面', '画面 ' || (f ->> '$.パス') || ' を測れなかった(' || (f ->> '$.理由') || ')', 'アプリと利用者のログインを確かめてから、もう一度依頼する', 8 FROM 事実 WHERE 場面 = '画面' AND NOT (f ->> '$.開けた')
  -- alignment-list.mjs の promptRows。BOM を持つ一覧は、候補を 0 件とせずに止める。BOM がなければ止めず、後の形の確かめに任せる
  UNION ALL SELECT '候補の一覧', (f ->> '$."道"') || ' を JSON として読めない(' || (f ->> '$."誤り"') || ')', (f ->> '$."次"'), 2 FROM 事実 WHERE 場面 = '候補の一覧' AND f ->> '$.BOM';
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', json_quote(iif(場面 IN ('候補', '直し') AND f ->> '$.数' = 0, 6, NULL)) FROM 事実;
-- ■ 画面の計測の合否.sql
-- 画面の計測を終えたあとの合否を決める。measure-screens.mjs の judgeMeasured が judgeSync で動かす。入力: 画面(計測の結果の画面の一覧の パス、開けた、理由)
-- 終了: 8 は開けた画面が 1 つもない(問題の行)。出す物の 終了 は、6 が開けない画面がある、0 がすべて開けた。行 は、開けない画面を知らせる行
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
CREATE VIEW 開けない AS SELECT CAST(s.key AS INTEGER) AS n, s.value ->> '$.パス' AS パス, s.value ->> '$.理由' AS 理由
  FROM ファイル f, json_each(f.中身) s WHERE f.名前 = '画面' AND NOT (s.value ->> '$.開けた');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '画面',
  '開けた画面が 1 つもない(' || ifnull((SELECT group_concat(パス || ': ' || 理由, '。' ORDER BY n) FROM 開けない), '') || ')',
  'その画面を開ける利用者の名前か、画面のパスを書いて、もう一度依頼する', 8
  FROM ファイル WHERE 名前 = '画面' AND json_array_length(中身) = (SELECT count(*) FROM 開けない);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_group_array('測れなかった画面: ' || パス || '(' || 理由 || ')' ORDER BY n) FROM 開けない
  UNION ALL SELECT '終了', iif(EXISTS(SELECT 1 FROM 開けない), 6, 0);
-- ■ 画面を開けたか.sql
-- 利用者の順に画面を開くときの合否を決める。measure-screens.mjs の measureAll が judgeSync で動かす。入力: 画面 {残り: 時間の残り(ms)} か {開けた, 理由あり, 理由がある, 照合で外れた}
--   理由あり は計測の理由が空でないか、理由がある は null でないか。照合で外れた は、まとめ.sql/頼まれた画面か.sql が理由を返したか
-- 2 つ以上の step が使う理由: 引数の違い
-- 開く前は、残りが 10000 より少なければ開かず、その理由を返す。開いた後は、開けた画面に数えるかと、数えないときの理由の元(照合、計測、ないときの文)を返す
-- {終わり方} は、e2e が結果を書かずに終わったとき。開けなかった画面の結果(結果なし)を返す
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事実 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '画面';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '打ち切り', json_quote(iif(f ->> '$.残り' < 10000, '1 回の実行の時間の上限(9 分)を超えたので、開かなかった', NULL)) FROM 事実
  UNION ALL SELECT '開けた', iif(f ->> '$.開けた' AND NOT (f ->> '$.理由あり') AND NOT (f ->> '$.照合で外れた'), 'true', 'false') FROM 事実
  UNION ALL SELECT '元', json_quote(CASE WHEN f ->> '$.照合で外れた' THEN '照合' WHEN f ->> '$.理由がある' THEN '計測' ELSE '画面を開けなかった' END) FROM 事実
  UNION ALL SELECT '結果なし', json_object('開けた', json('false'), '理由', 'e2e の実行が、結果を書かずに終わった(' || (f ->> '$."終わり方"') || ')') FROM 事実 WHERE json_type(f, '$."終わり方"') IS NOT NULL;
-- ■ 直す場所の確かめ.sql
-- step 7-1: 直す場所の記入の確かめ。入力: 記入=直す場所の記入.json、範囲=調べる範囲.json、候補=決まった候補の一覧.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('記入'), ('範囲'), ('候補');
CREATE TABLE 作業 AS SELECT 解く(中身 ->> '作業フォルダ') AS 元 FROM ファイル WHERE 名前 = '範囲';
CREATE TABLE 番 AS SELECT 1 AS a, n.key AS k, n.value AS n FROM ファイル f, json_each(f.中身, '$.指摘') n WHERE f.名前 = '候補'
  UNION ALL SELECT 2, n.key, n.value FROM ファイル f, json_each(f.中身, '$.人が決める件') n WHERE f.名前 = '候補';
CREATE TABLE 件 AS SELECT x.key AS k, x.value ->> '番号' AS n, x.value ->> '答え' AS 答え, json_type(x.value, '$.場所') = 'object' AS 場所あり, json_type(x.value, '$.決まらない理由') = 'null' AS 理由なし,
  x.value ->> '決まらない理由' AS 決まらない理由, x.value ->> '$.場所.ファイル' AS 相対, x.value ->> '$.場所.行' AS 行, x.value ->> '$.場所.引用' AS 引用
  FROM ファイル f, json_each(f.中身, '$.件') x WHERE f.名前 = '記入';
CREATE TABLE 引 AS SELECT k, 相対, 行, 引用, つなぐ((SELECT 元 FROM 作業), 相対) AS 先 FROM 件 WHERE 場所あり;
CREATE VIEW 外れ AS SELECT * FROM (
  SELECT 1 AS a, 番.a AS b, 番.k AS c, '/件' AS 場所, '番号 ' || n || ' が 1 件でない' AS 理由, '決まった候補ごとに 1 件書く' AS 直し方 FROM 番 WHERE (SELECT count(*) FROM 件 WHERE 件.n = 番.n) <> 1
  UNION ALL SELECT 2, k, 1, '/件/' || k || '/番号', n || ' は、決まった候補にない', 'その件を消す' FROM 件 WHERE n NOT IN (SELECT n FROM 番)
  UNION ALL SELECT 2, k, 2, '/件/' || k, '答えと、場所と、決まらない理由が合わない', '答えが「はい」のときは場所を書いて決まらない理由を null に、ほかのときは場所を null にして決まらない理由を書く' FROM 件 WHERE (答え = 'はい') <> 場所あり OR (答え = 'はい') <> 理由なし
  UNION ALL SELECT 2, k, 3, '/件/' || k || '/場所', 'ファイル ' || 相対 || ' が、作業フォルダの外にある', '作業フォルダからの相対パスで書く' FROM 引, 作業 WHERE 先 <> 元 AND substr(先, 1, length(元) + 1) <> 元 || '/'
  UNION ALL SELECT 2, k, 3, '/件/' || k || '/場所', 'ファイル ' || 相対 || ' を読めない', '作業フォルダからの相対パスで書く' FROM 引, 作業 WHERE (先 = 元 OR substr(先, 1, length(元) + 1) = 元 || '/') AND 行の数(先) IS NULL
  UNION ALL SELECT 2, k, 3, '/件/' || k || '/場所', 相対 || ':' || 行 || ' に引用「' || 引用 || '」がない',
    ifnull('行を ' || (SELECT min(l.key) + 1 FROM json_each(分ける(全文(先), '\r?\n')) l WHERE instr(l.value, 引用) > 0) || ' にする', 'その行の文字を、そのまま写す')
    FROM 引, 作業 WHERE (先 = 元 OR substr(先, 1, length(元) + 1) = 元 || '/') AND 行の数(先) IS NOT NULL AND instr(ifnull(行の文(先, 行), ''), 引用) = 0
);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT a, b, c, 場所, 理由, 直し方, 1 AS 終了 FROM 外れ
  UNION ALL SELECT 3, k, 0, '番号 ' || n, '直す場所の判定が決まらない(' || 決まらない理由 || ')', '理由の行が挙げたファイルを読めるようにしてから、もう一度依頼する', 2 FROM 件 WHERE 答え = '決まらない' AND NOT EXISTS (SELECT 1 FROM 外れ)
) ORDER BY a, b, c;
-- ■ 組の条件.sql
-- そろえる組の候補のうち、作る組と、線を決める行を決める。measure-screens.mjs の findCandidates が judgeSync で動かす。入力: 組 {一覧: [{種, 上部, 項目の数, 数える数}]}
--   種 は 帯、行、列、入れ子。数える数 は、行の組の、見出しを除いた行の数。上部 は、帯が上部の帯か
-- 2 つ以上の step が使う理由: 引数の違い
-- 項目が 2 件未満の組は作らない。列は、同じ形の行が 3 件以上のときだけ作る。行の組は、見出しを除いた行が 2 件未満なら、全部の行で線を決める
-- 出す物の 組 は、候補ごとの null(作らない)か、見出しを除いた行で線を決めるか(1 か 0)
CREATE TABLE 要る入力 AS SELECT '組' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '組', json_group_array(CASE
    WHEN e.value ->> '$.項目の数' < iif(e.value ->> '$.種' = '列', 3, 2) THEN NULL
    ELSE iif(e.value ->> '$.数える数' >= 2, 1, 0) END ORDER BY CAST(e.key AS INTEGER))
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '組'
  UNION ALL SELECT 名前, 中身 FROM 帯;
-- 上部の帯は、1 本の中心の線にそろえる(gridlines の決まり)。ほかの帯は、上端か下端でそろえてもよい。出す物の 帯の位置 は、帯でない候補は null
CREATE VIEW 帯 AS SELECT '帯の位置' AS 名前, json_group_array(json(CASE WHEN e.value ->> '$.種' <> '帯' THEN 'null'
    WHEN e.value ->> '$.上部' THEN json_array('上下の中心') ELSE json_array('上下の中心', '上端', '下端') END) ORDER BY CAST(e.key AS INTEGER)) AS 中身
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '組';
-- ■ 見つからない要素.sql
-- 記入した要素のうち、画面に見つからないと出す物を決める。build-candidates.mjs の unseenOf が judgeSync で動かす。入力: 状態 {列: [[測った状態ごとの、見つからないセレクタの JSON の字]]}
-- 開いた部品の中の要素は、部品を開いた状態でだけ見つかるので、どの状態でも見つからないものだけを出す。出す物の 番号 は、最初の状態の列の中の番号
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '状態' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', json_group_array(n) FROM (
  SELECT a.key AS n FROM ファイル f, json_each(f.中身, '$.列[0]') a WHERE f.名前 = '状態' AND NOT EXISTS(
    SELECT 1 FROM json_each(f.中身, '$.列') s WHERE s.key > 0 AND NOT EXISTS(SELECT 1 FROM json_each(s.value) x WHERE x.value IS a.value))
  ORDER BY a.key);
-- ■ 調べ直しの状態.sql
-- 前の指摘ごとの状態と、新しく出たずれを決める。recheck.mjs の compare が judgeSync で動かす。入力: 比べ {指摘: [{今, 前の幅, 今の幅, 幅の数, 状態の数, 有, 項目なし, 残り}], 今: [{指摘の識別コード, 種類, 一致, 対象外}]}
--   指摘 は、なくなっていない前の指摘。今 は同じ指摘の識別コードの候補の種類の JSON の字(なければ null)、前の幅 と 今の幅 は幅ごとの位置の字、有 は測った状態ごとに容器と項目があったか、残り は同じ容器の組に残るずれの識別コード
-- 2 つ以上の step が使う理由: 引数の違い
--   今 の一覧は、測り直した候補。一致 は前の指摘と指摘の識別コードが同じか、対象外 は直さないと決めた識別コードか
-- 出す物の 指摘 は、順に {状態, 測れなかった}。新規 は、新しく出たと数える候補の番号
CREATE TABLE 要る入力 AS SELECT '比べ' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 指摘 AS SELECT CAST(e.key AS INTEGER) AS n, e.value AS v FROM ファイル f, json_each(f.中身, '$.指摘') e WHERE f.名前 = '比べ';
CREATE TABLE 判定 AS SELECT n, v,
    CASE WHEN v ->> '$.今' = '"参考"' THEN 'なくなった'
      WHEN v ->> '$.今' IS NOT NULL THEN iif(v ->> '$.今の幅' IS NOT v ->> '$.前の幅', '変わった', '変わらない')
      WHEN 測れない THEN '変わらない'
      WHEN NOT (v ->> '$.項目なし') THEN 'なくなった'
      -- 決めてほしい線だった組は、線が決まったあとに、線から外れた項目が残っていれば、同じ指摘の続きとして扱う
      ELSE iif(json_array_length(v, '$.残り') = 0, 'なくなった', '変わった') END AS 状態,
    v ->> '$.今' IS NULL AND 測れない AS 測れなかった,
    v ->> '$.今' IS NULL AND NOT 測れない AND v ->> '$.項目なし' AS 残りを使う
  FROM (SELECT n, v, v ->> '$.状態の数' <> v ->> '$.幅の数' OR EXISTS(SELECT 1 FROM json_each(v, '$.有') WHERE NOT value) AS 測れない FROM 指摘);
CREATE TABLE 使った AS SELECT r.value AS 指紋 FROM 判定 h, json_each(h.v, '$.残り') r WHERE h.残りを使う;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '指摘', json_group_array(json_object('状態', 状態, '測れなかった', json(iif(測れなかった, 'true', 'false'))) ORDER BY n) FROM 判定
  UNION ALL SELECT '新規', json_group_array(CAST(e.key AS INTEGER) ORDER BY CAST(e.key AS INTEGER)) FROM ファイル f, json_each(f.中身, '$.今') e
    WHERE f.名前 = '比べ' AND e.value ->> '$.種類' IS NOT '"参考"' AND NOT (e.value ->> '$.一致') AND NOT (e.value ->> '$.対象外')
      AND NOT EXISTS(SELECT 1 FROM 使った u WHERE u.指紋 = e.value ->> '$.指紋');
-- ■ 起動の拒み.sql
-- e2e の出力が、OS がブラウザの起動かポートの待ち受けを拒んだことを示すかを決める。measure-screens.mjs の measureScreen が judgeSync で動かす。入力: 出力 {行: [e2e の出力の行。NUL は空白にしてある]}
-- アプリの誤りと分けて、承認を受けてサンドボックスの外で実行するために使う。出す物の 番号 は、拒みの語を持つ最初の行の番号で、なければ null
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '出力' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', json_quote((SELECT min(e.key) FROM ファイル f, json_each(f.中身, '$.行') e
  WHERE f.名前 = '出力' AND regexp('Operation not permitted|Permission denied|\bEPERM\b|\bEACCES\b', e.value)));
-- ■ 部品の確かめ.sql
-- 実行者が書いた画面の部品の記入が、調べる画面を 1 件ずつ持ち、「決まらない」の要素を持たず、引用が今のファイルの行にあるかを確かめ、開閉の属性がない部品を押す操作を挙げる
-- 入力: 記入=<画面の部品の記入.json>(形を確かめる。終了 1)、範囲=<調べる範囲.json>(形を確かめる。終了 2)
-- 終了: 0 は合う。1 は外れ。6 は合い、開閉の属性がない操作がある(問題の欄「理由」が 1 件 1 行の一覧)。2 は読めないファイルか「決まらない」の要素
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('記入'), ('範囲');
CREATE VIEW 範囲の画面 AS SELECT CAST(s.key AS INTEGER) AS 順, json_extract(s.value, '$.id') AS id FROM ファイル f, json_each(f.中身, '$.画面の一覧') s WHERE f.名前='範囲';
CREATE VIEW 作業 AS SELECT 解く(json_extract(中身, '$.作業フォルダ')) AS 作業 FROM ファイル WHERE 名前='範囲';
CREATE VIEW 画面 AS SELECT CAST(s.key AS INTEGER) AS n, json_extract(s.value, '$.id') AS id, s.value AS 画面 FROM ファイル f, json_each(f.中身, '$.画面') s WHERE f.名前='記入';
CREATE VIEW 欄(順, 名) AS VALUES (0, '開く部品'), (1, '見出し'), (2, '入れ子'), (3, '上部の帯'), (4, 'DESIGNの線');
CREATE VIEW 引用 AS SELECT g.n, g.id, k.順 AS 欄順, k.名 AS 欄, CAST(x.key AS INTEGER) AS k, x.value AS x,
  json_extract(x.value, '$.ファイル') AS ファイル, json_extract(x.value, '$.行') AS 行, json_extract(x.value, '$.引用') AS 引用文,
  つなぐ(作業, json_extract(x.value, '$.ファイル')) AS 道, 作業
  FROM 画面 g, 欄 k, 作業, json_each(g.画面, '$.' || k.名) x;
CREATE VIEW 引用の外れ AS SELECT n, 欄順, k, 欄,
  CASE
    WHEN NOT (道=作業 OR (substr(道, 1, length(作業))=作業 AND substr(道, length(作業)+1, 1) IN ('/', char(92)) AND substr(道, length(作業)+2, 2)<>'..'))
      THEN 'ファイル ' || ファイル || ' が、作業フォルダの外にある。直し方: 作業フォルダからの相対パスで書く'
    WHEN 全文(道) IS NULL THEN 'ファイル ' || ファイル || ' を読めない。直し方: 作業フォルダからの相対パスで書く'
    WHEN instr(COALESCE(行の文(道, 行), ''), 引用文)=0
      THEN ファイル || ':' || 行 || ' に引用「' || 引用文 || '」がない。直し方: ' ||
        COALESCE('行を ' || (SELECT MIN(CAST(l.key AS INTEGER))+1 FROM json_each(分ける(全文(道), '\r?\n')) l WHERE instr(l.value, 引用文)>0) || ' にする', 'その行の文字を、そのまま写す')
  END AS 文 FROM 引用;
CREATE VIEW 外れ AS
  SELECT '/画面' AS 場所, id || ' が 1 件でない。直し方: 調べる範囲の画面ごとに 1 件書く' AS 理由, 0 AS 順, 順 AS n, 0 AS 欄順, 0 AS k
    FROM 範囲の画面 r WHERE (SELECT COUNT(*) FROM 画面 g WHERE g.id=r.id)<>1
  UNION ALL SELECT '/画面/' || n || '/id', id || ' は、調べる範囲にない。直し方: ' || (SELECT group_concat(id, '、' ORDER BY 順) FROM 範囲の画面) || ' のどれかにする', 1, n, -1, 0
    FROM 画面 WHERE id NOT IN (SELECT id FROM 範囲の画面)
  UNION ALL SELECT '/画面/' || n || '/' || 欄 || '/' || k, 文, 1, n, 欄順, k FROM 引用の外れ WHERE 文 IS NOT NULL
  UNION ALL SELECT '/画面/' || n || '/開く部品/' || k || '/キー', '操作が「キー」のときだけキーの名前を書く。直し方: ほかの操作では null にする', 1, n, 欄順, k
    FROM 引用 q WHERE 欄='開く部品' AND (json_extract(x, '$.操作')='キー') <> (COALESCE(json_type(x, '$.キー'), 'undefined')<>'null')
      AND EXISTS(SELECT 1 FROM 引用の外れ e WHERE e.n=q.n AND e.欄順=q.欄順 AND e.k=q.k AND e.文 IS NULL);
CREATE VIEW 決まらない AS SELECT g.n, CAST(d.key AS INTEGER) AS k, g.id || ' の「' || json_extract(d.value, '$.要素') || '」が' || json_extract(d.value, '$.問い') || 'か(' || json_extract(d.value, '$.理由') || ')' AS 文
  FROM 画面 g, json_each(g.画面, '$.決まらない') d;
-- 引用の行を含むタグの始まり(<)から終わり(>)まで(前後 15 行まで)を見る。1 つのタグが 2 行以上に分かれていても、属性を見つけるため
CREATE VIEW 押す部品 AS SELECT q.n, q.id, q.k, q.x, q.ファイル, q.行, q.引用文, q.道, q.行-1 AS at, 行の数(q.道) AS 行数
  FROM 引用 q JOIN 引用の外れ e ON e.n=q.n AND e.欄順=q.欄順 AND e.k=q.k AND e.文 IS NULL
  WHERE q.欄='開く部品' AND json_extract(q.x, '$.操作')<>'ポインタを重ねる';
CREATE VIEW タグの行 AS SELECT p.n, p.k, CAST(l.key AS INTEGER) AS i, l.value AS 行の字, p.at, p.行数
  FROM 押す部品 p, json_each(分ける(全文(p.道), '\r?\n')) l WHERE CAST(l.key AS INTEGER) BETWEEN p.at-15 AND p.at+15;
CREATE VIEW 範 AS SELECT n, k,
  COALESCE(MAX(CASE WHEN i<=at AND regexp('<[A-Za-z]', 行の字) THEN i END), MAX(at-15, 0)) AS から,
  COALESCE(MIN(CASE WHEN i>=at AND instr(行の字, '>')>0 THEN i END), MIN(行数-1, at+15)) AS まで FROM タグの行 GROUP BY n, k;
CREATE VIEW 属性なし AS SELECT p.n, p.k, p.id || ' ' || json_extract(p.x, '$.名前') || '(' || json_extract(p.x, '$.操作') || '。' || p.ファイル || ':' || p.行 || '「' || substr(刈る(p.引用文), 1, 80) || '」)' AS 文
  FROM 押す部品 p JOIN 範 r ON r.n=p.n AND r.k=p.k
  WHERE NOT regexp('aria-haspopup|aria-expanded|role\s*[=:]\s*\{?["''`]tab["''`]|<summary\b',
    (SELECT group_concat(t.行の字, char(10) ORDER BY t.i) FROM タグの行 t WHERE t.n=p.n AND t.k=p.k AND t.i BETWEEN r.から AND r.まで));
CREATE VIEW 問題 AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 組, 順, n, 欄順, k, 場所, substr(理由, 1, instr(理由, '。直し方: ')-1) AS 理由, substr(理由, instr(理由, '。直し方: ')+length('。直し方: ')) AS 直し方, 1 AS 終了 FROM 外れ
  UNION ALL SELECT 2, 0, 0, 0, 0, '決まらない', '画面の部品の判定が決まらない要素がある: ' || (SELECT group_concat(文, '、' ORDER BY n, k) FROM 決まらない),
    '開く部品か決まらないときは、開いてよい部品の名前を依頼の文に書く。ほかのときは、その要素の役割がコードから分かるように直す。そのあと、もう一度依頼する', 2
    WHERE NOT EXISTS(SELECT 1 FROM 外れ) AND EXISTS(SELECT 1 FROM 決まらない)
  UNION ALL SELECT 3, 0, n, 0, k, '属性がない操作', '- ' || 文, '押してよいかをユーザーに聞く', 6 FROM 属性なし
    WHERE NOT EXISTS(SELECT 1 FROM 外れ) AND NOT EXISTS(SELECT 1 FROM 決まらない)
) ORDER BY 組, 順, n, 欄順, k;
-- ■ 頼まれた画面か.sql
-- 開いた画面が頼まれた画面かを決める。measure-screens.mjs の wrongScreen が judgeSync で動かす。入力: 画面(依頼、パス、パスワード欄、見出し、本文、本文の長さ、本文の欠け)。出す物の 理由 は、頼まれた画面のときは null、ほかは理由の文
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
-- 末尾の / の有無と ?# より後ろの違いを、別の画面と取り違えないように除く。言語ごとのアドレス(/ja、/en-US)に移るアプリの移りを見分ける
CREATE TABLE 画 AS SELECT 中身 AS f,
  rtrim(分ける(中身 ->> '$.依頼', '[?#][^\n\r\u2028\u2029]*$') ->> 0, '/') AS 頼,
  rtrim(分ける(中身 ->> '$.パス', '[?#][^\n\r\u2028\u2029]*$') ->> 0, '/') AS 着,
  '^/[a-z]{2}(-[A-Za-z]{2})?$' AS 言語,
  -- 権限の誤りの画面を、状態コード 200 で返すアプリがあるので、画面に出る決まり文句で見分ける(英字は小文字にそろえて比べる)
  '権限がありません|権限がない|アクセスできません|アクセスが許可されていません|閲覧できません|403 forbidden|access denied|not authorized|unauthorized' AS 誤り FROM ファイル WHERE 名前 = '画面';
CREATE VIEW 比べ(同じ) AS SELECT 着 = 頼 OR (頼 = '' AND regexp(言語, 着)) OR (頼 <> '' AND substr(着, 1, length(頼) + 1) = 頼 || '/')
  OR (頼 <> '' AND length(着) >= length(頼) AND substr(着, length(着) - length(頼) + 1) = 頼 AND regexp(言語, substr(着, 1, length(着) - length(頼)))) FROM 画;
CREATE VIEW 判(理由) AS SELECT CASE
  -- ログインが切れたことを、ほかの画面への移動と分けて知らせるため、移った先のパスと見出しの語で見分ける
  WHEN NOT (SELECT 同じ FROM 比べ) THEN iif(f ->> '$.パスワード欄' OR regexp('login|signin|ログイン', lower(着 || char(10) || (f ->> '$.見出し'))),
    'ログインの画面が出た(' || (f ->> '$.パス') || ')', '別の画面(' || (f ->> '$.パス') || ')に移った')
  -- 長い本文では、決まり文句が説明の中に出ることがあるので、誤りの表示だけの画面に収まる 200 字以下のときだけ、本文でも見分ける
  WHEN regexp(誤り, lower(f ->> '$.見出し')) OR (f ->> '$.本文の長さ' <= 200 AND regexp(誤り, lower(f ->> '$.本文'))) THEN '権限の誤りの画面が出た'
END FROM 画;
CREATE VIEW 出す物(名前, 中身) AS SELECT '理由', json_quote(理由) FROM 判;
-- 本文がない状態(欄 本文の欠け が null か undefined)は、頼まれた画面として通さない。理由は、呼ぶ側がそのまま誤りの文にする
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '画面', 'Cannot read properties of ' || (f ->> '$."本文の欠け"') || ' (reading ''length'')', '', 2 FROM 画 WHERE f ->> '$."本文の欠け"' IS NOT NULL AND (SELECT 理由 FROM 判) IS NULL;
