# 公開承認台帳

payload（public リポジトリ）への同期対象資産の承認状況を管理する台帳。
sync-manifest.json への mapping 追加は本台帳での承認を前提とする。

## 運用規則

1. sync-manifest.json に mirror / file mapping を追加する前に、当該資産に環境固有のパス・秘密情報・プロジェクト固有の名前が含まれないことを確かめ、本台帳に承認記録を追加する
2. 承認なしの mapping 追加を禁止する
3. 除外判定された資産は manifest から mapping を削除し、payload からも除去する

## 閉鎖した bundle: claudecode-global-setup（2026-09-29）

正本 `~/agent-home` の 2026-09-20 の全面解体で、スキル・規約・サブエージェント・hook の正本がなくなり、配布物だけが残っていたため、bundle 全体（payload、deploy-manifest.json、install.mjs、ポータル生成、公開安全テスト）を閉じた。ユーザーの決定。以下の「スキル（agent-home/skills/）」「ルール」「エージェント」「Codex ポータブル設定」の節は、閉鎖前の承認の履歴として残す。現在の同期対象は、「public-skills」の節だけである。reverse-docs-skills、claude-code-template、explanation-slides-kit、ai-consulting-toolkit は 2026-09-29 にユーザーの決定で公開をやめ、payload と manifest から除いた。

## スキル（agent-home/skills/）（閉鎖済み。履歴）

| スキル名 | 承認状況 | 承認根拠 | manifest 追加コミット | 備考 |
|---|---|---|---|---|
| managing-agent-configs | 承認済み | 初期同期対象 | beeebf1 以前 | |
| parallel-dev-worktree | 承認済み | beeebf1 で追加 | beeebf1 (2026-07-13) | |
| grouping-commits | 承認済み | beeebf1 で追加 | beeebf1 (2026-07-13) | |
| adding-textlint-dictionary-terms | 除外（未承認） | 正本 ~/agent-home の 2026-09-20 の全面解体で削除。payload と manifest から除去 | beeebf1 (2026-07-13) | 2026-09-29 に除外 |
| subagent-investigation-checklist | 除外（未承認） | 正本 ~/agent-home の 2026-09-20 の全面解体で削除。payload と manifest から除去 | beeebf1 (2026-07-13) | 2026-09-29 に除外 |
| eliciting-plan-tacit-knowledge | 承認済み | beeebf1 で追加 | beeebf1 (2026-07-13) | |
| generating-explanation-html-slides | 承認済み | 815d818 で追加 | 815d818 (2026-07-14) | manifest に重複エントリあり（修正済み） |
| managing-session-workflow | 承認済み | セッション契約・ランタイム分岐・完了証拠を公開再レビュー | 本公開変更 | Codex/Claude 共通のルーティング責務。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| transcribing-images | 除外（未承認） | 正本 ~/agent-home の 2026-09-20 の全面解体で削除。payload と manifest から除去 | 本公開変更 | 2026-09-29 に除外。旧 source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| orchestrating-dev-flow | 承認済み | 指摘対応表・回帰・公開完了ゲートを公開再レビュー | 本公開変更 | 既存実装フローの補強。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| creating-new-project | 除外（未承認） | 公開可否レビュー未実施 | 3c44814 (2026-07-15) | 未収載補完として無断追加。manifest・payload から除去済み |
| frontend-design | 除外（未承認） | 公開可否レビュー未実施 | 3c44814 (2026-07-15) | 同上 |
| managing-github-issues | 除外（未承認） | 公開可否レビュー未実施 | 3c44814 (2026-07-15) | 同上 |
| reviewing-against-rules | 除外（未承認） | 公開可否レビュー未実施 | 3c44814 (2026-07-15) | 同上 |
| reviewing-public-readiness | 除外（未承認） | 公開可否レビュー未実施 | 3c44814 (2026-07-15) | 同上 |
| reviewing-single-pr-with-inline-comments | 除外（未承認） | 公開可否レビュー未実施 | 3c44814 (2026-07-15) | 同上 |
| drafting-skill-with-template | 承認済み | ユーザーの公開の承認(2026-10-21)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| fixing-skill | 承認済み | ユーザーの公開の承認(2026-10-21)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| fixing-test-plan | 承認済み | ユーザーの公開の承認(2026-10-21)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| fixing-markdown-document | 承認済み | ユーザーの公開の承認(2026-10-21)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| checking-markdown-document-with-rules | 承認済み | ユーザーの公開の承認(2026-10-21)。混入の照合(step 4-1)で 0 件 | source: public-skills |

## ルール（agent-home/rules/）

mirror モード（`~/agent-home/rules` → `payload/.../agent-home/rules`）で全量同期。beeebf1 (2026-07-13) で一括追加。`local-environment` は payload-artifacts.json で除外済み。

### always（常時注入・公開ミラー）

| ルールパス | 承認状況 | 備考 |
|---|---|---|
| always/agent-config/review | 承認済み（mirror 一括） | managing スキル実行ゲート |
| always/agent/coding-principles | 承認済み（mirror 一括） | コーディング原則 |
| always/agent/global-config-change | 承認済み（mirror 一括） | グローバル設定変更運用 |
| always/agent/subagent-selection | 承認済み（mirror 一括） | サブエージェント委任規約 |
| always/gate/phase-step-task | 承認済み（本公開変更で再レビュー） | phase 突入タスクゲート。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| always/infra/pre-bash-dispatch | 承認済み（mirror 一括） | Bash 実行前ディスパッチ |
| always/naming/commit-branch | 承認済み（mirror 一括） | コミット・ブランチ命名 |
| always/naming/common-principles | 承認済み（mirror 一括） | 共通命名原則 |
| always/placement/directory-structure | 承認済み（mirror 一括） | ディレクトリ構成ガード |
| always/placement/file-guard | 承認済み（mirror 一括） | ファイル配置ガード |
| always/placement/flow-context-guard | 承認済み（mirror 一括） | flow-values.yml 配置ガード |
| always/response/guard | 承認済み（mirror 一括） | 応答品質ガード |
| always/response/language | 承認済み（mirror 一括） | 応答言語・文体規約 |
| always/review-checklist/meaningful-key-naming | 承認済み（mirror 一括） | 意味キー規約 |
| always/review-checklist/term-explanation | 承認済み（mirror 一括） | 略称使用禁止 |
| always/review-checklist/text-dictionary | 承認済み（mirror 一括） | 文章置き換え辞書 |
| always/session/infra | 承認済み（mirror 一括） | セッション基盤 |
| always/session/workflow-gate | 承認済み（本公開変更で再レビュー） | 毎ターンの workflow コンテキスト供給・状態・完了ゲート。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |

### scoped（パス条件付き・公開ミラー）

| ルールパス | 承認状況 | 備考 |
|---|---|---|
| scoped/agent-config/claude-md | 承認済み（mirror 一括） | CLAUDE.md 保護 |
| scoped/agent-config/hooks | 承認済み（mirror 一括） | hook 配置アーキ規約 |
| scoped/agent-config/placement | 承認済み（mirror 一括） | 設定層配置判定 |
| scoped/agent-config/project-structure | 承認済み（mirror 一括） | プロジェクト構造 |
| scoped/agent-config/review-checklist | 承認済み（mirror 一括） | レビュー観点統治 |
| scoped/dev-flow/gate | 承認済み（本公開変更で再レビュー） | 実装フローゲート。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| scoped/dev-flow/worktree | 承認済み（mirror 一括） | worktree 運用 |
| scoped/portal/page-conventions | 承認済み（mirror 一括） | ポータルページ規約 |
| scoped/review-checklist/business-content/common | 承認済み（mirror 一括） | ビジネス資料品質基準 |
| scoped/review-checklist/code/common | 承認済み（mirror 一括） | コード共通観点 |
| scoped/review-checklist/code/test | 承認済み（mirror 一括） | テスト観点 |
| scoped/review-checklist/code/ui | 承認済み（mirror 一括） | UI 観点 |
| scoped/review-checklist/document/common | 承認済み（mirror 一括） | 文書共通観点 |
| scoped/review-checklist/document/html-output | 承認済み（mirror 一括） | HTML 出力規約 |
| scoped/review-checklist/report/common | 承認済み（mirror 一括） | 報告書観点 |
| scoped/routines/test-completion | 承認済み（mirror 一括） | テスト完了ルーティン |
| scoped/tooling/shell | 承認済み（mirror 一括） | シェルスクリプト規約 |
| scoped/review-checklist/code/catalog-site/design-notes.txt | 承認済み（公開安全 cleanup） | origin/main に残存した内部プロジェクト固有名のみ汎用化。規約内容・判断根拠は不変 |

## エージェント（agent-home/agents/）

mirror モード（`~/agent-home/agents` → `payload/.../agent-home/agents`）で全量同期。beeebf1 (2026-07-13) で一括追加。

| エージェント名 | 承認状況 | 分類 | 備考 |
|---|---|---|---|
| brain | 承認済み（mirror 一括） | 計画系 | 計画立案・タスク分解 |
| worker-sonnet | 承認済み（mirror 一括） | 実行系 | ファイル作成・修正 |
| worker-haiku | 承認済み（mirror 一括） | 実行系 | コマンド実行・結果報告 |
| investigator | 承認済み（mirror 一括） | 調査系 | 読み取り専用調査 |
| researcher | 承認済み（mirror 一括） | 調査系 | 外部情報収集 |
| plan-comprehension-prober | 承認済み（mirror 一括） | 調査系 | 計画初見読解 |
| code-reviewer | 承認済み（mirror 一括） | 判定系 | コード照合 |
| document-reviewer | 承認済み（mirror 一括） | 判定系 | 文書照合 |
| business-content-reviewer | 承認済み（mirror 一括） | 判定系 | 顧客資料照合 |
| report-reviewer | 承認済み（mirror 一括） | 判定系 | 調査報告検証 |

## 支援ツール（ai-driven-development-setup）（閉鎖済み 2026-09-29。履歴。正本 ~/Projects/ai-driven-development-setup が存在しないため、ユーザーの決定で payload と manifest から除いた）

