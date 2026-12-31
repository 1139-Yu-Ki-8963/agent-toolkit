-- 流れを、テストの決めごとの値で数えるかと、数えない理由を決める。count-flows.mjs の countFlows が呼ぶ
-- 入力(中身): 材料={工程, 決め: {決めごと: 値}, 区分の有: シナリオの区分が空でない値か, 区分の型: その値の JavaScript の型, 流れ: [{番号, 側: 出どころ, 経路の種類, 申請: 申請の種類, 段: [{名前, 種類}], 渡: 渡すものの件数, 有: 例か決まりがあるか, 外部, 区分, 並び: 同じ流れかを比べる字, 相手: 食い違いの相手の番号, 持つ: 条件の表の行を出典に持つか, 指: 欄 食い違い.指摘}]}。指摘の組だけを使うときは、{流れ: [{番号, 側, 相手, 指}]}
-- 出す物: 理由 = 流れの並びの順の理由の配列(数える流れは空の字)。番号が重なる流れは、あとに決めた流れの理由になる。型の誤り = 結合で、シナリオの区分が字でなく、決めごとによらず数える流れでない流れがあるか。指摘の組 = 食い違いの指摘を作る [流れの並びの位置, 相手の番号] の配列(流れの並び順、相手の順)
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;

CREATE TABLE 引 AS SELECT 中身 ->> '$.工程' AS 工程,
    CASE json_type(中身, '$.決め.シナリオの区分') WHEN 'text' THEN 中身 ->> '$.決め.シナリオの区分' ELSE '' END AS 望み,
    中身 ->> '$.決め.資料どうしが食い違う所' AS 食い違いの決め,
    中身 ->> '$.決め.資料に例も決まりも無い流れ' AS 例の決め,
    中身 ->> '$.決め.次の段へ何も渡らない失敗' AS 失敗の決め,
    中身 ->> '$.決め."1 つの画面の中だけで終わる操作"' AS 画面の決め,
    中身 ->> '$.決め.詳細設計にだけある申請の種類' AS 申請の決め
  FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 流 AS SELECT e.key AS i, e.value ->> '$.番号' AS 番号, e.value ->> '$.側' AS 側, e.value ->> '$.側' IS '業務の資料' AS 業, ifnull(e.value ->> '$.申請', '') AS 申請, e.value ->> '$.並び' AS 並び,
    e.value ->> '$.経路の種類' AS 種, e.value ->> '$.渡' AS 渡, e.value ->> '$.有' AS 有, e.value ->> '$.外部' AS 外部,
    e.value ->> '$.区分' AS 区分, e.value ->> '$.持つ' AS 持つ, e.value ->> '$.指' AS 指, e.value ->> '$.段[0].名前' AS 初めの段, e.value ->> '$.相手' AS 相手,
    (SELECT count(DISTINCT s.value ->> '$.名前') FROM json_each(e.value, '$.段') s) AS 段の名前の数,
    EXISTS (SELECT 1 FROM json_each(e.value, '$.段') s WHERE s.value ->> '$.種類' IS NOT '画面') AS 画面でない段がある
  FROM ファイル f, json_each(f.中身, '$.流れ') e WHERE f.名前 = '材料';

-- 決める順。業務の資料の側を先に、それぞれは流れの並びの順
CREATE TABLE 順(s INTEGER PRIMARY KEY, i INTEGER);
INSERT INTO 順 SELECT row_number() OVER (ORDER BY NOT 業, i), i FROM 流;
CREATE INDEX 流の行 ON 流(i);
-- 番号が重なるときは、並びのあとの流れを、その番号の流れにする
CREATE TABLE 末 AS SELECT 番号, 業, max(i) AS i FROM 流 GROUP BY 番号;
CREATE INDEX 末の番号 ON 末(番号);
-- 食い違いの組。流れ自身の欄の相手と、この流れを相手に挙げる流れ
CREATE TABLE 組 AS SELECT 末.番号, e.value AS 相手 FROM 末 JOIN 流 ON 流.i = 末.i, json_each(流.相手) e
  UNION SELECT e.value, 流.番号 FROM 流, json_each(流.相手) e;
CREATE INDEX 組の番号 ON 組(番号);
CREATE TABLE 業の申請 AS SELECT DISTINCT 申請 AS 名 FROM 流 WHERE 業 AND 申請 <> '';
CREATE TABLE 業の並び AS SELECT DISTINCT 並び FROM 流 WHERE 業;

-- ほかの流れの理由によらない理由。先 は食い違いより前に、後 は食い違いより後に当てる
CREATE TABLE 単(i INTEGER PRIMARY KEY, 先 TEXT, 後 TEXT);
INSERT INTO 単 SELECT i,
    CASE WHEN 工程 = '結合' AND 望み <> '' AND 望み <> '内部結合と外部結合' AND substr(望み, 1, length(区分)) <> 区分
      THEN '決めごと「シナリオの区分」が「' || 望み || '」: ' || 区分 || 'の流れ' END,
    CASE
    WHEN 例の決め = 'シナリオにしない' AND NOT 有
      THEN '決めごと「資料に例も決まりも無い流れ」が「' || 例の決め || '」: 資料に例も決まりも無い'
    WHEN 種 = '失敗' THEN CASE WHEN 失敗の決め = 'シナリオにしない' AND 渡 = 0
      THEN '決めごと「次の段へ何も渡らない失敗」が「' || 失敗の決め || '」: 次の段へ何も渡らない' END
    -- 値を渡さず記録も変えない画面の操作は、画面が移っても数えない
    WHEN 工程 = '結合' AND 種 = '画面の流れ' THEN CASE WHEN 画面の決め = 'シナリオにしない' AND 渡 = 0
      THEN '決めごと「1 つの画面の中だけで終わる操作」が「' || 画面の決め || '」: 渡す値も変える記録も無い画面の操作' END
    WHEN 画面の決め = 'シナリオにしない' AND NOT 外部 AND 渡 = 0 AND NOT 画面でない段がある AND 段の名前の数 = 1
      THEN '決めごと「1 つの画面の中だけで終わる操作」が「' || 画面の決め || '」: ' || 初めの段 || ' の中だけで終わる'
    END
  FROM 引, 流;

