-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ make-answer-html.sql
-- 承認の候補を 10 件までの組に分け、組の一覧.json と、見るだけの HTML を書く。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/make-answer-html.sql --形 一覧=../references/承認の候補の一覧.schema.json:1 一覧="<一時フォルダ>/承認の候補の一覧.json"
-- 案内: {"名": ["一覧"], "読めない": "承認の候補を集める step を行ってから、もう一度実行する", "形": "承認の候補を集める step を行ってから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '一覧') AS j, (SELECT 値 FROM 値 WHERE 名前 = '一覧のパス') AS p,
  (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '見る HTML を作る引数が、一覧="<承認の候補の一覧.json のパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/make-answer-html.sql" --形 一覧=../references/承認の候補の一覧.schema.json:1 一覧="<一時フォルダのパス>/承認の候補の一覧.json" の形で、もう一度実行する', 2 FROM 元 WHERE p IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT '一覧', '承認の候補が 0 件', '承認の候補を集める step を行ってから、もう一度実行する', 1 FROM 元 WHERE coalesce(json_array_length(j, '$.候補'), 0) = 0 AND p IS NOT NULL;

CREATE VIEW 候補 AS SELECT CAST(c.key AS INTEGER) AS k, CAST(c.key AS INTEGER) / 10 AS g, c.value ->> '$.候補の番号' AS n, c.value ->> '$.種類' AS 種類,
  c.value ->> '$.上流の記載' AS 上, c.value ->> '$.下流の記載' AS 下, c.value ->> '$.質問の文' AS 問 FROM 元, json_each(元.j, '$.候補') c;
CREATE VIEW 組 AS SELECT g + 1 AS 組番, g,
  CASE WHEN count(*) = 1 THEN CAST((SELECT n FROM 候補 x WHERE x.g = 候補.g ORDER BY k LIMIT 1) AS TEXT)
       ELSE (SELECT n FROM 候補 x WHERE x.g = 候補.g ORDER BY k LIMIT 1) || ' から ' || (SELECT n FROM 候補 x WHERE x.g = 候補.g ORDER BY k DESC LIMIT 1) END AS 範囲
  FROM 候補 GROUP BY g;
CREATE VIEW 組の字 AS SELECT 組.g, 組番, 範囲,
  '組 ' || 組番 || '(候補 ' || 範囲 || '。全 ' || (SELECT count(*) FROM 組) || ' 組)の承認の候補です。答えの書き方: 承認 1,2 却下 3 今は決めない 4(書かなかった番号は、今は決めない)' || char(10)
    || (SELECT group_concat(n || '. [' || 種類 || '] ' || 問, char(10) ORDER BY k) FROM 候補 c WHERE c.g = 組.g) AS 質問,
  (SELECT json_group_array(n ORDER BY k) FROM 候補 c WHERE c.g = 組.g) AS 番号 FROM 組;

-- HTML の文に入れる値は、& < > " を置き換える
CREATE VIEW 字 AS SELECT k, g, n,
  replace(replace(replace(replace(coalesce(種類, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') AS 種類,
  replace(replace(replace(replace(coalesce(上, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') AS 上,
  replace(replace(replace(replace(coalesce(下, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') AS 下,
  replace(replace(replace(replace(coalesce(問, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') AS 問 FROM 候補;
CREATE VIEW 本体 AS SELECT group_concat('<h2>組 ' || 組番 || '(候補 ' || 範囲 || ')</h2>' || char(10)
  || '<div class="wrap"><table class="so-table"><tr><th>番号</th><th>種類</th><th>上流の記載</th><th>下流の記載</th><th>質問</th></tr>'
  || (SELECT group_concat('<tr><td>' || n || '</td><td>' || 種類 || '</td><td>' || 上 || '</td><td>' || 下 || '</td><td>' || 問 || '</td></tr>', '' ORDER BY k) FROM 字 WHERE 字.g = 組.g)
  || '</table></div>', char(10) ORDER BY g) AS body FROM 組;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(
    json_object('先', 親(p) || '/承認の候補を見る.html', '中身', replace(replace(replace(全文(つなぐ(skill, 'assets/answer-template.html')),
        '{{CSS}}', 全文(つなぐ(skill, 'assets/skill-output.css'))), '{{THEME_JS}}', 全文(つなぐ(skill, 'assets/skill-output-theme.js'))), '{{BODY}}', (SELECT body FROM 本体))),
    json_object('先', 親(p) || '/組の一覧.json', '形', '../references/組の一覧.schema.json',
      '中身', json_pretty((SELECT json_object('組の一覧', json_group_array(json_object('組の番号', 組番, '候補の番号の範囲', 範囲, '候補の番号', json(番号), '質問の文', 質問) ORDER BY g)) FROM 組の字), ' ') || char(10))) FROM 元
  UNION ALL SELECT '表示', json_array('**承認の候補を組に分けました**' || char(10) || '- 見る HTML: ' || 親(p) || '/承認の候補を見る.html'
      || CASE WHEN j ->> '$.初回で多いか' = 'はい' THEN char(10) || '- 案内: 初回で承認の候補が多いため、候補を機能の順に並べて、組ごとに答えを受けます。' ELSE '' END) FROM 元;
-- ■ つながりの案.sql
-- 案の組 1 つのつながりの案の合否。仕様台帳.mjs の check-link-proposals と collect-proposals が流す。欄の形と引用は、確かめる.mjs の 形 と つながり が確かめる
-- 値の 集める があるとき(collect-proposals)は、組がない、読めない、形の外れ、行、番号が組の記載にない、を順に見て、先頭の 3 件で止まる
-- 入力: 写(集めるときの、NUL と片方だけのサロゲートを替えた 案 v と、組の番号の一覧 上、下)、集める、組(組の番号、上、下、名指し。案の組の一覧にないときは null)、案(v を持つ組)、値の 引数(合うときは空)、組の番号、道(案のファイル)、案の誤り(JSON として読めないときの理由)、案はない、見せるだけ
-- 出すもの: 行(外れの文の配列)、表示(合うときの 1 行)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 中身 -> '$.v' FROM ファイル WHERE 名前 = '案') AS v, (SELECT 中身 FROM ファイル WHERE 名前 = '組') AS g, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '組の番号') AS 番, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '見せるだけ') AS 見, EXISTS (SELECT 1 FROM 値 WHERE 名前 = '集める') AS 集;
CREATE TABLE 記 AS SELECT s.側, j.value -> '$.key' AS 鍵, j.value ->> '$.place' AS 所, 分ける(j.value ->> '$.place', ' (?=[0-9]+ 行$)') AS 割 FROM a, (SELECT '上' AS 側 UNION ALL SELECT '下') s, json_each(g, '$.' || s.側) j;
CREATE TABLE 名指 AS SELECT j.value -> '$.key' AS 鍵, j.value -> '$.ups' AS 上, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j.value, '$.ids')) AS 語, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(j.value, '$.ups')) AS 上文 FROM a, json_each(g, '$."名指し"') j;
CREATE TABLE 案 AS SELECT row_number() OVER (ORDER BY j.key) - 1 AS i, j.value AS p, j.value -> '$."上流の番号"' AS u, j.value -> '$."下流の番号"' AS d FROM a, json_each(v, '$."つながりの案"') j WHERE json_type(v, '$."つながりの案"') = 'array' AND j.type = 'object';
CREATE TABLE 端 AS SELECT i, '上' AS 側, 2 AS o, u AS 鍵, p -> '$."上流の根拠のファイル"' AS f, p -> '$."上流の根拠の行"' AS l FROM 案 UNION ALL SELECT i, '下', 3, d, p -> '$."下流の根拠のファイル"', p -> '$."下流の根拠の行"' FROM 案;
CREATE TABLE 外れ AS
  SELECT 0 AS a, 0 AS i, 0 AS o, '案が組でない' AS 文 FROM a WHERE v IS NOT NULL AND json_type(v) <> 'object'
  UNION ALL SELECT 0, 0, 0, '欄「組の番号」が ' || (g ->> '$."組の番号"') || ' でない' FROM a WHERE json_type(v) = 'object' AND 表示(v -> '$."組の番号"') IS NOT 表示(g -> '$."組の番号"')
  -- 答え「決まらない」は、直して確かめ直す対象でなく、手順を中止する対象(終了コード 6)
  UNION ALL SELECT 1, n, 0, '決まらない問い[' || n || '] の番号 ' || 表示(p -> '$."番号"') || ' の' || 表示(p -> '$."問い"') || 'が「決まらない」' FROM (SELECT row_number() OVER (ORDER BY j.key) - 1 AS n, j.value AS p FROM a, json_each(v, '$."決まらない問い"') j WHERE json_type(v, '$."決まらない問い"') = 'array' AND j.type = 'object') WHERE p ->> '$."答え"' = '決まらない'
  UNION ALL SELECT 2, i, 1, 'つながりの案[' || i || '] の下流 ' || 表示(d) || ' の文は ' || 語 || ' を名指している。名指した上流(' || 上文 || ')とだけつなぐ' FROM 案 JOIN 名指 ON 鍵 = d WHERE NOT EXISTS (SELECT 1 FROM json_each(名指.上) x WHERE x.value = u ->> '$')
  UNION ALL SELECT 2, i, o, 'つながりの案[' || i || '] の根拠のファイルと行(' || 表示(f) || ' ' || 表示(l) || ' 行)が、番号 ' || 表示(端.鍵) || ' の組の記載の場所(' || 所 || ')と違う' FROM 端 JOIN 記 USING (側, 鍵)
    WHERE json_array_length(割) = 2 AND (f IS NOT 割 -> '$[0]' OR l IS NOT CAST(CAST(割 ->> '$[1]' AS INTEGER) AS TEXT))
  UNION ALL SELECT 2, i, 4, 'つながりの案[' || i || '] の上流の根拠の引用と下流の根拠の引用が、同じ語でない' FROM 案 WHERE p -> '$."上流の根拠の引用"' IS NOT p -> '$."下流の根拠の引用"'
  UNION ALL SELECT 2, i, 5, 'つながりの案[' || i || '] が、同じ組の案と重なる' FROM 案 x WHERE EXISTS (SELECT 1 FROM 案 y WHERE y.i < x.i AND y.u IS x.u AND y.d IS x.d)
  UNION ALL SELECT 3, min(i), 0, '下流 ' || 表示(d) || ' に ' || count(*) || ' 件の上流が当たる(5 件以上の上流が当たる案は、当たらない)' FROM 案 GROUP BY d HAVING count(*) >= 5;
CREATE TABLE 全 AS SELECT count(*) AS 数, group_concat(文, '、' ORDER BY a, i, o) AS 文, max(a = 1) AS 中止 FROM 外れ;
CREATE TABLE 写 AS SELECT 中身 AS w FROM ファイル WHERE 名前 = '写';
CREATE TABLE 形 AS SELECT r ->> '$.code' AS c, r -> '$.lines' AS lines FROM (SELECT 形の外れ(道(スキルのフォルダ(), 'references/つながりの案.schema.json'), NULL, w -> '$.v') AS r FROM 写) WHERE r IS NOT NULL;
CREATE TABLE 集外 AS
  SELECT 0 AS a, l.key AS i, l.value AS 文 FROM 形, json_each(lines) l WHERE c = 1
  UNION ALL SELECT 1, row_number() OVER (ORDER BY a, i, o), 文 FROM 外れ WHERE EXISTS (SELECT 1 FROM 写)
  UNION ALL SELECT s.a, j.key, 'つながりの案[' || j.key || '] の' || s.欄 || ' ' || 表示(CASE WHEN j.type = 'object' THEN j.value -> ('$."' || s.欄 || '"') END) || ' が、組の記載にない'
    FROM 写, (SELECT 2 AS a, '上流の番号' AS 欄, '上' AS 側 UNION ALL SELECT 3, '下流の番号', '下') s, json_each(w, '$.v."つながりの案"') j
    WHERE json_type(w, '$.v."つながりの案"') = 'array' AND NOT EXISTS (SELECT 1 FROM json_each(w, '$.' || s.側) k WHERE k.value IS CASE WHEN j.type = 'object' THEN CASE WHEN json_type(j.value, '$."' || s.欄 || '"') = 'text' THEN j.value ->> ('$."' || s.欄 || '"') END END);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '案を確かめるスクリプトの引数が、"<一時フォルダのパス>" と <組の番号>(か --show と <組の番号>)の形でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" check-link-proposals "<一時フォルダのパス>" [--show] <組の番号> の形で、もう一度実行する', 2 FROM a WHERE 番 = 'NaN'
  UNION ALL SELECT '組', '組の番号 ' || 番 || ' が、案の組の一覧にない', '案の組の一覧の組の番号で、もう一度実行する', 2 FROM a WHERE 番 <> 'NaN' AND g = 'null' AND NOT 集
  UNION ALL SELECT 道, 道 || ' がない', 'step 5-5 で組 ' || 番 || ' の案を ' || 道 || ' に書いてから、もう一度実行する', 2 FROM a WHERE NOT 見 AND NOT 集 AND g <> 'null' AND NOT 在るか(道)
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || 値 || ')', '案を JSON の形で書き直してから、もう一度実行する', 1 FROM a, 値 WHERE 名前 = '案の誤り' AND 在るか(道) AND NOT 見 AND NOT 集
  UNION ALL SELECT 道, 道 || CASE WHEN 中止 THEN ' が「決まらない」を持つ(' ELSE ' が組の記載と合わない(' END || 文 || ')', CASE WHEN 中止 THEN '組を分けるか、依頼の範囲を狭めてから、もう一度実行する' ELSE '外れた箇所を直せるときは、案を直してから、もう一度実行する。「決まらない」の値は、組を分けるか依頼の範囲を狭めてから、もう一度実行する' END, CASE WHEN 中止 THEN 6 ELSE 1 END FROM a, 全 WHERE 数 > 0 AND NOT 集
  UNION ALL SELECT 道, 道 || ' の組の番号 ' || 番 || ' が、案の組の一覧にない', 'もう一度実行する(つながりの案は、実行者が、案の組の一覧の番号で書き直す)', 1 FROM a WHERE 集 AND g = 'null'
  UNION ALL SELECT 道, 道 || ' を JSON として読めない(' || 値 || ')', 'もう一度実行する(つながりの案は、実行者が、JSON の形で書き直す)', 1 FROM a, 値 WHERE 集 AND g <> 'null' AND 名前 = '案の誤り'
  UNION ALL SELECT 道, '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(lines)) || ')', 'スキルを入れ直してから、もう一度実行する', 1 FROM a, 形 WHERE c = 2
  UNION ALL SELECT 道, 道 || ' が形に合わない(' || (SELECT group_concat(文, '、' ORDER BY a, i) FROM (SELECT * FROM 集外 ORDER BY a, i LIMIT 3)) || ')', 'もう一度実行する(つながりの案は、実行者が書き直して確かめる)', 1 FROM a WHERE 集 AND EXISTS (SELECT 1 FROM 集外) AND NOT EXISTS (SELECT 1 FROM 形 WHERE c = 2);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(文 ORDER BY a, i, o) FROM 外れ) UNION ALL SELECT '表示', json_array(番 || '.json: 合う') FROM a
  -- 理由の字は、途中の NUL で切れないように、集めるときは JSON の字でも返す
  UNION ALL SELECT '理由', json_quote(理由) FROM a, 問題 WHERE 集;
-- ■ 入力の確かめ.sql
-- 確定した入力の合否と、読み方の設定の扱い(step 3-2)。仕様台帳.mjs の check-inputs が、設定を読む前(1 回目)と読んだ後(2 回目)に流す
-- 入力: 引数(名前付きの引数の組。形が違うときは null)、事実(読める: 3 つのフォルダを読めるか、台帳の設定・台帳の前の回: 仕様管理のフォルダにあるか)、設定(2 回目だけ: 名、JSON の誤り、道、断りの理由(読み方の確かめが断ったときの理由)と元の道、今と同じ、今ある)、値の スキルのフォルダ
-- 出すもの: 決め(1 回目は 設定の元、前の回。2 回目は 書き込み と、上書きのときの終了 4)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '引数') AS a, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS f, (SELECT 中身 FROM ファイル WHERE 名前 = '設定') AS s, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/文書の読み方の設定.schema.json' AS 形,
  'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" check-inputs ' AS 頭;
CREATE TABLE 形の答 AS SELECT 形の外れ(形, s ->> '$."道"') AS r FROM a WHERE s ->> '$."道"' IS NOT NULL;
CREATE TABLE 形の外 AS SELECT e.key AS k, e.value AS 文 FROM 形の答, json_each(r, '$.lines') e WHERE r ->> '$.code' = 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, '入力を確かめるスクリプトの引数が、--docs、--code、--tests の組でない' AS 理由, 頭 || '--docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--ledger "<仕様管理のフォルダ>"] [--setting "<設定の値を書いたファイル>"] [--config "<設定のパス>"] [--prev "<前の回の spec.db>"] [--tmp "<一時フォルダのパス>"] の形で、もう一度実行する' AS 直し方, 2 AS 終了
    FROM a WHERE a = 'null' OR ifnull(a ->> '$."--docs"', '') = '' OR ifnull(a ->> '$."--code"', '') = '' OR ifnull(a ->> '$."--tests"', '') = ''
  UNION ALL SELECT 2 + n, 名, 名 || 'のフォルダ ' || (a ->> ('$."' || 欄 || '"')) || ' を読めない', 名 || 'のフォルダのパスを確かめてから、もう一度実行する', 1 FROM a, (SELECT 0 AS n, '設計の文書' AS 名, '--docs' AS 欄 UNION ALL SELECT 1, 'コード', '--code' UNION ALL SELECT 2, 'テスト', '--tests') WHERE NOT f ->> ('$."読める"[' || n || ']')
  UNION ALL SELECT 5, '--setting', '--setting を、仕様管理のフォルダ(--ledger)なしで受けた', 頭 || '... --ledger "<仕様管理のフォルダ>" --setting "<設定の値を書いたファイル>" の形で、もう一度実行する', 2 FROM a WHERE a -> '$."--setting"' IS NOT NULL AND ifnull(a ->> '$."--ledger"', '') = ''
  UNION ALL SELECT 6, '--setting', '--setting を、一時フォルダ(--tmp)なしで受けた', 頭 || '... --tmp "<一時フォルダのパス>" --ledger "<仕様管理のフォルダ>" --setting "<設定の値を書いたファイル>" の形で、もう一度実行する', 2 FROM a WHERE a -> '$."--setting"' IS NOT NULL AND ifnull(a ->> '$."--tmp"', '') = ''
  -- 形のファイルを読めないときは、設定の値の誤りにしない
  UNION ALL SELECT 7, '形', '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')', 'スキルを入れ直してから、もう一度実行する', 1 FROM 形の答 WHERE r ->> '$.code' = 2
  UNION ALL SELECT 8, '設定', (s ->> '$."名"') || CASE WHEN s ->> '$."誤り"' IS NOT NULL THEN CASE WHEN s ->> '$."名"' GLOB '文書の*' THEN ' ' ELSE '' END || 'を JSON として読めない(' || (s ->> '$."誤り"') || ')' WHEN EXISTS (SELECT 1 FROM 形の外) THEN 'が形に合わない(' || (SELECT group_concat(文, '、' ORDER BY k) FROM 形の外) || ')' ELSE substr(s ->> '$."断りの理由"', length('文書の読み方の設定 ' || (s ->> '$."元の道"')) + 1) END, '依頼の文の設定の値を直して、もう一度実行する', 1 FROM a
    WHERE s ->> '$."誤り"' IS NOT NULL OR EXISTS (SELECT 1 FROM 形の外) OR s ->> '$."断りの理由"' IS NOT NULL
) ORDER BY o;
CREATE VIEW 出す物(名前, 中身) AS SELECT '決め', json_array(json_object(
  '設定の元', CASE WHEN a -> '$."--setting"' IS NOT NULL THEN a ->> '$."--setting"' WHEN a ->> '$."--config"' = 'なし' THEN NULL WHEN ifnull(a ->> '$."--config"', '') <> '' THEN a ->> '$."--config"' ELSE f ->> '$."台帳の設定"' END,
  '前の回', CASE WHEN a ->> '$."--prev"' = 'なし' THEN NULL WHEN ifnull(a ->> '$."--prev"', '') <> '' THEN a ->> '$."--prev"' ELSE f ->> '$."台帳の前の回"' END,
  '書き込み', CASE WHEN a -> '$."--setting"' IS NULL THEN 'なし' WHEN s ->> '$."今と同じ"' THEN '変更なし' WHEN s ->> '$."今ある"' THEN '上書き' ELSE '新規' END)) FROM a;
-- ■ 書いた JSON の形.sql
-- 目的: 仕様台帳.mjs の find-unlinked-groups と decide-ask-mode が書いた直後の JSON のファイルが、形のファイルに合うかを決める
-- 入力: 値の 名(形の名前。references/<名>.schema.json と、理由の文に使う)、道(確かめるファイル)、次(外れたときに次にすること)、中身(書いたファイルから読み直した JSON。NUL と片方だけのサロゲートは、呼ぶ側が別の字に替える)
-- 終了コード: 1 は、形に合わないか、形のファイルを読めない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '名' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '次');
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '名') AS 名, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '次') AS 次;
CREATE TABLE 見 AS SELECT 形の外れ(道(スキルのフォルダ(), 'references/' || 名 || '.schema.json'), NULL, (SELECT 中身 FROM ファイル WHERE 名前 = '中身')) AS r FROM a;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
  CASE WHEN r ->> '$.code' = 2 THEN '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')' ELSE 名 || 'が形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')) || ')' END,
  CASE WHEN r ->> '$.code' <> 2 THEN 次 ELSE 'スキルを入れ直してから、もう一度実行する' END, 1 FROM a, 見 WHERE r ->> '$.code' <> 0;
-- ■ 書いた台帳.sql
-- 仕様管理のフォルダに書いたファイルの合否。仕様台帳.mjs の write-ledger --verify が流す
-- 入力: 事実(spec.db から作り直した dump と 票、票の外れ、件数、設定の誤り(JSON として読めないとき)、開けない。ファイルがそろわないときは空の組)、値の フォルダ(引数が 1 つでないときは渡さない)、スキルのフォルダ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS 場, (SELECT 中身 FROM ファイル WHERE 名前 = '事実') AS j, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/文書の読み方の設定.schema.json' AS 形;
CREATE TABLE 道 AS SELECT column1 AS n, 道(場, column2) AS p FROM a, (VALUES (1, 'spec.db'), (2, 'spec.sql'), (3, '仕様管理票.html'), (4, '文書の読み方の設定.json')) WHERE 場 IS NOT NULL;
CREATE TABLE 設 AS SELECT p, 読み解く(全文(p)) AS v FROM 道 WHERE n = 4 AND 在るか(p) AND (SELECT json_type(j, '$.dump') FROM a) = 'text';
CREATE TABLE 形の答 AS SELECT p, 形の外れ(形, p) AS r FROM a, 設 WHERE v <> 'null';
CREATE TABLE 外れ AS SELECT n AS o, 0 AS i, p || ' がない' AS 文 FROM 道 WHERE n < 4 AND NOT 在るか(p)
  UNION ALL SELECT 4, 0, p || ' を開けない(' || (j ->> '$."開けない"') || ')' FROM a, 道 WHERE n = 1 AND j ->> '$."開けない"' IS NOT NULL
  UNION ALL SELECT 5, 0, p || ' が、' || (SELECT p FROM 道 WHERE n = 1) || ' の .dump の文字と違う' FROM a, 道 WHERE n = 2 AND 全文(p) <> j ->> '$.dump'
  UNION ALL SELECT 6, e.key, p || ': ' || e.value FROM a, 道, json_each(j, '$."票の外れ"') e WHERE n = 3
  -- 同じ spec.db なら同じ HTML になる。作り直した HTML と比べる
  UNION ALL SELECT 7, 0, p || ' が、' || (SELECT p FROM 道 WHERE n = 1) || ' から作り直した中身と違う' FROM a, 道 WHERE n = 3 AND 全文(p) <> j ->> '$."票"'
  -- 文書の読み方の設定.json は、依頼の文か前の回の設定があるときだけ書くので、あるときだけ形を確かめる
  UNION ALL SELECT 8, 0, p || ' を JSON として読めない(' || (j ->> '$."設定の誤り"') || ')' FROM a, 設 WHERE v IS NULL
  UNION ALL SELECT 8, e.key, p || e.value FROM 形の答, json_each(r, '$.lines') e WHERE r ->> '$.code' = 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" write-ledger --verify "<仕様管理のフォルダ>" の形で、もう一度実行する', 2 FROM a WHERE 場 IS NULL
  -- 形のファイルを読めないときは、書いたファイルの外れにしない
  UNION ALL SELECT '形', '形の確かめを行えない(' || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) || ')', 'スキルを入れ直してから、もう一度実行する', 1 FROM 形の答 WHERE r ->> '$.code' = 2
  UNION ALL SELECT 場, '書いたファイルが決まりに合わない(' || (SELECT group_concat(文, '、' ORDER BY o, i) FROM 外れ) || ')', '外れた箇所の前の step を、もう一度実行する', 1 FROM a WHERE EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(json_object('要確認の件数', j -> '$."要確認"', '仕様の件数', j -> '$."仕様"')) FROM a;
-- ■ 書いた設定.sql
-- 仕様管理のフォルダに書いた 文書の読み方の設定.json が、一時フォルダの中のファイルと同じ中身かを確かめる(step 3-5)。一時フォルダにファイルがないときは合格
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '書いた設定を確かめるスクリプトの引数が、一時フォルダと仕様管理のフォルダの 2 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/書いた設定.sql" 一時:="<一時フォルダのパス>" 仕様管理:="<仕様管理のフォルダ>" の形で、もう一度実行する' FROM (VALUES ('一時'), ('仕様管理'));
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前 = '仕様管理') AS 先;
CREATE VIEW 対 AS SELECT つなぐ(一時, '文書の読み方の設定.json') AS 元, rtrim(先, '/') || '/文書の読み方の設定.json' AS 書いた FROM 引数 WHERE 一時 <> '' AND 先 <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '書いた設定を確かめるスクリプトの引数が、一時フォルダと仕様管理のフォルダの 2 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/書いた設定.sql" 一時:="<一時フォルダのパス>" 仕様管理:="<仕様管理のフォルダ>" の形で、もう一度実行する', 2 FROM 引数 WHERE 一時 = '' OR 先 = ''
  UNION ALL SELECT 書いた, 書いた || ' が、書く中身と違う', '仕様管理のフォルダの権限を確かめてから、もう一度実行する', 1 FROM 対 WHERE 在るか(元) AND (ハッシュ(元) IS NULL OR ハッシュ(書いた) IS NOT ハッシュ(元));
-- ■ 書き出しの決め.sql
-- 目的: write-ledger が 3 つのファイルを書くか、上書きの指定がなくて止まるか、変更なしで終わるかを決める(仕様台帳.mjs の writeLedger が使う)
-- 入力: 事実(中身は {上書き: --overwrite があるか, ファイル: [{ある: 書き先にあるか, 同じ: 今の中身が書く中身と同じか}, …]})
-- 出す物: 決め({終了: 4 は上書きの指定がなくて書かない、3 はすべて同じで書かない、0 は書く, 上書き: 上書きになるファイルの場所の配列, 書く: ファイルごとに書くか})
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 一つ AS SELECT e.key AS i, e.value ->> '$."ある"' AS ある, e.value ->> '$."同じ"' AS 同じ FROM 元, json_each(d, '$."ファイル"') e;
CREATE VIEW 上書き AS SELECT i FROM 一つ WHERE ある AND NOT 同じ;
CREATE VIEW 出す物(名前, 中身) AS SELECT '決め', json_object(
  '終了', CASE WHEN EXISTS (SELECT 1 FROM 上書き) AND NOT (SELECT d ->> '$."上書き"' FROM 元) THEN 4 WHEN NOT EXISTS (SELECT 1 FROM 一つ WHERE NOT 同じ) THEN 3 ELSE 0 END,
  '上書き', json((SELECT json_group_array(i ORDER BY i) FROM 上書き)),
  '書く', json((SELECT json_group_array(json(iif(同じ, 'false', 'true')) ORDER BY i) FROM 一つ)));
-- ■ 書き出す前の確かめ.sql
-- 台帳を書き出す前に、人の答えがまだない項目がないかを確かめる。仕様台帳.mjs の write-ledger が流す
-- 入力: 候補(人の答えを待つ候補と、承認したときのハッシュ値が今の中身と違う承認の一覧。種類が「聞き直し」の行は後者)、未回答(上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載の一覧)
-- 出すもの: 外れ(人の答えがまだない項目の文の配列)
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '候補' AS 名前 UNION ALL SELECT '未回答');
CREATE TABLE 残り AS SELECT 0 AS 組, key AS i, (value ->> '上流の記載') || CASE WHEN ifnull(value ->> '下流の記載', '') <> '' THEN ' と ' || (value ->> '下流の記載') ELSE '' END AS 字 FROM json_each((SELECT 中身 FROM ファイル WHERE 名前 = '候補')) WHERE value ->> '種類' = '聞き直し'
  UNION ALL SELECT 1, key, trim((value ->> '種類') || ': ' || ifnull(value ->> '上流の記載', '') || ' ' || ifnull(value ->> '下流の記載', '')) FROM json_each((SELECT 中身 FROM ファイル WHERE 名前 = '候補')) WHERE value ->> '種類' <> '聞き直し'
  UNION ALL SELECT 2, key, (value ->> 'key') || '(' || (value ->> 'pair') || ')' FROM json_each((SELECT 中身 FROM ファイル WHERE 名前 = '未回答'));
-- 同じ種類の項目は、始めの 3 つの名前と残りの件数にまとめる
CREATE TABLE 外 AS SELECT 組, CASE 組 WHEN 0 THEN '承認したときのハッシュ値が今の中身と違い、聞き直しの答えも、今は決めないの答えもない承認(つながり、上流なし、下流なし)が ' WHEN 1 THEN '答えを待つ候補が ' ELSE '上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載が ' END
    || count(*) || ' 件ある(' || group_concat(字, '、' ORDER BY i) FILTER (WHERE 順 <= 3) || CASE WHEN count(*) > 3 THEN '、ほか ' || (count(*) - 3) || ' 件' ELSE '' END || ')' AS 文
  FROM (SELECT *, row_number() OVER (PARTITION BY 組 ORDER BY i) AS 順 FROM 残り) GROUP BY 組;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '台帳', '人の答えがまだない項目がある(' || group_concat(文, '。' ORDER BY 組) || ')', '承認の候補を集めて聞く step(step 6-1 から)に戻り、答えをもらってから、もう一度実行する', 1 FROM 外 HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '外れ', json_group_array(文 ORDER BY 組) FROM 外;
-- ■ 答えのない記載.sql
-- 目的: 上流か下流のつながりがない記載のうち、答えを持たない記載を決める(仕様台帳.mjs の findUnansweredItems が使う)
-- 入力: 材料(中身は {記載: [{側: up(下流のつながりがない上流の記載)か down, 番号, 列: 下流の工程, 指紋: 却下の答えの中身のハッシュ}], 却下: 却下した中身のハッシュ, 待ち: {up: [[番号, 列]], down: [[番号, 列]]}(答えを待つ行), 承認: {up: [[番号, 工程]](下流なし), down: [[番号, 工程]](上流なし)}})
-- 出す物: 行(答えを持たない記載の場所の配列)
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 却下 AS SELECT e.value AS h FROM 元, json_each(d, '$."却下"') e;
CREATE TABLE 済み AS SELECT s.column1 AS 側, e.value ->> '$[0]' AS 番号, e.value ->> '$[1]' AS 列 FROM (VALUES('up'), ('down')) s, 元, json_each(d, '$."待ち"."' || s.column1 || '"') e
  UNION ALL SELECT s.column1, e.value ->> '$[0]', e.value ->> '$[1]' FROM (VALUES('up'), ('down')) s, 元, json_each(d, '$."承認"."' || s.column1 || '"') e;
CREATE INDEX 却下の字 ON 却下(h);
CREATE INDEX 済みの番号 ON 済み(側, 番号, 列);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(k ORDER BY k) FROM (SELECT r.key AS k FROM 元, json_each(d, '$."記載"') r
  WHERE NOT EXISTS (SELECT 1 FROM 却下 WHERE h = r.value ->> '$."指紋"')
    AND NOT EXISTS (SELECT 1 FROM 済み WHERE 側 = r.value ->> '$."側"' AND 番号 = r.value ->> '$."番号"' AND 列 = r.value ->> '$."列"')));
-- ■ 答えの入力.sql
-- 人の答えを反映する前に読む 承認の候補の一覧.json と 組の一覧.json の合否。仕様台帳.mjs の apply-answers が流す
-- 入力: 値の 種(「候補」か「組」)、道(読むファイル)、一時(一時フォルダ)、誤り(JSON として読めないときの理由。読めたときはない)、中身(読めたときの JSON)
-- 出すもの: 番号の外れ(組の一覧の候補の番号のうち、承認の候補の一覧にないものの文の配列。shared/まとめ.sql/つながり.sql が決める)
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '種' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '一時');
CREATE TABLE a AS SELECT *, CASE WHEN v IS NOT NULL THEN 形の外れ(道(スキルのフォルダ(), 'references/' || CASE WHEN 組 THEN '組の一覧' ELSE '承認の候補の一覧' END || '.schema.json'), NULL, v) END AS r
  FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '種') = '組' AS 組, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '誤り') AS 誤, (SELECT 中身 FROM ファイル WHERE 名前 = '中身') AS v);
