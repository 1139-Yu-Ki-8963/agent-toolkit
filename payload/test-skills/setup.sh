#!/usr/bin/env bash
# test-skills の準備のスクリプト。
# このフォルダの直下で走らせる。
#
#   ./setup.sh   skill のスクリプトが使う node と npm があるかを確かめる

set -euo pipefail

cd "$(dirname "$0")"

for arg in "$@"; do
  case "$arg" in
    -h|--help) sed -n '2,5p' "$0"; exit 0 ;;
    *) echo "知らない引数です: $arg" >&2; exit 2 ;;
  esac
done

# skill のスクリプト(HTML を書く、組み合わせの表を作る)が使う node と npm
for tool in node npm; do
  if command -v "$tool" >/dev/null 2>&1; then
    echo "$tool があります。"
  else
    echo "注意: $tool がありません。designing-black-box-test-cases と designing-experience-based-test-cases のスクリプトを使うときは、$tool を入れてください。"
  fi
done

echo
echo "準備が終わりました。このフォルダで Claude Code を開くと、.claude/skills/ の skill が読み込まれます。"
