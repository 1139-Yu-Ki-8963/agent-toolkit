#!/usr/bin/env node
// 目的: 準備の検査で実行する確かめ(pins、telemetry、report、crud、paths、teardown、accounts、verified、urls、counts、secrets、passwords、tryfiles、info、parts)を、確かめの名前ごとに行う。秘密の値は出さない
// 引数: "<e2e のフォルダ>" <確かめの名前> [<確かめごとの引数>...]
// 読むもの: <e2e のフォルダ> の下の info/準備情報.json、cases/<工程>/ のファイル、lib/ のファイル、package.json、package-lock.json、.npmrc、.config/e2e/telemetry.json、e2e.config.ts、screens/ と reports/ の画像と HTML、work/ の記録、場所のファイルが指すテストケースの JSON、references/ の形のファイルと Ajv 一式、secrets/ の 2 つのファイル(値は出さない)
// 書くもの: なし(合格の行と注記を標準出力に、失敗の行と直し方を標準エラーに出す)
// 終了コード: 0 は合格。1 は不合格。2 は呼び出しの誤りか、読むファイルがない
// 確かめの名前: report、paths、accounts、verified、urls、counts、secrets、passwords、pins、telemetry、tryfiles、crud、teardown、info、parts。
// accounts、verified、urls、counts、passwords、paths、teardown、info は、引数の準備情報.json(info/準備情報.json。形は references/準備情報.schema.json)を読む。
// accounts、verified、secrets、passwords は、secrets/users.env と secrets/generated.env を check-users-env.mjs の readSecrets と inspectSecrets で読む(値は出さず、<名前>、呼び名、場所、数だけを出す)。
// accounts と urls は、1 つ目の引数に - を受ける。verified は、工程の引数が - のときは、データ.requiredData の行を確かめない。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readSecrets, inspectSecrets } from './check-users-env.mjs';
import { tryFileOwner } from './e2e-layout.mjs';
import { caseTable, readJson, screenUrlMap } from './test-cases.mjs';
import { CODE_EXT, URL_ROOTS, blankCode, unmade, DONE, ADD_METHODS, ownOf, hasSecret, usage, walk, bare, USERS_FILE, USER_PARTS, IN_TEST, exports, PATHS_GROUP } from './e2e-code-scan.mjs';
import { loginUrlsFrom, checkOpenUrls, commonCommands, COMMON_FIX } from './e2e-setup-checks.mjs';

const [dir, cmd, ...args] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
if (!dir || !cmd) usage('引数が足りない', 'node check-e2e-setup.mjs "<e2e のフォルダ>" <確かめの名前> [引数...] の形で実行し直す');
try { process.chdir(dir); } catch { usage(`フォルダがない: ${dir}`, 'アプリのリポジトリの e2e/ のパスを渡して実行し直す'); }
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return usage(`読めない: ${p}`, 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)'); } };
const results = (files) => files.flatMap((f) => JSON.parse(read(f)).run.results.filter((x) => x.selected));
const notes = [];

// 行の始まり(startOf)は、3 本のスキルが同じ中身で持つ scripts/test-cases.mjs の関数を使う。

// ── URL を開く呼び出しの確かめ、ここまで ──