-- 組ごとの番号の配列を、1 件 1 番号の形に並べ直してから、つながりの決まりに渡す
CREATE TABLE 番 AS SELECT (SELECT json_group_array(json_object('候補の番号', n.value) ORDER BY g.key, n.key) FROM json_each(v, '$."組の一覧"') g, json_each(CASE WHEN g.type = 'object' AND json_type(g.value, '$."候補の番号"') = 'array' THEN g.value -> '$."候補の番号"' ELSE '[]' END) n) AS 件
  FROM a WHERE 組 AND json_type(v) = 'object' AND json_type(v, '$."組の一覧"') = 'array';
CREATE TABLE 外 AS SELECT p.key AS i, (p.value ->> '$."場所"') || ': ' || (p.value ->> '$."理由"') || '。直し方: ' || (p.value ->> '$."直し方"') AS 文
  FROM 番, json_each(決まりの結果(道(スキルのフォルダ(), 'scripts/shared/まとめ.sql/つながり.sql'), json_object('一覧', json_object('中身', json(全文(道(スキルのフォルダ(), 'references/組の一覧.つながり.json')))), '中身', json_object('中身', json_object('番号の一覧', json(件)))), (SELECT 値 FROM 値 WHERE 名前 = '一時')), '$."問題"') p;
CREATE TABLE 形 AS SELECT r ->> '$.code' AS c, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(r, '$.lines')) AS 空白で, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')) AS 点で FROM a WHERE r IS NOT NULL;
-- 読めない、形を確かめられない、形に合わない、番号がない、の順に、初めに当たる 1 つを理由にする
CREATE TABLE 訳 AS SELECT o, 文 FROM (SELECT 0 AS o, 誤 AS 文 FROM a WHERE 誤 IS NOT NULL
  UNION ALL SELECT 1, '形の確かめを行えない(' || 空白で || ')' FROM 形 WHERE c = 2
  UNION ALL SELECT 2, CASE WHEN 組 THEN '形に合わない: ' ELSE '' END || 点で FROM 形, a WHERE c = 1
  UNION ALL SELECT 3, '承認の候補の一覧にない番号がある: ' || group_concat(文, '、' ORDER BY i) FROM 外 HAVING count(*) > 0) ORDER BY o LIMIT 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
  CASE WHEN 組 THEN '組の一覧を読めない(' || (分ける(文, char(10)) ->> 0) || ')' WHEN o = 1 THEN 文 WHEN o = 0 THEN '承認の候補の一覧 ' || 道 || ' を読めない(' || 文 || ')' ELSE '承認の候補の一覧 ' || 道 || ' が形に合わない(' || 文 || ')' END,
  CASE WHEN 組 THEN '候補を組に分ける step を行ってから、もう一度実行する' WHEN o = 1 THEN 'スキルを入れ直してから、もう一度実行する' ELSE '承認の候補を集める step を行ってから、もう一度実行する' END, 1 FROM a, 訳;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号の外れ', (SELECT json_group_array(文 ORDER BY i) FROM 外);
