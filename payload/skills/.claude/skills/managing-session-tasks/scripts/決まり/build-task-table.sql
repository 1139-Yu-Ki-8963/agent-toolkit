-- タスクと状態の JSON から、タスクの一覧の Markdown を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/build-task-table.sql" タスク=<タスクと状態の JSON>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = 'タスク';
CREATE VIEW 並び(順, 状態, 絵) AS VALUES (0, 'レビュー待ち', '🙋👀'), (1, '検証中', '🧪'), (2, '作成待ち/直し待ち', '🛠️'), (3, '途中', '🔄'), (4, '継続', '📅');
CREATE VIEW 配列 AS SELECT k.value AS 名, j.key AS i, j.type AS t, j.value AS v, CASE WHEN j.type = 'object' THEN j.value ELSE '{}' END AS o FROM d, json_each('["categories","waiting","tasks","closed"]') k, json_each(CASE WHEN json_type(d.j, '$.' || k.value) = 'array' THEN d.j -> k.value ELSE '[]' END) j;
CREATE VIEW タスク AS SELECT i, t, json_type(o, '$.category') AS tc, o ->> 'category' AS category, json_type(o, '$.target') AS tt, o ->> 'target' AS target, json_type(o, '$.task') AS tk, o ->> 'task' AS task,
  json_type(o, '$.next') AS tn, o ->> 'next' AS next, json_type(o, '$.waitingForUser') AS tw, o ->> 'waitingForUser' AS w, json_type(o, '$.unreadable') AS tu, o ->> 'unreadable' AS u, json_type(o, '$.priority') AS tp, o ->> 'priority' AS pr,
  json_type(o, '$.lastActivityAt') AS tl, o ->> 'lastActivityAt' AS l, json_type(o, '$.state') AS ts, o ->> 'state' AS state, json_type(o, '$.progress') AS tg, json_type(o, '$.progress.percent') AS tpc, o ->> '$.progress.percent' AS pc, json_type(o, '$.progress.stage') AS tsg, o ->> '$.progress.stage' AS stage FROM 配列 WHERE 名 = 'tasks';
