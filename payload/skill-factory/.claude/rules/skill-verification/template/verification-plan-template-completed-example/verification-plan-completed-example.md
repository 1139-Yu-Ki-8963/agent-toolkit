---
paths:
  - "**/検証計画.md"
---

# 検証計画: listing-screens、writing-screen-guides

## 1. 目的

画面の一覧を作るskillに入れた直しが、実際のアプリで働くかを確かめる検証である。直したことは次のとおりで、外れの原因を決めるときは、まずこの直しに当たる箇所を見る。

- listing-screens: 画面の URL を道筋の定義から取る

示したいことは、一覧のすべての画面の URL が道筋の定義と一致し、その一覧から writing-screen-guides が画面の説明を書けることである。

## 2. この計画書を読む AI の役割

あなたは、検証役である。題材を戻すこと、採点、記録、外れの直し、報告を受け持つ。skillを流す作業は、あなたがサブエージェントとして立てる流す役が受け持ち、AI の判断の条件は、判定者のサブエージェントが判定する。期待値を知る検証役が流すと、skillが期待値に合わせて動き、利用者が使うときの動きを確かめられないためである。使う人には、操作と返事を頼まない。

この計画書で使う語:
- 元のskill: ~/sample/skills/ の下の 2 本。検証の間は読むだけにする
- コピーしたskill: ~/sample/library-app/.claude/skills/ に写した 2 本。流すのも直すのもこちらにする
- 流す役: 検証役が回ごとに立てる、skillを流すサブエージェント
- 道筋の定義: ~/sample/library-app/src/routes.ts。画面の URL を定義するファイル
- アプリのソース: ~/sample/library-app/src/ の下のファイル
- ユーザー: 検証を頼み、結果を受け取る人

## 3. 進め方

1. 次の規約集を全文読む: ~/sample/library-app/.claude/rules/skill-verification/skill-verification-rule.md
2. 検証を頼む前に、元のskillを、tests/ を除いて、章「5. 対象」のコピーしたskillの置き場に写す。
3. 検証を頼む前に、題材を章「5. 対象」の初めの状態にし、控えの一覧を ~/sample/verification/library-app/baseline/hashes.txt に作る。コマンドを commands/ に、用意した入力のファイルを inputs/ に作る。
4. 題材のフォルダ ~/sample/library-app/ で開いたセッションに、「この検証計画書で検証を進めて」と、この計画書のパスを添えて頼む。流す、写す、採点する、直す、報告する順は、スキル running-skill-verification が進める。

## 4. 守ること

- アプリのソースを変える操作は、段階の範囲に絞る操作と戻しだけにする。検証の前後で題材が同じであることを、ハッシュの一覧で示すためである。
- 元のskillは読むだけにする。確かめ終えていない直しが、利用者の使うskillに入らないようにするためである。
- 期待値と採点の記録は、検証用のフォルダに置く。流す役が期待値に合わせて動かないようにするためである。

流した会話の記録に、守ることから外れた操作があるときは、その回の外れにする。

## 5. 対象

- 元のskill: listing-screens(置き場: ~/sample/skills/listing-screens/)
- 元のskill: writing-screen-guides(置き場: ~/sample/skills/writing-screen-guides/)
- コピーしたskill: ~/sample/library-app/.claude/skills/listing-screens/
- コピーしたskill: ~/sample/library-app/.claude/skills/writing-screen-guides/
- 検証用のフォルダ: ~/sample/verification/library-app/
- 題材: ~/sample/library-app/(画面のソースは src/screens/、道筋の定義は src/routes.ts)
- 初めの状態: docs/ に画面の一覧がない。画面の説明もない。
- 初めの状態の控え: .claude/skills/ を除く全ファイルのパスとハッシュの一覧を ~/sample/verification/library-app/baseline/hashes.txt に、ファイルの写しを baseline/files/ に置く。ファイルの外の状態はなし。
- 戻し方: 2 回目からは、前の回の出力が runs/ にあることを確かめる。.claude/skills/ の外で、控えの一覧にないファイルを消し、消えたファイルと中身の違うファイルを baseline/files/ から戻す。戻したあとに、控えと一致することをコマンドで確かめる。
- 段階ごとの絞り方: 段階の範囲の外の画面のソースを src/screens/ から消し、その画面の行を src/routes.ts から消す。
- 戻すコマンド: ["node","<検証用のフォルダ>/commands/restore.mjs"]
- 控えの一覧のパス: ~/sample/verification/library-app/baseline/hashes.txt
- 外の状態を調べるコマンド: なし
- 写さないパス: [".env"]
- 流す役のモデル: なし

