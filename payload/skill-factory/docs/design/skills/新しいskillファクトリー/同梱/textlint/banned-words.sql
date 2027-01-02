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
  CHECK ((rule_no IS NULL) = (rule_word IS NULL) AND (rule_fix IS NULL OR rule_no IS NOT NULL))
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
  CHECK ((rule_no IS NULL) = (rule_word IS NULL) AND (rule_fix IS NULL OR rule_no IS NOT NULL))
) STRICT;
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(スキルの中身を書いた JSON ファイル、空欄のある Markdown ファイル)',
  '「記入用紙」は使わず、指している物の名前で書く。ファイルは、「スキルの中身を書いた JSON ファイル」のように、中に書く内容と形式を書く。',
  '[{"surface_form":"記入"},{"surface_form":"用紙"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(コマンドの名前、スクリプトのファイル名、npm パッケージの名前、ツールの名前)',
  '「道具」は使わず、指している物の名前で書く。コマンドはコマンドの名前、スクリプトはファイル名、npm パッケージはパッケージの名前、AI のツールはツールの名前を書く。1 つの名前に決まらないときは、「コマンド」「スクリプト」「npm パッケージ」「AI のツール」「前提ツール」のように、種類を書く。',
  '[{"basic_form":"道具"}]',
  NULL, NULL,
  NULL
);

-- 言い回しの一覧の、元の出所
CREATE TABLE phrase_source (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL) STRICT;
INSERT INTO phrase_source(id, body) VALUES (1, 'https://github.com/minorun365/unslop-ai-text の patterns.json(6660af87a9、Apache-2.0、Copyright 2026 Minoru Onda)から 24 項目を選び、正規表現と直し方の文を変えた。ライセンスの全文は ai-phrases-LICENSE.txt。項目 put-a-mark は、ユーザーの指示で足した物で、元の一覧にはない');

