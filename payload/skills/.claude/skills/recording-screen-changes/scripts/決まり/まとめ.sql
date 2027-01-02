-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-written.sql
-- 画面の記録.mjs の record-screens が書いた 出力.json と、前の記録.json か 結果.json とレポートがあり、形のファイルに合うかを確かめて、後の step が使う値を出す
-- 引数: 一時:=<一時フォルダ>
-- 終了コード: 0 は合う。2 は引数の誤り。5 はファイルがないか、形に合わない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前='一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前='スキルのフォルダ') AS 根;
CREATE VIEW 出力元 AS SELECT 道, 読み解く(全文(道)) AS j FROM (SELECT 道(一時, '出力.json') AS 道 FROM 引数 WHERE COALESCE(一時,'')<>'');
CREATE VIEW 値の組 AS SELECT j->>'$.アプリのリポジトリ' AS アプリ, j->>'$.証跡のフォルダ' AS 証跡, j->>'$.後のフォルダ' AS 後 FROM 出力元 WHERE j IS NOT NULL;
-- 順に確かめる形(順, 形の名前, ファイル)
CREATE VIEW 確かめる形 AS
  SELECT 1 AS 順, '出力' AS 形, 道 AS 道 FROM 出力元
  UNION ALL SELECT 2, '結果', 道(後, '結果.json') FROM 値の組 WHERE COALESCE(後,'')<>''
  UNION ALL SELECT 4, '前の記録', 道(証跡, '前の記録.json') FROM 値の組 WHERE COALESCE(後,'')='';
CREATE VIEW 外れ AS SELECT 順, 道, 形の外れ(道(根, 'references/' || 形 || '.schema.json'), 道) AS r FROM 確かめる形, 引数;
CREATE VIEW 問題順 AS
  SELECT 0 AS 順, '引数' AS 場所, '引数の一時フォルダがない' AS 理由, 'node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-written.sql 一時:="<一時フォルダ>" の形で実行する' AS 直し方, 2 AS 終了 FROM 引数 WHERE COALESCE(一時,'')=''
  UNION ALL SELECT 0.5, 道, '出力の値(' || 道 || ')を読めない', 道 || ' があり、JSON として正しいかを確かめてから、もう一度実行する', 5 FROM 出力元 WHERE j IS NULL
  UNION ALL SELECT 順, 道, 道 || ' が形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')) || ')', 道 || ' の外れの欄を直してから、もう一度実行する', 5 FROM 外れ WHERE r->>'$.code'<>0 AND EXISTS(SELECT 1 FROM 出力元 WHERE j IS NOT NULL)
  UNION ALL SELECT 3, 'レポート', 'レポートがない', 'step 3-1 からやり直す', 5 FROM 値の組 WHERE COALESCE(後,'')<>'' AND NOT 在るか(道(後, '作業の前後のレポート.html'));
CREATE VIEW 問題 AS SELECT 場所, 理由, 直し方, 終了 FROM 問題順 ORDER BY 順;
CREATE VIEW 出す物 AS SELECT '表示' AS 名前, json_array(CAST(json_object('アプリのリポジトリ', アプリ, '証跡のフォルダ', 証跡, '後のフォルダ', COALESCE(後, 証跡 || '/後なし')) AS TEXT) || '') AS 中身 FROM 値の組;
-- ■ render-report.sql
-- shared/HTMLを作る.mjs が、結果.json(表 入力)から assets/レポート.html に入れる値を取り出す。写真(パス) は、証跡のフォルダの画像を data URL にする
CREATE TABLE 写 AS SELECT f.value AS f, min(s.key * 1000000 + w.key * 10 + k.o) AS o
  FROM 入力, json_each(入力.j, '$.画面') s, json_each(s.value, '$.幅ごと') w,
    (SELECT 1 AS o, '$.前の写真' AS p UNION ALL SELECT 2, '$.後の写真' UNION ALL SELECT 3, '$.違う所') k, json_each(w.value, k.p) f
  WHERE ifnull(f.value, '') <> '' GROUP BY f.value;
CREATE TABLE 組 AS SELECT g.key AS i, g.value AS j FROM 入力, json_each(入力.j, '$.撮った画面にない修正') g;
CREATE VIEW 修正 AS SELECT 組.i, f.key AS n, CASE WHEN f.type = 'text' THEN json_object('plain', 1, 'text', f.value)
  ELSE json_object('plain', 0, 'no', f.value ->> '$.番号', 'text', f.value ->> '$.文',
    'files', ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(f.value, '$.ファイル')), '')) END AS o
  FROM 組, json_each(組.j, '$.修正') f;
CREATE VIEW 出力 AS SELECT json_object(
  'before', j ->> '$.前の日時', 'after', j ->> '$.後の日時', 'stale', j ->> '$.反映されていない疑い',
  'changed', (SELECT count(*) FROM json_each(j, '$.画面') WHERE value ->> '$.結果' = '変わった'),
  'unknown', (SELECT count(*) FROM json_each(j, '$.画面') WHERE value ->> '$.結果' = '比べられない'),
  'same', (SELECT count(*) FROM json_each(j, '$.画面') WHERE value ->> '$.結果' = '変わらない'),
  'unplaced', CASE WHEN EXISTS (SELECT 1 FROM 組) THEN json_object('count', (SELECT count(*) FROM 修正),
    'groups', json((SELECT json_group_array(json_object('noPath', json_type(組.j, '$.パス') = 'null', 'path', 組.j ->> '$.パス',
      'fixes', json((SELECT json_group_array(json(o) ORDER BY n) FROM 修正 WHERE 修正.i = 組.i))) ORDER BY 組.i) FROM 組))) END,
  'images', json((SELECT json_group_object(f, 写真(f) ORDER BY o) FROM 写))
) AS json FROM 入力;
-- ■ show-lines.sql
-- 一時フォルダの 出力.json の表示の行をそのまま出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-lines.sql" フォルダ:=<一時フォルダ>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir;
CREATE VIEW 出力 AS SELECT 読み解く(全文(rtrim(dir, '/') || '/出力.json')) AS j FROM v WHERE dir <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の一時フォルダがない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-lines.sql" フォルダ:="<一時フォルダ>" の形で実行する', 2 FROM v WHERE ifnull(dir, '') = ''
  UNION ALL SELECT dir, '出力.json を読めない', 'step 3-1 からやり直す', 5 FROM v WHERE dir <> '' AND NOT EXISTS(SELECT 1 FROM 出力 WHERE json_type(j, '$."表示の行"') = 'array');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_extract(j, '$."表示の行"') FROM 出力;
