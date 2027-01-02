#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 rerun-fixed-tests の実行し直しの数え方と --prep を、PATH の先頭に置いた偽の npm で確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の e2eを動かす.mjs の行 rerun-fixed-tests
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { caseJsonTextFromMd, jsonFixture } from './case-fixture.mjs';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
// 偽の npm: 引数を記録し、秘密の行と普通の行を出し、report.json を書く。
// --last-failed のときは lastFailed の output のファイルを実行し、prep:check のときは prepGroups の群を work/results/prep に書く。
const FAKE_NPM = `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPM_LOG, JSON.stringify(args) + '\\n');
const mode = JSON.parse(process.env.FAKE_NPM_MODE || '{}');
console.log('普通の行');
console.log('PASSWORD=abc');
console.error('値 eyJ' + 'c'.repeat(30));
console.error('sk_test_abc');
console.error('標準エラーの普通の行');
const at = args.indexOf('--output');
const output = at >= 0 ? args[at + 1] : args[1] === 'prep:check' ? 'work/results/prep' : null;
if (!output || (mode.noReport || []).includes(output)) process.exit(1);
const pick = args.find((a) => /^(cases|lib)\\/.+\\.e2e\\.ts$/.test(a));
let results;
if (args[1] === 'prep:check') results = (mode.prepGroups || []).map((g) => ({ kind: 'test', selected: true, file: 'cases/結合/準備の確かめ.e2e.ts', titlePath: [g, '作ったデータを読める'], status: (mode.prepFail || []).includes(g) ? 'failed' : 'passed' }));
else if (pick === 'lib/auth.setup.e2e.ts') results = [{ kind: 'setup', selected: true, file: pick, titlePath: ['setup'], status: mode.setupFail ? 'failed' : 'passed' }, { kind: 'test', selected: true, file: pick, titlePath: ['戻す'], status: 'passed' }];
else results = ((mode.lastFailed || {})[output] || []).map((f) => ({ kind: 'test', selected: true, file: f, titlePath: [f], status: (mode.fail || []).includes(f) ? 'failed' : 'passed' }));
const n = (s) => results.filter((x) => x.status === s).length;
const ok = results.length > 0 && n('passed') === results.length;
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ run: { status: ok ? 'passed' : 'failed', summary: { selected: results.length, passed: n('passed'), failed: n('failed'), flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results } }));
process.exit(ok ? 0 : 1);
`;
const SORT_HEAD = '# 結合の失敗の仕分け\n\n| ID | 落ちた実行 | 分類 | 原因 | 直したファイル | 直したか |\n|---|---|---|---|---|---|\n';
const OLD = JSON.stringify({ run: { status: 'failed', summary: { selected: 2, passed: 1, failed: 1, flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results: [] } });
// サンドボックスの中でも書けるフォルダに置くため、TMPDIR の下に一時フォルダを作る。
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'rerun-fixed-tests-'));
let failures = 0;
const check = (name, ok, diff) => { console.log(ok ? `合格: ${name}` : `失敗: ${name}: ${diff}`); if (!ok) failures++; };
let count = 0;
// e2e のフォルダを作る。files は、パスと中身の組(null はそのパスを作らない)。
function setup(files = {}) {
  // 見本ごとに分けるため、番号を 1 つ進めたフォルダを作る。
  const dir = path.join(root, `e2e-${++count}`);
  const base = {
    'package.json': JSON.stringify({ scripts: { 'test:e2e': 'e2e run', e2e: 'e2e', 'prep:check': 'e2e run --tag prep' } }),
    // 元の md は e2e のフォルダの外(<e2e のフォルダ>-docs/)に置き、場所のファイルにその絶対パスを書く。
    '元/テストケース-結合.json': '| ID | 確かめること |\n|---|---|\n| TC-001 | 一覧を開ける |\n| TC-002 | 保存できる |\n',
    'cases/結合/テストデータの計画.md': '# 結合のテストデータの計画\n\n| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 記事 1 件 | 作った ID で消す | 一覧の API | oneItem |\n| TC-002 | なし | なし | なし | なし |\n',
    'lib/auth.setup.e2e.ts': 'setup();\n',
    'cases/結合/結合-TC-001.e2e.ts': 'expect(1);\n',
    'cases/結合/結合-TC-002.e2e.ts': 'expect(1);\n',
    'work/results/all-2/report.json': OLD,
    'work/results/single/結合-TC-001/report.json': OLD,
    'cases/結合/仕分け.md': SORT_HEAD,
    ...files,
  };
  for (const [p0, s0] of Object.entries(base)) {
    if (s0 === null) continue;
    // 古い形の見本の文は、JSON のファイルの中身にして書く。
    const [p, s] = p0.startsWith('元/') ? [p0, s0.startsWith('{') ? s0 : caseJsonTextFromMd(s0)] : jsonFixture(p0, s0);
    // 元の md を e2e のフォルダの外に置く形にするため、「元/」で始まるパスは <見本>-docs/ に置く。
    const to = p.startsWith('元/') ? path.join(`${dir}-docs`, p.slice(2)) : path.join(dir, p);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, s);
    // 元の md を置いたときは、その絶対パスを、場所のファイルに書く。
    if (p.startsWith('元/')) { fs.mkdirSync(path.join(dir, 'cases/結合'), { recursive: true }); fs.writeFileSync(path.join(dir, 'cases/結合/テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': to })}\n`); }
  }
  return dir;
}
function run(dir, args, mode = {}) {
  const log = path.join(dir, 'npm-args.log');
  // 本物の npm を動かさずに、スクリプトが呼ぶ npm を確かめるため、PATH の先頭に偽の npm のフォルダを置き、記録のファイルとモードを環境変数で渡す。
  const r = spawnSync(process.execPath, [script, table, 'rerun-fixed-tests', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`, FAKE_NPM_LOG: log, FAKE_NPM_MODE: JSON.stringify(mode) } });
  // npm を呼ばなかった形も 0 件として確かめるため、記録のファイルがあるときだけ、行ごとに JSON として読む。
  r.calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  r.first = r.stdout.split('\n')[0];
  return r;
}
// output ごとの合否と落ちたままのテストの ID を確かめるため、標準出力の最後の行を JSON として読み、読めなければ null を返す。
const last = (r) => { try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return null; } };
const F1 = 'cases/結合/結合-TC-001.e2e.ts';
const F2 = 'cases/結合/結合-TC-002.e2e.ts';
// --last-failed のときに、output ごとに実行し直すテストのファイル。
const LAST = { 'work/results/all-2': [F2], 'work/results/single/結合-TC-001': [F1] };
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);

