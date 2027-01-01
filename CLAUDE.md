# agent-toolkit / CLAUDE.md(リポジトリ作業手順書)

このファイルは、agent-toolkit リポジトリを clone して Claude Code を起動した AI 向けの手順書である。配布物は `payload/` の下のスキルで、利用者はスキルのフォルダを、使うプロジェクトの `.claude/skills/` へ複製するだけで使う。インストーラはない(2026-09-29 に bundle `claudecode-global-setup` とともに閉じた)。

## クラウドで、スキルを作る、直す、公開する依頼を受けたとき

この節は、このリポジトリの持ち主のプロジェクトのスレッドで動く AI 向けである。正本は、持ち主の非公開のリポジトリ `agent-home` にある。

「〇〇スキルを作成しろ」のような一言だけの依頼でも、質問をせずに、次の順に進める。

1. `add_repo` で、このリポジトリと同じ持ち主の `agent-home` を、`push` の権限で付ける。「pushes from this session will be refused」と返っても進める。
2. `agent-home` を、このリポジトリの隣のフォルダに clone する。
3. `agent-home` の `tools/cloud/README.md` を全文読む。新しいスキルを作る依頼では、節「一言の依頼からスキルを作って公開する」を、公開と完了の報告まで続けて進める。

環境に入っているほかのスキル作成のスキルは使わない。このリポジトリの `payload/` に、直接スキルを置かない。`agent-home` を付けられないときは、何も作らずに、その理由を報告する。

## このリポジトリで開発する人向け

リポジトリ直下の `.claude/settings.json` に、`git commit` 前に走る hook が 2 本登録されている。

- `scripts/check-payload-sync.sh`: payload が正本と乖離していれば止める。
- `scripts/check-payload-artifacts.sh`: 配布してはいけない実行時生成物が payload にあれば止める。

payload を直接編集してはならない。正本(private な作業環境)を直し、`scripts/sync-payload.mjs --apply` で写す。

---

## payload 同期機構(正本 → payload)

`payload/` の中身は private 環境の正本(このリポジトリの外の作業環境の各リポジトリ)のコピーである。手動コピーによる二重管理を避けるため、`.private/sync-manifest.json` に対応表を持ち、`scripts/sync-payload.mjs` が乖離検知と同期を行う。`.private/` は git の対象外で公開しないフォルダで、対応表、公開承認台帳 `.private/public-approval-ledger.md`、禁止の値 `.private/payload-forbidden-content.json` を持つ。

### インターフェース

```
node scripts/sync-payload.mjs --list             # manifest の全マッピングを表示
node scripts/sync-payload.mjs --check            # 乖離検知(書き込みなし)。乖離があれば exit 1
node scripts/sync-payload.mjs --check-artifacts  # payload/ 配下の禁止アーティファクトの残存を検知
node scripts/sync-payload.mjs --apply            # 乖離を正本の内容で payload に反映(manual は書かない)
node scripts/sync-payload.mjs --check --only payload/skills   # 1 つの配布物だけを対象にする
node scripts/sync-payload.mjs --apply --only payload/skills/.claude/skills/<スキルの名前>   # 1 つのスキルのフォルダだけを写す(mirror の dst より深い prefix)
node scripts/build-skill-catalog.mjs             # payload/スキルと規約の一覧.html を作り直す(同期のあとに流す)
node scripts/build-skill-catalog.mjs --check     # HTML が、payload の SKILL.md と規約の md と scripts/skill-catalog.json と catalog/ に合っているかを確かめる
```

`payload/スキルと規約の一覧.html` は、正本から写すファイルではなく、`scripts/build-skill-catalog.mjs` が作る。スキルの説明は SKILL.md の description から、規約の読み込まれる場面は規約の md の `paths:` から取る。配布フォルダごとの規約とスキルは、`scripts/skill-catalog.json` の `folders` に手で書く。「工程から探す」に載せる規約とスキルと、その種類、出どころ(自作、本体、公式、外部製)、工程、カテゴリー、観点は、`catalog/データ/物.json` に手で書き、タグに使ってよい値は `catalog/データ/` の値を決める表(種類、出どころ、工程、カテゴリー、観点)が持つ。表の形は `catalog/schema.sql` が決め、スクリプトが作るたびにメモリの上の SQLite へ読み込んで確かめる。一覧の設計書とデータは `catalog/` が持つ(中身は `catalog/README.md`)。目的の分類(言語、テストレベル、手法など)は `catalog/データ/目的.json` の `facets`、使ってよい語は `catalog/データ/分類.json`、未承認の候補を含む外部ツールは `catalog/データ/外部ツール.json` が持ち、`scripts/catalog-facets.mjs` が `--check` と作り直しのときに確かめる。スキル同士の関連は `catalog/データ/スキルの関連.json` で管理し、目的の流れの受け渡しは、そこからスクリプトが作る。スキルか規約を追加するか移したら、`skill-catalog.json` と `catalog/データ/` を直してから作り直す。直していないと、`--check` も作り直しも、足りない項目を出して止まる。`catalog/データ/物.json` への追加し忘れは、`--check` も作り直しも止めないので、「工程から探す」に載せるかを自分で確かめる。各スキルの説明の図は、スキルのフォルダに `guide.html` か `references/スキルの構成.html` があれば、一覧がリンクを出す。新しい形に移したスキルの案内 `guide.html` は、正本の側で、スキル generating-skill-guide で作る。

