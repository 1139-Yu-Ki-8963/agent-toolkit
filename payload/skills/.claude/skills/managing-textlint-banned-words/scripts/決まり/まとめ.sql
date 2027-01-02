-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ compose-confirmation.sql
-- 書く中身の案を今の中身と比べた結果から、書く一覧と、書く前にユーザーに見せる確認の文面を作る
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/compose-confirmation.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は、書くファイルがすべて新しい。3 は、すべてのファイルが今の中身と同じ。4 は、中身の違うファイルを上書きする。1 は一時フォルダの JSON が形に合わない。2 は引数の不足。5 は読めない
-- 先に: まとめ.sql/登録の状態.sql
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり
  UNION ALL SELECT 45, 案道 || ' がないか、JSON として解析できない', 'スキルを最初から実行し直す', 5 FROM 今 WHERE (案 IS NULL AND (i < 2 OR 在るか(案道)))
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 = '見送った項目') ORDER BY 順;
CREATE TABLE 前 AS SELECT DISTINCT 語 FROM 項;
CREATE TABLE 後の項 AS SELECT e.key AS i, e.value AS v, e.value ->> 'word' AS 語 FROM 今, json_each(案, '$.entries') e WHERE 今.i = 0;
CREATE TABLE 後 AS SELECT DISTINCT 語 FROM 後の項;
-- 追加と変更の語(同じ語は、最初の位置で 1 回)
CREATE VIEW 依頼の語 AS SELECT 語, min(n) AS i, max(v ->> '種別' = '変更') AS 変更 FROM 頼 GROUP BY 1;
CREATE VIEW 削る語 AS SELECT 語, min(i) AS i FROM 削 GROUP BY 1;
CREATE VIEW 見送る語 AS SELECT i, v ->> '語' AS 語, v FROM 見送り;
-- 中身が同じかは、欄の順に左右されないようにそろえて比べる
CREATE VIEW ファイルの状態 AS SELECT i, 名 AS 名前, 道 AS パス, replace(案道, 区切り, '/') AS 一時のパス, j IS NULL AS ない, 案 IS NULL OR 鍵(json_object('x', json(案)), 'x', '') = 鍵(json_object('x', json(j)), 'x', '') AS 同じ FROM 今, 場;
-- 依頼の文と見比べやすいように、追加、変更、削除の順に言う。辞書にまだない語は「辞書に」、ある語は「辞書の」と言い分ける
CREATE VIEW 見出しの語(順, i, 語) AS
  SELECT 1, i, 語 FROM 依頼の語 WHERE 語 IN (SELECT 語 FROM 後) AND 語 NOT IN (SELECT 語 FROM 前)
  UNION ALL SELECT 2, i, 語 FROM 依頼の語 WHERE 語 IN (SELECT 語 FROM 後) AND 語 IN (SELECT 語 FROM 前)
  UNION ALL SELECT 3, i, 語 FROM 削る語 WHERE 語 IN (SELECT 語 FROM 前);
CREATE VIEW 部分(順, s) AS
  SELECT 順, CASE 順 WHEN 1 THEN '辞書に' ELSE '辞書の' END || group_concat('「' || 語 || '」', '' ORDER BY i) || CASE 順 WHEN 1 THEN 'を追加します' WHEN 2 THEN 'を変更します' ELSE 'を削除します' END FROM 見出しの語 GROUP BY 順
  UNION ALL SELECT 4, group_concat('「' || 語 || '」', '' ORDER BY i) || 'は辞書に追加できません' FROM (SELECT 語, min(i) AS i FROM 見送る語 GROUP BY 語) HAVING count(*) > 0;
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, '**' || coalesce((SELECT group_concat(s, '。' ORDER BY 順) FROM 部分),
    CASE WHEN EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ) THEN '辞書と設定と hooks のうち、ないものを作ります' ELSE '辞書と設定と hooks は、今のままです' END) || '**'
  UNION ALL SELECT 1, i, '- ' || (v ->> 'word') || ': 止める形は、' || (v ->> 'usage') || '。止める例は' || ifnull('「' || (v ->> '$.flagged[0]') || '」', '') || '、止めない例は' || ifnull('「' || (v ->> '$.allowed[0]') || '」', '') || '、言い換えは「' || (v ->> 'replacement') || '」です。' FROM 後の項 WHERE NOT EXISTS(SELECT 1 FROM 項 WHERE 鍵(json_object('x', json(項.v)), 'x', '') = 鍵(json_object('x', json(後の項.v)), 'x', ''))
  UNION ALL SELECT 2, i, '- ' || 語 || ': 変更の依頼ですが、今の辞書にないので、新しく追加します。' FROM 依頼の語 WHERE 変更 AND 語 NOT IN (SELECT 語 FROM 前)
  UNION ALL SELECT 3, i, '- ' || 語 || ': ' || CASE WHEN 語 IN (SELECT 語 FROM 前) THEN '辞書のすべての項目を除きます。' ELSE '今の辞書にないので、何も除きません。' END FROM 削る語
  UNION ALL SELECT 4, i, '- ' || 語 || ': ' || (v ->> '使い方') || 'の形は、' || (v ->> '理由') || 'ため、辞書に入れません。代わりに、' || (v ->> '代わり') || 'ことを勧めます。' || CASE WHEN 語 IN (SELECT 語 FROM 前) AND 語 NOT IN (SELECT 語 FROM 後) THEN '今の辞書にある同じ語の項目も除きます。' ELSE '' END FROM 見送る語
  UNION ALL SELECT 5, 0, '- hooks の登録: md と HTML を書くたびに検査する項目を、settings.json に追加します。' FROM 状態 WHERE hooks = 'なし'
  UNION ALL SELECT 6, 0, '- hooks の置き換え: settings.json の古い形の項目を、HTML の見える文も検査する新しい項目に置き換えます。' FROM 状態 WHERE hooks = '古い形'
  UNION ALL SELECT 7, i, '- 書き込む先(' || CASE WHEN ない THEN '新しく作る' ELSE '上書きする' END || '): ' || 名前 || ' ' || パス FROM ファイルの状態 WHERE NOT 同じ
  UNION ALL SELECT 8, 0, '- 書き込む先: なし(すべてのファイルが、今の中身と同じです)' WHERE NOT EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
    '確認の文面', (SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行),
    '書く一覧', json((SELECT json_group_array(json_object('一時のパス', 一時のパス, '書く先', パス) ORDER BY i) FROM ファイルの状態 WHERE NOT 同じ)),
    '上書きするパス', json((SELECT json_group_array(パス ORDER BY i) FROM ファイルの状態 WHERE NOT 同じ AND NOT ない)),
    '変更のないファイル', json((SELECT json_group_array(パス ORDER BY i) FROM ファイルの状態 WHERE 同じ AND NOT ない))))
  UNION ALL SELECT '終了', CASE WHEN NOT EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ) THEN '3' WHEN EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ AND NOT ない) THEN '4' ELSE '0' END;
