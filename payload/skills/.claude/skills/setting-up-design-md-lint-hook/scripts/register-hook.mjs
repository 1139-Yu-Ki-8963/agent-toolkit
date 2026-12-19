#!/usr/bin/env node
// 目的: プロジェクトの .claude/settings.json の hooks.PostToolUse に、.design-md-lint/check-file.mjs を呼ぶ登録を追加する。同じ登録が既にあるときは書かない
// 引数: "<settings.json のパス>"
// 読むもの: 引数の settings.json(あるときだけ)、references/登録結果.schema.json
// 書くもの: 引数の settings.json(登録がないときだけ。ほかの設定と、ほかの hook は、そのまま残す)。標準出力に 1 行の JSON({"変更": true か false, "パス": ...})
// 終了コード: 0 は書いたか、同じ登録が既にある。1 は settings.json が JSON として読めないか、hooks の形が想定と違う(書かない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';

export const MATCHER = 'Write|Edit';
export const COMMAND = 'node "$CLAUDE_PROJECT_DIR/.design-md-lint/check-file.mjs"';

// 登録を追加した設定と、変更の有無を返す
export function addRegistration(settings) {
  const s = JSON.parse(JSON.stringify(settings));
  s.hooks = s.hooks || {};
  if (!Array.isArray(s.hooks.PostToolUse ?? [])) throw new Error('hooks.PostToolUse が配列でない');
  s.hooks.PostToolUse = s.hooks.PostToolUse || [];
  const exists = s.hooks.PostToolUse.some((g) => g.matcher === MATCHER && Array.isArray(g.hooks) && g.hooks.some((h) => h.type === 'command' && h.command === COMMAND));
  if (exists) return { settings: s, changed: false };
  s.hooks.PostToolUse.push({ matcher: MATCHER, hooks: [{ type: 'command', command: COMMAND }] });
  return { settings: s, changed: true };
}

function main() {
  const [file] = process.argv.slice(2);
  if (!file) { console.error('引数がない。settings.json のパスを渡す'); process.exit(2); }
  let current = {};
  if (fs.existsSync(file)) {
    try { current = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`${file} を JSON として読めない(${e.message})。手で直してから、もう一度実行する`); process.exit(1); }
  }
  let r;
  try { r = addRegistration(current); } catch (e) { console.error(`${file}: ${e.message}。形を確かめてから、もう一度実行する`); process.exit(1); }
  if (r.changed) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(r.settings, null, 2)}\n`); }
  const result = { 変更: r.changed, パス: file };
  guardOrExit('登録結果', result, '出力');
  console.log(JSON.stringify(result));
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
