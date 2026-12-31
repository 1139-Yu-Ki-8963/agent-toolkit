-- 部品の候補を扱う決まり(決まり/部品の候補.sql、決まり/部品の候補の確かめ.sql、決まり/調査結果の確かめ.sql)が、共通の 決まり/調査結果を読む.sql の次に読む表とビュー: 引数、調査結果と候補の一覧を読めないか、形か引用に外れるときの理由、確かめた部品の候補、名前の分け、質問の文、見るだけの HTML
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT v ->> '動作' 動作, v ->> '候補' 候補道, v ->> 'プロジェクト' プロジェクト, v ->> '結果' 結果, v ->> '確かめた' 確かめた, v ->> '余り' 余り, v ->> 'スキルのフォルダ' スキル,
  -- Windows のときだけ、道の区切りを / に置き換える
  CASE WHEN substr(v ->> 'スキルのフォルダ', 1, 1) = '/' THEN '' ELSE char(92) END 区切り FROM (SELECT json_group_object(名前, 値) v FROM 値);
-- 部品の候補.json か 確かめた部品の候補.json を、形のファイルと、引用がプロジェクトのファイルのその行にあるかで確かめて読む
CREATE TABLE 一覧の元 AS SELECT 名, 道, 案件, 形の外れ(スキル || '/references/' || 名 || '.schema.json', 道) 形, 読み解く(全文(道)) j FROM (SELECT スキル, iif(動作 = '候補', '部品の候補', '確かめた部品の候補') 名, iif(動作 = '候補', 候補道, 確かめた) 道,
  iif(動作 IN ('候補', '調査結果'), プロジェクト, (SELECT 戻した形 ->> '$.調べた範囲.プロジェクトのフォルダ' FROM 調査)) 案件 FROM 引) WHERE ifnull(道, '') <> '' AND ifnull(案件, '') <> '';
CREATE TABLE 一覧の外れ AS SELECT 組, i, '/' || 組名 || '/' || i || '/' || CASE WHEN そろえ(q) = '' THEN '引用: 引用の欄がないか、空。直し方: 行にある文を書く' WHEN 全文(p) IS NULL THEN 'ファイル: ファイル ' || f || ' がない。直し方: パスを直す' WHEN n > 行の数(p) THEN '行: ' || f || ' は ' || CAST(行の数(p) AS INTEGER) || ' 行で、' || n || ' 行がない。直し方: 行の番号を直す'
    WHEN instr(そろえ(行の文(p, n)), そろえ(q)) = 0 THEN '引用: ' || f || ' の ' || n || ' 行に引用がない。直し方: 行の番号か引用を直す' END t
  FROM (SELECT k.key 組, k.value 組名, e.key i, e.value ->> 'ファイル' f, e.value ->> '行' n, e.value ->> '引用' q, CASE WHEN substr(e.value ->> 'ファイル', 1, 1) = '/' THEN e.value ->> 'ファイル' WHEN substr(つなぐ(案件, e.value ->> 'ファイル') || '/', 1, length(解く(案件)) + 1) = 解く(案件) || '/' THEN つなぐ(案件, e.value ->> 'ファイル') ELSE '' END p
    FROM 一覧の元, json_each('["候補","名前の根拠","決まらない"]') k, json_each(j, '$.' || k.value) e WHERE 形 ->> 'code' = 0 AND フォルダか(案件));
