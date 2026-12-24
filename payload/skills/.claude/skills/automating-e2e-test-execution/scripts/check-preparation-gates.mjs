#!/usr/bin/env node
// 目的: 準備の検査 11 個を実行して、テストの準備を確かめ、「A か B」の呼び名の役割と、当たる利用者のいない呼び名の行を出す(step 2-10)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: package.json、package-lock.json、e2e.config.ts、info/準備情報.json、lib/、cases/<工程>/ の計画と突き合わせとテストケースの場所.json が指す元のテストケースの JSON、work/results/ の setup と prep と try の report.json と counts.json、secrets/users.env と secrets/generated.env(値は出さない)
// 書くもの: work/results/setup/ と work/results/prep/(npm run の実行の結果)。標準出力に、準備の検査ごとの違反の行と「準備の検査 <名前>: 終了コード <値>」の行と、「呼び名の役割: …」「当たる利用者のいない呼び名の行: …」の行を出す。秘密の値と npm の出力は出さない
// 終了コード: 準備の検査がすべて合格のときは、準備情報.json の データ.counting.dbFile があるファイルを指すなら 0、dbFile がファイルを指さない(「なし」を含む)なら 5(当たる利用者のいない呼び名の行の件数は、終了コードを変えない)。1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない(counts.json がないときは 1)。1 と 2 のときは、標準エラーに、中止の表示に写す「理由: <不合格の準備の検査の名前の一覧を持つ起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// 準備の検査は、setting-up-e2e-test-data の準備の検査 11 個と同じ確かめを、check-preparation-gates.mjs で実行し直す(準備の検査 1 は、`node_modules` が環境の node_modules へのリンクで `package-lock.json` がないときは、リンク先の `node_modules/<名前>/package.json` の版を `package.json` の版と比べ、準備の検査 5 は空でない消し方と、準備情報.json を読む setting-up-e2e-test-data の確かめ counts(`counts <counts.json> <report.json> <準備情報.json>`)と同じ確かめ(check-e2e-setup.mjs の関数 checkCounts の写し)で、`work/results/try/counts.json` の、`work/results/try/report.json` の実行の中の時刻、表の一覧、0 以上の整数の件数と、準備情報.json の `データ.counting.listQuery`(表の一覧を取る問い合わせ)が counts.json の listQuery と同じで `lib/` のコードの中にあり表の名前を書き並べないことと、`データ.counting.dbFile`(DB のファイル)がファイルを指すときはそのファイルから node:sqlite で読んだ表の一覧が tables と同じことと、`データ.cleanupRows`(数える前に消す行。欄 name が表)の表が tables にあり counts.json の removed がその表だけを 0 以上の整数で持つことを見て、群「[準備] <工程>-<ID>」を当たる利用者のいない呼び名の行の ID では求めず、準備の検査 6 は表「テストケースの修正の提案」と、setting-up-e2e-test-data の確かめ undecided(仮-番号の行と、画面の URL を決めていない行(仮-番号の画面と、括弧のない画面)が、種類「値を決めていない」と根拠の合う提案の行を持つ)、準備の検査 7 は「合わない」の行の提案、準備の検査 8 は、元のテストケースの JSON の前提条件(形に合う行)から作った「データ:」の文(括弧と鉤括弧の外の「。」で分けた文)ごとの ID と、準備情報.json の `データ.requiredData` の欄 caseIds が同じことと、準備情報.json の `アカウント` が、`usersFile`(字のまま `e2e/secrets/users.env`)と `addMethod`(「e2e の seed で追加する」「サービスが起動のときに」「テストの中で作る」「追加できない: <理由>」のどれかで始まる文)を持ち、前の形の欄(`passwordFile`、`accounts`、`usages`)を持たないことと、`e2e.config.ts` があり、`import { credentialsFromSecrets } from './lib/users.mjs'` と `credentials: credentialsFromSecrets()` を持ち、`process.loadEnvFile` を呼ばないことと、形に合わない行が提案の表に同じ ID の行を持つことと、`secrets/` の 2 つのファイルの利用者ごとに(`アカウント.addMethod` が「テストの中で作る」で始まるときは、テストの中で作る `generated.env` の利用者を除く)、題名「<名前> でログインする」のテストが合格したことと、`データ.requiredData` の欄 status が「できている」で、その根拠のテスト(群「[準備] <工程>-<ID>」)が合格したこと(当たる利用者のいない呼び名の行の ID だけを持つ `データ.requiredData` の行は、状態と根拠のテストを求めない)、準備の検査 9 は、setting-up-e2e-test-data の確かめ secrets と passwords に当たる確かめで、`secrets/users.env` と `secrets/generated.env`(node:util の parseEnv で読む。ないファイルは利用者のいないファイルとし、読めないときは準備の検査 9 を終了コード 2 にする)が、利用者ごとに `E2E_USER_<名前>_ID`、`_ROLE`、`_PASSWORD` の 3 行を空でない値で持ち、同じ `<名前>` が 2 つのファイルの両方になく、パスワードが 6 字以上で、`generated.env` の利用者は `<名前>` が `E2E_` で、ID が `e2e-` で始まることと、利用者の `_ID` と `_PASSWORD` の 6 文字以上の値が、元のテストケースの JSON のほかの、`info/`、`lib/`、`cases/`、`reports/`、`e2e.config.ts`、`work/.e2e/try-files/` のファイルにないこと(元のテストケースの JSON は実のパスで比べて探す先から外す。元のテストケースの JSON が字のまま書いたパスワードも、突き合わせのようなほかのファイルに写っていれば違反にする)と、e2e のフォルダが git のリポジトリの中にあるときは、git の除外が `secrets/` のファイルに効いていることと、パスワードの値が利用者の名前、呼び名、テストの題名、準備情報の字に含まれないことを、値も当たった字も出さずに(ファイルの名前と種類の数と、利用者の `<名前>` と、準備情報の欄の道筋か、テストのファイルと行だけを出して)見て、準備の検査 11 は、テストのファイルごとに、その行の前提条件の「画面:」の括弧の中の URL だけを開き(括弧の中が仮-番号の行と、括弧のない画面の行は、どの URL も開かず)、`lib/auth.setup.e2e.ts` は準備情報.json の `ログイン.urls.loginUrl`(ログインの画面の URL)と `ログイン.urls.homeUrl`(ログインのあとの最初の画面の URL)だけを開き、共有の部品とほかの部品は URL を開かず、`cases/<工程>/`、`lib/`、`work/.e2e/try-files/` の外の部品と、e2e のフォルダの直下のファイル(`e2e.config.ts` の型の `import type` を除く)と、node: の組み込みと `e2e` と `@e2e-dev/web` のほかのパッケージを読まないことと、準備情報.json が `ログイン.urls.loginUrl` と `ログイン.urls.homeUrl` を持つことを見る)。
// 準備の検査 6 は、承認を使う人がこのスキルの対話で答え(approve-proposals.mjs が突き合わせ.json の欄「承認」に書き)、このスキルが追加した提案の承認は「未承認」なので、承認の値が「未承認」か「しない」であることだけを見て(「する」は違反)、setting-up-e2e-test-data の確かめ proposals(承認が空か、前の突き合わせの写しと同じ)は実行しない。
// スクリプトは、元のテストケースの JSON を、場所のファイル `cases/<工程>/テストケースの場所.json` の欄「テストケースの JSON」のパスで読む。
// スクリプトは、準備の検査のあとに、「A か B」の呼び名(`_ROLE` が呼び名と同じ利用者がなく、括弧と鉤括弧の外の「か」で分けた役割の利用者がいる呼び名)ごとの行「呼び名の役割: <呼び名>: <役割>、<役割>」と、当たる利用者のいない呼び名の行の ID ごとの行「当たる利用者のいない呼び名の行: <ID>: <呼び名>」を出す(利用者の ID とパスワードは出さない)。
// スクリプトは、準備の検査が読む実行の結果のファイル(`work/results/setup/report.json`、`work/results/prep/report.json`、`work/results/try/report.json`)がないときは、その準備の検査を終了コード 2 にし、ないファイルの名前と、それを作る setting-up-e2e-test-data の step(`secrets/generated.env` もないときは、generated.env を書くことも)を、出力の 1 行目の理由に出す。
// ── 確かめる中身の終わり ──
// 準備の検査ごとに、違反の行と「準備の検査 <名前>: 終了コード <値>」の行を出す。秘密の値と npm の出力は出さない。
// 準備の検査 5 と 8 は、secrets/ の 2 つのファイルに当たる利用者(_ROLE が呼び名と同じ利用者)のいない呼び名を持つ行の、群と状態を求めない。
// 準備の検査のあとに、「A か B」の呼び名ごとに「呼び名の役割: <呼び名>: <役割>、<役割>」の行と、当たる利用者のいない呼び名の行の ID ごとに
// 「当たる利用者のいない呼び名の行: <ID>: <呼び名>」の行と、行「保留にする理由: <ID>: 呼び名の対応が無い。…」(info/利用者の呼び名.json の欄「対応」に足す行の形を持つ)を出す。この行は、step 3-1 が保留にした行を決める材料とする。利用者の ID とパスワードは出さない。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { e2ePath, withPublicPrefix, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, caseTable, planTable, matchTables, planFile, matchFile, placeFile, startOf as startOfShared, readJson as readJsonShared, heldMap, rolesForName, loadRoleMap, roleMapLine, NO_ROLE_MAP_REASON, rowsOf, screenUrlMap, middleUrlsOf } from './test-cases.mjs';