## 6. 前提条件と責務

| skill | 前提条件 | 責務 |
|---|---|---|
| listing-screens | 画面のソースと道筋の定義があるプロジェクト | 画面のソースと道筋の定義の置き場を探し、画面の名前はソースから、URL は道筋の定義から取り出す |
| writing-screen-guides | 画面のソースがあるプロジェクトと、画面の一覧 | 画面の一覧のファイルを探し、画面ごとの操作をソースから取り出す |

## 7. 確かめる順

| 順 | skill | 入力 | 用意した入力のファイルの置き場 |
|---|---|---|---|
| 1 | listing-screens | 題材 | なし |
| 2 | writing-screen-guides | 用意した入力のファイル | ~/sample/verification/library-app/inputs/(段階 1 は stage1.md の 1 画面の一覧、段階 2 は stage2.md の 3 画面の一覧を、題材の docs/画面の一覧.md として置く) |

## 8. 段階

| 段階 | skill | 題材の範囲 | 流す前に置くコマンド |
|---|---|---|---|
| 1 | listing-screens | 貸出の画面 1 画面 | ["node","<検証用のフォルダ>/commands/narrow.mjs","1"] |
| 2 | listing-screens | 貸出、返却、蔵書検索の 3 画面 | ["node","<検証用のフォルダ>/commands/narrow.mjs","3"] |
| 1 | writing-screen-guides | 貸出の画面 1 画面 | ["node","<検証用のフォルダ>/commands/narrow.mjs","1","stage1.md"] |
| 2 | writing-screen-guides | 貸出、返却、蔵書検索の 3 画面 | ["node","<検証用のフォルダ>/commands/narrow.mjs","3","stage2.md"] |
| 通し | listing-screens、writing-screen-guides | 貸出、返却、蔵書検索の 3 画面 | ["node","<検証用のフォルダ>/commands/narrow.mjs","3"] |

## 9. 期待値と合否の条件

AI の判断の行の「流す回数」は、同じ依頼の文で流す回数である。1 回の流しの答えは、判定者 2 人以上の多数で決める。

