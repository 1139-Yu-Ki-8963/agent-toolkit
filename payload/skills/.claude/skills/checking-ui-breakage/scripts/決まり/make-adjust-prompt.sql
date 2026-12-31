-- 調べて合わせるサブエージェントに渡す委任の指示文を、references/調べて合わせる.md の章のコードブロックの空欄に値を書き込んで作り、表示する。
-- 入力: tmp:=<一時フォルダ> skill:=<SKILL.md があるフォルダ> scan=<tmp>/target-scan.json target=<tmp>/target.json run=<tmp>/db-run.json 失敗=<tmp>/failure.json 記録=<tmp>/adjust-rounds.json
--       測る前の段からは called:=<呼んだ step> stopped:=<止まった理由>、測る段からは failure:=<失敗の 1 行目>。ユーザーが続け方を決めたときだけ user-way:=<続け方>
-- 書くもの: <一時フォルダ>/adjust-rounds.json(使った pendingTell を消す)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前='tmp') AS tmp, (SELECT 値 FROM 値 WHERE 名前='skill') AS skill,
  (SELECT 値 FROM 値 WHERE 名前='called') AS called0, (SELECT 値 FROM 値 WHERE 名前='stopped') AS stopped,
  (SELECT 値 FROM 値 WHERE 名前='failure') AS failure, (SELECT 値 FROM 値 WHERE 名前='user-way') AS userway;
-- 「step 」を付けて渡されても、番号だけで比べる
CREATE VIEW 呼び AS SELECT CASE WHEN COALESCE(called0, '')='' THEN NULL WHEN called0 GLOB 'step*' THEN json_extract(分ける(called0, '^step\s*'), '$[1]') ELSE called0 END AS called FROM 引数;
CREATE VIEW 道 AS SELECT replace(解く(tmp), char(92), '/') AS T, replace(解く(skill), char(92), '/') AS S, replace(解く('.'), char(92), '/') AS W, tmp, 解く(tmp) AS 一時 FROM 引数;
CREATE VIEW 中身 AS SELECT
  (SELECT 中身 FROM ファイル WHERE 名前='scan') AS scan, (SELECT 中身 FROM ファイル WHERE 名前='target') AS target,
  (SELECT 中身 FROM ファイル WHERE 名前='run') AS run, (SELECT 中身 FROM ファイル WHERE 名前='失敗') AS fail,
  (SELECT 中身 FROM ファイル WHERE 名前='記録') AS 記録;
CREATE VIEW 状態 AS SELECT COALESCE(記録, '{"rounds":[],"notesMissed":false,"pendingTell":null}') AS st FROM 中身;
CREATE VIEW 段 AS SELECT (SELECT called FROM 呼び) IS '3-2' AS 読む段;
CREATE VIEW 一式 AS SELECT
  CASE WHEN 読む段 THEN CASE WHEN COALESCE(json_extract(scan, '$.kit.items.dir'), '')<>'' THEN replace(解く(json_extract(scan, '$.kit.items.dir')), char(92), '/') ELSE 'なし' END
       ELSE CASE WHEN COALESCE(json_extract(target, '$.kitDir'), '')<>'' THEN replace(解く(json_extract(target, '$.kitDir')), char(92), '/') ELSE 'なし' END END AS kitDir,
  CASE WHEN 読む段 THEN json_extract(scan, '$.kit.items.layout') ELSE json_extract(target, '$.kitLayout') END AS layout
  FROM 段, 中身;
CREATE VIEW 指示の文書 AS SELECT 全文(つなぐ(S, 'references/調べて合わせる.md')) AS md FROM 道;
CREATE VIEW 文書の行 AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS v FROM 指示の文書, json_each(分ける(md, '\n')) j;
CREATE VIEW 章 AS SELECT t.title, h.i AS h, (SELECT MIN(i) FROM 文書の行 o WHERE o.i>h.i AND o.v='```text') AS 開き
  FROM (SELECT '委任の指示文' AS title UNION ALL SELECT '測る前の委任の指示文' UNION ALL SELECT '古い方法') t
  LEFT JOIN 文書の行 h ON h.i=(SELECT MIN(i) FROM 文書の行 m WHERE m.v='## ' || t.title);
