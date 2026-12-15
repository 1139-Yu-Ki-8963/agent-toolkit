---
version: alpha
name: example-shop
description: 例のお店の通信販売の画面
colors:
  primary: "#0017C1"
  on-primary: "#FFFFFF"
  text: "#1A1A1C"
rounded:
  sm: 4px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
omitted:
  - section: typography
    reason: ルールの文書に値がない
  - section: spacing
    reason: ルールの文書に値がない
---

# example-shop のデザインの決まり

## Overview
本文は濃い墨の色で読みやすく書き、主な操作は青の塗りのボタン 1 つで示す。
## Colors
### Colors-01: 本文の文字の色は `colors.text` とする
- 出典: S2 「本文のテキストには、Sumi-900 を使用します。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `color: #1A1A1C;`
- 違反の例: `color: #333333;`
## Typography
規則なし
## Layout
規則なし
## Elevation & Depth
規則なし
## Shapes
規則なし
## Components
### Components-01: 塗りのボタンは、1 つの画面に 1 つとする
- 出典: S1 「塗りボタンは、原則として 1 画面に 1 つとします。」
- 重さ: できれば直す
- 確かめる場所: 画面
- 合格の例: 塗りのボタン 1 つと、枠線のボタン 2 つの画面
- 違反の例: 塗りのボタンが 3 つ並ぶ画面
## Motion
規則なし
## Accessibility
規則なし
## Sources
- S1: ボタン(場所: https://example.com/design-system/button/、version: 3f2a…)
- S2: 色(場所: docs/design-system/color.md、version: 9c1d…)
