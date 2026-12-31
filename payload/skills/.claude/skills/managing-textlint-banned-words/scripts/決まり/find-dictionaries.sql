-- 作業フォルダから禁止語の辞書 ai-words-dict.json を探し、設定のフォルダの値か、ユーザーに聞くときの候補を JSON で出す(. で始まるフォルダと node_modules は探さない)
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/find-dictionaries.sql 作業フォルダ:=<作業フォルダ>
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