-- ■ drop-failed.sql
-- 試験に通らなかった項目を、辞書に入れない理由と代わりの方法を添えて、見送った項目の JSON に加える。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/drop-failed.sql --確かめ 結果=../references/試験の結果.schema.json:決まり/まとめ.sql/形だけ.sql --確かめ 変更=../references/変更の内容.schema.json:決まり/まとめ.sql/形だけ.sql --確かめ 前=../references/見送った項目.schema.json:決まり/まとめ.sql/形だけ.sql 一時:=<一時フォルダ> 結果=<一時>/試験の結果.json 辞書=<一時>/案/ai-words-dict.json 変更=<一時>/変更の内容.json 前=<一時>/見送った項目.json
-- 終了コード: 0 は加えた。1 は JSON が形に合わない。2 は引数の不足。5 は、ファイルがないか、読めないか書けない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 入(順, 名, 形の名, 道) AS
  SELECT 1, '結果', '試験の結果', (SELECT 値 FROM 値 WHERE 名前 = '結果のパス')
  UNION ALL SELECT 2, '辞書', NULL, (SELECT 値 FROM 値 WHERE 名前 = '辞書のパス')
  UNION ALL SELECT 3, '変更', '変更の内容', (SELECT 値 FROM 値 WHERE 名前 = '変更のパス')
  UNION ALL SELECT 4, '前', '見送った項目', (SELECT 値 FROM 値 WHERE 名前 = '前のパス');
CREATE VIEW 中(名, j) AS SELECT 名前, 中身 FROM ファイル;
-- 通らない項目。試験の結果の項目は、辞書の案の項目と同じ順で並ぶので、同じ位置の項目を対応させる
CREATE VIEW 通らない(i, 語, 使い方, 項目) AS
  SELECT r.key, r.value ->> '$.語', r.value ->> '$.使い方', (SELECT e.value FROM 中, json_each(中.j, '$.entries') e WHERE 中.名 = '辞書' AND e.key = r.key)
  FROM 中, json_each(中.j, '$.項目') r WHERE 中.名 = '結果' AND r.value ->> '$.合否' = '通らない';
CREATE VIEW 加える(i, j) AS
  SELECT i, json_object('語', 語, '使い方', 使い方, '理由', '前後の形が同じで意味だけが違うので、textlint では分けられない', '代わり', '文章の書き方の規約に違反の例として追加する', '項目の文字列', 項目 || '',
    '依頼の文字列', (SELECT json_group_array(json(value)) FROM (SELECT c.value FROM 中, json_each(中.j, '$.追加と変更') c WHERE 中.名 = '変更' AND c.value ->> '$.語' = 通らない.語 ORDER BY c.key)) || '') FROM 通らない;
CREATE VIEW 並び(組, i, j) AS
  SELECT 1, p.key, p.value FROM 中, json_each(中.j, '$.見送った項目') p WHERE 中.名 = '前'
  UNION ALL SELECT 2, i, j FROM 加える;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
    SELECT 0 AS 順, '引数' AS 場所, '引数が 2 つでない' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/drop-failed.sql" … 一時:="<一時フォルダのパス>" 結果=<JSON> 辞書=<JSON> 変更=<JSON> 前=<JSON> の形で実行する' AS 直し方, 2 AS 終了
      FROM v WHERE tmp = '' OR 余り OR EXISTS(SELECT 1 FROM 入 WHERE 道 IS NULL)
    UNION ALL SELECT 入.順 * 10, 道, 道 || ' を読めないか、JSON として解析できない(' || (SELECT 値 FROM 値 WHERE 名前 = 入.名 || 'の誤り') || ')', 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する', 5
      FROM 入 WHERE 在るか(道) AND NOT EXISTS(SELECT 1 FROM 中 WHERE 中.名 = 入.名)
    UNION ALL SELECT 入.順 * 10 + 1, 道, 道 || ' が形のファイル ' || 形の名 || '.schema.json に合わない(' || (SELECT group_concat(value, ' / ') FROM 中, json_each(中.j) WHERE 中.名 = 入.名 || 'の外れ') || ')', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', 1
      FROM 入 WHERE 入.順 < 4 AND EXISTS(SELECT 1 FROM 中, json_each(中.j) WHERE 中.名 = 入.名 || 'の外れ')
    UNION ALL SELECT 35, tmp, tmp || ' に、変更の内容か試験の結果か辞書の案がない', 'スキルを最初から実行し直す', 5
      FROM v WHERE (SELECT count(*) FROM 中 WHERE 名 IN ('結果', '辞書', '変更')) < 3
    UNION ALL SELECT 41, 道, 道 || ' が形のファイル ' || 形の名 || '.schema.json に合わない(' || (SELECT group_concat(value, ' / ') FROM 中, json_each(中.j) WHERE 中.名 = '前の外れ') || ')', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', 1
      FROM 入 WHERE 入.順 = 4 AND EXISTS(SELECT 1 FROM 中, json_each(中.j) WHERE 中.名 = '前の外れ')
    UNION ALL SELECT 50, '辞書', '通らない項目に対応する辞書の案の項目がない', 'スキルを最初から実行し直す', 1 FROM v WHERE EXISTS(SELECT 1 FROM 通らない WHERE 項目 IS NULL)
  ) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身)
  AS SELECT '書く', json_array(json_object('先', rtrim(tmp, '/') || '/見送った項目.json', 'json', json_object('版', '1', '見送った項目', json((SELECT json_group_array(json(j)) FROM (SELECT j FROM 並び ORDER BY 組, i)))))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5) FROM v;
