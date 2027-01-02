# DESIGN.md の形

このファイルは、generating-design-md-and-system-html が書き、checking-ui-against-design-md が読む `DESIGN.md` の形を決めます。2 本のスキルは、同じ中身のこのファイルを、それぞれの `references/` に持ちます。

この形は、Google の DESIGN.md の仕様に従い、規則を番号で指すための規則の塊と、出典の一覧を、仕様が認める「仕様にない節」として追加した形です。

## 目次

- 元にした Google の仕様の版
- ファイルの置き場と名前
- 全体の形
- 規則の書き方
- 食い違う規則の書き残し
- Google の検査のパッケージでの検査
- DESIGN.md に入れない決まり

## 元にした Google の仕様の版

- 検査のパッケージ: npm の `@google/design.md` の `0.5.0`
- 仕様の版: `version: alpha`
- 仕様の中身の sha256: `35232f2b714a4b74760e989d521da0a9ebb608f1a5ac3ae20e8853c3311bb113`(`design.md spec` が出す文の sha256)

generating-design-md-and-system-html は、Google の DESIGN.md の仕様の版を確かめる phase で、上の版の `@google/design.md` をスキルのフォルダの `.tools/` に入れて使う。npm の最新版が上の版と違うときは、最新版を一時フォルダに入れ、`design.md spec` が出す文の sha256 を、上の値と比べる。値が違うときは、Google の仕様がこの形を作った版から変わったので、最新版の版と、仕様が違うことをチャットに表示し、上の版のまま進める。ツールのフォルダのパッケージは上の版に固定で、検査はこの版が行うので、最新版の仕様の変更は、書く DESIGN.md の検査の結果を変えない。値が同じときも、上の版のまま進める。スキルを更新する人は、仕様の違いを `design.md spec` で確かめ、この形を新しい仕様に直し、上の 3 つの値と SKILL.md の「前提ツール」の版を書き換える。

## ファイルの置き場と名前

- `DESIGN.md` は、プロジェクトの直下に置く。
- ファイルの名前は、`DESIGN.md` とする。

## 全体の形

`DESIGN.md` は、頭の front matter と、本文の節を、この順に持つ。

```markdown
---
version: alpha
name: <プロジェクトの名前>
description: <プロジェクトの画面の一言の説明>
colors:
  primary: "#0017C1"
  on-primary: "#FFFFFF"
  text: "#1A1A1C"
typography:
  headline-lg:
    fontFamily: Example Sans
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.5
  body-md:
    fontFamily: Example Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.7
rounded:
  sm: 4px
  md: 8px
spacing:
  sm: 8px
  md: 16px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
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

### front matter

- front matter のキーは、Google の仕様のキー(`version`、`name`、`description`、`colors`、`typography`、`rounded`、`spacing`、`components`、`motion`、`omitted`)だけとする。`version` は、`alpha` とする。トークンは、front matter の平らなキーで書く。`colors`、`typography`、`rounded`、`spacing` の中の入れ子の組(`light`、`sm` のような名前の組)と、本文の中の ` ```yaml ` のコードブロックでのトークンの定義は、この形が書かない。既にある `DESIGN.md` が持つ入れ子の組とコードブロックは、下の既にある `DESIGN.md` から残すものとして残す。コードブロックが定義したトップレベルのキー(例: `colors`)は、front matter に重ねて書かない(`design.md lint` が「front matter とコードブロックの両方に同じキーがある」警告を出す)。コードブロックに追加するトークンは、そのコードブロックに追加する。checking-ui-against-design-md は、front matter のトークンだけを読む。
- 色の値は、ルールの文書か既にある `DESIGN.md` が書いた形のまま、Google の仕様が認める CSS の色(`#RRGGBB`、`#RRGGBBAA`、`rgba()`、`transparent` など)で書く。ルールの文書が色を言葉だけで書いたとき(例: 「4% white」)は、`#RRGGBB` か `rgba()` に書き直す。`colors` は、`primary` を持つ。ただし、`primary` の値が、既にある `DESIGN.md` にもルールの文書(デザインの文書と決定の記録)にもないときは、推測で埋めずに書かない(Google の検査のパッケージは `missing-primary` の warning を出す)。
- グラデーション(`linear-gradient()`、`radial-gradient()`)は、色ではないので `colors` に置かない。部品の `backgroundColor` に置くときは、ルールの文書の文字の並びのまま書く。パッケージは、グラデーションの背景の比を出さない。
- `typography` は、名前付きのトークン(例: `headline-lg`、`body-md`、`label-sm`)ごとに、`fontFamily`、`fontSize`、`fontWeight`、`lineHeight`、`letterSpacing` のうち、ルールの文書か既にある `DESIGN.md` に値があるキーを持つ。値がないキーは、書かない。
- 大きさの値は、`px`、`em`、`rem` のどれかの単位を付けた文字列で書く(例: `16px`)。`lineHeight` は、単位のない倍率(例: `1.7`)でもよい。
- `components` の値は、ほかのトークンを `{colors.primary}` の形で指すか、値をそのまま書く。部品のトークンの名前は、`backgroundColor`、`textColor`、`typography`、`rounded`、`padding`、`size`、`height`、`width` とする。
- トークンの名前は、Google の仕様の勧める名前(色は `primary`、`secondary`、`tertiary`、`neutral`、`surface`、`on-surface`、`error`、文字は `headline-lg`、`body-md`、`label-md` のような名前、角の丸みは `none`、`sm`、`md`、`lg`、`xl`、`full`)を先に使う。勧める名前に当たらない値は、ルールの文書の名前を英小文字とハイフンにした名前で書く。
- `motion` は、ルールの文書に動きの時間と速さの値(`duration`、`delay`、`timingFunction`)があるときだけ書く。値がないときは、キーを書かず、`omitted` にも書かない。
- ルールの文書に値がないキー(`colors` と `motion` を除く)は、キーを書かず、`omitted` に `section` と `reason: ルールの文書に値がない` の組で書く。

