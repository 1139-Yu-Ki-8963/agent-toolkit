-- 準備の記入(種類 kit と kit-db)だけの確かめ。決まり/check-facts.sql が、形が合ったときに 準備の外れ を外れに加える。根拠の行そのものは 決まり/facts-common.sql が確かめる
-- 読む: 基準のフォルダ(準備の一式)の info/準備情報.json の有無と lib/users.mjs、根拠のファイル、<一時フォルダ>/kit.json(種類 kit-db のとき)
-- 語「最初の利用者」と「ログインする利用者の ID」は、lib/users.mjs を持つ新しい形の一式だけで使える。表の名前は、スキーマを除いた部分で照らし合わせる
CREATE VIEW 準備の記入(種類, 基準, j, 前の形, 絞る欄) AS SELECT 種類, 基準, j, NOT ファイルか(つなぐ(基準, 'info/準備情報.json')), (SELECT iif(json_type(k, '$.filter.inputSelector') = 'text', k ->> '$.filter.inputSelector', NULL) FROM (SELECT 読み解く(全文(rtrim(tmp, '/') || '/kit.json')) AS k)) FROM 記入の中身 WHERE 種類 IN ('kit', 'kit-db') AND 形 ->> '$.code' = 0;
-- 子、親、絞る列の表と引用。親と絞る列は「ない」のことがある
CREATE VIEW 表の記入(基準, 絞る欄, 子, 子名, 親, 親名, 親引用, 親file, 絞る, 絞る表, 絞る名, 絞る列, 絞る引用, 絞るfile) AS SELECT 基準, 絞る欄, 子, iif(子 = '決まらない', NULL, 分ける(子, '\.') ->> '$[#-1]'), 親, 分ける(親, '\.') ->> '$[#-1]', P ->> '$.evidence.quote', P ->> '$.evidence.file', 絞る, F ->> '$.table', 分ける(F ->> '$.table', '\.') ->> '$[#-1]', F ->> '$.column', F ->> '$.evidence.quote', F ->> '$.evidence.file'
  FROM (SELECT *, j ->> '$.child.table' AS 子, P ->> '$.table' AS 親 FROM (SELECT *, iif(json_type(j, '$.parent') = 'object', j -> '$.parent', '{}') AS P, iif(json_type(j, '$.filterColumn') = 'object', j -> '$.filterColumn', '{}') AS F, iif(json_type(j, '$.filterColumn') = 'object', 'ある', j ->> '$.filterColumn') AS 絞る FROM 準備の記入 WHERE 種類 = 'kit-db'));
