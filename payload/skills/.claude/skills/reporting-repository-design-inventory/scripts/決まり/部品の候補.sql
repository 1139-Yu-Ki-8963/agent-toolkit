-- 部品の候補の選択の HTML(動作:=HTML)、答えの文から作る 部品の候補の選択.json(動作:=選択)、人が認めた候補を部品に入れた 画面の見た目の現状調査結果.json(動作:=入れる)を書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/部品の候補.sql 動作:=<HTML か 選択 か 入れる> 確かめた:=<確かめた部品の候補.json> 結果:=<結果のフォルダ> [日:=<承認した日(見本のときだけ)>]
-- 終了コード: 0 は書いた(入れる候補が 0 件のときは、書かずに 0)。1 と 5 は、番号を読めない答えの組か、今の中身に合う答えがない候補がある(聞く候補が 4 件以下は 1、5 件以上は 5)。2 は呼び出しの誤りか、読めないか形に合わないか、書けない。8 は前提ツールの Ajv 一式がない
-- 先に: ../../../共通/scripts/決まり/調査結果を読む.sql
-- 先に: 部品の候補の表.sql
-- 先に: ../../../共通/scripts/決まり/値の使いみち.sql
-- 先に: ../../../共通/scripts/決まり/内容の番号.sql
-- 後に: 調査結果に部品を足す.sql
CREATE TABLE 選択 AS SELECT p, 在るか(p) 有, CASE WHEN 在るか(p) THEN 形の外れ(スキル || '/references/部品の候補の選択.schema.json', p) END 形
  FROM (SELECT スキル, つなぐ(結果, '部品の候補の選択.json') p FROM 引 WHERE 動作 IN ('選択', '入れる') AND EXISTS(SELECT 1 FROM 一覧));
CREATE TABLE 前 AS SELECT CASE WHEN 有 THEN 読み解く(全文(p)) ELSE '{"承認":[]}' END v FROM 選択 WHERE ifnull(形 ->> 'code', 0) = 0;
-- 候補ごとに、識別と中身のハッシュが今の候補と合う最後の答えだけを使う
CREATE TABLE 済 AS SELECT 順, 答え FROM (SELECT c.順, x.value ->> '答え' 答え, row_number() OVER (PARTITION BY c.順 ORDER BY a.key DESC, x.key DESC) r
  FROM 前, json_each(v, '$.承認') a, json_each(a.value, '$.候補への答え') x JOIN 候補 c ON c.識別 = x.value ->> '識別' AND c.ハッシュ = x.value ->> '中身のハッシュ') WHERE r = 1;
-- すべての候補に使える答えがあるときの 動作 選択 は、答え直しとみなして、すべての候補を聞く
INSERT INTO 聞く SELECT row_number() OVER (ORDER BY 順), 番号, 名前, f, n, 理由 FROM 候補, 引, 前 WHERE 順 NOT IN (SELECT 順 FROM 済) OR (動作 = '選択' AND (SELECT count(*) FROM 済) = (SELECT count(*) FROM 候補));
-- 答えの文から番号を読む。除く番号と範囲の書き方、番号に付く「入れない」は、別の候補に読み違えるので、読めない答え(NULL)にする。「1 件も」の 1 と「0 件」の 0 は番号にしない
CREATE TABLE 読んだ AS SELECT g.組, CASE
    WHEN t IS NULL OR regexp('以外|除', t) OR regexp('\d\s*[-~〜–―]\s*\d', t) THEN NULL
    WHEN regexp('1\s*件も|(?<!\d)0\s*件|入れない|入れません|なし', t) THEN iif(regexp('\d', (SELECT group_concat(value, '') FROM json_each(分ける(t, '1\s*件も|(?<!\d)0\s*件')))), NULL, '[]')
    WHEN regexp('すべて|全部|全件|全て', t) THEN g.番号
    ELSE (SELECT iif(count(*) > 0 AND count(*) = sum(n IN (SELECT value FROM json_each(g.番号))), json_group_array(n ORDER BY n), NULL) FROM (SELECT DISTINCT CAST(value AS INTEGER) n FROM json_each(全部の語('\d+', t)))) END 番号
  FROM (SELECT 組.*, NFKC(全文(つなぐ(親(解く(確かめた)), '候補への答え-' || 組 || '.txt'))) t FROM 組, 引 WHERE 動作 = '選択') g;