DELETE FROM 一覧の外れ WHERE t IS NULL;
CREATE TABLE 一覧 AS SELECT 名, j FROM 一覧の元 WHERE 形 ->> 'code' = 0 AND フォルダか(案件) AND NOT EXISTS(SELECT 1 FROM 一覧の外れ);
CREATE VIEW 一覧の中止(理由, 直し方, 終了) AS SELECT 道 || ' の' || 何 || iif(読めない, '合うかを確かめられない', '合わない') || '(' || 行 || ')。',
    CASE WHEN 道具 THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。' WHEN 読めない THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' WHEN 名 = '部品の候補' THEN 'リファレンスの「結果の形」の章のとおりに、候補の JSON を直してから、同じコマンドをもう一度実行する。' ELSE 'プロジェクトのファイルを変えていないかを確かめ、step 3-2 を行い直してから、もう一度実行する。' END, CASE WHEN 道具 THEN 8 WHEN 名 = '部品の候補' AND NOT 読めない THEN 1 ELSE 2 END
  FROM (SELECT 名, 道, '形が' 何, 形 ->> 'code' = 2 読めない, regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')) 道具, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 20) 行 FROM 一覧の元 WHERE 形 ->> 'code' > 0
    UNION ALL SELECT 名, 道, '引用が', 1, 0, '基準フォルダ ' || 案件 || ' がない。直し方: フォルダのパスを直す' FROM 一覧の元 WHERE 形 ->> 'code' = 0 AND NOT フォルダか(案件)
    UNION ALL SELECT 名, 道, '引用が', 0, 0, (SELECT group_concat(t, '、' ORDER BY 組, i) FROM (SELECT * FROM 一覧の外れ ORDER BY 組, i LIMIT 20)) FROM 一覧の元 WHERE EXISTS(SELECT 1 FROM 一覧の外れ));
