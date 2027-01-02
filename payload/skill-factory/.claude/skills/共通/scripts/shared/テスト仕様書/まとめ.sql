-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 形だけ.sql
-- 画面.json の「確かめ」が、形(JSON Schema)の外れだけを受け取るための決まり(外れは、shared/まとめ.sql/テストケース.sql が受け取る)
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
CREATE TABLE 要る入力(名前 TEXT);
-- ■ 画面.sql
-- テスト仕様書の画面。表 入力(j) はテストケースの JSON、表 ファイル(名, パス, 本文) は定義の「読む」。ビュー 出力(json) の 1 行がひな形の値
-- ===== 元の値 =====
CREATE TABLE G(k TEXT PRIMARY KEY, v);
INSERT INTO G SELECT 'S', json_extract(j,'$.工程') FROM 入力;
INSERT INTO G SELECT 'N', json_extract(j,'$.節') FROM 入力;
CREATE TABLE 工程(o INTEGER, s TEXT);
INSERT INTO 工程 VALUES (0,'単体'),(1,'結合'),(2,'総合');
CREATE TABLE 技法(o INTEGER, t TEXT, note TEXT);
INSERT INTO 技法 VALUES (0,'境界値分析','境界値分析(境界の両側の 2 値)'),(1,'同値分割法','同値分割法(値のまとまりごとに 1 つ)'),(2,'デシジョンテーブルテスト','デシジョンテーブルテスト(条件の組み合わせの列ごとに 1 つ)'),
 (3,'状態遷移テスト','状態遷移テスト(決まった移り変わりごとに 1 つ)'),(4,'直交表','直交表(2 つの因子の値の組ごとに、どれかの行で 1 回)'),(5,'シナリオテスト','シナリオテスト(業務の流れごとに 1 つ)');
CREATE TABLE 値の種類(k TEXT, t TEXT);
INSERT INTO 値の種類 VALUES ('境界の値','境界値分析'),('値のグループ(正しい値)','同値分割法'),('値のグループ(誤った値)','同値分割法'),('条件の組み合わせ','デシジョンテーブルテスト'),('状態の移り変わり','状態遷移テスト'),('値の組(2 つの因子)','直交表'),('業務の流れ(主要業務)','シナリオテスト'),('業務の流れ(例外業務)','シナリオテスト');

-- ===== 参照の表(テスト観点表.md、テストの種類.md)を読み、形を確かめる =====
CREATE TABLE 行(f TEXT, i INTEGER, t TEXT);
INSERT INTO 行 SELECT x.名, e.key, e.value FROM ファイル x, json_each(分割(x.本文, '\r?\n')) e WHERE x.名 IN ('観点表','種類');
CREATE TABLE 章(o INTEGER, f TEXT, name TEXT, cols INTEGER, fixed TEXT);
INSERT INTO 章 VALUES (1,'観点表','縦軸',1,'[]'),(2,'観点表','横軸',2,'[null,"説明"]'),(3,'観点表','工程ごとに使う行',3,'["工程","使う行","説明"]'),(5,'種類','結合',3,NULL),(6,'種類','総合',3,NULL);
CREATE TABLE 位置 AS SELECT c.*, (SELECT min(i) FROM 行 l WHERE l.f=c.f AND trim(l.t)='## '||c.name) AS at, NULL AS hi, '[]' AS head FROM 章 c;
UPDATE 位置 SET hi = (SELECT min(l.i) FROM 行 l LEFT JOIN 行 n ON n.f=l.f AND n.i=l.i+1 WHERE l.f=位置.f AND l.i>位置.at
  AND (substr(l.t,1,3)='## ' OR (substr(l.t,1,1)='|' AND 一致(coalesce(n.t,''),'^\|\s*-') IS NOT NULL)));
-- 行を | で分ける。\| は区切りにしない
CREATE TABLE セル(f TEXT, i INTEGER, cells TEXT);
INSERT INTO セル SELECT f, i, (SELECT json_group_array(trim(replace(e.value, char(3), '|')) ORDER BY e.key) FROM json_each(分割(replace(置換(置換(trim(t),'^\|','',''),'\|$','',''), '\|', char(3)), '\|')) e) FROM 行 WHERE substr(trim(t),1,1)='|';
UPDATE 位置 SET head = coalesce((SELECT c.cells FROM セル c JOIN 行 l ON l.f=c.f AND l.i=c.i WHERE c.f=位置.f AND c.i=位置.hi AND substr(l.t,1,3)<>'## '), '[]');
CREATE TABLE 表行(o INTEGER, f TEXT, name TEXT, i INTEGER, k INTEGER, t TEXT, cells TEXT, n INTEGER);
INSERT INTO 表行 SELECT p.o, p.f, p.name, l.i, l.i-p.hi-2, l.t, c.cells, json_array_length(p.head) FROM 位置 p JOIN 行 l ON l.f=p.f AND l.i>=p.hi+2 JOIN セル c ON c.f=l.f AND c.i=l.i
 WHERE substr(l.t,1,1)='|' AND NOT EXISTS (SELECT 1 FROM 行 b WHERE b.f=p.f AND b.i>=p.hi+2 AND b.i<l.i AND substr(b.t,1,1)<>'|');
CREATE TABLE 誤り(o REAL, m TEXT);
CREATE VIEW 章の名 AS SELECT p.*, x.パス AS 道 FROM 位置 p JOIN ファイル x ON x.名=p.f;
INSERT INTO 誤り SELECT o*100+1, 道||' が、章「'||name||'」を持たない' FROM 章の名 WHERE at IS NULL;
INSERT INTO 誤り SELECT o*100+2, 道||' の章「'||name||'」の表の見出しが、名前のある '||cols||' 列でない' FROM 章の名 WHERE f='観点表' AND at IS NOT NULL AND (json_array_length(head)<>cols OR EXISTS (SELECT 1 FROM json_each(head) WHERE value=''));
INSERT INTO 誤り SELECT o*100+3+k.key*0.1, 道||' の章「'||name||'」の表の '||(k.key+1)||' 列目の見出しが「'||k.value||'」でない' FROM 章の名 p, json_each(p.fixed) k WHERE p.f='観点表' AND at IS NOT NULL AND k.value IS NOT NULL AND coalesce(json_extract(p.head,'$['||k.key||']'),'')<>k.value;
INSERT INTO 誤り SELECT o*100+2, 道||' の章「'||name||'」の表の見出しが、「種類、記号、範囲と確かめること」の 3 列でない' FROM 章の名 WHERE f='種類' AND at IS NOT NULL AND coalesce((SELECT group_concat(value,'|' ORDER BY key) FROM json_each(head)),'')<>'種類|記号|範囲と確かめること';
INSERT INTO 誤り SELECT r.o*100+4+r.k*0.00001, x.パス||' の章「'||r.name||'」の行「'||trim(r.t)||'」が、値のある '||(CASE WHEN r.f='観点表' THEN r.n ELSE 3 END)||' 個のセルを持たない' FROM 表行 r JOIN ファイル x ON x.名=r.f
 WHERE json_array_length(r.cells)<>(CASE WHEN r.f='観点表' THEN r.n ELSE 3 END) OR EXISTS (SELECT 1 FROM json_each(r.cells) WHERE value='');
INSERT INTO 誤り SELECT o*100+5, 道||' の章「'||name||'」の表が、行を持たない' FROM 章の名 p WHERE at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 表行 r WHERE r.o=p.o);
INSERT INTO 誤り SELECT p.o*100+6, p.道||' の章「'||p.name||'」の表の列「'||(CASE WHEN p.f='観点表' THEN json_extract(p.head,'$[0]') ELSE '種類' END)||'」に、同じ値の行がある' FROM 章の名 p
 WHERE (SELECT count(DISTINCT json_extract(cells,'$[0]'))<>count(*) FROM 表行 r WHERE r.o=p.o);
CREATE TABLE 品質 AS SELECT k AS o, json_extract(cells,'$[0]') AS q FROM 表行 WHERE o=1;
CREATE TABLE 観点 AS SELECT k AS o, json_extract(cells,'$[0]') AS a, json_extract(cells,'$[0]')||'('||json_extract(cells,'$[1]')||')' AS label FROM 表行 WHERE o=2;
CREATE TABLE 使う行 AS SELECT k AS o, json_extract(cells,'$[0]') AS s, json_extract(cells,'$[1]') AS 使う, json_extract(cells,'$[2]') AS note FROM 表行 WHERE o=3;
INSERT INTO 誤り SELECT 350, x.パス||' の章「工程ごとに使う行」の列「'||json_extract(p.head,'$[0]')||'」が、単体、結合、総合の 3 行でない' FROM 位置 p, ファイル x WHERE p.o=3 AND x.名='観点表'
 AND coalesce((SELECT group_concat(s,'|' ORDER BY o) FROM 使う行),'')<>'単体|結合|総合';
CREATE TABLE 工程の行 AS SELECT u.o AS so, u.s, e.key AS o, trim(e.value) AS q FROM 使う行 u, json_each(分割(u.使う,'、')) e;
INSERT INTO 誤り SELECT 360+w.so, x.パス||' の章「工程ごとに使う行」の'||w.s||'の'||json_extract(p.head,'$[1]')||'「'||group_concat(w.q,'、' ORDER BY w.o)||'」が、章「縦軸」の'||json_extract((SELECT head FROM 位置 WHERE o=1),'$[0]')||'にない'
 FROM 工程の行 w, 位置 p, ファイル x WHERE p.o=3 AND x.名='観点表' AND w.q NOT IN (SELECT q FROM 品質) GROUP BY w.so;
CREATE TABLE 種類表 AS SELECT name AS s, k AS o, json_extract(cells,'$[0]') AS name, json_extract(cells,'$[1]') AS mark FROM 表行 WHERE f='種類';

-- ===== 資料の名前(同じファイルの名前が 2 つ以上あるときは、見分けが付くところまで上のフォルダを付ける) =====
CREATE TABLE 資料(o INTEGER PRIMARY KEY AUTOINCREMENT, p);
INSERT INTO 資料(p) SELECT value FROM 入力, json_each(j,'$.テストベース');
INSERT INTO 資料(p) SELECT json_extract(value,'$.テストベースのファイル') FROM json_each((SELECT v FROM G WHERE k='N'),'$.読んだ範囲.ファイル');
INSERT INTO 資料(p) SELECT json_extract(o.value,'$.ファイル') FROM json_each((SELECT v FROM G WHERE k='N'),'$.読んだ範囲.候補') c, json_each(c.value,'$.出典') o;
INSERT INTO 資料(p) SELECT json_extract(value,'$.ファイル') FROM json_each((SELECT v FROM G WHERE k='N'),'$.見出しの分け方');
INSERT INTO 資料(p) SELECT json_extract(value,'$.ファイル') FROM json_each((SELECT v FROM G WHERE k='N'),'$.トレーサビリティ');
INSERT INTO 資料(p) SELECT json_extract(value,'$.ファイル') FROM json_each((SELECT v FROM G WHERE k='N'),'$.テストベースへの指摘');
CREATE TABLE 道 AS SELECT min(o) AS o, p, 置換(p,'^.*/','','') AS base,
  (SELECT json_group_array(e.value ORDER BY e.key) FROM json_each(分割(p,'/')) e WHERE e.value NOT IN ('','.')) AS parts
 FROM 資料 WHERE typeof(p)='text' AND p<>'' GROUP BY p;