CREATE VIEW 外れ(a, i, k, 文) AS
  SELECT 1, 0, 0, 'JSON がオブジェクトでない' FROM d WHERE json_type(j) <> 'object'
  UNION ALL SELECT 2, 0, 0, 'categories と waiting と tasks と closed の配列がない' FROM d WHERE EXISTS(SELECT 1 FROM json_each('["categories","waiting","tasks","closed"]') k WHERE ifnull(json_type(d.j, '$.' || k.value), '') <> 'array')
  UNION ALL SELECT 3, i, 0, 'categories[' || i || '] が空でない文字列でない' FROM 配列 WHERE 名 = 'categories' AND (t <> 'text' OR v = '')
  UNION ALL SELECT 4, i, 0, 'waiting[' || i || '] がオブジェクトでない' FROM 配列 WHERE 名 = 'waiting' AND t <> 'object'
  UNION ALL SELECT 4, i, f.key + 1, 'waiting[' || i || '].' || f.value || ' が空でない文字列でない' FROM 配列, json_each('["session","question","action"]') f WHERE 名 = 'waiting' AND (ifnull(json_type(o, '$.' || f.value), '') <> 'text' OR o ->> f.value = '')
  UNION ALL SELECT 5, i, 0, 'tasks[' || i || '] がオブジェクトでない' FROM タスク WHERE t <> 'object'
  UNION ALL SELECT 5, i, 1, 'tasks[' || i || '].category が categories にない' FROM タスク WHERE ifnull(tc, '') <> 'text' OR category = '' OR category NOT IN (SELECT v FROM 配列 WHERE 名 = 'categories')
  UNION ALL SELECT 5, i, 2, 'tasks[' || i || '].target が空でない文字列でない' FROM タスク WHERE ifnull(tt, '') <> 'text' OR target = ''
  UNION ALL SELECT 5, i, 3, 'tasks[' || i || '].task が空でない文字列でない' FROM タスク WHERE ifnull(tk, '') <> 'text' OR task = ''
  UNION ALL SELECT 5, i, 4, 'tasks[' || i || '].next が文字列でない' FROM タスク WHERE ifnull(tn, '') <> 'text'
  UNION ALL SELECT 5, i, 5, 'tasks[' || i || '].waitingForUser が true か false でない' FROM タスク WHERE ifnull(tw, '') NOT IN ('true', 'false')
  UNION ALL SELECT 5, i, 6, 'tasks[' || i || '].unreadable が true か false でない' FROM タスク WHERE ifnull(tu, '') NOT IN ('true', 'false')
  UNION ALL SELECT 5, i, 7, 'tasks[' || i || '].priority が true か false でない' FROM タスク WHERE ifnull(tp, '') NOT IN ('true', 'false')
  UNION ALL SELECT 5, i, 8, 'tasks[' || i || '].lastActivityAt が文字列でない' FROM タスク WHERE ifnull(tl, '') <> 'text'
  UNION ALL SELECT 5, i, 9, 'tasks[' || i || '].state が決まった値でない' FROM タスク WHERE ifnull(ts, '') <> 'null' AND (ifnull(ts, '') <> 'text' OR state NOT IN (SELECT 状態 FROM 並び))
  UNION ALL SELECT 5, i, 10, 'tasks[' || i || '] は unreadable が true なのに state が null でない' FROM タスク WHERE u AND ifnull(ts, '') <> 'null'
  UNION ALL SELECT 5, i, 11, 'tasks[' || i || '] は state が null なのに waitingForUser も unreadable も false' FROM タスク WHERE ts = 'null' AND NOT w AND NOT u
  UNION ALL SELECT 5, i, 12, 'tasks[' || i || '].progress がオブジェクトか null でない' FROM タスク WHERE ifnull(tg, '') NOT IN ('null', 'object')
  UNION ALL SELECT 5, i, 13, 'tasks[' || i || '].progress.percent が 0 から 100 の整数でない' FROM タスク WHERE tg = 'object' AND (ifnull(tpc, '') <> 'integer' OR pc < 0 OR pc > 100)
  UNION ALL SELECT 5, i, 14, 'tasks[' || i || '].progress.stage が空でない文字列でない' FROM タスク WHERE tg = 'object' AND (ifnull(tsg, '') <> 'text' OR stage = '')
  UNION ALL SELECT 6, i, 0, 'closed[' || i || '] が文字列でない' FROM 配列 WHERE 名 = 'closed' AND t <> 'text'
  UNION ALL SELECT 7, 0, 0, x.道 || f.key || ' は、形のファイル references/タスクと状態.schema.json にない欄' FROM (
      SELECT '' AS 道, j AS o, '["categories","waiting","tasks","closed"]' AS 欄 FROM d WHERE json_type(j) = 'object'
      UNION ALL SELECT 'waiting[' || i || '].', o, '["session","question","action"]' FROM 配列 WHERE 名 = 'waiting'
      UNION ALL SELECT 'tasks[' || i || '].', o, '["category","target","task","state","waitingForUser","unreadable","priority","progress","lastActivityAt","next"]' FROM 配列 WHERE 名 = 'tasks'
      UNION ALL SELECT 'tasks[' || i || '].progress.', o -> 'progress', '["percent","stage"]' FROM 配列 WHERE 名 = 'tasks' AND json_type(o, '$.progress') = 'object'
    ) x, json_each(x.o) f WHERE f.key NOT IN (SELECT value FROM json_each(x.欄));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/build-task-table.sql" タスク=<タスクと状態の JSON のパス>', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'タスクのパス') OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 値, 'JSON を読めない(' || 値 || ')', 'JSON を書き直して、もう一度実行する', 1 FROM 値 WHERE 名前 = 'タスクのパス' AND EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'タスクの誤り')
  UNION ALL SELECT * FROM (SELECT 'タスク', 文, 'JSON を直して、もう一度実行する', 1 FROM 外れ ORDER BY a, i, k LIMIT 1);