CREATE VIEW 塊 AS SELECT title, h, 開き, (SELECT MIN(i) FROM 文書の行 c WHERE c.i>開き AND c.v='```') AS 閉じ FROM 章;
CREATE VIEW 使う章 AS SELECT CASE WHEN (SELECT called FROM 呼び) IS NULL THEN '委任の指示文' ELSE '測る前の委任の指示文' END AS title;
CREATE VIEW 古い文 AS SELECT (SELECT group_concat(d.v, char(10) ORDER BY d.i) FROM 文書の行 d WHERE d.i>b.開き AND d.i<b.閉じ) AS 文 FROM 塊 b WHERE title='古い方法';
-- 親の AI から伝えること。ユーザーが決めた続け方、記録の外れ(pendingTell)、親の確かめで外れたことの順に選ぶ
CREATE VIEW 伝える元 AS SELECT CASE
  WHEN userway IS NOT NULL THEN 'ユーザーが決めた続け方: ' || userway
  WHEN COALESCE(json_extract(st, '$.pendingTell'), '') NOT IN ('', 0) THEN json_extract(st, '$.pendingTell')
  WHEN (SELECT json_extract(r.value, '$.result') FROM json_each(st, '$.rounds') r WHERE json_extract(r.value, '$.called')=(SELECT called FROM 呼び) ORDER BY CAST(r.key AS INTEGER) DESC LIMIT 1)='合格'
    THEN '親の確かめで外れた: ' || stopped
  ELSE 'なし' END AS tell FROM 引数, 状態;
CREATE VIEW 伝える AS SELECT CASE WHEN layout='前の形' THEN CASE WHEN tell='なし' THEN (SELECT 文 FROM 古い文) ELSE tell || ' ' || (SELECT 文 FROM 古い文) END ELSE tell END AS tell FROM 伝える元, 一式;
CREATE VIEW コマンド AS SELECT
  '作業フォルダで node "' || S || '/scripts/make-db-tests.js" --tmp "' || T || '" --kit "' || kitDir || '"' AS build,
  json_extract(run, '$.cwd') || ' で ' || json_extract(run, '$.normalRow') AS normal,
  '作業フォルダで node "' || S || '/scripts/make-db-tests.js" --plan-only --tmp "' || T || '" --kit "' || kitDir || '"' AS plan,
  '作業フォルダで node "' || S || '/scripts/read-target.js" --decide --tmp "' || T || '"' AS 読む
  FROM 道, 一式, 中身;
CREATE VIEW 確かめるコマンド AS SELECT CASE (SELECT called FROM 呼び)
  WHEN '3-2' THEN 読む WHEN '4-2' THEN build WHEN '4-4' THEN build || '、' || normal WHEN '4-9' THEN build || '、' || normal || '、' || plan END AS 文 FROM コマンド;
