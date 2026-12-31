-- 目的: read-rule-document.js が、ルールの文書の場所 1 件を読む形式のファイルに広げるときに、止まるかと、止まる文を決める
-- 引数(表「値」): 道(ルールの文書の場所)、種類(調べられたときは フォルダ か ファイル。調べられなかったときは空)、件数(フォルダのときの、その下の全階層の読む形式のファイルの数)
-- 終了コード: 2 は、場所を調べられないか、フォルダの下に読む形式のファイルがないか、ファイルが読む形式でない
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '道' AS 名前 UNION ALL SELECT '種類' UNION ALL SELECT '件数');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '種類') AS 種類, (SELECT 値 FROM 値 WHERE 名前 = '件数') AS 件数;
-- 調べられないときの理由は、fs.statSync の誤りの符号(ないときは文)
CREATE TABLE 調 AS SELECT 生の読めない文(道, 1) AS e FROM 入 WHERE 種類 = '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 'ルールの文書 ' || 道 || ' を読めない(' || coalesce(e ->> '符号', e ->> '文') || ')', 'ルールの文書の場所と権限を確かめてから、もう一度依頼する。', 2 FROM 入, 調 WHERE e IS NOT NULL
  UNION ALL SELECT 道, 'ルールの文書のフォルダ ' || 道 || ' の下に、読む形式(.md、.markdown、.txt、.html、.htm)のファイルがない', 'ルールの文書の場所を書いて、もう一度依頼する。', 2 FROM 入 WHERE 種類 = 'フォルダ' AND 件数 = '0'
  -- 拡張子は、英字の大小を区別しない(lower は ASCII の字だけを小文字にする)
  UNION ALL SELECT 道, 'ルールの文書 ' || 道 || ' は、読む形式(.md、.markdown、.txt、.html、.htm)のファイルでない', 'ルールの文書を .md か .txt に書き出すか、ZIP のときは展開し、そのファイルか展開したフォルダの場所を書いて、もう一度依頼する。', 2 FROM 入
    WHERE 種類 = 'ファイル' AND NOT (lower(道) GLOB '*.md' OR lower(道) GLOB '*.markdown' OR lower(道) GLOB '*.txt' OR lower(道) GLOB '*.html' OR lower(道) GLOB '*.htm');
