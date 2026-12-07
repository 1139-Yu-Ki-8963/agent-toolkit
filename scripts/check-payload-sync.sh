#!/usr/bin/env bash
# PreToolUse(Bash) — payload/ が正本(このリポジトリの外の作業環境)と乖離した状態での
# git commit を block する。乖離検知は scripts/sync-payload.mjs --check に委譲する。
# staged に payload/<name> 配下のファイルがある場合は、その prefix の mapping だけを --only で検査し、
# staged に payload/ 配下がなければ全 mapping を検査する。
set -euo pipefail

input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null || true)

case "$cmd" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac

cwd=$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null || true)
[ -z "$cwd" ] && cwd="$PWD"

# このリポジトリでなければ対象外
[ -f "$cwd/scripts/sync-payload.mjs" ] || exit 0

# 緊急口
[ "${CLAUDE_PAYLOAD_SYNC_SKIP:-}" = "1" ] && exit 0

# 新PC・clone直後の fail-safe（正本が存在しない環境では検査不能）
[ -f "$cwd/.private/sync-manifest.json" ] || exit 0

# node が使えない場合は fail-safe で block しない
command -v node >/dev/null 2>&1 || exit 0

# 検査スコープの決定: staged の payload/<name> prefix ごとに --only 検査。
# staged に payload/ 配下がなければ空 prefix 1 件（= 全 mapping 検査）とする。
# core.quotepath=false で、日本語のファイル名を「\343…」の形にせず、そのまま受け取る。
staged=$(git -C "$cwd" -c core.quotepath=false diff --cached --name-only 2>/dev/null || true)
# スキルのフォルダ(.claude/skills/<スキルの名前>)と規約のフォルダ(.claude/rules/<規約のフォルダ>)の下のファイルは、
# そのフォルダを prefix にし、直したスキルか規約だけを公開するコミットを、ほかのスキルの乖離で止めない。
# payload/ の直下のファイル(Web開発の工程とスキル.html と スキルと規約の一覧.html)は prefix にしない。
payload_staged=$(printf '%s\n' "$staged" | grep '^payload/' || true)
prefixes=$(printf '%s\n' "$payload_staged" | awk -F/ 'NF > 2 { for (i = 1; i < NF - 1; i++) if ($i == ".claude" && ($(i + 1) == "skills" || $(i + 1) == "rules")) { p = $1; for (j = 2; j <= i + 2; j++) p = p "/" $j; print p; next } print $1 "/" $2 }' | sort -u || true)

run_check() {
  # $1: --only に渡す prefix（空なら全体検査）
  local drift_output status
  if [ -n "$1" ]; then
    drift_output=$(cd "$cwd" && node scripts/sync-payload.mjs --check --only "$1" 2>&1) && return 0
  else
    drift_output=$(cd "$cwd" && node scripts/sync-payload.mjs --check 2>&1) && return 0
  fi
  status=$?
  if [ "$status" -eq 1 ]; then
    {
      echo "[PAYLOAD-SYNC-BLOCK] payload が正本と乖離しています。node scripts/sync-payload.mjs --apply${1:+ --only $1} で同期してから commit してください。"
      echo "$drift_output"
    } >&2
    exit 2
  fi
  # node 実行エラー等（status が 1 以外）は fail-safe で block しない
  return 0
}

# 一覧の 2 つの HTML のどちらかをコミットに入れるときは、2 つともスキルと規約の今の中身から作り直したものと同じかを確かめる
if printf '%s\n' "$payload_staged" | grep -qxE 'payload/(Web開発の工程とスキル|スキルと規約の一覧)\.html'; then
  if ! catalog_output=$(cd "$cwd" && node scripts/build-skill-catalog.mjs --check 2>&1); then
    {
      echo "[PAYLOAD-SYNC-BLOCK] payload/Web開発の工程とスキル.html か payload/スキルと規約の一覧.html が、今のスキルと規約から作ったものと違います。node scripts/build-skill-catalog.mjs で作り直してから commit してください。"
      echo "$catalog_output"
    } >&2
    exit 2
  fi
fi

if [ -n "$prefixes" ]; then
  while IFS= read -r p; do
    [ -n "$p" ] && run_check "$p"
  done <<EOF
$prefixes
EOF
elif [ -z "$payload_staged" ]; then
  run_check ""
fi

exit 0