try {
  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'bin', 'npm'), FAKE_NPM);
  // PATH から起動できるようにするため、偽の npm を実行可能にする。
  fs.chmodSync(path.join(root, 'bin', 'npm'), 0o755);

  let dir = setup();
  let r = run(dir, ['結合', '--outputs', 'work/results/all-2,work/results/single/結合-TC-001'], { lastFailed: LAST });
  check('実行し直しがすべて合格なら終了コード 0', r.status === 0, `終了コード ${r.status}、出力 ${r.stdout}`);
  check('npm を output ごとに --last-failed の引数で呼ぶ', JSON.stringify(r.calls) === JSON.stringify([
    ['run', 'test:e2e', '--', '--last-failed', '--output', 'work/results/all-2'],
    ['run', 'test:e2e', '--', '--last-failed', '--output', 'work/results/single/結合-TC-001'],
  ]), JSON.stringify(r.calls));
  let j = last(r);
  check('最後の行の JSON が output ごとの合否を持ち、prep が null', j && j.prep === null && j.outputs.map((o) => `${o.output}|${o.passed}|${o.failedIds.length}`).join(',') === 'work/results/all-2|true|0,work/results/single/結合-TC-001|true|0', r.stdout);
  const log = fs.readFileSync(path.join(dir, 'work/logs', 'rerun-single-結合-TC-001.txt'), 'utf8');
  check('ログを work/logs/rerun-<実行の名前>.txt に書き、普通の行を残す', fs.existsSync(path.join(dir, 'work/logs', 'rerun-all-2.txt')) && log.includes('普通の行') && log.includes('標準エラーの普通の行'), log);
  // 秘密の名前、eyJ で始まる字、sk_test_ の鍵がログに残らないことを確かめる
  check('ログは秘密の語と鍵の形の文字列の行を除く', !/PASSWORD|eyJ|sk_test_/.test(log), log);

  r = run(setup(), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: LAST, fail: [F2] });
  j = last(r);
  check('落ちたままのテストがあれば終了コード 1', r.status === 1, `終了コード ${r.status}`);
  check('落ちたままのテストの ID を出す', j && JSON.stringify(j.outputs[0].failedIds) === '["TC-002"]' && j.outputs[0].passed === false, r.stdout);

  dir = setup();
  r = run(dir, ['結合', '--outputs', 'work/results/all-2', '--prep'], { lastFailed: LAST, prepGroups: ['[準備] 結合-TC-001'] });
  j = last(r);
  check('--prep で準備の検査 4 と 5 が合格なら終了コード 0', r.status === 0 && j && j.prep && j.prep.passed === true, `${r.status} ${r.stdout}`);
  check('--prep は setup、prep:check、実行し直しの順の引数で呼ぶ', JSON.stringify(r.calls) === JSON.stringify([
    ['run', 'e2e', '--', 'run', 'lib/auth.setup.e2e.ts', '--output', 'work/results/setup'],
    ['run', 'prep:check', '--', 'lib/', 'cases/結合/'],
    ['run', 'test:e2e', '--', '--last-failed', '--output', 'work/results/all-2'],
  ]), JSON.stringify(r.calls));
  check('--prep のログを書く', ['rerun-setup.txt', 'rerun-prep.txt'].every((n) => fs.existsSync(path.join(dir, 'work/logs', n))), fs.readdirSync(path.join(dir, 'work/logs')).join(','));

  r = run(setup(), ['結合', '--outputs', 'work/results/all-2', '--prep'], { lastFailed: LAST, prepGroups: ['[準備] 結合-TC-001'], prepFail: ['[準備] 結合-TC-001'] });
  j = last(r);
  check('準備の群が落ちれば終了コード 1 で、計画の行の ID を出す', r.status === 1 && j && j.prep.passed === false && JSON.stringify(j.prep.failedIds) === '["TC-001"]', r.stdout);
  r = run(setup({ 'cases/結合/テストデータの計画.md': '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 記事 1 件 | 作った ID で消す | 一覧の API | oneItem |\n' }), ['結合', '--outputs', 'work/results/all-2', '--prep'], { lastFailed: LAST, prepGroups: ['[準備] 結合-TC-001'] });
  // 計画に TC-002 の行がないことが出ることを確かめる
  check('計画にテストケースの md の行がなければ終了コード 1', r.status === 1 && /TC-002 の行が 0 行/.test(r.stdout), r.stdout);

  // 例 2 の続き(phase 3 で部品を直したあと): --outputs なしの --prep は、準備の検査 4 と 5 だけを実行する。
  r = run(setup(), ['結合', '--prep'], { prepGroups: ['[準備] 結合-TC-001'] });
  j = last(r);
  check('--outputs なしの --prep は、setup と prep:check だけを呼び、実行し直しをしない', r.status === 0 && j && j.prep && j.prep.passed === true && j.outputs.length === 0 && JSON.stringify(r.calls) === JSON.stringify([
    ['run', 'e2e', '--', 'run', 'lib/auth.setup.e2e.ts', '--output', 'work/results/setup'],
    ['run', 'prep:check', '--', 'lib/', 'cases/結合/'],
  ]), `${r.status} ${JSON.stringify(r.calls)} ${r.stdout}`);

  r = run(setup(), ['結合']);
  check('--outputs も --prep もなければ終了コード 2 で、1 行目に理由', r.status === 2 && r.first.startsWith('呼び出しの誤り'), `${r.status} ${r.first}`);
  check('引数の誤りの中止は、標準エラーに理由とユーザーが次にすることの 2 行を出す', aborts(r), r.stderr);
  r = run(setup(), ['結合', '--outputs', 'work/results/all-1']);
  // ない output の report.json のパスが 1 行目に出ることを確かめる
  check('output に report.json がなければ終了コード 2', r.status === 2 && /results\/all-1\/report\.json/.test(r.first) && r.calls.length === 0, `${r.status} ${r.first}`);
  // 「ユーザーが次にすること: 」の行が output のパスの確かめになり、prep:check を含まないことを確かめる
  check('--outputs の中止は、ユーザーが次にすることに output のパスの確かめを持ち、準備の検査の確かめを持たない', aborts(r) && /^ユーザーが次にすること: 実行の結果の要約の output のパスを確かめてから/m.test(r.stderr) && !/prep:check/.test(r.stderr), r.stderr);
  r = run(setup(), ['結合', '--outputs', '../all-2']);
  check('output が work/results/ の下でなければ終了コード 2', r.status === 2 && r.calls.length === 0, `${r.status} ${r.first}`);
  dir = setup({ 'lib/auth.setup.e2e.ts': null });
  r = run(dir, ['結合', '--prep']);
  // 理由の行が auth.setup.e2e.ts を持ち、output のパスの指示が出ないことを確かめる
  check('--outputs なしの --prep の中止は、ユーザーが次にすることに e2e のフォルダの package.json と lib/auth.setup.e2e.ts のパスを持つ', r.status === 2 && aborts(r) && /^理由: .*auth\.setup\.e2e\.ts/m.test(r.stderr) && r.stderr.includes(path.join(fs.realpathSync(dir), 'package.json')) && r.stderr.includes(path.join(fs.realpathSync(dir), 'lib', 'auth.setup.e2e.ts')) && !/output のパス/.test(r.stderr), r.stderr);
  r = run(setup({ 'cases/結合/テストデータの計画.md': null }), ['結合', '--outputs', 'work/results/all-2', '--prep']);
  // 計画がないことが、そのパスを持つ 1 行目で出ることを確かめる
  check('--prep で計画がなければ終了コード 2', r.status === 2 && /cases\/結合\/テストデータの計画\.json/.test(r.first) && r.calls.length === 0, `${r.status} ${r.first}`);
  r = run(setup(), ['結合', '--outputs', 'work/results/all-2'], { noReport: ['work/results/all-2'] });
  // report.json が書かれていないことが 1 行目に出ることを確かめる
  check('古い report.json しかなければ終了コード 2', r.status === 2 && /report\.json が書かれていない/.test(r.first), `${r.status} ${r.first}`);
  r = run(setup(), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: {} });
  // 行の ID がないことが 1 行目に出ることを確かめる
  check('落ちたが行の ID がなければ終了コード 2', r.status === 2 && /行の ID がない/.test(r.first), `${r.status} ${r.first}`);
  // 「理由: 」の行が、行の ID がないことを持つことを確かめる
  check('実行のあとの中止も、理由に誤りの中身を持つ', aborts(r) && /^理由: .*行の ID がない/m.test(r.stderr), r.stderr);

  // 例 1(注文の一覧と詳細): TC-002 は、前の回のコードの誤りの行のあとに、最後の行がアプリの不具合になった。落ちても数えない。
  const bug = `${SORT_HEAD}| TC-002 | work/results/all-2 | コードの誤り | ボタンの名前の誤り | cases/結合/結合-TC-002.e2e.ts | はい |\n| TC-002 | work/results/all-2 | アプリの不具合 | 取り消した注文が一覧に残る(src/orders.ts:40) | なし | 不要 |\n`;
  r = run(setup({ 'cases/結合/仕分け.md': bug }), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: { 'work/results/all-2': [F1, F2] }, fail: [F2] });
  j = last(r);
  check('最後の行がアプリの不具合の ID は、落ちても落ちたままのテストに数えない', r.status === 0 && j && j.outputs[0].passed === true && j.outputs[0].failedIds.length === 0, r.stdout);
  // 最後の行の分類をコードの誤りにし、直したファイルと直したかを、コードの誤りの行の値に置き換える。
  r = run(setup({ 'cases/結合/仕分け.md': bug.replace('アプリの不具合 | 取り消した', 'コードの誤り | 取り消した').replace('| なし | 不要 |', '| cases/結合/結合-TC-002.e2e.ts | はい |') }), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: { 'work/results/all-2': [F1, F2] }, fail: [F2] });
  j = last(r);
  check('最後の行がコードの誤りの ID は、落ちたままのテストに数える', r.status === 1 && j && JSON.stringify(j.outputs[0].failedIds) === '["TC-002"]', r.stdout);
  // 候補 A の同じ回の行(例 3: 注文の店員か店長): 原因が「役割 <役割>: 」で続く行のすべてがアプリの不具合か保留なら数えず、1 つがコードの誤りなら数える。
  const roles = (b) => `${SORT_HEAD}| TC-002 | work/results/all-2 | コードの誤り | 前の回の原因 | cases/結合/結合-TC-002.e2e.ts | はい |\n| TC-002 | work/results/all-2 | アプリの不具合 | 役割 店員: 一覧に残る | なし | 不要 |\n| TC-002 | work/results/all-2 | ${b} | 役割 店長: 返金の欄が出ない | なし | 不要 |\n`;
  r = run(setup({ 'cases/結合/仕分け.md': roles('保留(テストケースの修正の提案)') }), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: { 'work/results/all-2': [F1, F2] }, fail: [F2] });
  j = last(r);
  check('同じ回の行のすべてがアプリの不具合か保留の ID は、落ちても数えない', r.status === 0 && j && j.outputs[0].failedIds.length === 0, r.stdout);
  // 店長の行の、直したファイルと直したかを、コードの誤りの行の値に置き換える。
  r = run(setup({ 'cases/結合/仕分け.md': roles('コードの誤り').replace('| 役割 店長: 返金の欄が出ない | なし | 不要 |', '| 役割 店長: 返金の欄が出ない | cases/結合/結合-TC-002.e2e.ts | はい |') }), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: { 'work/results/all-2': [F1, F2] }, fail: [F2] });
  j = last(r);
  check('同じ回の行の 1 つがコードの誤りの ID は、落ちたままのテストに数える', r.status === 1 && j && JSON.stringify(j.outputs[0].failedIds) === '["TC-002"]', r.stdout);

  // 例 2(図書の貸し出しと返却): 前の実行で落ちたテストが、すべて保留に分かれた output は、実行せずに合格にする。
  const held = JSON.stringify({ run: { status: 'failed', summary: { selected: 2, passed: 1, failed: 1, flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results: [{ kind: 'test', selected: true, file: F2, status: 'failed' }, { kind: 'test', selected: true, file: F1, status: 'passed' }] } });
  r = run(setup({ 'work/results/all-2/report.json': held, 'cases/結合/仕分け.md': `${SORT_HEAD}| TC-002 | work/results/all-2 | 保留(テストケースの修正の提案) | 返却のあとの本の状態の名前が設計書と違う(docs/設計/貸し出し.md:61) | なし | 不要 |\n` }), ['結合', '--outputs', 'work/results/all-2'], { lastFailed: LAST, fail: [F2] });
  j = last(r);
  check('落ちたテストがすべて保留の output は、npm を呼ばずに合格にする', r.status === 0 && r.calls.length === 0 && j && j.outputs[0].skipped === true, r.stdout);

  r = run(setup({ 'cases/結合/テストデータの計画.md': '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 記事 1 件 |  | 一覧の API | oneItem |\n| TC-002 | なし | なし | なし | なし |\n' }), ['結合', '--outputs', 'work/results/all-2', '--prep'], { lastFailed: LAST, prepGroups: ['[準備] 結合-TC-001'] });
  // 消し方が空の TC-001 が出ることを確かめる
  check('--prep で消し方が空なら終了コード 1', r.status === 1 && /TC-001 の列「消し方」が空/.test(r.stdout), r.stdout);
  r = run(setup({ 'cases/結合/仕分け.md': null }), ['結合', '--outputs', 'work/results/all-2']);
  // 仕分けがないことが、そのパスを持つ 1 行目で出ることを確かめる
  check('仕分けがなければ終了コード 2', r.status === 2 && /cases\/結合\/仕分け\.json/.test(r.first) && r.calls.length === 0, `${r.status} ${r.first}`);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(failures > 0 ? `失敗の数: ${failures}` : 'すべて合格');
process.exit(failures > 0 ? 1 : 0);
