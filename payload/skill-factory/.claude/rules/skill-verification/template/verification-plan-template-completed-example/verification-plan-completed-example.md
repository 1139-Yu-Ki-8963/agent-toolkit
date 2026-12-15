---
paths:
  - "**/検証計画.md"
---

# 検証計画: listing-screens、writing-screen-guides

## 1. 対象

- 元のskill: listing-screens(置き場: ~/sample/skills/listing-screens/)
- 元のskill: writing-screen-guides(置き場: ~/sample/skills/writing-screen-guides/)
- コピーしたskill: ~/sample/library-app/.claude/skills/listing-screens/
- コピーしたskill: ~/sample/library-app/.claude/skills/writing-screen-guides/
- 検証用のフォルダ: ~/sample/verification/library-app/
- 題材: ~/sample/library-app/src/screens/

## 2. 前提条件と責務

| skill | 前提条件 | 責務 |
|---|---|---|
| listing-screens | 画面のソースがあるプロジェクト | 画面のソースの置き場を探し、画面の名前と URL を取り出す |
| writing-screen-guides | 画面のソースがあるプロジェクトと、画面の一覧 | 画面の一覧のファイルを探し、画面ごとの操作をソースから取り出す |

## 3. 確かめる順

| 順 | skill | 入力 | 用意した入力のファイルの置き場 |
|---|---|---|---|
| 1 | listing-screens | 題材 | なし |
| 2 | writing-screen-guides | 用意した入力のファイル | ~/sample/library-app/docs/画面の一覧.md(段階 1 は 1 画面、段階 2 は 3 画面の一覧を、流す前に置く) |

## 4. 段階

| 段階 | skill | 題材の範囲 |
|---|---|---|
| 1 | listing-screens | 貸出の画面 1 画面 |
| 2 | listing-screens | 貸出、返却、蔵書検索の 3 画面 |
| 1 | writing-screen-guides | 貸出の画面 1 画面 |
| 2 | writing-screen-guides | 貸出、返却、蔵書検索の 3 画面 |
| 通し | listing-screens、writing-screen-guides | 貸出、返却、蔵書検索の 3 画面 |

## 5. 期待値と合否の条件

| 番号 | skill | 段階 | 期待値 | 合否の条件 | 決まり方 | 流す回数 | 合格に要る「はい」の回数 |
|---|---|---|---|---|---|---|---|
| 1 | listing-screens | 1 | skillが Skill のツールで呼ばれた | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | なし | なし |
| 2 | listing-screens | 1 | 一覧が 1 画面を持つ | docs/画面の一覧.md の表の、見出しの行を除いた行が 1 行である | 機械 | なし | なし |
| 3 | listing-screens | 1 | 名前と URL が合う | 画面のソースから画面の名前と URL を取り出すコマンドの出力と、表の画面の名前と URL が、すべての行で一致する | 機械 | なし | なし |
| 4 | listing-screens | 2 | skillが Skill のツールで呼ばれた | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | なし | なし |
| 5 | listing-screens | 2 | 一覧が 3 画面を持つ | docs/画面の一覧.md の表の、見出しの行を除いた行が 3 行である | 機械 | なし | なし |
| 6 | listing-screens | 2 | 名前と URL が合う | 画面のソースから画面の名前と URL を取り出すコマンドの出力と、表の画面の名前と URL が、すべての行で一致する | 機械 | なし | なし |
| 7 | writing-screen-guides | 1 | skillが Skill のツールで呼ばれた | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | なし | なし |
| 8 | writing-screen-guides | 1 | 説明が画面の操作と合う | 説明の操作の手順は、貸出の画面のソースのボタンと入力の欄のすべてを持つか | AI の判断 | 3 | 3 |
| 9 | writing-screen-guides | 2 | skillが Skill のツールで呼ばれた | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | なし | なし |
| 10 | writing-screen-guides | 2 | 画面ごとに説明がある | docs/画面の説明/ の下の .md のファイルが 3 本である | 機械 | なし | なし |
| 11 | writing-screen-guides | 2 | 説明が画面の操作と合う | 3 本の説明の操作の手順は、それぞれの画面のソースのボタンと入力の欄のすべてを持つか | AI の判断 | 3 | 3 |
| 12 | listing-screens | 通し | skillが Skill のツールで呼ばれた | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | なし | なし |
| 13 | writing-screen-guides | 通し | skillが Skill のツールで呼ばれた | 会話の記録に、Skill のツールでこのskillを呼んだ行がある | 機械 | なし | なし |
| 14 | listing-screens | 通し | 一覧が 3 画面を持つ | docs/画面の一覧.md の表の、見出しの行を除いた行が 3 行である | 機械 | なし | なし |
| 15 | writing-screen-guides | 通し | 前のskillの出力が読まれた | 会話の記録に、docs/画面の一覧.md を読んだ行がある | 機械 | なし | なし |
| 16 | writing-screen-guides | 通し | 画面ごとに説明がある | docs/画面の説明/ の下の .md のファイルが 3 本である | 機械 | なし | なし |
| 17 | writing-screen-guides | 通し | 説明が画面の操作と合う | 3 本の説明の操作の手順は、それぞれの画面のソースのボタンと入力の欄のすべてを持つか | AI の判断 | 3 | 3 |

## 6. 流す回数の上限と止める条件

- 段階ごとの流す回数の上限: 12
- 直して流し直す回数の上限: 3
- 止める条件: 上限に達したとき

## 7. 依頼の文と回答の文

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

## 8. 計画の直しの記録

| 日時 | 直した欄 | 前の値 | 後の値 | 理由 |
|---|---|---|---|---|
| なし | | | | |
