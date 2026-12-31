-- step 8-11 でチャットに出す塊(崩れの一覧、準備の一式を新しい形へ移す手順、準備情報にアダプタの記録を追加する方法)のうち、当たるものだけを、この順に、空行で区切って出す。どれにも当たらないときは、何も出さない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-results.sql tmp:=<一時フォルダ>
-- 読む: <一時フォルダ> の confirmed-input.json、report-line.txt(レポートを作ったときの「書いた:」の行)、adapter-unasked.txt(save-adapter.mjs が、上書きを聞けなかったときに書く塊)
-- 終了: 0 は出した。2 は中止か引数の誤り。スキルは、使う人のファイルを消さず、移さない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一時(d) AS SELECT rtrim(値, '/') FROM 値 WHERE 名前 = 'tmp' AND 値 <> '' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE TABLE 入力 AS SELECT 読み解く(全文(d || '/confirmed-input.json')) AS j, 全文(d || '/report-line.txt') AS 行, 全文(d || '/adapter-unasked.txt') AS 塊 FROM 一時;
CREATE VIEW 欄(範囲, 置き場, 部品, 形, 一式) AS SELECT j ->> '$."作る範囲"', rtrim(j ->> '$."レポートの置き場"', '/'), j ->> '$."部品の名前"', j ->> '$."準備の一式の形"', j ->> '$."準備の一式のフォルダ"' FROM 入力;
CREATE VIEW 数(名, v) AS SELECT x.value, 全部の語('直すところ \d+ 件、決めてほしいこと \d+ 件、問題がなかった値 \d+ 件', COALESCE(行, '')) ->> '$[0]' FROM 入力, json_each('["直すところ","決めてほしいこと","問題がなかった値"]') x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が「tmp:=<一時フォルダのパス>」の形でない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。', 2 WHERE NOT EXISTS (SELECT 1 FROM 一時)
  UNION ALL SELECT '入力', d || '/confirmed-input.json を読めない。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 入力, 一時 WHERE j IS NULL OR json_type(j) <> 'object'
  UNION ALL SELECT '行', '崩れの一覧の文面を作れない(' || iif(行 IS NULL, d || '/report-line.txt を読めない', 'report-line.txt が、レポートの作成の「書いた:」の行の形でない') || ')。', '標準エラーの理由を確かめてから、もう一度実行する。', 2 FROM 入力, 一時, 欄 WHERE 範囲 = 'すべての流れ' AND EXISTS (SELECT 1 FROM 数 WHERE v IS NULL)
  UNION ALL SELECT '塊', d || '/adapter-unasked.txt を読めない。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 入力, 一時 WHERE 塊 IS NULL AND 在るか(d || '/adapter-unasked.txt');
CREATE VIEW 塊の文(n, t) AS
  SELECT 1, '**崩れの一覧**' || (SELECT group_concat(char(10) || '- ' || 名 || ': ' || (全部の語(名 || ' (\d+) 件', COALESCE(v, '')) ->> '$[0]') || ' 件', '') FROM 数) || '
- 崩れのレポート: ' || 置き場 || '/' || 部品 || '.崩れのレポート.html
- 直し方: 崩れのレポートの最初の画面「直す崩れを選ぶ」でチェックを入れ、できた文をチャットに貼る' FROM 欄 WHERE 範囲 = 'すべての流れ'
  UNION ALL SELECT 2, '**準備の一式を新しい形へ移す手順**
- 一式のフォルダ: ' || 一式 || COALESCE((SELECT group_concat(char(10) || '- ' || (m.value ->> '$.from') || ' → ' || (m.value ->> '$.to'), '' ORDER BY m.key) FROM 入力, json_each(j, '$."移す手順"') m), '') || '
- 移し方: 使う人が、書いたファイルを消さずに上の行のとおりに移し、setting-up-e2e-test-harness を実行し直して e2e.config.ts の読み込み(./services/ を ./lib/services/)と tests の探す先(lib/ と cases/)を書き直す。リポジトリの外に置いた前のパスワードのファイルは、中身を secrets/users.env の利用者ごとの 3 行の形に書き直して置く。
- この実行: 前の形のパスのまま点検し、点検のテストを ' || 一式 || '/work/worst-case/ に、アダプタを ' || 一式 || '/screens/ に、崩れのレポートを ' || 一式 || '/reports/ に書く。' FROM 欄 WHERE 形 = '前の形'
  UNION ALL SELECT 3, rtrim(塊, char(10)) FROM 入力 WHERE 塊 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(group_concat(t, char(10) || char(10) ORDER BY n)) FROM 塊の文 HAVING COUNT(*) > 0;
