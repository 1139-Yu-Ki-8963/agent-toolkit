---
version: alpha
name: スキルの出力の見た目
description: スキルを使ったときに書き出される HTML と SVG の見た目の決まり(スキルの出力の見た目のルール)
colors:
  primary: "#1f4e8c"
  primary-soft: "#e8eef7"
  on-primary: "#ffffff"
  text: "#1f2328"
  text-sub: "#5b6470"
  surface: "#eef0f3"
  surface-card: "#ffffff"
  border: "#9aa1ab"
  border-row: "#e3e6ea"
  table-head: "#f0f2f5"
  code: "#eef1f5"
  error: "#b42318"
  error-soft: "#fdecea"
  warning: "#8a5300"
  warning-soft: "#fff4e0"
  success: "#166c2f"
  success-soft: "#e6f4ea"
  dark-primary: "#8fb3ec"
  dark-on-primary: "#16181c"
  dark-primary-soft: "#26344a"
  dark-text: "#e6e8eb"
  dark-text-sub: "#a2a9b3"
  dark-surface: "#0f1114"
  dark-surface-card: "#181b20"
  dark-border: "#5a626d"
  dark-border-row: "#2a2f36"
  dark-table-head: "#20242a"
  dark-code: "#20242a"
  dark-error: "#ff9a8f"
  dark-error-soft: "#3d2220"
  dark-warning: "#f2b866"
  dark-warning-soft: "#3b2c12"
  dark-success: "#7fd49a"
  dark-success-soft: "#173525"
typography:
  font-family:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
  font-family-mono:
    fontFamily: 'ui-monospace, Menlo, monospace'
  h1:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.4
  h2:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 19px
    fontWeight: 700
    lineHeight: 1.4
  h3:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.7
  menu:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.7
  caption:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
  code:
    fontFamily: 'ui-monospace, Menlo, monospace'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  body-md:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.7
  headline-lg:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.4
  tag:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 13px
    fontWeight: 600
  button-primary:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 15px
    fontWeight: 600
  button:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 15px
  table-head:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 13px
    fontWeight: 600
  nav-selected:
    fontFamily: '"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif'
    fontSize: 14px
    fontWeight: 400
rounded:
  sm: 6px
  md: 10px
  full: 999px
spacing:
  2xs: 2px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
components:
  card:
    backgroundColor: "{colors.surface-card}"
    rounded: "{rounded.md}"
    padding: 16px 20px
  tag:
    typography: "{typography.tag}"
    rounded: "{rounded.full}"
    padding: 2px 12px
  tag-fix:
    backgroundColor: "{colors.error-soft}"
    textColor: "{colors.error}"
    typography: "{typography.tag}"
    rounded: "{rounded.full}"
    padding: 2px 12px
  tag-warn:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    typography: "{typography.tag}"
    rounded: "{rounded.full}"
    padding: 2px 12px
  tag-ok:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    typography: "{typography.tag}"
    rounded: "{rounded.full}"
    padding: 2px 12px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-primary}"
    rounded: "{rounded.sm}"
    height: 44px
    padding: 0 20px
  button:
    backgroundColor: "{colors.surface-card}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: 44px
    padding: 0 20px
  code:
    backgroundColor: "{colors.code}"
    typography: "{typography.code}"
    rounded: "{rounded.sm}"
    padding: 2px 8px
  table:
    typography: "{typography.menu}"
  table-head:
    backgroundColor: "{colors.table-head}"
    textColor: "{colors.text-sub}"
    typography: "{typography.table-head}"
    padding: 8px 12px
  table-cell:
    typography: "{typography.menu}"
    padding: 8px 12px
  nav:
    backgroundColor: "{colors.surface-card}"
    typography: "{typography.menu}"
    rounded: "{rounded.sm}"
    padding: 8px 12px
  nav-selected:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary}"
    typography: "{typography.nav-selected}"
    rounded: "{rounded.sm}"
    padding: 8px 12px
