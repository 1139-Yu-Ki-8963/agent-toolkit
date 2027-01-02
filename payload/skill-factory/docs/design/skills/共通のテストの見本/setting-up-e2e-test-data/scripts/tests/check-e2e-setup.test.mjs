#!/usr/bin/env node
// 目的: 準備の検査の確かめごとに、合格と不合格の形と、ID とパスワードの値が出力に出ないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/e2eを動かす.json の行 check と、準備の検査/ の決まり
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 準備の検査のテスト。一時のフォルダを e2e のフォルダ(info/、lib/、cases/<工程>/、secrets/、work/ の置き場)として作り、終わりに消す。
// 利用者は secrets/users.env と secrets/generated.env に E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行で置き、ID とパスワードの値が出力に出ないかも確かめる。
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { jsonFor } from './fixtures-json.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = [path.join(scripts, '../../共通/scripts/shared/e2eを動かす.mjs'), path.join(scripts, '決まり/e2eを動かす.json'), 'check'];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
// 一時のフォルダの上の git のリポジトリを見ないように、git の探す範囲を一時のフォルダまでにする。
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: path.dirname(tmp) };
// 失敗の文は標準エラー、注記と合格の行は標準出力に出るので、確かめの多くは両方をつないだ stdout を見る。分けて見る確かめは runRaw を使う。
const runRaw = (...a) => spawnSync(process.execPath, [...script, tmp, ...a], { encoding: 'utf8', env: gitEnv });
// accounts は、準備情報の アカウント.roles が users.env の役割と 1 行ずつ揃うかも見る。accounts の確かめの多くは役割の一覧を見ない形なので、
// 準備情報の roles が空の配列か、このテストが埋めた行だけのときに、users.env の 3 行がそろう利用者の _ROLE の一覧(重ねない)で埋めてから流す。roles を埋めた形の確かめは、空でない roles を書く。
const syncRoles = (infoRel) => {
  const ip = path.join(tmp, infoRel);
  const up = path.join(tmp, 'secrets', 'users.env');
  if (!fs.existsSync(ip) || !fs.existsSync(up)) return;
  let d;
  try { d = JSON.parse(fs.readFileSync(ip, 'utf8')); } catch { return; }
  const acc = d?.categories?.アカウント;
  if (!Array.isArray(acc?.roles) || !acc.roles.every((x) => x.description === 'できる仕事')) return;
  const env = parseEnv(fs.readFileSync(up, 'utf8'));
  // users.env の変数の名前から利用者の名前を重なりなく取り出し、順を固定するために並べ替える
  const keys = [...new Set(Object.keys(env).map((k) => k.match(/^E2E_USER_([A-Za-z0-9_]+)_(ID|ROLE|PASSWORD)$/)?.[1]).filter(Boolean))].sort();
  const roles = [...new Set(keys.filter((k) => ['ID', 'ROLE', 'PASSWORD'].every((x) => (env[`E2E_USER_${k}_${x}`] ?? '') !== '')).map((k) => env[`E2E_USER_${k}_ROLE`]))];
  acc.roles = roles.map((name, i) => ({ id: `role-${i + 1}`, name, description: 'できる仕事', evidence: EV }));
  fs.writeFileSync(ip, JSON.stringify(d, null, 2));
};
const run = (...a) => { if (a[0] === 'accounts') syncRoles(a[2]); const r = runRaw(...a); return { ...r, stdout: r.stdout + r.stderr, out: r.stdout, err: r.stderr }; };
// 見本は表の字で書き、書く先のパスで、テストケース、突き合わせ、テストデータの計画の JSON に直して書く(fixtures-json.mjs)
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), jsonFor(p, s)); };
const rm = (p) => fs.rmSync(path.join(tmp, p), { recursive: true, force: true });
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const report = (results, startedAt = '2026-12-01T00:00:00.000Z') => JSON.stringify({ run: { status: 'passed', startedAt, summary: {}, errors: [], results: results.map(([titlePath, status]) => ({ selected: true, kind: 'test', titlePath, status })) } });
// 突き合わせ(cases/<工程>/突き合わせ.json)と、前の写し(work/.e2e/突き合わせ-<工程>.前.json)のパス。テストごとの形は、工程のフォルダの名前で分ける。
const M = (s) => `cases/${s}/突き合わせ.json`;
const P = (s) => `work/.e2e/突き合わせ-${s}.前.json`;

// ── secrets/ の 2 つのファイルの作り方。利用者は [<名前>, _ROLE, _ID, _PASSWORD] の配列。null のファイルは置かない。──
const env3 = ([key, role, id, pw]) => `E2E_USER_${key}_ID=${id}\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=${pw}\n`;
const sec = (users, gen = null) => { rm('secrets'); if (users) w('secrets/users.env', users.map(env3).join('')); if (gen) w('secrets/generated.env', gen.map(env3).join('')); };
const U_CLERK = ['CLERK', '店員', 'clerk.k7q2', 'Zq9-clerk-Xw7'];
const U_MANAGER = ['MANAGER', '店長', 'manager.p3v8', 'Zq9-manager-Yt4'];
const S1 = [U_CLERK, U_MANAGER];
// 出力が、ID とパスワードの値を持たないかを見る。
const VALUES = [U_CLERK, U_MANAGER].flatMap(([, , id, pw]) => [id, pw]);
const noValues = (out, vals = VALUES) => !vals.some((x) => out.includes(x));

// ── 準備情報.json の作り方。build-preparation-info.mjs の SCHEMA に合う最小の形(架空のアプリ「注文の店」)を作り、テストごとに必要な欄だけを変える。──
const EV = [{ source: { file: 'README.md', line: 1 } }];
const v = (value) => ({ value, evidence: EV });
let seq = 0;
const nid = (p) => `${p}${seq++}`;
// データ.requiredData の行(状態は「できている」)。
const need = (name, caseIds, o = {}) => ({ id: nid('d'), name, caseIds, status: 'できている', evidence: EV, ...o });
const scr = (name, url) => ({ id: nid('s'), name, url, howToReach: 'メニュー', paramSource: 'なし', opened: 'できている', evidence: EV });
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];
const Q0 = "SELECT name FROM sqlite_master WHERE type = 'table'";
const infoBase = () => ({
  meta: { title: '注文の店 E2E テスト準備情報', subtitle: 'テスト用の環境、アカウント、画面、データ、実行の方法', app: '注文の店', sources: ['README.md'] },
  プロジェクトが持つ部品: [],
  categories: {
    環境: { shape: { shape: v('実行のたびに立てて止める'), runningUrl: v('なし') }, facts: [], processes: [] },
    ログイン: { urls: { loginUrl: v('/login'), homeUrl: v('/home') }, facts: [], elements: [] },
    アカウント: { usersFile: v('e2e/secrets/users.env'), addMethod: v('e2e の seed で追加する'), roles: [] },
    画面: { language: { locale: v('ja-JP'), configSpec: v("web({ browser: 'chromium', locale: 'ja-JP' })") }, facts: [{ id: 'path-head', name: '公開パスの頭', value: 'なし', evidence: EV }], screens: [], caseScreens: [] },
    画面の部品: { components: PART_KINDS.map((k) => ({ id: nid('c'), name: `${k}(注文の一覧)`, structure: '画面の中の部品', locator: "getByRole('button')", wait: '出るまで待つ', quirk: 'なし', evidence: EV })) },
    データ: {
      kinds: [],
      db: { kind: v('sqlite'), command: v('sqlite3 work/.e2e-db/test.db'), checkColumn: v('orders: note'), marker: v('E2E-') },
      counting: { listQuery: v(Q0), dbFile: v('なし') },
      cleanupRows: [], dbAccess: [], states: [], requiredData: [],
    },
    アプリの前提: { premises: [] },
    テストの実行: { commands: [], rules: [], outsideSandbox: [] },
    根拠: { files: [] },
    情報の置き場所: { locations: [] },
    初回の準備: { prerequisites: [], steps: [] },
    依存と外部サービス: { deps: [] },
    既知の初期状態: { facts: [] },
    確認の方法: { checks: [], next: [] },
    つまずきやすい点: { pitfalls: [] },
    用語: { terms: [] },
  },
});
// データ.requiredData を置く。
const datas = (ds = []) => (d) => { d.categories.データ.requiredData = ds; };
// アカウント.addMethod を変える。
const addBy = (m) => (d) => { d.categories.アカウント.addMethod = v(m); };
// 準備情報.json を書き、そのパスを返す。change は、最小の形の値を変える関数(1 つか配列)。
const wi = (p, ...changes) => { const d = infoBase(); for (const f of changes.flat()) if (f) f(d); w(p, JSON.stringify(d, null, 2)); return p; };

// ── e2e.config.ts と lib/users.mjs(準備のファイルの雛形の最小の字)。──
const CONF = "import { defineConfig } from 'e2e';\nimport { credentialsFromSecrets } from './lib/users.mjs';\n\nexport default defineConfig({\n  tests: ['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts'],\n  output: 'work/.e2e',\n  credentials: credentialsFromSecrets(),\n});\n";
const conf = (s = CONF) => w('e2e.config.ts', s);
const USERS_LIB = [
  "import { existsSync, readFileSync } from 'node:fs';",
  "import { parseEnv } from 'node:util';",
  "const FILES = ['../secrets/users.env', '../secrets/generated.env'].map((p) => new URL(p, import.meta.url));",
  "const nameOf = (key) => key.toLowerCase().replaceAll('_', '-');",
  'function readUsers(file, dropIncomplete) {',
  '  if (!existsSync(file)) return [];',
  "  const env = parseEnv(readFileSync(file, 'utf8'));",
  "  const whole = (k) => ['ID', 'ROLE', 'PASSWORD'].every((x) => (env[`E2E_USER_${k}_${x}`] ?? '') !== '');",
  // 書き込む lib/users.mjs が、_ID で終わる変数の名前から利用者の名前を取り出せるようにするため
  '  const keys = Object.keys(env).map((k) => k.match(/^E2E_USER_([A-Z0-9_]+)_ID$/)?.[1]).filter(Boolean).filter((k) => !dropIncomplete || whole(k)).sort();',
  "  return keys.map((key) => ({ name: nameOf(key), role: env[`E2E_USER_${key}_ROLE`] ?? '', username: env[`E2E_USER_${key}_ID`], password: env[`E2E_USER_${key}_PASSWORD`] ?? '' }));",
  '}',
  'const [existing, added] = FILES.map((f, i) => readUsers(f, i === 0));',
  'export const users = [...existing, ...added].map(({ name, role }) => ({ name, role }));',
  'export function userFor(role) {',
  '  const u = users.find((x) => x.role === role);',
  '  if (!u) throw new Error(`利用者がいない: ${role}`);',
  '  return u.name;',
  '}',
  'export function credentialsFromSecrets() {',
  '  return Object.fromEntries([...existing, ...added].map((u) => [u.name, { username: u.username, password: u.password }]));',
  '}',
  'const ADDED_IN_TEST = false;',
  'export const loginUsers = (ADDED_IN_TEST ? existing : [...existing, ...added]).map(({ name, role }) => ({ name, role }));',
  'export async function addUser(db) {',
  '  for (const u of added) { /* <このアプリで u.username と u.password の利用者を、u.role の役割で、db で追加する> */ }',
  '}',
  'export async function removeUsers(db) {',
  '  for (const u of added) { /* <このアプリから u.username の利用者を、db で消す> */ }',
  '}',
  '',
].join('\n');
const usersLib = (s = USERS_LIB) => w('lib/users.mjs', s);