-- ■ find-dictionaries.sql
-- 作業フォルダから禁止語の辞書 ai-words-dict.json を探し、設定のフォルダの値か、ユーザーに聞くときの候補を JSON で出す(. で始まるフォルダと node_modules は探さない)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/find-dictionaries.sql 作業フォルダ:=<作業フォルダ>
-- 終了: 0 は探し終えた。2 は引数の不足。5 はフォルダを読めない
-- 読めないフォルダ: {"終了": 5, "理由": "{道} の中身を読めない({コード})", "次": "フォルダのパスと権限を確かめてから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数(根) AS SELECT 解く(値) FROM 値 WHERE 名前 = '作業フォルダ' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 1 つでない', '作業フォルダ:=<作業フォルダ> の形で実行する', 2 WHERE NOT EXISTS (SELECT 1 FROM 引数)
  UNION ALL SELECT 根, 根 || ' の中身を読めない(' || iif(在るか(根), 'ENOTDIR', 'ENOENT') || ')', 'フォルダのパスと権限を確かめてから、もう一度実行する', 5 FROM 引数 WHERE NOT フォルダか(根);
-- 1 階層ずつたどる。リンクは、フォルダでもファイルでも数えない
CREATE VIEW 辞書(f) AS
  WITH RECURSIVE t(道, 相対) AS (
    SELECT 根, '' FROM 引数 WHERE フォルダか(根)
    UNION ALL SELECT つなぐ(t.道, j.value), iif(t.相対 = '', '', t.相対 || '/') || j.value FROM t, json_each(一覧(t.道, 0)) j
      WHERE substr(j.value, 1, 1) <> '.' AND j.value <> 'node_modules' AND フォルダか(つなぐ(t.道, j.value)) AND NOT リンクか(つなぐ(t.道, j.value)))
  SELECT iif(相対 = '', '.', 相対) FROM t WHERE EXISTS (SELECT 1 FROM json_each(一覧(t.道, 0)) j
    WHERE j.value = 'ai-words-dict.json' AND ファイルか(つなぐ(t.道, j.value)) AND NOT リンクか(つなぐ(t.道, j.value)));
-- 同じ作業フォルダで同じ候補が推奨になるように、名前の順にする
CREATE VIEW 候補(i, 欄) AS
  SELECT row_number() OVER (ORDER BY f), json_object('フォルダ', f, '推奨', json(iif(row_number() OVER (ORDER BY f) = 1, 'true', 'false')), '理由', '既にある辞書を引き継げるため') FROM 辞書
  UNION ALL SELECT 1, json_object('フォルダ', 'linter', '推奨', json('true'), '理由', '辞書と設定だけを置く専用のフォルダになるため') WHERE NOT EXISTS (SELECT 1 FROM 辞書);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object(
  '設定のフォルダ', iif((SELECT count(*) FROM 辞書) = 1, (SELECT f FROM 辞書), 'ユーザーのチャット入力にない'),
  '候補のフォルダの一覧', json((SELECT json_group_array(json(欄) ORDER BY i) FROM 候補))));
-- ■ read-current.sql
-- 今の禁止語の辞書、textlint の設定、settings.json の状態と次に行うことを出し、変更の内容を書き直す前の、語の項目と試験の結果と見送りを片付ける
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/read-current.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は読めた。1 は変更の内容か見送った項目が形に合わない。2 は引数の不足。5 は、ファイルを読めないか書けないか、JSON として解析できない
-- 先に: まとめ.sql/登録の状態.sql
-- 消してよい: {"フォルダ": "{一時}", "名前": "語の項目.json"}
-- 消してよい: {"フォルダ": "{一時}", "名前": "試験の結果.json"}
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM 共通の止まり ORDER BY 順;
CREATE TABLE 次 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM 頼) THEN '語の項目を決める' WHEN NOT EXISTS(SELECT 1 FROM 削) AND NOT EXISTS(SELECT 1 FROM 今 WHERE i < 2 AND j IS NULL) AND hooks = 'あり' THEN '一覧だけを表示する' ELSE '案を作る' END AS 行う FROM 状態;
CREATE VIEW 結果 AS SELECT json_object(
    '次に行うこと', 行う,
    '設定のフォルダ', (SELECT replace(設定, 区切り, '/') FROM 変更, 場),
    'settings.json のパス', (SELECT 道 FROM 今 WHERE i = 2),
    'hooksの状態', hooks,
    'ないファイル', json((SELECT json_group_array(道 ORDER BY i) FROM 今 WHERE j IS NULL)),
    '変更のないファイル', json((SELECT json_group_array(道 ORDER BY i) FROM 今 WHERE 行う = '一覧だけを表示する'))) AS r FROM 次, 状態;
-- 見送った項目だけが読めないときは、前の回のファイルを片付けてから止まる
CREATE VIEW 後 AS SELECT 理由, 次, 終了 FROM 止まる WHERE 名 = '見送った項目';
-- 依頼が変わった語は、見送りから除く(直した語だけを、もう一度試せるようにする)
CREATE VIEW 残す AS SELECT i, v FROM 見送り WHERE v ->> '依頼の文字列' = (SELECT json_group_array(json(頼.v) ORDER BY n) FROM 頼 WHERE 語 = 見送り.v ->> '語');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 道, 'json', json_set(j, '$.見送った項目', json((SELECT json_group_array(json(v) ORDER BY i) FROM 残す))), '形', '../references/見送った項目.schema.json')) FROM 読 WHERE 名 = '見送った項目' AND j IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 後)
  UNION ALL SELECT '消す', json_array(道(tmp, '語の項目.json'), 道(tmp, '試験の結果.json')) FROM 場
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({最初})', '次', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5)
  UNION ALL SELECT '消せない', json_object('理由', '{先} を消せない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5)
  UNION ALL SELECT '後で中止', json_object('理由', 理由, '次', 次, '終了', 終了) FROM 後
  UNION ALL SELECT '表示', json_array(json(r)) FROM 結果 WHERE NOT EXISTS(SELECT 1 FROM 後);
-- ■ show-list.sql
-- 禁止語の一覧(語の数と項目の数の見出しと、項目ごとの表)を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/show-list.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 先に: まとめ.sql/登録の状態.sql
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (SELECT * FROM 共通の止まり UNION ALL SELECT 29, 道 || ' がない', '設定のフォルダのパスを確かめてから、もう一度実行する', 5 FROM 今 WHERE i = 0 AND j IS NULL) ORDER BY 順;
CREATE VIEW 項目 AS SELECT n AS i, v, 語 FROM 項;
-- 表の列の区切りと行の区切りに読まれないように、| の前に \ を置き、改行を空白にする
CREATE VIEW 欄(i, n, s) AS SELECT i, n, replace(replace(replace(ifnull(s, ''), '|', '\|'), char(13, 10), ' '), char(10), ' ') FROM (
  SELECT i, 0 AS n, 語 AS s FROM 項目
  UNION ALL SELECT i, 1, v ->> 'usage' FROM 項目
  UNION ALL SELECT i, 2, (SELECT group_concat(k.value, ' / ' ORDER BY k.key) FROM json_each(v, '$.flagged') k) FROM 項目
  UNION ALL SELECT i, 3, (SELECT group_concat(k.value, ' / ' ORDER BY k.key) FROM json_each(v, '$.allowed') k) FROM 項目
  UNION ALL SELECT i, 4, v ->> 'replacement' FROM 項目);
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, '禁止語の一覧(' || count(DISTINCT ifnull(語, '')) || ' 語、' || count(*) || ' 項目)' || char(10) FROM 項目
  UNION ALL SELECT 1, 0, '登録された語はありません。' WHERE NOT EXISTS(SELECT 1 FROM 項目)
  UNION ALL SELECT 1, 0, '| 語 | 止める形 | 当てる例文 | 当てない例文 | 言い換え |' || char(10) || '|---|---|---|---|---|' WHERE EXISTS(SELECT 1 FROM 項目)
  UNION ALL SELECT 2, i, '| ' || group_concat(s, ' | ' ORDER BY n) || ' |' FROM 欄 GROUP BY i;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行));
