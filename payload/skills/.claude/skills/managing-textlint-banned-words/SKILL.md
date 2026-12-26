---
name: managing-textlint-banned-words
description: md と HTML を書くたびに textlint が禁止語を止めるように、textlint の仕組みと hooks の登録を導入し、禁止語の辞書を依頼どおりに変えて一覧で見せる。発動する場面は、textlint の禁止語の登録を依頼どおりの状態にしたいとき(語の追加、変更、削除と、変更なしで登録内容を確かめることを含む)。発動しない場面は、md をその場で検査して指摘を作ること。
---

# textlint の禁止語の管理

## 全体像

- 目的: md と HTML を書くたびに textlint が禁止語を止めるように、textlint の仕組みと hooks の登録を導入し、禁止語の辞書を依頼どおりに変えて一覧で見せる。
- 全体の決まり:
  - 指摘の指紋が要るときは、`scripts/fingerprint.mjs` で作る。
  - `<変更の内容>` は、step 2-3 で決まる `<一時フォルダのパス>/変更の内容.json` を指す。
  - `<語の項目>` は、step 2-3 で決まる `<一時フォルダのパス>/語の項目.json` を指す。

### 開始時の入力

| 項目 | 入力の種類 | 必須か任意か | 受け取り方 | 読み取れないときの動作 |
|---|---|---|---|---|
| 追加、変更、削除する語 | ユーザーのチャット入力 | 任意 | 依頼の文面 | 既定の値を使う(値: なし、step 2-1) |
| 追加と変更の語の使い方と例文と言い換え | ユーザーのチャット入力 | 必須(追加か変更の語があるとき) | 依頼の文面。語ごとの、使い方、当てる例文、当てない例文、言い換え | 聞き取る(step 2-2) |
| 設定のフォルダ | ユーザーのチャット入力 | 必須 | 依頼の文面 | AI が案を作る(step 2-1)、聞き取る(step 2-2) |
| settings.json のパス | ユーザーのチャット入力 | 任意 | 依頼の文面 | 既定の値を使う(値: 設定のフォルダの 1 つ上のフォルダの `.claude/settings.json`、step 2-5) |
| 今の辞書と設定と settings.json | 既存のファイル | 任意 | `<設定のフォルダ>/ai-words-dict.json`、`<設定のフォルダ>/.textlintrc.json`、`<settings.json のパス>` | 既定の値を使う(値: 未作成、step 2-5) |

### 最終出力

| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |
|---|---|---|---|
| 設定のフォルダ | フォルダ | `<設定のフォルダ>/`(既にあるファイルと並べて書く) | いいえ |
| settings.json のフォルダ | フォルダ | `<settings.json のフォルダ>/`(既にあるファイルと並べて書く)(`<settings.json のパス>` から末尾のファイル名を除いたフォルダ) | はい |
| 禁止語の辞書 | ファイル | `<設定のフォルダ>/ai-words-dict.json` | いいえ |
| textlint の設定 | ファイル | `<設定のフォルダ>/.textlintrc.json` | いいえ |
| hooks の登録 | ファイル | `<settings.json のフォルダ>/<settings.json のファイル名>` | はい |
| 禁止語の一覧 | チャットへの表示(成果物の表示) | 見出し「禁止語の一覧」と、語、止める形、当てる例文、当てない例文、言い換えの表 | いいえ |
| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行と、出力の種類が「ファイル」と「フォルダ」の最終出力ごとの名前とパス | いいえ |
| ツールのフォルダ | フォルダ | `<ツールのフォルダのパス>/`(直下に `.gitignore`、`package.json`、`package-lock.json`、`node_modules/`) | いいえ |

## できないこと

- 扱わない依頼: md をその場で検査して指摘を作る依頼
- 扱えない入力: あるのに読めないか、JSON として解析できない、今の辞書と設定と settings.json。項目の配列 entries を持たない禁止語の辞書

## 使い方の例

依頼の文の例:

