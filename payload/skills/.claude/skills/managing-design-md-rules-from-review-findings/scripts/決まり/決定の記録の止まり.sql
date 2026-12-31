-- 先に: ../../../共通/scripts/決まり/記録に番号を付ける.sql
-- 目的: common.mjs の readRecord が流す決まり。決定の記録に、中身と合わない番号があるときの、止まる理由、次にすること、終了コードを決める。理由は、記録のファイル名の後ろに続ける文
-- 引数: 記録の字:=<形を確かめた記録の JSON の字。前の版の記録は、番号を補ったあとの字>
-- 終了コード: 1 は、中身と合わない番号がある
INSERT INTO 要る入力 VALUES ('記録の字');
DROP VIEW 出す物;
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 'の番号が中身と合わない:' || char(10) || 行, 'スキル generating-design-decision-record を流して、決定の記録を作り直す', 1
  FROM (SELECT group_concat(l, char(10) ORDER BY n, i, k) AS 行 FROM 番号の外れ) WHERE 行 IS NOT NULL;
