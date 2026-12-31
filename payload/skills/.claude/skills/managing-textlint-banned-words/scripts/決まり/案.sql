-- 禁止語の辞書と textlint の設定と hooks の登録の案を、一時フォルダの 案/ に書く。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/案.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 先に: 登録の状態.sql
-- 消してよい: {"フォルダ": "{一時}/案", "名前": "settings.json"}
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 IN ('語の項目', '見送った項目')
  UNION ALL SELECT 55, 道 || ' の hooks.PostToolUse が配列でない', 'settings.json の hooks の形を直してから、もう一度実行する', 9 FROM 元, 今 WHERE i = 2 AND (ifnull(json_type(元.j, '$.hooks'), 'null') NOT IN ('null', 'object') OR ifnull(json_type(元.j, '$.hooks.PostToolUse'), 'null') NOT IN ('null', 'array'))) ORDER BY 順;

-- settings.json。hook は並びの順に動くので、古い形があるときは最初の古い項目の位置に、ないときは最後に、新しい項目を置く
CREATE TABLE 新しい項目 AS SELECT json_set(t, '$.hooks[0].command', replace(replace(replace(t ->> '$.hooks[0].command', '<スクリプト>', スクリプト), '<設定>', 設定), '<本体>', 本体)) AS v FROM 登録, (SELECT 読み解く(全文(つなぐ(assets, 'hooks の項目.json'))) AS t FROM 場);
CREATE TABLE 古い AS SELECT DISTINCT i FROM フック, 登録 WHERE instr(c, 設定);
CREATE TABLE 並べる AS
  SELECT DISTINCT i, 1 AS k, v FROM フック WHERE i NOT IN (SELECT i FROM 古い)
  -- 同じ項目に並ぶ、別の道具のコマンドを消さないように、古い形のコマンドだけを除いて残す
  UNION ALL SELECT i, 1, json_set(v, '$.hooks', json_group_array(json(hv) ORDER BY k)) FROM フック, 登録 WHERE i IN (SELECT i FROM 古い) AND NOT instr(c, 設定) GROUP BY i, v
  UNION ALL SELECT ifnull((SELECT min(i) FROM 古い), 1e9), 0, v FROM 新しい項目;
CREATE VIEW 設定の案 AS SELECT json_set(CASE WHEN ifnull(json_type(j, '$.hooks'), 'null') = 'null' THEN json_set(j, '$.hooks', json('{}')) ELSE j END, '$.hooks.PostToolUse', json((SELECT json_group_array(json(v) ORDER BY i, k) FROM 並べる))) AS v FROM 元, 状態 WHERE hooks <> 'あり';

-- 辞書。変更の件数を超える番号の組は、今の項目を直す組で、語と言い換えを今の項目から取る
CREATE TABLE 置 AS SELECT r.key AS k, r.value ->> '変更の番号' AS 番, r.value ->> '今の項目の番号' AS n FROM 読, json_each(j, '$.置き換え') r WHERE 名 = '語の項目';
CREATE TABLE 組 AS SELECT k, 番, v, (SELECT min(n) FROM 置 WHERE 置.番 = g.番) AS 前, ifnull(
    (SELECT json_object('word', 頼.v -> '語', 'replacement', 頼.v -> '言い換え') FROM 頼 WHERE 頼.n = g.番),
    (SELECT json_object('word', 項.v -> 'word', 'replacement', 項.v -> 'replacement') FROM 置 JOIN 項 USING (n) WHERE 置.番 = g.番 ORDER BY 置.k LIMIT 1)) AS 依頼
  FROM (SELECT e.key AS k, e.value ->> '変更の番号' AS 番, e.value AS v FROM 読, json_each(j, '$.項目の組') e WHERE 名 = '語の項目') g;
-- 一覧で同じ語の項目が続くように、置き換えるときは最も前の位置に、ほかは同じ語の最後の項目の後ろに置く
CREATE TABLE 位置 AS SELECT *, coalesce(前, (SELECT max(項.n) FROM 項 WHERE 項.語 = 依頼 ->> 'word'), 1e9) AS slot FROM 組;
CREATE TABLE 新しい辞書 AS SELECT slot, o, k, 読み直す(v) AS v FROM (
  SELECT n AS slot, 0 AS o, 0 AS k, v FROM 項 WHERE NOT EXISTS(SELECT 1 FROM 削 WHERE 削.語 = 項.語) AND n NOT IN (SELECT n FROM 置)
  UNION ALL SELECT slot, 1 + 位置.k, e.key, json_remove(json_object('word', 依頼 -> 'word', 'usage', e.value ->> 'usage', 'flagged', e.value -> 'flagged', 'allowed', e.value -> 'allowed', 'replacement', 依頼 -> 'replacement', 'message', e.value ->> 'message', 'tokens', e.value -> 'tokens'),
    CASE WHEN 依頼 ->> 'word' IS NULL THEN '$.word' ELSE '$.無い' END, CASE WHEN 依頼 ->> 'replacement' IS NULL THEN '$.replacement' ELSE '$.無い' END)
    FROM 位置, json_each(v, '$.項目') e WHERE 前 IS NOT NULL OR NOT EXISTS(SELECT 1 FROM 置 JOIN 組 g USING (番) WHERE 置.n = 位置.slot AND g.k > 位置.k));
CREATE VIEW 案 AS
  SELECT 'ai-words-dict.json' AS 名前, json_set(ifnull(j, '{}'), '$.entries', json((SELECT json_group_array(json(v) ORDER BY slot, o, k) FROM 新しい辞書 WHERE v NOT IN (SELECT v ->> '項目の文字列' FROM 見送り)))) AS v FROM 今 WHERE i = 0
  UNION ALL SELECT '.textlintrc.json', ifnull(j, 読み解く(全文(つなぐ(assets, 'textlintrc.json')))) FROM 今, 場 WHERE i = 1
  UNION ALL SELECT 'settings.json', v FROM 設定の案;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json_object('先', 道(道(tmp, '案'), 名前), 'json', json(v))) FROM 案, 場
  UNION ALL SELECT '消す', json_array(道(道(tmp, '案'), 'settings.json')) FROM 場 WHERE NOT EXISTS(SELECT 1 FROM 設定の案)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない。', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5)
  UNION ALL SELECT '消せない', json_object('理由', '{先} に書けない。', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5);