CREATE VIEW 調査の中止(理由, 直し方, 終了) AS SELECT 古い形 ->> 'reason', 古い形 ->> 'next', iif(動作 = '調査結果', 1, 2) FROM 調査, 引 WHERE 古い形 IS NOT NULL
  UNION ALL SELECT CASE WHEN 読めない THEN 道 || ' を確かめられない(' || 三 || ')。' WHEN 動作 = '調査結果' THEN '画面の見た目の現状調査結果.json が形に合わない(' || 五 || iif(数 > 5, 'ほか ' || (数 - 5) || ' 件', '') || ')。' WHEN 番 THEN 道 || ' の引用の番号が、引用の一覧と合わない(' || 三 || ')。' ELSE 道 || ' が形のファイルに合わない(' || 三 || ')。' END,
    iif(道具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。'), CASE WHEN 道具 THEN 8 WHEN 動作 = '調査結果' AND NOT 読めない THEN 1 ELSE 2 END
    FROM (SELECT 動作, 道, 読めない, 道具, 番, json_array_length(行) 数, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(行) WHERE key < 3) 三, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(行) WHERE key < 5) 五 FROM (SELECT 動作, 道, 形 ->> 'code' = 2 読めない, regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')) 道具, 形 ->> 'code' = 0 番, iif(形 ->> 'code' = 0, 番号の外れ, 形 -> 'lines') 行 FROM 調査, 引 WHERE 古い形 IS NULL AND 戻した形 IS NULL AND 形 IS NOT NULL))
  UNION ALL SELECT '画面の見た目の現状調査結果.json の引用を確かめられない(基準フォルダ ' || プロジェクト || ' がない。直し方: フォルダのパスを直す)。', '基準フォルダのパスを確かめて直してから、もう一度実行する。', 2 FROM 引 WHERE 動作 = '調査結果' AND NOT フォルダか(プロジェクト);
CREATE TABLE 候補(順 INTEGER PRIMARY KEY, 識別 TEXT, 番号 INTEGER, 名前 TEXT, f TEXT, n INTEGER, q TEXT, 理由 TEXT, ハッシュ TEXT);
-- 中身のハッシュは、ユーザーが見て答えた、名前、場所、引用、理由から作る
INSERT INTO 候補 SELECT c.key, c.value ->> '識別', c.value ->> '番号', c.value ->> '名前', c.value ->> 'ファイル', c.value ->> '行', c.value ->> '引用', c.value ->> '部品と見た理由',
  sha256(concat_ws(char(10), c.value ->> '名前', c.value ->> 'ファイル', c.value ->> '行', c.value ->> '引用', c.value ->> '部品と見た理由'))
  FROM 一覧, json_each(j, '$.候補') c WHERE 名 = '確かめた部品の候補';
-- 部品の作りの名前「タグ[type=値].クラス.クラス」を分ける。クラスは、書かれた順だけが違う名前を同じにするため、名前の順に並べる
CREATE TABLE 名(i INTEGER PRIMARY KEY, 名前 TEXT);
CREATE VIEW 作り AS SELECT i, 名前, タグ, 種類, (SELECT json_group_array(value ORDER BY value) FROM json_each(分ける(substr(名前, length(タグ) + ifnull(length(種類) + 7, 0) + 1), '\.')) WHERE key > 0) クラス
  FROM (SELECT i, 名前, 全部の語('^[A-Za-z][\w:-]*', 名前) ->> 0 タグ, 全部の語('^[^.\[]*\[type=([^\]\s]+)\]', 名前) ->> 0 種類 FROM 名);
-- 質問の文は、聞く候補を番号の順に 10 件ずつの組に分けて作る。候補の全件が 11 件以上のときは、最初の組に HTML のパスを入れる
CREATE TABLE 聞く(順 INTEGER PRIMARY KEY, 番号 INTEGER, 名前 TEXT, f TEXT, n INTEGER, 理由 TEXT);
CREATE VIEW 組 AS SELECT (順 - 1) / 10 + 1 組, json_group_array(番号 ORDER BY 順) 番号, min(順) 初, max(順) 終, count(*) 件数, (SELECT count(*) FROM 聞く) 全,
  group_concat('候補 ' || 番号 || ': ' || 名前 || '(' || f || ':' || n || ')。部品と見た理由: ' || 理由, char(10) ORDER BY 順) 行 FROM 聞く GROUP BY 1;
CREATE VIEW 質問 AS SELECT 組, json_object('組', 組, '質問の文', '画面の見た目の現状調査結果に部品として入れる候補の番号を答えてください' || iif(件数 = 全, '', '(全 ' || 全 || ' 件のうち、' || (番号 ->> 0) || ' から ' || (番号 ->> '$[#-1]') || ')') || '。' || char(10)
    || iif(組 = 1 AND (SELECT count(*) FROM 候補) > 10, '候補の場所と引用を見る HTML: ' || replace(つなぐ(結果, '部品の候補の選択.html'), 区切り, '/') || char(10), '')
    || 行 || char(10) || '入れる候補の番号を「1,3」のように書いてください。' || char(10) || '上の候補をすべて入れるときは「すべて」、1 件も入れないときは「1 件も入れない」と書いてください。',
  -- 答えの文は、確かめた部品の候補.json と同じ一時フォルダに置く
  '答えの文のパス', replace(つなぐ(親(解く(ifnull(確かめた, 候補道))), '候補への答え-' || 組 || '.txt'), 区切り, '/')) v FROM 組, 引;
-- 候補が 11 件以上のときに、人が場所と引用と理由を見る 1 ファイルの HTML
CREATE VIEW 見る(html) AS SELECT replace(replace(replace(replace(全文(a || '部品の候補の選択の雛形.html'), '{{共通の CSS}}', 全文(a || 'skill-output.css')), '{{切り替えのボタンの JS}}', 全文(a || 'skill-output-theme.js')), '{{候補の件数}}', (SELECT count(*) FROM 候補)), '{{候補の一覧}}',
  ifnull((SELECT group_concat('<li data-number="' || 番号 || '"><b>候補 ' || 番号 || ': <code>' || (h ->> 0) || '</code></b><br>場所: <code>' || (h ->> 1) || ':' || n || '</code><br>引用: <code>' || (h ->> 2) || '</code><br>部品と見た理由: ' || (h ->> 3) || '</li>', '' ORDER BY 順)
    FROM (SELECT 順, 番号, n, (SELECT json_group_array(replace(replace(replace(replace(value, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') ORDER BY key) FROM json_each(json_array(名前, f, 全部の語('^[\s\S]{0,300}', q) ->> 0, 理由))) h FROM 候補)), ''))
  FROM (SELECT スキル || '/assets/' a FROM 引);
