# DESIGN.md の形

このファイルは、このスキルが読む DESIGN.md の形を決めます。形は、Google の DESIGN.md の仕様の形に、規則を番号で指すための規則の塊と、出典の一覧を追加した形です。

## 目次

- ファイルの置き場と名前
- 全体の形
- 規則の書き方

## ファイルの置き場と名前

- DESIGN.md は、プロジェクトの直下に置く。
- ファイルの名前は `DESIGN.md` とする。

## 全体の形

DESIGN.md は、頭の front matter と、本文の節を、この順に持つ。

```markdown
---
version: alpha
name: <プロジェクトの名前>
description: <プロジェクトの画面の一言の説明>
colors:
  primary: "#0017C1"
  text: "#1A1A1C"
typography:
  body-md:
    fontFamily: Example Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.7
rounded:
  sm: 4px
spacing:
  sm: 8px
  md: 16px
---

# <プロジェクトの名前> のデザインの決まり

## Overview
## Colors
## Typography
## Layout
## Elevation & Depth
## Shapes
## Motion
## Components
## Accessibility
## Sources
```

- front matter のトークンは、平らなキーで書く。このスキルは、`colors`、`rounded`、`spacing` の値と、`typography` の各名前の `fontSize` の値を、lint の許す値にする。
- 色の値は、`#RRGGBB` などの CSS の色で書く。大きさの値は、`px`、`em`、`rem` のどれかの単位を付けた文字列で書く(例: `16px`)。
- 本文の節は、上の 10 個の `## ` の見出しを、この順に持つ。`## Colors` から `## Accessibility` までの 8 個の節は、規則の塊を置く。当たる規則がない節は、見出しの下に「規則なし」とだけ書く。
- 規則の番号の頭の語は、節ごとに決まる。`## Colors` は `Colors`、`## Typography` は `Typography`、`## Layout` は `Layout`、`## Elevation & Depth` は `Elevation`、`## Shapes` は `Shapes`、`## Motion` は `Motion`、`## Components` は `Components`、`## Accessibility` は `Accessibility` とする。

## 規則の書き方

規則を置く 8 個の節の中の規則は、1 つずつ、次の形の塊で書く。

```markdown
### Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする
- 出典: S1 「<ルールの文書の文の引用>」
- 決まりの対象: どの画面でも、本文の文字の色
- 重さ: 直す
- 確かめる場所: 画面
- 合格の例: 白の背景に `#1A1A1C` の本文(比 17.4:1)
- 違反の例: 白の背景に `#999999` の本文(比 2.9:1)
```

- 規則の見出しは、`### <番号の頭の語>-<2 桁以上の番号>: <規則の文>` とする。番号は、節ごとに 01 から振る。
- 消した規則の見出しは、`### <番号の頭の語>-<2 桁以上の番号>: (消した規則)` の形で残る。このスキルは、この見出しを規則の件数に数えない。
- 規則の文は、合否が 1 つに決まる文で書く。数値の基準があるときは、数値と単位を書く。
- 塊は、次の行を持つ。行「決まりの対象」は、決まりの対象があるときだけ、出典の次に置く。
  - 出典: `## Sources` の番号と、ルールの文書の文の引用
  - 決まりの対象(あるときだけ): その決まりが、どの画面のどの部分についての決まりかを言う 1 行
  - 重さ: 「直す」か「できれば直す」
  - 確かめる場所: 「コード」「画面」「コードと画面」のどれか。「画面」は、画面の写真か、画面で測った値で確かめる規則である。
  - 合格の例: 規則に合う値か書き方の例を 1 つ
  - 違反の例: 規則に外れる値か書き方の例を 1 つ
- このスキルは、行「確かめる場所」が「コード」か「コードと画面」の規則を、lint に写せる候補にする。