| 資産 | 承認状況 | 承認根拠 | manifest 追加コミット | 備考 |
|---|---|---|---|---|
| .claude/skills（派生した機能 7 つ） | 承認済み | 公開可否レビュー（12 カテゴリの機密検査）を 2026-09-03 に実施し INFO。禁止語・固有パス・author を確認 | 本公開変更 | 定義（docs/）は配らない。delivery-payload は未作成のため対象外 |
| README.md | 承認済み | 公開可否レビュー（12 カテゴリの機密検査）を 2026-09-03 に実施し INFO。禁止語・固有パス・author を確認 | 本公開変更 | 定義（docs/）は配らない。delivery-payload は未作成のため対象外 |

## Codex ポータブル設定

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| agent-home/config/codex/hook-command-adapter.sh | 承認済み | 偽 bootstrap 廃止とイベント検証を再レビュー | `--runtime codex\|all` で配布。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| agent-home/config/codex/hook-command-adapter.test.sh | 承認済み | adapter 回帰テストとして再レビュー | 配布後の自己診断に利用可能。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| agent-home/config/codex/hooks-registry.json | 承認済み | 公開対象 hook の最小集合として再レビュー | `$HOME` 基準のポータブル registry。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |
| codex-config/hooks.json | 承認済み | Codex hook 形状・既存設定 merge をレビュー | opt-in、既存設定を backup して merge。source: agent-home@532d7102520022ba81e04ee9e7f96eb9b1254fbe |

## public-skills（~/Projects/public-skills/.claude/ を mirror）

| スキル名 | 承認状況 | 承認根拠 | 備考 |
| fixing-skill | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| fixing-test-plan | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| checking-markdown-document-with-rules | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| fixing-markdown-document | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| rewrite-pink-elephants | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| reporting-daily-results | 承認済み | ユーザーの公開の指示(2026-11-06)。環境固有のパス、秘密情報、プロジェクト固有の名前なし | source: agent-home@ea4f59b9 |
| checking-ui-with-rules | 承認済み | ユーザーの指示(2026-11-17)「公開用のskillに入れたい」「A で進める」。写したあとの grep で /Users/、agent-home、~/Projects は 0 件、メールアドレスの形はテストの見本の t@example.com の 1 件だけ | source: skill-factory output/2026-11-17-1148 |
| fixing-ui-with-rules | 承認済み | ユーザーの指示(2026-11-17)「公開用のskillに入れたい」「A で進める」。写したあとの grep で /Users/、agent-home、~/Projects、メールアドレスの形は 0 件 | source: skill-factory output/2026-11-17-1148 |
|---|---|---|---|
| reporting-textlint-findings | 承認済み | 初期同期対象（2026-09-15） | |
| drafting-skill-with-template（旧 creating-agent-skills） | 承認済み | ユーザーの公開指示（2026-09-29）。環境固有のパスなし。実行者の検証 8 回で必須要件すべて ○。2026-09-30 に新規作成だけへ縮小し、drafting-skill-with-template に改名 | source: agent-home@09baffc、public-skills@bee2543 |
| testing-agent-skills | 承認済み | ユーザーの公開指示（2026-09-29）。成果物は一時フォルダに書き終了時に消す。環境固有のパスなし | source: agent-home@8a3313c、public-skills@68984d1 |
| managing-textlint-banned-words | 承認済み | ユーザーの公開の承認(2026-10-09)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| checking-skill-with-template | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| converting-mermaid-md-to-html | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| designing-skill-test-cases | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| designing-skill-test-scenarios | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| fixing-skill-from-test-results | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| fixing-skill-with-template | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| revising-skill-writing-rule | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| testing-skill-with-template | 承認済み | ユーザーの公開の承認(2026-10-14)。混入の照合(step 3-8)で 0 件 | source: public-skills |
| defining-skill-requirements | 承認済み | ユーザーの公開の承認(2026-10-23)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| designing-skill-structure | 承認済み | ユーザーの公開の承認(2026-10-23)。混入の照合(step 4-1)で 0 件 | source: public-skills |
| designing-skill-phases | 承認済み | ユーザーの公開の承認(2026-10-23)。混入の照合(step 4-1)で 0 件 | source: public-skills |

| reviewing-agent-skills | 承認済み | 3 分割で新設（2026-09-30）。環境固有のパスなし。実行者の検証 2 シナリオで必須要件すべて ○、結果を変える点 0 件 | source: agent-home@09baffc、public-skills@bee2543 |
| agent-skill-templates | 除外（廃止） | 2026-10-01 に rules/agent-skill へ移して廃止。payload と manifest から除去 | |
| rules/skill-writing（規約 9 本、雛形 2 本、記入例 1 本。スキルではない） | 承認済み | 2026-10-01。旧 agent-skill を改名し、構成（structure）・書き方（writing）・雛形（templates）で分ける。環境固有のパスなし | mirror ~/Projects/public-skills/rules。source: agent-home@e45a7b7 |

### 2026-10-05 の構成変更

| 対象 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| .claude/ 配下の構成 | 承認済み | ユーザーの指示（2026-10-05）。規約の paths はプロジェクト内のファイルにしか効かないため、~/.claude/ への複製をやめ、プロジェクトの .claude/ に置く形に改めた | 旧 rules/ と skills/ は削除 |
| rules/skill-writing（旧 skill-writing-compact。規約 1 ファイル版 42 規則、雛形、完成例。2026-10-05 に改名） | 承認済み | zip 版を正とし、paths を .claude/skills/**/* と .claude/rules/skill-writing-compact/**/* に書き換え。環境固有のパスなし | source: agent-home、public-skills@33dfb31 |
| drafting-skill-with-template（zip 版 + step 1-1 の realpath） | 承認済み | 検証者で規約と照合し違反 0 件。環境固有のパスなし | 同上 |
| checking-skill-against-rules（旧 reviewing-agent-skills の置き換え） | 承認済み | 検証者で規約と照合し違反 0 件。環境固有のパスなし | 同上 |
| designing-skill-tests | 承認済み | 検証者で規約と照合し違反 0 件。環境固有のパスなし（作業フォルダ基準） | 同上 |
| testing-agent-skills（作り直し） | 承認済み | 検証者で規約と照合し違反 0 件。環境固有のパスなし | 同上 |
| reviewing-agent-skills、rules/skill-writing（12 本版） | 除外 | 2026-10-05 にユーザーの指示で公開をやめた | payload と manifest から除去 |

### 2026-10-09 の追加

| 対象 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| スキル開発の流れ.md(スキルではない。流れの解説の文書) | 承認済み | ユーザーの公開指示(2026-10-09「公開までして」)。環境固有のパスなし(grep で /Users/、MacPro、agent-home が 0 件) | file。source: public-skills@8e3b8a1 |
| スキル開発の流れ.html(スキルではない。流れの解説図。フェーズを選ぶと使うスキルと中身が出る) | 承認済み | ユーザーの公開指示(2026-10-09「公開してよ」)。環境固有のパスなし(grep で /Users/、MacPro、agent-home が 0 件)。外から読むのは Google Fonts だけ | file。source: public-skills@e592f4a |
| スキル開発の流れ-ver2.html(スキルではない。11 の工程を 1 列に並べ、スキルを押すと中身が開く図) | 承認済み | ユーザーの公開指示(2026-10-09「ver2として、新規作成して公開して」)。github、アカウント名、/Users/、MacPro、agent-home が 0 件 | file。source: public-skills@cbca5be |

### 2026-10-14 の変更

| 対象 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| docs/(流れ、提案、履歴の 3 フォルダ。上の 2026-10-09 に承認した流れの md と html 2 本、提案/、各スキルの要件、テストの前提の状態に関する問題、フィードバックへの修正対応の履歴、新しい「消した規則の記録.md」を収める) | 承認済み | ユーザーの指示(2026-10-14「案 A(推奨): docs/で進めて」)。ルートの個別の file mapping 6 行と 提案/ の mirror を、docs の mirror 1 行に置き換えた。実体のない 変更履歴.md の行は消した | mirror。source: public-skills(2026-10-14 の整理) |

### 2026-10-26 の整理(skill-factory にあるものを外す)

| 対象 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| .claude/rules/(skill-testing、skill-writing、text-writing、thinking)と .claude/hooks/(3 本) | 除外 | ユーザーの指示(2026-10-26「正しく修正して公開しろ」)。payload/skill-factory にあるものと重複するため、public-skills から消した | payload と manifest から除去 |
| .claude/rules/behavior | 承認済み | ユーザーの指示(2026-10-26)。skill-factory にない常時読み込みの規約。`~/.claude/` を `$HOME/.claude/` に置き換え、混入の照合で 0 件 | source: agent-home/rules/behavior |
| README.md | 承認済み | 収録スキル 4 本と規約 3 フォルダの構成に書き換え。環境固有のパスなし | file |

## ai-consulting-toolkit（公開の再開 2026-10-05）

2026-09-29 に公開をやめた ai-consulting-toolkit を、ユーザーの決定（2026-10-05）で再び公開する。正本は `~/Projects/ai-consulting-toolkit`（ローカルのみ、リモートなし）。公開前の検査（2026-10-05）: 秘密情報・メールアドレス・`/Users/` のパスなし。ポータルのデータは A 社〜J 社の架空のプロトタイプ。`clients/` は空で、settings.json の hook も対象外。`~/agent-home` への言及が consult-ai-config-doctor の参照資料（解体済みスキルへの古いリンク 5 行）と解説スライド 1 本の図にあるが、秘密ではなく前回の公開版にも含まれていたため、そのまま公開する。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| .claude/skills（consult-* 14 本、shared、setup-claude-multi-auth） | 承認済み | 前回公開済み（7f37fd98 以前）の範囲を再承認。上記の検査 | mirror |
| docs（01〜14） | 承認済み | 同上。14_案件フォルダ設計 は 2026-10-05 に新設。特定の案件の名前・資料を含まない | mirror |
| portal | 承認済み | 同上。データは架空のプロトタイプ | mirror |
| templates/案件雛形 | 承認済み | 2026-10-05 に新設。置き換え用の名前（<課題名> など）だけで、案件固有の情報なし | mirror。新規 |
| README.md | 承認済み | 道具箱の入口。固有パスなし | file。新規 |
| CLAUDE.md、.claude/rules、.claude/settings.json | 除外 | `~/agent-home` の規約への参照と、ローカルの hook を含むため公開しない | |

