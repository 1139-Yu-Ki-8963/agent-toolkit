-- make-switch.js が、切り替えを組み立てる前と途中で、止まるかと、引用の行の外れを決める決まり。中止の順を保つために、確かめる所ごとに呼ぶ
-- 入力: 値 段(確かめる所)と、事実(段ごとの欄を持つ 1 つの物)。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替えて渡す
-- 問題の場所: 中止(呼び出しの誤りで中止)、置く場所(切り替えを置く場所を決められない。理由の欄は原因)、外れ(記入の外れ。理由の欄は外れの文)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 箇所(n, ファイル) AS SELECT json_array_length(j, '$."ファイル"'),
  (SELECT group_concat(f, '、' ORDER BY k) FROM (SELECT value AS f, min(key) AS k FROM json_each(j, '$."ファイル"') GROUP BY value)) FROM 事;
CREATE VIEW 行(k, 行) AS SELECT l.key, l.value FROM 事, json_each(j, '$."行"') l WHERE 段 = '終了';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  -- 段 終了 は、make-switch.js の終了コード(1 は直せる外れ、6 は決まらない)を決める
  SELECT '終了', '', '', 1 FROM 事 WHERE 段 = '終了' AND j ->> '$."code"' = 0 AND EXISTS (SELECT 1 FROM 行 WHERE substr(行, 1, 4) = '外れ: ')
  UNION ALL SELECT '終了', COALESCE((SELECT 行 FROM 行 WHERE substr(行, 1, 7) = '決まらない: ' ORDER BY k LIMIT 1), '決まらない: switch'), '', 6 FROM 事 WHERE 段 = '終了' AND j ->> '$."code"' = 6
  UNION ALL
  SELECT '中止', '点検の道が「ブラウザ側」でない(' || (j ->> '$."道"') || ')', '', 2 FROM 事 WHERE 段 = '道' AND NOT (j ->> '$."字か"' AND j ->> '$."道"' = 'ブラウザ側')
  UNION ALL SELECT '中止', '切り替えの組み込みの案を作れない(' || (j ->> '$."何"') || ' を読めない(' || (j ->> '$."誤り"') || '))。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 事 WHERE 段 = '読み'
  UNION ALL SELECT '中止', '点検用のデータのファイルを作れない(' || (j ->> '$."誤り"') || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 事 WHERE 段 = '値の生成' AND j ->> '$."終了"' IS NOT 0
  -- ある は、書く先のパスが JavaScript で真の値かどうか
  UNION ALL SELECT '中止', 'confirmed-input.json の「書く先のパス」がない', '', 2 FROM 事 WHERE 段 = '書く先' AND (NOT j ->> '$."ある"' OR j ->> '$."字"' IS 'なし')
  UNION ALL SELECT '置く場所', 'ふだんのデータを読み込む文が ' || n || ' か所ある(' || COALESCE(ファイル, '') || ')', '', 2 FROM 事, 箇所 WHERE 段 = '読み込む文' AND j ->> '$."形"' <> '--window' AND n > 1
  UNION ALL SELECT '置く場所', 'ふだんのデータが `' || (j ->> '$."種類"') || '` で、`window.' || (j ->> '$."名前"') || '` に読めない', '', 2 FROM 事 WHERE 段 = '定義' AND j ->> '$."種類"' IN ('const', 'let')
  UNION ALL SELECT '置く場所', '定義の右辺の式が ' || n || ' か所ある', '', 2 FROM 事, 箇所 WHERE 段 = '右辺の式' AND n > 1
  UNION ALL SELECT '外れ', '--module は import の文の行を書く', '', 1 FROM 事 WHERE 段 = 'fetch の行' AND j ->> '$."形"' = '--module' AND j ->> '$."fetch"'
  -- ここから下は、引用の行が決まった形の行かの確かめ。1 段につき、最初の外れ 1 つを返す
  UNION ALL SELECT '外れ', CASE WHEN NOT j ->> '$."ある"' THEN '<script src> の行でない(parse5 で、その行から始まる src を持つ <script> がない)' ELSE '<script src> が、ふだんのデータのファイル ' || (j ->> '$."ファイル"') || ' を指さない' END, '', 1 FROM 事 WHERE 段 = 'script src' AND (NOT j ->> '$."ある"' OR j ->> '$."先"' IS NOT j ->> '$."ファイル"')
  UNION ALL SELECT '外れ', CASE WHEN j ->> '$."読めない"' IS NOT NULL THEN 'import の文を' || (j ->> '$."読めない"') WHEN NOT j ->> '$."ある"' THEN '根拠の行から始まる import の文がない(es-module-lexer が見つけた import の文の中にない)' WHEN j ->> '$."型だけ"' THEN 'import type は書き換えない' ELSE 'import の文が、import ... from "..." の形でない' END, '', 1 FROM 事 WHERE 段 = 'import の文' AND (j ->> '$."読めない"' IS NOT NULL OR NOT j ->> '$."ある"' OR j ->> '$."型だけ"' OR NOT j ->> '$."形"')
  UNION ALL SELECT '外れ', 'import の読み込み先が、ふだんのデータのファイル ' || (j ->> '$."ファイル"') || ' でない', '', 1 FROM 事 WHERE 段 = 'import の先' AND j ->> '$."先"' IS NOT j ->> '$."元"'
  UNION ALL SELECT '外れ', CASE WHEN j ->> '$."種類"' = 'ほか' THEN 'import の中身が、既定の import か名前付きの import でない' WHEN EXISTS (SELECT 1 FROM json_each(j, '$."指定"') WHERE type = 'false') THEN '名前付きの import の中身を読めない' ELSE 'import の名前が 2 つ以上あり、ふだんのデータの変数を決められない' END, '', 1 FROM 事 WHERE 段 = 'import の中身' AND (j ->> '$."種類"' = 'ほか' OR j ->> '$."種類"' = '名前付き' AND (EXISTS (SELECT 1 FROM json_each(j, '$."指定"') WHERE type = 'false') OR NOT j ->> '$."選べた"'))
  UNION ALL SELECT '外れ', CASE WHEN NOT j ->> '$."ある"' THEN '行に fetch( がない' WHEN NOT j ->> '$."閉じる"' THEN 'fetch の括弧が閉じない' ELSE 'fetch の引数が、URL の式 1 つでない' END, '', 1 FROM 事 WHERE 段 = 'fetch の式' AND (NOT j ->> '$."ある"' OR NOT j ->> '$."閉じる"' OR NOT j ->> '$."一つ"')
  -- type がないか JavaScript の MIME の型の script だけを、module でない script として扱う
  UNION ALL SELECT '外れ', CASE WHEN NOT j ->> '$."ある"' THEN 'fetch が <script> の中にない(parse5)' ELSE 'fetch を持つ <script> の type「' || (j ->> '$."型"') || '」が、module でも JavaScript でもない' END, '', 1 FROM 事 WHERE 段 = 'fetch の script' AND (NOT j ->> '$."ある"' OR j ->> '$."型"' NOT IN ('', 'module', 'text/javascript', 'text/ecmascript', 'text/x-javascript', 'text/x-ecmascript', 'application/javascript', 'application/ecmascript', 'application/x-javascript', 'application/x-ecmascript'))
  UNION ALL SELECT '外れ', 'fetch を持つファイルを読み込む入口の <script src> が見つからない', '', 1 FROM 事 WHERE 段 = '入口' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '外れ', '行が window.<名前> =、var、const、let のどれかの定義の行でない', '', 1 FROM 事 WHERE 段 = '定義の行' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '外れ', '行が <script> の中にない(parse5)', '', 1 FROM 事 WHERE 段 = '定義の script' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '外れ', '定義の右辺の式がない', '', 1 FROM 事 WHERE 段 = '右辺' AND NOT j ->> '$."ある"'
  UNION ALL SELECT '置く場所', 'ふだんのデータのファイル ' || (j ->> '$."ファイル"') || ' を' || (j ->> '$."誤り"'), '', 2 FROM 事 WHERE 段 = 'データの読み'
  UNION ALL SELECT '外れ', 'fetch を持つファイルを' || (j ->> '$."誤り"'), '', 1 FROM 事 WHERE 段 = 'fetch の読み'
  UNION ALL SELECT '中止', '書く先がファイルでない: ' || (j ->> '$."先"'), '', 2 FROM 事 WHERE 段 = '書く先の比べ' AND j ->> '$."ある"' AND NOT j ->> '$."ファイル"'
  -- 「決まらない:」の行は、行の頭(改行の字のあと)だけを見る
  UNION ALL SELECT '決まらない', '', '', 6 FROM 事 WHERE 段 = '記入の結果' AND (substr(j ->> '$."出力"', 1, 7) = '決まらない: '
    OR EXISTS (SELECT 1 FROM (SELECT char(10) AS c UNION ALL SELECT char(13) UNION ALL SELECT char(8232) UNION ALL SELECT char(8233)) WHERE instr(j ->> '$."出力"', c || '決まらない: ')));
-- 書く中身と書く先の比べ。同じ は、バイトの並びが同じかどうか
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_quote(CASE WHEN NOT j ->> '$."ある"' THEN 'なし' WHEN j ->> '$."同じ"' THEN '同じ' ELSE '違う' END) FROM 事 WHERE 段 = '書く先の比べ'
  -- 読めなくても止めない JSON(ないときを含む)は、読めたときだけ中身を使う
  UNION ALL SELECT '結果', json_quote(CASE WHEN j ->> '$."誤り"' IS NULL THEN '使う' ELSE 'ない' END) FROM 事 WHERE 段 IN ('package.json', 'compare.json');
