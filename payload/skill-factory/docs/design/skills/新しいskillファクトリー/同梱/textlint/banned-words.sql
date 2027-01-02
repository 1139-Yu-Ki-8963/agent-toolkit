-- 禁止語の DB の元。textlint の規則 ai-words.js と ai-phrases.js が、検査のたびに、このファイルをメモリの中の DB に入れて読む。禁止語を追加する、直す、外すときは、このファイルの行だけを直す。
-- 直したあとに node --no-warnings textlint/build-dicts.mjs write を動かすと、規約の文書の語の表と、スキルの DB の語の行と、このファイルの写しが作り直される。
-- 手順は、textlint/README.md にある。作り直されるファイルの語の行は、手で直さない。

-- 単語の並びで見つける禁止語。同じ所に当たったときの指摘の並びは、INSERT の順である
CREATE TABLE banned_word (
  id INTEGER PRIMARY KEY,
  word TEXT NOT NULL CHECK (length(trim(word)) > 0),  -- 同じ語でも、見つける単語の並びが違えば、行を分ける
  usage TEXT NOT NULL CHECK (length(trim(usage)) > 0),  -- どんな使い方のときに止めるか
  stops TEXT NOT NULL CHECK (json_type(stops) = 'array' AND json_array_length(stops) > 0),  -- 止まる例文の一覧
  passes TEXT NOT NULL CHECK (json_type(passes) = 'array' AND json_array_length(passes) > 0),  -- 止まらない例文の一覧
  replacement TEXT NOT NULL CHECK (length(trim(replacement)) > 0),  -- 言い換え
  message TEXT NOT NULL CHECK (length(trim(message)) > 0 AND instr(message, char(9)) = 0),  -- 指摘の文。スキルの DB は、この文で、どの語の指摘かを見分ける
  tokens TEXT NOT NULL CHECK (json_type(tokens) = 'array' AND json_array_length(tokens) > 0),  -- 見つける単語の並び。kuromoji の欄の名前で書く
  -- 規約集 text-writing-rule の表か一覧に載せる語だけが、次の 3 つを持つ。規約の表の行は、ここから作る。載せない語は、3 つとも NULL にする
  rule_no TEXT CHECK (rule_no GLOB '[0-9]*-[0-9]*'),  -- 規則の番号
  rule_word TEXT CHECK (length(trim(rule_word)) > 0 AND instr(rule_word, '|') = 0),  -- 規約の表の左の列か、一覧に書く、語の書き方
  rule_fix TEXT CHECK (length(trim(rule_fix)) > 0 AND instr(rule_fix, '|') = 0),  -- 規約の表の右の列に書く文。表でなく「- 語: 」の一覧で並べる規則(1-14)では、NULL にする
  kind TEXT CHECK (kind IN ('かなにする', '選ぶ')),  -- 置き換え方。「かなにする」は、ひらがな 1 つに決まる語。「選ぶ」は、指している物で言葉を選ぶ語。まだ候補を書いていない語だけが NULL を持つ
  choices TEXT CHECK (json_type(choices) = 'array' AND json_array_length(choices) >= 2),  -- 「選ぶ」の候補。thing(指している物)、use(使う言葉)、before(直す前の例文)、after(直した後の例文)の組を、2 つ以上書く
  CHECK ((rule_no IS NULL) = (rule_word IS NULL) AND (rule_fix IS NULL OR rule_no IS NOT NULL)),
  CHECK ((kind IS '選ぶ') = (choices IS NOT NULL)),
  -- 返答の検査は、指摘の文が「A」は、「B」と書く。の形の語を、自動で B に置き換える。この形を書けるのは、B がひらがなだけの「かなにする」語だけである
  CHECK (kind IS NOT 'かなにする' OR (replacement NOT GLOB '*[^ぁ-ゖー]*' AND message GLOB '*「' || word || '」は、「' || replacement || '」と書く。')),
  CHECK (kind IS NOT '選ぶ' OR message NOT GLOB '*「*」は、「*」と書く*'),
  -- 候補をまだ書いていない語。候補を書いたら、この一覧から外す。新しい語は、ここに書き足さず、kind を書く
  CHECK (kind IS NOT NULL OR word IN ('ことができる', 'しっかり', 'ということ', 'という形で', '効果的に', '当たり方', '柔軟に', '様々な', '適切に'))
) STRICT;
-- 正規表現で見つける言い回し
CREATE TABLE banned_phrase (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE CHECK (key GLOB '[a-z]*' AND key NOT GLOB '*[^a-z0-9-]*'),  -- 英語の短い名前
  word TEXT NOT NULL CHECK (length(trim(word)) > 0),
  stops TEXT NOT NULL CHECK (json_type(stops) = 'array' AND json_array_length(stops) > 0),
  passes TEXT NOT NULL CHECK (json_type(passes) = 'array' AND json_array_length(passes) > 0),
  pattern TEXT NOT NULL CHECK (length(pattern) > 0),  -- JavaScript の正規表現
  replacement TEXT NOT NULL CHECK (length(trim(replacement)) > 0),
  message TEXT NOT NULL UNIQUE CHECK (length(trim(message)) > 0 AND instr(message, char(9)) = 0),
  rule_no TEXT CHECK (rule_no GLOB '[0-9]*-[0-9]*'), rule_word TEXT CHECK (length(trim(rule_word)) > 0 AND instr(rule_word, '|') = 0), rule_fix TEXT CHECK (length(trim(rule_fix)) > 0 AND instr(rule_fix, '|') = 0),
  kind TEXT CHECK (kind = '選ぶ'), choices TEXT CHECK (json_type(choices) = 'array' AND json_array_length(choices) >= 2),  -- 意味は、表 banned_word と同じ
  CHECK ((rule_no IS NULL) = (rule_word IS NULL) AND (rule_fix IS NULL OR rule_no IS NOT NULL)),
  CHECK ((kind IS '選ぶ') = (choices IS NOT NULL)),
  CHECK (message NOT GLOB '*「*」は、「*」と書く*'),
  CHECK (kind IS NOT NULL OR key IN ('abstract-demonstrative', 'attitude-declaration', 'dash', 'dramatic-noun', 'exaggerated-adverb', 'formulaic-intro', 'importance-intro', 'just-promise', 'metaphorical-noun', 'metaphorical-verb', 'negation-reveal', 'nominalized-verb', 'personification', 'pointing-assertion', 'repeated-ending', 'tendency', 'trailing-wave', 'translated-predicate', 'unchanged-promise', 'unneeded-reassurance'))
) STRICT;
-- 「選ぶ」語の候補を、1 組 1 行で見るビュー
CREATE VIEW banned_choice AS
SELECT w.word, w.message, c.key + 1 AS n, c.value ->> '$.thing' AS thing, c.value ->> '$.use' AS use, c.value ->> '$.before' AS before, c.value ->> '$.after' AS after FROM banned_word w, json_each(w.choices) c
UNION ALL SELECT p.word, p.message, c.key + 1, c.value ->> '$.thing', c.value ->> '$.use', c.value ->> '$.before', c.value ->> '$.after' FROM banned_phrase p, json_each(p.choices) c;
CREATE TRIGGER banned_word_choices BEFORE INSERT ON banned_word WHEN NEW.choices IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '候補の組に、thing、use、before、after のどれかがない') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) c, json_each('["thing","use","before","after"]') k WHERE length(trim(coalesce(c.value ->> k.value, ''))) = 0);
  SELECT RAISE(ABORT, '候補の、指している物か使う言葉が重なっている') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) a, json_each(NEW.choices) b WHERE a.key < b.key AND (a.value ->> '$.thing' = b.value ->> '$.thing' OR a.value ->> '$.use' = b.value ->> '$.use'));
  -- 「使う」のように終わりの字が変わる言葉は、終わりの 1 字を除いて比べる
  SELECT RAISE(ABORT, '直した後の例文に、使う言葉がない') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) c WHERE instr(c.value ->> '$.after', substr(c.value ->> '$.use', 1, length(c.value ->> '$.use') - (c.value ->> '$.use' GLOB '?*[うくぐすつぬぶむる]'))) = 0);
  SELECT RAISE(ABORT, '指摘の文に、候補の言葉がない') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) c WHERE instr(NEW.message, '「' || (c.value ->> '$.use') || '」') = 0);
END;
CREATE TRIGGER banned_phrase_choices BEFORE INSERT ON banned_phrase WHEN NEW.choices IS NOT NULL BEGIN
  SELECT RAISE(ABORT, '候補の組に、thing、use、before、after のどれかがない') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) c, json_each('["thing","use","before","after"]') k WHERE length(trim(coalesce(c.value ->> k.value, ''))) = 0);
  SELECT RAISE(ABORT, '候補の、指している物か使う言葉が重なっている') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) a, json_each(NEW.choices) b WHERE a.key < b.key AND (a.value ->> '$.thing' = b.value ->> '$.thing' OR a.value ->> '$.use' = b.value ->> '$.use'));
  -- 「使う」のように終わりの字が変わる言葉は、終わりの 1 字を除いて比べる
  SELECT RAISE(ABORT, '直した後の例文に、使う言葉がない') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) c WHERE instr(c.value ->> '$.after', substr(c.value ->> '$.use', 1, length(c.value ->> '$.use') - (c.value ->> '$.use' GLOB '?*[うくぐすつぬぶむる]'))) = 0);
  SELECT RAISE(ABORT, '指摘の文に、候補の言葉がない') WHERE EXISTS (SELECT 1 FROM json_each(NEW.choices) c WHERE instr(NEW.message, '「' || (c.value ->> '$.use') || '」') = 0);