CREATE VIEW 値の組 AS
  SELECT '一時フォルダのパス' AS 名, T AS 値 FROM 道
  UNION ALL SELECT '準備の一式のフォルダのパス', kitDir FROM 一式
  UNION ALL SELECT '親の AI から伝えること', tell FROM 伝える
  UNION ALL SELECT 'adapter-notes.json の有無', CASE WHEN 在るか(つなぐ(一時, 'adapter-notes.json')) THEN 'ある' ELSE 'ない' END FROM 道
  UNION ALL SELECT v.名, v.値 FROM (
    SELECT '作業フォルダのパス' AS 名, (SELECT W FROM 道) AS 値 UNION ALL SELECT '呼んだ step', (SELECT called FROM 呼び)
    UNION ALL SELECT '止まった理由', (SELECT stopped FROM 引数) UNION ALL SELECT '確かめるコマンド', (SELECT 文 FROM 確かめるコマンド)) v
    WHERE (SELECT called FROM 呼び) IS NOT NULL
  UNION ALL SELECT v.名, v.値 FROM (
    SELECT 'コマンドを実行するフォルダ' AS 名, COALESCE((SELECT json_extract(run, '$.cwd') FROM 中身), 'undefined') AS 値
    UNION ALL SELECT '測るテストのコマンド', COALESCE((SELECT json_extract(run, '$.measure') FROM 中身), 'undefined')
    UNION ALL SELECT '調べるテストのコマンド', COALESCE((SELECT json_extract(run, '$.probe') FROM 中身), 'undefined')
    UNION ALL SELECT '雛形と同じかを確かめるコマンド', (SELECT 'node "' || S || '/scripts/make-db-tests.js" --verify --tmp "' || T || '" --kit "' || kitDir || '"' FROM 道, 一式)
    UNION ALL SELECT '合わせたあとの結果を確かめるコマンド', (SELECT 'node "' || S || '/../共通/scripts/shared/書き出す.mjs" 決まり/adjust-check-result.sql tmp:="' || T || '"' FROM 道)
    UNION ALL SELECT '測るテストの失敗の 1 行目', (SELECT failure FROM 引数)
    UNION ALL SELECT 'failure.json の有無', (SELECT CASE WHEN 在るか(つなぐ(一時, 'failure.json')) THEN 'ある(失敗の種類 ' || COALESCE((SELECT json_extract(fail, '$.tag') FROM 中身), 'undefined') || ')' ELSE 'ない' END FROM 道)
    UNION ALL SELECT 'probe.json の有無', (SELECT CASE WHEN 在るか(つなぐ(一時, 'probe.json')) THEN 'ある' ELSE 'ない' END FROM 道)
    UNION ALL SELECT 'adjust.json の有無', (SELECT CASE WHEN 在るか(つなぐ(一時, 'adjust.json')) THEN 'ある' ELSE 'ない' END FROM 道)) v
    WHERE (SELECT called FROM 呼び) IS NULL;
-- 空欄は「状況:」の行から次の空行までの山かっこの名前。1 行を 1 回で分けて組み立て、値の中の山かっこは置き換えない
CREATE VIEW 本文の行 AS SELECT d.i - b.開き - 1 AS n, d.v FROM 塊 b JOIN 文書の行 d ON d.i>b.開き AND d.i<b.閉じ WHERE b.title=(SELECT title FROM 使う章);
CREATE VIEW 状況 AS SELECT MIN(n) AS s FROM 本文の行 WHERE v='状況:';
CREATE VIEW 状況の終わり AS SELECT COALESCE((SELECT MIN(n) FROM 本文の行, 状況 WHERE n>s AND 刈る(v)=''), 1000000) AS e;
CREATE VIEW 埋めた行 AS SELECT n, CASE WHEN n>(SELECT s FROM 状況) AND n<(SELECT e FROM 状況の終わり)
  THEN (SELECT group_concat(CASE WHEN p.key%2=0 THEN p.value WHEN EXISTS(SELECT 1 FROM 値の組 w WHERE w.名=p.value) THEN (SELECT w.値 FROM 値の組 w WHERE w.名=p.value) ELSE '<' || p.value || '>' END, '' ORDER BY p.key) FROM json_each(分ける(v, '<([^<>\n]+)>')) p)
  ELSE v END AS v FROM 本文の行;
