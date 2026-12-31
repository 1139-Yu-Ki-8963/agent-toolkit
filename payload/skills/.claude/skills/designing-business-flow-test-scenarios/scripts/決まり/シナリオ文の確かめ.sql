-- 目的: シナリオの案かシナリオの JSON の欄「シナリオ」の各件のシナリオ文と欄「要素」が、assets/シナリオ文の書き方.json の決まりに合うかを確かめる(references/シナリオ文の書き方.md の決まり)
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/シナリオ文の確かめ.sql --BOMを残す --終了 案=2,2 --終了 決まり=2,2 案=<JSON> 決まり=<シナリオ文の書き方.json> 工程:=<結合か総合。空なら欄「工程」>
-- 終了: 0 は全件合格。1 は外れがある。2 は引数の誤りか、ファイルを読めないか、工程が分からない
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('案', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('決まり', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('工程', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する');
CREATE TABLE 決 AS SELECT 中身 j FROM ファイル WHERE 名前 = '決まり';
CREATE TABLE 工 AS SELECT ifnull(nullif((SELECT 値 FROM 値 WHERE 名前 = '工程'), ''), (SELECT CASE WHEN json_type(中身) = 'object' THEN 中身 ->> '$.工程' END FROM ファイル WHERE 名前 = '案')) 工程;
CREATE TABLE 件 AS SELECT s.key i, CASE WHEN s.type = 'object' THEN s.value ELSE '{}' END sc FROM ファイル f, json_each(CASE WHEN json_type(f.中身, '$.シナリオ') = 'array' THEN f.中身 -> '$.シナリオ' ELSE '[]' END) s WHERE f.名前 = '案';
-- 仮に決めた点の参照【<key>】は、最後の「。」のあとだけに置くので、末尾の並びを除いて見る
CREATE TABLE 本(i INTEGER, b TEXT);
INSERT INTO 本 WITH RECURSIVE r(i, b) AS (
  SELECT i, ifnull(字(sc ->> '$.シナリオ文'), '') FROM 件
  UNION ALL SELECT i, substr(b, 1, length(b) - length(全部の語('【[^【】]*】$', b) ->> '$[0]')) FROM r WHERE b REGEXP '【[^【】]*】$'
) SELECT i, b FROM r WHERE NOT b REGEXP '【[^【】]*】$';
CREATE TABLE 文 AS SELECT 本.i, 件.sc, 本.b,
  length(本.b) + json_array_length(全部の語('[\uD800-\uDBFF]', 本.b)) 字数,
  length(本.b) - length(replace(本.b, '、', '')) 読点 FROM 本 JOIN 件 USING (i);
CREATE TABLE 外れ(i INTEGER, a INTEGER, b INTEGER, 内容 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT i, 1, 0, '仮に決めた点の参照が文の中にある', '【<key>】は、最後の「。」のあとに付ける' FROM 文 WHERE instr(b, '【') > 0;
INSERT INTO 外れ SELECT i, 2, 0, '文が「。」で終わらない', '文を「。」で終える' FROM 文 WHERE substr(b, -1) IS NOT '。';
INSERT INTO 外れ SELECT i, 2, 0, '2 文以上ある', 'シナリオ文は 1 文にする' FROM 文 WHERE substr(b, -1) = '。' AND instr(substr(b, 1, length(b) - 1), '。') > 0;
INSERT INTO 外れ SELECT i, 3, 0, 字数 || ' 字で、上限 ' || (j ->> '$.字数の上限') || ' 字を超える', '要素の語句を短くする' FROM 文, 決 WHERE 字数 > j ->> '$.字数の上限';
INSERT INTO 外れ SELECT i, 4, 0, '読点が ' || 読点 || ' 個で、上限 ' || (j ->> '$.読点の上限') || ' 個を超える', '読点を減らす' FROM 文, 決 WHERE 読点 > j ->> '$.読点の上限';
INSERT INTO 外れ SELECT i, 5, w.key, 'コロン「' || w.value || '」がある', '「<項目>が<値>」のように言葉でつなぐ' FROM 文, 決, json_each(決.j, '$.禁止の文字') w WHERE instr(b, w.value) > 0;
-- 同じ語を続けて、か「の」をはさんで重ねた並び(漢字かカタカナの 2 字以上)
INSERT INTO 外れ SELECT i, 6, 0, '同じ語「' || (分ける(b, '([\p{Script=Han}\p{Script=Katakana}ー]{2,})の?\1') ->> '$[1]') || '」が重なっている', '重なった語を 1 つにする'
  FROM 文 WHERE b REGEXP '([\p{Script=Han}\p{Script=Katakana}ー]{2,})の?\1';
INSERT INTO 外れ SELECT i, 7, w.key, '並び「' || w.value || '」がある', '重なった字を 1 つにする' FROM 文, 決, json_each(決.j, '$.重なりの並び') w WHERE instr(b, w.value) > 0;
INSERT INTO 外れ SELECT i, 8, w.key, '資料にない言い方「' || w.value || '」がある', '資料が書く開始条件か条件の値を書く' FROM 文, 決, json_each(決.j, '$.資料にない言い方') w WHERE instr(b, w.value) > 0;
CREATE TABLE 欄 AS SELECT 文.i, 文.b, n.key k, n.value 名, CASE WHEN json_type(文.sc, '$.要素."' || n.value || '"') = 'text' THEN 刈る(文.sc ->> ('$.要素."' || n.value || '"')) ELSE '' END v
  FROM 文, 工, 決, json_each(決.j, '$.要素の欄."' || 工.工程 || '"') n;
INSERT INTO 外れ SELECT i, 9, k, CASE WHEN v = '' THEN '欄 要素 の ' || 名 || ' が空' ELSE '要素の ' || 名 || '「' || v || '」が文にない' END,
  CASE WHEN v = '' THEN '要素の ' || 名 || ' を短い語句で書く' ELSE '要素の語句を、1 字も変えずに文に入れる' END FROM 欄 WHERE v = '' OR instr(b, v) = 0;
-- 総合
CREATE TABLE 総 AS SELECT 文.* FROM 文, 工 WHERE 工程 = '総合';
INSERT INTO 外れ SELECT i, 10, 0, '文が「' || (j ->> '$.総合の文末') || '」で終わらない', 'どの業務の結果まで確かめるかを、「まで。」で終える' FROM 総, 決 WHERE substr(b, -length(j ->> '$.総合の文末')) IS NOT j ->> '$.総合の文末';
INSERT INTO 外れ SELECT i, 11, 0, '英字「' || (分ける(b, '([A-Za-zＡ-Ｚａ-ｚ]+)') ->> '$[1]') || '」がある', '業務の言葉に置き換える' FROM 総 WHERE b REGEXP '[A-Za-zＡ-Ｚａ-ｚ]';
INSERT INTO 外れ SELECT i, 12, w.key, '語「' || w.value || '」がある', '画面名、項目名、表の名前を、業務の言葉に置き換える' FROM 総, 決, json_each(決.j, '$.総合で禁止の語') w WHERE instr(b, w.value) > 0;
INSERT INTO 外れ SELECT i, 13, s.key, '画面名「' || (s.value ->> '$.名前') || '」がある', '業務の言葉に置き換える'
  FROM 総, json_each(CASE WHEN json_type(sc, '$.流れ') = 'array' THEN sc -> '$.流れ' ELSE '[]' END) s
  WHERE s.type = 'object' AND s.value ->> '$.種類' = '画面' AND ifnull(s.value ->> '$.名前', '') <> '' AND instr(b, s.value ->> '$.名前') > 0;
-- 要素を、ほかの欄に写した値と同じにする
CREATE TABLE 写す(工程 TEXT, a INTEGER, 欄 TEXT, 要素 TEXT);
INSERT INTO 写す VALUES('総合', 14, '担い手', '誰が'), ('総合', 15, '始まりの状態', '状態'), ('総合', 16, '期待する業務の結果', '結果まで'), ('結合', 19, '期待する業務の結果', '渡った先');
INSERT INTO 外れ SELECT i, w.a, 0, '欄 ' || w.欄 || ' が、要素の語句「' || (sc ->> ('$.要素."' || w.要素 || '"')) || '」と違う', '欄 ' || w.欄 || ' に要素の語句を写す'
  FROM 文, 工 JOIN 写す w ON w.工程 = 工.工程
  WHERE json_type(sc, '$."' || w.欄 || '"') IS NOT NULL AND ifnull(sc ->> ('$.要素."' || w.要素 || '"'), '') NOT IN ('', 0)
    AND (json_type(sc, '$."' || w.欄 || '"') IN ('object', 'array') OR (sc ->> ('$."' || w.欄 || '"')) IS NOT (sc ->> ('$.要素."' || w.要素 || '"')));
-- 結合
CREATE TABLE 結 AS SELECT 文.*, 刈る(ifnull(字(sc ->> '$.要素.渡った先'), '')) 先, ifnull(sc ->> '$.要素.どこへ', '') どこへ, ifnull(sc ->> '$.要素.データ', '') データ FROM 文, 工 WHERE 工程 = '結合';
INSERT INTO 外れ SELECT i, 17, 0, '文が、要素の「渡った先」で終わらない', '渡った先の結果で文を終える' FROM 結 WHERE 先 <> '' AND substr(b, -length(先) - 1) IS NOT 先 || '。';
INSERT INTO 外れ SELECT i, 18, 0, '「渡った先」が「どこへ」を繰り返している', '渡った先には、そこで何が登録・表示・更新されるかを書く' FROM 結 WHERE 先 <> '' AND どこへ <> '' AND instr(先, どこへ) > 0;
INSERT INTO 外れ SELECT i, 20, 0, '欄 受け渡すデータ が、要素の「データ」を持たない', '受け渡すデータに、要素の「データ」の語句を入れる' FROM 結
  WHERE データ <> '' AND CASE json_type(sc, '$.受け渡すデータ')
    WHEN 'array' THEN NOT EXISTS(SELECT 1 FROM json_each(sc, '$.受け渡すデータ') e WHERE e.value = データ)
    WHEN 'text' THEN sc ->> '$.受け渡すデータ' <> '' AND instr(sc ->> '$.受け渡すデータ', データ) = 0 ELSE 0 END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, '工程が分からない' 理由, '第 2 引数に「結合」か「総合」を渡す' 直し方, 2 終了, 0 i, 0 a, 0 b FROM 工 WHERE 工程 IS NOT '結合' AND 工程 IS NOT '総合'
  UNION ALL SELECT 'シナリオ「' || CASE WHEN json_type(sc, '$.名前') IS NULL THEN 'undefined' ELSE ifnull(字(sc ->> '$.名前'), 'null') END || '」', 内容, 直し方, 1, 外れ.i, a, b FROM 外れ JOIN 件 USING (i), 工 WHERE 工程 IN ('結合', '総合')
) ORDER BY i, a, b;
CREATE VIEW 知らせ AS SELECT 'シナリオ文の確かめに合った(' || (SELECT count(*) FROM 件) || ' 件)。' 文 WHERE NOT EXISTS(SELECT 1 FROM 問題);
