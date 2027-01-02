# skill-factory

このフォルダは、Claude Code のスキルを作る、直す、テストするための作業フォルダです。`.claude/` の下の規約、スキル、hook は、作った人の環境では実体のフォルダを指すリンクで、配られたフォルダでは実体の写しです。作成したスキルは、このフォルダの直下の `output/` に置かれます。

## いつ使うか

このフォルダは、Claude Code のスキルを、要件の聞き取り、本文の作成、規約との突き合わせ、テストの 8 段階で作るときに使います。

## 最初にすること

この節の手順の主語は、ユーザーです。

1. 端末で、このフォルダに移動して `node shared-scripts/install-tools/install-tools.mjs` を実行し、検査用の部品を入れる(最初の 1 回だけ)。
2. `node ui/server.mjs` を起動する。
3. ブラウザで http://127.0.0.1:4173/ を開く。
4. 画面の入力欄に、次のプロンプトを送る。

    <作業>をするスキルを作って

## スキル管理 DB

作ったスキルは、SQLite の DB に登録されます。DB の決まりに合わないスキルは、登録できません。

- 何も決めないときは、`~/.local/share/skill-factory/skills.db` が、最新の表の形で新しく作られます。
- 別の DB を使うときは、ユーザーが `~/.config/skill-factory/設定.json` に、DB のファイルの場所を書きます。

    {"db": "/Users/<ユーザー名>/data/skills.db"}

- ほかの表がすでにある DB も選べます。ほかの表と行は変わりません。同じ名前の表があるときは、何も書かずに止まります。
- 選べる DB は、SQLite のファイルだけです。同期のフォルダには置かないでください。
- 同じ名前のスキルをもう一度登録すると、DB のファイルを作り直して入れ替えます。ユーザーは、その DB を使うほかのアプリを、先に閉じてください。
- 配ったスキルを直したときは、DB の決まりに合うかの確かめだけを行い、DB には残しません。

`install-tools.mjs` は、スキル管理 DB に登録するコマンドが使う決まった版の node と部品を、`~/.cache/skill-factory-tools/` に入れます。Windows では、node 22.23.2 を自分で入れてください。Windows での動作は確かめていません。

## Claude Code に直接「スキルを作って」と頼むときとの違い

- 作ったスキルは、使う前に、別の AI が流してテストされる。
- 作ったスキルは、すべて同じ雛形の形になる。
- 要件とテストの根拠は、文書として残る。

## 使い方

この節の手順の主語は、ユーザーです。

1. ターミナルで、このフォルダに `cd` を実行し、`claude` を起動する。
2. 次の表の形で依頼する。AI は、依頼の形から段階を決めて、始める段階と入力を返す。

| したいこと | 依頼の文 | 始める段階 |
|---|---|---|
| 新しいスキルを作る | 「<作業>をするスキルを作って」 | 1 |
| 途中の文書から続ける | 「`output/<開始日時>/要件定義書.md` ができたから続きをやって」(分割設計書も同じ形。構成の案は `output/<開始日時>/skills/<スキルの名前>/構成の案.md`) | 2、3、4 |
| 既存のスキルを規約と突き合わせる | 「<スキルの名前> を突き合わせて」 | 5(指摘の一覧を見せ、直すかを聞いて止まる) |
| 既存のスキルを直す | 「<スキルの名前> の <直す内容> を直して」 | 5(先に修正、次に突き合わせ) |
| 既存のスキルのテストを作る | 「`output/<開始日時>/skills/<スキルの名前>/` のテストを作って」 | 5(指摘なしなら 6 へ) |
| テストの実施する範囲を決める | 「`<テスト計画書のパス>` の実施する範囲は <正常系だけ か 1 回の実行で終わるすべて か 全件>」 | 7 |
| 既存のスキルのテストを流す | 「`<テスト計画書のパス>` のテストを流して」 | 8 |
| 不合格のテストからスキルを直す | 判定の記録のパス | 5 |

`<開始日時>` は、AI が段階 1 を始めた日時です。スキルの名前は、`output/<開始日時>/skills/` の下のフォルダの名前です。依頼の形の全件は、規約集 skill-making-flow-rule の規則「最初の依頼から始める段階を決める」の表にあり、ユーザーが「ここで何ができるか」と聞いたときは、AI がその表を示します。

3. AI が聞いたときに、次の 2 つを答える。
   - 各段階の承認
   - 段階 7 の実施する範囲(推奨は「正常系だけ」)
4. 段階 8 のテストが全件合格したら、AI が返す使うためのコマンドを、スキルを使うプロジェクトで実行する。

## 確認と承認の画面で進めるとき