-- ■ 答えの割り当て.sql
-- 目的: apply-answers の答えの文から、候補の番号ごとの答えか、読めないかを決める(仕様台帳.mjs の readAnswers が使う)
-- 入力: 単位(中身は {単位: [{番号: 文が答える番号の配列, 字: 候補 1 件の答えの文(読めないときは null), 読み: 番号を書いた答えの [[番号, 答え], …](読めないときは null)}, …], 継ぎ: JavaScript の組が初めから持つ欄の名前})。字があるか null の単位は、候補 1 件の答え
-- 出す物: 行([[単位の場所, 番号, 答えか null], …]。単位の順、番号の順)。null は読めない
CREATE TABLE 要る入力 AS SELECT '単位' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 単 AS SELECT u.key AS i, u.value AS v, u.value ->> '$."字"' AS 字 FROM ファイル, json_each(中身, '$."単位"') u WHERE 名前 = '単位';
CREATE TABLE 読み AS SELECT i, p.value ->> '$[0]' AS n, p.value ->> '$[1]' AS 答え FROM 単, json_each(v, '$."読み"') p WHERE json_type(v, '$."読み"') = 'array';
CREATE INDEX 読みの番号 ON 読み(i, n);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json_array(i, n, 答え) ORDER BY i, k) FROM (SELECT 単.i AS i, b.key AS k, b.value AS n,
    CASE WHEN json_type(v, '$."字"') IS NULL THEN (SELECT 答え FROM 読み r WHERE r.i = 単.i AND r.n = b.value)
      WHEN 字 = '承認する' THEN '承認' WHEN 字 = '却下する' THEN '却下' WHEN 字 = '今は決めない' THEN '今は決めない'
      -- 組が初めから持つ欄の名前(constructor など)の答えは、これまでと同じく、承認でない答え(却下)にする
      WHEN 字 IN (SELECT value FROM ファイル, json_each(中身, '$."継ぎ"') WHERE 名前 = '単位') THEN '却下' END AS 答え
  FROM 単, json_each(v, '$."番号"') b));