-- ■ textlintの結果.sql
-- 検査せずに通すかと、textlint の終了コードから決める hook の終了コードと、指摘の前に添える文。textlint-hook.js の run が使う
-- 入力: 結果=<{ 段: 前, 読めた: 標準入力を JSON として読めたか, 有: 対象のファイルがあるか } か { 段: 後, 終了: textlint の終了コード。シグナルなどで終了コードがないときは null }>
-- 出す物の 答え: 段 前 は { 終了: 0 は検査せずに通す、null は検査へ進む }。段 後 は { 終了: 0 は合格、2 は指摘か失敗, 失敗の文: null か [設定の道の前の文, 後の文] }
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- textlint は、指摘があるときに 1、設定を読めないなどの失敗のときにほかの値で終わる
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE 中身 ->> '$."段"'
  -- 標準入力が JSON でないときと、対象のファイルがないときは、通す
  WHEN '前' THEN json_object('終了', iif(中身 ->> '$."読めた"' AND 中身 ->> '$."有"', NULL, 0))
  ELSE json_object(
    '終了', iif(中身 ->> '$."終了"' IS 0, 0, 2),
    '失敗の文', CASE WHEN 中身 ->> '$."終了"' IS 0 OR 中身 ->> '$."終了"' IS 1 THEN NULL
      ELSE json_array('textlint が検査できない。', ' と、同じフォルダの ai-words-dict.json の形を確かめる。' || char(10)) END)
  END
  FROM ファイル WHERE 名前 = '結果';
-- ■ 分ける.sql
-- 追加と変更の語の例文と、前の試験で通らなかった項目の例文の形態素を、同じ語の今の項目と並べて出し、番号と形の一覧.json を書く
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/分ける.sql --事実 形態素解析と検査を動かす.mjs 動作:=分ける 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は出した。1 は JSON が形に合わない。2 は引数の不足。5 は、読めないか書けない。8 は前提ツールの kuromojin がないか、壊れている
-- 先に: まとめ.sql/登録の状態.sql
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 = '試験の結果' UNION ALL SELECT * FROM 動かない止まり) ORDER BY 順;
CREATE TABLE 通らない AS SELECT e.key AS i, e.value ->> '語' AS 語, e.value ->> '使い方' AS 使い方, e.value -> '例文' AS 例文 FROM 読, json_each(j, '$.項目') e WHERE 名 = '試験の結果' AND e.value ->> '合否' = '通らない';
-- 変更の内容にない今の項目を直す組が 2 件以上あっても区別できるように、今の項目 1 件ごとに、変更の件数のあとの番号を割り当てる
CREATE TABLE 直す番号 AS SELECT n, n + (SELECT count(*) FROM 頼) AS 番 FROM 項;
CREATE TABLE 例 AS SELECT row_number() OVER (ORDER BY 組, i, o, k) AS e, * FROM (
  SELECT 1 AS 組, n AS i, 1 AS o, x.key AS k, '当てる例文' AS 札, x.value AS 文 FROM 頼, json_each(v, '$.当てる例文') x
  UNION ALL SELECT 1, n, 2, x.key, '当てない例文', x.value FROM 頼, json_each(v, '$.当てない例文') x
  UNION ALL SELECT 2, i, 1, x.key, '期待は「' || (x.value ->> '期待') || '」、実際は「' || (x.value ->> '実際') || '」の例文', x.value ->> '文' FROM 通らない, json_each(例文) x);
