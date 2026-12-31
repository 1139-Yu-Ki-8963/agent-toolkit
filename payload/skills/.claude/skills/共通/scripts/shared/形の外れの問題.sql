-- 形の外れの文を、問題の行にする。確かめる.mjs の shapeProblems が流す。材料は {名, 形: 形のファイルの道, 不備: [文], 外れ: [describeError の文], 案内: 次にすること(あるときは、これを直し方にし、欄ごとの直し方は理由に添える)}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 材料(j) AS SELECT 中身 FROM ファイル WHERE 名前 = '材料';
-- 外れの文は「場所: 理由。直し方: 直し方」。最初の「: 」で場所を分け、残りを「。直し方: 」で分ける
CREATE VIEW 分け1(順, 場所, 残り) AS
SELECT x.key, iif(instr(x.value, ': '), substr(x.value, 1, instr(x.value, ': ') - 1), x.value), iif(instr(x.value, ': '), substr(x.value, instr(x.value, ': ') + 2), '')
FROM 材料, json_each(j, '$."外れ"') x;
CREATE VIEW 分け2(順, 場所, 理由, 後) AS
SELECT 順, 場所, iif(instr(残り, '。直し方: '), substr(残り, 1, instr(残り, '。直し方: ') - 1), 残り),
  iif(instr(残り, '。直し方: '), substr(残り, instr(残り, '。直し方: ') + length('。直し方: ')), NULL)
FROM 分け1;
CREATE VIEW 行(順, 場所, 理由, 直し方) AS
SELECT x.key, j ->> '$."形"', x.value, '形のファイルを直す' FROM 材料, json_each(j, '$."不備"') x
UNION ALL
SELECT 順, (SELECT j ->> '$."名"' FROM 材料) || ' の ' || 場所, iif(案内 IS NULL, 理由, 理由 || '(直し方: ' || 直し方 || ')'), coalesce(案内, 直し方)
FROM (SELECT 順, 場所, 理由, coalesce(iif(instr(後, '。直し方: '), substr(後, 1, instr(後, '。直し方: ') - 1), 後), '値を直す') AS 直し方, (SELECT j ->> '$."案内"' FROM 材料) AS 案内 FROM 分け2);
-- 形の制約が返す外れ 1 件を、場所と文にする
CREATE VIEW 原(順, 語, 道, 場所, 欠け, 余分, 型, 値, 限, 正規, 文) AS
SELECT x.key, x.value ->> '$."語"', x.value ->> '$."道"', iif(x.value ->> '$."道"' = '', '/', x.value ->> '$."道"'),
  x.value ->> '$."欠け"', x.value ->> '$."余分"', x.value -> '$."型"', x.value ->> '$."値"', x.value ->> '$."限"', x.value ->> '$."正規"', x.value ->> '$."文"'
FROM 材料, json_each(j, '$."原"') x;
CREATE VIEW 原の行(順, 行) AS SELECT 順, CASE 語
  WHEN 'required' THEN 道 || '/' || 欠け || ': 必須の欄がない。直し方: 欄を足す'
  WHEN 'additionalProperties' THEN 道 || '/' || 余分 || ': 形にない欄がある。直し方: 欄を消す(欄の名前が形と合うかも確かめる)'
  WHEN 'type' THEN 場所 || ': 値の型が ' || (SELECT group_concat(ifnull(t.value, ''), ' か ' ORDER BY t.key) FROM json_each(型) t) || ' でない。直し方: 値を直す'
  WHEN 'enum' THEN 場所 || ': 値が ' || 値 || ' のどれでもない。直し方: 値を直す'
  WHEN 'const' THEN 場所 || ': 値が ' || 値 || ' でない。直し方: 値を直す'
  WHEN 'minLength' THEN 場所 || ': 文字列が ' || 限 || ' 文字未満。直し方: 値を直す(空にしない)'
  WHEN 'pattern' THEN 場所 || iif(正規 = '\S', ': 値が空。直し方: 値を直す(空にしない)', ': 値が正規表現 ' || 正規 || ' に合わない。直し方: 値を直す')
  WHEN 'minItems' THEN 場所 || ': 配列の要素が ' || 限 || ' 件未満。直し方: 要素を足す'
  ELSE 場所 || ': ' || 文 || '。直し方: 値を直す' END
FROM 原;
-- 材料が {読めない: {道, 誤り, 種, 案内, 終了}} のときは、読めない入力の文も出す。種(何のファイルか)があれば runShape と runLinks の行(文)と終了コード、なければ judgeSync の問題の行(入力)
CREATE VIEW 読めない(種, 道, 誤り, 案内, 終了) AS
SELECT j ->> '$."読めない"."種"', j ->> '$."読めない"."道"', j ->> '$."読めない"."誤り"', j ->> '$."読めない"."案内"', j ->> '$."読めない"."終了"'
FROM 材料 WHERE j -> '$."読めない"' IS NOT NULL;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(json_object('場所', 場所, '理由', 理由, '直し方', 直し方, '終了', 1) ORDER BY 順) FROM 行
UNION ALL SELECT '文', json_quote(種 || ' ' || 道 || ' を読めない(' || 誤り || ')。直し方: パスと JSON の書き方を確かめる') FROM 読めない WHERE 種 IS NOT NULL
UNION ALL SELECT '終了', '2' FROM 読めない WHERE 種 IS NOT NULL
UNION ALL SELECT '入力', json_object('場所', 道, '理由', 'JSON として読めない(' || 誤り || ')', '直し方', coalesce(案内, 'パスと JSON の書き方を確かめて直す'), '終了', 終了) FROM 読めない WHERE 種 IS NULL
-- 材料が {原: [形の制約が返す外れ]} のときは、外れ 1 件ごとの文と終了コード
UNION ALL SELECT '原の行', (SELECT json_group_array(行 ORDER BY 順) FROM 原の行) FROM 材料 WHERE j -> '$."原"' IS NOT NULL
UNION ALL SELECT '原の終了', iif(EXISTS(SELECT 1 FROM 原の行), '1', '0') FROM 材料 WHERE j -> '$."原"' IS NOT NULL
-- 材料が {基準: {道, 根, 区切り, 絶対}} のときは、その道を読むか。基準フォルダの外へ出る相対パスは読まない
UNION ALL SELECT '読む', iif(j ->> '$."基準"."絶対"' OR j ->> '$."基準"."道"' = j ->> '$."基準"."根"'
    OR substr(j ->> '$."基準"."道"', 1, length((j ->> '$."基準"."根"') || (j ->> '$."基準"."区切り"'))) = (j ->> '$."基準"."根"') || (j ->> '$."基準"."区切り"'), '1', '0')
  FROM 材料 WHERE j -> '$."基準"' IS NOT NULL
-- 材料が {表: {行, 道}} のときは、前提ツールの表がないときの停止
UNION ALL SELECT '停止', iif(j ->> '$."表"."行"' = 0, json_object('理由', (j ->> '$."表"."道"') || '/SKILL.md の章「## 前提ツール」に、ツールの表がない', '次', 'スキルを入れ直してから、もう一度実行する', '終了', 2), 'null')
  FROM 材料 WHERE j -> '$."表"' IS NOT NULL;