-- ■ 答えの文.sql
-- 目的: apply-answers の答えの文が読めるかと、番号ごとの答えを決める(仕様台帳.mjs の parseAnswerText が使う)
-- 入力: 答え(中身は {字: 答えの文, 番号: 答えてよい番号の配列})。字の NUL と片方だけのサロゲートは、呼ぶ側が U+FFFD にして渡す(どちらも答えの文に使える字ではない)
-- 出す物: 答え。読めないとき(文の頭が答えの語でない、「承認」か「却下」に番号がない、番号に使えない字がある、番号か範囲の形でない、範囲が逆か 1000 を超えて広い、番号が候補にない)は null。読めるときは [[番号, 答え], …](書いた順。同じ番号は後の答え。書かなかった番号は、そのあとに「今は決めない」)
CREATE TABLE 要る入力 AS SELECT '答え' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 全角の数字、読点、ハイフンの類を、半角にそろえる
CREATE TABLE 文 AS WITH RECURSIVE 替(i, t) AS (
  SELECT 0, 中身 ->> '$."字"' FROM ファイル WHERE 名前 = '答え'
  UNION ALL SELECT i + 1, replace(t, substr('０１２３４５６７８９、，〜~－ー–—', i + 1, 1), substr('0123456789,,------', i + 1, 1)) FROM 替 WHERE i < 18)
  SELECT t FROM 替 WHERE i = 18;