CREATE VIEW ログインの記入(基準, 前の形, 列, 値, 引用, 値の引用, 探す, 引く列) AS SELECT 基準, 前の形, j ->> '$.login.column', j ->> '$.login.value', j ->> '$.login.evidence.quote', j ->> '$.login.valueEvidence.quote', iif(json_type(j, '$.login.lookup') = 'object', j -> '$.login.lookup.where', '{}'), j ->> '$.login.lookup.pick' FROM 準備の記入 WHERE 種類 = 'kit-db' AND json_type(j, '$.login') = 'object';
CREATE VIEW 準備の外れ(順, 道, 理由) AS
  SELECT 1, 'authState.' || iif(前の形, 'value', 'evidence'), iif(前の形, '「最初の利用者」は新しい形の一式(lib/users.mjs を持つ)だけで使える。前の形は、準備情報の アカウント.accounts の e2eName を書く', '「最初の利用者」の根拠は、lib/users.mjs の users を書き出す行(例: export const users)にする')
    FROM 準備の記入 WHERE 種類 = 'kit' AND j ->> '$.authState.value' = '最初の利用者' AND (前の形 OR NOT regexp('(^|/)lib/users\.mjs$', j ->> '$.authState.evidence.file') OR NOT regexp('\busers\b', j ->> '$.authState.evidence.quote'))
  UNION ALL SELECT 2, 'login.evidence', '引用「' || 引用 || '」が、ログインした人に結ぶ列の名前「' || 列 || '」を含まない(画面の行を読む問い合わせの、その列で行を絞る行を引く)' FROM ログインの記入 WHERE 列 <> '決まらない' AND NOT instr(引用, 列)
  UNION ALL SELECT 3, 'login.value', '語「ログインする利用者の ID」は、lookup の where の値にだけ書ける' FROM ログインの記入 WHERE 値 = 'ログインする利用者の ID'
  UNION ALL SELECT 4, 'login.valueEvidence', '引用「' || 値の引用 || '」が、ログインした人の値「' || 値 || '」を含まない(その人の値を含む行を引く)' FROM ログインの記入 WHERE 値 NOT IN ('決まらない', 'ログインする利用者の ID') AND NOT instr(値の引用, 値)
  UNION ALL SELECT 100 + w.id, 'login.valueEvidence', '引用「' || 値の引用 || '」が、lookup の where の列「' || w.key || iif(w.value = 'ログインする利用者の ID', '」の名前を含まない(ログインのコードの、この列で利用者を引く行を引く)', '」の値「' || w.value || '」を含まない(準備情報か、lib/users.mjs、lib/data.ts の、その値を含む行を引く。secrets/ の下のファイルは根拠にしない)')
    FROM ログインの記入, json_each(探す) w WHERE w.value <> '決まらない' AND NOT instr(値の引用, iif(w.value = 'ログインする利用者の ID', w.key, w.value))
  UNION ALL SELECT 100000, 'login.lookup.pick', 'pick の列「' || 引く列 || '」が、where で語「ログインする利用者の ID」を書いた列と同じ(ID が書くファイルに出るので、ID でない列を引く)' FROM ログインの記入 WHERE EXISTS (SELECT 1 FROM json_each(探す) w WHERE w.value = 'ログインする利用者の ID' AND w.key = 引く列)
  UNION ALL SELECT 100001, 'login.lookup.where', iif(前の形, '語「ログインする利用者の ID」は新しい形の一式(lib/users.mjs を持つ)だけで使える', '準備の一式の lib/users.mjs が credentialsFromSecrets を持たないので、語「ログインする利用者の ID」を使えない')
    FROM ログインの記入 WHERE EXISTS (SELECT 1 FROM json_each(探す) w WHERE w.value = 'ログインする利用者の ID') AND (前の形 OR NOT regexp('\bcredentialsFromSecrets\b', COALESCE(全文(つなぐ(基準, 'lib/users.mjs')), '')))
  UNION ALL SELECT 100002, 'parent.evidence', '引用「' || 親引用 || '」が、表の名前「' || 親名 || '」を含まない(画面の行を読む問い合わせの、親の表の名前を含む行(JOIN の行)を引く)' FROM 表の記入 WHERE 親 <> '決まらない' AND NOT instr(親引用, 親名)
  UNION ALL SELECT 100003, 'parent.evidence', '根拠のファイル ' || 親file || ' が、子の表の名前「' || 子名 || '」を含まない(子の表を読む問い合わせのファイルを引く)' FROM 表の記入 WHERE 親file IS NOT NULL AND NOT instr(COALESCE(全文(つなぐ(基準, 親file)), ''), 子名)
  UNION ALL SELECT 100004, 'filterColumn', 'kit.json の filter は絞り込みの欄がある(inputSelector「' || 絞る欄 || '」)のに、filterColumn が「ない」(絞り込みの欄が探す列を書く)' FROM 表の記入 WHERE 絞る欄 <> 'ない' AND 絞る = 'ない'
  UNION ALL SELECT 100005, 'filterColumn', 'kit.json の filter は絞り込みの欄がない(inputSelector「ない」)のに、filterColumn に列が書いてある(「ない」と書く)' FROM 表の記入 WHERE 絞る欄 = 'ない' AND 絞る = 'ある'
  UNION ALL SELECT 100006, 'filterColumn.table', '表「' || 絞る表 || '」が、子の表「' || 子 || '」でも親の表でもない' FROM 表の記入 WHERE 絞る表 <> '決まらない' AND 絞る名 <> 分ける(子, '\.') ->> '$[#-1]' AND 絞る名 IS NOT 親名
  UNION ALL SELECT 100007, 'filterColumn.evidence', '引用「' || 絞る引用 || '」が、絞り込みの欄が探す列の名前「' || 絞る列 || '」を含まない(画面の行を読む問い合わせの、その列で絞る行を引く)' FROM 表の記入 WHERE 絞る列 <> '決まらない' AND NOT instr(絞る引用, 絞る列)
  UNION ALL SELECT 100008, 'filterColumn.evidence', '引用「' || 絞る引用 || '」が、比べる式(=、LIKE、IN、<、> のどれか)を含まない(列で絞る行を引く)' FROM 表の記入 WHERE 絞る引用 IS NOT NULL AND NOT regexp('[=<>]|\b([Ll][Ii][Kk][Ee]|[Ii][Nn])\b', 絞る引用)
  UNION ALL SELECT 100009, 'filterColumn.evidence', '根拠のファイル ' || 絞るfile || ' が、子の表の名前「' || 子名 || '」を含まない(子の表を読む問い合わせのファイルを引く)' FROM 表の記入 WHERE 絞るfile IS NOT NULL AND NOT instr(COALESCE(全文(つなぐ(基準, 絞るfile)), ''), 子名);
