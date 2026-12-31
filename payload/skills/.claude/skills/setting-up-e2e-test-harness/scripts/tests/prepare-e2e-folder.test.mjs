#!/usr/bin/env node
// 目的: prepare-e2e-workspace.mjs の prepareFolder が、work/.e2e/ を作り、git の除外にない行だけを追加し、--only で書く先を 1 つに絞ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-e2e-workspace.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(here, '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'prepare-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (...a) => spawnSync(process.execPath, [script, table, 'prepare-e2e-folder', ...a], { encoding: 'utf8' });
try {
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  const ex = path.join(app, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(ex), { recursive: true });
  fs.writeFileSync(ex, '# 元の行\ne2e/work/');
  let r = run(app);
  const text = fs.readFileSync(ex, 'utf8');
  check('1 回目は終了コード 0', r.status === 0);
  check('元の行を残す', text.startsWith('# 元の行\ne2e/work/\n'));
  // ない 4 行だけを追加し、git の除外の e2e/ の行が、並びの順によらずに 5 行になることを確かめるため
  check('ない 4 行を追加し、git の除外の行が 5 行になる', /追加した行の数: 4/.test(r.stdout) && text.split('\n').filter((l) => l.startsWith('e2e/')).sort().join(',') === ['e2e/.config/', 'e2e/.npm-cache/', 'e2e/node_modules', 'e2e/secrets/', 'e2e/work/'].join(','));
  check('e2e/work/.e2e/ を作り、写しのフォルダ e2e/テストケース/ を作らない', fs.existsSync(path.join(app, 'e2e', 'work', '.e2e')) && !fs.existsSync(path.join(app, 'e2e', 'テストケース')));
  check('secrets/ と work/ の下のファイルが git の除外に入る', ['e2e/secrets/users.env', 'e2e/work/results/x/report.json'].every((p) => spawnSync('git', ['-C', app, 'check-ignore', '-q', p]).status === 0));
  // 環境に既に入っている e2e を使うときは、e2e/node_modules を環境の node_modules へのリンクにする。末尾に / のない行 e2e/node_modules は、フォルダもリンクも git の除外に入れる。
  fs.mkdirSync(path.join(app, 'e2e', 'node_modules', 'e2e'), { recursive: true });
  check('フォルダの e2e/node_modules が git の除外に入る', spawnSync('git', ['-C', app, 'check-ignore', '-q', 'e2e/node_modules/e2e']).status === 0);
  fs.rmSync(path.join(app, 'e2e', 'node_modules'), { recursive: true });
  fs.symlinkSync(tmp, path.join(app, 'e2e', 'node_modules'));
  check('e2e/node_modules がリンクのときも、git の除外に入る', spawnSync('git', ['-C', app, 'check-ignore', '-q', 'e2e/node_modules']).status === 0);
  fs.unlinkSync(path.join(app, 'e2e', 'node_modules'));
  r = run(app);
  // 2 回目の呼び出しが、行を追加しないことを確かめるため
  check('2 回目は追加しない', r.status === 0 && /追加した行の数: 0/.test(r.stdout) && fs.readFileSync(ex, 'utf8') === text);
  check('e2e/work/.e2e/ にファイルを作らない', fs.readdirSync(path.join(app, 'e2e', 'work', '.e2e')).length === 0);
  // アプリのリポジトリが git のルートの下のフォルダのとき、git の除外の行は git のルートからのパスで読まれるので、秘密の値のファイルが git に載らないことを、git の答えで確かめるため
  // (フォルダの名前の [、*、空白と、先頭の # と ! は、git が記号として読む字を、字のまま読ませることを確かめるため)
  for (const [i, sub] of ['apps/shop', '#店舗 [1]*/web', '!app'].entries()) {
    const root = path.join(tmp, `nested${i}`);
    const nested = path.join(root, sub);
    fs.mkdirSync(path.join(nested, 'e2e', 'secrets'), { recursive: true });
    spawnSync('git', ['init', '-q', root]);
    for (const f of ['users.env', 'generated.env', 'メモ.txt']) fs.writeFileSync(path.join(nested, 'e2e', 'secrets', f), 'x\n');
    const w = run(nested);
    const nestedEx = path.join(root, '.git', 'info', 'exclude');
    // 下のフォルダでも、5 行を追加したと出ることを確かめるため
    check(`git のルートの下の ${sub} でも、行を 5 つ追加する`, w.status === 0 && /追加した行の数: 5/.test(w.stdout), w.stdout + w.stderr);
    fs.writeFileSync(path.join(nested, 'e2e', 'work', '結果.txt'), 'x\n');
    const others = spawnSync('git', ['-C', root, '-c', 'core.quotePath=false', 'ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    check(`git のルートの下の ${sub} でも、e2e/secrets/ と e2e/work/ の下のファイルが git に載らない`, others.status === 0 && others.stdout === '', others.stdout + others.stderr);
    const once = fs.readFileSync(nestedEx, 'utf8');
    const again = run(nested);
    // 2 回目は、追加が 0 行と出ることを確かめるため
    check(`git のルートの下の ${sub} でも、2 回目は追加しない`, /追加した行の数: 0/.test(again.stdout) && fs.readFileSync(nestedEx, 'utf8') === once, again.stdout + again.stderr);
  }
  // --compare が、何も書かずに、書く先ごとに比べた結果の 1 行を出すことを確かめるため
  const app2 = path.join(tmp, 'app2');
  fs.mkdirSync(app2);
  spawnSync('git', ['init', '-q', app2]);
  const ex2 = path.join(app2, '.git', 'info', 'exclude');
  const exBefore = fs.existsSync(ex2) ? fs.readFileSync(ex2, 'utf8') : null;
  r = run('--compare', app2);
  // 書く前の比べで、work の「ない」の行と、結果の行の数を確かめるため
  check('--compare は、書く前に「ない」と「違う」の 2 行を出し、何も書かない', r.status === 0 && new RegExp(`ない: .*work.\\.e2e`).test(r.stdout) && (r.stdout.match(/^(同じ|違う|ない): /gm) || []).length === 2 && !fs.existsSync(path.join(app2, 'e2e')) && (fs.existsSync(ex2) ? fs.readFileSync(ex2, 'utf8') : null) === exBefore, r.stdout + r.stderr);
  // 足りない除外の行が、「追加する行: 」で出ることを確かめるため
  check('--compare は、git の除外のファイルにない行を「追加する行: 」で出す', /追加する行: e2e\/secrets\//.test(r.stdout), r.stdout);
  // 書いたあとの比べに、「違う」と「ない」の行がないことを確かめるため
  check('書いたあとの --compare は、すべて「同じ」', run(app2).status === 0 && (() => { const c = run('--compare', app2); return c.status === 0 && !/^(違う|ない): /m.test(c.stdout) && (c.stdout.match(/^同じ: /gm) || []).length === 2; })());
  // --only が、書く先を 1 つだけ書き、ほかの書く先を書かないことを確かめるため(作業のフォルダを書く step の prepare-e2e-workspace.mjs は、書く先ごとに 1 件ずつ回す)
  const app3 = path.join(tmp, 'app3');
  fs.mkdirSync(app3);
  spawnSync('git', ['init', '-q', app3]);
  const ex3 = path.join(app3, '.git', 'info', 'exclude');
  const ex3Before = fs.existsSync(ex3) ? fs.readFileSync(ex3, 'utf8') : null;
  r = run('--only', 'work', app3);
  check('--only work は、work/.e2e/ だけを作り、git の除外のファイルを書かない', r.status === 0 && fs.existsSync(path.join(app3, 'e2e', 'work', '.e2e')) && (fs.existsSync(ex3) ? fs.readFileSync(ex3, 'utf8') : null) === ex3Before, r.stdout + r.stderr);
  r = run('--only', 'exclude', app3);
  // 除外だけを書いたときに、5 行を追加したと出ることを確かめるため
  check('--only exclude は、git の除外のファイルに行を追加する', r.status === 0 && /追加した行の数: 5/.test(r.stdout), r.stdout + r.stderr);
  const c3 = run('--compare', app3);
  // 2 つとも書いたあとに、「同じ」の行が 2 行出ることを確かめるため
  check('--only で 2 つを書いたあとの --compare は、すべて「同じ」', c3.status === 0 && (c3.stdout.match(/^同じ: /gm) || []).length === 2, c3.stdout);
  r = run('--only', 'prev', app3);
  // 知らない値に、直し方を添えて終了することを確かめるため
  check('--only の値が work、exclude のどちらでもないと終了コード 2', r.status === 2 && /呼び出しの誤り: .+。直し方: /.test(r.stderr), r.stdout + r.stderr);
  r = run(app, 'x');
  check('引数が多いと終了コード 2', r.status === 2);
  r = run();
  check('引数がないと終了コード 2', r.status === 2);
  // 失敗の文が、標準エラーに、何が起きたかと直し方を持つことを確かめるため
  for (const args of [[], [path.join(tmp, 'ない')]]) {
    const bad = run(...args);
    // 引数の誤りで、標準エラーに直し方が出ることを確かめるため
    check(`呼び出しの誤りは標準エラーに直し方を出す(${args.length} 引数)`, bad.status === 2 && bad.stdout === '' && /呼び出しの誤り: .+。直し方: /.test(bad.stderr), bad.stdout + bad.stderr);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