CREATE TABLE 入れる番号 AS SELECT j.value 番号 FROM 読んだ, json_each(読んだ.番号) j ORDER BY 組, j.key;
CREATE VIEW 残り AS SELECT (SELECT count(*) FROM 聞く) 件数, (SELECT group_concat(組 || ' 組目', '、' ORDER BY 組) FROM 読んだ WHERE 番号 IS NULL) 読めない,
  json_object('聞く候補の件数', (SELECT count(*) FROM 聞く), '聞く候補の番号', json((SELECT json_group_array(番号 ORDER BY 順) FROM 聞く)), '質問の文の一覧', json((SELECT json_group_array(json(v) ORDER BY 組) FROM 質問 WHERE 組 NOT IN (SELECT 組 FROM 読んだ WHERE 番号 IS NOT NULL)))) 出力;
CREATE VIEW 新しい承認 AS SELECT 番, 日, 答え, substr(sha256(番 || char(10) || 日 || 材料), 1, 16) id
  FROM (SELECT printf('A%03d', json_array_length(v, '$.承認') + 1) 番, ifnull((SELECT 値 FROM 値 WHERE 名前 = '日'), date('now', 'localtime')) 日 FROM 前),
  (SELECT json_group_array(json_object('識別', 識別, '名前', 名前, '中身のハッシュ', ハッシュ, '答え', 答) ORDER BY 順) 答え, ifnull(group_concat(char(10) || 識別 || ' ' || ハッシュ || ' ' || 答, '' ORDER BY 順), '') 材料
    FROM (SELECT c.*, iif(c.番号 IN (SELECT 番号 FROM 入れる番号), '入れる', '入れない') 答 FROM 聞く JOIN 候補 c USING (番号)));
