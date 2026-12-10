#!/usr/bin/env node
// 目的: check-intermediate-names.mjs が、受け渡す値の表と情報の欄の文が合う SKILL.md で 0 を、名前と step の番号の食い違いで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空の SKILL.md を一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "check-intermediate-names.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-check-intermediate-names-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let f = 0;
const t = (code, args, want, name) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); const out = r.stdout + r.stderr; if (r.status !== code || (want && !out.includes(want))) { console.log(`失敗: ${name}(終了コード ${r.status})`); f = 1; } else console.log(`成功: ${name}`); };
const w = (name, body) => { const p = join(D, name); writeFileSync(p, body); return p; };
const ok = `---
name: trying-fixture
description: 試しの SKILL.md。
---

# 試しの確認

## 全体像

- 目的: スクリプトを試す。

### 開始時の入力

| 項目 | 入力の種類 | 必須か任意か | 受け取り方 | 読み取れないときの動作 |
|---|---|---|---|---|
| パス | ユーザーのチャット入力 | 必須 | 依頼の文面 | 中止する(step 2-1) |

### 受け渡す値

| 名前 | 出す step | 使う step |
|---|---|---|
| 読んだパス | 2-1 | 2-2、3-1 |
| 直したい点 | 2-2 | 2-1(step 2-2 から戻ったときだけ) |

### 中間成果物

なし

### 最終出力

| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |
|---|---|---|---|
| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |

### 流れ

| phase | 名前 | step |
|---|---|---|
| 1 | 全スキル共通の決まりの読み込み | 1-1 |
| 2 | 入力の確定 | 2-1 から 2-2 |
| 3 | 最終出力の確認とユーザーへの完了の報告 | 3-1 |

## 前提ツール

なし

## 使用するスクリプト

なし

## 使用するリファレンス

なし

## phase 1 全スキル共通の決まりの読み込み

### step 1-1 全スキル共通の決まりを読む

#### 手順

\`\`\`\`markdown
\`\`\`text
### step 9-9 コードブロックの中の見出し
\`\`\`
\`\`\`\`

#### ── step 1-1 の情報 ──

- 入力: なし
- 出力: なし

## phase 2 入力の確定

### step 2-1 依頼を読み取る

#### 手順

パスを読み取る。

#### ── step 2-1 の情報 ──

- 入力: 開始時の入力のパスを受け取る。step 2-2 から戻ったときだけ、step 2-2 で受け取った直したい点も受け取る
- 出力: 読んだパスを step 2-2 と 3-1 へ渡す

### step 2-2 パスを確かめる [ユーザー確認]

#### ユーザーに見せる文面

確かめる。

#### 手順

確かめる。

#### ── step 2-2 の情報 ──

- 入力: 読んだパスを step 2-1 から受け取る
- 出力: 直したい点を step 2-1 へ渡す

## phase 3 最終出力の確認とユーザーへの完了の報告

### step 3-1 ユーザーに完了を報告する

#### 手順

報告する。

#### ── step 3-1 の情報 ──

- 入力: step 2-1 で作った読んだパスを受け取る
- 出力: ユーザーへの完了の報告をチャットに表示する
`;
t(0, [w("ok.md", ok)], "", "正しい SKILL.md は指摘なし");
t(1, [w("use.md", ok.replace("| 読んだパス | 2-1 | 2-2、3-1 |", "| 読んだパス | 2-1 | 2-2 |"))], "step 3-1 の入力の文に「読んだパス」があるが、受け渡す値の表の使う step に 3-1 がない", "表の使う step にない入力");
t(1, [w("to.md", ok.replace("- 出力: 読んだパスを step 2-2 と 3-1 へ渡す", "- 出力: 読んだパスを step 2-2 と 3-2 へ渡す"))], "「読んだパス」の step 3-2 が、受け渡す値の表の使う step にない", "出力の文の step の番号の違い");
t(1, [w("miss.md", ok.replace("- 入力: 読んだパスを step 2-1 から受け取る", "- 入力: なし"))], "「読んだパス」の使う step 2-2 の入力の文に、この名前がない", "入力の文にない名前");
t(0, [w("sub.md", ok.replace("| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |", "| 読んだパスの表 | チャットへの表示(成果物の表示) | 見出し「読んだパスの表」 | いいえ |\n| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |").replace("- 入力: 読んだパスを step 2-1 から受け取る\n- 出力: なし", "- 入力: 読んだパスの表を step 2-2 から受け取る\n- 出力: なし"))], "", "受け渡す値の名前が最終出力の名前の一部でも指摘なし");
t(0, [w("in.md", ok.replace("| パス | ユーザーのチャット入力 | 必須 | 依頼の文面 | 中止する(step 2-1) |", "| パス | ユーザーのチャット入力 | 必須 | 依頼の文面 | 中止する(step 2-1) |\n| 読んだパスの元 | ユーザーのチャット入力 | 任意 | 依頼の文面 | 既定の値を使う(値: なし、step 2-1) |").replace("- 入力: 開始時の入力のパスを受け取る。", "- 入力: 開始時の入力のパスと読んだパスの元を受け取る。"))], "", "受け渡す値の名前が開始時の入力の項目の一部でも指摘なし");
t(2, [join(D, "none.md")], "使い方", "ないファイルは呼び出しの誤り");
t(2, [], "使い方", "引数なしは呼び出しの誤り");
process.exit(f);
