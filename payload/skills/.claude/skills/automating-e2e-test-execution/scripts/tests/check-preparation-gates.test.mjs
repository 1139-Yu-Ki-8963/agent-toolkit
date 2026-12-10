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
if (a[1] === 'prep:check') { report('results/prep', (process.env.FAKE_PREP_IDS ?? 'TC-001,TC-002').split(',').filter(Boolean).map((id) => ({ kind: 'test', selected: true, status: 'passed', titlePath: ['[準備] 結合-' + id, '手順の最初の画面に対象のデータが出る'] }))); process.exit(0); }
const o = a.indexOf('--output');
if (o >= 0) { report(a[o + 1], (process.env.FAKE_LOGINS ?? 'clerk,manager').split(',').filter(Boolean).map((n) => ({ kind: 'test', selected: true, status: 'passed', titlePath: [n + ' でログインする'] }))); process.exit(0); }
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
const code = (out, name) => out.match(new RegExp(`^準備の検査 ${name}: 終了コード (\\d)$`, 'm'))?.[1];
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const MATCH_HEAD = '| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|\n';
const UNDECIDED = '| TC-002 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「取り消し済み」と出る。 | テストケースが値を決めていない(期待結果 1)。docs/設計/注文.md:88 | |\n';
// 件数の確かめ(準備の検査 5)が読む、listTables の問い合わせの文。
const QUERY = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'";
const replace = (dir, p, a, b) => w(dir, p, fs.readFileSync(at(dir, p), 'utf8').replace(a, b));
// 準備情報.json の、このスクリプトが読む欄(ログイン.urls、アカウント.accounts と usages、データ.counting と cleanupRows と requiredData)を作る。
const EV = [{ source: { file: 'src/app.ts', line: 1 } }];
const val = (value) => ({ value, evidence: EV });
const varOf = (e) => `E2E_USER_${e.toUpperCase().replaceAll('-', '_')}_PASSWORD`;
const account = (e2eName, role, team = 'なし') => ({ id: e2eName, name: `${role}のアカウント`, e2eName, kind: 'テスト専用の利用者', use: '使う', role, team, username: `e2e-${e2eName}`, passwordVar: varOf(e2eName), howCreated: 'e2e の seed で足す', howToAdd: 'アプリの管理の API の「利用者を足す」', status: 'できている', evidence: EV });
const usage = (caseName, e2eName, role, team = 'なし', caseIds = ['TC-001', 'TC-002']) => ({ id: `${e2eName}-${role}`, name: `${role}のアカウント`, caseName, e2eName, role, team, username: `e2e-${e2eName}`, passwordVar: varOf(e2eName), howCreated: 'e2e の seed で足す', caseIds, status: 'できている', evidence: EV });
const INFO_OK = () => ({
  meta: { title: '注文の管理 E2E テスト準備情報', subtitle: 'テスト用の環境、アカウント、画面、データ、実行の方法', app: '注文の管理', sources: ['docs/テストケース/注文.md'] },
  categories: {
    ログイン: { urls: { loginUrl: val('/login'), homeUrl: val('/orders') } },
    アカウント: { accounts: [account('clerk', '店員'), account('manager', '店長')], usages: [usage('店員か店長', 'clerk', '店員'), usage('店員か店長', 'manager', '店長')] },
    データ: {
      counting: { listQuery: val(QUERY), dbFile: val('なし') },
      cleanupRows: [{ id: 'sessions', name: 'sessions', value: 'ユーザー名の頭が e2e- の行', evidence: EV }],
      requiredData: [
        { id: 'one-order', name: '注文が 1 件ある', caseIds: ['TC-001'], status: 'できている', evidence: EV },
        { id: 'cancelled-order', name: '取り消した注文が 1 件ある', caseIds: ['TC-002'], status: 'できている', evidence: EV },
      ],
    },
  },
});
// 準備情報.json のカテゴリーを、関数 f で書き換える。アカウント.passwordFile がパスを持つときは、e2e.config.ts を、準備のファイルの雛形のとおり、
// そのパスの文字列と process.loadEnvFile の 2 つの呼び出しを持つ形にする(準備の検査 8 が、同じパスを読むかを見るため)。
const configFor = (pf) => (pf && pf !== 'ない' ? `process.loadEnvFile('.env.local');\nprocess.loadEnvFile(${JSON.stringify(pf)});\nexport default {};\n` : "process.loadEnvFile('.env.local');\nexport default {};\n");
const info = (dir, f) => { const p = path.join(dir, '準備情報.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); f(j.categories); fs.writeFileSync(p, JSON.stringify(j, null, 2)); fs.writeFileSync(path.join(dir, 'e2e.config.ts'), configFor(j.categories.アカウント?.passwordFile?.value)); };

// 準備の検査がすべて合格する e2e のフォルダを作る(例 1: 注文の一覧と詳細。呼び名「店員か店長」を 1 語として引き、役割ごとの 2 行を持つ)。
function makeOk(dir) {
  w(dir, '元/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員か店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | なし | 1. 「注文」を押す。 | 1. 「受付」と出る。 |\n| TC-002 | だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 取り消した注文が 1 件ある。 | TC-001 | なし | 1. 「取り消す」を押す。 | 1. 注文の状態の表示が変わる。 |\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 |\n|---|---|\n| 仮-1 | a |\n');
  w(dir, 'テストデータの計画-結合.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 注文 1 件 | 注文の明細、注文の順に、番号の頭が E2E-結合-TC-001- の行を消す | 画面 | oneOrder |\n| TC-002 | なし | なし | 画面 | なし |\n');
  w(dir, '突き合わせ-結合.md', `# 結合の突き合わせ\n\n${MATCH_HEAD}| TC-001 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |\n| TC-002 | 値を決めていない、不一致 | 期待結果のまま書く | 「取り消し済み」と出る | いいえ | 合う | a.ts:2 |\n\n${PROPOSAL}${UNDECIDED}`);
  w(dir, '準備情報.json', JSON.stringify(INFO_OK(), null, 2));
  w(dir, 'results/try/report.json', JSON.stringify({ run: { status: 'passed', startedAt: '2026-12-08T01:00:00Z', summary: {}, results: [] } }));
  fs.utimesSync(path.join(dir, 'results/try/report.json'), new Date('2026-12-08T01:10:00Z'), new Date('2026-12-08T01:10:00Z'));
  w(dir, 'results/try/counts.json', JSON.stringify({ startedAt: '2026-12-08T01:00:05Z', tables: ['orders', 'order_items', 'sessions'], listQuery: QUERY, before: { orders: 3, order_items: 5, sessions: 0 }, after: { orders: 3, order_items: 5, sessions: 0 }, removed: { sessions: 2 } }));
  w(dir, 'package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
  w(dir, 'package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w(dir, '.npmrc', 'save-exact=true\nengine-strict=true\n');
  w(dir, '.config/e2e/telemetry.json', JSON.stringify({ enabled: false }));
  w(dir, '.env.local', `E2E_USER_CLERK_PASSWORD=${SECRET}\nE2E_USER_MANAGER_PASSWORD=${SECRET}-m\n`);
  w(dir, 'e2e.config.ts', 'export default {};\n');
  w(dir, 'tests/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(dir, 'tests/結合-TC-001.e2e.ts', "await app.open('/orders');\n");
  w(dir, 'tests/fixtures.ts', "import { order } from '../services/order.ts';\nexport const oneOrder = order;\n");
  w(dir, 'services/order.ts', `export const order = { id: 1 };\nexport const LIST_TABLES_QUERY = \`${QUERY}\`;\n`);
  w(dir, '.e2e/try-files/試し-TC-002.e2e.ts', 'await page.goto(`/orders/${order.id}`);\nawait app.clearState();\nawait app.open("/login");\n');
}

try {
  // 正常: 11 個の準備の検査がすべて 0 で、npm を決まった引数の並びで 4 回呼ぶ。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, {}, '結合');
  const names = ['pins', 'telemetry', 'doctor', 'setup', '計画と prep', '突き合わせ', 'つながり', 'アカウント', '秘密の値', '試しのファイル', 'URL で開く'];
  check('すべて合格なら 0', r0.status === 0, `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('準備の検査 11 個ごとに終了コード 0 を出す', names.every((n) => code(r0.stdout, n) === '0') && (r0.stdout.match(/^準備の検査 /gm) ?? []).length === 11, r0.stdout.trim());
  const want = [
    ['run', 'e2e', '--', 'telemetry'],
    ['run', 'e2e', '--', 'doctor', '--json'],
    ['run', 'e2e', '--', 'run', 'tests/auth.setup.e2e.ts', '--output', 'results/setup'],
    ['run', 'prep:check'],
  ];
  check('npm の引数の並び', JSON.stringify(calls()) === JSON.stringify(want), JSON.stringify(calls()));

  // 正常(例 1 の続き): 「だれ:」の括弧の中の「、」は呼び名を分けない(setting-up-e2e-testing の whoNames の写しで分ける)。
  const paren = path.join(tmp, 'paren');
  makeOk(paren);
  replace(paren, '元/テストケース-結合.md', /だれ: 店員か店長。/g, 'だれ: 店員(北店の担当、レジを持つ)。');
  info(paren, (c) => { c.アカウント.usages = [usage('店員(北店の担当、レジを持つ)', 'clerk', '店員')]; });
  const rp = run(paren, {}, '結合');
  check('括弧の中に「、」を持つ呼び名は、アカウントが 0', code(rp.stdout, 'アカウント') === '0', rp.stdout.trim());
  // 正常(例 2: 図書の貸し出しと返却の形に寄せた、アドレス欄から始める行): 「画面: なし(外部: …)」の行は、手順の「」でテストケースが決めた URL を開いてよい。
  const ext = path.join(tmp, 'external');
  makeOk(ext);
  replace(ext, '元/テストケース-結合.md', '画面: 注文の一覧(/orders)。', '画面: なし(外部: ブラウザのアドレス欄)。');
  replace(ext, '元/テストケース-結合.md', '| 1. 「注文」を押す。 |', '| 1. ブラウザのアドレス欄に「/orders」を入れて開く。 |');
  const re2 = run(ext, {}, '結合');
  check('「画面: なし(外部: …)」の行がテストケースの決めた URL を開くと、URL で開くが 0', code(re2.stdout, 'URL で開く') === '0', re2.stdout.trim());
  // 指摘あり(例 1 の続き): 「データ:」が仮-番号を持つ行(テストケースがデータを決めていない行)の試しのテストのファイルは、突き合わせの違反にする。
  const tempData = path.join(tmp, 'temp-data');
  makeOk(tempData);
  replace(tempData, '元/テストケース-結合.md', 'データ: 取り消した注文が 1 件ある。', 'データ: 取り消した注文が 仮-1 件ある。');
  const rt = run(tempData, {}, '結合');
  check('「データ:」が仮-番号を持つ行に試しのテストのファイルがあると、突き合わせが 1', code(rt.stdout, '突き合わせ') === '1' && /TC-002: 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行/.test(rt.stdout), rt.stdout.trim());

  // 正常: つながりが「合わない」の行が、表「テストケースの修正の提案」に同じ ID の行を持つ。
  replace(ok, '突き合わせ-結合.md', '| 合う |', '| 合わない |');
  w(ok, '突き合わせ-結合.md', `${fs.readFileSync(path.join(ok, '突き合わせ-結合.md'), 'utf8')}| TC-002 | データ: 取り消した注文が 1 件ある。 | データ: 取り消し済みの注文が 1 件ある。 | docs/設計/注文.md:88 | |\n`);
  const rl = run(ok, {}, '結合');
  check('「合わない」と提案の行の組は、つながりも突き合わせも 0', code(rl.stdout, 'つながり') === '0' && code(rl.stdout, '突き合わせ') === '0', rl.stdout.trim());
  // 指摘あり(例 1 の続き): 承認が「する」の提案は、元の md に入れてから実行し直すもので、突き合わせは 1。承認が「しない」は 0。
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
  check('ほかの準備の検査は 0', code(r1.stdout, 'pins') === '0' && code(r1.stdout, 'setup') === '0', r1.stdout.trim());

  // 指摘あり(例 2: 図書の貸し出しと返却): 消し方が空で、件数が前と後で違い、表の一覧にない表があり、古い種類と扱いの値を持ち、
  // 提案の承認が決まった値でなく、準備情報にない呼び名と状態「まだ」の行があり、別のテストケースの始まりの画面を途中で開き、
  // 始まりの画面のどれでもない URL と式の引数で URL を開く。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  replace(ng, 'テストデータの計画-結合.md', '注文の明細、注文の順に、番号の頭が E2E-結合-TC-001- の行を消す', '');
  w(ng, 'results/try/counts.json', JSON.stringify({ startedAt: '2026-12-07T09:00:00Z', tables: ['loans', 'books', 'members'], before: { loans: 1, books: 4, members: '2' }, after: { loans: 3, books: 4, audit_logs: 2, members: 2 } }));
  replace(ng, '突き合わせ-結合.md', '| TC-001 | 一致 | 期待結果のまま書く |', '| TC-001 | 食い違う | アプリの実際に合わせて書く |');
  w(ng, '突き合わせ-結合.md', `${fs.readFileSync(path.join(ng, '突き合わせ-結合.md'), 'utf8')}| TC-001 | 1. 「返す」を押す。 | 1. 本の行の「返す」を押す。 | docs/設計/貸し出し.md:12 | はい |\n`);
  replace(ng, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 取り消した', 'だれ: 利用者。画面: 注文の詳細(/orders/:id)。データ: 取り消した');
  info(ng, (c) => { c.データ.requiredData[0].status = 'まだ'; });
  w(ng, 'tests/結合-TC-001.e2e.ts', "await app.open('/orders');\nawait app.open('/orders/5');\n");
  w(ng, 'prep/open.ts', "export const go = (app, id) => app.open('/books/' + id);\n");
  w(ng, 'services/pay.ts', '\nawait page.goto(`/orders/${id}/pay`);\n');
  const r4 = run(ng, {}, '結合');
  check('計画と prep は 1 で、空の消し方と件数の違いと表の一覧にない表を出す', code(r4.stdout, '計画と prep') === '1' && /列「消し方」/.test(r4.stdout) && /loans: 前 1、後 3/.test(r4.stdout) && /audit_logs: before か after にあり、表の一覧にない/.test(r4.stdout), r4.stdout.trim());
  check('計画と prep は、試しの実行の外の時刻の counts.json と、整数でない件数を出す', /startedAt「2026-12-07T09:00:00Z」が、results\/try\/report\.json の実行/.test(r4.stdout) && /members: before の件数「2」が 0 以上の整数でない/.test(r4.stdout), r4.stdout.trim());
  check('突き合わせは 1 で、古い種類と扱いと、承認の値を出す', code(r4.stdout, '突き合わせ') === '1' && /列「種類」/.test(r4.stdout) && /列「扱い」/.test(r4.stdout) && /列「承認」/.test(r4.stdout), r4.stdout.trim());
  check('アカウントは 1 で、準備情報にない呼び名と状態「まだ」を出す', code(r4.stdout, 'アカウント') === '1' && /TC-002: 呼び名「利用者」で、欄 caseIds にこの ID を持つ アカウント\.usages の行が 0 行ある/.test(r4.stdout) && /呼び名\(アカウント\.usages\)「利用者」の行がない/.test(r4.stdout) && /データ\.requiredData TC-001: 状態が「まだ」/.test(r4.stdout), r4.stdout.trim());
  check('URL で開くは 1 で、別のテストケースの始まりの画面と、共有の部品の呼び出しと、式の引数を出し、準備情報のログインの画面だけを開く auth.setup.e2e.ts は出さない', code(r4.stdout, 'URL で開く') === '1' && r4.stdout.includes('tests/結合-TC-001.e2e.ts:2: /orders/5(TC-001 が開いてよい URL: /orders)') && r4.stdout.includes('services/pay.ts:2: /orders/${id}/pay(テストケースの ID を持たない部品は URL を開かない)') && /prep\/open\.ts:1: '\/books\/' \+ id/.test(r4.stdout) && !/auth\.setup/.test(r4.stdout), r4.stdout.trim());

  // 指摘あり(例 3: 予約と確定): 前提条件が形に合わず提案の行もない行と、同じ e2e の名前の 2 行のアカウント。
  const acc = path.join(tmp, 'acc');
  makeOk(acc);
  replace(acc, '元/テストケース-結合.md', '\n\n## 仮に決めた点', '\n| TC-003 | 予約が 3 件ある | TC-002 | なし | 1. 押す。 | 1. 「予約」と出る。 |\n\n## 仮に決めた点');
  info(acc, (c) => { c.アカウント.usages.push(usage('受付係', 'clerk', '受付係', '駅前店', [])); });
  const r9 = run(acc, {}, '結合');
  check('アカウントは 1 で、形に合わず提案の行もない前提条件と、同じ e2e の名前の 2 行を出す', code(r9.stdout, 'アカウント') === '1' && /TC-003: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない/.test(r9.stdout) && /アカウント\.usages clerk: e2e の名前が 2 行以上にあり/.test(r9.stdout), r9.stdout.trim());
  // 指摘あり(例 3 の続き): アカウント.accounts の欄の抜けと、決まりと違うパスワードの変数と、accounts にない e2e の名前の usages の行。
  info(acc, (c) => { c.アカウント.accounts[0].howToAdd = ''; c.アカウント.accounts[1].passwordVar = 'MANAGER_PASSWORD'; c.アカウント.usages.push(usage('受付係', 'desk', '受付係', 'なし', [])); });
  const r9b = run(acc, {}, '結合');
  check('アカウントは 1 で、accounts の空の欄と、決まりと違う変数の名前と、accounts にない e2e の名前を出す', code(r9b.stdout, 'アカウント') === '1' && /アカウント\.accounts clerk: 欄 howToAdd が空か「<…>」のまま/.test(r9b.stdout) && /アカウント\.accounts manager: パスワードの変数が「MANAGER_PASSWORD」で、E2E_USER_MANAGER_PASSWORD でない/.test(r9b.stdout) && /アカウント\.usages desk: e2e の名前が、アカウント\.accounts にない/.test(r9b.stdout), r9b.stdout.trim());

  // 指摘あり(例 3 の続き): kind が「テスト専用の利用者」で、ユーザー名が e2e- で始まらない行と、作り方がテスト専用の利用者を足す作り方でない行。
  const only = path.join(tmp, 'only');
  makeOk(only);
  info(only, (c) => { c.アカウント.accounts[0].username = 'shop-clerk'; c.アカウント.accounts[1].howCreated = 'seed にある'; });
  const r9c = run(only, {}, '結合');
  check('アカウントは 1 で、e2e- で始まらないテスト専用の利用者と、作り方がテスト専用の利用者を足す作り方でない行を出す', code(r9c.stdout, 'アカウント') === '1' && /clerk: kind が「テスト専用の利用者」で、ユーザー名が e2e- で始まらない/.test(r9c.stdout) && /manager: kind が「テスト専用の利用者」で、作り方が/.test(r9c.stdout), r9c.stdout);
  // 指摘あり(例 3 の続き): kind と use の値が決まりの字でない行と、パスワードのファイルが「ない」のに use が「使う」の既にある利用者。
  makeOk(only);
  info(only, (c) => {
    c.アカウント.accounts[0].kind = '事前準備';
    c.アカウント.accounts[1].use = '使わない';
    c.アカウント.passwordFile = val('ない');
    c.アカウント.accounts.push({ ...account('admin', '管理者'), kind: '既にある利用者', username: 'admin', howCreated: '既にある(README.md の「テスト用のアカウント」の表)' });
  });
  const r9d = run(only, { FAKE_LOGINS: 'clerk,manager,admin' }, '結合');
  check('アカウントは 1 で、決まりの字でない kind と use と、パスワードのファイルのない「使う」の既にある利用者を出す', code(r9d.stdout, 'アカウント') === '1' && /clerk: 欄 kind が「事前準備」で/.test(r9d.stdout) && /manager: 欄 use が「使わない」で/.test(r9d.stdout) && /admin: パスワードのファイルから読む行\(既にある利用者か、作り方がユーザーが足したの行\)で use が「使う」なのに、アカウント\.passwordFile が「ない」/.test(r9d.stdout) && !/アカウント\.facts に/.test(r9d.stdout), r9d.stdout);

  // 正常(例 8: 注文の一覧と詳細。既にある利用者): パスワードのファイルを絶対のパスで渡した、e2e- でない既にある利用者の「使う」の行は、
  // テスト専用の環境だと書く文書の引用がなくても、アカウントも秘密の値も 0。パスワードのファイルは node:util の parseEnv で読み、注記の行と引用符を外す。
  const PW = 'Sentinel-PW-9f3a';
  const admin = (use) => ({ ...account('admin', '管理者'), kind: '既にある利用者', use, username: 'admin', howCreated: '既にある(README.md の「テスト用のアカウント」の表)', howToAdd: 'パスワードのファイルに E2E_USER_ADMIN_PASSWORD を置く', status: use === '使う' ? 'できている' : 'まだ' });
  const home = path.join(tmp, 'home');
  const pwFile = path.join(tmp, 'secrets', 'shop-e2e.txt');
  const ex = path.join(tmp, 'exist-abs');
  makeOk(ex);
  fs.mkdirSync(path.dirname(pwFile), { recursive: true });
  fs.writeFileSync(pwFile, `# テスト用の環境の管理者\nE2E_USER_ADMIN_PASSWORD="${PW}" # 管理者\n`);
  info(ex, (c) => { c.アカウント.accounts.push(admin('使う')); c.アカウント.passwordFile = val(pwFile); });
  const rx = run(ex, { FAKE_LOGINS: 'clerk,manager,admin', HOME: home }, '結合');
  check('既にある利用者の「使う」の行(パスワードのファイルは絶対のパスで、引用符と注記を持つ。文書の引用はない)は、すべて 0', rx.status === 0 && code(rx.stdout, 'アカウント') === '0' && code(rx.stdout, '秘密の値') === '0' && !rx.stdout.includes(PW), rx.stdout.trim().replaceAll(PW, '<見張りの値>'));
  // 指摘あり: パスワードのファイルの値が、テストのファイルと、テストの題名にある。題名は、ほかのパスワード(.env.local の値)も持つ。値も当たった字も出さない。
  w(ex, 'tests/leak.e2e.ts', `test('${PW} と ${SECRET} でログインする', async () => {});\n`);
  const ry = run(ex, { FAKE_LOGINS: 'clerk,manager,admin', HOME: home }, '結合');
  const outY = `${ry.stdout}${ry.stderr}`;
  check('パスワードのファイルの値の漏れは、秘密の値が 1 で、ファイルの名前と、場所の種類と変数の名前だけを出し、どの値も当たった字も出さない', code(ry.stdout, '秘密の値') === '1' && ry.stdout.includes('tests/leak.e2e.ts: 秘密の値が 2 種類ある') && ry.stdout.includes('パスワードの変数 E2E_USER_ADMIN_PASSWORD の値が、tests/leak.e2e.ts:1 のテストの題名 に含まれる') && ry.stdout.includes('パスワードの変数 E2E_USER_CLERK_PASSWORD の値が、tests/leak.e2e.ts:1 のテストの題名 に含まれる') && !outY.includes(PW) && !outY.includes(SECRET) && !outY.includes('でログインする'), outY.trim().replaceAll(PW, '<見張りの値>').replaceAll(SECRET, '<見張りの値 2>'));
  // 指摘あり(例 8 の続き): アカウント.passwordFile が相対のパスか頭の ~/ のときは、秘密の値が 2 で、check-password-file.mjs が出す path を書くことを出す。
  for (const [label, value] of [['相対のパス', 'secrets/shop-e2e.txt'], ['頭の ~/', '~/shop-e2e.txt']]) {
    const rel = path.join(tmp, `exist-${label === '相対のパス' ? 'rel' : 'home'}`);
    makeOk(rel);
    info(rel, (c) => { c.アカウント.accounts.push(admin('使う')); c.アカウント.passwordFile = val(value); });
    const rr = run(rel, { FAKE_LOGINS: 'clerk,manager,admin', HOME: home }, '結合');
    check(`アカウント.passwordFile が${label}のときは、秘密の値が 2 で、「ない」でも絶対のパスでもないことを出す`, code(rr.stdout, '秘密の値') === '2' && rr.stdout.includes('準備情報の アカウント.passwordFile が「ない」でも絶対のパスでもない(check-password-file.mjs が出す path を書く)'), rr.stdout.trim());
  }
  // 指摘あり(例 8 の続き): e2e.config.ts が、アカウント.passwordFile のパスを読まないか、「ない」なのにほかのファイルを読むときは、アカウントが 1。
  fs.writeFileSync(path.join(ex, 'e2e.config.ts'), "process.loadEnvFile('.env.local');\nexport default {};\n");
  const rcf = run(ex, { FAKE_LOGINS: 'clerk,manager,admin', HOME: home }, '結合');
  check('e2e.config.ts がパスワードのファイルのパスを読まないと、アカウントが 1', code(rcf.stdout, 'アカウント') === '1' && rcf.stdout.includes(`e2e.config.ts が、アカウント.passwordFile のパス「${pwFile}」を、文字列のリテラルと process.loadEnvFile で読まない`), rcf.stdout.trim());
  const cfg = path.join(tmp, 'cfg-none');
  makeOk(cfg);
  fs.writeFileSync(path.join(cfg, 'e2e.config.ts'), "process.loadEnvFile('.env.local');\nprocess.loadEnvFile('/x/pw.txt');\nexport default {};\n");
  const rcn = run(cfg, {}, '結合');
  check('アカウント.passwordFile がないのに e2e.config.ts がほかのファイルを読むと、アカウントが 1', code(rcn.stdout, 'アカウント') === '1' && rcn.stdout.includes('e2e.config.ts が、アカウント.passwordFile が「ない」なのに'), rcn.stdout.trim());
  fs.rmSync(path.join(cfg, 'e2e.config.ts'));
  const rcm = run(cfg, {}, '結合');
  check('e2e.config.ts がないと、アカウントが 1', code(rcm.stdout, 'アカウント') === '1' && rcm.stdout.includes('e2e.config.ts がない(アカウント.passwordFile と同じパスを読むかを確かめられない)'), rcm.stdout.trim());
  // 正常(例 8 の続き): node_modules が環境の node_modules へのリンクで package-lock.json がないときは、リンク先の版を比べ、同じなら pins は 0、違えば 1。
  const link = path.join(tmp, 'linked');
  makeOk(link);
  fs.rmSync(path.join(link, 'package-lock.json'));
  const envMods = path.join(tmp, 'env-node_modules');
  for (const [n, v] of [['e2e', '0.26.1'], ['@e2e-dev/web', '0.17.2']]) { fs.mkdirSync(path.join(envMods, n), { recursive: true }); fs.writeFileSync(path.join(envMods, n, 'package.json'), JSON.stringify({ name: n, version: v })); }
  fs.symlinkSync(envMods, path.join(link, 'node_modules'));
  const rk = run(link, {}, '結合');
  check('リンクの node_modules は、package-lock.json がなくても、リンク先の版が同じなら pins は 0', code(rk.stdout, 'pins') === '0', rk.stdout.trim());
  fs.writeFileSync(path.join(envMods, 'e2e', 'package.json'), JSON.stringify({ name: 'e2e', version: '0.25.0' }));
  const rk2 = run(link, {}, '結合');
  check('リンク先の版が package.json と違えば、pins は 1 で出す', code(rk2.stdout, 'pins') === '1' && rk2.stdout.includes('node_modules(環境の node_modules へのリンク): e2e の版が 0.25.0'), rk2.stdout.trim());
  // 指摘あり(例 8 の続き): アカウント.passwordFile がパスワードのファイルを指すのに、ファイルから読む use が「使う」の行がない。
  const noReader = path.join(tmp, 'no-reader');
  makeOk(noReader);
  info(noReader, (c) => { c.アカウント.passwordFile = val(pwFile); });
  const rnr = run(noReader, {}, '結合');
  check('アカウント.passwordFile が「ない」でないのに、ファイルから読む「使う」の行がないと、アカウントが 1', code(rnr.stdout, 'アカウント') === '1' && /パスワードのファイルから読む use が「使う」の行\(既にある利用者と、作り方がユーザーが足したの行\)がない/.test(rnr.stdout), rnr.stdout.trim());
  // 指摘あり(例 8 の続き): アカウント.passwordFile が指すファイルがないときは、秘密の値が 1 で、ファイルのパスを出す。読めないとき(フォルダを指す)は 2 で、理由の符号を出す。
  const gone = path.join(tmp, 'gone');
  makeOk(gone);
  info(gone, (c) => { c.アカウント.accounts.push(admin('使う')); c.アカウント.passwordFile = val(path.join(tmp, 'secrets', 'missing.txt')); });
  const rg = run(gone, { FAKE_LOGINS: 'clerk,manager,admin' }, '結合');
  check('パスワードのファイルがないときは、秘密の値が 1 で、パスを出す', code(rg.stdout, '秘密の値') === '1' && /missing\.txt\(準備情報の アカウント\.passwordFile\)がない/.test(rg.stdout), rg.stdout.trim());
  info(gone, (c) => { c.アカウント.passwordFile = val(path.join(tmp, 'secrets')); });
  const rg2 = run(gone, { FAKE_LOGINS: 'clerk,manager,admin' }, '結合');
  check('パスワードのファイルを読めないときは、秘密の値が 2 で、パスと理由の符号を出す', code(rg2.stdout, '秘密の値') === '2' && /secrets\(準備情報の アカウント\.passwordFile\)を読めない\(EISDIR\)/.test(rg2.stdout), rg2.stdout.trim());
  // 指摘あり(例 8 の続き): 元の md が字のまま書いたパスワード(パスワードのファイルにある値)が、元の md から写した突き合わせにあると、秘密の値が 1。
  // 元の md そのものは、e2e のフォルダの中にあっても(実のパスで比べて)探さない。
  const given = path.join(tmp, 'given');
  makeOk(given);
  const mdIn = path.join(given, 'テストケース-結合.md');
  fs.writeFileSync(mdIn, fs.readFileSync(at(given, '元/テストケース-結合.md'), 'utf8').replace('| 1. 「注文」を押す。 |', `| 1. パスワードの欄に「${PW}」を入れて「注文」を押す。 |`));
  fs.writeFileSync(path.join(given, 'テストケースの場所-結合.txt'), `${mdIn}\n`);
  info(given, (c) => { c.アカウント.accounts.push(admin('使う')); c.アカウント.passwordFile = val(pwFile); });
  const rgv0 = run(given, { FAKE_LOGINS: 'clerk,manager,admin' }, '結合');
  check('元の md が字のまま書いたパスワードは、元の md そのものでは探さず、秘密の値が 0', code(rgv0.stdout, '秘密の値') === '0', rgv0.stdout.trim().replaceAll(PW, '<見張りの値>'));
  w(given, '突き合わせ-結合.md', `${fs.readFileSync(path.join(given, '突き合わせ-結合.md'), 'utf8')}| TC-001 | 1. パスワードの欄に「${PW}」を入れて「注文」を押す。 | 1. 「注文」を押す。 | a.ts:1 | |\n`);
  const rgv = run(given, { FAKE_LOGINS: 'clerk,manager,admin' }, '結合');
  check('元の md が字のまま書いたパスワードが突き合わせに写っていると、秘密の値が 1 で、値を出さない', code(rgv.stdout, '秘密の値') === '1' && rgv.stdout.includes('突き合わせ-結合.md: 秘密の値が 1 種類ある') && !rgv.stdout.includes(PW), rgv.stdout.trim().replaceAll(PW, '<見張りの値>'));
  // 指摘あり(例 8 の続き): 同じ変数の名前が .env.local とパスワードのファイルの両方にあり、use が「使う」のアカウントの変数がどちらにもない。名前だけを出す。
  const both = path.join(tmp, 'both');
  makeOk(both);
  fs.writeFileSync(path.join(tmp, 'secrets', 'both.txt'), `E2E_USER_CLERK_PASSWORD=${PW}\n`);
  info(both, (c) => { c.アカウント.accounts.push(admin('使う')); c.アカウント.passwordFile = val(path.join(tmp, 'secrets', 'both.txt')); });
  const rb = run(both, { FAKE_LOGINS: 'clerk,manager,admin' }, '結合');
  check('秘密の値は 1 で、両方のファイルにある変数の名前と、どちらにもない「使う」の変数の名前を出し、値を出さない', code(rb.stdout, '秘密の値') === '1' && /変数 E2E_USER_CLERK_PASSWORD が、\.env\.local とパスワードのファイル/.test(rb.stdout) && /変数 E2E_USER_ADMIN_PASSWORD: use が「使う」のアカウント admin の変数が[^\n]*使う人が、パスワードのファイル /.test(rb.stdout) && !rb.stdout.includes(PW) && !rb.stdout.includes(SECRET), rb.stdout.trim());

  // 正常(例 9: 注文の一覧と詳細。使わない既にある利用者): 前提条件の「だれ: 管理者。」の TC-001 が、use が「使わない: <理由>」の既にある利用者を使う。
  // パスワードのファイルは「ない」。その利用者のログインのテストと状態、TC-001 の群「[準備] 結合-TC-001」と要るデータの状態を求めず、すべて 0 で、使わないアカウントの行を出す。
  const NO_PW = '使わない: パスワードのファイルが渡されていない';
  const unused = path.join(tmp, 'unused');
  makeOk(unused);
  replace(unused, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の一覧', 'だれ: 管理者。画面: 注文の一覧');
  info(unused, (c) => {
    c.アカウント.accounts.push(admin(NO_PW));
    c.アカウント.passwordFile = val('ない');
    c.アカウント.usages = [usage('管理者', 'admin', '管理者', 'なし', ['TC-001']), usage('店員か店長', 'clerk', '店員', 'なし', ['TC-002']), usage('店員か店長', 'manager', '店長', 'なし', ['TC-002'])];
    c.アカウント.usages[0].status = 'まだ';
    c.データ.requiredData[0].status = 'まだ';
  });
  const ru = run(unused, { FAKE_PREP_IDS: 'TC-002' }, '結合');
  check('使わない既にある利用者の行と、その ID の群と状態を求めず、すべて 0', ru.status === 0 && code(ru.stdout, 'アカウント') === '0' && code(ru.stdout, '計画と prep') === '0', ru.stdout.trim());
  check('使わないアカウントの行を、ID と e2e の名前と use の値で出す', ru.stdout.includes(`使わないアカウントの行: TC-001: admin(${NO_PW})`) && !/使わないアカウントの行: TC-002/.test(ru.stdout), ru.stdout.trim());
  // 指摘あり(例 9 の続き): 同じ準備情報で、admin を「使う」に変えると、群と状態とログインのテストを求める。
  info(unused, (c) => { c.アカウント.accounts.find((a) => a.e2eName === 'admin').use = '使う'; });
  const ru2 = run(unused, { FAKE_PREP_IDS: 'TC-002' }, '結合');
  check('「使う」の利用者の ID は、群と状態とログインのテストを求め、計画と prep とアカウントが 1', code(ru2.stdout, '計画と prep') === '1' && /TC-001: 「\[準備\] 結合-TC-001」のテストがない/.test(ru2.stdout) && code(ru2.stdout, 'アカウント') === '1' && /アカウント\.accounts admin: 状態が「まだ」/.test(ru2.stdout) && /データ\.requiredData TC-001: 状態が「まだ」/.test(ru2.stdout), ru2.stdout.trim());

  // 正常(例 9 の続き。「データ:」の利用者): アカウント.usages に行がなく、前提条件の「データ:」の文が指す利用者(テストケースの md が字のまま書いたパスワードの持ち主。
  // 既にある利用者で、欄 caseIds に使う ID を持つ)の use が「使わない: <理由>」のときは、その caseIds の ID を、使わないアカウントの行に入れ、要るデータの状態を求めない。
  // 「データ:」は、括弧と鉤括弧の外の「。」で文に分け、文ごとに データ.requiredData の行を持つ。
  const dataUser = path.join(tmp, 'data-user');
  makeOk(dataUser);
  replace(dataUser, '元/テストケース-結合.md', 'データ: 取り消した注文が 1 件ある。', 'データ: 購入者(山田。会員番号 7)がいる。購入者が取り消した注文が 1 件ある。');
  info(dataUser, (c) => {
    c.アカウント.accounts.push({ ...account('buyer', '購入者'), name: '購入者の山田', kind: '既にある利用者', username: 'yamada', use: NO_PW, howCreated: '既にある(テストケースの手順が字のまま書いたパスワードの持ち主)', caseIds: ['TC-002'], status: 'まだ' });
    c.データ.requiredData[1].name = '購入者(山田。会員番号 7)がいる';
    c.データ.requiredData[1].status = 'まだ';
    c.データ.requiredData.push({ id: 'buyer-cancelled', name: '購入者が取り消した注文が 1 件ある', caseIds: ['TC-002'], status: 'まだ', evidence: EV });
  });
  const rdu = run(dataUser, {}, '結合');
  check('「データ:」の利用者が使わないアカウントのときは、その ID を使わないアカウントの行に出し、要るデータの状態を求めない', code(rdu.stdout, 'アカウント') === '0' && rdu.stdout.includes(`使わないアカウントの行: TC-002: buyer(${NO_PW})`) && !/使わないアカウントの行: TC-001/.test(rdu.stdout), rdu.stdout.trim());

  // 指摘あり(例 9 の続き): 試しの実行の report.json がないときは、計画と prep が 2 で、ないファイルと、それを作る setting-up-e2e-testing の step を出す。
  // .env.local もないときは、.env.local を書く step も出す。
  const noTry = path.join(tmp, 'no-try');
  makeOk(noTry);
  fs.rmSync(path.join(noTry, 'results/try/report.json'));
  const rnt = run(noTry, {}, '結合');
  check('試しの実行の report.json がないと、計画と prep が 2 で、ないファイルと作る step を出す', code(rnt.stdout, '計画と prep') === '2' && rnt.stdout.includes('results/try/report.json がない(setting-up-e2e-testing の step 8-5 の') && !rnt.stdout.includes('step 7-4'), rnt.stdout.trim());
  fs.rmSync(path.join(noTry, '.env.local'));
  const rnt2 = run(noTry, {}, '結合');
  check('.env.local もないときは、.env.local を書く step 7-4 も出す', code(rnt2.stdout, '計画と prep') === '2' && rnt2.stdout.includes('.env.local もない(テスト専用の利用者の乱数のパスワードは、setting-up-e2e-testing の step 7-4 で、使う人が write-env-local.mjs のコマンドを実行して書く)'), rnt2.stdout.trim());

  // 正常(例 10: 図書の貸し出しと返却。テスト専用の利用者を作らないアプリ): .env.local がなく、use が「使う」のアカウントもないときは、秘密の値が 0。
  const none = path.join(tmp, 'none');
  makeOk(none);
  fs.rmSync(path.join(none, '.env.local'));
  info(none, (c) => { for (const a of c.アカウント.accounts) { a.use = NO_PW; a.status = 'まだ'; } for (const u of c.アカウント.usages) u.status = 'まだ'; for (const d of c.データ.requiredData) d.status = 'まだ'; c.アカウント.passwordFile = val('ない'); });
  const rn0 = run(none, {}, '結合');
  check('.env.local がなく、use が「使う」のアカウントもないときは、すべて 0', rn0.status === 0 && code(rn0.stdout, '秘密の値') === '0' && code(rn0.stdout, 'アカウント') === '0', rn0.stdout.trim());
  // 指摘あり(例 10 の続き): .env.local がなく、use が「使う」のアカウントがあるときは、秘密の値が 1。
  makeOk(none);
  fs.rmSync(path.join(none, '.env.local'));
  const rn1 = run(none, {}, '結合');
  check('.env.local がなく、use が「使う」のアカウントがあるときは、秘密の値が 1 で、変数の名前を出す', code(rn1.stdout, '秘密の値') === '1' && /6 文字以上の値がない/.test(rn1.stdout) && /変数 E2E_USER_CLERK_PASSWORD: use が「使う」[^\n]*step 7-4 で、使う人が write-env-local\.mjs のコマンドに e2e の名前 clerk を入れて実行し/.test(rn1.stdout), rn1.stdout.trim());

  // 指摘あり(例 4: 会議室の予約): 種類「埋める」(テストケースが決めていない値をアプリから埋めた行)は違反にし、
  // 古い表「仮に決めた点ごとの扱い」の埋めた値があっても合格にしない。表「仮に決めた点ごとの扱い」がないことは違反にしない(makeOk が持たない)。
  const fill = path.join(tmp, 'fill');
  makeOk(fill);
  replace(fill, '突き合わせ-結合.md', '| TC-001 | 一致 |', '| TC-001 | 埋める |');
  replace(fill, '突き合わせ-結合.md', `\n${PROPOSAL}`, `\n## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-1 | 会議室A | src/rooms.ts:7 |\n\n${PROPOSAL}`);
  const r10 = run(fill, {}, '結合');
  check('突き合わせは 1 で、種類「埋める」を出す', code(r10.stdout, '突き合わせ') === '1' && /列「種類」/.test(r10.stdout), r10.stdout.trim());

  // 指摘あり(例 5: 在庫の引き当て): 「A か B」の呼び名で役割を 1 つに選んだ準備情報と、呼び名にない役割の行。
  const pick = path.join(tmp, 'pick');
  makeOk(pick);
  info(pick, (c) => { c.アカウント.usages.pop(); });
  const r11 = run(pick, {}, '結合');
  check('アカウントは 1 で、役割を 1 つに選んだ「A か B」を出す', code(r11.stdout, 'アカウント') === '1' && /TC-001: 呼び名「店員か店長」で、欄 role が「店員」の 1 行だけがある/.test(r11.stdout), r11.stdout.trim());
  info(pick, (c) => { c.アカウント.usages.push(usage('店員か店長', 'manager', '倉庫係')); });
  const r12 = run(pick, {}, '結合');
  check('アカウントは 1 で、呼び名にない役割の行を出す', code(r12.stdout, 'アカウント') === '1' && /TC-002: 呼び名「店員か店長」で、欄 caseIds にこの ID を持つ行が 2 行あり、欄 role を「か」でつなぐと「店員か倉庫係」/.test(r12.stdout), r12.stdout.trim());
  check('アカウントは 1 で、呼び名の中の語でない役割を出す', /呼び名「店員か店長」の行の役割「倉庫係」が、呼び名の中の語でない/.test(r12.stdout), r12.stdout.trim());
  // 指摘あり(例 6: 注文の一覧と詳細): テストベースから決めた、呼び名にない所属の行。
  const aff = path.join(tmp, 'aff');
  makeOk(aff);
  info(aff, (c) => { c.アカウント.usages[0].team = '北店'; });
  const r12b = run(aff, {}, '結合');
  check('アカウントは 1 で、呼び名の中の語でない所属を出す', code(r12b.stdout, 'アカウント') === '1' && /呼び名「店員か店長」の行の所属「北店」が、呼び名の中の語か「なし」でない/.test(r12b.stdout), r12b.stdout.trim());

  // 指摘あり(例 6: 図書の返却): 前提条件の「画面:」の仮-番号の行が、画面の URL の提案を持たない(準備の検査 6 の undecided)。値を決めていない行の提案を消すと、それも出す。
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

  // 指摘あり(例 7: 注文の一覧): 括弧のない画面の行が、画面の URL の提案を持たない(準備の検査 6)。
  const bare = path.join(tmp, 'bare');
  makeOk(bare);
  replace(bare, '元/テストケース-結合.md', '画面: 注文の一覧(/orders)。', '画面: 注文の一覧。');
  w(bare, 'tests/結合-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r15 = run(bare, {}, '結合');
  check('突き合わせは 1 で、括弧のない画面の行の、画面の URL の提案の抜けを出す', code(r15.stdout, '突き合わせ') === '1' && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(r15.stdout) && code(r15.stdout, 'URL で開く') === '0', r15.stdout.trim());

  // 指摘あり(レビュー 3 の 2、例 1 の続き: 注文の一覧と詳細): 直下の nav.ts を読んで別の画面を開くテストと、直下の設定を型でなく読む部品と、
  // e2e のフォルダの node_modules のほかのパッケージと、auth.setup の最初で途中の画面を開く形。
  const top = path.join(tmp, 'top');
  makeOk(top);
  w(top, 'nav.ts', "export const go = (app) => app.open('/orders/7/pay');\n");
  w(top, 'tests/結合-TC-001.e2e.ts', "import { go } from '../nav.ts';\nimport type config from '../e2e.config.ts';\nawait app.open('/orders');\nawait go(app);\n");
  w(top, 'services/order.ts', "import config from '../e2e.config.ts';\nimport { helper } from 'order-helper';\nexport const order = { id: 1 };\n");
  w(top, 'tests/auth.setup.e2e.ts', "await app.open('/orders/7/pay');\nawait app.open('/login');\n");
  const r16 = run(top, {}, '結合');
  check('URL で開くは 1 で、直下の nav.ts の import と、直下の設定の型でない import と、ほかのパッケージと、auth.setup の途中の画面を出し、型だけの import は出さない',
    code(r16.stdout, 'URL で開く') === '1'
    && r16.stdout.includes('tests/結合-TC-001.e2e.ts:1: import ../nav.ts(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)')
    && !r16.stdout.includes('tests/結合-TC-001.e2e.ts:2:')
    && r16.stdout.includes('services/order.ts:1: import ../e2e.config.ts(e2e のフォルダの直下は')
    && r16.stdout.includes('services/order.ts:2: import order-helper(パッケージは node: と e2e と @e2e-dev/web だけを読み')
    && r16.stdout.includes('tests/auth.setup.e2e.ts:1: /orders/7/pay(auth.setup が開いてよい URL: /login、/orders)')
    && !r16.stdout.includes('tests/auth.setup.e2e.ts:2:'), r16.stdout.trim());
  // 指摘あり(レビュー 3 の 2): 準備情報の ログイン.urls が 2 つの欄を持たない。
  makeOk(top);
  info(top, (c) => { c.ログイン.urls = {}; });
  const r17 = run(top, {}, '結合');
  check('URL で開くは 1 で、準備情報の ログイン.urls の 2 つの欄の抜けを出す', code(r17.stdout, 'URL で開く') === '1' && r17.stdout.includes('準備情報.json に、ログイン.urls.loginUrl の値がない') && r17.stdout.includes('準備情報.json に、ログイン.urls.homeUrl の値がない'), r17.stdout.trim());
  // 正常(レビュー 3 の 2 の「起きたこと 3」): データの項目の名前の open と location、URL を開かない部品の関数、環境変数の頭を付けた URL は、違反にしない。
  makeOk(top);
  w(top, 'tests/結合-TC-001.e2e.ts', [
    "import fs from 'node:fs/promises';",
    "import { open } from '../services/db.ts';",
    "await app.open(process.env.E2E_BASE_URL + '/orders');",
    'const shown = order.open;',
    'const { open: isOpen } = order;',
    "const location = '受付';",
    'await services.account.open(order.id);',
    "const h = await fs.open('data.txt', 'r');",
    "const db = await open({ file: 'e2e.db' });",
    '',
  ].join('\n'));
  w(top, 'services/db.ts', 'export const open = async (o) => o;\n');
  const r18 = run(top, {}, '結合');
  check('URL で開くは 0 で、order.open、{ open: isOpen }、const location、services.account.open、fs.open、部品の open({...})、環境変数の頭を付けた URL を違反にしない', code(r18.stdout, 'URL で開く') === '0', r18.stdout.trim());
  // 指摘あり(レビュー 3 の 8): const { open } = app; open(...) の違反は 1 行に 1 回だけ出し、準備の確かめのファイルで群を閉じたあとの最上段の呼び出しは、どの ID のものでもない。
  makeOk(top);
  w(top, 'tests/結合-TC-001.e2e.ts', "const { open } = app; open('/orders/9');\n");
  w(top, 'tests/準備の確かめ-結合.e2e.ts', "describe('[準備] 結合-TC-001', () => {\n  test('a', async () => { await app.open('/orders'); });\n});\nawait app.open('/orders');\n");
  const r19 = run(top, {}, '結合');
  const lines19 = r19.stdout.split('\n');
  check('URL で開くは 1 で、1 行の分割代入と呼び出しの違反を 1 回だけ出す', code(r19.stdout, 'URL で開く') === '1' && lines19.filter((l) => l.startsWith('tests/結合-TC-001.e2e.ts:1:')).length === 1, r19.stdout.trim());
  check('URL で開くは、群を閉じたあとの最上段の呼び出しを、ID を持たない呼び出しとして出し、群の中の呼び出しは出さない', r19.stdout.includes('tests/準備の確かめ-結合.e2e.ts:4: /orders(テストケースの ID を持たない部品は URL を開かない)') && !r19.stdout.includes('tests/準備の確かめ-結合.e2e.ts:2:'), r19.stdout.trim());

  // 指摘あり(レビュー 3 の 3、例 1 の続き: 注文の一覧と詳細。サーバーの DB): 表 1 つだけを手で書いた counts.json は、問い合わせの文と消した行の記録がないので、計画と prep は 1。
  const one = path.join(tmp, 'one');
  makeOk(one);
  w(one, 'results/try/counts.json', JSON.stringify({ startedAt: '2026-12-08T01:00:05Z', tables: ['orders'], before: { orders: 3 }, after: { orders: 3 } }));
  const r20 = run(one, {}, '結合');
  check('表 1 つだけを手で書いた counts.json(サーバーの DB)は、計画と prep が 1 で、問い合わせの文と消した行の抜けを出す', code(r20.stdout, '計画と prep') === '1' && /listQuery「」が、準備情報の データ\.counting\.listQuery と違う/.test(r20.stdout) && /removed\(removeLoginRows が表ごとに消した行の数\)がない/.test(r20.stdout) && /sessions: 準備情報の データ\.cleanupRows の表が/.test(r20.stdout), r20.stdout.trim());
  // 指摘あり(例 2 と構成の違う例: 図書の貸し出しと返却。ファイルの DB): 準備の検査が DB のファイルから表の一覧を読み、表 1 つだけの counts.json を出す。
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(path.join(one, '.e2e-db'), { recursive: true });
  const db = new DatabaseSync(path.join(one, '.e2e-db', 'test.db'));
  db.exec('CREATE TABLE books (id TEXT); CREATE TABLE loans (id TEXT); CREATE TABLE tokens (id TEXT);');
  db.close();
  const Q2 = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'";
  info(one, (c) => { c.データ.counting = { listQuery: val(Q2), dbFile: val('.e2e-db/test.db') }; c.データ.cleanupRows = [{ id: 'tokens', name: 'tokens', value: 'テスト用アカウントの ID の行', evidence: EV }]; });
  w(one, 'services/order.ts', `export const order = { id: 1 };\nexport const LIST_TABLES_QUERY = \`${Q2}\`;\n`);
  const C2 = { startedAt: '2026-12-08T01:00:05Z', tables: ['books', 'loans', 'tokens'], listQuery: Q2, before: { books: 2, loans: 0, tokens: 0 }, after: { books: 2, loans: 0, tokens: 0 }, removed: { tokens: 2 } };
  w(one, 'results/try/counts.json', JSON.stringify(C2));
  const r21 = run(one, {}, '結合');
  check('ファイルの DB の表の一覧と同じ tables の counts.json は、計画と prep が 0', code(r21.stdout, '計画と prep') === '0', r21.stdout.trim());
  w(one, 'results/try/counts.json', JSON.stringify({ ...C2, tables: ['books'], before: { books: 2 }, after: { books: 2 } }));
  const r22 = run(one, {}, '結合');
  check('表 1 つだけを手で書いた counts.json(ファイルの DB)は、計画と prep が 1 で、DB のファイルにある表の抜けを出す', code(r22.stdout, '計画と prep') === '1' && /loans: DB のファイルにあり、/.test(r22.stdout) && /tokens: DB のファイルにあり、/.test(r22.stdout), r22.stdout.trim());
  // checkCounts の写しが、隣のフォルダの setting-up-e2e-testing の check-e2e-setup.mjs と同じかを比べる。
  {
    const second = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'setting-up-e2e-testing', 'scripts', 'check-e2e-setup.mjs');
    const part = (file) => {
      const t = fs.readFileSync(file, 'utf8').split('\n');
      const a = t.findIndex((l) => l.startsWith('// ── 件数の確かめ。'));
      const b = t.findIndex((l) => l.startsWith('// ── 件数の確かめ、ここまで'));
      return a < 0 || b < 0 ? null : t.slice(a, b + 1).join('\n');
    };
    if (fs.existsSync(second)) { const x = part(second); check('check-preparation-gates.mjs の checkCounts が、2 本目の check-e2e-setup.mjs と同じ', x !== null && part(script) === x, `2 本目 ${x?.length} 文字、写し ${part(script)?.length} 文字`); }
    else console.log('比べない: 2 本目の check-e2e-setup.mjs が隣のフォルダにない');
  }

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

  // 呼び出しの誤り: 工程がない。読むファイルがない(準備情報.json、表「テストケースの修正の提案」)。
  // 件数の確かめ(setting-up-e2e-testing と同じ形の写し)は、準備情報.json を読めないときを違反の 1 にする。
  const r2 = run(ok, {});
  check('工程がないと 2', r2.status === 2 && r2.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r2.status}`);
  const miss = path.join(tmp, 'miss');
  makeOk(miss);
  fs.rmSync(path.join(miss, '準備情報.json'));
  const r3 = run(miss, {}, '結合');
  const first = r3.stdout.split('\n')[0];
  check('準備情報がないと 2 で、1 行目に理由', r3.status === 2 && first.includes('アカウント') && first.includes('準備情報.json'), `終了コード ${r3.status}、1 行目 ${first}`);
  check('準備情報を読む準備の検査のうち、アカウントと URL で開くが 2 で、計画と prep は 1', code(r3.stdout, '計画と prep') === '1' && code(r3.stdout, 'アカウント') === '2' && code(r3.stdout, 'URL で開く') === '2' && code(r3.stdout, 'pins') === '0', r3.stdout.trim());
  makeOk(miss);
  replace(miss, '突き合わせ-結合.md', PROPOSAL, '');
  const r6 = run(miss, {}, '結合');
  check('表「テストケースの修正の提案」がないと、突き合わせは 2', code(r6.stdout, '突き合わせ') === '2' && /見出し「テストケースの修正の提案」の下の表がない/.test(r6.stdout), r6.stdout.trim());
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
