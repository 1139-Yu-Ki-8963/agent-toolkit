#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-e2e-tests の実行の順と report と rows の確かめを、PATH の先頭に置いた偽の npm で確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の e2eを動かす.mjs の行 run-e2e-tests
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
// 偽の npm: 引数を記録し、秘密の行と普通の行を出し、--output のフォルダに report.json を書く。
const FAKE_NPM = `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPM_LOG, JSON.stringify(args) + '\\n');
const mode = JSON.parse(process.env.FAKE_NPM_MODE || '{}');
console.log('普通の行');
console.log('API_KEY=abc');
console.error('値 eyJ' + 'a'.repeat(30));
console.error('sk_test_abc');
console.error('標準エラーの普通の行');
const at = args.indexOf('--output');
const output = at >= 0 ? args[at + 1] : null;
if (!output || (mode.noReport || []).includes(output)) process.exit(1);
const pick = args.find((a) => /^(cases|lib)\\/.+\\.e2e\\.ts$/.test(a));
// 全行の実行は、工程のフォルダの引数があればその工程のファイルを、なければすべての工程のファイルを選ぶ。
const dirArg = args.find((a) => /^cases\\/[^/]+\\/$/.test(a));
const stages = dirArg ? [dirArg.split('/')[1]] : fs.readdirSync('cases');
const files = pick ? [pick] : stages.flatMap((s) => fs.readdirSync('cases/' + s).filter((f) => f.endsWith('.e2e.ts')).map((f) => 'cases/' + s + '/' + f));
const results = files.flatMap((f) => ((mode.roles || {})[f] || [null]).map((role) => { const t = role ? f + '(' + role + ')' : f; return { kind: 'test', selected: true, file: f, titlePath: [t], status: (mode.fail || []).includes(t) ? 'failed' : 'passed' }; }));
const n = (s) => results.filter((x) => x.status === s).length;
const errors = (mode.runErrors || []).includes(output) ? [{ message: '誤り' }] : [];
const ok = results.length > 0 && n('passed') === results.length && errors.length === 0;
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ run: { status: ok ? 'passed' : 'failed', startedAt: '2026-12-05T00:00:00.000Z', summary: { selected: results.length, passed: n('passed'), failed: n('failed'), flaky: 0, interrupted: 0, skipped: 0 }, errors, results } }));
process.exit(ok ? 0 : 1);
`;
// サンドボックスの中でも書けるフォルダに置くため、TMPDIR の下に一時フォルダを作る。
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'run-e2e-tests-'));
let failures = 0;
const check = (name, ok, diff) => { console.log(ok ? `合格: ${name}` : `失敗: ${name}: ${diff}`); if (!ok) failures++; };
let count = 0;
// e2e のフォルダを作る。files は、パスと中身の組。
function setup(files = {}) {
  // 前のテストのファイルと混ぜないため、番号を付けたフォルダを作る。
  const dir = path.join(root, `e2e-${++count}`);
  // 元の md は、e2e のフォルダの外(docs-<番号>/)に置き、e2e のフォルダの場所のファイルに、その絶対パスを書く。
  const src = path.join(root, `docs-${count}`, 'テストケース-結合.json');
  const base = {
    'package.json': JSON.stringify({ scripts: { 'test:e2e': 'e2e run' } }),
    [MD]: '# 結合のテストケース\n\n| ID | 確かめること |\n|---|---|\n| TC-001 | 一覧を開ける |\n| TC-002 | 保存できる |\n',
    'cases/結合/テストケースの場所.json': `${JSON.stringify({ 'テストケースの JSON': src })}\n`,
    'cases/結合/結合-TC-001.e2e.ts': 'expect(1);\n',
    'cases/結合/結合-TC-002.e2e.ts': 'expect(1);\n',
    ...files,
  };
  for (const [p0, s0] of Object.entries(base)) {
    if (s0 === null) continue;
    // 古い形の見本の文は、JSON のファイルの中身にして書く。
    const [p, s] = p0 === MD ? [p0, s0.startsWith('{') ? s0 : caseJsonTextFromMd(s0)] : jsonFixture(p0, s0);
    // キー MD の中身は、e2e のフォルダの外の元の md のパスに書く。
    const to = p === MD ? src : path.join(dir, p);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, s);
  }
  return dir;
}
function run(dir, args, mode = {}) {
  const log = path.join(dir, 'npm-args.log');
  // 本物の npm の代わりに偽の npm を呼ばせるため、PATH の先頭に偽の npm のフォルダを置き、記録のパスと動きを環境変数で渡す。
  const r = spawnSync(process.execPath, [script, table, 'run-e2e-tests', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`, FAKE_NPM_LOG: log, FAKE_NPM_MODE: JSON.stringify(mode) } });
  // npm を呼ばなかった形も 0 件として確かめるため、記録のファイルがあるときだけ、行ごとに JSON として読む。
  r.calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  r.first = (r.status === 2 ? r.stderr : r.stdout).split('\n')[0];
  return r;
}
// 最後の行の JSON を確かめるため、標準出力の最後の行を JSON として読み、読めないときは null を返す。
const last = (r) => { try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return null; } };
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);
// setup の files で、元の md の中身を渡すときのキー。
const MD = '<元の md>';

try {
  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'bin', 'npm'), FAKE_NPM);
  // PATH から起動できるようにするため、偽の npm を実行可能にする。
  fs.chmodSync(path.join(root, 'bin', 'npm'), 0o755);

  let dir = setup();
  let r = run(dir, ['結合']);
  // 全行の 1 回目、全行の 2 回目、行ごとの 1 ファイルずつの順に、npm を呼ぶことを確かめる。
  const want = [
    ['run', 'test:e2e', '--', 'cases/結合/', '--output', 'work/results/all-1'],
    ['run', 'test:e2e', '--', 'cases/結合/', '--output', 'work/results/all-2'],
    ['run', 'test:e2e', '--', 'cases/結合/結合-TC-001.e2e.ts', '--output', 'work/results/single/結合-TC-001'],
    ['run', 'test:e2e', '--', 'cases/結合/結合-TC-002.e2e.ts', '--output', 'work/results/single/結合-TC-002'],
  ];
  check('すべて合格なら終了コード 0', r.status === 0, `終了コード ${r.status}、出力 ${r.stdout}`);
  check('npm を all-1、all-2、行ごとの single の順の引数で呼ぶ', JSON.stringify(r.calls) === JSON.stringify(want), JSON.stringify(r.calls));
  let j = last(r);
  check('最後の行の JSON が 4 つの実行の名前、output、合否を持つ', j && j.runs.map((x) => `${x.name}|${x.output}|${x.passed}`).join(',') === 'all-1|work/results/all-1|true,all-2|work/results/all-2|true,single-結合-TC-001|work/results/single/結合-TC-001|true,single-結合-TC-002|work/results/single/結合-TC-002|true', r.stdout);
  const log = fs.readFileSync(path.join(dir, 'work/logs', 'all-1.txt'), 'utf8');
  check('ログは普通の行を標準出力と標準エラーから残す', log.includes('普通の行') && log.includes('標準エラーの普通の行'), log);
  // 秘密の名前、eyJ で始まる字、sk_test_ の鍵がログに残らないことを確かめる
  check('ログは秘密の語と鍵の形の文字列の行を除く', !/API_KEY|eyJ|sk_test_/.test(log), log);
  check('実行ごとのログを書く', ['all-2', 'single-結合-TC-001', 'single-結合-TC-002'].every((n) => fs.existsSync(path.join(dir, 'work/logs', `${n}.txt`))), fs.readdirSync(path.join(dir, 'work/logs')).join(','));

  dir = setup();
  r = run(dir, ['結合'], { fail: ['cases/結合/結合-TC-002.e2e.ts'] });
  j = last(r);
  check('落ちたテストがあれば終了コード 1', r.status === 1, `終了コード ${r.status}`);
  check('落ちた実行のあとも、4 つの実行を最後まで行う', JSON.stringify(r.calls) === JSON.stringify(want) && j && j.runs.length === 4, `呼び出し ${r.calls.length} 回`);
  check('落ちたテストの ID、ファイル、status を出す', j && JSON.stringify(j.runs[0].failed) === JSON.stringify([{ id: 'TC-002', file: 'cases/結合/結合-TC-002.e2e.ts', status: 'failed' }]), r.stdout);
  check('実行ごとの合否を出す(all-1、all-2、TC-002 の single が不合格、TC-001 の single が合格)', j && j.runs.map((x) => x.passed).join(',') === 'false,false,true,false', r.stdout);
  check('仕分け.md がないときは、remaining が落ちたテストの ID のすべてを重ねずに持つ', j && JSON.stringify(j.remaining) === JSON.stringify(['TC-002']), r.stdout);

  // ほかの工程のテストが残り、それが落ちる形。全行の実行は、工程のフォルダだけを引数で選ぶので、この工程の合否に混ざらない。
  dir = setup({ 'cases/単体/単体-TC-001.e2e.ts': 'expect(1);\n' });
  r = run(dir, ['結合'], { fail: ['cases/単体/単体-TC-001.e2e.ts'] });
  j = last(r);
  check('ほかの工程のテストが残って落ちる形でも、終了コード 0', r.status === 0 && j && j.runs.every((x) => x.passed), `${r.status} ${r.stdout}`);
  check('all-1 と all-2 は、工程のフォルダだけを引数に持つ', r.calls.slice(0, 2).every((c) => c[3] === 'cases/結合/'), JSON.stringify(r.calls));

  // remaining: 仕分けの ID ごとの同じ回の行の分類のすべてがアプリの不具合か保留(…)の ID を除く。
  // 仕分けの表を、ID、落ちた実行、分類、原因の列と、渡した行で作る。
  const sorting = (rows) => `# 結合の失敗の仕分け\n\n| ID | 落ちた実行 | 分類 | 原因 |\n|---|---|---|---|\n${rows.map((x) => `| ${x.join(' | ')} |`).join('\n')}\n`;
  const both = { fail: ['cases/結合/結合-TC-001.e2e.ts', 'cases/結合/結合-TC-002.e2e.ts'] };
  // 例 1(注文の一覧): TC-001 はアプリの不具合、TC-002 は前の回がアプリの不具合で最後の行がコードの誤り。
  dir = setup({ 'cases/結合/仕分け.md': sorting([['TC-001', 'work/results/all-1', 'アプリの不具合', '状態が「受付」のまま'], ['TC-002', 'work/results/all-1', 'アプリの不具合', '保存のボタンが出ない'], ['TC-002', 'work/results/all-1', 'コードの誤り', 'ロケーターが違う']]) });
  r = run(dir, ['結合'], both);
  j = last(r);
  check('remaining は、最後の行がアプリの不具合の ID を除き、最後の行がコードの誤りの ID を残す', r.status === 1 && j && JSON.stringify(j.remaining) === JSON.stringify(['TC-002']), r.stdout);
  // 例 2(返却の一覧): 保留(テストケースの修正の提案)と保留(設計書への質問)の ID は除き、すべて除くと remaining は空。
  dir = setup({ 'cases/結合/仕分け.md': sorting([['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '返金の欄が出ない'], ['TC-002', 'work/results/all-1', '保留(設計書への質問)', '並び順が設計書と違う']]) });
  r = run(dir, ['結合'], both);
  j = last(r);
  check('落ちた ID のすべてが保留なら、終了コード 1 で remaining が空', r.status === 1 && j && JSON.stringify(j.remaining) === JSON.stringify([]), r.stdout);
  // 例 3(注文の店員か店長): 同じ回の役割の行の 1 つが時々落ちるなら残し、すべてがアプリの不具合か保留なら除く。前の回の、原因が「役割 」で始まらない行は同じ回に入れない。
  dir = setup({ 'cases/結合/仕分け.md': sorting([['TC-001', 'work/results/all-1', 'アプリの不具合', '役割 店員: 状態が「受付」のまま'], ['TC-001', 'work/results/all-1', '時々落ちる', '役割 店長: 一覧の読み込みが遅い'], ['TC-002', 'work/results/all-1', 'コードの誤り', 'ロケーターが違う'], ['TC-002', 'work/results/all-1', 'アプリの不具合', '役割 店員: 返金できない'], ['TC-002', 'work/results/all-1', '保留(テストケースの修正の提案)', '役割 店長: 返金の欄が出ない']]) });
  r = run(dir, ['結合'], both);
  j = last(r);
  check('同じ回の役割の行に直す行が残る ID は remaining に残し、すべてがアプリの不具合か保留の ID は除く', r.status === 1 && j && JSON.stringify(j.remaining) === JSON.stringify(['TC-001']), r.stdout);
  // 仕分けに落ちていない ID の行があっても、remaining は落ちたテストの ID だけを持つ。
  dir = setup({ 'cases/結合/仕分け.md': sorting([['TC-001', 'work/results/all-1', 'コードの誤り', 'ロケーターが違う']]) });
  r = run(dir, ['結合'], { fail: ['cases/結合/結合-TC-002.e2e.ts'] });
  j = last(r);
  check('remaining は落ちたテストの ID だけを持つ', r.status === 1 && j && JSON.stringify(j.remaining) === JSON.stringify(['TC-002']), r.stdout);
  dir = setup({ 'cases/結合/仕分け.md': sorting([]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('すべて合格なら remaining は空', r.status === 0 && j && JSON.stringify(j.remaining) === JSON.stringify([]), r.stdout);
  dir = setup({ 'cases/結合/仕分け.json': JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-001', 原因: 'x' }] }) });
  r = run(dir, ['結合']);
  // 欄「分類」がないことが 1 行目に出ることを確かめる
  check('仕分けの行に欄「分類」がなければ、テストを実行せずに終了コード 2', r.status === 2 && /分類/.test(r.first) && r.calls.length === 0 && aborts(r), `${r.status} ${r.stderr}`);

  dir = setup({ 'cases/結合/結合-TC-009.e2e.ts': 'expect(1);\n' });
  r = run(dir, ['結合']);
  j = last(r);
  check('MD にない行のファイルがあれば終了コード 1', r.status === 1 && j && j.runs[0].failed.some((f) => f.id === 'TC-009' && f.status === 'MD にない行'), r.stdout);

  dir = setup({ 'cases/結合/結合-TC-002.e2e.ts': null });
  r = run(dir, ['結合']);
  j = last(r);
  check('行のテストのファイルがなければ終了コード 1', r.status === 1 && j && j.runs[0].failed.some((f) => f.id === 'TC-002' && f.status === 'ファイルがない'), r.stdout);

  // 「A か B」の行は、1 つのファイルが役割ごとのテストを持つ。例 1(注文の店員か店長)はすべて合格、例 2(図書の利用者か司書か館長)は司書だけが落ちる。
  dir = setup();
  r = run(dir, ['結合'], { roles: { 'cases/結合/結合-TC-001.e2e.ts': ['店員', '店長'] } });
  check('役割ごとのテストがすべて合格なら終了コード 0', r.status === 0, r.stdout);
  dir = setup();
  r = run(dir, ['結合'], { roles: { 'cases/結合/結合-TC-002.e2e.ts': ['利用者', '司書', '館長'] }, fail: ['cases/結合/結合-TC-002.e2e.ts(司書)'] });
  j = last(r);
  check('役割ごとのテストの 1 つが落ちたら、その ID を落ちたとし、落ちた役割のテストの題名を出す', r.status === 1 && j && JSON.stringify(j.runs[0].failed) === JSON.stringify([{ id: 'TC-002', file: 'cases/結合/結合-TC-002.e2e.ts', status: 'failed(cases/結合/結合-TC-002.e2e.ts(司書))' }]), r.stdout);

  // 実行しない行: 例 1(注文の保存。承認が空の、2 つのブラウザの手順の提案)は、TC-002 を実行しない。
  const NR = 'テストケースの手順を、この e2e のパッケージではそのまま行えない';
  // 見出し「テストケースの修正の提案」と、ID、元の文、直す案、根拠、承認の列を持つ突き合わせを、渡した行で作る。
  const prop = (rows) => `# 結合の突き合わせ\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n${rows.map((x) => `| ${x.join(' | ')} |`).join('\n')}\n`;
  dir = setup({ 'cases/結合/結合-TC-002.e2e.ts': null, 'cases/結合/突き合わせ.md': prop([['TC-002', '1. 別のブラウザで保存する。', '<決める値: 1 つのブラウザで確かめる手順>', `${NR}(別のブラウザを 2 つ持つ機能がない)`, '']]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('実行しない行は、全行の実行と 1 ファイルずつの実行から除き、ファイルがなくても合格で、要約に実行しない行を出す', r.status === 0 && JSON.stringify(r.calls) === JSON.stringify(want.slice(0, 3)) && j && JSON.stringify(j.notRun) === JSON.stringify(['TC-002']), r.stdout);
  // 例 2(図書の返却。承認が「しない」の、同時に送る手順の提案)は、実行しない行のファイルが残っていれば、落ちた行として出す。根拠がほかの提案の行は、実行しない行にしない。
  dir = setup({ 'cases/結合/突き合わせ.md': prop([['TC-001', 'データ: 本が 1 冊ある。', 'データ: 本が 2 冊ある。', 'docs/設計.md:3', ''], ['TC-002', '2. 2 人が同時に返却を押す。', '2. 1 人が返却を押す。', `${NR}(2 つのブラウザから同時に送れない)`, 'しない']]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('実行しない行のファイルがあれば、終了コード 1 で「実行しない行のファイル」と出し、ほかの根拠の提案の行は実行する', r.status === 1 && j && j.runs[0].failed.some((f) => f.id === 'TC-002' && f.status === '実行しない行のファイル') && r.calls.some((c) => c.includes('cases/結合/結合-TC-001.e2e.ts')) && !r.calls.some((c) => c.includes('cases/結合/結合-TC-002.e2e.ts')), r.stdout);
  // 承認が「する」の提案も、このスキルはどのファイルにも入れないので、元の md の文が直す案と同じでも、実行しない行にする(step 2-6 が先に中止する形の、スクリプトの側の扱い)。
  dir = setup({ 'cases/結合/結合-TC-002.e2e.ts': null, [MD]: '# 結合のテストケース\n\n| ID | 確かめること |\n|---|---|\n| TC-001 | 一覧を開ける |\n| TC-002 | 1 人が返却を押す |\n', 'cases/結合/突き合わせ.md': prop([['TC-002', '2 人が同時に返却を押す', '1 人が返却を押す', NR, 'する']]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('承認が「する」の提案の行も実行しない', r.status === 0 && JSON.stringify(r.calls) === JSON.stringify(want.slice(0, 3)) && j && JSON.stringify(j.notRun) === JSON.stringify(['TC-002']), r.stdout);
  // 画面の URL を決めていない行: 例 3(予約の確認。画面の仮-番号で、承認が空)と例 4(図書の返却。括弧のない画面で、承認が「する」)は、どちらも実行しない。
  const NU = 'テストケースが画面の URL を決めていない';
  dir = setup({ 'cases/結合/結合-TC-002.e2e.ts': null, 'cases/結合/突き合わせ.md': prop([['TC-002', '画面: 予約の確認(仮-2)。', '画面: 予約の確認(<決める値: 予約の確認の画面の URL>)。', `${NU}(仮-2)。決める値がない`, '']]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('画面の URL を決めていない提案を持つ行は、実行しない行にする', r.status === 0 && JSON.stringify(r.calls) === JSON.stringify(want.slice(0, 3)) && j && JSON.stringify(j.notRun) === JSON.stringify(['TC-002']), r.stdout);
  dir = setup({ 'cases/結合/結合-TC-001.e2e.ts': null, [MD]: '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-001 | 画面: 返却の一覧。 |\n| TC-002 | 画面: 貸し出しの一覧(/loans)。 |\n', 'cases/結合/突き合わせ.md': prop([['TC-001', '画面: 返却の一覧。', '画面: 返却の一覧(/returns)。', `${NU}(括弧のない画面)。docs/設計/返却.md:9`, 'する']]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('画面の URL を決めていない提案が承認「する」でも、実行しない行にする', r.status === 0 && JSON.stringify(r.calls.map((c) => c.at(-1))) === JSON.stringify(['work/results/all-1', 'work/results/all-2', 'work/results/single/結合-TC-002']) && j && JSON.stringify(j.notRun) === JSON.stringify(['TC-001']), r.stdout);
  // 利用者かデータを決めていない行: 例 5(注文の一覧。「だれ:」の呼び名が仮-番号)と例 6(図書の返却。「データ:」が仮-番号)は、提案の根拠によらず実行しない。
  dir = setup({ 'cases/結合/結合-TC-001.e2e.ts': null, [MD]: '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 仮-1 の店員。画面: 注文の一覧(/orders)。データ: なし。 |\n| TC-002 | だれ: 司書。画面: 貸し出しの一覧(/loans)。データ: なし。 |\n', 'cases/結合/突き合わせ.md': prop([['TC-001', 'だれ: 仮-1 の店員。', 'だれ: <決める値: 店員の所属>の店員。', 'テストケースが値を決めていない(仮-1)', '']]) });
  r = run(dir, ['結合']);
  j = last(r);
  check('「だれ:」の呼び名が仮-番号の行は、実行しない行にする', r.status === 0 && JSON.stringify(r.calls.map((c) => c.at(-1))) === JSON.stringify(['work/results/all-1', 'work/results/all-2', 'work/results/single/結合-TC-002']) && j && JSON.stringify(j.notRun) === JSON.stringify(['TC-001']), r.stdout);
  dir = setup({ 'cases/結合/結合-TC-002.e2e.ts': null, [MD]: '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 司書。画面: 貸し出しの一覧(/loans)。データ: なし。 |\n| TC-002 | だれ: 司書。画面: 返却の一覧(/returns)。データ: 貸し出し中の本が 仮-2 冊ある。 |\n' });
  r = run(dir, ['結合']);
  j = last(r);
  check('「データ:」が仮-番号の行は、提案の行がなくても実行しない行にする', r.status === 0 && j && JSON.stringify(j.notRun) === JSON.stringify(['TC-002']), r.stdout);
  dir = setup({ 'cases/結合/結合-TC-001.e2e.ts': null, 'cases/結合/結合-TC-002.e2e.ts': null, 'cases/結合/突き合わせ.md': prop([['TC-001', 'a', 'b', NR, ''], ['TC-002', 'c', 'd', NR, '']]) });
  r = run(dir, ['結合']);
  // 実行する行がないことが 1 行目に出ることを確かめる
  check('すべての行が実行しない行なら終了コード 2', r.status === 2 && /実行する行が 0 行/.test(r.first), `${r.status} ${r.first}`);

  check('実行する行が 0 行の中止は、理由とユーザーが次にすることの 2 行を出す', aborts(r), r.stderr);

  r = run(setup(), []);
  check('引数がなければ終了コード 2 で、1 行目に理由', r.status === 2 && r.first.startsWith('呼び出しの誤り'), `${r.status} ${r.first}`);
  check('引数の誤りの中止は、理由とユーザーが次にすることの 2 行を出す', aborts(r), r.stderr);
  dir = setup();
  r = run(dir, ['結合', '余り']);
  check('ユーザーが次にすることは、e2e のフォルダの package.json と、工程の場所のファイルのパスを持つ', r.status === 2 && r.stderr.includes(`ユーザーが次にすること: \`${path.join(fs.realpathSync(dir), 'package.json')}\``) && r.stderr.includes(path.join(fs.realpathSync(dir), 'cases', '結合', 'テストケースの場所.json')), r.stderr);
  r = run(setup({ [MD]: '{"工程":"結合"}' }), ['結合']);
  // JSON の形の外れが 1 行目に出ることを確かめる
  check('元のテストケースの JSON がスキーマの形を満たさなければ終了コード 2', r.status === 2 && /スキーマの形を満たさない/.test(r.first), `${r.status} ${r.first}`);
  r = run(setup({ 'package.json': '{"scripts":{}}' }), ['結合']);
  // ない scripts の名前 test:e2e が 1 行目に出ることを確かめる
  check('scripts に test:e2e がなければ終了コード 2', r.status === 2 && /test:e2e/.test(r.first), `${r.status} ${r.first}`);
  dir = setup({ 'work/results/all-1/report.json': JSON.stringify({ run: { status: 'passed', summary: { selected: 2, passed: 2, failed: 0, flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results: [] } }) });
  r = run(dir, ['結合'], { noReport: ['work/results/all-1'] });
  // report.json が書かれていないことが 1 行目に出ることを確かめる
  check('古い report.json しかなければ終了コード 2', r.status === 2 && /report\.json が書かれていない/.test(r.first), `${r.status} ${r.first}`);
  r = run(setup(), ['結合'], { runErrors: ['work/results/all-1'] });
  // 行の ID がないことが 1 行目に出ることを確かめる
  check('落ちたが行の ID がなければ終了コード 2', r.status === 2 && /行の ID がない/.test(r.first), `${r.status} ${r.first}`);
  // 「理由: 」の行が、行の ID がないことを持つことを確かめる
  check('落ちたが行の ID がないときの中止は、理由に誤りの中身を持つ', aborts(r) && /^理由: .*行の ID がない/m.test(r.stderr), r.stderr);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(failures > 0 ? `失敗の数: ${failures}` : 'すべて合格');
process.exit(failures > 0 ? 1 : 0);