CREATE VIEW 中止 AS
  SELECT 1 AS 順, 'make-adjust-prompt の呼び出しの形が違う(' || 名前 || ')' AS 理由, 'SKILL.md の step のコマンドの形で実行し直す。' AS 次 FROM 値 WHERE (名前 = '余り' OR 名前 NOT GLOB '*[^-A-Za-z0-9_]*') AND 名前 NOT IN ('tmp','skill','called','stopped','failure','user-way','scanのパス','targetのパス','runのパス','失敗のパス','記録のパス','scanの誤り','targetの誤り','runの誤り','失敗の誤り','記録の誤り')
  UNION ALL SELECT 2, 'make-adjust-prompt に tmp がない', 'SKILL.md の step のコマンドの形で実行し直す。' FROM 引数 WHERE COALESCE(tmp, '')='' OR COALESCE(skill, '')=''
  UNION ALL SELECT 3, 'called には stopped が要る', 'SKILL.md の step のコマンドの形で実行し直す。' FROM 引数, 呼び WHERE called IS NOT NULL AND stopped IS NULL
  UNION ALL SELECT 4, '測る段から呼ぶときは failure が要る', 'SKILL.md の step のコマンドの形で実行し直す。' FROM 引数, 呼び WHERE called IS NULL AND failure IS NULL
  UNION ALL SELECT 5, '調べて合わせる委任の指示文を作れない(references/調べて合わせる.md を読めない)', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 指示の文書 WHERE md IS NULL
  -- 読むファイルが読めないときは、そのファイルの名前と読み取りの失敗を理由にする
  UNION ALL SELECT 6, f.file || ' を読めない(' || COALESCE((SELECT 値 FROM 値 WHERE 名前=f.名 || 'の誤り'), '引数がない') || ')', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'
    FROM (SELECT '記録' AS 名, 'adjust-rounds.json' AS file, (SELECT 在るか(つなぐ(一時, 'adjust-rounds.json')) FROM 道) AS 要る
      UNION ALL SELECT 'scan', 'target-scan.json', (SELECT 読む段 FROM 段)
      UNION ALL SELECT 'target', 'target.json', NOT (SELECT 読む段 FROM 段)
      UNION ALL SELECT 'run', 'db-run.json', COALESCE((SELECT called FROM 呼び), 'm') IN ('m', '4-4', '4-9')
      UNION ALL SELECT '失敗', 'failure.json', (SELECT called FROM 呼び) IS NULL AND (SELECT 在るか(つなぐ(一時, 'failure.json')) FROM 道)) f
    WHERE f.要る AND NOT EXISTS(SELECT 1 FROM ファイル x WHERE x.名前=f.名)
  UNION ALL SELECT 7, '測る前に呼んだ step が 3-2、4-2、4-4、4-9 のどれでもない(' || called || ')', '標準エラーの理由を確かめてから、もう一度実行する。' FROM 呼び WHERE called IS NOT NULL AND called NOT IN ('3-2', '4-2', '4-4', '4-9')
  UNION ALL SELECT 8, 'references/調べて合わせる.md に「' || b.title || '」の章がない', 'スキルを入れ直してから、もう一度実行する。' FROM 塊 b, 一式 WHERE b.h IS NULL AND (b.title=(SELECT title FROM 使う章) OR (b.title='古い方法' AND layout='前の形'))
  UNION ALL SELECT 9, 'references/調べて合わせる.md の「' || b.title || '」の章にコードブロックがない', 'スキルを入れ直してから、もう一度実行する。' FROM 塊 b, 一式 WHERE b.h IS NOT NULL AND (b.開き IS NULL OR b.閉じ IS NULL) AND (b.title=(SELECT title FROM 使う章) OR (b.title='古い方法' AND layout='前の形'));
CREATE VIEW 問題 AS SELECT '引数' AS 場所, 理由, 次 AS 直し方, 2 AS 終了 FROM 中止 ORDER BY 順;
CREATE VIEW 出す物 AS
  SELECT '書く' AS 名前, json_array(json_object('先', つなぐ(tmp, 'adjust-rounds.json'), 'json', json(json_set(st, '$.pendingTell', json('null'))))) AS 中身 FROM 道, 状態
  UNION ALL SELECT '表示', json_array(group_concat(v, char(10) ORDER BY n)) FROM 埋めた行
  UNION ALL SELECT '書けない', json_object('理由', '調べて合わせる委任の指示文を作れない({先} を書けない)', '次', '標準エラーの理由を確かめてから、もう一度実行する。');