-- ■ 仕組みの確かめ.sql
-- アプリのリポジトリの e2e/ に、E2E テストを実行する仕組み(lib/run-e2e.mjs、e2e.config.ts、node_modules)があるかを確かめる。画面の記録.mjs の record-screens が、撮る前に使い、はじめの外れの 1 件を中止の理由にする
-- 引数: e2e:=<アプリのリポジトリの e2e のフォルダ>
-- 終了コード: 0 は 3 つともある。5 は、どれかがない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('e2e');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道(v.値, k.value), 道(v.値, k.value) || ' がない(e2e/ の仕組みがない)', 'E2E テストを実行する仕組みを作ってから、もう一度実行する', 5
  FROM 値 v, json_each('["lib/run-e2e.mjs","e2e.config.ts","node_modules"]') k WHERE v.名前 = 'e2e' AND NOT 在るか(道(v.値, k.value)) ORDER BY k.key;
-- ■ 依頼の確かめ.sql
-- 画面の記録.mjs の record-screens が受け取る依頼の JSON の、値の決まりを確かめる。はじめの外れの 1 件を、画面の記録.mjs が中止の理由にする
-- 引数: 依頼=<依頼の JSON のパス>(アプリのリポジトリは、--repo のフォルダで補ったあとの値)
--       区切り:=<道の区切りの字>(Windows の絶対パスを見分けるため)
-- 終了コード: 0 は合う。2 は、依頼の JSON の値が決まりに合わない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('依頼'), ('区切り');
CREATE VIEW 元 AS SELECT 中身 AS j, CASE WHEN json_type(中身, '$.動作')='text' THEN 中身->>'$.動作' END AS 動作 FROM ファイル WHERE 名前='依頼';
-- 欄の道が決まっている字の欄。良い は、空白でない字を持つとき 1
CREATE VIEW 字の欄 AS SELECT k.value AS 欄, json_type(j, k.value) AS 型, json_type(j, k.value) IS 'text' AND NOT 空か(j->>k.value) AS 良い, substr(j->>k.value, 1, 1)='/' OR ((SELECT 値 FROM 値 WHERE 名前='区切り')='\' AND (j->>k.value) REGEXP '^(?:[A-Za-z]:)?[\\/]') AS 絶対
  FROM 元, json_each('["$.アプリのリポジトリ","$.証跡のフォルダ"]') k;
CREATE VIEW 画面の行 AS SELECT s.key AS n, CASE WHEN s.type='object' THEN s.value ELSE '{}' END AS v FROM 元, json_each(j, '$.画面') s WHERE json_type(j, '$.画面')='array';
-- 修正は、文か、番号とファイルを持つ形({"番号","文","ファイル"})のどちらか
CREATE VIEW 修正の行 AS
  SELECT '修正の一覧' AS 欄, f.type AS 型, f.value AS v FROM 元, json_each(j, '$.修正の一覧') m, json_each(CASE WHEN m.type='object' THEN m.value ELSE '{}' END, '$.修正') f
  UNION ALL SELECT '画面が決まらない修正', f.type, f.value FROM 元, json_each(j, '$.画面が決まらない修正') f;
CREATE VIEW 悪い修正 AS SELECT 欄 FROM 修正の行 WHERE CASE 型
  WHEN 'text' THEN 空か(v)
  WHEN 'object' THEN NOT (ifnull(json_type(v, '$.番号'), '') IN ('integer', 'real') AND v->>'$.番号' > 0 AND round(v->>'$.番号') = v->>'$.番号'
    AND json_type(v, '$.文') IS 'text' AND NOT 空か(v->>'$.文') AND json_type(v, '$.ファイル') IS 'array'
    AND NOT EXISTS (SELECT 1 FROM json_each(v, '$.ファイル') x WHERE x.type<>'text' OR 空か(x.value)))
  ELSE 1 END;
CREATE VIEW 外れ(順, 小順, 種, 文) AS
  SELECT 1, 0, 0, '動作は「前」か「後」' FROM 元 WHERE ifnull(動作, '') NOT IN ('前', '後')
  UNION ALL SELECT 2, 0, 0, 'アプリのリポジトリは絶対パス' FROM 元, 字の欄 WHERE 動作='前' AND 欄='$.アプリのリポジトリ' AND NOT (良い AND 絶対)
  UNION ALL SELECT 3, 0, 0, '画面は 1 件以上の配列' FROM 元 WHERE 動作='前' AND NOT EXISTS (SELECT 1 FROM 画面の行)
  UNION ALL SELECT 4, n, 1, '画面のパスは / で始まるアプリの中のパス' FROM 元, 画面の行 WHERE 動作='前' AND NOT (json_type(v, '$.パス') IS 'text' AND substr(v->>'$.パス', 1, 1)='/' AND substr(v->>'$.パス', 1, 2)<>'//')
  UNION ALL SELECT 4, n, 2, '画面のパス ' || (v->>'$.パス') || ' が 2 回ある' FROM 元, 画面の行 a WHERE 動作='前' AND EXISTS (SELECT 1 FROM 画面の行 b WHERE b.n<a.n AND b.v->>'$.パス' = a.v->>'$.パス')
  UNION ALL SELECT 4, n, 3, '利用者の候補は文字列の配列' FROM 元, 画面の行 WHERE 動作='前' AND json_type(v, '$.利用者の候補') IS NOT NULL
    AND (json_type(v, '$.利用者の候補')<>'array' OR EXISTS (SELECT 1 FROM json_each(v, '$.利用者の候補') x WHERE x.type<>'text' OR 空か(x.value)))
  UNION ALL SELECT 5, 0, 0, '証跡のフォルダは絶対パス' FROM 元, 字の欄 WHERE 動作='後' AND 欄='$.証跡のフォルダ' AND 型 IS NOT NULL AND NOT (良い AND 絶対)
  UNION ALL SELECT 6, 0, 0, '修正の一覧は {"パス","修正":[文か {"番号","文","ファイル"}]} の配列' FROM 元 WHERE 動作='後' AND json_type(j, '$.修正の一覧') IS NOT NULL
    AND (json_type(j, '$.修正の一覧')<>'array' OR EXISTS (SELECT 1 FROM 悪い修正 WHERE 欄='修正の一覧')
      OR EXISTS (SELECT 1 FROM json_each(j, '$.修正の一覧') m WHERE CASE m.type WHEN 'object' THEN json_type(m.value, '$.パス') IS NOT 'text' OR 空か(m.value->>'$.パス') OR json_type(m.value, '$.修正') IS NOT 'array' ELSE 1 END))
  UNION ALL SELECT 7, 0, 0, '画面が決まらない修正は、文か {"番号","文","ファイル"} の配列' FROM 元 WHERE 動作='後' AND json_type(j, '$.画面が決まらない修正') IS NOT NULL
    AND (json_type(j, '$.画面が決まらない修正')<>'array' OR EXISTS (SELECT 1 FROM 悪い修正 WHERE 欄='画面が決まらない修正'));
CREATE VIEW 問題 AS SELECT '依頼の JSON' AS 場所, '依頼の JSON の形が違う(' || 文 || ')' AS 理由, '依頼の JSON を直してから、もう一度実行する' AS 直し方, 2 AS 終了 FROM 外れ ORDER BY 順, 小順, 種;
-- ■ 幅の比べ.sql
-- 作業の前後の写真の、幅 1 つ分の理由と結果を決める。画面の記録.mjs の after が使う
-- 引数: 幅:=<幅 1 つ分の事実。比べる前は 前、後(撮れないときは null)、開けない理由。比べたあとは 比べ。字は JSON の字の中身の書き方で渡す>
-- 終了コード: 0 は決めた。出す物の 答え は { 理由, 結果 }。理由 がなければ null、比べる前の 結果 は null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('幅');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '幅';
CREATE VIEW 比べる前 AS SELECT nullif(concat_ws('。',
  CASE
    WHEN j ->> '$."前"."状態"' = '開けない' THEN '作業の前は開けなかった(' || (j ->> '$."前"."理由"') || ')'
    WHEN NOT j ->> '$."前"."写真がある"' THEN '前の写真がない'
  END,
  CASE WHEN j ->> '$."前"."写真がある"' AND j ->> '$."前"."今のハッシュ"' IS NOT j ->> '$."前"."記録のハッシュ"' THEN '前の写真が記録と違う' END,
  CASE WHEN j ->> '$."前"."写真がある"' AND NOT j ->> '$."前"."安定"' THEN '作業の前の写真が安定しない' END,
  CASE WHEN j ->> '$."後"' IS NULL THEN '作業の後は開けない(' || (j ->> '$."開けない理由"') || ')' END,
  CASE WHEN NOT j ->> '$."後"."安定"' THEN '作業の後の写真が安定しない' END,
  '作業の前と環境(' || (SELECT group_concat(k.value, '、' ORDER BY k.key)
    FROM json_each('["platform","browserVersion","devicePixelRatio","locale","timezone"]') k
    WHERE j ->> '$."後"' IS NOT NULL
      AND j ->> ('$."後"."前の環境"."' || k.value || '"') IS NOT j ->> ('$."後"."後の環境"."' || k.value || '"')) || ')が違う'
), '') AS 理由 FROM 元;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', (SELECT CASE
  WHEN j ->> '$."比べ"' IS NULL THEN json_object('理由', (SELECT 理由 FROM 比べる前), '結果', NULL)
  ELSE json_object(
    '理由', CASE WHEN j ->> '$."比べ"."前の高さ"' IS NOT j ->> '$."比べ"."後の高さ"'
      THEN 'ページの高さが ' || (j ->> '$."比べ"."前の高さ"') || 'px から ' || (j ->> '$."比べ"."後の高さ"') || 'px に変わった' END,
    '結果', CASE WHEN j ->> '$."比べ"."変わった"' THEN '変わった' ELSE '変わらない' END)
  END FROM 元);
