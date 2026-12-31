-- 画面の記録のスキル recording-screen-changes に渡す依頼を作り、その記録を画面と幅の組ごとの 写真の一覧.json に変える。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/写真の記録.sql --事実 ../../共通/scripts/sarif-findings.js 動作:=<前の依頼|前の結果|後の依頼|後の結果> 一時:=<一時フォルダ> [画面1:=<画面のパス> 画面2:=…](前の依頼) [証跡:=<証跡のフォルダ>](前の結果) [中止:=<中止の理由>](前の結果、後の結果)
-- 終了コード: 0 は進んでよい。5 は写真の確かめをしない。6 は直したあとに開けない画面がある。7 は反映されていない疑いで、後をもう 1 回だけ頼む。2 は呼び出しの誤りか、読む JSON の外れ
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '動作') AS 動作, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '証跡') AS 証跡, (SELECT 値 FROM 値 WHERE 名前 = '中止') AS 中止,
  (SELECT count(*) FROM 値 WHERE 名前 GLOB '画面[0-9]*') AS 画面の数, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 一覧の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '一覧';
CREATE VIEW 案の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '案';
CREATE VIEW 前の記録の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '前の記録';
CREATE VIEW 結果の中身 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '結果';
CREATE VIEW 最新 AS SELECT CAST(ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '最新'), 0) AS INTEGER) AS n;
CREATE VIEW 道 AS SELECT つなぐ(一時, '写真の一覧.json') AS 一覧, つなぐ(一時, '記録の依頼-前.json') AS 前, つなぐ(一時, '記録の依頼-後.json') AS 後 FROM 引数 WHERE 一時 <> '';
CREATE VIEW 状態 AS SELECT v ->> '$.確かめる' AS 確かめる, v ->> '$.理由' AS 理由, json_array_length(v, '$.元に戻したファイル') > 0 AS 戻した, v ->> '$.証跡のフォルダ' AS 証跡, v ->> '$.頼む前の後の番号' AS 前の番号, v ->> '$.後を頼んだ回数' AS 回数, v ->> '$.反映の方法' AS 反映の方法, v FROM 一覧の中身;
-- 直した指摘の番号(status が「書く」のファイルの fixes の番号)
CREATE VIEW 直した番号 AS SELECT DISTINCT x.value ->> '$.number' AS n FROM 案の中身, json_each(v, '$.files') f, json_each(f.value, '$.fixes') x WHERE f.value ->> '$.status' = '書く';

-- 前の依頼
CREATE VIEW 画面 AS SELECT 値 AS p, min(CAST(substr(名前, 3) AS INTEGER)) AS o FROM 値 WHERE 名前 GLOB '画面[0-9]*' GROUP BY 値;
CREATE VIEW 依頼の理由 AS SELECT CASE
    WHEN NOT EXISTS(SELECT 1 FROM 直した番号) THEN '書き換えるファイルがない'
    WHEN NOT EXISTS(SELECT 1 FROM 画面) THEN '画面のパスが、依頼の文にない'
    WHEN EXISTS(SELECT 1 FROM 画面 WHERE substr(p, 1, 1) <> '/') THEN '画面のパス ' || (SELECT group_concat(p, '、' ORDER BY o) FROM 画面 WHERE substr(p, 1, 1) <> '/') || ' が、/ で始まらない(URL でなく、/app/orders/search の形のパスで書く)'
    WHEN NOT (在るか(つなぐ(v ->> '$.project', 'e2e/lib/run-e2e.mjs')) AND 在るか(つなぐ(v ->> '$.project', 'e2e/e2e.config.ts'))) THEN replace(つなぐ(v ->> '$.project', 'e2e'), char(92), '/') || ' に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)'
  END AS 理由, v FROM 案の中身;
CREATE VIEW 設定の文 AS SELECT 全文(つなぐ(v ->> '$.project', 'e2e/info/作業の前後の設定.json')) AS t FROM 案の中身;
CREATE VIEW 反映 AS SELECT (SELECT 刈る(t ->> '$.反映の方法') FROM 設定の文 WHERE CASE WHEN json_valid(t) THEN json_type(t, '$.反映の方法') = 'text' AND 刈る(t ->> '$.反映の方法') NOT IN ('', '未記入') ELSE 0 END) AS m;
CREATE VIEW 利用者 AS SELECT r.value ->> '$.画面' AS p, r.value ->> '$.利用者' AS u, CAST(r.key AS INTEGER) AS o FROM ファイル f, json_each(f.中身) r WHERE f.名前 = '利用者';