CREATE TABLE 語 AS SELECT e, t.key AS t, t.value ->> 'surface_form' AS 文中, t.value ->> 'basic_form' AS 見出し, t.value ->> 'pos' AS 品詞, t.value ->> 'pos_detail_1' AS 細 FROM ファイル f, json_each(f.中身) s, json_each(s.value) t JOIN 例 ON 例.文 = s.key WHERE f.名前 = '形態素';
-- 形が変わる品詞は、辞書の見出しの形で書くと、すべての活用に当たる。kuromojin が見出しを持たない語は「*」になるので、文中の形で書く
CREATE TABLE 分け AS SELECT e, group_concat(文中 || '/' || 品詞 || '/' || 細 || '/' || 見出し || '(' || iif(品詞 IN ('動詞', '形容詞', '助動詞') AND 見出し <> '*', 'basic_form', 'surface_form') || ')', ' | ' ORDER BY t) AS s FROM 語 GROUP BY e;
CREATE VIEW 行(組, i, o, k, s) AS
  SELECT 1, n, 0, 0, '変更の番号 ' || n || ': ' || 語 || '(種別: ' || (v ->> '種別') || '、使い方: ' || (v ->> '使い方') || '、言い換え: ' || (v ->> '言い換え') || ')' FROM 頼
  UNION ALL SELECT 組, i, o, k, '- ' || 札 || ': ' || 文 || char(10) || '  - 形態素: ' || ifnull(s, '') FROM 例 LEFT JOIN 分け USING (e)
  UNION ALL SELECT 1, 頼.n, 3, 項.n, '- 今の項目の番号 ' || 項.n || ': ' || 項.v FROM 頼 JOIN 項 USING (語)
  UNION ALL SELECT 2, i, 0, 0, '前の試験で通らなかった項目: ' || 語 || '(使い方: ' || 使い方 || ')' FROM 通らない
  UNION ALL SELECT 2, i, 3, n, '- 直す組の変更の番号: ' || 番 || char(10) || '- 今の項目の番号 ' || n || ': ' || v FROM 通らない JOIN 項 USING (語) JOIN 直す番号 USING (n) WHERE 語 NOT IN (SELECT 語 FROM 頼);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '動かす', json_object('文', json((SELECT json_group_array(文) FROM (SELECT DISTINCT 文 FROM 例))))
  UNION ALL SELECT '表示', json_array(ifnull((SELECT group_concat(s, char(10) ORDER BY 組, i, o, k) FROM 行), ''))
  UNION ALL SELECT '書く', json_array(json_object('先', 道(tmp, '番号と形の一覧.json'), '形', '../references/番号と形の一覧.schema.json', 'json', json_object('版', '1',
    '変更の番号', json((SELECT json_group_array(n ORDER BY n) FROM (SELECT n FROM 頼 UNION SELECT 番 FROM 直す番号))), '今の項目の番号', json((SELECT json_group_array(n ORDER BY n) FROM 項)),
    '例文の形', json((SELECT json_group_array(f ORDER BY o) FROM (SELECT f, min(o) AS o FROM (SELECT 文中 AS f, e * 100000 + t * 2 AS o FROM 語 UNION ALL SELECT 見出し, e * 100000 + t * 2 + 1 FROM 語) GROUP BY f)))))) FROM 場
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({最初})', '次', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5);
-- ■ 変更の種別.sql
-- 変更の内容の種別に「決まらない」がないか。入力: 変更=<変更の内容の JSON>(形は references/変更の内容.schema.json)
-- 案内: {"名": ["変更"], "ない": "一時フォルダに書けるかを確かめてから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('変更');
CREATE TABLE 開き AS SELECT group_concat(j.value ->> '語', '、') 語 FROM ファイル f, json_each(f.中身, '$.追加と変更') j WHERE f.名前 = '変更' AND j.value ->> '種別' = '決まらない';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '追加か変更かが決まらない語がある(' || 語 || ')', '挙がった語を新しく追加するのか、今の登録を変えるのかを書き加えてから、もう一度依頼する', 6 FROM 開き WHERE 語 IS NOT NULL;
-- ■ 書いたあと.sql
-- 書いた辞書と設定と settings.json が案と同じ中身かと、登録した hook のスクリプトが動くかを確かめる
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/書いたあと.sql --事実 形態素解析と検査を動かす.mjs 動作:=書いたあと 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は同じで動く。1 は JSON が形に合わない。2 は引数の不足。5 は読めない。6 は中身が案と違う。7 は hook が動かない。8 は前提ツールがないか、壊れている
-- 先に: まとめ.sql/登録の状態.sql
CREATE VIEW 違う AS SELECT group_concat(道, '、' ORDER BY i) AS s FROM 今 WHERE 案 IS NOT NULL AND 案 <> 'null' AND 鍵(json_object('x', json(案)), 'x', '') <> 鍵(json_object('x', json(j)), 'x', '');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, iif(終了 = 7, (SELECT 設定 FROM 登録) || ' が使う規則が、ツールのフォルダにあるかを確かめてから、もう一度実行する', 次), 終了 FROM (
  SELECT * FROM 共通の止まり
  UNION ALL SELECT 45, 案道 || ' を読めないか、JSON として解析できない' || coalesce('(' || JSONの誤り(案道) || ')', ''), 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する', 5 FROM 今 WHERE 案 IS NULL AND 在るか(案道)
  UNION ALL SELECT 50, '書いた中身が案と違う(' || s || ')', 'ファイルの権限と、同じファイルを書くほかのプログラムがないかを確かめてから、もう一度実行する', 6 FROM 違う WHERE s IS NOT NULL
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 動かない止まり
  UNION ALL SELECT 70, '登録した hook のスクリプトが、書いた設定で動かない(' || 値.値 || ')', iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 設定 || ' の中身を確かめてから、もう一度実行する'), iif(具, 8, 7) FROM 値, ファイル, 登録, (SELECT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = 'パッケージがない' AND 中身 = 'true') AS 具) WHERE 値.名前 = 'hook の一行' AND ファイル.名前 = 'hook の終了' AND 中身 <> '0') ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '動かす', json_object('ファイル', 解く(道(tmp, 'hook の確かめ.md')), '設定', 設定, '本体', 本体) FROM 場, 登録;
-- ■ 案.sql
-- 禁止語の辞書と textlint の設定と hooks の登録の案を、一時フォルダの 案/ に書く。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/まとめ.sql/案.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 先に: まとめ.sql/登録の状態.sql
-- 消してよい: {"フォルダ": "{一時}/案", "名前": "settings.json"}
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 IN ('語の項目', '見送った項目')
  UNION ALL SELECT 55, 道 || ' の hooks.PostToolUse が配列でない', 'settings.json の hooks の形を直してから、もう一度実行する', 9 FROM 元, 今 WHERE i = 2 AND (ifnull(json_type(元.j, '$.hooks'), 'null') NOT IN ('null', 'object') OR ifnull(json_type(元.j, '$.hooks.PostToolUse'), 'null') NOT IN ('null', 'array'))) ORDER BY 順;

-- settings.json。hook は並びの順に動くので、古い形があるときは最初の古い項目の位置に、ないときは最後に、新しい項目を置く
CREATE TABLE 新しい項目 AS SELECT json_set(t, '$.hooks[0].command', replace(replace(replace(t ->> '$.hooks[0].command', '<スクリプト>', スクリプト), '<設定>', 設定), '<本体>', 本体)) AS v FROM 登録, (SELECT 読み解く(全文(つなぐ(assets, 'hooks の項目.json'))) AS t FROM 場);
CREATE TABLE 古い AS SELECT DISTINCT i FROM フック, 登録 WHERE instr(c, 設定);
CREATE TABLE 並べる AS
  SELECT DISTINCT i, 1 AS k, v FROM フック WHERE i NOT IN (SELECT i FROM 古い)
  -- 同じ項目に並ぶ、別のコマンドを消さないように、古い形のコマンドだけを除いて残す
  UNION ALL SELECT i, 1, json_set(v, '$.hooks', json_group_array(json(hv) ORDER BY k)) FROM フック, 登録 WHERE i IN (SELECT i FROM 古い) AND NOT instr(c, 設定) GROUP BY i, v
  UNION ALL SELECT ifnull((SELECT min(i) FROM 古い), 1e9), 0, v FROM 新しい項目;