CREATE TABLE 末 AS WITH RECURSIVE n(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM n WHERE n<64)
 SELECT d.p, n.n, (SELECT group_concat(value,'/' ORDER BY key) FROM json_each(d.parts) WHERE key>=json_array_length(d.parts)-n.n) AS t FROM 道 d, n WHERE n.n<=max(json_array_length(d.parts),2);
CREATE TABLE 出す名 AS
 SELECT d.p, d.o, (SELECT min(o) FROM 道 g WHERE g.base=d.base) AS go,
  (SELECT t FROM 末 m WHERE m.p=d.p AND m.n = (SELECT min(n) FROM 末 a WHERE a.p=d.p AND a.n>=2 AND (a.n>=json_array_length(d.parts)
     OR NOT EXISTS (SELECT 1 FROM 道 q, 末 b WHERE q.base=d.base AND q.parts<>d.parts AND b.p=q.p AND b.n=min(a.n, json_array_length(q.parts)) AND b.t=a.t)))) AS name
 FROM 道 d WHERE (SELECT count(DISTINCT g.parts) FROM 道 g WHERE g.base=d.base)>1;

-- ===== 置き換えの決まり =====
SELECT 定め('sd', json_object('守る', json(coalesce((SELECT json_group_object(p, name ORDER BY go, o) FROM 出す名),'{}')),
  '手順', json('[["(?:[^\\s、。()()「」『』`<>|:/]+/)+([^\\s、。()()「」『』`<>|:/]+\\.[A-Za-z0-9]+)(:\\d+(?:-\\d+)?)?","g","$1$2"]]')));
CREATE TABLE 名前(p TEXT PRIMARY KEY, name TEXT);
INSERT OR IGNORE INTO 名前 SELECT p, name FROM 出す名;
INSERT OR IGNORE INTO 名前 SELECT p, 置換(p,'^.*/','','') FROM 資料 WHERE p IS NOT NULL;
CREATE TABLE ids AS SELECT key AS i, json_extract(value,'$.ID') AS id, value AS v FROM 入力, json_each(j,'$.テストケース');
CREATE UNIQUE INDEX ids_i ON ids(i);
CREATE TABLE tc AS SELECT DISTINCT id, (SELECT v FROM G WHERE k='S')||'-'||lower(id) AS a FROM ids;
CREATE TABLE E(m TEXT);
INSERT INTO E VALUES ('["[&<>\"]","g","",{"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}]');
CREATE TABLE tcの字 AS SELECT coalesce(json_group_object(id, '<a class="mono" href="#'||a||'">'||id||'</a>'),'{}') AS m FROM tc;
SELECT 定め('flink', '{"手順":['||m||',["指摘-\\d+","g","<a href=\"#$0\">$0</a>"]]}') FROM E;
SELECT 定め('rich', '{"手順":['||E.m||','||json_array('TC-\d+','g','<span class="mono miss" title="この JSON にないテストケース">$0</span>', json(t.m))
  ||',["指摘-\\d+","g","<a href=\"#$0\">$0</a>"],["仮-\\d+","g","<span class=\"tmp\">$0</span>"],["画面の外:","g","<span class=\"off\">画面の外</span>"],["\\s*外した項目: ","g","<br><span class=\"off\">外した項目</span> "]]}') FROM E, tcの字 t;
SELECT 定め('case', '{"手順":['||E.m||','||json_array('TC-\d+','g','$0', json(t.m))||']}') FROM E, tcの字 t;
SELECT 定め('wbr', '{"手順":['||m||',["([_・-])","g","$1<wbr>"]]}') FROM E;

-- ===== シナリオの JSON(結合と総合) =====
CREATE TABLE SF AS SELECT json_extract(j,'$.シナリオのファイル') AS file FROM 入力;
CREATE TABLE SJ AS SELECT CASE WHEN json_valid(本文) THEN 本文 END AS t FROM ファイル WHERE 名='シナリオ';
CREATE TABLE SX AS SELECT e.key AS i, e.value AS v, json_extract(e.value,'$.ID') AS id FROM SJ, json_each(CASE WHEN json_type(SJ.t,'$.シナリオ')='array' THEN json_extract(SJ.t,'$.シナリオ') ELSE '[]' END) e
 WHERE e.type='object' AND json_type(e.value,'$.ID')='text';
CREATE TABLE S名(id TEXT PRIMARY KEY, name TEXT);
INSERT OR REPLACE INTO S名 SELECT id, 当て('sd', json_extract(v,'$.名前')) FROM SX WHERE json_type(v,'$.名前')='text' ORDER BY i;
CREATE TABLE S条件(id TEXT PRIMARY KEY, t TEXT);
INSERT OR REPLACE INTO S条件 SELECT id, 当て('sd', ct) FROM (SELECT i, id, CASE WHEN coalesce(json_extract(v,'$.条件の文'),'')<>'' THEN json_extract(v,'$.条件の文')
  WHEN json_type(v,'$.条件')='array' THEN (SELECT group_concat(coalesce(json_extract(c.value,'$.値'),''),'・' ORDER BY c.key) FROM json_each(v,'$.条件') c) ELSE '' END AS ct FROM SX) WHERE coalesce(ct,'')<>'' ORDER BY i;
CREATE TABLE S結果(id TEXT PRIMARY KEY, t TEXT);
INSERT OR REPLACE INTO S結果 SELECT id, t FROM (SELECT i, id, CASE WHEN json_type(v,'$.業務の結果')='array'
  THEN (SELECT group_concat(当て('sd',r.value),'、' ORDER BY r.key) FROM json_each(v,'$.業務の結果') r WHERE r.type='text' AND r.value<>'')
  WHEN json_type(v,'$.業務の結果')='text' AND json_extract(v,'$.業務の結果')<>'' THEN 当て('sd',json_extract(v,'$.業務の結果')) END AS t FROM SX) WHERE t IS NOT NULL ORDER BY i;
CREATE TABLE S前(id TEXT PRIMARY KEY, t TEXT);
INSERT OR REPLACE INTO S前 SELECT id, (SELECT group_concat(esc(p.value),'、' ORDER BY p.key) FROM json_each(v,'$.前のシナリオ') p) FROM SX WHERE json_type(v,'$.前のシナリオ')='array' AND json_array_length(v,'$.前のシナリオ')>0 ORDER BY i;

-- ===== テストケース =====
CREATE TABLE c AS SELECT i, id,
  coalesce(json_extract(v,'$.テストの種類'),'') AS type, coalesce(json_extract(v,'$.実施方法'),'') AS method,
  coalesce(当て('sd',json_extract(v,'$.対象')),'') AS target, coalesce(当て('sd',json_extract(v,'$.テスト観点')),'') AS viewpoint, coalesce(当て('sd',json_extract(v,'$.確かめること')),'') AS chk,
  coalesce((SELECT group_concat(value,'、' ORDER BY key) FROM json_each(v,'$.テスト技法')), 'なし') AS technique,
  coalesce((SELECT group_concat(value,'、' ORDER BY key) FROM json_each(v,'$.先に行うテストケース')), 'なし') AS prev,
  coalesce(当て('sd',json_extract(v,'$.準備')),'') AS preparation,
  coalesce((SELECT group_concat((key+1)||'. '||coalesce(json_extract(value,'$.手順'),''),' ' ORDER BY key) FROM json_each(v,'$.手順')),'') AS steps,
  coalesce((SELECT group_concat((key+1)||'. '||json_extract(value,'$.期待結果'),' ' ORDER BY key) FROM json_each(v,'$.手順') WHERE coalesce(json_extract(value,'$.期待結果'),'')<>''),'') AS expected,
  coalesce(json_extract(v,'$.結果.結果'),'') AS result,
  coalesce(当て('sd',coalesce((SELECT group_concat(value || CASE WHEN substr(value,-1) IN ('。','.') THEN '' ELSE '。' END, '' ORDER BY key) FROM json_each(v,'$.結果.実際の結果')),'')),'') AS actual,
  coalesce(当て('sd',json_extract(v,'$.結果.判定')),'') AS judge, coalesce(json_extract(v,'$.結果.実施日'),'') AS date, coalesce(json_extract(v,'$.結果.実施者'),'') AS tester,
  coalesce(json_extract(v,'$.結果.実施した環境'),'') AS caseEnv, coalesce(json_extract(v,'$.結果.保留の理由'),'') AS holdReason,
  CASE WHEN (SELECT file FROM SF) IS NOT NULL AND (SELECT file FROM SF)<>'' THEN coalesce(json_extract(v,'$.シナリオ'),'') ELSE '' END AS scenario,
  CASE WHEN (SELECT file FROM SF) IS NOT NULL AND (SELECT file FROM SF)<>'' THEN coalesce(json_extract(v,'$.業務'),'') ELSE '' END AS biz,
  '実行前' AS kind, 'r-none' AS cls, v FROM ids;
UPDATE c SET kind='合格', cls='r-pass' WHERE result='合格';
UPDATE c SET kind='不合格', cls='r-fail' WHERE substr(result,1,3)='不合格';
UPDATE c SET kind='保留', cls='r-hold' WHERE substr(result,1,2)='保留';
CREATE UNIQUE INDEX c_i ON c(i);
CREATE TABLE 結果名(o INTEGER, k TEXT);
INSERT INTO 結果名 VALUES (1,'合格'),(2,'不合格'),(3,'保留'),(4,'実行前');
CREATE TABLE 件(k TEXT, n INTEGER);
INSERT INTO 件 SELECT k, (SELECT count(*) FROM c WHERE kind=r.k) FROM 結果名 r ORDER BY o;

-- シナリオの並びと業務
CREATE TABLE S業務(id TEXT PRIMARY KEY, biz TEXT);
INSERT OR REPLACE INTO S業務 SELECT id, json_extract(v,'$.業務') FROM SX WHERE json_type(v,'$.業務')='text' AND json_extract(v,'$.業務')<>'' ORDER BY i;
CREATE TABLE 業務順 AS SELECT biz, min(o) AS o FROM (
  SELECT json_extract(v,'$.業務') AS biz, i AS o FROM SX WHERE json_type(v,'$.業務')='text' AND json_extract(v,'$.業務')<>''
  UNION ALL SELECT json_extract(v,'$.業務'), 1000000+i FROM ids WHERE coalesce(json_extract(v,'$.業務'),'')<>'') GROUP BY biz;
INSERT OR IGNORE INTO S業務 SELECT json_extract(v,'$.シナリオ'), json_extract(v,'$.業務') FROM ids WHERE coalesce(json_extract(v,'$.シナリオ'),'')<>'' AND coalesce(json_extract(v,'$.業務'),'')<>'' ORDER BY i;
INSERT INTO G SELECT 'scn', coalesce((SELECT file FROM SF),'')<>'';
INSERT INTO G SELECT 'hasBiz', (SELECT v FROM G WHERE k='scn') AND EXISTS (SELECT 1 FROM ids WHERE coalesce(json_extract(v,'$.業務'),'')<>'');
DELETE FROM 業務順 WHERE NOT (SELECT v FROM G WHERE k='hasBiz');
CREATE TABLE Sid AS SELECT DISTINCT json_extract(v,'$.シナリオ') AS id, CAST(substr(json_extract(v,'$.シナリオ'),4) AS INTEGER) AS n FROM ids WHERE (SELECT v FROM G WHERE k='scn') AND coalesce(json_extract(v,'$.シナリオ'),'')<>'';