-- ■ 画面の判定.sql
-- 画面の状態、理由の文、中止、結果の決まり。画面の記録.mjs が、問 で 1 つを選んで使う。ブラウザとファイルで調べた事実は、呼ぶ側が渡す
-- 引数: 画面:=<{ 問, 問ごとの事実 }>。問は パッケージ、前の証跡、起動、開き、状態、結果、当たらない、疑い、比べ、初めの理由、幅の安定、読み、利用者の部品、開けた、隠すセレクタ。開けた と 隠すセレクタ は、assets/capture.e2e.ts が撮影の中で使う
-- 終了コード: 0 は決めた。出す物の 答え は問ごとの値。127 はパッケージがない(本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く)。5 は中止(作業の前の証跡がない、e2e が動かない、1 つの画面も開けない、JSON のファイルを読めない、利用者の部品を読み込めない)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('画面');
CREATE VIEW 元 AS SELECT 中身 AS j, 中身 ->> '$."問"' AS 問 FROM ファイル WHERE 名前 = '画面';

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'パッケージ', (j ->> '$."置き場"') || ' に pixelmatch と pngjs がない', 'step 1-2 へ進む(前提ツールを入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)', 127
    FROM 元 WHERE 問 = 'パッケージ' AND NOT (j ->> '$."pixelmatch"' AND j ->> '$."pngjs"')
  UNION ALL SELECT '証跡', (j ->> '$."置き場"') || ' に作業の前の証跡がない', '作業の前を撮ってから、画面を直し、もう一度実行する', 5
    FROM 元 WHERE 問 = '前の証跡' AND j ->> '$."件"' = 0
  UNION ALL SELECT '読み', (j ->> '$."呼び名"') || '(' || (j ->> '$."道"') || ')を読めない', (j ->> '$."道"') || ' があり、JSON として正しいかを確かめてから、もう一度実行する', 5
    FROM 元 WHERE 問 = '読み' AND NOT j ->> '$."読めた"'
  UNION ALL SELECT '利用者の部品', (j ->> '$."道"') || ' を読み込めない', 'e2e/ の利用者の部品が動くかを確かめてから、もう一度実行する', 5
    FROM 元 WHERE 問 = '利用者の部品' AND NOT j ->> '$."読み込めた"'
  UNION ALL SELECT '起動', 'e2e の実行が、1 つの画面の結果も書かずに終わった', 'e2e/ の準備の確かめが通るかを確かめる。サンドボックスがブラウザの起動かサーバーの待ち受けを止めたときは、サンドボックスの外で実行する', 5
    FROM 元 WHERE 問 = '起動' AND NOT j ->> '$."動いた"'
  UNION ALL SELECT '画面', '1 つの画面も開けなかった(' || ifnull((SELECT group_concat((s.value ->> '$."パス"') || ': ' || (s.value ->> '$."理由"'), '、' ORDER BY s.key) FROM json_each(j, '$."画面"') s), '') || ')',
      '画面のパス、利用者、アプリの起動を確かめてから、もう一度実行する', 5
    FROM 元 WHERE 問 = '起動' AND j ->> '$."動いた"' AND json_type(j, '$."画面"') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(j, '$."画面"') s WHERE s.value ->> '$."開けた"');