CREATE VIEW 設定の案 AS SELECT json_set(CASE WHEN ifnull(json_type(j, '$.hooks'), 'null') = 'null' THEN json_set(j, '$.hooks', json('{}')) ELSE j END, '$.hooks.PostToolUse', json((SELECT json_group_array(json(v) ORDER BY i, k) FROM 並べる))) AS v FROM 元, 状態 WHERE hooks <> 'あり';

-- 辞書。変更の件数を超える番号の組は、今の項目を直す組で、語と言い換えを今の項目から取る
CREATE TABLE 置 AS SELECT r.key AS k, r.value ->> '変更の番号' AS 番, r.value ->> '今の項目の番号' AS n FROM 読, json_each(j, '$.置き換え') r WHERE 名 = '語の項目';
CREATE TABLE 組 AS SELECT k, 番, v, (SELECT min(n) FROM 置 WHERE 置.番 = g.番) AS 前, ifnull(
    (SELECT json_object('word', 頼.v -> '語', 'replacement', 頼.v -> '言い換え') FROM 頼 WHERE 頼.n = g.番),
    (SELECT json_object('word', 項.v -> 'word', 'replacement', 項.v -> 'replacement') FROM 置 JOIN 項 USING (n) WHERE 置.番 = g.番 ORDER BY 置.k LIMIT 1)) AS 依頼
  FROM (SELECT e.key AS k, e.value ->> '変更の番号' AS 番, e.value AS v FROM 読, json_each(j, '$.項目の組') e WHERE 名 = '語の項目') g;
-- 一覧で同じ語の項目が続くように、置き換えるときは最も前の位置に、ほかは同じ語の最後の項目の後ろに置く
CREATE TABLE 位置 AS SELECT *, coalesce(前, (SELECT max(項.n) FROM 項 WHERE 項.語 = 依頼 ->> 'word'), 1e9) AS slot FROM 組;
CREATE TABLE 新しい辞書 AS SELECT slot, o, k, 読み直す(v) AS v FROM (
  SELECT n AS slot, 0 AS o, 0 AS k, v FROM 項 WHERE NOT EXISTS(SELECT 1 FROM 削 WHERE 削.語 = 項.語) AND n NOT IN (SELECT n FROM 置)
  UNION ALL SELECT slot, 1 + 位置.k, e.key, json_remove(json_object('word', 依頼 -> 'word', 'usage', e.value ->> 'usage', 'flagged', e.value -> 'flagged', 'allowed', e.value -> 'allowed', 'replacement', 依頼 -> 'replacement', 'message', e.value ->> 'message', 'tokens', e.value -> 'tokens'),
    CASE WHEN 依頼 ->> 'word' IS NULL THEN '$.word' ELSE '$.無い' END, CASE WHEN 依頼 ->> 'replacement' IS NULL THEN '$.replacement' ELSE '$.無い' END)
    FROM 位置, json_each(v, '$.項目') e WHERE 前 IS NOT NULL OR NOT EXISTS(SELECT 1 FROM 置 JOIN 組 g USING (番) WHERE 置.n = 位置.slot AND g.k > 位置.k));
CREATE VIEW 案 AS
  SELECT 'ai-words-dict.json' AS 名前, json_set(ifnull(j, '{}'), '$.entries', json((SELECT json_group_array(json(v) ORDER BY slot, o, k) FROM 新しい辞書 WHERE v NOT IN (SELECT v ->> '項目の文字列' FROM 見送り)))) AS v FROM 今 WHERE i = 0
  UNION ALL SELECT '.textlintrc.json', ifnull(j, 読み解く(全文(つなぐ(assets, 'textlintrc.json')))) FROM 今, 場 WHERE i = 1
  UNION ALL SELECT 'settings.json', v FROM 設定の案;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json_object('先', 道(道(tmp, '案'), 名前), 'json', json(v))) FROM 案, 場
  UNION ALL SELECT '消す', json_array(道(道(tmp, '案'), 'settings.json')) FROM 場 WHERE NOT EXISTS(SELECT 1 FROM 設定の案)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない。', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5)
  UNION ALL SELECT '消せない', json_object('理由', '{先} に書けない。', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5);
-- ■ 登録の状態.sql
-- 今の辞書と設定と settings.json と、一時フォルダの JSON を読み、止まる理由と、登録の状態と、変更を反映した中身を表にする。ほかの決まりが「-- 先に:」で読む
-- 入力: 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。設定のフォルダと settings.json の相対の道は、実行した場所(作業フォルダ)からの道
-- 終了コード: 1 は JSON が形に合わない。2 は引数の不足。8 は前提ツールがない。5 は、ファイルがないか、読めない。9 は、settings.json の hooks が決まった形でない
CREATE TABLE 要る入力(名前 TEXT);
-- Windows の区切りも / にして、settings.json の command と比べる字を OS によらず同じにする
CREATE TABLE 場 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, 解く(ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ツール'), '')) AS tools,
  つなぐ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 'assets') AS assets, substr(道('a', 'b'), 2, 1) AS 区切り;
CREATE TABLE 読 AS SELECT 順, 名, p AS 道, 在るか(p) AS 在る, 読み解く(全文(p)) AS j FROM (
  SELECT column1 AS 順, column2 AS 名, 道(tmp, column2 || '.json') AS p FROM 場, (VALUES (10, '変更の内容'), (30, '語の項目'), (40, '試験の結果'), (50, '見送った項目')));