-- 前の結果
CREATE VIEW 記録の画面 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '$.パス' AS p, j.value ->> '$.状態' AS s, j.value ->> '$.利用者' AS u, j.value ->> '$.理由' AS 理由, j.value AS v FROM 前の記録の中身, json_each(v, '$.画面') j;
CREATE VIEW 写真 AS SELECT json_object('画面のパス', s.p, '幅', w.value ->> '$.幅', '利用者', s.u, '前の写真', replace(つなぐ(a.証跡, w.value ->> '$.ファイル'), char(92), '/'), '後の写真', NULL, '画面の結果', NULL, '幅の結果', NULL, '比べられない理由', NULL) AS v, s.i, CAST(w.key AS INTEGER) AS k
  FROM 記録の画面 s, 引数 a, json_each(s.v, '$.写真') w WHERE s.s <> '開けない';
CREATE VIEW 開けない前 AS SELECT i, p, '直す前に開けなかった(' || ifnull(理由, '理由の記録がない') || ')' AS 理由 FROM 記録の画面 WHERE s = '開けない';
CREATE VIEW 頼んだのにない AS SELECT CAST(j.key AS INTEGER) AS o, j.value AS p FROM 一覧の中身, json_each(v, '$.画面のパス') j WHERE EXISTS(SELECT 1 FROM 前の記録の中身) AND j.value NOT IN (SELECT p FROM 記録の画面);

-- 後の依頼
CREATE VIEW 直す番号 AS SELECT n FROM 直した番号 WHERE n NOT IN (SELECT j.value FROM 一覧の中身, json_each(v, '$.元に戻した番号') j);
CREATE VIEW 書いた直し AS SELECT x.value ->> '$.number' AS n, x.value ->> '$.change' AS c, ifnull(nullif(f.value ->> '$.file', ''), f.value ->> '$.path') AS file, CAST(f.key AS INTEGER) * 100000 + CAST(x.key AS INTEGER) AS o
  FROM 案の中身, json_each(v, '$.files') f, json_each(f.value, '$.fixes') x WHERE f.value ->> '$.status' = '書く' AND f.value ->> '$.path' NOT IN (SELECT j.value FROM 一覧の中身, json_each(v, '$.元に戻したファイル') j);
CREATE VIEW 指摘の画面 AS SELECT j.value ->> '$.number' AS n, j.value ->> '$.path' AS p FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '指摘';
CREATE VIEW 開いた AS SELECT j.value ->> '$.画面のパス' AS p FROM 一覧の中身, json_each(v, '$.画面') j;
CREATE VIEW 開けなかった AS SELECT j.value ->> '$.画面のパス' AS p FROM 一覧の中身, json_each(v, '$.開けなかった画面') j;
CREATE VIEW 修正 AS SELECT d.n, (SELECT p FROM 指摘の画面 i WHERE i.n = d.n) AS p,
  json_object('番号', d.n, '文', ifnull((SELECT group_concat(c, '、' ORDER BY o) FROM (SELECT c, min(o) AS o FROM 書いた直し w WHERE w.n = d.n GROUP BY c)), ''), 'ファイル', json((SELECT json_group_array(file ORDER BY o) FROM (SELECT file, min(o) AS o FROM 書いた直し w WHERE w.n = d.n GROUP BY file)))) AS v FROM 直す番号 d;
CREATE VIEW 画面のある修正 AS SELECT * FROM 修正 WHERE p IN (SELECT p FROM 開いた) OR p IN (SELECT p FROM 開けなかった);

-- 後の結果
CREATE VIEW 理由 AS SELECT coalesce(a.中止, CASE WHEN (SELECT n FROM 最新) > s.前の番号 THEN NULL ELSE '記録のスキルが、新しい記録を書かずに終わった' END) AS why FROM 引数 a, 状態 s;
CREATE VIEW 結果の画面 AS SELECT CAST(j.key AS INTEGER) AS i, j.value ->> '$.パス' AS p, j.value ->> '$.結果' AS 結果, j.value ->> '$.後の状態' AS 後の状態, j.value AS v FROM 結果の中身, json_each(v, '$.画面') j;
CREATE VIEW 閉じた AS SELECT i, p, '直したあとに開けなかった(' || ifnull((SELECT w.value ->> '$.理由' FROM json_each(r.v, '$.幅ごと') w WHERE ifnull(w.value ->> '$.理由', '') <> '' ORDER BY CAST(w.key AS INTEGER) LIMIT 1), '理由の記録がない') || ')' AS 理由
  FROM 結果の画面 r WHERE 後の状態 = '開けない' AND p IN (SELECT p FROM 開いた);