## skill-factory（~/Projects/skill-factory を、リンクの実体から mirror）

| 対象 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| .claude/rules/(text-writing、thinking、skill-or-rule、skill-writing、skill-testing、skill-making-flow) | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合で 0 件 | 2026-11-13 に写し元を ~/Projects/skill-factory/.claude/rules/<名前> に変えた(リンクの実体は agent-home/rules) |
| .claude/rules/(behavior、rule-writing、hook-writing、skill-factory-skill-naming、ui-design) | 承認済み | ユーザーの指示(2026-11-13「両方やれ」)。README の前提の規約 11 フォルダを揃える。--check-artifacts で 0 件 | 2026-11-13 に追加。source: ~/Projects/skill-factory/.claude/rules/<名前> |
| .claude/skills/(段階が使う 10 本) | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合で 0 件 | 2026-11-13 に写し元を ~/Projects/skill-factory/.claude/skills/<名前> に変えた(agent-home/skills にはもうない) |
| .claude/skills/(補助の 3 本と reporting-daily-results) | 承認済み | ユーザーの公開の承認(2026-10-26、2026-11-11) | source: agent-home/skills |
| .claude/skills/(updating-skill-factory-ui-state、drawing-skill-factory-figure) | 承認済み | ユーザーの公開の承認(2026-10-26) | source: ~/Projects/skill-factory/output/<名前>(SKILL.md と references/ だけ) |
| .claude/hooks/、.claude/settings.json、README.md | 承認済み | ユーザーの公開の承認(2026-10-26)。混入の照合で 0 件 | 2026-11-13 に hooks の写し元を ~/Projects/skill-factory/.claude/hooks の mirror に変え、ビルダー scripts/build-skill-factory-hooks.mjs を消した(hook の中に agent-home のパスがなくなった) |
| docs/ | 除外 | ユーザーの決定(2026-11-13「ドキュメントは公開する必要ない」) | 2026-11-13 に payload と manifest から除去 |
| ui/(server.mjs、index.html、デザイントークン.css、はじめに.md、段階ごとのスキルと規約.json、example/) | 承認済み | ユーザーの公開の承認(2026-10-26)。デザイントークン.css は index.html が読むため 2026-11-13 に追加。example の見本の環境固有のパスを <skill-factory のパス> に直し、--check-artifacts で 0 件 | source: ~/Projects/skill-factory/ui |
| ui/tests/(git が持つ 14 ファイルと fixtures/、git-hooks/、lib/) | 承認済み | ユーザーの指示(2026-11-13)。ui/test.sh が ui/tests/ に変わったため。実行の記録のフォルダ(2026-*)と node_modules は含めない | 2026-11-13 に追加。source: ~/Projects/skill-factory/ui/tests |

## skill-static-checker(~/Projects/skill-static-checker を mirror)

| 対象 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| .claude/skills/(scoring-skill-structure-and-danger と、tests/ のテスト計画書) | 承認済み | ユーザーの指示(2026-11-19)「公開まで進めて」「skill-static-checker を新しい GitHub のリポジトリにして push、toolkitのみで公開」。写したあとの grep で、/Users/ の後に名前が続く形、agent-home、~/Projects、メールアドレスの形は 0 件。--check-artifacts で 0 件 | 2026-11-19 に追加。source: skill-static-checker@7bb5d9b |
| sample-reports/(報告の HTML 2 本) | 承認済み | 同上。この PC のパスを <skill-factory のパス> と <作業用のフォルダ> に置き換えた | 2026-11-19 に追加。source: skill-static-checker@7bb5d9b |
| README.md | 承認済み | 同上。.claude/rules/ のシンボリックリンクは写さない | file |
| .claude/skills/(checking-skill-duplication と、tests/ のテスト計画書 2 本と判定の記録 2 本) | 承認済み | ユーザーの選択(2026-11-20)「a」(公開の README のリンク先の 2 つのファイルを写しの設定に足し、承認の記録を直して push する候補)。写したあとの grep で、この PC のパス、アカウント名、一時フォルダのパスは 0 件。--check-artifacts で 0 件 | 2026-11-20 に追加。source: skill-static-checker@1118a07 |
| sample-reports/(報告の HTML 4 本。2026-11-19 の 2 本を置き換え) | 承認済み | 同上。この PC のパスを <skill-factory のパス> と <作業用のフォルダ> に置き換えた | 2026-11-20 に追加。source: skill-static-checker@1118a07 |
| スキルとツールの責務.html、SkillEvaluator との対応.md | 承認済み | 同上。README.md がリンクで指すファイル。2026-11-21 に、ユーザーの承認「はい」で、スキルとツールの責務.html の step 4-2 の文を直したものに替えた | 2026-11-20 に追加。file。source: skill-static-checker@b105554 |

## slide-creator-studio(公開の開始 2026-11-14)

Claude デザイン(Artifact の型「Design」)の上にスライドを作るスキル 4 本と、規約 slide-writing-rule、デザインシステム「墨と赤」、その見本の一式。正本は `~/Projects/slide-creator-studio`(ローカルのみ、リモートなし)。公開前の検査(2026-11-14): `/Users/`、`agent-home`、メールアドレスの照合で 0 件。見本のスライドと確認用の画像の中身は、架空の内容。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| .claude/skills(creating-claude-design-slide、checking-one-slide-one-message、checking-slide-story、assembling-claude-design-slides) | 承認済み | ユーザーの指示(2026-11-14「toolkitに新規フォルダとして、公開までしろ」)。上記の検査 | mirror。新規 |
| .claude/rules/slide-writing(規約、デザインシステム、見本) | 承認済み | 同上 | mirror。新規 |
| README.md | 承認済み | 同上。環境固有のパスなし | file。新規 |
| slides/(スキルの試しで作ったスライド) | 除外 | 試しの成果物で、配布物ではない | manifest に入れない。2026-11-16 に、slides/2026-11-14_理想のAI駆動開発/理想のAI駆動開発スライド.html の 1 本だけを公開に変えた(下の節)。同日、slides/ を output-slides/ に名前を変え、公開は payload/ の mirror に変えた(下の節「公開の仕組みの変更」) |

## basic-design-factory(公開の開始 2026-11-16)

AI 駆動開発の工程ごとに作る資料と、用意する順の、縦の図の HTML 1 本。正本は `~/Projects/basic-design-factory`(ローカルのみ、git のリポジトリではない)。公開前の検査(2026-11-16): `payload-forbidden-content.json` の forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。外から読むのは Google Fonts だけ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| slides/2026-11-14_AI駆動開発で作る資料/html/工程ごとに作る資料と、用意する順.html | 承認済み | ユーザーの指示(2026-11-16「HTMLをtoolkitのpayloadで公開したい」「Aで、4 件も写す」)。上記の検査 | file。新規。payload/basic-design-factory/ に置く |
| slides/2026-11-14_AI駆動開発で作る資料/ のほかのファイル(build/、板の .dc.html、確認用の画像、html/AI駆動開発で作る資料.html) | 除外 | 依頼は縦の図の HTML 1 本だけ | manifest に入れない |
| docs/、output/、.claude/ | 除外 | 配布物ではない | manifest に入れない |

## basic-design-factory の資料の名前の変更(2026-11-16)

資料「工程ごとに作る資料と、用意する順」の名前を、「AI 駆動開発フローの資料マップ」に変えた。上の節の行は、2026-11-16 に承認した記録として残す。中身は、図の題(h1)と HTML の title だけが変わり、公開前の検査の結果は上の節と同じ(forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。外から読むのは Google Fonts だけ)。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| slides/2026-11-14_AI駆動開発で作る資料/html/AI駆動開発フローの資料マップ.html | 承認済み | ユーザーの指示(2026-11-16「A で全部変える」: 名前を「AI 駆動開発フローの資料マップ」にする)。上記の検査 | file。html/工程ごとに作る資料と、用意する順.html から名前を変えた。古いパスは payload から消した |

## slide-creator-studio の資料「理想の AI駆動開発」(公開の開始 2026-11-16)

Claude デザインに作った 10 枚を、1 つの HTML ファイルにまとめたもの。正本は `~/Projects/slide-creator-studio/slides/2026-11-14_理想のAI駆動開発/`。公開前の検査(2026-11-16): `payload-forbidden-content.json` の forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。外から読むのは Google Fonts だけ。内容は一般論で、特定の案件の名前を持たない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| slides/2026-11-14_理想のAI駆動開発/理想のAI駆動開発スライド.html | 承認済み | ユーザーの指示(2026-11-16「toolkitのpayloadで公開されている状態にして」)。上記の検査 | file。新規。これまで除外していた slides/ のうち、この 1 本だけを写す |
| slides/2026-11-14_理想のAI駆動開発/ のほかのファイル(板の .dc.html、canvas.json、確認用の画像) | 除外 | 依頼は HTML 1 本だけ | manifest に入れない |

## slide-creator-studio の資料の名前の変更(2026-11-16)

資料「理想の AI駆動開発」の名前を、「理想の AI駆動開発フロー」に変えた。上の節の行は、2026-11-16 に承認した記録として残す。中身は、各スライドの左上の資料の名前と HTML の title だけが変わり、公開前の検査の結果は上の節と同じ(forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。外から読むのは Google Fonts だけ)。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| slides/2026-11-14_理想のAI駆動開発フロー/理想のAI駆動開発フロースライド.html | 承認済み | ユーザーの指示(2026-11-16「候補 1 で進める」: 名前を「理想の AI駆動開発フロー」にする)。上記の検査 | file。slides/2026-11-14_理想のAI駆動開発/理想のAI駆動開発スライド.html から名前を変えた。古いパスは payload から消した |

## slide-creator-studio の公開の仕組みの変更(2026-11-16)