END;
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '記入用紙',
  'スキルの中身を書いて DB に登録する JSON ファイルなど、空欄を埋めるファイルを、「記入用紙」と呼ぶとき',
  '[
    "記入用紙を DB に登録する。",
    "記入用紙の空欄を埋める。"
  ]',
  '[
    "スキルの中身を書いた JSON ファイルを DB に登録する。",
    "帳票の用紙のサイズを決める。"
  ]',
  'スキルの中身を書いた JSON ファイル、申込書(指している物で選ぶ)',
  '「記入用紙」は使わず、指している物で言葉を選ぶ。「スキルの中身を書いた JSON ファイル」(スキルの中身を書くファイル)、「申込書」(人が空欄を埋める書類)。',
  '[{"surface_form":"記入"},{"surface_form":"用紙"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"スキルの中身を書くファイル","use":"スキルの中身を書いた JSON ファイル","before":"記入用紙を DB に登録する。","after":"スキルの中身を書いた JSON ファイルを DB に登録する。"},
    {"thing":"人が空欄を埋める書類","use":"申込書","before":"記入用紙に名前を書く。","after":"申込書に名前を書く。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '道具',
  'コマンド、スクリプト、npm パッケージ、AI のツール、アプリを、「道具」と呼ぶとき',
  '[
    "道具の出力で確かめる。",
    "e2e の道具の版を固定する。",
    "別の道具が案内を作る。"
  ]',
  '[
    "動かしたコマンドの出力で確かめる。",
    "npm パッケージ e2e の版を固定する。",
    "案内を作るスクリプト generate-guide.mjs が案内を作る。"
  ]',
  'コマンド、スクリプト、npm パッケージ、AI のツール(指している物で選ぶ)',
  '「道具」は使わず、指している物で言葉を選ぶ。「コマンド」(コマンド)、「スクリプト」(スクリプト)、「npm パッケージ」(npm パッケージ)、「AI のツール」(AI のツール)。',
  '[{"basic_form":"道具"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"コマンド","use":"コマンド","before":"道具の出力で確かめる。","after":"コマンドの出力で確かめる。"},
    {"thing":"スクリプト","use":"スクリプト","before":"道具を直して、もう一度動かす。","after":"スクリプトを直して、もう一度動かす。"},
    {"thing":"npm パッケージ","use":"npm パッケージ","before":"e2e の道具の版を固定する。","after":"e2e の npm パッケージの版を固定する。"},
    {"thing":"AI のツール","use":"AI のツール","before":"道具でファイルを読む。","after":"AI のツールでファイルを読む。"}
  ]'
);

-- 言い回しの一覧の、元の出所
CREATE TABLE phrase_source (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL) STRICT;
INSERT INTO phrase_source(id, body) VALUES (1, 'https://github.com/minorun365/unslop-ai-text の patterns.json(6660af87a9、Apache-2.0、Copyright 2026 Minoru Onda)から 24 項目を選び、正規表現と直し方の文を変えた。ライセンスの全文は ai-phrases-LICENSE.txt。項目 put-a-mark と numbered-stage は、ユーザーの指示で追加した物で、元の一覧にはない');