CREATE TABLE 候補 AS SELECT e.key AS i, e.value AS n FROM ファイル, json_each(中身, '$."番号"') e WHERE 名前 = '答え' AND e.type IN ('integer', 'real');
-- 答えの語と、次の答えの語の頭(承、却、今)までの字の組
CREATE TABLE 組 AS SELECT s.key AS si, CASE substr(s.value, 1, 1) WHEN '今' THEN '今は決めない' ELSE substr(s.value, 1, 2) END AS 語,
    substr(s.value, CASE substr(s.value, 1, 1) WHEN '今' THEN 7 ELSE 3 END) AS 体
  FROM 文, json_each(全部の語('((?:承認|却下|今は決めない)[^承却今]*)', t)) s;
CREATE TABLE 片 AS SELECT si, p.key AS pi, 語, p.value AS 字 FROM 組, json_each(分ける(replace(体, 'から', '-'), '[,\s]+')) p WHERE p.value <> '';
CREATE TABLE 範囲 AS SELECT si, pi, 語, regexp('^[0-9]+(?:-[0-9]+)?$', 字) AS 形, CAST(分ける(字, '-') ->> 0 AS REAL) AS a, CAST(coalesce(分ける(字, '-') ->> 1, 分ける(字, '-') ->> 0) AS REAL) AS b FROM 片;
CREATE TABLE 外れ AS SELECT 1 AS x FROM 文 WHERE NOT regexp('^\s*(承認|却下|今は決めない)', t)
  UNION ALL SELECT 1 FROM 組 WHERE (語 <> '今は決めない' AND regexp('^\s*$', 体)) OR NOT regexp('^[0-9,\s\-から]*$', 体)
  UNION ALL SELECT 1 FROM 範囲 r WHERE NOT 形 OR b < a OR b - a > 1000 OR (SELECT count(DISTINCT n) FROM 候補 WHERE n BETWEEN r.a AND r.b AND n = CAST(n AS INTEGER) AND (n - r.a) = CAST(n - r.a AS INTEGER)) < b - a + 1
  UNION ALL SELECT 1 FROM 文 WHERE NOT EXISTS (SELECT 1 FROM 組);
