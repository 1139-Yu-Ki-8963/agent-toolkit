#!/usr/bin/env node
// 目的: 準備の検査 11 個を実行して、テストの準備を確かめ、「A か B」の呼び名の役割と、当たる利用者のいない呼び名の行を出す(step 2-10)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: package.json、package-lock.json、e2e.config.ts、info/準備情報.json、lib/、cases/<工程>/ の計画と突き合わせとテストケースの場所.json が指す元のテストケースの JSON、work/results/ の setup と prep と try の report.json と counts.json、secrets/users.env と secrets/generated.env(値は出さない)
// 書くもの: work/results/setup/ と work/results/prep/(npm run の実行の結果)。標準出力に、準備の検査ごとの違反の行と「準備の検査 <名前>: 終了コード <値>」の行と、「呼び名の役割: …」「当たる利用者のいない呼び名の行: …」の行を出す。秘密の値と npm の出力は出さない
// 終了コード: 準備の検査がすべて合格のときは、準備情報.json の データ.counting.dbFile があるファイルを指すなら 0、dbFile がファイルを指さない(「なし」を含む)なら 5(当たる利用者のいない呼び名の行の件数は、終了コードを変えない)。1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない(counts.json がないときは 1)。1 と 2 のときは、標準エラーに、中止の表示に写す「理由: <不合格の準備の検査の名前の一覧を持つ起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// 準備の検査は、setting-up-e2e-test-data の準備の検査 11 個と同じ確かめを、check-preparation-gates.mjs で実行し直す(準備の検査 1 は、`node_modules` が環境の node_modules へのリンクで `package-lock.json` がないときは、リンク先の `node_modules/<名前>/package.json` の版を `package.json` の版と比べ、準備の検査 5 は空でない消し方と、準備情報.json を読む setting-up-e2e-test-data の確かめ counts(`counts <counts.json> <report.json> <準備情報.json>`)と同じ確かめ(e2e-code-scan.mjs の関数 checkCounts の写し)で、`work/results/try/counts.json` の、`work/results/try/report.json` の実行の中の時刻、表の一覧、0 以上の整数の件数と、準備情報.json の `データ.counting.listQuery`(表の一覧を取る問い合わせ)が counts.json の listQuery と同じで `lib/` のコードの中にあり表の名前を書き並べないことと、`データ.counting.dbFile`(DB のファイル)がファイルを指すときはそのファイルから node:sqlite で読んだ表の一覧が tables と同じことと、`データ.cleanupRows`(数える前に消す行。欄 name が表)の表が tables にあり counts.json の removed がその表だけを 0 以上の整数で持つことを見て、群「[準備] <工程>-<ID>」を当たる利用者のいない呼び名の行の ID では求めず、準備の検査 6 は表「テストケースの修正の提案」と、setting-up-e2e-test-data の確かめ undecided(仮-番号の行と、画面の URL を決めていない行(仮-番号の画面と、括弧のない画面)が、種類「値を決めていない」と根拠の合う提案の行を持つ)、準備の検査 7 は「合わない」の行の提案、準備の検査 8 は、元のテストケースの JSON の前提条件(形に合う行)から作った「データ:」の文(括弧と鉤括弧の外の「。」で分けた文)ごとの ID と、準備情報.json の `データ.requiredData` の欄 caseIds が同じことと、準備情報.json の `アカウント` が、`usersFile`(字のまま `e2e/secrets/users.env`)と `addMethod`(「e2e の seed で追加する」「サービスが起動のときに」「テストの中で作る」「追加できない: <理由>」のどれかで始まる文)を持ち、前の形の欄(`passwordFile`、`accounts`、`usages`)を持たないことと、`e2e.config.ts` があり、`import { credentialsFromSecrets } from './lib/users.mjs'` と `credentials: credentialsFromSecrets()` を持ち、`process.loadEnvFile` を呼ばないことと、形に合わない行が提案の表に同じ ID の行を持つことと、`secrets/` の 2 つのファイルの利用者ごとに(`アカウント.addMethod` が「テストの中で作る」で始まるときは、テストの中で作る `generated.env` の利用者を除く)、題名「<名前> でログインする」のテストが合格したことと、`データ.requiredData` の欄 status が「できている」で、その根拠のテスト(群「[準備] <工程>-<ID>」)が合格したこと(当たる利用者のいない呼び名の行の ID だけを持つ `データ.requiredData` の行は、状態と根拠のテストを求めない)、準備の検査 9 は、setting-up-e2e-test-data の確かめ secrets と passwords に当たる確かめで、`secrets/users.env` と `secrets/generated.env`(node:util の parseEnv で読む。ないファイルは利用者のいないファイルとし、読めないときは準備の検査 9 を終了コード 2 にする)が、利用者ごとに `E2E_USER_<名前>_ID`、`_ROLE`、`_PASSWORD` の 3 行を空でない値で持ち、同じ `<名前>` が 2 つのファイルの両方になく、パスワードが 6 字以上で、`generated.env` の利用者は `<名前>` が `E2E_` で、ID が `e2e-` で始まることと、利用者の `_ID` と `_PASSWORD` の 6 文字以上の値が、元のテストケースの JSON のほかの、`info/`、`lib/`、`cases/`、`reports/`、`e2e.config.ts`、`work/.e2e/try-files/` のファイルにないこと(元のテストケースの JSON は実のパスで比べて探す先から外す。元のテストケースの JSON が字のまま書いたパスワードも、突き合わせのようなほかのファイルに写っていれば違反にする)と、e2e のフォルダが git のリポジトリの中にあるときは、git の除外が `secrets/` のファイルに効いていることと、パスワードの値が利用者の名前、呼び名、テストの題名、準備情報の字に含まれないことを、値も当たった字も出さずに(ファイルの名前と種類の数と、利用者の `<名前>` と、準備情報の欄の道筋か、テストのファイルと行だけを出して)見て、準備の検査 11 は、テストのファイルごとに、その行の前提条件の「画面:」の括弧の中の URL だけを開き(括弧の中が仮-番号の行と、括弧のない画面の行は、どの URL も開かず)、`lib/auth.setup.e2e.ts` は準備情報.json の `ログイン.urls.loginUrl`(ログインの画面の URL)と `ログイン.urls.homeUrl`(ログインのあとの最初の画面の URL)だけを開き、共有の部品とほかの部品は URL を開かず、`cases/<工程>/`、`lib/`、`work/.e2e/try-files/` の外の部品と、e2e のフォルダの直下のファイル(`e2e.config.ts` の型の `import type` を除く)と、node: の組み込みと `e2e` と `@e2e-dev/web` のほかのパッケージを読まないことと、準備情報.json が `ログイン.urls.loginUrl` と `ログイン.urls.homeUrl` を持つことを見る)。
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
import { spawnSync } from 'node:child_process';
import { e2ePath, withPublicPrefix, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, caseTable, planTable, matchTables, planFile, matchFile, placeFile, startOf as startOfShared, readJson as readJsonShared, heldMap, rolesForName, loadRoleMap, roleMapLine, NO_ROLE_MAP_REASON, rowsOf, screenUrlMap, middleUrlsOf } from './test-cases.mjs';
import { INFO, PROPOSAL, RESULTS, Unreadable, list, SKIP, sameFile, needKey, CODE_EXT, URL_ROOTS, PACKAGES, blankCode, argsSpan, findOpenCalls, findImports, urlMatches, whoNames, unmade, DONE, ADD_METHODS, SECRET_FILES, readSecrets, ownOf, hasSecret, secretEntries, secretProblems, ROLE_MAP, rolesOf, checkCounts, dataSentences, undecidedRows } from './e2e-code-scan.mjs';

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
const COUNTS = path.join(RESULTS, 'try', 'counts.json');
const TRY_REPORT = path.join(RESULTS, 'try', 'report.json');
const SETUP_REPORT = path.join(RESULTS, 'setup', 'report.json');
const PREP_REPORT = path.join(RESULTS, 'prep', 'report.json');
const AUTH_SETUP = e2ePath('.', 'lib/auth.setup.e2e.ts');
const USERS_MJS = e2ePath('.', 'lib/users.mjs');
let errors = [];
const fail = (m) => errors.push(m);
// 表の一覧を取り直さなかった理由のような、違反にしない知らせ。終わりにまとめて出す。
const notes = [];
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new Unreadable(`読めない: ${p}(${e.code})`); } };
const readJson = (p) => { const s = read(p); try { return JSON.parse(s); } catch { throw new Unreadable(`JSON の形でない: ${p}`); } };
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
// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  // テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」。行がないか「なし」のときは付けない)
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head : 'なし' };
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
// 値を囲む ` を外した字を返す関数。決まりは setting-up-e2e-test-data の check-e2e-setup.mjs と同じ。
const bareValue = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
// 準備情報の アカウント の欄。usersFile は既にある利用者のファイルのパスの字、addMethod はテスト専用の利用者の追加の仕方の文(setting-up-e2e-test-harness が書く)。
// 利用者の ID、役割、変数の名前、パスワードは準備情報に書かず、前の形の欄(passwordFile、accounts、usages)は持たない。
const USERS_FILE = e2ePath('e2e', 'secrets/users.env');
const OLD_ACCOUNT_KEYS = ['passwordFile', 'accounts', 'usages'];
// 準備情報の 1 つの値の欄(item の { value } か、字)の値を返す。
const itemValue = (x) => bareValue(x !== null && typeof x === 'object' ? x.value : x);
// 準備情報.json を読んだ値を返す。ないときと JSON でないときは null。
const infoOrNull = () => { try { return JSON.parse(fs.readFileSync(INFO, 'utf8')); } catch { return null; } };

// ── secrets の利用者の読み取り。check-preparation-gates.mjs、check-test-files.mjs、check-end-conditions.mjs が同じ形で使う。共通の関数は e2e-code-scan.mjs が持つ。──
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
    (await checkCounts(COUNTS, TRY_REPORT, INFO, { read, notes })).forEach(fail);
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