// 準備情報.json を読む。JSON でないときは、呼び出しの誤りとして止める(終了コード 2)。
const infoOf = (file) => { try { return JSON.parse(read(file)); } catch { return usage(`${file}: JSON でない`); } };
// secrets の 2 つのファイルの利用者を読む(readSecrets の users。値を持つので出さない)。ファイルを読めないときは、呼び出しの誤り(終了コード 2)として止める。
function secretUsers() {
  try { return readSecrets('.').users; } catch (e) { return usage(`secrets/ のファイルを読めない(${e.code ?? '.env の形でない'})`); }
}
// 準備情報のカテゴリー cat の配列の欄 key を返す。配列でないときは違反にし、空の配列を返す。
const listOf = (info, cat, key) => { const v = info?.categories?.[cat]?.[key]; if (Array.isArray(v)) return v; fail(`準備情報.json に、配列 ${cat}.${key} がない`); return []; };
const common = commonCommands({
  args, read, fail, notes, results, infoOf, secretUsers,
  loadBuildInfo: () => import(new URL('./build-preparation-info.mjs', import.meta.url).href),
  loadReadInfo: () => import(new URL('./read-preparation-info.mjs', import.meta.url).href),
});
const COMMANDS = {
  report: common.report,
  // accounts - <準備情報.json>: 準備情報の アカウント.usersFile が e2e/secrets/users.env で、アカウント.addMethod が ADD_METHODS のどれかで始まる。
  // e2e.config.ts が ./lib/users.mjs から credentialsFromSecrets を読み、credentials: credentialsFromSecrets() を持ち、process.loadEnvFile を持たない(注記を除いたコードで見る)。
  // lib/users.mjs が USER_PARTS の 5 つを書き出す。secrets の 2 つのファイルが、形の問題(inspectSecrets の problems)を持たず、合わせて 1 人以上の利用者を持つ。
  // addMethod が「テストの中で作る」で始まるときは、lib/users.mjs が loginUsers(テストの前にいる利用者)を書き出し、lib/auth.setup.e2e.ts が users でなく loginUsers を回す。
  async accounts() {
    const [dash, infoFile] = args;
    if (dash !== '-' || !infoFile) usage('accounts - <準備情報.json>');
    const a = infoOf(infoFile)?.categories?.アカウント ?? {};
    const usersFile = bare(a.usersFile?.value);
    // 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける。
    const addMethod = bare(a.addMethod?.value).replace(/^足せない: /, '追加できない: ').replace(/^e2e の seed で足す/, 'e2e の seed で追加する');
    if (usersFile !== USERS_FILE) fail(`準備情報の アカウント.usersFile が「${usersFile}」で、${USERS_FILE} でない`);
    if (!ADD_METHODS.some((h) => addMethod.startsWith(h)) || addMethod === '追加できない:') fail(`準備情報の アカウント.addMethod が「${ADD_METHODS.join('」「')}」のどれでも始まらない(「追加できない: 」のあとには理由を書く)`);
    if (!fs.existsSync('e2e.config.ts')) fail('e2e.config.ts がない(credentialsFromSecrets で利用者を読むかを確かめられない)');
    else {
      const conf = blankCode(read('e2e.config.ts'));
      // e2e の credentials を、secrets/ の 2 つのファイルから作るため
      if (!/\bimport\s*\{[^}]*\bcredentialsFromSecrets\b[^}]*\}\s*from\s*(['"])\.\/lib\/users\.mjs\1/.test(conf)) fail('e2e.config.ts が、./lib/users.mjs から credentialsFromSecrets を import しない');
      // 読み込んだ部品を credentials に渡しているかを見るため
      if (!/\bcredentials\s*:\s*credentialsFromSecrets\s*\(\s*\)/.test(conf)) fail('e2e.config.ts が、credentials: credentialsFromSecrets() を持たない');
      // secrets/ のファイルを lib/users.mjs だけが読むようにするため
      if (/\bloadEnvFile\s*\(/.test(conf)) fail('e2e.config.ts が、process.loadEnvFile を持つ(secrets/ のファイルは lib/users.mjs だけが読む)');
    }
    if (!fs.existsSync('lib/users.mjs')) fail('lib/users.mjs がない');
    else {
      const code = blankCode(read('lib/users.mjs'));
      for (const n of USER_PARTS) if (!exports(code, n)) fail(`lib/users.mjs が、${n} を export しない`);
      if (addMethod.startsWith(IN_TEST) && !exports(code, 'loginUsers')) fail(`lib/users.mjs が、loginUsers を export しない(アカウント.addMethod が「${IN_TEST}」のときは、テストの中で作る利用者をログインの setup から外す)`);
    }
    if (addMethod.startsWith(IN_TEST)) {
      const auth = fs.existsSync('lib/auth.setup.e2e.ts') ? blankCode(read('lib/auth.setup.e2e.ts')) : '';
      // テストの中で作る利用者の setup を作り、まだいない利用者でログインする作りを見つけるため
      if (!/\bimport\s*\{[^}]*\bloginUsers\b[^}]*\}\s*from\s*(['"])\.\/users\.mjs\1/.test(auth) || /\bof\s+users\b/.test(auth)) fail(`lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない(アカウント.addMethod が「${IN_TEST}」のときは、テストの中で作る利用者の setup を作らない)`);
    }
    let found;
    try { found = inspectSecrets('.'); } catch (e) { return usage(`secrets/ のファイルを読めない(${e.code ?? '.env の形でない'})`); }
    for (const p of found.problems) fail(`secrets/${p}`);
    // 役割の一覧が、users.env の役割と 1 行ずつ揃うかを見るため(画面を受け取るスキルが、画面を開く役割を選ぶ手がかりにする)
    const roleRows = Array.isArray(a.roles) ? a.roles.map((x) => x?.name) : [];
    for (const role of found.roles) {
      const n = roleRows.filter((x) => x === role).length;
      if (n !== 1) fail(`準備情報の アカウント.roles に、secrets/users.env の役割「${role}」の行が ${n} 行ある(1 行のはず)`);
    }
    for (const name of new Set(roleRows)) if (!found.roles.includes(name)) fail(`準備情報の アカウント.roles の行「${name}」が、secrets/users.env のどの利用者の _ROLE とも同じ字でない`);
    // 3 行がそろわない既存の利用者は、lib/users.mjs の users から除かれている。除いた利用者そのものは、違反にしない。
    if (found.excluded.length > 0 && fs.existsSync('lib/users.mjs')) {
      let loaded = null;
      try { loaded = (await import(pathToFileURL(path.resolve('lib/users.mjs')).href)).users; } catch { /* 読み込めないときは、5 つの export の確かめだけを違反にする */ }
      const left = readSecrets('.').excluded.filter((x) => Array.isArray(loaded) && loaded.some((u) => u?.name === x.name));
      for (const x of left) fail(`lib/users.mjs の users に、3 行がそろわない既存の利用者 ${x.key} がいる(ID、ROLE、PASSWORD の 3 行がそろわない利用者は、lib/users.mjs の readUsers が除く)`);
    }
    if (found.users.length + found.generated.length === 0) fail(`secrets/users.env と secrets/generated.env に、利用者が 1 人もいない(users.env が${found.usersFile === 'ない' ? 'ない' : 'ある'}、generated.env が${found.generatedFile === 'ない' ? 'ない' : 'ある'})`);
  },
  // verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json>: secrets の 2 つのファイルの利用者ごとに、
  // 題名「<利用者の名前> でログインする」のテストが合格している。アカウント.addMethod が「テストの中で作る」で始まるときは、generated.env の利用者
  // (テストの中で作るので、ログインの setup を持たない利用者)を求めず、users.env の利用者だけを見る。データ.requiredData の欄 status が、すべての行で「できている」で、行ごとに根拠のテストが合格している。
  // 要るデータの行の根拠は、欄 caseIds の ID ごとの群「[準備] <工程>-<ID>」で、群のテストがすべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つ。
  // 条件が仮-番号を持ち、欄 notCreated を持つ行(データが決まっていない行)は、作らずに残してよい。仮-番号を持たない行の notCreated は違反。
  // 工程が - のとき(setting-up-e2e-test-harness)は、利用者のログインだけを確かめ、データ.requiredData の行を確かめない。
  verified() {
    const [infoFile, stage, setup, prepReport] = args;
    if (!infoFile || !stage || !setup || !prepReport) usage('verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json>');
    const info = infoOf(infoFile);
    const rs = results([setup, prepReport]);
    const title = (x) => x.titlePath[x.titlePath.length - 1];
    // 要るデータの「できている」の根拠にする 2 つのテストの題名を決めるため
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    const users = secretUsers();
    if (users.length === 0) fail('secrets/users.env と secrets/generated.env に、利用者が 1 人もいない');
    const inTest = bare(info?.categories?.アカウント?.addMethod?.value).startsWith(IN_TEST);
    for (const u of users.filter((x) => !(inTest && x.file === 'generated.env'))) if (!rs.some((x) => title(x) === `${u.name} でログインする` && x.status === 'passed')) fail(`${u.file} の ${u.key}: 合格した「${u.name} でログインする」のテストが report にない`);
    if (stage === '-') return;
    for (const r of listOf(info, 'データ', 'requiredData')) {
      const ids = Array.isArray(r.caseIds) ? r.caseIds : [];
      if (r.notCreated !== undefined && !unmade(r.name, r)) fail(`データ.requiredData ${ids.join('、')}: 欄 notCreated を持ち、条件「${r.name}」が仮-番号を持たない`);
      if (unmade(r.name, r)) continue;
      if (r.status !== DONE) { fail(`データ.requiredData ${ids.join('、')}: 状態が「${r.status}」`); continue; }
      for (const id of ids) {
        const mine = rs.filter((x) => x.titlePath[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`データ.requiredData ${id}: 状態が「${DONE}」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  },
  // urls - <準備情報.json>: lib/、cases/、work/.e2e/try-files/ の中の、コードの拡張子のすべてのファイル(lib/auth.setup.e2e.ts を含む)を、
  // 準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。準備した工程の置き場(cases/<工程>/)と、その工程の試しのファイルは、
  // 場所のファイルが指すテストケースの JSON の行で確かめる。lib/ と、場所のファイルか JSON を読めない置き場のファイルは、テストケースの行がないものとして確かめる。
  urls() {
    const [dash, infoFile] = args;
    if (dash !== '-' || !infoFile) usage('urls - <準備情報.json>');
    const login = loginUrlsFrom(infoOf(infoFile));
    const screens = screenUrlMap(infoOf(infoFile));
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    // try-files のファイルの持ち主の工程を引くため
    const tryOwner = (f) => (path.posix.dirname(f.path) === 'work/.e2e/try-files' ? tryFileOwner(path.posix.basename(f.path), f.text) : null);
    // 工程ごとの呼び出しで同じ違反(準備情報の欄の抜け)を重ねて出さないため
    const found = new Set();
    for (const d of fs.existsSync('cases') ? fs.readdirSync('cases') : []) {
      const place = path.join('cases', d, 'テストケースの場所.json');
      if (!fs.existsSync(place)) continue;
      let t = { cols: [], rows: [] };
      let why = null;
      try { t = caseTable(readJson(JSON.parse(fs.readFileSync(place, 'utf8'))['テストケースの JSON'].trim())); } catch (e) { why = `cases/${d}/テストケースの場所.json: テストケースの JSON を読めない(${String(e?.message ?? e).split('\n')[0]})`; }
      const [ic, pc, sc, rc] = ['ID', '前提条件', '手順', '準備'].map((n) => t.cols.indexOf(n));
      const cases = t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: r[sc] ?? '', prep: r[rc] ?? '' }));
      const theirs = files.filter((f) => f.path.startsWith(`cases/${d}/`) || tryOwner(f)?.stage === d);
      const got = checkOpenUrls({ stage: d, cases, files: theirs, login, screens });
      if (why && got.length > 0) found.add(why);
      got.forEach((m) => found.add(m));
      for (const f of theirs) files.splice(files.indexOf(f), 1);
    }
    checkOpenUrls({ stage: '-', cases: [], files, login }).forEach((m) => found.add(m));
    found.forEach(fail);
  },
  counts: common.counts,
  // secrets: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_ID と _PASSWORD の 6 文字以上の値を、
  // info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ から探し、ファイルと種類の数だけを出す。
  // 同じ <名前> が 2 つのファイルの両方にあるときと、git のリポジトリの中で secrets/ が git の除外にないときも違反にする。
  secrets() {
    const users = secretUsers();
    const inUsers = new Set(users.filter((u) => u.file === 'users.env').map((u) => u.key));
    for (const u of users) if (u.file === 'generated.env' && inUsers.has(u.key)) fail(`${u.key}: secrets/users.env と secrets/generated.env の両方にある(1 か所だけに置く)`);
    const inRepo = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status === 0;
    // secrets/ のフォルダが除外に当たるかを聞くのは、*.env のような行だけがあるときに、secrets/ のほかのファイルが git に載るのを見つけるため。users.env も聞くのは、git に載せたあとのファイルを見つけるため
    if (inRepo && (spawnSync('git', ['check-ignore', '-q', '--no-index', 'secrets/']).status !== 0 || spawnSync('git', ['check-ignore', '-q', 'secrets/users.env']).status !== 0)) fail('secrets/ が git の除外にない(git の除外に、git のルートからのパスで e2e/secrets/ を追加する)');
    // 追加した利用者の ID は、利用者の名前と同じ字になる(E2E_ADMIN の ID と名前は e2e-admin)。名前は出してよい字なので、名前と同じ ID は探さない。
    const vals = users.flatMap((u) => [u.id === u.name ? '' : u.id, u.password].filter((v) => typeof v === 'string' && v.length >= 6).map((v) => [v, ownOf(u)]));
    for (const f of walk(['info', 'lib', 'cases', 'reports', 'e2e.config.ts', path.join('work', '.e2e', 'try-files')])) {
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = new Set(vals.filter(([v, own]) => hasSecret(s, v, own)).map(([v]) => v)).size;
      if (n > 0) fail(`${f}: 秘密の値が ${n} 種類ある`);
    }
  },
  passwords: common.passwords,
  pins: common.pins,
  telemetry: common.telemetry,
  // tryfiles: cases/<工程>/ に、名前が「試し-」で始まるファイルがない。
  tryfiles() {
    const dirs = fs.existsSync('cases') ? fs.readdirSync('cases').map((d) => `cases/${d}`).filter((d) => fs.statSync(d).isDirectory()) : [];
    for (const d of dirs) for (const f of fs.readdirSync(d).filter((n) => n.startsWith('試し-'))) fail(`${d}/${f}: 試しのファイルが残っている`);
  },
  crud: common.crud,
  // paths <report.json> <準備情報.json>: 準備情報の 画面.screens の url と、「なし」でない ログイン.urls の 2 つの URL(どれも値の入る区切り :名前 を持たないもの)の 1 つずつに、
  // 群「[準備] 画面のパス」の合格したテスト「<パス> を開ける」がある(テストは、起動したアプリにそのパスをログインしないで HTTP で取りにいき、応答が 404 のときだけ落ちる)。
  paths() {
    const [report, infoFile] = args;
    if (!report || !infoFile) usage('paths <report.json> <準備情報.json>');
    const c = infoOf(infoFile)?.categories ?? {};
    const urls = c.ログイン?.urls ?? {};
    // 雛形 lib/準備の確かめ.e2e.ts の群と同じ選び方で、確かめるパスを決めるため
    const want = [...new Set([...(c.画面?.screens ?? []).map((s) => s.url), urls.loginUrl?.value, urls.homeUrl?.value])]
      // 値の入る区切り(/:名前)を持つ URL は、雛形の群が開かないので外すため
      .filter((u) => typeof u === 'string' && u !== 'なし' && !/\/:[^/]/u.test(u));
    const mine = results([report]).filter((x) => x.kind === 'test' && x.titlePath[0] === PATHS_GROUP);
    for (const p of want) {
      const t = mine.find((x) => x.titlePath[x.titlePath.length - 1] === `${p} を開ける`);
      if (!t) fail(`${p}: 群「${PATHS_GROUP}」に、テスト「${p} を開ける」がない`);
      else if (t.status !== 'passed') fail(`${p}: テスト「${p} を開ける」が ${t.status}(アプリがこのパスで開けない)`);
    }
  },
  teardown: common.teardown,
  info: common.info,
  parts: common.parts,
};

if (!COMMANDS[cmd]) usage(`確かめの名前「${cmd}」がない`, `確かめの名前を ${Object.keys(COMMANDS).join('、')} のどれかにして実行し直す`);
// 確かめの名前ごとの直し方。失敗の最後の行に出し、直す箇所は、その上の行が挙げる
const FIX = {
  ...COMMON_FIX,
  urls: '上の行が挙げたファイルの URL を開く呼び出しを、cases/<工程>/ と試しのファイルは前提条件の「画面:」の URL だけを開き、lib/ は auth.setup だけが準備情報の ログイン.urls の URL を開く形に直す',
  paths: '上の行が挙げたパスを、アプリの設定で公開パスの頭を確かめて、info/準備情報.json の 画面.facts の行「公開パスの頭」と、画面.screens の url か ログイン.urls の 2 つの URL を、頭を含めた実際に開ける形に直し、npm run prep:check -- lib/ を実行し直す',
};
await COMMANDS[cmd]();
// 失敗の文は標準エラーに、注記と合格の行は標準出力に出すため
for (const e of errors) console.error(e);
for (const n of notes) console.log(n);
if (errors.length > 0) console.error(`問題あり: ${cmd} ${errors.length} 件。直し方: ${FIX[cmd] ?? '上の行が挙げた箇所を直す'}`);
else console.log(`問題なし: ${cmd}`);
process.exit(errors.length > 0 ? 1 : 0);