```text
textlint の禁止語に「爆速」を追加して。設定のフォルダは config/textlint。使い方は、速いことを強めて言う使い方。当てる例文は「爆速で動く。」、当てない例文は「爆発の速さを測る。」、言い換えは「とても速い」。
```

## 前提ツール

| ツール | 区分 | 版 | 有無を見るファイル | ツールの有無を確かめるコマンド | そのツールのコマンドを実行する step |
|---|---|---|---|---|---|
| node | 前提 | なし | なし | `node --version` | 1-2、1-4、2-2、2-3、2-4、2-5、3-1、3-2、3-3、4-1、4-3、4-4、5-2、5-3、5-4、6-1 |
| npm | 前提 | なし | なし | `npm --version` | 1-4 |
| textlint | スキルごとのツール | 15.8.0 | `bin/textlint.js` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','textlint');process.exit(f.existsSync(p.join(d,'bin','textlint.js'))&&require(p.join(d,'package.json')).version==='15.8.0'?0:1)" "<ツールのフォルダ>"` | 4-1、5-2 |
| textlint-rule-preset-ai-words-ja | スキルごとのツール | 1.2.1 | `package.json` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','textlint-rule-preset-ai-words-ja');process.exit(f.existsSync(p.join(d,'package.json'))&&require(p.join(d,'package.json')).version==='1.2.1'?0:1)" "<ツールのフォルダ>"` | 4-1、5-2 |
| textlint-filter-rule-allowlist | スキルごとのツール | 4.0.0 | `package.json` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','textlint-filter-rule-allowlist');process.exit(f.existsSync(p.join(d,'package.json'))&&require(p.join(d,'package.json')).version==='4.0.0'?0:1)" "<ツールのフォルダ>"` | 4-1、5-2 |
| textlint-filter-rule-comments | スキルごとのツール | 1.3.0 | `package.json` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','textlint-filter-rule-comments');process.exit(f.existsSync(p.join(d,'package.json'))&&require(p.join(d,'package.json')).version==='1.3.0'?0:1)" "<ツールのフォルダ>"` | 4-1、5-2 |
| kuromojin | スキルごとのツール | 3.0.1 | `package.json` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','kuromojin');process.exit(f.existsSync(p.join(d,'package.json'))&&require(p.join(d,'package.json')).version==='3.0.1'?0:1)" "<ツールのフォルダ>"` | 3-1 |
| ajv | スキルごとのツール | 8.20.0 | `dist/ajv.js` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','ajv');process.exit(f.existsSync(p.join(d,'dist','ajv.js'))&&require(p.join(d,'package.json')).version==='8.20.0'?0:1)" "<ツールのフォルダ>"` | 2-4、2-5、3-1、3-2、3-3、4-1、4-3、4-4、5-2、5-3 |
| ajv-formats | スキルごとのツール | 3.0.1 | `dist/index.js` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','ajv-formats');process.exit(f.existsSync(p.join(d,'dist','index.js'))&&require(p.join(d,'package.json')).version==='3.0.1'?0:1)" "<ツールのフォルダ>"` | 2-4、2-5、3-1、3-2、3-3、4-1、4-3、4-4、5-2、5-3 |
| ajv-keywords | スキルごとのツール | 5.1.0 | `dist/index.js` | `node -e "const p=require('path'),f=require('fs'),d=p.join(process.argv[1],'node_modules','ajv-keywords');process.exit(f.existsSync(p.join(d,'dist','index.js'))&&require(p.join(d,'package.json')).version==='5.1.0'?0:1)" "<ツールのフォルダ>"` | 2-4、2-5、3-1、3-2、3-3、4-1、4-3、4-4、5-2、5-3 |

インストールの方法:

OS の見分け方:

| Platform の値 | OS |
|---|---|
| `darwin` | macOS |
| `linux` | Linux |
| `win32` | Windows |

OS ごとのインストールのコマンド:

