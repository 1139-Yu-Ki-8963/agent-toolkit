---
paths:
  - "**/hooks/**"
  - "**/rules/hook-writing/**"
---

# post-tool-use-write-file

## 設定のファイルへの登録

| 項目 | 値 |
|---|---|
| 発火点 | PostToolUse |
| matcher | `Edit\|Write` |
| command | `node <hook のフォルダ>/post-tool-use-write-file.js` |
| timeout | 60 |

## スクリプトがする検査

| 検査の名前 | 確かめること | 対象のファイルの条件 | 根拠の規約集と規則の観点 | 使うコマンドとファイル | 返す結果の種類(`kind`) | テスト |
|---|---|---|---|---|---|---|
| checkLinks | ファイルの中の相対パスのリンク先が存在する | `.md` | なし | なし | `violation` | 「checkLinks: 結果を返す」と「checkLinks: 結果を返さない」 |
| checkHookRequires | スクリプトの `require` の相対パスが、すべて `hooks/` の下を指す | `hooks/` の下の `.js` | 規約集 hook-writing-rule の規則「hooks/ の中のどこに置くか」 | なし | `violation` | 「checkHookRequires: 結果を返す」と「checkHookRequires: 結果を返さない」 |
| checkHookTests | README の検査の表の列「テスト」の名前が、すべてテストのファイルにある | `hooks/` の下の `.js` と README | 規約集 hook-writing-rule の規則「スクリプト、README、点検の依頼の文が持つもの」 | なし | `violation` | 「checkHookTests: 結果を返す」と「checkHookTests: 結果を返さない」 |
| checkBannedWords | ファイルの文に、禁止語の辞書の語がない。HTML は、見える文だけを確かめ、指摘の行の番号は HTML の行の番号とする。textlint が備わっていないときは、検査をしていないことと入れ方を `prompt` で伝える | `.md`、`.html`、`.htm` | なし | `post-tool-use-write-file/run-textlint.js`、`post-tool-use-write-file/html-text.js`、textlint の `textlint.js` | `violation`(textlint が備わっていないときは `prompt`) | 「checkBannedWords: 結果を返す」と「checkBannedWords: 結果を返さない」 |

## 入力

| 標準入力の JSON の項目 | 使い方 |
|---|---|
| `hook_event_name` | `PostToolUse` であることを確かめる |
| `tool_input.file_path` | 対象のファイルの条件の判定と、全文の読み込みに使う |

## 出力

| スクリプトが終わる場合 | 終了コード | 出力先 | 出力の形 |
|---|---|---|---|
| 標準入力が JSON として読めない | 0 | なし | なし |
| `hook_event_name` が `PostToolUse` 以外 | 0 | なし | なし |
| 結果が 0 件 | 0 | なし | なし |
| `violation` が 1 件以上 | 2 | 標準エラー | まとめた文章 |
| `prompt` だけ | 0 | 標準出力 | `hookSpecificOutput.additionalContext` にまとめた文章を入れた JSON |

## スクリプトの動作の確かめ方

確かめる人は、`node --test hooks/post-tool-use-write-file/post-tool-use-write-file.test.js` を実行し、すべてのテストが合格することを確かめる。
