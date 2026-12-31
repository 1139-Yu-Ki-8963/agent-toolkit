-- 画面の直しの、記入の外れ(段 記入)と、直しを写しに当てた結果(段 決まらない、当てた、当てられない)と、書く前の承認との突き合わせ(段 承認)と、指摘の直しの査読と番号のつながり(段 査読、組と案、組と一覧、記録とつながり)と、報告のあとの結果のフォルダの直下の名前(段 直下)と、書いたあとの中身(段 確かめる)と、書き換える物がないか(段 書き換えなし)と、報告の --checks の値の形(段 checks、checks の要素)を確かめる。直しを書く.mjs が、値「段」とファイル「事実」を渡す。段 記入、当てた、組と案、組と一覧は出す物「外れ」(文の配列)、ほかの段は問題(1 件目で止める)を返す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 段(名) AS SELECT 値 FROM 値 WHERE 名前 = '段';
CREATE TABLE 事 AS SELECT n.key AS 名, e.key AS i, e.value AS v FROM ファイル, json_each(中身) n, json_each(CASE WHEN n.type IN ('array', 'object') THEN n.value ELSE '[]' END) e WHERE 名前 = '事実';
CREATE VIEW 定(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外(o INTEGER, a INTEGER, b INTEGER, c INTEGER, m TEXT);
-- 段 記入: 番号は、直し方を書く欄のどれか 1 つに 1 件だけある
INSERT INTO 外 SELECT 1, i, 0, 0, '番号 ' || v || ' が、' || iif(j ->> '$.align', 'fixes と human と undecided', 'fixes と human') || ' に合わせて ' || k || ' 件ある。直し方: ' || iif(j ->> '$.align', 'どれか 1 つ', 'どちらか') || 'に 1 件だけ書く'
  FROM (SELECT i, v, (SELECT count(*) FROM 事 r WHERE r.名 = 'rows' AND r.v = 事.v) AS k FROM 事 WHERE 名 = 'items'), 定 WHERE k <> 1;
INSERT INTO 外 SELECT 2, i, 0, 0, '番号 ' || v || ' は、直す指摘にない。直し方: 選んだ指摘の中身.json の番号にする' FROM 事 WHERE 名 = 'rows' AND v NOT IN (SELECT v FROM 事 WHERE 名 = 'items');
CREATE TABLE 直し AS SELECT i, v ->> '$.number' AS 番, v ->> '$.result' AS 結果, v ->> '$.quote' AS 引用, v ->> '$.quoteEmpty' AS 引用が空, v -> '$.changes' AS 変更 FROM 事 WHERE 名 = 'fixes';
INSERT INTO 外 SELECT 3, i, 0, 0, '番号 ' || 番 || ' の design.result が、DESIGN.md の有無(' || (j ->> '$.design') || ')と合わない。直し方: DESIGN.md を読んで「合う」か「合わない」を書く。ないときは「DESIGN.md がない」にする'
  FROM 直し, 定 WHERE (結果 = 'DESIGN.md がない') IS NOT (j ->> '$.text' IS NULL);
INSERT INTO 外 SELECT 3, i, 1, 0, '番号 ' || 番 || ' の design.quote が、DESIGN.md の文にない。直し方: 反する決まりの文を、DESIGN.md からそのまま写す'
  FROM 直し, 定 WHERE 結果 = '合わない' AND j ->> '$.text' IS NOT NULL AND (引用が空 OR NOT instr(j ->> '$.text', 引用));
CREATE TABLE 変更の件 AS SELECT 直し.i, 番, c.key AS k, c.value ->> '$.file' AS f, c.value ->> '$.中にある' AS 中, c.value ->> '$.消す文がない' AS 無, c.value ->> '$.own' AS 点検用, c.value ->> '$.before' AS 前, c.value ->> '$.after' AS 後 FROM 直し, json_each(直し.変更) c;
-- 変えた名: 直す前と後で、組「名前: 値」か class の語が片方だけにある物。組は CSS の指定と JSX の style の書き方(fontSize)を同じ名前で比べ、変数(--、$、@)の名前は変えない。名前の並びは、前だけの物、後だけの物の順で、同じ名前は 1 回
CREATE TABLE 前後 AS SELECT i, k, 0 AS 側, 前 AS 文 FROM 変更の件 WHERE 前 IS NOT NULL UNION ALL SELECT i, k, 1, 後 FROM 変更の件 WHERE 前 IS NOT NULL
  UNION ALL SELECT i, -1, 0, v ->> '$.before' FROM 事 WHERE 名 = 'pairs' UNION ALL SELECT i, -1, 1, v ->> '$.after' FROM 事 WHERE 名 = 'pairs';
CREATE TABLE 指定 AS SELECT i, k, 側, n, iif(regexp('^(?:--|[$@])', 元名), 元名, (SELECT group_concat(iif(c.value GLOB '[A-Z]', '-' || lower(c.value), c.value), '' ORDER BY c.key) FROM json_each(全部の語('.', 元名)) c)) AS 語, iif(substr(値, -1) = ',', substr(値, 1, length(値) - 1), 値) AS 値
  FROM (SELECT i, k, 側, d.key AS n, 刈る(substr(d.value, 1, instr(d.value, ':') - 1)) AS 元名, 刈る(substr(d.value, instr(d.value, ':') + 1)) AS 値
    FROM 前後, json_each(全部の語('(?<![\w-])((?:--[\w-]+|\$[\w-]+|@[\w-]+|[a-zA-Z][\w-]*)\s*:\s*[^;{}\n]+)', 文)) d);
CREATE TABLE クラス AS SELECT i, k, 側, d.key * 1000000 + w.key AS n, w.value AS 語 FROM 前後, json_each(全部の語('class(?:Name)?\s*=\s*\{?["''`]([^"''`]*)["''`]', 文)) d, json_each(分ける(d.value, '\s+')) w WHERE w.value <> '';
CREATE TABLE 変えた名 AS SELECT i, k, 0 AS 群, 語, min(側 * 1000000000000 + n) AS 順 FROM 指定 a WHERE NOT EXISTS (SELECT 1 FROM 指定 b WHERE b.i = a.i AND b.k = a.k AND b.側 <> a.側 AND b.語 = a.語 AND b.値 = a.値) GROUP BY i, k, 語
  UNION ALL SELECT i, k, 1, 語, min(側 * 1000000000000 + n) FROM クラス a WHERE NOT EXISTS (SELECT 1 FROM クラス b WHERE b.i = a.i AND b.k = a.k AND b.側 <> a.側 AND b.語 = a.語) GROUP BY i, k, 語;
-- 禁止の名: 行の高さ、押せる範囲、文字の大きさ、色、角の丸みを変える CSS の指定(群 0)と、同じ指定を変える Tailwind の class(群 1)。文字の寄せ(text-left など)は位置の指定なので除く
CREATE TABLE 禁止の名 AS SELECT * FROM 変えた名 WHERE CASE 群 WHEN 0 THEN regexp('^(?:height|min-height|max-height|block-size|min-block-size|line-height|font|font-size|color|background|background-color|border-color|fill|stroke|border-radius|border-(?:top|bottom)-(?:left|right)-radius)$', 語)
  ELSE regexp('^(?:[\w-]+:)*(?:(?:h|min-h|max-h|size|leading|bg|rounded|fill|stroke)-|text-(?!left$|right$|center$|start$|end$|justify$))', 語) END;
INSERT INTO 外 SELECT 3, i, 2, k * 10, '番号 ' || 番 || ' の変更のファイル ' || f || ' が、プロジェクトのフォルダの中にない。直し方: ' || (j ->> '$.project') || ' からの相対パスで書く' FROM 変更の件, 定 WHERE NOT 中;
INSERT INTO 外 SELECT 3, i, 2, k * 10 + 1, '番号 ' || 番 || ' の before が、' || f || ' にない。直し方: 消す文を、今のファイルの文字のとおりに書く' FROM 変更の件 WHERE 中 AND 無;
INSERT INTO 外 SELECT 3, i, 2, k * 10 + 2, '番号 ' || 番 || ' の変更のファイル ' || f || ' は、点検のスキルが書いた点検用のファイルである。直し方: 元の画面のファイルを直す' FROM 変更の件 WHERE 点検用;
INSERT INTO 外 SELECT 3, i, 2, k * 10 + 3, '番号 ' || 番 || ' の変更が、整列の直しで変えない指定(' || (SELECT group_concat(語, '、' ORDER BY 群, 順) FROM 禁止の名 x WHERE x.i = c.i AND x.k = c.k) || ')を変えている。直し方: 余白か位置の指定だけで直す。直せないときは、human に移して、変える指定を candidates に書く'
  FROM 変更の件 c WHERE EXISTS (SELECT 1 FROM 禁止の名 x WHERE x.i = c.i AND x.k = c.k);

-- 段 決まらない: 決まらないまま書き換えると、頼まれていない見た目になるので、整列は 1 件でもあれば、書く前に止まる
CREATE TABLE 決まらない件 AS SELECT group_concat((v ->> '$.number') || ': ' || (v ->> '$.reason'), '、' ORDER BY i) AS 並び FROM 事 WHERE 名 = 'undecided' HAVING count(*) > 0;
-- 段 当てた: apply-fixes.js を写しに当てた結果を、ファイル 1 つごとに見る
CREATE TABLE 当てた件 AS SELECT v ->> '$.status' AS 終了コード, v ->> '$.path' AS 道, v ->> '$.file' AS f, v ->> '$.conflicts' AS 重なり FROM 事 WHERE 名 = 'applied';
INSERT INTO 外 SELECT 4, 0, 0, 0, f || ' の直しの位置が決まらないか重なる(' || 重なり || '。位置が決まらない番号: ' || coalesce(nullif((SELECT group_concat(n.value, '、' ORDER BY p.i, n.key) FROM 事 p, json_each(p.v, '$.numbers') n WHERE p.名 = 'places' AND p.v ->> '$.status' = 'ない'), ''), 'なし') || ')。直し方: before を今のファイルの文字のとおりに書き、同じ箇所の 2 件は 1 つの変更にまとめる'
  FROM 当てた件 WHERE 終了コード IS NOT 0 AND 終了コード IS NOT 2;
INSERT INTO 外 SELECT 4, p.i, 1, 0, f || ' の直しが、点検のスキルが組み込んだ切り替えの文字を変える。直し方: 切り替えの行を残す。調べ直しが、この行を使う'
  FROM 当てた件, 事 p WHERE p.名 = 'pieces' AND (p.v ->> '$.inNow') AND NOT (p.v ->> '$.inNext');

-- 段 査読: 書くファイルがあるときは、査読の合格の記録が読めて、「直し」が今の直しの案の値と同じ
-- 段 組と案、組と一覧: 直しの組の番号が、直しの案の fixes と、直す対象の一覧にある(同じ番号は 1 回だけ出す)
INSERT INTO 外 SELECT 5, p.i, min(n.key), 0, (p.v ->> '$.edits') || ' の番号 ' || n.value || ' が、直しの案の ' || (p.v ->> '$.path') || ' の fixes にない。直し方: 直しの組の numbers と fixes の番号をそろえる'
  FROM 事 p, json_each(p.v, '$.numbers') n WHERE p.名 = 'loose' AND n.value NOT IN (SELECT value FROM json_each(p.v, '$.fixes')) GROUP BY p.i, n.value;
INSERT INTO 外 SELECT 6, p.i, min(n.key), 0, (p.v ->> '$.edits') || ' の番号 ' || n.value || ' が、直す対象の一覧 ' || (j ->> '$.target') || ' にない。直し方: 直しの組の numbers を、一覧の番号にそろえる'
  FROM 事 p, json_each(p.v, '$.numbers') n, 定 WHERE p.名 = 'unlisted' AND n.value NOT IN (SELECT v FROM 事 WHERE 名 = 'listed') GROUP BY p.i, n.value;

-- 段 直下: 結果のフォルダの直下が、決まった名前だけを持つ。直しの写真 は、前の版のスキルが写真を置いたフォルダで、前の版が直した結果のフォルダに残る。調べ直しのフォルダは、回の数で名前が増えるため、名前の形で見分ける。.DS_Store は、macOS の Finder がフォルダを開くだけで作るため、数えない
CREATE VIEW 余分な物 AS SELECT group_concat(v, '、' ORDER BY i) AS 並び FROM 事 WHERE 名 = 'entries'
  AND v NOT IN ('.gitignore', '指摘の一覧.json', '指摘の一覧.html', '直した行.json', '直す指摘の選択.json', '直しの写真', '.DS_Store') AND NOT regexp('^調べ直し-\d+$', v) HAVING count(*) > 0;

-- 段 確かめる: 書いたファイル、直さないと決めたずれ、承認の記録が、この回のものである
CREATE TABLE 止(o INTEGER, i INTEGER, m TEXT);
-- 書いたファイルは、対象の順に見て、最初の 1 件で決める。読めないファイル(文が NULL)は、呼ぶ側がその誤りを投げる
CREATE TABLE 書いた外れ AS SELECT i, CASE WHEN NOT (v ->> '$.exists') THEN '書いた ' || (v ->> '$.path') || ' がない。' WHEN v ->> '$.now' IS NOT NULL THEN (v ->> '$.path') || ' の中身が、この回に書いた中身と違う。' END AS 文
  FROM 事 WHERE 名 = 'targets' AND (NOT (v ->> '$.exists') OR v ->> '$.now' IS NULL OR v ->> '$.now' IS NOT (v ->> '$.written')) ORDER BY i LIMIT 1;
INSERT INTO 止 SELECT 1, i, 文 FROM 書いた外れ WHERE 文 IS NOT NULL;
INSERT INTO 止 SELECT 2, 0, (j ->> '$.skipFile') || ' に、直さないと決めたずれ ' || group_concat(l.v ->> '$.number', '、' ORDER BY l.i) || ' がない。'
  FROM 事 l, 定 WHERE l.名 = 'skip' AND NOT EXISTS (SELECT 1 FROM 事 r WHERE r.名 = 'skipRows' AND (r.v ->> '$.画面のパス') IS (j ->> '$.screen') AND (r.v ->> '$.指紋') IS (l.v ->> '$.fingerprint')) GROUP BY j;
INSERT INTO 止 SELECT 3, 0, (j ->> '$.recordFile') || ' の最後の件が、この回に承認した直しと違う。' FROM 定
  WHERE j ->> '$.recordFile' IS NOT NULL AND coalesce((SELECT group_concat(v, ',' ORDER BY i) FROM 事 WHERE 名 = 'hashes'), '') IS NOT coalesce((SELECT group_concat(v, ',' ORDER BY i) FROM 事 WHERE 名 = 'approved'), '');
-- 段 承認: 書く前に、承認した中身と今の中身が同じかを対象の順に見て、最初の 1 件で決める。読めないファイルは、呼ぶ側がその誤りを投げる
CREATE TABLE 承認の件 AS SELECT i, v ->> '$.path' AS 道,
    CASE WHEN NOT (v ->> '$.approved') OR NOT (v ->> '$.exists') THEN '違う'
         WHEN v ->> '$.now' IS NULL THEN 'now'
         WHEN v ->> '$.now' IS NOT (v ->> '$.before') THEN '違う'
         WHEN v ->> '$.nowEdits' IS NULL THEN 'nowEdits'
         WHEN v ->> '$.nowEdits' IS NOT (v ->> '$.edits') THEN '違う' END AS 結果
  FROM 事 WHERE 名 = 'approvals';
CREATE VIEW 承認の外れ AS SELECT * FROM 承認の件 WHERE 結果 IS NOT NULL ORDER BY i LIMIT 1;
-- 段 書き換えなし: 整列の案で、書き換えるファイルも、直さないと決めたずれもないときは止まる。段 checks、checks の要素: 報告の --checks の値の形
CREATE VIEW "checks の直し方"(文) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/直しを書く.mjs" --スキル "<SKILL.md があるフォルダ>" <整列|崩れ|指摘> 報告 "<一時フォルダのパス>" --checks ''<JSON の配列>'' の形で、もう一度実行する。';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '書き換えなし', '書き換える画面のファイルも、直さないと決めたずれもない。', '直しの報告の「人が決める件」の候補から選んで、もう一度依頼する。', 6 FROM 事, 段 WHERE 段.名 = '書き換えなし' AND 事.名 = 'nothing' AND (v ->> '$.align') AND (v ->> '$.changes') = 0 AND (v ->> '$.skip') = 0
  UNION ALL
  SELECT 'checks', '直しを書く.mjs の --checks の値が、JSON の配列でない。', d.文, 2 FROM 定, 段, "checks の直し方" d WHERE 段.名 = 'checks' AND NOT (j ->> '$.array')
  UNION ALL
  SELECT 'checks の要素', '--checks の値が、command と code を持つ要素の JSON の配列でない。', d.文, 2 FROM 定, 段, "checks の直し方" d WHERE 段.名 = 'checks の要素'
    AND (NOT (j ->> '$.array') OR EXISTS (SELECT 1 FROM 事 WHERE 名 = 'elements' AND NOT ((v ->> '$.command') = 'string' AND (v ->> '$.integer'))))
  UNION ALL
  SELECT * FROM (SELECT '確かめる', m, '同じファイルに書くほかの処理がないかを確かめてから、もう一度依頼する。', 1 FROM 止, 段 WHERE 段.名 = '確かめる' ORDER BY o, i)
  UNION ALL
  SELECT '決まらない', '直し方か、DESIGN.md との突き合わせが決まらないずれがある(' || 並び || ')。', '決まらない理由を確かめて、その番号を除くか、直し方を書いて、もう一度依頼する。', 2 FROM 決まらない件, 段 WHERE 段.名 = '決まらない'
  UNION ALL
  SELECT '当てた', 道 || ' の直しを確かめられない。', '直す番号を書いて、もう一度依頼する。', 2 FROM 当てた件, 段 WHERE 段.名 = '当てた' AND 終了コード IS 2
  UNION ALL
  SELECT '当てられない', '直しの記入.json の変更を当てられない。', '', 1 FROM 段 WHERE 段.名 = '当てられない' AND EXISTS (SELECT 1 FROM 事 WHERE 名 = 'wrong')
  UNION ALL
  SELECT '査読', '直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わった(それまでに書いたファイル: なし)。', 'step 3-3 の査読から、もう一度実行する。', 1 FROM 事, 段 WHERE 段.名 = '査読' AND 事.名 = 'review' AND (v ->> '$.writes')
    AND NOT coalesce((v ->> '$.exists') AND (v ->> '$.outside') = 0 AND (v ->> '$.read') AND (v ->> '$.got') IS (v ->> '$.want'), 0)
  UNION ALL
  SELECT '組と案', '直しの組の番号が、直しの案の fixes とつながらない(それまでに書いたファイル: なし)。', 'step 3-2 から、もう一度返事をする。', 2 FROM 段 WHERE 段.名 = '組と案' AND EXISTS (SELECT 1 FROM 外 WHERE o = 5)
  UNION ALL
  SELECT '組と一覧', '直しの組の番号が、直す対象の一覧にない(それまでに書いたファイル: なし)。', 'step 3-2 から、もう一度返事をする。', 2 FROM 段 WHERE 段.名 = '組と一覧' AND EXISTS (SELECT 1 FROM 外 WHERE o = 6)
  UNION ALL
  SELECT '記録とつながり', (v ->> '$.file') || ' の直した指摘が、一覧 ' || (v ->> '$.target') || ' の指摘とつながらない',
    iif(v ->> '$.candidate', 'step 3-2 から、もう一度返事をする。', (v ->> '$.file') || ' の外れの行の欄を直すか、別の名前に退避してから、もう一度返事をする。'), iif(v ->> '$.code' = 2, 2, 1)
    FROM 事, 段 WHERE 段.名 = '記録とつながり' AND 事.名 = 'linked' AND (v ->> '$.code') <> 0
  UNION ALL
  SELECT '直下', '結果のフォルダ ' || (j ->> '$.folder') || ' の中身を読めない(' || (j ->> '$.error') || ')。', '結果のフォルダの権限を確かめる。直しは、上の報告のとおり済んでいる。', 5 FROM 定, 段 WHERE 段.名 = '直下' AND (j ->> '$.exists') AND j ->> '$.error' IS NOT NULL
  UNION ALL
  SELECT '直下', '結果のフォルダ ' || (j ->> '$.folder') || ' の直下に、スキルの出力でないものがある(' || 並び || ')。', '自分で置いたファイルは、ほかのフォルダへ移す。覚えのないファイルは、中身を確かめてから消す。直しは、上の報告のとおり済んでいる。', 5 FROM 余分な物, 定, 段 WHERE 段.名 = '直下'
  UNION ALL
  SELECT '承認', '承認のあとに、' || 道 || ' か、その直しの中身が変わった(それまでに書いたファイル: なし)。', '直す番号を書いて、もう一度依頼する。', 1 FROM 承認の外れ, 段 WHERE 段.名 = '承認' AND 結果 = '違う';
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', (SELECT json_group_array(m ORDER BY o, a, b, c, rowid) FROM 外)
  UNION ALL SELECT '禁止', (SELECT json_group_array(語 ORDER BY 群, 順) FROM 禁止の名 WHERE k = -1)
  -- 名前の頭で、CSS の変数(--)、Sass の変数($)、Less の変数(@)を見分ける
  UNION ALL SELECT '変数', (SELECT json_group_array(語 ORDER BY 順) FROM 変えた名 WHERE k = -1 AND 群 = 0 AND regexp('^(?:--|[$@])', 語))
  UNION ALL SELECT '読めない', coalesce((SELECT json_array(i, 結果) FROM 承認の外れ WHERE 結果 <> '違う'), (SELECT json_array(i) FROM 書いた外れ WHERE 文 IS NULL));