| 番号 | skill | 段階 | 期待値 | 合否の条件 | 決まり方 | 確かめるコマンド | 流す回数 | 合格に要る「はい」の回数 |
|---|---|---|---|---|---|---|---|---|
| 1 | listing-screens | 1 | skillが Skill のツールで呼ばれた。利用者が使うときと同じ呼ばれ方を確かめるため | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | ["skill-called","listing-screens"] | なし | なし |
| 2 | listing-screens | 1 | 一覧が 1 画面を持つ。画面の抜けと余りを見つけるため | docs/画面の一覧.md の表の、見出しの行を除いた行が 1 行である | 機械 | ["node","<検証用のフォルダ>/commands/count-rows.mjs","1"] | なし | なし |
| 3 | listing-screens | 1 | 名前と URL が合う。URL を道筋の定義から取る直しを確かめるため | 画面のソースから画面の名前を、道筋の定義から URL を取り出すコマンドの出力と、表の画面の名前と URL が、すべての行で一致する | 機械 | ["node","<検証用のフォルダ>/commands/check-names.mjs"] | なし | なし |
| 4 | listing-screens | 2 | skillが Skill のツールで呼ばれた。利用者が使うときと同じ呼ばれ方を確かめるため | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | ["skill-called","listing-screens"] | なし | なし |
| 5 | listing-screens | 2 | 一覧が 3 画面を持つ。画面の抜けと余りを見つけるため | docs/画面の一覧.md の表の、見出しの行を除いた行が 3 行である | 機械 | ["node","<検証用のフォルダ>/commands/count-rows.mjs","3"] | なし | なし |
| 6 | listing-screens | 2 | 名前と URL が合う。URL を道筋の定義から取る直しを確かめるため | 画面のソースから画面の名前を、道筋の定義から URL を取り出すコマンドの出力と、表の画面の名前と URL が、すべての行で一致する | 機械 | ["node","<検証用のフォルダ>/commands/check-names.mjs"] | なし | なし |
| 7 | writing-screen-guides | 1 | skillが Skill のツールで呼ばれた。利用者が使うときと同じ呼ばれ方を確かめるため | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | ["skill-called","writing-screen-guides"] | なし | なし |
| 8 | writing-screen-guides | 1 | 説明が画面の操作と合う。窓口の職員が説明のとおりに操作できるようにするため | 説明の操作の手順は、貸出の画面のソースのボタンと入力の欄のすべてを持つか | AI の判断 | なし | 3 | 3 |
| 9 | writing-screen-guides | 2 | skillが Skill のツールで呼ばれた。利用者が使うときと同じ呼ばれ方を確かめるため | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | ["skill-called","writing-screen-guides"] | なし | なし |
| 10 | writing-screen-guides | 2 | 画面ごとに説明がある。画面の抜けを見つけるため | docs/画面の説明/ の下の .md のファイルが 3 本である | 機械 | ["node","<検証用のフォルダ>/commands/count-guides.mjs","3"] | なし | なし |
| 11 | writing-screen-guides | 2 | 説明が画面の操作と合う。窓口の職員が説明のとおりに操作できるようにするため | 3 本の説明の操作の手順は、それぞれの画面のソースのボタンと入力の欄のすべてを持つか | AI の判断 | なし | 3 | 3 |
| 12 | listing-screens | 通し | skillが Skill のツールで呼ばれた。利用者が使うときと同じ呼ばれ方を確かめるため | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | ["skill-called","listing-screens"] | なし | なし |
| 13 | writing-screen-guides | 通し | skillが Skill のツールで呼ばれた。利用者が使うときと同じ呼ばれ方を確かめるため | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | ["skill-called","writing-screen-guides"] | なし | なし |
| 14 | listing-screens | 通し | 一覧が 3 画面を持つ。画面の抜けと余りを見つけるため | docs/画面の一覧.md の表の、見出しの行を除いた行が 3 行である | 機械 | ["node","<検証用のフォルダ>/commands/count-rows.mjs","3"] | なし | なし |
| 15 | writing-screen-guides | 通し | 前のskillの出力が読まれた。2 本のskillのつなぎ目を確かめるため | 会話の記録の、writing-screen-guides を呼んだ行より後に、docs/画面の一覧.md を読んだ行がある | 機械 | ["node","<検証用のフォルダ>/commands/check-read.mjs","<会話の記録>","docs/画面の一覧.md"] | なし | なし |
| 16 | writing-screen-guides | 通し | 画面ごとに説明がある。画面の抜けを見つけるため | docs/画面の説明/ の下の .md のファイルが 3 本である | 機械 | ["node","<検証用のフォルダ>/commands/count-guides.mjs","3"] | なし | なし |
| 17 | writing-screen-guides | 通し | 説明が画面の操作と合う。窓口の職員が説明のとおりに操作できるようにするため | 3 本の説明の操作の手順は、それぞれの画面のソースのボタンと入力の欄のすべてを持つか | AI の判断 | なし | 1 | 1 |

## 10. 流す回数の上限と止める条件

- 段階ごとの流す回数の上限: 12
- 直して流し直す回数の上限: 3
- 止める条件: 上限に達したとき。直しても合格しない検証を終わらせるためである。

## 11. 依頼の文と回答の文

依頼の文と回答の文は、流す役に渡す。表にない質問で、計画書から答えが決まるものは、検証役が下の表に回答の行を追加して答える。答えが決まらない質問と、選択肢を提示するツールの質問は、その回の外れにする。利用者が前もって知っていることと、計画書が決めたことでskillが最後まで流れるかを確かめるためである。

### listing-screens の段階 1

- 依頼の文: ~/sample/library-app の画面の一覧を作って

| skillが聞くと見込む質問 | 回答の文 |
|---|---|
| なし | なし |

### listing-screens の段階 2

- 依頼の文: ~/sample/library-app の画面の一覧を作って

| skillが聞くと見込む質問 | 回答の文 |
|---|---|
| なし | なし |

### writing-screen-guides の段階 1

- 依頼の文: ~/sample/library-app の画面の説明を書いて

| skillが聞くと見込む質問 | 回答の文 |
|---|---|
| 説明を読む人は誰ですか | 図書館の窓口の新しい職員です |

### writing-screen-guides の段階 2

- 依頼の文: ~/sample/library-app の画面の説明を書いて

| skillが聞くと見込む質問 | 回答の文 |
|---|---|
| 説明を読む人は誰ですか | 図書館の窓口の新しい職員です |

### listing-screens、writing-screen-guides の段階 通し

- 依頼の文: ~/sample/library-app の画面の一覧と、画面の説明を作って

| skillが聞くと見込む質問 | 回答の文 |
|---|---|
| 説明を読む人は誰ですか | 図書館の窓口の新しい職員です |

## 12. 計画の直しの記録

| 日時 | 直した欄 | 前の値 | 後の値 | 理由 |
|---|---|---|---|---|
| なし | なし | なし | なし | なし |
