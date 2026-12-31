-- project-parts.mjs の record と record-preview の、引数 --wrote と --check の形と、部品の記録が準備情報の形に合うかの合否
-- 2 つ以上の step が使う理由: 引数の違い
-- 入力: 記録(呼ぶ側が持つ値)。引数の確かめでは欄 wrote と check(ないときは空の字)、記録の確かめでは欄 対象(書く準備情報のパス)と 外れ(決まり/部品の件の形.sql が返した理由の配列)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('記録');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '--wrote は空でない 1 行、--check は「合格」か「不合格: <理由>」か「未確認」にする。', '', 2 FROM ファイル
  WHERE 名前 = '記録' AND json_type(中身, '$.wrote') IS NOT NULL AND (中身 ->> '$.wrote' = '' OR NOT (中身 ->> '$.check') REGEXP '^(合格|未確認|不合格: .+)$')
  UNION ALL
  SELECT '記録',
    (中身 ->> '$."対象"') || ' の欄「プロジェクトが持つ部品」の記録が、準備情報の形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(中身, '$."外れ"')) || ')',
    (中身 ->> '$."対象"') || ' の欄「プロジェクトが持つ部品」を、理由の行の直し方のとおりに直してから、もう一度実行する。', 2 FROM ファイル
  WHERE 名前 = '記録' AND json_array_length(中身, '$."外れ"') > 0;
-- 今の欄は、配列のときだけ引き継ぐ(入力は欄 欄の型。配列でないときは、空の配列から作り直す)
CREATE VIEW 出す物(名前, 中身) AS SELECT '引き継ぐ', iif(中身 ->> '$."欄の型"' = 'array', 'true', 'false') FROM ファイル WHERE 名前 = '記録' AND json_type(中身, '$."欄の型"') IS NOT NULL;