### 本文の節

- 本文の節は、上の 10 個の `## ` の見出しを、この順に持つ。前の 8 個(`## Motion` を含む)は Google の仕様の節で、後ろの 2 個(`## Accessibility`、`## Sources`)は、この形が追加した、仕様にない節である。`## Motion` は、Google の仕様の節 `## Motion & Micro-interaction` の別名で、`## Components` の前に置く(@google/design.md の `section-order` が、`## Components` を `## Motion & Micro-interaction` の前に置いた DESIGN.md に警告を出すため)。Google の仕様の節 `## Voice & Content Strategy` と `## Do's and Don'ts` は、新しく置かない。既にある `DESIGN.md` が `## Voice & Content Strategy` か `## Do's and Don'ts` を持つときは、下の既にある `DESIGN.md` から残す見出しの決まりのとおりに、その節を中身ごと、既にある位置のまま残す。そのときは、追加する `## Accessibility` を `## Components` の後ろで `## Do's and Don'ts` の前に置き、`## Sources` を最後に置く。
- `## Overview` は、プロジェクトの画面がどう見えるべきかの説明を、ルールの文書の言葉から 1〜3 文で書く。規則の塊は置かない。この 1〜3 文のほかに、ルールの文書の使う条件が求める出典の行と加工した旨の行、雛形が置いた仮の値の説明の行を置いてよい。
- `## Colors` から `## Accessibility` までの 8 個の節は、規則の塊を置く節である。当たる規則がない節は、見出しの下に「規則なし」とだけ書く。
- 節ごとの規則の番号の頭の語は、次のとおりとする。
  - `## Colors`: `Colors`
  - `## Typography`: `Typography`
  - `## Layout`: `Layout`(余白とレイアウトの規則)
  - `## Elevation & Depth`: `Elevation`(影と重なりの規則)
  - `## Shapes`: `Shapes`(角の丸みと形の規則)
  - `## Motion`: `Motion`(動きの規則)
  - `## Components`: `Components`(部品の規則)
  - `## Accessibility`: `Accessibility`(使いやすさの規則)
- 1 つの決まりが 2 つ以上の節に当たるとき(例: 文字と背景の色の比は、`## Colors` にも `## Accessibility` にも当たる)は、ルールの文書がその決まりを書いた章に当たる節に置く。ルールの文書の色の章の決まりは `## Colors`、アクセシビリティの章の決まりは `## Accessibility` とする。
- `## Sources` は、読んだすべてのルールの文書の一覧である。規則が 0 件のルールの文書も入れる。1 つの文書を、次の形の 1 行で書く。`S1`、`S2` の番号は、読んだ順に付ける。`version` は、読んだルールの文書の中身の sha256 とし、同じ版かどうかはこの値で比べる。

```markdown
- S1: <ルールの文書の題名>(場所: <ルールの文書のパスか URL>、version: <ルールの文書の中身の sha256>)
```

- 既にある `DESIGN.md` から残したキー、見出し、文には、この節の決まりを当てない。文章の形で書かれた既にある `DESIGN.md` に規則を追加するときは、本文の既にある文をそのまま残し、front matter を先頭に追加し、追加する規則を上の節に書く。既にある見出しが上の見出しと同じ語か、Google の仕様の別名(`Brand & Style` は `Overview`、`Layout & Spacing` は `Layout`、`Elevation` は `Elevation & Depth`、`Motion & Micro-interaction` と `Motion & Micro-interactions` は `Motion`)のときは、その節に追加する。既に文がある節に追加する規則の塊は、その節の既にある文の後ろ(次の `## ` の見出しの前)に、空行を 1 行あけて置く。上の 10 個の見出しのうち既にある `DESIGN.md` にない見出しは、この順の位置に追加し、既にある見出しの順は変えない。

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