CREATE VIEW 組 AS SELECT CAST(j.key AS INTEGER) AS o, j.value AS v, j.value ->> '$.画面のパス' AS p, j.value ->> '$.幅' AS 幅,
  (SELECT i FROM 結果の画面 r WHERE r.p = j.value ->> '$.画面のパス' ORDER BY i LIMIT 1) AS i FROM 一覧の中身, json_each(v, '$.画面') j;
CREATE VIEW 組の結果 AS SELECT g.o, g.v, g.p, g.幅, r.結果, (SELECT w.value FROM json_each(r.v, '$.幅ごと') w WHERE w.value ->> '$.幅' = g.幅 ORDER BY CAST(w.key AS INTEGER) LIMIT 1) AS w FROM 組 g LEFT JOIN 結果の画面 r ON r.i = g.i;
CREATE VIEW 新しい組 AS SELECT g.o, json_set(g.v, '$.後の写真', CASE WHEN ifnull(w ->> '$.後の写真', '') <> '' THEN replace(つなぐ(s.証跡, w ->> '$.後の写真'), char(92), '/') END, '$.画面の結果', g.結果, '$.幅の結果', w ->> '$.結果', '$.比べられない理由', CASE WHEN w ->> '$.結果' = '比べられない' THEN ifnull(w ->> '$.理由', '理由の記録がない') END) AS v FROM 組の結果 g, 状態 s;
CREATE VIEW 見た結果 AS SELECT replace(つなぐ(s.証跡, '後-' || n || '/作業の前後のレポート.html'), char(92), '/') AS レポート,
  (r.v ->> '$.反映されていない疑い') AND (SELECT json_type(v, '$.same_look') IS NOT 'true' FROM 案の中身) AS 疑い FROM 状態 s, 最新, 結果の中身 r;

-- 行き先: 終了コードと、書く一覧、依頼、表示
CREATE VIEW 次の一覧(v, 中止の理由) AS
  SELECT json_object('確かめる', json(CASE WHEN r.理由 IS NULL THEN 'true' ELSE 'false' END), '理由', r.理由, '画面のパス', json((SELECT json_group_array(p ORDER BY o) FROM 画面 WHERE substr(p, 1, 1) = '/')), '反映の方法', (SELECT m FROM 反映), '証跡のフォルダ', NULL, '画面', json('[]'), '開けなかった画面', json('[]'), '直したあとに開けなかった画面', json('[]'),
      '反映されていない疑い', json('false'), '後を頼んだ回数', 0, '頼む前の後の番号', 0, '写真で確かめない番号', json('[]'), '元に戻した番号', json('[]'), '元に戻したファイル', json('[]'), 'レポート', NULL, '戻したあとの記録', NULL), r.理由
    FROM 依頼の理由 r, 引数 WHERE 動作 = '前の依頼'
  UNION ALL SELECT json_set(s.v, '$.確かめる', json('false'), '$.理由', '直す前の画面を記録できなかった(' || a.中止 || ')'), '直す前の画面を記録できなかった(' || a.中止 || ')' FROM 引数 a, 状態 s WHERE a.動作 = '前の結果' AND s.確かめる AND a.中止 IS NOT NULL
  UNION ALL SELECT CASE WHEN EXISTS(SELECT 1 FROM 写真) THEN x ELSE json_set(x, '$.確かめる', json('false'), '$.理由', y) END, CASE WHEN NOT EXISTS(SELECT 1 FROM 写真) THEN y END FROM (
      SELECT json_set(s.v, '$.証跡のフォルダ', replace(解く(a.証跡), char(92), '/'), '$.画面', json((SELECT json_group_array(json(v) ORDER BY i, k) FROM 写真)), '$.開けなかった画面', json((SELECT json_group_array(json_object('画面のパス', p, '理由', 理由) ORDER BY i) FROM 開けない前))) AS x,
        '直す前に開けた画面がない(' || ifnull((SELECT group_concat(p || ': ' || 理由, '。' ORDER BY i) FROM 開けない前), '') || ')' AS y
      FROM 引数 a, 状態 s WHERE a.動作 = '前の結果' AND s.確かめる AND a.中止 IS NULL AND EXISTS(SELECT 1 FROM 前の記録の中身))
  UNION ALL SELECT CASE WHEN s.戻した THEN json_set(s.v, '$.頼む前の後の番号', (SELECT n FROM 最新))
      ELSE json_set(s.v, '$.頼む前の後の番号', (SELECT n FROM 最新), '$.後を頼んだ回数', s.回数 + 1, '$.写真で確かめない番号', json((SELECT json_group_array(n ORDER BY n) FROM 修正 WHERE p IN (SELECT p FROM 開けなかった)))) END, NULL
    FROM 引数 a, 状態 s WHERE a.動作 = '後の依頼' AND s.確かめる
  UNION ALL SELECT CASE WHEN s.戻した THEN json_set(s.v, '$.戻したあとの記録', json_object('レポート', NULL, '理由', why, '開けない画面', json('[]')))
      ELSE json_set(s.v, '$.確かめる', json('false'), '$.理由', '直したあとの画面を記録できなかった(' || why || ')') END,
      CASE WHEN NOT s.戻した THEN '直したあとの画面を記録できなかった(' || why || ')' END
    FROM 引数 a, 状態 s, 理由 WHERE a.動作 = '後の結果' AND s.確かめる AND why IS NOT NULL
  UNION ALL SELECT json_set(s.v, '$.戻したあとの記録', json_object('レポート', m.レポート, '理由', NULL, '開けない画面', json((SELECT json_group_array(json_object('画面のパス', p, '理由', replace(理由, '直したあとに', '元に戻したあとに')) ORDER BY i) FROM 閉じた)))), NULL
    FROM 引数 a, 状態 s, 理由, 見た結果 m WHERE a.動作 = '後の結果' AND s.確かめる AND s.戻した AND why IS NULL
  UNION ALL SELECT json_set(s.v, '$.画面', json((SELECT json_group_array(json(v) ORDER BY o) FROM 新しい組)), '$.直したあとに開けなかった画面', json((SELECT json_group_array(json_object('画面のパス', p, '理由', 理由) ORDER BY i) FROM 閉じた)),
      '$.反映されていない疑い', json(CASE WHEN m.疑い THEN 'true' ELSE 'false' END), '$.レポート', m.レポート), NULL
    FROM 引数 a, 状態 s, 理由, 見た結果 m WHERE a.動作 = '後の結果' AND s.確かめる AND NOT s.戻した AND why IS NULL;
