#!/usr/bin/env node
// 目的: 登録データのフォルダを用意し、スキル管理 DB に登録するコマンドを 1 回動かして、次に埋めるか直す空欄を登録の結果に書く。登録できると、登録のコマンドが、スキルのフォルダを出力先のフォルダに書く
// 引数: start か next、"<一時フォルダのパス>"、"<出力先のフォルダ>"。環境変数 SKILL_FORM_TOOL に、登録のコマンドのパスを渡せる(ないときは、ホームの直下のフォルダの tools/cloud/form.mjs)
// 読むもの: <一時フォルダのパス>/登録データ/。start は、登録のコマンドのリポジトリに残した、同じ名前のスキルの登録データの JSON ファイル
// 書くもの: <一時フォルダのパス>/登録データ/、<一時フォルダのパス>/登録の結果.txt、<一時フォルダのパス>/前の結果.json。登録できたときは、登録のコマンドが <出力先のフォルダ> とリポジトリの登録データの JSON ファイル
// 終了コード: start は、0 が用意できた。next は、0 が登録した、1 が埋めるか直す空欄がある。どちらも 2 は続けられない
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KEPT = 'docs/design/skills/登録データ';
const SAME = 3;
const stop = (why, next) => { console.error(`理由: ${why}\nユーザーが次にすること: ${next}`); process.exit(2); };
const [mode, temp, out, ...rest] = process.argv.slice(2);
if (!['start', 'next'].includes(mode) || !temp || !out || rest.length) stop('引数が、start か next、一時フォルダ、出力先のフォルダの 3 つでない。', '引数を確かめてから、もう一度実行する。');

function findTool() {
  if (process.env.SKILL_FORM_TOOL) return process.env.SKILL_FORM_TOOL;
  return fs.readdirSync(os.homedir()).map((d) => path.join(os.homedir(), d, 'tools/cloud/form.mjs')).find((f) => fs.existsSync(f));
}
const tool = findTool();
if (!tool || !fs.existsSync(tool)) stop('スキル管理 DB に登録するコマンド(tools/cloud/form.mjs)が見つからない。', '登録のコマンドを持つリポジトリをホームの直下に置いてから、もう一度実行する。');
const name = path.basename(path.resolve(out));
const forms = path.join(temp, '登録データ');
const result = path.join(temp, '登録の結果.txt');
const before = path.join(temp, '前の結果.json');

function run() {
  const r = spawnSync(process.execPath, ['--no-warnings', tool, forms, path.dirname(path.resolve(out))], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0 && r.status !== 1) { process.stderr.write(r.stderr || `理由: 登録のコマンドが終わらなかった(${r.error?.message ?? r.signal})。\nユーザーが次にすること: もう一度実行する。\n`); process.exit(2); }
  fs.writeFileSync(result, r.stdout);
  return r;
}

if (mode === 'start') {
  const kept = path.join(path.dirname(tool), '../..', KEPT, name);
  // 前に作ったスキルの登録データがあれば、それを直すので、登録はまだしない
  if (fs.existsSync(kept)) { fs.cpSync(kept, forms, { recursive: true }); fs.writeFileSync(result, `前に登録した登録データの JSON ファイルを写した。直す登録データの JSON ファイル: ${forms}\n`); } else run();
  console.log(fs.readFileSync(result, 'utf8').trim());
} else {
  const r = run();
  console.log(r.stdout.trim());
  const made = /^スキルのフォルダ: (.*)$/m.exec(r.stdout)?.[1];
  if (made && path.resolve(made) !== path.resolve(out)) stop(`登録したスキルの名前が、出力先のフォルダの名前と違う(${path.basename(made)})。`, '出力先のフォルダの最後のフォルダの名前を、スキルの名前にしてから、もう一度実行する。');
  const last = fs.existsSync(before) ? JSON.parse(fs.readFileSync(before, 'utf8')) : { text: '', times: 0 };
  const times = last.text === r.stdout ? last.times + 1 : 1;
  fs.writeFileSync(before, JSON.stringify({ text: r.stdout, times }));
  if (r.status === 1 && times >= SAME) stop(`同じ理由で ${SAME} 回続けて登録できない(${r.stdout.trim().split('\n')[0]})。`, '登録の結果の空欄と理由を見て、構成の案を直してから、もう一度実行する。');
  process.exitCode = made ? 0 : 1;
}