-- 開き: 幅 1 つ分の 2 回の撮影。理由は、開けなかった最初の回の理由。比べる は、2 回とも安定し、写真の中身が違うとき
CREATE VIEW 回 AS SELECT r.key AS n, r.value AS v, j ->> '$."利用者"' AS 利用者 FROM 元, json_each(j, '$."回"') r WHERE 問 = '開き';
CREATE VIEW 開けない回 AS SELECT CASE
    WHEN v ->> '$."閉じた理由"' IS NOT NULL THEN v ->> '$."閉じた理由"'
    WHEN NOT v ->> '$."結果なし"' THEN '開くときに失敗した(' || (v ->> '$."誤り"') || ')'
    WHEN 利用者 = 'なし' THEN 'テストが動かなかった'
    ELSE '利用者 ' || 利用者 || ' でログインできないか、テストが動かなかった'
  END AS 理由 FROM 回 WHERE NOT v ->> '$."開けた"' OR v ->> '$."閉じた理由"' IS NOT NULL ORDER BY n LIMIT 1;

-- 修正のある画面。パスは、型まで同じときに同じとするため、呼ぶ側が JSON の字にして渡す
CREATE VIEW 画面のパス AS SELECT s.value ->> '$."パス"' AS パス, s.value ->> '$."結果"' AS 結果 FROM 元, json_each(j, '$."画面"') s WHERE 問 IN ('当たらない', '疑い');
CREATE VIEW 修正 AS SELECT f.key AS n, f.value ->> '$."パス"' AS パス, f.value ->> '$."件"' AS 件 FROM 元, json_each(j, '$."修正"') f WHERE 問 IN ('当たらない', '疑い');

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE 問
  WHEN '開き' THEN json_object(
    '動いた', json(CASE WHEN EXISTS (SELECT 1 FROM 回 WHERE NOT v ->> '$."結果なし"') THEN 'true' ELSE 'false' END),
    '理由', (SELECT 理由 FROM 開けない回),
    -- 安定の回: 2 回とも安定なら後の回、そうでなければ安定でない最初の回。呼ぶ側は、その回の値をそのまま使う
    '安定の回', ifnull((SELECT min(n) FROM 回 WHERE NOT v ->> '$."安定"'), 1),
    '比べる', json(CASE WHEN NOT EXISTS (SELECT 1 FROM 開けない回) AND NOT EXISTS (SELECT 1 FROM 回 WHERE NOT v ->> '$."安定"')
      AND (SELECT v ->> '$."ハッシュ"' FROM 回 WHERE n = 0) IS NOT (SELECT v ->> '$."ハッシュ"' FROM 回 WHERE n = 1) THEN 'true' ELSE 'false' END))
  WHEN '状態' THEN CASE
    WHEN json_type(j, '$."幅ごと"') IS NOT 'array' THEN json_object('状態', '開けない', '理由', j ->> '$."理由"')
    WHEN NOT EXISTS (SELECT 1 FROM json_each(j, '$."幅ごと"') w WHERE NOT w.value ->> '$."安定"') THEN json_object('状態', '撮れた', '理由', NULL)
    ELSE json_object('状態', '安定しない', '理由', '2 回開いて撮った写真が違う(幅 ' ||
      (SELECT group_concat(w.value ->> '$."幅"', '、' ORDER BY w.key) FROM json_each(j, '$."幅ごと"') w WHERE NOT w.value ->> '$."安定"') || ')')
    END
  WHEN '結果' THEN json_quote(CASE
    WHEN EXISTS (SELECT 1 FROM json_each(j, '$."幅ごと"') WHERE value = '変わった') THEN '変わった'
    WHEN EXISTS (SELECT 1 FROM json_each(j, '$."幅ごと"') WHERE value = '比べられない') THEN '比べられない'
    ELSE '変わらない' END)
  -- 撮った画面のどれにも当たらない修正の番号と、パスの決まらない修正を加えるか
  WHEN '当たらない' THEN json_object(
    '残す', json((SELECT json_group_array(n ORDER BY n) FROM 修正 m WHERE 件 > 0 AND NOT EXISTS (SELECT 1 FROM 画面のパス s WHERE s.パス = m.パス))),
    '決まらない', json(CASE WHEN j ->> '$."決まらない"' THEN 'true' ELSE 'false' END))
  -- 撮った画面の修正も、画面が決まらない修正も 1 件もないときは、変わらなくても疑わない
  WHEN '疑い' THEN json(CASE WHEN NOT (j ->> '$."指定あり"' AND NOT j ->> '$."決まらない"'
        AND NOT EXISTS (SELECT 1 FROM 修正 m WHERE 件 > 0 AND EXISTS (SELECT 1 FROM 画面のパス s WHERE s.パス = m.パス)))
      AND NOT EXISTS (SELECT 1 FROM 画面のパス WHERE 結果 = '変わった') AND EXISTS (SELECT 1 FROM 画面のパス WHERE 結果 = '変わらない') THEN 'true' ELSE 'false' END)
  -- 写真 2 枚は、違う画素があるか、大きさが違えば、変わった
  WHEN '比べ' THEN json(CASE WHEN j ->> '$."違う画素"' > 0 OR j ->> '$."前"[0]' <> j ->> '$."後"[0]' OR j ->> '$."前"[1]' <> j ->> '$."後"[1]' THEN 'true' ELSE 'false' END)
  -- 画面ごとの、開く前の理由。どれも開けないときは、開きの理由で置き換わる
  WHEN '初めの理由' THEN (SELECT json_group_array(CASE WHEN c.value THEN '開けない' ELSE '利用者の候補が e2e/ の利用者にいない' END ORDER BY c.key) FROM json_each(j, '$."候補の数"') c)
  -- 2 回の写真の中身が違う幅は、画素が変わっていなければ安定
  WHEN '幅の安定' THEN json(CASE WHEN j ->> '$."変わった"' THEN 'false' ELSE 'true' END)
  -- 開いた画面で写真を撮ってよいか。理由が null なら撮る。望みと今は、末尾の / を除いて decodeURI したパス。LIKE は ASCII の大文字と小文字を区別しない
  WHEN '開けた' THEN json_object('理由', CASE
    WHEN j ->> '$."今"' <> j ->> '$."望み"' AND NOT (j ->> '$."望み"' <> '/' AND substr(j ->> '$."今"', -length(j ->> '$."望み"')) = j ->> '$."望み"')
      THEN '別の画面(' || (j ->> '$."今"') || ')へ移った'
    WHEN j ->> '$."欄"' AND NOT EXISTS (SELECT 1 FROM json_each('["login","signin","sign-in","password","auth"]') k WHERE j ->> '$."望み"' LIKE '%' || k.value || '%')
      THEN 'ログインの画面が出た'
    WHEN EXISTS (SELECT 1 FROM json_each('["権限がありません","権限がない","アクセス権がありません","アクセスできません","アクセスが拒否","403 Forbidden","Access Denied","Permission Denied","not authorized"]') k WHERE j ->> '$."字"' LIKE '%' || k.value || '%')
      THEN '権限がない旨の画面が出た'
    END)
  -- 正しくないセレクタは、どこにも当たらないとして、止めずに外す
  WHEN '隠すセレクタ' THEN (SELECT json_group_array(s.value ->> '$."セレクタ"' ORDER BY s.key) FROM json_each(j, '$."セレクタ"') s WHERE s.value ->> '$."正"')
  ELSE 'null' END FROM 元;
