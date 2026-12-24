#!/usr/bin/env node
// 目的: プロジェクトの .claude/settings.json の hooks.PostToolUse に、.design-md-lint/check-file.mjs を呼ぶ登録を追加した下書きを作る。同じ登録が既にあるときは、今の中身のままの下書きを作る
// 引数: "<settings.json のパス>" "<書く中身のフォルダ>" "<登録結果の JSON を書くパス>"
// 読むもの: 引数の settings.json(あるときだけ)、references/登録結果.schema.json
// 書くもの: <書く中身のフォルダ>/.claude/settings.json(ほかの設定と、ほかの hook は、そのまま残す)、登録結果の JSON
// 終了コード: 0 は書いた。1 は settings.json が JSON として読めないか、hooks の形が想定と違うか、書けないか、登録結果の JSON が形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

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
  const [file, draft, resultFile] = process.argv.slice(2);
  if (!resultFile) stop(2, '引数が 3 つない', 'settings.json のパス、書く中身のフォルダ、登録結果の JSON を書くパスを渡す');
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}';
  let current;
  try { current = JSON.parse(text); } catch (e) { stop(1, `${file} を JSON として読めない(${e.message})`, 'settings.json を JSON の形に直してから、もう一度実行する'); }
  let r;
  try { r = addRegistration(current); } catch (e) { stop(1, `${file} の形が想定と違う(${e.message})`, 'settings.json の hooks.PostToolUse を配列に直してから、もう一度実行する'); }
  fs.mkdirSync(path.join(draft, '.claude'), { recursive: true });
  // 登録が既にあるときに書き直すと、字下げの違いだけで上書きになるので、今の文字列をそのまま使う
  fs.writeFileSync(path.join(draft, '.claude', 'settings.json'), r.changed ? `${JSON.stringify(r.settings, null, 2)}\n` : text);
  writeJson('登録結果', resultFile, { 変更: r.changed, パス: file });
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, 'settings.json を読めるかと、一時フォルダに書けるかを確かめてから、もう一度実行する');
