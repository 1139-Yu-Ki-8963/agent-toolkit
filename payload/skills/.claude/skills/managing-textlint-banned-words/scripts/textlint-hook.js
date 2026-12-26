#!/usr/bin/env node
// 目的: このスキルが settings.json の hooks.PostToolUse に登録する項目が呼び、書いた md と HTML を textlint で検査する
// 引数: <.textlintrc.json のパス> <textlint.js のパス>
// 読むもの: 標準入力の JSON の tool_input.file_path のファイル
// 書くもの: 標準エラーに、textlint の指摘。HTML のときは、見える文を一時フォルダに書き、検査のあとに消す
// 終了コード: 0 は、指摘がない、検査の対象の外、標準入力が JSON でない、対象のファイルがないのどれか。2 は、指摘がある、textlint がない、textlint が検査に失敗したのどれか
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
  // .htm と大文字の拡張子も、ブラウザーでは同じ HTML として開くため、対象に入れる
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
  // 指摘に一時ファイルのパスが残ると、直すファイルが分からないため、元のパスに戻す
  if (isHtml) output = output.split(target).join(filePath);
  // textlint は、指摘があるときに 1、設定を読めないなどの失敗のときにほかの値で終わる
  if (r.status !== 1) output = "textlint が検査できない。" + config + " と、同じフォルダの ai-words-dict.json の形を確かめる。\n" + output;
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
