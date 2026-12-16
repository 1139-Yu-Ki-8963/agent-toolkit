#!/usr/bin/env node
// 目的: check-results-html.mjs の件数とリンクの確かめを、report-fixtures.mjs の見本で確かめる。幅の確かめは、このマシンに Playwright があるかで結果が変わるので、環境変数で Playwright がない形にして実行する
// 引数: なし
// 読むもの: このテストの 1 つ上の check-results-html.mjs と render-results-html.mjs、見本のフォルダ report-sample/ の report-fixtures.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// (幅の確かめは、スキルの step 7-6 と、見本で実行する手作業の確かめで行う)。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { write } from './report-sample/report-fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const render = path.join(here, '..', 'render-results-html.mjs');
const script = path.join(here, '..', 'check-results-html.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-results-html-test-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
// このマシンに Playwright があるかで結果が変わらないようにするため。
const env = { ...process.env, CHECK_RESULTS_HTML_NO_PLAYWRIGHT: '1' };
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8', env });
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);

try {
  const sets = write(tmp);
  const html = {};
  for (const [name, s] of Object.entries(sets)) {
    spawnSync(process.execPath, [render, s.stage, s.md], { cwd: s.e2e, encoding: 'utf8' });
    html[name] = s.report;
    const r = run(s.e2e, s.stage, html[name]);
    check(`${name}: 件数とリンクが合えば終了コード 0`, r.status === 0 && r.stdout.includes(`問題なし: ${html[name]}`), `終了コード ${r.status}: ${r.stdout}`);
    check(`${name}: Playwright がないときは、決まった行を出して幅の確かめを飛ばす`, r.stdout.split('\n')[0] === '幅の確かめを飛ばした: Playwright がない', r.stdout);
    check(`${name}: 終了コード 0 のときは、中止の 2 行を出さない`, !aborts(r), r.stderr);
  }

  // 指摘あり(見本 1): 証跡の trace.md を消し、仕分けに行を追加すると、リンクと件数の違反を出して終了コード 1。
  const s = sets['貸し出し'];
  fs.rmSync(path.join(s.e2e, 'work/results/all-1/results/結合-TC-104-chromium/trace.md'));
  // 仕分け.md に 1 行を追加し、md の 7 行と HTML の 6 行の件数が違う形を作るため。
  fs.appendFileSync(path.join(s.e2e, 'cases/結合/仕分け.md'), '| TC-101 | work/results/all-1 | 時々落ちる | 待ちの上限を超えた | なし | なし | cases/結合/結合-TC-101.e2e.ts:4 | cases/結合/結合-TC-101.e2e.ts | はい |\n');
  let r = run(s.e2e, '結合', html['貸し出し']);
  check('リンクの先のファイルがないと、その行を出して終了コード 1', r.status === 1 && /リンク: \.\.\/work\/results\/all-1\/results\/[^ ]*\/trace\.md の先のファイルがない/.test(r.stdout), r.stdout);
  check('md と HTML の件数が違うと、その行を出す', /件数: sort は md 7 件、HTML 6 件/.test(r.stdout), r.stdout);
  check('終了コード 1 の中止は、標準エラーに、違反の行を括弧に持つ理由と、レポートのパスを持つユーザーが次にすることの 2 行を出す', aborts(r) && /^理由: テスト結果のレポートが確かめに合わない\(.*件数: sort は md 7 件、HTML 6 件/m.test(r.stderr) && r.stderr.includes(`ユーザーが次にすること: 違反の行とレポート \`${path.join(fs.realpathSync(s.e2e), html['貸し出し'])}\``), r.stderr);

  // 指摘あり(見本 2): ページの中のリンクの先の id がない。
  const t = sets['予約'];
  const p = path.join(t.e2e, html['予約']);
  // #log を #logs に置き換え、ページの中のリンクの先の id がない形を作るため。
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('href="#log"', 'href="#logs"'));
  r = run(t.e2e, '単体', html['予約']);
  check('ページの中のリンクの先がないと終了コード 1', r.status === 1 && /リンク: #logs の先がない/.test(r.stdout), r.stdout);

  // 環境変数 NODE_PATH のフォルダの Playwright を探して使う。起動できないブラウザの代わりの部品を置き、終了コード 5 になることで確かめる。
  const fake = path.join(tmp, 'node_modules-fake', 'playwright');
  fs.mkdirSync(fake, { recursive: true });
  // 本物のブラウザを使わずに、見つけて使ったことを終了コード 5 で確かめるため、起動すると落ちる部品を置く。
  fs.writeFileSync(path.join(fake, 'index.js'), "module.exports = { chromium: { launch: async () => { throw new Error('起動できない部品'); } } };\n");
  const u = sets['長い文字列'];
  r = spawnSync(process.execPath, [script, u.stage, html['長い文字列']], { cwd: u.e2e, encoding: 'utf8', env: { ...process.env, CHECK_RESULTS_HTML_NO_PLAYWRIGHT: '', NODE_PATH: path.dirname(fake) } });
  check('NODE_PATH の Playwright を見つけ、ブラウザを起動できないと終了コード 5', r.status === 5 && /ブラウザを起動できない\(起動できない部品\)/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
  check('中止しない終了コード 5 のときは、中止の 2 行を出さない', !aborts(r), r.stderr);

  // NODE_PATH のフォルダに playwright がなく playwright-core だけがあるときも、playwright-core を探して使う。
  const core = path.join(tmp, 'node_modules-core', 'playwright-core');
  fs.mkdirSync(core, { recursive: true });
  // playwright-core を見つけて使ったことを、部品の誤りの文で見分けるため。
  fs.writeFileSync(path.join(core, 'index.js'), "module.exports = { chromium: { launch: async () => { throw new Error('起動できない core の部品'); } } };\n");
  r = spawnSync(process.execPath, [script, u.stage, html['長い文字列']], { cwd: u.e2e, encoding: 'utf8', env: { ...process.env, CHECK_RESULTS_HTML_NO_PLAYWRIGHT: '', NODE_PATH: path.dirname(core) } });
  check('NODE_PATH の playwright-core を見つけ、ブラウザを起動できないと終了コード 5', r.status === 5 && /ブラウザを起動できない\(起動できない core の部品\)/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);

  // 呼び出しの誤り: 引数がない、名前が決まった形でない、HTML がない。
  check('引数がないと終了コード 2', run(t.e2e).status === 2, '終了コードが 2 でない');
  check('レポートの名前が 結果-<工程>-<番号>.html の形でないと終了コード 2', run(t.e2e, '単体', 'レポート.html').status === 2, '終了コードが 2 でない');
  r = run(t.e2e, '単体', 'reports/結果-単体-9.html');
  check('レポートを読めないと終了コード 2', r.status === 2 && /^呼び出しの誤り: 読めない: /.test(r.stdout), r.stdout);
  check('終了コード 2 の中止は、標準エラーに、理由と、レポートと結果のファイルのパスを持つユーザーが次にすることの 2 行を出す', aborts(r) && /^理由: .*読めない: /m.test(r.stderr) && r.stderr.includes(path.join(fs.realpathSync(t.e2e), 'reports', '結果-単体-9.html')) && r.stderr.includes(path.join(fs.realpathSync(t.e2e), 'cases', '単体', '結果-9.md')), r.stderr);
  check('引数の誤りの中止も、2 行を出す', aborts(run(t.e2e)), '2 行がない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