| OS | ツール | インストールのコマンド | 先に書くファイル |
|---|---|---|---|
| macOS | node | `brew --version && brew install node` | なし |
| Linux | node | `brew --version && brew install node` | なし |
| Windows | node | `winget install OpenJS.NodeJS.LTS` | なし |
| macOS | npm | `brew --version && brew install node` | なし |
| Linux | npm | `brew --version && brew install node` | なし |
| Windows | npm | `winget install OpenJS.NodeJS.LTS` | なし |
| すべての OS | textlint | `npm install --prefix "<ツールのフォルダ>" textlint@15.8.0` | `package.json`(中身: `{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0","kuromojin":"3.0.1","ajv":"8.20.0","ajv-formats":"3.0.1","ajv-keywords":"5.1.0"},"overrides":{"glob":"15.0.10"}}`) |
| すべての OS | textlint-rule-preset-ai-words-ja | `npm install --prefix "<ツールのフォルダ>" textlint-rule-preset-ai-words-ja@1.2.1` | `package.json`(中身: `{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0","kuromojin":"3.0.1","ajv":"8.20.0","ajv-formats":"3.0.1","ajv-keywords":"5.1.0"},"overrides":{"glob":"15.0.10"}}`) |
| すべての OS | textlint-filter-rule-allowlist | `npm install --prefix "<ツールのフォルダ>" textlint-filter-rule-allowlist@4.0.0` | `package.json`(中身: `{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0","kuromojin":"3.0.1","ajv":"8.20.0","ajv-formats":"3.0.1","ajv-keywords":"5.1.0"},"overrides":{"glob":"15.0.10"}}`) |
| すべての OS | textlint-filter-rule-comments | `npm install --prefix "<ツールのフォルダ>" textlint-filter-rule-comments@1.3.0` | `package.json`(中身: `{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0","kuromojin":"3.0.1","ajv":"8.20.0","ajv-formats":"3.0.1","ajv-keywords":"5.1.0"},"overrides":{"glob":"15.0.10"}}`) |
| すべての OS | kuromojin | `npm install --prefix "<ツールのフォルダ>" kuromojin@3.0.1` | `package.json`(中身: `{"dependencies":{"textlint":"15.8.0","textlint-rule-preset-ai-words-ja":"1.2.1","textlint-filter-rule-allowlist":"4.0.0","textlint-filter-rule-comments":"1.3.0","kuromojin":"3.0.1","ajv":"8.20.0","ajv-formats":"3.0.1","ajv-keywords":"5.1.0"},"overrides":{"glob":"15.0.10"}}`) |
| すべての OS | ajv | `npm install --prefix "<ツールのフォルダ>" ajv@8.20.0` | なし |
| すべての OS | ajv-formats | `npm install --prefix "<ツールのフォルダ>" ajv-formats@3.0.1` | なし |
| すべての OS | ajv-keywords | `npm install --prefix "<ツールのフォルダ>" ajv-keywords@5.1.0` | なし |

## phase 1 全スキル共通の決まりの読み込みと前提ツールの準備

合格の条件: `assets/合格の条件.md` の章「phase 1」

### step 1-1 全スキル共通の決まりを読む [固定]

`references/全スキル共通の決まり.md` を、ファイルを読むツールで全文読む。
読めないときは、中止する。理由: <SKILL.md があるフォルダ>/references/全スキル共通の決まり.md を読めない。ユーザーが次にすること: スキルのフォルダにこのファイルがあるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。

### step 1-2 前提ツールがあるかを探す [固定]

コマンドを実行するツールで `node -p "require('fs').realpathSync(process.argv[1]).split(require('path').sep).join('/')+'/.tools'" "<SKILL.md があるフォルダ>"` を実行し、その出力を「ツールのフォルダのパス」にする。
終了コードが 0 でないときは、中止する。理由: ツールのフォルダのパスを決められない。ユーザーが次にすること: node を入れてから、もう一度実行する。
「前提ツール」の章の表の 1 行ごとに、コマンドを実行するツールで「ツールの有無を確かめるコマンド」を実行し、終了コードが 0 でないツールの名前と区分を「不足しているツールの一覧」に入れる。
区分が「スキルごとのツール」の行のコマンドの `<ツールのフォルダ>` は、「ツールのフォルダのパス」で置き換えて実行する。
「不足しているツールの一覧」が 0 件 → step 2-1、1 件以上 → step 1-3。