-- ===== テストの種類 =====
INSERT INTO G SELECT 'typed', (SELECT v FROM G WHERE k='S')<>'単体' AND EXISTS (SELECT 1 FROM c WHERE type<>'');
CREATE TABLE tx AS SELECT t.o, t.name, t.mark, t.o%4 AS idx, 置換(置換(t.name,'^シナリオテスト\((.*)\)$','','$1'),'(.)テスト$','','$1') AS short,
  (SELECT count(*) FROM c WHERE type=t.name) AS n FROM 種類表 t WHERE t.s=(SELECT v FROM G WHERE k='S') AND (SELECT v FROM G WHERE k='typed');
DELETE FROM tx WHERE n=0 AND (SELECT v FROM G WHERE k='S')<>'結合';
INSERT INTO G SELECT 'cond', (SELECT v FROM G WHERE k='typed') AND (SELECT v FROM G WHERE k='S')='総合' AND (SELECT v FROM G WHERE k='scn') AND EXISTS (SELECT 1 FROM S条件);
INSERT INTO G SELECT 'resCol', (SELECT v FROM G WHERE k='typed') AND (SELECT v FROM G WHERE k='S')='総合' AND (SELECT v FROM G WHERE k='scn') AND EXISTS (SELECT 1 FROM c)
  AND NOT EXISTS (SELECT 1 FROM c WHERE scenario NOT IN (SELECT id FROM S結果));
INSERT INTO G SELECT 'multiBiz', (SELECT count(DISTINCT biz) FROM c)>1;

-- ===== 文を人向けに分ける(場所はパスの一覧へ、ほかのバッククォートの字はコードの見た目へ) =====
CREATE TABLE P(src, only, intext);
INSERT INTO P SELECT src, '^'||src||'$', src||'(?:\s*(?:から|[をにでのとへはが]))?' FROM (SELECT '[^\s、。,()()「」『』`<>|:]+\.(?:md|json|js|mjs|cjs|html|css|txt|csv|png|jpg|log|yml|yaml|ts|tsx|sql|sh)(?::\d+(?:-\d+)?)?' AS src);
CREATE TABLE 提案 AS SELECT c.id, c.i AS ci, p.key AS k, coalesce(当て('sd',json_extract(p.value,'$.元の文')),'') AS frm, coalesce(当て('sd',json_extract(p.value,'$.直す案')),'') AS too,
  coalesce(json_extract(p.value,'$.根拠'),'') AS why, coalesce(json_extract(p.value,'$.承認'),'') AS ok FROM c, json_each(c.v,'$.結果.修正の提案') p;
DELETE FROM 提案 WHERE ci < (SELECT max(ci) FROM 提案 x WHERE x.id=提案.id);
CREATE TABLE 文(s TEXT PRIMARY KEY);
INSERT OR IGNORE INTO 文 SELECT actual FROM c;
INSERT OR IGNORE INTO 文 SELECT holdReason FROM c;
INSERT OR IGNORE INTO 文 SELECT why FROM 提案;
CREATE TABLE 片 AS SELECT 文.s, e.key AS k, e.value AS t, (e.key%2=1) AS code,
  (e.key%2=1 AND 一致(trim(e.value),(SELECT only FROM P)) IS NOT NULL) AS isPath FROM 文, json_each(分割(文.s,'`([^`]+)`')) e;
CREATE INDEX 片_s ON 片(s);
CREATE TABLE コード AS SELECT s, k, t, row_number() OVER (PARTITION BY s ORDER BY k)-1 AS n FROM 片 WHERE code AND NOT isPath;
CREATE INDEX コード_s ON コード(s);
CREATE TABLE 組 AS SELECT 文.s, coalesce((SELECT group_concat(CASE WHEN NOT p.code THEN p.t WHEN p.isPath THEN '' ELSE char(2)||(SELECT n FROM コード q WHERE q.s=p.s AND q.k=p.k)||char(2) END,'' ORDER BY p.k) FROM 片 p WHERE p.s=文.s),'') AS t FROM 文;
CREATE TABLE 場所 AS SELECT s, 0 AS part, k AS o, trim(t) AS p FROM 片 WHERE isPath
 UNION ALL SELECT g.s, 1, e.key, 置換(e.value,'\s*(?:から|[をにでのとへはが])$','','') FROM 組 g, json_each(全一致(g.t,(SELECT intext FROM P))) e;
CREATE INDEX 場所_s ON 場所(s);
UPDATE 組 SET t = trim(置換(置換(置換(置換(置換(置換(t, (SELECT intext FROM P),'g',''), '[((]\s*[))]|「\s*」','g',''), '\s{2,}','g',' '), '([。、])\1+','g','$1'), '、([。])','g','$1'), '^[。、\s]+','',''));
CREATE TABLE 人文 AS SELECT g.s, coalesce((SELECT group_concat('<span class="sent">'||
   (WITH RECURSIVE r(n,x) AS (SELECT 0, esc(trim(l.value)) UNION ALL SELECT r.n+1, replace(r.x, char(2)||r.n||char(2), '<code class="so-code">'||esc(q.t)||'</code>') FROM r JOIN コード q ON q.s=g.s AND q.n=r.n)
    SELECT x FROM r ORDER BY n DESC LIMIT 1)
   ||'</span>','' ORDER BY l.key) FROM json_each(分割(g.t,'(?<=。)')) l WHERE trim(l.value) NOT IN ('','。')),'') AS html FROM 組 g;
CREATE UNIQUE INDEX 人文_s ON 人文(s);

-- ===== テストケースの詳しい中身 =====
CREATE TABLE 環境 AS SELECT i, CASE WHEN m IS NOT NULL THEN trim(json_extract(m,'$[1]')) ELSE trim(caseEnv) END AS browser, CASE WHEN m IS NOT NULL THEN trim(json_extract(m,'$[2]')) ELSE '' END AS tool
 FROM (SELECT i, caseEnv, 一致(caseEnv,'^(.*?)\s*/\s*(e2e.*)$') AS m FROM c);
CREATE UNIQUE INDEX 環境_i ON 環境(i);
CREATE TABLE 仮 AS SELECT e.key AS o, '仮-'||json_extract(e.value,'$.番号') AS r0, coalesce(当て('sd',json_extract(e.value,'$.テストベースのどこが読めなかったか')),'') AS r1,
  coalesce(当て('sd',json_extract(e.value,'$.仮に決めた中身')),'') AS r2, coalesce(当て('sd',json_extract(e.value,'$.確かめる相手')),'') AS r3,
  coalesce(nullif(json_extract(e.value,'$.指摘'),''),'なし') AS r4 FROM json_each((SELECT v FROM G WHERE k='N'),'$.仮に決めた点') e;
CREATE TABLE 前提 AS SELECT c.i, a.o, a.k, trim(coalesce(当て('sd', a.val),'')) AS v FROM c, (SELECT 0 AS o, '実施する利用者' AS k, ids.i AS ci, coalesce(json_extract(v,'$.前提条件.実施する利用者.役割'),'')||' '||coalesce((SELECT group_concat('仮-'||value,' ' ORDER BY key) FROM json_each(v,'$.前提条件.実施する利用者.仮の番号')),'') AS val FROM ids
  UNION ALL SELECT 1, '開始する画面', ids.i, coalesce(json_extract(v,'$.前提条件.開始する画面.名前'),'')||CASE WHEN coalesce(json_extract(v,'$.前提条件.開始する画面.URL'),'')<>'' THEN '('||json_extract(v,'$.前提条件.開始する画面.URL')||')' ELSE '' END||' '||coalesce((SELECT group_concat('仮-'||value,' ' ORDER BY key) FROM json_each(v,'$.前提条件.開始する画面.仮の番号')),'') FROM ids
  UNION ALL SELECT 2, '事前のデータ', ids.i, coalesce(json_extract(v,'$.前提条件.事前のデータ.内容'),'')||' '||coalesce((SELECT group_concat('仮-'||value,' ' ORDER BY key) FROM json_each(v,'$.前提条件.事前のデータ.仮の番号')),'') FROM ids) a WHERE a.ci=c.i;
CREATE INDEX 前提_i ON 前提(i);
CREATE TABLE 使う仮 AS SELECT c.i, e.value AS t, min(e.key) AS o FROM c, json_each(全一致((SELECT group_concat(k||': '||v,' ' ORDER BY o) FROM 前提 p WHERE p.i=c.i)||' '||c.preparation||' '||c.steps||' '||c.expected,'仮-\d+')) e GROUP BY c.i, e.value;
CREATE INDEX 使う仮_i ON 使う仮(i);
CREATE TABLE 期待 AS SELECT c.i, s.key AS n, 当て('sd',coalesce(json_extract(s.value,'$.手順'),'')) AS step, 当て('sd',coalesce(json_extract(s.value,'$.期待結果'),'')) AS expected FROM c, json_each(c.v,'$.手順') s;
CREATE INDEX 期待_i ON 期待(i);
-- 期待結果を文ごとに分け、「」で囲んだ名前が 4 つ以上続く所は、個数の字に置き換えて名前を並べる
CREATE TABLE 文節 AS SELECT i, n, k, t, 一致(t,'^([\s\S]*?)(「[^「」]*」(?:、?「[^「」]*」){3,})([\s\S]*)$') AS m FROM
 (SELECT x.i, x.n, e.key AS k, trim(e.value) AS t FROM 期待 x, json_each(外で分割(x.expected,'。','「『（([','」』）)]')) e WHERE x.expected<>'' AND trim(e.value)<>'');
CREATE TABLE 段 AS SELECT i, n, row_number() OVER (PARTITION BY i,n ORDER BY k) AS k,
  CASE WHEN m IS NULL THEN t ELSE json_extract(m,'$[1]')||'次の '||json_array_length(全一致(json_extract(m,'$[2]'),'「[^「」]*」'))||' 個'||json_extract(m,'$[3]') END AS text,
  CASE WHEN m IS NOT NULL THEN json_extract(m,'$[2]') END AS names FROM 文節;
CREATE INDEX 段_i ON 段(i,n);
CREATE TABLE 証跡 AS SELECT c.i, e.key AS k, coalesce(当て('sd',json_extract(e.value,'$.名前')),'') AS name, json_extract(e.value,'$.パス') AS path FROM c, json_each(c.v,'$.結果.証跡') e;
CREATE INDEX 証跡_i ON 証跡(i);
-- ファイルの場所は、実際の結果、修正の提案の根拠、証跡の順に、重なりなく並べる
CREATE TABLE 場所の一覧 AS SELECT i, p, min(o) AS o FROM (
  SELECT c.i, s.p, s.part*100000+s.o AS o FROM c JOIN 場所 s ON s.s=c.actual
  UNION ALL SELECT c.i, s.p, 10000000+t.k*1000000+s.part*100000+s.o FROM c JOIN 提案 t ON t.ci=c.i JOIN 場所 s ON s.s=t.why WHERE c.kind='保留' OR 1
  UNION ALL SELECT i, path, 1000000000+k FROM 証跡) GROUP BY i, p;
CREATE INDEX 場所の一覧_i ON 場所の一覧(i);