---

# スキルの出力の見た目 のデザインの決まり

## Overview

スキルを使ったときに書き出される HTML と SVG の見た目を決める。承認された見た目の案(Claude デザイン「スキルの出力の見た目の統一」、2026-12-16 承認)の値を、1 つずつ 1 文で書いた決まりである。

## Colors

### Colors-01: リンク、主なボタン、選んだ項目の文字の色は、`colors.primary` の `#1f4e8c` とする
- 出典: S1 「リンク、主なボタン、選んだ項目の文字の色は、`colors.primary` の `#1f4e8c` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.primary` の役割に `#1f4e8c` を使う
- 違反の例: `colors.primary` の役割に `#333333` を使う

### Colors-02: メニューの選んだ項目の背景の色は、`colors.primary-soft` の `#e8eef7` とする
- 出典: S1 「メニューの選んだ項目の背景の色は、`colors.primary-soft` の `#e8eef7` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.primary-soft` の役割に `#e8eef7` を使う
- 違反の例: `colors.primary-soft` の役割に `#333333` を使う

### Colors-03: 主なボタンの文字の色は、`colors.on-primary` の `#ffffff` とする
- 出典: S1 「主なボタンの文字の色は、`colors.on-primary` の `#ffffff` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.on-primary` の役割に `#ffffff` を使う
- 違反の例: `colors.on-primary` の役割に `#333333` を使う

### Colors-04: 本文の文字の色は、`colors.text` の `#1f2328` とする
- 出典: S1 「本文の文字の色は、`colors.text` の `#1f2328` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.text` の役割に `#1f2328` を使う
- 違反の例: `colors.text` の役割に `#333333` を使う

### Colors-05: 補足の文字の色は、`colors.text-sub` の `#5b6470` とする
- 出典: S1 「補足の文字の色は、`colors.text-sub` の `#5b6470` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.text-sub` の役割に `#5b6470` を使う
- 違反の例: `colors.text-sub` の役割に `#333333` を使う

### Colors-06: ページの背景の色は、`colors.surface` の `#eef0f3` とする
- 出典: S1 「ページの背景の色は、`colors.surface` の `#eef0f3` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.surface` の役割に `#eef0f3` を使う
- 違反の例: `colors.surface` の役割に `#333333` を使う

### Colors-07: カードとメニューの面の色は、`colors.surface-card` の `#ffffff` とする
- 出典: S1 「カードとメニューの面の色は、`colors.surface-card` の `#ffffff` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.surface-card` の役割に `#ffffff` を使う
- 違反の例: `colors.surface-card` の役割に `#333333` を使う

### Colors-08: 罫線の色は、`colors.border` の `#9aa1ab` とする
- 出典: S1 「罫線の色は、`colors.border` の `#9aa1ab` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.border` の役割に `#9aa1ab` を使う
- 違反の例: `colors.border` の役割に `#333333` を使う

### Colors-09: 表の見出しの面の色は、`colors.table-head` の `#f0f2f5` とする
- 出典: S1 「表の見出しの面の色は、`colors.table-head` の `#f0f2f5` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.table-head` の役割に `#f0f2f5` を使う
- 違反の例: `colors.table-head` の役割に `#333333` を使う

### Colors-10: コードの面の色は、`colors.code` の `#eef1f5` とする
- 出典: S1 「コードの面の色は、`colors.code` の `#eef1f5` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.code` の役割に `#eef1f5` を使う
- 違反の例: `colors.code` の役割に `#333333` を使う

### Colors-11: 「直す」の文字の色は、`colors.error` の `#b42318` とする
- 出典: S1 「「直す」の文字の色は、`colors.error` の `#b42318` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.error` の役割に `#b42318` を使う
- 違反の例: `colors.error` の役割に `#333333` を使う