-- ■ 部品の比べ.sql
-- 作業の前と後の部品の一覧を組にして、変わった、増えた、消えた、つられて変わったに分け、同じ変更をまとめる。画面の記録.mjs の pairParts と compareParts が使う
-- 引数: 部品:=<{ 前: [部品], 後: [部品] }。部品は { 種類, 名前あり, 名前, 道筋, 「目印」, 親, 箱, 場所, 丸め, 値: [[項目, 型, 字]] }。部品の番号は配列の順>
-- 終了コード: 0 は決めた。出す物の 答え は { 組: [[前の番号, 後の番号]], 一覧: [{ 種類, 変更: [[項目, 前, 後]], 場所: [[前の番号, 後の番号]] }], つられ: [後の番号] }
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('部品');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 部品(側 INTEGER, i INTEGER, 種類 TEXT, 名前あり INTEGER, 名前 TEXT, 道筋 TEXT, 親 INTEGER, 箱 INTEGER, x REAL, y REAL, w REAL, h REAL, 丸幅 TEXT, 丸高 TEXT, 丸左 TEXT, 丸上 TEXT, k1 TEXT, k2 TEXT, k3 TEXT, k4 TEXT, PRIMARY KEY(側, i)) WITHOUT ROWID;
INSERT INTO 部品 SELECT s.側, e.key, e.value->>'$.種類', e.value->>'$.名前あり', e.value->>'$.名前', e.value->>'$.道筋', e.value->>'$.親', e.value->>'$.箱',
    e.value->>'$.場所[0]', e.value->>'$.場所[1]', e.value->>'$.場所[2]', e.value->>'$.場所[3]', e.value->>'$.丸め[0]', e.value->>'$.丸め[1]', e.value->>'$.丸位置[0]', e.value->>'$.丸位置[1]',
    (e.value->>'$.種類') || '|' || (e.value->>'$.目印'),
    (e.value->>'$.種類') || '|' || (e.value->>'$.道筋') || '|' || (e.value->>'$.名前'),
    CASE WHEN e.value->>'$.名前あり' THEN (e.value->>'$.種類') || '|' || (e.value->>'$.名前') END,
    (e.value->>'$.種類') || '|' || (e.value->>'$.道筋')
  FROM ファイル f, (SELECT 0 AS 側, '$."前"' AS p UNION ALL SELECT 1, '$."後"') s, json_each(f.中身, s.p) e WHERE f.名前 = '部品';
CREATE TABLE 欄値(側 INTEGER, i INTEGER, n INTEGER, k TEXT, t TEXT, s TEXT, PRIMARY KEY(側, i, k)) WITHOUT ROWID;
INSERT INTO 欄値 SELECT s.側, e.key, v.key, v.value->>0, v.value->>1, v.value->>2
  FROM ファイル f, (SELECT 0 AS 側, '$."前"' AS p UNION ALL SELECT 1, '$."後"') s, json_each(f.中身, s.p) e, json_each(e.value, '$.値') v WHERE f.名前 = '部品';

