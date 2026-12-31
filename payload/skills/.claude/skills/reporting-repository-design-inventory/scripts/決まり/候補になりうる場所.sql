-- step 3-1 で、スクリプトを書ける画面のファイルの中の、部品の候補になりうる場所(ファイル、行、実行者が読む前後 10 行の範囲、そうみた理由)を、3 種類の見つけ方で探す
-- 使い方: collect-inventory.mjs の findPlaces が、確かめる.mjs の judgeSync に、行([ファイル, 行, 文] の配列)、部品の行(部品に集まった「ファイル:行」の配列)、種類の行(種類の属性の保留の場所)を渡して動かす
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('行'), ('部品の行'), ('種類の行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 文 AS SELECT value ->> 0 f, value ->> 1 n, value ->> 2 t FROM ファイル, json_each(中身) WHERE 名前 = '行' AND (value ->> 0) || ':' || (value ->> 1) NOT IN (SELECT value FROM ファイル, json_each(中身) WHERE 名前 = '部品の行');
-- クラスを付ける書き方。${…} を持つ文字列は、実行のときに名前が決まるので当てない
CREATE TABLE 書き方 AS SELECT '(?:\.className\s*\+?=|\bclassName\s*:|\bclass\s*:|setAttribute\(\s*["'']class["'']\s*,)\s*' || value || '([^"''`$\n]+)' || value r FROM json_each('["\"","''","`"]')
  UNION ALL SELECT '\.classList\.(?:add|toggle)\(\s*((?:["''][^"''$\n]+["'']\s*,?\s*)+)\)';
-- クラスを書いた順だけが違う組み合わせを、同じにする
CREATE TABLE 組 AS SELECT DISTINCT f, n, (SELECT group_concat(v, ' ' ORDER BY v) FROM (SELECT DISTINCT value v FROM json_each(分ける(w.value, '[\s"'',`]+')) WHERE value <> '')) c FROM 文, 書き方, json_each(全部の語(r, t)) w WHERE regexp('class', t);
CREATE VIEW 出す物(名前, 中身) AS SELECT '場所', json_group_array(json_object('ファイル', f, '行', n, '読む開始の行', max(1, n - 10), '読む行数', n + 11 - max(1, n - 10), 'そうみた理由', 理由) ORDER BY f, n, 理由) FROM (
  SELECT f, n, 'スクリプトの中で HTML の文字を組み立てている行' 理由 FROM 文 WHERE regexp('\b(?:createElement|createElementNS|insertAdjacentHTML|outerHTML|innerHTML)\b|\.className\s*\+?=|\.classList\.(?:add|toggle)\(|(["''`])[^"''`\n]*<[A-Za-z][\w:\-]*(?:[\s>/])[^\n]*\1', t)
  UNION SELECT f, n, '2 か所以上で同じクラスの組み合わせを持つのに、部品に集まっていない要素(クラス: ' || c || ')' FROM 組 WHERE instr(c, ' ') > 0 AND c IN (SELECT c FROM 組 GROUP BY c HAVING count(*) > 1)
  UNION SELECT f, n, '種類の属性を実行のときに組み立てている要素' FROM (SELECT f, n FROM 文 WHERE regexp('setAttribute\(\s*["'']type["'']\s*,\s*(?!["''`])[^)\s][^)]*\)', t) UNION ALL SELECT value ->> 'ファイル', value ->> '行' FROM ファイル, json_each(中身) WHERE 名前 = '種類の行'));
