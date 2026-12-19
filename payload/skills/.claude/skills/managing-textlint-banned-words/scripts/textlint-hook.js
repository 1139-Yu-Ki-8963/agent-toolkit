// このスキルが settings.json の hooks.PostToolUse に登録する項目が呼ぶスクリプト。使い方: node textlint-hook.js <.textlintrc.json のパス> <textlint.js のパス>
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { htmlText } = require("./html-text.js");

function run(raw, config, bin) {
  let filePath = "";
  try {
    filePath = JSON.parse(raw).tool_input.file_path || "";
  } catch (e) {
    return { code: 0 };
  }
  const isMd = filePath.endsWith(".md");
  const isHtml = /\.html?$/i.test(filePath);
  if (!isMd && !isHtml) return { code: 0 };
  if (!fs.existsSync(filePath)) return { code: 0 };
  if (!fs.existsSync(bin)) {
    return { code: 2, message: "textlint が " + bin + " にない。managing-textlint-banned-words を実行して入れる。" };
  }
  let target = filePath;
  let dir = null;
  if (isHtml) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-hook-"));
    target = path.join(dir, path.basename(filePath) + ".txt");
    fs.writeFileSync(target, htmlText(fs.readFileSync(filePath, "utf8")));
  }
  const r = spawnSync(process.execPath, [bin, "--config", config, target], { encoding: "utf8" });
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  if (r.status === 0) return { code: 0 };
  let output = r.stdout + r.stderr;
  if (isHtml) output = output.split(target).join(filePath);
  return { code: 2, message: output };
}

module.exports = { run };

if (require.main === module) {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    const r = run(raw, process.argv[2], process.argv[3]);
    if (r.message) process.stderr.write(r.message);
    process.exit(r.code);
  });
}