CREATE TABLE 変更 AS SELECT j, 解く(j ->> '設定のフォルダ') AS 設定 FROM 読 WHERE 名 = '変更の内容';
-- 設定のフォルダの隣に .claude を置くプロジェクトの形に合わせて、既定の道を決める
CREATE TABLE 今 AS SELECT i, 名, 案名, replace(p, 区切り, '/') AS 道, 在るか(p) AS 在る, 読み解く(全文(p)) AS j, 道(道(tmp, '案'), 案名) AS 案道, 読み解く(全文(道(道(tmp, '案'), 案名))) AS 案 FROM 場, (
  SELECT 0 AS i, '禁止語の辞書' AS 名, 'ai-words-dict.json' AS 案名, つなぐ(設定, 'ai-words-dict.json') AS p FROM 変更 WHERE 設定 IS NOT NULL
  UNION ALL SELECT 1, 'textlint の設定', '.textlintrc.json', つなぐ(設定, '.textlintrc.json') FROM 変更 WHERE 設定 IS NOT NULL
  UNION ALL SELECT 2, 'hooks の登録', 'settings.json', CASE WHEN j ->> 'settings.json のパス' = 'ユーザーのチャット入力にない' THEN つなぐ(つなぐ(親(設定), '.claude'), 'settings.json') ELSE 解く(j ->> 'settings.json のパス') END FROM 変更 WHERE 設定 IS NOT NULL);
CREATE TABLE 形 AS SELECT 名, 形の外れ(つなぐ(つなぐ(親(assets), 'references'), 名 || '.schema.json'), 道) AS r FROM 読, 場 WHERE j <> 'null';
-- 名ごとの、読めない理由と形の外れ。どの名で止まるかは、読む側が決める
CREATE TABLE 止まる AS
  SELECT 順, 名, 道 || ' を読めないか、JSON として解析できない' AS 理由, 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する' AS 次, 5 AS 終了 FROM (SELECT 順, 名, 道, 在る, j FROM 読 UNION ALL SELECT 20 + i, 名, 道, 在る, j FROM 今) WHERE 在る AND j IS NULL
  UNION ALL SELECT 順, 名, CASE r ->> 'code' WHEN 1 THEN 道 || ' が形のファイル ' || 名 || '.schema.json に合わない(' || (SELECT group_concat(value, ' / ') FROM json_each(r, '$.lines')) || ')' ELSE 道 || ' を形のファイルで確かめられない(' || (r ->> '$.lines[0]') || ')' END,
    CASE r ->> 'code' WHEN 1 THEN '外れの行の直し方のとおりに JSON を直してから、もう一度実行する' ELSE 'スキルを入れ直してから、もう一度実行する' END, CASE WHEN r ->> 'code' = 1 THEN 1 ELSE 5 END FROM 形 JOIN 読 USING (名) WHERE r ->> 'code' > 0
  UNION ALL SELECT 11, '変更の内容', 道 || ' がない', 'スキルを最初から実行し直す', 5 FROM 読 WHERE 名 = '変更の内容' AND ifnull(j, 'null') = 'null' AND (j IS NOT NULL OR NOT 在る)
  UNION ALL SELECT 23, 名, 道 || ' が、項目の配列 entries を持つ JSON でない', '辞書のファイルを、entries の配列を持つ形に直してから、もう一度実行する', 5 FROM 今 WHERE i = 0 AND j <> 'null'
    AND (ifnull(json_type(j, '$.entries'), '') <> 'array' OR EXISTS(SELECT 1 FROM json_each(CASE json_type(j, '$.entries') WHEN 'array' THEN j -> '$.entries' ELSE '[]' END) WHERE type NOT IN ('object', 'array')));
-- 解析できない JSON は、読めなくなった位置を理由に添える
UPDATE 止まる SET 理由 = 理由 || coalesce('(' || JSONの誤り(substr(理由, 1, instr(理由, ' を読めないか、') - 1)) || ')', '') WHERE 理由 GLOB '* を読めないか、JSON として解析できない';
-- どの決まりも、この順で先に止まる
CREATE VIEW 共通の止まり(順, 理由, 次, 終了) AS
  SELECT 0, '引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/登録の状態.sql" 一時:="<一時フォルダのパス>" ツール:="<ツールのフォルダのパス>" の形で実行する', 2 FROM 場 WHERE tmp = '' OR ifnull((SELECT 値 FROM 値 WHERE 名前 = 'ツール'), '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 順 < 30;
-- 形態素解析と検査を動かす.mjs が返した、パッケージが動かない理由
CREATE VIEW 動かない止まり(順, 理由, 次, 終了) AS SELECT 60, 中身 ->> 0, 中身 ->> 1, ifnull(中身 ->> 2, 5) FROM ファイル WHERE 名前 = '動かない';

UPDATE 読 SET j = NULL WHERE j = 'null';
UPDATE 今 SET j = NULL WHERE j = 'null';
CREATE TABLE 項 AS SELECT e.key + 1 AS n, e.value AS v, e.value ->> 'word' AS 語 FROM 今, json_each(j, '$.entries') e WHERE i = 0 AND NOT EXISTS(SELECT 1 FROM 止まる WHERE 順 = 23);
CREATE TABLE 頼 AS SELECT e.key + 1 AS n, e.value AS v, e.value ->> '語' AS 語 FROM 変更, json_each(j, '$.追加と変更') e;
CREATE TABLE 削 AS SELECT e.key AS i, e.value AS 語 FROM 変更, json_each(j, '$.削除') e;
CREATE TABLE 見送り AS SELECT e.key AS i, e.value AS v FROM 読, json_each(j, '$.見送った項目') e WHERE 名 = '見送った項目';

-- 登録に使う 3 つの道。スキルのフォルダは、ツールのフォルダの 1 つ上にある
CREATE TABLE 登録 AS SELECT replace(親(tools), 区切り, '/') || '/scripts/textlint-hook.js' AS スクリプト, replace(設定, 区切り, '/') || '/.textlintrc.json' AS 設定, replace(tools, 区切り, '/') || '/node_modules/textlint/bin/textlint.js' AS 本体 FROM 場, 変更;
CREATE TABLE 元 AS SELECT ifnull((SELECT j FROM 今 WHERE i = 2), '{}') AS j;
CREATE TABLE フック AS SELECT p.key AS i, p.value AS v, h.key AS k, ifnull(h.value ->> 'command', '') AS c, h.value AS hv FROM 元, json_each(CASE json_type(j, '$.hooks.PostToolUse') WHEN 'array' THEN j -> '$.hooks.PostToolUse' ELSE '[]' END) p
  LEFT JOIN json_each(CASE WHEN p.type = 'object' AND json_type(p.value, '$.hooks') = 'array' THEN p.value -> '$.hooks' ELSE '[]' END) h;
CREATE TABLE 状態 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM フック, 登録 WHERE instr(c, スクリプト) AND instr(c, 設定) AND instr(c, 本体)) THEN 'あり' WHEN EXISTS(SELECT 1 FROM フック, 登録 WHERE instr(c, 設定)) THEN '古い形' ELSE 'なし' END AS hooks;
-- ■ 試験する.sql
-- 辞書の案のすべての項目の例文を textlint で検査した結果から、試験の結果.json を書き、次に行うことと残っている問題を出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/試験する.sql --事実 形態素解析と検査を動かす.mjs 動作:=試験する 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>
-- 終了コード: 0 は試した。1 は前の試験の結果が形に合わない。2 は引数の不足。8 は前提ツールがないか、壊れている。5 は、読めないか書けないか、textlint が動かない
-- 先に: まとめ.sql/登録の状態.sql
CREATE TABLE 案 AS SELECT 道(tmp, '案') AS 道, 読み解く(全文(道(tmp, '案/ai-words-dict.json'))) AS j FROM 場;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり WHERE 順 = 0
  UNION ALL SELECT 1, 道 || ' に辞書か設定の案がない', 'スキルを最初から実行し直す', 5 FROM 案 WHERE ifnull(j, 'null') = 'null' OR NOT 在るか(道(道, '.textlintrc.json'))
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 = '試験の結果'
  -- textlint の終了コードが 0 か 1 で、指摘の行を読めたときだけ、検査できたとする
  UNION ALL SELECT 60, 'textlint が検査できない(' || (SELECT 中身 ->> 0 FROM ファイル WHERE 名前 = 'textlint の一行') || ')', iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', '辞書と設定の JSON の形を確かめてから、もう一度実行する'), iif(具, 8, 5)
    FROM ファイル, (SELECT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = 'パッケージがない' AND 中身 = 'true') AS 具) WHERE 名前 = 'textlint の終了' AND NOT (中身 IN ('0', '1') AND EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '行'))
  UNION ALL SELECT * FROM 動かない止まり) ORDER BY 順;
