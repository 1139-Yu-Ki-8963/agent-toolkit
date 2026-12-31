#!/usr/bin/env node
// 目的: 実行者が決めたアプリの依存の入れ方と候補の node_modules の JSON を形で確かめ、e2e のフォルダの node_modules、環境変数 NODE_PATH、PATH の上の e2e のコマンド、候補の node_modules の順に、package.json と同じ版の e2e と @e2e-dev/web を(一時フォルダの下と /nix/store で始まるパスは、消えるので除いて)探して、e2e の入れ方(入れ済み、リンク、npm install、npm ci)とリンク先と、リンクにするときに消す実体の node_modules を JSON に追記する
// 引数: "<依存と e2e の入れ方の JSON>" "<e2e のフォルダ>"
// 読むもの: 依存と e2e の入れ方の JSON、合否の決まり 決まり/まとめ.sql/依存の入れ方.sql(references/依存と e2e の入れ方.schema.json を読む)、<e2e のフォルダ>/package.json と package-lock.json の有無と node_modules、環境変数 NODE_PATH と PATH(E2E_VOLATILE_DIRS があれば、除く一時フォルダの一覧をその値にする。テスト用)の e2e のコマンドとその実体のファイル、候補の node_modules の e2e/package.json と @e2e-dev/web/package.json
// 書くもの: 依存と e2e の入れ方の JSON(欄「e2e の入れ方」「リンク先の node_modules」「消す node_modules」を追記する)。標準出力に同じ JSON。形に合わないときは、直す箇所と、「理由: 」「ユーザーが次にすること: 」の 2 行を標準エラーに出す
// 終了コード: 0 は入れる前に聞くもの(アプリの依存か、npm install か npm ci の e2e か、リンクにするために消す実体の node_modules)がある。1 は JSON が形に合わないか「決まらない」を持つ。2 は呼び出しの誤りか読めない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。5 は聞くものがない
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

// 決めた結果や下書きの JSON を読めないときの、理由と次にすることは references/まとめ.sql/読めない入力.sql が決める
function unreadable(段, file, message) {
  // NUL と片方だけのサロゲートは SQL を通すと変わるので、ファイルの道と文にない私用領域の字に替えて渡し、戻す
  const { 替える: send, 戻す: restore } = 字を替える(file + message);
  const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/読めない入力.sql', import.meta.url)), inputs: { 誤り: { 中身: { 段, ファイル: send(file), 文: send(message) } } } }).問題;
  return [restore(p.理由), restore(p.直し方), p.終了];
}

const stop = (reason, next, code = 2) => { console.error(止まる文(reason, next)); process.exit(code); };
const [file, dir, ...extra] = process.argv.slice(2);
if (!file || !dir || extra.length > 0) stop('decide-e2e-install.mjs の引数の形が違う', 'node decide-e2e-install.mjs "<依存と e2e の入れ方の JSON>" "<e2e のフォルダ>" の形で実行し直す。');
let plan;
try { plan = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(...unreadable('decide', file, e.message)); }
// 合否は 決まり/まとめ.sql/依存の入れ方.sql が決める。形のファイルを読めないとき(終了 2)は、その文で落とす
const bad = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/依存の入れ方.sql', import.meta.url)), inputs: { 結果: { 中身: plan } } }).問題;
if (bad[0]?.終了 === 2) throw new Error(bad[0].理由);
const errors = bad.map((p) => p.理由);
const app = plan?.['アプリの依存の入れ方'];
const cands = plan?.['候補の node_modules'];
if (errors.length > 0) {
  for (const e of errors) console.error(e);
  console.error(止まる文(`依存と e2e の入れ方の JSON が確かめに合わない(${errors.join('、')})。`, '標準エラーの行が指す欄の、アプリの依存の入れ方を依頼の文に書いてから、もう一度依頼する。'));
  process.exit(1);
}

let pkg = {};
// ないときは {} とする。読めないときに何とするかは、まとめ.sql/読めない入力.sql が決める
try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch (e) {
  pkg = e.code === 'ENOENT' ? {} : judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/読めない入力.sql', import.meta.url)), inputs: { 誤り: { 中身: { 段: 'package', 文: e.message } } } }).出す物.pkg;
}
const want = { ...pkg.dependencies, ...pkg.devDependencies };
const NAMES = ['e2e', '@e2e-dev/web'];
const versionOf = (nm, n) => { try { return JSON.parse(fs.readFileSync(path.join(nm, n, 'package.json'), 'utf8')).version; } catch { return undefined; } };
const sameVersions = (nm) => NAMES.every((n) => want[n] && versionOf(nm, n) === want[n]);