-- ===== 指摘 =====
CREATE TABLE 指摘 AS SELECT e.key AS o, json_extract(e.value,'$.番号') AS n, '指摘-'||json_extract(e.value,'$.番号') AS no, json_extract(e.value,'$.種類') AS kind,
  coalesce(当て('sd',json_extract(e.value,'$.場所')),'') AS place, coalesce(当て('sd',json_extract(e.value,'$.問題')),'') AS problem, coalesce(当て('sd',json_extract(e.value,'$.直し方の案')),'') AS fix,
  coalesce(当て('sd',json_extract(e.value,'$.確かめる相手')),'') AS ask, json_extract(e.value,'$.ファイル') AS file, json_extract(e.value,'$.行') AS line,
  coalesce(当て('sd',json_extract(e.value,'$.影響')),'') AS impact FROM json_each((SELECT v FROM G WHERE k='N'),'$.テストベースへの指摘') e;
CREATE TABLE F AS SELECT row_number() OVER (ORDER BY n, o)-1 AS r, * FROM 指摘;
CREATE TABLE 相手 AS SELECT ask, row_number() OVER (ORDER BY min(r))-1 AS a FROM F GROUP BY ask;

-- ===== 網羅、仮に決めた点、足りない箇所 =====
CREATE TABLE 網 AS SELECT e.key AS o, coalesce(当て('sd',json_extract(e.value,'$.確かめるべきもの')),'') AS r0, json_extract(e.value,'$.種類') AS r1,
  coalesce((SELECT group_concat(value,'、' ORDER BY key) FROM json_each(e.value,'$.テストケース')),'') AS r2, json_extract(e.value,'$.網羅') AS r3,
  coalesce(当て('sd',json_extract(e.value,'$.確かめていない理由')),'') AS r4 FROM json_each((SELECT v FROM G WHERE k='N'),'$.網羅') e;
CREATE TABLE 跡 AS SELECT e.key AS o, json_extract(e.value,'$.ファイル') AS f, json_extract(e.value,'$.開始行') AS a,
  CASE WHEN json_extract(e.value,'$.終了行')<>json_extract(e.value,'$.開始行') THEN json_extract(e.value,'$.終了行') ELSE json_extract(e.value,'$.開始行') END AS b,
  json_extract(e.value,'$.ファイル')||':'||json_extract(e.value,'$.開始行')||CASE WHEN json_extract(e.value,'$.終了行')<>json_extract(e.value,'$.開始行') THEN '-'||json_extract(e.value,'$.終了行') ELSE '' END AS line,
  coalesce(当て('sd',json_extract(e.value,'$.原文')),'') AS src, json_extract(e.value,'$.扱い') AS kind,
  CASE WHEN json_type(e.value,'$.決まり')='object' THEN json_extract(e.value,'$.決まり.番号')||' '||当て('sd',json_extract(e.value,'$.決まり.文')) ELSE '' END AS rule,
  json_extract(e.value,'$.挙げた人') AS who,
  coalesce((SELECT group_concat(value,'、' ORDER BY key) FROM json_each(e.value,'$.テストケース') HAVING count(*)>0),'なし') AS tcs,
  coalesce(当て('sd',json_extract(e.value,'$.期待結果の導き方か理由')),'') AS how FROM json_each((SELECT v FROM G WHERE k='N'),'$.トレーサビリティ') e;
-- 「TC-001〜TC-004」を 1 件ずつに広げて、リンクを並べる
CREATE TABLE 並び(s TEXT PRIMARY KEY);
INSERT OR IGNORE INTO 並び SELECT r2 FROM 網;
INSERT OR IGNORE INTO 並び SELECT tcs FROM 跡;
CREATE TABLE L AS WITH RECURSIVE m AS (SELECT 並び.s, e.key AS k, 一致(e.value,'TC-(\d+)(?:〜TC-(\d+))?') AS g FROM 並び, json_each(全一致(並び.s,'TC-(\d+)(?:〜TC-(\d+))?')) e),
  r(s,k,n,b,w) AS (SELECT s, k, CAST(json_extract(g,'$[1]') AS INTEGER), CAST(coalesce(json_extract(g,'$[2]'),json_extract(g,'$[1]')) AS INTEGER), length(json_extract(g,'$[1]')) FROM m
   UNION ALL SELECT s, k, n+1, b, w FROM r WHERE n<b AND n-0<b AND n<100000)
  SELECT s, 'TC-'||番号を埋める(n,w) AS id, row_number() OVER (PARTITION BY s ORDER BY k,n) AS o FROM r WHERE n<=b;
DELETE FROM L WHERE o>500;
CREATE INDEX L_s ON L(s);
CREATE TABLE LH AS SELECT p.s, coalesce((SELECT group_concat(CASE WHEN l.id IN (SELECT id FROM tc) THEN (SELECT '<a class="mono" href="#'||a||'">'||tc.id||'</a>' FROM tc WHERE tc.id=l.id) ELSE '<span class="mono miss" title="この JSON にないテストケース">'||l.id||'</span>' END,' ' ORDER BY l.o) FROM L l WHERE l.s=p.s),'') AS h FROM 並び p;
CREATE UNIQUE INDEX LH_s ON LH(s);
CREATE TABLE 足 AS SELECT e.key AS o, CASE WHEN json_extract(e.value,'$.種類')='観点表のマス' THEN '' ELSE json_extract(e.value,'$.種類')||': ' END || coalesce(当て('sd',json_extract(e.value,'$.名前')),'') AS r0,
  coalesce(当て('sd',json_extract(e.value,'$.テストベースのどこに書かれていなかったか')),'') AS r1, coalesce(当て('sd',json_extract(e.value,'$.確かめる相手')),'') AS r2,
  coalesce(json_extract(e.value,'$.指摘'),'') AS r3 FROM json_each((SELECT v FROM G WHERE k='N'),'$.足りない箇所') e;
CREATE VIEW リンク指摘 AS SELECT o, CASE WHEN r3<>'' AND r3<>'なし' THEN 当て('flink',r3) ELSE 'なし' END AS h FROM 足;

-- ===== 見出し、網羅表、技法 =====
CREATE TABLE 見 AS SELECT e.key AS o, json_extract(e.value,'$.ファイル') AS f, coalesce(当て('sd',json_extract(e.value,'$.見出し')),'') AS h, json_extract(e.value,'$.分け方') AS kind,
  coalesce(当て('sd',json_extract(e.value,'$.決め手になった文')),'') AS word, coalesce(nullif(json_extract(e.value,'$.指摘'),''),'なし') AS finding FROM json_each((SELECT v FROM G WHERE k='N'),'$.見出しの分け方') e;
CREATE TABLE 見F AS SELECT f, min(o) AS go, row_number() OVER (ORDER BY min(o)) AS fo, count(*) AS n, sum(kind='範囲') AS 範囲, sum(kind='参照') AS 参照 FROM 見 GROUP BY f;
CREATE TABLE 跡F AS SELECT f, row_number() OVER (ORDER BY min(o))-1 AS fo, max(0,max(b)) AS lines, count(*) AS rowsN, sum(kind='決まりを挙げた') AS rules, sum(kind='決まりを挙げた' AND tcs='なし') AS noTc FROM 跡 GROUP BY f;
CREATE TABLE 開く AS SELECT f FROM 跡F WHERE noTc>0 AND rowsN<=40 ORDER BY fo LIMIT 3;
-- 同じ行の番号が続くところを 1 つの組にする
CREATE TABLE 跡組 AS SELECT *, sum(first) OVER (PARTITION BY f ORDER BY o) AS g FROM (SELECT *, coalesce(line<>lag(line) OVER (PARTITION BY f ORDER BY o),1) AS first FROM 跡);
CREATE TABLE 跡行 AS SELECT f, o, '<tr>' || CASE WHEN j=1 THEN '<td class="ln" rowspan="'||n||'">'||esc(CASE WHEN gb>ga THEN ga||'〜'||gb ELSE ga END)||'</td><td class="src" rowspan="'||n||'">'||esc(gsrc)||'</td><td class="'||cls||'" rowspan="'||n||'">'||esc(gkind)||'</td>' ELSE '' END
  || CASE WHEN gkind IN ('決まりを挙げた','参照の見出しの決まり(候補の外)') THEN '<td>'||esc(rule)||'</td><td>'||esc(who)||'</td><td>'||CASE WHEN tcs='なし' THEN '<span class="miss">なし</span>' ELSE (SELECT h FROM LH WHERE s=tcs) END||'</td><td>'||当て('rich',how)||'</td></tr>'
     ELSE '<td colspan="4" class="sub">'||当て('rich',how)||'</td></tr>' END AS h
 FROM (SELECT *, row_number() OVER w AS j, count(*) OVER (PARTITION BY f,g) AS n, first_value(a) OVER w AS ga, first_value(b) OVER w AS gb, first_value(src) OVER w AS gsrc, first_value(kind) OVER w AS gkind,
   CASE WHEN first_value(kind) OVER w='決まりを挙げた' THEN 'k-rule' WHEN first_value(kind) OVER w IN ('見出し','空の行','決まりを含まない','候補の外','参照の見出しの決まり(候補の外)') THEN 'k-none' ELSE 'k-other' END AS cls
   FROM 跡組 WINDOW w AS (PARTITION BY f,g ORDER BY o));
-- 行ごとの扱い(後の行が勝つ)。順番は、行が初めて出た順
CREATE TABLE 行扱い AS WITH RECURSIVE r(o,f,n,b,kind) AS (SELECT o,f,a,b,kind FROM 跡 WHERE a<=b UNION ALL SELECT o,f,n+1,b,kind FROM r WHERE n<b)
  SELECT f, n, min(o*10000000+n) AS first, max(o) AS last FROM r GROUP BY f, n;
CREATE TABLE 扱い AS SELECT CASE WHEN k IN ('見出し','空の行','決まりを含まない') THEN '決まりを含まない' ELSE 置換(k,'^別の工程で扱う.*$','','別の工程で扱う') END AS g, count(*) AS n, min(first) AS first
  FROM (SELECT (SELECT kind FROM 跡 WHERE o=l.last) AS k, l.first FROM 行扱い l) GROUP BY 1;
CREATE TABLE マス AS SELECT o, trim(json_extract(m,'$[1]')) AS name, trim(json_extract(m,'$[2]')) AS q, trim(json_extract(m,'$[3]')) AS a, r2 AS cases, r3 AS mark, r4 AS reason
  FROM (SELECT *, 一致(r0,'^(.*)\(([^×()]+?)\s*×\s*([^()]+?)\)$') AS m FROM 網 WHERE r1='テスト観点') WHERE m IS NOT NULL;
DELETE FROM マス WHERE q NOT IN (SELECT q FROM 品質) OR a NOT IN (SELECT a FROM 観点);
CREATE TABLE 見る AS SELECT o, q FROM 品質 WHERE q IN (SELECT q FROM 工程の行 WHERE s=(SELECT v FROM G WHERE k='S')) OR q IN (SELECT q FROM マス);
CREATE TABLE マス状態 AS SELECT q, a, max(mark='○') AS ok, group_concat(name||'|'||reason,'/' ORDER BY o) AS key FROM マス GROUP BY q, a;
-- 指摘の番号の一覧は、続く 3 つ以上の番号をまとめて書く
CREATE TABLE 欠けの番号 AS SELECT '全体' AS k, CAST(replace(e.value,'指摘-','') AS INTEGER) AS n FROM マス m JOIN マス状態 s ON s.q=m.q AND s.a=m.a, json_each(全一致(m.reason,'指摘-\d+')) e WHERE NOT s.ok
 UNION SELECT m.q||'|'||m.a, CAST(replace(e.value,'指摘-','') AS INTEGER) FROM マス m, json_each(全一致(m.reason,'指摘-\d+')) e;