CREATE TABLE 辞 AS SELECT e.key AS i, e.value AS v FROM 案, json_each(j, '$.entries') e;
-- 例文は 1 行おきに書くので、k 番目(0 から数える)の例文は、2k + 1 行目にある
CREATE TABLE 例 AS SELECT row_number() OVER (ORDER BY i, o, x) - 1 AS k, i, 文, 期待 FROM (
  SELECT i, 0 AS o, x.key AS x, x.value AS 文, '当たる' AS 期待 FROM 辞, json_each(v, '$.flagged') x UNION ALL SELECT i, 1, x.key, x.value, '当たらない' FROM 辞, json_each(v, '$.allowed') x);
CREATE TABLE 当 AS SELECT DISTINCT value AS 行 FROM ファイル, json_each(中身) WHERE 名前 = '行';
CREATE TABLE 見た AS SELECT *, CASE WHEN 2 * k + 1 IN (SELECT 行 FROM 当) THEN '当たる' ELSE '当たらない' END AS 実際 FROM 例;
CREATE TABLE 項目 AS SELECT i, 字(ifnull(v ->> 'word', '語の欄がない項目')) AS 語, 字(ifnull(v ->> 'usage', '使い方の欄がない')) AS 使い方, (SELECT count(*) FROM 見た WHERE 見た.i = 辞.i AND 期待 <> 実際) AS 外れ,
  (SELECT json_group_array(json_object('文', 文, '期待', 期待, '実際', 実際) ORDER BY k) FROM 見た WHERE 見た.i = 辞.i) AS 例文 FROM 辞;
-- 使い方の文は直すたびに変わり得るので、語と例文が同じ項目を、前の回と同じ項目と見なす
CREATE TABLE 残り AS SELECT 今回, 語, (SELECT json_group_array(x.value ->> '文' ORDER BY x.key) FROM json_each(例文) x) AS 文 FROM (
  SELECT 1 AS 今回, 語, 例文 FROM 項目 WHERE 外れ UNION ALL SELECT 0, e.value ->> '語', e.value -> '例文' FROM 読, json_each(j, '$.項目') e WHERE 名 = '試験の結果' AND e.value ->> '合否' = '通らない');
CREATE VIEW 次 AS SELECT CASE WHEN 今 = 0 THEN '書く前の確認へ進む' WHEN 前 = 0 THEN '項目を直す' WHEN 今 >= 前 OR EXISTS(SELECT 1 FROM 残り a JOIN 残り b USING (語, 文) WHERE a.今回 AND NOT b.今回) THEN '進展がないので聞く' ELSE '項目を直す' END AS 行う FROM (SELECT ifnull(sum(今回), 0) AS 今, count(*) - ifnull(sum(今回), 0) AS 前 FROM 残り);
CREATE VIEW 外れた文 AS SELECT i, 期待, group_concat('「' || 文 || '」', '' ORDER BY k) AS s FROM 見た WHERE 期待 <> 実際 GROUP BY i, 期待;
CREATE VIEW 残っている問題 AS SELECT ifnull('残っている問題:' || char(10) || group_concat('- ' || 語 || '(' || 使い方 || '): 当たらなかった当てる例文は' || ifnull((SELECT s FROM 外れた文 o WHERE o.i = 項目.i AND 期待 = '当たる'), 'なし') || '、当たった当てない例文は' || ifnull((SELECT s FROM 外れた文 o WHERE o.i = 項目.i AND 期待 = '当たらない'), 'なし'), char(10) ORDER BY i)
  || char(10) || '原因の見立て: 当てる例文と当てない例文の前後の形が同じで、意味だけが違う', 'なし') AS s FROM 項目 WHERE 外れ;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '動かす', json_object('文', json((SELECT json_group_array(文 ORDER BY k) FROM 例)), 'ファイル', 道(tmp, '試験の例文.md'), '設定', 道(道, '.textlintrc.json')) FROM 案, 場
  UNION ALL SELECT '表示', json_array(json_object('次に行うこと', 行う, '残っている問題', s)) FROM 次, 残っている問題
  UNION ALL SELECT '書く', json_array(json_object('先', 道(tmp, '試験の結果.json'), '形', '../references/試験の結果.schema.json', 'json', json_object('版', '1', '項目',
    json((SELECT json_group_array(json_object('語', 語, '使い方', 使い方, '合否', iif(外れ, '通らない', '通った'), '例文', json(例文)) ORDER BY i) FROM 項目))))) FROM 場
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({最初})', '次', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5);