-- 番号ごとの、書いた順の最初の場所と、後の答え
CREATE TABLE 当たり AS SELECT c.n, r.si, r.pi, r.語 FROM 範囲 r JOIN 候補 c ON c.n BETWEEN r.a AND r.b AND c.n = CAST(c.n AS INTEGER);
CREATE TABLE 決め AS SELECT n, 0 AS 段, (SELECT printf('%012d%012d', si, pi) FROM 当たり x WHERE x.n = h.n ORDER BY si, pi LIMIT 1) AS 順,
    (SELECT 語 FROM 当たり x WHERE x.n = h.n ORDER BY si DESC, pi DESC LIMIT 1) AS 語 FROM 当たり h GROUP BY n
  UNION ALL SELECT n, 1, printf('%012d', min(i)), '今は決めない' FROM 候補 WHERE n NOT IN (SELECT n FROM 当たり) GROUP BY n;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN 'null' ELSE (SELECT json_group_array(json_array(n, 語) ORDER BY 段, 順, n) FROM 決め) END;
-- ■ 聞き直しの反映.sql
-- 目的: apply-answers の、聞き直しの答えを承認として反映するか、却下として反映するか、何もしないかを決める(仕様台帳.mjs の restale が使う)
-- 入力: 事実(中身は {書かない: 「書かない」の承認の聞き直しか, 行がある: その承認の行が残っているか(書かないのときだけ), 承認: 答えが承認か, 下流がある: 下流の今のハッシュ値があるか(つながりのときだけ)})
-- 出す物: 反映(承認、却下、なし)
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '反映', json_quote(CASE
    WHEN 中身 ->> '$."書かない"' AND NOT 中身 ->> '$."行がある"' THEN 'なし'
    WHEN NOT 中身 ->> '$."承認"' THEN '却下'
    -- 下流が今の文書、コード、テストにないつながりは、承認の答えでも、承認し直せない
    WHEN NOT 中身 ->> '$."書かない"' AND NOT 中身 ->> '$."下流がある"' THEN '却下'
    ELSE '承認' END) FROM ファイル WHERE 名前 = '事実';