CREATE TABLE まとめ AS SELECT k, group_concat(CASE WHEN c>=3 THEN '指摘-'||lo||'〜'||hi WHEN c=2 THEN '指摘-'||lo||'、指摘-'||hi ELSE '指摘-'||lo END,'、' ORDER BY lo) AS t
  FROM (SELECT k, min(n) AS lo, max(n) AS hi, count(*) AS c FROM (SELECT k, n, n-row_number() OVER (PARTITION BY k ORDER BY n) AS g FROM 欠けの番号) GROUP BY k, g) GROUP BY k;
CREATE TABLE 観点表行 AS SELECT q.o, CASE WHEN q.q NOT IN (SELECT q FROM 見る) THEN '<tr><th class="offc">'||esc(q.q)||'</th><td class="offc" colspan="'||(SELECT count(*) FROM 観点)||'">'
  || CASE WHEN q.q NOT IN (SELECT q FROM 工程の行) THEN 'どの工程でも見ない('||esc(q.q)||'は、このスキルのブラックボックステストの外)'
     ELSE 'この工程では見ない'||coalesce('('||(SELECT group_concat(k.s,'と' ORDER BY k.o) FROM 工程 k WHERE k.s<>(SELECT v FROM G WHERE k='S') AND EXISTS (SELECT 1 FROM 工程の行 w WHERE w.s=k.s AND w.q=q.q))||'で見る)','') END || '</td></tr>'
  ELSE '<tr><th>'||esc(q.q)||'</th>'||(SELECT group_concat(CASE WHEN s.q IS NULL THEN '<td class="nospec">仕様に決まりがなく作れなかったマス</td>'
     WHEN NOT s.ok AND s.key=(SELECT p.key FROM マス状態 p JOIN 観点 pa ON pa.a=p.a WHERE p.q=q.q AND pa.o=a.o-1 AND NOT p.ok) THEN '<td class="nospec">同上('||coalesce((SELECT t FROM まとめ WHERE k=q.q||'|'||a.a),'')||')</td>'
     ELSE '<td class="'||CASE WHEN s.ok THEN 'covered' ELSE 'nospec' END||'">'||(SELECT group_concat(CASE WHEN s.ok THEN '<div class="sub">'||esc(m.name)||'</div>'||coalesce((SELECT h FROM LH WHERE LH.s=m.cases),'') ELSE '<div class="small">'||esc(m.name)||'</div>'||当て('rich',m.reason) END,'' ORDER BY m.o) FROM マス m WHERE m.q=q.q AND m.a=a.a)||'</td>' END,'' ORDER BY a.o)
   FROM 観点 a LEFT JOIN マス状態 s ON s.q=q.q AND s.a=a.a)||'</tr>' END AS h FROM 品質 q;
CREATE TABLE 選定 AS SELECT e.key AS ri, coalesce(当て('sd',json_extract(e.value,'$.テスト条件')),'') AS cond, t.o AS ci,
  json_extract(e.value,'$.技法."'||t.t||'".判定')||': '||coalesce(当て('sd',json_extract(e.value,'$.技法."'||t.t||'".理由')),'')||coalesce('('||nullif(json_extract(e.value,'$.技法."'||t.t||'".指摘'),'')||')','') AS v
  FROM json_each((SELECT v FROM G WHERE k='N'),'$.テスト技法の選定') e, 技法 t;
CREATE INDEX 選定_i ON 選定(ri,ci);
CREATE TABLE 選定行 AS SELECT s.ri, CASE WHEN NOT EXISTS (SELECT 1 FROM 選定 x WHERE x.ri=s.ri AND substr(x.v,1,4)<>'掛けない')
  THEN '<tr><th>'||esc(s.cond)||'</th><td class="skip" colspan="6"><b>技法を掛けない</b>: '||当て('rich',置換(s.v,'^掛けない:\s*','',''))||'</td></tr>'
  ELSE '<tr><th>'||esc(s.cond)||'</th>'||(SELECT group_concat('<td class="'||CASE k WHEN '使った' THEN 'use' WHEN '使えなかった' THEN 'nospec' ELSE 'skip' END||'">'
      ||CASE WHEN k IN ('使った','使えなかった') THEN '<b>'||k||'</b>' ELSE esc(k) END||CASE WHEN m IS NOT NULL THEN ': '||当て('rich',json_extract(m,'$[2]')) ELSE 当て('rich',cv) END||'</td>','' ORDER BY ci)
    FROM (SELECT ci, cv, m, coalesce(json_extract(m,'$[1]'),'') AS k FROM (SELECT ci, cv, 一致(cv,'^(使った|見送った|使えなかった|掛けない):\s*(.*)$') AS m FROM
      (SELECT x.ci, CASE WHEN p.v=x.v AND 一致(x.v,'^(使った|掛けない)') IS NULL THEN 置換(x.v,'^(見送った|使えなかった):.*$','','$1: 同上') ELSE x.v END AS cv
       FROM 選定 x LEFT JOIN 選定 p ON p.ri=x.ri-1 AND p.ci=x.ci WHERE x.ri=s.ri))))||'</tr>' END AS h
  FROM 選定 s WHERE s.ci=0;
CREATE TABLE 使った AS SELECT o, t FROM 技法 WHERE EXISTS (SELECT 1 FROM 選定 x WHERE x.ci=技法.o AND substr(x.v,1,3)='使った');
CREATE TABLE 使わない AS SELECT o, EXISTS (SELECT 1 FROM 選定 x WHERE x.ci=技法.o AND substr(x.v,1,6)='使えなかった') AS cant FROM 技法 WHERE o NOT IN (SELECT o FROM 使った) AND EXISTS (SELECT 1 FROM 選定 x WHERE x.ci=技法.o AND substr(x.v,1,4)<>'掛けない');
CREATE TABLE 値 AS SELECT w.o, k.t, w.r0, w.r1, w.r2, w.r3, w.r4, min(w.o) OVER (PARTITION BY k.t) AS go FROM 網 w JOIN 値の種類 k ON k.k=w.r1;
CREATE TABLE 移 AS SELECT o, r2, r3, r4, CASE WHEN m IS NULL THEN '(流れの名前なし)' ELSE trim(json_extract(m,'$[2]')) END AS flow, CASE WHEN m IS NULL THEN r0 ELSE trim(json_extract(m,'$[1]')) END AS move
  FROM (SELECT *, 一致(r0,'^(.*)\((業務：[^()]+)\)$') AS m FROM 網 WHERE r1='移るところ');
CREATE TABLE 流れ AS SELECT flow, min(o) AS fo, count(*) AS n FROM 移 GROUP BY flow;
CREATE TABLE 通し AS SELECT * FROM 網 WHERE substr(r1,1,5)='業務の流れ';
CREATE VIEW テストの欄 AS SELECT o, CASE WHEN r3='○' THEN (SELECT h FROM LH WHERE s=r2) ELSE '<span class="miss">なし</span> '||当て('rich',r4) END AS h FROM 網;
CREATE TABLE 単位 AS SELECT 0 AS part, o, 置換(r0,'^工程の単位:\s*','','') AS a, r1||CASE WHEN r3<>'' AND r3<>'なし' THEN '('||r3||')' ELSE '' END AS b FROM 足 WHERE substr(r0,1,6)='工程の単位:'
 UNION ALL SELECT 1, o, 置換(r0,'^工程の単位:\s*','',''), r4 FROM 網 WHERE r1='工程の単位' AND substr(r4,1,14)='どの候補の流れにも入らなかった';
CREATE TABLE 範囲外 AS SELECT e.key AS o, coalesce(当て('sd',json_extract(e.value,'$.範囲の外と決めたもの')),'') AS a, coalesce(当て('sd',json_extract(e.value,'$.理由')),'') AS b FROM json_each((SELECT v FROM G WHERE k='N'),'$.テストしない範囲') e;
CREATE TABLE 候補 AS SELECT e.key AS o, coalesce(当て('sd',json_extract(e.value,'$.名前')),'') AS name,
  coalesce((SELECT group_concat(coalesce((SELECT name FROM 名前 WHERE p=json_extract(s.value,'$.ファイル')),'')||'('||当て('sd',json_extract(s.value,'$.見出し'))||'、'||json_extract(s.value,'$.行の範囲')||')','、' ORDER BY s.key) FROM json_each(e.value,'$.出典') s),'') AS src,
  json_extract(e.value,'$.中身の濃さ') AS depth, json_extract(e.value,'$.扱い') AS how FROM json_each((SELECT v FROM G WHERE k='N'),'$.読んだ範囲.候補') e;
DELETE FROM 候補 WHERE instr(how,'テストケースにしていない')=0;

-- ===== 名前 =====
CREATE TABLE ベース AS SELECT e.key AS o, e.value AS p, coalesce((SELECT name FROM 名前 WHERE p=e.value),'') AS name FROM 入力, json_each(j,'$.テストベース') e;
CREATE TABLE 全ベース AS SELECT p, min(o) AS o FROM (
  SELECT e.key AS o, trim(e.value) AS p FROM json_each(分割((SELECT group_concat(p,'、' ORDER BY o) FROM ベース),'、')) e WHERE trim(e.value)<>''
  UNION ALL SELECT 100000+o, p FROM ベース) GROUP BY p;
CREATE TABLE 業務名 AS SELECT biz, row_number() OVER (ORDER BY o) AS k FROM 業務順;
INSERT INTO G SELECT 'doc', CASE
  WHEN (SELECT count(*) FROM 業務名)>=4 THEN (SELECT biz FROM 業務名 WHERE k=1)||' ほか '||((SELECT count(*) FROM 業務名)-1)||' 業務'
  WHEN (SELECT count(*) FROM 業務名)>0 THEN (SELECT group_concat(biz,'・' ORDER BY k) FROM 業務名)
  WHEN (SELECT count(*) FROM ベース)>=2 THEN (SELECT 置換(name,'\.[^.]+$','','') FROM ベース ORDER BY o LIMIT 1)||' ほか '||((SELECT count(*) FROM ベース)-1)||' 本'
  ELSE coalesce(nullif((SELECT 置換(name,'\.[^.]+$','','') FROM ベース ORDER BY o LIMIT 1),''),'テストベースなし') END;
CREATE VIEW 中止 AS SELECT json_object('理由', m, '次', 'スキルのフォルダの references/ のファイルを確かめ、スキルを入れ直してから、もう一度実行する') AS v FROM 誤り ORDER BY o LIMIT 1;