### step 1-3 不足している前提ツールをインストールするかをユーザーに聞く [ユーザー確認]

質問: <不足しているツールの名前の一覧> がないか、版が表と違います。インストールしますか。スキルごとのツールは、"<ツールのフォルダ>" に入ります。そのフォルダに、.gitignore、package.json、package-lock.json、node_modules/ ができます。(1 つだけ選ぶ。選択肢にない回答: 同じ質問をもう一度表示する)
質問の後ろに追加する文: `winget install OpenJS.NodeJS.LTS` は、管理者の権限を求めます。
- インストールする(推奨)→ step 1-4。理由: step 1-2、1-4、2-2、2-3、2-4、2-5、3-1、3-2、3-3、4-1、4-3、4-4、5-2、5-3、5-4、6-1 の実行に、このツールが要るため。
- やめる → 中止。理由: <不足しているツールの名前の一覧> がないか、版が表と違う。ユーザーが次にすること: インストールしてから、もう一度実行する。

### step 1-4 不足している前提ツールをインストールする [固定]

`SKILL.md` の「## 前提ツール」の章の「インストールの方法:」の 2 つの表を使う。
セッションの環境の情報の Platform の値を、「OS の見分け方:」の表で OS に対応させ、実行している OS とする。Platform の値が表にないときと、Platform がないときは、「表にない OS」とする。
区分が「前提」の件が 1 件以上あり、実行している OS が「表にない OS」のときは、中止する。理由: OS を見分けられない。ユーザーが次にすること: <不足しているツールの名前の一覧> を自分でインストールしてから、もう一度実行する。
区分が「前提」の 1 件ごとに、「OS ごとのインストールのコマンド:」の表の、OS の列が実行している OS か「すべての OS」で、ツールの列がその件の行の「インストールのコマンド」を、コマンドを実行するツールで実行する。
その行がないときは、中止する。理由: <ツールの名前> の、<実行している OS> のインストールのコマンドが、インストールの方法の表にない。ユーザーが次にすること: <ツールの名前> を自分でインストールしてから、もう一度実行する。
区分が「スキルごとのツール」の件が 1 件以上あるときは、コマンドを実行するツールで `node -e "const fs=require('fs');fs.mkdirSync(process.argv[1],{recursive:true});fs.writeFileSync(process.argv[1]+'/.gitignore','*\n')" "<ツールのフォルダ>"` を実行し、ツールのフォルダと `.gitignore` を作る。
終了コードが 0 でないときは、中止する。理由: ツールのフォルダを作れない。ユーザーが次にすること: <ツールのフォルダ> に書けるかを確かめてから、もう一度実行する。
区分が「スキルごとのツール」の 1 件ごとに、その行の「先に書くファイル」が「なし」でなければ、その名前と中身で、ファイルを書くツールで、ツールのフォルダの直下に書く。
区分が「スキルごとのツール」の 1 件ごとに、その行の「インストールのコマンド」の `<ツールのフォルダ>` を「ツールのフォルダのパス」で置き換えて、コマンドを実行するツールで実行する。
すべての件を入れたあとに、「前提ツール」の章の表の 1 行ごとに「ツールの有無を確かめるコマンド」を実行する。
終了コードが 0 でないツールがあるときは、中止する。理由: <インストールできなかったツールの名前の一覧> をインストールできなかった。ユーザーが次にすること: 自分でインストールしてから、もう一度実行する。
すべての件の終了コードが 0 → step 2-1。

## phase 2 入力の確定

合格の条件: `assets/合格の条件.md` の章「phase 2」

### step 2-1 依頼を読み取る [AI]