-- 組: 確かな手掛かりから順に、同じ手掛かりを持つ残りの部品を、文書の順に組にする
CREATE TABLE 組(回 INTEGER, i INTEGER PRIMARY KEY, j INTEGER UNIQUE);
INSERT INTO 組 SELECT 1, a.i, b.i FROM
  (SELECT i, k1 AS k, row_number() OVER (PARTITION BY k1 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND k1 IS NOT NULL) a JOIN
  (SELECT i, k1 AS k, row_number() OVER (PARTITION BY k1 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND k1 IS NOT NULL) b USING (k, r);
INSERT INTO 組 SELECT 2, a.i, b.i FROM
  (SELECT i, k2 AS k, row_number() OVER (PARTITION BY k2 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND i NOT IN (SELECT i FROM 組)) a JOIN
  (SELECT i, k2 AS k, row_number() OVER (PARTITION BY k2 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND i NOT IN (SELECT j FROM 組)) b USING (k, r);
INSERT INTO 組 SELECT 3, a.i, b.i FROM
  (SELECT i, k3 AS k, row_number() OVER (PARTITION BY k3 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND k3 IS NOT NULL AND i NOT IN (SELECT i FROM 組)) a JOIN
  (SELECT i, k3 AS k, row_number() OVER (PARTITION BY k3 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND k3 IS NOT NULL AND i NOT IN (SELECT j FROM 組)) b USING (k, r);
INSERT INTO 組 SELECT 4, a.i, b.i FROM
  (SELECT i, k4 AS k, row_number() OVER (PARTITION BY k4 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND i NOT IN (SELECT i FROM 組)) a JOIN
  (SELECT i, k4 AS k, row_number() OVER (PARTITION BY k4 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND i NOT IN (SELECT j FROM 組)) b USING (k, r);

-- 組の値の違い(両方にある項目だけ)
CREATE TABLE 生の違い AS SELECT p.i, p.j, b.n, b.k AS 項目, ifnull(nullif(a.s, ''), 'なし') AS 前, ifnull(nullif(b.s, ''), 'なし') AS 後
  FROM 組 p JOIN 欄値 b ON b.側 = 1 AND b.i = p.j JOIN 欄値 a ON a.側 = 0 AND a.i = p.i AND a.k = b.k WHERE a.t <> b.t OR a.s <> b.s;
-- 4 つの値を持つ項目は、変わった辺か角だけを、場所の名前を付けて出す。4 つが同じ値から同じ値へ変わったときは、1 行のままにする
CREATE TABLE 辺の名(項目 TEXT, m INTEGER, 名 TEXT, PRIMARY KEY(項目, m)) WITHOUT ROWID;
INSERT INTO 辺の名 VALUES
  ('内側の余白', 0, '上の内側の余白'), ('内側の余白', 1, '右の内側の余白'), ('内側の余白', 2, '下の内側の余白'), ('内側の余白', 3, '左の内側の余白'),
  ('角丸', 0, '左上の角丸'), ('角丸', 1, '右上の角丸'), ('角丸', 2, '右下の角丸'), ('角丸', 3, '左下の角丸'),
  ('枠の線', 0, '上の枠の線'), ('枠の線', 1, '右の枠の線'), ('枠の線', 2, '下の枠の線'), ('枠の線', 3, '左の枠の線');
CREATE TABLE 字分け AS SELECT 項目, 字, '[' || replace(json_quote(字), ' ', '","') || ']' AS a FROM (
  SELECT 項目, 前 AS 字 FROM 生の違い WHERE 項目 IN (SELECT 項目 FROM 辺の名) UNION SELECT 項目, 後 FROM 生の違い WHERE 項目 IN (SELECT 項目 FROM 辺の名));
CREATE TABLE 辺の値(項目 TEXT, 字 TEXT, m INTEGER, v TEXT, PRIMARY KEY(項目, 字, m)) WITHOUT ROWID;
-- 余白と角丸: 空白で 4 つに分かれなければ、4 つとも同じ値
INSERT INTO 辺の値 SELECT s.項目, s.字, n.m, CASE WHEN json_array_length(s.a) = 4 THEN s.a ->> n.m ELSE s.字 END
  FROM 字分け s JOIN 辺の名 n USING (項目) WHERE s.項目 <> '枠の線';
-- 枠の線は「太さ(1 つか 4 つ) 色」か「なし」。辺ごとの「太さ 色」か「なし」にする。どちらの形でもない字は、辺に分けない
INSERT INTO 辺の値 SELECT '枠の線', 字, m.value, 'なし' FROM 字分け, json_each('[0,1,2,3]') m WHERE 項目 = '枠の線' AND 字 = 'なし';
INSERT INTO 辺の値
  WITH 分け AS (SELECT 字, a, a ->> 0 AS t0, a ->> 1 AS t1, a ->> 2 AS t2, a ->> 3 AS t3, json_array_length(a) AS c FROM 字分け WHERE 項目 = '枠の線' AND 字 <> 'なし'),
  形 AS (SELECT *, substr(字, length(t0) + length(t1) + length(t2) + length(t3) + 5) AS 色4, substr(字, length(t0) + 2) AS 色1 FROM 分け),
  型 AS (SELECT *,
    c >= 5 AND t0 <> '' AND t0 NOT GLOB '*[^0-9.]*' AND t1 <> '' AND t1 NOT GLOB '*[^0-9.]*' AND t2 <> '' AND t2 NOT GLOB '*[^0-9.]*' AND t3 <> '' AND t3 NOT GLOB '*[^0-9.]*'
      AND 色4 <> '' AND instr(色4, char(10)) = 0 AND instr(色4, char(13)) = 0 AS 四つ,
    c >= 2 AND t0 <> '' AND t0 NOT GLOB '*[^0-9.]*' AND 色1 <> '' AND instr(色1, char(10)) = 0 AND instr(色1, char(13)) = 0 AS 一つ
    FROM 形),
  太さ AS (SELECT 字, m.value AS m, CASE WHEN 四つ THEN a ->> m.value ELSE t0 END AS w, CASE WHEN 四つ THEN 色4 ELSE 色1 END AS 色
    FROM 型, json_each('[0,1,2,3]') m WHERE 四つ OR 一つ)
  SELECT '枠の線', 字, m, CASE WHEN length(w) - length(replace(w, '.', '')) <= 1 AND CAST(w AS REAL) <> 0 THEN w || ' ' || 色 ELSE 'なし' END FROM 太さ;
CREATE TABLE 分ける AS SELECT d.j, d.項目 FROM 生の違い d
  WHERE d.項目 IN (SELECT 項目 FROM 辺の名)
    AND EXISTS(SELECT 1 FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.前) AND EXISTS(SELECT 1 FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.後)
    AND ((SELECT count(DISTINCT v) FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.前) > 1 OR (SELECT count(DISTINCT v) FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.後) > 1);
CREATE TABLE 違う値 AS
  SELECT i, j, n * 4 AS n, 項目, 前, 後 FROM 生の違い d WHERE NOT EXISTS(SELECT 1 FROM 分ける s WHERE s.j = d.j AND s.項目 = d.項目)
  UNION ALL SELECT d.i, d.j, d.n * 4 + e.m, e.名, a.v, b.v FROM 分ける s JOIN 生の違い d ON d.j = s.j AND d.項目 = s.項目
    JOIN 辺の名 e ON e.項目 = d.項目 JOIN 辺の値 a ON a.項目 = d.項目 AND a.字 = d.前 AND a.m = e.m JOIN 辺の値 b ON b.項目 = d.項目 AND b.字 = d.後 AND b.m = e.m
    WHERE a.v <> b.v;
CREATE INDEX 違う値の番号 ON 違う値(j, n);
CREATE TABLE 値変わり(j INTEGER PRIMARY KEY);
INSERT INTO 値変わり SELECT DISTINCT j FROM 違う値;
-- 値が同じ組の、大きさ(箱がある組だけ)と位置の違い
CREATE TABLE 大きさ AS
  SELECT g.j, 1 AS n, '幅' AS 項目, a.丸幅 AS 前, b.丸幅 AS 後 FROM 組 g JOIN 部品 a ON a.側 = 0 AND a.i = g.i JOIN 部品 b ON b.側 = 1 AND b.i = g.j WHERE a.箱 AND b.箱 AND abs(a.w - b.w) >= 1
  UNION ALL SELECT g.j, 2, '高さ', a.丸高, b.丸高 FROM 組 g JOIN 部品 a ON a.側 = 0 AND a.i = g.i JOIN 部品 b ON b.側 = 1 AND b.i = g.j WHERE a.箱 AND b.箱 AND abs(a.h - b.h) >= 1;
CREATE INDEX 大きさの番号 ON 大きさ(j, n);
CREATE TABLE 大きさだけ AS SELECT g.i, g.j, EXISTS(SELECT 1 FROM 大きさ s WHERE s.j = g.j) AS 大きさあり
  FROM 組 g JOIN 部品 a ON a.側 = 0 AND a.i = g.i JOIN 部品 b ON b.側 = 1 AND b.i = g.j
  WHERE g.j NOT IN (SELECT j FROM 値変わり) AND (EXISTS(SELECT 1 FROM 大きさ s WHERE s.j = g.j) OR abs(a.x - b.x) >= 1 OR abs(a.y - b.y) >= 1);

-- 中の部品が変わったか、増えたか、消えた囲み(後の部品の番号)
CREATE TABLE 触れた(j INTEGER PRIMARY KEY);
WITH RECURSIVE 上(j) AS (
  SELECT 親 FROM 部品 WHERE 側 = 1 AND 親 IS NOT NULL AND (i IN (SELECT j FROM 値変わり) OR i NOT IN (SELECT j FROM 組))
  UNION SELECT p.親 FROM 上 JOIN 部品 p ON p.側 = 1 AND p.i = 上.j WHERE p.親 IS NOT NULL),
下(i) AS (
  SELECT 親 FROM 部品 WHERE 側 = 0 AND 親 IS NOT NULL AND i NOT IN (SELECT i FROM 組)
  UNION SELECT p.親 FROM 下 JOIN 部品 p ON p.側 = 0 AND p.i = 下.i WHERE p.親 IS NOT NULL)
INSERT OR IGNORE INTO 触れた SELECT j FROM 上 UNION SELECT g.j FROM 下 JOIN 組 g ON g.i = 下.i;
-- 理由のない大きさの変化: 触れていない部品のうち、内側に同じ部品がない物(内側の変化は、外の囲みの理由になる)
CREATE TABLE 候補(j INTEGER PRIMARY KEY);
INSERT INTO 候補 SELECT j FROM 大きさだけ WHERE 大きさあり AND j NOT IN (SELECT j FROM 触れた);
CREATE TABLE 理由なし(j INTEGER PRIMARY KEY);
WITH RECURSIVE 上(j) AS (
  SELECT p.親 FROM 部品 p WHERE p.側 = 1 AND p.親 IS NOT NULL AND p.i IN (SELECT j FROM 候補)
  UNION SELECT p.親 FROM 上 JOIN 部品 p ON p.側 = 1 AND p.i = 上.j WHERE p.親 IS NOT NULL)
INSERT INTO 理由なし SELECT j FROM 候補 WHERE j NOT IN (SELECT j FROM 上);

-- その部品だけが動いた: 囲みも、同じ囲みの中の隣の部品も、位置と大きさが変わらず、増減もない
CREATE TABLE 祖先(側 INTEGER, i INTEGER, p INTEGER, d INTEGER, PRIMARY KEY(側, i, d)) WITHOUT ROWID;
INSERT INTO 祖先 WITH RECURSIVE u(側, i, p, d) AS (
  SELECT 側, i, 親, 1 FROM 部品 WHERE 親 IS NOT NULL
  UNION ALL SELECT u.側, u.i, b.親, u.d + 1 FROM u JOIN 部品 b ON b.側 = u.側 AND b.i = u.p WHERE b.親 IS NOT NULL)
SELECT * FROM u;
-- 囲み: いちばん近い、地の色か枠を持つ祖先
CREATE TABLE 囲み(側 INTEGER, i INTEGER, b INTEGER, d INTEGER, PRIMARY KEY(側, i)) WITHOUT ROWID;
INSERT INTO 囲み SELECT p.側, p.i, a.p, a.d FROM 部品 p LEFT JOIN 祖先 a ON a.側 = p.側 AND a.i = p.i
  AND a.d = (SELECT min(c.d) FROM 祖先 c JOIN 部品 q ON q.側 = c.側 AND q.i = c.p WHERE c.側 = p.側 AND c.i = p.i AND q.箱);
CREATE INDEX 囲みの中 ON 囲み(側, b);
-- 前の部品の囲みを、後の番号で表す。囲みの組がないときは -1
CREATE TABLE 前の囲み AS SELECT c.i, CASE WHEN c.b IS NULL THEN NULL ELSE ifnull(g.j, -1) END AS b FROM 囲み c LEFT JOIN 組 g ON g.i = c.b WHERE c.側 = 0;
CREATE INDEX 前の囲みの番号 ON 前の囲み(i);
-- 後の部品のうち、増えたか、位置か大きさが変わった物
CREATE TABLE 動いた(k INTEGER PRIMARY KEY);
INSERT INTO 動いた SELECT b.i FROM 部品 b LEFT JOIN 組 g ON g.j = b.i LEFT JOIN 部品 a ON a.側 = 0 AND a.i = g.i
  WHERE b.側 = 1 AND (g.j IS NULL OR abs(a.x - b.x) >= 1 OR abs(a.y - b.y) >= 1 OR abs(a.w - b.w) >= 1 OR abs(a.h - b.h) >= 1);
CREATE TABLE 単独 AS SELECT s.i, s.j FROM 大きさだけ s JOIN 囲み c ON c.側 = 1 AND c.i = s.j JOIN 前の囲み f ON f.i = s.i
  WHERE NOT s.大きさあり AND f.b IS c.b
  -- 囲みまでの祖先。地の色も枠もない祖先の大きさは、中の文字につられて変わるので、位置だけを見る
  AND NOT EXISTS(SELECT 1 FROM 祖先 u JOIN 部品 p ON p.側 = 1 AND p.i = u.p LEFT JOIN 組 g ON g.j = u.p LEFT JOIN 部品 q ON q.側 = 0 AND q.i = g.i
    WHERE u.側 = 1 AND u.i = s.j AND (c.d IS NULL OR u.d <= c.d)
      AND (g.j IS NULL OR abs(q.x - p.x) >= 1 OR abs(q.y - p.y) >= 1 OR (p.箱 AND (abs(q.w - p.w) >= 1 OR abs(q.h - p.h) >= 1))))
  -- 同じ囲みの中で消えた部品
  AND NOT EXISTS(SELECT 1 FROM 前の囲み x WHERE x.b IS c.b AND x.i NOT IN (SELECT i FROM 組))
  -- 同じ囲みの中の、祖先でも子孫でもない部品の増減と動き
  AND NOT EXISTS(SELECT 1 FROM 動いた m JOIN 囲み k ON k.側 = 1 AND k.i = m.k WHERE m.k <> s.j AND k.b IS c.b
    AND NOT EXISTS(SELECT 1 FROM 祖先 u WHERE u.側 = 1 AND u.i = m.k AND u.p = s.j)
    AND NOT EXISTS(SELECT 1 FROM 祖先 u WHERE u.側 = 1 AND u.i = s.j AND u.p = m.k));
CREATE TABLE 位置 AS
  SELECT s.j, 1 AS n, '左の位置' AS 項目, a.丸左 AS 前, b.丸左 AS 後 FROM 単独 s JOIN 部品 a ON a.側 = 0 AND a.i = s.i JOIN 部品 b ON b.側 = 1 AND b.i = s.j WHERE abs(a.x - b.x) >= 1
  UNION ALL SELECT s.j, 2, '上の位置', a.丸上, b.丸上 FROM 単独 s JOIN 部品 a ON a.側 = 0 AND a.i = s.i JOIN 部品 b ON b.側 = 1 AND b.i = s.j WHERE abs(a.y - b.y) >= 1;

-- 一覧に入れる部品。区分、順1、順2 は、画面の上と左が同じ部品の順
CREATE TABLE 見つけた(区分 INTEGER, 順1 INTEGER, 順2 INTEGER, 種類 TEXT, i INTEGER, j INTEGER);
INSERT INTO 見つけた SELECT 1, g.回, g.i, '変わった', g.i, g.j FROM 組 g WHERE g.j IN (SELECT j FROM 値変わり);
INSERT INTO 見つけた SELECT 2, p.i, 0, '増えた', NULL, p.i FROM 部品 p WHERE p.側 = 1 AND p.i NOT IN (SELECT j FROM 組) AND (p.親 IS NULL OR p.親 IN (SELECT j FROM 組));
INSERT INTO 見つけた SELECT 3, p.i, 0, '消えた', p.i, NULL FROM 部品 p WHERE p.側 = 0 AND p.i NOT IN (SELECT i FROM 組) AND (p.親 IS NULL OR p.親 IN (SELECT i FROM 組));
INSERT INTO 見つけた SELECT 4, -s.j, 0, '変わった', s.i, s.j FROM 大きさだけ s WHERE s.j IN (SELECT j FROM 理由なし) OR s.j IN (SELECT j FROM 単独);

-- 画面の上から、左からの順。種類、部品の種類、変更(変更がなければ道筋の末尾の数字を除いた字)が同じ部品は、1 行にまとめる
CREATE TABLE 並び AS SELECT row_number() OVER (ORDER BY p.y, p.x, f.区分, f.順1, f.順2) AS 順, f.種類, f.i, f.j, p.種類 AS 部品の種類, p.道筋,
    (SELECT json_group_array(json_array(項目, 前, 後) ORDER BY 組順, n) FROM (
      SELECT 1 AS 組順, n, 項目, 前, 後 FROM 大きさ WHERE j = f.j UNION ALL SELECT 2, n, 項目, 前, 後 FROM 違う値 WHERE j = f.j UNION ALL SELECT 3, n, 項目, 前, 後 FROM 位置 WHERE j = f.j)) AS 変更
  FROM 見つけた f JOIN 部品 p ON p.側 = (f.j IS NOT NULL) AND p.i = ifnull(f.j, f.i);
CREATE TABLE まとめ AS SELECT min(順) AS 順, 種類, 変更, json_group_array(json_array(i, j) ORDER BY 順) AS 場所
  FROM 並び GROUP BY 種類, 部品の種類, 変更, CASE WHEN 変更 = '[]' THEN rtrim(道筋, '0123456789') ELSE '' END;

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object(
  '組', json((SELECT json_group_array(json_array(i, j) ORDER BY 回, i) FROM 組)),
  '一覧', json((SELECT json_group_array(json_object('種類', 種類, '変更', json(変更), '場所', json(場所)) ORDER BY 順) FROM まとめ)),
  'つられ', json((SELECT json_group_array(j ORDER BY j) FROM 大きさだけ WHERE j NOT IN (SELECT j FROM 理由なし) AND j NOT IN (SELECT j FROM 単独))));
