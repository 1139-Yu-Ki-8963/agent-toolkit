#!/usr/bin/env node
// 目的: 準備の検査の確かめごとに、合格と不合格の形と、ID とパスワードの値が出力に出ないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/e2eを動かす.json の行 check と、準備の検査/ の決まり
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 準備の検査のテスト。一時のフォルダを e2e のフォルダ(info/、lib/、cases/、secrets/、work/ の置き場)として作り、終わりに消す。
// 利用者は secrets/users.env と secrets/generated.env に E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行で置き、ID とパスワードの値が出力に出ないかも確かめる。
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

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
  // 利用者の変数の名前から利用者の名前を重ねずに取り出し、順を固定するため名前の順に並べる
  const keys = [...new Set(Object.keys(env).map((k) => k.match(/^E2E_USER_([A-Za-z0-9_]+)_(ID|ROLE|PASSWORD)$/)?.[1]).filter(Boolean))].sort();
  const roles = [...new Set(keys.filter((k) => ['ID', 'ROLE', 'PASSWORD'].every((x) => (env[`E2E_USER_${k}_${x}`] ?? '') !== '')).map((k) => env[`E2E_USER_${k}_ROLE`]))];
  acc.roles = roles.map((name, i) => ({ id: `role-${i + 1}`, name, description: 'できる仕事', evidence: EV }));
  fs.writeFileSync(ip, JSON.stringify(d, null, 2));
};
const run = (...a) => { if (a[0] === 'accounts') syncRoles(a[2]); const r = runRaw(...a); return { ...r, stdout: r.stdout + r.stderr, out: r.stdout, err: r.stderr }; };
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
const rm = (p) => fs.rmSync(path.join(tmp, p), { recursive: true, force: true });
const report = (results, startedAt = '2026-12-01T00:00:00.000Z') => JSON.stringify({ run: { status: 'passed', startedAt, summary: {}, errors: [], results: results.map(([titlePath, status]) => ({ selected: true, kind: 'test', titlePath, status })) } });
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
// 下の配列の中の正規表現は、ID の変数の名前から利用者の名前を取り出し、順が同じになるように名前の順に並べるためのもの
const USERS_LIB = [
  "import { existsSync, readFileSync } from 'node:fs';",
  "import { parseEnv } from 'node:util';",
  "const FILES = ['../secrets/users.env', '../secrets/generated.env'].map((p) => new URL(p, import.meta.url));",
  "const nameOf = (key) => key.toLowerCase().replaceAll('_', '-');",
  'function readUsers(file, dropIncomplete) {',
  '  if (!existsSync(file)) return [];',
  "  const env = parseEnv(readFileSync(file, 'utf8'));",
  "  const whole = (k) => ['ID', 'ROLE', 'PASSWORD'].every((x) => (env[`E2E_USER_${k}_${x}`] ?? '') !== '');",
  // 雛形の lib/users.mjs と同じ、ID の変数の名前から利用者の名前を取り出す行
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

// URL の確かめだけを、準備情報.json と、lib/、cases/、work/.e2e/try-files/ のファイルを作り直して実行する。
// change は準備情報.json の値を変える関数(ないときは、ログインの URL が /login と /home)。
// 作り直すときは、3 つのフォルダのコードのファイルを消す(lib/users.mjs は残す)。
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
const urls = (change, files) => {
  rmCode();
  wi('info/準備情報-URL.json', change);
  for (const [p, s] of Object.entries(files)) w(p, s);
  return run('urls', '-', 'info/準備情報-URL.json', '仕組み');
};
test('確かめごとに、合格と不合格の形がすべて合格する', { skip: AJV_SKIP }, async () => {
try {
  sec(S1);
  conf();
  usersLib();
  // 例 1(注文の一覧と詳細)の要るデータと画面。
  const DS1 = () => [need('注文が 1 件ある', ['TC-001']), need('注文が 2 件ある', ['TC-002', 'TC-003'])];
  wi('info/準備情報.json', datas(DS1()), (d) => { d.categories.画面.screens = [scr('注文の一覧', '/orders?status=open'), scr('決済', '/orders/:id/pay')]; });

  // ── accounts: 準備情報の アカウント の 2 つの欄、e2e.config.ts、lib/users.mjs、secrets/ の 2 つのファイルの形。──
  const acc0 = run('accounts', '-', 'info/準備情報.json');
  check('accounts は形のそろった e2e/ を合格にし、ID とパスワードを出さない', acc0.status === 0 && noValues(acc0.stdout), acc0.stdout);
  check('accounts は 1 つ目の引数が - でないと 2', run('accounts', 'x.md', 'info/準備情報.json').status === 2);
  // アカウント.roles は、users.env の役割と 1 行ずつ揃う(行が足りないときと、users.env にない行があるときは出す)。
  const rolesOnly = (names) => (d) => { d.categories.アカウント.roles = names.map((name, i) => ({ id: `role-${i + 1}`, name, description: '注文を扱う', evidence: EV })); };
  const rShort = run('accounts', '-', wi('info/準備情報-役割-足りない.json', rolesOnly(['店員'])));
  // users.env の役割が準備情報にないことが出るのを確かめるため
  check('accounts は users.env の役割(店長)の行が アカウント.roles にないと出す', rShort.status === 1 && /アカウント\.roles に、secrets\/users\.env の役割「店長」の行が 0 行ある/.test(rShort.stdout), rShort.stdout);
  const rExtra = run('accounts', '-', wi('info/準備情報-役割-多い.json', rolesOnly(['店員', '店長', '誰か'])));
  // users.env にない役割の行が出ることを確かめるため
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
  // userFor と removeUsers を export しない lib/users.mjs を作るため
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
  const sx = (users, gen) => { sec(users, gen); const r = run('accounts', '-', 'info/準備情報.json'); sec(S1); return r; };
  {
    sec(null);
    w('secrets/users.env', `E2E_USER_ADMIN_ID=admin.r5t1\nE2E_USER_ADMIN_PASSWORD=Zq9-admin-Hh3\nE2E_USER_CLERK_ROLE=店員\nE2E_USER_CLERK_PASSWORD=Zq9-clerk-Xw7\nE2E_USER_SHORT_ID=short.m2n4\nE2E_USER_SHORT_ROLE=店長\nE2E_USER_SHORT_PASSWORD=ab12\nAPP_TOKEN=Zq9-token-Kk8\n`);
    const p1 = run('accounts', '-', 'info/準備情報.json');
    // 出力の行を、一部の字「secrets/users.env の ADMIN」で見分けるため
    check('accounts は 3 行がそろわない既存の利用者を違反にせず、6 字より短いパスワードと、形の違う変数を、名前と数だけで出す', p1.status === 1 && !/ADMIN|CLERK/.test(p1.stdout) && /secrets\/users\.env の SHORT: パスワードが 6 字より短い/.test(p1.stdout) && /secrets\/users\.env: E2E_USER_<名前>_ID、_ROLE、_PASSWORD の形でない変数が 1 個/.test(p1.stdout) && noValues(p1.stdout, ['admin.r5t1', 'Zq9-admin-Hh3', 'Zq9-clerk-Xw7', 'short.m2n4', 'ab12', 'Zq9-token-Kk8']), p1.stdout);
    // 3 行がそろわない既存の利用者が lib/users.mjs の users に残る(除かない)形の lib/users.mjs を作るため
    usersLib(USERS_LIB.replace('.filter((k) => !dropIncomplete || whole(k))', ''));
    const p1b = run('accounts', '-', 'info/準備情報.json');
    // 3 行がそろわない利用者の名前が出ることを確かめるため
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
  // ── verified: secrets の利用者と、要るデータの行。例 1(注文の一覧と詳細)。──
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
  // ── urls: lib/、cases/、work/.e2e/try-files/ のコード。URL を開いてよいのは lib/auth.setup.e2e.ts の、準備情報の ログイン.urls の 2 つの URL だけ。──
  const NOTE = 'テストケースの ID を持たない部品は URL を開かない';
  // 雛形のとおりに作った e2e のフォルダ(DB のサービスと、secrets の利用者でログインする setup)は合格の形。
  const PREP_DATA = "import { randomBytes } from 'node:crypto';\nexport type Conn = { url: string };\nexport type Order = { id: string };\nexport function newTestId(slug: string): string {\n  return slug + randomBytes(3).toString('hex');\n}\nexport async function createOrder(conn: Conn, id: string): Promise<Order> { return { id }; }\n";
  const SERVICE = "import { defineService } from 'e2e';\nimport { createOrder, type Conn } from '../data.ts';\nimport { addUser, removeUsers } from '../users.mjs';\nexport const db = defineService({\n  async *start() {\n    const conn: Conn = { url: 'http://127.0.0.1:54329' };\n    await addUser();\n    yield { url: conn.url, createOrder: (id: string) => createOrder(conn, id) };\n    await removeUsers();\n  },\n});\n";
  const FIXTURES = "import { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Order } from './data.ts';\nimport fs from 'node:fs';\nexport const test = base.extend<{ oneOrder: Order }, {}, typeof config>({\n  oneOrder: async ({ services }, use) => { await use(await services.db.createOrder(newTestId('o'))); },\n});\n";
  const AUTH = "import { test } from '@e2e-dev/web';\nimport { credentials, expect } from 'e2e';\nimport { users } from './users.mjs';\nfor (const u of users) {\n  test.setup(u.name, { sessions: [u.name] }, async ({ app, screen, session }) => {\n    const user = credentials.user(u.name);\n    await app.open('/login');\n    await screen.getByLabel('ユーザー名').fill(user.username);\n    await session.save(u.name);\n  });\n}\ntest('店長のログインの状態を戻すと最初の画面が出る', { session: 'manager' }, async ({ app }) => {\n  await app.open('/home');\n});\n";
  const t1u = urls(null, { 'lib/data.ts': PREP_DATA, 'lib/services/db.ts': SERVICE, 'lib/fixtures.ts': FIXTURES, 'lib/auth.setup.e2e.ts': AUTH });
  check('urls は雛形のとおりに作った e2e のフォルダを合格にし、lib/users.mjs の雛形を違反にしない', t1u.status === 0, t1u.stdout);
  // ログインの画面は準備情報から取る。
  const LIB_LOGIN = (d) => { d.categories.ログイン.urls = { loginUrl: v('/signin'), homeUrl: v('/books') }; };
  const a2 = urls(LIB_LOGIN, { 'lib/auth.setup.e2e.ts': "await page.goto('/signin');\nawait page.goto('/loans');\nawait page.goto('/books');\n" });
  check('urls は準備情報のログインの画面(/signin)を auth.setup に許し、auth.setup が開く途中の画面を出す', a2.status === 1 && a2.stdout.includes('lib/auth.setup.e2e.ts:2: /loans(auth.setup が開いてよい URL: /signin、/books)') && !a2.stdout.includes('auth.setup.e2e.ts:1:') && !a2.stdout.includes('auth.setup.e2e.ts:3:'), a2.stdout);
  const a3 = urls((d) => { d.categories.ログイン.urls = {}; }, {});
  check('urls は準備情報のログイン.urls の URL の欄の抜けを出す', a3.status === 1 && a3.stdout.includes('準備情報.json に、ログイン.urls.loginUrl の値がない') && a3.stdout.includes('準備情報.json に、ログイン.urls.homeUrl の値がない'), a3.stdout);
  // 準備した工程の置き場と、その工程の試しのファイルは、その工程のテストケースの URL を開いてよい。単体と結合が同じ ID で違う URL を持つ形。
  {
    const put = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
    for (const [stage, url] of [['単体', '/orders'], ['結合', '/users']]) {
      put(`元/テストケース-${stage}の画面.json`, JSON.stringify({ 工程: stage, テストケース: [{ ID: 'TC-001', 前提条件: { 実施する利用者: { 役割: '店員' }, 開始する画面: { 名前: '一覧', URL: url }, 事前のデータ: { 内容: 'なし' } }, 手順: [{ 手順: '開く。', 期待結果: '' }] }] }));
      put(`cases/${stage}/テストケースの場所.json`, JSON.stringify({ 'テストケースの JSON': path.join(tmp, `元/テストケース-${stage}の画面.json`) }));
    }
    const open = (u) => `await app.open('${u}');\n`;
    const ok = urls(null, { 'cases/単体/単体-TC-001.e2e.ts': open('/orders'), 'cases/結合/準備の確かめ.e2e.ts': `describe('[準備] 結合-TC-001', () => { ${open('/users')} });\n`, 'work/.e2e/try-files/試し-TC-001.e2e.ts': `test('試し 単体-TC-001 一覧', async ({ app }) => { ${open('/orders')} });\n`, 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts': open('/users') });
    check('urls - は準備した工程の置き場と試しのファイルを、その工程のテストケースで確かめて合格にする', ok.status === 0, ok.stdout);
    const ng = urls(null, { 'cases/単体/単体-TC-001.e2e.ts': open('/users'), 'work/.e2e/try-files/試し-単体-TC-001.e2e.ts': open('/users'), 'lib/nav.ts': open('/orders'), 'cases/総合/総合-TC-001.e2e.ts': open('/orders'), 'work/.e2e/try-files/試し-TC-009.e2e.ts': 'export {};\n' });
    check('urls - は違う URL と、lib/ と、場所のファイルのない置き場と、工程の決まらない試しのファイルを出す', ng.status === 1 && ['cases/単体/単体-TC-001.e2e.ts:1:', 'try-files/試し-単体-TC-001.e2e.ts:1:', 'lib/nav.ts:1:', 'cases/総合/総合-TC-001.e2e.ts:1:', '試し-TC-009.e2e.ts: 試しのファイルの工程が決まらない'].every((x) => ng.stdout.includes(x)), ng.stdout);
    put('cases/総合/テストケースの場所.json', JSON.stringify({ 'テストケースの JSON': path.join(tmp, '元/ない.json') }));
    const lost = urls(null, { 'cases/総合/総合-TC-001.e2e.ts': open('/orders') });
    check('urls - は、テストケースの JSON を読めない理由を出す', lost.status === 1 && lost.stdout.includes('cases/総合/テストケースの場所.json: テストケースの JSON を読めない('), lost.stdout);
    for (const p of ['cases/単体', 'cases/結合', 'cases/総合']) fs.rmSync(path.join(tmp, p), { recursive: true, force: true });
    fs.rmSync(path.join(tmp, 'work/.e2e/try-files'), { recursive: true, force: true });
  }
  // 総合の手順の途中の画面: 工程が「総合」で、手順の文が「」で画面を名指しし、その URL が準備情報の 画面.caseScreens にある 3 つがそろう手順だけ、その手順の注記の下で URL を開いてよい。
  {
    const put = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
    const stepsOf = ['「注文の一覧」を開く。', '確定ボタンを押す。', '「返品の受付」を開く。', '「発送の履歴」を開く。'];
    for (const stage of ['総合', '結合']) {
      put(`元/中途-${stage}.json`, JSON.stringify({ 工程: stage, テストケース: [{ ID: 'TC-001', 前提条件: { 実施する利用者: { 役割: '店員' }, 開始する画面: { 名前: '入口', URL: '/entry' }, 事前のデータ: { 内容: 'なし' } }, 手順: stepsOf.map((t) => ({ 手順: t, 期待結果: '' })) }] }));
      put(`cases/${stage}/テストケースの場所.json`, JSON.stringify({ 'テストケースの JSON': path.join(tmp, `元/中途-${stage}.json`) }));
    }
    const SCR = (d) => { d.categories.画面.caseScreens = [{ name: '注文の一覧', url: '/orders-all' }, { name: '返品の受付', url: '/returns' }, { name: '外部の案内', url: 'なし' }]; };
    const file = (stage, body) => ({ [`cases/${stage}/${stage}-TC-001.e2e.ts`]: body });
    const okBody = "// 1. 注文の一覧を開く\nawait app.open('/orders-all');\n// 2. 確定する\n// 3. 返品の受付を開く\nawait app.open('/returns');\n";
    const good = urls(SCR, file('総合', `await app.open('/entry');\n${okBody}`));
    check('urls は総合で、3 つがそろう手順の注記の下の URL と始まりの画面を許す', good.status === 0, good.stdout);
    const wrongStep = urls(SCR, file('総合', "// 2. 確定する\nawait app.open('/returns');\n"));
    check('urls は総合で、その URL を持つ手順と別の番号の注記の下の呼び出しを違反にする', wrongStep.status === 1 && wrongStep.stdout.includes('cases/総合/総合-TC-001.e2e.ts:2: /returns(TC-001 が開いてよい URL: /entry)'), wrongStep.stdout);
    const noScreen = urls(SCR, file('総合', "// 4. 発送の履歴を開く\nawait app.open('/shipments');\n"));
    check('urls は総合で、画面の URL が準備情報の一覧にない手順の呼び出しを違反にする', noScreen.status === 1 && noScreen.stdout.includes('cases/総合/総合-TC-001.e2e.ts:2: /shipments(TC-001 が開いてよい URL: /entry)'), noScreen.stdout);
    const noInfo = urls(null, file('総合', okBody));
    check('urls は総合で、画面の一覧に画面がないとき、手順の途中の URL を違反にする', noInfo.status === 1 && noInfo.stdout.includes('総合-TC-001.e2e.ts:2: /orders-all(') && noInfo.stdout.includes('総合-TC-001.e2e.ts:5: /returns('), noInfo.stdout);
    const noNote = urls(SCR, file('総合', "await app.open('/returns');\n"));
    check('urls は総合で、手順の注記がない呼び出しを違反にする', noNote.status === 1, noNote.stdout);
    const joint = urls(SCR, file('結合', okBody));
    check('urls は結合で、3 つがそろっていても手順の途中の URL を違反にする', joint.status === 1 && joint.stdout.includes('結合-TC-001.e2e.ts:2: /orders-all(') && joint.stdout.includes('結合-TC-001.e2e.ts:5: /returns('), joint.stdout);
    for (const p of ['cases/結合', 'cases/総合']) fs.rmSync(path.join(tmp, p), { recursive: true, force: true });
  }
  check('urls は 1 つ目の引数が - でないと 2',run('urls', 'x.md', 'info/準備情報-URL.json').status === 2);
  // auth.setup のほかのファイルは、どの URL も開かない(lib/ の共有の部品、cases/、試しのファイル)。
  const u = urls(null, {
    'cases/結合/a.e2e.ts': "// app.open('/orders/9') はコメントなので拾わない\nawait app.open('/login');\n",
    'lib/fixtures.ts': "export const f = async ({ app }) => { await app.open('/orders?status=open'); };\n",
    'lib/nav.mts': "export const go = (app, id) => app.open('/orders/' + id);\n",
    'lib/services/pay.js': "\nawait page.goto(`/orders/${id}/pay`);\n",
    'lib/helpers/nav.ts': "// 部品\nconst title = 'app.open(1)';\nconst ui = app; export const go = () => ui.open('/orders?status=open');\nconst o = app.open;\nawait app['goto']('/x');\n",
    'work/.e2e/try-files/b.e2e.ts': "await app.open('/books');\n",
  });
  check('urls は lib/、cases/、work/.e2e/try-files/ の開く呼び出しを出し、コメントと文字列の中の呼び出しを出さない', u.status === 1 && ['cases/結合/a.e2e.ts:2: /login(' + NOTE + ')', 'lib/fixtures.ts:1:', "lib/nav.mts:1: '/orders/' + id", 'lib/services/pay.js:2: /orders/$' + '{id}/pay(', 'work/.e2e/try-files/b.e2e.ts:1: /books('].every((x) => u.stdout.includes(x)) && !u.stdout.includes('cases/結合/a.e2e.ts:1:') && !u.stdout.includes('lib/helpers/nav.ts:2:'), u.stdout);
  check('urls は lib/ の部品の呼び出しと参照と角括弧の呼び出しを出す', ['lib/helpers/nav.ts:3:', 'lib/helpers/nav.ts:4: const o = app.open;', 'lib/helpers/nav.ts:5: /x'].every((x) => u.stdout.includes(x)), u.stdout);
  // 拾い方と読むファイルの違反。
  const u2 = urls(null, {
    'cases/結合/c.e2e.ts': [
      "const { open: go } = app;",
      "const { goto: g } = page;",
      "await app[m]('/loans/1');",
      "location.href = '/returns';",
      "window.location.assign('/admin');",
      "await page.navigate('/admin');",
      "await page.visit('/admin');",
      "import { x } from '../../tools/x.mjs';",
      "const y = await import(name);",
    ].join('\n') + '\n',
    'lib/node_modules/pkg/index.js': "location.replace('/admin');\n",
    'lib/sessions/x.mjs': "await page.goto('/admin');\n",
  });
  const has = (x) => u2.stdout.includes(x);
  check('urls は名前を変えた分割代入と、添字が文字列でない呼び出しを出す', [1, 2, 3].every((n) => has('cases/結合/c.e2e.ts:' + n + ':')), u2.stdout);
  check('urls は location.href、location.assign、.navigate、.visit を拾う', [4, 5, 6, 7].every((n) => has('cases/結合/c.e2e.ts:' + n + ':')), u2.stdout);
  check('urls は 3 つのフォルダの外の import と、文字列でない import を出す', has('cases/結合/c.e2e.ts:8: import ../../tools/x.mjs') && has('cases/結合/c.e2e.ts:9:'), u2.stdout);
  check('urls は lib/ の下の node_modules と sessions のファイルも読む', has('lib/node_modules/pkg/index.js:1:') && has('lib/sessions/x.mjs:1:'), u2.stdout);
  // 言い換えの違反。文字列とテンプレートと正規表現で隠す書き方と、画面を差し替える呼び出し。
  // 下の配列の中の正規表現は、引用符 1 字の正規表現の後ろに置いた app.open も拾えるかを確かめるための入力
  const pz = urls(null, {
    'cases/結合/d.e2e.ts': [
      "const t = `${await app.open('/admin')}`;",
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
  check('urls は $' + '{…} の中と、正規表現のリテラルのあとの呼び出しと、組み立てた添字と、goto の参照を出す', pz.status === 1 && [1, 2, 3, 4].every((n) => pz.stdout.includes('cases/結合/d.e2e.ts:' + n + ':')), pz.stdout);
  check('urls は history と、location を左辺に持つ代入と、location の分割代入を出す', [5, 6, 7, 8, 9].every((n) => pz.stdout.includes('cases/結合/d.e2e.ts:' + n + ':')), pz.stdout);
  check('urls は字で画面を動かす evaluate と addInitScript と、setContent と route を出し、字を持たない evaluate を出さない', [10, 11, 12, 13].every((n) => pz.stdout.includes('cases/結合/d.e2e.ts:' + n + ':')) && !pz.stdout.includes('cases/結合/d.e2e.ts:14:'), pz.stdout);
  // テストのファイルの import と、読めないパスの import。
  const pq = urls(null, {
    'lib/helpers/run.ts': "import '../../cases/単体/e.e2e.ts';\nimport x from '/tmp/x.mjs';\nimport y from '#internal/y';\nimport { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\nimport z from 'file:///tmp/z.mjs';\n",
  });
  check('urls はテストのファイルの import と、絶対のパスと # と file: の import と、createRequire を出す', [1, 2, 3, 5, 6].every((n) => pq.stdout.includes('lib/helpers/run.ts:' + n + ':')) && pq.stdout.includes('(テストのファイルを部品として読まない)'), pq.stdout);
  // e2e のフォルダの直下のファイルと、node: と e2e と @e2e-dev/web のほかのパッケージを読むテストを、違反にする。
  w('nav.ts', "export const go = (app) => app.open('/admin');\n");
  const r1u = urls(null, { 'cases/結合/f.e2e.ts': "import { go } from '../../nav.ts';\nawait go(app);\n" });
  check('urls は直下の nav.ts を読むテストを出す', r1u.status === 1 && r1u.stdout.includes('cases/結合/f.e2e.ts:1: import ../../nav.ts(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)'), r1u.stdout);
  rm('nav.ts');
  const r2u = urls(null, {
    'cases/単体/g.e2e.ts': "import config from '../../e2e.config.ts';\nimport { go } from 'nav-helper';\nimport { x } from '@scope/nav';\nimport fs from 'node:fs';\nimport { expect } from 'e2e';\nimport { web } from '@e2e-dev/web/engine';\n",
  });
  check('urls は直下の設定を型でなく読む import と、ほかのパッケージの import を出し、node: と e2e と @e2e-dev/web を出さない', r2u.status === 1 && [1, 2, 3].every((n) => r2u.stdout.includes('cases/単体/g.e2e.ts:' + n + ':')) && ![4, 5, 6].some((n) => r2u.stdout.includes('cases/単体/g.e2e.ts:' + n + ':')), r2u.stdout);
  // データの項目の名前の open と location、URL を開かない部品の関数、正規表現のリテラルの中の字は、違反にしない。
  const n1 = urls(null, {
    'cases/結合/h.e2e.ts': [
      "import type config from '../../e2e.config.ts';",
      "import fs from 'node:fs/promises';",
      "const isClosed = !order.open;",
      "const { open: isOpen } = order;",
      "const location = '受付';",
      "await services.account.open(order.id);",
      "const h = await fs.open(path, 'r');",
      "await expect(screen.getByRole('dialog', { open: true })).toBeVisible();",
      "const re = /app.open('\\/admin')/;",
    ].join('\n') + '\n',
    'lib/db.ts': "export async function open(o: { filename: string }) { return o; }\n",
    'lib/data.ts': "import { open } from './db.ts';\nexport async function readBook(id: string) { const db = await open({ filename: 'work/.e2e-db/test.db' }); return db; }\n",
    'work/.e2e/try-files/i.e2e.ts': "let location = '返却の受付';\nlocation = '貸し出しの受付';\nconst shelf = book.location.replace('棚', '');\n",
  });
  check('urls は order.open、{ open: isOpen }、const location、services.account.open、fs.open、DB を開く open({...})、正規表現の中の字を違反にしない', n1.status === 0, n1.stdout);
  // 環境変数の頭を付けた URL は、頭を外して比べる。
  const n2 = urls(null, { 'lib/auth.setup.e2e.ts': "await app.open(process.env.E2E_BASE_URL + '/login');\nawait app.open(`${process.env.E2E_BASE_URL}/home`);\n" });
  check('urls は auth.setup の、環境変数の頭を付けたログインの URL を許す', n2.status === 0, n2.stdout);
  const t1 = urls(null, { 'lib/auth.setup.e2e.ts': "await app.open(\n  '/login',\n);\n" });
  check('urls は複数行の呼び出しの末尾のカンマを違反にしない', t1.status === 0, t1.stdout);
  const t2 = urls((d) => { d.categories.ログイン.urls = { loginUrl: v('/login'), homeUrl: v('/rooms/:roomId') }; }, { 'lib/auth.setup.e2e.ts': "await app.open('/rooms/12');\n" });
  check('urls は型の :<名前> に当たる URL を許す', t2.status === 0, t2.stdout);
  const t3 = urls((d) => { d.categories.ログイン.urls = { loginUrl: v('https://app.example.com/login'), homeUrl: v('/home') }; }, { 'lib/auth.setup.e2e.ts': "await app.open('https://app.example.com/login');\n" });
  check('urls は型と同じ origin の URL を許す', t3.status === 0, t3.stdout);
  const n3 = urls(null, { 'lib/auth.setup.e2e.ts': "await app.open(process.env.E2E_BASE_URL + '/admin');\nconst ui = page; await ui.goto('/admin');\nawait (await context.newPage()).goto('/admin');\nconst page2 = await context.newPage();\nawait page.goto('/admin');\n" });
  check('urls は画面の受け手を別の名前で受けた呼び出しと、呼び出しの結果を受け手にする呼び出しを出す', n3.status === 1 && [1, 2, 3, 5].every((n) => n3.stdout.includes('lib/auth.setup.e2e.ts:' + n + ': /admin')), n3.stdout);
  // 受け手の名前をリテラルでない値で宣言し直した形は、画面の受け手のままとする。
  const s1 = urls(null, { 'cases/結合/k.e2e.ts': "const page = await context.newPage();\nawait page.goto('/admin');\n" });
  check('urls は const page = await context.newPage() のあとの page.goto を出す', s1.status === 1 && s1.stdout.includes('cases/結合/k.e2e.ts:2: /admin'), s1.stdout);
  const s2 = urls(null, { 'cases/単体/l.e2e.ts': "const app = await start();\nawait app.open('/admin');\n" });
  check('urls は const app = await start() のあとの app.open を出す', s2.status === 1 && s2.stdout.includes('cases/単体/l.e2e.ts:2: /admin'), s2.stdout);
  // auth.setup が開く URL は、origin、クエリ、第 2 引数まで比べる。
  const m1 = urls(null, { 'lib/auth.setup.e2e.ts': "await app.open('https://other.example.com/login');\nawait app.open('/login?x=1');\nawait app.open('/login', { wait: true });\n" });
  check('urls は auth.setup の、origin の違う URL と、クエリの違う URL と、第 2 引数を持つ呼び出しを出す', m1.status === 1 && [1, 2, 3].every((n) => m1.stdout.includes('lib/auth.setup.e2e.ts:' + n + ':')), m1.stdout);
  // 同じ行の違反は 1 回だけ出す。
  const d1 = urls(null, { 'cases/結合/j.e2e.ts': "const { open } = app; open('/x');\nconst { goto: g, location } = page; await g('/y');\n" });
  const count = (out, key) => out.split('\n').filter((l) => l.startsWith(key)).length;
  check('urls は const { open } = app; open(...) の違反を 1 行に 1 回だけ出す', d1.status === 1 && count(d1.stdout, 'cases/結合/j.e2e.ts:1:') === 1 && count(d1.stdout, 'cases/結合/j.e2e.ts:2:') === 1, d1.stdout);
  rmCode();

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
  // lib/data.ts を書く 決まり/write-db-crud.sql は setting-up-e2e-test-harness だけが持つので、隣にあるスキルでだけ確かめる
  if (fs.existsSync(path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), '決まり/write-db-crud.sql'))) {
    // 受けた SQL にかかわらず、表 orders と order_items の列を JSON で返す偽の psql(DB を取り直す部品が、実際に DB のコマンドを実行することを見るため)
    const fake = path.join(tmp, 'fake-psql.mjs');
    fs.writeFileSync(fake, "#!/usr/bin/env node\nprocess.stdin.resume(); process.stdin.on('end', () => { const col = (tbl) => ({ tbl, name: 'id', type: 'text', nullable: false, pk: true, dflt: false, len: null }); console.log(JSON.stringify([col('orders'), col('order_items'), col('jobs'), col('sessions'), col('login_logs')])); });\n");
    fs.chmodSync(fake, 0o755);
    const live = (d) => { d.categories.環境.shape.shape = v('起動済みのテスト専用の環境を使う'); d.categories.データ.db = { kind: v('postgres'), command: v(JSON.stringify([fake])), checkColumn: v('orders: note'), marker: v('E2E-') }; };
    const crudSrc = spawnSync(process.execPath, [path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), '../../共通/scripts/shared', '書き出す.mjs'), '決まり/write-db-crud.sql', `フォルダ:=${tmp}`, '種類:=postgres'], { encoding: 'utf8' });
    const counts = (info) => run('counts', 'work/results/try/counts.json', 'work/results/try/report.json', info);
    w('work/results/try/counts.json', JSON.stringify(C1));
    wi('info/準備情報-数-取り直し.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), live);
    // listQuery の文は、lib/ のコードに要るので、決まり/write-db-crud.sql が書いた lib/data.ts の後ろに追加する
    fs.appendFileSync(path.join(tmp, 'lib', 'data.ts'), `\nexport const LIST_TABLES_QUERY = \`${Q1}\`;\n`);
    check('counts は、DB から取り直した表の一覧が tables と同じなら、dbFile が「なし」でも合格にする', crudSrc.status === 0 && counts('info/準備情報-数-取り直し.json').status === 0, counts('info/準備情報-数-取り直し.json').stdout);
    w('work/results/try/counts.json', JSON.stringify({ ...C1, tables: ['orders', 'order_items', 'jobs', 'sessions'], before: { orders: 3, order_items: 5, jobs: 0, sessions: 0 }, after: { orders: 3, order_items: 5, jobs: 0, sessions: 0 } }));
    const gap = counts('info/準備情報-数-取り直し.json');
    // 出力の行を、一部の字「DB から取り直した表の一覧にあり」で見分けるため
    check('counts は、DB から取り直した表の一覧にあり tables にない表を出す', gap.status === 1 && /login_logs: DB から取り直した表の一覧にあり、work\/results\/try\/counts\.json の tables にない/.test(gap.stdout), gap.stdout);
    w('work/results/try/counts.json', JSON.stringify({ ...C1, tables: [...C1.tables, 'audit_logs'], before: { ...C1.before, audit_logs: 0 }, after: { ...C1.after, audit_logs: 0 } }));
    const extra = counts('info/準備情報-数-取り直し.json');
    // DB にある表と合わない表の名前が出ることを確かめるため
    check('counts は、tables にあり DB から取り直した表の一覧にない表を出す', extra.status === 1 && /audit_logs: work\/results\/try\/counts\.json の tables にあり、DB から取り直した表の一覧にない/.test(extra.stdout), extra.stdout);
    // DB のコマンドを実行できないとき: 起動済みの環境は違反、実行のたびに立てて止める環境は、実行のあとに DB がないので違反にしない。
    w('work/results/try/counts.json', JSON.stringify(C1));
    const gone = (d) => { live(d); d.categories.データ.db.command = v(JSON.stringify([path.join(tmp, 'ない-psql')])); };
    const down = counts(wi('info/準備情報-数-つながらない.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), gone));
    // 表の一覧を取り直せないことが出るのを確かめるため
    check('counts は、起動済みの環境の DB の表の一覧を取り直せないときを出す', down.status === 1 && /DB の表の一覧を取り直せない/.test(down.stdout), down.stdout);
    const stopped = counts(wi('info/準備情報-数-止めた.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), (d) => { gone(d); d.categories.環境.shape.shape = v('実行のたびに立てて止める'); }));
    // 止まる環境では、違反にせず「取り直さなかった」と出ることを確かめるため
    check('counts は、実行のたびに立てて止める環境の DB の表の一覧を取り直せないときを、違反にせず「取り直さなかった」で出す', stopped.status === 0 && /表の一覧を取り直さなかった: DB の表の一覧を取り直せない/.test(stopped.stdout), stopped.stdout);
    const noList = counts(wi('info/準備情報-数-不明.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]), (d) => { live(d); d.categories.データ.db.command = v('psql'); }));
    // DB のコマンドが配列でないことが出るのを確かめるため
    check('counts は、データ.db.command が JSON の配列でないときを出す', noList.status === 1 && /データ\.db\.command が、コマンドと引数の JSON の配列/.test(noList.stdout), noList.stdout);
    w('lib/data.ts', `export const LIST_TABLES_QUERY = \`${Q1}\`;\n`);
    const noFn = counts('info/準備情報-数-取り直し.json');
    // listColumns の export がないことが出るのを確かめるため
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
  // 同じ利用者の役割の字の中の一致(パスワード keeper、役割 shop_keeper)は違反にせず、ほかの所に出たパスワードは違反にする。
  {
    sec([['SHOP_KEEPER', 'shop_keeper', 'sk.u8k3', 'keeper']]);
    w('info/役割.txt', '役割 shop_keeper の利用者でログインする\n');
    check('secrets は同じ利用者の役割の字の中のパスワードの一致を違反にしない', run('secrets').status === 0);
    w('lib/a.ts', "const p = 'keeper';\n");
    const rro = run('secrets');
    // 役割の字の外に出たパスワードだけが、違反に出ることを確かめるため
    check('secrets は同じ利用者の役割の字の外に出たパスワードを違反にする', rro.status === 1 && /lib\/a\.ts: 秘密の値が 1 種類ある/.test(rro.stdout) && !/info\/役割\.txt/.test(rro.stdout) && !/keeper/.test(rro.stdout), rro.stdout);
    rm('info/役割.txt'); rm('lib/a.ts');
    sec(S1);
  }
  // cases/ の下の md の値も探す。引数は受けない。
  {
    sec([['CLERK', '店員', 'clerk.k7q2', 'Shop-Pass-01']]);
    w('cases/結合/メモ.md', 'パスワードの欄に入れる値: Shop-Pass-01。\n');
    const r0 = run('secrets');
    // 出力の行を、一部の字「cases/結合/メモ.md: 秘密の値が 1」で見分けるため
    check('secrets は cases/ の下の md の値を、値を出さずに出す', r0.status === 1 && /cases\/結合\/メモ\.md: 秘密の値が 1 種類ある/.test(r0.stdout) && !r0.stdout.includes('Shop-Pass-01'), r0.stdout);
    rm('cases/結合/メモ.md');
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
    // secrets/ が git の除外にないことが出るのを確かめるため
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
  rm('cases/結合/試し-TC-001.e2e.ts');
  w('work/.e2e/try-files/試し-TC-001.e2e.ts', '');
  check('tryfiles は cases/<工程>/ に試しのファイルがなければ合格にする(work/.e2e/try-files/ は見ない)', run('tryfiles').status === 0);
  rm('work/.e2e/try-files');
  check('ない確かめの名前は 2', run('nothing').status === 2);

  // ── 確かめ info と、工程 - の verified。例 1(注文の一覧と詳細)の準備情報.json を、最小の形で作る。──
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
  // 配列として読めないコマンドが、直し方つきで出ることを確かめるため
  check('info は、データ.db.command が JSON の配列として読めないときを、直し方を添えて出す', inDb.status === 1 && /db\.command\.value: .*JSON の配列として読めない。直し方: .*二重引用符の JSON の配列/.test(inDb.stdout), inDb.stdout);
  const inHead = gi('info/準備情報-頭.json', (d) => { d.categories.画面.facts[0].value = '/app'; d.categories.ログイン.urls = { loginUrl: v('/login'), homeUrl: v('/app/orders') }; });
  // 公開パスの頭を持たないログインの画面だけが出ることを確かめるため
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

  // urls: auth.setup は準備情報の 2 つの URL だけを開き、ほかのファイルは URL を開かない。
  rmCode();
  w('lib/auth.setup.e2e.ts', "import { credentials, test } from 'e2e';\nimport { users } from './users.mjs';\nfor (const u of users) test.setup(`${u.name} でログインする`, { sessions: [u.name] }, async ({ app }) => {\n  credentials.user(u.name);\n  await app.goto('/login');\n  await app.goto('/orders');\n});\n");
  w('lib/data.ts', "import { DatabaseSync as CrudDatabaseSync } from 'node:sqlite';\nexport const kind = typeof CrudDatabaseSync;\n");
  const ub0 = run('urls', '-', 'info/準備情報-最小.json', '仕組み');
  check('urls - は、auth.setup が準備情報の 2 つの URL だけを開き、lib/users.mjs の雛形を持つ e2e/ を合格にする', ub0.status === 0, ub0.stdout);
  w('lib/準備の確かめ.e2e.ts', "import { test } from 'e2e';\ntest.describe('[準備] テスト用の DB の操作', () => {\n  test('作成: 極端な値の行を追加して読める', async ({ app }) => {\n    await app.goto('/orders');\n  });\n});\n");
  w('lib/auth.setup.e2e.ts', "import { test } from 'e2e';\ntest('clerk でログインする', async ({ app }) => {\n  await app.goto('/admin');\n});\n");
  const uu = run('urls', '-', 'info/準備情報-最小.json', '仕組み');
  // 出力の行を、一部の字「lib/準備の確かめ.e2e.ts:4」で見分けるため
  check('urls - は、テストのファイルが開く URL と、auth.setup が開く準備情報にない URL を出す', uu.status === 1 && /lib\/準備の確かめ\.e2e\.ts:4: \/orders\(テストケースの ID を持たない部品は URL を開かない\)/.test(uu.stdout) && /lib\/auth\.setup\.e2e\.ts:3: \/admin\(auth\.setup が開いてよい URL: \/login、\/orders\)/.test(uu.stdout), uu.stdout);
  rmCode();

  // crud
  const CRUD = ['作成: 極端な値の行を追加して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 目印を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];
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
  const pa = run('paths', 'work/results/prep/report-paths-違う.json', pInfo, '仕組み');
  check('paths の直し方は、lib/ に絞った prep:check を案内する', pa.stdout.includes('npm run prep:check -- lib/ を実行し直す'), pa.stdout);
  // 落ちたパスとテストのないパスが出ることを確かめるため
  check('paths は、落ちたかテストのないパスを、直し方を添えて出す(別の群の同じ題名は数えない)', pa.status === 1 && /\/app\/rooms: テスト「\/app\/rooms を開ける」が failed/.test(pa.stdout) && /\/app\/login: 群「\[準備\] 画面のパス」に、テスト「\/app\/login を開ける」がない/.test(pa.stdout) && /直し方: .*公開パスの頭/.test(pa.stdout), pa.stdout);
  // 画面の一覧(画面.screens)の url も、:名前 を持たないものは、ログインの 2 つのパスと同じに、合格したテストを求める
  const sInfo = wi('info/準備情報-パス-画面.json', (d) => { d.categories.画面.facts[0].value = '/app'; d.categories.ログイン.urls = { loginUrl: v('/app/login'), homeUrl: v('/app/rooms') }; d.categories.画面.screens = [scr('部屋の詳細', '/app/rooms/:id'), scr('備品の一覧', '/app/items')]; });
  w('work/results/prep/report-paths-画面.json', report([[[PG, '/app/rooms を開ける'], 'passed'], [[PG, '/app/login を開ける'], 'passed']]));
  const ps = run('paths', 'work/results/prep/report-paths-画面.json', sInfo);
  // テストのない画面の url が出ることを確かめるため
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
  // 失敗の文は標準エラーに出し、最後の行が直し方を持ち、標準出力に失敗の文を出さない
  {
    const bad = runRaw('pins');
    // 失敗の文が、標準エラーにだけ直し方つきで出ることを確かめるため
    check('失敗の確かめは、標準エラーに「問題あり」と直し方を出し、標準出力に失敗の文を出さない', bad.status === 1 && /問題あり: pins \d+ 件。直し方: .+/.test(bad.stderr) && !/問題あり/.test(bad.stdout), bad.stdout + bad.stderr);
    const miss = runRaw('nothing');
    // 呼び出しの誤りが、直し方つきで標準エラーに出ることを確かめるため
    check('確かめの名前がないときは、標準エラーに誤りと直し方を出して 2', miss.status === 2 && miss.stdout === '' && /呼び出しの誤り: .+。直し方: /.test(miss.stderr), miss.stderr);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
assert.equal(failures.length, 0, failures.map((f) => `失敗: ${f}`).join('\n'));
});
