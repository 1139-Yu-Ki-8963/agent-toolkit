#!/usr/bin/env node
// 目的: write-results-md.mjs が、行ごとの結果の値を決めて結果のファイルに書き、元の md を書き換えないかを確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の write-results-md.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fingerprint } from '../fingerprint.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-results-md.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'write-results-md-test-'));
let failed = 0;
const check = (name, ok, diff) => {
  if (ok) console.log(`合格: ${name}`);
  else { failed++; console.log(`失敗: ${name}: ${diff}`); }
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);

const RESULT = '結果(合格、不合格、保留)';
const head = (name) => `| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | ${name} | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`;
const row = (id, step, expected) => `| ${id} | 画面：注文の一覧 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 値 | ${step} | ${expected} |  |  |  |  |  |`;
// 例 1(注文の一覧と詳細)の 6 行。TC-004 と TC-005 は、期待結果に外した項目の文を持つ。TC-006 は、提案を持たない行。
const rows = [
  row('TC-001', '1. 欄に a \\| b を入れる。', '1. 出る'),
  row('TC-002', '1. 「取り消す」を押す。', '1. 注文の状態が「取り消し」になる。'),
  row('TC-003', '1. 押す。', '2. 注文の一覧に「取り消し」と出る。'),
  row('TC-004', '1. 押す。', '1. 出る 外した項目: 注文の最後の状態の名前(設計書の矛盾。指摘-4)'),
  row('TC-005', '1. 押す。', '1. 出る 外した項目: 1 回に注文できる数の上限(設計書の矛盾。指摘-2)'),
  row('TC-006', '1. 押す。', '2. 注文の一覧に「取り消し済み」と出る。'),
  row('TC-007', '1. 押す。', '1. 合計が 3,000 円になる 外した項目: 送料の名前(設計書の矛盾。指摘-7)'),
];
// 行の 2 つ目のセルの ID を取り、report.json の行と結果のファイルの行の数を決めるため。
const IDS = rows.map((r) => r.split('|')[1].trim());
const md = (name = RESULT) => `# 結合のテストケース\n\n- テストベース: 設計書.md\n- テスト環境:\n\n${head(name)}\n${rows.join('\n')}\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n`;
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const matchMd = `# 結合の突き合わせ\n\n| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|\n| TC-001 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |\n\n${PROPOSAL}| TC-003 | 2. 注文の一覧に「取り消し」と出る。 | 2. 注文の一覧に「取り消し済み」と出る。 | docs/設計/注文.md:88 | |\n| TC-005 | 1. 出る | 1. 上限の文言「x \\| y」が出る | docs/設計/注文.md:30 | |\n`;
const SORT_HEAD = '# 結合の失敗の仕分け\n\n| ID | 落ちた実行 | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか |\n|---|---|---|---|---|---|---|---|---|\n';
const sortMd = `${SORT_HEAD}| TC-002 | work/results/all-1 | コードの誤り | ボタンの名前の誤り | 操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない | なし | cases/結合/結合-TC-002.e2e.ts:3 | cases/結合/結合-TC-002.e2e.ts | はい |\n| TC-002 | work/results/all-1 | アプリの不具合 | 状態が「受付」のまま | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 2/2 | src/orders.ts:40 | なし | 不要 |\n| TC-005 | work/results/all-1 | 保留(テストケースの修正の提案) | 上限の文言が x \\| y と出る | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 0/2 | なし | なし | 不要 |\n| TC-007 | work/results/all-1 | アプリの不具合 | 合計が 2,500 円と出る | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 2/2 | src/orders/total.ts:12 | なし | 不要 |\n`;
// report.json を書く。fails の ID のテストを落ちた形にする。
const report = (ids, fails = []) => JSON.stringify({ run: { status: fails.length ? 'failed' : 'passed', startedAt: '2026-12-05T23:30:00.000Z', summary: { selected: ids.length, passed: ids.length - fails.length, failed: fails.length, flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results: ids.map((id) => ({ kind: 'test', selected: true, file: `cases/結合/結合-${id}.e2e.ts`, status: fails.includes(id) ? 'failed' : 'passed' })) } });
const pkg = JSON.stringify({ devDependencies: { e2e: '1.2.3' } });
// setup の files で、元の md の中身を渡すときのキー。元の md は e2e のフォルダの外(<名前>-docs/)に置き、場所のファイルにその絶対パスを書く。
const MD = '<元の md>';
const srcOf = (d) => path.join(`${d}-docs`, 'テストケース-結合.md');
// e2e のフォルダを 1 つ作る。files の値が null のファイルは書かない。
const setup = (name, files, fails = ['TC-002', 'TC-005', 'TC-007']) => {
  const d = path.join(tmp, name);
  const all = {
    [MD]: md(),
    'cases/結合/テストケースの場所.txt': `${srcOf(d)}\n`,
    'cases/結合/突き合わせ.md': matchMd,
    'cases/結合/仕分け.md': sortMd,
    'work/results/all-1/report.json': report(IDS, fails),
    'work/results/all-2/report.json': report(IDS, fails),
    ...Object.fromEntries(IDS.map((id) => [`work/results/single/結合-${id}/report.json`, report([id], fails.filter((x) => x === id))])),
    'package.json': pkg,
    ...files,
  };
  for (const [p, s] of Object.entries(all)) {
    if (s === null) continue;
    const to = p === MD ? srcOf(d) : path.join(d, p);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, s);
  }
  return d;
};
// 書いた結果のファイル cases/結合/結果-<番号>.md を読む。ないときは空。
const out = (d, n) => (fs.existsSync(path.join(d, `cases/結合/結果-${n}.md`)) ? fs.readFileSync(path.join(d, `cases/結合/結果-${n}.md`), 'utf8') : '');
const OUT_HEAD = `| ID | ${RESULT} | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|\n`;