この節の手順の主語は、ユーザーです。画面は、AI のスキル作成をブラウザで見て、承認か直す指示を返すための画面です。

1. 節「最初にすること」の 1 から 4 を行う。スキルの名前は、AI が提案する。
2. 画面の右上の図と右下の文書を見て、承認のボタンを押すか、直す指示を入力欄から送る。

3. 止めるときは、中継サーバーの端末で `Ctrl+C` を押す。画面か中継サーバーを直したあとは、中継サーバーを止めて起動し直し、ブラウザの画面を読み直して、開いた直後の画面の「続きから」で続ける。

画面が読むファイルは、`output/<開始日時>/ui/` の state.json、figures/、conversation.md です。中継サーバーは、起動したあとに AI が state.json を書いたフォルダを、いまの作業のフォルダにします。中継サーバー `ui/server.mjs` は、起動ごとに 1 つの会話を作り、画面から送った文を conversation.md に追記して、このフォルダの Claude Code に渡します(1 回目は `claude -p --session-id`、2 回目からは `claude -p --resume`)。Claude Code の途中の返事も、1 つずつ conversation.md に追記します。どの依頼の形でも、起動のコマンドは同じです。

## 画面と中継サーバーのテスト

テストの分け方と全ケースは `ui/tests/テスト計画書.md` にあります。

1. ユーザーは、準備として、`npm install --prefix ui/tests` と `npx --prefix ui/tests playwright install chromium` を実行する。
2. ユーザーは、毎回流すテストとして、`bash ui/tests/run-auto.sh` を実行する。AI はモックを使うので、利用料はかからない。
3. ユーザーは、本物の `claude` を使うテストとして、`node ui/tests/test-real.mjs <contract か hearing-screens か hearing-to-written か until-stage-3 か until-stage-8 か check-skill か session-lost> --yes` を実行する。時間がかかり、claude の使用量を使うので、AI は、ユーザーが指示したときだけこのテストを流す。

## 作ったスキルをプロジェクトで検証するとき

作ったスキルを、プロジェクトの実際の題材で流して確かめるときは、規約集 skill-verification-rule を、そのプロジェクトの `.claude/rules/` に、フォルダごとリンクで置きます。規約集は、同じフォルダの `template/` の検証計画の雛形を読むので、ファイル 1 本でなくフォルダをリンクします。

`mkdir -p <プロジェクトのパス>/.claude/rules && ln -s <skill-factory のパス>/.claude/rules/skill-verification <プロジェクトのパス>/.claude/rules/skill-verification`

## 前提

- Claude Code と Node.js が、claude を起動する PC に備わっていること。
- `.claude/` の下に、規約 8 フォルダ、スキル 19 本、hook 3 本と settings.json があること。

## フォルダの中身

| パス | 中身 |
|---|---|
| `.claude/rules/` | 規約 8 フォルダ。text-writing、agent、skill-or-rule、rule-writing、hook-writing、skill-writing(規約、雛形の規約、雛形、完成例)、skill-making-flow(8 段階の流れ)、skill-verification(作ったスキルをプロジェクトで検証する規約、検証計画の雛形、完成例) |
| `.claude/skills/` | スキル 19 本。段階が使う 10 本(defining-skill-requirements、designing-skill-structure、designing-skill-phases、drafting-skill-with-template、checking-skill-with-template、fixing-skill、designing-skill-test-cases、designing-skill-test-scenarios、testing-skill-with-template、fixing-test-plan)と、checking-skill-with-template が使う generating-skill-guide と、スキル作成の規約を改訂する revising-skill-writing-rule と、hook の依頼を受けて AI が呼ぶ補助の 2 本(checking-text-with-rules、fixing-text-with-rules)と、確認と承認の画面のための 2 本(updating-skill-factory-ui-state、drawing-skill-factory-figure)と、作ったスキルを配る前か使う前に調べる 2 本(checking-skill-duplication、scoring-skill-structure-and-danger)と、作り終えたスキルを題材で流して確かめる running-skill-verification |
| `.claude/hooks/` | hook 3 本 |
| `.claude/settings.json` | hook 3 本の登録 |
| `output/` | 作業のフォルダ `output/<開始日時>/`。要件定義書.md、聞き取りの記録.md、テストの見本/、分割設計書.md、ui/ と、スキルごとのフォルダ `skills/<スキルの名前>/`(SKILL.md、references/、scripts/、構成の案.md、tests/)を持つ |
| `design-systems/skill-output/` | skill-factory で作るスキルが書き出す HTML(報告など)の見た目の決まり。AI が読む `DESIGN.md` を置く |

テスト計画書と判定の記録は `output/<開始日時>/skills/<スキルの名前>/tests/` に置かれます。