-- 単語
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '機能',
  '動詞の後に続けて、ツールを指す',
  '[
    "ファイルを読む機能で全文読む。",
    "使う機能の名前を書く。"
  ]',
  '[
    "新しい機能を追加した。",
    "機能一覧を作る。"
  ]',
  'ツール、コマンド、書き方(指している物で選ぶ)',
  '動詞の後の「機能」は使わず、指している物で言葉を選ぶ。「ツール」(AI のツール)、「コマンド」(コマンド)、「書き方」(文書にある使い方)。アプリかスキルが使う人に提供する機能は、「機能」のままでよい。',
  '[{"pos":"動詞"},{"basic_form":"機能"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"AI のツール","use":"ツール","before":"ファイルを読む機能で全文を読む。","after":"ファイルを読むツールで全文を読む。"},
    {"thing":"コマンド","use":"コマンド","before":"一覧を出す機能を動かす。","after":"一覧を出すコマンドを動かす。"},
    {"thing":"文書にある使い方","use":"書き方","before":"値を渡す機能は、文書にある。","after":"値を渡す書き方は、文書にある。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '機能',
  '「起動の」のようなサ変名詞と「の」の後に続けて、ツールを指す',
  '["サブエージェントの起動の機能がないときは中止する。"]',
  '[
    "スキルの機能を説明する。",
    "機能の一覧を作る。"
  ]',
  '起動するツール、起動するコマンド(指している物で選ぶ)',
  '「起動の機能」のような「機能」は使わず、指している物で言葉を選ぶ。「起動するツール」(サブエージェントを起動するツール)、「起動するコマンド」(起動に使うコマンド)。',
  '[{"pos":"名詞","pos_detail_1":"サ変接続"},{"surface_form":"の"},{"basic_form":"機能"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"サブエージェントを起動するツール","use":"起動するツール","before":"サブエージェントの起動の機能がないときは中止する。","after":"サブエージェントを起動するツールがないときは中止する。"},
    {"thing":"起動に使うコマンド","use":"起動するコマンド","before":"サーバーの起動の機能を調べる。","after":"サーバーを起動するコマンドを調べる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '機能',
  '「その機能」で、前に出たツールを指す',
  '["その機能がない場合は番号で出す。"]',
  '["この仕組みはうまく機能する。"]',
  'そのツール、そのコマンド、その書き方(指している物で選ぶ)',
  '「その機能」は使わず、指している物で言葉を選ぶ。「そのツール」(AI のツール)、「そのコマンド」(コマンド)、「その書き方」(文書にある使い方)。',
  '[{"surface_form":"その"},{"basic_form":"機能"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"AI のツール","use":"そのツール","before":"その機能がない場合は、番号で出す。","after":"そのツールがない場合は、番号で出す。"},
    {"thing":"コマンド","use":"そのコマンド","before":"その機能を、もう一度動かす。","after":"そのコマンドを、もう一度動かす。"},
    {"thing":"文書にある使い方","use":"その書き方","before":"その機能で、値を渡す。","after":"その書き方で、値を渡す。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '照らす',
  '規約や基準と文書の関係を言うとき',
  '[
    "文書を規約と照らす。",
    "全規則と照らして指摘を出す。"
  ]',
  '[
    "文書を規約と突き合わせる。",
    "照明が机を照らす。"
  ]',
  '合うかを確かめる、比べる、決まりを読み、突き合わせる(指している物で選ぶ)',
  '「照らす」は使わず、指している物で言葉を選ぶ。「合うかを確かめる」(値が決まった形に合うかを見る)、「比べる」(2 つの文を比べる)、「決まりを読み」(決まりを読んで判断する)、「突き合わせる」(規約の全部と文書を 1 件ずつ見る)。',
  '[{"surface_form":["と","に"],"pos":"助詞"},{"basic_form":["照らす","照らせる"]}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"値が決まった形に合うかを見る","use":"合うかを確かめる","before":"返り値を形と照らす。","after":"返り値が形に合うかを確かめる。"},
    {"thing":"2 つの文を比べる","use":"比べる","before":"訳文を原文と照らす。","after":"訳文を原文と比べる。"},
    {"thing":"決まりを読んで判断する","use":"決まりを読み","before":"規約に照らして、直すかを決める。","after":"規約の決まりを読み、直すかを決める。"},
    {"thing":"規約の全部と文書を 1 件ずつ見る","use":"突き合わせる","before":"文書を規約と照らす。","after":"文書を規約と突き合わせる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '渡す文',
  '人かサブエージェントへの指示か、資料の中の文を「渡す文」と呼ぶ',
  '["そのまま渡す文を作る。"]',
  '[
    "サブエージェントに渡す引数を書く。",
    "サブエージェントへの指示を書く。"
  ]',
  'への指示、依頼の文、後に続く業務へ渡すもの(指している物で選ぶ)',
  '「渡す文」は使わず、指している物で言葉を選ぶ。「への指示」(AI の担当への指示)、「依頼の文」(人への依頼)、「後に続く業務へ渡すもの」(資料の中の文)。',
  '[{"basic_form":"渡す"},{"surface_form":"文"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"AI の担当への指示","use":"への指示","before":"レビュアーに渡す文を書く。","after":"レビュアーへの指示を書く。"},
    {"thing":"人への依頼","use":"依頼の文","before":"実装の担当に渡す文を作る。","after":"実装の担当への依頼の文を作る。"},
    {"thing":"資料の中の文","use":"後に続く業務へ渡すもの","before":"次の業務に渡す文を探す。","after":"後に続く業務へ渡すものを書いた文を探す。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '効く',
  '「効きます」のように、動詞「効く」に「ます」が続くとき',
  '[
    "この設定は全体に効きます。",
    "変更がすぐに効きます。"
  ]',
  '[
    "この設定は、全部の画面に適用されます。",
    "作業の順番を変えると、待ち時間が減る効果が出ます。",
    "薬が効いた。"
  ]',
  '適用され、効果が出(指している物で選ぶ)',
  '「効きます」は使わず、指している物で言葉を選ぶ。「適用され」(設定や決まり)、「効果が出」(改善や工夫)。',
  '[{"basic_form":"効く"},{"basic_form":"ます"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"設定や決まり","use":"適用され","before":"この設定は全体に効きます。","after":"この設定は全部の画面に適用されます。"},
    {"thing":"改善や工夫","use":"効果が出","before":"この工夫は待ち時間に効きます。","after":"この工夫で、待ち時間が減る効果が出ます。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'このページ',
  '連体詞「この」に名詞「ページ」が続くとき',
  '[
    "このページを開く。",
    "このページは、手順を説明する。"
  ]',
  '[
    "次のページを開く。",
    "そのページは、手順を説明する。"
  ]',
  'この画面、この案内、このレポート(指している物で選ぶ)',
  '「このページ」は使わず、指している物で言葉を選ぶ。「この画面」(アプリの画面)、「この案内」(使い方の案内)、「このレポート」(結果の報告)。',
  '[{"surface_form":"この"},{"surface_form":"ページ"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"アプリの画面","use":"この画面","before":"このページで名前を変える。","after":"この画面で名前を変える。"},
    {"thing":"使い方の案内","use":"この案内","before":"このページは、手順を説明する。","after":"この案内は、手順を説明する。"},
    {"thing":"結果の報告","use":"このレポート","before":"このページに、検査の結果を並べた。","after":"このレポートに、検査の結果を並べた。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '足す',
  '動詞「足す」を使うとき(文や行をふやすときも、数の足し算も当たる)',
  '[
    "規約に語を足す。",
    "辞書に 4 組を足した。"
  ]',
  '[
    "規約に語を追加する。",
    "小計に送料を加える。",
    "足りない語を調べる。"
  ]',
  '追加する、加える、合計する、補う(指している物で選ぶ)',
  '「足す」は使わず、指している物で言葉を選ぶ。「追加する」(文、行、語、ファイルを増やす)、「加える」(金額や数を、元の数に増やす)、「合計する」(いくつかの数の合計を出す)、「補う」(足りない分を増やす)。',
  '[{"basic_form":"足す"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"文、行、語、ファイルを増やす","use":"追加する","before":"規約に語を足す。","after":"規約に語を追加する。"},
    {"thing":"金額や数を、元の数に増やす","use":"加える","before":"小計に送料を足す。","after":"小計に送料を加える。"},
    {"thing":"いくつかの数の合計を出す","use":"合計する","before":"3 件と 5 件を足す。","after":"3 件と 5 件を合計する。"},
    {"thing":"足りない分を増やす","use":"補う","before":"説明が足りないので、例を足す。","after":"説明が足りないので、例を補う。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '入っている',
  '動詞「入る」に「て」と「いる」が続くとき(箱の中にある物も、一覧の中の項目も、パソコンのソフトも当たる)',
  '[
    "辞書に 4 組が入っている。",
    "設定が入っています。"
  ]',
  '[
    "直すファイルは、すべて一覧にある。",
    "この PC に Node.js をインストールしてある。",
    "部屋に入る。"
  ]',
  'ある、含まれている、インストールしてある、置いてある、設定してある(指している物で選ぶ)',
  '「入っている」は使わず、指している物で言葉を選ぶ。「ある」(一覧や表の項目)、「含まれている」(全体の一部)、「インストールしてある」(パソコンのソフト)、「置いてある」(フォルダの中のファイル)、「設定してある」(設定や欄の値)。',
  '[{"basic_form":"入る"},{"surface_form":"て"},{"basic_form":"いる"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"一覧や表の項目","use":"ある","before":"辞書に 4 組が入っている。","after":"辞書に 4 組がある。"},
    {"thing":"全体の一部","use":"含まれている","before":"合計に送料が入っている。","after":"合計に送料が含まれている。"},
    {"thing":"パソコンのソフト","use":"インストールしてある","before":"この PC に Node.js が入っている。","after":"この PC に Node.js をインストールしてある。"},
    {"thing":"フォルダの中のファイル","use":"置いてある","before":"フォルダに画像が入っている。","after":"フォルダに画像を置いてある。"},
    {"thing":"設定や欄の値","use":"設定してある","before":"欄に初めの値が入っている。","after":"欄に初めの値を設定してある。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '頂く',
  '動詞「頂く」を、「ご確認頂く」のように補助の意味で使うとき(頭の上に載せる意味の「頂く」も当たる)',
  '[
    "ご確認頂き、ご返信ください。",
    "資料を送って頂く。"
  ]',
  '[
    "山の頂を見る。",
    "頂上に着いた。",
    "ご確認いただき、ご返信ください。"
  ]',
  'いただく',
  '「頂く」は、「いただく」と書く。',
  '[{"basic_form":"頂く","pos":"動詞"}]',
  '1-12', '頂く',
  'いただく',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '頂ける',
  '動詞「頂ける」を、「ご確認頂けますか」のように補助の意味で使うとき',
  '[
    "ご確認頂けますと幸いです。",
    "17 時までにお送り頂けますか。",
    "ご返信頂ければ進める。"
  ]',
  '[
    "ご確認いただけますと幸いです。",
    "頂上に着いた。"
  ]',
  'いただける',
  '「頂ける」は、「いただける」と書く。',
  '[{"basic_form":"頂ける","pos":"動詞"}]',
  '1-12', '頂ける',
  'いただける',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '下さる',
  '動詞「下さる」を、「ご返信下さい」のように補助の意味で使うとき',
  '[
    "ご返信下さい。",
    "資料を送って下さる。"
  ]',
  '[
    "ご返信ください。",
    "資料を送ってくださる。"
  ]',
  'くださる',
  '「下さる」は、「くださる」と書く。',
  '[{"basic_form":"下さる"}]',
  '1-12', '下さる、下さい',
  'くださる、ください',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '致す',
  '動詞「致す」を、「お願い致します」のように補助の意味で使うとき',
  '[
    "お願い致します。",
    "ご連絡致します。"
  ]',
  '[
    "お願いいたします。",
    "致し方ない。",
    "一致した。"
  ]',
  'いたす',
  '「致す」は、「いたす」と書く。',
  '[{"basic_form":"致す","pos_detail_1":"非自立"}]',
  '1-12', '致す',
  'いたす',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '宜しく',
  '副詞「宜しく」',
  '["宜しくお願いします。"]',
  '["よろしくお願いします。"]',
  'よろしく',
  '「宜しく」は、「よろしく」と書く。',
  '[{"basic_form":"宜しく"}]',
  '1-12', '宜しく',
  'よろしく',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '宜しい',
  '形容詞「宜しい」を、「宜しければ」「宜しいですか」のように使うとき',
  '[
    "宜しければ送ります。",
    "この案で宜しいですか。"
  ]',
  '[
    "よろしければ送ります。",
    "この案でよろしいですか。",
    "便宜を図る。"
  ]',
  'よろしい',
  '「宜しい」は、「よろしい」と書く。',
  '[{"basic_form":"宜しい"}]',
  '1-12', '宜しい',
  'よろしい',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '出来る',
  '動詞「出来る」を使うとき',
  '[
    "出来ることは試した。",
    "全員が出来る。"
  ]',
  '[
    "できることは試した。",
    "出来上がった。"
  ]',
  'できる',
  '「出来る」は、「できる」と書く。',
  '[{"basic_form":"出来る"}]',
  '1-12', '出来る',
  'できる',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '全て',
  '名詞「全て」を使うとき',
  '[
    "全て試した。",
    "全ての人が読む。"
  ]',
  '[
    "すべて試した。",
    "全体を見る。",
    "全然できない。"
  ]',
  'すべて',
  '「全て」は、「すべて」と書く。',
  '[{"surface_form":"全て"}]',
  '1-12', '全て',
  'すべて',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '殆ど',
  '副詞「殆ど」を使うとき',
  '["殆ど変わらなかった。"]',
  '["ほとんど変わらなかった。"]',
  'ほとんど',
  '「殆ど」は、「ほとんど」と書く。',
  '[{"surface_form":"殆ど"}]',
  '1-12', '殆ど',
  'ほとんど',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '事',
  '前の語を受けて、単独で使う名詞の「事」(「仕事」「事実」のように、ほかの語と 1 語になるものと、文の先頭に立つ「事」は当たらない)',
  '[
    "話した事が反映されていない。",
    "その事は知っている。",
    "仕事の事を話す。"
  ]',
  '[
    "話したことが反映されていない。",
    "仕事を始める。",
    "事実を書く。",
    "記事の事例を読む。",
    "出来事を記録する。",
    "事前に調べる。"
  ]',
  'こと',
  '「事」は、「こと」と書く。',
  '[{"surface_form":"事","pos":"名詞","pos_detail_1":"非自立"}]',
  '1-12', '単独で使う「事」',
  'こと',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '時',
  '前の語を受けて、単独で使う名詞の「時」(「15 時」「時間」「実行時」のように、時刻を表すものと、ほかの語と 1 語になるものは当たらない)',
  '[
    "打合せの時に話した。",
    "送る時に見る。",
    "その時、止まった。"
  ]',
  '[
    "打合せのときに話した。",
    "15時に送る。",
    "15 時から 17 時まで待つ。",
    "時間を測る。",
    "実行時の値を見る。",
    "同時に動かす。",
    "その時点で止める。",
    "何時に始めるかを決める。"
  ]',
  'とき',
  '「時」は、「とき」と書く。',
  '[{"surface_form":"時","pos":"名詞","pos_detail_1":"非自立"}]',
  '1-12', '単独で使う「時」',
  'とき',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '所',
  '前の語を受けて、単独で使う名詞の「所」(「場所」「箇所」「2 か所」のように、ほかの語と 1 語になるものと、数に続くものは当たらない。「複数か所」は、設定の allowlist が除く)',
  '[
    "確認した所、反映されていなかった。",
    "違う所を直す。",
    "指摘の所だけを直す。"
  ]',
  '[
    "確認したところ、反映されていなかった。",
    "場所を決める。",
    "箇所を数える。",
    "2 か所に書く。",
    "複数か所に書く。",
    "所要時間を測る。",
    "要所を見る。"
  ]',
  'ところ',
  '「所」は、「ところ」と書く。',
  '[{"surface_form":"所","pos":"名詞","pos_detail_1":"非自立"}]',
  '1-12', '単独で使う「所」',
  'ところ',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '迄',
  '助詞「迄」を使うとき',
  '[
    "17時迄に送る。",
    "終わる迄待つ。",
    "これ迄の結果を見る。"
  ]',
  '[
    "17時までに送る。",
    "終わるまで待つ。"
  ]',
  'まで',
  '「迄」は、「まで」と書く。',
  '[{"surface_form":"迄"}]',
  '1-12', '迄',
  'まで',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '様',
  '姓か名のどちらか 1 語の固有名詞の後ろに続く接尾語「様」を使うとき(「お客様」「同様」は当たらない)',
  '["秦様にお送りします。"]',
  '[
    "お客様にお送りします。",
    "同様の案内をする。",
    "秦さまにお送りします。"
  ]',
  'さま',
  '人の名前に付く「様」は、「さま」と書く。',
  '[{"pos":"名詞","pos_detail_1":"固有名詞"},{"surface_form":"様","pos_detail_1":"接尾"}]',
  '1-12', '人の名前に付く「様」',
  'さま',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '様',
  '姓と名の 2 語の固有名詞の後ろに続く接尾語「様」を使うとき(「お客様」「同様」は当たらない)',
  '[
    "山田太郎様へ送る。",
    "田中花子様に連絡する。"
  ]',
  '[
    "お客様にお送りします。",
    "同様の案内をする。",
    "山田太郎さまへ送る。"
  ]',
  'さま',
  '人の名前に付く「様」は、「さま」と書く。',
  '[{"pos":"名詞","pos_detail_1":"固有名詞"},{"pos":"名詞","pos_detail_1":"固有名詞"},{"surface_form":"様","pos_detail_1":"接尾"}]',
  '1-12', '人の名前に付く「様」',
  'さま',
  'かなにする', NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '本丸',
  '名詞「本丸」を使うとき(城の本丸も当たる)',
  '[
    "ここが本丸だ。",
    "本丸の変更を先に直す。"
  ]',
  '[
    "ここが一番大事な点だ。",
    "城の天守を見る。"
  ]',
  '一番大事な点、一番影響の大きい、中心の処理(指している物で選ぶ)',
  '「本丸」は使わず、指している物で言葉を選ぶ。「一番大事な点」(話の中で大事な点)、「一番影響の大きい」(先に直す変更)、「中心の処理」(プログラムの中心)。',
  '[{"surface_form":"本丸"}]',
  '1-13', '本丸',
  '一番大事な点、一番影響の大きい、中心の処理(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"話の中で大事な点","use":"一番大事な点","before":"ここが本丸だ。","after":"ここが一番大事な点だ。"},
    {"thing":"先に直す変更","use":"一番影響の大きい","before":"本丸の変更を先に直す。","after":"一番影響の大きい変更を先に直す。"},
    {"thing":"プログラムの中心","use":"中心の処理","before":"本丸のコードを読む。","after":"中心の処理のコードを読む。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '目玉',
  '名詞「目玉」を使うとき(「目玉焼き」は 1 語で分かれるので当たらない)',
  '[
    "今回の目玉を決める。",
    "目玉の変更を伝える。"
  ]',
  '[
    "今回の主な変更点を決める。",
    "目玉焼きを作る。"
  ]',
  '主な変更点、一番の特徴、一番大きな(指している物で選ぶ)',
  '「目玉」は使わず、指している物で言葉を選ぶ。「主な変更点」(更新の知らせの中身)、「一番の特徴」(製品やアプリの売り)、「一番大きな」(変更の前に付くとき)。',
  '[{"surface_form":"目玉"}]',
  '1-13', '目玉',
  '主な変更点、一番の特徴、一番大きな(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"更新の知らせの中身","use":"主な変更点","before":"今回の目玉を決める。","after":"今回の主な変更点を決める。"},
    {"thing":"製品やアプリの売り","use":"一番の特徴","before":"このアプリの目玉は検索だ。","after":"このアプリの一番の特徴は検索だ。"},
    {"thing":"変更の前に付くとき","use":"一番大きな","before":"目玉の変更を伝える。","after":"一番大きな変更を伝える。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '肝',
  '名詞「肝」を使うとき(「肝心」「肝臓」は 1 語で分かれるので当たらない)',
  '[
    "ここが肝になる。",
    "手順の肝を書く。"
  ]',
  '[
    "ここが重要な点になる。",
    "肝心な点を書く。",
    "肝臓を調べる。"
  ]',
  '重要な点、必ず守ること、結果を決める(指している物で選ぶ)',
  '「肝」は使わず、指している物で言葉を選ぶ。「重要な点」(話の中で大事な点)、「必ず守ること」(手順の中で外せないこと)、「結果を決める」(成功か失敗かを決めるもの)。',
  '[{"surface_form":"肝"}]',
  '1-13', '肝',
  '重要な点、必ず守ること、結果を決める(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"話の中で大事な点","use":"重要な点","before":"ここが肝になる。","after":"ここが重要な点になる。"},
    {"thing":"手順の中で外せないこと","use":"必ず守ること","before":"手順の肝を書く。","after":"手順で必ず守ることを書く。"},
    {"thing":"成功か失敗かを決めるもの","use":"結果を決める","before":"設計の肝は順番だ。","after":"設計の結果を決めるのは順番だ。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '導出',
  '名詞「導出」を使うとき',
  '[
    "値を導出する。",
    "導出の手順を書く。"
  ]',
  '[
    "値を計算する。",
    "値を求める手順を書く。"
  ]',
  '計算する、求める(指している物で選ぶ)',
  '「導出」は使わず、指している物で言葉を選ぶ。「計算する」(数や金額)、「求める」(答えや条件)。',
  '[{"surface_form":"導出"}]',
  '1-13', '導出',
  '計算する、求める(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"数や金額","use":"計算する","before":"合計を導出する。","after":"合計を計算する。"},
    {"thing":"答えや条件","use":"求める","before":"条件に合う組を導出する。","after":"条件に合う組を求める。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '表出',
  '名詞「表出」を使うとき',
  '[
    "問題が表出する。",
    "表出した不具合を直す。"
  ]',
  '[
    "問題が見つかる。",
    "表に出た不具合を直す。"
  ]',
  '見つかる、表に出る(指している物で選ぶ)',
  '「表出」は使わず、指している物で言葉を選ぶ。「見つかる」(不具合や問題)、「表に出る」(隠れていた物)。',
  '[{"surface_form":"表出"}]',
  '1-13', '表出',
  '見つかる、表に出る(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"不具合や問題","use":"見つかる","before":"テストで問題が表出する。","after":"テストで問題が見つかる。"},
    {"thing":"隠れていた物","use":"表に出る","before":"古い設定の影響が表出する。","after":"古い設定の影響が表に出る。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '退行',
  '名詞「退行」を使うとき',
  '[
    "退行が起きた。",
    "退行を防ぐ。"
  ]',
  '[
    "以前動いていたものが動かなくなった。",
    "動かなくなることを防ぐ。"
  ]',
  '動かなくなる、遅くなる、表示が崩れる(指している物で選ぶ)',
  '「退行」は使わず、指している物で言葉を選ぶ。「動かなくなる」(動いていたものが壊れたこと)、「遅くなる」(前より遅くなったこと)、「表示が崩れる」(画面の表示が前と変わったこと)。',
  '[{"surface_form":"退行"}]',
  '1-13', '退行',
  '動かなくなる、遅くなる、表示が崩れる(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"動いていたものが壊れたこと","use":"動かなくなる","before":"変更のあとに退行が起きた。","after":"変更のあとに、前は動いていた検索が動かなくなった。"},
    {"thing":"前より遅くなったこと","use":"遅くなる","before":"速さの退行を見つける。","after":"前より遅くなった処理を見つける。"},
    {"thing":"画面の表示が前と変わったこと","use":"表示が崩れる","before":"見た目の退行を調べる。","after":"前と比べて表示が崩れた画面を調べる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '帰結',
  '名詞「帰結」を使うとき',
  '[
    "この変更が帰結する。",
    "帰結を確かめる。"
  ]',
  '[
    "この変更の結果を確かめる。",
    "結果を確かめる。"
  ]',
  '結果、結論、つながる(指している物で選ぶ)',
  '「帰結」は使わず、指している物で言葉を選ぶ。「結果」(起きたこと)、「結論」(考えて出した答え)、「つながる」(動詞で使うとき)。',
  '[{"surface_form":"帰結"}]',
  '1-13', '帰結',
  '結果、結論、つながる(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"起きたこと","use":"結果","before":"変更の帰結を確かめる。","after":"変更の結果を確かめる。"},
    {"thing":"考えて出した答え","use":"結論","before":"議論の帰結を書く。","after":"議論の結論を書く。"},
    {"thing":"動詞で使うとき","use":"つながる","before":"この変更は停止に帰結する。","after":"この変更は停止につながる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '所与',
  '名詞「所与」を使うとき',
  '[
    "所与の条件で動かす。",
    "所与の値を使う。"
  ]',
  '[
    "決まっている条件で動かす。",
    "前提の値を使う。"
  ]',
  '決まっている、前提の(指している物で選ぶ)',
  '「所与」は使わず、指している物で言葉を選ぶ。「決まっている」(変えられない値)、「前提の」(話を始める前の条件)。',
  '[{"surface_form":"所与"}]',
  '1-13', '所与',
  '決まっている、前提の(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"変えられない値","use":"決まっている","before":"所与の値を使う。","after":"決まっている値を使う。"},
    {"thing":"話を始める前の条件","use":"前提の","before":"所与の条件で動かす。","after":"前提の条件で動かす。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '毀損',
  '名詞「毀損」を使うとき',
  '[
    "信用を毀損する。",
    "品質の毀損を防ぐ。"
  ]',
  '[
    "信用を損なう。",
    "品質が下がることを防ぐ。"
  ]',
  '損なう、下げる(指している物で選ぶ)',
  '「毀損」は使わず、指している物で言葉を選ぶ。「損なう」(信用や価値)、「下げる」(品質や速さ)。',
  '[{"surface_form":"毀損"}]',
  '1-13', '毀損',
  '損なう、下げる(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"信用や価値","use":"損なう","before":"信用を毀損する。","after":"信用を損なう。"},
    {"thing":"品質や速さ","use":"下げる","before":"品質の毀損を防ぐ。","after":"品質を下げる変更を防ぐ。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '正本',
  'どの文でも使わない',
  '[
    "正本は蓄積簿である。",
    "正本を直してから写す。"
  ]',
  '[
    "元データは蓄積簿である。",
    "元のファイルを直してから写す。",
    "元の置き場所は agent-home である。",
    "正しい本を選ぶ。"
  ]',
  '元データ、元のファイル、元の置き場所(指している物で選ぶ)',
  '「正本」は使わず、指している物で言葉を選ぶ。「元データ」(データ)、「元のファイル」(ファイルや文書)、「元の置き場所」(リポジトリやフォルダ)。',
  '[{"surface_form":"正本"}]',
  '1-13', '正本', '元データ、元のファイル、元の置き場所(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"データ","use":"元データ","before":"正本は蓄積簿である。","after":"元データは蓄積簿である。"},
    {"thing":"ファイルや文書","use":"元のファイル","before":"正本を直してから写す。","after":"元のファイルを直してから写す。"},
    {"thing":"リポジトリやフォルダ","use":"元の置き場所","before":"正本のリポジトリに戻す。","after":"元の置き場所のリポジトリに戻す。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '適切に',
  '「適切」に「に」が続くとき',
  '[
    "適切に設定する。",
    "保存の前に、適切に確かめる。"
  ]',
  '[
    "タイムアウトを 30 秒に設定する。",
    "保存の前に、名前の欄を確かめる。"
  ]',
  '何を、どうするか',
  '「適切に」の代わりに、何を、どうするのかを書く。',
  '[{"surface_form":"適切"},{"surface_form":"に"}]',
  '1-14', '適切に',
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '効果的に',
  '「効果」「的」「に」が続くとき',
  '[
    "効果的に使う。",
    "効果的に確かめる。"
  ]',
  '[
    "効果が出るように使う。",
    "全件を確かめる。"
  ]',
  '何を、どうするか',
  '「効果的に」の代わりに、何を、どうするのかを書く。',
  '[{"surface_form":"効果"},{"surface_form":"的"},{"surface_form":"に"}]',
  '1-14', '効果的に',
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '様々な',
  '「様々」を使うとき',
  '[
    "様々な値を扱う。",
    "様々な場合を試す。"
  ]',
  '[
    "3 種類の値を扱う。",
    "3 つの場合を試す。"
  ]',
  '何を、どうするか',
  '「様々な」の代わりに、種類や数を書く。',
  '[{"surface_form":"様々"}]',
  '1-14', '様々な',
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '柔軟に',
  '「柔軟」に「に」が続くとき',
  '[
    "柔軟に対応する。",
    "柔軟に変える。"
  ]',
  '[
    "条件ごとに対応を変える。",
    "値を 1 つ変える。"
  ]',
  '何を、どうするか',
  '「柔軟に」の代わりに、何を、どうするのかを書く。',
  '[{"surface_form":"柔軟"},{"surface_form":"に"}]',
  '1-14', '柔軟に',
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  'しっかり',
  '副詞「しっかり」を使うとき',
  '[
    "しっかり確かめる。",
    "しっかり保存する。"
  ]',
  '[
    "全件を確かめる。",
    "ファイルに保存する。"
  ]',
  '何を、どうするか',
  '「しっかり」の代わりに、何を、どうするのかを書く。',
  '[{"surface_form":"しっかり"}]',
  '1-14', 'しっかり',
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  'ことができる',
  '「こと」「が」「できる」が続くとき',
  '[
    "ここで保存することができます。",
    "読むことができる。"
  ]',
  '[
    "ここで保存できます。",
    "仕事ができる人を探す。"
  ]',
  '〜できる',
  '「〜ことができる」は、「〜できる」と書く。',
  '[{"surface_form":"こと"},{"surface_form":"が"},{"basic_form":"できる"}]',
  '1-16', '〜ことができる',
  '〜できる'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'において',
  '助詞「において」を使うとき',
  '[
    "画面において表示する。",
    "この場面において確かめる。"
  ]',
  '[
    "画面で表示する。",
    "この場面で確かめる。"
  ]',
  'で、に、の点で(指している物で選ぶ)',
  '「において」は使わず、指している物で言葉を選ぶ。「で」(場所や場面)、「に」(年や時期)、「の点で」(比べる点)。',
  '[{"surface_form":"において"}]',
  '1-16', 'において',
  'で、に、の点で(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"場所や場面","use":"で","before":"画面において表示する。","after":"画面で表示する。"},
    {"thing":"年や時期","use":"に","before":"夏において売れる。","after":"夏に売れる。"},
    {"thing":"比べる点","use":"の点で","before":"速さにおいて優れる。","after":"速さの点で優れる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'において',
  '「において始める」のように、「に」「おい」「て」の 3 つの単語に分かれるとき',
  '["2027 年において始める。"]',
  '["2027 年に始める。"]',
  'で、に、の点で(指している物で選ぶ)',
  '「において」は使わず、指している物で言葉を選ぶ。「で」(場所や場面)、「に」(年や時期)、「の点で」(比べる点)。',
  '[{"surface_form":"に"},{"surface_form":"おい"},{"surface_form":"て"}]',
  '1-16', 'において',
  'で、に、の点で(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"場所や場面","use":"で","before":"画面において表示する。","after":"画面で表示する。"},
    {"thing":"年や時期","use":"に","before":"夏において売れる。","after":"夏に売れる。"},
    {"thing":"比べる点","use":"の点で","before":"速さにおいて優れる。","after":"速さの点で優れる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'に関して',
  '助詞「に関して」を使うとき',
  '[
    "これに関して説明する。",
    "この件に関して確かめる。"
  ]',
  '[
    "これについて説明する。",
    "この件について確かめる。"
  ]',
  'について、の、には(指している物で選ぶ)',
  '「に関して」は使わず、指している物で言葉を選ぶ。「について」(説明や相談の話題)、「の」(名詞の前)、「には」(決まりを当てはめる相手)。',
  '[{"surface_form":"に関して"}]',
  '1-16', 'に関して',
  'について、の、には(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"説明や相談の話題","use":"について","before":"この件に関して説明する。","after":"この件について説明する。"},
    {"thing":"名詞の前","use":"の","before":"契約に関しての書類を送る。","after":"契約の書類を送る。"},
    {"thing":"決まりを当てはめる相手","use":"には","before":"返品に関しては、別の決まりを使う。","after":"返品には、別の決まりを使う。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  'ということ',
  '「という」「こと」に「を」「が」「は」「に」が続くとき',
  '[
    "変わるということを確かめる。",
    "動くということが分かる。"
  ]',
  '[
    "変わることを確かめる。",
    "そういうことだ。"
  ]',
  '「という」を除いた形',
  '「〜ということを」は、「という」を除いた「〜ことを」の形で書く。',
  '[{"surface_form":"という"},{"surface_form":"こと"},{"surface_form":["を","が","は","に"],"pos":"助詞"}]',
  '1-16', '〜ということを、〜ということが、〜ということは、〜ということに',
  '「という」を除いた形'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  'という形で',
  '「という」「形」「で」が続くとき',
  '[
    "確認するという形で進める。",
    "別に出すという形で渡す。"
  ]',
  '[
    "確認して進める。",
    "別に出して渡す。"
  ]',
  '〜して、〜で',
  '「という形で」は、「〜して」「〜で」の形で書く。',
  '[{"surface_form":"という"},{"surface_form":"形"},{"surface_form":"で"}]',
  '1-16', 'という形で',
  '〜して、〜で'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '役',
  '単独の名詞の「役」(値や部品の使いみちを指す)。確かめ役のような接尾の「役」と、役割、役目、主役、役所、役立つ、役に立つのような別の語は止めない',
  '[
    "部品の役ごとに分ける。",
    "主の色の役を決める。",
    "役のキーを持つ。",
    "役が 3 つある。"
  ]',
  '[
    "手順の進め方の値を渡す。",
    "確かめ役が返す。",
    "役割を決める。",
    "役目を終える。",
    "主役は部品だ。",
    "この表は役に立つ。",
    "役所に行く。",
    "新人にこの仕事は役不足だ。",
    "三役がそろう。"
  ]',
  '値の使いみち、部品の使いみち、役職、利用者の役割(指している物で選ぶ)',
  '「役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(値)、「部品の使いみち」(部品)、「役職」(承認する人)、「利用者の役割」(ログインの権限)。',
  '[{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"値","use":"値の使いみち","before":"主の色の役を決める。","after":"主の色の値の使いみちを決める。"},
    {"thing":"部品","use":"部品の使いみち","before":"部品の役ごとに分ける。","after":"部品の使いみちごとに分ける。"},
    {"thing":"承認する人","use":"役職","before":"承認する人の役を書く。","after":"承認する人の役職を書く。"},
    {"thing":"ログインの権限","use":"利用者の役割","before":"ログインする役を選ぶ。","after":"ログインする利用者の役割を選ぶ。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '進め役',
  '名詞「進め役」を使うとき(人にも手順のスクリプトにも当たる)',
  '[
    "進め役の決まりに従う。",
    "進め役の決まりを読む。",
    "進め役のスクリプトを流す。"
  ]',
  '[
    "進行の担当者に、残りの件数を報告する。",
    "手順を進めるスクリプトを実行する。"
  ]',
  '進行の担当者、手順を進めるスクリプト(指している物で選ぶ)',
  '「進め役」は使わず、指している物で言葉を選ぶ。「進行の担当者」(作業を割り振る人か AI)、「手順を進めるスクリプト」(次の手順を決めて動かすプログラム)。',
  '[{"surface_form":"進め"},{"surface_form":"役"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"作業を割り振る人か AI","use":"進行の担当者","before":"進め役に、終わった件数を伝える。","after":"進行の担当者に、終わった件数を伝える。"},
    {"thing":"次の手順を決めて動かすプログラム","use":"手順を進めるスクリプト","before":"進め役が、次の step を出す。","after":"手順を進めるスクリプトが、次の step を出す。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '当てる場所',
  '「当てる場所」と書くとき(何に何を当てるかが分からない)',
  '["規則の当てる場所を決める。"]',
  '[
    "石を当てる前に場所を決める。",
    "集まる場所を決める。"
  ]',
  '決まりの対象、使う部品(指している物で選ぶ)',
  '「当てる場所」は使わず、指している物で言葉を選ぶ。「決まりの対象」(決まりを使う文書や画面)、「使う部品」(色や大きさを使う部品)。',
  '[{"basic_form":"当てる"},{"surface_form":"場所"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"決まりを使う文書や画面","use":"決まりの対象","before":"規則の当てる場所を決める。","after":"決まりの対象を決める。"},
    {"thing":"色や大きさを使う部品","use":"使う部品","before":"主の色を当てる場所を決める。","after":"主の色を使う部品を決める。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '値の役',
  '「値の役」と書くとき',
  '["値の役を決める。"]',
  '[
    "値の使いみちを決める。",
    "値の名前を決める。"
  ]',
  '値の使いみち、値の意味(指している物で選ぶ)',
  '「値の役」は使わず、指している物で言葉を選ぶ。「値の使いみち」(何に使う値か)、「値の意味」(何を表す値か)。',
  '[{"surface_form":"値"},{"surface_form":"の"},{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"何に使う値か","use":"値の使いみち","before":"値の役を決める。","after":"値の使いみちを決める。"},
    {"thing":"何を表す値か","use":"値の意味","before":"値の役を表に書く。","after":"値の意味を表に書く。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '部品の役',
  '「部品の役」と書くとき',
  '["部品の役を決める。"]',
  '[
    "部品の使いみちを決める。",
    "部品の名前を決める。"
  ]',
  '部品の使いみち、部品が行う処理(指している物で選ぶ)',
  '「部品の役」は使わず、指している物で言葉を選ぶ。「部品の使いみち」(何に使う部品か)、「部品が行う処理」(部品が行う処理)。',
  '[{"surface_form":"部品"},{"surface_form":"の"},{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"何に使う部品か","use":"部品の使いみち","before":"部品の役を決める。","after":"部品の使いみちを決める。"},
    {"thing":"部品が行う処理","use":"部品が行う処理","before":"部品の役を分ける。","after":"部品が行う処理を分ける。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '役の名前',
  '「役の名前」と書くとき(値や部品の使いみちの名前を指す)',
  '["役の名前を決める。"]',
  '[
    "役割の名前を決める。",
    "確かめ役の名前を決める。"
  ]',
  '値の使いみちの名前、部品の使いみちの名前、役職の名前、利用者の役割の名前(指している物で選ぶ)',
  '「役の名前」は使わず、指している物で言葉を選ぶ。「値の使いみちの名前」(値)、「部品の使いみちの名前」(部品)、「役職の名前」(承認する人)、「利用者の役割の名前」(ログインの権限)。',
  '[{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"},{"surface_form":"の"},{"surface_form":"名前"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"値","use":"値の使いみちの名前","before":"色の役の名前を決める。","after":"色の値の使いみちの名前を決める。"},
    {"thing":"部品","use":"部品の使いみちの名前","before":"ボタンの役の名前を決める。","after":"ボタンの部品の使いみちの名前を決める。"},
    {"thing":"承認する人","use":"役職の名前","before":"承認する人の役の名前を書く。","after":"承認する人の役職の名前を書く。"},
    {"thing":"ログインの権限","use":"利用者の役割の名前","before":"ログインの役の名前を選ぶ。","after":"ログインする利用者の役割の名前を選ぶ。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '役のキー',
  '「役のキー」と書くとき(値や部品の使いみちのキーを指す)',
  '["役のキーを決める。"]',
  '[
    "役割のキーを決める。",
    "確かめ役のキーを決める。"
  ]',
  '値の使いみちのキー、部品の使いみちのキー(指している物で選ぶ)',
  '「役のキー」は使わず、指している物で言葉を選ぶ。「値の使いみちのキー」(値)、「部品の使いみちのキー」(部品)。',
  '[{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"},{"surface_form":"の"},{"surface_form":"キー"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"値","use":"値の使いみちのキー","before":"色の役のキーを決める。","after":"色の値の使いみちのキーを決める。"},
    {"thing":"部品","use":"部品の使いみちのキー","before":"ボタンの役のキーを決める。","after":"ボタンの部品の使いみちのキーを決める。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '当たり方',
  '「当たり方」と書くとき(動詞「当たる」と名詞「当たり」のどちらの形も指す)',
  '[
    "レビューの当たり方を測る。",
    "くじの当たり方を調べる。"
  ]',
  '[
    "レビューの改善が効くかを計測する。",
    "当たり前の手順を書く。"
  ]',
  '何を、どう計測するか',
  '「当たり方」の代わりに、何を、どう計測するのかを書く。',
  '[{"surface_form":"当たり"},{"surface_form":"方","pos_detail_1":"接尾"}]',
  '1-14', '当たり方',
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '照合者',
  '名詞「照合者」を使うとき(「照合」と接尾の「者」の並びで指す)',
  '[
    "照合者 2 人に照合させる。",
    "照合者が指摘を出す。"
  ]',
  '[
    "レビュアー 2 人が突き合わせる。",
    "突き合わせた者が指摘を出す。"
  ]',
  'レビュアー、比べる担当者、比べるスクリプト(指している物で選ぶ)',
  '「照合者」は使わず、指している物で言葉を選ぶ。「レビュアー」(指摘を出す AI か人)、「比べる担当者」(一覧や文書を比べる人)、「比べるスクリプト」(一覧や文書を比べるプログラム)。',
  '[{"surface_form":"照合"},{"surface_form":"者","pos_detail_1":"接尾"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"指摘を出す AI か人","use":"レビュアー","before":"照合者が指摘を出す。","after":"レビュアーが指摘を出す。"},
    {"thing":"一覧や文書を比べる人","use":"比べる担当者","before":"照合者が 2 つの一覧を見る。","after":"比べる担当者が 2 つの一覧を見る。"},
    {"thing":"一覧や文書を比べるプログラム","use":"比べるスクリプト","before":"照合者をコマンドで動かす。","after":"比べるスクリプトをコマンドで動かす。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '照合',
  '名詞「照合」と、「照合する」の形で、規約集や文書を突き合わせる動作を指す',
  '[
    "文書を規約集と照合する。",
    "照合の指摘を直す。"
  ]',
  '[
    "文書を規約集と突き合わせる。",
    "突き合わせの指摘を直す。"
  ]',
  '突き合わせる、合うかを確かめる(指している物で選ぶ)',
  '「照合」は使わず、指している物で言葉を選ぶ。「突き合わせる」(2 つの一覧や文書)、「合うかを確かめる」(値と決まり)。',
  '[{"surface_form":"照合"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"2 つの一覧や文書","use":"突き合わせる","before":"文書を規約集と照合する。","after":"文書を規約集と突き合わせる。"},
    {"thing":"値と決まり","use":"合うかを確かめる","before":"入力の値を、形と照合する。","after":"入力の値が、形に合うかを確かめる。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '指紋',
  'ファイル、文、指摘、関数の中身から計算した英数字の列を、「指紋」と呼ぶとき',
  '[
    "関数の指紋を DB に登録する。",
    "前の指紋と比べる。"
  ]',
  '[
    "前の回と今の回の、指摘の識別コードを比べる。",
    "ファイルのハッシュ値が、前の回と変わったかを調べる。",
    "指紋認証で開く。"
  ]',
  '識別コード、ハッシュ値(指している物で選ぶ)',
  '「指紋」は使わず、指している物で言葉を選ぶ。「識別コード」(前の回と同じ物かを見分ける文字の列)、「ハッシュ値」(中身が変わったかを調べる文字の列)。',
  '[{"basic_form":"指紋"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"前の回と同じ物かを見分ける文字の列","use":"識別コード","before":"指摘の指紋で、前の回と同じ物を見つける。","after":"指摘の識別コードで、前の回と同じ物を見つける。"},
    {"thing":"中身が変わったかを調べる文字の列","use":"ハッシュ値","before":"関数の指紋を DB に残す。","after":"関数のハッシュ値を DB に残す。"}
  ]'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  '枝',
  'git のブランチ、条件で分かれる処理、UNION ALL でつなぐ SELECT 文、図の項目を、「枝」と呼ぶとき',
  '[
    "枝に変更をコミットする。",
    "別の枝で作業する。",
    "ビューの枝を 1 つずつ実行する。"
  ]',
  '[
    "ブランチに変更をコミットする。",
    "ビューの SELECT 文を 1 つずつ実行する。",
    "枝番を付ける。",
    "木の枝を切る。"
  ]',
  'ブランチ、分岐、SELECT 文、図の項目(指している物で選ぶ)',
  '「枝」は使わず、指している物で言葉を選ぶ。「ブランチ」(git で変更を分けて進める単位)、「分岐」(条件で分かれる処理)、「SELECT 文」(UNION ALL でつなぐ SQL)、「図の項目」(図の中の 1 つずつ)。',
  '[{"basic_form":"枝"}]',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"git で変更を分けて進める単位","use":"ブランチ","before":"枝に変更をコミットする。","after":"ブランチに変更をコミットする。"},
    {"thing":"条件で分かれる処理","use":"分岐","before":"条件の枝ごとに、テストを書く。","after":"条件の分岐ごとに、テストを書く。"},
    {"thing":"UNION ALL でつなぐ SQL","use":"SELECT 文","before":"ビューの枝を 1 つ減らす。","after":"ビューの SELECT 文を 1 つ減らす。"},
    {"thing":"図の中の 1 つずつ","use":"図の項目","before":"図の枝に、番号を付ける。","after":"図の項目に、番号を付ける。"}
  ]'
);