-- ■ 聞く候補.sql
-- 目的: 待ちの行と、承認したあとに中身が変わった承認のうち、人に聞く候補を決める(仕様台帳.mjs の collectCandidates が使う)
-- 入力: 材料(中身は {対象外: 読んだファイルがない工程の列, 待ち: [{後回し: 今は決めないと答えた行か, 元: その行が聞き直しの答えのときの元の字か null, 種類, 列: [列, 上流の工程]}], 聞き直し: [{元: 元の字, 列: 関わる工程の列}]})
-- 出す物: 待ち(候補にする行の場所の配列)と、聞き直し(同じ)
CREATE TABLE 要る入力 AS SELECT '材料' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元の材 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '材料';
CREATE TABLE 対象外 AS SELECT e.value AS c FROM 元の材, json_each(d, '$."対象外"') e;
-- 今は決めないと答えた聞き直しの元
CREATE TABLE 後回し AS SELECT e.value ->> '$."元"' AS 字 FROM 元の材, json_each(d, '$."待ち"') e WHERE e.value ->> '$."後回し"' AND e.value ->> '$."元"' <> '';
CREATE INDEX 後回しの字 ON 後回し(字);
-- 「同じ仕様か」は工程の抜けではないので、対象外の列でも聞く
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '待ち', (SELECT json_group_array(k ORDER BY k) FROM (SELECT e.key AS k FROM 元の材, json_each(d, '$."待ち"') e WHERE NOT e.value ->> '$."後回し"'
    AND (e.value ->> '$."種類"' IS '同じ仕様か' OR NOT EXISTS (SELECT 1 FROM json_each(e.value, '$."列"') c WHERE c.type = 'text' AND c.value IN (SELECT c FROM 対象外)))))
  UNION ALL SELECT '聞き直し', (SELECT json_group_array(k ORDER BY k) FROM (SELECT e.key AS k FROM 元の材, json_each(d, '$."聞き直し"') e
    WHERE NOT EXISTS (SELECT 1 FROM 後回し WHERE 字 = e.value ->> '$."元"')
      AND NOT EXISTS (SELECT 1 FROM json_each(e.value, '$."列"') c WHERE c.type = 'text' AND c.value IN (SELECT c FROM 対象外))));
