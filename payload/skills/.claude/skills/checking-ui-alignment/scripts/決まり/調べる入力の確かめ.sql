-- 目的: 確定した入力から、調べる範囲を決められるかを確かめる。decide-inputs.mjs が、前の一覧を読む前、e2e/ の利用者を読む前、読んだあとの 3 回流す。まだ分からない値は NULL で渡し、その値の確かめは行わない
-- 引数: 作業フォルダ:=<絶対パス> 終わり方:=<字> 線:=<選んだ線の字の配列の JSON> 画面:=<画面のパスの配列の JSON か NULL> e2e:=<絶対パスか NULL> 足りない:=<e2e/ にないファイルの名前の配列の JSON か NULL> 名簿:=<e2e/ の利用者の名前の配列の JSON か NULL> 利用者:=<依頼の利用者の名前か NULL> 前の利用者:=<前の一覧の利用者の名前か NULL> DESIGN:=<依頼の DESIGN.md の絶対パスか NULL>
-- 終了コード: 2 は、入力が足りないか、形でないか、ファイルか利用者がない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('作業フォルダ'), ('終わり方'), ('線'), ('画面'), ('e2e'), ('足りない'), ('名簿'), ('利用者'), ('前の利用者'), ('DESIGN');
CREATE TABLE 入 AS SELECT max(iif(名前 = '作業フォルダ', 値, NULL)) AS 作業, max(iif(名前 = '終わり方', 値, NULL)) AS 終わり方, max(iif(名前 = '線', 値, NULL)) AS 線, max(iif(名前 = '画面', 値, NULL)) AS 画面, max(iif(名前 = 'e2e', 値, NULL)) AS e2e,
  max(iif(名前 = '足りない', 値, NULL)) AS 足りない, max(iif(名前 = '名簿', 値, NULL)) AS 名簿, max(iif(名前 = '利用者', 値, NULL)) AS 利用者, max(iif(名前 = '前の利用者', 値, NULL)) AS 前の利用者, max(iif(名前 = 'DESIGN', 値, NULL)) AS design FROM 値;
CREATE VIEW 外のパス AS SELECT key AS k, value AS 道 FROM 入, json_each(画面) WHERE substr(value, 1, 1) <> '/';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 1 AS 順, 0 AS k, '作業フォルダ' AS 場所, '作業フォルダ ' || 作業 || ' がない' AS 理由, '作業フォルダを確かめてから、もう一度依頼する' AS 直し方 FROM 入 WHERE NOT 在るか(作業)
  UNION ALL SELECT 2, 0, '終わり方', '終わり方「' || 終わり方 || '」が、「報告まで」と「修正まで」のどちらでもない', '終わり方を「報告まで」か「修正まで」で書いて、もう一度依頼する' FROM 入 WHERE 終わり方 NOT IN ('報告まで', '修正まで')
  -- 「5=2」のように、数字だけの番号と案を「=」でつないだ形だけを受ける
  UNION ALL SELECT 3, key, '選んだ線', '選んだ線「' || value || '」が、「<番号>=<案の番号>」の形でない', '「選んだ線: 5 は案 2」の形で、もう一度依頼する' FROM 入, json_each(線) WHERE NOT value REGEXP '^[0-9]+=[0-9]+$'
  UNION ALL SELECT 4, 0, '画面', ifnull('画面のパス ' || (SELECT group_concat(道, '、' ORDER BY k) FROM 外のパス) || ' が、/ で始まらない', '画面のパスがない'), '画面のパスを、/orders の形で書いて、もう一度依頼する' FROM 入 WHERE 画面 = '[]' OR EXISTS (SELECT 1 FROM 外のパス)
  UNION ALL SELECT 5, 0, 'e2e', e2e || ' に、' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(足りない)) || ' がない', 'setting-up-e2e-test-harness で e2e/ を作ってから、もう一度頼む' FROM 入 WHERE 足りない <> '[]'
  UNION ALL SELECT 6, 0, '利用者', '利用者「' || 利用者 || '」が、' || e2e || '/lib/users.mjs にいない', '利用者の名前を ' || ifnull((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(名簿)), '') || ' のどれかにして、もう一度依頼する' FROM 入 WHERE 名簿 IS NOT NULL AND 利用者 IS NOT NULL AND 利用者 NOT IN (SELECT value FROM json_each(名簿))
  UNION ALL SELECT 7, 0, '利用者', e2e || '/lib/users.mjs に、利用者が 1 人もいない', 'generating-e2e-users-template で利用者を用意してから、もう一度依頼する' FROM 入 WHERE 名簿 = '[]' AND 利用者 IS NULL AND 前の利用者 IS NULL
  UNION ALL SELECT 8, 0, 'DESIGN.md', 'DESIGN.md ' || design || ' がない', 'DESIGN.md のパスを確かめてから、もう一度依頼する' FROM 入 WHERE 名簿 IS NOT NULL AND design IS NOT NULL AND NOT 在るか(design)
) ORDER BY 順, k;
