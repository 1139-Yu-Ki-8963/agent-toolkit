-- 承認の候補を 10 件までの組に分け、組の一覧.json と、見るだけの HTML を書く。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/make-answer-html.sql --形 一覧=../references/承認の候補の一覧.schema.json:1 一覧="<一時フォルダ>/承認の候補の一覧.json"
-- 案内: {"名": ["一覧"], "読めない": "承認の候補を集める step を行ってから、もう一度実行する", "形": "承認の候補を集める step を行ってから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '一覧') AS j, (SELECT 値 FROM 値 WHERE 名前 = '一覧のパス') AS p,
  (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '見る HTML を作る引数が、一覧="<承認の候補の一覧.json のパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-answer-html.sql" --形 一覧=../references/承認の候補の一覧.schema.json:1 一覧="<一時フォルダのパス>/承認の候補の一覧.json" の形で、もう一度実行する', 2 FROM 元 WHERE p IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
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