-- 同じ作りの名前の候補は、1 つの部品にまとめる
INSERT INTO 名 SELECT 順, 名前 FROM 候補 JOIN 済 USING (順) WHERE 答え = '入れる';
CREATE VIEW 入れる部品 AS SELECT 初, json_object('id', printf('C%03d', (SELECT json_array_length(戻した形, '$.部品') FROM 調査) + row_number() OVER (ORDER BY 初)), 'タグ', タグ, '種類の属性', 種類, 'クラス', json(クラス), '回数', 数, '出現', json(出現), '出どころ', '実行者が見つけ人が認めた', '部品と見た理由', 訳) v
  FROM (SELECT min(i) 初, タグ, 種類, クラス, count(*) 数, json_group_array(json_object('ファイル', f, '行', n, '引用', q) ORDER BY i) 出現, json_group_array(理由 ORDER BY i) ->> 0 訳 FROM 作り JOIN 候補 ON 順 = i GROUP BY タグ, 種類, クラス);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '決まり/部品の候補.sql の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/部品の候補.sql" 動作:=<HTML か 選択 か 入れる> 確かめた:="<確かめた部品の候補.json のパス>" 結果:="<結果のフォルダ>" の形で、もう一度実行する。', 2
    FROM 引 WHERE ifnull(確かめた, '') = '' OR ifnull(結果, '') = '' OR ifnull(動作, '') NOT IN ('HTML', '選択', '入れる') OR 余り IS NOT NULL
  UNION ALL SELECT '調査結果', * FROM 調査の中止
  UNION ALL SELECT '確かめた部品の候補', * FROM 一覧の中止
  -- 答えのファイルがあるのに読めないときは、答えがないと取り違えて聞き直さないように断る
  UNION ALL SELECT * FROM (SELECT f, '書き出しの決まりを実行できない(' || (生の読めない文(f) ->> '$."文"') || ')', 'スキルを入れ直してから、もう一度実行する。', 2
    FROM (SELECT つなぐ(親(解く(確かめた)), x.value) f FROM 引, json_each(一覧(親(解く(確かめた)), 0)) x WHERE 動作 = '選択' AND regexp('^候補への答え-\d+\.txt$', NFC(x.value)))
    WHERE 生の読めない文(f) IS NOT NULL LIMIT 1)
  UNION ALL SELECT p, p || ' が形のファイルに合わないか、確かめられない(' || (SELECT group_concat(value, '、') FROM json_each(形, '$.lines') WHERE key < 3) || ')。', CASE WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')) THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。' WHEN 形 ->> 'code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE p || ' を別の場所に移してから、もう一度実行する。' END, iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')), 8, 2) FROM 選択 WHERE 形 ->> 'code' > 0
  UNION ALL SELECT '値の使いみちの表', '../共通/assets/値の使いみちの表.json ' || iif(形 ->> 'code' = 1, 'が形のファイルに合わない(', 'を形のファイルで確かめられない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 3) || ')。', CASE WHEN regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')) THEN '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。' WHEN 形 ->> 'code' = 2 THEN '挙がったファイルを読めるかを確かめてから、もう一度実行する。' ELSE 'スキルを入れ直してから、もう一度実行する。' END, iif(regexp('Ajv を入れていない|Ajv 一式を読めない', ifnull(形 ->> '$.lines[0]', '')), 8, 2) FROM 使いみちの表 WHERE 形 ->> 'code' > 0 AND EXISTS(SELECT 1 FROM 引, 残り, 入れる部品 WHERE 動作 = '入れる' AND 件数 = 0);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', つなぐ(結果, '部品の候補の選択.html'), '中身', html)) FROM 見る, 引 WHERE 動作 = 'HTML'
  UNION ALL SELECT '表示', json_array(json_object('HTML のパス', replace(つなぐ(結果, '部品の候補の選択.html'), 区切り, '/'), '候補の件数', (SELECT count(*) FROM 候補)) || '') FROM 引 WHERE 動作 = 'HTML'
  UNION ALL SELECT '書く', json_array(json_object('先', p, 'json', json_insert(v, '$.承認[#]', json_object('識別', 'a-' || id, '番号', 番, '一覧', '確かめた部品の候補.json', '承認した日', 日, '候補への答え', json(答え))), '形', '../references/部品の候補の選択.schema.json')) FROM 選択, 前, 新しい承認, 残り, 引 WHERE 動作 = '選択' AND 読めない IS NULL
  UNION ALL SELECT '表示', json_array(iif(読めない IS NULL, json_object('入れる候補の番号', json((SELECT json_group_array(番号) FROM 入れる番号))), 出力) || '') FROM 残り, 引 WHERE 動作 = '選択'
  UNION ALL SELECT '入れる部品', json_group_array(json(v) ORDER BY 初) FROM 入れる部品
  UNION ALL SELECT '書く', json_array(json_object('先', つなぐ(結果, '画面の見た目の現状調査結果.json'), 'json', json(v), '形', '../references/画面の見た目の現状調査結果.schema.json')) FROM 新しい調査結果, 引
  UNION ALL SELECT '表示', json_array(iif(件数 > 0, 出力, json_object('入れた候補の件数', (SELECT count(*) FROM 名), '部品の総数', (SELECT json_array_length(戻した形, '$.部品') FROM 調査) + (SELECT count(*) FROM 入れる部品))) || '') FROM 残り, 引 WHERE 動作 = '入れる'
  UNION ALL SELECT '後で中止', json_object('理由', iif(動作 = '選択', '候補の番号を読めない答えの組がある(' || 読めない || ')。', '今の中身に合う答えがない部品の候補がある(' || 件数 || ' 件)。'),
    '次', iif(動作 = '選択', '「すべて」「1,3」「1 件も入れない」のどれかの形で、もう一度答える。', '挙がった候補を部品に入れるかを、もう一度答える。'), '終了', iif(件数 <= 4, 1, 5)) FROM 残り, 引 WHERE (動作 = '選択' AND 読めない IS NOT NULL) OR (動作 = '入れる' AND 件数 > 0)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '結果のフォルダの権限を確かめてから、もう一度実行する。', '終了', 2)
  UNION ALL SELECT '形の外れ', json_object('理由', '書く {先} が形のファイルに合わない({最初})。', '次', 'step 3-2 を行い直してから、もう一度実行する。', '終了', 2);
