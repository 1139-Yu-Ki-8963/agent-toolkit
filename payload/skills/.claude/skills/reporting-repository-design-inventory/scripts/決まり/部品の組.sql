-- group-parts.mjs の groupParts の決まり。同じ部品の組、同じ部品かが決まらない組、部品のつながりを決める
-- 入力: 一覧 = {部品: [{タグ, id, 仕組み, クラス, 含誤, 濾誤, 有}]}。含誤と濾誤はクラスの includes と filter の誤りの文(使えるときは null)、有はクラスが 1 つ以上あるか。部品の一覧の順。タグ、id、クラスは、字を SQL に通さないように、出てきた順の番号にした物
-- 出す物: 組 [[1 つ目の部品の順, 2 つ目の順, 重なるクラス(1 つ目の並びのまま), 答え, 理由]]、まとまり [[部品の順]](先頭の部品の順)、なぜ、人が渡すもの(決まらない組の保留の文)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 部品 AS SELECT j.key 順, j.value ->> '$.タグ' タグ, j.value ->> '$.id' id, j.value ->> '$.仕組み' 仕組み, j.value -> '$.クラス' クラス
  FROM ファイル f, json_each(f.中身, '$.部品') j WHERE f.名前 = '一覧';
CREATE INDEX 部品順 ON 部品(順);
CREATE INDEX 部品タグ ON 部品(タグ, 順);
-- 同じタグに比べる相手がある部品にクラスがないときは、止める(空のクラスとして通さない)。前にクラスを持つ部品があれば includes、後ろに部品があれば filter の誤りを、タグ、部品、includes の順で最初の 1 件だけ出す
CREATE TABLE 使えるか AS SELECT j.key 順, j.value ->> '$.タグ' タグ, j.value ->> '$.含誤' 含誤, j.value ->> '$.濾誤' 濾誤, j.value ->> '$.有' 有
  FROM ファイル f, json_each(f.中身, '$.部品') j WHERE f.名前 = '一覧';
CREATE INDEX 使える索 ON 使えるか(タグ, 順);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 文, '', 2 FROM (
  SELECT タグ, 順, 0 段, 含誤 文 FROM 使えるか a WHERE 含誤 IS NOT NULL AND EXISTS (SELECT 1 FROM 使えるか b WHERE b.タグ = a.タグ AND b.順 < a.順 AND b.有)
  UNION ALL SELECT タグ, 順, 1, 濾誤 FROM 使えるか a WHERE 濾誤 IS NOT NULL AND EXISTS (SELECT 1 FROM 使えるか b WHERE b.タグ = a.タグ AND b.順 > a.順)
  ORDER BY タグ, 順, 段 LIMIT 1);
CREATE TABLE クラス AS SELECT p.順, p.タグ, c.key 位置, c.value c FROM 部品 p, json_each(p.クラス) c;
CREATE INDEX クラス字 ON クラス(タグ, c, 順);
CREATE TABLE 数 AS SELECT 順, count(*) 長さ, count(DISTINCT c) 種類 FROM クラス GROUP BY 順;
CREATE INDEX 数順 ON 数(順);
CREATE TABLE 重なり AS SELECT DISTINCT a.順 i, b.順 j, a.位置, a.c FROM クラス a JOIN クラス b ON b.タグ = a.タグ AND b.c = a.c AND b.順 > a.順;
CREATE INDEX 重なり組 ON 重なり(i, j, 位置);
-- 部品の仕組みのタグは、種類の属性かクラスが違っても、同じタグなら同じ部品の変種とする
CREATE TABLE 仕組みの組 AS SELECT a.順 i, b.順 j FROM 部品 a JOIN 部品 b ON b.タグ = a.タグ AND b.順 > a.順 WHERE a.仕組み AND b.仕組み;
CREATE INDEX 仕組み索 ON 仕組みの組(i, j);
-- 組は、クラスの半分以上が重なる 2 つ。一方のクラスをもう一方がすべて持てば「はい」
CREATE TABLE 重なりの組 AS SELECT g.i, g.j, iif(g.本 = min(x.長さ, y.長さ), 1, 0) 含む
  FROM (SELECT i, j, count(*) 本, count(DISTINCT c) 同じ FROM 重なり GROUP BY i, j) g JOIN 数 x ON x.順 = g.i JOIN 数 y ON y.順 = g.j
  WHERE g.本 * 2 >= x.種類 + y.種類 - g.同じ AND NOT EXISTS (SELECT 1 FROM 仕組みの組 s WHERE s.i = g.i AND s.j = g.j);
CREATE TABLE 組 AS SELECT row_number() OVER (ORDER BY p.タグ, t.i, t.j) 番, t.i, t.j, t.答え, t.理由
  FROM (SELECT i, j, 'はい' 答え, '部品の仕組みのタグが同じで、種類の属性かクラスだけが違う' 理由 FROM 仕組みの組
    UNION ALL SELECT i, j, iif(含む, 'はい', '決まらない'), iif(含む, '一方のクラスを、もう一方がすべて持つ', '一部のクラスだけが同じ') FROM 重なりの組) t
  JOIN 部品 p ON p.順 = t.i;
-- まとまりは、答えが「はい」の組でつながる部品の集まり。組を 1 本ずつ足して、片方の根を、もう片方の根に付け替える
CREATE TABLE 根表(id INTEGER PRIMARY KEY, 根 INTEGER);
INSERT INTO 根表 SELECT DISTINCT id, id FROM 部品;
CREATE INDEX 根索 ON 根表(根);
CREATE TABLE 辺(a INTEGER, b INTEGER);
CREATE TRIGGER 連結 AFTER INSERT ON 辺 WHEN (SELECT 根 FROM 根表 WHERE id = NEW.a) <> (SELECT 根 FROM 根表 WHERE id = NEW.b)
BEGIN
  UPDATE 根表 SET 根 = (SELECT 根 FROM 根表 WHERE id = NEW.a) WHERE 根 = (SELECT 根 FROM 根表 WHERE id = NEW.b);
END;
INSERT INTO 辺 SELECT x.id, y.id FROM 組 JOIN 部品 x ON x.順 = 組.i JOIN 部品 y ON y.順 = 組.j WHERE 組.答え = 'はい' ORDER BY 組.番;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '組', (SELECT json_group_array(json_array(i, j, json((SELECT json_group_array(c ORDER BY 位置) FROM 重なり r WHERE r.i = 組.i AND r.j = 組.j)), 答え, 理由) ORDER BY 番) FROM 組)
  UNION ALL SELECT 'まとまり', (SELECT json_group_array(json(v) ORDER BY 先) FROM (SELECT min(p.順) 先, json_group_array(p.順 ORDER BY p.順) v FROM 部品 p JOIN 根表 n ON n.id = p.id GROUP BY n.根))
  UNION ALL SELECT 'なぜ', json_quote('一部のクラスだけが同じで、同じ部品の変種かが決まらない')
  UNION ALL SELECT '人が渡すもの', json_quote('同じ部品としてまとめるか、別の部品とするかの決定');
