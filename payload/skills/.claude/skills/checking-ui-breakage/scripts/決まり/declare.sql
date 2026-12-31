-- 後に: request-values.sql
-- 作業の開始の宣言(step 2-2)の文面を作る。一時フォルダを作る前に出すので、値を、依頼の記入の引用(引用がない欄は「ない」)から、確定した依頼(決まり/read-request.sql)と同じ取り出し方で決める
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/declare.sql target:=<引用> writeTo:=<引用> devUrl:=<引用> scope:=<引用> [normalWidth:=<引用>] [wideWidth:=<引用>] noReport:=<はい か いいえ か 決まらない>
-- 成果物の行は、対象を読むまで決まらない所を、最終出力の表の見分け方の書き方(山かっこ)のまま、作る点検の道の条件と一緒に書く
-- 終了: 0 は文面を出した。2 は引数の誤りか、SKILL.md を読めない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('target'), ('writeTo'), ('devUrl'), ('scope'), ('noReport');
CREATE VIEW 引用(k, q) AS SELECT 名前, 値 FROM 値 WHERE 名前 IN ('target', 'writeTo', 'devUrl', 'scope', 'normalWidth', 'wideWidth') AND 値 NOT IN ('', 'ない', 'なし');
CREATE VIEW 値取り(k, 道, URL, 幅, 範囲) AS SELECT k, COALESCE(NULLIF(道, ''), q), COALESCE(NULLIF(URL, ''), q), 幅, 範囲 FROM 取り出し JOIN 引用 USING (k);
CREATE VIEW 先(p) AS SELECT rtrim(道, '/') FROM 値取り WHERE k = 'writeTo';
CREATE VIEW 根(sk, cwd) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/.tools/', rtrim(解く('.'), '/') || '/';
CREATE VIEW 目的(t) AS SELECT 全部の語('(?:^|\n)- 目的: ([^\n]*)', 全文((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/SKILL.md')) ->> '$[0]';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', 'ユーザーに見せる文面を作れない(' || 理由 || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM (
  SELECT '宣言には target:=、writeTo:=、devUrl:=、scope:=、noReport:= が要る(引用がない欄は「ない」)' AS 理由 WHERE EXISTS (SELECT 1 FROM 要る入力 WHERE 名前 NOT IN (SELECT 名前 FROM 値)) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 'SKILL.md に「- 目的: 」の行がない' FROM 目的 WHERE t IS NULL);
CREATE TABLE 成果物(n INTEGER PRIMARY KEY, 名 TEXT, 所 TEXT, 道の条件 TEXT, 全部だけ INTEGER);
INSERT INTO 成果物(名, 所, 道の条件, 全部だけ) VALUES
  ('ツールのフォルダ', 'ツール', NULL, 0), ('表示する値の一覧', NULL, NULL, 0),
  ('点検用のデータ', '<書く先のパス>/<ふだんのデータのファイルの名前>.worst-case.<拡張子>', 'ブラウザ側', 0), ('切り替えの組み込み', '<書く先のパス>/worst-case-switch.js', 'ブラウザ側', 0),
  ('崩れのレポートの置き場', '<レポートの置き場>/', NULL, 1), ('崩れのレポート', '<レポートの置き場>/<部品の名前>.崩れのレポート.html', NULL, 1), ('崩れの指摘の一覧', '<レポートの置き場>/<部品の名前>.崩れの指摘の一覧.json', NULL, 1),
  ('アダプタの置き場', '<準備の一式のフォルダ>/screens/<部品の名前>/', 'DB', 1), ('アダプタ', '<準備の一式のフォルダ>/screens/<部品の名前>/adapter.ts', 'DB', 1), ('調べて合わせた記録', '<準備の一式のフォルダ>/screens/<部品の名前>/adapter-notes.json', 'DB', 1), ('合わせ方', '<準備の一式のフォルダ>/screens/<部品の名前>/adjust.json', 'DB', 1),
  ('点検の作業用のフォルダ', '<準備の一式のフォルダ>/work/', 'DB', 1), ('プロジェクトが持つ部品の記録', '<準備の一式のフォルダ>/info/準備情報.json', 'DB', 1), ('崩れの一覧', NULL, NULL, 1);
CREATE VIEW 範囲(v) AS SELECT CASE 値 WHEN 'はい' THEN '点検用のデータと切り替えだけ' WHEN 'いいえ' THEN 'すべての流れ' ELSE '依頼の文から決まらない' END FROM 値 WHERE 名前 = 'noReport';
CREATE VIEW 行(n, t) AS
  SELECT 1, '**次の内容で始めます**'
  UNION ALL SELECT 2, '- 目的: ' || iif(instr(t, '。'), substr(t, 1, instr(t, '。')), t) FROM 目的
  UNION ALL SELECT 3, '- 対象のパス: ' || COALESCE((SELECT 道 FROM 値取り WHERE k = 'target'), 'なし')
  UNION ALL SELECT 4, '- 書く先のパス: ' || COALESCE((SELECT 道 FROM 値取り WHERE k = 'writeTo'), '依頼の文にない(対象のファイルを読んだあとに決める)')
  UNION ALL SELECT 5, '- 作る範囲: ' || v FROM 範囲
  UNION ALL SELECT 6, '- 開発サーバーの URL: ' || COALESCE((SELECT URL FROM 値取り WHERE k = 'devUrl'), 'なし')
  UNION ALL SELECT 7, '- 点検する範囲: ' || COALESCE((SELECT 範囲 FROM 値取り WHERE k = 'scope'), 'スクリプトが決める')
  UNION ALL SELECT 8, '- ふだんの幅: ' || COALESCE((SELECT NULLIF(幅, 0) || 'px' FROM 値取り WHERE k = 'normalWidth'), 'なし')
  UNION ALL SELECT 9, '- 広い画面の幅: ' || COALESCE((SELECT NULLIF(幅, 0) || 'px' FROM 値取り WHERE k = 'wideWidth'), 'なし')
  UNION ALL SELECT 10, '- 対象のファイル: ' || COALESCE((SELECT 道 FROM 値取り WHERE k = 'target' AND ファイルか(道)), '対象のパスの中のファイル(対象のファイルを読んだあとに集める)')
  UNION ALL SELECT 11, '- E2E テストの準備の一式: 点検の道が「DB」のときだけ読む(対象のファイルを読んだあとに見分ける)'
  -- ツールのフォルダは、作業フォルダの中なら相対パス、外なら絶対パスで書く
  UNION ALL SELECT 20 + n, '- 成果物: ' || 名 || '(' || CASE WHEN 所 IS NULL THEN 'チャットに表示' WHEN 所 = 'ツール' THEN (SELECT iif(substr(sk, 1, length(cwd)) = cwd, substr(sk, length(cwd) + 1), sk) FROM 根)
      ELSE '`' || COALESCE(replace(所, '<書く先のパス>', (SELECT p FROM 先)), 所) || '`' || COALESCE('。点検の道が「' || 道の条件 || '」のときだけ', '') END || ')' FROM 成果物, 範囲 WHERE NOT (全部だけ AND v = '点検用のデータと切り替えだけ');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(t ORDER BY n) FROM 行;