try {
  // 正常: 既に -2 があるので -3 に書き、ID と結果の 5 列の表を書く。
  let d = setup('ok', { 'cases/結合/結果-2.md': '前の回\n' });
  let r = run(d, '結合');
  check('正常は終了コード 0', r.status === 0, `終了コード ${r.status}: ${r.stdout}`);
  check('1 行目に書いた相対パスを出す', r.stdout.split('\n')[0] === 'cases/結合/結果-3.md', r.stdout.split('\n')[0]);
  const got = out(d, 3);
  check('見出しと、元の md の絶対パスと、ID と結果の 5 列の表を書く', got.startsWith(`# 結合の結果\n\n- テストケース: ${srcOf(d)}\n- テストケースの中身の指紋: ${fingerprint(md())}\n\n${OUT_HEAD}| TC-001 |`) && got.split('\n').filter((l) => l.startsWith('| TC-')).length === IDS.length, got);
  check('すべての実行で合格し、提案も外した項目もない行は合格', got.includes('| TC-001 | 合格 | 期待結果のとおり | 2026-12-05 | AI(e2e 1.2.3) | `work/results/all-2/report.json` |'), '合格の行がない');
  check('落ちて、仕分けの最後の行がアプリの不具合の行は、不合格(アプリの不具合の候補)', got.includes('| TC-002 | 不合格(アプリの不具合の候補) | 状態が「受付」のまま(src/orders.ts:40) | 2026-12-05 | AI(e2e 1.2.3) | アプリの不具合の候補(cases/結合/仕分け.md)。`work/results/all-1/report.json` |'), '不合格の行がない');
  check('承認が空の提案を持つ行は、保留(テストケースの修正の提案がある)', /\| TC-003 \| 保留\(テストケースの修正の提案がある\) \| 期待結果のとおり \|[^\n]*\| テストケースの修正の提案\(cases\/結合\/突き合わせ\.md の表「テストケースの修正の提案」\)。`work\/results\/all-2\/report\.json` \|/.test(got), '提案の保留の行がない');
  check('外した項目の文を持つ行は、合格した行も保留(設計書への質問がある)', /\| TC-004 \| 保留\(設計書への質問がある\) \| 期待結果のとおり \|[^\n]*\| 設計書への質問\(指摘-4\)。`work\/results\/all-2\/report\.json` \|/.test(got), '質問の保留の行がない');
  check('提案の保留と外した項目の両方を持つ行は、2 つの理由の保留', /\| TC-005 \| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \| 上限の文言が x \\\| y と出る \|/.test(got), '両方の保留の行がない');
  check('提案のない行は、合格', /\| TC-006 \| 合格 \|/.test(got), 'TC-006 が合格でない');
  check('仕分けがアプリの不具合でも、外した項目の文を持つ行は保留にし、証跡に不具合の候補を残す', /\| TC-007 \| 保留\(設計書への質問がある\) \| 合計が 2,500 円と出る\(src\/orders\/total\.ts:12\) \|[^\n]*\| 設計書への質問\(指摘-7\)。アプリの不具合の候補\(cases\/結合\/仕分け\.md\)。`work\/results\/all-1\/report\.json` \|/.test(got), 'TC-007 が保留でない');
  check('元の md の手順と期待結果を、結果のファイルに書かない', !got.includes('欄に a') && !got.includes('取り消し済み'), got);

  // 実行の記録がブラウザの名前と版を持つときは、指紋の行の次に、テスト環境の行を書く。
  const withBrowser = (ids, fails) => { const j = JSON.parse(report(ids, fails)); for (const x of j.run.results) x.attempts = [{ environment: { browser: 'chromium 120.0' } }]; return JSON.stringify(j); };
  const e = setup('env', { 'work/results/all-1/report.json': withBrowser(IDS, ['TC-002', 'TC-005', 'TC-007']), 'work/results/all-2/report.json': withBrowser(IDS, ['TC-002', 'TC-005', 'TC-007']) });
  run(e, '結合');
  check('ブラウザの名前と版が記録にあるときは、テスト環境の行を書く', out(e, 2).includes(`- テストケースの中身の指紋: ${fingerprint(md())}\n- テスト環境: chromium 120.0\n\n`), out(e, 2));

  check('元のテストケースの md を書き換えない', fs.readFileSync(srcOf(d), 'utf8') === md(), '元の md が変わった');
  check('既にある -2 を書き換えない', fs.readFileSync(path.join(d, 'cases/結合/結果-2.md'), 'utf8') === '前の回\n', '-2 が変わった');
  check('写しのフォルダ テストケース/ を作らない', !fs.existsSync(path.join(d, 'テストケース')), 'テストケース/ がある');

  // 正常(例 2: 図書の貸し出しと返却): 古い列の名前の md も受け付け、結果のファイルの見出しは新しい名前で書く。
  d = setup('old', { [MD]: md('結果(合格、不合格、未実施)') });
  r = run(d, '結合');
  const old = out(d, 2);
  check('古い列の名前の md は終了コード 0 で、結果のファイルの見出しを新しい名前で書く', r.status === 0 && old.includes(OUT_HEAD) && !old.includes('未実施'), `終了コード ${r.status}: ${r.stdout}`);
  // 承認が「する」の提案は、step 2-6 で中止するもので、ここに来たら書かずに終了コード 1 にする。
  d = setup('approved', { 'cases/結合/突き合わせ.md': `${matchMd}| TC-006 | 1. 本の「返す」を押す。 | 1. 本の行の「返す」を押す。 | docs/設計/貸し出し.md:12 | する |\n` });
  r = run(d, '結合');
  check('承認が「する」の提案があると、書かずに終了コード 1', r.status === 1 && /TC-006: cases\/結合\/突き合わせ\.md の表「テストケースの修正の提案」に、承認が「する」の提案がある/.test(r.stdout) && !fs.existsSync(path.join(d, 'cases/結合/結果-2.md')), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('noplace', { 'cases/結合/テストケースの場所.txt': null });
  r = run(d, '結合');
  check('場所のファイルがないと終了コード 2', r.status === 2 && /cases\/結合\/テストケースの場所\.txt/.test(r.stderr), `終了コード ${r.status}: ${r.stderr}`);

  // 正常(例 3: 注文の店員か店長): TC-002 は役割ごとの 2 件のテストを持ち、店長だけが落ちる。結果は仕分けで決め、実際の結果に落ちた役割を書く。
  const reportR = (ids, fails) => JSON.stringify({ run: { status: fails.length ? 'failed' : 'passed', startedAt: '2026-12-05T23:30:00.000Z', summary: {}, errors: [], results: ids.flatMap((id) => (id === 'TC-002'
    ? ['店員', '店長'].map((role) => ({ kind: 'test', selected: true, file: 'cases/結合/結合-TC-002.e2e.ts', titlePath: [`結合-TC-002 取り消す(${role})`], status: fails.includes(`TC-002(${role})`) ? 'failed' : 'passed' }))
    : [{ kind: 'test', selected: true, file: `cases/結合/結合-${id}.e2e.ts`, titlePath: [`結合-${id}`], status: fails.includes(id) ? 'failed' : 'passed' }])) } });
  const roleFails = ['TC-002(店長)', 'TC-005', 'TC-007'];
  d = setup('roles', { 'work/results/all-1/report.json': reportR(IDS, roleFails), 'work/results/all-2/report.json': reportR(IDS, roleFails), 'work/results/single/結合-TC-002/report.json': reportR(['TC-002'], ['TC-002(店長)']) });
  r = run(d, '結合');
  const rl = out(d, 2);
  check('役割ごとのテストの 1 つが落ちた行は、仕分けで結果を決め、実際の結果に落ちた役割を書く', r.status === 0 && /\| TC-002 \| 不合格\(アプリの不具合の候補\) \| 落ちた役割: 店長。/.test(rl), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('roles-pass', { 'work/results/all-1/report.json': reportR(IDS, ['TC-005', 'TC-007']), 'work/results/all-2/report.json': reportR(IDS, ['TC-005', 'TC-007']), 'work/results/single/結合-TC-002/report.json': reportR(['TC-002'], []) });
  r = run(d, '結合');
  const rp = out(d, 2);
  check('役割ごとのテストがすべて合格した行は、合格', r.status === 0 && /\| TC-002 \| 合格 \| 期待結果のとおり \|/.test(rp), `終了コード ${r.status}: ${r.stdout}`);

  // 候補 A(例 5: 注文の店員か店長): 同じ回の仕分けの行(原因が「役割 <役割>: 」で続く行)に保留が 1 つでもあれば保留にし、原因を役割ごとに並べる。
  const P4 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const both = ['TC-002(店員)', 'TC-002(店長)', 'TC-005', 'TC-007'];
  const roleRows = (a, b) => `| TC-002 | work/results/all-1 | ${a} | 役割 店員: 状態が「受付」のまま | ${P4} | 2/2 | src/orders.ts:40 | なし | 不要 |\n| TC-002 | work/results/all-1 | ${b} | 役割 店長: 返金の欄が出ない | ${P4} | 0/2 | なし | なし | 不要 |\n`;
  const roleSetup = (name, a, b, match = matchMd) => setup(name, { 'cases/結合/仕分け.md': sortMd + roleRows(a, b), 'cases/結合/突き合わせ.md': match, 'work/results/all-1/report.json': reportR(IDS, both), 'work/results/all-2/report.json': reportR(IDS, both), 'work/results/single/結合-TC-002/report.json': reportR(['TC-002'], ['TC-002(店員)', 'TC-002(店長)']) });
  // 保留(テストケースの修正の提案)の行は、step 7-1 の終わりの条件と同じく、提案の表に同じ ID の行を持つ。
  d = roleSetup('round-hold', 'アプリの不具合', '保留(テストケースの修正の提案)', `${matchMd}| TC-002 | 1. 「取り消す」を押す。 | 1. 店長が「取り消す」を押す。 | docs/設計/注文.md:52 | |\n`);
  r = run(d, '結合');
  const rh = out(d, 2);
  check('同じ回の仕分けの行の 1 つが保留なら、ほかの役割がアプリの不具合でも保留にし、原因を役割ごとに並べる', r.status === 0 && /\| TC-002 \| 保留\(テストケースの修正の提案がある\) \| 落ちた役割: 店員、店長。役割 店員: 状態が「受付」のまま\(src\/orders\.ts:40\)。役割 店長: 返金の欄が出ない \|/.test(rh), `終了コード ${r.status}: ${r.stdout}`);
  // 例 6(注文の店員か店長、別の分かれ方): すべての役割がアプリの不具合なら不合格。1 つがコードの誤りのまま残れば、違反にして書かない。前の回の行(役割のない行)は含めない。
  d = roleSetup('round-bug', 'アプリの不具合', 'アプリの不具合');
  r = run(d, '結合');
  const rb = out(d, 2);
  check('同じ回の仕分けの行がすべてアプリの不具合なら、不合格', r.status === 0 && /\| TC-002 \| 不合格\(アプリの不具合の候補\) \| 落ちた役割: 店員、店長。/.test(rb), `終了コード ${r.status}: ${r.stdout}`);
  d = roleSetup('round-left', 'アプリの不具合', 'コードの誤り');
  r = run(d, '結合');
  check('同じ回の仕分けの行に、コードの誤りのまま残る役割があれば、違反にする', r.status === 1 && /TC-002: work\/results\/all-1\/report\.json で落ちたが、同じ回の仕分けの行の分類が「アプリの不具合、コードの誤り」/.test(r.stdout), r.stdout);

  // 正常(例 4: 会議室の予約の文言): 直す案が <決める値: …> を持つ提案(承認が空)は、保留にして「直す案の値が決まっていない」と出す。
  d = setup('open', { 'cases/結合/突き合わせ.md': `${matchMd}| TC-001 | 1. 出る | 1. <決める値: 出る文言> と出る | テストケースが値を決めていない(期待結果 1)。決める値がない | |\n` });
  r = run(d, '結合');
  const op = out(d, 2);
  check('直す案が <決める値: …> の提案を持つ行は、保留にし、直す案の値が決まっていないと書く', r.status === 0 && /\| TC-001 \| 保留\(テストケースの修正の提案がある\) \| 期待結果のとおり \|[^\n]*直す案の値が決まっていない/.test(op), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 7: 実行しない行): 根拠が「テストケースの手順を、この e2e の道具ではそのまま行えない」で始まる提案を持つ行は、実行した結果がなくても保留にし、実際の結果を「実行していない」、証跡を突き合わせにする。
  // TC-001(注文の保存。2 つのブラウザの手順。承認が空)と TC-004(在庫の引き当て。同時に送る手順。承認が「しない」で、外した項目の文も持つ)の 2 つ。
  const NR = 'テストケースの手順を、この e2e の道具ではそのまま行えない';
  const runIds = IDS.filter((x) => x !== 'TC-001' && x !== 'TC-004');
  d = setup('notrun', {
    'cases/結合/突き合わせ.md': `${matchMd}| TC-001 | 1. 欄に a \\| b を入れる。 | <決める値: 1 つのブラウザで行える手順> | ${NR}(別のブラウザを 2 つ持つ機能がない) | |\n| TC-004 | 1. 押す。 | 1. 1 人が押す。 | ${NR}(2 つのブラウザから同時に送れない) | しない |\n`,
    'work/results/all-1/report.json': report(runIds, ['TC-002', 'TC-005', 'TC-007']),
    'work/results/all-2/report.json': report(runIds, ['TC-002', 'TC-005', 'TC-007']),
    'work/results/single/結合-TC-001/report.json': null,
    'work/results/single/結合-TC-004/report.json': null,
  });
  r = run(d, '結合');
  const nr = out(d, 2);
  check('実行しない行は、実行した結果がなくても保留にし、実際の結果を「実行していない」、証跡を突き合わせにする', r.status === 0 && /\| TC-001 \| 保留\(テストケースの修正の提案がある\) \| 実行していない\(テストケースの手順を、この e2e の道具ではそのまま行えない\) \|[^\n]*`cases\/結合\/突き合わせ\.md` \|/.test(nr) && /\| TC-004 \| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \| 実行していない/.test(nr), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 8: 画面の URL を決めていない行): TC-001(予約の確認の画面の仮-番号。承認が空)と TC-004(図書の返却の、括弧のない画面。承認が「しない」)は、
  // どちらも実行しない行にし、実際の結果を「実行していない(テストケースが画面の URL を決めていない)」にする。
  const NU = 'テストケースが画面の URL を決めていない';
  const runIds2 = IDS.filter((x) => x !== 'TC-001' && x !== 'TC-004');
  d = setup('notrun-url', {
    'cases/結合/突き合わせ.md': `${matchMd}| TC-001 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: 予約の確認の画面の URL>)。 | ${NU}(仮-2)。決める値がない | |\n| TC-004 | 画面: 注文の一覧。 | 画面: 注文の一覧(/orders)。 | ${NU}(括弧のない画面)。docs/設計/注文.md:9 | しない |\n`,
    'work/results/all-1/report.json': report(runIds2, ['TC-002', 'TC-005', 'TC-007']),
    'work/results/all-2/report.json': report(runIds2, ['TC-002', 'TC-005', 'TC-007']),
    'work/results/single/結合-TC-001/report.json': null,
    'work/results/single/結合-TC-004/report.json': null,
  });
  r = run(d, '結合');
  const nu = out(d, 2);
  check('画面の URL を決めていない提案を持つ行は、承認が空でも「しない」でも実行しない行にする', r.status === 0 && /\| TC-001 \| 保留\(テストケースの修正の提案がある\) \| 実行していない\(テストケースが画面の URL を決めていない\) \|[^\n]*`cases\/結合\/突き合わせ\.md` \|/.test(nu) && /\| TC-004 \| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \| 実行していない\(テストケースが画面の URL を決めていない\) \|/.test(nu), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 10: 利用者を決めていない行): TC-006 は、前提条件の「だれ:」の呼び名が仮-番号なので、実行した結果がなくても実行しない行にし、
  // 実際の結果を「実行していない(テストケースが利用者かデータを決めていない)」、証跡を突き合わせにする。
  const runIds3 = IDS.filter((x) => x !== 'TC-006');
  d = setup('notrun-who', {
    [MD]: md().replace('| TC-006 | 画面：注文の一覧 | 観点 | こと | 技法 | だれ: 店員。', '| TC-006 | 画面：注文の一覧 | 観点 | こと | 技法 | だれ: 仮-1 の店員。'),
    'work/results/all-1/report.json': report(runIds3, ['TC-002', 'TC-005', 'TC-007']),
    'work/results/all-2/report.json': report(runIds3, ['TC-002', 'TC-005', 'TC-007']),
    'work/results/single/結合-TC-006/report.json': null,
  });
  r = run(d, '結合');
  const nw = out(d, 2);
  check('「だれ:」の呼び名が仮-番号の行は、実行しない行にし、実際の結果の括弧の中を「テストケースが利用者かデータを決めていない」にする', r.status === 0 && /\| TC-006 \| 保留\(テストケースの修正の提案がある\) \| 実行していない\(テストケースが利用者かデータを決めていない\) \|[^\n]*`cases\/結合\/突き合わせ\.md` \|/.test(nw), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 9: 判定が割れたまま): 判定が 1/2 のまま残った保留(テストケースの修正の提案)の行は、証跡に「判定が割れたまま」と、はいの数/人数を書く。
  d = setup('split', { 'cases/結合/仕分け.md': sortMd.replace('| 0/2 | なし |', '| 1/2 | 判定者 1: docs/設計/注文.md:30、判定者 2: docs/設計/注文.md:41、判定者 3: 数えない |') });
  r = run(d, '結合');
  const sp = out(d, 2);
  check('判定が同数のまま残った行は、保留にして、証跡に判定が割れたままと書く', r.status === 0 && /\| TC-005 \| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \|[^\n]*判定が割れたまま\(はいの数\/人数 1\/2。/.test(sp) && !/\| TC-002 \|[^\n]*判定が割れたまま/.test(sp), `終了コード ${r.status}: ${r.stdout}`);

  // 指摘あり: 落ちたのに、仕分けで不合格か保留に分かれていない行は、書かずに終了コード 1。
  d = setup('ng', { 'cases/結合/仕分け.md': `${SORT_HEAD}| TC-002 | work/results/all-1 | コードの誤り | ボタンの名前の誤り | 操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない | なし | cases/結合/結合-TC-002.e2e.ts:3 | cases/結合/結合-TC-002.e2e.ts | はい |\n` });
  r = run(d, '結合');
  check('仕分けで分かれていない落ちた行があると終了コード 1', r.status === 1, `終了コード ${r.status}`);
  check('違反の行を出す', /TC-002: work\/results\/all-1\/report\.json で落ちたが、同じ回の仕分けの行の分類が「コードの誤り」/.test(r.stdout) && !/TC-005/.test(r.stdout), r.stdout);
  check('終了コード 1 のときは書かない', !fs.existsSync(path.join(d, 'cases/結合/結果-2.md')), '-2 を書いた');
  check('終了コード 1 の中止は、標準エラーに、違反の行を括弧に持つ理由と、ユーザーが次にすることの 2 行を出す', aborts(r) && /^理由: .*TC-002: work\/results\/all-1\/report\.json で落ちたが/m.test(r.stderr) && r.stderr.includes(path.join(fs.realpathSync(d), 'work', 'results')), r.stderr);
  d = setup('nover', { 'package.json': JSON.stringify({ devDependencies: {} }) });
  r = run(d, '結合');
  check('e2e の版がないと終了コード 1', r.status === 1 && /e2e の版がない/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('nosingle', { 'work/results/single/結合-TC-003/report.json': null });
  r = run(d, '結合');
  check('1 ファイルずつの実行の report.json がないと終了コード 1', r.status === 1 && /TC-003: work\/results\/single\/結合-TC-003\/report\.json がない/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);

  // 指摘あり(レビュー 3 の 5、例 1 の続き: 注文の一覧と詳細): 4 点が外れた保留の行は、step 7-1 の終わりの条件と同じく、終了コード 1 で、結果の md を書かない。
  d = setup('held-four', { 'cases/結合/仕分け.md': sortMd.replace('| TC-005 | work/results/all-1 | 保留(テストケースの修正の提案) | 上限の文言が x \\| y と出る | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った |', '| TC-005 | work/results/all-1 | 保留(テストケースの修正の提案) | 上限の文言が x \\| y と出る | 操作する人 通った、事前データと場面 外れた、手順のとおり 見ていない、確かめる文 見ていない |') });
  r = run(d, '結合');
  check('4 点が外れた保留の行があると、終了コード 1 で、結果の md を書かない', r.status === 1 && /cases\/結合\/仕分け\.md: TC-005: 分類が「保留\(テストケースの修正の提案\)」で、4 点の点検が「操作する人 通った、事前データと場面 外れた/.test(r.stdout) && !fs.existsSync(path.join(d, 'cases/結合/結果-2.md')), `終了コード ${r.status}: ${r.stdout}`);
  // 指摘あり(例 2 と構成の違う例: 図書の貸し出しと返却。保留(設計書への質問)の 4 点が「なし」): 4 点を見ていない保留も書かない。
  d = setup('held-none', { 'cases/結合/仕分け.md': `${sortMd}| TC-004 | work/results/single/結合-TC-004 | 保留(設計書への質問) | 返却の期限が設計書にない | なし | なし | docs/設計/貸し出し.md:30 | なし | 不要 |\n` });
  r = run(d, '結合');
  check('4 点の点検が「なし」の保留(設計書への質問)の行があると、終了コード 1 で、結果の md を書かない', r.status === 1 && /cases\/結合\/仕分け\.md: TC-004: 分類が「保留\(設計書への質問\)」で、4 点の点検が「なし」/.test(r.stdout) && !fs.existsSync(path.join(d, 'cases/結合/結果-2.md')), `終了コード ${r.status}: ${r.stdout}`);
  // 指摘あり(レビュー 3 の 5): 提案の行がない保留(テストケースの修正の提案)の行も、終了コード 1 で、結果の md を書かない。
  // 提案の表から TC-005 の行を 1 行ごと消し、提案の行がない保留の行を作るため。
  d = setup('held-noproposal', { 'cases/結合/突き合わせ.md': matchMd.replace(/\| TC-005 \|[^\n]*\n/, '') });
  r = run(d, '結合');
  check('提案の行がない保留(テストケースの修正の提案)の行があると、終了コード 1 で、結果の md を書かない', r.status === 1 && /cases\/結合\/仕分け\.md: TC-005: 分類が保留\(テストケースの修正の提案\)で、cases\/結合\/突き合わせ\.md の表「テストケースの修正の提案」にこの ID の行がない/.test(r.stdout) && !fs.existsSync(path.join(d, 'cases/結合/結果-2.md')), `終了コード ${r.status}: ${r.stdout}`);
  // heldRows の写しが、同じフォルダの check-end-conditions.mjs と同じかを比べる。
  const part = (file) => {
    const s = fs.readFileSync(file, 'utf8').split('\n');
    // 写した範囲を、始まりと終わりの区切りのコメントの行で見つけるため。
    const a = s.findIndex((l) => l.startsWith('// ── 保留の行の確かめ。'));
    const b = s.findIndex((l) => l.startsWith('// ── 保留の行の確かめ、ここまで'));
    return a < 0 || b < 0 ? null : s.slice(a, b + 1).join('\n');
  };
  const ends = part(path.join(path.dirname(script), 'check-end-conditions.mjs'));
  check('write-results-md.mjs の heldRows が、check-end-conditions.mjs と同じ', ends !== null && part(script) === ends, `check-end-conditions.mjs ${ends?.length} 文字、写し ${part(script)?.length} 文字`);

  // 呼び出しの誤り: 引数がない、読むファイルがない、提案の表がない。
  r = run(d);
  check('引数がないと終了コード 2', r.status === 2 && r.stderr.startsWith('呼び出しの誤り: ') && r.stdout === '', `終了コード ${r.status}: ${r.stdout}`);
  check('引数の誤りの中止は、標準エラーに理由とユーザーが次にすることの 2 行を出す', aborts(r), r.stderr);
  r = run(d, '../結合');
  check('工程にパスの区切りがあると終了コード 2', r.status === 2, `終了コード ${r.status}`);
  d = setup('noreport', { 'work/results/all-2/report.json': null });
  r = run(d, '結合');
  check('report.json がないと終了コード 2', r.status === 2 && /^呼び出しの誤り: 読めない: work\/results\/all-2\/report\.json/.test(r.stderr), `終了コード ${r.status}: ${r.stdout}`);
  // 節「テストケースの修正の提案」から後ろを切り落とし、提案の表のない突き合わせを作るため。
  d = setup('noproposal', { 'cases/結合/突き合わせ.md': matchMd.split(PROPOSAL)[0] });
  r = run(d, '結合');
  check('表「テストケースの修正の提案」がないと終了コード 2', r.status === 2 && /見出し「テストケースの修正の提案」の下の表がない/.test(r.stderr), `終了コード ${r.status}: ${r.stderr}`);
  d = setup('nosort', { 'cases/結合/仕分け.md': null });
  r = run(d, '結合');
  check('仕分けがないと終了コード 2', r.status === 2 && /cases\/結合\/仕分け\.md/.test(r.stderr), `終了コード ${r.status}: ${r.stderr}`);
  check('読むファイルがないときの中止は、理由に誤りの中身を持ち、ユーザーが次にすることに工程の場所のファイルのパスを持つ', aborts(r) && /^理由: .*仕分け\.md/m.test(r.stderr) && r.stderr.includes(path.join(fs.realpathSync(d), 'cases', '結合', 'テストケースの場所.txt')), r.stderr);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