### Colors-12: 「直す」の面の色は、`colors.error-soft` の `#fdecea` とする
- 出典: S1 「「直す」の面の色は、`colors.error-soft` の `#fdecea` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.error-soft` の役割に `#fdecea` を使う
- 違反の例: `colors.error-soft` の役割に `#333333` を使う

### Colors-13: 「できれば直す」の文字の色は、`colors.warning` の `#8a5300` とする
- 出典: S1 「「できれば直す」の文字の色は、`colors.warning` の `#8a5300` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.warning` の役割に `#8a5300` を使う
- 違反の例: `colors.warning` の役割に `#333333` を使う

### Colors-14: 「できれば直す」の面の色は、`colors.warning-soft` の `#fff4e0` とする
- 出典: S1 「「できれば直す」の面の色は、`colors.warning-soft` の `#fff4e0` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.warning-soft` の役割に `#fff4e0` を使う
- 違反の例: `colors.warning-soft` の役割に `#333333` を使う

### Colors-15: 「合格」の文字の色は、`colors.success` の `#166c2f` とする
- 出典: S1 「「合格」の文字の色は、`colors.success` の `#166c2f` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.success` の役割に `#166c2f` を使う
- 違反の例: `colors.success` の役割に `#333333` を使う

### Colors-16: 「合格」の面の色は、`colors.success-soft` の `#e6f4ea` とする
- 出典: S1 「「合格」の面の色は、`colors.success-soft` の `#e6f4ea` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.success-soft` の役割に `#e6f4ea` を使う
- 違反の例: `colors.success-soft` の役割に `#333333` を使う

### Colors-17: ダークモードのリンク、主なボタン、選んだ項目の文字の色は、`colors.dark-primary` の `#8fb3ec` とする
- 出典: S1 「ダークモードのリンク、主なボタン、選んだ項目の文字の色は、`colors.dark-primary` の `#8fb3ec` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-primary` の役割に `#8fb3ec` を使う
- 違反の例: `colors.dark-primary` の役割に `#333333` を使う

### Colors-18: ダークモードの本文の文字の色は、`colors.dark-text` の `#e6e8eb` とする
- 出典: S1 「ダークモードの本文の文字の色は、`colors.dark-text` の `#e6e8eb` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-text` の役割に `#e6e8eb` を使う
- 違反の例: `colors.dark-text` の役割に `#333333` を使う

### Colors-19: ダークモードの補足の文字の色は、`colors.dark-text-sub` の `#a2a9b3` とする
- 出典: S1 「ダークモードの補足の文字の色は、`colors.dark-text-sub` の `#a2a9b3` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-text-sub` の役割に `#a2a9b3` を使う
- 違反の例: `colors.dark-text-sub` の役割に `#333333` を使う

### Colors-20: ダークモードのページの背景の色は、`colors.dark-surface` の `#0f1114` とする
- 出典: S1 「ダークモードのページの背景の色は、`colors.dark-surface` の `#0f1114` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-surface` の役割に `#0f1114` を使う
- 違反の例: `colors.dark-surface` の役割に `#333333` を使う

### Colors-21: ダークモードのカードとメニューの面の色は、`colors.dark-surface-card` の `#181b20` とする
- 出典: S1 「ダークモードのカードとメニューの面の色は、`colors.dark-surface-card` の `#181b20` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-surface-card` の役割に `#181b20` を使う
- 違反の例: `colors.dark-surface-card` の役割に `#333333` を使う

### Colors-22: ダークモードの罫線の色は、`colors.dark-border` の `#5a626d` とする
- 出典: S1 「ダークモードの罫線の色は、`colors.dark-border` の `#5a626d` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-border` の役割に `#5a626d` を使う
- 違反の例: `colors.dark-border` の役割に `#333333` を使う

