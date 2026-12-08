#!/usr/bin/env node
// check-preparation-gates.mjs のテスト。npm は、PATH の先頭に置いた偽の npm で置き換える。
// 一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-preparation-gates.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-gates-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
// 元のテストケースの md は、e2e のフォルダの外(<e2e のフォルダ>-docs/)に置き、e2e のフォルダの場所のファイルに、その絶対パスを書く。キーは「元/テストケース-<工程>.md」。
const at = (dir, p) => { const m = p.match(/^元\/(テストケース-.+\.md)$/); return m ? path.join(`${dir}-docs`, m[1]) : path.join(dir, p); };
const w = (dir, p, s) => {
  const to = at(dir, p);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, s);
  const m = p.match(/^元\/テストケース-(.+)\.md$/);
  if (m) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `テストケースの場所-${m[1]}.txt`), `${to}\n`); }
};
const SECRET = 'secret-value-123';

// 偽の npm: 引数を 1 行の JSON で記録し、引数に合わせて出力と report.json を書く。
const bin = path.join(tmp, 'bin');
const callLog = path.join(tmp, 'npm-calls.txt');
w(bin, 'npm', `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const a = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPM_LOG, JSON.stringify(a) + '\\n');
const report = (out, results) => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ run: { status: 'passed', summary: { selected: results.length, passed: results.length, failed: 0, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results } }));
};
if (a.includes('telemetry')) { console.log('Status: disabled'); process.exit(0); }
if (a.includes('doctor')) process.exit(Number(process.env.FAKE_NPM_DOCTOR || 0));
if (a[1] === 'prep:check') { report('results/prep', ['TC-001', 'TC-002'].map((id) => ({ kind: 'test', selected: true, status: 'passed', titlePath: ['[準備] 結合-' + id, '手順の最初の画面に対象のデータが出る'] }))); process.exit(0); }
const o = a.indexOf('--output');
if (o >= 0) { report(a[o + 1], ['clerk', 'manager'].map((n) => ({ kind: 'test', selected: true, status: 'passed', titlePath: [n + ' でログインする'] }))); process.exit(0); }
process.exit(1);
`);
fs.chmodSync(path.join(bin, 'npm'), 0o755);
const run = (cwd, extra, ...a) => {
  fs.rmSync(callLog, { force: true });
  return spawnSync(process.execPath, [script, ...a], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_NPM_LOG: callLog, ...extra },
  });
};
const calls = () => (fs.existsSync(callLog) ? fs.readFileSync(callLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const code = (out, name) => out.match(new RegExp(`^関門 ${name}: 終了コード (\\d)$`, 'm'))?.[1];
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const MATCH_HEAD = '| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|\n';
const UNDECIDED = '| TC-002 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「取り消し済み」と出る。 | テストケースが値を決めていない(期待結果 1)。docs/設計/注文.md:88 | |\n';
const replace = (dir, p, a, b) => w(dir, p, fs.readFileSync(at(dir, p), 'utf8').replace(a, b));

// 関門がすべて合格する e2e のフォルダを作る(例 1: 注文の一覧と詳細。呼び名「店員か店長」を 1 語として引き、役割ごとの 2 行を持つ)。
function makeOk(dir) {
  w(dir, '元/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員か店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | なし | 1. 「注文」を押す。 | 1. 「受付」と出る。 |\n| TC-002 | だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 取り消した注文が 1 件ある。 | TC-001 | なし | 1. 「取り消す」を押す。 | 1. 注文の状態の表示が変わる。 |\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 |\n|---|---|\n| 仮-1 | a |\n');
  w(dir, 'テストデータの計画-結合.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 注文 1 件 | 注文の明細、注文の順に、番号の頭が E2E-結合-TC-001- の行を消す | 画面 | oneOrder |\n| TC-002 | なし | なし | 画面 | なし |\n');
  w(dir, '突き合わせ-結合.md', `# 結合の突き合わせ\n\n${MATCH_HEAD}| TC-001 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |\n| TC-002 | 値を決めていない、不一致 | 期待結果のまま書く | 「取り消し済み」と出る | いいえ | 合う | a.ts:2 |\n\n${PROPOSAL}${UNDECIDED}`);
  w(dir, '手引き.md', '# 手引き\n\n## テスト用アカウント\n\n| 名前 | テストケースでの呼び名 | 役割 | 所属 | 使う ID | e2e の名前 | 確かめ |\n|---|---|---|---|---|---|---|\n| 店員のアカウント | 店員か店長 | 店員 | なし | TC-001、TC-002 | clerk | 通った |\n| 店長のアカウント | 店員か店長 | 店長 | なし | TC-001、TC-002 | manager | 通った |\n\n## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 注文の一覧 | `/orders` | メニューの「注文」 |\n| 注文の詳細 | /orders/:id | 注文の一覧で番号を押す |\n| 決済 | /orders/:id/pay | 詳細の「支払う」 |\n\n## データの作り方\n\n### 要るデータ\n\n| ID | 条件 | 確かめ |\n|---|---|---|\n| TC-001 | 注文が 1 件ある | 通った |\n| TC-002 | 取り消した注文が 1 件ある | 通った |\n');
  w(dir, 'results/try/report.json', JSON.stringify({ run: { status: 'passed', startedAt: '2026-12-08T01:00:00Z', summary: {}, results: [] } }));
  fs.utimesSync(path.join(dir, 'results/try/report.json'), new Date('2026-12-08T01:10:00Z'), new Date('2026-12-08T01:10:00Z'));
  w(dir, 'results/try/counts.json', JSON.stringify({ startedAt: '2026-12-08T01:00:05Z', tables: ['orders', 'order_items'], before: { orders: 3, order_items: 5 }, after: { orders: 3, order_items: 5 } }));
  w(dir, 'package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
  w(dir, 'package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w(dir, '.npmrc', 'save-exact=true\nengine-strict=true\n');
  w(dir, '.config/e2e/telemetry.json', JSON.stringify({ enabled: false }));
  w(dir, '.env.local', `E2E_USER_CLERK_PASSWORD=${SECRET}\n`);
  w(dir, 'e2e.config.ts', 'export default {};\n');
  w(dir, 'tests/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(dir, 'tests/結合-TC-001.e2e.ts', "await app.open('/orders');\n");
  w(dir, 'tests/fixtures.ts', "import { order } from '../services/order.ts';\nexport const oneOrder = order;\n");
  w(dir, 'services/order.ts', 'export const order = { id: 1 };\n');
  w(dir, '.e2e/try-files/試し-TC-002.e2e.ts', 'await page.goto(`/orders/${order.id}`);\nawait app.clearState();\nawait app.open("/login");\n');
}

try {
  // 正常: 11 個の関門がすべて 0 で、npm を決まった引数の並びで 4 回呼ぶ。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, {}, '結合');
  const names = ['pins', 'telemetry', 'doctor', 'setup', '計画と prep', '突き合わせ', 'つながり', 'アカウント', '秘密の値', '試しのファイル', 'URL で開く'];
  check('すべて合格なら 0', r0.status === 0, `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('関門 11 個ごとに終了コード 0 を出す', names.every((n) => code(r0.stdout, n) === '0') && (r0.stdout.match(/^関門 /gm) ?? []).length === 11, r0.stdout.trim());
  const want = [
    ['run', 'e2e', '--', 'telemetry'],
    ['run', 'e2e', '--', 'doctor', '--json'],
    ['run', 'e2e', '--', 'run', 'tests/auth.setup.e2e.ts', '--output', 'results/setup'],
    ['run', 'prep:check'],
  ];
  check('npm の引数の並び', JSON.stringify(calls()) === JSON.stringify(want), JSON.stringify(calls()));

  // 正常: つながりが「合わない」の行が、表「テストケースの修正の提案」に同じ ID の行を持つ。
  replace(ok, '突き合わせ-結合.md', '| 合う |', '| 合わない |');
  w(ok, '突き合わせ-結合.md', `${fs.readFileSync(path.join(ok, '突き合わせ-結合.md'), 'utf8')}| TC-002 | データ: 取り消した注文が 1 件ある。 | データ: 取り消し済みの注文が 1 件ある。 | docs/設計/注文.md:88 | |\n`);
  const rl = run(ok, {}, '結合');
  check('「合わない」と提案の行の組は、つながりも突き合わせも 0', code(rl.stdout, 'つながり') === '0' && code(rl.stdout, '突き合わせ') === '0', rl.stdout.trim());
  // 指摘あり(例 1 の続き): 承認が「する」の提案は、元の md に入れてから流し直すもので、突き合わせは 1。承認が「しない」は 0。
  const keep = fs.readFileSync(path.join(ok, '突き合わせ-結合.md'), 'utf8');
  w(ok, '突き合わせ-結合.md', keep.replace(/\| docs\/設計\/注文\.md:(\d+) \| \|\n$/, '| docs/設計/注文.md:$1 | する |\n'));
  const ra = run(ok, {}, '結合');
  check('承認が「する」の提案があると、突き合わせは 1', code(ra.stdout, '突き合わせ') === '1' && /列「承認」/.test(ra.stdout), ra.stdout.trim());
  w(ok, '突き合わせ-結合.md', keep.replace(/\| docs\/設計\/注文\.md:(\d+) \| \|\n$/, '| docs/設計/注文.md:$1 | しない |\n'));
  const rn = run(ok, {}, '結合');
  check('承認が「しない」の提案は、突き合わせは 0', code(rn.stdout, '突き合わせ') === '0', rn.stdout.trim());
  w(ok, '突き合わせ-結合.md', keep);

  // 判定が割れたまま(例 7: 注文の取り消し): つながりと不具合の候補が「割れたまま」で、根拠が「判定が割れたまま」の提案を持てば 0、持たなければ 1。
  const split = path.join(tmp, 'split');
  makeOk(split);
  replace(split, '突き合わせ-結合.md', '| いいえ | 合う |', '| 割れたまま | 割れたまま |');
  const splitBase = fs.readFileSync(path.join(split, '突き合わせ-結合.md'), 'utf8');
  w(split, '突き合わせ-結合.md', `${splitBase}| TC-002 | データ: 取り消した注文が 1 件ある。 | データ: <決める値: TC-001 の期待結果のあとの注文の状態>の注文が 1 件ある。 | 判定が割れたまま(判定者 1: 合う、判定者 2: 数えない、判定者 3: 合わない)。docs/設計/注文.md:70 | |\n`);
  const rs = run(split, {}, '結合');
  check('「割れたまま」と、根拠が「判定が割れたまま」の提案の組は、つながりも突き合わせも 0', code(rs.stdout, 'つながり') === '0' && code(rs.stdout, '突き合わせ') === '0', rs.stdout.trim());
  w(split, '突き合わせ-結合.md', splitBase);
  const rs2 = run(split, {}, '結合');
  check('根拠が「判定が割れたまま」の提案のない「割れたまま」は、つながりが 1 で、2 つの列を出す', code(rs2.stdout, 'つながり') === '1' && /TC-002: つながりが「割れたまま」で/.test(rs2.stdout) && /TC-002: 不具合の候補が「割れたまま」で/.test(rs2.stdout), rs2.stdout.trim());

  // 指摘あり: doctor が落ち、提案の行のない「合わない」があり、試しのファイルが残り、秘密の値がテストにある。
  makeOk(ok);
  replace(ok, '突き合わせ-結合.md', '| 合う |', '| 合わない |');
  replace(ok, '突き合わせ-結合.md', UNDECIDED, '');
  w(ok, 'tests/試し-TC-001.e2e.ts', '');
  w(ok, 'tests/a.e2e.ts', `const p = '${SECRET}';\n`);
  const r1 = run(ok, { FAKE_NPM_DOCTOR: '1' }, '結合');
  check('不合格があれば 1', r1.status === 1, `終了コード ${r1.status}`);
  check('doctor は 1', code(r1.stdout, 'doctor') === '1', r1.stdout.trim());
  check('提案の行のない「合わない」で、つながりは 1', code(r1.stdout, 'つながり') === '1' && /TC-002: つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない/.test(r1.stdout), r1.stdout.trim());
  check('試しのファイルは 1', code(r1.stdout, '試しのファイル') === '1', r1.stdout.trim());
  check('秘密の値は 1 で、値を出さない', code(r1.stdout, '秘密の値') === '1' && /tests\/a\.e2e\.ts: 秘密の値が 1 種類ある/.test(r1.stdout) && !r1.stdout.includes(SECRET), r1.stdout.trim());
  check('ほかの関門は 0', code(r1.stdout, 'pins') === '0' && code(r1.stdout, 'setup') === '0', r1.stdout.trim());

  // 指摘あり(例 2: 図書の貸し出しと返却): 消し方が空で、件数が前と後で違い、表の一覧にない表があり、古い種類と扱いの値を持ち、
  // 提案の承認が決まった値でなく、手引きにない呼び名と「まだ」の確かめがあり、別のテストケースの始まりの画面を途中で開き、
  // 始まりの画面のどれでもない URL と式の引数で URL を開く。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  replace(ng, 'テストデータの計画-結合.md', '注文の明細、注文の順に、番号の頭が E2E-結合-TC-001- の行を消す', '');
  w(ng, 'results/try/counts.json', JSON.stringify({ startedAt: '2026-12-07T09:00:00Z', tables: ['loans', 'books', 'members'], before: { loans: 1, books: 4, members: '2' }, after: { loans: 3, books: 4, audit_logs: 2, members: 2 } }));
  replace(ng, '突き合わせ-結合.md', '| TC-001 | 一致 | 期待結果のまま書く |', '| TC-001 | 食い違う | アプリの実際に合わせて書く |');
  w(ng, '突き合わせ-結合.md', `${fs.readFileSync(path.join(ng, '突き合わせ-結合.md'), 'utf8')}| TC-001 | 1. 「返す」を押す。 | 1. 本の行の「返す」を押す。 | docs/設計/貸し出し.md:12 | はい |\n`);
  replace(ng, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 取り消した', 'だれ: 利用者。画面: 注文の詳細(/orders/:id)。データ: 取り消した');
  replace(ng, '手引き.md', '| TC-001 | 注文が 1 件ある | 通った |', '| TC-001 | 注文が 1 件ある | まだ |');
  w(ng, 'tests/結合-TC-001.e2e.ts', "await app.open('/orders');\nawait app.open('/orders/5');\n");
  w(ng, 'prep/open.ts', "export const go = (app, id) => app.open('/books/' + id);\n");
  w(ng, 'services/pay.ts', '\nawait page.goto(`/orders/${id}/pay`);\n');
  const r4 = run(ng, {}, '結合');
  check('計画と prep は 1 で、空の消し方と件数の違いと表の一覧にない表を出す', code(r4.stdout, '計画と prep') === '1' && /列「消し方」/.test(r4.stdout) && /loans: 前 1、後 3/.test(r4.stdout) && /audit_logs: before か after にあり、表の一覧にない/.test(r4.stdout), r4.stdout.trim());
  check('計画と prep は、試しの流しの外の時刻の counts.json と、整数でない件数を出す', /startedAt「2026-12-07T09:00:00Z」が、results\/try\/report\.json の流し/.test(r4.stdout) && /members: before の件数「2」が 0 以上の整数でない/.test(r4.stdout), r4.stdout.trim());
  check('突き合わせは 1 で、古い種類と扱いと、承認の値を出す', code(r4.stdout, '突き合わせ') === '1' && /列「種類」/.test(r4.stdout) && /列「扱い」/.test(r4.stdout) && /列「承認」/.test(r4.stdout), r4.stdout.trim());
  check('アカウントは 1 で、手引きにない呼び名と「まだ」を出す', code(r4.stdout, 'アカウント') === '1' && /TC-002: 呼び名「利用者」で、列「使う ID」にこの ID を持つ行が 0 行ある/.test(r4.stdout) && /呼び名「利用者」の行がない/.test(r4.stdout) && /要るデータ TC-001: 確かめが「まだ」/.test(r4.stdout), r4.stdout.trim());
  check('URL で開くは 1 で、別のテストケースの始まりの画面と、共有の部品の呼び出しと、式の引数を出し、auth.setup.e2e.ts を除く', code(r4.stdout, 'URL で開く') === '1' && r4.stdout.includes('tests/結合-TC-001.e2e.ts:2: /orders/5(TC-001 が開いてよい URL: /orders)') && r4.stdout.includes('services/pay.ts:2: /orders/${id}/pay(テストケースの ID を持たない部品は URL を開かない)') && /prep\/open\.ts:1: '\/books\/' \+ id/.test(r4.stdout) && !/auth\.setup/.test(r4.stdout), r4.stdout.trim());

  // 指摘あり(例 3: 予約と確定): 前提条件が形に合わず提案の行もない行と、同じ e2e の名前の 2 行のアカウント。
  const acc = path.join(tmp, 'acc');
  makeOk(acc);
  replace(acc, '元/テストケース-結合.md', '\n\n## 仮に決めた点', '\n| TC-003 | 予約が 3 件ある | TC-002 | なし | 1. 押す。 | 1. 「予約」と出る。 |\n\n## 仮に決めた点');
  replace(acc, '手引き.md', '| 店員のアカウント | 店員か店長 | 店員 | なし | TC-001、TC-002 | clerk | 通った |', '| 店員のアカウント | 店員か店長 | 店員 | なし | TC-001、TC-002 | clerk | 通った |\n| 受付のアカウント | 受付係 | 受付係 | 駅前店 | なし | clerk | 通った |');
  const r9 = run(acc, {}, '結合');
  check('アカウントは 1 で、形に合わず提案の行もない前提条件と、同じ e2e の名前の 2 行を出す', code(r9.stdout, 'アカウント') === '1' && /TC-003: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない/.test(r9.stdout) && /テスト用アカウント clerk: e2e の名前が 2 行以上にあり/.test(r9.stdout), r9.stdout.trim());

  // 指摘あり(例 4: 会議室の予約): 種類「埋める」(テストケースが決めていない値をアプリから埋めた行)は違反にし、
  // 古い表「仮に決めた点ごとの扱い」の埋めた値があっても合格にしない。表「仮に決めた点ごとの扱い」がないことは違反にしない(makeOk が持たない)。
  const fill = path.join(tmp, 'fill');
  makeOk(fill);
  replace(fill, '突き合わせ-結合.md', '| TC-001 | 一致 |', '| TC-001 | 埋める |');
  replace(fill, '突き合わせ-結合.md', `\n${PROPOSAL}`, `\n## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-1 | 会議室A | src/rooms.ts:7 |\n\n${PROPOSAL}`);
  const r10 = run(fill, {}, '結合');
  check('突き合わせは 1 で、種類「埋める」を出す', code(r10.stdout, '突き合わせ') === '1' && /列「種類」/.test(r10.stdout), r10.stdout.trim());

  // 指摘あり(例 5: 在庫の引き当て): 「A か B」の呼び名で役割を 1 つに選んだ手引きと、呼び名にない役割の行。
  const pick = path.join(tmp, 'pick');
  makeOk(pick);
  replace(pick, '手引き.md', '| 店長のアカウント | 店員か店長 | 店長 | なし | TC-001、TC-002 | manager | 通った |\n', '');
  const r11 = run(pick, {}, '結合');
  check('アカウントは 1 で、役割を 1 つに選んだ「A か B」を出す', code(r11.stdout, 'アカウント') === '1' && /TC-001: 呼び名「店員か店長」で、列「役割」が「店員」の 1 行だけがある/.test(r11.stdout), r11.stdout.trim());
  replace(pick, '手引き.md', '| 店員のアカウント | 店員か店長 | 店員 | なし | TC-001、TC-002 | clerk | 通った |', '| 店員のアカウント | 店員か店長 | 店員 | なし | TC-001、TC-002 | clerk | 通った |\n| 倉庫係のアカウント | 店員か店長 | 倉庫係 | なし | TC-001、TC-002 | manager | 通った |');
  const r12 = run(pick, {}, '結合');
  check('アカウントは 1 で、呼び名にない役割の行を出す', code(r12.stdout, 'アカウント') === '1' && /TC-002: 呼び名「店員か店長」で、列「使う ID」にこの ID を持つ行が 2 行あり、列「役割」を「か」でつなぐと「店員か倉庫係」/.test(r12.stdout), r12.stdout.trim());
  check('アカウントは 1 で、呼び名の中の語でない役割を出す', /呼び名「店員か店長」の行の役割「倉庫係」が、呼び名の中の語でない/.test(r12.stdout), r12.stdout.trim());
  // 指摘あり(例 6: 注文の一覧と詳細): テストベースから決めた、呼び名にない所属の行。
  const aff = path.join(tmp, 'aff');
  makeOk(aff);
  replace(aff, '手引き.md', '| 店員のアカウント | 店員か店長 | 店員 | なし |', '| 店員のアカウント | 店員か店長 | 店員 | 北店 |');
  const r12b = run(aff, {}, '結合');
  check('アカウントは 1 で、呼び名の中の語でない所属を出す', code(r12b.stdout, 'アカウント') === '1' && /呼び名「店員か店長」の行の所属「北店」が、呼び名の中の語か「なし」でない/.test(r12b.stdout), r12b.stdout.trim());

  // 指摘あり(例 6: 図書の返却): 前提条件の「画面:」の仮-番号の行が、画面の URL の提案を持たない(関門 6 の undecided)。値を決めていない行の提案を消すと、それも出す。
  const scr = path.join(tmp, 'scr');
  makeOk(scr);
  replace(scr, '元/テストケース-結合.md', '画面: 注文の一覧(/orders)。', '画面: 注文の一覧(仮-1)。');
  replace(scr, '突き合わせ-結合.md', UNDECIDED, '');
  const r13 = run(scr, {}, '結合');
  check('突き合わせは 1 で、画面の仮-番号を種類「一致」で持つ行と、画面の URL と値の提案のない行を出す', code(r13.stdout, '突き合わせ') === '1' && /TC-001: 列「前提条件の「画面:」」に、テストケースが決めていない値か画面の URL があり/.test(r13.stdout) && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(r13.stdout) && /TC-002: テストケースが値を決めていない行で/.test(r13.stdout), r13.stdout.trim());
  replace(scr, '突き合わせ-結合.md', '| TC-001 | 一致 |', '| TC-001 | 値を決めていない |');
  w(scr, '突き合わせ-結合.md', `${fs.readFileSync(path.join(scr, '突き合わせ-結合.md'), 'utf8')}| TC-001 | 画面: 注文の一覧(仮-1)。 | 画面: 注文の一覧(/orders)。 | テストケースが画面の URL を決めていない(仮-1)。docs/設計/注文.md:3 | |\n${UNDECIDED}`);
  w(scr, 'tests/結合-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r14 = run(scr, {}, '結合');
  check('画面の仮-番号の行が提案を持ち、URL を開かないなら、突き合わせと URL で開くは 0', code(r14.stdout, '突き合わせ') === '0' && code(r14.stdout, 'URL で開く') === '0', r14.stdout.trim());
  // 指摘あり(例 6 の続き): 画面の仮-番号の TC-001 が、試しのテストのファイルを持つ。
  w(scr, '.e2e/try-files/試し-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r14b = run(scr, {}, '結合');
  check('突き合わせは 1 で、画面の URL を決めていない行の試しのテストのファイルを出す', code(r14b.stdout, '突き合わせ') === '1' && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル \.e2e\/try-files\/試し-TC-001\.e2e\.ts がある/.test(r14b.stdout) && !/TC-002: 前提条件の「画面:」の URL を/.test(r14b.stdout), r14b.stdout.trim());
  fs.rmSync(path.join(scr, '.e2e/try-files/試し-TC-001.e2e.ts'));

  // 指摘あり(例 7: 注文の一覧): 括弧のない画面の行が、画面の URL の提案を持たない(関門 6)。
  const bare = path.join(tmp, 'bare');
  makeOk(bare);
  replace(bare, '元/テストケース-結合.md', '画面: 注文の一覧(/orders)。', '画面: 注文の一覧。');
  w(bare, 'tests/結合-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r15 = run(bare, {}, '結合');
  check('突き合わせは 1 で、括弧のない画面の行の、画面の URL の提案の抜けを出す', code(r15.stdout, '突き合わせ') === '1' && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(r15.stdout) && code(r15.stdout, 'URL で開く') === '0', r15.stdout.trim());

  // undecidedRows の写しが、隣のフォルダの setting-up-e2e-testing の check-e2e-setup.mjs と同じかを比べる。
  const here = path.dirname(fileURLToPath(import.meta.url));
  const second = path.join(here, '..', '..', '..', 'setting-up-e2e-testing', 'scripts', 'check-e2e-setup.mjs');
  const part = (file) => {
    const s = fs.readFileSync(file, 'utf8').split('\n');
    const a = s.findIndex((l) => l.startsWith('// ── 値と画面の URL を決めていない行の確かめ。'));
    const b = s.findIndex((l) => l.startsWith('// ── 値と画面の URL を決めていない行の確かめ、ここまで'));
    return a < 0 || b < 0 ? null : s.slice(a, b + 1).join('\n');
  };
  if (fs.existsSync(second)) { const x = part(second); check('check-preparation-gates.mjs の undecidedRows が、2 本目の check-e2e-setup.mjs と同じ', x !== null && part(script) === x, `2 本目 ${x?.length} 文字、写し ${part(script)?.length} 文字`); }
  else console.log('比べない: 2 本目の check-e2e-setup.mjs が隣のフォルダにない');

  // counts.json がないときは、読むファイルがないの 2 でなく、不合格の 1 にする。
  fs.rmSync(path.join(ng, 'results/try/counts.json'));
  const r5 = run(ng, {}, '結合');
  check('counts.json がないと、計画と prep は 1', code(r5.stdout, '計画と prep') === '1' && /results\/try\/counts\.json: 読めないか、JSON でない/.test(r5.stdout), r5.stdout.trim());

  // 呼び出しの誤り: 工程がない。読むファイルがない(手引き.md、表「テストケースの修正の提案」)。
  const r2 = run(ok, {});
  check('工程がないと 2', r2.status === 2 && r2.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r2.status}`);
  const miss = path.join(tmp, 'miss');
  makeOk(miss);
  fs.rmSync(path.join(miss, '手引き.md'));
  const r3 = run(miss, {}, '結合');
  const first = r3.stdout.split('\n')[0];
  check('手引きがないと 2 で、1 行目に理由', r3.status === 2 && first.includes('アカウント') && first.includes('手引き.md'), `終了コード ${r3.status}、1 行目 ${first}`);
  check('読めない関門だけが 2', code(r3.stdout, 'アカウント') === '2' && code(r3.stdout, 'URL で開く') === '2' && code(r3.stdout, 'pins') === '0', r3.stdout.trim());
  makeOk(miss);
  replace(miss, '突き合わせ-結合.md', PROPOSAL, '');
  const r6 = run(miss, {}, '結合');
  check('表「テストケースの修正の提案」がないと、突き合わせは 2', code(r6.stdout, '突き合わせ') === '2' && /見出し「テストケースの修正の提案」の下の表がない/.test(r6.stdout), r6.stdout.trim());
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