-- 順に 1 件ずつ理由を決める。済 は、決めた流れの [番号, 理由, 並び] の列
CREATE TABLE 結 AS
WITH RECURSIVE r(s, 済) AS (
  SELECT 0, '[]'
  UNION ALL
  SELECT r.s + 1, json_insert(r.済, '$[#]', json_array(流.番号, CASE
      WHEN 流.持つ THEN ''
      WHEN 単.先 IS NOT NULL THEN 単.先
      -- 食い違う業務の資料の側を数えるときだけ、詳細設計の側を落とす(両方が 0 本にならないようにする)
      WHEN 引.食い違いの決め = '業務の資料の側だけ' AND 流.側 = '詳細設計' AND EXISTS (SELECT 1 FROM 組 JOIN 末 ON 末.番号 = 組.相手
          WHERE 組.番号 = 流.番号 AND 末.業 AND (SELECT e.value ->> 1 FROM json_each(r.済) e WHERE e.value ->> 0 = 組.相手 ORDER BY e.key DESC LIMIT 1) = '')
        THEN '決めごと「資料どうしが食い違う所」が「' || 引.食い違いの決め || '」: 詳細設計の側の流れ'
      WHEN 単.後 IS NOT NULL THEN 単.後
      WHEN 流.側 = '詳細設計' AND 流.申請 <> '' AND NOT EXISTS (SELECT 1 FROM 業の申請 WHERE 名 = 流.申請) THEN CASE
        WHEN 引.申請の決め = '数えない'
          THEN '決めごと「詳細設計にだけある申請の種類」が「' || 引.申請の決め || '」: 申請の種類「' || 流.申請 || '」'
        WHEN 引.申請の決め = '段の並びか承認する人が違うときだけ数える' AND (EXISTS (SELECT 1 FROM 業の並び b WHERE b.並び = 流.並び)
            OR EXISTS (SELECT 1 FROM json_each(r.済) e WHERE e.value ->> 1 = '' AND e.value ->> 2 = 流.並び))
          THEN '決めごと「詳細設計にだけある申請の種類」が「' || 引.申請の決め || '」: 申請の種類「' || 流.申請 || '」は、段の並びも承認する人もほかの流れと同じ'
        ELSE '' END
      ELSE '' END, 流.並び))
    FROM r JOIN 順 ON 順.s = r.s + 1 JOIN 流 ON 流.i = 順.i JOIN 単 ON 単.i = 順.i, 引
)
SELECT e.key AS k, e.value ->> 0 AS 番号, e.value ->> 1 AS 理由 FROM r, json_each(r.済) e WHERE r.s = (SELECT count(*) FROM 順);
CREATE INDEX 結の番号 ON 結(番号, k);

-- 食い違いの組ごとに、相手がある最初の 1 件を選ぶ。番号が重なる相手は、並びのあとの流れ
CREATE TABLE 食い違いの初め AS SELECT i, j, 番号, 指, 相手, 他 FROM (SELECT 流.i, c.key AS j, 流.番号, 流.指, c.value AS 相手, 末.i AS 他,
    row_number() OVER (PARTITION BY min(流.番号, c.value), max(流.番号, c.value) ORDER BY 流.i, c.key) AS 順
  FROM 流, json_each(流.相手) c JOIN 末 ON 末.番号 = c.value) WHERE 順 = 1;

-- 指摘の key を指す組には、指摘を作らない。流れ自身の欄を先に使い、相手の欄は、相手がこの流れを食い違いの相手に挙げるときだけ使う
CREATE VIEW 出す物(名前, 中身) AS SELECT '指摘の組', json_group_array(json_array(a.i, a.相手) ORDER BY a.i, a.j) FROM 食い違いの初め a JOIN 流 b ON b.i = a.他
    WHERE ifnull(coalesce(a.指, CASE WHEN EXISTS (SELECT 1 FROM json_each(b.相手) x WHERE x.value = a.番号) THEN b.指 END), '') = ''
  UNION ALL SELECT '理由', json_group_array((SELECT 理由 FROM 結 WHERE 結.番号 = 流.番号 ORDER BY k DESC LIMIT 1) ORDER BY i) FROM 流
  UNION ALL SELECT '型の誤り', iif(ifnull(中身 ->> '$.工程' = '結合' AND 中身 ->> '$.区分の有' AND 中身 ->> '$.区分の型' <> 'string', 0) AND EXISTS (SELECT 1 FROM 流 WHERE NOT 持つ), 'true', 'false') FROM ファイル WHERE 名前 = '材料';