CREATE VIEW 中止(終了, 理由) AS
  SELECT 5, 理由 FROM 引数, 状態 WHERE 動作 <> '前の依頼' AND NOT 確かめる
  UNION ALL SELECT 5, 中止の理由 FROM 次の一覧 WHERE 中止の理由 IS NOT NULL
  UNION ALL SELECT 6, '直したあとに開けなくなった画面がある(' || (SELECT group_concat(p, '、' ORDER BY i) FROM 閉じた) || ')' FROM 引数, 状態, 理由 WHERE 動作 = '後の結果' AND 確かめる AND NOT 戻した AND why IS NULL AND EXISTS(SELECT 1 FROM 閉じた)
  UNION ALL SELECT 7, '直しが画面に反映されていない疑いがある' FROM 引数, 状態, 理由, 見た結果 WHERE 動作 = '後の結果' AND 確かめる AND NOT 戻した AND why IS NULL AND NOT EXISTS(SELECT 1 FROM 閉じた) AND 疑い AND 反映の方法 IS NOT NULL AND 回数 = 1;
CREATE VIEW 依頼のファイル(道, v) AS
  SELECT 道.前, json_object('動作', '前', 'アプリのリポジトリ', replace(解く(r.v ->> '$.project'), char(92), '/'), '画面', json((SELECT json_group_array(json(x) ORDER BY o) FROM (
      SELECT o, CASE WHEN EXISTS(SELECT 1 FROM 利用者 u WHERE u.p = s.p) THEN json_object('パス', p, '利用者の候補', json_array((SELECT u FROM 利用者 u WHERE u.p = s.p ORDER BY u.o DESC LIMIT 1))) ELSE json_object('パス', p) END AS x FROM 画面 s))))
    FROM 依頼の理由 r, 引数, 道 WHERE 動作 = '前の依頼' AND r.理由 IS NULL
  UNION ALL SELECT 道.後, json_object('動作', '後', '証跡のフォルダ', s.証跡, '呼び出し元', (SELECT 名前(値) FROM 値 WHERE 名前 = 'スキルのフォルダ'),
      '修正の一覧', json((SELECT json_group_array(json_object('パス', p, '修正', json(f)) ORDER BY 初) FROM (SELECT p, min(n) AS 初, (SELECT json_group_array(json(v) ORDER BY n) FROM 画面のある修正 y WHERE y.p = z.p) AS f FROM 画面のある修正 z GROUP BY p))),
      '画面が決まらない修正', json((SELECT json_group_array(json(v) ORDER BY n) FROM 修正 WHERE n NOT IN (SELECT n FROM 画面のある修正))))
    FROM 引数 a, 状態 s, 道 WHERE a.動作 = '後の依頼' AND s.確かめる;

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 1 AS k, '引数' AS 場所, '写真の記録の引数が、動作と一時フォルダのパスの形でない。' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/写真の記録.sql" --事実 ../../共通/scripts/sarif-findings.js 動作:=<前の依頼|前の結果|後の依頼|後の結果> 一時:="<一時フォルダのパス>" [画面1:="<画面のパス>"… | 証跡:="<証跡のフォルダ>" | 中止:="<中止の理由>"] の形で、もう一度実行する。' AS 直し方, 2 AS 終了 FROM 引数
      WHERE 余り OR ifnull(一時, '') = '' OR NOT CASE ifnull(動作, '')
        WHEN '前の依頼' THEN 証跡 IS NULL AND 中止 IS NULL
        WHEN '前の結果' THEN 画面の数 = 0 AND ((中止 IS NULL AND ifnull(証跡, '') <> '') OR (ifnull(中止, '') <> '' AND 証跡 IS NULL))
        WHEN '後の依頼' THEN 画面の数 = 0 AND 証跡 IS NULL AND 中止 IS NULL
        WHEN '後の結果' THEN 画面の数 = 0 AND 証跡 IS NULL AND 中止 IS NOT ''
        ELSE 0 END
    UNION ALL SELECT 2, '読む', 中身 ->> 0, 中身 ->> 1, 中身 ->> 2 FROM ファイル WHERE 名前 = '止める'
    UNION ALL SELECT 3, '前の記録', '証跡のフォルダ ' || a.証跡 || ' に、頼んだ画面 ' || group_concat(p, '、' ORDER BY o) || ' の記録がない。', '記録のスキルが返した証跡のフォルダを渡して、もう一度返事をする。', 2 FROM 頼んだのにない, 引数 a WHERE a.動作 = '前の結果' HAVING count(*) > 0
    UNION ALL SELECT 4, '結果', つなぐ(s.証跡, '後-' || n) || '/結果.json に、画面 ' || g.p || ' の幅 ' || g.幅 || ' の結果がない。', 'もう一度返事をする。', 2 FROM 組の結果 g, 状態 s, 最新, 引数 a, 理由 WHERE a.動作 = '後の結果' AND s.確かめる AND NOT s.戻した AND why IS NULL AND g.w IS NULL
  ) ORDER BY k;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json_object('先', 先, 'json', json(v), '形', 形) ORDER BY k) FROM (
    SELECT 1 AS k, 道 AS 先, v, '../references/記録の依頼.schema.json' AS 形 FROM 依頼のファイル
    UNION ALL SELECT 2, 道.一覧, n.v, '../references/写真の一覧.schema.json' FROM 次の一覧 n, 道)
  UNION ALL SELECT '表示', json_array(x) FROM (SELECT CASE WHEN r.理由 IS NULL THEN '写真の確かめ: する(' || (SELECT group_concat(p, '、' ORDER BY o) FROM 画面) || ')。直す前と直したあとの写真を、プロジェクトの e2e/reports/作業の前後/ に残します' || char(10) || '画面への反映の方法: ' || ifnull((SELECT m FROM 反映), '未記入(反映の操作をせずに、直したあとの写真を撮ります)') ELSE '写真の確かめ: しない。理由: ' || r.理由 END AS x FROM 依頼の理由 r, 引数 WHERE 動作 = '前の依頼') WHERE NOT EXISTS(SELECT 1 FROM 依頼のファイル)
  UNION ALL SELECT '表示', json_array('写真の確かめ: する(' || (SELECT group_concat(p, '、' ORDER BY o) FROM 画面) || ')。直す前と直したあとの写真を、プロジェクトの e2e/reports/作業の前後/ に残します', '画面への反映の方法: ' || ifnull((SELECT m FROM 反映), '未記入(反映の操作をせずに、直したあとの写真を撮ります)'), '依頼のファイル: ' || replace(道, char(92), '/')) FROM 依頼のファイル, 引数 WHERE 動作 = '前の依頼'
  UNION ALL SELECT '表示', json_array('依頼のファイル: ' || replace(道, char(92), '/')) FROM 依頼のファイル, 引数 WHERE 動作 = '後の依頼'
  UNION ALL SELECT '後で中止', json_object('理由', 理由 || '。', '次', CASE 終了 WHEN 5 THEN '写真で確かめるには、画面のパスと e2e/ の仕組みを用意してから、もう一度依頼する。' WHEN 6 THEN '直した画面のファイルを元に戻すので、することはない。' ELSE '画面に反映し直すので、することはない。' END, '終了', 終了) FROM 中止
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', '終了', 2);