作ったスライドの置き場を `output-slides/` に名前を変え、公開しない。ユーザーが公開すると選んだ成果物だけを、プロジェクトの `payload/` に `output-slides/` のファイルへの symlink で置き、その `payload/` を mirror で写す。mirror の `symlinkRoot` は `output-slides/` とし、`sync-payload.mjs` は、壊れたリンク、フォルダへのリンク、`symlinkRoot` の外を指すリンクでエラーで止まる。ほかの mirror は `symlinkRoot` を持たないので、これまでどおり symlink を写さない。公開するものは、変更の前と同じ HTML 1 本で、公開のパスも同じ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/payload(mirror、symlinkRoot: output-slides) | 承認済み | ユーザーの指示(2026-11-16「候補 1 で進める」: 選んだものだけを payload に symlink で分けて公開する) | 前の file の対応(理想のAI駆動開発フロースライド.html)を、この mirror に置き換えた。payload/ に新しいリンクを置くときは、この記録にそのファイルの行を足す |
| payload/2026-11-14_理想のAI駆動開発フロー/理想のAI駆動開発フロースライド.html(symlink) | 承認済み | 上の節「資料の名前の変更」の承認 | 指す先は output-slides/2026-11-14_理想のAI駆動開発フロー/理想のAI駆動開発フロースライド.html |
| output-slides/(作ったスライドの置き場) | 除外 | ユーザーの指示(作ったものは、まず非公開の置き場に置く) | manifest に入れない |

## 資料「AI 駆動開発フローの資料マップ」の置き場の変更(2026-11-16)

資料「AI 駆動開発フローの資料マップ」は、基本設計書の雛形と規約を使わないので、元のファイルを basic-design-factory から slide-creator-studio の `output-slides/2026-11-14_AI駆動開発フローの資料マップ/` に移し、公開を slide-creator-studio の `payload/` の symlink に変えた。上の節「basic-design-factory」の行は、2026-11-16 に承認した記録として残す。公開する HTML の中身は、移す前と同じ(バイトの比較で一致)で、公開前の検査の結果も同じ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-14_AI駆動開発フローの資料マップ/AI駆動開発フローの資料マップ.html(symlink) | 承認済み | ユーザーの指示(2026-11-16「A で移す」)。上記の検査 | 指す先は output-slides/2026-11-14_AI駆動開発フローの資料マップ/AI駆動開発フローの資料マップ.html。slide-creator-studio の payload の mirror で写す |
| payload/basic-design-factory/(file の対応) | 除外 | 同上 | manifest と payload から消した |

## engineering-handbook(公開の開始 2026-11-17)

pstack(cursor/plugins、MIT、Copyright (c) 2026 Lauren Tan)の原則とプレイブックを、日本語に訳して作り直した規約 2 本とスキル 9 本。正本は `~/Projects/engineering-handbook/`。公開前の検査(2026-11-17): `payload-forbidden-content.json` の names、pathSuffixes、forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。隠しファイルなし。内容は一般論で、特定の案件の名前を持たない。pstack の MIT の許諾文と著作権表示を、LICENSE と NOTICE.md に含めた。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/engineering-handbook/rules(mirror) | 承認済み | ユーザーの指示(2026-11-17「agent toolkitのpayloadに公開までして」)。上記の検査 | 規約 2 本 |
| ~/Projects/engineering-handbook/skills(mirror) | 承認済み | 同上 | スキル 9 本 |
| ~/Projects/engineering-handbook/README.md、LICENSE、NOTICE.md(file) | 承認済み | 同上 | LICENSE の著作権者は GitHub のアカウント名 1139-Yu-Ki-8963 |

## slide-creator-studio の資料「AIエージェントの誤りを止める仕組み」の活用例(公開の開始 2026-11-17)

スライド 2 枚の資料を、どの場面で、どの目的で見せるかをまとめた md 1 本。公開前の検査(2026-11-17): `payload-forbidden-content.json` の forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。外から読むものはない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-16_AIエージェントの誤りを止める仕組み/AIエージェントの誤りを止める仕組みの活用例.md(symlink) | 承認済み | ユーザーの指示(2026-11-17「payloadに公開して」)。上記の検査 | 指す先は output-slides/2026-11-16_AIエージェントの誤りを止める仕組み/AIエージェントの誤りを止める仕組みの活用例.md。板の .dc.html、canvas.json、確認用の画像は公開しない。同日、2 枚を 1 つにまとめた HTML を公開に足した(下の行) |
| payload/2026-11-16_AIエージェントの誤りを止める仕組み/AIエージェントの誤りを止める仕組みスライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-17「これであっている。公開して」: 良い例と失敗例の 2 枚)。上記と同じ照合で 0 件。外から読むのは Google Fonts だけ | 指す先は output-slides/2026-11-16_AIエージェントの誤りを止める仕組み/AIエージェントの誤りを止める仕組みスライド.html。板の .dc.html、canvas.json、確認用の画像は公開しない |

## slide-creator-studio の資料「AIエージェントの誤りを止める層の形」(名前の変更 2026-11-18)

資料「AIエージェントの誤りを止める仕組み」の名前を「AIエージェントの誤りを止める層の形」に変え、1 枚目の色と検証の層の文字と、2 枚の図の文字の中央ぞろえを直した。上の節の 2 本は、名前を変えたこの 2 本に置き換わった。同日、規約 slide-writing-rule の規則「文字を左ぞろえにする所と、中央ぞろえにしてよい所」に、左右対称の図形の中の文字を足し、`.claude/rules` の mirror で写した。公開前の検査(2026-11-18): `/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。外から読むのは Google Fonts だけ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-16_AIエージェントの誤りを止める層の形/AIエージェントの誤りを止める層の形の活用例.md(symlink) | 承認済み | ユーザーの指示(2026-11-18「公開まで進めて」)。上記の検査 | 指す先は output-slides/2026-11-16_AIエージェントの誤りを止める層の形/AIエージェントの誤りを止める層の形の活用例.md。板の .dc.html、canvas.json、確認用の画像は公開しない |
| payload/2026-11-16_AIエージェントの誤りを止める層の形/AIエージェントの誤りを止める層の形スライド.html(symlink) | 承認済み | 同上 | 指す先は output-slides/2026-11-16_AIエージェントの誤りを止める層の形/AIエージェントの誤りを止める層の形スライド.html。板の .dc.html、canvas.json、確認用の画像は公開しない |

## slide-creator-studio の資料「PoCを前提にした基本設計書の管理」(公開の開始 2026-11-19)

設計書の md に書いた番号と説明を、試作した画面(PoC)の部品に重ねて表示し、画面と設計書のずれを CI で止め、PR の承認とタグで版を残す仕組みを説明した、スライド 12 枚を 1 つにまとめた HTML 1 本。公開前の検査(2026-11-19): `/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。`payload-forbidden-content.json` の照合は、この作業の環境から `~/agent-home/state/` を読めないので、行っていない。外から読むのは Google Fonts だけ。画面、ルール、CI の文言、版の名前は、説明のための例で、特定の案件の名前を持たない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-19_PoCを前提にした基本設計書の管理/PoCを前提にした基本設計書の管理スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-19「HTMLにした上で、payloadで公開まで進めて」)。上記の検査 | 指す先は output-slides/2026-11-19_PoCを前提にした基本設計書の管理/PoCを前提にした基本設計書の管理スライド.html。板の .dc.html、canvas.json、確認用の画像は公開しない |

## slide-creator-studio の資料「PoCを前提にした基本設計書の管理」の 13 枚への変更と、サンプルの追加(2026-11-19)

スライドを 12 枚から 13 枚にした(「スマホと PC の図」を足し、切り替えの説明を、並べて表示する説明に変えた)。あわせて、その仕組みで作った設計書のサンプルを 1 本足した。サンプルは、使い捨てで作った架空のサイト「会議室予約」の画面 1 つ分の基本設計書で、React の部品と CSS を中に入れた 1 つの HTML(約 220 KB)。公開前の検査(2026-11-19): 2 本とも、`/Users/`、`agent-home`、メールアドレス、実在の案件の名前の照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。`payload-forbidden-content.json` の照合は、この作業の環境から `~/agent-home/state/` を読めないので、行っていない。外から読むのは Google Fonts だけ。サンプルの中の会議室、利用者、予約は架空。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-19_PoCを前提にした基本設計書の管理/PoCを前提にした基本設計書の管理スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-19「スライド資料もあわせて修正して」「公開までして」)。上記の検査 | 中身を 13 枚の版に差し替えた。指す先は同じ |
| payload/2026-11-19_PoCを前提にした基本設計書の管理/画面基本設計書のサンプル.html(symlink) | 承認済み | ユーザーの指示(2026-11-19「サンプルのサイトを使い捨てで作成して、これと同じようなアーティファクトのHTMLを格納して、公開までして」)。上記の検査 | 指す先は output-slides/2026-11-19_PoCを前提にした基本設計書の管理/画面基本設計書のサンプル.html。サンプルのサイトのソースは公開しない |

## slide-creator-studio の資料「PoCを前提にした基本設計書の管理」の 14 枚への変更と、サンプルの作り直し(2026-11-19)

スライドを 13 枚から 14 枚にした(3 枚目を「基本設計書の構成」に変え、「条件と期待結果の表」を足した)。サンプルの設計書を、PoC を別に触れる前提の構成に作り直した(画面の地図、ふるまいの表、データから出す条件と期待結果の表、状態の一覧、PoC と本番の違い、決めた理由、承認の記録)。公開前の検査(2026-11-19): 2 本とも、`/Users/`、`agent-home`、メールアドレス、実在の案件の名前の照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。`payload-forbidden-content.json` の照合は、この作業の環境から `~/agent-home/state/` を読めないので、行っていない。サンプルの中の承認した人、会議室、利用者は架空。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-19_PoCを前提にした基本設計書の管理/PoCを前提にした基本設計書の管理スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-19「スライドにも反映」「公開も差し替えて」)。上記の検査 | 中身を 14 枚の版に差し替えた。指す先は同じ |
| payload/2026-11-19_PoCを前提にした基本設計書の管理/画面基本設計書のサンプル.html(symlink) | 承認済み | 同上 | 中身を作り直した版に差し替えた。指す先は同じ |

