---
paths:
  - "**/hooks/**"
  - "**/rules/hook-writing/**"
---

# hook のスクリプトの完成例

`hooks/post-tool-use-write-file.js` の全文である。

```javascript
// README: hooks/post-tool-use-write-file/README.md
"use strict";
const fs = require("fs");
const path = require("path");
const { runTextlint } = require("./post-tool-use-write-file/run-textlint.js");
const { htmlText } = require("./post-tool-use-write-file/html-text.js");

const EVENT = "PostToolUse";
const PROMPT_DIR = path.join(__dirname, "post-tool-use-write-file");

function readPrompt(fileName) {
  return fs.readFileSync(path.join(PROMPT_DIR, fileName), "utf8");
}

function isMarkdown(filePath) {
  return typeof filePath === "string" && filePath.endsWith(".md");
}

function isHtml(filePath) {
  return typeof filePath === "string" && /\.html?$/i.test(filePath);
}

function checkLinks(input, text) {
  const filePath = input.tool_input && input.tool_input.file_path;
  if (!isMarkdown(filePath) || text === null) return [];
  const dir = path.dirname(filePath);
  const broken = [];
  const linkPattern = /\[[^\]]*\]\(([^)\s]+)\)/g;
  let m;
  while ((m = linkPattern.exec(text)) !== null) {
    const target = m[1].split("#")[0];
    if (target === "" || /^[a-z]+:/i.test(target) || target.startsWith("/")) continue;
    if (!fs.existsSync(path.resolve(dir, decodeURI(target)))) broken.push(m[1]);
  }
  if (broken.length === 0) return [];
  return [{ kind: "violation", source: "checkLinks", text: "リンク先のファイルがない: " + broken.join(", ") }];
}

function isHookScript(filePath) {
  return typeof filePath === "string" && filePath.endsWith(".js") && /\/hooks\/.+\.js$/.test(filePath);
}

function checkHookRequires(input, text) {
  const filePath = input.tool_input && input.tool_input.file_path;
  if (!isHookScript(filePath) || text === null) return [];
  const hooksDir = filePath.replace(/(\/hooks\/).*$/, "$1");
  const outside = [];
  const requirePattern = /require\(\s*(?:"([^"]*)"|'([^']*)')\s*\)/g;
  let m;
  while ((m = requirePattern.exec(text)) !== null) {
    const target = m[1] !== undefined ? m[1] : m[2];
    if (!target.startsWith(".")) continue;
    const resolved = path.resolve(path.dirname(filePath), target);
    if (!(resolved + path.sep).startsWith(hooksDir)) outside.push(target);
  }
  if (outside.length === 0) return [];
  return [{ kind: "violation", source: "checkHookRequires", text: "hook が hooks/ の外のファイルを読み込んでいる: " + outside.join(", ") + "。規約集 hook-writing-rule の規則「hooks/ の中のどこに置くか」により、hook だけが呼ぶファイルは hooks/ の下に置く。" }];
}

function hookNameOf(filePath) {
  if (typeof filePath !== "string") return null;
  const m = filePath.match(/\/hooks\/([^/]+)\.js$/) || filePath.match(/\/hooks\/([^/]+)\/README\.md$/);
  return m ? { hooksDir: filePath.slice(0, filePath.indexOf("/hooks/") + 7), name: m[1] } : null;
}

function checkHookTests(input) {
  const filePath = input.tool_input && input.tool_input.file_path;
  const hook = hookNameOf(filePath);
  if (!hook) return [];
  const readme = path.join(hook.hooksDir, hook.name, "README.md");
  const testFile = path.join(hook.hooksDir, hook.name, hook.name + ".test.js");
  if (!fs.existsSync(readme)) return [];
  const lines = fs.readFileSync(readme, "utf8").split("\n");
  const header = lines.findIndex((l) => l.startsWith("| 検査の名前 |"));
  if (header < 0) return [];
  const columns = lines[header].split("|").map((c) => c.trim());
  const testColumn = columns.indexOf("テスト");
  const expected = [];
  for (let i = header + 2; i < lines.length && lines[i].startsWith("|"); i++) {
    const cell = testColumn >= 0 ? lines[i].split("|")[testColumn] || "" : "";
    const names = [...cell.matchAll(/「([^」]+)」/g)].map((x) => x[1]);
    if (names.length === 0) expected.push(lines[i].split("|")[1].trim() + ": 列「テスト」に名前がない");
    else expected.push(...names);
  }
  const tests = fs.existsSync(testFile) ? fs.readFileSync(testFile, "utf8") : "";
  const missing = expected.filter((name) => !tests.includes(name));
  if (missing.length === 0) return [];
  return [{ kind: "violation", source: "checkHookTests", text: "README の検査の表の列「テスト」の名前が、" + path.relative(hook.hooksDir, testFile) + " にない: " + missing.join("、") + "。規約集 hook-writing-rule の規則「スクリプト、README、点検の依頼の文が持つもの」により、テストは検査ごとに列「テスト」の名前を持つ。" }];
}

// 禁止語の検査。textlint の実行は、run-textlint.js に置く。
// HTML は、html-text.js が取り出した見える文(script と style の外の文、alt、title、aria-label、placeholder の値、script の中の日本語の文字列)を、
// HTML と同じ行の数の一時のテキストのファイルに書いて、textlint にかける
function checkBannedWords(input) {
  const filePath = input.tool_input && input.tool_input.file_path;
  if (!(isMarkdown(filePath) || isHtml(filePath)) || !fs.existsSync(filePath)) return [];
  let r;
  if (isHtml(filePath)) {
    const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "post-tool-use-html-"));
    const file = path.join(dir, path.basename(filePath) + ".txt");
    fs.writeFileSync(file, htmlText(fs.readFileSync(filePath, "utf8")));
    r = runTextlint(file);
    fs.rmSync(dir, { recursive: true, force: true });
    if (r.status === "violation") r.output = r.output.split(file).join(filePath);
  } else {
    r = runTextlint(filePath);
  }
  if (r.status === "ok") return [];
  if (r.status === "missing") {
    return [{ kind: "prompt", source: "checkBannedWords", text: "禁止語の検査をしていない。textlint が " + r.bin + " にない。ユーザーに sudo sh ~/agent-home/config/nix/apply.sh の実行を頼む。" }];
  }
  const where = isHtml(filePath) ? "指摘の行の番号は、HTML の行の番号。" : "";
  return [{ kind: "violation", source: "checkBannedWords", text: "禁止語がある。指摘のメッセージの言い換えで直す。" + where + "\n" + r.output }];
}

const CHECKS = [checkLinks, checkHookRequires, checkHookTests, checkBannedWords];

function summarize(results) {
  const lines = [];
  for (const kind of ["violation", "prompt"]) {
    const items = results.filter((r) => r.kind === kind);
    if (items.length === 0) continue;
    lines.push(kind === "violation" ? "違反" : "点検の依頼");
    for (const r of items) {
      lines.push(r.source);
      lines.push(r.text);
    }
  }
  return lines.join("\n");
}

function main(raw) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch (e) {
    process.exit(0);
  }
  if (input.hook_event_name !== EVENT) process.exit(0);

  let text = null;
  const filePath = input.tool_input && input.tool_input.file_path;
  if (EVENT === "PostToolUse" && filePath && fs.existsSync(filePath)) {
    text = fs.readFileSync(filePath, "utf8");
  }

  const results = CHECKS.flatMap((check) => check(input, text));
  if (results.length === 0) process.exit(0);

  const message = summarize(results);
  const hasViolation = results.some((r) => r.kind === "violation");
  if (EVENT === "Stop" || hasViolation) {
    process.stderr.write(message + "\n");
    process.exit(2);
  }
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: EVENT, additionalContext: message } }) + "\n"
  );
  process.exit(0);
}

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (raw += chunk));
process.stdin.on("end", () => main(raw));
```
