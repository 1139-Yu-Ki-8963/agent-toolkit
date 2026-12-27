#!/usr/bin/env node
// 目的: 準備の検査で実行する確かめ(pins、telemetry、schema、table、report、prep、crud、paths、teardown、link、undecided、accounts、needs、verified、proposals、urls、counts、secrets、passwords、tryfiles、info、parts)を、確かめの名前ごとに行う。秘密の値は出さない
// 引数: "<e2e のフォルダ>" <確かめの名前> [<確かめごとの引数>...]
// 読むもの: <e2e のフォルダ> の下の info/準備情報.json、cases/<工程>/ のファイル、lib/ のファイル、work/ の記録、secrets/ の 2 つのファイル(値は出さない)、テストケースの JSON
// 書くもの: なし(合格の行と注記を標準出力に、失敗の行と直し方を標準エラーに出す)
// 終了コード: 0 は合格。1 は不合格。2 は呼び出しの誤りか、読むファイルがない
// 確かめの名前: schema、table、report、prep、paths、link、undecided、accounts、needs、verified、proposals、urls、counts、secrets、passwords、pins、telemetry、tryfiles、crud、teardown、info、parts。
// accounts、needs、verified、urls、counts、passwords、paths、teardown、info は、引数の準備情報.json(info/準備情報.json。形は references/準備情報.schema.json)を読む。
// accounts、verified、secrets、passwords は、secrets/users.env と secrets/generated.env を check-users-env.mjs の readSecrets と inspectSecrets で読む(値は出さず、<名前>、呼び名、場所、数だけを出す)。
// accounts と urls は、テストケースの JSON の引数に - を受け、JSON を渡さない形(setting-up-e2e-test-harness)で確かめる。verified は、工程の引数に - を受け、データ.requiredData の行を確かめない。
// prep と verified は、任意の最後の引数でテストケースの JSON を受け、呼び名に当たる利用者のいない役割(inspectSecrets の missingRoles)の呼び名を持つ ID の群を求めない。accounts は、括弧の全角と半角だけが違う _ROLE の利用者がいる呼び名(inspectSecrets の widthByRole)を注記に出す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readSecrets, inspectSecrets } from './check-users-env.mjs';
import { tryFileOwner } from './e2e-layout.mjs';
import { jsonTables, readJsonFile, rowHaystack, urlDecided } from './test-cases-json.mjs';
import { validatePlace, validatePlan, validateMatching } from './check-setup-json.mjs';
import { startOf, screenUrlMap, heldMap } from './test-cases.mjs';
import { sameFile, needKey, CODE_EXT, URL_ROOTS, blankCode, whoNames, unmade, DONE, ADD_METHODS, ownOf, hasSecret, usage, walk, bare, USERS_FILE, USER_PARTS, IN_TEST, exports, PATHS_GROUP, dataSentences, undecidedRows } from './e2e-code-scan.mjs';
import { loginUrlsFrom, checkOpenUrls, commonCommands, COMMON_FIX } from './e2e-setup-checks.mjs';

