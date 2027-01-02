#!/usr/bin/env node
// 目的: 架空の登録のコマンドで run-form.mjs を実行し、登録できたときと、直す空欄があるときの登録の結果を、見本として書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし
// 書くもの: <見本のフォルダ>/登録できたとき.txt、<見本のフォルダ>/空欄を直すとき.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書けた。2 は呼び出しの誤りか、見本を作れなかった
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [to, ...rest] = process.argv.slice(2);
if (!to || rest.length) { console.error('理由: 引数が、見本のフォルダのパス 1 つでない。\nユーザーが次にすること: 見本のフォルダのパスを渡して、もう一度実行する。'); process.exit(2); }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'drafting-sample-'));
process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
const tool = path.join(temp, 'form.mjs');
// 登録のコマンドの代わり。最初の呼び出しは断り、2 回目は登録できる
fs.writeFileSync(tool, `import fs from 'node:fs';
const [forms, to] = process.argv.slice(2);
if (!fs.existsSync(forms)) { fs.mkdirSync(forms); console.log('DB が止めた。次の空欄を直して、同じコマンドをもう一度実行する。\\n- 登録データ-1.jsonc の「題」: 空になっている'); process.exitCode = 1; }
else { fs.mkdirSync(to + '/summarizing-logs', { recursive: true }); console.log('登録した。\\nスキルのフォルダ: ' + to + '/summarizing-logs'); }
`);
const out = path.join(temp, 'skills/summarizing-logs');
fs.mkdirSync(to, { recursive: true });
for (const [file, code] of [['空欄を直すとき.txt', 1], ['登録できたとき.txt', 0]]) {
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'run-form.mjs'), 'next', temp, out], { encoding: 'utf8', env: { ...process.env, SKILL_FORM_TOOL: tool } });
  if (r.status !== code) { console.error(`理由: 見本を作れない(${r.stderr.trim()})。\nユーザーが次にすること: スキルを入れ直してから、もう一度実行する。`); process.exit(2); }
  fs.writeFileSync(path.join(to, file), r.stdout.replaceAll(`${temp}/`, 'output/2026-12-09-1000/'));
}