- 規則の見出しは、「`### <番号の頭の語>-<2 桁以上の番号>: <規則の文>`」の形とする。番号の頭の語は、上の「本文の節」の対応のとおりとする。番号は、節ごとに 01 から振り、99 の次は 100 とする。
- 一度付けた規則の番号は、変えない。規則を消したときは、塊を消し、見出しだけを `### <番号の頭の語>-<2 桁以上の番号>: (消した規則)` の形で残す。消した規則の番号は、次の規則に使わない。節の最も大きい番号を決めるときは、この見出しも数える。checking-ui-against-design-md の指摘は、この番号で規則を指す。
- 規則の文は、合否が 1 つに決まる文で書く。数値の基準があるときは、数値と単位を書く。
- 塊は、次の 5 つの行を、この順に持つ。行「決まりの対象」は、決まりの対象があるときだけ、出典の次に置く。
  - 出典: `## Sources` の番号と、ルールの文書の文の引用。ルールの文書がフォルダか ZIP のときは、番号と引用の間に、その中のファイルの相対パスを置く(例: `S1 foundations/color/index.md 「…」`)。ルールの文書がなく、既にあった `DESIGN.md` から引き継いだ規則は、「既存の DESIGN.md」と書く。
  - 決まりの対象(あるときだけ): その決まりが、どの画面のどの部分についての決まりかを 1 行で書く(例: 「どの画面でも、本文の文字の色」)。決定の記録の項目「決まりの対象」が空のときは、行を書かない。
  - `重さ`: 「直す」か「できれば直す」。ルールの文書が「しなければならない」の強さで書いた規則は「直す」、「望ましい」の強さで書いた規則は「できれば直す」とする。
  - 確かめる場所: 「コード」「画面」「コードと画面」のどれか 1 つ。「画面」は、画面の写真か、画面で測った値で確かめる規則である。
  - 合格の例: 規則に合う値か書き方の例を 1 つ。
  - 違反の例: 規則に外れる値か書き方の例を 1 つ。
- front matter のトークンを使う規則は、規則の文でトークンの名前を指す(例: 「本文の文字の色は `colors.text` とする」)。

## 食い違う規則の書き残し

2 つ以上のルールの文書が食い違うときと、1 つのルールの文書の中の 2 つの決まりが食い違うとき、採らなかった側の決まりは、採った規則の塊の最後に、次の行を追加して書き残す。ルールの文書がフォルダか ZIP のときは、番号と引用の間に、その中のファイルの相対パスを置く。

```markdown
- 採らなかった決まり: S2 「<採らなかった文の引用>」(採らなかった理由: <理由>)
```

## Google の検査のパッケージでの検査

- `DESIGN.md` は、`design.md lint --format json <DESIGN.md のパス>` の結果の `summary.errors` が 0 の状態とする。このパッケージは、`summary.errors` が 0 のときは終了コード 0 を、1 以上のときは終了コード 1 を返す。合否は `summary.errors` で決め、終了コードが 0 と 1 のどちらでもないときと、出力が JSON でないときは、検査ができなかったものとする。
- `error` の指摘(例: 指したトークンがない `broken-ref`)は、すべて直す。
- `contrast-ratio` の `warning`(部品の背景の色と文字の色の比が 4.5:1 より小さい)は、出どころで次の 4 つに分け、`new` だけを直す。generating-design-md-and-system-html は、スクリプト `scripts/決まり/まとめ.sql/classify-contrast-findings.sql` でこの 4 つに分ける。
  - `translucent`: 背景か文字の色が半透明で、`colors.surface`(`#RRGGBB` でないときは `#FFFFFF`)に重ねた比が 4.5:1 以上の warning。パッケージは半透明の色を下の色に重ねずに比を出すので、この warning はパッケージの誤りである。
  - `existing`: 既にある `DESIGN.md` を同じパッケージで検査した結果に、`path` と `message` が一字一句同じ warning がある warning。
  - `rule-document`: ルールの文書を同じパッケージで検査した結果に、`path` と `message` が一字一句同じ warning がある warning。
  - `new`: 上の 3 つのどれでもない warning。
- そのほかの `warning`(例: どの部品も使わないトークンの `orphaned-tokens`)は、ルールの文書の値のとおりなら残す。

## DESIGN.md に入れない決まり

次の 3 種類の決まりは、`DESIGN.md` に入れない。generating-design-md-and-system-html は、その決まりを `DESIGN.md` に入れず、結果のフォルダにも書かない(出典と入れなかった理由を持つ一覧は、一時フォルダに書いて、終わるときに消す)。

- 図や画像だけで書かれていて、文で書き直せない決まり
- 規則を置く 8 個の節のどれにも当たらない決まり(例: 開発の体制、文書の更新の手順)
- 画面のファイルでも画面でも、合否が 1 つに決まらない決まり
