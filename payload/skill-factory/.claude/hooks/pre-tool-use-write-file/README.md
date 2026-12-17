# pre-tool-use-write-file

## 設定のファイルへの登録

| 項目 | 値 |
|---|---|
| 発火点 | PreToolUse |
| matcher | `Edit\|Write\|NotebookEdit` |
| command | `node "$CLAUDE_PROJECT_DIR/.claude/hooks/pre-tool-use-write-file.js"` |
| timeout | 60 |

## スクリプトがする検査

| 検査の名前 | 確かめること | 対象のファイルの条件 | 根拠の規約集と規則の観点 | 使うコマンドとファイル | 返す結果の種類(`kind`) | テスト |
|---|---|---|---|---|---|---|
| blockUnguidedSkillWrite | 書き込む先がテスト計画書を持つスキルのファイルのとき、会話の記録に、そのファイルを書き換えてよいスキルを使った跡がある | `skills/tests/<スキルの名前>/テスト計画書.md` を持つスキルの `skills/<スキルの名前>/` の下のファイルと、そのテスト計画書。作業フォルダの `output/<スキルの名前>/tests/テスト計画書.md` を持つスキルの `output/<スキルの名前>/` の下のファイル(直下の `tests/`、`ui/`、`要件定義書.md`、`分割設計書.md`、`構成の案.md`、`依頼の一覧.md` を除く。スキルのフォルダの直下の `guide.html` は、generating-skill-guide のスクリプトが作る生成物なので、どちらのスキルでも除く)と、そのテスト計画書 | 規約集 thinking-rule の規則「テストの不合格から、テスト対象のスキルとテスト計画書を直すときは、決まった手順の中でだけ直す」 | `hooks/pre-tool-use-write-file/skill-guard.js` | `violation` | 「blockUnguidedSkillWrite: 結果を返す」と「blockUnguidedSkillWrite: 結果を返さない」と「blockUnguidedSkillWrite: guide.html で結果を返さない」 |

## 入力

| 標準入力の JSON の項目 | 使い方 |
|---|---|
| `hook_event_name` | `PreToolUse` であることを確かめる |
| `tool_input.file_path` | 書き込む先のファイルの判定に使う |
| `tool_input.notebook_path` | NotebookEdit の書き込む先のファイルの判定に使う |
| `transcript_path` | 親の会話の記録から、Skill のツールの呼び出しを探す |
| `agent_id` | サブエージェントの会話の記録のパスを作り、その中から SKILL.md を読んだ跡を探す |

## 出力

| スクリプトが終わる場合 | 終了コード | 出力先 | 出力の形 |
|---|---|---|---|
| 標準入力が JSON として読めない | 0 | なし | なし |
| `hook_event_name` が `PreToolUse` 以外 | 0 | なし | なし |
| 結果が 0 件 | 0 | なし | なし |
| `violation` が 1 件以上 | 2 | 標準エラー | まとめた文章 |

## スクリプトの動作の確かめ方

確かめる人は、`node --test hooks/pre-tool-use-write-file/pre-tool-use-write-file.test.js` を実行し、すべてのテストが合格することを確かめる。