-- ===== 出力 =====
CREATE TABLE V(k TEXT PRIMARY KEY, v);
INSERT INTO V SELECT 'S', v FROM G WHERE k='S';
CREATE TABLE TCID AS SELECT c.i, c.id, esc((SELECT v FROM V WHERE k='S')||'-'||lower(c.id)) AS a FROM c;
CREATE UNIQUE INDEX TCID_i ON TCID(i);
CREATE VIEW tcA表 AS SELECT id, '<a class="mono" href="#'||a||'">'||id||'</a>' AS h FROM tc;
CREATE VIEW 行データ AS SELECT c.i, c.biz, json_object('tcid', t.a, 'id', c.id, 'kind', c.kind, 'type', c.type, 'scenario', c.scenario, 'biz', c.biz,
  'pill', '<span class="pill '||c.cls||'">'||c.kind||'</span>',
  'typeCell', coalesce((SELECT '<span class="tpill"><span class="ticon ti-'||idx||'">'||esc(mark)||'</span> '||esc(short)||'</span>' FROM tx WHERE tx.name=c.type),'<span class="dash"></span>'),
  'condCell', coalesce((SELECT esc(t) FROM S条件 WHERE id=c.scenario AND (SELECT v FROM G WHERE k='scn')),'<span class="dash"></span>'),
  'checkCell', CASE WHEN (SELECT v FROM G WHERE k='resCol') THEN esc((SELECT t FROM S結果 WHERE id=c.scenario)) ELSE esc(c.chk) END
     ||CASE WHEN (SELECT v FROM G WHERE k='typed') AND (SELECT v FROM G WHERE k='S')='総合' AND (SELECT v FROM G WHERE k='scn') AND EXISTS (SELECT 1 FROM S前 WHERE id=c.scenario)
       THEN ' <span class="prevsc">(前のシナリオ: '||(SELECT t FROM S前 WHERE id=c.scenario)||')</span>' ELSE '' END) AS o
 FROM c JOIN TCID t ON t.i=c.i;
CREATE VIEW 詳しい AS SELECT c.i, json_object('nl', CASE WHEN c.i=(SELECT min(i) FROM c) THEN '' ELSE char(10) END, 'tcid', t.a, 'id', c.id, 'check', c.chk, 'target', c.target, 'viewpoint', c.viewpoint, 'technique', c.technique,
  'typeRow', (SELECT v FROM G WHERE k='typed') AND c.type<>'', 'methodRow', (SELECT v FROM G WHERE k='typed') AND c.method<>'', 'type', c.type, 'method', c.method,
  'pill', '<span class="pill '||c.cls||'">'||c.kind||'</span>', 'notRun', substr(c.actual,1,8)='実行していない(',
  'date', c.date, 'tester', c.tester, 'browserCell', CASE WHEN n.browser<>'' THEN esc(n.browser) WHEN c.result IN ('合格','不合格') THEN '記録なし' ELSE '' END, 'tool', n.tool,
  'holdBox', c.kind='保留' OR EXISTS (SELECT 1 FROM 提案 p WHERE p.ci=c.i), 'isHold', c.kind='保留',
  'reasons', CASE WHEN c.kind<>'保留' THEN '' WHEN instr(c.holdReason,'テストケースの修正の提案がある')>0 OR EXISTS (SELECT 1 FROM 提案 p WHERE p.ci=c.i) OR instr(c.holdReason,'設計書への質問がある')>0 THEN
     CASE WHEN instr(c.holdReason,'テストケースの修正の提案がある')>0 OR EXISTS (SELECT 1 FROM 提案 p WHERE p.ci=c.i) THEN '<span class="sent">テストケースの修正の提案がある。</span>' ELSE '' END
     ||CASE WHEN instr(c.holdReason,'設計書への質問がある')>0 THEN '<span class="sent">設計書への質問がある。</span>' ELSE '' END
     ELSE (SELECT html FROM 人文 WHERE s=c.holdReason) END,
  'actualHtml', (SELECT html FROM 人文 WHERE s=c.actual),
  'props', json((SELECT json_group_array(json_object('frm', p.frm, 'too', p.too, 'why', (SELECT html FROM 人文 WHERE s=p.why), 'ok', p.ok) ORDER BY p.k) FROM 提案 p WHERE p.ci=c.i)),
  'pre', json((SELECT json_group_array(json_object('k', p.k, 'v', 当て('rich',p.v)) ORDER BY p.o) FROM 前提 p WHERE p.i=c.i)),
  'prevHtml', CASE WHEN c.prev='なし' THEN 'なし' ELSE (SELECT group_concat(coalesce((SELECT h FROM tcA表 WHERE id=esc(trim(e.value))),'<span class="mono miss" title="この JSON にないテストケース">'||esc(trim(e.value))||'</span>'),'、' ORDER BY e.key) FROM json_each(分割(c.prev,'、')) e) END,
  'preparation', 当て('rich',c.preparation),
  'steps', json((SELECT json_group_array(json_object('no', x.n+1, 'step', 当て('rich',x.step), 'has', x.expected<>'',
      'parts', json((SELECT json_group_array(json_object('after', EXISTS (SELECT 1 FROM 段 p WHERE p.i=d.i AND p.n=d.n AND p.k=d.k-1 AND p.names IS NOT NULL), 'text', 当て('rich',d.text), 'hasNames', d.names IS NOT NULL,
          'names', json((SELECT json_group_array(当て('rich', 置換(e.value,'^「([\s\S]*)」$','','$1')) ORDER BY e.key) FROM json_each(全一致(coalesce(d.names,''),'「[^「」]*」')) e))) ORDER BY d.k) FROM 段 d WHERE d.i=x.i AND d.n=x.n))) ORDER BY x.n) FROM 期待 x WHERE x.i=c.i)),
  'hasUsed', EXISTS (SELECT 1 FROM 使う仮 u WHERE u.i=c.i),
  'used', json((SELECT json_group_array(json_object('t', u.t, 'r', json((SELECT json_object('r1', r1, 'r2', r2, 'r3', r3, 'tail', CASE WHEN r4<>'' AND r4<>'なし' THEN '('||当て('flink',r4)||')' ELSE '' END) FROM 仮 WHERE r0=u.t ORDER BY o DESC LIMIT 1))) ORDER BY u.o) FROM 使う仮 u WHERE u.i=c.i)),
  'judge', c.judge,
  'evid', json((SELECT json_group_array(json_object('href', URLの道(e.path), 'name', e.name, 'file', CASE WHEN (SELECT count(*) FROM 証跡 x WHERE x.i=c.i AND x.name=e.name)>1 THEN 置換(e.path,'^.*/','','') END) ORDER BY e.k) FROM 証跡 e WHERE e.i=c.i)),
  'hasEvid', EXISTS (SELECT 1 FROM 証跡 e WHERE e.i=c.i), 'hasFiles', EXISTS (SELECT 1 FROM 場所の一覧 f WHERE f.i=c.i),
  'files', json((SELECT json_group_array(f.p ORDER BY f.o) FROM 場所の一覧 f WHERE f.i=c.i))) AS o
 FROM c JOIN TCID t ON t.i=c.i JOIN 環境 n ON n.i=c.i;
-- 仮に決めた点の表
CREATE TABLE 使うTC AS SELECT u.t, group_concat(coalesce((SELECT h FROM tcA表 WHERE id=c.id),''),' ' ORDER BY c.i) AS h FROM 使う仮 u JOIN c ON c.i=u.i GROUP BY u.t;
CREATE VIEW 仮行 AS SELECT o, r2 GLOB '決めた: *' AS decided, 一致(r2,'^決めた: ([\s\S]*?)\((決めた人: (.+?)、決めた日: ([^。)]+)。テストのために決めた値)\)$') AS m, json_object('r0', r0, 'R1', 当て('rich',r1), 'R2', 当て('rich',r2), 'r3', r3,
  'fl', CASE WHEN r4<>'' AND r4<>'なし' THEN 当て('flink',r4) ELSE 'なし' END, 'ids', coalesce((SELECT h FROM 使うTC WHERE t=仮.r0),'なし')) AS j, r0, r2, r3, r4 FROM 仮;
CREATE VIEW 決め行 AS SELECT o, json_object('r0', r0, 'v', 当て('rich', coalesce(json_extract(m,'$[1]'),r2)), 'who', coalesce(json_extract(m,'$[3]'),'なし'), 'day', coalesce(json_extract(m,'$[4]'),'なし'), 'r3', r3,
  'fl', CASE WHEN r4<>'' AND r4<>'なし' THEN 当て('flink',r4) ELSE 'なし' END) AS j FROM 仮行 WHERE decided;