### 1 つのスキルの公開

公開するスキル(`.private/sync-manifest.json` の写し元の下にあるスキル)を直したら、同じ作業の中で、直したスキルだけを次の順に公開する。直したスキルのほかの乖離は写さない。この決まりの本体は、常に読み込まれる規約 behavior-rule の規則「AI が変えるファイルと箇所の範囲」にある。

1. 正本のリポジトリで、直したスキルのフォルダのファイルだけをコミットする。
2. `node scripts/sync-payload.mjs --apply --only <payload の中のスキルのフォルダ>` で写す(例: `payload/skills/.claude/skills/<スキルの名前>`)。
3. `node scripts/build-skill-catalog.mjs` で一覧を作り直し、`node scripts/build-skill-catalog.mjs --check` で確かめる。
4. スキルのフォルダと `payload/スキルと規約の一覧.html` だけを `git add` してコミットする。
5. `git push origin main` で push する。

### manifest のモード

| mode | 意味 |
|---|---|
| `mirror` | ディレクトリ全体をミラー。src にのみ存在するファイルは追加、dst にのみ存在するファイルは削除対象 |
| `file` | 単一ファイルのバイト比較とコピー。mirror 配下を指す場合は overlay として扱い、mirror 側の削除対象から除外する |
| `manual` | 意図的に正本と差分がある配布物。`--check` は情報表示のみで失敗にせず、`--apply` は書き込まない |

### 運用ルール

`sync-manifest.json` の mapping 追加(`mirror` / `file`)は、public リポジトリへの公開判断である。追加する前に、対象に環境固有のパス、秘密情報、プロジェクト固有の名前が含まれないことを確かめ、`.private/public-approval-ledger.md` に承認の記録を追加すること。承認なしの mapping 追加を禁止する。除外と判断した資産は manifest から mapping を削除し、payload からも除く。

### commit 時 block(`[PAYLOAD-SYNC-BLOCK]`)

`scripts/check-payload-sync.sh`(PreToolUse(Bash))が `git commit` の前に `sync-payload.mjs --check` を走らせ、乖離があれば exit 2 で止める。staged に `payload/<name>/` 配下のファイルがあるときは、その `<name>` の mapping だけを検査する。staged のファイルが `.claude/skills/<スキルの名前>/` の下にあるときは、そのスキルのフォルダだけを検査し、`.claude/rules/<規約のフォルダ>/` の下にあるときは、その規約のフォルダだけを検査する。staged に `payload/スキルと規約の一覧.html` があるときは、`build-skill-catalog.mjs --check` で HTML を確かめる。受けたときの対応は次のとおり。

1. stderr に出た DRIFT の一覧を確かめる。
2. `node scripts/sync-payload.mjs --apply` で乖離を解消する。
3. 差分を `git add` してから、もう一度 `git commit` する。
4. 緊急口(常用禁止): `CLAUDE_PAYLOAD_SYNC_SKIP=1 git commit ...` で、そのコマンドだけ検査を飛ばせる。

`.private/sync-manifest.json` が存在しない環境(clone 直後の別の PC など)では、hook は fail-safe で素通りし、スクリプトは対応表がないと伝えて終わる。

### 正本がなくなった mapping

正本の側でフォルダが削除された mapping は、`--check` で「source missing」として表示される。放置せず、次のどちらかを行う。配布を続けるなら manifest を `manual` に変えて理由を書く。配布をやめるなら mapping を削除し、payload からも除き、台帳に除外を記録する。

---

## payload 禁止アーティファクト機構(配布してはいけない実行時生成物の除外)

正本の側には正当に存在するが、payload には同梱してはいけないファイル(プロジェクトローカルな実行時生成物など)が mirror 経由で混入する事故があった。`scripts/payload-artifacts.json` に禁止パターンの枠を持ち、`sync-payload.mjs` の mirror コピーと独立スキャン(`--check-artifacts`)の両方でこれを弾く。

### 禁止パターンのデータファイル

| ファイル | 役割 |
|---|---|
| `scripts/payload-artifacts.json` | 公開側。キーの枠だけを持ち、値は空 |
| `.private/payload-forbidden-content.json` | 非公開側(git の対象外)。実際の値を持つ |

合成の対象は 3 キー。`names` はパスの各セグメントとの完全一致、`pathSuffixes` は相対パスの末尾一致、`forbiddenContent` はファイル内容の部分一致で判定する。新しい除外対象は非公開側へ追加し、公開側へ値を書き戻さない。

### 動き

- mirror コピー時: src 側の walk 結果からだけ禁止パターンを除く(dst 側は除かない)。新規の混入を防ぎつつ、すでに payload にあるものは "extra" の乖離として `--check` / `--apply` で検知、削除される。
- 独立スキャン: `--check-artifacts` は manifest と無関係に `payload/` 全体を走査し、一致があれば exit 1。manual mapping や手動コピーによる混入も捕まえる。
- commit 時 block(`[PAYLOAD-ARTIFACTS-BLOCK]`): `scripts/check-payload-artifacts.sh` が `git commit` の前に `--check-artifacts` を走らせ、該当があれば exit 2 で止める。該当ファイルを `git rm` し、構造的な混入源なら非公開側にパターンを追加する。緊急口(常用禁止)は `CLAUDE_PAYLOAD_ARTIFACTS_SKIP=1`。