// URL の確かめだけを、元の JSON(e2e のフォルダの外に置く形で、名前は工程を持たない)と準備情報.json と、lib/、cases/、work/.e2e/try-files/ のファイルを作り直して実行する。
// 工程は、元の JSON の 1 行目の見出し「# <工程>のテストケース」から読む。change は準備情報.json の値を変える関数(ないときは、ログインの URL が /login と /home)。
// 作り直すときは、3 つのフォルダのコードのファイルを消す(lib/users.mjs と、cases/<工程>/ の md は残す)。
const CODE = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;
const rmCode = () => {
  const go = (p) => {
    const full = path.join(tmp, p);
    if (!fs.existsSync(full)) return;
    if (fs.statSync(full).isDirectory()) { for (const n of fs.readdirSync(full)) go(`${p}/${n}`); if (fs.readdirSync(full).length === 0) fs.rmdirSync(full); }
    else if (CODE.test(p) && p !== 'lib/users.mjs') fs.rmSync(full);
  };
  ['lib', 'cases', 'work/.e2e/try-files'].forEach(go);
};
const urls = (md, change, files, stage = '結合') => {
  rmCode();
  w('元/URL の元.json', `# ${stage}のテストケース\n\n${md}`);
  wi('info/準備情報-URL.json', change);
  for (const [p, s] of Object.entries(files)) w(p, s);
  return run('urls', '元/URL の元.json', 'info/準備情報-URL.json');
};
try {
  sec(S1);
  conf();
  usersLib();
  // 例 1(注文の一覧と詳細): 呼び名「店員か店長」は役割ごとの利用者(店員と店長)で、呼び名「店員」は店員の利用者で引く。TC-004 は前提条件が形に合わない。
  const MD1 = '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| TC-001 | だれ: 店員か店長。画面: 注文の一覧(/orders?status=open)。データ: 注文が 1 件ある。 | なし |\n'
    + '| TC-002 | だれ: 店員。画面: 注文の詳細(https://shop.example.com/orders/:id、仮-1)。データ: 注文が 2 件ある。 | TC-001 |\n'
    + '| TC-003 | だれ: 店員。画面: 決済(仮-2)。データ: 注文が 2 件ある。 | TC-002 |\n'
    + '| TC-004 | だれ: 店員。画面: 注文の一覧(/orders)。データ: TC-003 で作った注文が 1 件ある。 | TC-003 |\n';
  w('元/テストケース-結合.json', MD1);
  w(M('結合'), `# 結合の突き合わせ\n\n| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 値を決めていない | 合う |\n| TC-003 | 一致 | 合う |\n| TC-004 | 不一致 | 合わない |\n\n${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | docs/設計.md:120 | |\n`);
  const DS1 = () => [need('注文が 1 件ある', ['TC-001']), need('注文が 2 件ある', ['TC-002', 'TC-003'])];
  wi('info/準備情報.json', datas(DS1()), (d) => { d.categories.画面.screens = [scr('注文の一覧', '/orders?status=open'), scr('決済', '/orders/:id/pay')]; });
  check('table の keys と正規表現が合う', run('table', M('結合'), '-', '--keys', 'ID', '元/テストケース-結合.json', '-', 'ID', 'つながり=^(合う|なし|合わない)$').status === 0);
  check('table の正規表現が合わないと 1', run('table', M('結合'), '-', '種類=^一致$').status === 1);
  check('table は 0 行の提案の表を --allow-empty で受け、列を確かめる', run('table', M('結合'), 'テストケースの修正の提案', '--allow-empty', 'ID=.', '元の文=.', '直す案=.', '根拠=.').status === 0);
  check('link は「合わない」と提案の行の組を合格にする', run('link', '元/テストケース-結合.json', M('結合')).status === 0);
  w(M('単体'), `| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 一致 | 合う |\n| TC-003 | 一致 | 合う |\n| TC-004 | 一致 | 合わない |\n\n${PROPOSAL}`);
  const ln = run('link', '元/テストケース-結合.json', M('単体'));
  // 出力の行を、一部の字「TC-004: つながりが「合わない」」で見分けるため
  check('link は提案の行のない「合わない」を出す', ln.status === 1 && /TC-004: つながりが「合わない」/.test(ln.stdout));
  // link の「割れたまま」(例 1 の続き): 判定者を追加しても同数のまま残った、つながりの件(TC-002)と不具合の候補の件(TC-003)。
  const SPLIT2 = '| TC-002 | データ: 注文が 2 件ある。 | データ: <決める値: TC-001 の期待結果のあとの注文の件数>。 | 判定が割れたまま(判定者 1: 合う、判定者 2: 数えない、判定者 3: 合わない)。判定者 1: docs/設計.md:10、判定者 3: docs/設計.md:12 | |\n';
  const SPLIT3 = '| TC-003 | 1. 決済に「支払い済み」と出る。 | 1. 決済に「<決める値: 支払いのあとの状態の名前>」と出る。 | 判定が割れたまま(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。判定者 1: docs/設計.md:20、判定者 2: docs/設計.md:22 | |\n';
  const splitMatch = (rows) => `| ID | 種類 | 不具合の候補 | つながり |\n|---|---|---|---|\n| TC-001 | 一致 | いいえ | なし |\n| TC-002 | 一致 | いいえ | 割れたまま |\n| TC-003 | 不一致 | 割れたまま | 合う |\n| TC-004 | 不一致 | いいえ | 合わない |\n\n${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | docs/設計.md:120 | |\n${rows}`;
  w(M('割れ'), splitMatch(SPLIT2 + SPLIT3));
  check('link は「割れたまま」のつながりと不具合の候補が、根拠が「判定が割れたまま」の提案を持つ突き合わせを合格にする', run('link', '元/テストケース-結合.json', M('割れ')).status === 0);
  check('table は列「つながり」の「割れたまま」を受ける', run('table', M('割れ'), '-', 'つながり=^(合う|なし|合わない|割れたまま)$', '不具合の候補=^(はい|いいえ|割れたまま)$').status === 0);
  // 提案の根拠を「判定が割れたまま」でない字に置き換え、根拠の合う提案のない「割れたまま」を作るため
  w(M('割れ-抜け'), splitMatch(SPLIT2.replace('判定が割れたまま', 'docs/設計.md:10')));
  const sp = run('link', '元/テストケース-結合.json', M('割れ-抜け'));
  // 出力の行を、一部の字「TC-002: つながりが「割れたまま」で」で見分けるため
  check('link は根拠が「判定が割れたまま」の提案のない「割れたまま」を出す', sp.status === 1 && /TC-002: つながりが「割れたまま」で/.test(sp.stdout) && /TC-003: 不具合の候補が「割れたまま」で/.test(sp.stdout), sp.stdout);

  // ── accounts: 準備情報の アカウント の 2 つの欄、e2e.config.ts、lib/users.mjs、secrets/ の 2 つのファイルの形、呼び名ごとの利用者。──
  const acc0 = run('accounts', '元/テストケース-結合.json', 'info/準備情報.json');
  check('accounts は「A か B」の呼び名を役割ごとの利用者(店員と店長)で、呼び名「店員」を店員の利用者で引ける形を合格にし、ID とパスワードを出さない', acc0.status === 0 && noValues(acc0.stdout), acc0.stdout);
  check('accounts - は JSON を渡さない形で、呼び名を見ずに合格にする', run('accounts', '-', 'info/準備情報.json').status === 0);
  // アカウント.roles は、users.env の役割と 1 行ずつ揃う(行が足りないときと、users.env にない行があるときは出す)。
  const rolesOnly = (names) => (d) => { d.categories.アカウント.roles = names.map((name, i) => ({ id: `role-${i + 1}`, name, description: '注文を扱う', evidence: EV })); };
  const rShort = run('accounts', '-', wi('info/準備情報-役割-足りない.json', rolesOnly(['店員'])));
  // 出力に、users.env の役割「店長」の行がないという違反が出ることを確かめるため
  check('accounts は users.env の役割(店長)の行が アカウント.roles にないと出す', rShort.status === 1 && /アカウント\.roles に、secrets\/users\.env の役割「店長」の行が 0 行ある/.test(rShort.stdout), rShort.stdout);
  const rExtra = run('accounts', '-', wi('info/準備情報-役割-多い.json', rolesOnly(['店員', '店長', '誰か'])));
  // 出力に、users.env にない役割「誰か」の行の違反が出ることを確かめるため
  check('accounts は users.env にない役割の行を アカウント.roles に持つと出す', rExtra.status === 1 && /アカウント\.roles の行「誰か」が、secrets\/users\.env のどの利用者の _ROLE とも同じ字でない/.test(rExtra.stdout), rExtra.stdout);
  check('accounts は アカウント.roles が users.env の役割と 1 行ずつ揃うと合格にする', run('accounts', '-', wi('info/準備情報-役割-揃う.json', rolesOnly(['店員', '店長']))).status === 0);
  // 準備情報の アカウント の欄の形。
  wi('info/準備情報-欄.json', (d) => { d.categories.アカウント.usersFile = v('secrets/users.env'); }, addBy('ユーザーが追加した(追加できない利用者とデータを追加してもらう step)'));
  const af = run('accounts', '-', 'info/準備情報-欄.json');
  // 出力の行を、一部の字「アカウント.usersFile」で見分けるため
  check('accounts は usersFile が e2e/secrets/users.env でない値と、addMethod が決まった 4 つの頭で始まらない値を出す', af.status === 1 && /アカウント\.usersFile が「secrets\/users\.env」で、e2e\/secrets\/users\.env でない/.test(af.stdout) && /アカウント\.addMethod が「e2e の seed で追加する」「サービスが起動のときに」「テストの中で作る」「追加できない: 」のどれでも始まらない/.test(af.stdout), af.stdout);
  const afNo = run('accounts', '-', wi('info/準備情報-追加できない-理由なし.json', addBy('追加できない:')));
  // 出力の行を、一部の字「アカウント.addMethod が」で見分けるため
  check('accounts は addMethod が理由のない「追加できない:」を出す', afNo.status === 1 && /アカウント\.addMethod が/.test(afNo.stdout), afNo.stdout);
  for (const m of ['サービスが起動のときに追加する', '追加できない: 本番の管理画面しかない']) check(`accounts は addMethod「${m}」を受ける`, run('accounts', '-', wi('info/準備情報-追加の仕方.json', addBy(m))).status === 0);
  // addMethod が「テストの中で作る」のときは、lib/users.mjs の loginUsers と、それを回すログインの setup を求める(テストの中で作る利用者の setup を作らない)。
  {
    const inTest = wi('info/準備情報-テストの中.json', addBy('テストの中で作る(beforeAll)'));
    const AUTH_IN = "import { test } from 'e2e';\nimport { loginUsers } from './users.mjs';\nfor (const u of loginUsers) test.setup(`${u.name} でログインする`, { sessions: [u.name] }, async () => {});\n";
    rm('lib/auth.setup.e2e.ts');
    const t0 = run('accounts', '-', inTest);
    // 出力の行を、一部の字「lib/auth.setup.e2e.ts が」で見分けるため
    check('accounts は「テストの中で作る」で、loginUsers を回すログインの setup がないと出す', t0.status === 1 && /lib\/auth\.setup\.e2e\.ts が、\.\/users\.mjs の loginUsers を回さない/.test(t0.stdout), t0.stdout);
    w('lib/auth.setup.e2e.ts', AUTH_IN);
    const t1 = run('accounts', '-', inTest);
    check('accounts は「テストの中で作る」で、loginUsers を回すログインの setup を受ける', t1.status === 0, t1.stdout);
    // loginUsers でなく users を回すログインの setup を作るため
    w('lib/auth.setup.e2e.ts', AUTH_IN.replace('of loginUsers', 'of users').replace('{ loginUsers }', '{ loginUsers, users }'));
    const t2 = run('accounts', '-', inTest);
    // 出力の行を、一部の字「loginUsers を回さない」で見分けるため
    check('accounts は「テストの中で作る」で、users を回すログインの setup を出す', t2.status === 1 && /loginUsers を回さない/.test(t2.stdout), t2.stdout);
    w('lib/auth.setup.e2e.ts', AUTH_IN);
    // loginUsers を export しない lib/users.mjs を作るため
    usersLib(USERS_LIB.replace('export const loginUsers', 'const loginUsers'));
    const t3 = run('accounts', '-', inTest);
    // 出力の行を、一部の字「lib/users.mjs が、loginUsers を」で見分けるため
    check('accounts は「テストの中で作る」で、loginUsers を export しない lib/users.mjs を出す', t3.status === 1 && /lib\/users\.mjs が、loginUsers を export しない/.test(t3.stdout), t3.stdout);
    check('accounts は「テストの中で作る」でない追加の仕方では、loginUsers を求めない', run('accounts', '-', wi('info/準備情報-追加の仕方.json', addBy('e2e の seed で追加する'))).status === 0);
    usersLib();
    rm('lib/auth.setup.e2e.ts');
  }
  // e2e.config.ts の形。
  const cf = (s) => { conf(s); const r = run('accounts', '-', 'info/準備情報.json'); conf(); return r; };
  // e2e.config.ts に process.loadEnvFile の呼び出しを追加するため
  const cfLoad = cf(CONF.replace("export default", "process.loadEnvFile(new URL('./secrets/users.env', import.meta.url));\nexport default"));
  // 出力の行を、一部の字「e2e.config.ts が」で見分けるため
  check('accounts は e2e.config.ts の process.loadEnvFile を出す', cfLoad.status === 1 && /e2e\.config\.ts が、process\.loadEnvFile を持つ/.test(cfLoad.stdout), cfLoad.stdout);
  // ./lib/users.mjs からの import を注記にし、別のパスから import する e2e.config.ts を作るため
  const cfImp = cf(CONF.replace("import { credentialsFromSecrets } from './lib/users.mjs';", "// import { credentialsFromSecrets } from './lib/users.mjs';\nimport { credentialsFromSecrets } from './users.mjs';"));
  // 出力の行を、一部の字「e2e.config.ts が」で見分けるため
  check('accounts は ./lib/users.mjs から credentialsFromSecrets を import しない e2e.config.ts を出す(注記の中の import は数えない)', cfImp.status === 1 && /e2e\.config\.ts が、\.\/lib\/users\.mjs から credentialsFromSecrets を import しない/.test(cfImp.stdout) && !/credentials: credentialsFromSecrets\(\) を持たない/.test(cfImp.stdout), cfImp.stdout);
  // credentials を、credentialsFromSecrets() でなく字で書いた e2e.config.ts を作るため
  const cfCred = cf(CONF.replace('credentials: credentialsFromSecrets(),', "credentials: { clerk: { username: process.env.E2E_USER_CLERK_ID } },"));
  // 出力の行を、一部の字「e2e.config.ts が、credentials」で見分けるため
  check('accounts は credentials: credentialsFromSecrets() を持たない e2e.config.ts を出す', cfCred.status === 1 && /e2e\.config\.ts が、credentials: credentialsFromSecrets\(\) を持たない/.test(cfCred.stdout), cfCred.stdout);
  rm('e2e.config.ts');
  const cfNone = run('accounts', '-', 'info/準備情報.json');
  // 出力の行を、一部の字「e2e.config.ts がない」で見分けるため
  check('accounts は e2e.config.ts がないと出す', cfNone.status === 1 && /e2e\.config\.ts がない/.test(cfNone.stdout), cfNone.stdout);
  conf();
  // lib/users.mjs の 5 つの export。
  usersLib(USERS_LIB.replace('export function userFor(role)', 'function userFor(role)').replace('export async function removeUsers(db)', 'async function removeUsers(db)'));
  const ul = run('accounts', '-', 'info/準備情報.json');
  // 出力の行を、一部の字「lib/users.mjs が、userFor を」で見分けるため
  check('accounts は lib/users.mjs が export しない部品を出す', ul.status === 1 && /lib\/users\.mjs が、userFor を export しない/.test(ul.stdout) && /lib\/users\.mjs が、removeUsers を export しない/.test(ul.stdout) && !/users を export しない/.test(ul.stdout) && !/addUser を export しない/.test(ul.stdout), ul.stdout);
  // 5 つの部品の export を外し、末尾の export { … } でまとめて書き出す形の lib/users.mjs を作るため
  usersLib(`${USERS_LIB.replace(/export (const|function|async function) (users|userFor|credentialsFromSecrets|addUser|removeUsers)/g, '$1 $2')}export { users, userFor, credentialsFromSecrets, addUser, removeUsers };\n`);
  check('accounts は export { … } で 5 つを書き出す lib/users.mjs を合格にする', run('accounts', '-', 'info/準備情報.json').status === 0);
  rm('lib/users.mjs');
  const ulNone = run('accounts', '-', 'info/準備情報.json');
  // 出力の行を、一部の字「lib/users.mjs がない」で見分けるため
  check('accounts は lib/users.mjs がないと出す', ulNone.status === 1 && /lib\/users\.mjs がない/.test(ulNone.stdout), ulNone.stdout);
  usersLib();
  // secrets/ の 2 つのファイルの形の問題。出すのは <名前> と行の種類と数だけで、値は出さない。
  const sx = (users, gen, md = '-') => { sec(users, gen); const r = run('accounts', md, 'info/準備情報.json'); sec(S1); return r; };
  {
    sec(null);
    w('secrets/users.env', `E2E_USER_ADMIN_ID=admin.r5t1\nE2E_USER_ADMIN_PASSWORD=Zq9-admin-Hh3\nE2E_USER_CLERK_ROLE=店員\nE2E_USER_CLERK_PASSWORD=Zq9-clerk-Xw7\nE2E_USER_SHORT_ID=short.m2n4\nE2E_USER_SHORT_ROLE=店長\nE2E_USER_SHORT_PASSWORD=ab12\nAPP_TOKEN=Zq9-token-Kk8\n`);
    const p1 = run('accounts', '-', 'info/準備情報.json');
    // 出力の行を、一部の字「secrets/users.env の ADMIN」で見分けるため
    check('accounts は 3 行がそろわない既存の利用者を違反にせず、6 字より短いパスワードと、形の違う変数を、名前と数だけで出す', p1.status === 1 && !/ADMIN|CLERK/.test(p1.stdout) && /secrets\/users\.env の SHORT: パスワードが 6 字より短い/.test(p1.stdout) && /secrets\/users\.env: E2E_USER_<名前>_ID、_ROLE、_PASSWORD の形でない変数が 1 個/.test(p1.stdout) && noValues(p1.stdout, ['admin.r5t1', 'Zq9-admin-Hh3', 'Zq9-clerk-Xw7', 'short.m2n4', 'ab12', 'Zq9-token-Kk8']), p1.stdout);
    // 3 行がそろわない既存の利用者が lib/users.mjs の users に残る(除かない)形の lib/users.mjs を作るため
    usersLib(USERS_LIB.replace('.filter((k) => !dropIncomplete || whole(k))', ''));
    const p1b = run('accounts', '-', 'info/準備情報.json');
    // 出力に、3 行がそろわない利用者 ADMIN の名前が、秘密の値を含まずに出ることを確かめるため
    check('accounts は、3 行がそろわない既存の利用者を lib/users.mjs が除かないときに、その利用者の名前を出す', p1b.status === 1 && /lib\/users\.mjs の users に、3 行がそろわない既存の利用者 ADMIN がいる/.test(p1b.stdout) && noValues(p1b.stdout, ['admin.r5t1', 'Zq9-admin-Hh3', 'Zq9-clerk-Xw7']), p1b.stdout);
    usersLib();
    sec(S1);
  }
  const p2 = sx([U_CLERK], [['CLERK', '店員', 'e2e-clerk', 'Zq9-gen-Cc1'], ['MANAGER', '店長', 'e2e-manager', 'Zq9-gen-Mm2'], ['E2E_BOSS', '店長', 'boss.w9e3', 'Zq9-gen-Bb3']]);
  // 出力の行を、一部の字「secrets/CLERK: users.env と」で見分けるため
  check('accounts は 2 つのファイルの同じ <名前> と、generated.env の E2E_ で始まらない名前と、e2e- で始まらない ID を出し、値を出さない', p2.status === 1 && /secrets\/CLERK: users\.env と generated\.env の両方にある/.test(p2.stdout) && /secrets\/generated\.env の MANAGER: 名前が E2E_ で始まらない/.test(p2.stdout) && /secrets\/generated\.env の E2E_BOSS: ID が e2e- で始まらない/.test(p2.stdout) && noValues(p2.stdout, ['e2e-clerk', 'Zq9-gen-Cc1', 'Zq9-gen-Mm2', 'boss.w9e3', 'Zq9-gen-Bb3', ...VALUES]), p2.stdout);
  const p3 = sx(null, null);
  // 出力の行を、一部の字「secrets/users.env と」で見分けるため
  check('accounts は secrets の 2 つのファイルに利用者が 0 人のときを出す', p3.status === 1 && /secrets\/users\.env と secrets\/generated\.env に、利用者が 1 人もいない\(users\.env がない、generated\.env がない\)/.test(p3.stdout), p3.stdout);
  // md を渡したときの呼び名: 店長の利用者がいないと、呼び名「店員か店長」の役割「店長」を出す。generated.env の追加した店長で通る。
  const r1 = sx([U_CLERK], null, '元/テストケース-結合.json');
  // 出力の行を、一部の字「呼び名「店長」: _ROLE がこの呼び名の利用者が」で見分けるため
  check('accounts は md ありで、呼び名に当たる利用者のいない役割を出す(「A か B」は役割ごとに見る)', r1.status === 1 && /呼び名「店長」: _ROLE がこの呼び名の利用者が、secrets\/users\.env にも secrets\/generated\.env にもいない/.test(r1.stdout) && !/呼び名「店員」/.test(r1.stdout) && !/呼び名「店員か店長」/.test(r1.stdout) && noValues(r1.stdout), r1.stdout);
  check('accounts は md ありで、generated.env に追加した利用者の役割も、呼び名に当たる利用者とする', sx([U_CLERK], [['E2E_MANAGER', '店長', 'e2e-manager', 'Zq9-gen-Mm2']], '元/テストケース-結合.json').status === 0);
  {
    wi('info/準備情報-追加できない.json', datas(DS1()), addBy('追加できない: 本番の管理画面しかない'));
    sec([U_CLERK]);
    const r2 = run('accounts', '元/テストケース-結合.json', 'info/準備情報-追加できない.json');
    sec(S1);
    // 出力の行を、一部の字「利用者のいない呼び名」で見分けるため
    check('accounts は addMethod が「追加できない: 」のとき、利用者のいない呼び名を違反にせず「利用者のいない呼び名」として出す', r2.status === 0 && /利用者のいない呼び名: 店長\(アカウント\.addMethod が「追加できない」\)/.test(r2.stdout) && noValues(r2.stdout), r2.stdout);
  }
  // 所属を持つ呼び名(例 2: 注文の店の北店の店員)は、_ROLE の字のままで引く。括弧の中の「、」は呼び名を分けない。仮-番号の呼び名は除く。
  const MD_TEAM = '| ID | 前提条件 |\n|---|---|\n'
    + '| TC-031 | だれ: 北店の店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n'
    + '| TC-041 | だれ: 店員(南店の担当、レジを持たない)、店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n'
    + '| BK-41 | だれ: 利用者(貸し出しを止められた利用者、作り方は仮-7)。画面: 本の一覧(/books)。データ: 本が 1 冊ある。 |\n';
  w('元/テストケース-所属.json', MD_TEAM);
  const TEAM = [['STORE_NORTH', '北店の店員', 'north.q8w1', 'Zq9-north-Pp2'], ['CLERK_SOUTH', '店員(南店の担当、レジを持たない)', 'south.z4x6', 'Zq9-south-Rr5'], U_MANAGER];
  const t1 = sx(TEAM, null, '元/テストケース-所属.json');
  // 出力の行を、一部の字「利用者」で見分けるため
  check('accounts は所属を持つ呼び名を _ROLE の字のままで引き、括弧の中の「、」で分けず、仮-番号の呼び名を除いて合格にする', t1.status === 0 && !/利用者/.test(t1.stdout), t1.stdout);
  const t2 = sx([['CLERK_SOUTH', '店員', 'south.z4x6', 'Zq9-south-Rr5'], U_MANAGER], null, '元/テストケース-所属.json');
  // 出力の行を、一部の字「呼び名「北店の店員」」で見分けるため
  check('accounts は所属を持つ呼び名に、所属のない _ROLE の利用者を当てない', t2.status === 1 && /呼び名「北店の店員」/.test(t2.stdout) && /呼び名「店員\(南店の担当、レジを持たない\)」/.test(t2.stdout) && !/仮-7/.test(t2.stdout) && !/呼び名「店長」/.test(t2.stdout), t2.stdout);
  // 「A か B」(例 3: 図書の貸し出しと返却。3 つの役割と 2 つの役割をつないだ呼び名)。
  w('元/テストケース-図書.json', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| BK-11 | だれ: 利用者か司書か館長。画面: 本の一覧(/books)。データ: 棚にある本が 1 冊ある。 | なし |\n'
    + '| BK-12 | だれ: 司書か館長。画面: 貸し出しの一覧(/loans)。データ: 貸し出し中の本が 1 冊ある。 | なし |\n');
  const LIB = [['READER', '利用者', 'reader.a1b2', 'Zq9-reader-Aa1'], ['LIBRARIAN', '司書', 'librarian.c3d4', 'Zq9-librarian-Bb2'], ['DIRECTOR', '館長', 'director.e5f6', 'Zq9-director-Cc3']];
  check('accounts は 3 つと 2 つの役割をつないだ呼び名を、役割ごとの利用者で合格にする', sx(LIB, null, '元/テストケース-図書.json').status === 0);
  const lb = sx(LIB.slice(0, 2), null, '元/テストケース-図書.json');
  // 出力の行を、一部の字「呼び名「司書」」で見分けるため
  check('accounts は「A か B」の呼び名の役割のうち、利用者のいない役割だけを 1 回出す', lb.status === 1 && lb.stdout.split('\n').filter((l) => l.startsWith('呼び名「館長」')).length === 1 && !/呼び名「司書」/.test(lb.stdout) && !/呼び名「利用者」/.test(lb.stdout), lb.stdout);
  w('元/テストケース-図書-2.json', '| ID | 前提条件 |\n|---|---|\n| BK-12 | だれ: 司書か館長。画面: 貸し出しの一覧(/loans)。データ: 貸し出し中の本が 1 冊ある。 |\n');
  check('accounts は「A か B」の呼び名のままの _ROLE の利用者も受ける', sx([['ANY', '司書か館長', 'any.g7h8', 'Zq9-any-Dd4']], null, '元/テストケース-図書-2.json').status === 0);

  // needs: 前提条件の形と、データ.requiredData だけを見る(利用者は accounts が見る)。
  check('needs はテストケースの JSON から作った要るデータに合い、形に合わない行が提案を持つ準備情報を合格にする', run('needs', '元/テストケース-結合.json', 'info/準備情報.json', M('結合')).status === 0);
  const nd0 = run('needs', '元/テストケース-結合.json', 'info/準備情報.json', M('単体'));
  // 出力の行を、一部の字「TC-004: 前提条件が」で見分けるため
  check('needs は形に合わない前提条件の行で、提案の表にその ID の行がないと出す', nd0.status === 1 && /TC-004: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく/.test(nd0.stdout));
  w('元/テストケース-単体.json', '| ID | 前提条件 |\n|---|---|\n| BK-01 | BK-00 の本が 1 冊ある |\n| BK-02 | 前の行の利用者がいる |\n');
  w(M('図書'), `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}| BK-01 | 本が 1 冊ある | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 1 冊ある。 | docs/x.md:1 | |\n| BK-02 | 利用者がいる | だれ: 利用者。画面: 貸し出し(/loans)。データ: なし。 | docs/x.md:2 | |\n`);
  wi('info/準備情報-空.json', datas([]));
  const nd1 = run('needs', '元/テストケース-単体.json', 'info/準備情報-空.json', M('図書'));
  // 出力の行を、一部の字「テストケースの JSON に、前提条件が」で見分けるため
  check('needs は形に合う前提条件の行が 0 行のテストケースの JSON を出す', nd1.status === 1 && /テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない/.test(nd1.stdout));
  // 「データ:」が別の行の ID か「前の行」を指す行は、提案に回す行として、要るデータの行を求めない(automating-e2e-test-execution の準備の検査 8 と同じ扱い)。
  for (const text of ['TC-001 の注文を取り消してある', '前の行の注文を取り消してある']) {
    w('元/テストケース-指す行.json', `| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n| TC-002 | だれ: 店員。画面: 注文の一覧(/orders)。データ: ${text}。 |\n`);
    wi('info/準備情報-指す行.json', datas([need('注文が 1 件ある', ['TC-001'])]));
    w(M('指す行'), `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}| TC-002 | ${text}。 | 取り消した注文が 1 件ある。 | docs/x.md:1 | |\n`);
    const ref = run('needs', '元/テストケース-指す行.json', 'info/準備情報-指す行.json', M('指す行'));
    check(`needs は「データ:」が「${text}」の行を、提案があれば、要るデータの行がなくても合格にする`, ref.status === 0, ref.stdout);
  }
  wi('info/準備情報-抜け.json', datas([need('注文が 1 件ある', ['TC-001'])]));
  const nd = run('needs', '元/テストケース-結合.json', 'info/準備情報-抜け.json', M('結合'));
  // 出力の行を、一部の字「要るデータの条件(データ.requiredData)」で見分けるため
  check('needs は 要るデータの行の抜けを出し、呼び名と利用者を見ない', nd.status === 1 && /要るデータの条件\(データ\.requiredData\)「注文が 2 件ある」の行がない/.test(nd.stdout) && !/呼び名/.test(nd.stdout), nd.stdout);
  wi('info/準備情報-ID違い.json', datas([need('注文が 1 件ある', ['TC-001']), need('注文が 2 件ある', ['TC-002'])]));
  const ndi = run('needs', '元/テストケース-結合.json', 'info/準備情報-ID違い.json', M('結合'));
  // 出力の行を、一部の字「「注文が 2 件ある」の欄 caseIds が」で見分けるため
  check('needs は欄 caseIds の抜けと、JSON にない条件と、同じ条件の 2 行を出す', ndi.status === 1 && /「注文が 2 件ある」の欄 caseIds が TC-002 で、テストケースの JSON から作った TC-002、TC-003 と違う/.test(ndi.stdout), ndi.stdout);
  wi('info/準備情報-余り.json', datas([...DS1(), need('注文が 1 件ある', ['TC-001']), need('在庫が 1 つある', ['TC-001'])]));
  const ndx = run('needs', '元/テストケース-結合.json', 'info/準備情報-余り.json', M('結合'));
  // 出力の行を、一部の字「「注文が 1 件ある」の行が 2 行ある」で見分けるため
  check('needs は JSON にない条件の行と、同じ条件の 2 行を出す', ndx.status === 1 && /「注文が 1 件ある」の行が 2 行ある/.test(ndx.stdout) && /「在庫が 1 つある」は、テストケースの JSON の前提条件にない/.test(ndx.stdout), ndx.stdout);
  // needs は「データ:」を、括弧と鉤括弧の外の「。」で文に分ける(要る利用者とデータの一覧を決める step と同じ分け方)。例 4(予約と確定): 2 つの文を持つ RS-01 と、括弧の中に「。」を持つ RS-02。
  w('元/テストケース-文.json', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| RS-01 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 部屋が 1 つある。確定前の予約が 1 件ある。 | なし |\n'
    + '| RS-02 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 「済。」の印の予約が 1 件ある。 | なし |\n');
  w(M('文'), `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}`);
  wi('info/準備情報-文.json', datas([need('部屋が 1 つある', ['RS-01']), need('確定前の予約が 1 件ある', ['RS-01']), need('「済。」の印の予約が 1 件ある', ['RS-02'])]));
  const ns = run('needs', '元/テストケース-文.json', 'info/準備情報-文.json', M('文'));
  check('needs は「データ:」の文ごとの データ.requiredData の行を合格にする(括弧の中の「。」では分けない)', ns.status === 0, ns.stdout);
  wi('info/準備情報-文-1行.json', datas([need('部屋が 1 つある。確定前の予約が 1 件ある', ['RS-01']), need('「済。」の印の予約が 1 件ある', ['RS-02'])]));
  const ns1 = run('needs', '元/テストケース-文.json', 'info/準備情報-文-1行.json', M('文'));
  // 出力の行を、一部の字「要るデータの条件(データ.requiredData)」で見分けるため
  check('needs は 2 つの文を 1 行にまとめた データ.requiredData を出す', ns1.status === 1 && /要るデータの条件\(データ\.requiredData\)「部屋が 1 つある」の行がない/.test(ns1.stdout), ns1.stdout);
  // 括弧の中の「、」は呼び名を分けない(needs は前提条件の形だけを見る)。
  w('元/テストケース-括弧の中.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| TC-041 | だれ: 店員(北店の担当、レジを持たない)、店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 押す。 | 1. 出る。 |\n'
    + '| BK-41 | だれ: 利用者(貸し出しを止められた利用者、作り方は仮-7)。画面: 本の一覧(/books)。データ: 本が 1 冊ある。 | なし | 1. 押す。 | 1. 出る。 |\n');
  w(M('括弧の中'), `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}`);
  wi('info/準備情報-括弧の中.json', datas([need('注文が 1 件ある', ['TC-041']), need('本が 1 冊ある', ['BK-41'])]));
  const pn = run('needs', '元/テストケース-括弧の中.json', 'info/準備情報-括弧の中.json', M('括弧の中'));
  check('needs は括弧の中の「、」と仮-番号を持つ呼び名の行を、前提条件の形に合う行として受ける', pn.status === 0, pn.stdout);

  // undecided: 例 1(注文の一覧と詳細)は、準備の仮-番号と、文言のない期待結果の行が、種類「値を決めていない」と提案の行を持つ。
  const UND = '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    // 表の前提条件に、/orders/:id の形の画面と仮の番号を持つ行を作るため
    + '| TC-011 | だれ: 店長。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | 注文の番号: 仮-2 | 1. 「取り消す」を押す。 | 1. 「取り消し」と出る。 |\n'
    + '| TC-012 | だれ: 店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 「返金」を押す。 | 1. 注文の状態の表示が変わる。 |\n';
  w('元/テストケース-値.json', UND);
  const UNDP = `${PROPOSAL}| TC-011 | 注文の番号: 仮-2 | 注文の番号: E2E-0001 | テストケースが値を決めていない(仮-2)。テストケースの節「仮に決めた点」の仮-2 | |\n| TC-012 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「返金済み」と出る。 | テストケースが値を決めていない(期待結果 1)。docs/設計/注文.md:91 | |\n`;
  w(M('値'), `| ID | 種類 |\n|---|---|\n| TC-011 | 値を決めていない |\n| TC-012 | 値を決めていない、不一致 |\n\n${UNDP}`);
  check('undecided は仮-番号と文言のない期待結果の行が、種類と提案の行を持てば合格にする', run('undecided', '元/テストケース-値.json', M('値')).status === 0);
  w(M('値-埋めた'), `| ID | 種類 |\n|---|---|\n| TC-011 | 一致 |\n| TC-012 | 値を決めていない |\n\n${PROPOSAL}| TC-012 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「返金済み」と出る。 | docs/設計/注文.md:91 | |\n`);
  const un1 = run('undecided', '元/テストケース-値.json', M('値-埋めた'));
  // 出力の行を、一部の字「TC-011: 列「準備」に」で見分けるため
  check('undecided は仮-番号をアプリから埋めて種類を「一致」にした行と、根拠が「テストケースが値を決めていない」で始まらない提案を出す', un1.status === 1 && /TC-011: 列「準備」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない/.test(un1.stdout) && /TC-011: テストケースが値を決めていない行で/.test(un1.stdout) && /TC-012: テストケースが値を決めていない行で/.test(un1.stdout), un1.stdout);
  // undecided: 例 4(予約と確定)は、手順の仮-番号を古い種類「埋める」で持ち、提案の行を持たない。
  w('元/テストケース-予約.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| RS-11 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 部屋が 1 つある。 | なし | 1. 日付に 仮-1 を入れる。 2. 「予約する」を押す。 | 2. 「予約しました」と出る。 |\n');
  w(M('予約-値'), `| ID | 種類 |\n|---|---|\n| RS-11 | 埋める |\n\n${PROPOSAL}`);
  const un2 = run('undecided', '元/テストケース-予約.json', M('予約-値'));
  // 出力の行を、一部の字「RS-11: 列「手順」に」で見分けるため
  check('undecided は手順の仮-番号を種類「埋める」で持ち、提案の行のない行を出す', un2.status === 1 && /RS-11: 列「手順」に、テストケースが決めていない値か画面の URL があり/.test(un2.stdout) && /RS-11: テストケースが値を決めていない行で/.test(un2.stdout), un2.stdout);

  // undecided: 前提条件の「画面:」の仮-番号。例 3(注文の決済)は、画面の URL の提案を持つ行と、値の根拠の提案しか持たない行。
  w('元/テストケース-画面.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| TC-021 | だれ: 店長。画面: 決済(仮-4)。データ: 注文が 1 件ある。 | なし | 1. 「支払う」を押す。 | 1. 「支払い済み」と出る。 |\n'
    + '| TC-022 | だれ: 店長。画面: 返金(https://shop.example.com/refunds、仮-5)。データ: 注文が 1 件ある。 | なし | 1. 「返金する」を押す。 | 1. 「返金済み」と出る。 |\n'
    + '| TC-023 | だれ: 店長。画面: 決済(仮-4)。データ: 注文が 1 件ある。 | なし | 1. 「支払う」を押す。 | 1. 「支払い済み」と出る。 |\n');
  // 突き合わせの表に、値を決めていない行と、仮の番号を持つ提案の行を作るため
  w(M('画面'), `| ID | 種類 |\n|---|---|\n| TC-021 | 値を決めていない |\n| TC-022 | 一致 |\n| TC-023 | 値を決めていない |\n\n${PROPOSAL}| TC-021 | 画面: 決済(仮-4)。 | 画面: 決済(<決める値: 決済の画面の URL>)。 | テストケースが画面の URL を決めていない(仮-4)。決める値がない | |\n| TC-023 | 画面: 決済(仮-4)。 | 画面: 決済(/orders/:id/pay)。 | テストケースが値を決めていない(仮-4)。docs/設計/決済.md:5 | |\n`);
  const us = run('undecided', '元/テストケース-画面.json', M('画面'));
  // 出力の行を、一部の字「TC-021」で見分けるため
  check('undecided は画面の URL の提案を持つ行を合格にし、括弧の頭が URL の行を見ず、画面の URL の根拠の提案のない行を出す', us.status === 1 && !/TC-021/.test(us.stdout) && !/TC-022/.test(us.stdout) && /TC-023: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(us.stdout), us.stdout);
  // undecided: 例 5(図書の返却)は、画面の仮-番号を種類「一致」で持ち、提案の行を持たない行と、前提条件の「データ:」の仮-番号。
  w('元/テストケース-返却.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| BK-21 | だれ: 司書。画面: 返却の一覧(仮-1)。データ: 貸し出し中の本が 仮-2 冊ある。 | なし | 1. 「返す」を押す。 | 1. 「返却済み」と出る。 |\n');
  w(M('返却'), `| ID | 種類 |\n|---|---|\n| BK-21 | 一致 |\n\n${PROPOSAL}`);
  const ub = run('undecided', '元/テストケース-返却.json', M('返却'));
  // 出力の行を、一部の字「BK-21: 列「前提条件」「前提条件の「画面:」」に」で見分けるため
  check('undecided は画面と「データ:」の仮-番号を種類「一致」で持ち、提案のない行を、値と画面の URL の両方で出す', ub.status === 1 && /BK-21: 列「前提条件」「前提条件の「画面:」」に、テストケースが決めていない値か画面の URL があり/.test(ub.stdout) && /BK-21: テストケースが値を決めていない行で/.test(ub.stdout) && /BK-21: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(ub.stdout), ub.stdout);

  // undecided: 括弧のない画面。例 6(注文の決済)は画面の URL の提案を持つので合格、例 7(図書の返却)は種類「一致」で提案を持たないので違反。
  w('元/テストケース-括弧.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-024 | だれ: 店長。画面: 決済。データ: 注文が 1 件ある。 | なし | 1. 「支払う」を押す。 | 1. 「支払い済み」と出る。 |\n| BK-22 | だれ: 司書。画面: 返却の一覧。データ: 貸し出し中の本が 1 冊ある。 | なし | 1. 「返す」を押す。 | 1. 「返却済み」と出る。 |\n| BK-23 | だれ: 司書。画面: なし(API: 返却の API)。データ: 貸し出し中の本が 1 冊ある。 | なし | 1. 返却の API を呼ぶ。 | 1. 「返却済み」が返る。 |\n');
  w(M('括弧'), `| ID | 種類 |\n|---|---|\n| TC-024 | 値を決めていない |\n| BK-22 | 一致 |\n| BK-23 | 一致 |\n\n${PROPOSAL}| TC-024 | 画面: 決済。 | 画面: 決済(<決める値: 決済の画面の URL>)。 | テストケースが画面の URL を決めていない。決める値がない | |\n`);
  const ubr = run('undecided', '元/テストケース-括弧.json', M('括弧'));
  // undecided: 画面の URL を決めていない行の試しのテスト。例 8(注文の決済。仮-番号の画面の TC-021 に試しがある)は違反、
  // 例 9(図書の返却。括弧のない画面の BK-22 は試しを持たず、URL を決めた画面の TC-022 だけが試しを持つ)は違反なし。
  w('work/.e2e/try-files/試し-結合-TC-021.e2e.ts', "await screen.getByRole('link', '決済').tap();\n");
  w('work/.e2e/try-files/試し-結合-TC-022.e2e.ts', "await app.open('/refunds');\n");
  const ut = run('undecided', '元/テストケース-画面.json', M('画面'));
  // 出力の行を、一部の字「TC-021: 前提条件の「画面:」の URL」で見分けるため
  check('undecided は画面の URL を決めていない行の試しのテストのファイルを出し、URL を決めた行の試しは出さない', ut.status === 1 && /TC-021: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル work\/\.e2e\/try-files\/試し-結合-TC-021\.e2e\.ts がある/.test(ut.stdout) && !/TC-022: 前提条件/.test(ut.stdout), ut.stdout);
  rm('work/.e2e/try-files');
  w('cases/結合/試し-BK-22.e2e.ts', "await screen.getByRole('link', '返却').tap();\n");
  const ut2 = run('undecided', '元/テストケース-括弧.json', M('括弧'));
  // 出力の行を、一部の字「BK-22: 前提条件の「画面:」の URL」で見分けるため
  check('undecided は括弧のない画面の行の、cases/<工程>/ の下の試しのテストのファイルも出す', /BK-22: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル cases\/結合\/試し-BK-22\.e2e\.ts がある/.test(ut2.stdout), ut2.stdout);
  rm('cases/結合/試し-BK-22.e2e.ts');
  // 出力の行を、一部の字「TC-024」で見分けるため
  check('undecided は括弧のない画面の行に、画面の URL の提案を求め、API だけの行は見ない', ubr.status === 1 && !/TC-024/.test(ubr.stdout) && !/BK-23/.test(ubr.stdout) && /BK-22: 列「前提条件の「画面:」」に、テストケースが決めていない値か画面の URL があり/.test(ubr.stdout) && /BK-22: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(ubr.stdout), ubr.stdout);

  // proposals: 前の写しと同じ ID、元の文、直す案の行の承認を残す。例 1(在庫の引き当て)。
  w('元/テストケース-在庫.json', '# 在庫のテストケース\n\n| ID | 準備 |\n|---|---|\n| ST-04 | 引き当てる数: 仮-3 |\n');
  w('元/テストケース-会議室.json', '# 会議室のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| RM-06 | だれ: 社員。画面: 予約の一覧(/rooms)。データ: 会議室が 1 つある。 |\n| RM-07 | だれ: 社員。画面: 予約の確認(仮-2)。データ: 会議室が 1 つある。 |\n');
  w(P('在庫'), `${PROPOSAL}| ST-04 | 引き当てる数: 仮-3 | 引き当てる数: 2 | テストケースが値を決めていない(仮-3)。決める値がない | する |\n`);
  w(M('在庫'), `${PROPOSAL}| ST-04 | 引き当てる数: 仮-3 | 引き当てる数: 2 | テストケースが値を決めていない(仮-3)。決める値がない | する |\n`);
  check('proposals は前の写しと同じ ID、元の文、直す案の行に、同じ承認を残した行を合格にする', run('proposals', M('在庫'), P('在庫'), '元/テストケース-在庫.json').status === 0);

  // schema: 場所、テストデータの計画、突き合わせの JSON の形(欄の抜け、空の値、決まった値の外の値)を外れにする
  w('cases/形/テストケースの場所.json', JSON.stringify({ 'テストケースの JSON': '/srv/docs/テストケース-結合.json' }));
  check('schema place は決まった形を合格にする', run('schema', 'place', 'cases/形/テストケースの場所.json').status === 0);
  w('cases/形/場所-外れ.json', JSON.stringify({ 'テストケースの JSON': 'docs/相対.json' }));
  // 出力に、絶対パスでないという違反が出ることを確かめるため
  check('schema place は絶対パスでない値を 1 にする', run('schema', 'place', 'cases/形/場所-外れ.json').status === 1 && /絶対パスでない/.test(run('schema', 'place', 'cases/形/場所-外れ.json').stdout));
  w(M('形'), JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-001', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'src/a.ts:1' }], テストケースの修正の提案: [{ ID: 'TC-001', 元の文: 'a', 直す案: 'b', 根拠: 'docs/x.md:1', 承認: '未承認' }] }));
  check('schema matching は決まった形を合格にする', run('schema', 'matching', M('形')).status === 0);
  w(M('形外'), JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-001', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: '', 不具合の候補: 'いいえ', つながり: 'なし' }], テストケースの修正の提案: [{ ID: 'TC-001', 元の文: 'a', 直す案: 'b', 根拠: 'docs/x.md:1', 承認: '' }] }));
  const sm = run('schema', 'matching', M('形外'));
  // 出力に、欄の抜け、空の値、決まった値の外の 3 つの違反が出ることを確かめるため
  check('schema matching は欄の抜けと空の値と承認の外の値を 1 にする', sm.status === 1 && /根拠: 必須の欄がない/.test(sm.stdout) && /アプリの実際: 値が空/.test(sm.stdout) && /承認: 値が .*のどれでもない/.test(sm.stdout), sm.stdout);
  w('cases/形/テストデータの計画.json', JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-001', 作るデータ: 'なし', 作るとき: 'なし', 消すとき: 'なし', 消し方: 'なし', 読むデータ: 'なし', fixture: 'なし' }], 作らない理由: [], fixtureごとの作るデータ: [], 決めた経緯: ['見本'], アプリが書く表: [] }));
  check('schema plan は決まった形を合格にする', run('schema', 'plan', 'cases/形/テストデータの計画.json').status === 0);
  w('cases/形/計画-外れ.json', JSON.stringify({ 工程: '設計', 行: [] }));
  check('schema plan は欄の抜けと決まった値の外の工程を 1 にする', run('schema', 'plan', 'cases/形/計画-外れ.json').status === 1);
  check('schema は種類の語が違うと 2 にする', run('schema', 'other', 'cases/形/計画-外れ.json').status === 2);
  rm('cases/形');

  // ── prep と verified: secrets の利用者と、呼び名に当たる利用者のいない行。例 1(注文の一覧と詳細)。──
  const SETUP = 'work/results/setup/report.json';
  const PREP = 'work/results/prep/report.json';
  w(SETUP, report([[['clerk でログインする'], 'passed'], [['manager でログインする'], 'passed']]));
  w(PREP, report([[['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-TC-002', '作ったデータを読める'], 'passed'], [['[準備] 結合-TC-002', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-TC-003', '読む手段で対象のデータを読める'], 'passed']]));
  const v0 = run('verified', 'info/準備情報.json', '結合', SETUP, PREP);
  check('verified は secrets の利用者ごとのログインのテストと、要るデータの行ごとの根拠のテストが合格した準備情報を合格にする', v0.status === 0, v0.stdout);
  w('work/results/setup/report-抜け.json', report([[['clerk でログインする'], 'passed'], [['manager でログインする'], 'failed'], [['店長のアカウント でログインする'], 'passed']]));
  const vl = run('verified', 'info/準備情報.json', '結合', 'work/results/setup/report-抜け.json', PREP);
  // 出力の行を、一部の字「users.env の MANAGER」で見分けるため
  check('verified は落ちたログインのテストと、利用者の名前でない題名のテストを根拠にせず、<名前> だけを出す', vl.status === 1 && /users\.env の MANAGER: 合格した「manager でログインする」のテストが report にない/.test(vl.stdout) && !/CLERK/.test(vl.stdout) && noValues(vl.stdout), vl.stdout);
  // 利用者の名前は、<名前> を英小文字にし、_ を - にした字。generated.env の利用者も同じ。
  {
    sec([['STORE_NORTH', '北店の店員', 'north.q8w1', 'Zq9-north-Pp2']], [['E2E_STORE_SOUTH', '南店の店員', 'e2e-store-south', 'Zq9-south-Rr5']]);
    w('work/results/setup/report-名前.json', report([[['ログイン', 'store-north でログインする'], 'passed'], [['ログイン', 'e2e-store-south でログインする'], 'passed']]));
    check('verified は <名前> を英小文字にし _ を - にした利用者の名前の題名を、users.env と generated.env の利用者の根拠にする', run('verified', 'info/準備情報.json', '結合', 'work/results/setup/report-名前.json', PREP).status === 0);
    w('work/results/setup/report-名前-違う.json', report([[['STORE_NORTH でログインする'], 'passed'], [['e2e_store_south でログインする'], 'passed']]));
    const vn = run('verified', 'info/準備情報.json', '結合', 'work/results/setup/report-名前-違う.json', PREP);
    // 出力の行を、一部の字「users.env の STORE_NORTH」で見分けるため
    check('verified は <名前> の字のままの題名を根拠にしない', vn.status === 1 && /users\.env の STORE_NORTH: 合格した「store-north でログインする」/.test(vn.stdout) && /generated\.env の E2E_STORE_SOUTH: 合格した「e2e-store-south でログインする」/.test(vn.stdout) && noValues(vn.stdout, ['north.q8w1', 'Zq9-north-Pp2', 'Zq9-south-Rr5']), vn.stdout);
    // addMethod が「テストの中で作る」のときは、generated.env の利用者(テストの中で作る利用者)のログインの setup を求めない。users.env の利用者は求める。
    w('work/results/setup/report-北だけ.json', report([[['ログイン', 'store-north でログインする'], 'passed']]));
    const inTestInfo = wi('info/準備情報-テストの中-v.json', (d) => { d.categories.アカウント.addMethod = v('テストの中で作る(beforeAll で管理の API から追加する)'); });
    const vi = run('verified', inTestInfo, '結合', 'work/results/setup/report-北だけ.json', PREP);
    check('verified は「テストの中で作る」のとき、generated.env の利用者のログインのテストを求めない', vi.status === 0, vi.stdout);
    const vs = run('verified', 'info/準備情報.json', '結合', 'work/results/setup/report-北だけ.json', PREP);
    // 出力の行を、一部の字「generated.env の」で見分けるため
    check('verified は「テストの中で作る」でないとき、generated.env の利用者のログインのテストを求める', vs.status === 1 && /generated\.env の E2E_STORE_SOUTH: 合格した「e2e-store-south でログインする」/.test(vs.stdout), vs.stdout);
    w('work/results/setup/report-南だけ.json', report([[['ログイン', 'e2e-store-south でログインする'], 'passed']]));
    const vu = run('verified', inTestInfo, '結合', 'work/results/setup/report-南だけ.json', PREP);
    // 出力の行を、一部の字「users.env の STORE_NORTH」で見分けるため
    check('verified は「テストの中で作る」のときも、users.env の利用者のログインのテストを求める', vu.status === 1 && /users\.env の STORE_NORTH: 合格した「store-north でログインする」/.test(vu.stdout), vu.stdout);
    sec(null);
    const v00 = run('verified', 'info/準備情報.json', '結合', SETUP, PREP);
    // 出力の行を、一部の字「secrets/users.env と」で見分けるため
    check('verified は secrets の利用者が 0 人のときを出す', v00.status === 1 && /secrets\/users\.env と secrets\/generated\.env に、利用者が 1 人もいない/.test(v00.stdout), v00.stdout);
    sec(S1);
  }
  // 要るデータの行の状態と根拠の群。
  wi('info/準備情報-まだ.json', datas([need('注文が 1 件ある', ['TC-001']), need('注文が 2 件ある', ['TC-002', 'TC-003'], { status: 'まだ' })]));
  w('work/results/prep/report-落ちた.json', report([[['[準備] 結合-TC-001', '作ったデータを読める'], 'passed'], [['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'failed']]));
  const vf = run('verified', 'info/準備情報-まだ.json', '結合', SETUP, 'work/results/prep/report-落ちた.json');
  // 出力の行を、一部の字「データ.requiredData TC-002」で見分けるため
  check('verified は要るデータの行の「まだ」と、落ちた群を出す', vf.status === 1 && /データ\.requiredData TC-002、TC-003: 状態が「まだ」/.test(vf.stdout) && /データ\.requiredData TC-001: 状態が「できている」で、群「\[準備\] 結合-TC-001」に/.test(vf.stdout), vf.stdout);
  // 条件が仮-番号を持つ行は欄 notCreated を受け、仮-番号のない行の notCreated は出す。
  wi('info/準備情報-作らない.json', datas([need('注文が 1 件ある', ['TC-001']), need('注文が 2 件ある', ['TC-002', 'TC-003']), need('返品が 仮-9 件ある', ['TC-009'], { status: 'まだ', notCreated: 'テストケースがデータを決めていない(仮-9)' })]));
  check('verified は条件が仮-番号を持ち、notCreated を持つ行を受ける', run('verified', 'info/準備情報-作らない.json', '結合', SETUP, PREP).status === 0);
  wi('info/準備情報-作らない-違う.json', datas([need('注文が 1 件ある', ['TC-001'], { notCreated: 'テストケースがデータを決めていない' }), need('注文が 2 件ある', ['TC-002', 'TC-003'])]));
  const vc = run('verified', 'info/準備情報-作らない-違う.json', '結合', SETUP, PREP);
  // 出力の行を、一部の字「データ.requiredData TC-001: 欄」で見分けるため
  check('verified は条件が仮-番号を持たない行の notCreated を出す', vc.status === 1 && /データ\.requiredData TC-001: 欄 notCreated を持ち、条件「注文が 1 件ある」が仮-番号を持たない/.test(vc.stdout), vc.stdout);
  wi('info/準備情報-配列なし.json', (d) => { delete d.categories.データ.requiredData; });
  const vt = run('verified', 'info/準備情報-配列なし.json', '結合', SETUP, PREP);
  // 出力の行を、一部の字「配列 データ.requiredData がない」で見分けるため
  check('verified は配列 データ.requiredData がないと出す', vt.status === 1 && /配列 データ\.requiredData がない/.test(vt.stdout), vt.stdout);
  w('info/準備情報-壊れ.json', '{ "meta": ');
  check('verified は JSON でない準備情報を 2 にする', run('verified', 'info/準備情報-壊れ.json', '結合', SETUP, PREP).status === 2);
  // md を渡したとき: 呼び名に当たる利用者のいない役割(店長)の行(TC-002)の群を、prep と verified は求めない。
  {
    w('元/テストケース-利用者.json', '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n| TC-002 | だれ: 店長。画面: 注文の一覧(/orders)。データ: 確定した注文が 1 件ある。 |\n');
    w('cases/結合/テストデータの計画.json', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| TC-001 | 注文 1 件 | 目印で消す |\n| TC-002 | 確定した注文 1 件 | 目印で消す |\n');
    w('work/results/prep/report-店員.json', report([[['clerk でログインする'], 'passed'], [['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'passed']]));
    sec([U_CLERK]);
    const p0 = run('prep', 'cases/結合/テストデータの計画.json', '結合', 'work/results/prep/report-店員.json');
    // 出力の行を、一部の字「TC-002」で見分けるため
    check('prep は JSON を渡さないとき、すべての行の群を求める', p0.status === 1 && /TC-002: 「\[準備\] 結合-TC-002」のテストがない/.test(p0.stdout), p0.stdout);
    const p1 = run('prep', 'cases/結合/テストデータの計画.json', '結合', 'work/results/prep/report-店員.json', '元/テストケース-利用者.json');
    check('prep は md を渡したとき、呼び名に当たる利用者のいない行の ID の群を求めない', p1.status === 0 && noValues(p1.stdout), p1.stdout);
    w('work/results/prep/report-店員-抜け.json', report([[['clerk でログインする'], 'passed']]));
    const p2 = run('prep', 'cases/結合/テストデータの計画.json', '結合', 'work/results/prep/report-店員-抜け.json', '元/テストケース-利用者.json');
    // 出力の行を、一部の字「TC-001」で見分けるため
    check('prep は md を渡しても、利用者のいる行の群がないと出す', p2.status === 1 && /TC-001: 「\[準備\] 結合-TC-001」のテストがない/.test(p2.stdout) && !/TC-002/.test(p2.stdout), p2.stdout);
    sec(S1);
    const p3 = run('prep', 'cases/結合/テストデータの計画.json', '結合', 'work/results/prep/report-店員.json', '元/テストケース-利用者.json');
    // 出力の行を、一部の字「TC-002」で見分けるため
    check('prep は呼び名の利用者がいれば、その行の群を求める', p3.status === 1 && /TC-002:/.test(p3.stdout), p3.stdout);
    sec([U_CLERK]);
    wi('info/準備情報-利用者.json', datas([need('注文が 1 件ある', ['TC-001']), need('確定した注文が 1 件ある', ['TC-002'], { status: 'まだ' })]));
    const v1 = run('verified', 'info/準備情報-利用者.json', '結合', 'work/results/prep/report-店員.json', 'work/results/prep/report-店員.json');
    // 出力の行を、一部の字「データ.requiredData TC-002」で見分けるため
    check('verified は JSON を渡さないとき、利用者のいない呼び名の行の要るデータの状態も求める', v1.status === 1 && /データ\.requiredData TC-002: 状態が「まだ」/.test(v1.stdout), v1.stdout);
    const v2 = run('verified', 'info/準備情報-利用者.json', '結合', 'work/results/prep/report-店員.json', 'work/results/prep/report-店員.json', '元/テストケース-利用者.json');
    check('verified は md を渡したとき、利用者のいない呼び名の ID だけの要るデータの行に、状態と群を求めない', v2.status === 0, v2.stdout);
    wi('info/準備情報-利用者-2.json', datas([need('注文が 1 件ある', ['TC-001', 'TC-002']), need('確定した注文が 1 件ある', ['TC-002'], { status: 'まだ' })]));
    const v3 = run('verified', 'info/準備情報-利用者-2.json', '結合', 'work/results/prep/report-店員.json', 'work/results/prep/report-店員.json', '元/テストケース-利用者.json');
    check('verified は要るデータの行の、利用者のいない呼び名の ID の群を求めず、ほかの ID の群を求める', v3.status === 0, v3.stdout);
    // 呼び名ごとの利用者のいない役割は、inspectSecrets と同じ分け方(呼び名のままの _ROLE の利用者がいないときだけ、括弧の外の「か」で分ける)で決める。
    // 例 1 の続き: 括弧を持つ役割の「A か B」(TC-061)は、店長がいても、北店の担当の店員がいないので群を求めない。
    w('元/テストケース-括弧のか.json', '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-061 | だれ: 店員(北店の担当)か店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n');
    w('cases/結合/テストデータの計画-括弧のか.json', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| TC-061 | 注文 1 件 | 目印で消す |\n');
    sec([U_MANAGER]);
    const p4 = run('prep', 'cases/結合/テストデータの計画-括弧のか.json', '結合', 'work/results/prep/report-店員-抜け.json', '元/テストケース-括弧のか.json');
    check('prep は括弧を持つ役割の「A か B」の呼び名で、利用者のいない役割(店員(北店の担当))の行の群を求めない', p4.status === 0, p4.stdout);
    // 例 3(図書の貸し出しと返却): 館長のいない BK-11 は群を求めず、呼び名のままの _ROLE「司書か館長」の利用者がいる BK-12 は群を求める。
    w('元/テストケース-図書-群.json', '# 単体のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| BK-11 | だれ: 利用者か司書か館長。画面: 本の一覧(/books)。データ: 棚にある本が 1 冊ある。 |\n| BK-12 | だれ: 司書か館長。画面: 貸し出しの一覧(/loans)。データ: 貸し出し中の本が 1 冊ある。 |\n');
    w('cases/単体/テストデータの計画-図書.json', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| BK-11 | 本 1 冊 | 目印で消す |\n| BK-12 | 貸し出し中の本 1 冊 | 目印で消す |\n');
    sec([['READER', '利用者', 'reader.a1b2', 'Zq9-reader-Aa1'], ['LIBRARIAN', '司書', 'librarian.c3d4', 'Zq9-librarian-Bb2'], ['ANY', '司書か館長', 'any.g7h8', 'Zq9-any-Dd4']]);
    const p5 = run('prep', 'cases/単体/テストデータの計画-図書.json', '単体', 'work/results/prep/report-店員-抜け.json', '元/テストケース-図書-群.json');
    // 出力の行を、一部の字「BK-12: 「[準備] 単体-BK-12」のテストがない」で見分けるため
    check('prep は呼び名のままの _ROLE の利用者がいる「A か B」の行(BK-12)の群を、ほかの呼び名の利用者のいない役割(館長)で外さない', p5.status === 1 && /BK-12: 「\[準備\] 単体-BK-12」のテストがない/.test(p5.stdout) && !/BK-11/.test(p5.stdout), p5.stdout);
    sec(S1);
  }

  // proposals: 例 1 は初回(見出しと列の行だけの前の写し)、例 2(予約と確定)は前の写しの承認を残すか、外したか、消したか。
  const np = run('proposals', M('結合'), P('結合'), '元/テストケース-結合.json');
  // 出力の行を、一部の字「前の突き合わせの写しがない」で見分けるため
  check('proposals は前の写しがないと出す', np.status === 1 && /前の突き合わせの写しがない/.test(np.stdout));
  w(P('結合'), '# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n');
  const nt = run('proposals', M('結合'), P('結合'), '元/テストケース-結合.json');
  // 出力の行を、一部の字「見出し「テストケースの修正の提案」の下に」で見分けるため
  check('proposals は提案の表を持たない前の写しを出す', nt.status === 1 && /見出し「テストケースの修正の提案」の下に/.test(nt.stdout));
  w(P('結合'), PROPOSAL);
  check('proposals は見出しと列の行だけの前の写しで、承認が空なら合格にする', run('proposals', M('結合'), P('結合'), '元/テストケース-結合.json').status === 0);
  w(M('承認'), `${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。 | docs/設計.md:120 | する |\n`);
  const pr1 = run('proposals', M('承認'), P('結合'), '元/テストケース-結合.json');
  // 出力の行を、一部の字「TC-004: 承認が「する」で、前の突き合わせに ID」で見分けるため
  check('proposals は前の写しにない行の承認を出す', pr1.status === 1 && /TC-004: 承認が「する」で、前の突き合わせに ID、元の文、直す案が同じ行がない/.test(pr1.stdout));
  const RS = `${PROPOSAL}| RS-03 | データ: 確定前の予約が 1 件ある。 | データ: 確定した予約が 1 件ある。 | docs/設計/予約.md:40 | しない |\n`;
  const RS4 = '| RS-04 | 2. 「確定」と出る。 | 2. 「確定済み」と出る。 | docs/設計/予約.md:52 | する |\n';
  const MD_RS = '# 予約のテストケース\n\n| ID | 前提条件 | 手順 | 期待結果 |\n|---|---|---|---|\n| RS-03 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 確定前の予約が 1 件ある。 | 1. 押す。 | 1. 出る。 |\n| RS-04 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 予約が 1 件ある。 | 1. 押す。 | 2. 「確定」と出る。 |\n| RS-05 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 予約が 1 件ある。 | 1. 押す。 | 1. 出る。 |\n';
  w('元/テストケース-予約確定.json', MD_RS);
  w(P('予約'), `${RS}${RS4}`);
  w(M('予約'), `${RS}${RS4}| RS-05 | 1. 押す。 | 1. 「確定」を押す。 | docs/設計/予約.md:60 | |\n`);
  check('proposals は前の写しと同じ行の承認を合格にする', run('proposals', M('予約'), P('予約'), '元/テストケース-予約確定.json').status === 0);
  // 直す案を、前の突き合わせの直す案と違う字に置き換えるため
  w(M('予約'), `${RS.replace('データ: 確定した予約が 1 件ある。', 'データ: 確定して 1 日たった予約が 1 件ある。')}${RS4}`);
  check('proposals は直す案が変わった行に残った承認を出す', run('proposals', M('予約'), P('予約'), '元/テストケース-予約確定.json').status === 1);
  // 直す案を置き換え、承認「しない」を空にするため
  w(M('予約'), `${RS.replace('データ: 確定した予約が 1 件ある。', 'データ: 確定して 1 日たった予約が 1 件ある。').replace('| しない |', '| |')}${RS4}`);
  const pr2 = run('proposals', M('予約'), P('予約'), '元/テストケース-予約確定.json');
  // 出力の行を、一部の字「承認が外れた提案: RS-03」で見分けるため
  check('proposals は直す案が変わって承認が空になった行を、違反にせず「承認が外れた提案」に出す', pr2.status === 0 && /承認が外れた提案: RS-03/.test(pr2.stdout));
  // 直す案を変えずに、承認「しない」を空にするため
  w(M('予約'), `${RS.replace('| しない |', '| |')}`);
  const pr3 = run('proposals', M('予約'), P('予約'), '元/テストケース-予約確定.json');
  // 出力の行を、一部の字「RS-03: 前の突き合わせの承認「しない」の行が」で見分けるため
  check('proposals は承認を空に戻した行と、消した行を出す', pr3.status === 1 && /RS-03: 前の突き合わせの承認「しない」の行が、承認を 未承認 か別の値にして/.test(pr3.stdout) && /RS-04: 前の突き合わせの承認「する」の行が、消されて/.test(pr3.stdout));
  // proposals: 人が designing-black-box-test-cases で元の JSON を直したあとの実行し直し。例 2(予約と確定)は、承認が「する」の RS-04 を元の JSON に入れた。
  w('元/テストケース-予約確定-直した.json', MD_RS.replace('| 2. 「確定」と出る。 |', '| 2. 「確定済み」と出る。 |'));
  w(M('予約'), RS);
  const pr4 = run('proposals', M('予約'), P('予約'), '元/テストケース-予約確定-直した.json');
  // 出力の行を、一部の字「元の JSON で片づいた提案: RS-04」で見分けるため
  check('proposals は元の JSON で片づいた承認の行が消えたのを、違反にせず「元の JSON で片づいた提案」に出す', pr4.status === 0 && /元の JSON で片づいた提案: RS-04/.test(pr4.stdout), pr4.stdout);
  w(M('予約'), `${RS}${RS4}`);
  const pr5 = run('proposals', M('予約'), P('予約'), '元/テストケース-予約確定-直した.json');
  // 出力の行を、一部の字「RS-04: 承認が「する」で、元の文が」で見分けるため
  check('proposals は元の JSON で片づいた提案に承認「する」を残した行を出す', pr5.status === 1 && /RS-04: 承認が「する」で、元の文が 元\/テストケース-予約確定-直した\.json の同じ ID の行にない/.test(pr5.stdout), pr5.stdout);
  // 例 3(在庫の引き当て)は、元の JSON から行 ST-04 を消したので、承認「する」の行が消えてよい。
  w('元/テストケース-在庫-消した.json', '# 在庫のテストケース\n\n| ID | 準備 |\n|---|---|\n| ST-05 | 引き当てる数: 1 |\n');
  w(M('在庫'), PROPOSAL);
  const pr6 = run('proposals', M('在庫'), P('在庫'), '元/テストケース-在庫-消した.json');
  // 出力の行を、一部の字「元の JSON で片づいた提案: ST-04」で見分けるため
  check('proposals は元の JSON から行を消した提案を「元の JSON で片づいた提案」に出す', pr6.status === 0 && /元の JSON で片づいた提案: ST-04/.test(pr6.stdout), pr6.stdout);
  // 例 4(図書の貸し出しと返却): 元の文のパスワードの字を「<パスワードの字>」に置き換えた提案は、元の JSON の同じ ID の行にあるものとして扱い、承認を残す。
  const MD_PW = '# 単体のテストケース\n\n| ID | 準備 |\n|---|---|\n| BK-05 | ユーザー名: librarian01、パスワード: Lib-Pass-77。 |\n';
  const PW_ROW = '| BK-05 | ユーザー名: librarian01、パスワード: <パスワードの字>。 | ユーザー名: librarian01、パスワード: <決める値: 司書のパスワード>。 | テストケースが 1 つのアカウントに違うパスワードを書いている。BK-02 | しない |\n';
  w('元/テストケース-字の提案.json', MD_PW);
  w(P('字の提案'), `${PROPOSAL}${PW_ROW}`);
  w(M('字の提案'), `${PROPOSAL}${PW_ROW}`);
  const pw1 = run('proposals', M('字の提案'), P('字の提案'), '元/テストケース-字の提案.json');
  // 出力の行を、一部の字「片づいた」で見分けるため
  check('proposals は元の文の <パスワードの字> を、元の JSON の字に当てて、承認の行を合格にする', pw1.status === 0 && !/片づいた/.test(pw1.stdout), pw1.stdout);
  // 元の JSON の、<パスワードの字> のほかの字を変えるため
  w('元/テストケース-字の提案-直した.json', MD_PW.replace('ユーザー名: librarian01', 'ユーザー名: librarian02'));
  w(M('字の提案'), PROPOSAL);
  const pw2 = run('proposals', M('字の提案'), P('字の提案'), '元/テストケース-字の提案-直した.json');
  // 出力の行を、一部の字「元の JSON で片づいた提案: BK-05」で見分けるため
  check('proposals は <パスワードの字> のほかの字が元の JSON と違うとき、「元の JSON で片づいた提案」に出す', pw2.status === 0 && /元の JSON で片づいた提案: BK-05/.test(pw2.stdout), pw2.stdout);

  // ── urls: 公開パスの頭を持つアプリは、テストケースの URL に頭を付けた URL を開く(頭で始まる URL と origin 付きの URL は、そのまま)。──
  {
    const HEAD = (d) => { d.categories.画面.facts[0].value = '/app'; d.categories.ログイン.urls = { loginUrl: v('/app/login'), homeUrl: v('/app/home') }; };
    const withHead = (open) => urls(MD1, HEAD, { 'cases/結合/結合-TC-001.e2e.ts': `import { test } from '../../lib/fixtures.ts';\ntest('結合-TC-001', async ({ app }) => { await app.open('${open}'); });\n` });
    check('urls は、公開パスの頭が /app のとき、テストケースの URL に頭を付けた URL を合格にする', withHead('/app/orders?status=open').status === 0, withHead('/app/orders?status=open').stdout);
    check('urls は、公開パスの頭が /app のとき、頭のない URL を出す', withHead('/orders?status=open').status === 1);
  }
  // ── urls: lib/、cases/、work/.e2e/try-files/ のコード。例 1(注文の一覧と詳細)は合格の形。──
  const GUIDE_URL = (d) => { d.categories.画面.screens = [scr('決済', '/orders/:id/pay')]; };
  const ok = urls(MD1, GUIDE_URL, {
    'lib/auth.setup.e2e.ts': "await app.open('/login');\nawait app.open('/home');\n",
    'cases/結合/結合-TC-001.e2e.ts': "import { test } from '../../lib/fixtures.ts';\nimport { make } from '../../lib/data.ts';\n// app.open('/orders/9') はコメントなので拾わない\ntest('結合-TC-002 の名前を持つ題名', async () => {\n  await app.open('/orders?status=open');\n  await app.open(`/orders?status=open`);\n  await clearState();\n  await app.open('/login');\n});\n",
    'work/.e2e/try-files/試し-結合-TC-002.e2e.ts': "import { test } from '../../../lib/fixtures.ts';\nawait page.goto(`https://shop.example.com/orders/${order.id}`);\n",
    'cases/結合/準備の確かめ.e2e.ts': "describe('[準備] 結合-TC-003', () => {\n  test('読む手段で対象のデータを読める', async ({ services }) => { await services.db.countRows(); });\n});\n",
    'lib/fixtures.ts': "export const f = async ({ request }) => { await request.post('/api/orders'); };\n",
  });
  check('urls は ID ごとの始まりの画面と、clearState のあとのログインの画面と、準備の確かめの群を合格にし、lib/users.mjs の雛形を違反にしない', ok.status === 0, ok.stdout);
  // テストは userFor で利用者の名前を引き、credentials.user(userFor('店員')) のあとにログインの画面を開いてよい。
  const uf = urls(MD1, GUIDE_URL, {
    'cases/結合/結合-TC-002.e2e.ts': "import { credentials } from 'e2e';\nimport { test } from '../../lib/fixtures.ts';\nimport { userFor } from '../../lib/users.mjs';\ntest('結合-TC-002', { session: userFor('店員') }, async ({ app }) => {\n  await app.open('https://shop.example.com/orders/12');\n  const user = credentials.user(userFor('店員'));\n  await app.open('/login');\n});\n",
  });
  check('urls は lib/users.mjs の userFor の import と、credentials.user(userFor(…)) のあとのログインの画面を合格にする', uf.status === 0, uf.stdout);
  const uf2 = urls(MD1, GUIDE_URL, { 'cases/結合/結合-TC-002.e2e.ts': "import { userFor } from '../../lib/users.mjs';\nawait app.open('https://shop.example.com/orders/12');\nawait app.open('/login');\n" });
  check('urls は credentials.user( も clearState( もないログインの画面を出す', uf2.status === 1 && uf2.stdout.includes('cases/結合/結合-TC-002.e2e.ts:3: /login'), uf2.stdout);
  // 前提条件の「画面:」が仮-番号の行は、準備情報の画面.screens に同じ名前の画面があっても、URL を開かせない。例 1(注文の決済、仮-2)と例 2(図書の貸し出しの一覧、仮-1)。
  const tmp1 = urls(MD1, GUIDE_URL, { 'cases/結合/結合-TC-003.e2e.ts': "await app.open('/orders/5/pay');\n" });
  // 出力の行を、一部の字「TC-003: 画面: … の URL を決められない」で見分けるため
  check('urls は「画面:」が仮-番号の行(決済(仮-2))が、準備情報の画面.screens の URL を開くと出し、URL を決められない行として出さない', tmp1.status === 1 && tmp1.stdout.includes('cases/結合/結合-TC-003.e2e.ts:1: /orders/5/pay(TC-003 が開いてよい URL: なし)') && !/TC-003: 画面: .* の URL を決められない/.test(tmp1.stdout), tmp1.stdout);
  // 例 1 の違反: 途中で別の行の始まりの画面、クエリ、clearState のないログイン、共有の部品、注記と文字列の目印、helper。
  const u = urls(MD1, GUIDE_URL, {
    'lib/auth.setup.e2e.ts': "await app.open('/login');\n",
    'cases/結合/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\nawait screen.tap();\nawait app.open('/orders/7');\nawait app.open('/orders?status=closed');\n// clearState() のあとに入り直す\nconst s = 'credentials.user(';\nawait app.open('/login');\n",
    'lib/fixtures.ts': "export const f = async ({ app }) => { await app.open('/orders?status=open'); };\n",
    'lib/nav.mts': "export const go = (app, id) => app.open('/orders/' + id);\n",
    'lib/services/pay.js': "\nawait page.goto(`/orders/${id}/pay`);\n",
    'lib/helpers/nav.ts': "// 結合-TC-001 の部品\nconst title = '結合-TC-001';\nconst ui = app; export const go = () => ui.open('/orders?status=open');\nconst o = app.open;\nawait app['goto']('/x');\n",
    'cases/結合/準備の確かめ.e2e.ts': "// describe('[準備] 結合-TC-003'\nawait app.open('/orders/5/pay');\n",
  });
  check('urls は別のテストケースの始まりの画面を途中で開くと出す', u.status === 1 && u.stdout.includes('cases/結合/結合-TC-001.e2e.ts:3: /orders/7(TC-001 が開いてよい URL: /orders?status=open)'), u.stdout);
  check('urls はクエリの違う URL と、注記と文字列の中の clearState と credentials.user のあとのログインの画面を出す', u.stdout.includes('cases/結合/結合-TC-001.e2e.ts:4: /orders?status=closed') && u.stdout.includes('cases/結合/結合-TC-001.e2e.ts:7: /login'), u.stdout);
  check('urls は lib/ の共有の部品(fixtures、部品、services/)が開く呼び出しを出す', ['lib/fixtures.ts:1:', "lib/nav.mts:1: '/orders/' + id", 'lib/services/pay.js:2: /orders/${id}/pay(テストケースの ID を持たない部品は URL を開かない)'].every((x) => u.stdout.includes(x)), u.stdout);
  check('urls は注記と文字列の中の目印を ID にせず、lib/ の部品の呼び出しと参照と角括弧の呼び出しを出す', ['lib/helpers/nav.ts:3:', 'lib/helpers/nav.ts:4: const o = app.open;', 'lib/helpers/nav.ts:5: /x', 'cases/結合/準備の確かめ.e2e.ts:2: /orders/5/pay(テストケースの ID を持たない'].every((x) => u.stdout.includes(x)), u.stdout);
  // 例 2(図書の貸し出しと返却): 拾い方と比べ方と読むファイルの違反。
  const MD2 = '| ID | 前提条件 |\n|---|---|\n| BK-01 | だれ: 利用者。画面: 図書の一覧。データ: 本が 1 冊ある。 |\n| BK-02 | だれ: 利用者。画面: なし(API: 貸し出しの API)。データ: 本が 1 冊ある。 |\n| BK-03 | だれ: 利用者。画面: 貸し出し(/loans/:id)。データ: 本が 1 冊ある。 |\n';
  // md の ID の頭 BK- を、すべて TC- に置き換えるため
  const u2 = urls(MD2.replace(/BK-/g, 'TC-'), (d) => { d.categories.画面.screens = [scr('返却', '/returns')]; }, {
    'cases/結合/結合-TC-02.e2e.ts': "await app.open('/books');\n",
    'cases/結合/結合-TC-03.e2e.ts': [
      "const { open: go } = app;",
      "const { goto: g } = page;",
      "await app[m]('/loans/1');",
      "location.href = '/returns';",
      "window.location.assign('/admin');",
      "await page.navigate('/admin');",
      "await page.visit('/admin');",
      "await app.open('https://other.example.com/loans/3');",
      "await app.open(`/loans/${a ? '1' : '2'}`);",
      "await app.open(`/loans/${id}?x=1&y=2`);",
      "await app.open('/loans/4', { wait: true });",
      "import { x } from '../../tools/x.mjs';",
      "const y = await import(name);",
      "await app.open('/loans/5');",
    ].join('\n') + '\n',
    'lib/node_modules/pkg/index.js': "location.replace('/admin');\n",
    'lib/sessions/x.mjs': "await page.goto('/admin');\n",
  });
  const has = (x) => u2.stdout.includes(x);
  // 出力の行を、一部の字「TC-01: 画面」で見分けるため
  check('urls は括弧のない画面の行を、URL を決められない行として出さず、API だけの行が開く URL を出す', u2.status === 1 && !/TC-01: 画面:/.test(u2.stdout) && has('cases/結合/結合-TC-02.e2e.ts:1: /books(TC-02 が開いてよい URL: なし)'), u2.stdout);
  // 括弧のない画面(例 2 の図書の一覧)は、準備情報の画面.screens に同じ名前の画面があっても、その URL を開かせない。
  const bareScreen = urls(MD2.replace(/BK-/g, 'TC-'), (d) => { d.categories.画面.screens = [scr('図書の一覧', '/books')]; }, { 'cases/結合/結合-TC-01.e2e.ts': "await app.open('/books');\n" });
  check('urls は括弧のない画面の行が、準備情報の画面.screens の URL を開くと出す', bareScreen.status === 1 && bareScreen.stdout.includes('cases/結合/結合-TC-01.e2e.ts:1: /books(TC-01 が開いてよい URL: なし)'), bareScreen.stdout);
  check('urls は名前を変えた分割代入と、添字が文字列でない呼び出しを出す', [1, 2, 3].every((n) => has(`cases/結合/結合-TC-03.e2e.ts:${n}:`)));
  check('urls は location.href、location.assign、.navigate、.visit を拾う', [4, 5, 6, 7].every((n) => has(`cases/結合/結合-TC-03.e2e.ts:${n}:`)));
  check('urls は違う origin、${…} の中の引用符と ? と &、第 2 引数を出す', [8, 9, 10, 11].every((n) => has(`cases/結合/結合-TC-03.e2e.ts:${n}:`)) && !has('cases/結合/結合-TC-03.e2e.ts:14:'));
  check('urls は 3 つのフォルダの外の import と、文字列でない import を出す', has('cases/結合/結合-TC-03.e2e.ts:12: import ../../tools/x.mjs') && has('cases/結合/結合-TC-03.e2e.ts:13:'), u2.stdout);
  check('urls は lib/ の下の node_modules と sessions のファイルも読む', has('lib/node_modules/pkg/index.js:1:') && has('lib/sessions/x.mjs:1:'), u2.stdout);

  // urls: 正しい入力は違反にしない(直下の設定の型だけの import、末尾のカンマ、オブジェクトの値の open、正規表現のリテラルの中の字)。
  const fine = urls(MD1, GUIDE_URL, {
    'lib/fixtures.ts': "import { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Order } from './data.ts';\nimport fs from 'node:fs';\n",
    'cases/結合/結合-TC-001.e2e.ts': "import type config from '../../e2e.config.ts';\nawait app.open(\n  '/orders?status=open',\n);\nawait expect(screen.getByRole('dialog', { open: true })).toBeVisible();\nconst re = /app.open('\\/admin')/;\nconst q = `${config.name}`;\n",
  });
  check('urls は直下の設定の型だけの import、末尾のカンマ、{ open: true }、正規表現のリテラルの中の字を違反にしない', fine.status === 0, fine.stdout);

  // urls: 雛形のとおりに作った e2e のフォルダは、準備の検査 11 を通る。例 1(注文の一覧と詳細。DB のサービスと、secrets の利用者でログインする setup)。
  const PREP_DATA = "import { randomBytes } from 'node:crypto';\nexport type Conn = { url: string };\nexport type Order = { id: string };\nexport function newTestId(slug: string): string {\n  return `${slug}-${randomBytes(3).toString('hex')}`;\n}\nexport async function createOrder(conn: Conn, id: string): Promise<Order> { return { id }; }\nexport async function readOrder(conn: Conn, id: string) { return null; }\nexport async function removeOrder(conn: Conn, id: string): Promise<Record<string, number>> { return {}; }\nexport async function listTables(conn: Conn): Promise<string[]> { return []; }\nexport async function countRows(conn: Conn, tables: string[]): Promise<Record<string, number>> { return {}; }\nexport async function removeLoginRows(conn: Conn): Promise<Record<string, number>> { return {}; }\n";
  const SERVICE = "// テスト用の環境の DB を立てて止める。\nimport { defineService } from 'e2e';\nimport { countRows, createOrder, listTables, readOrder, removeLoginRows, removeOrder, type Conn } from '../data.ts';\nimport { addUser, removeUsers } from '../users.mjs';\nimport { shared } from './state.ts';\nexport const db = defineService({\n  startupTimeout: 240_000,\n  async *start({ signal }) {\n    const conn: Conn = { url: 'http://127.0.0.1:54329' };\n    shared.conn = conn;\n    await addUser();\n    const tables = await listTables(conn);\n    const before = await countRows(conn, tables);\n    yield {\n      url: conn.url,\n      createOrder: (id: string) => createOrder(conn, id),\n      readOrder: (id: string) => readOrder(conn, id),\n      removeOrder: (id: string) => removeOrder(conn, id),\n      countRows: () => countRows(conn, tables),\n    };\n    await removeLoginRows(conn);\n    const after = await countRows(conn, tables);\n    await removeUsers();\n  },\n});\n";
  const STATE = "import type { Conn } from '../data.ts';\nexport const shared: { conn?: Conn } = {};\n";
  const FIXTURES = "// テストデータの fixture。\nimport { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Order } from './data.ts';\n\nexport const test = base.extend<{ oneOrder: Order }, {}, typeof config>({\n  /** 注文が 1 件ある。 */\n  oneOrder: async ({ services }, use) => {\n    const id = newTestId('結合-TC-001');\n    const data = await services.db.createOrder(id);\n    try {\n      await use(data);\n    } finally {\n      await services.db.removeOrder(id);\n    }\n  },\n});\n";
  const AUTH = "import { test } from '@e2e-dev/web';\nimport { credentials, expect } from 'e2e';\nimport { users } from './users.mjs';\nfor (const u of users) {\n  test.setup(`${u.name} でログインする`, { sessions: [u.name] }, async ({ app, screen, session }) => {\n    const user = credentials.user(u.name);\n    await app.open('/login');\n    await screen.getByLabel('ユーザー名').fill(user.username);\n    await session.save(u.name);\n  });\n}\ntest('店長のログインの状態を戻すと最初の画面が出る', { session: 'manager' }, async ({ app, screen }) => {\n  await app.open('/home');\n});\n";
  const PREPCHECK = "// テストデータの計画の行ごとに、fixture でデータを作って消し、前とあとの件数が同じかを確かめる。\nimport { credentials, describe, expect } from 'e2e';\nimport { test } from '../../lib/fixtures.ts';\nimport { userFor } from '../../lib/users.mjs';\n\ndescribe('[準備] 結合-TC-001', { tags: ['prep'] }, () => {\n  let before: Record<string, number> = {};\n  test.beforeAll(async ({ services }) => {\n    before = await services.db.countRows();\n  });\n  test('作ったデータを読める', { session: userFor('店長') }, async ({ services, oneOrder }) => {\n    expect(await services.db.readOrder(oneOrder.id)).toBeTruthy();\n  });\n  test('手順の最初の画面に対象のデータが出る', { session: userFor('店長') }, async ({ app, screen, oneOrder }) => {\n    await app.open('/orders?status=open');\n    await expect(screen.getByText(oneOrder.id)).toBeVisible();\n  });\n  test.afterAll(async ({ services }) => {\n    expect(await services.db.countRows()).toEqual(before);\n  });\n});\n\ndescribe('[準備] 結合-TC-003', { tags: ['prep'] }, () => {\n  test('読む手段で対象のデータを読める', { session: userFor('店員') }, async ({ services }) => {\n    expect(await services.db.countRows()).toBeTruthy();\n  });\n  test('店員でログインし直す', async ({ app, screen }) => {\n    const user = credentials.user(userFor('店員'));\n    await app.open('/login');\n    await screen.getByLabel('ユーザー名').fill(user.username);\n  });\n});\n";
  const TRY = "// 試し-TC-001: 注文の一覧を開くと、注文が出る\n// 突き合わせ: 種類 一致、扱い 期待結果のまま書く。根拠: src/pages/Orders.tsx:12\nimport { expect } from 'e2e';\nimport { test } from '../../lib/fixtures.ts';\nimport { userFor } from '../../lib/users.mjs';\n\ntest('試し 結合-TC-001 注文の一覧を開くと、注文が出る', { tags: ['try'], session: userFor('店長') }, async ({ app, screen, oneOrder }) => {\n  // 前提条件の画面を開く。\n  await app.open('/orders?status=open');\n  // 1. 「注文」を押す。\n  await screen.getByRole('button', '注文').tap();\n  // 期待結果 1. 注文が出る。\n  await expect(screen.getByText(oneOrder.id)).toBeVisible();\n});\n";
  const t1u = urls(MD1, GUIDE_URL, {
    'lib/data.ts': PREP_DATA, 'lib/services/db.ts': SERVICE, 'lib/services/state.ts': STATE, 'lib/fixtures.ts': FIXTURES,
    'lib/auth.setup.e2e.ts': AUTH, 'cases/結合/準備の確かめ.e2e.ts': PREPCHECK, 'cases/結合/試し-TC-001.e2e.ts': TRY,
    'cases/結合/結合-TC-002.e2e.ts': "import { expect } from 'e2e';\nimport { test } from '../../lib/fixtures.ts';\nimport { userFor } from '../../lib/users.mjs';\ntest('結合-TC-002', { session: userFor('店員') }, async ({ app, screen }) => {\n  await app.open('https://shop.example.com/orders/12');\n  await clearState();\n  await app.open('/login');\n});\n",
  });
  check('urls は雛形のとおりに作った e2e のフォルダ(例 1)を合格にする', t1u.status === 0, t1u.stdout);
  // 例 2(図書の貸し出しと返却。DB のサービスがなく、件数を数えるだけのサービスと、積み重ねた fixture と、API だけの行を持つ)。
  const MD3 = '| ID | 前提条件 |\n|---|---|\n| BK-01 | だれ: 利用者。画面: 貸し出しの一覧(仮-1)。データ: 本が 1 冊ある。 |\n| BK-02 | だれ: 利用者。画面: なし(API: 貸し出しの API)。データ: 本が 1 冊ある。 |\n| BK-03 | だれ: 司書。画面: 返却(https://lib.example.com/returns?shelf=a、仮-2)。データ: 貸し出し中の本が 1 冊ある。 |\n';
  const t2u = urls(MD3, (d) => { d.categories.画面.screens = [scr('貸し出しの一覧', '/loans')]; }, {
    // 注文の表の名前 Order を、本の表の名前 Book に置き換えるため
    'lib/data.ts': PREP_DATA.replace(/Order/g, 'Book'),
    'lib/services/seed.ts': "import { defineService } from 'e2e';\nimport { countRows, listTables, type Conn } from '../data.ts';\nexport const seed = defineService({\n  async *start() {\n    const conn: Conn = { url: 'file:work/.e2e-db/test.db' };\n    const tables = await listTables(conn);\n    yield { countRows: () => countRows(conn, tables) };\n  },\n});\n",
    'lib/fixtures.ts': "import { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Book } from './data.ts';\nexport const test = base.extend<{ oneBook: Book; lentBook: Book }, {}, typeof config>({\n  oneBook: async ({ services }, use) => { await use({ id: newTestId('単体-BK-01') }); },\n  lentBook: async ({ oneBook, request }, use) => { await request.post('/api/loans', { data: { id: oneBook.id } }); await use(oneBook); },\n});\n",
    'cases/単体/準備の確かめ.e2e.ts': "import { describe, expect } from 'e2e';\nimport { test } from '../../lib/fixtures.ts';\ndescribe('[準備] 単体-BK-02', { tags: ['prep'] }, () => {\n  test('読む手段で対象のデータを読める', async ({ services, oneBook }) => {\n    expect(await services.seed.countRows()).toBeTruthy();\n  });\n});\ndescribe(\"[準備] 単体-BK-03\", { tags: ['prep'] }, () => {\n  test('手順の最初の画面に対象のデータが出る', { session: 'librarian' }, async ({ app, lentBook }) => {\n    await app.open('/returns?shelf=a');\n  });\n});\n",
    // 結合の試しのファイルを、単体の BK-01 の、前提条件の画面を開かない試しのファイルに置き換えるため
    'cases/単体/試し-BK-01.e2e.ts': TRY.replace(/結合-TC-001/g, '単体-BK-01').replace(/TC-001/g, 'BK-01').replace("  // 前提条件の画面を開く。\n  await app.open('/orders?status=open');\n", "  // 前提条件の画面は仮-1 で、テストケースが URL を決めていないので開かない。\n").replace(/oneOrder/g, 'oneBook'),
    'work/.e2e/try-files/試し-単体-BK-03.e2e.ts': "import { test } from '../../../lib/fixtures.ts';\ntest('試し 単体-BK-03', async ({ app }) => {\n  await app.open('https://lib.example.com/returns?shelf=a');\n});\n",
  }, '単体');
  check('urls は雛形のとおりに作った e2e のフォルダ(例 2)を合格にする', t2u.status === 0, t2u.stdout);
  const tmp2 = urls(MD3, (d) => { d.categories.画面.screens = [scr('貸し出しの一覧', '/loans')]; }, { 'work/.e2e/try-files/試し-単体-BK-01.e2e.ts': "await app.open('/loans');\n", 'cases/単体/試し-BK-01.e2e.ts': "await app.open('/loans');\n" }, '単体');
  check('urls は「画面:」が仮-番号の行(貸し出しの一覧(仮-1))の試しのファイルが、準備情報の画面.screens の URL を開くと出す', tmp2.status === 1 && tmp2.stdout.includes('work/.e2e/try-files/試し-単体-BK-01.e2e.ts:1: /loans(BK-01 が開いてよい URL: なし)') && tmp2.stdout.includes('cases/単体/試し-BK-01.e2e.ts:1: /loans(BK-01 が開いてよい URL: なし)'), tmp2.stdout);

  // urls: 言い換えの違反。例 1(注文の一覧と詳細)は、文字列とテンプレートと正規表現で隠す書き方と、画面を差し替える呼び出し。
  const pz = urls(MD1, GUIDE_URL, {
    'cases/結合/結合-TC-001.e2e.ts': [
      "const t = `${await app.open('/admin')}`;",
      // 引用符を含む正規表現のあとの app.open を、検査が読み落とさないかを試す行を作るため
      "const r = /'/; await app.open('/admin2');",
      "await app['go' + 'to']('/admin');",
      "const f = page.goto;",
      "history.pushState({}, '', '/admin');",
      "location.pathname = '/admin';",
      "window['location'] = '/admin';",
      "globalThis.location = '/admin';",
      "const { location } = window;",
      "await page.evaluate(\"location.href = '/admin'\");",
      "await page.addInitScript('window.open(1)');",
      "await page.setContent('<p>注文</p>');",
      "await page.route('**/orders', (r) => r.fulfill({}));",
      "await page.evaluate(() => document.title);",
    ].join('\n') + '\n',
  });
  check('urls は ${…} の中と、正規表現のリテラルのあとの呼び出しと、組み立てた添字と、goto の参照を出す', pz.status === 1 && [1, 2, 3, 4].every((n) => pz.stdout.includes(`cases/結合/結合-TC-001.e2e.ts:${n}:`)));
  check('urls は history と、location を左辺に持つ代入と、location の分割代入を出す', [5, 6, 7, 8, 9].every((n) => pz.stdout.includes(`cases/結合/結合-TC-001.e2e.ts:${n}:`)));
  check('urls は字で画面を動かす evaluate と addInitScript と、setContent と route を出し、字を持たない evaluate を出さない', [10, 11, 12, 13].every((n) => pz.stdout.includes(`cases/結合/結合-TC-001.e2e.ts:${n}:`)) && !pz.stdout.includes('cases/結合/結合-TC-001.e2e.ts:14:'));
  // 例 2(図書の貸し出しと返却): 置き場の違うテストの名前のファイルと、テストのファイルの import と、読めないパスの import。
  const pq = urls(MD3, (d) => { d.categories.画面.screens = [scr('貸し出しの一覧', '/loans')]; }, {
    'lib/単体-BK-01.e2e.ts': "await app.open('/loans');\n",
    'cases/単体/sub/単体-BK-01.e2e.ts': "await app.open('/loans');\n",
    'cases/結合/単体-BK-01.e2e.ts': "await app.open('/loans');\n",
    'lib/helpers/run.ts': "import '../../cases/単体/単体-BK-01.e2e.ts';\nimport x from '/tmp/x.mjs';\nimport y from '#internal/y';\nimport { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\nimport z from 'file:///tmp/z.mjs';\n",
    'cases/単体/単体-BK-03.e2e.ts': "await app.open('https://lib.example.com/returns?shelf=a');\n",
  }, '単体');
  const h2 = (x) => pq.stdout.includes(x);
  check('urls は cases/<工程>/ の直下でないテストの名前のファイルと、別の工程のフォルダのファイルを、ID を持たない部品として出す', pq.status === 1 && h2('lib/単体-BK-01.e2e.ts:1: /loans(テストケースの ID を持たない') && h2('cases/単体/sub/単体-BK-01.e2e.ts:1: /loans(テストケースの ID を持たない') && h2('cases/結合/単体-BK-01.e2e.ts:1: /loans(テストケースの ID を持たない') && !h2('cases/単体/単体-BK-03.e2e.ts:1:'), pq.stdout);
  check('urls はテストのファイルの import と、絶対のパスと # と file: の import と、createRequire を出す', [1, 2, 3, 5, 6].every((n) => h2(`lib/helpers/run.ts:${n}:`)) && h2('(テストのファイルを部品として読まない)'), pq.stdout);
  // 確認の方法(レビュー 2 の 1): e2e のフォルダの直下のファイルと、node: と e2e と @e2e-dev/web のほかのパッケージを読むテストを、違反にする。
  // 例 1(注文の一覧と詳細): 直下の nav.ts で別の画面を開く。例 2(図書の貸し出しと返却): 直下の設定を型でなく読み、ほかのパッケージを読む。
  w('nav.ts', "export const go = (app) => app.open('/admin');\n");
  const r1u = urls(MD1, GUIDE_URL, { 'cases/結合/結合-TC-001.e2e.ts': "import { go } from '../../nav.ts';\nawait app.open('/orders?status=open');\nawait go(app);\n" });
  check('urls は直下の nav.ts を読むテストを出す', r1u.status === 1 && r1u.stdout.includes('cases/結合/結合-TC-001.e2e.ts:1: import ../../nav.ts(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)'), r1u.stdout);
  rm('nav.ts');
  const r2u = urls(MD3, null, {
    'cases/単体/単体-BK-03.e2e.ts': "import config from '../../e2e.config.ts';\nimport { go } from 'nav-helper';\nimport { x } from '@scope/nav';\nimport fs from 'node:fs';\nimport { expect } from 'e2e';\nimport { web } from '@e2e-dev/web/engine';\n",
  }, '単体');
  check('urls は直下の設定を型でなく読む import と、ほかのパッケージの import を出し、node: と e2e と @e2e-dev/web を出さない', r2u.status === 1 && [1, 2, 3].every((n) => r2u.stdout.includes(`cases/単体/単体-BK-03.e2e.ts:${n}:`)) && ![4, 5, 6].some((n) => r2u.stdout.includes(`cases/単体/単体-BK-03.e2e.ts:${n}:`)), r2u.stdout);
  // 確認の方法(レビュー 2 の 2): auth.setup の最初に途中の画面を開く形を違反にし、ログインの画面は準備情報から取る。
  // 例 1(注文の一覧と詳細): auth.setup が決済の画面を最初に開き、テストが clearState のあとにその画面を開く。例 2(図書の貸し出しと返却): 準備情報のログインの画面が /signin。
  const a1 = urls(MD1, GUIDE_URL, {
    'lib/auth.setup.e2e.ts': "await app.open('/orders/5/pay');\nawait app.open('/login');\nawait app.open('/home');\n",
    'cases/結合/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\nawait clearState();\nawait app.open('/orders/5/pay');\n",
  });
  check('urls は auth.setup が最初に開く途中の画面を出し、clearState のあとにその画面を開くテストも出す', a1.status === 1 && a1.stdout.includes('lib/auth.setup.e2e.ts:1: /orders/5/pay(auth.setup が開いてよい URL: /login、/home)') && a1.stdout.includes('cases/結合/結合-TC-001.e2e.ts:3: /orders/5/pay') && !a1.stdout.includes('auth.setup.e2e.ts:2:') && !a1.stdout.includes('auth.setup.e2e.ts:3:'), a1.stdout);
  const LIB_LOGIN = (d) => { d.categories.ログイン.urls = { loginUrl: v('/signin'), homeUrl: v('/books') }; };
  const a2 = urls(MD3, LIB_LOGIN, {
    'lib/auth.setup.e2e.ts': "await page.goto('/signin');\nawait page.goto('/loans');\nawait page.goto('/books');\n",
    'cases/単体/単体-BK-03.e2e.ts': "import { userFor } from '../../lib/users.mjs';\nawait app.open('https://lib.example.com/returns?shelf=a');\nawait credentials.user(userFor('司書'));\nawait app.open('/signin');\n",
  }, '単体');
  // 出力の行を、一部の字「単体-BK-03」で見分けるため
  check('urls は準備情報のログインの画面(/signin)を、auth.setup とテストの入り直しに許し、auth.setup が開く途中の画面を出す', a2.status === 1 && a2.stdout.includes('lib/auth.setup.e2e.ts:2: /loans(auth.setup が開いてよい URL: /signin、/books)') && !/単体-BK-03/.test(a2.stdout), a2.stdout);
  const a3 = urls(MD1, (d) => { d.categories.ログイン.urls = {}; }, { 'cases/結合/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\n" });
  check('urls は準備情報のログイン.urls の URL の欄の抜けを出す', a3.status === 1 && a3.stdout.includes('準備情報.json に、ログイン.urls.loginUrl の値がない') && a3.stdout.includes('準備情報.json に、ログイン.urls.homeUrl の値がない'), a3.stdout);
  // 確認の方法(レビュー 2 の 3): データの項目の名前の open と location、URL を開かない部品の関数、環境変数の頭を付けた URL は、違反にしない。
  // 例 1(注文の一覧と詳細): テストのファイルに 5 つの書き方。例 2(図書の貸し出しと返却): lib/ のファイルの DB を開く部品と、試しのファイルの、受付の場所の変数。
  const n1 = urls(MD1, GUIDE_URL, {
    'cases/結合/結合-TC-001.e2e.ts': [
      "import fs from 'node:fs/promises';",
      "const isClosed = !order.open;",
      "const { open: isOpen } = order;",
      "const location = '受付';",
      "await services.account.open(order.id);",
      "const h = await fs.open(path, 'r');",
      "await app.open(process.env.E2E_BASE_URL + '/orders?status=open');",
      "await app.open(`${process.env.E2E_BASE_URL}/orders?status=open`);",
    ].join('\n') + '\n',
  });
  check('urls は order.open、{ open: isOpen }、const location、services.account.open、fs.open、環境変数の頭を付けた URL を違反にしない', n1.status === 0, n1.stdout);
  const n2 = urls(MD3, null, {
    'lib/db.ts': "export async function open(o: { filename: string }) { return o; }\n",
    'lib/data.ts': "import { open } from './db.ts';\nexport async function readBook(id: string) { const db = await open({ filename: 'work/.e2e-db/test.db' }); return db; }\n",
    'work/.e2e/try-files/試し-単体-BK-03.e2e.ts': "let location = '返却の受付';\nlocation = '貸し出しの受付';\nconst shelf = book.location.replace('棚', '');\nawait app.open(`${process.env.E2E_BASE_URL}/returns?shelf=a`);\n",
  }, '単体');
  check('urls はファイルの DB を開く部品の open({...}) と、本の場所の location と、ローカルの変数の location を違反にしない', n2.status === 0, n2.stdout);
  const n3 = urls(MD1, GUIDE_URL, { 'cases/結合/結合-TC-001.e2e.ts': "await app.open(process.env.E2E_BASE_URL + '/admin');\nconst ui = page; await ui.goto('/admin');\nawait (await context.newPage()).goto('/admin');\n" });
  check('urls は環境変数の頭を外したパスで照らし、画面の受け手を別の名前で受けた呼び出しと、呼び出しの結果を受け手にする呼び出しを出す', n3.status === 1 && n3.stdout.includes('cases/結合/結合-TC-001.e2e.ts:1: /admin') && n3.stdout.includes('cases/結合/結合-TC-001.e2e.ts:2: /admin') && n3.stdout.includes('cases/結合/結合-TC-001.e2e.ts:3: /admin'), n3.stdout);
  // 受け手の名前をリテラルでない値で宣言し直した形は、画面の受け手のままとする。例 1(注文の一覧と詳細): 新しいページを page で受ける。例 2(図書の貸し出しと返却): 起動した画面を app で受ける。
  const s1 = urls(MD1, GUIDE_URL, { 'cases/結合/結合-TC-001.e2e.ts': "const page = await context.newPage();\nawait page.goto('/admin');\n" });
  check('urls は const page = await context.newPage() のあとの page.goto を出す', s1.status === 1 && s1.stdout.includes('cases/結合/結合-TC-001.e2e.ts:2: /admin'), s1.stdout);
  const s2 = urls(MD3, null, { 'cases/単体/単体-BK-03.e2e.ts': "const app = await start();\nawait app.open('/admin');\n" }, '単体');
  check('urls は const app = await start() のあとの app.open を出す', s2.status === 1 && s2.stdout.includes('cases/単体/単体-BK-03.e2e.ts:2: /admin'), s2.stdout);
  // 確認の方法(レビュー 8 の 1): 同じ行の違反は 1 回だけ出す。例 1 は open の分割代入と呼び出し、例 2 は goto の名前を変えた分割代入と location の分割代入。
  const d1 = urls(MD1, GUIDE_URL, { 'cases/結合/結合-TC-001.e2e.ts': "const { open } = app; open('/x');\nconst { goto: g, location } = page; await g('/y');\n" });
  const count = (out, key) => out.split('\n').filter((l) => l.startsWith(key)).length;
  check('urls は const { open } = app; open(...) の違反を 1 行に 1 回だけ出す', d1.status === 1 && count(d1.stdout, 'cases/結合/結合-TC-001.e2e.ts:1:') === 1 && count(d1.stdout, 'cases/結合/結合-TC-001.e2e.ts:2:') === 1, d1.stdout);
  // 確認の方法(レビュー 8 の 2): 準備の確かめのファイルで、describe の群を閉じたあとの最上段の呼び出しは、どの ID のものでもない。
  // 例 1(注文の一覧と詳細): 群のあとの呼び出し。例 2(図書の貸し出しと返却): 2 つの群の間の呼び出し。
  const g1 = urls(MD1, GUIDE_URL, { 'cases/結合/準備の確かめ.e2e.ts': "describe('[準備] 結合-TC-001', () => {\n  test('a', async () => { await app.open('/orders?status=open'); });\n});\nawait app.open('/orders?status=open');\n" });
  check('urls は群を閉じたあとの最上段の呼び出しを、ID を持たない呼び出しとして出す', g1.status === 1 && g1.stdout.includes('cases/結合/準備の確かめ.e2e.ts:4: /orders?status=open(テストケースの ID を持たない') && !g1.stdout.includes('準備の確かめ.e2e.ts:2:'), g1.stdout);
  const g2 = urls(MD3, null, { 'cases/単体/準備の確かめ.e2e.ts': "describe('[準備] 単体-BK-03', () => {\n  test('a', async () => { await app.open('/returns?shelf=a'); });\n});\nawait app.open('/returns?shelf=a');\ndescribe('[準備] 単体-BK-02', () => {\n  test('b', async ({ services }) => { await services.seed.countRows(); });\n});\n" }, '単体');
  check('urls は 2 つの群の間の呼び出しを、前の群の ID のものとしない', g2.status === 1 && g2.stdout.includes('cases/単体/準備の確かめ.e2e.ts:4: /returns?shelf=a(テストケースの ID を持たない') && !g2.stdout.includes('準備の確かめ.e2e.ts:2:'), g2.stdout);
  // 準備の確かめの describe の目印は、その工程のフォルダの 準備の確かめ.e2e.ts の中だけで読む。
  const g3 = urls(MD1, GUIDE_URL, { 'lib/準備の確かめ.e2e.ts': "describe('[準備] 結合-TC-001', () => {\n  test('a', async () => { await app.open('/orders?status=open'); });\n});\n" });
  check('urls は工程のフォルダの外の describe の目印を ID にしない', g3.status === 1 && g3.stdout.includes('lib/準備の確かめ.e2e.ts:2: /orders?status=open(テストケースの ID を持たない'), g3.stdout);

  // 「画面: なし(外部: …)」の行(designing-black-box-test-cases の形)。テストケースが手順の「」か準備の「<名前>URL: <URL>。」で決めた URL を開いてよく、
  // URL を決めていない行は、画面の URL を決めていない行として扱う。例 1(図書の貸し出しと返却。アドレス欄から始める行)と、例 2(会員の登録。確認メールから始める行)。
  const EXT = '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| BK-31 | だれ: ログインしていない。画面: なし(外部: ブラウザのアドレス欄)。データ: 本が 1 冊ある。 | なし | 1. ブラウザのアドレス欄に「/books」を入れて開く。 2. 本の一覧で「借りる」を押す。 | 2. ログインの画面が出る。 |\n'
    + '| BK-32 | だれ: 利用者。画面: なし(外部: ブラウザのアドレス欄)。データ: 本が 1 冊ある。 | 開く URL: /loans?state=open。 | 1. ブラウザのアドレス欄に、準備した URL を入れて開く。 2. ブラウザで開き直す。 | 2. 貸し出しの一覧が出る。 |\n'
    + '| MB-05 | だれ: ログインしていない。画面: なし(外部: 確認メール)。データ: 仮登録の会員が 1 人いる。 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 1. 準備した確認メールのリンクを押す。 | 1. 「登録しました」が出る。 |\n';
  const ex1 = urls(EXT, null, {
    'work/.e2e/try-files/試し-単体-BK-31.e2e.ts': "await app.open('/books');\nawait screen.getByRole('button', '借りる').tap();\n",
    'cases/単体/試し-BK-32.e2e.ts': "await app.open('/loans?state=open');\nawait app.open('/loans?state=open');\n",
  }, '単体');
  check('urls は「なし(外部: …)」の行が、手順の「」と準備の「開く URL: 」でテストケースが決めた URL を開くのを合格にする', ex1.status === 0, ex1.stdout);
  const ex2 = urls(EXT, null, { 'work/.e2e/try-files/試し-単体-BK-31.e2e.ts': "await app.open('/admin');\n", 'cases/単体/単体-MB-05.e2e.ts': "await app.open('/members/confirm');\n" }, '単体');
  check('urls は「なし(外部: …)」の行が、テストケースが決めていない URL を開くと出し、URL を決めていない行(確認メール)にどの URL も許さない', ex2.status === 1 && ex2.stdout.includes('work/.e2e/try-files/試し-単体-BK-31.e2e.ts:1: /admin(BK-31 が開いてよい URL: /books)') && ex2.stdout.includes('cases/単体/単体-MB-05.e2e.ts:1: /members/confirm(MB-05 が開いてよい URL: なし)'), ex2.stdout);
  rmCode();
  w('元/テストケース-外部.json', EXT);
  w(M('外部'), `| ID | 種類 |\n|---|---|\n| BK-31 | 一致 |\n| BK-32 | 一致 |\n| MB-05 | 値を決めていない |\n\n${PROPOSAL}| MB-05 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 確認メールのリンク 1 つ(<決める値: 確認メールのリンクの用意の仕方>)。 | テストケースが値を決めていない(仮-5)。決める値がない | |\n`);
  const ue1 = run('undecided', '元/テストケース-外部.json', M('外部'));
  // 出力の行を、一部の字「BK-3[12]」で見分けるため
  check('undecided は URL を決めた「なし(外部: …)」の行を見ず、URL を決めていない行に、画面の URL の根拠の提案を求める', ue1.status === 1 && !/BK-3[12]/.test(ue1.stdout) && /MB-05: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(ue1.stdout), ue1.stdout);
  w(M('外部'), `| ID | 種類 |\n|---|---|\n| BK-31 | 一致 |\n| BK-32 | 一致 |\n| MB-05 | 値を決めていない |\n\n${PROPOSAL}| MB-05 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 確認メールのリンク 1 つ(<決める値: 確認メールのリンクの用意の仕方>)。 | テストケースが値を決めていない(仮-5)。決める値がない | |\n| MB-05 | 1. 準備した確認メールのリンクを押す。 | 1. ブラウザのアドレス欄に「<決める値: 確認メールのリンクの URL>」を入れて開く。 | テストケースが画面の URL を決めていない(外部: 確認メール)。決める値がない | |\n`);
  w('work/.e2e/try-files/試し-結合-MB-05.e2e.ts', "await screen.getByRole('link', '登録').tap();\n");
  const ue2 = run('undecided', '元/テストケース-外部.json', M('外部'));
  // 出力の行を、一部の字「MB-05: 前提条件の「画面:」の URL」で見分けるため
  check('undecided は URL を決めていない「なし(外部: …)」の行の試しのテストのファイルを出し、URL を決めた行の試しは出さない', ue2.status === 1 && /MB-05: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル work\/\.e2e\/try-files\/試し-結合-MB-05\.e2e\.ts がある/.test(ue2.stdout) && !/BK-3[12]/.test(ue2.stdout) && !/提案の行がない|行で、表/.test(ue2.stdout), ue2.stdout);
  rm('work/.e2e/try-files');

  // untriedRows: 「だれ:」の呼び名が仮-番号を持つ行は、試しを書かない。
  w(M('括弧の中'), `| ID | 種類 |\n|---|---|\n| TC-041 | 一致 |\n| BK-41 | 値を決めていない |\n\n${PROPOSAL}| BK-41 | だれ: 利用者(貸し出しを止められた利用者、作り方は仮-7)。 | だれ: 利用者(貸し出しを止められた利用者、作り方は<決める値: 貸し出しを止めた利用者の作り方>)。 | テストケースが値を決めていない(仮-7)。決める値がない | |\n`);
  w('work/.e2e/try-files/試し-結合-BK-41.e2e.ts', "await app.open('/books');\n");
  w('work/.e2e/try-files/試し-結合-TC-041.e2e.ts', "await app.open('/orders');\n");
  const pt = run('undecided', '元/テストケース-括弧の中.json', M('括弧の中'));
  // 出力の行を、一部の字「BK-41: 前提条件の「だれ:」の呼び名か「データ:」が仮」で見分けるため
  check('undecided は「だれ:」の呼び名が仮-番号を持つ行の試しのテストのファイルを出し、ほかの行の試しは出さない', pt.status === 1 && /BK-41: 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行\(テストケースが利用者かデータを決めていない行\)に、試しのテストのファイル/.test(pt.stdout) && !/TC-041/.test(pt.stdout), pt.stdout);
  rm('work/.e2e/try-files');
  // 例 3(予約と確定): 「データ:」が仮-番号を持つ行も、試しを書かない。
  w('元/テストケース-データの仮.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| RS-21 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 確定前の予約が 仮-8 件ある。 | なし | 1. 押す。 | 1. 出る。 |\n');
  w(M('データの仮'), `| ID | 種類 |\n|---|---|\n| RS-21 | 値を決めていない |\n\n${PROPOSAL}| RS-21 | データ: 確定前の予約が 仮-8 件ある。 | データ: 確定前の予約が <決める値: 予約の件数> 件ある。 | テストケースが値を決めていない(仮-8)。決める値がない | |\n`);
  w('cases/結合/試し-RS-21.e2e.ts', "await app.open('/reservations');\n");
  const pd = run('undecided', '元/テストケース-データの仮.json', M('データの仮'));
  // 出力の行を、一部の字「RS-21: 前提条件の「だれ:」の呼び名か「データ:」が仮」で見分けるため
  check('undecided は「データ:」が仮-番号を持つ行の試しのテストのファイルを出す', pd.status === 1 && /RS-21: 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行/.test(pd.stdout), pd.stdout);
  rm('cases/予約');

  rmCode();
  // 欄「工程」を持たない JSON は、工程のフォルダを決められないので 2 にする
  w('元/見出しなし.json', JSON.stringify({ テストケース: [] }));
  const nh = run('urls', '元/見出しなし.json', 'info/準備情報-URL.json');
  // 出力の行を、一部の字「1 行目が「# <工程>のテストケース」でない」で見分けるため
  check('urls は欄「工程」を持たないテストケースの JSON を 2 にする', nh.status === 2 && /欄「工程」が空か、文字列でない/.test(nh.stdout), nh.stdout);

  // counts: 例 1 は表の一覧と前と後が同じで、実行の中の時刻。例 2 は数の違う表と、一覧の抜けと、一覧にない表と、整数でない件数と、別の実行の時刻。
  // counts の準備情報.json と、listTables の問い合わせの文を持つ lib/data.ts。例 1(注文の一覧と詳細。サーバーの DB で、実行のあとに DB がない)。
  const T0 = '2026-12-01T00:00:00.000Z';
  const Q1 = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'";
  const cleanup = (rows) => rows.map(([name, value]) => ({ id: nid('r'), name, value, evidence: EV }));
  const counting = (query, dbFile, rows) => (d) => {
    const x = d.categories.データ;
    x.counting = { listQuery: v(query), dbFile: v(dbFile) };
    x.cleanupRows = cleanup(rows);
  };
  wi('info/準備情報-数.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]));
  w('lib/data.ts', `export const LIST_TABLES_QUERY = \`${Q1}\`;\n`);
  const C1 = { startedAt: '2026-12-01T00:00:01.000Z', tables: ['orders', 'order_items', 'jobs', 'sessions', 'login_logs'], listQuery: Q1, before: { orders: 3, order_items: 5, jobs: 0, sessions: 0, login_logs: 0 }, after: { orders: 3, order_items: 5, jobs: 0, sessions: 0, login_logs: 0 }, removed: { sessions: 4, login_logs: 4 } };
  w('work/results/try/report.json', report([], T0));
  w('work/results/try/counts.json', JSON.stringify(C1));
  const c1 = run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数.json');
  check('counts は実行の中の時刻で、表の一覧と前と後が同じで、問い合わせの文が lib/ にあり、消した行が準備情報に合えば合格', c1.status === 0, c1.stdout);
  w('work/results/try/counts.json', JSON.stringify({ ...C1, startedAt: '2026-11-30T00:00:00.000Z', tables: ['loans', 'books', 'stock_holds', 'notes', 'sessions', 'login_logs'], before: { loans: 1, books: 4, notes: -1, sessions: 0, login_logs: 0 }, after: { loans: 3, books: 4, audit_logs: 2, notes: -1, sessions: 0, login_logs: 0 } }));
  const cn = run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数.json');
  // 出力の行を、一部の字「loans: 前 1、後 3」で見分けるため
  check('counts は数の違う表と、数えていない表と、一覧にない表と、整数でない件数と、実行の外の時刻を出す', cn.status === 1 && /loans: 前 1、後 3/.test(cn.stdout) && /stock_holds: 表の一覧にあり、before にない/.test(cn.stdout) && /audit_logs: before か after にあり、表の一覧にない/.test(cn.stdout) && /notes: before の件数「-1」が 0 以上の整数でない/.test(cn.stdout) && /startedAt「2026-11-30T00:00:00.000Z」が/.test(cn.stdout), cn.stdout);
  w('work/results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', before: { orders: 3 }, after: { orders: 3 } }));
  check('counts は表の一覧がないと 1', run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数.json').status === 1);
  check('counts は counts.json がないときも 1', run('counts', 'work/results/try/none.json', 'work/results/try/report.json', 'info/準備情報-数.json').status === 1);
  check('counts は準備情報.json の引数がないと 2', run('counts', 'work/results/try/counts.json', 'work/results/try/report.json').status === 2);
  // 確認の方法(レビュー 3): 表 1 つだけを手で書いた counts.json を違反にする。例 1 は、サーバーの DB で、問い合わせの文と消した行の記録がない。
  w('work/results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', tables: ['orders'], before: { orders: 3 }, after: { orders: 3 } }));
  const ch1 = run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数.json');
  // 出力の行を、一部の字「listQuery「」が、準備情報の」で見分けるため
  check('counts は表 1 つだけを手で書いた counts.json(サーバーの DB)を、問い合わせの文と消した行がないとして出す', ch1.status === 1 && /listQuery「」が、準備情報の データ\.counting\.listQuery と違う/.test(ch1.stdout) && /removed\(removeLoginRows が表ごとに消した行の数\)がない/.test(ch1.stdout) && /sessions: 準備情報の データ\.cleanupRows の表が/.test(ch1.stdout), ch1.stdout);
  // dbFile が「なし」のとき、DB から表の一覧を取り直して tables と比べる(例 1 の続き。コンテナの DB は、起動済みの環境)。
  // lib/data.ts を書く まとめ.sql/write-db-crud.sql は setting-up-e2e-test-harness だけが持つので、隣にあるスキルでだけ確かめる
  if (fs.existsSync(path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), 'まとめ.sql/write-db-crud.sql'))) {
    // 受けた SQL にかかわらず、表 orders と order_items の列を JSON で返す偽の psql(DB を取り直す部品が、実際に DB のコマンドを実行することを見るため)
    const fake = path.join(tmp, 'fake-psql.mjs');
    fs.writeFileSync(fake, "#!/usr/bin/env node\nprocess.stdin.resume(); process.stdin.on('end', () => { const col = (tbl) => ({ tbl, name: 'id', type: 'text', nullable: false, pk: true, dflt: false, len: null }); console.log(JSON.stringify([col('orders'), col('order_items'), col('jobs'), col('sessions'), col('login_logs')])); });\n");
    fs.chmodSync(fake, 0o755);
    const live = (d) => { d.categories.環境.shape.shape = v('起動済みのテスト専用の環境を使う'); d.categories.データ.db = { kind: v('postgres'), command: v(JSON.stringify([fake])), checkColumn: v('orders: note'), marker: v('E2E-') }; };
    const crudSrc = spawnSync(process.execPath, [path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), '../../共通/scripts/shared', '書き出す.mjs'), 'まとめ.sql/write-db-crud.sql', `フォルダ:=${tmp}`, '種類:=postgres'], { encoding: 'utf8' });
    const counts = (info) => run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', info);
    w('work/results/try/counts.json', JSON.stringify(C1));
    wi('info/準備情報-数-取り直し.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), live);
    // listQuery の文は、lib/ のコードに要るので、まとめ.sql/write-db-crud.sql が書いた lib/data.ts の後ろに追加する
    fs.appendFileSync(path.join(tmp, 'lib', 'data.ts'), `\nexport const LIST_TABLES_QUERY = \`${Q1}\`;\n`);
    check('counts は、DB から取り直した表の一覧が tables と同じなら、dbFile が「なし」でも合格にする', crudSrc.status === 0 && counts('info/準備情報-数-取り直し.json').status === 0, counts('info/準備情報-数-取り直し.json').stdout);
    w('work/results/try/counts.json', JSON.stringify({ ...C1, tables: ['orders', 'order_items', 'jobs', 'sessions'], before: { orders: 3, order_items: 5, jobs: 0, sessions: 0 }, after: { orders: 3, order_items: 5, jobs: 0, sessions: 0 } }));
    const gap = counts('info/準備情報-数-取り直し.json');
    // 出力の行を、一部の字「DB から取り直した表の一覧にあり」で見分けるため
    check('counts は、DB から取り直した表の一覧にあり tables にない表を出す', gap.status === 1 && /login_logs: DB から取り直した表の一覧にあり、work\/results\/try\/counts\.json の tables にない/.test(gap.stdout), gap.stdout);
    w('work/results/try/counts.json', JSON.stringify({ ...C1, tables: [...C1.tables, 'audit_logs'], before: { ...C1.before, audit_logs: 0 }, after: { ...C1.after, audit_logs: 0 } }));
    const extra = counts('info/準備情報-数-取り直し.json');
    // 出力に、取り直した一覧にない表 audit_logs の行が出ることを確かめるため
    check('counts は、tables にあり DB から取り直した表の一覧にない表を出す', extra.status === 1 && /audit_logs: work\/results\/try\/counts\.json の tables にあり、DB から取り直した表の一覧にない/.test(extra.stdout), extra.stdout);
    // DB のコマンドを実行できないとき: 起動済みの環境は違反、実行のたびに立てて止める環境は、実行のあとに DB がないので違反にしない。
    w('work/results/try/counts.json', JSON.stringify(C1));
    const gone = (d) => { live(d); d.categories.データ.db.command = v(JSON.stringify([path.join(tmp, 'ない-psql')])); };
    const down = counts(wi('info/準備情報-数-つながらない.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), gone));
    // 出力に、DB の表の一覧を取り直せないという違反が出ることを確かめるため
    check('counts は、起動済みの環境の DB の表の一覧を取り直せないときを出す', down.status === 1 && /DB の表の一覧を取り直せない/.test(down.stdout), down.stdout);
    const stopped = counts(wi('info/準備情報-数-止めた.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), (d) => { gone(d); d.categories.環境.shape.shape = v('実行のたびに立てて止める'); }));
    // 出力に、違反にせず「取り直さなかった」と出ることを確かめるため
    check('counts は、実行のたびに立てて止める環境の DB の表の一覧を取り直せないときを、違反にせず「取り直さなかった」で出す', stopped.status === 0 && /表の一覧を取り直さなかった: DB の表の一覧を取り直せない/.test(stopped.stdout), stopped.stdout);
    const noList = counts(wi('info/準備情報-数-不明.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), (d) => { live(d); d.categories.データ.db.command = v('psql'); }));
    // 出力に、データ.db.command が JSON の配列でないという違反が出ることを確かめるため
    check('counts は、データ.db.command が JSON の配列でないときを出す', noList.status === 1 && /データ\.db\.command が、コマンドと引数の JSON の配列/.test(noList.stdout), noList.stdout);
    w('lib/data.ts', `export const LIST_TABLES_QUERY = \`${Q1}\`;\n`);
    const noFn = counts('info/準備情報-数-取り直し.json');
    // 出力に、lib/data.ts が listColumns を export しないという違反が出ることを確かめるため
    check('counts は、lib/data.ts が listColumns を export しないときを出す', noFn.status === 1 && /lib\/data\.ts が、listColumns を export しない/.test(noFn.stdout), noFn.stdout);
    rm('lib/data.ts');
  }
  // 例 2(図書の貸し出しと返却。ファイルの DB): 準備の検査が DB のファイルから表の一覧を読み、表 1 つだけの counts.json を出す。
  rm('lib/data.ts');
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(path.join(tmp, 'work', '.e2e-db'), { recursive: true });
  const db = new DatabaseSync(path.join(tmp, 'work', '.e2e-db', 'test.db'));
  db.exec('CREATE TABLE books (id TEXT); CREATE TABLE loans (id TEXT); CREATE TABLE tokens (id TEXT);');
  db.close();
  const Q2 = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'";
  wi('info/準備情報-数-図書.json', counting(Q2, 'work/.e2e-db/test.db', [['tokens', 'テスト用アカウントの ID の行']]));
  w('lib/services/seed.ts', `export const LIST_TABLES_QUERY = \`${Q2}\`;\n`);
  const C2 = { startedAt: '2026-12-01T00:00:01.000Z', tables: ['books', 'loans', 'tokens'], listQuery: Q2, before: { books: 2, loans: 0, tokens: 0 }, after: { books: 2, loans: 0, tokens: 0 }, removed: { tokens: 2 } };
  w('work/results/try/counts.json', JSON.stringify(C2));
  const c2 = run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数-図書.json');
  check('counts はファイルの DB の表の一覧と同じ tables と、lib/services/ の問い合わせの文を合格にする', c2.status === 0, c2.stdout);
  w('work/results/try/counts.json', JSON.stringify({ ...C2, tables: ['books'], before: { books: 2 }, after: { books: 2 }, removed: { tokens: 2, loans: 1 } }));
  const ch2 = run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数-図書.json');
  // 出力の行を、一部の字「loans: DB のファイルにあり」で見分けるため
  check('counts は表 1 つだけを手で書いた counts.json(ファイルの DB)と、準備情報にない表の removed を出す', ch2.status === 1 && /loans: DB のファイルにあり、/.test(ch2.stdout) && /tokens: DB のファイルにあり、/.test(ch2.stdout) && /loans: work\/results\/try\/counts\.json の removed にあり、準備情報の データ\.cleanupRows にない/.test(ch2.stdout), ch2.stdout);
  // 準備情報の欄の抜けと、表の名前を書き並べた問い合わせと、lib/ にない問い合わせの文。例 3(在庫の引き当て)。問い合わせの文が lib/ の外(work/)にあっても、lib/ にないとする。
  rm('lib/services/seed.ts');
  w('work/logs/query.ts', "export const Q = `SELECT 'stocks' AS name UNION SELECT 'holds'`;\n");
  wi('info/準備情報-数-抜け.json', counting("SELECT 'stocks' AS name UNION SELECT 'holds'", 'なし', []), (d) => { delete d.categories.データ.counting.dbFile; delete d.categories.データ.cleanupRows; });
  w('work/results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', tables: ['stocks', 'holds'], listQuery: "SELECT 'stocks' AS name UNION SELECT 'holds'", before: { stocks: 1, holds: 0 }, after: { stocks: 1, holds: 0 }, removed: {} }));
  const ch3 = run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', 'info/準備情報-数-抜け.json');
  // 出力の行を、一部の字「データ.counting.dbFile がない」で見分けるため
  check('counts は準備情報の欄の抜けと、表の名前を書き並べた問い合わせと、lib/ のコードにない問い合わせの文を出す', ch3.status === 1 && /データ\.counting\.dbFile がない/.test(ch3.stdout) && /データ\.cleanupRows がない/.test(ch3.stdout) && /stocks: 準備情報の データ\.counting\.listQuery が、表の名前を書き並べている/.test(ch3.stdout) && /lib\/ のコードの中にない/.test(ch3.stdout), ch3.stdout);
  rm('work/.e2e-db'); rm('work/logs');

  // 書く先と準備の検査.md の準備の検査 5 と 6 の正規表現を、表の字のまま実行する。
  w('cases/結合/テストデータの計画.json', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | なし | なし | なし | なし |\n| TC-002 | 注文が 1 件 | 注文の明細、注文の順に消す | なし | oneOrder |\n');
  check('準備の検査 5 の消し方は空でない行を合格にする', run('table', 'cases/結合/テストデータの計画.json', '-', '作るデータ=.', '消し方=.').status === 0);
  w('cases/単体/テストデータの計画.json', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| BK-01 | 本が 1 冊 | |\n');
  check('準備の検査 5 の消し方は空の行を 1 にする', run('table', 'cases/単体/テストデータの計画.json', '-', '消し方=.').status === 1);
  const KIND = '種類=^(一致|値を決めていない|できない|不一致)(、(値を決めていない|できない|不一致))*$';
  w(M('種類'), '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 一致、値を決めていない | 期待結果のまま書く |\n| TC-002 | 値を決めていない、不一致 | 期待結果のまま書く |\n');
  check('準備の検査 6 の種類と扱いの正規表現が合う', run('table', M('種類'), '-', KIND, '扱い=^期待結果のまま書く$').status === 0);
  w(M('古い'), '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 食い違う | アプリの実際に合わせて書く |\n');
  const old = run('table', M('古い'), '-', KIND, '扱い=^期待結果のまま書く$');
  // 出力の行を、一部の字「列「種類」」で見分けるため
  check('準備の検査 6 は古い種類と扱いの値を 1 にする', old.status === 1 && /列「種類」/.test(old.stdout) && /列「扱い」/.test(old.stdout));
  w(M('埋める'), '| ID | 種類 | 扱い |\n|---|---|---|\n| ST-01 | 埋める | 期待結果のまま書く |\n| ST-02 | 一致、埋める | 期待結果のまま書く |\n');
  const fl = run('table', M('埋める'), '-', KIND);
  // 出力の行を、一部の字「ST-01」で見分けるため
  check('準備の検査 6 は、アプリから値を埋めた種類「埋める」を 1 にする', fl.status === 1 && /ST-01/.test(fl.stdout) && /ST-02/.test(fl.stdout));

  w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '^0.17.2' } }));
  w('package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w('.npmrc', 'save-exact=true\n');
  const pins = run('pins');
  // 出力の行を、一部の字「0.17.2」で見分けるため
  check('pins は ^ の版と .npmrc の足りない行を出す', pins.status === 1 && /\^0\.17\.2/.test(pins.stdout) && /engine-strict/.test(pins.stdout));
  // 環境に既に入っている e2e を使う形: node_modules が環境の node_modules へのリンクで、package-lock.json がない。リンク先の版を比べる。
  {
    w('環境/node_modules/e2e/package.json', JSON.stringify({ name: 'e2e', version: '0.26.1' }));
    w('環境/node_modules/@e2e-dev/web/package.json', JSON.stringify({ name: '@e2e-dev/web', version: '0.17.2' }));
    fs.renameSync(path.join(tmp, 'package-lock.json'), path.join(tmp, 'package-lock.json.保存'));
    fs.symlinkSync(path.join(tmp, '環境', 'node_modules'), path.join(tmp, 'node_modules'));
    w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
    w('.npmrc', 'save-exact=true\nengine-strict=true\n');
    const pl = run('pins');
    check('pins は node_modules が環境の node_modules へのリンクのとき、package-lock.json を求めず、リンク先の版が同じなら合格にする', pl.status === 0, pl.stdout);
    w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.2', '@e2e-dev/web': '0.17.2' } }));
    const pl2 = run('pins');
    // 出力の行を、一部の字「node_modules(環境の node_modules」で見分けるため
    check('pins は リンク先の版が package.json と違うと出す', pl2.status === 1 && /node_modules\(環境の node_modules へのリンク\): e2e の版が 0\.26\.1/.test(pl2.stdout), pl2.stdout);
    fs.unlinkSync(path.join(tmp, 'node_modules'));
    rm('環境');
    const pl3 = run('pins');
    check('pins は node_modules がリンクでないとき、package-lock.json がなければ終了コード 2 で止める', pl3.status === 2, pl3.stdout);
    fs.renameSync(path.join(tmp, 'package-lock.json.保存'), path.join(tmp, 'package-lock.json'));
  }
  w('work/results/report/report.json', JSON.stringify({ run: { status: 'passed', summary: { selected: 2, passed: 2, failed: 0, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results: [] } }));
  check('report が合格', run('report', 'work/results/report/report.json').status === 0);
  w('work/results/report/report-落ちた.json', JSON.stringify({ run: { status: 'failed', summary: { selected: 2, passed: 1, failed: 1, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results: [] } }));
  check('report は落ちたテストを持つ report を 1 にする', run('report', 'work/results/report/report-落ちた.json').status === 1);

  // ── 試しのファイルの工程。単体と結合が同じ ID で違う URL を持ち、単体の試しのファイルが旧い名前で残る形。──
  {
    const md = (u) => `| ID | 前提条件 | 準備 | 手順 |\n|---|---|---|---|\n| TC-001 | だれ: 店長。画面: 注文(${u})。データ: なし。 | なし | 1. 押す。 |\n`;
    w('元/テストケース-単体の注文.json', `# 単体のテストケース\n\n${md('/orders')}`);
    w('cases/単体/テストケースの場所.json', JSON.stringify({ 'テストケースの JSON': path.join(tmp, '元/テストケース-単体の注文.json') }));
    const unit = (u) => `test('試し 単体-TC-001 注文', async ({ app }) => { await app.open('${u}'); });\n`;
    const go = (files) => urls(md('/users'), null, files);
    let r = go({ 'work/.e2e/try-files/試し-TC-001.e2e.ts': unit('/orders'), 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts': "await app.open('/users');\n" });
    check('urls は同じ ID のほかの工程の旧い名前の試しのファイルを、その工程の行で確かめて合格にする', r.status === 0, r.stdout);
    r = go({ 'work/.e2e/try-files/試し-単体-TC-001.e2e.ts': "await app.open('/users');\n" });
    check('urls はほかの工程の試しのファイルの違う URL を、その工程の行の URL を示して出す', r.status === 1 && r.stdout.includes('試し-単体-TC-001.e2e.ts:1: /users(TC-001 が開いてよい URL: /orders)'), r.stdout);
    r = go({ 'work/.e2e/try-files/試し-TC-001.e2e.ts': 'export {};\n' });
    check('urls は工程の決まらない試しのファイルを違反にし、案内を出し、ファイルを残す', r.status === 1 && r.stdout.includes('試し-TC-001.e2e.ts: 試しのファイルの工程が決まらない') && fs.existsSync(path.join(tmp, 'work/.e2e/try-files/試し-TC-001.e2e.ts')), r.stdout);
    rm('work/.e2e/try-files');
    w('元/テストケース-仮の画面.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-001 | だれ: 店長。画面: 決済(仮-4)。データ: なし。 | なし | 1. 押す。 | 1. 出る。 |\n');
    w(M('仮の画面'), `| ID | 種類 |\n|---|---|\n| TC-001 | 値を決めていない |\n\n${PROPOSAL}| TC-001 | 画面: 決済(仮-4)。 | 画面: 決済(<決める値: 決済の画面の URL>)。 | テストケースが画面の URL を決めていない(仮-4)。決める値がない | |\n`);
    w('work/.e2e/try-files/試し-単体-TC-001.e2e.ts', unit('/orders'));
    w('work/.e2e/try-files/試し-TC-001.e2e.ts', unit('/orders'));
    w('cases/単体/試し-TC-001.e2e.ts', unit('/orders'));
    r = run('undecided', '元/テストケース-仮の画面.json', M('仮の画面'));
    check('undecided は同じ ID のほかの工程の試しのファイルを出さない', r.status === 0, r.stdout);
    rm('work/.e2e/try-files');
    rm('cases/単体/試し-TC-001.e2e.ts');
    rm('cases/単体/テストケースの場所.json');
  }

  // try-files の、試し- で始まる名前のフォルダは読まない。
  {
    w('元/テストケース-フォルダ.json', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-001 | だれ: 店長。画面: 決済(仮-4)。データ: なし。 | なし | 1. 押す。 | 1. 出る。 |\n');
    w(M('フォルダ'), `| ID | 種類 |\n|---|---|\n| TC-001 | 値を決めていない |\n\n${PROPOSAL}| TC-001 | 画面: 決済(仮-4)。 | 画面: 決済(<決める値: URL>)。 | テストケースが画面の URL を決めていない(仮-4)。決める値がない | |\n`);
    w('work/.e2e/try-files/試し-結合-TC-001.e2e.ts/a.txt', '');
    const r = run('undecided', '元/テストケース-フォルダ.json', M('フォルダ'));
    check('undecided は試し- で始まるフォルダがあっても落ちない', r.status === 0, r.stdout);
    rm('work/.e2e/try-files');
  }

  // ── secrets: secrets/ の 2 つのファイルの _ID と _PASSWORD の 6 字以上の値を、info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ から探す。──
  rmCode();
  sec(S1);
  check('secrets は値がどこにもないとき合格にする', run('secrets').status === 0);
  const sw = (p, s) => { w(p, s); const r = run('secrets'); rm(p); return r; };
  for (const [p, label] of [['cases/結合/結合-TC-001.e2e.ts', 'cases/'], ['lib/fixtures.ts', 'lib/'], ['info/準備情報-値.json', 'info/'], ['reports/準備情報.html', 'reports/'], ['work/.e2e/try-files/試し-TC-001.e2e.ts', 'work/.e2e/try-files/']]) {
    const r = sw(p, `const p = '${U_CLERK[3]}';\n`);
    check(`secrets は ${label} のファイルのパスワードの値を、ファイルと種類の数だけで出す`, r.status === 1 && r.stdout.includes(`${p}: 秘密の値が 1 種類ある`) && noValues(r.stdout), r.stdout);
  }
  {
    const before = fs.readFileSync(path.join(tmp, 'e2e.config.ts'), 'utf8');
    w('e2e.config.ts', `${before}// ${U_MANAGER[2]} ${U_MANAGER[3]}\n`);
    const r = run('secrets');
    conf();
    // 出力の行を、一部の字「e2e.config.ts: 秘密の値が 2 種類ある」で見分けるため
    check('secrets は e2e.config.ts の ID とパスワードの値を、2 種類として出す', r.status === 1 && /e2e\.config\.ts: 秘密の値が 2 種類ある/.test(r.stdout) && noValues(r.stdout), r.stdout);
  }
  const rid = sw('reports/結果-結合-1.html', `<p>${U_CLERK[2]}</p>`);
  // 出力の行を、一部の字「reports/結果-結合-1.html: 秘密の値が 1」で見分けるため
  check('secrets は ID の値も秘密の値として探す', rid.status === 1 && /reports\/結果-結合-1\.html: 秘密の値が 1 種類ある/.test(rid.stdout) && noValues(rid.stdout), rid.stdout);
  check('secrets は探す先の外(work/results/、work/logs/、e2e のフォルダの直下の md)の値を見ない', (() => { w('work/results/x/log.txt', U_CLERK[3]); w('work/logs/app.log', U_CLERK[3]); w('メモ.md', U_CLERK[3]); const r = run('secrets'); rm('work/results/x'); rm('work/logs'); rm('メモ.md'); return r.status === 0; })());
  {
    sec([['SHORT', '店員', 'e2e-a', 'Pw-12']], [['E2E_GEN', '店長', 'e2e-gen', 'Zq9-gen-Gg7']]);
    w('lib/a.ts', "const a = 'e2e-a'; const b = 'Pw-12';\n");
    const r1s = run('secrets');
    check('secrets は 6 字より短い値を探さない', r1s.status === 0, r1s.stdout);
    sec([['SHORT', '店員', 'e2e-ab', 'Pw-12']]);
    w('lib/a.ts', "const a = 'e2e-ab';\n");
    const r6s = run('secrets');
    // 出力の行を、一部の字「lib/a.ts: 秘密の値が 1 種類ある」で見分けるため
    check('secrets はちょうど 6 字の値を探す', r6s.status === 1 && /lib\/a\.ts: 秘密の値が 1 種類ある/.test(r6s.stdout) && !r6s.stdout.includes('e2e-ab'), r6s.stdout);
    sec([['SHORT', '店員', 'e2e-a', 'Pw-12']], [['E2E_GEN', '店長', 'e2e-gen', 'Zq9-gen-Gg7']]);
    w('lib/a.ts', "const c = 'Zq9-gen-Gg7';\n");
    const r2s = run('secrets');
    // 出力の行を、一部の字「lib/a.ts: 秘密の値が 1 種類ある」で見分けるため
    check('secrets は generated.env の値も探す', r2s.status === 1 && /lib\/a\.ts: 秘密の値が 1 種類ある/.test(r2s.stdout) && !r2s.stdout.includes('Zq9-gen-Gg7'), r2s.stdout);
    rm('lib/a.ts');
    sec([U_CLERK], [['CLERK', '店員', 'e2e-clerk-2', 'Zq9-gen-Cc1']]);
    const r3s = run('secrets');
    // 出力の行を、一部の字「CLERK: secrets/users.env と」で見分けるため
    check('secrets は 2 つのファイルの同じ <名前> を、名前だけで出す', r3s.status === 1 && /CLERK: secrets\/users\.env と secrets\/generated\.env の両方にある/.test(r3s.stdout) && noValues(r3s.stdout, ['e2e-clerk-2', 'Zq9-gen-Cc1', ...VALUES]), r3s.stdout);
    sec(S1);
  }
  // 同じ利用者の役割の字の中の一致(パスワード keeper、役割 shop_keeper)は違反にせず、ほかのところに出たパスワードは違反にする。
  {
    sec([['SHOP_KEEPER', 'shop_keeper', 'sk.u8k3', 'keeper']]);
    w('info/役割.txt', '役割 shop_keeper の利用者でログインする\n');
    check('secrets は同じ利用者の役割の字の中のパスワードの一致を違反にしない', run('secrets').status === 0);
    w('lib/a.ts', "const p = 'keeper';\n");
    const rro = run('secrets');
    // 出力の違反が lib/a.ts の 1 件で、役割の字の行と別の利用者の名前が出ないことを確かめるため
    check('secrets は同じ利用者の役割の字の外に出たパスワードを違反にする', rro.status === 1 && /lib\/a\.ts: 秘密の値が 1 種類ある/.test(rro.stdout) && !/info\/役割\.txt/.test(rro.stdout) && !/keeper/.test(rro.stdout), rro.stdout);
    rm('info/役割.txt'); rm('lib/a.ts');
    sec(S1);
  }
  // テストケースが字のまま書いたパスワード(例 1: 注文の一覧と詳細の店員)を secrets に置いたとき、渡した元の JSON そのものだけを探す先から外す。
  {
    sec([['CLERK', '店員', 'clerk.k7q2', 'Shop-Pass-01']]);
    w('cases/結合/テストケース-字.json', '# 結合のテストケース\n\n| ID | 準備 |\n|---|---|\n| TC-051 | パスワードの欄に入れる値: Shop-Pass-01。 |\n');
    check('secrets は渡した元の JSON そのものを探す先から外す', run('secrets', 'cases/結合/テストケース-字.json').status === 0);
    const r0 = run('secrets');
    // 出力の行を、一部の字「cases/結合/テストケース-字.json: 秘密の値が 1」で見分けるため
    check('secrets は元の JSON を渡さないと、cases/ の下の JSON の値を出す', r0.status === 1 && /cases\/結合\/テストケース-字\.json: 秘密の値が 1 種類ある/.test(r0.stdout) && !r0.stdout.includes('Shop-Pass-01'), r0.stdout);
    w(M('字'), `${PROPOSAL}| TC-051 | パスワードの欄に入れる値: Shop-Pass-01。 | パスワードの欄に入れる値: <決める値: 店員のパスワード>。 | docs/x.md:1 | |\n`);
    const rm1 = run('secrets', 'cases/結合/テストケース-字.json');
    // 出力の行を、一部の字「cases/字/突き合わせ.json: 秘密の値が 1 種類ある」で見分けるため
    check('secrets は元の JSON の値が突き合わせに写っていれば出し、値は出さない', rm1.status === 1 && /cases\/字\/突き合わせ\.json: 秘密の値が 1 種類ある/.test(rm1.stdout) && !/テストケース-字/.test(rm1.stdout) && !rm1.stdout.includes('Shop-Pass-01'), rm1.stdout);
    w(M('字'), `${PROPOSAL}| TC-051 | パスワードの欄に入れる値: <パスワードの字>。 | パスワードの欄に入れる値: <決める値: 店員のパスワード>。 | docs/x.md:1 | |\n`);
    check('secrets は突き合わせでは <パスワードの字> に置き換わり、ほかに写っていないとき合格にする', run('secrets', 'cases/結合/テストケース-字.json').status === 0);
    rm('cases/字'); rm('cases/結合/テストケース-字.json');
    sec(S1);
  }
  // git の除外: git のリポジトリの中では、.git/info/exclude か .gitignore で e2e/secrets/ を除外していないと違反。リポジトリの外では見ない。
  {
    // 出力の行を、一部の字「git の除外」で見分けるため
    check('secrets は git のリポジトリの外では、git の除外を見ない', !/git の除外/.test(run('secrets').stdout));
    const repo = path.join(tmp, 'app-git');
    const e2e = path.join(repo, 'e2e');
    fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
    spawnSync('git', ['init', '-q', repo], { env: gitEnv });
    fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), env3(U_CLERK));
    const inRepo = () => { const r = spawnSync(process.execPath, [...script, e2e, 'secrets'], { encoding: 'utf8', env: gitEnv }); return { ...r, stdout: r.stdout + r.stderr }; };
    const g0 = inRepo();
    // 出力の行を、一部の字「secrets/ が git の除外にない」で見分けるため
    check('secrets は git のリポジトリの中で、e2e/secrets/ が git の除外にないと出し、値は出さない', g0.status === 1 && /secrets\/ が git の除外にない/.test(g0.stdout) && noValues(g0.stdout), g0.stdout);
    fs.appendFileSync(path.join(repo, '.git', 'info', 'exclude'), 'e2e/secrets/\ne2e/work/\n');
    const g1s = inRepo();
    check('secrets は .git/info/exclude に e2e/secrets/ があると合格にする', g1s.status === 0, g1s.stdout);
    // *.env の行だけでは、secrets/ のほかのファイルが git に載るので、違反にすることを確かめるため
    fs.writeFileSync(path.join(repo, '.git', 'info', 'exclude'), '*.env\n');
    const g2 = inRepo();
    // 出力に、secrets/ が git の除外にないという違反が出ることを確かめるため
    check('secrets は、*.env の行だけのとき、secrets/ が git の除外にないと出す', g2.status === 1 && /secrets\/ が git の除外にない/.test(g2.stdout), g2.stdout);
    rm('app-git');
    // e2e/ が git のルートの下のフォルダにあるときは、git のルートからのパスの行だけを合格にすることを確かめるため
    const nestedRoot = path.join(tmp, 'nested-git');
    const nestedE2e = path.join(nestedRoot, 'apps', 'shop', 'e2e');
    fs.mkdirSync(path.join(nestedE2e, 'secrets'), { recursive: true });
    spawnSync('git', ['init', '-q', nestedRoot], { env: gitEnv });
    fs.writeFileSync(path.join(nestedE2e, 'secrets', 'users.env'), env3(U_CLERK));
    const nestedRun = (line) => { fs.mkdirSync(path.join(nestedRoot, '.git', 'info'), { recursive: true }); fs.writeFileSync(path.join(nestedRoot, '.git', 'info', 'exclude'), line); return spawnSync(process.execPath, [...script, nestedE2e, 'secrets'], { encoding: 'utf8', env: gitEnv }); };
    const n0 = nestedRun('e2e/secrets/\n');
    check('secrets は、git のルートの下のアプリで、アプリからのパスの行だけのとき、違反にする', n0.status === 1, n0.stdout + n0.stderr);
    const n1 = nestedRun('apps/shop/e2e/secrets/\n');
    check('secrets は、git のルートの下のアプリで、git のルートからのパスの行があると合格にする', n1.status === 0, n1.stdout + n1.stderr);
    rm('nested-git');
  }

  // ── passwords: secrets の _PASSWORD の値が、利用者の名前、_ROLE、lib/ と cases/ のテストの題名、準備情報の文字の値に含まれないか。──
  const pr = (users, gen = null, info = 'info/準備情報.json') => { sec(users, gen); const r = run('passwords', info); sec(S1); return r; };
  check('passwords はどこにも含まれないとき 0', pr(S1).status === 0);
  const pwa = pr([['STORE_MANAGER_X', '店長', 'boss.u1i2', 'manager']]);
  // 出力の行を、一部の字「パスワードの変数」で見分けるため
  check('passwords は利用者の名前に含まれる値を、<名前> と場所だけで出す(当たった字も値も出さない)', pwa.status === 1 && /パスワードの変数 E2E_USER_STORE_MANAGER_X_PASSWORD の値が、users\.env の STORE_MANAGER_X の利用者の名前 に含まれる/.test(pwa.stdout) && !/manager/.test(pwa.stdout) && !pwa.stdout.includes('boss.u1i2'), pwa.stdout);
  const pwb = pr([U_CLERK], [['E2E_SHOP', 'shopper-role', 'e2e-shop', 'Zq9-shop-Ss4'], ['E2E_BUY', '買い手', 'e2e-buy', 'shopper']]);
  // 出力の行を、一部の字「E2E_USER_E2E_BUY_PASSWORD」で見分けるため
  check('passwords はほかの利用者の generated.env の _ROLE に含まれる値を、<名前> と場所だけで出す', pwb.status === 1 && /E2E_USER_E2E_BUY_PASSWORD の値が、generated\.env の E2E_SHOP の _ROLE に含まれる/.test(pwb.stdout) && !/shopper/.test(pwb.stdout), pwb.stdout);
  // 同じ利用者の役割の字の中の一致(パスワード keeper、役割 shop_keeper)は、_ROLE の欄でも、準備情報の文字の中でも違反にしない。
  wi('info/準備情報-role.json', (d) => { d.meta.subtitle = '役割 shop_keeper の画面'; });
  const pwr = pr([['SHOP_A', 'shop_keeper', 'sk.u8k3', 'keeper']], null, 'info/準備情報-role.json');
  check('passwords は同じ利用者の _ROLE と、準備情報の中のその役割の字に含まれる値を違反にしない', pwr.status === 0, pwr.stdout);
  wi('info/準備情報-role2.json', (d) => { d.meta.subtitle = '役割 shop_keeper の画面。パスワードは keeper'; });
  const pwr2 = pr([['SHOP_A', 'shop_keeper', 'sk.u8k3', 'keeper']], null, 'info/準備情報-role2.json');
  // 出力の行を、一部の字「準備情報の文字 $.meta.subtitle に含まれる」で見分けるため
  check('passwords は同じ利用者の役割の字の外に出た値を、今までどおり違反にする', pwr2.status === 1 && /E2E_USER_SHOP_A_PASSWORD の値が、準備情報の文字 \$\.meta\.subtitle に含まれる/.test(pwr2.stdout) && !/_ROLE に含まれる/.test(pwr2.stdout) && !/keeper/.test(pwr2.stdout.replace(/SHOP_A/g, '')), pwr2.stdout);
  rm('info/準備情報-role.json'); rm('info/準備情報-role2.json');
  w('cases/結合/r.e2e.ts', "import { test } from 'e2e';\ntest('shop_keeper の一覧が出る', async () => {});\n");
  const pwr3 = pr([['SHOP_A', 'shop_keeper', 'sk.u8k3', 'keeper']]);
  // 出力の行を、一部の字「cases/結合/r.e2e.ts:2 のテストの題名」で見分けるため
  check('passwords はテストの題名だけは、同じ利用者の役割の字の中の一致も違反にする(e2e が題名の字を伏せ字にするため)', pwr3.status === 1 && /cases\/結合\/r\.e2e\.ts:2 のテストの題名 に含まれる/.test(pwr3.stdout), pwr3.stdout);
  rm('cases/結合/r.e2e.ts');
  w('cases/結合/p.e2e.ts', "import { test } from 'e2e';\ntest('shopper の注文が出る', async () => {});\n");
  w('lib/auth.setup.e2e.ts', "import { test } from 'e2e';\nimport { users } from './users.mjs';\nfor (const u of users) test.setup(`${u.name} でログインする`, async () => {});\ntest.describe('shopper のログイン', () => {});\n");
  const pwc = pr([['CLERK', '店員', 'clerk.k7q2', 'shopper']]);
  // 出力の行を、一部の字「cases/結合/p.e2e.ts:2 のテストの題名」で見分けるため
  check('passwords は cases/ と lib/ のテストの題名に含まれる値を、ファイルと行だけで出す', pwc.status === 1 && /cases\/結合\/p\.e2e\.ts:2 のテストの題名 に含まれる/.test(pwc.stdout) && /lib\/auth\.setup\.e2e\.ts:4 のテストの題名 に含まれる/.test(pwc.stdout) && !/lib\/auth\.setup\.e2e\.ts:3/.test(pwc.stdout) && !/shopper/.test(pwc.stdout), pwc.stdout);
  rm('cases/結合/p.e2e.ts'); rm('lib/auth.setup.e2e.ts');
  wi('info/準備情報-pw.json', (d) => { d.meta.subtitle = 'shopper の画面'; });
  const pwd = pr([['CLERK', '店員', 'clerk.k7q2', 'shopper']], null, 'info/準備情報-pw.json');
  // 出力の行を、一部の字「準備情報の文字 $.meta.subtitle に含まれる」で見分けるため
  check('passwords は準備情報の文字に含まれる値を、欄の道筋だけで出す', pwd.status === 1 && /準備情報の文字 \$\.meta\.subtitle に含まれる/.test(pwd.stdout) && !/shopper/.test(pwd.stdout), pwd.stdout);
  check('passwords は準備情報の引数がないと 2', run('passwords').status === 2);

  w('cases/結合/試し-TC-001.e2e.ts', '');
  const tf = run('tryfiles');
  // 出力の行を、一部の字「cases/結合/試し-TC-001.e2e.ts」で見分けるため
  check('tryfiles は cases/<工程>/ の試しのファイルを出す', tf.status === 1 && /cases\/結合\/試し-TC-001\.e2e\.ts: 試しのファイルが残っている/.test(tf.stdout), tf.stdout);
  w('cases/単体/試し-TC-001.e2e.ts', '');
  const other = run('tryfiles', '結合');
  // 出力の「ほかの工程の残り」が単体の行にだけ付き、結合の行に付かないことを確かめるため
  check('tryfiles は、ほかの工程の残りにそう書き、この工程の行には書かない', other.status === 1 && /cases\/単体\/試し-TC-001\.e2e\.ts: 試しのファイルが残っている\(ほかの工程の残り/.test(other.stdout) && /cases\/結合\/試し-TC-001\.e2e\.ts: 試しのファイルが残っている(?!\()/.test(other.stdout), other.stdout);
  rm('cases/単体/試し-TC-001.e2e.ts');
  rm('cases/結合/試し-TC-001.e2e.ts');
  w('work/.e2e/try-files/試し-TC-001.e2e.ts', '');
  check('tryfiles は cases/<工程>/ に試しのファイルがなければ合格にする(work/.e2e/try-files/ は見ない)', run('tryfiles').status === 0);
  rm('work/.e2e/try-files');
  check('ない確かめの名前は 2', run('nothing').status === 2);

  // ── JSON を渡さない形と、確かめ info。例 1(注文の一覧と詳細)の準備情報.json を、最小の形で作る。──
  const BASE = (d) => { d.categories.ログイン.urls.homeUrl = v('/orders'); };
  wi('info/準備情報-最小.json', BASE);
  const gi = (name, ...changes) => run('info', wi(name, BASE, ...changes));

  // info
  const in0 = run('info', 'info/準備情報-最小.json');
  check('info は SCHEMA の形に合う準備情報.json を合格にする(E2E-<…>- の目印を、山かっこのままとしない)', in0.status === 0, in0.stdout);
  const in1 = gi('info/準備情報-欄.json', (d) => { delete d.categories.画面.language.configSpec; delete d.meta.subtitle; delete d.categories.用語; });
  // 出力の行を、一部の字「欄 configSpec がない」で見分けるため
  check('info は欄が欠けた準備情報.json を出す', in1.status === 1 && /欄 configSpec がない/.test(in1.stdout) && /欄 subtitle がない/.test(in1.stdout) && /欄 用語 がない/.test(in1.stdout), in1.stdout);
  const in2 = gi('info/準備情報-部品.json', (d) => { d.categories.画面の部品.components = d.categories.画面の部品.components.filter((r) => !r.name.startsWith('確認のダイアログ')); });
  // 出力の行を、一部の字「name が「確認のダイアログ」を持つ行がない」で見分けるため
  check('info は部品の 5 つの行の欠けを出す', in2.status === 1 && /name が「確認のダイアログ」を持つ行がない/.test(in2.stdout) && !/「マウスを重ねると出る操作」を持つ行がない/.test(in2.stdout), in2.stdout);
  const in3 = gi('info/準備情報-言語.json', (d) => { d.categories.画面.language.locale = v('日本語'); });
  // 出力の行を、一部の字「画面.language.locale が「日本語」で」で見分けるため
  check('info は BCP 47 でない画面の言語を出す', in3.status === 1 && /画面\.language\.locale が「日本語」で、ja-JP のような BCP 47 の語でない/.test(in3.stdout), in3.stdout);
  const in4 = gi('info/準備情報-言語の指定.json', (d) => { d.categories.画面.language.configSpec = v("web({ browser: 'chromium', locale: 'en-US' })"); });
  // 出力の行を、一部の字「locale: 'ja-JP' を持たない」で見分けるため
  check('info は configSpec が画面の言語の locale を持たないと出す', in4.status === 1 && /locale: 'ja-JP' を持たない/.test(in4.stdout), in4.stdout);
  const in5 = gi('info/準備情報-山.json', (d) => {
    d.categories.アプリの前提.premises = [{ id: 'p1', name: '非同期の処理', value: '<中身>', evidence: EV }];
    d.categories.環境.shape.runningUrl = v('<URL か「なし」>');
  });
  // 出力の行を、一部の字「premises[0].value: 中身が「<…>」のまま」で見分けるため
  check('info は「<…>」の雛形の字のままの値を、欄の場所とともに出す', in5.status === 1 && /premises\[0\]\.value: 中身が「<…>」のまま/.test(in5.stdout) && /runningUrl\.value: 中身が「<…>」のまま/.test(in5.stdout), in5.stdout);
  const in6 = gi('info/準備情報-コード.json', (d) => {
    d.categories.アプリの前提.premises = [['画面の言語の設定', '<html lang="ja">'], ['入力の欄', '<input placeholder="名前">'], ['一覧の型', '<T>'], ['ログインのボタン', '<button>ログイン</button>']].map(([name, value], i) => ({ id: `p${i}`, name, value, evidence: EV }));
  });
  check('info は HTML のタグと型のようなコードの字の値を、「<…>」のままと見ない', in6.status === 0, in6.stdout);
  const in7 = gi('info/準備情報-状態.json', datas([need('注文が 1 件ある', ['TC-001'], { status: '通った' })]));
  // 出力の行を、一部の字「requiredData[0].status: "通った"」で見分けるため
  check('info は状態が 3 つの値のほかの行を出す', in7.status === 1 && /requiredData\[0\]\.status: "通った" は できている、まだ、確かめていない のどれでもない/.test(in7.stdout), in7.stdout);
  const in8 = gi('info/準備情報-値.json', (d) => { d.categories.データ.db.checkColumn = v('orders'); d.categories.データ.db.marker = v('TEST-'); });
  // 出力の行を、一部の字「checkColumn が「orders」」で見分けるため
  check('info は形に合わない確かめに使う表と列と、E2E- で始まらない目印を出す', in8.status === 1 && /checkColumn が「orders」/.test(in8.stdout) && /marker が「TEST-」で、E2E- で始まらない/.test(in8.stdout), in8.stdout);
  const inDb = gi('info/準備情報-DB のコマンド.json', (d) => { d.categories.データ.db.kind = v('postgres'); d.categories.データ.db.command = v("['docker', 'exec', '-i', 'shop-e2e-db', 'psql']"); });
  // 出力に、db.command が JSON の配列として読めない違反と直し方が出ることを確かめるため
  check('info は、データ.db.command が JSON の配列として読めないときを、直し方を添えて出す', inDb.status === 1 && /db\.command\.value: .*JSON の配列として読めない。直し方: .*二重引用符の JSON の配列/.test(inDb.stdout), inDb.stdout);
  const inHead = gi('info/準備情報-頭.json', (d) => { d.categories.画面.facts[0].value = '/app'; d.categories.ログイン.urls = { loginUrl: v('/login'), homeUrl: v('/app/orders') }; });
  // 出力に、公開パスの頭がない loginUrl だけが出て、homeUrl が出ないことを確かめるため
  check('info は、公開パスの頭を含まないログインの画面のパスを出す', inHead.status === 1 && /ログイン\.urls\.loginUrl\.value: 「\/login」が、公開パスの頭 \/app で始まらない/.test(inHead.stdout) && !/homeUrl/.test(inHead.stdout), inHead.stdout);
  const in9 = gi('info/準備情報-選択肢.json', (d) => { d.categories.環境.shape.shape = v('その都度'); d.categories.データ.db.kind = v('oracle'); });
  // 出力の行を、一部の字「"その都度" は」で見分けるため
  check('info は閉じた選択肢に合わない形と DB の種類を出す', in9.status === 1 && /"その都度" は/.test(in9.stdout) && /"oracle" は sqlite、postgres、mysql、sqlserver、project のどれでもない/.test(in9.stdout), in9.stdout);
  for (const k of ['postgres', 'mysql', 'sqlserver']) { const g = gi(`info/準備情報-${k}.json`, (d) => { d.categories.データ.db.kind = v(k); d.categories.データ.db.command = v(JSON.stringify(['docker', 'exec', '-i', `shop-e2e-${k}`, k])); }); check(`info は DB の種類の ${k} を、JSON の配列の DB に入るコマンドとともに受け付ける`, g.status === 0, g.stdout); }
  const in10 = gi('info/準備情報-題名.json', (d) => { d.meta.title = '注文の店の準備'; });
  // 出力の行を、一部の字「「注文の店 E2E テスト準備情報」でない」で見分けるため
  check('info は題名が「<アプリの名前> E2E テスト準備情報」でないと出す', in10.status === 1 && /「注文の店 E2E テスト準備情報」でない/.test(in10.stdout), in10.stdout);
  const in11 = gi('info/準備情報-前の欄.json', (d) => { d.categories.アカウント.accounts = []; d.categories.アカウント.passwordFile = v('ない'); });
  // 出力の行を、一部の字「アカウント: 決まっていない欄 accounts」で見分けるため
  check('info は アカウント の前の形の欄(accounts、passwordFile)を出す', in11.status === 1 && /アカウント: 決まっていない欄 accounts/.test(in11.stdout) && /アカウント: 決まっていない欄 passwordFile/.test(in11.stdout), in11.stdout);
  const in12 = gi('info/準備情報-追加の仕方.json', (d) => { d.categories.アカウント.usersFile = v('secrets/users.env'); d.categories.アカウント.addMethod = v('ユーザーが追加した'); });
  // 出力の行を、一部の字「usersFile.value」で見分けるため
  check('info は アカウント.usersFile と addMethod の形に合わない値を出す', in12.status === 1 && /usersFile\.value: "secrets\/users\.env" は e2e\/secrets\/users\.env のどれでもない/.test(in12.stdout) && /addMethod\.value: 形 .* に合わない/.test(in12.stdout), in12.stdout);
  check('info は JSON でないファイルを 2 にする', run('info', 'info/準備情報-壊れ.json').status === 2);
  check('info は準備情報.json の引数がないと 2', run('info').status === 2);

  // verified の工程 -: secrets の利用者ごとのログインのテストが合格していれば、データ.requiredData の行を確かめない。
  const login = (names, extra = []) => report([...names.map((e) => [['ログイン', `${e} でログインする`], 'passed']), ...extra]);
  w('work/results/setup/report-最小.json', login(['clerk', 'manager']));
  w('work/results/prep/report-最小.json', report([]));
  check('verified は工程 - で、secrets の利用者ごとのログインのテストが合格し、requiredData が 0 行の準備情報を合格にする', run('verified', 'info/準備情報-最小.json', '-', 'work/results/setup/report-最小.json', 'work/results/prep/report-最小.json').status === 0);
  wi('info/準備情報-最小-要るデータ.json', BASE, (d) => { d.categories.データ.requiredData = [{ name: '注文が 1 件ある', caseIds: ['TC-001'], status: 'まだ', source: { file: 'docs/x.md', line: 1, quote: 'x' } }]; });
  check('verified は工程 - で、データ.requiredData の行が「まだ」でも確かめない', run('verified', 'info/準備情報-最小-要るデータ.json', '-', 'work/results/setup/report-最小.json', 'work/results/prep/report-最小.json').status === 0);
  check('verified は工程を渡すと、データ.requiredData の行が「まだ」のときに違反にする', run('verified', 'info/準備情報-最小-要るデータ.json', '結合', 'work/results/setup/report-最小.json', 'work/results/prep/report-最小.json').status === 1);
  check('verified の工程がないときは 2', run('verified', 'info/準備情報-最小.json').status === 2);

  // urls の md の引数 -: auth.setup は準備情報の 2 つの URL だけを開き、ほかのファイルは URL を開かない。
  rmCode();
  w('lib/auth.setup.e2e.ts', "import { credentials, test } from 'e2e';\nimport { users } from './users.mjs';\nfor (const u of users) test.setup(`${u.name} でログインする`, { sessions: [u.name] }, async ({ app }) => {\n  credentials.user(u.name);\n  await app.goto('/login');\n  await app.goto('/orders');\n});\n");
  w('lib/data.ts', "import { DatabaseSync as CrudDatabaseSync } from 'node:sqlite';\nexport const kind = typeof CrudDatabaseSync;\n");
  const ub0 = run('urls', '-', 'info/準備情報-最小.json');
  check('urls - は、auth.setup が準備情報の 2 つの URL だけを開き、lib/users.mjs の雛形を持つ e2e/ を合格にする', ub0.status === 0, ub0.stdout);
  w('lib/準備の確かめ.e2e.ts', "import { test } from 'e2e';\ntest.describe('[準備] テスト用の DB の操作', () => {\n  test('作成: 極端な値の行を追加して読める', async ({ app }) => {\n    await app.goto('/orders');\n  });\n});\n");
  w('lib/auth.setup.e2e.ts', "import { test } from 'e2e';\ntest('clerk でログインする', async ({ app }) => {\n  await app.goto('/admin');\n});\n");
  const uu = run('urls', '-', 'info/準備情報-最小.json');
  // 出力の行を、一部の字「lib/準備の確かめ.e2e.ts:4」で見分けるため
  check('urls - は、テストのファイルが開く URL と、auth.setup が開く準備情報にない URL を出す', uu.status === 1 && /lib\/準備の確かめ\.e2e\.ts:4: \/orders\(テストケースの ID を持たない部品は URL を開かない\)/.test(uu.stdout) && /lib\/auth\.setup\.e2e\.ts:3: \/admin\(auth\.setup が開いてよい URL: \/login、\/orders\)/.test(uu.stdout), uu.stdout);
  rmCode();

  // crud
  const CRUD = ['作成: 極端な値の行を追加して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 識別用の文字を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];
  const G = '[準備] テスト用の DB の操作';
  w('work/results/prep/report-crud.json', report(CRUD.map((t) => [[G, t], 'passed'])));
  check('crud は群「[準備] テスト用の DB の操作」の 5 つのテストがすべて合格した report を合格にする', run('crud', 'work/results/prep/report-crud.json').status === 0);
  w('work/results/prep/report-crud-違う.json', report([...CRUD.slice(1).map((t, i) => [[G, t], i === 0 ? 'failed' : 'passed']), [['[準備] 結合-TC-001', CRUD[0]], 'passed']]));
  const cr = run('crud', 'work/results/prep/report-crud-違う.json');
  // 出力の行を、一部の字「テスト「作成: 極端な値の行を追加して読める」がない」で見分けるため
  check('crud は、ないテスト(別の群の同じ題名は数えない)と、落ちたテストを出す', cr.status === 1 && /テスト「作成: 極端な値の行を追加して読める」がない/.test(cr.stdout) && /読み取り: 行を読み、数え、表と列の一覧を調べられる: failed/.test(cr.stdout), cr.stdout);
  check('crud は report の引数がないと 2', run('crud').status === 2);

  // paths
  const PG = '[準備] 画面のパス';
  const pInfo = wi('info/準備情報-パス.json', (d) => { d.categories.画面.facts[0].value = '/app'; d.categories.ログイン.urls = { loginUrl: v('/app/login'), homeUrl: v('/app/rooms') }; });
  w('work/results/prep/report-paths.json', report([[[PG, '/app/rooms を開ける'], 'passed'], [[PG, '/app/login を開ける'], 'passed']]));
  check('paths は、ログインの 2 つのパスごとの合格したテストがあると合格にする', run('paths', 'work/results/prep/report-paths.json', pInfo).status === 0, run('paths', 'work/results/prep/report-paths.json', pInfo).stdout);
  w('work/results/prep/report-paths-違う.json', report([[[PG, '/app/rooms を開ける'], 'failed'], [['[準備] テスト用の DB の操作', '/app/login を開ける'], 'passed']]));
  const pa = run('paths', 'work/results/prep/report-paths-違う.json', pInfo);
  check('paths の直し方は、工程に絞った prep:check を案内する', pa.stdout.includes('npm run prep:check -- lib/ cases/<工程>/ を実行し直す'), pa.stdout);
  // 出力に、落ちたパスとテストのないパスが、直し方を添えて出ることを確かめるため
  check('paths は、落ちたかテストのないパスを、直し方を添えて出す(別の群の同じ題名は数えない)', pa.status === 1 && /\/app\/rooms: テスト「\/app\/rooms を開ける」が failed/.test(pa.stdout) && /\/app\/login: 群「\[準備\] 画面のパス」に、テスト「\/app\/login を開ける」がない/.test(pa.stdout) && /直し方: .*公開パスの頭/.test(pa.stdout), pa.stdout);
  // 画面の一覧(画面.screens)の url も、:名前 を持たないものは、ログインの 2 つのパスと同じに、合格したテストを求める
  const sInfo = wi('info/準備情報-パス-画面.json', (d) => { d.categories.画面.facts[0].value = '/app'; d.categories.ログイン.urls = { loginUrl: v('/app/login'), homeUrl: v('/app/rooms') }; d.categories.画面.screens = [scr('部屋の詳細', '/app/rooms/:id'), scr('備品の一覧', '/app/items')]; });
  w('work/results/prep/report-paths-画面.json', report([[[PG, '/app/rooms を開ける'], 'passed'], [[PG, '/app/login を開ける'], 'passed']]));
  const ps = run('paths', 'work/results/prep/report-paths-画面.json', sInfo);
  // 出力に、テストのない url の違反が出て、:id を持つ url が出ないことを確かめるため
  check('paths は、画面.screens の url のテストがないときに出し、:名前 を持つ url は求めない', ps.status === 1 && /\/app\/items: 群「/.test(ps.stdout) && !ps.stdout.includes(':id'), ps.stdout);
  w('work/results/prep/report-paths-画面-合格.json', report([[[PG, '/app/rooms を開ける'], 'passed'], [[PG, '/app/login を開ける'], 'passed'], [[PG, '/app/items を開ける'], 'passed']]));
  check('paths は、画面.screens の url のテストも合格していれば合格にする', run('paths', 'work/results/prep/report-paths-画面-合格.json', sInfo).status === 0, run('paths', 'work/results/prep/report-paths-画面-合格.json', sInfo).stdout);
  check('paths は引数が足りないと 2', run('paths', 'work/results/prep/report-paths.json').status === 2);
  const SIX = '作成: 値なしの行を作らない(値なしを許す列が、主キーと確かめに使う列とほかの必須の列のほかにない)';
  w('work/results/prep/report-crud-6.json', report([...CRUD.map((t) => [[G, t], 'passed']), [[G, SIX], 'passed']]));
  check('crud は、値なしを入れる列がないときの 6 つ目のテストが合格した report を合格にする', run('crud', 'work/results/prep/report-crud-6.json').status === 0);
  w('work/results/prep/report-crud-6-落ちた.json', report([...CRUD.map((t) => [[G, t], 'passed']), [[G, SIX], 'failed']]));
  const c6 = run('crud', 'work/results/prep/report-crud-6-落ちた.json');
  check('crud は、落ちた 6 つ目のテストを出す', c6.status === 1 && c6.stdout.includes(SIX), c6.stdout);

  // teardown: lib/users.mjs の addUser と removeUsers の export と、lib/services/ のサービスが終わりの件数(after)を書いたあとで removeUsers を呼ぶこと。
  // 雛形の順(addUser → before → removeLoginRows → after → removeUsers → 写しを作って DB を消す)のサービスと、node:sqlite のファイルの DB で確かめる。
  {
    const SVC = `import { addUser, removeUsers } from '../users.mjs';
await addUser(db);
const before = 1; /* work/logs/counts.json に before を書く */
const after = 1; /* work/logs/counts.json に after を書く */
writeCounts({ before, after });
await removeUsers(db);
docker(['compose', '-p', 'shop-e2e', 'down', '-v']);
`;
    const tdInfo = (o = {}) => { const i = infoBase(); i.categories.データ.db.command = v(o.live ?? 'work/.e2e-db/test.db'); i.categories.データ.counting.dbFile = v(o.copy ?? 'work/logs/counts-db.sqlite'); if (o.kind) i.categories.データ.db.kind = v(o.kind); if (o.shape) i.categories.環境.shape.shape = v(o.shape); w('info/準備情報-td.json', JSON.stringify(i)); return 'info/準備情報-td.json'; };
    rm('lib/services'); rm('work/.e2e-db'); rm('work/logs');
    usersLib();
    w('lib/services/db.ts', SVC);
    fs.mkdirSync(path.join(tmp, 'work', '.e2e-db'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'work', 'logs'), { recursive: true });
    const live = path.join(tmp, 'work/.e2e-db/test.db');
    const tdb = new DatabaseSync(live);
    tdb.exec("CREATE TABLE users (username TEXT PRIMARY KEY); INSERT INTO users VALUES ('admin');");
    tdb.close();
    const copy = path.join(tmp, 'work/logs/counts-db.sqlite');
    fs.copyFileSync(live, copy);
    const cdb = new DatabaseSync(copy);
    cdb.exec('DELETE FROM users');
    cdb.close();
    const tdMid = run('teardown', tdInfo());
    // 出力の行を、一部の字「テスト用の DB のファイルが、止めたあとに残っている」で見分けるため
    check('teardown は、止めたあとに DB のファイルが残っていると違反にする', tdMid.status === 1 && /テスト用の DB のファイルが、止めたあとに残っている/.test(tdMid.stdout), tdMid.stdout);
    fs.rmSync(live);
    const tdOk = run('teardown', tdInfo());
    // 出力の行を、一部の字「KEEP_USERS」で見分けるため
    check('teardown は、lib/users.mjs の 2 つの部品を持ち、after のあとで removeUsers を呼び、写しを残して DB のファイルを消したサービスを合格にする(KEEP_USERS は見ない)', tdOk.status === 0 && !/KEEP_USERS/.test(tdOk.stdout), tdOk.stdout);
    const tdNoCopy = run('teardown', tdInfo({ copy: 'なし' }));
    // 出力の行を、一部の字「表の写し(例」で見分けるため
    check('teardown は、sqlite で表の写しを指さない dbFile を違反にする', tdNoCopy.status === 1 && /表の写し\(例: work\/logs\/counts-db\.sqlite\)/.test(tdNoCopy.stdout), tdNoCopy.stdout);
    w('lib/services/db.ts', 'const after = 1; /* after */\nwriteCounts({ after });\n// await removeUsers();\n');
    const tdNoCall = run('teardown', tdInfo());
    // 出力の行を、一部の字「lib/services/: removeUsers」で見分けるため
    check('teardown は、removeUsers を呼ばないサービスを違反にする(注記の中の呼び出しは数えない)', tdNoCall.status === 1 && /lib\/services\/: removeUsers を呼ぶサービスがない/.test(tdNoCall.stdout), tdNoCall.stdout);
    w('lib/services/db.ts', 'await removeUsers(db);\nconst after = 1;\nwriteCounts({ after });\n');
    const tdEarly = run('teardown', tdInfo());
    // 出力の行を、一部の字「lib/services/db.ts」で見分けるため
    check('teardown は、after を書く前に removeUsers を呼ぶサービスを違反にする', tdEarly.status === 1 && /lib\/services\/db\.ts: removeUsers を、終わりの件数\(after\)を書く前に呼んでいる/.test(tdEarly.stdout), tdEarly.stdout);
    // DB の接続を渡さずに addUser と removeUsers を呼ぶサービスを作るため
    w('lib/services/db.ts', SVC.replace('addUser(db)', 'addUser()').replace('removeUsers(db)', 'removeUsers( )'));
    const tdNoArg = run('teardown', tdInfo());
    // 出力の行を、一部の字「lib/services/db.ts: addUser を」で見分けるため
    check('teardown は、DB の接続を渡さずに addUser と removeUsers を呼ぶサービスを違反にする', tdNoArg.status === 1 && /lib\/services\/db\.ts: addUser を、DB の接続を渡さずに呼んでいる/.test(tdNoArg.stdout) && /lib\/services\/db\.ts: removeUsers を、DB の接続を渡さずに呼んでいる/.test(tdNoArg.stdout), tdNoArg.stdout);
    w('lib/services/db.ts', SVC);
    // DB の接続を受ける引数を持たない addUser を作るため
    usersLib(USERS_LIB.replace('addUser(db)', 'addUser()'));
    const tdNoParam = run('teardown', tdInfo());
    // 出力の行を、一部の字「lib/users.mjs: addUser が、DB」で見分けるため
    check('teardown は、DB の接続を受ける引数を持たない addUser を違反にする', tdNoParam.status === 1 && /lib\/users\.mjs: addUser が、DB の接続を受ける引数を持たない/.test(tdNoParam.stdout) && !/removeUsers が、DB の接続/.test(tdNoParam.stdout), tdNoParam.stdout);
    // addUser と removeUsers の export を外すため
    usersLib(USERS_LIB.replace('export async function addUser(db)', 'async function addUser(db)').replace('export async function removeUsers(db)', 'async function removeUsers(db)'));
    const tdNoFn = run('teardown', tdInfo());
    // 出力の行を、一部の字「lib/users.mjs: 追加した利用者を追加する関数」で見分けるため
    check('teardown は、lib/users.mjs が addUser と removeUsers を export しないと違反にする', tdNoFn.status === 1 && /lib\/users\.mjs: 追加した利用者を追加する関数 addUser を export しない/.test(tdNoFn.stdout) && /lib\/users\.mjs: 追加した利用者を消す関数 removeUsers を export しない/.test(tdNoFn.stdout), tdNoFn.stdout);
    rm('lib/users.mjs');
    const tdNoLib = run('teardown', tdInfo());
    // 出力の行を、一部の字「removeUsers を export しない」で見分けるため
    check('teardown は、lib/users.mjs がないと違反にする', tdNoLib.status === 1 && /removeUsers を export しない/.test(tdNoLib.stdout), tdNoLib.stdout);
    usersLib();
    rm('lib/services');
    w('lib/db.ts', SVC);
    const tdOut = run('teardown', tdInfo({ kind: 'postgres' }));
    // 出力の行を、一部の字「removeUsers を呼ぶサービスがない」で見分けるため
    check('teardown は、lib/services/ の外の removeUsers の呼び出しを数えない', tdOut.status === 1 && /removeUsers を呼ぶサービスがない/.test(tdOut.stdout), tdOut.stdout);
    rm('lib/db.ts');
    w('lib/services/db.ts', SVC);
    check('teardown は、コンテナの DB で down -v を持つサービスを合格にする', run('teardown', tdInfo({ kind: 'postgres' })).status === 0);
    // down の -v を外し、ボリュームを消さないサービスを作るため
    w('lib/services/db.ts', SVC.replace("'down', '-v'", "'down'"));
    const tdKeep = run('teardown', tdInfo({ kind: 'postgres' }));
    // 出力の行を、一部の字「ボリュームごと消す」で見分けるため
    check('teardown は、コンテナの DB をボリュームごと消さないサービスを違反にする', tdKeep.status === 1 && /ボリュームごと消す/.test(tdKeep.stdout), tdKeep.stdout);
    check('teardown は、起動済みのテスト専用の環境では DB を消すことを求めない', run('teardown', tdInfo({ kind: 'postgres', shape: '起動済みのテスト専用の環境を使う' })).status === 0);
    // supabase のテスト用の環境(例: 予約の受付)は、supabase stop --no-backup でボリュームごと消す。
    w('lib/services/db.ts', SVC.replace("docker(['compose', '-p', 'shop-e2e', 'down', '-v']);", "run('npx', ['supabase', 'stop', '--project-id', 'shop-e2e', '--no-backup']);"));
    const tdSb = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、supabase stop … --no-backup を持つサービスを合格にする', tdSb.status === 0, tdSb.stdout);
    // docker compose の down -v を、--no-backup のない supabase stop に置き換えるため
    w('lib/services/db.ts', SVC.replace("docker(['compose', '-p', 'shop-e2e', 'down', '-v']);", "run('npx', ['supabase', 'stop', '--project-id', 'shop-e2e']);"));
    const tdSbKeep = run('teardown', tdInfo({ kind: 'postgres' }));
    // 出力の行を、一部の字「ボリュームごと消す」で見分けるため
    check('teardown は、--no-backup のない supabase stop を違反にする', tdSbKeep.status === 1 && /ボリュームごと消す/.test(tdSbKeep.stdout), tdSbKeep.stdout);
    check('teardown は、準備情報の引数がないと 2', run('teardown').status === 2);
    rm('lib/services'); rm('work/.e2e-db'); rm('work/logs');
  }

  // parts: 欄「プロジェクトが持つ部品」の件ごとのファイルと頭の行と版と、一覧にないプロジェクトのファイル。
  {
    rm('lib'); rm('screens');
    const HEAD = '// 雛形: lib/users.mjs の雛形 1.0.0\n// プロジェクトが持つ。スキルは上書きしない\nexport const users = [];\n';
    w('lib/users.mjs', HEAD);
    const pinfo = (parts) => { w('info/準備情報-部品の一覧.json', JSON.stringify({ プロジェクトが持つ部品: parts })); return 'info/準備情報-部品の一覧.json'; };
    const ok = run('parts', pinfo([{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.0.0', wrote: '管理の API で追加する形に書いた', lastCheck: '合格' }]));
    check('parts は、一覧のファイルが頭の 2 行と同じ版を持つと合格にする', ok.status === 0, ok.stdout);
    const ver = run('parts', pinfo([{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.1.0', wrote: 'x', lastCheck: 'たぶん' }]));
    // 出力の行を、一部の字「頭の版 1.0.0 が、一覧の版 1.1.0 と違う」で見分けるため
    check('parts は、版の違いと lastCheck の形の違いを出す', ver.status === 1 && /頭の版 1\.0\.0 が、一覧の版 1\.1\.0 と違う/.test(ver.stdout) && /最後に確かめた結果「たぶん」/.test(ver.stdout), ver.stdout);
    w('screens/members/adapter.ts', '// 雛形: screens/<画面>/adapter.ts の雛形 1.0.0\n// プロジェクトが持つ。スキルは上書きしない\n');
    const miss = run('parts', pinfo([{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.0.0', wrote: 'x', lastCheck: '未確認' }, { file: 'lib/auth.setup.e2e.ts', template: 'x', version: '1.0.0', wrote: 'x', lastCheck: '未確認' }]));
    // 出力の行を、一部の字「screens/members/adapter.ts」で見分けるため
    check('parts は、一覧にないプロジェクトのファイルと、ないファイルを出す', miss.status === 1 && /screens\/members\/adapter\.ts: プロジェクトが持つファイルなのに/.test(miss.stdout) && /lib\/auth\.setup\.e2e\.ts: 一覧にあるのに、ファイルがない/.test(miss.stdout), miss.stdout);
    // automating-e2e-test-execution が追加した部品は、雛形の行を持たず、一覧の版が「なし」になる
    rm('screens'); w('lib/orders.ts', '// プロジェクトが持つ。スキルは上書きしない\nexport const y = 1;\n');
    const noHead = (version) => run('parts', pinfo([{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.0.0', wrote: 'x', lastCheck: '合格' }, { file: 'lib/orders.ts', template: 'なし', version, wrote: 'x', lastCheck: '合格' }]));
    const none = noHead('なし');
    check('parts は、版が「なし」のファイルに雛形の行を求めず、版があるのに雛形の行がないファイルを出す', none.status === 0 && noHead('1.0.0').status === 1, none.stdout);
    check('parts は、準備情報の引数がないと 2', run('parts').status === 2);
    rm('lib'); rm('screens');
  }
  // 2 つの工程の行が 1 つの準備情報にある形。先に準備した単体の行は、いまの工程(結合)の needs と verified の外れにしない。
  {
    sec(S1);
    const HEAD_T = '| ID | 前提条件 |\n|---|---|\n';
    w('元/テストケース-二工程-単体.json', `# 単体のテストケース\n\n${HEAD_T}| TC-101 | だれ: 店員。画面: 会員の一覧(/members)。データ: 会員が 1 人いる。 |\n`);
    w('元/テストケース-二工程-結合.json', `# 結合のテストケース\n\n${HEAD_T}| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n`);
    w(M('二工程'), PROPOSAL);
    w('cases/単体/テストケースの場所.json', JSON.stringify({ 'テストケースの JSON': path.join(tmp, '元/テストケース-二工程-単体.json') }));
    const two = (...rows) => { wi('info/準備情報-二工程.json', datas(rows)); return run('needs', '元/テストケース-二工程-結合.json', 'info/準備情報-二工程.json', M('二工程')); };
    const now = need('注文が 1 件ある', ['TC-001']);
    const old = need('会員が 1 人いる', ['TC-101'], { status: 'まだ' });
    let r = two(now, old);
    check('needs は先に準備したほかの工程の行を、外れにしない', r.status === 0, r.stdout);
    r = two(now, old, need('在庫が 1 つある', ['TC-900']));
    // 出力に、どの工程の組にも合わない行だけが外れとして出ることを確かめるため
    check('needs はどの工程の組にも合わない行を外れにする', r.status === 1 && /「在庫が 1 つある」は、テストケースの JSON の前提条件にない/.test(r.stdout) && !/会員/.test(r.stdout), r.stdout);
    r = two(now, need('会員が 1 人いる', ['TC-102']));
    // 出力に、ID が違う行が外れとして出ることを確かめるため
    check('needs は文が同じで ID が違うほかの工程の行を外れにする', r.status === 1 && /「会員が 1 人いる」は、テストケースの JSON の前提条件にない/.test(r.stdout), r.stdout);
    r = two(old);
    // 出力に、いまの工程の行の抜けが出ることを確かめるため
    check('needs はいまの工程の行の抜けを外れにする', r.status === 1 && /「注文が 1 件ある」の行がない/.test(r.stdout), r.stdout);
    wi('info/準備情報-二工程.json', datas([now, old]));
    w('work/results/two/setup.json', report([[['setup', 'clerk でログインする'], 'passed'], [['setup', 'manager でログインする'], 'passed']]));
    w('work/results/two/prep.json', report([[['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'passed']]));
    r = run('verified', 'info/準備情報-二工程.json', '結合', 'work/results/two/setup.json', 'work/results/two/prep.json', '元/テストケース-二工程-結合.json');
    check('verified は先に準備したほかの工程の行の状態と群を求めない', r.status === 0, r.stdout);

    // ほかの工程のテストのファイルが残る形
    const login = () => {};
    const MD_U = HEAD_T + '| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 |\n';
    const open = (u) => `import { test } from 'e2e';\ntest('画面を開く', async ({ app }) => {\n  await app.open('${u}');\n});\n`;
    const files = (other) => ({ 'cases/結合/結合-TC-001.e2e.ts': open('/orders'), 'cases/単体/単体-TC-101.e2e.ts': open(other) });
    r = urls(MD_U, login, files('/members'));
    check('urls はほかの工程のテストのファイルを、その工程の行の URL で合格にする', r.status === 0, r.stdout);
    r = urls(MD_U, login, files('/orders'));
    // 出力に、行にない URL を開く単体のファイルが出ることを確かめるため
    check('urls はほかの工程のファイルが、その工程の行にない URL を開くと外れにする', r.status === 1 && /cases\/単体\/単体-TC-101\.e2e\.ts/.test(r.stdout), r.stdout);
    rm('cases/単体/テストケースの場所.json');
    r = urls(MD_U, login, files('/members'));
    // 出力に、ID を持たない部品が URL を開く違反が出ることを確かめるため
    check('urls は場所のファイルがない置き場のファイルが URL を開くと外れにする', r.status === 1 && /テストケースの ID を持たない部品は URL を開かない/.test(r.stdout), r.stdout);
    rm('cases/単体');
    rm('cases/結合/結合-TC-001.e2e.ts');
  }

  // 画面の URL を決めていない提案は、元の JSON が URL を決めたら片づいた提案にする。
  {
    const md = (url) => `# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-003 | だれ: 店員。画面: 決済(${url})。データ: 注文が 2 件ある。 |\n`;
    const row = `${PROPOSAL}| TC-003 | 決済 | 決済(/pay) | テストケースが画面の URL を決めていない。 | する |\n`;
    const go = (url, now) => { w('元/テストケース-URL の提案.json', md(url)); w(P('URL の提案'), row); w(M('URL の提案'), now); return run('proposals', M('URL の提案'), P('URL の提案'), '元/テストケース-URL の提案.json'); };
    let r = go('/pay', PROPOSAL);
    // 出力に、TC-003 が片づいた提案として出ることを確かめるため
    check('proposals は URL が決まった提案の行が消えたのを、片づいた提案にする', r.status === 0 && /元の JSON で片づいた提案: TC-003/.test(r.stdout), r.stdout);
    r = go('なし', PROPOSAL);
    check('proposals は画面の括弧の中が URL でない字のとき、消えた提案の行を外れにする', r.status === 1, r.stdout);
    r = go('/pay', row);
    // 出力に、TC-003 の承認の行が残る違反が出ることを確かめるため
    check('proposals は URL が決まったのに承認の行が残ると外れにする', r.status === 1 && /TC-003: 承認が「する」で/.test(r.stdout), r.stdout);
    r = go('仮-2', PROPOSAL);
    // 出力に、TC-003 の提案の行が消された違反が出ることを確かめるため
    check('proposals は URL が仮のままで提案の行が消えると外れにする', r.status === 1 && /TC-003: 前の突き合わせの承認「する」の行が、消されて/.test(r.stdout), r.stdout);
    r = go('仮-2', row);
    check('proposals は URL が仮のままで承認の行が残るのを合格にする', r.status === 0, r.stdout);
  }
  // 「なし(外部: …)」の行の提案の元の文は手順の文で、URL を決めても行に残るので、手順の「」と準備の URL で片づいたかを見る。
  {
    const md = (prep) => `# 結合のテストケース\n\n| ID | 前提条件 | 準備 | 手順 |\n|---|---|---|---|\n| MB-05 | だれ: ログインしていない。画面: なし(外部: 確認メール)。データ: 会員が 1 人いる。 | ${prep} | 1. 準備した確認メールのリンクを押す。 |\n`;
    const url = '| MB-05 | 準備した確認メールのリンクを押す。 | ブラウザのアドレス欄に「<決める値: 確認メールのリンクの URL>」を入れて開く。 | テストケースが画面の URL を決めていない(外部: 確認メール)。決める値がない | する |\n';
    const value = '| MB-05 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 確認メールのリンク 1 つ(<決める値: 用意の仕方>)。 | テストケースが値を決めていない(仮-5)。決める値がない | する |\n';
    const go = (prep, before, now) => { w('元/テストケース-外部の提案.json', md(prep)); w(P('外部の提案'), before); w(M('外部の提案'), now); return run('proposals', M('外部の提案'), P('外部の提案'), '元/テストケース-外部の提案.json'); };
    let r = go('確認URL: /members/confirm。', PROPOSAL + url, PROPOSAL);
    // 出力に、MB-05 が片づいた提案として出ることを確かめるため
    check('proposals は外部の行の URL が準備で決まった提案の行が消えたのを、片づいた提案にする', r.status === 0 && /元の JSON で片づいた提案: MB-05/.test(r.stdout), r.stdout);
    r = go('確認URL: /members/confirm。', PROPOSAL + url, PROPOSAL + url);
    // 出力に、MB-05 の承認の行が残る違反が出ることを確かめるため
    check('proposals は外部の行の URL が決まったのに承認の行が残ると外れにする', r.status === 1 && /MB-05: 承認が「する」で/.test(r.stdout), r.stdout);
    for (const prep of ['なし', '確認URL: 仮-5。一覧URL: /list。', '確認URL: <決める値: URL>。一覧URL: /list。', '確認URL: /members/confirm?token=仮-5。', '確認URL: /members/confirm/<決める値:token>。']) {
      r = go(prep, PROPOSAL + url, PROPOSAL);
      // 出力に、MB-05 の提案の行が消された違反が出ることを確かめるため
      check(`proposals は外部の行の URL が決まっていないとき(準備「${prep}」)、消えた提案の行を外れにする`, r.status === 1 && /MB-05: 前の突き合わせの承認「する」の行が、消されて/.test(r.stdout), r.stdout);
    }
    r = go('確認メールのリンク 1 つ(用意の仕方は仮-5)。確認URL: /members/confirm。', PROPOSAL + url + value, PROPOSAL);
    // 出力に、MB-05 が片づいた提案と消された違反の両方で出て、「消されて」が 1 回だけであることを確かめるため
    check('proposals は外部の行の URL が決まっても、同じ行の値の提案が消えると外れにする', r.status === 1 && /MB-05: 前の突き合わせの承認「する」の行が、消されて/.test(r.stdout) && /元の JSON で片づいた提案: MB-05/.test(r.stdout) && (r.stdout.match(/消されて/g) ?? []).length === 1, r.stdout);
  }
  // 「なし(外部: …)」の行の提案で、画面が URL を持つ画面に直された行も、片づいた提案にする。仮の値を持つ URL は、片づいていない。
  {
    const md = (u) => `# 結合のテストケース\n\n| ID | 前提条件 | 準備 | 手順 |\n|---|---|---|---|\n| MB-05 | だれ: ログインしていない。画面: 会員の確認(${u})。データ: 会員が 1 人いる。 | なし | 1. 準備した確認メールのリンクを押す。 |\n`;
    const url = '| MB-05 | 準備した確認メールのリンクを押す。 | ブラウザのアドレス欄に「<決める値: 確認メールのリンクの URL>」を入れて開く。 | テストケースが画面の URL を決めていない(外部: 確認メール)。決める値がない | する |\n';
    const go = (u) => { w('元/テストケース-外部の画面.json', md(u)); w(P('外部の画面'), PROPOSAL + url); w(M('外部の画面'), PROPOSAL); return run('proposals', M('外部の画面'), P('外部の画面'), '元/テストケース-外部の画面.json'); };
    let r = go('/members/confirm');
    // 出力に、MB-05 が片づいた提案として出ることを確かめるため
    check('proposals は外部の行の画面が URL を持つ画面に直されたら、片づいた提案にする', r.status === 0 && /元の JSON で片づいた提案: MB-05/.test(r.stdout), r.stdout);
    r = go('/members/confirm、仮-5');
    // 出力に、仮の番号が残る MB-05 の消された違反が出ることを確かめるため
    check('proposals は直された画面の括弧に仮の番号が残れば、消えた提案の行を外れにする', r.status === 1 && /MB-05: 前の突き合わせの承認「する」の行が、消されて/.test(r.stdout), r.stdout);
  }
  // 失敗の文は標準エラーに出し、最後の行が直し方を持ち、標準出力に失敗の文を出さない
  {
    const bad = runRaw('pins');
    // 「問題あり」と直し方が標準エラーにだけ出ることを確かめるため
    check('失敗の確かめは、標準エラーに「問題あり」と直し方を出し、標準出力に失敗の文を出さない', bad.status === 1 && /問題あり: pins \d+ 件。直し方: .+/.test(bad.stderr) && !/問題あり/.test(bad.stdout), bad.stdout + bad.stderr);
    const miss = runRaw('nothing');
    // 標準エラーに、呼び出しの誤りと直し方が出ることを確かめるため
    check('確かめの名前がないときは、標準エラーに誤りと直し方を出して 2', miss.status === 2 && miss.stdout === '' && /呼び出しの誤り: .+。直し方: /.test(miss.stderr), miss.stderr);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