## slide-creator-studio の 3 つの資料への、設計書の書き方と規約の反映(2026-11-19)

サンプルの設計書を、ふるまいの種類ごとに表の形を変える書き方(項目定義表、条件と期待結果の表、状態遷移表)に作り直し、どの画面にも共通の決まりを「画面の共通規約」に分けた。その内容を 3 つの資料に反映した。資料「PoCを前提にした基本設計書の管理」は 14 枚から 18 枚にした(「ふるまいを書く 3 つの表」「設計書と規約の分け方」「規約からテストを作る流れ」「合格の確かめ方」を足し、「基本設計書の構成」「条件と期待結果の表」「用意するもの」を直した)。資料「理想のAI駆動開発フロー」は 10 枚から 11 枚にした(10 枚目に、合格を推測の数で確かめる方法を足し、9 枚目と 11 枚目の文言を直した)。資料「AI駆動開発フローの資料マップ」は、資料 8 つの説明のスライドの中身を直した。公開前の検査(2026-11-19): 4 本とも、`/Users/`、`agent-home`、メールアドレス、実在の案件の名前の照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。`payload-forbidden-content.json` の照合は、この作業の環境から `~/agent-home/state/` を読めないので、行っていない。サンプルの中の承認した人、会議室、利用者は架空。推測の数(32、19、6、5)は、サンプルの画面 1 つを、別の AI に各 1 回読ませて数えたもの。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-19_PoCを前提にした基本設計書の管理/PoCを前提にした基本設計書の管理スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-19「理想のフローとか、準備する資料の、スライドも、今回の経験から…具体が増えるはず」「3つも修正して」)。上記の検査 | 中身を 18 枚の版に差し替えた。指す先は同じ |
| payload/2026-11-19_PoCを前提にした基本設計書の管理/画面基本設計書のサンプル.html(symlink) | 承認済み | 同上 | 中身を、3 つの表と共通規約のタブを持つ版に差し替えた。指す先は同じ |
| payload/2026-11-14_理想のAI駆動開発フロー/理想のAI駆動開発フロースライド.html(symlink) | 承認済み | 同上 | 中身を 11 枚の版に差し替えた。指す先は同じ |
| payload/2026-11-14_AI駆動開発フローの資料マップ/AI駆動開発フローの資料マップ.html(symlink) | 承認済み | 同上 | 資料 8 つの説明のスライドを直した版に差し替えた。指す先は同じ |

## slide-creator-studio の規約 slide-writing-rule とデザインシステムの変更(2026-11-20)

規約 slide-writing-rule の節「構成」に、文をカードで区切っただけのスライドを禁じる規則 22 を足し、規則「スライドの内容から見せ方の型を選ぶ表」の行「並べる」の見た目を箇条書きにした。節「レイアウト」の規則 4 を、ピラミッド、逆三角形、V 字の図の中の文字を中央ぞろえとする形に変えた。デザインシステム「墨と赤」の節「V 字の図」にカードの中の文字の中央ぞろえを足し、矢羽根の形の見出しを工程の表の見出しに使うと書いた。見本の Z2.dc.html のカードの文字を中央ぞろえにし、確認用の画像 Z2.png を撮り直した。公開前の検査(2026-11-20): 変えた 3 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | ユーザーの指示(2026-11-20「範囲外も修正して、残タスクない状態で公開まで進めて」)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |

## slide-creator-studio の見せ方の型と規則の追加(2026-11-20)

規約 slide-writing-rule の見せ方の型の表に、7 種(スイムレーン、シーケンス図、状態遷移図、判断の木、散布図、層の形、繰り返し)を足した。節「色と図形」に、矢印に渡すものの名前、値に比例させない図、推計の値の描き分け、数のない評価の描き方、図を組む部品、矢印の線の折れの数の決まりを足し、節「レイアウト」に、図が本文領域の中で使う広さの規則を足した。デザインシステム「墨と赤」に、部品 4 つと、型ごとの組み方 9 つを足した。スキル 2 本に、資料に話を足すときの手順と、画像で確かめる項目を足した。公開前の検査(2026-11-20): 変えた 4 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | ユーザーの指示(2026-11-20「それ以外は規則も直して、追加してOK」)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |
| ~/Projects/slide-creator-studio/.claude/skills(mirror) | 承認済み | 同上 | 同上 |

## slide-creator-studio のグラフの選び方の変更(2026-11-21)

規約 slide-writing-rule の規則「グラフの種類の選び方」を、総務省統計局「なるほど統計学園」の「グラフ作成の基本」と、デジタル庁「ダッシュボードデザインの実践ガイドブック」の 4.2 の定義に合わせた。型の表の割合の行を、1 つの全体の構成比(円グラフ)と、2 つ以上の集団か時点の構成比(帯グラフを並べる)に分けた。デザインシステム「墨と赤」に、円グラフの部品と、割合の組み方を足した。公開前の検査(2026-11-21): 変えた 2 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | ユーザーの承認(2026-11-21「a」)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |

## slide-creator-studio の見本 2 つ(公開の開始 2026-11-21)

規約に足した見せ方の型の見本と、推奨が分かれるページを Claude デザインのキャンバスに並べる見本を、1 つにまとめた HTML にした。資料「追加する見せ方の型の候補」は 13 枚(型の見本 12 枚と、部品の見本 1 枚)。資料「推奨が分かれるページの並べ方の見本」は、5 ページの資料「問い合わせ対応の見直しの提案」の 8 枚(案を含む)と、キャンバスの並びを見せる 1 ページ。公開前の検査(2026-11-21): 3 本とも、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。中身は架空の例で、実在の案件の名前を持たない。外から読むのは Google Fonts だけ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-20_追加する見せ方の型の候補/追加する見せ方の型の候補スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-21「この規則の変更と、新しい見本で公開まで進めて」)。上記の検査 | 指す先は output-slides/2026-11-20_追加する見せ方の型の候補/追加する見せ方の型の候補スライド.html |
| payload/2026-11-21_推奨が分かれるページの並べ方の見本/推奨が分かれるページの並べ方の見本スライド.html(symlink) | 承認済み | 同上 | 指す先は output-slides/2026-11-21_推奨が分かれるページの並べ方の見本/ の同じ名前のファイル |
| payload/2026-11-21_推奨が分かれるページの並べ方の見本/キャンバスの見本.html(symlink) | 承認済み | 同上 | 指す先は output-slides/2026-11-21_推奨が分かれるページの並べ方の見本/キャンバスの見本.html。画像を data URI で埋め込んだ 1 ページ |

## slide-creator-studio の割合の輪の決まり(2026-11-22)

デザインシステム「墨と赤」に、部品「割合の輪」「輪の名前」「図の説明文」と、輪の数(1〜3)と図の説明文の有無で分けた 6 つの組み方を、px の値まで足した。規約 slide-writing-rule に、並べた図の強調を結論の一文が指す 1 つにする決まりと、割合の輪を規則の対象の外とする所を足した。別の AI に規約とデザインシステムだけで 6 枚を 3 回作り直させ、決まっていない所と食い違いを埋めた。公開前の検査(2026-11-22): 変えた 2 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | ユーザーの承認(2026-11-22「a」)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |

## slide-creator-studio のイラスト 40 点と 5 つの組み方(公開の開始 2026-11-22)

デザインシステム「墨と赤」に、デジタル庁の「イラストレーション・アイコン素材」のイラスト 40 点(人物 16、場面 12、手 4、物 8)と、同梱の利用規約と、イラストを持つ 5 つの組み方(表紙、一文、利用者の声や課題、手順、つながり)を足した。規約 slide-writing-rule の型の表に、利用者の声や課題の行を足し、一文にイラスト 1 点を許した。素材は、元のファイルと同じバイト列で、利用規約は複製、公衆送信、商用利用を認めている。著作権がデジタル庁にあることを、2 つの README に書いた。別の AI に 5 枚を 3 回作らせて確かめた。3 回目の後に直した分のうち、描画で確かめたのは一文の組み方だけである。Claude デザインの上での表示は確かめていない。公開前の検査(2026-11-22): 写した規約の一式と README で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | ユーザーの承認(2026-11-22「a」。イラスト 40 点と組み方 5 つで公開まで進める案)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |
| 上の mirror の中の illustration/(PNG 40 点、LICENSE.txt) | 承認済み | 同上 | 第三者の素材。著作権はデジタル庁。元のファイルのまま |
| ~/Projects/slide-creator-studio/README.md(file) | 承認済み | 同上 | 著作権の注記と、フォルダの行 |

## slide-creator-studio のイラストの組み方の穴の直し(2026-11-22)

上の「イラスト 40 点と 5 つの組み方」で公開したデザインシステム「墨と赤」に、声が 1 つか 4 つ以上のとき、20 字を超える表紙の題、7 人を超える役、文節の折り返しの指定の決まりを足した。上の節の「描画で確かめたのは一文の組み方だけ」の後に、最終の決まりで 5 枚を作らせ直し(4 回目)、5 枚とも描画で確かめた。足した決まりのうち、声が 1 つか 4 つ以上、長い題、7 人を超える役の場合は描画していない。公開前の検査(2026-11-22): 変えた 1 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | ユーザーの承認(2026-11-22「a」。穴は承認した範囲の中で直し、公開まで進める案)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |

## slide-creator-studio のスキル 4 本の、絵入りの板への対応(2026-11-22)

スキル 4 本(creating-claude-design-slide、checking-one-slide-one-message、checking-slide-story、assembling-claude-design-slides)を、絵入りの板を base64 を省いて読む形に直した。画像は、Playwright の MCP のツール `browser_run_code_unsafe` に渡すスクリプトが、板のファイルから作る。creating-claude-design-slide は、読むファイルに素材のフォルダを足し、板の `lang` の属性を確かめる。確かめたこと: 最終のスクリプトで、絵入りの板 5 枚と見本の板 1 枚の画像を作った。base64 を省くコマンドは、直す前に絵入りの板 5 枚で試した。確かめていないこと: 別の AI に 4 本を通しで使わせた試しは、板を読むコマンドと、絵を埋め込むコマンドの 2 件が権限の自動判定に止められ、その 2 つの手順を終えていない。Claude デザインへの送信と、Claude デザインからの読み取りも確かめていない。公開前の検査(2026-11-22): 変えた 4 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/skills(mirror) | 承認済み | ユーザーの承認(2026-11-22「a」。スキル 4 本を直して公開する案)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |

## slide-creator-studio の画像の手順の、Playwright の MCP の確かめ(2026-11-23)

スキル creating-claude-design-slide と checking-one-slide-one-message に、Playwright の MCP のツールがあるかを最初に確かめ、なければ入れるコマンドを示して入れてよいかを聞く手順を足した。断られたときは、作るスキルは画像で確かめずに進めて報告し、判定のスキルは止まる。README の前提に、Playwright を使う理由(絵の欠け、フォント、日本語の指定を自動で確かめられる)と、ツール `browser_run_code_unsafe` が任意のコードを利用者の権限で動かせることを書いた。確かめたこと: MCP があるこの Mac で、ツールが見つかり、画像のスクリプトが動くこと(2026-11-22 に確認したスクリプトから変えていない)。確かめていないこと: MCP がない会話での聞き方と、入れた後に同じ会話でツールが使えるか。公開前の検査(2026-11-23): 変えた 3 本の文書で、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/skills(mirror) | 承認済み | ユーザーの承認(2026-11-23「a」。MCP を確かめ、なければ許可を得て入れる案で公開まで進める)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更 |
| ~/Projects/slide-creator-studio/README.md(file) | 承認済み | 同上 | 前提の 2 行 |

## slide-creator-studio の構成の入れ替え(2026-11-25)

slide-creator-studio は、規約(原則)、デザインシステム(値、部品の意図、テンプレート)、機械のチェックツール、スキル 2 本に、責務を分け直した。前の公開(スキル 4 本、規約 slide-writing-rule、`.claude/rules/` の下のデザインシステム「墨と赤」)を、この構成に入れ替える。デザインシステムは、`.claude/rules/slide-writing/template/` から `design-systems/` に移り、「青と灰」が加わった。写したのは、slide-creator-studio のコミット 7207b3d の状態(`git archive` で書き出した写しから同期した。作業フォルダの、コミットしていない変更は写していない)。名前が `ng-examples` のフォルダ(NG の例の画像。ユーザーの指摘の赤字を持つ画像を含み、中身の公開の可否を確かめていない)は、`payload-artifacts.json` の `names` に足して、写す対象から除いた。`design-systems/navy-and-violet/` は、slide-creator-studio でコミットされていないので、対応に入れていない。公開前の検査(2026-11-25): 写したすべてのファイルで、`/Users/`、`agent-home`、メールアドレス、利用者の名前の照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。公開の側の写しで、`node tools/check.js --design-system ink-and-red` と `--design-system blue-and-gray` が合格。見本のデータは、架空の内容(見本の `元の資料.md` の冒頭に明記)。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/.claude/skills(mirror) | 承認済み | ユーザーの指示(2026-11-25「このセッションでは、完了としてコミット、公開まで済ませろ」)。上記の検査 | 公開の開始(2026-11-14)の行の範囲の中の変更。スキル 4 本を、2 本に入れ替え |
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | 同上 | 規約 slide-writing-rule を、design-principles、content-principles、value-names に入れ替え |
| ~/Projects/slide-creator-studio/README.md(file) | 承認済み | 同上 | 新しい構成の説明 |
| ~/Projects/slide-creator-studio/CLAUDE.md(file) | 承認済み | 同上。対応の追加は AI の判断(README が、責務の定義の置き場として指す) | 新しい対応 |
| ~/Projects/slide-creator-studio/tools(mirror) | 承認済み | 同上。対応の追加は AI の判断(公開するスキルの手順が呼ぶ) | 新しい対応 |
| ~/Projects/slide-creator-studio/design-systems/ink-and-red(mirror) | 承認済み | 同上。対応の追加は AI の判断(2026-11-14 と 2026-11-22 に公開を始めたデザインシステムとイラストの、置き場の移動) | 新しい対応。`ng-examples/` は除く |
| ~/Projects/slide-creator-studio/design-systems/blue-and-gray(mirror) | 承認済み | 同上。対応の追加は AI の判断(公開する README とスキルが、2 つのデザインシステムを指す) | 新しい対応。`ng-examples/` は除く |

## slide-creator-studio のデザインシステム「紺と紫」と、資料「会員サイトの申込の画面の作り直しの提案」(公開の開始 2026-11-25)

デザインシステム「紺と紫」(テンプレート 17 本。デジタル庁のイラスト 40 点を、墨と赤と同じファイルのまま持ち、イラストを置く型 8 本を含む)と、それで作った Web 開発の提案の見本 19 枚を 1 つにまとめた HTML を公開する。紺と紫の共通の作りは、青と灰の 7207b3d の版から写し直した。写したのは、slide-creator-studio のコミット 9fbc808 の状態(`git archive` で書き出した写しから、`--only payload/slide-creator-studio` で同期した。作業フォルダの、コミットしていない変更は写していない)。資料の中身は架空。手元のパスを持つ `測った値.json` は、非公開の側の禁止の一覧の `names` に足し、写す対象から除いた。公開前の検査(2026-11-25): 写したすべてのファイルで、`/Users/`、`MacPro`、`agent-home`、メールアドレス、禁止の一覧の語の照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。公開の側の写しで、`node tools/check.js --design-system navy-and-violet` が合格。資料は、19 枚の測った値の検査が合格し、まとめた HTML をヘッドレスのブラウザで開いて 19 ページが見えることを確かめた。PNG の中身は、機械では照合していない(イラスト 40 点は墨と赤と同じファイル)。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/slide-creator-studio/design-systems/navy-and-violet(mirror) | 承認済み | ユーザーの指示(2026-11-25「公開まで済ませて、完了として」)と、一式の全部を公開する案 A への承認(2026-11-25「a」)。上記の検査 | 新しい対応。`ng-examples/` と、`.gitignore` にある見本の描いたファイルは除く |
| ~/Projects/slide-creator-studio/README.md(file) | 承認済み | 同上 | 紺と紫の行と、公開の側が写すものの説明 |
| ~/Projects/slide-creator-studio/CLAUDE.md(file) | 承認済み | 同上 | 置き場の地図の紺と紫の行 |
| payload/2026-11-24_会員サイトの申込の画面の作り直しの提案/会員サイトの申込の画面の作り直しの提案スライド.html(symlink) | 承認済み | 同上 | 指す先は output-slides の同じ名前のフォルダのまとめた HTML。slide-creator-studio の payload の mirror で写す |

## slide-creator-studio の資料「理想の AI駆動開発フロー」の更新(2026-11-25)

詳細設計の作業をどのファイルで行うかを示すページ(10 枚目)を足して 13 枚にし、5、8、9、12、13 枚目の文を直した。公開のパスは変えない。公開前の検査(2026-11-25): `payload-forbidden-content.json` の forbiddenContent、`/Users/`、`agent-home`、メールアドレスの照合で 0 件。外から読むのは Google Fonts だけ。内容は一般論で、特定の案件の名前を持たない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-14_理想のAI駆動開発フロー/理想のAI駆動開発フロースライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-25「公開までして」)。上記の検査 | 中身の更新だけ。指す先は変えない |

## slide-creator-studio の資料「品質保証のテストの 2 つの軸」と、青と灰の型 5 本(公開の開始 2026-11-25)

資料「品質保証のテストの 2 つの軸」(7 枚: カテゴリの分け方の木、項目を受け持つ道具の格子 4 枚、ISTQB の 5 つのテストレベルの工程の順、テストで見つけられる種類が 0% で閉じる逆三角形)を 1 つにまとめた HTML を公開する。あわせて、青と灰の型 category-tree、level-steps、summary-chapters、tool-grid、remaining-triangle と、その値と部品の意図、規約の 3 つの変更(原則「読ませる中身を、本文の大きさ以上で描く」、結論の一文を元の資料の言葉で書く決まり、ユーザーが目次を不要と指示した資料は目次を持たない決まり)を公開する。写したのは、slide-creator-studio のコミット dc4a03c の状態(`git archive` で書き出した写しから、`--only payload/slide-creator-studio` で同期した。作業フォルダの、コミットしていない変更は写していない)。資料の中身は架空でなく、ユーザーが渡した文書の言葉で、残りのバグの割合は、元の資料の説明のための仮の数値を、ユーザーの承認(読み C)に従って直したもの。公開前の検査(2026-11-25): 写すファイル 55 本(まとめた HTML、規約、blue-and-gray)で、禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。`sync-payload.mjs --check-artifacts` で該当なし。公開の側の写しで、`node tools/check.js --design-system blue-and-gray` が合格。資料は、7 枚の測った値の検査が合格し、まとめた HTML をヘッドレスのブラウザで開いて 7 ページが見えることを確かめた。外から読むのは Google Fonts だけ。PNG の中身は、機械では照合していない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-25_品質保証のテストの2つの軸/品質保証のテストの 2 つの軸スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-25「公開して」。公開するものの一覧を見せたうえでの承認)。上記の検査 | 指す先は output-slides の同じ名前のフォルダのまとめた HTML。slide-creator-studio の payload の mirror で写す |
| ~/Projects/slide-creator-studio/.claude/rules(mirror) | 承認済み | 同上 | 公開の開始(2026-11-14)の行の範囲の中の変更。design-principles と content-principles の 3 つの変更 |
| ~/Projects/slide-creator-studio/design-systems/blue-and-gray(mirror) | 承認済み | 同上 | 公開の開始(2026-11-25)の行の範囲の中の変更。型 5 本と見本のデータの追加、値と部品の意図の変更。`ng-examples/` は除く |

## slide-creator-studio の資料「品質保証のテストの 2 つの軸」の更新(2026-11-25)