-- 言い回し
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'dash',
  '文をつなぐダッシュ(―、—)',
  '["朝がおすすめです──葉が乾くからです。"]',
  '[
    "朝がおすすめです。葉が早く乾くからです。",
    "#### ── 手順の情報 ──"
  ]',
  '(?<=[^\s—―─|#*-][ 　]?)(?:—|――|──|―)+(?=[ 　]?[^\s—―─|])',
  '「ので」「ただし」「たとえば」のように、前と後ろをつなぐ言葉で書く',
  'AI がよく使う言い回し(文をつなぐダッシュ(―、—))を直す。「ので」「ただし」「たとえば」のように、前と後ろをつなぐ言葉で書く。',
  '1-18', '文をつなぐダッシュ(―、—)',
  '「ので」「ただし」「たとえば」のように、前と後ろをつなぐ言葉で書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'metaphorical-verb',
  '刺さる、地続き、一撃で、仕込む、寄り添う',
  '["虫を一撃で退治できます。"]',
  '["虫をピンセットで取りました。"]',
  '刺さ[らりるっ]|地続き|一撃で|仕込[みむ]|拾ってくれ|(?:背中を)押してくれ|寄り添[いうっ]',
  '起きたことを、普通の動詞で書く',
  'AI がよく使う言い回し(刺さる、地続き、一撃で、仕込む、寄り添う)を直す。起きたことを、普通の動詞で書く。',
  '1-18', '刺さる、地続き、一撃で、仕込む、寄り添う',
  '起きたことを、普通の動詞で書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'exaggerated-adverb',
  '劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて',
  '["収穫量が劇的に増えました。"]',
  '["収穫が5個から12個に増えました。"]',
  '驚くほど|一気に|劇的に|目に見えて|格段に|飛躍的に',
  '数で書くか、「かなり」「大きく」と書く',
  'AI がよく使う言い回し(劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて)を直す。数で書くか、「かなり」「大きく」と書く。',
  '1-18', '劇的に、飛躍的に、格段に、驚くほど、一気に、目に見えて',
  '数で書くか、「かなり」「大きく」と書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'metaphorical-noun',
  '武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる',
  '["このノートは菜園づくりの相棒です。"]',
  '["このノートに水やりの時刻を書いています。"]',
  '武器(?=に|と|で|です|になる)|相棒|近道|橋渡し|羅針盤|起爆剤|(?:強固|強力)な土台|土台と(?:なる|なり|なって)',
  'アプリ、手順書のように、実物の種類で呼ぶ',
  'AI がよく使う言い回し(武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる)を直す。アプリ、手順書のように、実物の種類で呼ぶ。',
  '1-18', '武器になる、相棒、近道、橋渡し、羅針盤、起爆剤、土台となる',
  'アプリ、手順書のように、実物の種類で呼ぶ'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'personification',
  '静かに失敗する、黙って止まる、ひっそり',
  '["水やりタイマーが静かに止まります。"]',
  '[
    "水やりタイマーが通知を出さずに止まります。",
    "形の違う項目を黙って落とさないために、件数を数える。"
  ]',
  '静かに(?:壊|落|失敗|止|消|死)|黙って(?:落(?!とさない)|失敗|止|消)|ひっそり',
  '何が起きないのかを書く(例: 知らせを出さずに止まる)',
  'AI がよく使う言い回し(静かに失敗する、黙って止まる、ひっそり)を直す。何が起きないのかを書く(例: 知らせを出さずに止まる)。',
  '1-18', '静かに失敗する、黙って止まる、ひっそり',
  '何が起きないのかを書く(例: 知らせを出さずに止まる)'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'dramatic-noun',
  '〜の正体は、〜の本質は、王道、生命線、真骨頂',
  '["枯れる原因の正体は水でした。"]',
  '["枯れた原因は水のやりすぎでした。"]',
  'の正体(?:は|です|でし)|の本質は|王道|生命線|真骨頂',
  '行動か、例か、数で書く',
  'AI がよく使う言い回し(〜の正体は、〜の本質は、王道、生命線、真骨頂)を直す。行動か、例か、数で書く。',
  '1-18', '〜の正体は、〜の本質は、王道、生命線、真骨頂',
  '行動か、例か、数で書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'pointing-assertion',
  'これが〜です。、それこそが〜です。',
  '["これが失敗しない水やりの形です。"]',
  '["この方法で水をやると、土が乾きにくくなりました。"]',
  '(?:これ|それ|ここ)(?:が|こそ|こそが)[^。、]{1,20}(?:です|なのです)。',
  '前の文につなげるか、文ごと消す',
  'AI がよく使う言い回し(これが〜です。、それこそが〜です。)を直す。前の文につなげるか、文ごと消す。',
  '1-18', 'これが〜です。、それこそが〜です。',
  '前の文につなげるか、文ごと消す'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'just-promise',
  '〜するだけで〜できる',
  '["支柱を立てるだけで倒れなくなります。"]',
  '[
    "支柱を立てたら、風の強い日も倒れませんでした。",
    "キーボードだけで開閉できる。",
    "数字だけでできた名前を除く。",
    "1 行の文だけで材料の一覧がないため、数え直しはできません。"
  ]',
  '(?<=[うくぐすつぬぶむるた])だけで(?!は|でき[たて])[^。、\n]{0,20}(?:でき(?!な|ません)|なくな|済み|済む|変わ|十分|直り|直る)',
  '行った操作と、その結果を書く',
  'AI がよく使う言い回し(〜するだけで〜できる)を直す。行った操作と、その結果を書く。',
  '1-18', '〜するだけで〜できる',
  '行った操作と、その結果を書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'repeated-ending',
  '〜ということです。、〜わけです。、〜と言えるでしょう。',
  '["毎日見る習慣が大切と言えるでしょう。"]',
  '["毎朝、葉の裏まで見ています。"]',
  'ということです。|わけです。|と言えるでしょう。|といえるでしょう。|と言っても過言では|のが(?:嬉しい|魅力的な)ところです',
  '文ごと消すか、言い切る',
  'AI がよく使う言い回し(〜ということです。、〜わけです。、〜と言えるでしょう。)を直す。文ごと消すか、言い切る。',
  '1-18', '〜ということです。、〜わけです。、〜と言えるでしょう。',
  '文ごと消すか、言い切る'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'formulaic-intro',
  '〜についてご紹介します、見ていきましょう、深掘りし',
  '["今回はトマトの育て方についてご紹介します。"]',
  '["5月にトマトの苗を2本植えました。"]',
  'について(?:ご紹介|解説|説明)(?:し|いた)|(?:見|み)ていきましょう|深掘りし',
  '前置きを消して、本題から書く',
  'AI がよく使う言い回し(〜についてご紹介します、見ていきましょう、深掘りし)を直す。前置きを消して、本題から書く。',
  '1-18', '〜についてご紹介します、見ていきましょう、深掘りし',
  '前置きを消して、本題から書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'importance-intro',
  '大切なのは、重要なのは、肝心なのは',
  '["夏に大事なのは風通しです。"]',
  '["夏は鉢の間を20cmあけます。"]',
  '(?:大切|大事|重要|肝心)なのは',
  '前置きを消して、大事な中身から書く',
  'AI がよく使う言い回し(大切なのは、重要なのは、肝心なのは)を直す。前置きを消して、大事な中身から書く。',
  '1-18', '大切なのは、重要なのは、肝心なのは',
  '前置きを消して、大事な中身から書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'utilize',
  '〜を活用',
  '["空き容器を活用します。"]',
  '["空き容器を使います。"]',
  'を活用',
  '使う、をもとに、生かす(指している物で選ぶ)',
  '「〜を活用」は使わず、指している物で言葉を選ぶ。「使う」(ツールや物)、「をもとに」(情報や結果)、「生かす」(経験や特徴)。',
  '1-18', '〜を活用',
  '使う、をもとに、生かす(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"ツールや物","use":"使う","before":"空き容器を活用する。","after":"空き容器を使う。"},
    {"thing":"情報や結果","use":"をもとに","before":"前回の結果を活用して決める。","after":"前回の結果をもとに決める。"},
    {"thing":"経験や特徴","use":"生かす","before":"担当者の経験を活用する。","after":"担当者の経験を生かす。"}
  ]'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'affected-expression',
  '腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は',
  '["収穫の鍵は日当たりです。"]',
  '["収穫の量は日当たりで変わりました。"]',
  '腑に落ち|泣きどころ|方向感|下ごしらえ(?:が|を)整|(?:鍵|カギ)となり?(?:る|ます)|(?:成功|上達|収穫|改善|攻略)の(?:鍵|カギ)は',
  '納得、弱点、決まる(指している物で選ぶ)',
  '「腑に落ちる」「泣きどころ」「鍵となる」などは使わず、指している物で言葉を選ぶ。「納得」(分かったこと)、「弱点」(弱い所)、「決まる」(結果を左右すること)。',
  '1-18', '腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は',
  '納得、弱点、決まる(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"分かったこと","use":"納得","before":"説明を読んで、腑に落ちました。","after":"説明を読んで、納得しました。"},
    {"thing":"弱い所","use":"弱点","before":"この車の泣きどころは、燃費です。","after":"この車の弱点は、燃費です。"},
    {"thing":"結果を左右すること","use":"決まる","before":"収穫の鍵は日当たりです。","after":"収穫の量は、日当たりで決まります。"}
  ]'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'trailing-wave',
  '文の終わりの「〜」',
  '["収穫できました〜"]',
  '[
    "収穫できました！",
    "15 時〜"
  ]',
  '[ぁ-んァ-ヶー]〜[！!。]*$',
  '「。」で終える',
  'AI がよく使う言い回し(文の終わりの「〜」)を直す。「。」で終える。',
  '1-18', '文の終わりの「〜」',
  '「。」で終える'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'permission-phrase',
  '〜でも構いません、〜でも構わない',
  '["植木鉢でも構いません。"]',
  '["植木鉢でもOKです。"]',
  '構いません|構わない',
  'でもよい、で大丈夫です(指している物で選ぶ)',
  '「〜でも構いません」は使わず、指している物で言葉を選ぶ。「でもよい」(許すとき)、「で大丈夫です」(相手を安心させるとき)。',
  '1-18', '〜でも構いません、〜でも構わない',
  'でもよい、で大丈夫です(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"許すとき","use":"でもよい","before":"植木鉢でも構わない。","after":"植木鉢でもよい。"},
    {"thing":"相手を安心させるとき","use":"で大丈夫です","before":"植木鉢でも構いません。","after":"植木鉢で大丈夫です。"}
  ]'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'attitude-declaration',
  '正直に言うと、率直に言えば、忖度なし',
  '["正直に言うと、水やりは面倒です。"]',
  '["水やりは、雨の日に忘れやすくなります。"]',
  '正直に言[うえい]|率直に言|忖度なし',
  '宣言を消して、中身を書く',
  'AI がよく使う言い回し(正直に言うと、率直に言えば、忖度なし)を直す。宣言を消して、中身を書く。',
  '1-18', '正直に言うと、率直に言えば、忖度なし',
  '宣言を消して、中身を書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'negation-reveal',
  '〜ではありません。実は、〜だけではありません。',
  '["原因は日差しではありません。実は水でした。"]',
  '[
    "水をやりすぎて根が傷んでいました。",
    "いいえ、1 スキルだけではありません。"
  ]',
  '(?:わけ)?ではありません。(?:実は|本当は|それは|答えは)|わけではなく、|(?<!いいえ、[^。\n]{0,40})だけではありません。',
  '何が起きて、何に困るのかを、起きた順に書く',
  'AI がよく使う言い回し(〜ではありません。実は、〜だけではありません。)を直す。何が起きて、何に困るのかを、起きた順に書く。',
  '1-18', '〜ではありません。実は、〜だけではありません。',
  '何が起きて、何に困るのかを、起きた順に書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'nominalized-verb',
  '学びがある、気づきを得る',
  '["失敗から多くの学びがありました。"]',
  '[
    "失敗して、水の量を減らすことにしました。",
    "目で見ると気づきにくいずれを測る。"
  ]',
  '(?:学び|気づき)(?:が|を|は|も|の|に(?!く|行))',
  '「学んだこと」「気づいたこと」のように、動詞で書く',
  'AI がよく使う言い回し(学びがある、気づきを得る)を直す。「学んだこと」「気づいたこと」のように、動詞で書く。',
  '1-18', '学びがある、気づきを得る',
  '「学んだこと」「気づいたこと」のように、動詞で書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'slide-count',
  '次の枚、最後の枚',
  '["次の枚で説明します。"]',
  '["次のスライドで説明します。写真は2枚です。"]',
  '(?:次|前|この|最後|最初|各|全|残り)の?枚(?![数目])',
  'スライド、ページ(指している物で選ぶ)',
  '「次の枚」「最後の枚」は使わず、指している物で言葉を選ぶ。「スライド」(スライド)、「ページ」(紙や PDF)。',
  '1-18', '次の枚、最後の枚',
  'スライド、ページ(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"スライド","use":"スライド","before":"次の枚で説明します。","after":"次のスライドで説明します。"},
    {"thing":"紙や PDF","use":"ページ","before":"最後の枚に、署名の欄があります。","after":"最後のページに、署名の欄があります。"}
  ]'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'abstract-demonstrative',
  'この前提、その構造、この構図、その循環',
  '["この構図が菜園を楽しくします。"]',
  '["家族が交代で水をやるので、旅行にも行けます。"]',
  '(?:その|この)(?:前提|構造|構図|循環)(?:が|は|を|こそ|で|に|も)',
  '指している中身を、もう一度書く',
  'AI がよく使う言い回し(この前提、その構造、この構図、その循環)を直す。指している中身を、もう一度書く。',
  '1-18', 'この前提、その構造、この構図、その循環',
  '指している中身を、もう一度書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'unchanged-promise',
  '今の設定のまま使える',
  '["今の設定のまま使えます。"]',
  '["設定は変えなくて大丈夫です。"]',
  'の(?:設定|形|状態|やり方)のまま(?:使|お使い|続け)',
  '読む人がする操作を書く',
  'AI がよく使う言い回し(今の設定のまま使える)を直す。読む人がする操作を書く。',
  '1-18', '今の設定のまま使える',
  '読む人がする操作を書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'tendency',
  '〜しがちです、〜になりがちです',
  '["水やりは忘れがちです。"]',
  '["雨の翌日は水やりを忘れます。"]',
  '(?:に|し|なり|れ)?がちです',
  'どんなときに起きるかを書く',
  'AI がよく使う言い回し(〜しがちです、〜になりがちです)を直す。どんなときに起きるかを書く。',
  '1-18', '〜しがちです、〜になりがちです',
  'どんなときに起きるかを書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'translated-predicate',
  '〜を可能にします、〜をもたらします、〜を実現します、〜を示しています',
  '["この鉢は長い収穫を可能にします。"]',
  '["この鉢に植えると、10月まで収穫できました。"]',
  'を可能にします|をもたらします|を実現します|を示しています',
  '人か動作を主語にした文で書く',
  'AI がよく使う言い回し(〜を可能にします、〜をもたらします、〜を実現します、〜を示しています)を直す。人か動作を主語にした文で書く。',
  '1-18', '〜を可能にします、〜をもたらします、〜を実現します、〜を示しています',
  '人か動作を主語にした文で書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'unneeded-reassurance',
  '一切〜しません、勝手には〜しません',
  '["アプリが勝手には変更しません。"]',
  '["変更の前に確認の画面が出ます。"]',
  '(?:一切|勝手には|外部には)[^。]{0,20}(?:ません|しない|ない)。',
  '読む人が心配していることを書き、ほかは消す',
  'AI がよく使う言い回し(一切〜しません、勝手には〜しません)を直す。読む人が心配していることを書き、ほかは消す。',
  '1-18', '一切〜しません、勝手には〜しません',
  '読む人が心配していることを書き、ほかは消す'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'put-a-mark',
  '印、目印、しるし',
  '[
    "直せない言葉に印を付ける。",
    "問題のある行に、印をつけました。",
    "違反の文に印が付く。",
    "印の付いた文を読む。",
    "見つけた言葉に印を赤く付ける。",
    "その文にしるしをつけて残す。",
    "直せないので、印付きで残す。",
    "印の付近を見る。",
    "印を見つけて、場所を記録する。",
    "この印の意味について書く。",
    "根拠の印を書く。",
    "目印の行だけを消す。",
    "最後の行に、しるしがある。"
  ]',
  '[
    "見つけた言葉を記録する。",
    "矢印を付けると、向きが分かる。",
    "書類を印刷する。",
    "よい印象が付く。",
    "印鑑と印紙を用意する。",
    "日付を印字する。",
    "実印と認印と朱印を押す。",
    "検印、消印、押印、捺印、調印、封印、刻印、烙印を調べる。",
    "印章の印影と、印税を調べる。",
    "画面の「印」を写す。"
  ]',
  '(?<![矢実認朱検消押捺調封刻烙])印(?![刷象鑑字章影紙税])|しるし(?![たてまな])',
  '番号、ラベル、赤い字で示す、記録する(指している物で選ぶ)',
  '「印」「目印」「しるし」は使わず、指している物で言葉を選ぶ。「番号」(順番を示す物)、「ラベル」(種類を示す物)、「赤い字で示す」(見つけた所を見せる)、「記録する」(見たことを残す)。',
  '1-18', '印、目印、しるし',
  '番号、ラベル、赤い字で示す、記録する(指している物で選ぶ)',
  '選ぶ', '[
    {"thing":"順番を示す物","use":"番号","before":"画像の直すところに、印を付ける。","after":"画像の直すところに、番号を付ける。"},
    {"thing":"種類を示す物","use":"ラベル","before":"急ぐ仕事に、印を付ける。","after":"急ぐ仕事に、ラベルを付ける。"},
    {"thing":"見つけた所を見せる","use":"赤い字で示す","before":"直せない言葉に印を付ける。","after":"直せない言葉を、赤い字で示す。"},
    {"thing":"見たことを残す","use":"記録する","before":"確かめた行に印を付ける。","after":"確かめた行を、表に記録する。"}
  ]'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix, kind, choices) VALUES (
  'numbered-stage', '段 1、4 つの段、次の段、承認の段', '[
    "段 1 で止まる。",
    "段1を直す。",
    "検査は 4 つの段に分かれる。",
    "各段で登録する。",
    "どの文が、どの段で止まるか。",
    "段ごとの説明を書く。",
    "次の段へ進む。",
    "承認の段で示す。",
    "測る段で止まる。",
    "測る前の段で直す。"
  ]', '[
    "段落 1 を読む。",
    "手段 1 を選ぶ。",
    "段階 1 に進む。",
    "階段を 3 段上がる。",
    "値段は 100 円。",
    "棚の 2 段目に置く。",
    "入れ子は 3 段までにする。",
    "段取り 1 を書く。",
    "前段 1 の処理を読む。",
    "表の上の段を見る。",
    "角の丸みの段を選ぶ。"
  ]',
  '(?<![一-龥々ァ-ヴーA-Za-z0-9０-９])段 ?[0-9０-９]+(?!\d* ?[件つ個本行組])|[0-9０-９一二三四五六七八九十] ?つの段(?![一-龥])|(?<![一-龥])(?:各段|全段|どの段)(?![一-龥])|(?<![一-龥々ァ-ヴーA-Za-z0-9０-９] ?)段(?:ごと|の間|から段)|(?:次|前|最初|最後|ほか|すべて|全部)の段(?![一-龥])|(?:[うくすつぬむるた]|ない|[承確][認]|処理)(?:前の|後の|の)?段(?![一-龥])',
  '番目の検査、作業、回目、step、承認を受けるとき、手順、処理(指している物で選ぶ)',
  '処理や検査の順番を「段」と書かず、指している物で言葉を選ぶ。「番目の検査」(検査の順番)、「作業」(計画の作業の順番)、「回目」(同じ検査をくり返す回数)、「step」(スキルの手順)、「承認を受けるとき」(ユーザーの承認)、「手順」(業務の流れの 1 つずつ)、「処理」(スクリプトが 1 つずつ行うまとまり)。棚の「2 段目」、入れ子の深さ、画面の「上の段」は、そのままでよい。',
  NULL, NULL,
  NULL,
  '選ぶ', '[
    {"thing":"検査の順番","use":"番目の検査","before":"段 1 で止まった文は、登録できません。","after":"1 番目の検査で止まった文は、登録できません。"},
    {"thing":"計画の作業の順番","use":"作業","before":"段 1 の変更を、コミットする。","after":"作業 1 の変更を、コミットする。"},
    {"thing":"同じ検査をくり返す回数","use":"回目","before":"設定を読む前(段 1)に動かす。","after":"設定を読む前(1 回目)に動かす。"},
    {"thing":"スキルの手順","use":"step","before":"測る前の段を、もう一度行う。","after":"測る前の step を、もう一度行う。"},
    {"thing":"ユーザーの承認","use":"承認を受けるとき","before":"上限を超える直しは、承認の段で示す。","after":"上限を超える直しは、承認を受けるときに示す。"},
    {"thing":"業務の流れの 1 つずつ","use":"手順","before":"流れの最初の段を書く。","after":"流れの最初の手順を書く。"},
    {"thing":"スクリプトが 1 つずつ行うまとまり","use":"処理","before":"結果を確かめる段を動かす。","after":"結果を確かめる処理を動かす。"}
  ]'
);