CREATE VIEW 行 AS SELECT *, CASE WHEN u THEN 0 WHEN w THEN 1 ELSE 2 + ifnull((SELECT 順 FROM 並び WHERE 状態 = state), -1) END AS 位 FROM タスク;
-- 同じ対象の行をまとめ、最優先の行がある対象を先に、次に対象の先頭の行の順に並べる
CREATE VIEW 順位 AS SELECT *, max(pr) OVER (PARTITION BY category, target) AS 組優先, row_number() OVER (PARTITION BY category, target ORDER BY 位, l DESC, task, next, i) AS 組内 FROM 行;
CREATE VIEW 整列 AS SELECT r.*, row_number() OVER (PARTITION BY r.category ORDER BY r.組優先 DESC, f.位, f.l DESC, f.task, f.next, r.target, r.組内) AS n FROM 順位 r JOIN 順位 f ON f.category = r.category AND f.target = r.target AND f.組内 = 1;
CREATE VIEW 表の行 AS SELECT category, n, CASE WHEN pr THEN '⭐ 最優先 ' ELSE '' END || CASE WHEN u THEN '記録を読めなかった' WHEN ts = 'null' THEN '🙋💬 返信待ち' ELSE (SELECT 絵 FROM 並び WHERE 状態 = state) || ' ' || state || CASE WHEN w THEN '(🙋💬 返信待ち)' ELSE '' END END AS 状,
  CASE WHEN tg = 'null' THEN '—' ELSE substr('■■■■■■■■■■', 1, (pc + 5) / 10) || substr('□□□□□□□□□□', 1, 10 - (pc + 5) / 10) || ' ' || pc || '%(' || stage || ')' END AS 進, target, task, next FROM 整列;
CREATE VIEW 一行(category, n, s) AS SELECT category, n, '| ' || (SELECT group_concat(replace(replace(replace(replace(c.value, char(13, 10), ' '), char(13), ' '), char(10), ' '), '|', '\|'), ' | ' ORDER BY c.key) FROM json_each(json_array(状, 進, target, task, next)) c) || ' |' FROM 表の行;
CREATE VIEW 出力の行(a, i, k, s) AS
  SELECT 0, 0, 0, '## タスクの一覧' || char(10)
  UNION ALL SELECT 1, 0, 0, CASE WHEN EXISTS(SELECT 1 FROM 配列 WHERE 名 = 'waiting') THEN '🙋💬 返信待ち:' ELSE '🙋💬 返信待ち:なし' END
  UNION ALL SELECT 1, i, 1, '- ' || (SELECT group_concat(replace(replace(replace(o ->> c.value, char(13, 10), ' '), char(13), ' '), char(10), ' '), '' ORDER BY c.key) FROM json_each('["session"]') c) || ': ' || replace(replace(replace(o ->> 'question', char(13, 10), ' '), char(13), ' '), char(10), ' ') || '(ユーザーがすること: ' || replace(replace(replace(o ->> 'action', char(13, 10), ' '), char(13), ' '), char(10), ' ') || ')' FROM 配列 WHERE 名 = 'waiting'
  UNION ALL SELECT 2, i, 0, char(10) || '### ' || replace(replace(replace(v, char(13, 10), ' '), char(13), ' '), char(10), ' ') || char(10) || char(10) || '| 状態 | 進捗 | 対象 | タスク | 次にやること |' || char(10) || '|---|---|---|---|---|' FROM 配列 c WHERE 名 = 'categories' AND EXISTS(SELECT 1 FROM タスク WHERE category = c.v)
  UNION ALL SELECT 2, c.i, r.n, r.s FROM 配列 c JOIN 一行 r ON r.category = c.v WHERE c.名 = 'categories'
  UNION ALL SELECT 3, 0, 0, char(10) || '閉じたタスク(アーカイブ済み):' || ifnull((SELECT group_concat(replace(replace(replace(v, char(13, 10), ' '), char(13), ' '), char(10), ' '), '、' ORDER BY i) FROM 配列 WHERE 名 = 'closed'), 'なし');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i, k) FROM 出力の行));