CREATE VIEW 出力 AS SELECT json_object(
 '中止', json((SELECT v FROM 中止)),
 '件数', (SELECT count(*) FROM c),
 'stage', S.v, 'docName', d.v, 'docNameWbr', 当て('wbr', d.v),
 'scn', CASE WHEN (SELECT v FROM G WHERE k='scn') THEN json_object('file', (SELECT file FROM SF),
     'total', coalesce((SELECT json_array_length(t,'$.シナリオ') FROM SJ WHERE json_type(t,'$.シナリオ')='array'), (SELECT count(*) FROM Sid))) END,
 'hasScn', (SELECT v FROM G WHERE k='scn'), 'hasBiz', (SELECT v FROM G WHERE k='hasBiz'), 'multiBiz', (SELECT v FROM G WHERE k='multiBiz'),
 'showBiz', (SELECT v FROM G WHERE k='hasBiz') AND (SELECT v FROM G WHERE k='multiBiz'), 'typed', (SELECT v FROM G WHERE k='typed'), 'showCond', (SELECT v FROM G WHERE k='cond'),
 'resCol', (SELECT v FROM G WHERE k='resCol'), 'tfit', S.v<>'単体',
 'sv', CASE S.v WHEN '結合' THEN json_object('cls','join','view','機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)') WHEN '総合' THEN json_object('cls','all','view','業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)') END,
 'env', json_extract(J,'$.テスト環境'), 'range', 当て('sd', json_extract(J,'$.確かめる範囲')),
 'bases', json((SELECT json_group_array(name ORDER BY o) FROM ベース)), 'basesJoined', coalesce((SELECT group_concat(esc(name),'、' ORDER BY o) FROM ベース),''),
 'allBases', json((SELECT json_group_array(coalesce((SELECT name FROM 名前 WHERE p=全ベース.p), 置換(p,'^.*/','','')) ORDER BY o) FROM 全ベース)),
 'n', (SELECT count(*) FROM c), 'ran', (SELECT count(*) FROM c WHERE kind<>'実行前'),
 'pct', (SELECT CASE WHEN count(*)>0 THEN CAST(sum(kind IN ('合格','不合格'))*1.0/count(*)*100+0.5 AS INTEGER) ELSE 0 END FROM c),
 'sum', json((SELECT json_group_array(json_object('label',label,'num',num,'sub',sub) ORDER BY o) FROM (
     SELECT 0 AS o, '全件' AS label, count(*)||' <small>件</small>' AS num, '全件の '||CASE WHEN count(*)>0 THEN '100%' ELSE 'なし' END AS sub FROM c
     UNION ALL SELECT r.o, r.k, 件.n||' <small>件</small>', '全件の '||CASE WHEN (SELECT count(*) FROM c)>0 THEN CAST(件.n*1.0/(SELECT count(*) FROM c)*100+0.5 AS INTEGER)||'%' ELSE 'なし' END FROM 結果名 r JOIN 件 ON 件.k=r.k
     UNION ALL SELECT 5, '消化率', CASE WHEN count(*)>0 THEN CAST(sum(kind IN ('合格','不合格'))*1.0/count(*)*100+0.5 AS INTEGER)||'%' ELSE 'なし' END, sum(kind IN ('合格','不合格'))||' / '||count(*)||' 件' FROM c
     UNION ALL SELECT 6, '合格率', CASE WHEN sum(kind IN ('合格','不合格'))>0 THEN CAST(sum(kind='合格')*1.0/sum(kind IN ('合格','不合格'))*100+0.5 AS INTEGER)||'%' ELSE 'なし' END, sum(kind='合格')||' / '||sum(kind IN ('合格','不合格'))||' 件' FROM c))),
 'envLine', (SELECT CASE WHEN count(*)=0 THEN NULL WHEN count(DISTINCT browser)=1 AND count(DISTINCT tool)=1 THEN
      (SELECT browser||CASE WHEN tool<>'' THEN ' / '||tool ELSE '' END FROM 環境 WHERE browser<>'' ORDER BY i LIMIT 1) ELSE '行ごとに違う(モーダルのブラウザの欄を見る)' END FROM 環境 WHERE browser<>''),
 'aff', (SELECT count(*) FROM F WHERE impact<>''), 'affWarn', EXISTS (SELECT 1 FROM F WHERE impact<>''),
 'k欠落', (SELECT count(*) FROM F WHERE impact<>'' AND kind='欠落'), 'k矛盾', (SELECT count(*) FROM F WHERE impact<>'' AND kind='矛盾'), 'k曖昧', (SELECT count(*) FROM F WHERE impact<>'' AND kind='曖昧'),
 'tmpN', (SELECT count(*) FROM 仮), 'decidedN', (SELECT count(*) FROM 仮行 WHERE decided), 'openN', (SELECT count(*) FROM 仮行 WHERE NOT decided),
 'askText', (SELECT group_concat(t,'・' ORDER BY o) FROM (SELECT min(o) AS o, esc(r3)||' '||count(*) AS t FROM 仮 WHERE r3<>'テストを行う人' GROUP BY r3 UNION ALL SELECT 1000000, 'テストを行う人 '||(SELECT count(*) FROM 仮 WHERE r3='テストを行う人'))),
 'others', (SELECT count(*) FROM 仮 WHERE r3<>'テストを行う人'), 'othersWarn', EXISTS (SELECT 1 FROM 仮 WHERE r3<>'テストを行う人'),
 'typeTable', CASE WHEN (SELECT v FROM G WHERE k='typed') THEN json_object(
     'rows', json((SELECT json_group_array(json_object('name',name,'count',n,'res',json((SELECT json_group_array((SELECT count(*) FROM c WHERE type=tx.name AND kind=r.k) ORDER BY r.o) FROM 結果名 r))) ORDER BY o) FROM tx)),
     'total', (SELECT count(*) FROM c), 'res', json((SELECT json_group_array(n) FROM 件))) END,
 'bizTable', CASE WHEN (SELECT v FROM G WHERE k='hasBiz') THEN json_object(
     'rows', json((SELECT json_group_array(json_object('name', CASE WHEN biz='' THEN '業務なし' ELSE biz END, 'count', (SELECT count(*) FROM c WHERE c.biz=b.biz),
         'res', json((SELECT json_group_array((SELECT count(*) FROM c WHERE c.biz=b.biz AND kind=r.k) ORDER BY r.o) FROM 結果名 r))) ORDER BY o)
       FROM (SELECT biz, k AS o FROM 業務名 UNION ALL SELECT '', 1000000 WHERE EXISTS (SELECT 1 FROM c WHERE biz='')) b WHERE EXISTS (SELECT 1 FROM c WHERE c.biz=b.biz))),
     'total', (SELECT count(*) FROM c), 'res', json((SELECT json_group_array(n) FROM 件))) END,
 'oneResult', (SELECT count(DISTINCT kind) FROM c)<2,
 'filters', json((SELECT json_group_array(json_object('f',f,'p',p,'n',n) ORDER BY o) FROM (SELECT 0 AS o, 'すべて' AS f, 'true' AS p, (SELECT count(*) FROM c) AS n UNION ALL SELECT r.o, r.k, 'false', 件.n FROM 結果名 r JOIN 件 ON 件.k=r.k))),
 'bizOpts', json((SELECT json_group_array(json_object('k',biz,'n',(SELECT count(*) FROM c WHERE c.biz=b.biz)) ORDER BY k) FROM 業務名 b)),
 'scnOpts', json((SELECT json_group_array(json_object('id',id,'biz',coalesce((SELECT biz FROM S業務 WHERE S業務.id=Sid.id),''),'label', id||coalesce(' '||nullif((SELECT name FROM S名 WHERE S名.id=Sid.id),''),'')) ORDER BY n) FROM Sid)),
 'tx', CASE WHEN (SELECT v FROM G WHERE k='typed') THEN json_object('list', json((SELECT json_group_array(json_object('name',name,'short',short,'count',n) ORDER BY o) FROM tx))) END,
 'ncols', 3+(SELECT v FROM G WHERE k='typed')+((SELECT v FROM G WHERE k='hasBiz') AND (SELECT v FROM G WHERE k='multiBiz'))+(SELECT v FROM G WHERE k='scn')+(SELECT v FROM G WHERE k='cond'),
 'groups', json(CASE WHEN (SELECT v FROM G WHERE k='hasBiz') THEN (SELECT json_group_array(json_object('k',biz,'label', CASE WHEN biz='' THEN '業務なし' ELSE biz END,'count',(SELECT count(*) FROM c WHERE c.biz=b.biz),
       'rows', json((SELECT json_group_array(json(o) ORDER BY i) FROM 行データ r WHERE r.biz=b.biz))) ORDER BY o)
     FROM (SELECT biz, k AS o FROM 業務名 UNION ALL SELECT '', 1000000 WHERE EXISTS (SELECT 1 FROM c WHERE biz='')) b WHERE EXISTS (SELECT 1 FROM c WHERE c.biz=b.biz)) ELSE '[]' END),
 'rows', json((SELECT json_group_array(json(o) ORDER BY i) FROM 行データ)),
 'cases', json((SELECT json_group_array(json(o) ORDER BY i) FROM 詳しい)),
 'tmp', json_object('none', (SELECT count(*) FROM 仮)=0, 'split', EXISTS (SELECT 1 FROM 仮行 WHERE decided),
     'all', CASE WHEN (SELECT count(*) FROM 仮)>0 AND NOT EXISTS (SELECT 1 FROM 仮行 WHERE decided) THEN json_object('len',(SELECT count(*) FROM 仮),'over',(SELECT count(*) FROM 仮)>40,'items',json((SELECT json_group_array(json(j) ORDER BY o) FROM 仮行))) END,
     'decided', json_object('len',(SELECT count(*) FROM 仮行 WHERE decided),'over',(SELECT count(*) FROM 仮行 WHERE decided)>40,'items',json((SELECT json_group_array(json(j) ORDER BY o) FROM 決め行))),
     'open', CASE WHEN EXISTS (SELECT 1 FROM 仮行 WHERE NOT decided) THEN json_object('len',(SELECT count(*) FROM 仮行 WHERE NOT decided),'over',(SELECT count(*) FROM 仮行 WHERE NOT decided)>40,'items',json((SELECT json_group_array(json(j) ORDER BY o) FROM 仮行 WHERE NOT decided))) END),
 'gapN', (SELECT count(*) FROM 足),
 'gaps', CASE WHEN EXISTS (SELECT 1 FROM 足) THEN json_object('len',(SELECT count(*) FROM 足),'over',(SELECT count(*) FROM 足)>40,
     'items',json((SELECT json_group_array(json_object('r0',r0,'R1',当て('rich',r1),'r2',r2,'fl',(SELECT h FROM リンク指摘 l WHERE l.o=足.o)) ORDER BY o) FROM 足))) END,
 'moveN', (SELECT count(*) FROM 移),
 'moves', CASE WHEN EXISTS (SELECT 1 FROM 移) THEN json_object('len',(SELECT count(*) FROM 移),'over',(SELECT count(*) FROM 移)>40,
     'sub', '業務の流れ '||(SELECT count(*) FROM 流れ)||' 本の中で、テストケースの単位(業務の手順か連携) '||(SELECT count(*) FROM 移)||' か所。テストケースで確かめたのは '||(SELECT count(*) FROM 移 WHERE r3='○')||' か所。確かめていないところは、移る先か移る先へつなぐ機能が書かれていないところで、理由と指摘を書く。'
       ||CASE WHEN EXISTS (SELECT 1 FROM 通し) THEN '流れを通すシナリオは '||(SELECT count(*) FROM 通し)||' 本で、テストケースで確かめたのは '||(SELECT count(*) FROM 通し WHERE r3='○')||' 本。' ELSE '流れを通すシナリオはない。' END,
     'items', json((SELECT json_group_array(json_object('first', j=1, 'span', n, 'flow', flow, 'move', move, 'cls', CASE WHEN r3='○' THEN 'covered' ELSE 'nospec' END, 'h', (SELECT h FROM テストの欄 t WHERE t.o=x.o)) ORDER BY fo, o)
         FROM (SELECT 移.*, 流れ.fo, 流れ.n, row_number() OVER (PARTITION BY 移.flow ORDER BY 移.o) AS j FROM 移 JOIN 流れ USING (flow)) x)),
     'through', json((SELECT json_group_array(json_object('kind', 置換(置換(r1,'^業務の流れ','',''),'^\(|\)$','g',''), 'r0', r0, 'cls', CASE WHEN r3='○' THEN 'covered' ELSE 'nospec' END, 'h', (SELECT h FROM テストの欄 t WHERE t.o=通し.o)) ORDER BY o) FROM 通し))) END,
 'lineCount', (SELECT count(*) FROM 行扱い),
 'specText', coalesce((SELECT group_concat(esc(g)||CASE WHEN g GLOB '*候補' THEN 'の行 ' ELSE '行 ' END||n,'、' ORDER BY CASE g WHEN '決まりを挙げた' THEN 0 WHEN '決まりを含まない' THEN 2 ELSE 1 END, first) FROM 扱い),'なし'),
 'traceSum', json((SELECT json_group_array(json_object('fo',fo,'name',coalesce((SELECT name FROM 名前 WHERE p=跡F.f),''),'lines',lines,'rules',rules,'noTc',noTc,'open', f IN (SELECT f FROM 開く),
     'trs', coalesce((SELECT group_concat(h,'' ORDER BY o) FROM 跡行 r WHERE r.f=跡F.f),'')) ORDER BY fo) FROM 跡F)),
 'heads', json_object('len', (SELECT count(*) FROM 見), 'over', (SELECT count(*) FROM 見)>40, 'files', (SELECT count(*) FROM 見F),
     'range', (SELECT count(*) FROM 見 WHERE kind='範囲'), 'ref', (SELECT count(*) FROM 見 WHERE kind='参照'), 'withF', (SELECT count(*) FROM 見 WHERE finding<>'なし'), 'withFWarn', EXISTS (SELECT 1 FROM 見 WHERE finding<>'なし'),
     'byFile', CASE WHEN EXISTS (SELECT 1 FROM 見) THEN json_object('len',(SELECT count(*) FROM 見F),'over',(SELECT count(*) FROM 見F)>40,
         'items', json((SELECT json_group_array(json_object('name',coalesce((SELECT name FROM 名前 WHERE p=見F.f),''),'n',n,'range',範囲,'ref',参照) ORDER BY fo) FROM 見F))) END,
     'items', json((SELECT json_group_array(json_object('first', j=1, 'span', n, 'name', coalesce((SELECT name FROM 名前 WHERE p=x.f),''), 'range', 範囲, 'ref', 参照, 'h', h, 'kind', kind,
           'cls', CASE kind WHEN '範囲' THEN 'range' WHEN '参照' THEN 'ref' ELSE 'other' END, 'word', 当て('rich',word), 'fl', CASE WHEN finding<>'なし' THEN 当て('flink',finding) ELSE 'なし' END) ORDER BY fo, o)
         FROM (SELECT 見.*, 見F.fo, 見F.n, 見F.範囲, 見F.参照, row_number() OVER (PARTITION BY 見.f ORDER BY 見.o) AS j FROM 見 JOIN 見F USING (f)) x))),
 'total', (SELECT count(*) FROM 品質)*(SELECT count(*) FROM 観点), 'seen', (SELECT count(*) FROM 見る)*(SELECT count(*) FROM 観点),
 'matrixLead', (SELECT (nq*na)||' マス('||esc(qh)||' '||nq||' × '||esc(ah)||' '||na||')のうち、この工程で見るのは '||seen||' マス('||esc(CASE WHEN nq-ns=1 AND ns>=2 THEN (SELECT q FROM 品質 WHERE q NOT IN (SELECT q FROM 見る))||'を除く '||ns||' 行' ELSE coalesce((SELECT group_concat(q,'と' ORDER BY o) FROM 見る),'')||'の行' END)
     ||')。確かめた '||ok||'、仕様に決まりがない '||(seen-ok)||coalesce('('||nullif((SELECT t FROM まとめ WHERE k='全体'),'')||')','')||'。見ない '||(nq*na-seen)||'。'
     FROM (SELECT nq, na, ns, qh, ah, ns*na AS seen, ok FROM (SELECT (SELECT count(*) FROM 品質) AS nq, (SELECT count(*) FROM 観点) AS na, (SELECT count(*) FROM 見る) AS ns,
       (SELECT json_extract(head,'$[0]') FROM 位置 WHERE o=1) AS qh, (SELECT json_extract(head,'$[0]') FROM 位置 WHERE o=2) AS ah, (SELECT count(*) FROM マス状態 WHERE ok) AS ok))),
 'note', coalesce((SELECT note||CASE WHEN EXISTS (SELECT 1 FROM 品質 q WHERE q.q NOT IN (SELECT q FROM 工程の行 WHERE s=u.s) AND q.q IN (SELECT q FROM 工程の行)) THEN 'ほかの行は灰色にした。' ELSE '' END FROM 使う行 u WHERE u.s=S.v),''),
 'minWidth', 110+130*(SELECT count(*) FROM 観点),
 'corner', (SELECT json_extract(head,'$[0]') FROM 位置 WHERE o=1)||' \ '||(SELECT json_extract(head,'$[0]') FROM 位置 WHERE o=2),
 'areas', json((SELECT json_group_array(json_object('w', rtrim(rtrim(printf('%.4f', 89.0/(SELECT count(*) FROM 観点)),'0'),'.')||'%', 'label', label) ORDER BY o) FROM 観点)),
 'matrixRows', coalesce((SELECT group_concat(h,'' ORDER BY o) FROM 観点表行),''),
 'techN', 6, 'usedN', (SELECT count(*) FROM 使った), 'usedText', coalesce((SELECT group_concat(t,'、' ORDER BY o) FROM 使った),'なし'),
 'techRest', (SELECT CASE WHEN s='' AND c='' THEN '' ELSE '。'||CASE WHEN s<>'' AND c<>'' THEN s||'と、'||c ELSE s||c END||'は、理由つき' END FROM
     (SELECT CASE WHEN count(*)-coalesce(sum(cant),0)>0 THEN '見送った '||(count(*)-coalesce(sum(cant),0))||' 技法' ELSE '' END AS s, CASE WHEN sum(cant)>0 THEN '使えなかった '||sum(cant)||' 技法' ELSE '' END AS c FROM 使わない)),
 'tech', json_object('len', (SELECT count(*) FROM 選定行), 'over', (SELECT count(*) FROM 選定行)>40, 'trs', coalesce((SELECT group_concat(h,'' ORDER BY ri) FROM 選定行),'')),
 'values', CASE WHEN EXISTS (SELECT 1 FROM 値) THEN json_object('len',(SELECT count(*) FROM 値),'over',(SELECT count(*) FROM 値)>40,
     'items', json((SELECT json_group_array(json_object('first', j=1, 'span', n, 'tech', coalesce((SELECT note FROM 技法 WHERE 技法.t=x.t), x.t), 'r0', r0,
          'sub', CASE WHEN 一致(r1,'^(値のグループ|業務の流れ)') IS NOT NULL THEN 置換(r1,'^(値のグループ|業務の流れ)','','') END, 'isSub', 一致(r1,'^(値のグループ|業務の流れ)') IS NOT NULL,
          'h', (SELECT h FROM テストの欄 t WHERE t.o=x.o)) ORDER BY go, o) FROM (SELECT *, row_number() OVER (PARTITION BY t ORDER BY o) AS j, count(*) OVER (PARTITION BY t) AS n FROM 値) x))) END,
 'outScope', json((SELECT json_group_array(json_object('a',当て('rich',a),'b',当て('rich',b)) ORDER BY o) FROM 範囲外)),
 'units', json((SELECT json_group_array(json_object('a',当て('rich',a),'b',当て('rich',b)) ORDER BY part,o) FROM 単位)),
 'cands', json((SELECT json_group_array(json_object('a',当て('rich',name),'b',当て('rich',src),'c',当て('rich',depth)) ORDER BY o) FROM 候補)),
 'hasMoves', EXISTS (SELECT 1 FROM 移), 'hasThrough', EXISTS (SELECT 1 FROM 通し), 'outScopeAny', EXISTS (SELECT 1 FROM 範囲外), 'unitsAny', EXISTS (SELECT 1 FROM 単位), 'candsAny', EXISTS (SELECT 1 FROM 候補),
 'outCount', (SELECT count(*) FROM 範囲外)+(SELECT count(*) FROM 単位)+(SELECT count(*) FROM 候補),
 'baseCount', (SELECT count(*) FROM 全ベース),
 'traceRules', (SELECT count(*) FROM 跡 WHERE kind='決まりを挙げた'), 'headsN', (SELECT count(*) FROM 見),
 'askItems', json((SELECT json_group_array(json_object('i',(SELECT a FROM 相手 WHERE ask=x.ask),'ask',ask,'n',n) ORDER BY r) FROM (SELECT ask, min(r) AS r, count(*) AS n FROM F WHERE impact<>'' GROUP BY ask) x)),
 'findingsN', (SELECT count(*) FROM F),
 'kindsAll', (SELECT '欠落 '||coalesce(sum(kind='欠落'),0)||'・矛盾 '||coalesce(sum(kind='矛盾'),0)||'・曖昧 '||coalesce(sum(kind='曖昧'),0) FROM F),
 'askN', coalesce((SELECT group_concat(esc(ask)||' '||(SELECT count(*) FROM F WHERE ask=r.ask),'、' ORDER BY a) FROM 相手 r),'なし'),
 'fgroups', json((SELECT json_group_array(json_object('nl', CASE WHEN g=0 THEN '' ELSE char(10) END, 'open', g=0, 'first', (SELECT no FROM F WHERE r=g*100), 'last', (SELECT no FROM F WHERE r=min((SELECT count(*) FROM F),(g+1)*100)-1),
       'frows', json((SELECT json_group_array(json_object('nl', CASE WHEN f.r=g*100 THEN '' ELSE char(10) END, 'no', f.no, 'st', CASE WHEN f.impact<>'' THEN S.v ELSE '' END, 'a', (SELECT a FROM 相手 WHERE ask=f.ask),
           'kind', f.kind, 'place', f.place, 'problem', f.problem, 'ask', f.ask, 'fix', f.fix, 'imp', CASE WHEN f.impact<>'' THEN 当て('case',f.impact) END, 'file', f.file, 'line', f.line) ORDER BY f.r) FROM F f WHERE f.r>=g*100 AND f.r<(g+1)*100))) ORDER BY g)
     FROM (SELECT DISTINCT r/100 AS g FROM F))),
 'summary', json_object('stages', json_object(S.v, json_object('file', (SELECT 本文 FROM ファイル WHERE 名='入力の名前'),
       'open', json((SELECT json_group_array(S.v||'-'||lower(id) ORDER BY o) FROM (SELECT i, min(o) AS o, (SELECT id FROM c WHERE c.i=u.i) AS id FROM (SELECT 1 AS o, min(i) AS i FROM c UNION ALL SELECT 2, (SELECT min(i) FROM c WHERE kind='保留')) u WHERE i IS NOT NULL GROUP BY i))),
       'cases', (SELECT count(*) FROM c), 'coverage', (SELECT count(*) FROM 網), 'moves', (SELECT count(*) FROM 移),
       'ids', json((SELECT json_group_array(id ORDER BY i) FROM c)),
       'pages', json((SELECT json_group_array(v||'-'||S.v ORDER BY o) FROM (SELECT 0 AS o, 'state' AS v UNION ALL SELECT 1,'cases' UNION ALL SELECT 2,'tmp' UNION ALL SELECT 3,'gaps' UNION ALL SELECT 4,'moves' WHERE EXISTS (SELECT 1 FROM 移)
         UNION ALL SELECT 5,'trace' UNION ALL SELECT 6,'heads' UNION ALL SELECT 7,'matrix' UNION ALL SELECT 8,'tech' UNION ALL SELECT 9,'out' UNION ALL SELECT 10,'record'))))),
     'findings', (SELECT count(*) FROM F), 'bases', (SELECT count(*) FROM 全ベース), 'stage', S.v, 'total', (SELECT count(*) FROM c),
     'counts', json((SELECT json_group_object(k,n) FROM 件)),
     'sections', json((SELECT json_object('網羅', json_array_length(N,'$.網羅'), 'トレーサビリティ', json_array_length(N,'$.トレーサビリティ'), 'テスト技法の選定', json_array_length(N,'$.テスト技法の選定'), '仮に決めた点', json_array_length(N,'$.仮に決めた点'),
        '足りない箇所', json_array_length(N,'$.足りない箇所'), 'テストしない範囲', json_array_length(N,'$.テストしない範囲'), '読んだ範囲-ファイル', json_array_length(N,'$.読んだ範囲.ファイル'), '読んだ範囲-候補', json_array_length(N,'$.読んだ範囲.候補'),
        '見出しの分け方', json_array_length(N,'$.見出しの分け方'), '指摘', json_array_length(N,'$.テストベースへの指摘')) FROM (SELECT v AS N FROM G WHERE k='N')))),
 'ids', json_object(S.v, json((SELECT json_group_array(id ORDER BY i) FROM c))),
 'stages', json_array(S.v),
 'asks', json((SELECT json_group_array(ask ORDER BY a) FROM 相手))
) AS json
FROM V S, G d, (SELECT j AS J FROM 入力) WHERE S.k='S' AND d.k='doc';
