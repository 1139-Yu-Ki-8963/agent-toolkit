-- test-data.mjs の inspect が、テストケースの JSON を使えるかを judgeSync で決める
-- 入力は 道(テストケースの JSON のパス)、アプリ(アプリのリポジトリのパス)。読んだあとは、読めないとき 読めない(読み取りの文)、読めたとき git(git の終了コード)も渡す
-- 場所が「呼び出し」の行は呼び出しの誤り、ほかの行は「理由: 」と「ユーザーが次にすること: 」で出す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('道'), ('アプリ');
CREATE TABLE v AS SELECT max(値) FILTER (WHERE 名前 = '道') AS 道, max(値) FILTER (WHERE 名前 = 'アプリ') AS アプリ,
  max(値) FILTER (WHERE 名前 = '読めない') AS 読めない, max(値) FILTER (WHERE 名前 = 'git') AS git FROM 値;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', '引数が足りない', 'node test-data.mjs inspect "<テストケースの JSON のパス>" "<アプリのリポジトリのパス>" の形で実行し直す', 2
    FROM v WHERE 道 = '' OR アプリ = '' OR 道 = 'なし'
  UNION ALL SELECT '読めない', 'テストケースの JSON ' || 道 || ' を読めないか、' || アプリ || ' が git のリポジトリでない(' || ifnull(読めない, 'git のリポジトリでない: ' || アプリ) || ')。',
    'テストケースの JSON のパスとアプリのリポジトリのパスを確かめてから、もう一度依頼する。', 2
    FROM v WHERE 読めない IS NOT NULL OR git <> '0';
