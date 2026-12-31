-- 目的: 画面の見た目の現状調査結果の値と部品を、値の使いみちの表(assets/値の使いみちの表.json)で判定し、値の使いみちごとの見つかり方を作る
-- 使い方: 決まりの「-- 先に:」で、決まり/調査結果を読む.sql の次に読む。部品を足すときは、表「部品表」に行を足してから、ビュー「見つかり方」を読む。調査結果の値のほかの使われ方も判定するときは、先に、表「使い所」(性質, 選)に行を入れておく。調査結果にない値も同じ決まりでそろえるときは、先に、表「足す値」(種類, i, 値)に行を入れておく
-- 表を JavaScript から渡して判定だけに使うとき(決まり/値の使いみちの材料.sql)は、先に作った表を残すので、「IF NOT EXISTS」の表は、ここでは作らない
-- 出すもの: 表「使いみちの表」(形, j)、表「使い」(u, v, 種類)、表「値の候補」(種類, i, 値, 同, 数, 出現, 測。測 が 1 の行は、表「足す値」の値)、表「使い当たり」(u, 性質, 選)、ビュー「見つかり方」(u, v)
CREATE TABLE IF NOT EXISTS 使いみちの表 AS SELECT 形, CASE WHEN 形 ->> 'code' = 0 THEN 読み解く(全文(道(スキル, 'assets/値の使いみちの表.json'))) END j FROM (SELECT スキル, 形の外れ(スキル || '/references/値の使いみちの表.schema.json', 道(スキル, 'assets/値の使いみちの表.json')) 形 FROM 調査の引);
CREATE TABLE IF NOT EXISTS 使い AS SELECT key u, value v, value ->> '値の種類' 種類 FROM 使いみちの表, json_each(j, '$.使いみち');
-- 1 つに決まる値だけを候補にする。変数の参照、計算の式、形の違う値は候補にしない。空白と大文字小文字だけが違う値は、同じ値とする
CREATE TABLE IF NOT EXISTS 足す値(種類 TEXT, i INTEGER, 値 TEXT);
CREATE TABLE 値の候補 AS SELECT 種類, i, 値, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(lower(値), '\s+'))) 同, 数, 出現, 測 FROM (
  SELECT 種類, i, CASE WHEN regexp('var\(|calc\(|#\{|\$', lower(t)) THEN NULL WHEN 種類 = '書体' THEN nullif(replace(replace(t, '"', ''), '''', ''), '')
      WHEN 種類 IN ('文字の大きさ', '角の丸み', '余白') THEN iif(regexp('^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)$', lower(t)), t, NULL)
      WHEN 種類 = '色' THEN iif(regexp('^(#[0-9a-f]{3}|#[0-9a-f]{6}|(rgb|hsl)a?\([^()]*\))$', lower(t)), t, NULL)
      WHEN 種類 = '行の高さ' THEN iif(regexp('^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)?$', lower(t)), t, NULL)
      WHEN 種類 = '文字の太さ' THEN iif(lower(t) = 'normal', '400', iif(lower(t) = 'bold', '700', iif(regexp('^[1-9]00$', t), t, NULL))) ELSE nullif(t, '') END 値, 数, 出現, 測
  FROM (SELECT k.key 種類, e.key i, 刈る(e.value ->> '値') t, e.value ->> '回数' 数, e.value -> '出現' 出現, 0 測 FROM 調査, json_each(戻した形, '$.値') k, json_each(k.value) e
    UNION ALL SELECT 種類, i, 刈る(値), NULL, NULL, 1 FROM 足す値)) WHERE 値 IS NOT NULL;
CREATE TABLE 値の所 AS SELECT c.種類, c.同, c.i, o.key k, lower(ifnull(o.value ->> 'プロパティ', '')) 性質, ifnull(o.value ->> 'セレクタ', '') 選, o.value v FROM 値の候補 c, json_each(出現) o WHERE NOT 測 AND c.種類 IN (SELECT 種類 FROM 使い);
CREATE INDEX 値の所の鍵 ON 値の所(種類, 同);
CREATE TABLE IF NOT EXISTS 使い所(性質 TEXT, 選 TEXT);
INSERT INTO 使い所 SELECT DISTINCT 性質, 選 FROM 値の所;
-- セレクタを、括弧の外のカンマで 1 つずつに分け、括弧の外の空白と結合子で区切った最後の塊(最後の要素)を取る
CREATE TABLE 選の分け AS WITH RECURSIVE 字(選, p, 深, c) AS (
    SELECT 選, 0, 0, '' FROM (SELECT DISTINCT 選 FROM 使い所) WHERE instr(選, '(') OR instr(選, '[') OR instr(選, ')') OR instr(選, ']')
    UNION ALL SELECT 選, p + 1, CASE WHEN substr(選, p + 1, 1) IN ('(', '[') THEN 深 + 1 WHEN substr(選, p + 1, 1) IN (')', ']') THEN max(0, 深 - 1) ELSE 深 END, substr(選, p + 1, 1) FROM 字 WHERE p < length(選))
  SELECT 選, group_concat(iif(深 = 0 AND c = ',', char(1), c), '' ORDER BY p) a, group_concat(CASE WHEN 深 = 0 AND c = ',' THEN char(1) WHEN 深 = 0 AND p > 0 AND regexp('^[\s>+~]$', c) THEN char(2) ELSE c END, '' ORDER BY p) b FROM 字 GROUP BY 選
  UNION ALL SELECT 選, replace(選, ',', char(1)), (SELECT group_concat(value, char(2) ORDER BY key) FROM json_each(分ける(replace(選, ',', char(1)), '[\s>+~]'))) FROM (SELECT DISTINCT 選 FROM 使い所) WHERE NOT (instr(選, '(') OR instr(選, '[') OR instr(選, ')') OR instr(選, ']'));
CREATE TABLE 塊 AS SELECT 選, s, 尾, lower(ifnull(全部の語('^[a-zA-Z][\w-]*', 素) ->> 0, '')) タグ, lower(全部の語('\.([\w-]+)', 素)) クラス FROM (
  SELECT 選, s, 尾, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(尾, '\([^)]*\)'))), '\[[^\]]*\]'))) 素 FROM (
    SELECT 選, lower(刈る(x.value)) s, 刈る(ifnull((SELECT value FROM json_each(分ける(分ける(b, char(1)) ->> x.key, char(2))) WHERE value <> '' ORDER BY key DESC LIMIT 1), '')) 尾 FROM 選の分け, json_each(分ける(a, char(1))) x WHERE 刈る(x.value) <> ''));
-- 当たらないセレクタの形(「または」で並べた条件)に当たるセレクタを除き、使われ方(「または」で並べ、中の欄を「かつ」で結んだ条件)に当たる所を選ぶ。文字の並びは、大文字と小文字を区別しない
CREATE INDEX 塊の鍵 ON 塊(選);
CREATE TABLE 使い塊 AS SELECT u, 選, s, 尾, タグ FROM 使い, 塊 b WHERE NOT EXISTS(SELECT 1 FROM json_each(v, '$.当たらないセレクタの形') e WHERE
    b.タグ IN (SELECT value FROM json_each(e.value, '$.最後の要素のタグ'))
    OR (e.value -> 'どこかにある状態の語' IS NOT NULL AND regexp('(?::|\[|\.[\w-]*)(?:' || (SELECT group_concat(value, '|') FROM json_each(e.value, '$.どこかにある状態の語')) || ')', s))
    OR EXISTS(SELECT 1 FROM json_each(e.value, '$.最後の要素のクラスの名前に含む語') w, json_each(b.クラス) c WHERE instr(c.value, lower(w.value)) > 0)
    OR (e.value -> 'セレクタの文字の並び' IS NOT NULL AND regexp(e.value ->> 'セレクタの文字の並び', s)));
CREATE INDEX 使い所の鍵 ON 使い所(選);
CREATE TABLE 使い当たり AS SELECT DISTINCT t.u, p.性質, p.選 FROM 使い塊 t JOIN 使い USING (u), json_each(v, '$.使われ方') c JOIN 使い所 p ON p.選 = t.選 WHERE c.value <> '{}'
    AND (c.value -> 'プロパティが等しい' IS NULL OR 性質 IN (SELECT value FROM json_each(c.value, '$.プロパティが等しい')))
    AND (c.value -> 'プロパティの頭' IS NULL OR EXISTS(SELECT 1 FROM json_each(c.value, '$.プロパティの頭') h WHERE substr(性質, 1, length(h.value)) = h.value))
    AND (c.value -> '型のセレクタ' IS NULL OR regexp('(?<=^|[\s>+~,()])(?:' || (SELECT group_concat(value, '|') FROM json_each(c.value, '$.型のセレクタ')) || ')(?=$|[\s:.\[#>+~,()])', s))
    AND (c.value -> '最後の要素の型のセレクタ' IS NULL OR タグ IN (SELECT value FROM json_each(c.value, '$.最後の要素の型のセレクタ')))
    AND (c.value -> 'セレクタの文字の並び' IS NULL OR regexp(c.value ->> 'セレクタの文字の並び', s))
    AND (c.value -> '最後の要素の文字の並び' IS NULL OR regexp(c.value ->> '最後の要素の文字の並び', lower(尾)));
CREATE INDEX 使い当たりの鍵 ON 使い当たり(u, 性質, 選);
-- 使われ方の場所の多い値から並べる。同じ数の値は、全体の回数の多い順、値の文字の順とする。文字の順は、JavaScript と同じ UTF-16 の順にするため、U+E000 から U+FFFF の字を、補助の面の字のあとに置く
CREATE TABLE IF NOT EXISTS 使った値 AS SELECT u, 種類, 同, 値, 数, 当, row_number() OVER (PARTITION BY u ORDER BY 当 DESC, 数 DESC, (SELECT group_concat(printf('%06X', unicode(value) + iif(unicode(value) BETWEEN 57344 AND 65535, 1114112, 0)), '' ORDER BY key) FROM json_each(分ける(値, '')))) 位 FROM (
  SELECT u, 種類, 同, 値, 数, (SELECT count(*) FROM 値の所 o JOIN 使い当たり h ON h.u = 使い.u AND h.性質 = o.性質 AND h.選 = o.選 WHERE o.種類 = 使い.種類 AND o.同 = g.同) 当
  FROM 使い JOIN (SELECT 種類, 同, json_group_array(値 ORDER BY i) ->> 0 値, total(数) 数 FROM 値の候補 WHERE NOT 測 GROUP BY 種類, 同) g USING (種類)) WHERE 当 > 0;
CREATE TABLE 決まり AS SELECT u, EXISTS(SELECT 1 FROM 使った値 a WHERE a.u = 使い.u AND 位 = 1 AND 当 >= 2 AND 当 > ifnull((SELECT 当 FROM 使った値 b WHERE b.u = 使い.u AND 位 = 2), 0)) 決,
  (SELECT json_group_array(json_object('値', 値, '場所の数', 当, '場所', json((SELECT json_group_array(json(v) ORDER BY i, k) FROM (SELECT json_remove(json_object('ファイル', o.v -> 'ファイル', '行', o.v -> '行', 'セレクタ', o.v -> 'セレクタ'), iif(o.v -> 'ファイル' IS NULL, '$."ファイル"', '$."無"'), iif(o.v -> '行' IS NULL, '$."行"', '$."無"'), iif(o.v -> 'セレクタ' IS NULL, '$."セレクタ"', '$."無"')) v, i, k FROM 値の所 o JOIN 使い当たり h ON h.u = 使い.u AND h.性質 = o.性質 AND h.選 = o.選 WHERE o.種類 = x.種類 AND o.同 = x.同 ORDER BY i, k LIMIT 5)))) ORDER BY 位) FROM 使った値 x WHERE x.u = 使い.u AND 位 <= 5) 見 FROM 使い;
CREATE TABLE IF NOT EXISTS 部品表 AS SELECT key i, value v FROM 調査, json_each(戻した形, '$.部品');
CREATE TABLE IF NOT EXISTS 定義なし(名 TEXT PRIMARY KEY) WITHOUT ROWID;
INSERT OR IGNORE INTO 定義なし SELECT x.value FROM 調査, json_each(戻した形, '$.外部.定義のないクラス') x;
-- 使いみちに関係する部品は、タグ、種類の属性、クラスの名前に含む語のどれかが当たる部品とする
CREATE VIEW 使う部品 AS SELECT u, i, p.v ->> '回数' 数, p.v -> '回数' 回数, CASE json_type(p.v, '$.タグ') WHEN 'null' THEN 'null' ELSE ifnull(p.v ->> 'タグ', 'undefined') END || ifnull('[type=' || nullif(p.v ->> '種類の属性', '') || ']', '') || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(p.v, '$.クラス')), '') 名,
  (SELECT json_group_array(value ORDER BY key) FROM json_each(p.v, '$.クラス') WHERE value IN (SELECT 名 FROM 定義なし)) ない FROM 使い, 部品表 p
  WHERE EXISTS(SELECT 1 FROM json_each(使い.v, '$.関係する部品') r WHERE lower(p.v ->> 'タグ') IN (SELECT lower(value) FROM json_each(r.value, '$.タグ'))
    OR lower(p.v ->> '種類の属性') IN (SELECT lower(value) FROM json_each(r.value, '$.種類の属性'))
    OR EXISTS(SELECT 1 FROM json_each(r.value, '$.クラスの名前に含む語') w, json_each(p.v, '$.クラス') c WHERE instr(lower(c.value), lower(w.value)) > 0));
CREATE VIEW 見つかり方 AS SELECT u, json_object('id', printf('U%03d', u + 1), '内容の番号', 'u-' || substr(sha256(刈る(NFC(v ->> 'トークンの名前')) || iif(何 > 1, char(10) || 何, '')), 1, 16), '値の使いみち', json_object('説明', v ->> '説明', 'トークンの名前', v ->> 'トークンの名前'),
    '判定', iif(決, '案件の中で決まっている', '案件の中で決まっていない'), '見つかった値', json(見), '関係する部品', json(関),
    '見立て', CASE WHEN 決 THEN NULL WHEN 外 THEN '外の仕組みの CSS(画面が読み込む部品の仕組みの CSS)で決まると見られる' WHEN 関 = '[]' AND 見 = '[]' THEN 'この案件の画面では、この使いみちの値を使っていないと見られる' ELSE '案件の中の値が、1 つに決まらないと見られる' END,
    '人にしてほしいこと', iif(決, NULL, '外の CSS のファイルか、画面の URL を渡す')) v
  FROM (SELECT u, v, row_number() OVER (PARTITION BY 刈る(NFC(v ->> 'トークンの名前')) ORDER BY u) 何 FROM 使い) JOIN 決まり USING (u)
  JOIN (SELECT 使い.u, json_group_array(json_remove(json_object('部品', 名, '回数', json(回数), '定義がリポジトリにないクラス', json(ない)), iif(回数 IS NULL, '$."回数"', '$."無"')) ORDER BY 数 DESC, (SELECT group_concat(printf('%06X', unicode(value) + iif(unicode(value) BETWEEN 57344 AND 65535, 1114112, 0)), '' ORDER BY key) FROM json_each(分ける(名, ''))), i) FILTER (WHERE 名 IS NOT NULL) 関, ifnull(max(ない <> '[]'), 0) 外 FROM 使い LEFT JOIN 使う部品 USING (u) GROUP BY 1) USING (u);