// 一時フォルダと /nix/store の直接のパスは、掃除で消えてリンクが切れるので、リンク先にしない
const roots = (process.env.E2E_VOLATILE_DIRS ?? [os.tmpdir(), '/tmp', '/private/tmp', '/var/folders', '/private/var/folders'].join(path.delimiter)).split(path.delimiter).filter(Boolean);
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const under = (p, r) => p === r || p.startsWith(r + path.sep);
const volatile = (p) => roots.some((r) => [path.resolve(p), real(p)].some((x) => under(x, path.resolve(r)) || under(x, real(r))));
const durable = (nm) => !volatile(nm) && !under(path.resolve(nm), '/nix/store');
const own = path.join(dir, 'node_modules');
// 今の node_modules がリンクのときは、指す先が消えない場所のときだけ入れ済みとする
let linked = null;
try { linked = path.resolve(dir, fs.readlinkSync(own)); } catch { linked = null; }

let how;
let link = 'なし';
if (sameVersions(own) && (linked === null || durable(linked))) how = '入れ済み';
else {
  const found = [];
  for (const p of (process.env.NODE_PATH ?? '').split(path.delimiter)) if (p) found.push(p);
  const cmdNames = process.platform === 'win32' ? ['e2e.cmd', 'e2e.exe', 'e2e'] : ['e2e'];
  let cmd = null;
  for (const d of (process.env.PATH ?? '').split(path.delimiter)) {
    for (const n of cmdNames) if (!cmd && d && fs.existsSync(path.join(d, n))) cmd = path.join(d, n);
  }
  if (cmd) {
    // リンクをたどらずに、コマンドのフォルダから見た ../share/e2e/node_modules を先に見る(版の字を持たないパスで指せるため)
    const share = path.join(path.dirname(cmd), '..', 'share', 'e2e', 'node_modules');
    if (fs.existsSync(share)) found.push(path.normalize(share));
    else {
      // ないときは、コマンドの実体のファイルが起動する node_modules/e2e を持つ node_modules を探す
      let real = cmd;
      try { real = fs.realpathSync(cmd); } catch { real = cmd; }
      const parts = real.split(path.sep);
      const i = parts.lastIndexOf('node_modules');
      if (i > 0) found.push(parts.slice(0, i + 1).join(path.sep));
      for (let d = path.dirname(real); d !== path.dirname(d); d = path.dirname(d)) if (fs.existsSync(path.join(d, 'node_modules', 'e2e', 'package.json'))) found.push(path.join(d, 'node_modules'));
      let text = '';
      try { text = fs.readFileSync(real, 'utf8'); } catch { text = ''; }
      // シェルのスクリプトのコマンドは、中に書かれた node_modules/e2e のパスから node_modules を取る
      if (!text.includes('\u0000')) for (const m of text.matchAll(/([^\s"'`$=]*node_modules)[\\/]e2e\b/g)) if (fs.existsSync(m[1])) found.push(m[1]);
    }
  }
  for (const c of cands) found.push(c);
  const ok = found.filter((nm) => sameVersions(nm) && durable(nm) && path.resolve(nm) !== path.resolve(own));
  // 同じ node_modules を、版の字を持つパスと持たないパスで指せるときは、版が変わっても変わらないパスを使う
  const pick = ok.find((nm) => !/\d+\.\d+\.\d+/.test(nm)) ?? ok[0];
  if (pick) { how = 'リンク'; link = pick; }
  else how = fs.existsSync(path.join(dir, 'package-lock.json')) ? 'npm ci' : 'npm install';
}
plan['e2e の入れ方'] = how;
plan['リンク先の node_modules'] = link;
// リンクにすると、今の実体の node_modules を消すので、入れる前の質問で見せる
const removes = how === 'リンク' && linked === null && fs.existsSync(own);
plan['消す node_modules'] = removes ? own : 'なし';
try { fs.writeFileSync(file, JSON.stringify(plan, null, 2) + '\n'); } catch { stop(`${file} に書けない。`, `${path.dirname(file)} に書けるかを確かめてから、もう一度実行する。`); }
console.log(JSON.stringify(plan, null, 2));
// 入れる前に聞くかどうかの終了コードは、決まり/まとめ.sql/依存の入れ方.sql が決める
process.exit(judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/依存の入れ方.sql', import.meta.url)), inputs: { 結果: { 中身: null }, 入れ方: { 中身: { app, removes, how } } } }).出す物.終了);