-- 単語
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(ファイルを読むツール、コマンドの名前、命令、書き方)',
  '動詞の後の「機能」は、指している物の名前で書く。AI のツールは「ファイルを読むツール」のような雛形の呼び方、コマンドは「命令」かコマンドの名前、文書にある使い方は「書き方」と書く。アプリかスキルが使う人に提供する機能は、「機能」のままでよい。',
  '[{"pos":"動詞"},{"basic_form":"機能"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '機能',
  '「起動の」のようなサ変名詞と「の」の後に続けて、ツールを指す',
  '["サブエージェントの起動の機能がないときは中止する。"]',
  '[
    "スキルの機能を説明する。",
    "機能の一覧を作る。"
  ]',
  'サブエージェントを起動するツール(雛形のツールの呼び方)',
  'ツールは、雛形の呼び方(サブエージェントを起動するツール など)で書く。',
  '[{"pos":"名詞","pos_detail_1":"サ変接続"},{"surface_form":"の"},{"basic_form":"機能"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '機能',
  '「その機能」で、前に出たツールを指す',
  '["その機能がない場合は番号で出す。"]',
  '["この仕組みはうまく機能する。"]',
  '前に出た物の名前(そのツールの名前、その命令、その書き方)',
  '「その機能」は、前に出た物の名前で書く。AI のツールはそのツールの名前、コマンドは「その命令」、文書にある使い方は「その書き方」と書く。',
  '[{"surface_form":"その"},{"basic_form":"機能"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '何をするかで選ぶ(〜に合うかを確かめる、〜と比べる、〜の決まりを読む、突き合わせる)',
  '「照らす」は、何をするかで書く。値や返り値が決まった形に合うかを見るときは「〜に合うかを確かめる」、2 つの文を比べるときは「〜と比べる」、決まりを読んで判断するときは「〜の決まりを読み」、2 つの記述のどちらを採るかを言うときは「どちらを正しいとみなすか」、規約の全部と文書を 1 件ずつ比べるときは「突き合わせる」と書く。',
  '[{"surface_form":["と","に"],"pos":"助詞"},{"basic_form":["照らす","照らせる"]}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '渡す文',
  '人かサブエージェントへの指示か、資料の中の文を「渡す文」と呼ぶ',
  '["そのまま渡す文を作る。"]',
  '[
    "サブエージェントに渡す引数を書く。",
    "サブエージェントへの指示を書く。"
  ]',
  'だれへの、何の文かを書く(レビュアーへの指示、実装の担当への依頼の文、サブエージェントへの指示)',
  '「渡す文」は、だれへの、何の文かを書く。AI の担当への指示は「レビュアーへの指示」「サブエージェントへの指示」、人への依頼は「実装の担当への依頼の文」、資料の中の文は「後に続く業務へ渡すものを書いた文」のように書く。',
  '[{"basic_form":"渡す"},{"surface_form":"文"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '適用されます、効果が出ます(指している物で選ぶ)',
  '「効きます」は使わず、何が起きるかを書く。設定や決まりは「全部の画面に適用されます」のように、どこに適用されるかを書く。改善や工夫は「待ち時間が減る効果が出ます」のように、どんな効果が出るかを書く。',
  '[{"basic_form":"効く"},{"basic_form":"ます"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指すページの名前(この画面、この案内、このレポート)',
  '「このページ」は、指すページの名前で書く。アプリの画面は「この画面」、案内は「この案内」、結果の報告は「このレポート」と書く。',
  '[{"surface_form":"この"},{"surface_form":"ページ"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '追加する、加える(指している物で選ぶ)',
  '「足す」は、「追加する」と書く。「追加する」は、文、行、語、ファイルに使う。数や金額は「加える」と書く。',
  '[{"basic_form":"足す"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'ある、インストールしてある(指している物で選ぶ)',
  '「入っている」は、「ある」と書く。一覧、表、ファイルの中の項目は「一覧にある」、パソコンのソフトは「インストールしてある」のように、物がどうなっているかを書く。',
  '[{"basic_form":"入る"},{"surface_form":"て"},{"basic_form":"いる"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'いただく'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'いただける'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'くださる、ください',
  '「下さる」と「下さい」は、「くださる」「ください」と書く。',
  '[{"basic_form":"下さる"}]',
  '1-12', '下さる、下さい',
  'くださる、ください'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'いたす'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '宜しく',
  '副詞「宜しく」',
  '["宜しくお願いします。"]',
  '["よろしくお願いします。"]',
  'よろしく',
  '「宜しく」は、「よろしく」と書く。',
  '[{"basic_form":"宜しく"}]',
  '1-12', '宜しく',
  'よろしく'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'よろしい'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'できる'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'すべて'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '殆ど',
  '副詞「殆ど」を使うとき',
  '["殆ど変わらなかった。"]',
  '["ほとんど変わらなかった。"]',
  'ほとんど',
  '「殆ど」は、「ほとんど」と書く。',
  '[{"surface_form":"殆ど"}]',
  '1-12', '殆ど',
  'ほとんど'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'こと'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'とき'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'ところ'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'まで'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'さま'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'さま'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '一番大事な点',
  '「本丸」は、「一番大事な点」と書く。',
  '[{"surface_form":"本丸"}]',
  '1-13', '本丸',
  '一番大事な点'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '主な変更点',
  '「目玉」は、「主な変更点」と書く。',
  '[{"surface_form":"目玉"}]',
  '1-13', '目玉',
  '主な変更点'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '重要な点',
  '「肝」は、「重要な点」と書く。',
  '[{"surface_form":"肝"}]',
  '1-13', '肝',
  '重要な点'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '計算する、求める',
  '「導出」は、「計算する」「求める」と書く。',
  '[{"surface_form":"導出"}]',
  '1-13', '導出',
  '計算する、求める'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '見つかる、表に出る',
  '「表出」は、「見つかる」「表に出る」と書く。',
  '[{"surface_form":"表出"}]',
  '1-13', '表出',
  '見つかる、表に出る'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '以前動いていたものが動かなくなる',
  '「退行」は、「以前動いていたものが動かなくなる」と書く。',
  '[{"surface_form":"退行"}]',
  '1-13', '退行',
  '以前動いていたものが動かなくなる'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '結果',
  '「帰結」は、「結果」と書く。',
  '[{"surface_form":"帰結"}]',
  '1-13', '帰結',
  '結果'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '決まっている、前提の',
  '「所与」は、「決まっている」「前提の」と書く。',
  '[{"surface_form":"所与"}]',
  '1-13', '所与',
  '決まっている、前提の'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '損なう、下げる',
  '「毀損」は、「損なう」「下げる」と書く。',
  '[{"surface_form":"毀損"}]',
  '1-13', '毀損',
  '損なう、下げる'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '「正本」は、データなら「元データ」、ファイルや文書なら「元のファイル」、リポジトリやフォルダなら「元の置き場所」と書く。',
  '[{"surface_form":"正本"}]',
  '1-13', '正本', 'データは元データ、ファイルや文書は元のファイル、リポジトリやフォルダは元の置き場所'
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
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'で',
  '「において」は、「で」と書く。',
  '[{"surface_form":"において"}]',
  '1-16', 'において',
  'で'
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'について',
  '「に関して」は、「について」と書く。',
  '[{"surface_form":"に関して"}]',
  '1-16', 'に関して',
  'について'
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
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(値の使いみち、部品の使いみち、役職、利用者の役割)',
  '「役」は、指している物の名前で書く。値のことなら「値の使いみち」、部品のことなら「部品の使いみち」、承認する人のことなら「役職」、ログインの権限のことなら「利用者の役割」と書く。',
  '[{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '「進め役」は使わず、指している物の名前で書く。作業を割り振って進みを確かめる人や AI は「進行の担当者」、次の手順を決めて動かすプログラムは「手順を進めるスクリプト」と書く。',
  '[{"surface_form":"進め"},{"surface_form":"役"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '当てる場所',
  '「当てる場所」と書くとき(何に何を当てるかが分からない)',
  '["規則の当てる場所を決める。"]',
  '[
    "石を当てる前に場所を決める。",
    "集まる場所を決める。"
  ]',
  '決まりの対象、または何に何を当てるかを具体的に書く',
  '「当てる場所」は、「決まりの対象」か、何に何を当てるかを具体的に書く。',
  '[{"basic_form":"当てる"},{"surface_form":"場所"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '値の役',
  '「値の役」と書くとき',
  '["値の役を決める。"]',
  '[
    "値の使いみちを決める。",
    "値の名前を決める。"
  ]',
  '値の使いみち',
  '「値の役」は、「値の使いみち」と書く。',
  '[{"surface_form":"値"},{"surface_form":"の"},{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '部品の役',
  '「部品の役」と書くとき',
  '["部品の役を決める。"]',
  '[
    "部品の使いみちを決める。",
    "部品の名前を決める。"
  ]',
  '部品の使いみち',
  '「部品の役」は、「部品の使いみち」と書く。',
  '[{"surface_form":"部品"},{"surface_form":"の"},{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '役の名前',
  '「役の名前」と書くとき(値や部品の使いみちの名前を指す)',
  '["役の名前を決める。"]',
  '[
    "役割の名前を決める。",
    "確かめ役の名前を決める。"
  ]',
  '指している物の名前(値の使いみち、部品の使いみち、役職の名前、利用者の役割の名前)',
  '「役の名前」は、指している物の名前で書く。値や部品のことなら「値の使いみち」「部品の使いみち」、承認する人のことなら「役職の名前」、ログインの権限のことなら「利用者の役割の名前」と書く。',
  '[{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"},{"surface_form":"の"},{"surface_form":"名前"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
  '役のキー',
  '「役のキー」と書くとき(値や部品の使いみちのキーを指す)',
  '["役のキーを決める。"]',
  '[
    "役割のキーを決める。",
    "確かめ役のキーを決める。"
  ]',
  '値の使いみち、部品の使いみち',
  '「役のキー」は、「値の使いみち」「部品の使いみち」を使って書く。',
  '[{"surface_form":"役","pos":"名詞","pos_detail_1":"一般"},{"surface_form":"の"},{"surface_form":"キー"}]',
  NULL, NULL,
  NULL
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
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  'レビュアー',
  '「照合者」は、「レビュアー」と書く。',
  '[{"surface_form":"照合"},{"surface_form":"者","pos_detail_1":"接尾"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '何と何を、どうするかを書く(〜と〜を突き合わせる、〜に合うかを確かめる)',
  '「照合」は、何と何を、どうするかで書く。2 つの一覧や文書を 1 件ずつ比べるときは「〜と〜を突き合わせる」、値が決まりに合うかを見るときは「〜に合うかを確かめる」と書く。',
  '[{"surface_form":"照合"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(指摘の識別コード、文の識別コード、ファイルのハッシュ値、関数のハッシュ値)',
  '「指紋」は使わず、指している物の名前で書く。前の回と今の回で同じ物かを見分けるために 1 件ごとに作る英数字の列は、「指摘の識別コード」「文の識別コード」と書く。中身が前と変わったかを調べるために計算する英数字の列は、「ファイルのハッシュ値」「関数のハッシュ値」と書く。ハッシュの計算をしない文字列は、「画面のパスと題名を並べた文字列」のように、並べる物の名前を書く。',
  '[{"basic_form":"指紋"}]',
  NULL, NULL,
  NULL
);
INSERT INTO banned_word(word, usage, stops, passes, replacement, message, tokens, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(ブランチ、分岐、SELECT 文、図の項目、結果の形)',
  '「枝」は使わず、指している物の名前で書く。git で変更を分けて進める単位は「ブランチ」、条件で分かれる処理は「分岐」、UNION ALL でつなぐ SQL の 1 つずつは「SELECT 文」、図の中の 1 つずつは「図の項目」、JSON の形のファイルの oneOf の 1 つずつは「step 3-2 の結果の形」のように書く。',
  '[{"basic_form":"枝"}]',
  NULL, NULL,
  NULL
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
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'utilize',
  '〜を活用',
  '["空き容器を活用します。"]',
  '["空き容器を使います。"]',
  'を活用',
  '「使う」で書く',
  'AI がよく使う言い回し(〜を活用)を直す。「使う」で書く。',
  '1-18', '〜を活用',
  '「使う」で書く'
);
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'affected-expression',
  '腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は',
  '["収穫の鍵は日当たりです。"]',
  '["収穫の量は日当たりで変わりました。"]',
  '腑に落ち|泣きどころ|方向感|下ごしらえ(?:が|を)整|(?:鍵|カギ)となり?(?:る|ます)|(?:成功|上達|収穫|改善|攻略)の(?:鍵|カギ)は',
  '「納得する」「弱点」のような、普段の言葉で書く',
  'AI がよく使う言い回し(腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は)を直す。「納得する」「弱点」のような、普段の言葉で書く。',
  '1-18', '腑に落ち、泣きどころ、方向感、鍵となる、成功の鍵は',
  '「納得する」「弱点」のような、普段の言葉で書く'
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
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'permission-phrase',
  '〜でも構いません、〜でも構わない',
  '["植木鉢でも構いません。"]',
  '["植木鉢でもOKです。"]',
  '構いません|構わない',
  '「〜でもよい」「〜で大丈夫です」と書く',
  'AI がよく使う言い回し(〜でも構いません、〜でも構わない)を直す。「〜でもよい」「〜で大丈夫です」と書く。',
  '1-18', '〜でも構いません、〜でも構わない',
  '「〜でもよい」「〜で大丈夫です」と書く'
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
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
  'slide-count',
  '次の枚、最後の枚',
  '["次の枚で説明します。"]',
  '["次のスライドで説明します。写真は2枚です。"]',
  '(?:次|前|この|最後|最初|各|全|残り)の?枚(?![数目])',
  '「次のスライド」「最後のページ」と書く',
  'AI がよく使う言い回し(次の枚、最後の枚)を直す。「次のスライド」「最後のページ」と書く。',
  '1-18', '次の枚、最後の枚',
  '「次のスライド」「最後のページ」と書く'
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
INSERT INTO banned_phrase(key, word, stops, passes, pattern, replacement, message, rule_no, rule_word, rule_fix) VALUES (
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
  '指している物の名前(番号、記号、ラベル、波線、属性、記録、空欄)で書く。見つけた物を示すときは「赤い字で示す」、残すときは「〜と記録する」と書く',
  'AI がよく使う言い回し(印、目印、しるし)を直す。指している物の名前(番号、記号、ラベル、波線、属性、記録、空欄)で書く。見つけた物を示すときは「赤い字で示す」、残すときは「〜と記録する」と書く。',
  '1-18', '印、目印、しるし',
  '指している物の名前(番号、記号、ラベル、波線、属性、記録、空欄)で書く。見つけた物を示すときは「赤い字で示す」、残すときは「〜と記録する」と書く'
);