const [stage] = process.argv.slice(2);
// 中止するときに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を標準エラーに出して終える。
const NEXT = 'setting-up-e2e-test-data で、理由が挙げた step からテスト準備をしてから、もう一度依頼する。';
const abort = (code, reason, next) => { console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`); process.exit(code); };
if (!stage) {
  console.log('呼び出しの誤り: check-preparation-gates.mjs <工程>');
  // 準備の検査を 1 つも実行していないので、不合格の準備の検査の名前の一覧の代わりに、実行できないことを理由にする。
  abort(2, '準備の検査を実行できない(呼び出しの誤り: check-preparation-gates.mjs <工程>)。', NEXT);
}
// 工程ごとのファイルは cases/<工程>/ に置く。元のテストケースの JSON のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.json の欄「テストケースの JSON」)とする。元のテストケースの JSON は読むだけで、書き換えない。
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のパスの末尾の / を外し、下のファイルの名前を / でつなげるようにする。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const PLACE = placeFile('.', stage);
// テストケースの場所.json の欄「テストケースの JSON」を元のテストケースの JSON のパスとし、場所のファイルがないときは場所のファイルのパスのままにして、読めない誤りにそのパスを出す。
let MD = PLACE;
try { MD = caseJsonPath('.', stage); } catch { MD = PLACE; }
const PLAN = planFile('.', stage);
const MATCH = matchFile('.', stage);
const INFO = e2ePath('.', 'info/準備情報.json');
const PROPOSAL = 'テストケースの修正の提案';
const RESULTS = e2ePath('.', 'work/results/**');
const COUNTS = path.join(RESULTS, 'try', 'counts.json');
const TRY_REPORT = path.join(RESULTS, 'try', 'report.json');
const SETUP_REPORT = path.join(RESULTS, 'setup', 'report.json');
const PREP_REPORT = path.join(RESULTS, 'prep', 'report.json');
const AUTH_SETUP = e2ePath('.', 'lib/auth.setup.e2e.ts');
const USERS_MJS = e2ePath('.', 'lib/users.mjs');
class Unreadable extends Error {}
let errors = [];
const fail = (m) => errors.push(m);
// 表の一覧を取り直さなかった理由のような、違反にしない知らせ。終わりにまとめて出す。
const notes = [];
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new Unreadable(`読めない: ${p}(${e.code})`); } };
const readJson = (p) => { const s = read(p); try { return JSON.parse(s); } catch { throw new Unreadable(`JSON の形でない: ${p}`); } };
const list = (d) => { try { return fs.readdirSync(d); } catch (e) { throw new Unreadable(`読めない: ${d}(${e.code})`); } };
// 依存の部品と npm の写しと git の中身と、ログインの状態を持つ sessions は、秘密の値を探す範囲から外すために飛ばす。
const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// フォルダの下のファイルを集める。skip が null のときは、どのフォルダも飛ばさない。
function walk(roots, skip = SKIP) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!skip || !skip.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    // 10 MB より小さいファイルだけを集め、大きなファイルを読んで遅くならないようにする。
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// 表の形の値({ head, cols, rows })を返す。MD は元のテストケースの JSON、PLAN は テストデータの計画.json、MATCH は 突き合わせ.json(見出し PROPOSAL は欄「テストケースの修正の提案」、ほかは行の表)から作る。
// 読めない JSON と、スキーマの形を満たさないテストケースの JSON は、読めない誤りにする。
function table(file, heading) {
  try {
    if (file === MD) {
      const { obj, errors } = loadCaseFile(MD);
      if (errors.length > 0) throw new Unreadable(`${MD} がスキーマの形を満たさない(${errors[0]})`);
      return caseTable(obj);
    }
    if (file === PLAN) return planTable('.', stage);
    if (file === MATCH) return matchTables('.', stage)[heading === PROPOSAL ? 1 : 0];
  } catch (e) {
    if (e instanceof Unreadable) throw e;
    throw new Unreadable(e.message);
  }
  throw new Unreadable(`読めない: ${file}`);
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(見出し「${t.head || '(最初の表)'}」の表)`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
const results = (files) => files.flatMap((f) => (readJson(f).run?.results ?? []).filter((x) => x.selected));

// テストケースの JSON の前提条件から、呼び名ごとの ID と、「データ:」の文(dataSentences で分けた文。末尾の「。」を除く)ごとの ID を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけを使い、形に合わない行の ID は loose に入れる。
function needsOf() { return needsFrom(table(MD, '-')); }
function needsFrom(t) {
  const ic = col(t, 'ID');
  const pc = col(t, '前提条件');
  const who = new Map();
  const data = new Map();
  const loose = [];
  const add = (m, k, id) => m.set(k, [...new Set([...(m.get(k) ?? []), id])]);
  if (ic < 0 || pc < 0) return { who, data, loose, formed: 0 };
  let formed = 0;
  for (const r of t.rows) {
    const pre = r[pc] ?? '';
    // 前提条件が「だれ: …。画面: …。データ: …。」の形の行だけを調べ、形の違う行を控えるため
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)) { loose.push(r[ic]); continue; }
    formed++;
    for (const n of whoNames(pre)) add(who, n, r[ic]);
    for (const d of dataSentences(pre)) add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
}
// 要るデータの行から、ほかの工程の行を除いて返す。準備情報はアプリに 1 つで、先に準備した工程の行もデータ.requiredData に残るため。
// ほかの工程の行は、cases/<ほかの工程>/テストケースの場所.json が指すテストケースの JSON の前提条件から作った、文と ID の組に合い、いまの工程の組に合わない行とする。
// どの工程の組にも合わない行は残し、needs の違反にする。ほかの工程の JSON を読めないときも、その工程の行を残す。
const sameFile = (a, b) => { const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }; return real(a) === real(b); };
// ID の重なりと並びによらず、同じ名前と ID の組を同じキーにするため
const needKey = (name, ids) => JSON.stringify([name, [...new Set(ids)].sort()]);
function stageRows(rows, own, casesFile) {
  const keys = (data) => [...data].map(([name, ids]) => needKey(name, ids));
  const mine = new Set(keys(own));
  const others = new Set();
  for (const d of fs.existsSync('cases') ? fs.readdirSync('cases') : []) {
    try {
      const file = JSON.parse(fs.readFileSync(path.join('cases', d, 'テストケースの場所.json'), 'utf8'))['テストケースの JSON'].trim();
      if (!sameFile(file, casesFile)) keys(needsFrom(caseTable(JSON.parse(fs.readFileSync(file, 'utf8')))).data).forEach((k) => others.add(k));
    } catch { /* 場所のファイルか JSON を読めない工程は、行を見分けられないので飛ばす */ }
  }
  return rows.filter((r) => { const k = needKey(r?.name, Array.isArray(r?.caseIds) ? r.caseIds : []); return mine.has(k) || !others.has(k); });
}

// 前提条件の「データ:」のあとの字を、括弧(半角と全角)と鉤括弧の外の「。」で文に分け、末尾の「。」を除いた文の配列を返す(「なし」と空の文を除く)。
// setting-up-e2e-test-data の check-e2e-setup.mjs の dataSentences と同じ分け方(準備情報の データ.requiredData は、文ごとに 1 行を持つ)。
function dataSentences(pre) {
  const out = [''];
  let depth = 0;
  // 前提条件の「データ: 」より後ろを取り出し、1 字ずつ文に分けるため
  for (const c of pre.match(/データ: (.+)$/u)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '。' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'なし');
}

// 表が 1 行以上を持ち(allowEmpty のときは 0 行でもよい)、基準の表の値が 1 行ずつあり、列の値が正規表現に合う。
function checkTable(t, label, keys, conds, allowEmpty = false) {
  if (t.rows.length === 0 && !allowEmpty) fail(`${label} の表が 0 行`);
  if (keys) {
    const [name, base, baseCol] = keys;
    const want = values(base, baseCol);
    const got = values(t, name);
    for (const v of want) { const n = got.filter((x) => x === v).length; if (n !== 1) fail(`${label}: ${v} の行が ${n} 行ある(1 行のはず)`); }
    for (const v of new Set(got)) if (!want.includes(v)) fail(`${label}: ${v} が基準の表にない行`);
  }
  for (const [name, re] of Object.entries(conds)) {
    const c = col(t, name);
    // 列の値が、引数の条件の正規表現に合うかを確かめるため
    if (c >= 0) t.rows.forEach((r) => { if (!new RegExp(re, 'u').test(r[c] ?? '')) fail(`${label}: ${r[0]}: 列「${name}」が /${re}/ に合わない`); });
  }
}

// ── URL を開く呼び出しの確かめ。setting-up-e2e-test-data の check-e2e-setup.mjs の CODE_EXT から checkOpenUrls までの写し。──
// 読むファイルの拡張子と、読むフォルダ(この中は node_modules と sessions も読む)。
// .ts のほかの .mts、.js のような部品からの呼び出しも見るため
const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;
// 読むフォルダは、assets/e2e-layout.json の定義の置き場から作り、末尾の / を外す。cases は、工程のフォルダの 1 つ上のフォルダとする。
const URL_ROOTS = [e2ePath('.', 'lib/'), path.dirname(e2ePath('.', 'cases/<工程>/', { 工程: '工程' })), e2ePath('.', 'work/.e2e/try-files/**')].map((p) => p.replace(/\/$/, ''));
// 画面の操作の受け手の名前(e2e の fixture の名前と、ブラウザの大域の名前)と、location を持つ大域の名前。
const SCREEN = ['app', 'page', 'window', 'location'];
const GLOBALS = ['window', 'document', 'globalThis', 'self'];
// 読んでよいパッケージ(node の組み込みと、e2e と、そのエンジン)。
// 確かめられない node_modules の部品から画面を開く抜け道をふさぐため
const PACKAGES = /^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))/;

// コメントを空白に置き換える。strings が true のときは、文字列と正規表現のリテラルの中身も空白にする。テンプレートの文字列の ${…} の中はコードとして残す。
// 字の位置と行の番号が変わらないように、改行を残す。
function blankCode(s, strings = false) {
  let out = '';
  let q = '';
  let cls = false;
  let prev = '';
  let word = '';
  const outer = [];
  let depth = 0;
  const REGEX_BEFORE = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', 'return']);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') { out += strings ? ' '.repeat(Math.min(2, s.length - i)) : c + (s[i + 1] ?? ''); i++; continue; }
      if (q === '`' && c === '$' && s[i + 1] === '{') { out += '${'; i++; outer.push(depth); depth = 0; q = ''; prev = '{'; continue; }
      if (q === '/' && c === '[') cls = true;
      else if (q === '/' && c === ']') cls = false;
      else if ((q === '/' && c === '/' && !cls) || (q !== '/' && c === q) || (q === '/' && c === '\n')) { q = ''; out += c; prev = ')'; continue; }
      out += strings && c !== '\n' ? ' ' : c;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { q = c; out += c; word = ''; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') { out += ' '; i++; } i--; continue; }
    if (c === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      const j = e < 0 ? s.length : e + 2;
      // 改行のほかの字を空白にして、行の番号を変えずにコメントを消すため
      out += s.slice(i, j).replace(/[^\n]/g, ' ');
      i = j - 1;
      continue;
    }
    if (c === '/' && REGEX_BEFORE.has(prev)) { q = '/'; cls = false; out += c; word = ''; continue; }
    if (c === '{') depth++;
    if (c === '}') {
      if (depth === 0 && outer.length > 0) { depth = outer.pop(); q = '`'; out += c; continue; }
      depth--;
    }
    out += c;
    // 直前の字か語を覚えて、行の頭と return のあとと記号のあとの / を正規表現の始まりと見るため
    if (c === '\n') { prev = ''; word = ''; } else if (/[\w$]/.test(c)) { word += c; prev = word; } else if (!/\s/.test(c)) { prev = c; word = ''; } else word = '';
  }
  return out;
}

// 呼び出しの括弧の中(開き括弧の位置から、対応する閉じ括弧まで)を、文字列の中身を空白にした字で数えて返す。
function argsSpan(bare, open) {
  let d = 0;
  for (let k = open; k < bare.length; k++) {
    if (bare[k] === '(') d++;
    else if (bare[k] === ')' && --d === 0) return [open, k + 1];
  }
  return [open, bare.length];
}

// 位置 end(. か [ の位置)の前の、. でつないだ名前の列を返す(例: window.location の [ 'window', 'location' ])。
// 前が ) か ] のとき(呼び出しの結果を受け手にする形)は null を返す。前に名前がないときは空の配列を返す。
function chainBefore(s, end) {
  const names = [];
  let k = end;
  for (;;) {
    // . の前後の空白を許すため
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] === '?') k--;
    // 呼び出しの結果を受け手にする形を、名前で見分けられない受け手として返すため
    if (names.length === 0 && /[)\]]/.test(s[k - 1] ?? '')) return null;
    // 位置の前の名前を取り出して、受け手の名前を知るため
    const m = s.slice(0, k).match(/[A-Za-z_$][\w$]*$/);
    if (!m) return names;
    names.unshift(m[0]);
    k -= m[0].length;
    // . の前の空白を許すため
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] !== '.' || s[k - 2] === '.') return names;
    k--;
  }
}

