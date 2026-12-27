#!/usr/bin/env node
// 目的: check-preparation-gates.mjs の準備の検査ごとの合否と終了コードを、PATH の先頭に置いた偽の npm と見本の e2e のフォルダで確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の check-preparation-gates.mjs と、setting-up-e2e-test-data の check-e2e-setup.mjs(写した関数が同じかを比べる)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { caseJsonTextFromMd, jsonFixture } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-preparation-gates.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-gates-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
// 元のテストケースの md は、e2e のフォルダの外(<e2e のフォルダ>-docs/)に置き、場所のファイル cases/<工程>/テストケースの場所.txt に、その絶対パスを書く。キーは「元/テストケース-<工程>.md」。
// 見本の文は、古い形(表の md)で書き、md のファイルと、JSON のファイル(スクリプトが読む)の両方に書く。置き換えの見本(replace)は md を読み、書き直すと JSON も作り直す。
const at = (dir, p) => { const m = p.match(/^元\/(テストケース-.+\.md)$/); return m ? path.join(`${dir}-docs`, m[1]) : path.join(dir, p); };
const w = (dir, p, s) => {
  const to = at(dir, p);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, s);
  // 元のテストケースの md のパスを見分け、工程の名前を取り出すため
  const m = p.match(/^元\/テストケース-(.+)\.md$/);
  if (m) {
    // 書いた md と同じ名前で、拡張子が .json の書き先を作るため
    const json = to.replace(/\.md$/, '.json');
    fs.writeFileSync(json, caseJsonTextFromMd(s, m[1]));
    fs.mkdirSync(path.join(dir, 'cases', m[1]), { recursive: true });
    fs.writeFileSync(path.join(dir, 'cases', m[1], 'テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': json })}\n`);
    return;
  }
  // cases/<工程>/ のパスから工程の名前を取り、JSON の形の見本に直すため
  const [jp, js] = jsonFixture(p, s, p.match(/^cases\/([^/]+)\//)?.[1]);
  if (jp !== p) fs.writeFileSync(path.join(dir, jp), js);
};
const SECRET = 'example-value-123';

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
if (a[1] === 'prep:check') { report('work/results/prep', (process.env.FAKE_PREP_IDS ?? 'TC-001,TC-002').split(',').filter(Boolean).map((id) => ({ kind: 'test', selected: true, status: 'passed', titlePath: ['[準備] 結合-' + id, '手順の最初の画面に対象のデータが出る'] }))); process.exit(0); }
const o = a.indexOf('--output');
if (o >= 0) { report(a[o + 1], (process.env.FAKE_LOGINS ?? 'e2e-clerk,e2e-manager').split(',').filter(Boolean).map((n) => ({ kind: 'test', selected: true, status: 'passed', titlePath: [n + ' でログインする'] }))); process.exit(0); }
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
// 出力の「準備の検査 <名前>: 終了コード <値>」の行から、終了コードの数字を取り出す。
const code = (out, name) => out.match(new RegExp(`^準備の検査 ${name}: 終了コード (\\d)$`, 'm'))?.[1];
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const MATCH_HEAD = '| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|\n';
const UNDECIDED = '| TC-002 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「取り消し済み」と出る。 | テストケースが値を決めていない(期待結果 1)。docs/設計/注文.md:88 | |\n';
// 件数の確かめ(準備の検査 5)が読む、listTables の問い合わせの文。
const QUERY = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'";
const replace = (dir, p, a, b) => w(dir, p, fs.readFileSync(at(dir, p), 'utf8').replace(a, b));
// 準備情報.json の、このスクリプトが読む欄(ログイン.urls、アカウント.usersFile と addMethod、データ.counting と cleanupRows と requiredData)を作る。
// 利用者の ID、役割、変数の名前、パスワードは準備情報に書かず、secrets/ の 2 つのファイルに置く。
const EV = [{ source: { file: 'src/app.ts', line: 1 } }];
const val = (value) => ({ value, evidence: EV });
const INFO_OK = () => ({
  meta: { title: '注文の管理 E2E テスト準備情報', subtitle: 'テスト用の環境、アカウント、画面、データ、実行の方法', app: '注文の管理', sources: ['docs/テストケース/注文.md'] },
  categories: {
    ログイン: { urls: { loginUrl: val('/login'), homeUrl: val('/orders') } },
    アカウント: { usersFile: val('e2e/secrets/users.env'), addMethod: val('e2e の seed で追加する(seed.ts の addTestUsers)') },
    データ: {
      db: { kind: val('project') },
      counting: { listQuery: val(QUERY), dbFile: val('なし') },
      cleanupRows: [{ id: 'sessions', name: 'sessions', value: 'ユーザー名の頭が e2e- の行', evidence: EV }],
      requiredData: [
        { id: 'one-order', name: '注文が 1 件ある', caseIds: ['TC-001'], status: 'できている', evidence: EV },
        { id: 'cancelled-order', name: '取り消した注文が 1 件ある', caseIds: ['TC-002'], status: 'できている', evidence: EV },
      ],
    },
  },
});
const info = (dir, f) => { const p = path.join(dir, 'info/準備情報.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); f(j.categories); fs.writeFileSync(p, JSON.stringify(j, null, 2)); };
// secrets/ のファイルの、利用者 1 人の 3 行(<名前>、ID、_ROLE の呼び名、パスワード)。
const user = (key, id, role, pw) => `E2E_USER_${key}_ID=${id}\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=${pw}\n`;
// 追加した利用者(店員と店長)の generated.env。利用者の名前は e2e-clerk と e2e-manager。
const GENERATED = user('E2E_CLERK', 'e2e-clerk', '店員', SECRET) + user('E2E_MANAGER', 'e2e-manager', '店長', `${SECRET}-m`);
const CONFIG = "import { credentialsFromSecrets } from './lib/users.mjs';\nexport default { credentials: credentialsFromSecrets() };\n";

// 準備の検査がすべて合格する e2e のフォルダを作る(例 1: 注文の一覧と詳細。呼び名「店員か店長」を 1 語として引き、役割ごとの 2 行を持つ)。
function makeOk(dir) {
  // 合格する見本の md を書き、表と仮に決めた点を持つ形にするため
  w(dir, '元/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員か店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | なし | 1. 「注文」を押す。 | 1. 「受付」と出る。 |\n| TC-002 | だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 取り消した注文が 1 件ある。 | TC-001 | なし | 1. 「取り消す」を押す。 | 1. 注文の状態の表示が変わる。 |\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 |\n|---|---|\n| 仮-1 | a |\n');
  w(dir, 'cases/結合/テストデータの計画.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 注文 1 件 | 注文の明細、注文の順に、番号の頭が E2E-結合-TC-001- の行を消す | 画面 | oneOrder |\n| TC-002 | なし | なし | 画面 | なし |\n');
  w(dir, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n${MATCH_HEAD}| TC-001 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |\n| TC-002 | 値を決めていない、不一致 | 期待結果のまま書く | 「取り消し済み」と出る | いいえ | 合う | a.ts:2 |\n\n${PROPOSAL}${UNDECIDED}`);
  w(dir, 'info/準備情報.json', JSON.stringify(INFO_OK(), null, 2));
  w(dir, 'work/results/try/report.json', JSON.stringify({ run: { status: 'passed', startedAt: '2026-12-08T01:00:00Z', summary: {}, results: [] } }));
  // report.json を書いた時刻を counts.json の startedAt よりあとに固定し、件数の確かめの時刻の範囲に入れる。
  fs.utimesSync(path.join(dir, 'work/results/try/report.json'), new Date('2026-12-08T01:10:00Z'), new Date('2026-12-08T01:10:00Z'));
  w(dir, 'work/results/try/counts.json', JSON.stringify({ startedAt: '2026-12-08T01:00:05Z', tables: ['orders', 'order_items', 'sessions'], listQuery: QUERY, before: { orders: 3, order_items: 5, sessions: 0 }, after: { orders: 3, order_items: 5, sessions: 0 }, removed: { sessions: 2 } }));
  w(dir, 'package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
  w(dir, 'package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w(dir, '.npmrc', 'save-exact=true\nengine-strict=true\n');
  w(dir, '.config/e2e/telemetry.json', JSON.stringify({ enabled: false }));
  w(dir, 'secrets/generated.env', GENERATED);
  w(dir, 'e2e.config.ts', CONFIG);
  w(dir, 'lib/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(dir, 'cases/結合/結合-TC-001.e2e.ts', "await app.open('/orders');\n");
  w(dir, 'lib/fixtures.ts', "import { order } from './services/order.ts';\nexport const oneOrder = order;\n");
  w(dir, 'lib/services/order.ts', `export const order = { id: 1 };\nexport const LIST_TABLES_QUERY = \`${QUERY}\`;\n`);
  w(dir, 'work/.e2e/try-files/試し-結合-TC-002.e2e.ts', 'await page.goto(`/orders/${order.id}`);\nawait app.clearState();\nawait app.open("/login");\n');
}

try {
  // 正常: 11 個の準備の検査がすべて 0 で、npm を決まった引数の並びで 4 回呼ぶ。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, {}, '結合');
  const names = ['pins', 'telemetry', 'doctor', 'setup', '計画と prep', '突き合わせ', 'つながり', 'アカウント', '秘密の値', '試しのファイル', 'URL で開く'];
  // makeOk の準備情報の データ.counting.dbFile は「なし」なので、すべて合格のときの終了コードは 5。
  check('すべて合格で、dbFile が「なし」なら 5', r0.status === 5, `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  // 準備の検査の行が 11 行であることも見て、準備の検査の抜けと重なりを見つける。
  check('準備の検査 11 個ごとに終了コード 0 を出す', names.every((n) => code(r0.stdout, n) === '0') && (r0.stdout.match(/^準備の検査 /gm) ?? []).length === 11, r0.stdout.trim());
  const want = [
    ['run', 'e2e', '--', 'telemetry'],
    ['run', 'e2e', '--', 'doctor', '--json'],
    ['run', 'e2e', '--', 'run', 'lib/auth.setup.e2e.ts', '--output', 'work/results/setup'],
    ['run', 'prep:check', '--', 'lib/', 'cases/結合/'],
  ];
  check('npm の引数の並び', JSON.stringify(calls()) === JSON.stringify(want), JSON.stringify(calls()));
  check('「A か B」の呼び名を、呼び名と役割だけで出し、当たる利用者のいない呼び名の行を出さない', r0.stdout.includes('呼び名の役割: 店員か店長: 店員、店長') && !r0.stdout.includes('当たる利用者のいない呼び名の行') && !r0.stdout.includes(SECRET), r0.stdout.trim());

  // 2 つの工程の行が 1 つの準備情報にある形。ほかの工程(単体)の行は、状態が「まだ」でも、いまの工程(結合)のアカウントの準備の検査に入れない。
  const twoStages = (name, f) => {
    const dir = path.join(tmp, name);
    makeOk(dir);
    w(dir, '元/テストケース-単体.md', '# 単体のテストケース\n\n| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員。画面: 返品の一覧(/returns)。データ: 返品が 1 件ある。 | なし | なし | 1. 「返品」を押す。 | 1. 「受付」と出る。 |\n');
    info(dir, (c) => { c.データ.requiredData.push({ id: 'one-return', name: '返品が 1 件ある', caseIds: ['TC-001'], status: 'まだ', evidence: EV }); f?.(c.データ.requiredData); });
    return run(dir, {}, '結合').stdout;
  };
  const s1 = twoStages('two-ok');
  check('ほかの工程の行がある形で、アカウントは 0', code(s1, 'アカウント') === '0', s1.trim());
  const s2 = twoStages('two-unknown', (rows) => rows.push({ id: 'none', name: '棚卸しが 1 件ある', caseIds: ['TC-001'], status: 'できている', evidence: EV }));
  check('どの工程にも合わない行があれば、アカウントは 1', code(s2, 'アカウント') === '1' && s2.includes('「棚卸しが 1 件ある」は、テストケースの JSON の前提条件にない'), s2.trim());
  const s3 = twoStages('two-id', (rows) => { rows.at(-1).caseIds = ['TC-009']; });
  check('ほかの工程と文が同じで ID が違う行があれば、アカウントは 1', code(s3, 'アカウント') === '1' && s3.includes('「返品が 1 件ある」は、テストケースの JSON の前提条件にない'), s3.trim());
  const s4 = twoStages('two-missing', (rows) => rows.splice(0, 1));
  check('いまの工程の行が抜けていれば、アカウントは 1', code(s4, 'アカウント') === '1' && s4.includes('「注文が 1 件ある」の行がない'), s4.trim());

  // 「データ:」が別の行の ID か「前の行」を指す行は、提案に回す行として、要るデータの行を求めない(setting-up-e2e-test-data の確かめ needs と同じ扱い)。
  for (const [name, text] of [['ref-id', 'TC-001 の注文を取り消してある'], ['ref-prev', '前の行の注文を取り消してある']]) {
    const dir = path.join(tmp, name);
    makeOk(dir);
    replace(dir, '元/テストケース-結合.md', '取り消した注文が 1 件ある', text);
    info(dir, (c) => { c.データ.requiredData = c.データ.requiredData.filter((r) => r.id !== 'cancelled-order'); });
    const held = run(dir, {}, '結合').stdout;
    check(`「データ:」が「${text}」の行は、提案があれば、要るデータの行がなくてもアカウントは 0`, code(held, 'アカウント') === '0', held.trim());
    replace(dir, 'cases/結合/突き合わせ.md', UNDECIDED, UNDECIDED.replace('TC-002', 'TC-001'));
    const lost = run(dir, {}, '結合').stdout;
    check(`「データ:」が「${text}」の行は、提案がなければアカウントは 1`, code(lost, 'アカウント') === '1' && lost.includes('TC-002: 前提条件が'), lost.trim());
  }

  // ほかの工程(単体)の、同じ ID で違う URL を持つ試しのファイル(旧い名前と新しい名前)は、結合の「URL で開く」で読まない。
  const other = path.join(tmp, 'other-try');
  makeOk(other);
  w(other, 'work/.e2e/try-files/試し-TC-001.e2e.ts', "test('試し 単体-TC-001 返品を開く', async ({ app }) => {\n  await app.open('/returns');\n});\n");
  w(other, 'work/.e2e/try-files/試し-単体-TC-002.e2e.ts', "await app.open('/returns');\n");
  const otherRun = run(other, {}, '結合');
  check('ほかの工程の試しのファイルがあっても、URL で開くは 0', code(otherRun.stdout, 'URL で開く') === '0', otherRun.stdout.trim());
  w(other, 'work/.e2e/try-files/試し-TC-009.e2e.ts', 'export {};\n');
  const unknownRun = run(other, {}, '結合');
  check('工程の決まらない試しのファイルは、URL で開くが 1 で、案内を出し、ファイルを残す', code(unknownRun.stdout, 'URL で開く') === '1' && unknownRun.stdout.includes('試し-TC-009.e2e.ts: 試しのファイルの工程が決まらない') && fs.existsSync(path.join(other, 'work/.e2e/try-files/試し-TC-009.e2e.ts')), unknownRun.stdout.trim());

  // 正常(例 1 の続き): 「だれ:」の括弧の中の「、」は呼び名を分けない(setting-up-e2e-test-data の whoNames の写しで分ける)。
  const paren = path.join(tmp, 'paren');
  makeOk(paren);
  // すべての行の「だれ:」を、括弧の中に「、」を持つ呼び名に置き換えるため
  replace(paren, '元/テストケース-結合.md', /だれ: 店員か店長。/g, 'だれ: 店員(北店の担当、レジを持つ)。');
  w(paren, 'secrets/generated.env', user('E2E_CLERK', 'e2e-clerk', '店員(北店の担当、レジを持つ)', SECRET));
  const rp = run(paren, { FAKE_LOGINS: 'e2e-clerk' }, '結合');
  check('括弧の中に「、」を持つ呼び名は、_ROLE が同じ利用者に当たり、アカウントが 0 で、当たる利用者のいない呼び名の行を出さない', code(rp.stdout, 'アカウント') === '0' && !rp.stdout.includes('当たる利用者のいない呼び名の行'), rp.stdout.trim());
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
  // データが仮-番号の行に試しのファイルがあると、突き合わせが挙げることを確かめるため
  check('「データ:」が仮-番号を持つ行に試しのテストのファイルがあると、突き合わせが 1', code(rt.stdout, '突き合わせ') === '1' && /TC-002: 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行/.test(rt.stdout), rt.stdout.trim());

  // 正常: つながりが「合わない」の行が、表「テストケースの修正の提案」に同じ ID の行を持つ。
  replace(ok, 'cases/結合/突き合わせ.md', '| 合う |', '| 合わない |');
  w(ok, 'cases/結合/突き合わせ.md', `${fs.readFileSync(path.join(ok, 'cases/結合/突き合わせ.md'), 'utf8')}| TC-002 | データ: 取り消した注文が 1 件ある。 | データ: 取り消し済みの注文が 1 件ある。 | docs/設計/注文.md:88 | |\n`);
  const rl = run(ok, {}, '結合');
  check('「合わない」と提案の行の組は、つながりも突き合わせも 0', code(rl.stdout, 'つながり') === '0' && code(rl.stdout, '突き合わせ') === '0', rl.stdout.trim());
  // 指摘あり(例 1 の続き): 承認が「する」の提案は、元の md に入れてから実行し直すもので、突き合わせは 1。承認が「しない」は 0。
  const keep = fs.readFileSync(path.join(ok, 'cases/結合/突き合わせ.md'), 'utf8');
  // 末尾の提案の行の空の列「承認」を「する」に置き換え、根拠の行の番号は元のまま残す。
  w(ok, 'cases/結合/突き合わせ.md', keep.replace(/\| docs\/設計\/注文\.md:(\d+) \| \|\n$/, '| docs/設計/注文.md:$1 | する |\n'));
  const ra = run(ok, {}, '結合');
  // 承認が「する」の提案が残ると、突き合わせが違反にすることを確かめるため
  check('承認が「する」の提案があると、突き合わせは 1', code(ra.stdout, '突き合わせ') === '1' && /列「承認」/.test(ra.stdout), ra.stdout.trim());
  // 提案の行の空の承認を「しない」に置き換え、決まった提案にするため
  w(ok, 'cases/結合/突き合わせ.md', keep.replace(/\| docs\/設計\/注文\.md:(\d+) \| \|\n$/, '| docs/設計/注文.md:$1 | しない |\n'));
  const rn = run(ok, {}, '結合');
  check('承認が「しない」の提案は、突き合わせは 0', code(rn.stdout, '突き合わせ') === '0', rn.stdout.trim());
  w(ok, 'cases/結合/突き合わせ.md', keep);

  // 判定が割れたまま(例 7: 注文の取り消し): つながりと不具合の候補が「割れたまま」で、根拠が「判定が割れたまま」の提案を持てば 0、持たなければ 1。
  const split = path.join(tmp, 'split');
  makeOk(split);
  replace(split, 'cases/結合/突き合わせ.md', '| いいえ | 合う |', '| 割れたまま | 割れたまま |');
  const splitBase = fs.readFileSync(path.join(split, 'cases/結合/突き合わせ.md'), 'utf8');
  w(split, 'cases/結合/突き合わせ.md', `${splitBase}| TC-002 | データ: 取り消した注文が 1 件ある。 | データ: <決める値: TC-001 の期待結果のあとの注文の状態>の注文が 1 件ある。 | 判定が割れたまま(判定者 1: 合う、判定者 2: 数えない、判定者 3: 合わない)。docs/設計/注文.md:70 | |\n`);
  const rs = run(split, {}, '結合');
  check('「割れたまま」と、根拠が「判定が割れたまま」の提案の組は、つながりも突き合わせも 0', code(rs.stdout, 'つながり') === '0' && code(rs.stdout, '突き合わせ') === '0', rs.stdout.trim());
  w(split, 'cases/結合/突き合わせ.md', splitBase);
  const rs2 = run(split, {}, '結合');
  // 根拠の提案がない「割れたまま」の 2 つの列を、挙げることを確かめるため
  check('根拠が「判定が割れたまま」の提案のない「割れたまま」は、つながりが 1 で、2 つの列を出す', code(rs2.stdout, 'つながり') === '1' && /TC-002: つながりが「割れたまま」で/.test(rs2.stdout) && /TC-002: 不具合の候補が「割れたまま」で/.test(rs2.stdout), rs2.stdout.trim());

  // 指摘あり: doctor が落ち、提案の行のない「合わない」があり、試しのファイルが残り、秘密の値がテストにある。
  makeOk(ok);
  replace(ok, 'cases/結合/突き合わせ.md', '| 合う |', '| 合わない |');
  replace(ok, 'cases/結合/突き合わせ.md', UNDECIDED, '');
  w(ok, 'cases/結合/試し-TC-001.e2e.ts', '');
  w(ok, 'cases/結合/a.e2e.ts', `const p = '${SECRET}';\n`);
  const r1 = run(ok, { FAKE_NPM_DOCTOR: '1' }, '結合');
  check('不合格があれば 1', r1.status === 1, `終了コード ${r1.status}`);
  check('doctor は 1', code(r1.stdout, 'doctor') === '1', r1.stdout.trim());
  // 提案の行がない「合わない」の行を、つながりが違反にすることを確かめるため
  check('提案の行のない「合わない」で、つながりは 1', code(r1.stdout, 'つながり') === '1' && /TC-002: つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない/.test(r1.stdout), r1.stdout.trim());
  check('試しのファイルは 1', code(r1.stdout, '試しのファイル') === '1', r1.stdout.trim());
  // 秘密の値のあるファイルを挙げ、値そのものは出さないことを確かめるため
  check('秘密の値は 1 で、値を出さない', code(r1.stdout, '秘密の値') === '1' && /cases\/結合\/a\.e2e\.ts: 秘密の値が 1 種類ある/.test(r1.stdout) && !r1.stdout.includes(SECRET), r1.stdout.trim());
  check('ほかの準備の検査は 0', code(r1.stdout, 'pins') === '0' && code(r1.stdout, 'setup') === '0', r1.stdout.trim());
  // 中止の表示に写す 2 行を、不合格の準備の検査の名前の一覧を準備の検査の順に埋めて、標準エラーに出す。
  const failed1 = names.filter((n) => code(r1.stdout, n) !== '0').join('、');
  check('終了コード 1 のときは、標準エラーに理由とユーザーが次にすることの 2 行を出す', r1.stderr === `理由: 準備の検査 ${failed1} の終了コードが 0 でない。\nユーザーが次にすること: setting-up-e2e-test-data で、理由が挙げた step からテスト準備をしてから、もう一度依頼する。\n` && !r1.stderr.includes(SECRET), r1.stderr);
  check('すべて合格のときは、標準エラーに何も出さない', r0.stderr === '', r0.stderr);

  // 指摘あり(例 2: 図書の貸し出しと返却): 消し方が空で、件数が前と後で違い、表の一覧にない表があり、古い種類と扱いの値を持ち、
  // 提案の承認が決まった値でなく、準備情報にない呼び名と状態「まだ」の行があり、別のテストケースの始まりの画面を途中で開き、
  // 始まりの画面のどれでもない URL と式の引数で URL を開く。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  replace(ng, 'cases/結合/テストデータの計画.md', '注文の明細、注文の順に、番号の頭が E2E-結合-TC-001- の行を消す', '');
  w(ng, 'work/results/try/counts.json', JSON.stringify({ startedAt: '2026-12-07T09:00:00Z', tables: ['loans', 'books', 'members'], before: { loans: 1, books: 4, members: '2' }, after: { loans: 3, books: 4, audit_logs: 2, members: 2 } }));
  replace(ng, 'cases/結合/突き合わせ.md', '| TC-001 | 一致 | 期待結果のまま書く |', '| TC-001 | 食い違う | アプリの実際に合わせて書く |');
  w(ng, 'cases/結合/突き合わせ.md', `${fs.readFileSync(path.join(ng, 'cases/結合/突き合わせ.md'), 'utf8')}| TC-001 | 1. 「返す」を押す。 | 1. 本の行の「返す」を押す。 | docs/設計/貸し出し.md:12 | はい |\n`);
  // TC-002 の「だれ:」を、当たる利用者のいない呼び名に置き換えるため
  replace(ng, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 取り消した', 'だれ: 利用者。画面: 注文の詳細(/orders/:id)。データ: 取り消した');
  info(ng, (c) => { c.データ.requiredData[0].status = 'まだ'; });
  w(ng, 'cases/結合/結合-TC-001.e2e.ts', "await app.open('/orders');\nawait app.open('/orders/5');\n");
  w(ng, 'lib/open.ts', "export const go = (app, id) => app.open('/books/' + id);\n");
  w(ng, 'lib/services/pay.ts', '\nawait page.goto(`/orders/${id}/pay`);\n');
  const r4 = run(ng, {}, '結合');
  // 消し方の空、件数の違い、表の一覧にない表の 3 つを出すことを確かめるため
  check('計画と prep は 1 で、空の消し方と件数の違いと表の一覧にない表を出す', code(r4.stdout, '計画と prep') === '1' && /列「消し方」/.test(r4.stdout) && /loans: 前 1、後 3/.test(r4.stdout) && /audit_logs: before か after にあり、表の一覧にない/.test(r4.stdout), r4.stdout.trim());
  // 実行の外の時刻の記録と、整数でない件数を出すことを確かめるため
  check('計画と prep は、試しの実行の外の時刻の counts.json と、整数でない件数を出す', /startedAt「2026-12-07T09:00:00Z」が、work\/results\/try\/report\.json の実行/.test(r4.stdout) && /members: before の件数「2」が 0 以上の整数でない/.test(r4.stdout), r4.stdout.trim());
  // 古い種類、扱い、承認の値を、突き合わせが違反にすることを確かめるため
  check('突き合わせは 1 で、古い種類と扱いと、承認の値を出す', code(r4.stdout, '突き合わせ') === '1' && /列「種類」/.test(r4.stdout) && /列「扱い」/.test(r4.stdout) && /列「承認」/.test(r4.stdout), r4.stdout.trim());
  // 状態「まだ」の行と、当たる利用者のいない呼び名の行だけを出すことを確かめるため
  check('アカウントは 1 で、状態「まだ」を出し、当たる利用者のいない呼び名の行を、ID と呼び名で出す', code(r4.stdout, 'アカウント') === '1' && /データ\.requiredData TC-001: 状態が「まだ」/.test(r4.stdout) && r4.stdout.includes('当たる利用者のいない呼び名の行: TC-002: 利用者') && !/当たる利用者のいない呼び名の行: TC-001/.test(r4.stdout), r4.stdout.trim());
  // 開いてはいけない URL の呼び出しを出し、ログインの画面だけの呼び出しは出さないことを確かめるため
  check('URL で開くは 1 で、別のテストケースの始まりの画面と、共有の部品の呼び出しと、式の引数を出し、準備情報のログインの画面だけを開く auth.setup.e2e.ts は出さない', code(r4.stdout, 'URL で開く') === '1' && r4.stdout.includes('cases/結合/結合-TC-001.e2e.ts:2: /orders/5(TC-001 が開いてよい URL: /orders)') && r4.stdout.includes('lib/services/pay.ts:2: /orders/${id}/pay(テストケースの ID を持たない部品は URL を開かない)') && /lib\/open\.ts:1: '\/books\/' \+ id/.test(r4.stdout) && !/auth\.setup/.test(r4.stdout), r4.stdout.trim());

  // 注: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形に合わない行は、テストケースの JSON が欄の形(実施する利用者、開始する画面、事前のデータ)を持つので、起きない。
  // 指摘あり(例 3 の続き): 準備情報の アカウント が、決まりと違う usersFile と、追加の仕方で始まらない addMethod と、前の形の欄(passwordFile、accounts、usages)を持つ。
  const old = path.join(tmp, 'old-account');
  makeOk(old);
  info(old, (c) => { c.アカウント.usersFile = val('/srv/projects/pw.txt'); c.アカウント.addMethod = val('seed にある'); c.アカウント.passwordFile = val('ない'); c.アカウント.accounts = []; c.アカウント.usages = []; });
  const r9b = run(old, {}, '結合');
  check('アカウントは 1 で、usersFile と addMethod の違いと、前の形の 3 つの欄を出す', code(r9b.stdout, 'アカウント') === '1' && r9b.stdout.includes('準備情報の アカウント.usersFile が「/srv/projects/pw.txt」で、e2e/secrets/users.env でない') && r9b.stdout.includes('準備情報の アカウント.addMethod が、') && ['passwordFile', 'accounts', 'usages'].every((k) => r9b.stdout.includes(`準備情報の アカウント.${k} がある`)), r9b.stdout.trim());
  info(old, (c) => { c.アカウント = { usersFile: val('e2e/secrets/users.env'), addMethod: val('追加できない: アプリに利用者を追加する手段がない') }; });
  const r9c = run(old, {}, '結合');
  check('addMethod が「追加できない: <理由>」でも、アカウントは 0', code(r9c.stdout, 'アカウント') === '0', r9c.stdout.trim());
  // 指摘あり(例 3 の続き): e2e.config.ts が、process.loadEnvFile を呼ぶか、lib/users.mjs の credentialsFromSecrets を読まないか、ないときは、アカウントが 1。
  fs.writeFileSync(path.join(old, 'e2e.config.ts'), `process.loadEnvFile('secrets/users.env');\n${CONFIG}`);
  const rcf = run(old, {}, '結合');
  check('e2e.config.ts が process.loadEnvFile を呼ぶと、アカウントが 1', code(rcf.stdout, 'アカウント') === '1' && rcf.stdout.includes('e2e.config.ts が、process.loadEnvFile を呼ぶ'), rcf.stdout.trim());
  fs.writeFileSync(path.join(old, 'e2e.config.ts'), 'export default {};\n');
  const rcn = run(old, {}, '結合');
  check('e2e.config.ts が credentialsFromSecrets を読まないと、アカウントが 1', code(rcn.stdout, 'アカウント') === '1' && rcn.stdout.includes("e2e.config.ts が、import { credentialsFromSecrets } from './lib/users.mjs'"), rcn.stdout.trim());
  fs.rmSync(path.join(old, 'e2e.config.ts'));
  const rcm = run(old, {}, '結合');
  check('e2e.config.ts がないと、アカウントが 1', code(rcm.stdout, 'アカウント') === '1' && rcm.stdout.includes('e2e.config.ts がない'), rcm.stdout.trim());
  // 指摘あり(例 3 の続き): secrets/ の利用者の「<名前> でログインする」のテストが、setup の report にない。
  const nolog = path.join(tmp, 'no-login');
  makeOk(nolog);
  const rnl = run(nolog, { FAKE_LOGINS: 'e2e-clerk' }, '結合');
  check('ログインのテストのない利用者は、アカウントが 1 で、利用者の名前と呼び名だけを出す', code(rnl.stdout, 'アカウント') === '1' && rnl.stdout.includes('利用者 e2e-manager(呼び名「店長」): 合格した「e2e-manager でログインする」のテストが') && !rnl.stdout.includes(SECRET), rnl.stdout.trim());
  // 正常(例 3 の続き): addMethod が「テストの中で作る」のときは、generated.env の利用者はテストの中で作るので、ログインのテストを求めない。
  info(nolog, (c) => { c.アカウント.addMethod = val('テストの中で作る: 店長はテストの初めに管理の画面で作る'); });
  const rit = run(nolog, { FAKE_LOGINS: 'e2e-clerk' }, '結合');
  check('addMethod が「テストの中で作る」のときは、generated.env の利用者のログインのテストがなくても、e2e-manager を出さない', !rit.stdout.includes('合格した「e2e-manager でログインする」'), rit.stdout.trim());
  check('addMethod が「テストの中で作る」のときに、lib/users.mjs が loginUsers を書き出さず、auth.setup が loginUsers を回さないと、アカウントが 1 で 2 つを出す', code(rit.stdout, 'アカウント') === '1' && rit.stdout.includes('lib/users.mjs が、loginUsers を export しない') && rit.stdout.includes('lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない'), rit.stdout.trim());
  w(nolog, 'lib/users.mjs', 'export const users = [];\nexport const loginUsers = users;\n');
  w(nolog, 'lib/auth.setup.e2e.ts', "import { loginUsers } from './users.mjs';\nfor (const u of loginUsers) await app.open('/login');\n");
  const rlu = run(nolog, { FAKE_LOGINS: 'e2e-clerk' }, '結合');
  check('lib/users.mjs が loginUsers を書き出し、auth.setup が loginUsers を回すと、その 2 つを出さない', !rlu.stdout.includes('loginUsers を export しない') && !rlu.stdout.includes('loginUsers を回さない'), rlu.stdout.trim());

  // 正常(例 8: 注文の一覧と詳細。既にある利用者): secrets/users.env の既にある利用者(引用符と注記を持つ)が、前提条件の「だれ: 管理者。」に当たる。
  // すべて 0 で、ID とパスワードを出さない。
  const PW = 'Sentinel-PW-9f3a';
  const ADMIN_ID = 'admin-login-77';
  const ADMIN = `# テスト用の環境の管理者\nE2E_USER_ADMIN_ID=${ADMIN_ID}\nE2E_USER_ADMIN_ROLE=管理者\nE2E_USER_ADMIN_PASSWORD="${PW}" # 管理者\n`;
  const ex = path.join(tmp, 'exist');
  makeOk(ex);
  replace(ex, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の一覧', 'だれ: 管理者。画面: 注文の一覧');
  w(ex, 'secrets/users.env', ADMIN);
  const LOGINS = { FAKE_LOGINS: 'admin,e2e-clerk,e2e-manager' };
  const rx = run(ex, LOGINS, '結合');
  const outX = `${rx.stdout}${rx.stderr}`;
  // 失敗の表示にもパスワードを出さないように、見張りの値に置き換える。
  check('既にある利用者が呼び名に当たるときは、準備の検査がすべて 0 で、終了コードは dbFile が「なし」の 5 で、ID とパスワードを出さない', rx.status === 5 && code(rx.stdout, 'アカウント') === '0' && code(rx.stdout, '秘密の値') === '0' && !outX.includes(PW) && !outX.includes(ADMIN_ID), outX.trim().replaceAll(PW, '<見張りの値>'));
  // 秘密の値の探し方は、setting-up-e2e-test-data の準備の検査 9 と同じ: ID が利用者の名前と同じ字のときは探さず、同じ利用者の ID と役割の字を除いてから探す。
  const own = path.join(tmp, 'own');
  makeOk(own);
  w(own, 'secrets/users.env', 'E2E_USER_SHOP_ID=shop-admin-77\nE2E_USER_SHOP_ROLE=shop_keeper\nE2E_USER_SHOP_PASSWORD=keeper\n');
  w(own, 'secrets/generated.env', 'E2E_USER_E2E_ADMIN_ID=e2e-admin\nE2E_USER_E2E_ADMIN_ROLE=管理者\nE2E_USER_E2E_ADMIN_PASSWORD=Gen-Pw-4821\n');
  w(own, 'lib/roles.mjs', "export const role = 'shop_keeper';\nexport const name = 'e2e-admin';\n");
  const ro0 = run(own, LOGINS, '結合');
  check('秘密の値は、同じ利用者の役割の字の中のパスワードと、利用者の名前と同じ字の ID を、違反にしない', code(ro0.stdout, '秘密の値') === '0', ro0.stdout.trim());
  w(own, 'lib/roles.mjs', "export const role = 'shop_keeper';\nexport const p = 'keeper';\n");
  const ro1 = run(own, LOGINS, '結合');
  check('秘密の値は、同じ利用者の役割の字を除いたあとの字に出たパスワードを、違反にし、値を出さない', code(ro1.stdout, '秘密の値') === '1' && ro1.stdout.includes('lib/roles.mjs: 秘密の値が 1 種類ある') && !`${ro1.stdout}${ro1.stderr}`.includes('Gen-Pw-4821'), ro1.stdout.trim());
  // テストの題名の中は、同じ利用者の役割の字を除かず、字をそのまま探す(題名の中の shop_keeper の keeper は違反。題名の外の shop_keeper は違反にしない)。
  w(own, 'lib/roles.mjs', "export const role = 'shop_keeper';\n");
  w(own, 'cases/結合/title.e2e.ts', "test('shop_keeper でログインする', async () => {});\n");
  const ro2 = run(own, LOGINS, '結合');
  check('秘密の値は、テストの題名の中のパスワードを、役割の字の中でも違反にし、値を出さない', code(ro2.stdout, '秘密の値') === '1' && ro2.stdout.includes('title.e2e.ts:1 のテストの題名') && !`${ro2.stdout}${ro2.stderr}`.includes('keeper でログイン'), ro2.stdout.trim());
  fs.rmSync(path.join(own, 'cases/結合/title.e2e.ts'));
  // 指摘あり: 既にある利用者のパスワードと ID が、テストのファイルと、テストの題名にある。題名は、ほかのパスワード(generated.env の値)も持つ。値も当たった字も出さない。
  w(ex, 'cases/結合/leak.e2e.ts', `test('${PW} と ${SECRET} でログインする', async () => {});\nconst id = '${ADMIN_ID}';\n`);
  const ry = run(ex, LOGINS, '結合');
  const outY = `${ry.stdout}${ry.stderr}`;
  check('秘密の値の漏れは、秘密の値が 1 で、ファイルの名前と種類の数と、場所の種類と利用者の <名前> だけを出し、どの値も当たった字も出さない', code(ry.stdout, '秘密の値') === '1' && ry.stdout.includes('cases/結合/leak.e2e.ts: 秘密の値が 3 種類ある') && ry.stdout.includes('利用者 ADMIN のパスワードの値が、cases/結合/leak.e2e.ts:1 のテストの題名 に含まれる') && ry.stdout.includes('利用者 E2E_CLERK のパスワードの値が、cases/結合/leak.e2e.ts:1 のテストの題名 に含まれる') && !outY.includes(PW) && !outY.includes(SECRET) && !outY.includes(ADMIN_ID) && !outY.includes('でログインする'), outY.trim().replaceAll(PW, '<見張りの値>').replaceAll(SECRET, '<見張りの値 2>'));
  // 指摘あり(例 8 の続き): secrets/users.env を読めないとき(フォルダ)は、秘密の値が 2 で、ファイルと理由の符号を出す。
  const gone = path.join(tmp, 'gone');
  makeOk(gone);
  fs.mkdirSync(path.join(gone, 'secrets/users.env'), { recursive: true });
  const rg2 = run(gone, {}, '結合');
  check('secrets/users.env を読めないときは、秘密の値が 2 で、ファイルと理由の符号を出す', code(rg2.stdout, '秘密の値') === '2' && rg2.stdout.includes('secrets/users.env を読めない(EISDIR)'), rg2.stdout.trim());
  // 指摘あり(例 8 の続き): 元の md が字のまま書いたパスワード(users.env にある値)が、元の md から写した突き合わせにあると、秘密の値が 1。
  // 元の md そのものは、e2e のフォルダの中にあっても(実のパスで比べて)探さない。
  const given = path.join(tmp, 'given');
  makeOk(given);
  const mdIn = path.join(given, 'cases', '結合', 'テストケース-結合.json');
  fs.writeFileSync(mdIn, caseJsonTextFromMd(fs.readFileSync(at(given, '元/テストケース-結合.md'), 'utf8').replace('| 1. 「注文」を押す。 |', `| 1. パスワードの欄に「${PW}」を入れて「注文」を押す。 |`)));
  fs.writeFileSync(path.join(given, 'cases/結合/テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': mdIn })}\n`);
  w(given, 'secrets/users.env', ADMIN.replace('E2E_USER_ADMIN_ROLE=管理者', 'E2E_USER_ADMIN_ROLE=監査役'));
  const rgv0 = run(given, LOGINS, '結合');
  check('元の md が字のまま書いたパスワードは、元の md そのものでは探さず、秘密の値が 0', code(rgv0.stdout, '秘密の値') === '0', rgv0.stdout.trim().replaceAll(PW, '<見張りの値>'));
  w(given, 'cases/結合/突き合わせ.md', `${fs.readFileSync(path.join(given, 'cases/結合/突き合わせ.md'), 'utf8')}| TC-001 | 1. パスワードの欄に「${PW}」を入れて「注文」を押す。 | 1. 「注文」を押す。 | a.ts:1 | |\n`);
  const rgv = run(given, LOGINS, '結合');
  check('元の md が字のまま書いたパスワードが突き合わせに写っていると、秘密の値が 1 で、値を出さない', code(rgv.stdout, '秘密の値') === '1' && rgv.stdout.includes('cases/結合/突き合わせ.json: 秘密の値が 1 種類ある') && !rgv.stdout.includes(PW), rgv.stdout.trim().replaceAll(PW, '<見張りの値>'));
  // 指摘あり(例 8 の続き): 同じ <名前> が 2 つのファイルの両方にあり、_ROLE の行がない利用者と、6 字より短いパスワードと、E2E_ で始まらない追加した利用者と、形の違う変数がある。名前だけを出す。
  const both = path.join(tmp, 'both');
  makeOk(both);
  w(both, 'secrets/users.env', user('E2E_CLERK', 'clerk-login', '店員', PW) + `E2E_USER_AUDIT_ID=audit-login\nE2E_USER_AUDIT_PASSWORD=${PW}\nAPI_TOKEN=${PW}\n`);
  fs.appendFileSync(path.join(both, 'secrets/generated.env'), user('CASHIER', 'cashier-x', 'レジ係', 'pw1'));
  const rb = run(both, {}, '結合');
  const outB = `${rb.stdout}${rb.stderr}`;
  check('秘密の値は 1 で、両方のファイルにある <名前> と、_ROLE の抜けと、短いパスワードと、E2E_ で始まらない追加した利用者と、形の違う変数を、名前だけで出す', code(rb.stdout, '秘密の値') === '1' && rb.stdout.includes('利用者 E2E_CLERK: secrets/users.env と secrets/generated.env の両方にある') && rb.stdout.includes('secrets/users.env: 利用者 AUDIT の E2E_USER_AUDIT_ROLE がないか、値が空') && rb.stdout.includes('secrets/generated.env: 利用者 CASHIER のパスワードが 6 字より短い') && rb.stdout.includes('secrets/generated.env: 追加した利用者 CASHIER の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない') && rb.stdout.includes('secrets/users.env: 変数 API_TOKEN が') && !outB.includes(PW) && !outB.includes(SECRET) && !outB.includes('clerk-login'), outB.trim());

  // 正常(例 9: 注文の一覧と詳細。当たる利用者のいない呼び名): 前提条件の「だれ: 管理者。」の TC-001 に、_ROLE が「管理者」の利用者が secrets/ にない。
  // TC-001 の群「[準備] 結合-TC-001」と要るデータの状態を求めず、すべて 0 で、当たる利用者のいない呼び名の行を、ID と呼び名だけで出す。
  const unused = path.join(tmp, 'unused');
  makeOk(unused);
  replace(unused, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の一覧', 'だれ: 管理者。画面: 注文の一覧');
  info(unused, (c) => { c.データ.requiredData[0].status = 'まだ'; });
  const ru = run(unused, { FAKE_PREP_IDS: 'TC-002' }, '結合');
  check('当たる利用者のいない呼び名の行と、その ID の群と状態を求めず、準備の検査がすべて 0 で、dbFile が「なし」なので、当たる利用者のいない呼び名の行があっても終了コード 5', ru.status === 5 && ru.stderr === '' && code(ru.stdout, 'アカウント') === '0' && code(ru.stdout, '計画と prep') === '0', unknownRun.stdout.trim());
  // 当たる利用者のいない呼び名の行は、TC-001 だけを出すことを確かめるため
  check('当たる利用者のいない呼び名の行を、ID と呼び名で出す', ru.stdout.includes('当たる利用者のいない呼び名の行: TC-001: 管理者') && !/当たる利用者のいない呼び名の行: TC-002/.test(ru.stdout), ru.stdout.trim());
  // 指摘あり(例 9 の続き): 同じ準備で、users.env に管理者の利用者を置くと、群と状態とログインのテストを求める。
  w(unused, 'secrets/users.env', ADMIN);
  const ru2 = run(unused, { FAKE_PREP_IDS: 'TC-002' }, '結合');
  // 利用者がいる ID には、群と状態とログインのテストを求めることを確かめるため
  check('当たる利用者のいる ID は、群と状態とログインのテストを求め、計画と prep とアカウントが 1', code(ru2.stdout, '計画と prep') === '1' && /TC-001: 「\[準備\] 結合-TC-001」のテストがない/.test(ru2.stdout) && code(ru2.stdout, 'アカウント') === '1' && ru2.stdout.includes('利用者 admin(呼び名「管理者」): 合格した「admin でログインする」のテストが') && /データ\.requiredData TC-001: 状態が「まだ」/.test(ru2.stdout) && !ru2.stdout.includes('当たる利用者のいない呼び名の行'), ru2.stdout.trim());
  // 指摘あり(例 9 の続き): 「A か B」の呼び名で、役割の 1 つ(店長)の利用者だけがいないときは、その役割を、当たる利用者のいない呼び名の行に出す。
  const half = path.join(tmp, 'half');
  makeOk(half);
  w(half, 'secrets/generated.env', user('E2E_CLERK', 'e2e-clerk', '店員', SECRET));
  const rh = run(half, { FAKE_LOGINS: 'e2e-clerk' }, '結合');
  check('「A か B」の役割の 1 つの利用者がいないときは、その役割を ID ごとに出す', rh.stdout.includes('当たる利用者のいない呼び名の行: TC-001: 店長') && rh.stdout.includes('当たる利用者のいない呼び名の行: TC-002: 店長') && !rh.stdout.includes('呼び名の行: TC-001: 店員'), rh.stdout.trim());

  // 指摘あり(例 9 の続き): 試しの実行の report.json がないときは、計画と prep が 2 で、ないファイルと、それを作る setting-up-e2e-test-data の step を出す。
  // secrets/generated.env もないときは、generated.env を書くことも出す。
  const noTry = path.join(tmp, 'no-try');
  makeOk(noTry);
  fs.rmSync(path.join(noTry, 'work/results/try/report.json'));
  const rnt = run(noTry, {}, '結合');
  check('試しの実行の report.json がないと、計画と prep が 2 で、ないファイルと作る step を出す', code(rnt.stdout, '計画と prep') === '2' && rnt.stdout.includes('work/results/try/report.json がない(setting-up-e2e-test-data の step 8-7 の') && !rnt.stdout.includes('generated.env もない'), rnt.stdout.trim());
  fs.rmSync(path.join(noTry, 'secrets/generated.env'));
  const rnt2 = run(noTry, {}, '結合');
  check('secrets/generated.env もないときは、generated.env を書くことも出す', code(rnt2.stdout, '計画と prep') === '2' && rnt2.stdout.includes('secrets/generated.env もない(追加した利用者の乱数のパスワードは、setting-up-e2e-test-data で'), rnt2.stdout.trim());

  // 指摘あり(例 4: 会議室の予約): 種類「埋める」(テストケースが決めていない値をアプリから埋めた行)は違反にし、
  // 古い表「仮に決めた点ごとの扱い」の埋めた値があっても合格にしない。表「仮に決めた点ごとの扱い」がないことは違反にしない(makeOk が持たない)。
  const fill = path.join(tmp, 'fill');
  makeOk(fill);
  replace(fill, 'cases/結合/突き合わせ.md', '| TC-001 | 一致 |', '| TC-001 | 埋める |');
  replace(fill, 'cases/結合/突き合わせ.md', `\n${PROPOSAL}`, `\n## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-1 | 会議室A | src/rooms.ts:7 |\n\n${PROPOSAL}`);
  const r10 = run(fill, {}, '結合');
  // 種類「埋める」の行を、突き合わせが違反にすることを確かめるため
  check('突き合わせは 1 で、種類「埋める」を出す', code(r10.stdout, '突き合わせ') === '1' && /列「種類」/.test(r10.stdout), r10.stdout.trim());

  // 指摘あり(例 6: 図書の返却): 前提条件の「画面:」の仮-番号の行が、画面の URL の提案を持たない(準備の検査 6 の undecided)。値を決めていない行の提案を消すと、それも出す。
  const scr = path.join(tmp, 'scr');
  makeOk(scr);
  replace(scr, '元/テストケース-結合.md', '画面: 注文の一覧(/orders)。', '画面: 注文の一覧(仮-1)。');
  replace(scr, 'cases/結合/突き合わせ.md', UNDECIDED, '');
  const r13 = run(scr, {}, '結合');
  // 画面の URL と値を決めていない行の、提案の抜けを出すことを確かめるため
  check('突き合わせは 1 で、画面の仮-番号を種類「一致」で持つ行と、画面の URL と値の提案のない行を出す', code(r13.stdout, '突き合わせ') === '1' && /TC-001: 列「前提条件の「画面:」」に、テストケースが決めていない値か画面の URL があり/.test(r13.stdout) && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(r13.stdout) && /TC-002: テストケースが値を決めていない行で/.test(r13.stdout), r13.stdout.trim());
  replace(scr, 'cases/結合/突き合わせ.md', '| TC-001 | 一致 |', '| TC-001 | 値を決めていない |');
  w(scr, 'cases/結合/突き合わせ.md', `${fs.readFileSync(path.join(scr, 'cases/結合/突き合わせ.md'), 'utf8')}| TC-001 | 画面: 注文の一覧(仮-1)。 | 画面: 注文の一覧(/orders)。 | テストケースが画面の URL を決めていない(仮-1)。docs/設計/注文.md:3 | |\n${UNDECIDED}`);
  w(scr, 'cases/結合/結合-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r14 = run(scr, {}, '結合');
  check('画面の仮-番号の行が提案を持ち、URL を開かないなら、突き合わせと URL で開くは 0', code(r14.stdout, '突き合わせ') === '0' && code(r14.stdout, 'URL で開く') === '0', r14.stdout.trim());
  // 指摘あり(例 6 の続き): 画面の仮-番号の TC-001 が、試しのテストのファイルを持つ。
  w(scr, 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r14b = run(scr, {}, '結合');
  // 画面の URL を決めていない行の試しのファイルだけを、挙げることを確かめるため
  check('突き合わせは 1 で、画面の URL を決めていない行の試しのテストのファイルを出す', code(r14b.stdout, '突き合わせ') === '1' && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル work\/\.e2e\/try-files\/試し-結合-TC-001\.e2e\.ts がある/.test(r14b.stdout) && !/TC-002: 前提条件の「画面:」の URL を/.test(r14b.stdout), r14b.stdout.trim());
  fs.rmSync(path.join(scr, 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts'));

  // 指摘あり(例 7: 注文の一覧): 括弧のない画面の行が、画面の URL の提案を持たない(準備の検査 6)。
  const bare = path.join(tmp, 'bare');
  makeOk(bare);
  replace(bare, '元/テストケース-結合.md', '画面: 注文の一覧(/orders)。', '画面: 注文の一覧。');
  w(bare, 'cases/結合/結合-TC-001.e2e.ts', "await screen.getByRole('link', '注文').tap();\n");
  const r15 = run(bare, {}, '結合');
  // 括弧のない画面の行は提案の抜けを出し、URL の確かめは違反にしないことを確かめるため
  check('突き合わせは 1 で、括弧のない画面の行の、画面の URL の提案の抜けを出す', code(r15.stdout, '突き合わせ') === '1' && /TC-001: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(r15.stdout) && code(r15.stdout, 'URL で開く') === '0', r15.stdout.trim());

  // 指摘あり(レビュー 3 の 2、例 1 の続き: 注文の一覧と詳細): 直下の nav.ts を読んで別の画面を開くテストと、直下の設定を型でなく読む部品と、
  // e2e のフォルダの node_modules のほかのパッケージと、auth.setup の最初で途中の画面を開く形。
  const top = path.join(tmp, 'top');
  makeOk(top);
  w(top, 'nav.ts', "export const go = (app) => app.open('/orders/7/pay');\n");
  w(top, 'cases/結合/結合-TC-001.e2e.ts', "import { go } from '../../nav.ts';\nimport type config from '../../e2e.config.ts';\nawait app.open('/orders');\nawait go(app);\n");
  w(top, 'lib/services/order.ts', "import config from '../../e2e.config.ts';\nimport { helper } from 'order-helper';\nexport const order = { id: 1 };\n");
  w(top, 'lib/auth.setup.e2e.ts', "await app.open('/orders/7/pay');\nawait app.open('/login');\n");
  const r16 = run(top, {}, '結合');
  check('URL で開くは 1 で、直下の nav.ts の import と、直下の設定の型でない import と、ほかのパッケージと、auth.setup の途中の画面を出し、型だけの import は出さない',
    code(r16.stdout, 'URL で開く') === '1'
    && r16.stdout.includes('cases/結合/結合-TC-001.e2e.ts:1: import ../../nav.ts(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)')
    && !r16.stdout.includes('cases/結合/結合-TC-001.e2e.ts:2:')
    && r16.stdout.includes('lib/services/order.ts:1: import ../../e2e.config.ts(e2e のフォルダの直下は')
    && r16.stdout.includes('lib/services/order.ts:2: import order-helper(パッケージは node: と e2e と @e2e-dev/web だけを読み')
    && r16.stdout.includes('lib/auth.setup.e2e.ts:1: /orders/7/pay(auth.setup が開いてよい URL: /login、/orders)')
    && !r16.stdout.includes('lib/auth.setup.e2e.ts:2:'), r16.stdout.trim());
  // 指摘あり(レビュー 3 の 2): 準備情報の ログイン.urls が 2 つの欄を持たない。
  makeOk(top);
  info(top, (c) => { c.ログイン.urls = {}; });
  const r17 = run(top, {}, '結合');
  check('URL で開くは 1 で、準備情報の ログイン.urls の 2 つの欄の抜けを出す', code(r17.stdout, 'URL で開く') === '1' && r17.stdout.includes('準備情報.json に、ログイン.urls.loginUrl の値がない') && r17.stdout.includes('準備情報.json に、ログイン.urls.homeUrl の値がない'), r17.stdout.trim());
  // 正常(レビュー 3 の 2 の「起きたこと 3」): データの項目の名前の open と location、URL を開かない部品の関数、環境変数の頭を付けた URL は、違反にしない。
  makeOk(top);
  w(top, 'cases/結合/結合-TC-001.e2e.ts', [
    "import fs from 'node:fs/promises';",
    "import { open } from '../../lib/services/db.ts';",
    "await app.open(process.env.E2E_BASE_URL + '/orders');",
    'const shown = order.open;',
    'const { open: isOpen } = order;',
    "const location = '受付';",
    'await services.account.open(order.id);',
    "const h = await fs.open('data.txt', 'r');",
    "const db = await open({ file: 'e2e.db' });",
    '',
  ].join('\n'));
  w(top, 'lib/services/db.ts', 'export const open = async (o) => o;\n');
  const r18 = run(top, {}, '結合');
  check('URL で開くは 0 で、order.open、{ open: isOpen }、const location、services.account.open、fs.open、部品の open({...})、環境変数の頭を付けた URL を違反にしない', code(r18.stdout, 'URL で開く') === '0', r18.stdout.trim());
  // 指摘あり(レビュー 3 の 8): const { open } = app; open(...) の違反は 1 行に 1 回だけ出し、準備の確かめのファイルで群を閉じたあとの最上段の呼び出しは、どの ID のものでもない。
  makeOk(top);
  w(top, 'cases/結合/結合-TC-001.e2e.ts', "const { open } = app; open('/orders/9');\n");
  w(top, 'cases/結合/準備の確かめ.e2e.ts', "describe('[準備] 結合-TC-001', () => {\n  test('a', async () => { await app.open('/orders'); });\n});\nawait app.open('/orders');\n");
  const r19 = run(top, {}, '結合');
  const lines19 = r19.stdout.split('\n');
  check('URL で開くは 1 で、1 行の分割代入と呼び出しの違反を 1 回だけ出す', code(r19.stdout, 'URL で開く') === '1' && lines19.filter((l) => l.startsWith('cases/結合/結合-TC-001.e2e.ts:1:')).length === 1, r19.stdout.trim());
  check('URL で開くは、群を閉じたあとの最上段の呼び出しを、ID を持たない呼び出しとして出し、群の中の呼び出しは出さない', r19.stdout.includes('cases/結合/準備の確かめ.e2e.ts:4: /orders(テストケースの ID を持たない部品は URL を開かない)') && !r19.stdout.includes('cases/結合/準備の確かめ.e2e.ts:2:'), r19.stdout.trim());

  // 指摘あり(レビュー 3 の 3、例 1 の続き: 注文の一覧と詳細。サーバーの DB): 表 1 つだけを手で書いた counts.json は、問い合わせの文と消した行の記録がないので、計画と prep は 1。
  const one = path.join(tmp, 'one');
  makeOk(one);
  w(one, 'work/results/try/counts.json', JSON.stringify({ startedAt: '2026-12-08T01:00:05Z', tables: ['orders'], before: { orders: 3 }, after: { orders: 3 } }));
  const r20 = run(one, {}, '結合');
  // 手で書いた記録の、問い合わせの文と消した行の抜けを出すことを確かめるため
  check('表 1 つだけを手で書いた counts.json(サーバーの DB)は、計画と prep が 1 で、問い合わせの文と消した行の抜けを出す', code(r20.stdout, '計画と prep') === '1' && /listQuery「」が、準備情報の データ\.counting\.listQuery と違う/.test(r20.stdout) && /removed\(removeLoginRows が表ごとに消した行の数\)がない/.test(r20.stdout) && /sessions: 準備情報の データ\.cleanupRows の表が/.test(r20.stdout), r20.stdout.trim());
  // 指摘あり(例 2 と構成の違う例: 図書の貸し出しと返却。ファイルの DB): 準備の検査が DB のファイルから表の一覧を読み、表 1 つだけの counts.json を出す。
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(path.join(one, 'work/.e2e-db'), { recursive: true });
  const db = new DatabaseSync(path.join(one, 'work/.e2e-db', 'test.db'));
  db.exec('CREATE TABLE books (id TEXT); CREATE TABLE loans (id TEXT); CREATE TABLE tokens (id TEXT);');
  db.close();
  const Q2 = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'";
  info(one, (c) => { c.データ.counting = { listQuery: val(Q2), dbFile: val('work/.e2e-db/test.db') }; c.データ.cleanupRows = [{ id: 'tokens', name: 'tokens', value: 'テスト用アカウントの ID の行', evidence: EV }]; });
  w(one, 'lib/services/order.ts', `export const order = { id: 1 };\nexport const LIST_TABLES_QUERY = \`${Q2}\`;\n`);
  const C2 = { startedAt: '2026-12-08T01:00:05Z', tables: ['books', 'loans', 'tokens'], listQuery: Q2, before: { books: 2, loans: 0, tokens: 0 }, after: { books: 2, loans: 0, tokens: 0 }, removed: { tokens: 2 } };
  w(one, 'work/results/try/counts.json', JSON.stringify(C2));
  const r21 = run(one, {}, '結合');
  check('ファイルの DB の表の一覧と同じ tables の counts.json は、計画と prep が 0', code(r21.stdout, '計画と prep') === '0', r21.stdout.trim());
  // 正常(図書の貸し出しと返却。ファイルの DB): dbFile があるファイルを指し、当たる利用者のいない呼び名の行がないときは、終了コード 0 で、標準エラーに何も出さない。
  check('すべて合格で、dbFile があるファイルを指し、当たる利用者のいない呼び名の行がないときは 0', r21.status === 0 && r21.stderr === '' && !r21.stdout.includes('当たる利用者のいない呼び名の行'), `終了コード ${r21.status}、${r21.stdout.trim()}${r21.stderr}`);
  // 正常(ファイルの DB の続き): 同じ準備で、TC-001 の呼び名「管理者」に当たる利用者がいないときは、終了コード 0 のまま、標準エラーに何も出さず、その行と、保留にする理由の行(対応のファイルに足す行の形つき)を出す。
  const fileDb = path.join(tmp, 'file-db');
  // 元の md は e2e のフォルダの外(<e2e のフォルダ>-docs/)にあるので、それも写す。replace が場所のファイルを写した先の md に書き直す。
  fs.cpSync(one, fileDb, { recursive: true });
  fs.cpSync(`${one}-docs`, `${fileDb}-docs`, { recursive: true });
  w(fileDb, 'work/results/try/counts.json', JSON.stringify(C2));
  // 写したときに変わった report.json の時刻を、counts.json の startedAt のあとに戻す。
  fs.utimesSync(path.join(fileDb, 'work/results/try/report.json'), new Date('2026-12-08T01:10:00Z'), new Date('2026-12-08T01:10:00Z'));
  replace(fileDb, '元/テストケース-結合.md', 'だれ: 店員か店長。画面: 注文の一覧', 'だれ: 管理者。画面: 注文の一覧');
  info(fileDb, (c) => { c.データ.requiredData[0].status = 'まだ'; });
  const r21b = run(fileDb, { FAKE_PREP_IDS: 'TC-002' }, '結合');
  check('すべて合格で、dbFile があるファイルを指し、当たる利用者のいない呼び名の行があるときも 0 で、行と、保留にする理由の行を出す', r21b.status === 0 && r21b.stderr === '' && r21b.stdout.includes('当たる利用者のいない呼び名の行: TC-001: 管理者') && r21b.stdout.includes('保留にする理由: TC-001: 呼び名の対応が無い。') && r21b.stdout.includes('{ "呼び名": "管理者", "役割": "<利用者のファイルの役割の名前>" }') && names.every((n) => code(r21b.stdout, n) === '0'), `終了コード ${r21b.status}、${r21b.stdout.trim()}${r21b.stderr}`);
  // 利用者の呼び名.json の対応で「管理者」を役割「店員」に引くと、当たる利用者のいない呼び名の行は出ず、呼び名の役割の行に引いた役割を出す。
  w(fileDb, 'info/利用者の呼び名.json', JSON.stringify({ 持ち主: 'プロジェクトが持つ。スキルは上書きしない', 対応: [{ 呼び名: '管理者', 役割: '店員' }] }));
  const r21c = run(fileDb, { FAKE_PREP_IDS: 'TC-002' }, '結合');
  check('対応のファイルで引いた役割に利用者がいるときは、当たる利用者のいない呼び名の行を出さず、呼び名の役割の行を出す', !r21c.stdout.includes('当たる利用者のいない呼び名の行') && !r21c.stdout.includes('保留にする理由') && r21c.stdout.includes('呼び名の役割: 管理者: 店員'), r21c.stdout.trim());
  w(one, 'work/results/try/counts.json', JSON.stringify({ ...C2, tables: ['books'], before: { books: 2 }, after: { books: 2 } }));
  const r22 = run(one, {}, '結合');
  // DB のファイルにある表が記録から抜けていると、表の名前を出すことを確かめるため
  check('表 1 つだけを手で書いた counts.json(ファイルの DB)は、計画と prep が 1 で、DB のファイルにある表の抜けを出す', code(r22.stdout, '計画と prep') === '1' && /loans: DB のファイルにあり、/.test(r22.stdout) && /tokens: DB のファイルにあり、/.test(r22.stdout), r22.stdout.trim());
  // checkCounts は、3 本のスキルが同じ中身で持つ e2e-code-scan.mjs の 1 つを使う(中身の一致は e2e-code-scan-copy.test.mjs が確かめる)。
  {
    const src = fs.readFileSync(script, 'utf8');
    check('check-preparation-gates.mjs は checkCounts を e2e-code-scan.mjs から読み、自分では定義しない', /^import \{[^}]*\bcheckCounts\b[^}]*\} from '\.\/e2e-code-scan\.mjs';$/m.test(src) && !/function checkCounts\b/.test(src), 'import の行か定義を確かめる');
  }

  // needsFrom も同じ 1 つを使う。提案に回す行の決め方が、setting-up-e2e-test-data と食い違わないようにするため。
  {
    const src = fs.readFileSync(script, 'utf8');
    check('check-preparation-gates.mjs は needsFrom を e2e-code-scan.mjs から読み、自分では定義しない', /^import \{[^}]*\bneedsFrom\b[^}]*\} from '\.\/e2e-code-scan\.mjs';$/m.test(src) && !/function needsFrom\b/.test(src), 'import の行か定義を確かめる');
  }

  // 注: undecidedRows を、setting-up-e2e-test-data の check-e2e-setup.mjs と 1 字ずつ比べるテストは外した。テストケースの JSON の欄を読む形に変わったため。

  // counts.json がないときは、読むファイルがないの 2 でなく、不合格の 1 にする。
  fs.rmSync(path.join(ng, 'work/results/try/counts.json'));
  const r5 = run(ng, {}, '結合');
  // counts.json がないときは、読むファイルなしでなく不合格にすることを確かめるため
  check('counts.json がないと、計画と prep は 1', code(r5.stdout, '計画と prep') === '1' && /work\/results\/try\/counts\.json: 読めないか、JSON でない/.test(r5.stdout), r5.stdout.trim());

  // git の除外: git の除外の行は git のルートからのパスで読まれるので、アプリのリポジトリが git のルートの下のフォルダのときは、git のルートからのパスの行だけが効くことを確かめるため
  const gitRoot = path.join(tmp, 'git-root');
  const nested = path.join(gitRoot, 'apps', 'shop', 'e2e');
  makeOk(nested);
  const gitEnv = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  spawnSync('git', ['init', '-q', gitRoot], { env: { ...process.env, ...gitEnv } });
  const secretsGate = (line) => {
    fs.mkdirSync(path.join(gitRoot, '.git', 'info'), { recursive: true });
    fs.writeFileSync(path.join(gitRoot, '.git', 'info', 'exclude'), line);
    return run(nested, gitEnv, '結合');
  };
  const byApp = secretsGate('e2e/secrets/\n');
  check('git のルートの下のアプリで、アプリからのパスの行だけのとき、秘密の値は 1', code(byApp.stdout, '秘密の値') === '1' && byApp.stdout.includes('secrets/ が、git の除外にない'), byApp.stdout.trim());
  const byEnv = secretsGate('*.env\n');
  check('*.env の行だけのとき、秘密の値は 1', code(byEnv.stdout, '秘密の値') === '1' && byEnv.stdout.includes('secrets/ が、git の除外にない'), byEnv.stdout.trim());
  const byRoot = secretsGate('apps/shop/e2e/secrets/\n');
  check('git のルートの下のアプリで、git のルートからのパスの行があるとき、秘密の値は 0', code(byRoot.stdout, '秘密の値') === '0', byRoot.stdout.trim());

  // 呼び出しの誤り: 工程がない。読むファイルがない(準備情報.json、表「テストケースの修正の提案」)。
  // 件数の確かめ(setting-up-e2e-test-data と同じ形の写し)は、準備情報.json を読めないときを違反の 1 にする。
  const r2 = run(ok, {});
  check('工程がないと 2', r2.status === 2 && r2.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r2.status}`);
  const miss = path.join(tmp, 'miss');
  makeOk(miss);
  fs.rmSync(path.join(miss, 'info/準備情報.json'));
  const r3 = run(miss, {}, '結合');
  const first = r3.stdout.split('\n')[0];
  check('準備情報がないと 2 で、1 行目に理由', r3.status === 2 && first.includes('アカウント') && first.includes('準備情報.json'), `終了コード ${r3.status}、1 行目 ${first}`);
  check('準備情報を読む準備の検査のうち、アカウントと URL で開くが 2 で、計画と prep は 1', code(r3.stdout, '計画と prep') === '1' && code(r3.stdout, 'アカウント') === '2' && code(r3.stdout, 'URL で開く') === '2' && code(r3.stdout, 'pins') === '0', r3.stdout.trim());
  // 終了コード 2 のときは、中止の理由に、不合格の準備の検査の名前の一覧と、標準出力の 1 行目を括弧で添える。
  const err3 = r3.stderr.split('\n');
  const failed3 = names.filter((n) => code(r3.stdout, n) !== '0').join('、');
  check('終了コード 2 のときは、標準エラーに、標準出力の 1 行目を添えた理由とユーザーが次にすることの 2 行を出す', err3[0] === `理由: 準備の検査 ${failed3} の終了コードが 0 でない(${first})。` && err3[1].startsWith('ユーザーが次にすること: setting-up-e2e-test-data で、'), r3.stderr);
  const err2 = r2.stderr.split('\n');
  check('工程がないときも、標準エラーに理由とユーザーが次にすることの 2 行を出す', err2[0].startsWith('理由: 準備の検査を実行できない(呼び出しの誤り: ') && err2[1].startsWith('ユーザーが次にすること: '), r2.stderr);
  makeOk(miss);
  const mj = path.join(miss, 'cases/結合/突き合わせ.json');
  const mo = JSON.parse(fs.readFileSync(mj, 'utf8'));
  delete mo.テストケースの修正の提案;
  fs.writeFileSync(mj, JSON.stringify(mo));
  const r6 = run(miss, {}, '結合');
  // 提案の欄の配列がない突き合わせは、終了コード 2 で理由を出すことを確かめるため
  check('欄「テストケースの修正の提案」がないと、突き合わせは 2', code(r6.stdout, '突き合わせ') === '2' && /欄「テストケースの修正の提案」の配列がない/.test(r6.stdout), r6.stdout.trim());
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
