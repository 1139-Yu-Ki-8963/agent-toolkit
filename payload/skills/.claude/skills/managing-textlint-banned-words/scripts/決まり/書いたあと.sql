-- 書いた辞書と設定と settings.json が案と同じ中身かと、登録した hook のスクリプトが動くかを確かめる
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/書いたあと.sql --事実 道具を動かす.mjs 動作:=書いたあと 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は同じで動く。1 は JSON が形に合わない。2 は引数の不足。5 は読めない。6 は中身が案と違う。7 は hook が動かない。8 は前提ツールがないか、壊れている
-- 先に: 登録の状態.sql
CREATE VIEW 違う AS SELECT group_concat(道, '、' ORDER BY i) AS s FROM 今 WHERE 案 IS NOT NULL AND 案 <> 'null' AND 鍵(json_object('x', json(案)), 'x', '') <> 鍵(json_object('x', json(j)), 'x', '');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, iif(終了 = 7, (SELECT 設定 FROM 登録) || ' が使う規則が、ツールのフォルダに入っているかを確かめてから、もう一度実行する', 次), 終了 FROM (
  SELECT * FROM 共通の止まり
  UNION ALL SELECT 45, 案道 || ' を読めないか、JSON として解析できない' || coalesce('(' || JSONの誤り(案道) || ')', ''), 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する', 5 FROM 今 WHERE 案 IS NULL AND 在るか(案道)
  UNION ALL SELECT 50, '書いた中身が案と違う(' || s || ')', 'ファイルの権限と、同じファイルを書くほかの道具がないかを確かめてから、もう一度実行する', 6 FROM 違う WHERE s IS NOT NULL
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 道具の止まり
  UNION ALL SELECT 70, '登録した hook のスクリプトが、書いた設定で動かない(' || 値.値 || ')', iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 設定 || ' の中身を確かめてから、もう一度実行する'), iif(具, 8, 7) FROM 値, ファイル, 登録, (SELECT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '道具がない' AND 中身 = 'true') AS 具) WHERE 値.名前 = 'hook の一行' AND ファイル.名前 = 'hook の終了' AND 中身 <> '0') ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '動かす', json_object('ファイル', 解く(道(tmp, 'hook の確かめ.md')), '設定', 設定, '本体', 本体) FROM 場, 登録;