// ファイルの中で画面の操作の受け手を指す名前の集まりを返す。SCREEN の名前と、画面の受け手から分割代入か代入で受けた名前と、
// 分割代入で fixture の app か page を別の名前で受けた名前(({ app: ui }) の ui)を入れ、リテラル(文字列、数、テンプレート、配列、オブジェクト、true、false、null)で宣言した SCREEN の名前(const location = '受付')を外す。
function screenNames(s) {
  const names = new Set(SCREEN);
  const decls = [];
  // 受け手を別の名前で受けた形(const ui = app)と、受け手の名前を別の値で宣言した形(const location = '受付')を見つけるため
  for (const m of s.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?([^;\n]*)/g)) decls.push({ name: m[1], init: m[2] });
  const destr = [];
  // const { open } = app と、引数の分割の ({ app: ui }) を見つけるため
  for (const m of s.matchAll(/\{([^{}]*)\}\s*(=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)?|\)\s*=>|\)\s*\{|,)/g)) destr.push({ body: m[1], src: m[3] ?? '' });
  // 式の頭の名前が受け手の名前で、関数の呼び出しでないときだけ、受け手から受けた値とするため
  const fromScreen = (expr) => { const root = expr.match(/^\s*([A-Za-z_$][\w$]*)/)?.[1]; return Boolean(root) && names.has(root) && !/^\s*[A-Za-z_$][\w$]*\s*\(/.test(expr); };
  for (let pass = 0; pass < 3; pass++) {
    for (const d of decls) {
      if (fromScreen(d.init)) names.add(d.name);
      // const location = '受付' の location を画面の location と見ず、const page = await context.newPage() の page を受け手のままにするため
      else if (SCREEN.includes(d.name) && /^\s*(['"`\d[{]|true\b|false\b|null\b)/.test(d.init)) names.delete(d.name);
    }
    for (const d of destr) {
      for (const part of d.body.split(',')) {
        // 分割代入の項目のキーと、: のあとの名前を取り出して、受けた名前を知るため
        const m = part.trim().match(/^([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*))?/);
        if (!m) continue;
        if ((d.src && fromScreen(d.src)) || ['app', 'page'].includes(m[1])) names.add(m[2] ?? m[1]);
      }
    }
  }
  return names;
}

// 名前の列(chainBefore の値)が、画面の操作の受け手かを見る。null(呼び出しの結果を受け手にする形)は、受け手を決められないので画面の受け手とする。
function isScreen(chain, names) {
  if (chain === null) return true;
  if (chain.length === 0) return false;
  return names.has(chain[0]) || chain.slice(1).some((n) => n === 'app' || n === 'page');
}

// 画面を開く呼び出しを集める。拾う形: 受け手が画面の操作の受け手(isScreen)の .open、.goto、.navigate、.visit と、その名前の 1 つの文字列のリテラルの添字([ 'open' ])の呼び出しと、
// 画面の受け手から受けた名前の open( と goto( と、location.assign(、location.replace((location は、前に名前がないか、画面の受け手か GLOBALS の名前のあと)。
// 違反として拾う形: 画面の受け手の open、goto ほかの呼び出しでない参照、分割代入で画面の受け手から open、goto、location を受ける形、
// 画面の受け手の、添字が 1 つの文字列のリテラルでない呼び出し、history.pushState(、history.replaceState(、location を左辺に持つ代入(宣言を除く)、.setContent(、.route(、
// 文字列のリテラルの中に location か goto( か open( を持つ evaluate( と addInitScript(。コメントと、文字列と正規表現のリテラルの中は拾わない。
// 戻り値: { at, line, url, raw } の配列。url は、第 1 引数が文字列のリテラルだけで(末尾のカンマと、頭の process.env.<名前> + と ${process.env.<名前>} は許す)、
// ${…} の中に引用符と ? と # と & を持たないときだけ、${…} を \u0000 に置き換えた字を持つ。それ以外は null。
function findOpenCalls(text) {
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const lines = text.split('\n');
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const lineText = (i) => lines[lineOf(i) - 1].trim();
  const out = [];
  const bad = (i, raw) => out.push({ at: i, line: lineOf(i), url: null, raw });
  const code = (i) => bare[i] === s[i];
  const names = screenNames(s);
  const locScreen = (i) => { const c = chainBefore(s, i); return c !== null && (c.length === 0 ? names.has('location') : names.has(c[0]) || GLOBALS.includes(c[0])); };
  const N = 'open|goto|navigate|visit';
  // .open、.goto、.navigate、.visit と、その名前の 1 つの文字列の添字と、前に . のない open と goto と、location.assign と location.replace を拾い、受け手で選ぶため
  const re = new RegExp(`\\.\\s*(?:${N})(?![\\w$])|\\[\\s*(['"\`])(?:${N})\\1\\s*\\]|(?<![.\\w$])(?:open|goto)(?![\\w$])|\\blocation\\s*\\.\\s*(?:assign|replace)(?![\\w$])`, 'g');
  // URL の頭の process.env.<名前> + を外したパスで照らすため
  const ENV = /^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*/;
  let m;
  while ((m = re.exec(s))) {
    if (!code(m.index)) continue;
    const head = m[0][0];
    if (head === '.' || head === '[') { if (!isScreen(chainBefore(s, m.index), names)) continue; }
    // データの項目の location の replace を違反にしないため
    else if (/^location/.test(m[0])) { if (!locScreen(m.index)) continue; }
    else if (!names.has(m[0])) continue;
    let at = m.index + m[0].length;
    // 括弧と引数の前の空白を許すため
    const skip = () => { while (/\s/.test(s[at] ?? '')) at++; };
    skip();
    // オブジェクトのキーの open と goto を呼び出しと見ないため
    if (/^(open|goto)$/.test(m[0]) && /^\??\s*:(?!:)/.test(s.slice(at))) continue;
    if (s[at] !== '(') { bad(m.index, lineText(m.index)); continue; }
    at++;
    skip();
    const env = s.slice(at).match(ENV);
    if (env) at += env[0].length;
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    // テンプレートの文字列の頭の ${process.env.<名前>} を外したパスで照らすため
    const lit = end < 0 ? '' : s.slice(at + 1, end).replace(/^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}/, '');
    // 値の入る区切りに、引用符や ? や # や & で式を入れていないかを見るため
    const holes = q === '`' ? [...lit.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : [];
    // 第 2 引数と、式を続けた URL を違反にし、複数行の呼び出しの末尾のカンマを許すため
    if (end < 0 || !/^\s*,?\s*\)/.test(s.slice(end + 1)) || holes.some((h) => /['"`?#&]/.test(h))) { bad(m.index, s.slice(at).split('\n')[0].replace(/\)\s*;?\s*$/, '').trim()); continue; }
    // ${…} を \u0000 に置き換えて、値の入る区切りを型の :<名前> に当てるため
    out.push({ at: m.index, line: lineOf(m.index), url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  // 組み立てた添字で画面を開く呼び出し(app[m]( の形)を見つけるため
  for (const x of s.matchAll(/\[([^\]\n]*)\]\s*\(/g)) {
    // 文字列の中の字と、上の正規表現で拾った 1 つの文字列の添字を数えないため
    if (!code(x.index) || /^\s*(['"`])[^'"`]*\1\s*$/.test(bare.slice(x.index + 1, x.index + 1 + x[1].length))) continue;
    if (isScreen(chainBefore(s, x.index), names)) bad(x.index, lineText(x.index));
  }
  // location の値を変えて画面を移す形を見つけるため
  for (const x of s.matchAll(/\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    // 宣言(const location =)を除き、ローカルの変数の location への代入を違反にしないため
    if (code(x.index) && !/\b(?:const|let|var)\s+$/.test(s.slice(0, x.index)) && locScreen(x.index)) bad(x.index, lineText(x.index));
  }
  // 添字で location を変える形(window['location'] =)を見つけるため
  for (const x of s.matchAll(/\[\s*(['"`])location\1\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    const c = chainBefore(s, x.index);
    if (code(x.index) && (c === null || names.has(c[0]) || GLOBALS.includes(c[0]))) bad(x.index, lineText(x.index));
  }
  // 履歴と画面の中身と通信を差し替えて画面を移す形を見つけるため
  for (const r of [/\bhistory\s*\.\s*(?:pushState|replaceState)\s*\(/g, /\.\s*(?:setContent|route)\s*\(/g]) {
    for (const x of s.matchAll(r)) if (code(x.index)) bad(x.index, lineText(x.index));
  }
  // ブラウザの中で動かす字で画面を動かす呼び出しを見つけるため
  for (const x of s.matchAll(/\b(?:evaluate|addInitScript)\s*\(/g)) {
    if (!code(x.index)) continue;
    const [a, b] = argsSpan(bare, x.index + x[0].length - 1);
    const inStrings = [...s.slice(a, b)].map((ch, k) => (bare[a + k] === ch ? ' ' : ch)).join('');
    // 渡す文字列の中に location か goto( か open( を持つ呼び出しを、字で画面を動かす呼び出しとして見つけるため
    if (/location|goto\s*\(|open\s*\(/.test(inStrings)) bad(x.index, lineText(x.index));
  }
  // open、goto、location を受ける分割代入を見つけるため
  for (const x of s.matchAll(/\{([^{}]*)\}\s*=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)/g)) {
    // 文字列の外で open か goto か location の名前を持たない組を飛ばし、分割代入でない組を見ないため
    if (!code(x.index) || !/(?<![.\w$])(?:open|goto|location)(?![\w$])/.test(bare.slice(x.index, x.index + x[0].length))) continue;
    if (isScreen(x[2].split('.').map((n) => n.trim()), names)) bad(x.index, lineText(x.index));
  }
  const seen = new Set();
  // 2 つの書き方に当たった同じ位置の呼び出しを除き、違反の行をファイルの上から順に 1 回ずつ出すため
  return out.sort((a, b) => a.at - b.at).filter((c) => (seen.has(`${c.at}`) ? false : seen.add(`${c.at}`)));
}

// ファイルが読む部品のパスを集める。型だけの import と export(import type、export type)は集めない。
// 戻り値: { at, line, spec } の配列。spec は、文字列のリテラルでないときと、createRequire の呼び出しのときは null。
function findImports(text) {
  const s = blankCode(text);
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const out = [];
  // import と export の from、副作用だけの import、import( と require(、createRequire( の、読む部品のすべての書き方を拾うため
  const re = /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]*)\1|\bimport\s*(['"])([^'"\n]*)\3|\b(?:import|require)\s*\(\s*(?:(['"])([^'"\n]*)\5\s*,?\s*\)|(?!['"]))|\bcreateRequire\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    // 型だけの import と export は部品のコードを動かさないので、飛ばすため
    if (/^(?:import|export)\s+type\b/.test(m[0])) continue;
    out.push({ at: m.index, line: lineOf(m.index), spec: m[0].startsWith('createRequire') ? null : m[2] ?? m[4] ?? m[6] ?? null });
  }
  return out;
}

// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  // テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」。行がないか「なし」のときは付けない)
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head : 'なし' };
}

// URL の origin(小文字)を返す。origin を持たないときは空の字。
// 開く URL の origin を、型の origin と比べるため
const originOf = (u) => u.trim().match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i)?.[0]?.toLowerCase() ?? '';

// URL の origin を外し、# と ? で分け、クエリの「キー=値」をキーの順に並べた字にする。
function normalizeUrl(u) {
  const bare = u.trim().slice(originOf(u).length) || '/';
  const [base, ...hash] = bare.split('#');
  const [p, ...q] = base.split('?');
  const key = (x) => x.split('=')[0];
  // 並びの順だけが違うクエリを同じと見るため
  const query = q.join('?').split('&').filter(Boolean).sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0)).join('&');
  return p + (query ? `?${query}` : '') + (hash.length > 0 ? `#${hash.join('#')}` : '');
}

// 型(値の入る区切りを :<名前> で書いた URL)に、開く URL(${…} を \u0000 にした字)が当たるかを見る。
// クエリも比べる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない。
function urlMatches(pattern, url) {
  if (originOf(url) && originOf(url) !== originOf(pattern)) return false;
  // URL の文字をそのまま照らすため
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 型の :<名前> を、/ ? # & = を含まない 1 つ以上の文字に当て、値の入るパスの区切りとクエリの値を当てるため
  const re = normalizeUrl(pattern).split(/(:[A-Za-z_][A-Za-z0-9_]*)/).map((x, i) => (i % 2 ? '[^/?#&=]+' : esc(x))).join('');
  // クエリまで同じ URL だけを合格にするため
  return new RegExp(`^${re}$`, 'u').test(normalizeUrl(url));
}

// 前提条件の「だれ:」の語を、括弧(半角と全角)と鉤括弧の外の「、」で分け、空の語と「ログインしていない」を除いた呼び名の配列を返す。
// 括弧の中の「、」は、1 つの呼び名の説明の中の読点なので、呼び名を分けない。
function whoNames(pre) {
  const out = [''];
  let depth = 0;
  // 「だれ:」の語だけを 1 字ずつ見て、括弧の中かを見分けるため
  for (const c of pre.match(/だれ: ([^。]+)。/)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '、' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'ログインしていない');
}

// 行の始まりを、前提条件の「画面:」と、列「手順」と「準備」の字から決める。括弧の中の読点のあとの語は読まない。戻り値: { kind, urls }。
// url: 括弧の頭が / か origin 付きの URL の画面。urls はその URL。api: 「外部:」でない「なし(…)」(API だけの行)と、「画面:」のない行。urls は空。
// external: 「なし(外部: …)」で、手順の「」の中か、準備の「<名前>URL: <URL>。」に、/ か origin 付きの URL を持つ行。urls はその URL(テストケースが決めた URL)。
// undecided: 括弧の中が仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」。テストケースが始まりの URL を決めていないので、urls は空。
function startOf(pre, steps = '', prep = '') {
  return startOfShared(pre, steps, prep);
}

// テストケースの JSON の行から、ID ごとの開いてよい URL(startOf の urls)を作る。テストケースが始まりの URL を決めていない行は、
// どの URL も開かせない(その行は、表「テストケースの修正の提案」に回し、準備の検査 6 の undecided が確かめる)。戻り値: ID から URL の配列への Map。
function startUrls(cases, head = 'なし') {
  const urls = new Map();
  // テストのファイルは app.open に頭を付けた URL を渡すので、開いてよい URL も頭を付けた形にするため
  for (const { id, pre, steps, prep } of cases) urls.set(id, startOf(pre, steps, prep).urls.map((u) => withPublicPrefix(u, head)));
  return urls;
}

// テストのファイルと準備の部品の、画面を開く呼び出しと、読む部品のパスを確かめる。
// 引数: stage は工程の語。cases はテストケースの JSON の行の { id, pre, steps, prep }(列「前提条件」「手順」「準備」の字)。
// files は { path, text } の配列(path は e2e のフォルダからの / で区切ったパス。lib/auth.setup.e2e.ts も入れる)。
// login は loginUrlsFrom の値({ login, home })。roots は読むフォルダ(既定は URL_ROOTS)。
// ID の目印は、cases/<工程>/ の直下の <工程>-<ID>.e2e.* と 試し-<ID>.e2e.* と、work/.e2e/try-files/ の直下の持ち主の工程(tryFileOwner が決める)が stage の試しのファイルと、
// cases/<工程>/準備の確かめ.e2e.* の中の describe('[準備] <工程>-<ID>' の呼び出しの括弧の中だけとする。
// ID のある呼び出しは、その ID の「画面:」の URL 1 つと、clearState( か credentials.user( の呼び出しのあとのログインの画面だけを開いてよい。
// lib/auth.setup.e2e.ts は、準備情報のログインの画面と、ログインのあとの最初の画面だけを開いてよい。ほかの呼び出しは、すべて違反。違反は、ファイルの 1 行に 1 つだけ出す。
// 読む部品のパスは、相対のパス(roots の中のファイルで、テストのファイルでないもの)と、PACKAGES のパッケージだけを許す(e2e のフォルダの直下は、型だけの import で読む)。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」、読む部品の行、準備情報の欄の抜け)の配列。
function checkOpenUrls({ stage, cases, files, login, roots = URL_ROOTS, screens = new Map() }) {
  const urls = startUrls(cases, login.head);
  // 総合の手順の途中で開いてよい URL(middleUrlsOf が、工程と、手順の「」の画面の名前と、準備情報の画面ごとの URL の 3 つがそろうときだけ返す)。ID ごとに、手順の番号つきの URL の配列
  const middle = new Map(cases.map((c) => [c.id, middleUrlsOf(stage, c.stepList ?? [], screens, login.head)]));
  const out = [];
  for (const [k, v] of [['loginUrl', login.login], ['homeUrl', login.home]]) if (v === undefined) out.push(`準備情報.json に、ログイン.urls.${k} の値がない`);
  const loginUrl = login.login ?? null;
  // 工程と ID の字をそのまま照らすため
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = cases.map((c) => c.id);
  // 長い ID から並べ、短い ID が長い ID の頭に当たらないようにするため
  const alt = [...ids].sort((a, b) => b.length - a.length).map(esc).join('|');
  // テストのファイルの置き場を、assets/e2e-layout.json の定義から作り、末尾の / を外すため
  const caseDir = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
  // 置き場の定義から得たパスの末尾の / を外し、後ろに / を足してつなげるようにするため
  const tryDir = e2ePath('.', 'work/.e2e/try-files/**').replace(/\/$/, '');
  // テストのファイルの ID を、置き場と名前の両方で決めるため(ほかの置き場の同じ名前のファイルは、共有の部品とする)
  const byName = new RegExp(`^${esc(caseDir)}/(?:${esc(stage)}|試し)-(${alt})\\.e2e\\.[a-z]+$`, 'u');
  // try-files のファイルの ID は、持ち主の工程がこの工程のときだけ使うため
  const tryName = (f) => (path.posix.dirname(f.path) === tryDir && /^試し-.+\.e2e\.[a-z]+$/u.test(path.posix.basename(f.path)) ? path.posix.basename(f.path) : null);
  const tryId = (f) => { const o = tryName(f) ? tryFileOwner(tryName(f), f.text) : null; return o && o.stage === stage && ids.includes(o.id) ? o.id : undefined; };
  // ファイルの名前に ID を持たないファイルのうち、群ごとに ID を決めてよいファイルを限るため
  const prepFile = new RegExp(`^${esc(caseDir)}/準備の確かめ\\.e2e\\.[a-z]+$`, 'u');
  // 準備の確かめの群の ID を、群を作る呼び出しだけから決めるため(注記と文字列の中の字を目印にしない)
  const mark = new RegExp(`\\bdescribe\\s*\\(\\s*(['"\`])\\[準備\\] ${esc(stage)}-(${alt})\\1`, 'gu');
  const list = (us) => (us.length > 0 ? us.join('、') : 'なし');
  const inside = (p) => roots.some((r) => p === r || p.startsWith(`${r}/`));
  for (const f of files) {
    const s = blankCode(f.text);
    const bare = blankCode(f.text, true);
    const auth = f.path === e2ePath('.', 'lib/auth.setup.e2e.ts');
    if (tryName(f) && !tryFileOwner(tryName(f), f.text)) out.push(`${f.path}: ${TRY_UNKNOWN}`);
    const own = ids.length > 0 ? f.path.match(byName)?.[1] ?? tryId(f) : undefined;
    // 群を閉じたあとの最上段の呼び出しを、直前の群の ID のものとしないため
    const groups = !own && ids.length > 0 && prepFile.test(f.path) ? [...s.matchAll(mark)].map((m) => { const [a, b] = argsSpan(bare, s.indexOf('(', m.index)); return { a, b, id: m[2] }; }) : [];
    const said = new Set();
    for (const c of findOpenCalls(f.text)) {
      if (said.has(c.line)) continue;
      const id = own ?? groups.find((g) => g.a <= c.at && c.at < g.b)?.id;
      // 手順の注記(// <番号>. )のうち、呼び出しの行より上で一番近い注記の番号。その手順の中でだけ、途中の画面の URL を許す。
      const stepNo = (() => { const ls = f.text.split('\n'); for (let k = c.line - 1; k >= 0; k--) { const m = ls[k].match(/^\s*\/\/\s*(\d+)\.\s/); if (m) return Number(m[1]); } return null; })();
      const mid = id && stepNo !== null ? (middle.get(id) ?? []).filter((m) => m.no === stepNo).map((m) => m.url) : [];
      const allowed = auth ? [login.login, login.home].filter(Boolean) : id ? [...(urls.get(id) ?? []), ...mid] : [];
      // 状態を消してから入り直す行と、2 人目の利用者でログインする行に、ログインの画面を許すため
      const relogin = Boolean(id) && loginUrl !== null && /\b(clearState|credentials\s*\.\s*user)\s*\(/.test(bare.slice(0, c.at));
      if (c.url !== null && (allowed.some((p) => urlMatches(p, c.url)) || (relogin && urlMatches(loginUrl, c.url)))) continue;
      const note = auth ? `auth.setup が開いてよい URL: ${list(allowed)}` : id ? `${id} が開いてよい URL: ${list(allowed)}` : 'テストケースの ID を持たない部品は URL を開かない';
      out.push(`${f.path}:${c.line}: ${c.raw}(${note})`);
      said.add(c.line);
    }
    for (const x of findImports(f.text)) {
      const where = `${f.path}:${x.line}:`;
      if (x.spec === null) { const raw = s.slice(x.at).split('\n')[0].trim(); out.push(`${where} ${raw}(${raw.startsWith('createRequire') ? 'createRequire で部品を読まない' : '読む部品のパスが文字列のリテラルでない'})`); continue; }
      if (PACKAGES.test(x.spec)) continue;
      if (!x.spec.startsWith('.')) { out.push(`${where} import ${x.spec}(パッケージは node: と e2e と @e2e-dev/web だけを読み、ほかは ${roots.join('、')} の中の相対のパスで読む)`); continue; }
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), x.spec));
      if (!to.includes('/') && !to.startsWith('..')) out.push(`${where} import ${x.spec}(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)`);
      else if (!inside(to)) out.push(`${where} import ${x.spec}(${roots.join('、')} の外の部品を読まない)`);
      // テストのファイルを部品として読んで、目印の ID を借りる抜け道を見つけるため
      else if (/\.e2e(\.[a-z]+)?$/.test(to)) out.push(`${where} import ${x.spec}(テストのファイルを部品として読まない)`);
    }
  }
  return out;
}
// ── URL を開く呼び出しの確かめ、ここまで ──

// ── 値と画面の URL を決めていない行の確かめ。setting-up-e2e-test-harness と setting-up-e2e-test-data の check-e2e-setup.mjs と automating-e2e-test-execution の check-preparation-gates.mjs に、ここから undecidedRows までを同じ形で写す。──
// 引数: a はテストケースの JSON の最初の表、b は突き合わせの最初の表、p は表「テストケースの修正の提案」か undefined(どれも { cols, rows })。列があることは、呼ぶ側が確かめる。
// 値を決めていない行: 列「準備」「手順」「期待結果」と、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: startOf の kind が
// undecided の行(仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」)。どちらも種類に「値を決めていない」を持ち、
// 値を決めていない行(種類に「値を決めていない」を持ち、画面の URL を決めていない行でない行を含む)は根拠が「テストケースが値を決めていない」で、
// 画面の URL を決めていない行は根拠が「テストケースが画面の URL を決めていない」で始まる、同じ ID の提案の行を持つ。
// 戻り値: 違反の行の配列。
function undecidedRows(a, b, p) {
  const at = (t, n) => (t ? t.cols.indexOf(n) : -1);
  const [ic, pc, kc, bid, pid, pr] = [at(a, 'ID'), at(a, '前提条件'), at(b, '種類'), at(b, 'ID'), at(p, 'ID'), at(p, '根拠')];
  const cells = ['準備', '手順', '期待結果'].map((n) => [n, at(a, n)]);
  const has = (id, word) => pid >= 0 && pr >= 0 && p.rows.some((x) => x[pid] === id && (x[pr] ?? '').startsWith(word));
  const out = [];
  for (const r of a.rows) {
    const row = b.rows.find((x) => x[bid] === r[ic]);
    if (!row) continue;
    const pre = r[pc] ?? '';
    const onScreen = startOf(pre, r[at(a, '手順')] ?? '', r[at(a, '準備')] ?? '').kind === 'undecided';
    // テストケースが値を決めていない欄を見つけるため
    const temp = cells.filter(([, c]) => /仮-\d+/.test(r[c] ?? '')).map(([n]) => n);
    // 「画面:」の字を除いた前提条件の仮-番号を見て、「データ:」の値を決めていない行も見つけるため
    if (/仮-\d+/.test(pre.replace(/画面: [^。]+。/, ''))) temp.push('前提条件');
    const kind = (row[kc] ?? '').split('、').includes('値を決めていない');
    const where = [...temp, ...(onScreen ? ['前提条件の「画面:」'] : [])];
    if (where.length > 0 && !kind) out.push(`${r[ic]}: 列「${where.join('」「')}」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない`);
    if ((temp.length > 0 || (kind && !onScreen)) && !has(r[ic], 'テストケースが値を決めていない')) out.push(`${r[ic]}: テストケースが値を決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが値を決めていない」で始まるこの ID の行がない`);
    if (onScreen && !has(r[ic], 'テストケースが画面の URL を決めていない')) out.push(`${r[ic]}: 前提条件の「画面:」の URL をテストケースが決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが画面の URL を決めていない」で始まるこの ID の行がない`);
  }
  return out;
}
// ── 値と画面の URL を決めていない行の確かめ、ここまで ──

// setting-up-e2e-test-data の確かめ undecided の untriedRows と同じ確かめ。前提条件の「画面:」の URL をテストケースが決めていない行(startOf の kind が
// undecided の行)と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行が、試しのテストのファイル(cases/<工程>/ と work/.e2e/try-files/ の 試し-<ID>.e2e.*)を持たないかを見る。戻り値: 違反の行の配列。
function untriedRows(a) {
  // 列の位置を、ID、前提条件、手順、準備の順で受けるため
  const [ic, pc, sc, rc] = ['ID', '前提条件', '手順', '準備'].map((n) => a.cols.indexOf(n));
  const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => /^試し-.+\.e2e\.[a-z]+$/u.test(n) && fs.statSync(`${d}/${n}`).isFile()) : []);
  // この工程の試しのファイルと ID の組。try-files のファイルは、持ち主の工程がこの工程のものだけを見る。
  const tries = [
    // 試しのファイルの名前の「試し-」と「.e2e.」の間から ID を取り出すため
    ...ls(`cases/${stage}`).map((n) => ({ file: `cases/${stage}/${n}`, id: n.match(/^試し-(.+)\.e2e\./u)[1] })),
    ...ls('work/.e2e/try-files').map((n) => { const file = `work/.e2e/try-files/${n}`; const o = tryFileOwner(n, fs.readFileSync(file, 'utf8')); return { file, id: o?.stage === stage ? o.id : null }; }),
  ];
  const out = [];
  for (const r of a.rows) {
    const pre = r[pc] ?? '';
    // 「だれ:」の呼び名か「データ:」が仮-番号を持つ行を見分け、実行しない理由を付けるため
    const why = startOf(pre, r[sc] ?? '', r[rc] ?? '').kind === 'undecided' ? '前提条件の「画面:」の URL をテストケースが決めていない行' : [...whoNames(pre), pre.match(/データ: (.+)。\s*$/)?.[1] ?? ''].some((n) => /仮-\d+/.test(n)) ? '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' : '';
    if (!why) continue;
    for (const f of tries.filter((t) => t.id === r[ic])) out.push(`${r[ic]}: ${why}に、試しのテストのファイル ${f.file} がある(試しを書かず、修正の提案だけにする)`);
  }
  return out;
}

// report.json の選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない。
function checkReport(file) {
  const r = readJson(file).run ?? {};
  const s = r.summary ?? {};
  if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
  for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
  if (!(s.selected > 0) || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
  if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
}

// 準備情報のカテゴリー cat の配列の欄 key を返す。配列でないときは違反にし、空の配列を返す。
const listOf = (info, cat, key) => { const v = info?.categories?.[cat]?.[key]; if (Array.isArray(v)) return v; fail(`${INFO} に、配列 ${cat}.${key} がない`); return []; };
// 行が欄 notCreated(作らない理由)を持ち、key(呼び名か条件)が仮-番号を持つか。テストケースが利用者かデータを決めていない行は、作らずに残してよい。
const unmade = (key, r) => typeof r?.notCreated === 'string' && r.notCreated.trim() !== '' && /仮-\d+/.test(key ?? '');
const DONE = 'できている';
// 値を囲む ` を外した字を返す関数。決まりは setting-up-e2e-test-data の check-e2e-setup.mjs と同じ。
const bareValue = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
// 準備情報の アカウント の欄。usersFile は既にある利用者のファイルのパスの字、addMethod はテスト専用の利用者の追加の仕方の文(setting-up-e2e-test-harness が書く)。
// 利用者の ID、役割、変数の名前、パスワードは準備情報に書かず、前の形の欄(passwordFile、accounts、usages)は持たない。
const USERS_FILE = e2ePath('e2e', 'secrets/users.env');
// 追加の仕方の文の頭の語の 4 つ。ADD_METHODS[2] を「テストの中で作る」として使う。
const ADD_METHODS = ['e2e の seed で追加する', 'サービスが起動のときに', 'テストの中で作る', '追加できない: '];
const OLD_ACCOUNT_KEYS = ['passwordFile', 'accounts', 'usages'];
// 準備情報の 1 つの値の欄(item の { value } か、字)の値を返す。
const itemValue = (x) => bareValue(x !== null && typeof x === 'object' ? x.value : x);
// 準備情報.json を読んだ値を返す。ないときと JSON でないときは null。
const infoOrNull = () => { try { return JSON.parse(fs.readFileSync(INFO, 'utf8')); } catch { return null; } };

// ── secrets の利用者の読み取り。check-preparation-gates.mjs、check-test-files.mjs、check-end-conditions.mjs に、ここから readSecrets までを同じ形で写す。──
// 秘密は secrets/ の 2 つのファイル(users.env は使う人が置く既にある利用者、generated.env はスクリプトが書く追加した利用者)だけに置き、スクリプトだけが読む。
// どちらも、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を持つ。<名前> は英大文字と数字と _、_ROLE はテストケースの「だれ:」の呼び名。
const SECRET_FILES = [e2ePath('.', 'secrets/users.env'), e2ePath('.', 'secrets/generated.env')];
// 変数の名前から利用者の <名前> と欄を取り出し、形の違う変数を見つけるため
const USER_VAR = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/;
// 2 つのファイルを node:util の parseEnv で読む。ないファイルは、利用者のいないファイルとする。読めないとき(EPERM ほか)は、ファイルと理由の符号を持つ誤りを投げる
// (呼ぶ側が終了コード 2 にし、ユーザーに実行を頼むため)。値は返すだけで、出さない。
// 戻り値: { files: [{ file, exists, pairs }](pairs は [変数の名前, 値] の配列)、users: [{ key, name, role, id, password, file }] }。
// users は users.env が先、ファイルの中は <名前> の順。name は <名前> を英小文字にし、_ を - にした利用者の名前(ログインの状態の名前)。
function readSecrets() {
  const files = [];
  const users = [];
  for (const file of SECRET_FILES) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { files.push({ file, exists: false, pairs: [] }); continue; }
      throw new Error(`${file} を読めない(${e.code})`);
    }
    const pairs = Object.entries(parseEnv(text));
    files.push({ file, exists: true, pairs });
    const get = (key, k) => pairs.find(([n]) => n === `E2E_USER_${key}_${k}`)?.[1] ?? '';
    // 利用者を、ファイルの中の <名前> の順に 1 人ずつ数えるため
    const keys = [...new Set(pairs.map(([n]) => n.match(USER_VAR)?.[1]).filter(Boolean))].sort();
    // ログインの状態の名前と、呼び名で利用者を引く lib/users.mjs と同じ名前にするため
    for (const key of keys) users.push({ key, name: key.toLowerCase().replaceAll('_', '-'), role: get(key, 'ROLE'), id: get(key, 'ID'), password: get(key, 'PASSWORD'), file });
  }
  return { files, users };
}
// 利用者 u の ID と _ROLE の字。
const ownOf = (u) => [u.id, u.role].filter((v) => typeof v === 'string' && v !== '');
// 字 text が秘密の値 v を含むかを返す。v を含む同じ利用者の ID と _ROLE の字(own)を text から除いてから探す(setting-up-e2e-test-data の確かめ secrets の hasSecret と同じ)。
// パスワード keeper と同じ利用者の役割 shop_keeper のような、利用者自身の ID と役割の字の中の一致を違反にせず、ほかの所に出た値は見つけるため
const hasSecret = (text, v, own) => own.filter((o) => o !== v && o.includes(v)).reduce((t, o) => t.split(o).join(''), text).includes(v);
// 探す秘密の値(利用者の _ID と _PASSWORD の 6 字以上の値)を、[値, 同じ利用者の ID と _ROLE の字] の配列で返す(setting-up-e2e-test-data の確かめ secrets と同じ)。
// ID が利用者の名前と同じ字のとき(追加した利用者の ID は名前と同じ字になる)は、名前は出してよい字なので、その ID は探さない。
const secretEntries = (s) => s.users.flatMap((u) => [u.id === u.name ? '' : u.id, u.password].filter((v) => typeof v === 'string' && v.length >= 6).map((v) => [v, ownOf(u)]));
// 2 つのファイルの形の違反を、ファイルと <名前> と変数の名前だけで返す(値は出さない)。
// 変数は E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれかの形で、利用者ごとに 3 行が空でない値を持ち、同じ <名前> は 1 つのファイルだけにあり、パスワードは 6 字以上。
// generated.env の利用者は、<名前> が E2E_ で始まり、ID が e2e- で始まる。
function secretProblems(s) {
  const out = [];
  // secrets/ のファイルが、利用者ごとの 3 行の形だけを持つようにするため
  for (const { file, pairs } of s.files) for (const [n] of pairs) if (!USER_VAR.test(n)) out.push(`${file}: 変数 ${n} が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない`);
  const where = new Map();
  for (const u of s.users) {
    if (where.has(u.key) && where.get(u.key) !== u.file) out.push(`利用者 ${u.key}: ${where.get(u.key)} と ${u.file} の両方にある(1 つのファイルだけに置く)`);
    where.set(u.key, u.file);
    for (const k of ['ID', 'ROLE', 'PASSWORD']) if (!u[k.toLowerCase()]) out.push(`${u.file}: 利用者 ${u.key} の E2E_USER_${u.key}_${k} がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)`);
    if (u.password && u.password.length < 6) out.push(`${u.file}: 利用者 ${u.key} のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)`);
    if (u.file === SECRET_FILES[1] && (!u.key.startsWith('E2E_') || (u.id && !u.id.startsWith('e2e-')))) out.push(`${u.file}: 追加した利用者 ${u.key} の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない`);
  }
  return out;
}
// 呼び名ごとに、当たる利用者を引く役割の一覧を、test-cases.mjs の rolesForName で返す。引く順は、(1) 役割の名前が呼び名と一字も違わない利用者、
// (2) 利用者の呼び名.json(info/)の対応で引いた役割の利用者、(3)「A か B」の呼び名を分けた役割(分けた役割も (1)(2) の順)。
// 戻り値: [{ role, users }] の配列(users は _ROLE が role と同じ利用者。いないときは空)。
const ROLE_MAP = loadRoleMap('.');
function rolesOf(name, users) { return rolesForName(name, users, ROLE_MAP.map).roles; }
// ── secrets の利用者の読み取り、ここまで ──

// 役割が呼び名と違う呼び名(「A か B」で役割を 2 つ以上返す呼び名と、利用者の呼び名.json の対応で別の役割に引く呼び名)を、[呼び名, 役割の配列] の配列で返す。テストは、役割ごとに userFor('<役割>') で利用者を受ける。
// md か secrets を読めないときは、空を返す。
function splitNames() {
  let t;
  let s;
  try { t = table(MD, '-'); s = readSecrets(); } catch { return []; }
  const pc = t.cols.indexOf('前提条件');
  if (pc < 0) return [];
  // 前提条件が形に合う行の「だれ:」の呼び名を集め、テストケースが利用者を決めていない仮-番号の呼び名は除く。
  const names = new Set(t.rows.map((r) => r[pc] ?? '').filter((pre) => /^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)).flatMap((pre) => whoNames(pre)).filter((x) => !/仮-\d+/.test(x)));
  return [...names].map((n) => [n, rolesOf(n, s.users).map((x) => x.role)]).filter(([n, roles]) => roles.length >= 2 || roles[0] !== n);
}
// 当たる利用者のいない呼び名の行を、[ID, 呼び名] の配列で返す。テストケースの JSON の前提条件(形に合う行)の「だれ:」の呼び名ごとに、rolesOf の役割のうち、
// 利用者のいない役割を出す(「A か B」は、利用者のいない役割)。仮-番号を持つ呼び名は、テストケースが利用者を決めていないので出さない。
// その ID のテストはログインできないので、準備の検査 5 と 8 は、その ID の群と状態を求めない。md か secrets を読めないときは、空を返す(読めないことは、ほかの準備の検査が出す)。
function missingRows() {
  let t;
  let s;
  try { t = table(MD, '-'); s = readSecrets(); } catch { return []; }
  const [ic, pc] = [t.cols.indexOf('ID'), t.cols.indexOf('前提条件')];
  if (ic < 0 || pc < 0) return [];
  const out = [];
  for (const r of t.rows) {
    const pre = r[pc] ?? '';
    // 前提条件が決まった形の行だけから、呼び名を読むため
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)) continue;
    // 仮-番号を持つ呼び名を除き、決まった呼び名だけで利用者を探すため
    for (const n of whoNames(pre).filter((x) => !/仮-\d+/.test(x))) for (const x of rolesOf(n, s.users)) if (x.users.length === 0) out.push([r[ic], x.role]);
  }
  return out;
}
// 保留にした行(テストデータの計画.json の欄「保留にした行」)の ID と、当たる利用者のいない呼び名の行の ID。準備の検査 5 と 8 は、この ID の群と状態を求めない。
const heldIds = () => { try { return [...heldMap(readJsonShared(PLAN)).keys()]; } catch { return []; } };
const missingIds = () => new Set([...missingRows().map(([id]) => id), ...heldIds()]);
// e2e のフォルダを持つ git のリポジトリの一番上のフォルダの実のパスを返す。git のリポジトリでないときは null。
function repoTop() {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return r.status === 0 ? fs.realpathSync(r.stdout.trim()) : null;
}

// npm を、シェルを通さずに引数の配列で起動する。Windows では npm の実体の npm-cli.js を node で起動する。
const NPM_CLI = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
function npm(args) {
  const r = process.platform === 'win32'
    ? spawnSync(process.execPath, [NPM_CLI, ...args], { encoding: 'utf8' })
    : spawnSync('npm', args, { encoding: 'utf8' });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}\n${r.error?.code ?? ''}`;
  // サンドボックスが止めたときの字(EPERM、Operation not permitted、ECONNREFUSED)を探し、ユーザーに実行を頼めるようにする。
  const blocked = out.match(/EPERM|Operation not permitted|ECONNREFUSED/);
  if (r.status !== 0 && blocked) fail(`サンドボックスが止めた印: ${blocked[0]}`);
  return { status: r.status, out };
}
// e2e のテストを実行し、終了コードと、その実行が書いた report.json を確かめる。
function runAndReport(args, report) {
  const r = npm(args);
  if (r.status !== 0) fail(`npm ${args.join(' ')} の終了コードが ${r.status}`);
  if (!fs.existsSync(report)) { fail(`${report} がない`); return []; }
  checkReport(report);
  return results([report]).filter((x) => x.kind === 'test');
}

// ── 件数の確かめ。automating-e2e-test-execution の check-preparation-gates.mjs の準備の検査 5 に、ここから checkCounts までを同じ形で写す。──
// 引数: file は counts.json、report は試しを全件実行したときの report.json、infoFile は準備情報.json(どれも e2e のフォルダからのパス)。
// startedAt が report.json の実行(run.startedAt から report.json を書いた時刻まで)の中の時刻で、tables(DB のカタログから取った表の一覧)が 1 つ以上あり、
// before と after の表の集まりが tables と同じで、件数が 0 以上の整数で、表ごとに同じ。準備情報の データ.counting.dbFile がファイルを指すときは、
// そのファイルの表の一覧を node:sqlite で読み、tables と比べる。dbFile が「なし」のとき(サーバーの DB、コンテナの DB、起動済みの環境)は、
// lib/data.ts の listColumns で、データ.db.kind と データ.db.command の DB から表の一覧を取り直し、tables と比べる。データ.counting.listQuery の文が、counts.json の listQuery と同じで、lib/ の
// コードの中にあり、tables の表の名前を引用符で囲んで持たない。データ.cleanupRows(消す行がないときは空の配列)の行の表(name)が
// tables にあり、counts.json の removed(removeLoginRows の戻り値。表ごとの消した行の数)の表が、cleanupRows の表で、数が 0 以上の整数である。counts.json がないときも違反にする。
// 戻り値: 違反の行の配列。
// DB がファイルでないときに、lib/data.ts の listColumns で、表の一覧を DB から取り直す。戻り値は { names }(表の名前の配列)、{ error }(取り直せない理由)、{ skip }(取り直さない理由)のどれか。
async function listTablesFromDb(info) {
  const db = info?.categories?.データ?.db ?? {};
  const kind = db.kind?.value;
  const command = String(db.command?.value ?? '').trim();
  // DB の種類ごとの、listColumns に渡す db の形(write-db-crud.mjs が書く Db の型)に合わせるため
  const FIELD = { postgres: 'psql', mysql: 'mysql', sqlserver: 'sqlcmd' };
  if (kind === 'project') return { skip: 'データ.db.kind が project(プロジェクトが lib/data.ts を書く DB)で、接続の形が決まらない' };
  let conn;
  if (kind === 'sqlite') conn = { kind, file: command };
  else if (FIELD[kind]) {
    let argv = null;
    try { argv = JSON.parse(command); } catch { /* 配列でないときは、下で理由を返す */ }
    if (!Array.isArray(argv) || argv.length === 0 || !argv.every((x) => typeof x === 'string')) return { error: `データ.db.command が、コマンドと引数の JSON の配列(${kind} のクライアント)でない` };
    conn = { kind, [FIELD[kind]]: argv };
  } else return { error: `データ.db.kind「${kind}」が、sqlite、postgres、mysql、sqlserver、project のどれでもない` };
  const dataTs = e2ePath('.', 'lib/data.ts');
  if (!fs.existsSync(dataTs)) return { error: `${dataTs} がない` };
  try {
    const mod = await import(pathToFileURL(path.resolve(dataTs)).href);
    if (typeof mod.listColumns !== 'function') return { error: `${dataTs} が、listColumns を export しない` };
    return { names: Object.keys(mod.listColumns(conn)) };
  } catch (e) { return { error: `DB の表の一覧を取り直せない(${String(e.message ?? e).split('\n')[0].slice(0, 200)})` }; }
}
async function checkCounts(file, report, infoFile) {
  const out = [];
  const fail = (m) => out.push(m);
  let info;
  try { info = JSON.parse(read(infoFile)); } catch { fail(`${infoFile}: JSON でない`); return out; }
  const d = info?.categories?.データ ?? {};
  const val = (k) => { const v = d.counting?.[k]?.value; return typeof v === 'string' ? v.trim() : undefined; };
  const query = val('listQuery');
  const dbFile = val('dbFile');
  const removes = Array.isArray(d.cleanupRows) ? d.cleanupRows : null;
  for (const [label, ok] of [['データ.counting.listQuery', query], ['データ.counting.dbFile', dbFile], ['データ.cleanupRows', removes]]) if (!ok) fail(`${infoFile}: ${label} がない`);
  const run = JSON.parse(read(report)).run ?? {};
  let j;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail(`${file}: 読めないか、JSON でない`); return out; }
  const from = Date.parse(run.startedAt ?? '');
  const to = fs.statSync(report).mtimeMs;
  const at = Date.parse(j.startedAt ?? '');
  if (Number.isNaN(at) || Number.isNaN(from) || at < from || at > to) fail(`${file}: startedAt「${j.startedAt}」が、${report} の実行(${run.startedAt} から report.json を書いた時刻まで)の中の時刻でない`);
  const tb = Array.isArray(j.tables) ? j.tables : [];
  const b = j.before ?? {};
  const a = j.after ?? {};
  if (tb.length === 0) fail(`${file}: tables に表がない`);
  for (const k of tb) {
    for (const [name, x] of [['before', b], ['after', a]]) {
      if (!(k in x)) fail(`${k}: 表の一覧にあり、${name} にない`);
      else if (!Number.isInteger(x[k]) || x[k] < 0) fail(`${k}: ${name} の件数「${x[k]}」が 0 以上の整数でない`);
    }
  }
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (!tb.includes(k)) fail(`${k}: before か after にあり、表の一覧にない`);
    else if (k in b && k in a && b[k] !== a[k]) fail(`${k}: 前 ${b[k]}、後 ${a[k]}`);
  }
  if (query) {
    if (j.listQuery !== query) fail(`${file}: listQuery「${j.listQuery ?? ''}」が、準備情報の データ.counting.listQuery と違う(サービスが listTables の問い合わせの文を書く)`);
    for (const k of tb) if (query.includes(`'${k}'`) || query.includes(`"${k}"`)) fail(`${k}: 準備情報の データ.counting.listQuery が、表の名前を書き並べている(DB のカタログに問い合わせる)`);
    // listTables がその文で問い合わせるかを、lib/ のコードのファイルの中身で見るため
    const code = walk([e2ePath('.', 'lib/').replace(/\/$/, '')]).filter((f) => CODE_EXT.test(f)).map((f) => read(f));
    if (!code.some((x) => x.includes(query))) fail(`準備情報の データ.counting.listQuery が、lib/ のコードの中にない(listTables が、この文で問い合わせる)`);
  }
  if (dbFile && dbFile !== 'なし') {
    if (!fs.existsSync(dbFile)) fail(`${dbFile}: 準備情報の データ.counting.dbFile のファイルがない(サービスは、止めるときに表の写し work/logs/counts-db.sqlite を残す)`);
    else {
      let names = null;
      try {
        const { DatabaseSync } = await import('node:sqlite');
        const db = new DatabaseSync(dbFile, { readOnly: true });
        names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
        db.close();
      } catch (e) { fail(`${dbFile}: 表の一覧を読めない(${e.message})`); }
      if (names) {
        for (const n of names) if (!tb.includes(n)) fail(`${n}: DB のファイルにあり、${file} の tables にない`);
        for (const n of tb) if (!names.includes(n)) fail(`${n}: ${file} の tables にあり、DB のファイルにない`);
      }
    }
  }
  else if (dbFile === 'なし') {
    const got = await listTablesFromDb(info);
    if (got.names) {
      for (const n of got.names) if (!tb.includes(n)) fail(`${n}: DB から取り直した表の一覧にあり、${file} の tables にない`);
      for (const n of tb) if (!got.names.includes(n)) fail(`${n}: ${file} の tables にあり、DB から取り直した表の一覧にない`);
    } else if (got.skip) notes.push(`表の一覧を取り直さなかった: ${got.skip}`);
    // 実行のたびに立てて止める環境は、止めたあとの DB に入れないので、取り直せないことを違反にしない
    else if (d?.db && info?.categories?.環境?.shape?.shape?.value === '実行のたびに立てて止める') notes.push(`表の一覧を取り直さなかった: ${got.error}(実行のたびに立てて止める環境は、実行のあとに DB がない)`);
    else fail(`${got.error}(データ.counting.dbFile が「なし」のときは、DB から表の一覧を取り直して tables と比べる)`);
  }
  if (removes) {
    const condTables = removes.map((r) => String(r?.name ?? ''));
    for (const t of condTables) if (!tb.includes(t)) fail(`${t}: 準備情報の データ.cleanupRows の表が、${file} の tables にない`);
    const rm = j.removed;
    if (!rm || typeof rm !== 'object' || Array.isArray(rm)) fail(`${file}: removed(removeLoginRows が表ごとに消した行の数)がない`);
    else for (const [k, v] of Object.entries(rm)) {
      if (!condTables.includes(k)) fail(`${k}: ${file} の removed にあり、準備情報の データ.cleanupRows にない`);
      else if (!Number.isInteger(v) || v < 0) fail(`${k}: removed の数「${v}」が 0 以上の整数でない`);
    }
  }
  return out;
}
// ── 件数の確かめ、ここまで ──

// setting-up-e2e-test-data が作る実行の結果のファイルと、それを作るスキルと step。
const MADE_BY = {
  [SETUP_REPORT]: 'setting-up-e2e-test-data の step 7-18 の npm run e2e -- run lib/auth.setup.e2e.ts --output work/results/setup(この準備の検査 4 も同じコマンドで作る)',
  [PREP_REPORT]: 'setting-up-e2e-test-data の step 7-19 の npm run prep:check(この準備の検査 5 も同じコマンドで作る)',
  [TRY_REPORT]: 'setting-up-e2e-test-data の step 8-7 の npm run e2e -- run --tag try --output work/results/try',
};
// 実行の結果のファイルがないときは、ないファイルの名前と、それを作るスキルと step を持つ誤りを投げる(終了コード 2)。
// secrets/generated.env もないときは、テストのログインが落ちて report.json が書かれなかったことがあるので、generated.env を書くことも出す。
function needResult(file) {
  if (fs.existsSync(file)) return;
  const env = fs.existsSync(SECRET_FILES[1]) ? '' : '。secrets/generated.env もない(追加した利用者の乱数のパスワードは、setting-up-e2e-test-data で、使う人が generated.env を書くスクリプトのコマンドを実行して書く)';
  throw new Unreadable(`${file} がない(${MADE_BY[file]} で作る${env})`);
}

const GATES = [
  // 準備の検査 1: 版が固定の形で、lockfile の版と同じで、.npmrc が 2 つの設定を持つ(setting-up-e2e-test-data の確かめ pins と同じ)。
  // node_modules が、環境に既に入っている e2e の node_modules へのリンクのとき(setting-up-e2e-test-harness の step 5-6 の、既に入っている e2e を使う形)は、package-lock.json を求めず、
  // リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)。
  ['pins', () => {
    const p = readJson('package.json');
    const deps = { ...p.dependencies, ...p.devDependencies };
    let linked = false;
    try { linked = fs.lstatSync('node_modules').isSymbolicLink(); } catch { linked = false; }
    const lock = linked && !fs.existsSync('package-lock.json') ? null : readJson('package-lock.json');
    if (!deps.e2e) fail('package.json に e2e がない');
    for (const [n, v] of Object.entries(deps)) {
      // ^ や ~ のない x.y.z の形だけを、固定の版とする。
      if (!/^\d+\.\d+\.\d+$/.test(v)) fail(`package.json: ${n} の版「${v}」が、^ や ~ のない版の形でない`);
      if (lock) {
        const got = lock.packages?.[`node_modules/${n}`]?.version;
        if (got !== v) fail(`package-lock.json: ${n} の版が ${got}`);
      }
      if (linked) {
        let got;
        try { got = JSON.parse(fs.readFileSync(path.join('node_modules', n, 'package.json'), 'utf8')).version; } catch { got = undefined; }
        if (got !== v) fail(`node_modules(環境の node_modules へのリンク): ${n} の版が ${got}`);
      }
    }
    const rc = read('.npmrc').split('\n').map((s) => s.trim());
    for (const k of ['save-exact=true', 'engine-strict=true']) if (!rc.includes(k)) fail(`.npmrc に ${k} がない`);
  }],
  // 準備の検査 2: e2e の telemetry の出力が Status: disabled を持ち、保存した設定が止めた状態。
  ['telemetry', () => {
    const r = npm(['run', 'e2e', '--', 'telemetry']);
    // telemetry が止まっていることを、出力の「Status: disabled」で確かめるため
    if (r.status !== 0 || !/Status: disabled/.test(r.out)) fail('npm run e2e -- telemetry の出力が「Status: disabled」を持たない');
    if (readJson('.config/e2e/telemetry.json').enabled !== false) fail('.config/e2e/telemetry.json の enabled が false でない');
  }],
  // 準備の検査 3: e2e を実行できる。
  ['doctor', () => {
    const r = npm(['run', 'e2e', '--', 'doctor', '--json']);
    if (r.status !== 0) fail(`npm run e2e -- doctor --json の終了コードが ${r.status}`);
  }],
  // 準備の検査 4: setup と、保存したログインの状態を戻すテストが合格する。
  ['setup', () => {
    runAndReport(['run', 'e2e', '--', 'run', AUTH_SETUP, '--output', path.join(RESULTS, 'setup')], SETUP_REPORT);
  }],
  // 準備の検査 5: テストデータの計画の行がテストケースの JSON と 1 行ずつ同じで、消し方が空でなく、準備の実行と群「[準備] <工程>-<ID>」が合格し、
  // 試しを全件実行したとき(work/results/try/report.json)に数えた、サービスの起動のときと実行の終わりの、DB のカタログから取った表ごとの件数が、0 以上の整数で同じ。
  // 当たる利用者のいない呼び名の行の ID(missingIds)の群は求めない。
  ['計画と prep', async () => {
    const plan = table(PLAN, '-');
    checkTable(plan, PLAN, ['ID', table(MD, '-'), 'ID'], { 作るデータ: '.', 消し方: '.', 読むデータ: '.', fixture: '.' });
    const rs = runAndReport(['run', 'prep:check', '--', 'lib/', `cases/${stage}/`], PREP_REPORT);
    const c = col(plan, '作るデータ');
    const skip = missingIds();
    for (const r of plan.rows) {
      if (c < 0 || r[c] === 'なし' || skip.has(r[0])) continue;
      const name = `[準備] ${stage}-${r[0]}`;
      const mine = rs.filter((x) => x.titlePath?.[0] === name);
      if (mine.length === 0) fail(`${r[0]}: 「${name}」のテストがない`);
      for (const x of mine) if (x.status !== 'passed') fail(`${r[0]}: ${x.status}`);
    }
    needResult(TRY_REPORT);
    (await checkCounts(COUNTS, TRY_REPORT, INFO)).forEach(fail);
  }],
  // 準備の検査 6: 突き合わせのすべての行が種類と扱いを持ち、表「テストケースの修正の提案」が決まった列を持つ。テストケースが決めていない値をアプリから埋めた種類「埋める」は違反。
  // このスキルは、承認を使う人との対話で答えを受けて approve-proposals.mjs が書くので、確かめ proposals(承認が空か前の写しと同じ)は実行せず、
  // 承認が「未承認」か「しない」であることを確かめる(表の列「承認」は、「未承認」を空の字で持つ)。承認が「する」の提案は、元のテストケースの JSON に入れてから実行し直すもので、このスキルは提案をどのファイルにも入れないので、違反とする。
  // setting-up-e2e-test-data の確かめ undecided と同じ確かめ(undecidedRows)も実行する。
  ['突き合わせ', () => {
    checkTable(table(MATCH, '-'), MATCH, ['ID', table(MD, '-'), 'ID'], {
      // 種類は「一致」か、ほかの 3 つの語を読点でつないだ字とする。
      種類: '^(一致|値を決めていない|できない|不一致)(、(値を決めていない|できない|不一致))*$',
      扱い: '^期待結果のまま書く$',
      アプリの実際: '.',
      不具合の候補: '^(はい|いいえ|割れたまま)$',
      根拠: '.',
    });
    checkTable(table(MATCH, PROPOSAL), `${MATCH} の${PROPOSAL}`, null, { ID: '.', 元の文: '.', 直す案: '.', 根拠: '.', 承認: '^(しない)?$' }, true);
    const a = table(MD, '-');
    const b = table(MATCH, '-');
    if ([['ID', a], ['前提条件', a], ['準備', a], ['手順', a], ['期待結果', a], ['種類', b], ['ID', b]].some(([n, t]) => col(t, n) < 0)) return;
    undecidedRows(a, b, table(MATCH, PROPOSAL)).forEach((m) => fail(`${MATCH}: ${m}`));
    untriedRows(a).forEach(fail);
  }],
  // 準備の検査 7: つながる前の行が「なし」の行はつながりが「なし」で、ほかの行は「合う」か「合わない」か「割れたまま」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  // つながりか不具合の候補が「割れたまま」(判定者を追加しても同数のまま)の行は、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ。
  ['つながり', () => {
    const a = table(MD, '-');
    const b = table(MATCH, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = table(MATCH, PROPOSAL);
    const pid = p ? p.cols.indexOf('ID') : -1;
    const pwhy = p ? p.cols.indexOf('根拠') : -1;
    const bug = b.cols.indexOf('不具合の候補');
    const split = (id) => pid >= 0 && pwhy >= 0 && p.rows.some((x) => x[pid] === id && String(x[pwhy] ?? '').startsWith('判定が割れたまま'));
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      // つながる前の行がある行は、つながりが決まった 3 つの値のどれかであることを確かめるため
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない|割れたまま)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「${PROPOSAL}」にこの ID の行がない`);
      for (const [label, v] of [['つながり', row[ln]], ['不具合の候補', bug >= 0 ? row[bug] : '']]) if (v === '割れたまま' && !split(r[0])) fail(`${r[0]}: ${label}が「割れたまま」で、表「${PROPOSAL}」に、根拠が「判定が割れたまま」で始まるこの ID の行がない`);
    }
    checkTable(b, MATCH, null, { つながり: '^(合う|なし|合わない|割れたまま)$' });
  }],
  // 準備の検査 8: setting-up-e2e-test-data の確かめ accounts、needs、verified に当たる確かめ。準備情報.json と、secrets/ の 2 つのファイルを読む。
  // accounts: 準備情報の アカウント が、usersFile(字のまま e2e/secrets/users.env)と、addMethod(ADD_METHODS のどれかで始まる文)を持ち、前の形の欄(OLD_ACCOUNT_KEYS)を持たない。
  // e2e.config.ts が、lib/users.mjs の credentialsFromSecrets を読んで呼び、process.loadEnvFile を呼ばない(パスワードは lib/users.mjs が secrets/ から読む)。
  // needs: データ.requiredData が、テストケースの JSON の前提条件(形に合う行)から作った「データ:」の文ごとの ID と同じ。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  // verified: secrets/ の 2 つのファイルの利用者ごとに(アカウント.addMethod が「テストの中で作る」で始まるときは users.env の利用者ごとに)、題名「<名前> でログインする」のテストが合格し、データ.requiredData の欄 status が「できている」で、
  // 行ごとの群「[準備] <工程>-<ID>」が合格している。条件が仮-番号を持ち、欄 notCreated を持つ行(テストケースがデータを決めていない行)は、作らずに残してよい。
  // 当たる利用者のいない呼び名の行の ID(missingIds)は、ログインできないので、その ID の群と状態を求めない。
  ['アカウント', () => {
    const info = readJson(INFO);
    const { data, loose, formed } = needsOf();
    if (formed === 0) fail('テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = table(MATCH, PROPOSAL);
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「${PROPOSAL}」にこの ID の行がない`);
    const acc = info?.categories?.アカウント ?? {};
    if (itemValue(acc.usersFile) !== USERS_FILE) fail(`準備情報の アカウント.usersFile が「${itemValue(acc.usersFile)}」で、${USERS_FILE} でない`);
    // 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける。
    const am = itemValue(acc.addMethod).replace(/^足せない: /, '追加できない: ').replace(/^e2e の seed で足す/, 'e2e の seed で追加する');
    // 追加の仕方の文は、決まった頭の語で始まり、頭の語のあとに中身を持つものとする。
    if (!ADD_METHODS.some((h) => am.startsWith(h) && am.trim().length > h.trim().length)) fail(`準備情報の アカウント.addMethod が、「${ADD_METHODS.join('」「')}」のどれでも始まらない(テスト専用の利用者の追加の仕方を書き、ID と役割は書かない)`);
    for (const k of OLD_ACCOUNT_KEYS) if (k in acc) fail(`準備情報の アカウント.${k} がある(前の形の欄。利用者の ID、役割、変数の名前は準備情報に書かず、secrets/ の 2 つのファイルに置く)`);
    if (!fs.existsSync('e2e.config.ts')) fail('e2e.config.ts がない(lib/users.mjs の credentialsFromSecrets を読むかを確かめられない)');
    else {
      const conf = blankCode(read('e2e.config.ts'));
      // e2e.config.ts が、credentialsFromSecrets を ./lib/users.mjs から読み、引数なしで呼ぶかを見る。
      if (!/\bimport\s*\{[^}]*\bcredentialsFromSecrets\b[^}]*\}\s*from\s*(['"])\.\/lib\/users\.mjs\1/.test(conf) || !/\bcredentialsFromSecrets\s*\(\s*\)/.test(conf)) fail("e2e.config.ts が、import { credentialsFromSecrets } from './lib/users.mjs' と credentials: credentialsFromSecrets() を持たない(準備のファイルの雛形のとおりに書く)");
      // e2e.config.ts が loadEnvFile を呼び出していないかを見つけるため
      if (/\bloadEnvFile\s*\(/.test(conf)) fail('e2e.config.ts が、process.loadEnvFile を呼ぶ(パスワードは lib/users.mjs が secrets/ から読む)');
    }
    // アカウント.addMethod が「テストの中で作る」で始まるときは、lib/users.mjs が loginUsers(テストの前にいる利用者)を書き出し、lib/auth.setup.e2e.ts が users でなく loginUsers を回す(setting-up-e2e-test-data の accounts と同じ確かめ)。
    // ADD_METHODS[2] は「テストの中で作る」。
    const inTest = am.startsWith(ADD_METHODS[2]);
    if (inTest) {
      const usersCode = fs.existsSync(USERS_MJS) ? blankCode(read(USERS_MJS)) : '';
      // loginUsers を、const、let、var、function の宣言か、export { … } で書き出しているかを見る。
      if (!/\bexport\s+(?:const|let|var|(?:async\s+)?function\*?)\s+loginUsers\b|\bexport\s*\{[^}]*\bloginUsers\b[^}]*\}/.test(usersCode)) fail(`lib/users.mjs が、loginUsers を export しない(アカウント.addMethod が「${ADD_METHODS[2]}」のときは、テストの中で作る利用者をログインの setup から外す)`);
      const auth = fs.existsSync(AUTH_SETUP) ? blankCode(read(AUTH_SETUP)) : '';
      // ./users.mjs の loginUsers を読み、users を for … of で回していないかを見る。
      if (!/\bimport\s*\{[^}]*\bloginUsers\b[^}]*\}\s*from\s*(['"])\.\/users\.mjs\1/.test(auth) || /\bof\s+users\b/.test(auth)) fail(`lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない(アカウント.addMethod が「${ADD_METHODS[2]}」のときは、テストの中で作る利用者の setup を作らない)`);
    }
    // 先に準備したほかの工程の行は、比べる行にも、群と状態を求める行にも入れない(setting-up-e2e-test-data の stageRows と同じ)。
    const need = stageRows(listOf(info, 'データ', 'requiredData'), data, MD);
    const idsOf = (r) => (Array.isArray(r.caseIds) ? r.caseIds : []);
    const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
    for (const [k, ids] of data) {
      const rows = need.filter((r) => r.name === k);
      // ID の並びによらずに比べるために、重なりを除いて並べる。
      const got = [...new Set(rows.flatMap(idsOf))].sort();
      // ID の並びによらずに、行の ID の組と比べられるようにするため
      const exp = [...ids].sort();
      if (rows.length === 0) fail(`要るデータの条件(データ.requiredData)「${k}」の行がない(テストケースの JSON の ${exp.join('、')} が使う)`);
      else if (rows.length > 1) fail(`要るデータの条件(データ.requiredData)「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
      else if (!same(got, exp)) fail(`要るデータの条件(データ.requiredData)「${k}」の欄 caseIds が ${got.join('、') || '空'} で、テストケースの JSON から作った ${exp.join('、')} と違う`);
    }
    for (const r of need) if (!data.has(r.name)) fail(`要るデータの条件(データ.requiredData)「${r.name}」は、テストケースの JSON の前提条件にない`);
    [SETUP_REPORT, PREP_REPORT].forEach(needResult);
    const rs = results([SETUP_REPORT, PREP_REPORT]);
    // 題名の道筋の最後の項目を、テストの題名とする。
    const title = (x) => (x.titlePath ?? [])[(x.titlePath ?? []).length - 1];
    // データができている証とする、群の中のテストの題名の 2 つ。
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    // 利用者の名前と呼び名だけを出し、ID とパスワードは出さない。
    // アカウント.addMethod が「テストの中で作る」で始まるときは、generated.env の利用者はテストの中で作るので、ログインを求めない(setting-up-e2e-test-data の verified と同じ)。
    for (const u of readSecrets().users.filter((x) => !(inTest && x.file === SECRET_FILES[1]))) if (!rs.some((x) => title(x) === `${u.name} でログインする` && x.status === 'passed')) fail(`利用者 ${u.name}(呼び名「${u.role}」): 合格した「${u.name} でログインする」のテストが work/results/setup/report.json にない`);
    const skip = missingIds();
    for (const r of need) {
      const ids = idsOf(r);
      if (r.notCreated !== undefined && !unmade(r.name, r)) fail(`データ.requiredData ${ids.join('、')}: 欄 notCreated を持ち、条件「${r.name}」が仮-番号を持たない`);
      const live = ids.filter((id) => !skip.has(id));
      if (unmade(r.name, r) || (ids.length > 0 && live.length === 0)) continue;
      if (r.status !== DONE) { fail(`データ.requiredData ${ids.join('、')}: 状態が「${r.status}」`); continue; }
      for (const id of live) {
        const mine = rs.filter((x) => (x.titlePath ?? [])[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`データ.requiredData ${id}: 状態が「${DONE}」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  }],
  // 準備の検査 9: setting-up-e2e-test-data の確かめ secrets と passwords に当たる確かめ。値も当たった字も出さず、ファイルの名前と種類の数と、場所の種類と利用者の <名前> だけを出す。
  // secrets: secrets/ の 2 つのファイル(ないファイルは、利用者のいないファイル)が secretProblems の形に合い、利用者の _ID と _PASSWORD の 6 文字以上の値が、
  // 元のテストケースの JSON のほかの、info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ のファイルにない(元のテストケースの JSON が字のまま書いたパスワードも、元のテストケースの JSON から写したファイルにあれば見つける)。
  // 元のテストケースの JSON は、実のパスで比べて探す先から外す。secrets/ のファイルがあり、e2e のフォルダが git のリポジトリの中にあるときは、git の除外が、secrets/ のフォルダと、そのファイルに効いている。
  // passwords: 利用者の _PASSWORD の値が、利用者の名前と呼び名、cases/ と lib/ の下の *.e2e.ts のテストの題名、準備情報.json のすべての文字の値に、部分の字として含まれない
  // (当たった場所の種類と利用者の <名前> だけを出す)。
  ['秘密の値', () => {
    const s = readSecrets();
    secretProblems(s).forEach(fail);
    const info = infoOrNull();
    const vals = secretEntries(s);
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const given = real(MD);
    for (const f of walk(['info', 'lib', 'cases', 'reports', 'e2e.config.ts', 'work/.e2e/try-files']).filter((x) => real(x) !== given)) {
      let text;
      try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = new Set(vals.filter(([v, own]) => hasSecret(text, v, own)).map(([v]) => v)).size;
      if (n > 0) fail(`${f.split(path.sep).join('/')}: 秘密の値が ${n} 種類ある`);
    }
    // secrets/ のフォルダが除外に当たるかを聞くのは、*.env のような行だけがあるときに、secrets/ のほかのファイルが git に載るのを見つけるため。ファイルごとにも聞くのは、git に載せたあとのファイルを見つけるため
    if (repoTop() && s.files.some((x) => x.exists) && spawnSync('git', ['check-ignore', '-q', '--no-index', 'secrets/']).status !== 0) fail('secrets/ が、git の除外にない(setting-up-e2e-test-harness が、git の除外のファイルに、git のルートからのパスで e2e/secrets/ を追加する)');
    if (repoTop()) for (const { file, exists } of s.files) if (exists && spawnSync('git', ['check-ignore', '-q', file]).status !== 0) fail(`${file} が、git の除外にない(setting-up-e2e-test-harness が、git の除外のファイルに、git のルートからのパスで e2e/secrets/ を追加する)`);
    const places = [];
    for (const u of s.users) { places.push([`利用者の名前 ${u.name}`, u.name]); if (u.role) places.push([`利用者 ${u.key} の呼び名`, u.role]); }
    for (const f of walk(['cases', 'lib']).filter((x) => x.endsWith('.e2e.ts'))) {
      const text = read(f);
      // test、test.setup、test.describe、describe の第 1 引数の文字列のリテラルを、逃がした字を含めて題名として取る。
      for (const m of text.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) places.push([`${f.split(path.sep).join('/')}:${text.slice(0, m.index).split('\n').length} のテストの題名`, m[2], true]);
    }
    // 準備情報のすべての文字の値を、欄の道筋($.categories.… の形)とともに集める。
    (function strings(v, p) {
      if (typeof v === 'string') { if (v) places.push([`準備情報の文字 ${p}`, v]); }
      else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${p}.${k}`);
    })(info, '$');
    // 当たった字は、パスワードを含むので出さず、利用者の <名前> と、当たった場所(準備情報の欄の道筋か、ファイルと行)だけを出す。
    const said = new Set();
    for (const u of s.users.filter((x) => x.password)) {
      for (const [where, text, title] of places) {
        if (!(title ? text.includes(u.password) : hasSecret(text, u.password, ownOf(u)))) continue;
        const msg = `利用者 ${u.key} のパスワードの値が、${where} に含まれる(当たった字は出さない。その名前か呼び名か題名を変える)`;
        if (!said.has(msg)) { said.add(msg); fail(msg); }
      }
    }
  }],
  // 準備の検査 10: cases/<工程>/ に、名前が「試し-」で始まるファイルがない。
  ['試しのファイル', () => {
    for (const f of list(CASES).filter((n) => n.startsWith('試し-'))) fail(`${CASES}/${f}: 試しのファイルが残っている`);
  }],
  // 準備の検査 11: setting-up-e2e-test-data の確かめ urls と同じ確かめ。この工程の cases/<工程>/ と、lib/ と、work/.e2e/try-files/ の中の、node_modules と sessions も含めた
  // コードの拡張子のすべてのファイル(lib/auth.setup.e2e.ts を含む)の、画面を開く呼び出しと読む部品のパスを、準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。
  ['URL で開く', () => {
    const t = table(MD, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    if (ic < 0 || pc < 0) return;
    // この工程のテストのファイルだけを読む(ほかの工程の cases/<工程>/ は、その工程の準備の検査が読む)。
    const roots = [CASES, 'lib', 'work/.e2e/try-files'];
    // / で書いた置き場を OS の区切りのパスにし、skip に null を渡して node_modules と sessions も読み、パスを / で区切った字に戻して置き場と比べる。
    const files = walk(roots.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }))
      // ほかの工程の試しのファイルは、その工程の準備の検査が読むので、読まない。
      .filter((f) => path.posix.dirname(f.path) !== 'work/.e2e/try-files' || (tryFileOwner(path.posix.basename(f.path), f.text)?.stage ?? stage) === stage);
    const [sc, rc] = [t.cols.indexOf('手順'), t.cols.indexOf('準備')];
    const stepLists = new Map(rowsOf(loadCaseFile(MD).obj).map((r) => [r.id, r.手順]));
    const cases = t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: r[sc] ?? '', prep: r[rc] ?? '', stepList: stepLists.get(r[ic]) ?? [] }));
    const info = readJson(INFO);
    checkOpenUrls({ stage, cases, files, login: loginUrlsFrom(info), roots, screens: screenUrlMap(info) }).forEach(fail);
  }],
];