### Colors-23: ダークモードの文字と背景の色の比は、4.5:1 以上とする
- 出典: S1 「ダークモードの文字と背景の色の比は、4.5:1 以上とする。」
- 重さ: 直す
- 確かめる場所: 画面
- 合格の例: ダークモードの白に近い本文 `#e6e8eb` と背景 `#0f1114`(比 4.5:1 以上)
- 違反の例: ダークモードの暗い灰色の文字 `#555555` と背景 `#0f1114`(比 4.5:1 未満)

### Colors-24: 表の中の行の区切りの線の色は、`colors.border-row` の `#e3e6ea` とする
- 出典: AI の案(2026-12-17、ユーザーの指示「表の中の行の区切りの線は薄い灰色 #e3e6ea」)
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.border-row` の役割に `#e3e6ea` を使う
- 違反の例: `colors.border-row` の役割に `#333333` を使う

### Colors-25: ダークモードの表の中の行の区切りの線の色は、`colors.dark-border-row` の `#2a2f36` とする
- 出典: AI の案(2026-12-17、ユーザーの指示「ダークモードも同じ考え(面の差は小さく、枠の線で境目を見せる)」)
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `colors.dark-border-row` の役割に `#2a2f36` を使う
- 違反の例: `colors.dark-border-row` の役割に `#333333` を使う

### Colors-26: 本文と補足の文字の色は、白の面とページの背景の上で、色の比を 4.5:1 以上とする
- 出典: AI の案(2026-12-17、ユーザーの指示「白の上でもページの背景の上でも、コントラスト比 4.5 以上」)
- 重さ: 直す
- 確かめる場所: 画面
- 合格の例: 補足の文字 `#5b6470` と白 `#ffffff`(比 6.00:1)、補足の文字 `#5b6470` とページの背景 `#eef0f3`(比 5.25:1)
- 違反の例: 補足の文字 `#9aa1ab` とページの背景 `#eef0f3`(比 4.5:1 未満)

## Typography

### Typography-01: 本文のフォントは、`typography.font-family` の `"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif` とし、外から読み込まない
- 出典: S1 「本文のフォントは、`typography.font-family` の `"Noto Sans JP", "Hiragino Sans", system-ui, sans-serif` とし、外から読み込まない。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `font-family: "Noto Sans JP", "Hiragino Sans", system-ui, sans-serif;`
- 違反の例: `font-family: Arial;`

### Typography-02: 等幅のフォントは、`typography.font-family-mono` の `ui-monospace, Menlo, monospace` とする
- 出典: S1 「等幅のフォントは、`typography.font-family-mono` の `ui-monospace, Menlo, monospace` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `font-family: ui-monospace, Menlo, monospace;`
- 違反の例: `font-family: Arial;`

### Typography-03: 見出し 1 は、`typography.h1` の 24px、太さ 700、行の高さ 1.4 とする
- 出典: S1 「見出し 1 は、`typography.h1` の 24px、太さ 700、行の高さ 1.4 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.h1` を 24px で書く
- 違反の例: `typography.h1` を別の大きさ(例 11px)で書く

### Typography-04: 見出し 2 は、`typography.h2` の 19px、太さ 700、行の高さ 1.4 とする
- 出典: S1 「見出し 2 は、`typography.h2` の 19px、太さ 700、行の高さ 1.4 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.h2` を 19px で書く
- 違反の例: `typography.h2` を別の大きさ(例 11px)で書く

### Typography-05: 見出し 3 は、`typography.h3` の 16px、太さ 600、行の高さ 1.5 とする
- 出典: S1 「見出し 3 は、`typography.h3` の 16px、太さ 600、行の高さ 1.5 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.h3` を 16px で書く
- 違反の例: `typography.h3` を別の大きさ(例 11px)で書く

### Typography-06: 本文は、`typography.body` の 15px、太さ 400、行の高さ 1.7 とする
- 出典: S1 「本文は、`typography.body` の 15px、太さ 400、行の高さ 1.7 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.body` を 15px で書く
- 違反の例: `typography.body` を別の大きさ(例 11px)で書く

### Typography-07: メニューと表の文字は、`typography.menu` の 14px、太さ 400、行の高さ 1.7 とする
- 出典: S1 「メニューと表の文字は、`typography.menu` の 14px、太さ 400、行の高さ 1.7 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.menu` を 14px で書く
- 違反の例: `typography.menu` を別の大きさ(例 11px)で書く

### Typography-08: 補足の文字は、`typography.caption` の 13px、太さ 400、行の高さ 1.6 とする
- 出典: S1 「補足の文字は、`typography.caption` の 13px、太さ 400、行の高さ 1.6 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.caption` を 13px で書く
- 違反の例: `typography.caption` を別の大きさ(例 11px)で書く

### Typography-09: コードの文字は、`typography.code` の 13px、太さ 400、行の高さ 1.5 とする
- 出典: S1 「コードの文字は、`typography.code` の 13px、太さ 400、行の高さ 1.5 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `typography.code` を 13px で書く
- 違反の例: `typography.code` を別の大きさ(例 11px)で書く

## Layout

### Layout-01: 余白 `spacing.2xs` は 2px とする
- 出典: S1 「余白 `spacing.2xs` は 2px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.2xs` を 2px で書く
- 違反の例: `spacing.2xs` を 5px で書く

### Layout-02: 余白 `spacing.xs` は 4px とする
- 出典: S1 「余白 `spacing.xs` は 4px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.xs` を 4px で書く
- 違反の例: `spacing.xs` を 7px で書く

### Layout-03: 余白 `spacing.sm` は 8px とする
- 出典: S1 「余白 `spacing.sm` は 8px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.sm` を 8px で書く
- 違反の例: `spacing.sm` を 11px で書く

### Layout-04: 余白 `spacing.md` は 12px とする
- 出典: S1 「余白 `spacing.md` は 12px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.md` を 12px で書く
- 違反の例: `spacing.md` を 15px で書く

### Layout-05: 余白 `spacing.lg` は 16px とする
- 出典: S1 「余白 `spacing.lg` は 16px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.lg` を 16px で書く
- 違反の例: `spacing.lg` を 19px で書く

### Layout-06: 余白 `spacing.xl` は 20px とする
- 出典: S1 「余白 `spacing.xl` は 20px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.xl` を 20px で書く
- 違反の例: `spacing.xl` を 23px で書く

### Layout-07: 余白 `spacing.2xl` は 24px とする
- 出典: S1 「余白 `spacing.2xl` は 24px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.2xl` を 24px で書く
- 違反の例: `spacing.2xl` を 27px で書く

### Layout-08: 余白 `spacing.3xl` は 32px とする
- 出典: S1 「余白 `spacing.3xl` は 32px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `spacing.3xl` を 32px で書く
- 違反の例: `spacing.3xl` を 35px で書く

## Elevation & Depth

規則なし

## Shapes

### Shapes-01: ボタン、入力、コードの角は、`rounded.sm` の 6px とする
- 出典: S1 「ボタン、入力、コードの角は、`rounded.sm` の 6px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `rounded.sm` を 6px で書く
- 違反の例: `rounded.sm` を 10px で書く

### Shapes-02: カードの角は、`rounded.md` の 10px とする
- 出典: S1 「カードの角は、`rounded.md` の 10px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `rounded.md` を 10px で書く
- 違反の例: `rounded.md` を 14px で書く

### Shapes-03: タグの角は、`rounded.full` の 999px とする
- 出典: S1 「タグの角は、`rounded.full` の 999px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `rounded.full` を 999px で書く
- 違反の例: `rounded.full` を 1003px で書く

## Motion

規則なし

## Components

### Components-01: カード `components.card` は、面を `colors.surface-card`、罫線を 1px の `colors.border`、角を `rounded.md`、内側の余白を 16px 20px とする
- 出典: S1 「カード `components.card` は、面を `colors.surface-card`、罫線を 1px の `colors.border`、角を `rounded.md`、内側の余白を 16px 20px とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.card` が、文の値のとおりの部品
- 違反の例: `components.card` が、文の値と違う値の部品

### Components-02: タグ `components.tag` は、13px、太さ 600、内側の余白 2px 12px、角を `rounded.full` とし、文字と面は、「直す」「できれば直す」「合格」の組にする
- 出典: S1 「タグ `components.tag` は、13px、太さ 600、内側の余白 2px 12px、角を `rounded.full` とし、文字と面は、「直す」「できれば直す」「合格」の組にする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.tag` が、文の値のとおりの部品
- 違反の例: `components.tag` が、文の値と違う値の部品

### Components-03: 主なボタン `components.button-primary` は、15px、高さ 44px 以上、内側の余白 0 20px、角を `rounded.sm`、面を `colors.primary`、文字を `colors.on-primary`、太さ 600 とする
- 出典: S1 「主なボタン `components.button-primary` は、15px、高さ 44px 以上、内側の余白 0 20px、角を `rounded.sm`、面を `colors.primary`、文字を `colors.on-primary`、太さ 600 とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.button-primary` が、文の値のとおりの部品
- 違反の例: `components.button-primary` が、文の値と違う値の部品

### Components-04: ボタン `components.button` は、15px、高さ 44px 以上、内側の余白 0 20px、角を `rounded.sm`、面を `colors.surface-card`、罫線を `colors.border` とする
- 出典: S1 「ボタン `components.button` は、15px、高さ 44px 以上、内側の余白 0 20px、角を `rounded.sm`、面を `colors.surface-card`、罫線を `colors.border` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.button` が、文の値のとおりの部品
- 違反の例: `components.button` が、文の値と違う値の部品

### Components-05: コード `components.code` は、等幅 13px、行の高さ 1.5、内側の余白 2px 8px、角を `rounded.sm`、面を `colors.code` とする
- 出典: S1 「コード `components.code` は、等幅 13px、行の高さ 1.5、内側の余白 2px 8px、角を `rounded.sm`、面を `colors.code` とする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.code` が、文の値のとおりの部品
- 違反の例: `components.code` が、文の値と違う値の部品

### Components-06: 表 `components.table` は、14px とし、見出しを 13px、太さ 600、文字 `colors.text-sub`、面 `colors.table-head` にし、セルの内側の余白を 8px 12px とし、見出しの下と行の間の罫線だけを 1px の `colors.border-row` とする
- 出典: S1 「表 `components.table` は、14px とし、見出しを 13px、太さ 600、文字 `colors.text-sub`、面 `colors.table-head` にし、セルの内側の余白を 8px 12px、行の間の罫線を 1px の `colors.border` とする。」。AI の案(2026-12-17、ユーザーの指示「白い枠の中の、表、項目の並び、集計の箱は、外側の線を持たず、区切りの線だけで分ける」)
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.table` が、文の値のとおりの部品
- 違反の例: `components.table` が、文の値と違う値の部品

### Components-07: メニュー `components.nav` は、項目を 14px、内側の余白 8px 12px、角 `rounded.sm` の文字だけの並びとし、選んだ項目とマウスを載せた項目は、面を `colors.primary-soft`、文字を `colors.primary` とし、選んだ項目の太さをふだんと同じ 400 とする
- 出典: S1 「メニュー `components.nav` は、面を `colors.surface-card`、項目を 14px、内側の余白 8px 12px、角を `rounded.sm` とし、選んだ項目は、面を `colors.primary-soft`、文字を `colors.primary`、太さ 600 とする。」。AI の案(2026-12-17、ユーザーの指示「サイドバーの項目は、1 つずつ線付きの箱にせず、文字の並びにする。選んでいる項目と、マウスを載せた項目だけ、薄い色の地で示す」)。S2 「D26: 選んだメニューの項目の太さ」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `components.nav` が、文の値のとおりの部品
- 違反の例: `components.nav` が、文の値と違う値の部品

### Components-08: div の部品 G012 は、`div.n`、`div.hit.n` のどれかの作りにする
- 出典: S2 「D7: div の部品 G012」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<div class="n">`
- 違反の例: `<div style="color:red">`

### Components-09: span の部品 G019 は、`span.cnt`、`span.cnt.hit` のどれかの作りにする
- 出典: S2 「D8: span の部品 G019」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="cnt">`
- 違反の例: `<span style="color:red">`

### Components-10: span の部品 G021 は、`span.tag`、`span.sev.tag`、`span.kind.tag`、`span.tag.w1`、`span.tag.w2`、`span.tag.w3`、`span.d-sample.tag`、`span.d-worst.tag`、`span.decide.tag` のどれかの作りにする
- 出典: S2 「D9: span の部品 G021」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="tag">`
- 違反の例: `<span style="color:red">`

### Components-11: a の部品 G038 は、`a.item`、`a.item.top`、`a.item.sub2` のどれかの作りにする
- 出典: S2 「D10: a の部品 G038」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<a class="item">`
- 違反の例: `<a style="color:red">`

### Components-12: table の部品 G040 は、`table.mx`、`table.mx.wide` のどれかの作りにする
- 出典: S2 「D11: table の部品 G040」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<table class="mx">`
- 違反の例: `<table style="color:red">`

### Components-13: span の部品 G044 は、`span.r-ok`、`span.r.r-ok` のどれかの作りにする
- 出典: S2 「D12: span の部品 G044」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="r-ok">`
- 違反の例: `<span style="color:red">`

### Components-14: td の部品 G050 は、`td.dim.mono`、`td.mono` のどれかの作りにする
- 出典: S2 「D13: td の部品 G050」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<td class="dim mono">`
- 違反の例: `<td style="color:red">`

### Components-15: span の部品 G052 は、`span.mark`、`span.mark.ok`、`span.mark.part`、`span.mark.no` のどれかの作りにする
- 出典: S2 「D14: span の部品 G052」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="mark">`
- 違反の例: `<span style="color:red">`

### Components-16: div の部品 G053 は、`div.lbl`、`div.lbl.warn` のどれかの作りにする
- 出典: S2 「D15: div の部品 G053」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<div class="lbl">`
- 違反の例: `<div style="color:red">`

### Components-17: div の部品 G069 は、`div.card`、`div.card.ng`、`div.card.ok` のどれかの作りにする
- 出典: S2 「D16: div の部品 G069」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<div class="card">`
- 違反の例: `<div style="color:red">`

### Components-18: span の部品 G076 は、`span.r-out`、`span.r.r-out` のどれかの作りにする
- 出典: S2 「D17: span の部品 G076」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="r-out">`
- 違反の例: `<span style="color:red">`

### Components-19: span の部品 G078 は、`span.sw`、`span.none.sw` のどれかの作りにする
- 出典: S2 「D18: span の部品 G078」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="sw">`
- 違反の例: `<span style="color:red">`

### Components-20: div の部品 G093 は、`div.kpi`、`div.kpi.warn` のどれかの作りにする
- 出典: S2 「D19: div の部品 G093」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<div class="kpi">`
- 違反の例: `<div style="color:red">`

### Components-21: span の部品 G102 は、`span.r-fix`、`span.r.r-fix` のどれかの作りにする
- 出典: S2 「D20: span の部品 G102」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="r-fix">`
- 違反の例: `<span style="color:red">`

### Components-22: article の部品 G103 は、`article.box.fix`、`article.box` のどれかの作りにする
- 出典: S2 「D21: article の部品 G103」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<article class="box fix">`
- 違反の例: `<article style="color:red">`

### Components-23: div の部品 G126 は、`div.stat`、`div.on.stat` のどれかの作りにする
- 出典: S2 「D22: div の部品 G126」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<div class="stat">`
- 違反の例: `<div style="color:red">`

### Components-24: div の部品 G139 は、`div.bt`、`div.bt.fixc` のどれかの作りにする
- 出典: S2 「D23: div の部品 G139」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<div class="bt">`
- 違反の例: `<div style="color:red">`

### Components-25: span の部品 G163 は、`span.r-decide`、`span.r.r-decide` のどれかの作りにする
- 出典: S2 「D24: span の部品 G163」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<span class="r-decide">`
- 違反の例: `<span style="color:red">`

### Components-26: カードの中のカードは、上の区切りの線 `colors.border-row` だけで分ける。目立たせたい 1 つのカードだけ、属性 `data-so-keep` で枠を残す
- 出典: AI の案(2026-12-17、ユーザーの指示「枠を重ねない。白い枠の中に、さらに線付きの枠を入れない。例外は、保留の理由のように、目立たせたい 1 つの箱だけとする」)
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `<section class="so-card"><article class="so-card">…</article></section>` の中のカードが、枠を持たない
- 違反の例: カードの中のカードが、`colors.border` の枠と面を持つ

### Components-27: コードは、1 行のまま表示し、入りきらないときは、そのコードの中で横に動かして読めるようにする
- 出典: AI の案(2026-12-17、ユーザーの指示「コマンド、日時、ファイルの場所のような、途中で切ってはいけない字は、途中で折り返さない。入りきらないときは、その箱の中で横に動かして読めるようにする(overflow-x: auto)」)
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `.so-code` が `white-space: nowrap` と `overflow-x: auto` を持つ
- 違反の例: コマンドが行の途中で折り返される

### Components-28: 出力の HTML は、画面の右上に、明るい表示と暗い表示の切り替えのボタン `.so-theme-toggle` を持つ
- 出典: AI の案(2026-12-19、ユーザーの指摘「切り替えのボタンがないのが悪いのでは？？それも必ずつける決まりにするべきでは？」と、案への「決まりにする」)
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: 出力の HTML の `<head>` が `skill-output-theme.js` の写しを持ち、利用者が `.so-theme-toggle` を押すと、`html` の属性 `data-theme` が `light` と `dark` で入れ替わる。利用者が選んだ表示は、次に開いたときも使われる
- 違反の例: 出力の HTML が暗い表示を OS の設定だけで選び、利用者は、ダークモードの PC で明るい表示に戻せない

### Components-29: 選んだ項目、押してあるボタン、マウスを載せた項目は、文字の太さをふだんと同じにし、面か文字の色で示す
- 出典: S2 「D27: 選んだ項目、押してあるボタン、マウスを載せた項目の文字の太さ」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `[aria-pressed="true"]{background:var(--so-accent-soft);color:var(--so-accent)}`
- 違反の例: `[aria-pressed="true"]{font-weight:600}`

### Components-30: 項目と欄の左に置く線は、1px の `colors.border` か `colors.border-row` とし、目立たせる欄は、面の色で示す
- 出典: S2 「D28: 項目と欄の左に置く線」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: `.reason{background:var(--so-warn-soft)}`
- 違反の例: `.reason{border-left:4px solid var(--so-warn)}`

## Accessibility

### Accessibility-01: 押せる部品の高さは、44px 以上とする
- 出典: S1 「押せる部品の高さは、44px 以上とする。」
- 重さ: 直す
- 確かめる場所: 画面
- 合格の例: 高さ 44px のボタン
- 違反の例: 高さ 32px のボタン

## Sources

- S1: スキルの出力の見た目のルール(場所: skill-factory/output/design-unification/ルール.md、version: 2062667b49adc101543f983b7bfcdb1e91737f8a04e237b7d2e4e25befb0b1ae)
- S2: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.md、version: b4a96e3413060b1ce4d8d44f51ce5fb0f1d994e185c8590d273585c62898f9fb)