const [dir, cmd, ...args] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
if (!dir || !cmd) usage('引数が足りない', 'node check-e2e-setup.mjs "<e2e のフォルダ>" <確かめの名前> [引数...] の形で実行し直す');
try { process.chdir(dir); } catch { usage(`フォルダがない: ${dir}`, 'アプリのリポジトリの e2e/ のパスを渡して実行し直す'); }
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return usage(`読めない: ${p}`, 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)'); } };
// JSON のファイル(テストケース、テストデータの計画、突き合わせ)を、列の名前と行の字を持つ表の形で読む。読めないときは呼び出しの誤りにする。
function loadTables(file) {
  try { return jsonTables(file); } catch (e) { return usage(e.message, 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)'); }
}
// 見出し「-」は、ファイルの最初の表。
function table(file, heading) {
  const all = loadTables(file);
  const t = heading === '-' ? all[0] : all.find((x) => x.head === heading);
  if (!t) usage(`${file} に、見出し「${heading}」の下の表がない`);
  return t;
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(見出し「${t.head || '(最初の表)'}」の表)`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
const results = (files) => files.flatMap((f) => JSON.parse(read(f)).run.results.filter((x) => x.selected));
const splitIds = (v) => (v ?? '').split('、').map((s) => s.trim()).filter(Boolean);
const notes = [];

// テストケースの JSON の前提条件から、呼び名ごとの ID と、「データ:」の文(dataSentences で分けた文。末尾の「。」を除く)ごとの ID を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけを使い、形に合わない行の ID は loose に入れる。
function needsOf(casesFile) { return needsFrom(table(casesFile, '-')); }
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
    // 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけから、呼び名とデータの文を集めるため
    // 前提条件が別の行の ID か「前の行」を指す行は、行ごとに読めないので、提案に回る行(loose)とするため
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre) || /([A-Za-z]+-[0-9]+|前の行)/u.test(pre.replace(/(?:画面|だれ): [^。]+。/gu, ''))) { loose.push(r[ic]); continue; }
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
      if (!sameFile(file, casesFile)) keys(needsFrom(jsonTables(file)[0]).data).forEach((k) => others.add(k));
    } catch { /* 場所のファイルか JSON を読めない工程は、行を見分けられないので飛ばす */ }
  }
  return rows.filter((r) => { const k = needKey(r?.name, Array.isArray(r?.caseIds) ? r.caseIds : []); return mine.has(k) || !others.has(k); });
}

// 行の始まり(startOf)は、3 本のスキルが同じ中身で持つ scripts/test-cases.mjs の関数を使う。

// ── URL を開く呼び出しの確かめ、ここまで ──

// ── 値と画面の URL を決めていない行の確かめ、ここまで ──

// 前提条件の「画面:」の URL をテストケースが決めていない行(startOf の kind が undecided の行)と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが
// 利用者かデータを決めていない行)が、試しのテストのファイルを持たないかを見る。試しのテストは、この行の始まりに届かないので書かず、その行は表「テストケースの修正の提案」だけで扱う。
// 戻り値: 違反の行の配列。
function untriedRows(a, stage) {
  // 列の位置を、ID、前提条件、手順、準備の順で受けるため
  const [ic, pc, sc, rc] = ['ID', '前提条件', '手順', '準備'].map((n) => a.cols.indexOf(n));
  const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => /^試し-.+\.e2e\.[a-z]+$/u.test(n) && fs.statSync(`${d}/${n}`).isFile()) : []);
  // この工程の試しのファイルと ID の組。try-files のファイルは、持ち主の工程がこの工程のものだけを見る。
  const tries = [
    // 試しのファイルの名前から、「試し-」と「.e2e.」の間の ID を取り出すため
    ...ls(`cases/${stage}`).map((n) => ({ file: `cases/${stage}/${n}`, id: n.match(/^試し-(.+)\.e2e\./u)[1] })),
    ...ls('work/.e2e/try-files').map((n) => { const file = `work/.e2e/try-files/${n}`; const o = tryFileOwner(n, fs.readFileSync(file, 'utf8')); return { file, id: o?.stage === stage ? o.id : null }; }),
  ];
  const out = [];
  for (const r of a.rows) {
    const pre = r[pc] ?? '';
    // 「だれ:」の呼び名か「データ:」の文が仮-番号を持つ行を、利用者かデータを決めていない行とするため
    const why = startOf(pre, r[sc] ?? '', r[rc] ?? '').kind === 'undecided' ? '前提条件の「画面:」の URL をテストケースが決めていない行' : [...whoNames(pre), pre.match(/データ: (.+)。\s*$/)?.[1] ?? ''].some((n) => /仮-\d+/.test(n)) ? '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' : '';
    if (!why) continue;
    for (const f of tries.filter((t) => t.id === r[ic])) out.push(`${r[ic]}: ${why}に、試しのテストのファイル ${f.file} がある(試しを書かず、修正の提案だけにする)`);
  }
  return out;
}

// 準備情報.json を読む。JSON でないときは、呼び出しの誤りとして止める(終了コード 2)。
const infoOf = (file) => { try { return JSON.parse(read(file)); } catch { return usage(`${file}: JSON でない`); } };
// secrets の 2 つのファイルの利用者を読む(readSecrets の users。値を持つので出さない)。ファイルを読めないときは、呼び出しの誤り(終了コード 2)として止める。
function secretUsers() {
  try { return readSecrets('.').users; } catch (e) { return usage(`secrets/ のファイルを読めない(${e.code ?? '.env の形でない'})`); }
}
// テストケースの JSON の行のうち、利用者のいない役割を持つ呼び名(inspectSecrets の missingByName の呼び名)を持つ行の ID の集まりを返す。JSON がないときは空。
// その ID のテストは、ログインできないので保留か未完了になり、prep と verified は、その ID の群を求めない。
function unusedIds(casesFile) {
  if (!casesFile) return new Set();
  let missing;
  try { missing = inspectSecrets('.', casesFile).missingByName; } catch (e) { return usage(`secrets/ のファイルかテストケースの JSON を読めない(${e.code ?? '.env の形でない'})`); }
  const out = new Set();
  for (const [name, ids] of needsOf(casesFile).who) if (missing[name]) ids.forEach((id) => out.add(id));
  // テストデータの計画の欄「保留にした行」の行も、群を求めない
  heldIds(casesFile).forEach((id) => out.add(id));
  return out;
}
// cases/<工程>/テストデータの計画.json の欄「保留にした行」の ID の集まりを返す。計画がないか読めないときは空。
function heldIds(casesFile) {
  if (!casesFile || casesFile === '-') return new Set();
  try {
    const stage = readJsonFile(casesFile).工程;
    return new Set(heldMap(readJsonFile(path.join('cases', stage, 'テストデータの計画.json'))).keys());
  } catch { return new Set(); }
}
// 準備情報のカテゴリー cat の配列の欄 key を返す。配列でないときは違反にし、空の配列を返す。
const listOf = (info, cat, key) => { const v = info?.categories?.[cat]?.[key]; if (Array.isArray(v)) return v; fail(`準備情報.json に、配列 ${cat}.${key} がない`); return []; };
// 突き合わせの元の文で、テストケースの JSON が字のまま書いたパスワードの字の代わりに書く字。
const PASSWORD_MARK = '<パスワードの字>';
const common = commonCommands({
  args, read, fail, notes, results, infoOf, secretUsers,
  loadBuildInfo: () => import(new URL('./build-preparation-info.mjs', import.meta.url).href),
  loadReadInfo: () => import(new URL('./read-preparation-info.mjs', import.meta.url).href),
});
const COMMANDS = {
  // schema <place か plan か matching> <JSON>: 場所の JSON、テストデータの計画の JSON、突き合わせの JSON が、欄の抜け、空の値、決まった値の外の値、決まった欄の外の欄を持たない(check-setup-json.mjs と同じ検査)。
  schema() {
    const [kind, file] = args;
    const validators = { place: validatePlace, plan: validatePlan, matching: validateMatching };
    if (!validators[kind] || !file) usage('schema <place か plan か matching> <JSON>');
    let obj;
    try { obj = readJsonFile(file); } catch (e) { fail(e.message); return; }
    validators[kind](obj).forEach((e) => fail(`${file}: ${e}`));
  },
  // table <JSON> <見出し> [--allow-empty] [--keys <列> <基準の JSON> <基準の見出し> <基準の列>] [<列>=<正規表現> ...]
  table() {
    const [file, heading, ...rest] = args;
    if (!file || !heading) usage('table <JSON> <見出し> ...');
    const t = table(file, heading);
    let allowEmpty = false;
    for (let k = 0; k < rest.length; k++) {
      const a = rest[k];
      if (a === '--allow-empty') {
        allowEmpty = true;
      } else if (a === '--keys') {
        // --keys のあとの 4 つの引数(列、基準の JSON、基準の見出し、基準の列)を受けるため
        const [name, baseFile, baseHead, baseCol] = rest.slice(k + 1, k + 5);
        // 受けた 4 つの引数を、次の条件として読まないため
        k += 4;
        const base = values(table(baseFile, baseHead), baseCol);
        const got = values(t, name);
        for (const v of base) { const n = got.filter((x) => x === v).length; if (n !== 1) fail(`${v}: 行が ${n} 行ある(1 行のはず)`); }
        for (const v of new Set(got)) if (!base.includes(v)) fail(`${v}: 基準の表にない行`);
      } else {
        // 条件を「<列>=<正規表現>」の列の名前と正規表現に分けるため
        const m = a.match(/^([^=]+)=([\s\S]*)$/);
        if (!m) usage(`条件の形が違う: ${a}`);
        const c = col(t, m[1]);
        // 条件の正規表現を、日本語の字も 1 字として読む u の指定で作るため
        const re = new RegExp(m[2], 'u');
        // 列のすべての行の値が、条件の正規表現に合うかを見るため
        if (c >= 0) t.rows.forEach((r) => { if (!re.test(r[c] ?? '')) fail(`${r[0]}: 列「${m[1]}」が /${m[2]}/ に合わない`); });
      }
    }
    if (t.rows.length === 0 && !allowEmpty) fail(`見出し「${heading}」の表が 0 行`);
  },
  report: common.report,
  // prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]: 作るデータが「なし」でない行ごとに、群「[準備] <工程>-<ID>」のテストが合格。
  // テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行の ID(unusedIds)の群を求めない。
  prep() {
    const [plan, stage, report, casesFile] = args;
    if (!plan || !stage || !report) usage('prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]');
    const skip = unusedIds(casesFile);
    const t = table(plan, '-');
    const c = col(t, '作るデータ');
    const rs = results([report]).filter((x) => x.kind === 'test');
    for (const r of t.rows) {
      if (c < 0 || r[c] === 'なし' || skip.has(r[0])) continue;
      const name = `[準備] ${stage}-${r[0]}`;
      const mine = rs.filter((x) => x.titlePath[0] === name);
      if (mine.length === 0) fail(`${r[0]}: 「${name}」のテストがない`);
      for (const x of mine) if (x.status !== 'passed') fail(`${r[0]}: ${x.status}`);
    }
  },
  // link <テストケースの JSON> <突き合わせ>: つながる前の行が「なし」の行は、つながりが「なし」。ほかの行は「合う」か「合わない」か「割れたまま」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  // 「割れたまま」(判定者を追加しても同数のまま)は、setting-up-e2e-test-data の、判定の多数を決める step が今は書かない前の版の値(同数のまま残ったときは、ユーザーに続けるか中止するかを聞く)なので、値を許すだけとする。
  // 許すときは、その行が、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ。
  link() {
    const [casesFile, match] = args;
    if (!casesFile || !match) usage('link <テストケースの JSON> <突き合わせ>');
    const a = table(casesFile, '-');
    const b = table(match, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = loadTables(match).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    const pwhy = p ? p.cols.indexOf('根拠') : -1;
    const bug = b.cols.indexOf('不具合の候補');
    const split = (id) => pid >= 0 && pwhy >= 0 && p.rows.some((x) => x[pid] === id && String(x[pwhy] ?? '').startsWith('判定が割れたまま'));
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      // 前の行につながる行だけが、つながりに「合う」「合わない」「割れたまま」のどれかを持つため
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない|割れたまま)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない`);
      for (const [label, v] of [['つながり', row[ln]], ['不具合の候補', bug >= 0 ? row[bug] : '']]) if (v === '割れたまま' && !split(r[0])) fail(`${r[0]}: ${label}が「割れたまま」で、表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない`);
    }
  },
  // undecided <テストケースの JSON> <突き合わせ>: undecidedRows の確かめ(テストケースが値か画面の URL を決めていない行が、種類「値を決めていない」と、根拠の合う提案の行を持つ)と、
  // 画面の URL を決めていない行が、試しのテストのファイル(cases/<工程>/ の 試し-<ID>.e2e.* と work/.e2e/try-files/ の 試し-<工程>-<ID>.e2e.*)を持たない確かめ。
  undecided() {
    const [casesFile, match] = args;
    if (!casesFile || !match) usage('undecided <テストケースの JSON> <突き合わせ>');
    const a = table(casesFile, '-');
    const b = table(match, '-');
    if ([['ID', a], ['前提条件', a], ['準備', a], ['手順', a], ['期待結果', a], ['種類', b], ['ID', b]].some(([n, t]) => col(t, n) < 0)) return;
    undecidedRows(a, b, loadTables(match).find((x) => x.head === 'テストケースの修正の提案')).forEach(fail);
    untriedRows(a, readJsonFile(casesFile).工程).forEach(fail);
  },
  // accounts <テストケースの JSON か -> <準備情報.json>: 準備情報の アカウント.usersFile が e2e/secrets/users.env で、アカウント.addMethod が ADD_METHODS のどれかで始まる。
  // e2e.config.ts が ./lib/users.mjs から credentialsFromSecrets を読み、credentials: credentialsFromSecrets() を持ち、process.loadEnvFile を持たない(注記を除いたコードで見る)。
  // lib/users.mjs が USER_PARTS の 5 つを書き出す。secrets の 2 つのファイルが、形の問題(inspectSecrets の problems)を持たず、合わせて 1 人以上の利用者を持つ。
  // addMethod が「テストの中で作る」で始まるときは、lib/users.mjs が loginUsers(テストの前にいる利用者)を書き出し、lib/auth.setup.e2e.ts が users でなく loginUsers を回す。
  // JSON を渡したときは、前提条件の「だれ:」の呼び名に当たる利用者のいない役割(missingRoles)がない。addMethod が「追加できない: 」で始まるときは、違反にせず「利用者のいない呼び名」として出す。
  // 仮-番号を持つ呼び名(テストケースが利用者を決めていない呼び名)は、この確かめから除く。出すのは、<名前>、呼び名、数だけ。
  async accounts() {
    const [casesFile, infoFile] = args;
    if (!casesFile || !infoFile) usage('accounts <テストケースの JSON か -> <準備情報.json>');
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
    try { found = inspectSecrets('.', casesFile === '-' ? undefined : casesFile); } catch (e) { return usage(`secrets/ のファイルかテストケースの JSON を読めない(${e.code ?? '.env の形でない'})`); }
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
    if (casesFile === '-') return;
    for (const [role, near] of Object.entries(found.widthByRole ?? {})) notes.push(`利用者のいない呼び名: ${role}(括弧の全角と半角だけが違う _ROLE の利用者が ${near.join('、')} にいる。利用者は追加しない)`);
    // 全部の行が保留にした行である呼び名の、利用者のいない役割は、違反にせず注記に出す
    const held = heldIds(casesFile);
    const heldRoles = new Set();
    for (const [name, ids] of needsOf(casesFile).who) if (ids.length > 0 && ids.every((id) => held.has(id))) (found.missingByName?.[name] ?? []).forEach((r) => heldRoles.add(r));
    for (const role of found.missingRoles) {
      if (heldRoles.has(role)) notes.push(`利用者のいない呼び名: ${role}(この呼び名の行は、テストデータの計画の欄「保留にした行」にある)`);
      else if (addMethod.startsWith('追加できない: ')) notes.push(`利用者のいない呼び名: ${role}(アカウント.addMethod が「追加できない」)`);
      else fail(`呼び名「${role}」: _ROLE がこの呼び名の利用者が、secrets/users.env にも secrets/generated.env にもいない(テスト専用の利用者を追加する)`);
    }
  },
  // needs <テストケースの JSON> <準備情報.json> <突き合わせ>: テストケースの JSON の前提条件(形に合う行)から作った「データ:」の文ごとの ID が、
  // 準備情報の データ.requiredData(name が文と同じ 1 行の caseIds)と同じ。呼び名に当たる利用者は、accounts が見る。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  needs() {
    const [casesFile, infoFile, match] = args;
    if (!casesFile || !infoFile || !match) usage('needs <テストケースの JSON> <準備情報.json> <突き合わせ>');
    const info = infoOf(infoFile);
    const { data, loose, formed } = needsOf(casesFile);
    if (formed === 0) fail('テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = loadTables(match).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない`);
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const check = (label, rows0, keyName, want, one) => {
      for (const [k, ids] of want) {
        const rows = rows0.filter((r) => r[keyName] === k);
        // 同じ条件の 2 行以上の ID も合わせ、並びの順によらずに比べるため
        const got = [...new Set(rows.flatMap((r) => (Array.isArray(r.caseIds) ? r.caseIds : [])))].sort();
        // 並びの順によらずに比べるため
        const exp = [...ids].sort();
        if (rows.length === 0) fail(`${label}「${k}」の行がない(テストケースの JSON の ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の欄 caseIds が ${got.join('、') || '空'} で、テストケースの JSON から作った ${exp.join('、')} と違う`);
      }
      for (const r of rows0) if (!want.has(r[keyName])) fail(`${label}「${r[keyName]}」は、テストケースの JSON の前提条件にない`);
    };
    // 先に準備したほかの工程の行(stageRows)は比べない。
    check('要るデータの条件(データ.requiredData)', stageRows(listOf(info, 'データ', 'requiredData'), data, casesFile), 'name', data, true);
  },
  // verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]: secrets の 2 つのファイルの利用者ごとに、
  // 題名「<利用者の名前> でログインする」のテストが合格している。アカウント.addMethod が「テストの中で作る」で始まるときは、generated.env の利用者
  // (テストの中で作るので、ログインの setup を持たない利用者)を求めず、users.env の利用者だけを見る。データ.requiredData の欄 status が、すべての行で「できている」で、行ごとに根拠のテストが合格している。
  // 要るデータの行の根拠は、欄 caseIds の ID ごとの群「[準備] <工程>-<ID>」で、群のテストがすべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つ。
  // 条件が仮-番号を持ち、欄 notCreated を持つ行(テストケースがデータを決めていない行)は、作らずに残してよい。仮-番号を持たない行の notCreated は違反。
  // テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行の ID(unusedIds)の群を求めず、欄 caseIds のすべてがその ID の要るデータの行は、状態も求めない。
  // 工程が - のとき(JSON を渡さない setting-up-e2e-test-harness)は、利用者のログインだけを確かめ、データ.requiredData の行を確かめない。
  verified() {
    const [infoFile, stage, setup, prepReport, casesFile] = args;
    if (!infoFile || !stage || !setup || !prepReport) usage('verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]');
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
    const skip = unusedIds(casesFile);
    // テストケースの JSON を渡したときは、先に準備したほかの工程の行(stageRows)も求めない。
    const required = listOf(info, 'データ', 'requiredData');
    for (const r of casesFile ? stageRows(required, needsOf(casesFile).data, casesFile) : required) {
      const ids = Array.isArray(r.caseIds) ? r.caseIds : [];
      if (r.notCreated !== undefined && !unmade(r.name, r)) fail(`データ.requiredData ${ids.join('、')}: 欄 notCreated を持ち、条件「${r.name}」が仮-番号を持たない`);
      const live = ids.filter((id) => !skip.has(id));
      if (unmade(r.name, r) || (ids.length > 0 && live.length === 0)) continue;
      if (r.status !== DONE) { fail(`データ.requiredData ${ids.join('、')}: 状態が「${r.status}」`); continue; }
      for (const id of live) {
        const mine = rs.filter((x) => x.titlePath[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`データ.requiredData ${id}: 状態が「${DONE}」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  },
  // proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>: 表「テストケースの修正の提案」の列「承認」が、空か、前の写しの同じ ID、元の文、直す案の行と同じ「する」か「しない」である。
  // 前の写しで承認を持つ行は、今の表に同じ 3 つの組と同じ承認の行を持つ。同じ ID の行の元の文か直す案が変わったときは、違反にせず「承認が外れた提案」として出す。
  // 前の写しがないときと、前の写しが見出し「テストケースの修正の提案」の表を持たないときは、違反とする(作業のフォルダを書く step の prepare-e2e-folder.mjs は、突き合わせがまだないときも、見出しと列の行だけの前の写しを作る)。
  // 元の文が、テストケースの JSON の同じ ID の行にない提案(人が designing-black-box-test-cases で元の JSON を直したか、行を消した提案)と、画面の URL を決めていない提案のうち、元の JSON がその画面の URL を決めたものを「元の JSON で片づいた提案」と呼ぶ。
  // 前の写しで承認を持つ行が、元の JSON で片づいた提案なら、今の表から消えてよく、違反にせず「元の JSON で片づいた提案」として出す。
  // 今の表で承認を持つ行が、元の JSON で片づいた提案なら、違反とする(承認が「する」の行が残ると、automating-e2e-test-execution の、承認が「する」の提案を数える step が中止し続ける)。
  proposals() {
    const [match, prev, casesFile] = args;
    if (!match || !prev || !casesFile) usage('proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>');
    const H = 'テストケースの修正の提案';
    // 前の突き合わせの行と、ID、元の文、直す案の 3 つの列の字で同じ行かを見るため
    const KEY = ['ID', '元の文', '直す案'];
    const t = table(match, H);
    const ac = col(t, '承認');
    if (ac < 0 || KEY.map((n) => col(t, n)).some((c) => c < 0)) return;
    const key = (tb, r) => KEY.map((n) => r[tb.cols.indexOf(n)] ?? '').join('\u0000');
    const idOf = (tb, r) => r[tb.cols.indexOf('ID')];
    const mt = table(casesFile, '-');
    const mi = mt.cols.indexOf('ID');
    // 元の文の字「<パスワードの字>」は、テストケースの JSON が字のまま書いたパスワードを写さずに置き換えた字で、JSON と比べるときは、空でない字の並び(空白を含む)に当たるものとする。
    const inMd = (text, from) => new RegExp(from.split(PASSWORD_MARK).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'u').test(text);
    const settled = (tb, r) => { const row = mi < 0 ? undefined : mt.rows.find((x) => x[mi] === idOf(tb, r)); const from = r[tb.cols.indexOf('元の文')] ?? ''; return !row || !inMd(rowHaystack(row), from) || urlDecided(row, from, r[tb.cols.indexOf('根拠')] ?? ''); };
    for (const r of t.rows) if ((r[ac] ?? '') !== '' && settled(t, r)) fail(`${idOf(t, r)}: 承認が「${r[ac]}」で、元の文が ${casesFile} の同じ ID の行にないか、画面の URL が決まった(元の JSON で片づいた提案は、今の突き合わせから消す)`);
    if (!fs.existsSync(prev)) { fail(`${prev}: 前の突き合わせの写しがない(作業のフォルダを書く step の prepare-e2e-folder.mjs が、突き合わせの写しか、見出しと列の行だけの写しを作る)`); return; }
    const p = loadTables(prev).find((x) => x.head === H);
    if (!p || ![...KEY, '承認'].every((n) => p.cols.includes(n))) { fail(`${prev}: 見出し「${H}」の下に、列 ID、元の文、直す案、承認の表がない`); return; }
    const pa = p.cols.indexOf('承認');
    for (const r of t.rows) {
      const v = r[ac] ?? '';
      if (v === '') continue;
      const before = p.rows.find((x) => key(p, x) === key(t, r));
      // 承認の値の形を確かめるため
      if (!/^(する|しない)$/.test(v)) fail(`${idOf(t, r)}: 承認が「${v}」で、「する」か「しない」か未承認でない`);
      else if (!before) fail(`${idOf(t, r)}: 承認が「${v}」で、前の突き合わせに ID、元の文、直す案が同じ行がない(このスキルが追加する行の承認は 未承認 にする)`);
      else if ((before[pa] ?? '') !== v) fail(`${idOf(t, r)}: 承認が「${v}」で、前の突き合わせの同じ行の承認「${before[pa] ?? ''}」と違う`);
    }
    for (const x of p.rows) {
      const v = x[pa] ?? '';
      if (v === '') continue;
      const now = t.rows.find((r) => key(t, r) === key(p, x));
      if (now && (now[ac] ?? '') === v) continue;
      if (!now && settled(p, x)) { notes.push(`元の JSON で片づいた提案: ${idOf(p, x)}(前の承認「${v}」。元の文が元の JSON の同じ ID の行にないか、画面の URL が決まった)`); continue; }
      if (!now && t.rows.some((r) => idOf(t, r) === idOf(p, x))) { notes.push(`承認が外れた提案: ${idOf(p, x)}(前の承認「${v}」。元の文か直す案が変わった)`); continue; }
      fail(`${idOf(p, x)}: 前の突き合わせの承認「${v}」の行が、${now ? '承認を 未承認 か別の値にして' : '消されて'}、今の突き合わせに残っていない`);
    }
  },
  // urls <テストケースの JSON か -> <準備情報.json>: lib/、cases/、work/.e2e/try-files/ の中の、コードの拡張子のすべてのファイル(lib/auth.setup.e2e.ts を含む)を、
  // 準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。
  // JSON の引数が - のとき(JSON を渡さない setting-up-e2e-test-harness)は、テストケースの行がないものとして確かめる(auth.setup は準備情報の 2 つの URL だけを開き、ほかのファイルは URL を開かない)。
  urls() {
    // 列「手順」と「準備」の位置を、この順で受けるため
    const casesOf = (t, ic, pc) => { const [sc, rc] = [t.cols.indexOf('手順'), t.cols.indexOf('準備')]; return t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: (r[sc] ?? '').replaceAll('<br>', ' '), prep: r[rc] ?? '' })); };
    const [casesFile, infoFile] = args;
    if (!casesFile || !infoFile) usage('urls <テストケースの JSON か -> <準備情報.json>');
    const info = infoOf(infoFile);
    const login = loginUrlsFrom(info);
    const screens = screenUrlMap(info);
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    if (casesFile === '-') { checkOpenUrls({ stage: '-', cases: [], files, login }).forEach(fail); return; }
    // 1 行目の見出し「# <工程>のテストケース」から、テストのファイルのパスに入れる工程を取り出すため
    let stage;
    try { stage = readJsonFile(casesFile).工程; } catch (e) { usage(e.message); }
    if (typeof stage !== 'string' || stage === '') usage(`テストケースの JSON の欄「工程」が空か、文字列でない: ${casesFile}`);
    const t = table(casesFile, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    if (ic < 0 || pc < 0) return;
    // try-files のファイルの持ち主の工程を引くため
    const tryOwner = (f) => (path.posix.dirname(f.path) === 'work/.e2e/try-files' ? tryFileOwner(path.posix.basename(f.path), f.text) : null);
    // 先に準備したほかの工程の置き場(cases/<ほかの工程>/)のファイルと、その工程の試しのファイルは、その工程の場所のファイルが指すテストケースの JSON の行で確かめる。
    // 場所のファイルか JSON を読めない置き場のファイルは、いまの工程の行で確かめる(ID を持たないので、URL を開くと違反になる)。
    for (const d of fs.existsSync('cases') ? fs.readdirSync('cases') : []) {
      if (d === stage) continue;
      let other;
      try { other = jsonTables(JSON.parse(fs.readFileSync(path.join('cases', d, 'テストケースの場所.json'), 'utf8'))['テストケースの JSON'].trim())[0]; } catch { continue; }
      if (!other) continue;
      const [oi, op] = [other.cols.indexOf('ID'), other.cols.indexOf('前提条件')];
      if (oi < 0 || op < 0) continue;
      const theirs = files.filter((f) => f.path.startsWith(`cases/${d}/`) || tryOwner(f)?.stage === d);
      checkOpenUrls({ stage: d, cases: casesOf(other, oi, op), files: theirs, login, screens }).forEach(fail);
      for (const f of theirs) files.splice(files.indexOf(f), 1);
    }
    const cases = casesOf(t, ic, pc);
    checkOpenUrls({ stage, cases, files, login, screens }).forEach(fail);
  },
  counts: common.counts,
  // secrets [<テストケースの JSON>]: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_ID と _PASSWORD の 6 文字以上の値を、
  // info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ から探し、ファイルと種類の数だけを出す。テストケースの JSON を渡したときは、そのファイルだけを探す先から外す。
  // 同じ <名前> が 2 つのファイルの両方にあるときと、git のリポジトリの中で secrets/ が git の除外にないときも違反にする。
  secrets() {
    const [casesFile] = args;
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const skip = casesFile ? real(casesFile) : null;
    const users = secretUsers();
    const inUsers = new Set(users.filter((u) => u.file === 'users.env').map((u) => u.key));
    for (const u of users) if (u.file === 'generated.env' && inUsers.has(u.key)) fail(`${u.key}: secrets/users.env と secrets/generated.env の両方にある(1 か所だけに置く)`);
    const inRepo = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status === 0;
    // secrets/ のフォルダが除外に当たるかを聞くのは、*.env のような行だけがあるときに、secrets/ のほかのファイルが git に載るのを見つけるため。users.env も聞くのは、git に載せたあとのファイルを見つけるため
    if (inRepo && (spawnSync('git', ['check-ignore', '-q', '--no-index', 'secrets/']).status !== 0 || spawnSync('git', ['check-ignore', '-q', 'secrets/users.env']).status !== 0)) fail('secrets/ が git の除外にない(git の除外に、git のルートからのパスで e2e/secrets/ を追加する)');
    // 追加した利用者の ID は、利用者の名前と同じ字になる(E2E_ADMIN の ID と名前は e2e-admin)。名前は出してよい字なので、名前と同じ ID は探さない。
    const vals = users.flatMap((u) => [u.id === u.name ? '' : u.id, u.password].filter((v) => typeof v === 'string' && v.length >= 6).map((v) => [v, ownOf(u)]));
    for (const f of walk(['info', 'lib', 'cases', 'reports', 'e2e.config.ts', path.join('work', '.e2e', 'try-files')])) {
      if (skip && real(f) === skip) continue;
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = new Set(vals.filter(([v, own]) => hasSecret(s, v, own)).map(([v]) => v)).size;
      if (n > 0) fail(`${f}: 秘密の値が ${n} 種類ある`);
    }
  },
  passwords: common.passwords,
  pins: common.pins,
  telemetry: common.telemetry,
  // tryfiles [<工程>]: cases/<工程>/ に、名前が「試し-」で始まるファイルがない。<工程> を渡すと、ほかの工程の残りにそう書く。
  tryfiles() {
    const [stage] = args;
    const dirs = fs.existsSync('cases') ? fs.readdirSync('cases').map((d) => `cases/${d}`).filter((d) => fs.statSync(d).isDirectory()) : [];
    for (const d of dirs) for (const f of fs.readdirSync(d).filter((n) => n.startsWith('試し-'))) fail(`${d}/${f}: 試しのファイルが残っている${stage && d !== `cases/${stage}` ? '(ほかの工程の残り。その工程の準備で移すか、e2e のフォルダの外に移す)' : ''}`);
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
      // 「なし」の url と、「/:名前」の形の可変の部分を持つ url を、確かめるパスから外すため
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
  schema: '上の行が挙げた JSON の欄を、リファレンス「テストデータの計画と突き合わせの形」の決まった形に合わせて直す',
  table: '上の行が挙げた表のファイルの行と列を、リファレンス「テストデータの計画と突き合わせの形」の雛形に合わせて直す',
  prep: '上の行が挙げた ID の群を、cases/<工程>/準備の確かめ.e2e.ts に追加するか直し、npm run prep:check -- lib/ cases/<工程>/ を実行し直す',
  link: '上の行が挙げた ID の行の列「つながり」と、表「テストケースの修正の提案」の行を、リファレンス「テストデータの計画と突き合わせの形」に合わせて直す',
  undecided: '上の行が挙げた ID の種類と提案の行を直し、試しのファイルがあれば消す',
  needs: '上の行が挙げた info/準備情報.json の データ.requiredData の行を、元の JSON の前提条件に合わせて直す',
  proposals: '上の行が挙げた ID の行の承認、元の文、直す案を、前の写しの同じ行に合わせて戻す',
  urls: '上の行が挙げたファイルの URL を開く呼び出しを、前提条件の「画面:」の URL 1 つだけの形に直す',
  paths: '上の行が挙げたパスを、アプリの設定で公開パスの頭を確かめて、info/準備情報.json の 画面.facts の行「公開パスの頭」と、画面.screens の url か ログイン.urls の 2 つの URL を、頭を含めた実際に開ける形に直し、npm run prep:check -- lib/ cases/<工程>/ を実行し直す',
};
await COMMANDS[cmd]();
// 失敗の文は標準エラーに、注記と合格の行は標準出力に出すため
for (const e of errors) console.error(e);
for (const n of notes) console.log(n);
if (errors.length > 0) console.error(`問題あり: ${cmd} ${errors.length} 件。直し方: ${FIX[cmd] ?? '上の行が挙げた箇所を直す'}`);
else console.log(`問題なし: ${cmd}`);
process.exit(errors.length > 0 ? 1 : 0);