依頼の文面から、追加、変更、削除する語と、追加と変更の語の使い方と例文と言い換えと、設定のフォルダと、settings.json のパスを読み取る。ユーザーのチャット入力に明示されていない項目は、「ユーザーのチャット入力にない」とする。
「追加、変更、削除する語」が「ユーザーのチャット入力にない」なら、既定の値「なし」を入れる。
追加と変更の語の使い方、当てる例文、当てない例文、言い換えのどれかが欠けた語があるときは、その語の欠けた欄を「ユーザーのチャット入力にない」とする。
すべての項目を「依頼の内容」(追加、変更、削除する語と、語ごとの使い方と例文と言い換えと、設定のフォルダと、settings.json のパス)にする。
→ step 2-2。

### step 2-2 依頼から読み取れなかった開始時の入力をユーザーに聞く [AI]

「設定のフォルダ」が「ユーザーのチャット入力にない」のときは、質問の前に `node "<SKILL.md があるフォルダ>/scripts/find-dictionaries.mjs" "<作業フォルダ>"` を実行し、標準出力の欄「設定のフォルダ」の値を「設定のフォルダ」に入れ、欄「候補のフォルダの一覧」を「候補のフォルダの一覧」(フォルダ、推奨、理由)にする。
終了コード 0 → 次の行、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。
必須の項目のうち「ユーザーのチャット入力にない」ものを、1 回の質問にまとめて尋ねる。
どれもないときは、尋ねずに次の行へ進む。
質問の文は、AI による推論で作り、候補は、「候補のフォルダの一覧」から作る。
「設定のフォルダ」の候補は、コマンドを実行するツールで「候補のフォルダの一覧」を集めて作り、欄「推奨」が true の行に当たる候補を推奨とする。推奨する理由は「<候補の欄「理由」>」とする。
「追加と変更の語の使い方と例文と言い換え」は、欄が欠けた語ごとに、欠けた欄の名前と、例文が 1 文以上要ることと、使い方の書き方の例「「概ね正しい」のように、語のあとに「正しい」が続くとき」を添えて尋ねる。
回答から、尋ねた項目ごとに、step 2-1 が [AI] のときは step 2-1 と同じ読み取り方で、[固定] のときは回答の文を 1 字も変えずに step 2-1 のスクリプトに渡して値を取り出し、すべての項目を「聞き取り後の依頼」(追加、変更、削除する語と、語ごとの使い方と例文と言い換えと、設定のフォルダと、settings.json のパス)にする。
作業の開始をユーザーに伝える宣言を出す → step 2-3。

### step 2-3 一時フォルダを作る [固定]

コマンドを実行するツールで `node -p "require('fs').mkdtempSync(require('path').join(require('os').tmpdir(),'managing-textlint-banned-words-')).split(require('path').sep).join('/')"` を実行し、その出力を「一時フォルダのパス」にする。
終了コードが 0 でないときは、中止する。理由: 一時フォルダを作れない。ユーザーが次にすること: 一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。

### step 2-4 変更の内容 を決める [AI]

リファレンス `references/語の項目の決め方.md` を、ファイルを読むツールで全文読み、リファレンス `references/語の項目の決め方.md` の「変更の内容の形」の章の基準で、「聞き取り後の依頼」を見て「変更の内容」を決める。
step 4-5 から戻ったときは、今の `<変更の内容>` を元にし、「直したい点」が述べる語の欄だけを書き直す。
「直したい点」に語の名前がないときは、「追加と変更」のすべての語を書き直す対象とする。
「直したい点」が「追加と変更」にない今の辞書の語を指すときは、今の辞書のその語の項目の使い方と例文と言い換えに「直したい点」を反映した 1 件を、種別「変更」で「追加と変更」に加える。
決めた結果を `<変更の内容>` に書き、`node "<SKILL.md があるフォルダ>/scripts/check-shape.mjs" "<SKILL.md があるフォルダ>/references/変更の内容.schema.json" "<変更の内容>"` を実行する。
続けて `node "<SKILL.md があるフォルダ>/scripts/check-change.mjs" "<変更の内容>"` を実行する。
終了コード 1 のときは、標準エラーの外れの行(欄の場所と直し方)を読んで結果を直し、同じコマンドをもう一度実行する。直すのは 2 回までとし、3 回目も 1 のときは、中止する。理由: 結果の JSON が形かつながりの確かめに外れた(<標準エラーの行の一覧>)。ユーザーが次にすること: 外れの行を確かめてから、もう一度実行する。
終了コード 0 → step 2-5、ほか(「決まらない」を持つときを含む)→ 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 2-5 今の辞書と設定と hooks の登録を読む [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/read-current.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行し、標準出力の JSON を「今の登録の状態」(次に行うこと、設定のフォルダ、settings.json のパス、hooksの状態、ないファイル、変更のないファイル)にする。
終了コード 0 で 次に行うこと が 一覧だけを表示する → step 5-3
終了コード 0 で 次に行うこと が 語の項目を決める → step 3-1
終了コード 0 で 次に行うこと が 案を作る → step 3-3
ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)

