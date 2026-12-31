-- make-switch.js が compare.json に書いた「点検用のデータ」と「切り替えの組み込み」の行ごとに、書く中身(writePath)を書く先(path。実行したフォルダが基準)に写す。「同じ」の行は書かない
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
-- 組み込む前の元のファイルは、先に <一時フォルダ>/originals/ に写し、パスと写しの組を originals.json に書く(直す場所の行の文字を、元の行から読めるようにするため)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/write-switch-files.sql tmp:=<一時フォルダ> compare=<一時フォルダ>/compare.json [overwrite:=yes]
-- 終了: 0 は書き終えた。4 は上書きするファイルがある(overwrite:=yes がないとき。何も書かない)。2 は中止か呼び出しの誤り
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 比 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = 'compare';
CREATE VIEW 一時(t) AS SELECT 値 FROM 値 WHERE 名前 = 'tmp';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、使い方(tmp:=<一時フォルダ> compare=<compare.json> [overwrite:=yes])の形でない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。', 2
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 一時) OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'compareのパス')
  UNION ALL SELECT 'compare', (SELECT 値 FROM 値 WHERE 名前 = 'compareのパス') || ' を読めない(' || 値 || ')。', '一時フォルダが消されていないかを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = 'compareの誤り'
  UNION ALL SELECT path, path || ' を読めない(書き換える前の写しを作れない)。', 'そのファイルがあり、読めることを確かめてから、もう一度実行する。', 2 FROM 列 WHERE 組込 AND result IS NOT '同じ' AND NOT ファイルか(path) AND NOT EXISTS (SELECT 1 FROM 止める);
CREATE VIEW 行(組, i, v) AS
  SELECT 0, CAST(j.key AS INTEGER), j.value FROM 比, json_each(比.v, '$."点検用のデータ"') j
  UNION ALL SELECT 1, CAST(j.key AS INTEGER), j.value FROM 比, json_each(比.v, '$."切り替えの組み込み"') j;
CREATE VIEW 列(n, path, 元, result, 変, 組込) AS
  SELECT row_number() OVER (ORDER BY 組, i), v ->> 'path', v ->> 'writePath', v ->> 'result', v ->> 'change', (v -> 'edits') IS NOT NULL FROM 行;
CREATE VIEW 止める(x) AS SELECT 1 WHERE EXISTS (SELECT 1 FROM 列 WHERE result = '違う') AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'overwrite' AND 値 = 'yes');
CREATE VIEW 写し(i, path, 先) AS
  SELECT row_number() OVER (ORDER BY n) - 1, path, 道((SELECT t FROM 一時), 'originals/' || (row_number() OVER (ORDER BY n) - 1) || '-' || 名前(path)) FROM 列 WHERE 組込 AND result IS NOT '同じ';
CREATE VIEW 書き(順, i, o) AS
  SELECT 0, i, json_object('先', 先, '元', path, '済に出さない', json('true')) FROM 写し
  UNION ALL SELECT 1, 0, json_object('先', 道((SELECT t FROM 一時), 'originals.json'), 'json', json((SELECT json_group_object(path, 先 ORDER BY i) FROM 写し)), '済に出さない', json('true'))
  UNION ALL SELECT 2, n, json_object('先', path, '元', 元, '控え', path) FROM 列 WHERE result IS NOT '同じ';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(o) ORDER BY 順, i) FROM 書き) WHERE NOT EXISTS (SELECT 1 FROM 止める)
  UNION ALL SELECT '表示', iif(EXISTS (SELECT 1 FROM 止める),
    (SELECT json_group_array(文 ORDER BY n) FROM (SELECT 0 AS n, '**書き換える既存のファイル**' AS 文 UNION ALL SELECT n, '- ' || path || ': ' || 変 FROM 列 WHERE result = '違う')),
    (SELECT json_group_array(iif(result = '同じ', '変更なし: ', '書いた: ') || path ORDER BY n) FROM 列))
  UNION ALL SELECT '終了', 4 FROM 止める
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない(この実行で書いたファイル: {済})。', '次', 'そのファイルのフォルダの権限を確かめてから、もう一度実行する。', '止める', json('true'));
