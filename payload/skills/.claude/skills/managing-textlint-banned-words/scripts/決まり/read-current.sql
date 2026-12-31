-- 今の禁止語の辞書、textlint の設定、settings.json の状態と次に行うことを出し、変更の内容を書き直す前の、語の項目と試験の結果と見送りを片付ける
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/read-current.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は読めた。1 は変更の内容か見送った項目が形に合わない。2 は引数の不足。8 は前提ツールの Ajv 一式がない。5 は、ファイルを読めないか書けないか、JSON として解析できない
-- 先に: 登録の状態.sql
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
