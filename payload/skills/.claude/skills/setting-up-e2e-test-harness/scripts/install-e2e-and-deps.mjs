#!/usr/bin/env node
// 目的: 依存と e2e の入れ方の JSON のとおりに、e2e のフォルダをカレントのフォルダにし、使う node のフォルダを PATH の先頭に置いて、アプリの依存を入れ、e2e を node_modules のリンクか npm install か npm ci で入れ、e2e の利用データの送信を止める
// 引数: "<依存と e2e の入れ方の JSON>" "<e2e のフォルダ>" "<使う node のフォルダ>"
// 読むもの: 依存と e2e の入れ方の JSON(欄「アプリの依存の入れ方」「e2e の入れ方」「リンク先の node_modules」「消す node_modules」)
// 書くもの: <e2e のフォルダ>/node_modules(リンクか npm が入れる部品。前からあるリンクと、欄「消す node_modules」が指す実体のフォルダは、リンクを張る前に消す)、<e2e のフォルダ>/.npm-cache/、package-lock.json と .config/ の下(npm と e2e が書く)。コマンドの出力は、そのまま標準出力と標準エラーに流す
// 終了コード: 0 は入れ終えた。1 はコマンドの終了コードが 0 でなかった。2 は呼び出しの誤りか、JSON を読めない。1 と 2 は、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const say = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [file, dir, nodeDir, ...extra] = process.argv.slice(2);
if (!file || !dir || !nodeDir || extra.length > 0) say(2, 'install-e2e-and-deps.mjs の引数の形が違う', 'node install-e2e-and-deps.mjs "<依存と e2e の入れ方の JSON>" "<e2e のフォルダ>" "<使う node のフォルダ>" の形で実行し直す。');
let plan;
try { plan = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { say(2, `${file} を読めない(${e.message})。`, '依存と e2e の入れ方を決める step からやり直す。'); }
const env = { ...process.env, PATH: `${nodeDir}${path.delimiter}${process.env.PATH ?? ''}` };
// 空白で区切り、引用符で囲んだ語は 1 つの引数にする(シェルを通さずに実行するため)
const words = (s) => [...s.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
// Windows の npm は .cmd で、シェルを通さずに起動できないので、node で npm の本体を動かす
const npmCli = path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
const resolve = ([cmd, ...rest]) => (process.platform === 'win32' && cmd === 'npm' ? [process.execPath, [npmCli, ...rest]] : [cmd, rest]);
const runCmd = (argv) => {
  const [cmd, rest] = resolve(argv);
  const r = spawnSync(cmd, rest, { cwd: dir, env, stdio: 'inherit' });
  const code = r.status ?? (r.error ? 127 : 1);
  if (code !== 0) say(1, `${argv.join(' ')} の終了コードが ${code} だった。`, 'コマンドの出力を確かめてから、もう一度依頼する。');
};
const app = plan['アプリの依存の入れ方'];
if (typeof app === 'string' && app !== '入れない' && app.trim() !== '') runCmd(words(app));
const how = plan['e2e の入れ方'];
const own = path.join(dir, 'node_modules');
let stat = null;
try { stat = fs.lstatSync(own); } catch { stat = null; }
// 外す前に入れ方の値とリンク先を確かめ、呼び出しの誤りで今の node_modules を失わないようにする
if (!['入れ済み', 'リンク', 'npm install', 'npm ci'].includes(how)) say(2, `欄「e2e の入れ方」の値「${how}」が、入れ済み、リンク、npm install、npm ci のどれでもない。`, '依存と e2e の入れ方を決める step からやり直す。');
if (how === 'リンク' && !fs.existsSync(plan['リンク先の node_modules'])) say(1, `リンク先 ${plan['リンク先の node_modules']} がない。`, '依存と e2e の入れ方を決める step からやり直す。');
// 古いリンクと切れたリンクは、張り直す前と npm の前に外す(リンクの先は消さない)
if (how !== '入れ済み' && stat?.isSymbolicLink()) fs.unlinkSync(own);
if (how === 'リンク') {
  // ユーザーに見せていない実体のフォルダを消さないため、決めた JSON が挙げたフォルダだけを消す
  if (stat && !stat.isSymbolicLink() && plan['消す node_modules'] !== own) say(2, `実体の ${own} があるのに、欄「消す node_modules」がそのパスでない。`, '依存と e2e の入れ方を決める step からやり直す。');
  if (stat && !stat.isSymbolicLink()) fs.rmSync(own, { recursive: true, force: true });
  try { fs.symlinkSync(plan['リンク先の node_modules'], path.join(dir, 'node_modules'), 'junction'); }
  catch (e) { say(1, `node_modules を ${plan['リンク先の node_modules']} へのリンクにできなかった(${e.message})。`, 'コマンドの出力を確かめてから、もう一度依頼する。'); }
} else if (how === 'npm install' || how === 'npm ci') runCmd(['npm', how.split(' ')[1], '--cache', './.npm-cache']);
else if (how !== '入れ済み') say(2, `欄「e2e の入れ方」の値「${how}」が、入れ済み、リンク、npm install、npm ci のどれでもない。`, '依存と e2e の入れ方を決める step からやり直す。');
runCmd(['npm', 'run', 'e2e', '--', 'telemetry', 'disable']);
process.exit(0);