資料「品質保証のテストの 2 つの軸」を 10 枚に直した版を公開する(1 枚目: カテゴリの分け方の木、2 枚目: テストで見つけられるバグの残りのイメージ図、3 枚目: 工程の順、4〜10 枚目: 工程ごとの道具の紹介)。あわせて、青と灰の型 remaining-triangle の作りと値と部品の意図、見本のデータと見本の元の資料、スライドを作るスキルの点検の問いの追加を公開する。写したのは、slide-creator-studio のコミット 67315af の状態(`git archive` で書き出した写しから、`--only payload/slide-creator-studio` で同期した。作業フォルダの、コミットしていない変更は写していない)。残りのバグの割合(100、40、20、0)は説明のための仮の数値で、見本の元の資料に、数値の出典(Capers Jones の記事)と、置いた値であることを書いている。公開前の検査(2026-11-25): 写す 8 本で、禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。資料は、10 枚の測った値の検査が合格し、まとめた HTML をヘッドレスのブラウザで開いて 10 ページが見えることを確かめた。外から読むのは Google Fonts だけ。PNG の中身は、機械では照合していない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-25_品質保証のテストの2つの軸/品質保証のテストの 2 つの軸スライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-25「公開して」。公開するものの一覧を見せたうえでの承認)。上記の検査 | 10 枚に直した版 |
| ~/Projects/slide-creator-studio/design-systems/blue-and-gray(mirror) | 承認済み | 同上 | 公開の開始(2026-11-25)の行の範囲の中の変更。型 remaining-triangle の作り、値と部品の意図、見本のデータと見本の元の資料の変更 |
| ~/Projects/slide-creator-studio/.claude/skills(mirror) | 承認済み | 同上 | スライドを作るスキルの点検の問いの追加 |

## test-skills(公開の開始 2026-11-27)

資料「品質保証のテストの 2 つの軸」で挙げたテストの道具の skill 12 本と、その README、LICENSE、NOTICE.md、setup.sh、.gitignore、gstack のライセンスの文書(`third-party/gstack/`)を公開する。12 本のうち 6 本(gstack-qa、gstack-design-review、gstack-ios-design-review、gstack-cso、gstack-benchmark、gstack-canary)は、gstack(garrytan/gstack、MIT License)のコミット 789e9ba を日本語に訳し、名前の前に `gstack-` を付けたもの。この 6 本は、gstack の道具を `~/.claude/skills/gstack/` から呼ぶので、gstack を別に入れないと動かない(README に記載)。test-skills は git のリポジトリではないので、作業フォルダから同期した。公開前の検査(2026-11-27): 写す 56 本で、禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件(照合で見つかった break-ui の `SOURCE.md` の `agent-home` の 1 件は、正本で直した)。`sync-payload.mjs --check-artifacts` で該当なし。公開の側の `setup.sh` は終了コード 0。gstack から作った 6 本を Claude Code で呼ぶことは、確かめていない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/test-skills/.claude/skills(mirror) | 承認済み | ユーザーの指示(2026-11-27「とりあえず、日本語版をコピーして公開までを進めて」)と、公開する 12 本とほかのファイルの一覧を見せたうえでの承認(2026-11-27「はい、まずは公開して」)。上記の検査 | 新しい対応 |
| ~/Projects/test-skills/third-party(mirror) | 承認済み | 同上 | 新しい対応。gstack の MIT License と、gstack がもとにした作品の表示とライセンスの全文 |
| ~/Projects/test-skills/README.md、LICENSE、NOTICE.md、setup.sh、.gitignore(file) | 承認済み | 同上 | 新しい対応 |

## slide-creator-studio の公開済みのスライドの一覧のサイト(公開の開始 2026-11-27)

agent-toolkit の `payload/slide-creator-studio/slides/` で公開済みのスライドを、一覧のページから選んで開けるサイトを、新しい公開リポジトリ `1139-Yu-Ki-8963/slide-creator-studio-slides` に作り、GitHub Pages(GitHub Actions、build_type は workflow)で https://1139-yu-ki-8963.github.io/slide-creator-studio-slides/ に公開した。中身は、一覧のページ、README、一覧を作り直すスクリプト `scripts/build-site.mjs`、ai-slide-library の `deploy.yml` の写し、公開済みのスライド 9 件の 12 ファイルの写し、サムネイル 9 枚。スライドの 12 ファイルは、agent-toolkit の公開済みのファイルと中身が同じ(cmp)。サムネイルは、公開済みの HTML の 1 枚目を 960×540 の画像にしたもので、新しく公開するもの。HTML を持たないフォルダ `2026-11-16_AIエージェントの誤りを止める仕組み/` は載せない。公開前の検査(2026-11-27): 公開する 25 本で、禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。公開後に、一覧のリンクとサムネイルの 21 件が 200 を返すことを確かめた。外から読むのは、スライドの中の Google Fonts だけ。サムネイルの中身は、機械では照合していない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| 1139-Yu-Ki-8963/slide-creator-studio-slides(公開リポジトリと GitHub Pages) | 承認済み | ユーザーの指示(2026-11-27「候補1で進めて」。公開するものの一覧を見せたうえでの承認)。上記の検査 | 新しい公開の場所。スライドを足すときは、agent-toolkit に公開したあとに `build-site.mjs` で作り直す |

## test-skills の gstack の 6 本の書き直し(2026-11-27)

gstack から作った 6 本(gstack-qa、gstack-design-review、gstack-ios-design-review、gstack-cso、gstack-benchmark、gstack-canary)を、gstack を入れなくても Claude Code だけで動くように書き直した版を公開する。ブラウザを使う 4 本は Playwright の MCP を、gstack-ios-design-review は Xcode と iOS シミュレータを使う。外の AI(Codex)の意見は、2 つのサブエージェントの意見に置き換えた。gstack の道具の呼び出しを持つ `sections/manifest.json` 4 本と `sections/preamble.md` 4 本を消し、gstack-qa の `sections/browser-setup.md` と `browser-verify.md` を `web-setup.md` と `web-verify.md` に名前を変えた。あわせて、test-skills の README.md(要るもの、なくなった機能、確かめた範囲)、NOTICE.md(元から変えたこと)、gstack-cso の ACKNOWLEDGEMENTS.md、agent-toolkit の直下の README.md の test-skills の節を直した。ほかの 6 本の skill は変えていない。test-skills は git のリポジトリではないので、作業フォルダから同期した。公開前の検査(2026-11-27): 6 本の中で、`skills/gstack`、`GSTACK`、`.gstack`、`aside`、`codex`、6 本の名前でない `gstack-` で始まる語、ほかの gstack の skill への参照は 0 件。`sync-payload.mjs --check --only payload/test-skills` で乖離なし、`--check-artifacts` で該当なし。公開する 48 のファイルで、禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。gstack-qa、gstack-design-review、gstack-cso、gstack-benchmark、gstack-canary は、見本のページと見本のコードで走らせ、そのとき見つかった手順の問題を直したあとには走らせ直していない。gstack-ios-design-review は、この PC で `xcrun simctl` が見つからず、走らせていない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/test-skills/.claude/skills(mirror) | 承認済み | ユーザーの指示(2026-11-27「A で進めて」)と、公開する中身を見せたうえでの承認(2026-11-27「はい、公開して」)。上記の検査 | 公開の開始(2026-11-27)の行の範囲の中の変更。gstack の 6 本の書き直し |
| ~/Projects/test-skills/README.md、NOTICE.md(file) | 承認済み | 同上 | gstack の節と、元から変えたことの書き直し |
| README.md(agent-toolkit の直下) | 承認済み | 同上 | test-skills の節の、gstack を入れる必要があるという文の書き直し |

## slide-creator-studio の payload の一覧のサイトへの案内(公開の開始 2026-11-27)

slide-creator-studio の `payload/README.md`(symlink でないふつうのファイル)に、公開したスライドの一覧のサイト https://1139-yu-ki-8963.github.io/slide-creator-studio-slides/ の URL と見方を書き、payload の mirror で `payload/slide-creator-studio/slides/README.md` に写した。公開前の検査(2026-11-27): 禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/README.md(file) | 承認済み | ユーザーの指示(2026-11-27「このURLをmdファイルに書いて、payloadで公開して」)。上記の検査 | slide-creator-studio の payload の mirror で写す |

## slide-creator-studio の資料「理想の AI駆動開発フロー」の 3 枚目の直し(2026-11-27)

公開中の 3 枚目(回るほど、人の出番が減る)は、全ページを 1 つにまとめた HTML を作るスクリプトが、動きのあるスライドの差し込みの印(`{{名前}}`)を値で埋める処理を写さなかったので、印が文字のまま出て、周のボタンが動かなかった。スクリプト `build-slides-html.js` に、本文に印を持つスライドだけ、Component と印を埋める処理を入れる直しをし、`check-slides-html.js` に残った印の数を返す確かめを、`SKILL.md` にその扱いを足した。まとめた HTML を作り直し、全 13 ページで残った印が 0 件、3 枚目の 1〜3 周目のボタンで確認用の画像と同じ動きになることを確かめた。公開前の検査(2026-11-27): 公開する 4 本で、禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-14_理想のAI駆動開発フロー/理想のAI駆動開発フロースライド.html(symlink) | 承認済み | ユーザーの指示(2026-11-27「修正して、再度公開して」「はい、早くして」)。上記の検査 | 中身の更新だけ。指す先は変えない |
| ~/Projects/slide-creator-studio/.claude/skills(mirror) | 承認済み | 同上 | exporting-slides-to-html の SKILL.md とスクリプト 2 本の直し |

## slide-creator-studio の資料「品質保証のテストの 2 つの軸」への、工程ごとのスキルの一覧の追加(公開の開始 2026-11-27)

