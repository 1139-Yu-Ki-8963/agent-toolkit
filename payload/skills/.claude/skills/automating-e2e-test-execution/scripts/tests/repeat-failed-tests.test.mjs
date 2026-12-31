#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 repeat-failed-tests の続けて実行する回数と retries の実行を、PATH の先頭に置いた偽の npm で確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の e2eを動かす.mjs の行 repeat-failed-tests
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
// 偽の npm: 引数を記録し、秘密の行と普通の行を出し、--output のフォルダに report.json を書く。
// --repeat-each のときは回数だけ結果を作り、repeatPass の回数だけ合格にする。--retries のときは flaky のファイルを flaky にする。
const FAKE_NPM = `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPM_LOG, JSON.stringify(args) + '\\n');
const mode = JSON.parse(process.env.FAKE_NPM_MODE || '{}');
console.log('普通の行');
console.log('DB_SECRET=abc');
console.error('値 eyJ' + 'b'.repeat(30));
console.error('sk_live_abc');
console.error('標準エラーの普通の行');
const at = args.indexOf('--output');
const output = at >= 0 ? args[at + 1] : null;
if (!output || (mode.noReport || []).includes(output)) process.exit(1);
const pick = args.find((a) => /^(cases|lib)\\/.+\\.e2e\\.ts$/.test(a));
const ri = args.indexOf('--repeat-each');
const rep = ri >= 0 ? Number(args[ri + 1]) : 1;
// 全行の実行は、工程のフォルダの引数があればその工程のファイルを、なければすべての工程のファイルを選ぶ。
const dirArg = args.find((a) => /^cases\\/[^/]+\\/$/.test(a));
const stages = dirArg ? [dirArg.split('/')[1]] : fs.readdirSync('cases');
const files = pick ? [pick] : stages.flatMap((s) => fs.readdirSync('cases/' + s).filter((f) => f.endsWith('.e2e.ts')).map((f) => 'cases/' + s + '/' + f));
// mode.roles のファイルは、役割ごとのテスト(題名 <ファイル>(<役割>))を持ち、repeatPass と flaky は題名でも引く。
const st = (f, i) => {
  if (args.includes('--retries') && (mode.flaky || []).includes(f)) return 'flaky';
  if (rep > 1 && mode.repeatPass && f in mode.repeatPass) return i < mode.repeatPass[f] ? 'passed' : 'failed';
  return 'passed';
};
const results = files.flatMap((f) => ((mode.roles || {})[f] || [null]).flatMap((role) => { const t = role ? f + '(' + role + ')' : f; return Array.from({ length: rep }, (_, i) => ({ kind: 'test', selected: true, file: f, titlePath: [t], status: st(t, i) })); }));
const n = (s) => results.filter((x) => x.status === s).length;
const ok = results.length > 0 && n('passed') === results.length;
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ run: { status: ok ? 'passed' : 'failed', summary: { selected: results.length, passed: n('passed'), failed: n('failed'), flaky: n('flaky'), interrupted: 0, skipped: 0 }, errors: [], results } }));
process.exit(ok ? 0 : 1);
`;
// サンドボックスの中でも書けるフォルダに置くため、TMPDIR の下に一時フォルダを作る。
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'repeat-failed-tests-'));
let failures = 0;
const check = (name, ok, diff) => { console.log(ok ? `合格: ${name}` : `失敗: ${name}: ${diff}`); if (!ok) failures++; };
let count = 0;
// e2e のフォルダを作る。files は、パスと中身の組(null はそのパスを作らない)。
function setup(files = {}) {
  // 前のテストのファイルと混ぜないため、番号を付けたフォルダを作る。
  const dir = path.join(root, `e2e-${++count}`);
  const base = {
    'package.json': JSON.stringify({ scripts: { 'test:e2e': 'e2e run' } }),
    'cases/結合/結合-TC-001.e2e.ts': 'expect(1);\n',
    'cases/結合/結合-TC-002.e2e.ts': 'expect(1);\n',
    ...files,
  };
  for (const [p, s] of Object.entries(base)) {
    if (s === null) continue;
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), s);
  }
  return dir;
}
function run(dir, args, mode = {}) {
  const log = path.join(dir, 'npm-args.log');
  // 本物の npm の代わりに偽の npm を呼ばせるため、PATH の先頭に偽の npm のフォルダを置き、記録のパスと動きを環境変数で渡す。
  const r = spawnSync(process.execPath, [script, table, 'repeat-failed-tests', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`, FAKE_NPM_LOG: log, FAKE_NPM_MODE: JSON.stringify(mode) } });
  // 呼び出しの引数と回数を比べるため、記録を行ごとの JSON にして、npm の呼び出しの一覧にする。
  r.calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  r.first = r.stdout.split('\n')[0];
  return r;
}
// 最後の行の JSON を確かめるため、標準出力の最後の行を JSON として読み、読めないときは null を返す。
const last = (r) => { try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return null; } };
const F2 = 'cases/結合/結合-TC-002.e2e.ts';
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);

try {
  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'bin', 'npm'), FAKE_NPM);
  // PATH から起動できるようにするため、偽の npm を実行可能にする。
  fs.chmodSync(path.join(root, 'bin', 'npm'), 0o755);

  let dir = setup();
  let r = run(dir, ['結合', '--ids', 'TC-002', '--retries'], { repeatPass: { [F2]: 3 }, flaky: [F2] });
  // ID ごとの 5 回続けての実行の引数と、retries の実行の引数を、この順に呼ぶことを確かめる。
  const want = [
    ['run', 'test:e2e', '--', F2, '--repeat-each', '5', '--output', 'work/results/repeat/結合-TC-002'],
    ['run', 'test:e2e', '--', 'cases/結合/', '--retries', '2', '--output', 'work/results/retry'],
  ];
  check('実行できたら終了コード 0', r.status === 0, `終了コード ${r.status}、出力 ${r.stdout}`);
  check('npm を repeat-each 5 と retries 2 の引数で呼ぶ', JSON.stringify(r.calls) === JSON.stringify(want), JSON.stringify(r.calls));
  let j = last(r);
  check('最後の行の JSON が 5 回のうち合格した回数と retries の status を持つ', j && j.tests.length === 1 && j.tests[0].passed === 3 && j.tests[0].total === 5 && j.tests[0].retryStatus === 'flaky' && j.retryOutput === 'work/results/retry', r.stdout);
  const log = fs.readFileSync(path.join(dir, 'work/logs', 'repeat-結合-TC-002.txt'), 'utf8');
  check('ログは普通の行を標準出力と標準エラーから残す', log.includes('普通の行') && log.includes('標準エラーの普通の行'), log);
  // 秘密の名前、eyJ で始まる字、sk_live_ の鍵がログに残らないことを確かめる
  check('ログは秘密の語と鍵の形の文字列の行を除く', !/DB_SECRET|eyJ|sk_live_/.test(log), log);
  check('retries の実行のログを書く', fs.existsSync(path.join(dir, 'work/logs', 'retry.txt')), fs.readdirSync(path.join(dir, 'work/logs')).join(','));

  dir = setup();
  r = run(dir, ['結合', '--ids', 'TC-001,TC-002'], { repeatPass: { [F2]: 0 } });
  j = last(r);
  check('--retries がなければ retries を実行しない', r.status === 0 && r.calls.length === 2 && r.calls.every((c) => !c.includes('--retries')) && j && j.retryOutput === null, JSON.stringify(r.calls));
  check('ID ごとに合格した回数を数える', j && j.tests.map((t) => `${t.id}:${t.passed}/${t.total}`).join(',') === 'TC-001:5/5,TC-002:0/5', r.stdout);

  // 「A か B」の行(例 1: 注文の店員か店長): 店長だけが毎回落ちる。題名ごとに数え、店長を 0/5 とし、時々落ちるに見せない。
  dir = setup();
  r = run(dir, ['結合', '--ids', 'TC-002'], { roles: { [F2]: ['店員', '店長'] }, repeatPass: { [`${F2}(店長)`]: 0 } });
  j = last(r);
  check('役割ごとのテストを題名ごとに数え、毎回落ちる役割を 0/5 にする', j && j.tests.map((t) => `${t.title}:${t.passed}/${t.total}`).join(',') === `${F2}(店員):5/5,${F2}(店長):0/5`, r.stdout);
  // 例 2(図書の利用者か司書か館長): 司書だけが 5 回のうち 2 回合格し、retries で flaky になる。
  dir = setup();
  r = run(dir, ['結合', '--ids', 'TC-002', '--retries'], { roles: { [F2]: ['利用者', '司書', '館長'] }, repeatPass: { [`${F2}(司書)`]: 2 }, flaky: [`${F2}(司書)`] });
  j = last(r);
  const lib = j ? j.tests.find((t) => t.title === `${F2}(司書)`) : null;
  // 標準出力に、司書の題名と、続けて実行した output のフォルダがあることも確かめる。
  check('時々落ちる役割だけを、題名ごとの合格の回数と retries の status で出す', j && j.tests.length === 3 && lib && lib.passed === 2 && lib.retryStatus === 'flaky' && j.tests.filter((t) => t.title !== `${F2}(司書)`).every((t) => t.passed === 5 && t.retryStatus === 'passed') && /TC-002\(cases\/結合\/結合-TC-002\.e2e\.ts\(司書\)\): work\/results\/repeat/.test(r.stdout), r.stdout);

  // ほかの工程のテストが残り、それが落ちる形。retries の実行は、工程のフォルダだけを引数で選ぶ。
  dir = setup({ 'cases/単体/単体-TC-001.e2e.ts': 'expect(1);\n' });
  r = run(dir, ['結合', '--ids', 'TC-002', '--retries'], { flaky: ['cases/単体/単体-TC-001.e2e.ts'] });
  const retryReport = path.join(dir, 'work/results/retry/report.json');
  const picked = fs.existsSync(retryReport) ? JSON.parse(fs.readFileSync(retryReport, 'utf8')).run.results.map((x) => x.file) : [];
  check('retries の実行は、工程のフォルダだけを引数に持ち、ほかの工程のテストを選ばない', r.status === 0 && r.calls.at(-1)[3] === 'cases/結合/' && picked.length === 2 && picked.every((f) => f.startsWith('cases/結合/')), `${JSON.stringify(r.calls)} ${picked.join(',')}`);

  r = run(setup(), ['結合']);
  check('--ids がなければ終了コード 2 で、1 行目に理由', r.status === 2 && r.first.startsWith('呼び出しの誤り'), `${r.status} ${r.first}`);
  check('引数の誤りの中止は、標準エラーに理由とユーザーが次にすることの 2 行を出す', aborts(r), r.stderr);
  r = run(setup(), ['結合', '--ids', 'TC-001', '--all']);
  // 知らない引数の 1 行目が、使える引数 --all を示すことを確かめる
  check('知らない引数は終了コード 2', r.status === 2 && /--all/.test(r.first), `${r.status} ${r.first}`);
  r = run(setup(), ['結合', '--ids', 'TC-003']);
  // ないテストの ID が 1 行目に出て、npm を呼ばないことを確かめる
  check('テストのファイルがなければ終了コード 2', r.status === 2 && /結合-TC-003/.test(r.first) && r.calls.length === 0, `${r.status} ${r.first}`);
  // 「理由: 」の行が、ないテストの ID を持つことを確かめる
  check('読むファイルがないときの中止は、理由に誤りの中身を持つ', aborts(r) && /^理由: .*結合-TC-003/m.test(r.stderr), r.stderr);
  // 古い report.json しかない形を作るため、前の実行の report.json を置く。
  dir = setup({ 'work/results/repeat/結合-TC-001/report.json': JSON.stringify({ run: { status: 'passed', summary: {}, errors: [], results: [] } }) });
  r = run(dir, ['結合', '--ids', 'TC-001'], { noReport: ['work/results/repeat/結合-TC-001'] });
  // report.json が書かれていないことが 1 行目に出ることを確かめる
  check('古い report.json しかなければ終了コード 2', r.status === 2 && /report\.json が書かれていない/.test(r.first), `${r.status} ${r.first}`);
  check('実行のあとの中止も、標準エラーに理由とユーザーが次にすることの 2 行を出す', aborts(r), r.stderr);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(failures > 0 ? `失敗の数: ${failures}` : 'すべて合格');
process.exit(failures > 0 ? 1 : 0);