## phase 3 語の項目と書く中身の案の作成

合格の条件: `assets/合格の条件.md` の章「phase 3」

### step 3-1 例文を形態素に分ける [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/split-examples.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行し、標準出力の全文を「例文の形態素の一覧」(変更の番号ごとの例文の形態素と、同じ語の今の項目の番号と、前の試験で通らなかった項目)にする。
終了コード 0 → step 3-2、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 3-2 語の項目 を決める [AI]

リファレンス `references/語の項目の決め方.md` を、ファイルを読むツールで全文読み、リファレンス `references/語の項目の決め方.md` の「判断の問い」の章の基準で、「例文の形態素の一覧」を見て「語の項目」を決める。
「例文の形態素の一覧」に「前の試験で通らなかった項目」があるときは、その項目だけを、前の回と違う tokens に直し、今の `<語の項目>` のほかの組を、そのまま残す。
step 4-5 から戻った回では、「直したい点」が述べる止める条件も、tokens に反映する。
リファレンス `references/語の項目の決め方.md` の「語の項目の形」の章の形を使う。
決めた結果を `<語の項目>` に書き、`node "<SKILL.md があるフォルダ>/scripts/check-shape.mjs" "<SKILL.md があるフォルダ>/references/語の項目.schema.json" "<語の項目>"` を実行する。
続けて `node "<SKILL.md があるフォルダ>/scripts/check-links.mjs" "<SKILL.md があるフォルダ>/references/語の項目.つながり.json" "<語の項目>" "<一時フォルダのパス>"` を実行する。
続けて `<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/check-entries.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行する。
終了コード 1 のときは、標準エラーの外れの行(欄の場所と直し方)を読んで結果を直し、同じコマンドをもう一度実行する。直すのは 2 回までとし、3 回目も 1 のときは、中止する。理由: 結果の JSON が形かつながりの確かめに外れた(<標準エラーの行の一覧>)。ユーザーが次にすること: 外れの行を確かめてから、もう一度実行する。
終了コード 0 → step 3-3、ほか(「決まらない」を持つときを含む)→ 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 3-3 辞書と設定と settings.json の案を作る [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/make-proposal.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行する。
終了コード 0 → step 4-1、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

## phase 4 試験と書く前の確認

合格の条件: `assets/合格の条件.md` の章「phase 4」

### step 4-1 辞書の案の例文を textlint で試す [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/test-entries.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行し、標準出力の JSON を「試験の判定」(次に行うこと、残っている問題)にする。
終了コード 0 で 次に行うこと が 書く前の確認へ進む → step 4-4
終了コード 0 で 次に行うこと が 項目を直す → step 3-1
終了コード 0 で 次に行うこと が 進展がないので聞く → step 4-2
ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)

### step 4-2 通らない項目の直し方をユーザーに聞く [ユーザー確認]

質問の前に、「試験の判定」の欄「残っている問題」(全件)を、そのまま表示する。
質問: 残っている問題を、前と違う直し方で直してよいですか。(1 つだけ選ぶ。選択肢にない回答: 同じ質問をもう一度表示する)
- 直し方を変えて続ける(推奨)→ step 3-1。理由: 前後の語の条件を追加するか並びを分けると、通ることが多いため。
- 通らない項目を見送って続ける → step 4-3
- 中止する → 中止。理由: 試験に通らない項目が残った(<「試験の判定」の欄「残っている問題」の文面>)。ユーザーが次にすること: 使い方と例文を見直してから、もう一度依頼する。

### step 4-3 通らない項目を見送る [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/drop-failed.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行する。
終了コード 0 → step 3-3、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 4-4 書く中身を今の中身と比べる [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/compose-confirmation.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行し、標準出力の JSON を「書き込みの確認」(確認の文面、書く一覧、上書きするパス、変更のないファイル)にする。
終了コード 0 → step 4-5、3(すべて今の中身と同じ)→ step 4-5、4(上書きするファイルがある)→ step 4-5、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 4-5 書いてよいかをユーザーに聞く [ユーザー確認]

質問の前に、「書き込みの確認」の欄「確認の文面」(全文)を、そのまま表示する。
質問: この内容で、通った語を辞書と設定に書き込んでよいですか。(1 つだけ選ぶ。選択肢にない回答: 回答を直したい点にして step 2-4 へ戻る)
- 辞書に書き込み、追加できない語は見送る(推奨)→ step 5-1。理由: 書くのは試験に通った項目だけのため。
- 止める条件や例文を直して、もう一度試す → step 2-4 へ戻る(回答に書かれた語と欄と直す内容を「直したい点」にする)
- 何も書かずに終える → 中止。理由: ユーザーが「何も書かずに終える」を選んだ。ユーザーが次にすること: 辞書を変えるときは、もう一度依頼する。

## phase 5 書き込みと禁止語の一覧の表示

合格の条件: `assets/合格の条件.md` の章「phase 5」

### step 5-1 辞書と設定と hooks の登録を書く [固定]

「書き込みの確認」の書く一覧の 1 件ごとに、欄「一時のパス」のファイルをファイルを読むツールで全文読み、欄「書く先」のファイルが既にあるときは、そのファイルもファイルを読むツールで全文読んでから、一時のファイルの全文をそのまま、ファイルを書くツールで、欄「書く先」のパスに書く。書く一覧が 0 件のときは、何も書かない。
読めないか書けないときは、中止する。理由: <読めないか書けなかったファイルのパスの一覧> を読めないか、書けない。ユーザーが次にすること: ファイルとフォルダの権限を確かめてから、もう一度実行する。
→ step 5-2。

### step 5-2 書いた中身と hook の動きを確かめる [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/check-written.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行する。
終了コード 0 → step 5-3、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 5-3 禁止語の一覧をチャットに表示する [固定]

`<作業フォルダ>` で `node "<SKILL.md があるフォルダ>/scripts/show-list.mjs" "<一時フォルダのパス>" "<ツールのフォルダのパス>"` を実行し、標準出力を、そのままチャットに表示する(表示の行の決まりは `assets/手順の進め方/禁止語の一覧.md`)。
終了コード 0 → step 5-4、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。

### step 5-4 中間成果物を消す [固定]

コマンドを実行するツールで `node -e "require('fs').rmSync(process.argv[1],{recursive:true,force:true})" "<一時フォルダのパス>"` を実行し、一時フォルダと、その中の中間成果物を消す。
終了コードが 0 でないときは、中止する。理由: <一時フォルダのパス> を消せない。ユーザーが次にすること: <一時フォルダのパス> を自分で消してから、もう一度実行する。
→ step 6-1。

## phase 6 最終出力の確認とユーザーへの完了の報告

合格の条件: `assets/合格の条件.md` の章「phase 6」

### step 6-1 最終出力を確かめて完了を報告する [固定]

リファレンス `references/全スキル共通の決まり.md` の「5. 最終出力の確認とユーザーへの完了の報告」の章を行う。
