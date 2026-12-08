#!/usr/bin/env node
// write-results-md.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-results-md.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'write-results-md-test-'));
let failed = 0;
const check = (name, ok, diff) => {
  if (ok) console.log(`合格: ${name}`);
  else { failed++; console.log(`失敗: ${name}: ${diff}`); }
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });

const RESULT = '結果(合格、不合格、保留)';
const head = (name) => `| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | ${name} | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`;
const row = (id, step, expected) => `| ${id} | 画面：注文の一覧 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 値 | ${step} | ${expected} |  |  |  |  |  |`;
// 例 1(注文の一覧と詳細)の 6 行。TC-004 と TC-005 は、期待結果に外した項目の文を持つ。TC-006 は、承認が「する」の提案を反映した行。
const rows = [
  row('TC-001', '1. 欄に a \\| b を入れる。', '1. 出る'),
  row('TC-002', '1. 「取り消す」を押す。', '1. 注文の状態が「取り消し」になる。'),
  row('TC-003', '1. 押す。', '2. 注文の一覧に「取り消し」と出る。'),
  row('TC-004', '1. 押す。', '1. 出る 外した項目: 注文の最後の状態の名前(設計書の矛盾。指摘-4)'),
  row('TC-005', '1. 押す。', '1. 出る 外した項目: 1 回に注文できる数の上限(設計書の矛盾。指摘-2)'),
  row('TC-006', '1. 押す。', '2. 注文の一覧に「取り消し済み」と出る。'),
  row('TC-007', '1. 押す。', '1. 合計が 3,000 円になる 外した項目: 送料の名前(設計書の矛盾。指摘-7)'),
];
const IDS = rows.map((r) => r.split('|')[1].trim());
const md = (name = RESULT) => `# 結合のテストケース\n\n- テストベース: 設計書.md\n- テスト環境:\n\n${head(name)}\n${rows.join('\n')}\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n`;
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const matchMd = `# 結合の突き合わせ\n\n| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|\n| TC-001 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |\n\n${PROPOSAL}| TC-003 | 2. 注文の一覧に「取り消し」と出る。 | 2. 注文の一覧に「取り消し済み」と出る。 | docs/設計/注文.md:88 | |\n| TC-006 | 2. 注文の一覧に「取り消し」と出る。 | 2. 注文の一覧に「取り消し済み」と出る。 | docs/設計/注文.md:88 | する |\n`;
const SORT_HEAD = '# 結合の失敗の仕分け\n\n| ID | 落ちた流し | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか |\n|---|---|---|---|---|---|---|---|---|\n';
const sortMd = `${SORT_HEAD}| TC-002 | results/all-1 | コードの誤り | ボタンの名前の誤り | 操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない | なし | tests/結合-TC-002.e2e.ts:3 | tests/結合-TC-002.e2e.ts | はい |\n| TC-002 | results/all-1 | アプリの不具合 | 状態が「受付」のまま | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 2/2 | src/orders.ts:40 | なし | 不要 |\n| TC-005 | results/all-1 | 保留(テストケースの修正の提案) | 上限の文言が x \\| y と出る | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 0/2 | なし | なし | 不要 |\n| TC-007 | results/all-1 | アプリの不具合 | 合計が 2,500 円と出る | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 2/2 | src/orders/total.ts:12 | なし | 不要 |\n`;
// report.json を書く。fails の ID のテストを落ちた形にする。
const report = (ids, fails = []) => JSON.stringify({ run: { status: fails.length ? 'failed' : 'passed', startedAt: '2026-12-05T23:30:00.000Z', summary: { selected: ids.length, passed: ids.length - fails.length, failed: fails.length, flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results: ids.map((id) => ({ kind: 'test', selected: true, file: `tests/結合-${id}.e2e.ts`, status: fails.includes(id) ? 'failed' : 'passed' })) } });
const pkg = JSON.stringify({ devDependencies: { e2e: '1.2.3' } });
// e2e のフォルダを 1 つ作る。files の値が null のファイルは書かない。
const setup = (name, files, fails = ['TC-002', 'TC-005', 'TC-007']) => {
  const d = path.join(tmp, name);
  const all = {
    'テストケース/テストケース-結合.md': md(),
    '突き合わせ-結合.md': matchMd,
    '仕分け-結合.md': sortMd,
    'results/all-1/report.json': report(IDS, fails),
    'results/all-2/report.json': report(IDS, fails),
    ...Object.fromEntries(IDS.map((id) => [`results/single/結合-${id}/report.json`, report([id], fails.filter((x) => x === id))])),
    'package.json': pkg,
    ...files,
  };
  for (const [p, s] of Object.entries(all)) {
    if (s === null) continue;
    fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    fs.writeFileSync(path.join(d, p), s);
  }
  return d;
};
const tail = '## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n';

try {
  // 正常: 既に -2 があるので -3 に書き、結果の 5 列だけを埋める。
  let d = setup('ok', { 'テストケース/テストケース-結合-2.md': '前の回\n' });
  let r = run(d, '結合');
  const outPath = path.join(d, 'テストケース', 'テストケース-結合-3.md');
  check('正常は終了コード 0', r.status === 0, `終了コード ${r.status}: ${r.stdout}`);
  check('1 行目に書いた相対パスを出す', r.stdout.split('\n')[0] === 'テストケース/テストケース-結合-3.md', r.stdout.split('\n')[0]);
  const got = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
  check('すべての流しで合格し、提案も外した項目もない行は合格', got.includes('| 1. 出る | 合格 | 期待結果のとおり | 2026-12-05 | AI(e2e 1.2.3) | `results/all-2/report.json` |'), '合格の行がない');
  check('落ちて、仕分けの最後の行がアプリの不具合の行は、不合格(アプリの不具合の候補)', got.includes('| 不合格(アプリの不具合の候補) | 状態が「受付」のまま(src/orders.ts:40) | 2026-12-05 | AI(e2e 1.2.3) | アプリの不具合の候補(仕分け-結合.md)。`results/all-1/report.json` |'), '不合格の行がない');
  check('承認が空の提案を持つ行は、保留(テストケースの修正の提案がある)', got.includes('| TC-003 |') && /\| TC-003 \|[^\n]*\| 保留\(テストケースの修正の提案がある\) \| 期待結果のとおり \|[^\n]*\| テストケースの修正の提案\(突き合わせ-結合\.md の表「テストケースの修正の提案」\)。`results\/all-2\/report\.json` \|/.test(got), '提案の保留の行がない');
  check('外した項目の文を持つ行は、合格した行も保留(設計書への質問がある)', /\| TC-004 \|[^\n]*\| 保留\(設計書への質問がある\) \| 期待結果のとおり \|[^\n]*\| 設計書への質問\(指摘-4\)。`results\/all-2\/report\.json` \|/.test(got), '質問の保留の行がない');
  check('提案の保留と外した項目の両方を持つ行は、2 つの理由の保留', /\| TC-005 \|[^\n]*\| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \| 上限の文言が x \\\| y と出る \|/.test(got), '両方の保留の行がない');
  check('承認が「する」の提案を反映した行は、合格', /\| TC-006 \|[^\n]*\| 合格 \|/.test(got), 'TC-006 が合格でない');
  check('仕分けがアプリの不具合でも、外した項目の文を持つ行は保留にし、証跡に不具合の候補を残す', /\| TC-007 \|[^\n]*\| 保留\(設計書への質問がある\) \| 合計が 2,500 円と出る\(src\/orders\/total\.ts:12\) \|[^\n]*\| 設計書への質問\(指摘-7\)。アプリの不具合の候補\(仕分け-結合\.md\)。`results\/all-1\/report\.json` \|/.test(got), 'TC-007 が保留でない');
  check('エスケープした | のセルを元のまま写す', got.includes('| 1. 欄に a \\| b を入れる。 |'), 'エスケープした | のセルがない');
  check('表のあとの節と末尾の改行を元のまま写す', got.endsWith(tail), '表のあとが違う');
  check('テストケースの md を書き換えない', fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合.md'), 'utf8') === md(), '元の md が変わった');
  check('既にある -2 を書き換えない', fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') === '前の回\n', '-2 が変わった');

  // 正常(例 2: 図書の貸し出しと返却): 古い列の名前の md は受け付け、書く md の見出しを新しい名前にする。承認が「する」でも反映していない提案は保留にする。
  d = setup('old', { 'テストケース/テストケース-結合.md': md('結果(合格、不合格、未実施)'), '突き合わせ-結合.md': matchMd.replace('| TC-006 | 2. 注文の一覧に「取り消し」と出る。 | 2. 注文の一覧に「取り消し済み」と出る。', '| TC-006 | 1. 本の「返す」を押す。 | 1. 本の行の「返す」を押す。') });
  r = run(d, '結合');
  const old = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('古い列の名前の md は終了コード 0 で、見出しを新しい名前で書く', r.status === 0 && old.includes(`| 期待結果 | ${RESULT} |`) && !old.includes('未実施'), `終了コード ${r.status}: ${r.stdout}`);
  check('承認が「する」でも、写しの行が直す案を持たない提案は、保留', /\| TC-006 \|[^\n]*\| 保留\(テストケースの修正の提案がある\) \|/.test(old), 'TC-006 が保留でない');

  // 正常(例 3: 注文の店員か店長): TC-002 は役割ごとの 2 件のテストを持ち、店長だけが落ちる。結果は仕分けで決め、実際の結果に落ちた役割を書く。
  const reportR = (ids, fails) => JSON.stringify({ run: { status: fails.length ? 'failed' : 'passed', startedAt: '2026-12-05T23:30:00.000Z', summary: {}, errors: [], results: ids.flatMap((id) => (id === 'TC-002'
    ? ['店員', '店長'].map((role) => ({ kind: 'test', selected: true, file: 'tests/結合-TC-002.e2e.ts', titlePath: [`結合-TC-002 取り消す(${role})`], status: fails.includes(`TC-002(${role})`) ? 'failed' : 'passed' }))
    : [{ kind: 'test', selected: true, file: `tests/結合-${id}.e2e.ts`, titlePath: [`結合-${id}`], status: fails.includes(id) ? 'failed' : 'passed' }])) } });
  const roleFails = ['TC-002(店長)', 'TC-005', 'TC-007'];
  d = setup('roles', { 'results/all-1/report.json': reportR(IDS, roleFails), 'results/all-2/report.json': reportR(IDS, roleFails), 'results/single/結合-TC-002/report.json': reportR(['TC-002'], ['TC-002(店長)']) });
  r = run(d, '結合');
  const rl = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('役割ごとのテストの 1 つが落ちた行は、仕分けで結果を決め、実際の結果に落ちた役割を書く', r.status === 0 && /\| TC-002 \|[^\n]*\| 不合格\(アプリの不具合の候補\) \| 落ちた役割: 店長。/.test(rl), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('roles-pass', { 'results/all-1/report.json': reportR(IDS, ['TC-005', 'TC-007']), 'results/all-2/report.json': reportR(IDS, ['TC-005', 'TC-007']), 'results/single/結合-TC-002/report.json': reportR(['TC-002'], []) });
  r = run(d, '結合');
  const rp = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('役割ごとのテストがすべて合格した行は、合格', r.status === 0 && /\| TC-002 \|[^\n]*\| 合格 \| 期待結果のとおり \|/.test(rp), `終了コード ${r.status}: ${r.stdout}`);

  // 候補 A(例 5: 注文の店員か店長): 同じ回の仕分けの行(原因が「役割 <役割>: 」で続く行)に保留が 1 つでもあれば保留にし、原因を役割ごとに並べる。
  const P4 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const both = ['TC-002(店員)', 'TC-002(店長)', 'TC-005', 'TC-007'];
  const roleRows = (a, b) => `| TC-002 | results/all-1 | ${a} | 役割 店員: 状態が「受付」のまま | ${P4} | 2/2 | src/orders.ts:40 | なし | 不要 |\n| TC-002 | results/all-1 | ${b} | 役割 店長: 返金の欄が出ない | ${P4} | 0/2 | なし | なし | 不要 |\n`;
  const roleSetup = (name, a, b) => setup(name, { '仕分け-結合.md': sortMd + roleRows(a, b), 'results/all-1/report.json': reportR(IDS, both), 'results/all-2/report.json': reportR(IDS, both), 'results/single/結合-TC-002/report.json': reportR(['TC-002'], ['TC-002(店員)', 'TC-002(店長)']) });
  d = roleSetup('round-hold', 'アプリの不具合', '保留(テストケースの修正の提案)');
  r = run(d, '結合');
  const rh = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('同じ回の仕分けの行の 1 つが保留なら、ほかの役割がアプリの不具合でも保留にし、原因を役割ごとに並べる', r.status === 0 && /\| TC-002 \|[^\n]*\| 保留\(テストケースの修正の提案がある\) \| 落ちた役割: 店員、店長。役割 店員: 状態が「受付」のまま\(src\/orders\.ts:40\)。役割 店長: 返金の欄が出ない \|/.test(rh), `終了コード ${r.status}: ${r.stdout}`);
  // 例 6(注文の店員か店長、別の分かれ方): すべての役割がアプリの不具合なら不合格。1 つがコードの誤りのまま残れば、違反にして書かない。前の回の行(役割のない行)は含めない。
  d = roleSetup('round-bug', 'アプリの不具合', 'アプリの不具合');
  r = run(d, '結合');
  const rb = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('同じ回の仕分けの行がすべてアプリの不具合なら、不合格', r.status === 0 && /\| TC-002 \|[^\n]*\| 不合格\(アプリの不具合の候補\) \| 落ちた役割: 店員、店長。/.test(rb), `終了コード ${r.status}: ${r.stdout}`);
  d = roleSetup('round-left', 'アプリの不具合', 'コードの誤り');
  r = run(d, '結合');
  check('同じ回の仕分けの行に、コードの誤りのまま残る役割があれば、違反にする', r.status === 1 && /TC-002: results\/all-1\/report\.json で落ちたが、同じ回の仕分けの行の分類が「アプリの不具合、コードの誤り」/.test(r.stdout), r.stdout);

  // 正常(例 4: 会議室の予約の文言): 直す案が <決める値: …> を持つ提案は、承認が「する」でも写しに入れず、保留にして「直す案の値が決まっていない」と出す。
  d = setup('open', { '突き合わせ-結合.md': `${matchMd}| TC-001 | 1. 出る | 1. <決める値: 出る文言> と出る | テストケースが値を決めていない(期待結果 1)。決める値がない | する |\n` });
  r = run(d, '結合');
  const op = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('直す案が <決める値: …> の提案を持つ行は、承認が「する」でも保留にし、直す案の値が決まっていないと書く', r.status === 0 && /\| TC-001 \|[^\n]*\| 保留\(テストケースの修正の提案がある\) \| 期待結果のとおり \|[^\n]*直す案の値が決まっていない/.test(op), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 7: 流さない行): 根拠が「テストケースの手順を、この e2e の道具ではそのまま行えない」で始まり、反映していない提案を持つ行は、流した結果がなくても保留にし、実際の結果を「流していない」、証跡を突き合わせにする。
  // TC-001(注文の保存。2 つのブラウザの手順。承認が空)と TC-004(在庫の引き当て。同時に送る手順。承認が「しない」で、外した項目の文も持つ)の 2 つ。
  const NR = 'テストケースの手順を、この e2e の道具ではそのまま行えない';
  const runIds = IDS.filter((x) => x !== 'TC-001' && x !== 'TC-004');
  d = setup('notrun', {
    '突き合わせ-結合.md': `${matchMd}| TC-001 | 1. 欄に a \\| b を入れる。 | <決める値: 1 つのブラウザで行える手順> | ${NR}(別のブラウザを 2 つ持つ機能がない) | |\n| TC-004 | 1. 押す。 | 1. 1 人が押す。 | ${NR}(2 つのブラウザから同時に送れない) | しない |\n`,
    'results/all-1/report.json': report(runIds, ['TC-002', 'TC-005', 'TC-007']),
    'results/all-2/report.json': report(runIds, ['TC-002', 'TC-005', 'TC-007']),
    'results/single/結合-TC-001/report.json': null,
    'results/single/結合-TC-004/report.json': null,
  });
  r = run(d, '結合');
  const nr = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('流さない行は、流した結果がなくても保留にし、実際の結果を「流していない」、証跡を突き合わせにする', r.status === 0 && /\| TC-001 \|[^\n]*\| 保留\(テストケースの修正の提案がある\) \| 流していない\(テストケースの手順を、この e2e の道具ではそのまま行えない\) \|[^\n]*`突き合わせ-結合\.md` \|/.test(nr) && /\| TC-004 \|[^\n]*\| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \| 流していない/.test(nr), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 8: 画面の URL を決めていない行): TC-001(予約の確認の画面の仮-番号。承認が空)は流さない行にし、実際の結果を「流していない(テストケースが画面の URL を決めていない)」にする。
  // TC-004(図書の返却の、括弧のない画面。承認が「する」で写しに反映)は、流した結果で決める。
  const NU = 'テストケースが画面の URL を決めていない';
  const runIds2 = IDS.filter((x) => x !== 'TC-001');
  d = setup('notrun-url', {
    '突き合わせ-結合.md': `${matchMd}| TC-001 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: 予約の確認の画面の URL>)。 | ${NU}(仮-2)。決める値がない | |\n| TC-004 | 画面: 注文の一覧。 | 画面: 注文の一覧(/orders)。 | ${NU}(括弧のない画面)。docs/設計/注文.md:9 | する |\n`,
    'results/all-1/report.json': report(runIds2, ['TC-002', 'TC-005', 'TC-007']),
    'results/all-2/report.json': report(runIds2, ['TC-002', 'TC-005', 'TC-007']),
    'results/single/結合-TC-001/report.json': null,
  });
  r = run(d, '結合');
  const nu = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('画面の URL を決めていない提案を反映していない行は流さない行にし、反映した行は流した結果で決める', r.status === 0 && /\| TC-001 \|[^\n]*\| 保留\(テストケースの修正の提案がある\) \| 流していない\(テストケースが画面の URL を決めていない\) \|[^\n]*`突き合わせ-結合\.md` \|/.test(nu) && /\| TC-004 \|[^\n]*\| 保留\(設計書への質問がある\) \| 期待結果のとおり \|/.test(nu), `終了コード ${r.status}: ${r.stdout}`);

  // 正常(例 9: 判定が割れたまま): 判定が 1/2 のまま残った保留(テストケースの修正の提案)の行は、証跡に「判定が割れたまま」と、はいの数/人数を書く。
  d = setup('split', { '仕分け-結合.md': sortMd.replace('| 0/2 | なし |', '| 1/2 | 判定者 1: docs/設計/注文.md:30、判定者 2: docs/設計/注文.md:41、判定者 3: 数えない |') });
  r = run(d, '結合');
  const sp = fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')) ? fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') : '';
  check('判定が同数のまま残った行は、保留にして、証跡に判定が割れたままと書く', r.status === 0 && /\| TC-005 \|[^\n]*\| 保留\(テストケースの修正の提案がある、設計書への質問がある\) \|[^\n]*判定が割れたまま\(はいの数\/人数 1\/2。/.test(sp) && !/\| TC-002 \|[^\n]*判定が割れたまま/.test(sp), `終了コード ${r.status}: ${r.stdout}`);

  // 指摘あり: 落ちたのに、仕分けで不合格か保留に分かれていない行は、書かずに終了コード 1。
  d = setup('ng', { '仕分け-結合.md': `${SORT_HEAD}| TC-002 | results/all-1 | コードの誤り | ボタンの名前の誤り | 操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない | なし | tests/結合-TC-002.e2e.ts:3 | tests/結合-TC-002.e2e.ts | はい |\n` });
  r = run(d, '結合');
  check('仕分けで分かれていない落ちた行があると終了コード 1', r.status === 1, `終了コード ${r.status}`);
  check('違反の行を出す', /TC-002: results\/all-1\/report\.json で落ちたが、同じ回の仕分けの行の分類が「コードの誤り」/.test(r.stdout) && !/TC-005/.test(r.stdout), r.stdout);
  check('終了コード 1 のときは書かない', !fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')), '-2 を書いた');
  d = setup('nover', { 'package.json': JSON.stringify({ devDependencies: {} }) });
  r = run(d, '結合');
  check('e2e の版がないと終了コード 1', r.status === 1 && /e2e の版がない/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('nosingle', { 'results/single/結合-TC-003/report.json': null });
  r = run(d, '結合');
  check('1 ファイルずつの流しの report.json がないと終了コード 1', r.status === 1 && /TC-003: results\/single\/結合-TC-003\/report\.json がない/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);

  // 呼び出しの誤り: 引数がない、読むファイルがない、提案の表がない。
  r = run(d);
  check('引数がないと終了コード 2', r.status === 2 && r.stdout.startsWith('呼び出しの誤り: '), `終了コード ${r.status}: ${r.stdout}`);
  r = run(d, '../結合');
  check('工程にパスの区切りがあると終了コード 2', r.status === 2, `終了コード ${r.status}`);
  d = setup('noreport', { 'results/all-2/report.json': null });
  r = run(d, '結合');
  check('report.json がないと終了コード 2', r.status === 2 && /^呼び出しの誤り: 読めない: results\/all-2\/report\.json/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('noproposal', { '突き合わせ-結合.md': matchMd.split(PROPOSAL)[0] });
  r = run(d, '結合');
  check('表「テストケースの修正の提案」がないと終了コード 2', r.status === 2 && /見出し「テストケースの修正の提案」の下の表がない/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
  d = setup('nosort', { '仕分け-結合.md': null });
  r = run(d, '結合');
  check('仕分けがないと終了コード 2', r.status === 2 && /仕分け-結合\.md/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