-- ■ 表示の結果.sql
-- 仕様管理票の結果の表示。値: 先=<仕様管理のフォルダ> 要確認=<件数> 仕様=<件数> 変更なし1..=<変更なしのファイルのパス>(0 個以上)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '先') dir, (SELECT 値 FROM 値 WHERE 名前 = '要確認') n, (SELECT 値 FROM 値 WHERE 名前 = '仕様') t;
-- OS と渡されたパスの書き方によらず同じ形で表示するため、末尾の区切りを除き、「\」を「/」にそろえる
CREATE TABLE b AS SELECT replace(rtrim(coalesce(dir, ''), '/\'), '\', '/') base FROM v;
CREATE TABLE 同 AS SELECT replace(値, '\', '/') p FROM 値 WHERE 名前 GLOB '変更なし*';
CREATE TABLE 名(順 INTEGER, x TEXT);
INSERT INTO 名 VALUES (1, 'spec.db'), (2, 'spec.sql'), (3, '仕様管理票.html');
CREATE TABLE 行 AS SELECT 順, '- ' || x || ': ' || base || '/' || x || CASE WHEN EXISTS(SELECT 1 FROM 同 WHERE p = x OR substr(p, -length(x) - 1) = '/' || x) THEN '(変更なし)' ELSE '' END l FROM 名, b;
INSERT INTO 行 SELECT 0, '**仕様管理票を作りました**';
INSERT INTO 行 SELECT 8, '- 要確認の件数: ' || CAST(n AS INTEGER) || ' 件' FROM v;
INSERT INTO 行 SELECT 9, '- 仕様の件数: ' || CAST(t AS INTEGER) || ' 件' FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '表示の引数が、先:= と、0 以上の整数の 要確認:= と 仕様:= と、変更なし<番号>:=(書き出すファイルのパス。0 個以上)の形でない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/表示の結果.sql" 先:="<仕様管理のフォルダ>" 要確認:=<要確認の件数> 仕様:=<仕様の件数> [変更なし1:="<パス>"...] の形で、もう一度実行する', 2
  FROM v WHERE coalesce(dir, '') = '' OR NOT regexp('^[0-9]+$', coalesce(n, '')) OR NOT regexp('^[0-9]+$', coalesce(t, '')) OR EXISTS(SELECT 1 FROM 同 WHERE NOT EXISTS(SELECT 1 FROM 名 WHERE p = x OR substr(p, -length(x) - 1) = '/' || x));
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(l) FROM (SELECT l FROM 行 ORDER BY 順);
-- ■ 記録の有無.sql
-- 目的: 記録かファイルがないときに、止めるか、飛ばすか、残すかを決める(仕様台帳.mjs の assignNumbers、copyCited、resolveSame、applyAnswers が使う)
-- 入力: 事実(中身の欄「種」は 回、写し、記載、答えの行。回は {ある}、写しは {一覧: [{ある, ファイル}]}、記載は {引けた: [真偽]}、答えの行は {pendingを指す, 行がある})
-- 出す物: 判定。写しと記載は使う場所の番号の配列、答えの行は飛ばすかの真偽。回は、今の回がないと問題(終了 1)になる
CREATE TABLE 要る入力 AS SELECT '事実' AS 名前;
CREATE VIEW 元(d, 種) AS SELECT 中身, 中身 ->> '$."種"' FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '番号', '作業中の spec.db に今の回がない', '文書、コード、テストの解析の step を行ってから、もう一度実行する', 1 FROM 元 WHERE 種 = '回' AND NOT d ->> '$."ある"';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '判定', (SELECT json_group_array(e.key ORDER BY e.key) FROM json_each(d, '$."一覧"') e WHERE e.value ->> '$."ある"' AND e.value ->> '$."ファイル"') FROM 元 WHERE 種 = '写し'
  UNION ALL SELECT '判定', (SELECT json_group_array(e.key ORDER BY e.key) FROM json_each(d, '$."引けた"') e WHERE e.value) FROM 元 WHERE 種 = '記載'
  UNION ALL SELECT '判定', iif(d ->> '$."pendingを指す"' AND NOT d ->> '$."行がある"', 'true', 'false') FROM 元 WHERE 種 = '答えの行';