// 準備の検査を順にすべて実行し、準備の検査ごとの終了コードを決める。出力は、終わりにまとめて出す。
const lines = [];
const codes = [];
let reason = '';
for (const [name, gate] of GATES) {
  errors = [];
  let code;
  try { await gate(); code = errors.length > 0 ? 1 : 0; } catch (e) {
    code = 2;
    errors.push(e.message);
    if (!reason) reason = `準備の検査 ${name}: ${e.message}`;
  }
  lines.push(...errors, `準備の検査 ${name}: 終了コード ${code}`);
  codes.push(code);
}
// 準備の検査のどれかが 2 なら 2、1 なら 1 とし、重いほうの終了コードを全体の終了コードにする。
const total = codes.includes(2) ? 2 : codes.includes(1) ? 1 : 0;
if (total === 2) console.log(`呼び出しの誤りか読むファイルがない: ${reason}`);
for (const l of lines) console.log(l);
for (const n of notes) console.log(n);
// 「A か B」の呼び名は、step 3-1 で役割ごとのテストを書くので、呼び名と役割を出す。当たる利用者のいない呼び名の行は、step 3-1 が保留にした行へ書く材料なので、ID と呼び名と、
// 利用者の呼び名.json に足す行の形を出す(どちらも、利用者の ID とパスワードを持たない)。
for (const [name, roles] of splitNames()) console.log(`呼び名の役割: ${name}: ${roles.join('、')}`);
const missing = missingRows();
for (const [id, role] of missing) console.log(`当たる利用者のいない呼び名の行: ${id}: ${role}`);
// 保留の理由と、対応のファイル(info/利用者の呼び名.json)の欄「対応」に足す行の形。
for (const [id, role] of missing) console.log(`保留にする理由: ${id}: ${NO_ROLE_MAP_REASON}。info/利用者の呼び名.json の欄「対応」に足す行: ${roleMapLine(role)}`);
for (const m of ROLE_MAP.errors) console.log(`利用者の呼び名.json の形の外れ: ${m}`);
// 不合格の準備の検査の名前を、準備の検査の順に並べて、中止の理由に入れる。終了コードが 2 のときは、標準出力の 1 行目の理由を括弧に添える。
const failedNames = GATES.filter((_, k) => codes[k] !== 0).map(([name]) => name).join('、');
if (total !== 0) abort(total, `準備の検査 ${failedNames} の終了コードが 0 でない${total === 2 ? `(呼び出しの誤りか読むファイルがない: ${reason})` : ''}。`, NEXT);
// 準備の検査 5 が件数の値を DB のファイルと照らしたか(dbFile があるファイルを指すか)で、step 2-10 のあとの行き先を分ける。
// 照らしていないときは 5(件数を数えるサービスのコードを読む step へ)、照らしたときは 0 とする(当たる利用者のいない呼び名の行の件数は、終了コードを変えない)。
// 5 は中止でないので、標準エラーに何も出さない。
const dbFile = infoOrNull()?.categories?.データ?.counting?.dbFile?.value;
let isDbFile = false;
try { isDbFile = typeof dbFile === 'string' && dbFile.trim() !== 'なし' && fs.statSync(dbFile.trim()).isFile(); } catch { isDbFile = false; }
process.exit(!isDbFile ? 5 : 0);