test-skills の 10 本の skill を、ウォーターフォールの 9 つの工程の順に並べ、一言の説明、その工程で使う場面、資料「品質保証のテストの 2 つの軸」の軸 1(カテゴリ)の項目のタグを付けた 1 ページの HTML `スキルの一覧.html` を、資料のフォルダに足して公開する。HTML は test-skills で作ったものを、slide-creator-studio の `output-slides/2026-11-25_品質保証のテストの2つの軸/` に写し(中身は cmp で同じ)、`payload/` の同じフォルダに相対パスの symlink を置いた。写したのは、slide-creator-studio のコミット 86ab7c3 の状態(`git archive` で書き出した写しから、`--only payload/slide-creator-studio/slides` で同期した。同期の前の `--check` の乖離は、この 1 本だけ)。公開前の検査(2026-11-27): 禁止の一覧の forbiddenContent の 5 語、`/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。外から読むものはなく、外へのリンクは資料のスライドの URL の 1 つだけ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-25_品質保証のテストの2つの軸/スキルの一覧.html(symlink) | 承認済み | ユーザーの指示(2026-11-27「payload に置いて公開して」)。上記の検査 | 指す先は output-slides の同じ名前のフォルダの `スキルの一覧.html`。slide-creator-studio の payload の mirror で写す |

## test-skills の工程ごとのスキルの一覧の更新と、test-skills の配布物への追加(2026-11-30)

工程ごとのスキルの一覧の HTML `スキルの一覧.html` を、test-skills の 11 本の skill に合わせて直した。running-e2e-tests-from-test-case-md を単体テスト、結合テスト、総合テストの工程に足し、gstack-benchmark を運用・保守の工程に足し、gstack-design-review と designing-black-box-test-cases の説明を今の SKILL.md に合わせた。直した HTML は、slide-creator-studio の `output-slides/2026-11-25_品質保証のテストの2つの軸/` に写して(中身は cmp で同じ。slide-creator-studio のコミット d5c6a52)、`--only payload/slide-creator-studio/slides` で同期した。あわせて、test-skills の直下の HTML を `payload/test-skills/スキルの一覧.html` に写す file の mapping を足し、`--only payload/test-skills` で同期した。同期の前の `--check --only` の乖離は、2 つの配布物とも 0 件だった。公開前の検査(2026-11-30): HTML の中で `/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。禁止の一覧の forbiddenContent は、`sync-payload.mjs --check-artifacts` で該当なし。外から読むものはなく、外へのリンクは資料のスライドの URL の 1 つだけ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| payload/2026-11-25_品質保証のテストの2つの軸/スキルの一覧.html(symlink) | 承認済み | ユーザーの指示(2026-11-30「A: 足して公開」と、公開する場所の候補を見せたうえでの「B: test-skills にも」)。上記の検査 | 中身の更新だけ。指す先は変えない |
| ~/Projects/test-skills/スキルの一覧.html(file) | 承認済み | 同上 | 新しい mapping。正本は test-skills の直下の HTML で、slide-creator-studio の写しと中身が同じ |

## test-skills への skill designing-experience-based-test-cases の追加と、designing-test-cases の削除(2026-11-30)

ブラックボックスの技法で拾えない誤りを、経験ベースの技法(エラー推測、チェックリストベースのテスト、探索的テスト)でテストケースにする skill `designing-experience-based-test-cases` を、skill-factory の 8 段階で作り、test-skills の `.claude/skills/` に置いた(SKILL.md、references/ の 4 本、scripts/ の 4 本の 9 ファイル)。これに伴い、経験ベースの技法と直交表を受けていた `designing-test-cases` を test-skills から外し(3 ファイルを消す)、その名前を指していた running-e2e-tests-from-test-case-md の SKILL.md、README.md、NOTICE.md、setup.sh(Python の確かめをやめ、node と npm の確かめにした)、.gitignore、スキルの一覧.html を直した。スキルの一覧.html は、slide-creator-studio の `output-slides/2026-11-25_品質保証のテストの2つの軸/` にも写した(中身は cmp で同じ。slide-creator-studio のコミット bfa9500)。同期の前の `--check --only` の乖離は、payload/test-skills が上の 18 件、payload/slide-creator-studio/slides がスキルの一覧.html の 1 件だけだった。公開前の検査(2026-11-30): 変える全ファイルで `/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。禁止の一覧の forbiddenContent は、`sync-payload.mjs --check-artifacts` で該当なし。新しい skill は一般のテスト技法(ISTQB CTFL v4.0)から書いたもので、ほかの作品から作ったものではない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/test-skills/.claude/skills(mirror) | 承認済み | ユーザーの指示(2026-11-30「新規skillを作り、designing-test-casesの代わりの受け皿を分けるべきでは？？」への案に「はい、作って」、公開する中身を見せたうえでの「はい、公開して」)。上記の検査 | designing-experience-based-test-cases の追加、designing-test-cases の削除、running-e2e-tests-from-test-case-md の SKILL.md の直し |
| ~/Projects/test-skills の README.md、NOTICE.md、setup.sh、.gitignore、スキルの一覧.html(file) | 承認済み | 同上 | 中身の更新だけ。mapping は変えない |
| payload/2026-11-25_品質保証のテストの2つの軸/スキルの一覧.html(symlink) | 承認済み | 同上 | 中身の更新だけ。指す先は変えない |

## test-skills の工程ごとのスキルの一覧のデザインの作り直し(2026-12-01)

工程ごとのスキルの一覧の HTML `スキルの一覧.html` を、デザインから作り直した。工程のボタンで、その工程で使うスキルだけに絞れる。スキルごとに 1 枚のカードを置き、説明、インプット、アウトプット、使う場面の 4 つの項目に分けた。インプットとアウトプットは、各 skill の SKILL.md(gstack-design-review の `--build` は sections/build-loop.md)から取った。直した HTML は、slide-creator-studio の `output-slides/2026-11-25_品質保証のテストの2つの軸/` にも写した(中身は cmp で同じ。slide-creator-studio ではコミットしていない)。同期は、`--only payload/test-skills/スキルの一覧.html` と `--only payload/slide-creator-studio/slides` で行い、同期の前の `--check --only` の乖離は、どちらもスキルの一覧.html の 1 件だけだった。この節のコミットは、payload/test-skills の写しだけを持つ。payload/slide-creator-studio/slides の写しは、payload/slide-creator-studio のほかの乖離(design-systems の 3 つと README.md の 106 件)が残っていて、commit の前の検査が止めるので、そのほかの乖離の同期と同じコミットで入る(正本の output-slides は直してある)。公開前の検査(2026-12-01): HTML の中で `/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。禁止の一覧の forbiddenContent は、`sync-payload.mjs --check-artifacts` で該当なし。外から読むもの(フォントを含む)はなく、外へのリンクは資料のスライドの URL の 1 つだけ。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/test-skills/スキルの一覧.html(file) | 承認済み | ユーザーの指示(2026-12-01「これで公開までして」と、公開先を payload の 2 か所に絞った案への「勧めた案で進めて」)。上記の検査 | 中身の更新だけ。mapping は変えない |
| payload/2026-11-25_品質保証のテストの2つの軸/スキルの一覧.html(symlink) | 承認済み | 同上 | 中身の更新だけ。指す先は変えない |

## test-skills のブラックボックステストの skill の構成のマインドマップの更新(2026-12-01)

designing-black-box-test-cases の references/ の `テストケースを作るskillの構成.html`(skill の構成のマインドマップ)を直した。根の枠を skill の名前にし、元にした資料(IPA のガイドブックと JSTQB のシラバス)の枠と、その下の具体の中身の枠を足した。テスト観点 1〜4 に IPA の本文の語の名前(機能、バリエーション、関係・組み合わせ、期待結果)を付けた。入力を必須(テストベース、工程の選択)と任意(候補の指定、候補の選び直し、出力先のフォルダ)に分け、出力をチャット、md、HTML の 3 つにした。同期は `--only payload/test-skills` で行い、同期の前の `--check --only` の乖離は、この HTML の 1 件だけだった。コミットは 001d1129。公開前の検査は push のあとに行った(2026-12-01): HTML の中で `/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。禁止の一覧の forbiddenContent は、`sync-payload.mjs --check-artifacts` で該当なし。外から読むものはない。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/test-skills/.claude/skills(mirror) | 承認済み | ユーザーの指示(2026-12-01「いますぐ最新ばんにして！！」と、この記録を足すことへの「はい、足して」)。上記の検査 | designing-black-box-test-cases の テストケースを作るskillの構成.html の中身の更新だけ。mapping は変えない |

## test-skills の break-ui の testing-ui-with-worst-case-data への置き換え(2026-12-01)

break-ui の日本語版を、skill-factory の 8 段階で `testing-ui-with-worst-case-data` に作り直し、test-skills の `.claude/skills/` で置き換えた。新しい skill は SKILL.md と references/ の 4 本の 5 ファイルで、break-ui の 4 ファイル(CATALOG.md、LICENSE、SKILL.md、SOURCE.md)は消した。元の文のうち、AI の動作を変えない文(人物を演じる設定、挨拶、語り口、理由だけの文)は入れず、最悪のデータの値は日本の値だけにした。break-ui の MIT License の全文は、消した LICENSE から NOTICE.md の節「break-ui の元のライセンス」に移し、LICENSE の break-ui の段落の対象のパスと参照先を直した。README.md とスキルの一覧.html は、break-ui の行を新しい skill の行に書き換えた。同期は `--only payload/test-skills` で行い、同期の前の `--check --only` の乖離は、新しい skill の 5 件、break-ui の 4 件、README.md、LICENSE、NOTICE.md、スキルの一覧.html の 4 件の 13 件だった。同期で入った running-e2e-tests-from-test-case-md の変更は、別の作業のもので、この節のコミットには入れない。公開前の検査(2026-12-01): 変える全ファイルで `/Users/`、`MacPro`、`agent-home`、メールアドレスの照合で 0 件。禁止の一覧の forbiddenContent は、`sync-payload.mjs --check-artifacts` で該当なし。

| 資産 | 承認状況 | 承認根拠 | 備考 |
|---|---|---|---|
| ~/Projects/test-skills/.claude/skills(mirror) | 承認済み | ユーザーの指示(2026-12-01「置き換えて」と、公開する中身を見せたうえでの「公開して」)。上記の検査 | testing-ui-with-worst-case-data の追加と break-ui の削除。mapping は変えない |
| ~/Projects/test-skills の README.md、LICENSE、NOTICE.md、スキルの一覧.html(file) | 承認済み | 同上 | 中身の更新だけ。mapping は変えない |
