#!/usr/bin/env node
// 目的: 2 つの準備のスキル(setting-up-e2e-test-data と setting-up-e2e-test-harness)の check-e2e-setup.mjs が同じ中身で使う、画面を開く呼び出しの確かめと、確かめの名前ごとの共通の処理。2 つのスキルが同じ中身の写しを持つ
// 引数: なし(確かめのスクリプトが読む)
// 読むもの: 呼び出し元が渡すファイルと値、確かめの対象の e2e のフォルダのファイル(秘密の値は出さない)
// 書くもの: なし
// 終了コード: なし(読み込むだけの部品)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { e2ePath, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { startOf, middleUrlsOf } from './test-cases.mjs';
import { CODE_EXT, URL_ROOTS, PACKAGES, blankCode, argsSpan, findOpenCalls, findImports, urlMatches, ownOf, hasSecret, usage, walk, bare, placeholder, exports, CRUD_GROUP, CRUD_TESTS, PART_KINDS, checkCounts } from './e2e-code-scan.mjs';

// ── URL を開く呼び出しの確かめ。setting-up-e2e-test-data の check-e2e-setup.mjs と同じ形の写し。──
// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
export function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  // テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」。行がないか「なし」のときは付けない)
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head.trim() : 'なし' };
}

// テストケースの JSON の行から、ID ごとの開いてよい URL(startOf の urls)を作る。テストケースが始まりの URL を決めていない行は、
// どの URL も開かせない(その行は、表「テストケースの修正の提案」に回し、準備の検査 6 の undecided が確かめる)。戻り値: ID から URL の配列への Map。
export function startUrls(cases, head = 'なし') {
  const urls = new Map();
  // テストのファイルは app.open に頭を付けた URL を渡すので、開いてよい URL も頭を付けた形にするため
  for (const { id, pre, steps, prep } of cases) urls.set(id, startOf(pre, steps, prep, head).urls);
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
// screens は、準備情報の 画面.caseScreens から作った { 画面の名前 → URL } の Map(screenUrlMap)。
// 工程が「総合」で、手順の文が「」で画面の名前を名指しし、その名前が screens にあるときだけ、その手順の注記(// <番号>. )の下で、その URL も開いてよい。
export function checkOpenUrls({ stage, cases, files, login, roots = URL_ROOTS, screens = new Map() }) {
  const urls = startUrls(cases, login.head);
  // 手順の文を番号で引く配列にし(1 番目が手順 1)、middleUrlsOf が総合の手順ごとの URL を決める
  const stepList = (text) => { const a = []; for (const m of String(text ?? '').matchAll(/(?:^|\s)(\d+)\. ([\s\S]*?)(?=\s\d+\. |$)/g)) a[Number(m[1]) - 1] = m[2].trim(); return Array.from(a, (x) => x ?? ''); };
  const middle = new Map(cases.map((c) => [c.id, middleUrlsOf(stage, stepList(c.steps), screens, login.head)]));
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
      // 呼び出しの前の、最後の手順の注記(// <番号>. )の番号を、総合の手順の途中の URL を許す手順にするため
      const stepNo = id ? Number([...f.text.slice(0, c.at).matchAll(/^[ \t]*\/\/\s*(\d+)\.\s/gm)].pop()?.[1] ?? 0) : 0;
      const mid = id ? (middle.get(id) ?? []).filter((m) => m.no === stepNo).map((m) => m.url) : [];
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

// 2 つの準備のスキルが同じ中身で持つ確かめ。引数と、読み方と、失敗の集め方は、呼び出し元の check-e2e-setup.mjs が渡す。
export function commonCommands({ args, read, fail, notes, results, infoOf, secretUsers, loadBuildInfo, loadReadInfo }) {
  return {
  // report <report.json>...: 選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない。
  report() {
    if (args.length === 0) usage('report <report.json>...');
    for (const file of args) {
      const r = JSON.parse(read(file)).run;
      const s = r.summary;
      if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
      for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      if (s.selected === 0 || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
      if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
    }
  },
  // counts <counts.json> <report.json> <準備情報.json>: checkCounts の確かめ(件数が前とあとで同じで、表の一覧が DB のカタログから取ったもので、
  // 消した行が準備情報の データ.cleanupRows の表の行)。counts.json がないときも不合格にする。
  async counts() {
    const [file, report, infoFile] = args;
    if (!file || !report || !infoFile) usage('counts <counts.json> <report.json> <準備情報.json>');
    (await checkCounts(file, report, infoFile, { read, notes })).forEach(fail);
  },
  // passwords <準備情報.json>: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_PASSWORD の値(空でないもの)が、
  // 利用者の名前と _ROLE の値、lib/ と cases/ の下の *.e2e.ts のテストの題名(test(、test.setup(、describe( の最初の文字列)、準備情報のすべての文字の値のどれかに、
  // 部分の字として含まれるときに(テストの題名のほかの場所では、同じ利用者の ID と _ROLE の字の中の一致を、hasSecret で数えない)、<名前> と、当たった場所(利用者の名前か役割か、準備情報の欄の道筋か、ファイルと行)だけを出して不合格にする。当たった字は、パスワードを含むので出さない。
  passwords() {
    const [infoFile] = args;
    if (!infoFile) usage('passwords <準備情報.json>');
    const info = infoOf(infoFile);
    const users = secretUsers();
    const pws = users.filter((u) => typeof u.password === 'string' && u.password !== '').map((u) => [`E2E_USER_${u.key}_PASSWORD`, u.password, ownOf(u)]);
    const places = [];
    for (const u of users) {
      places.push([`${u.file} の ${u.key} の利用者の名前`, u.name]);
      if (u.role) places.push([`${u.file} の ${u.key} の _ROLE`, u.role]);
    }
    for (const f of walk(['lib', 'cases']).filter((x) => x.endsWith('.e2e.ts'))) {
      const text = fs.readFileSync(f, 'utf8');
      // テストの題名にパスワードの値が含まれていないかを見て、当たった字でなくファイルと行を出すため
      // e2e は、題名の中のパスワードと同じ字を伏せ字にして題名が合わなくなるので、題名は同じ利用者の字を除かずに見る(3 つ目の値 true)
      for (const m of text.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) places.push([`${f}:${text.slice(0, m.index).split('\n').length} のテストの題名`, m[2], true]);
    }
    (function strings(v, p) {
      if (typeof v === 'string') { if (v) places.push([`準備情報の文字 ${p}`, v]); }
      else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${p}.${k}`);
    })(info, '$');
    const seen = new Set();
    for (const [name, val, own] of pws) {
      for (const [where, text, title] of places) {
        if (!(title ? text.includes(val) : hasSecret(text, val, own))) continue;
        const msg = `パスワードの変数 ${name} の値が、${where} に含まれる(当たった字は出さない。そのパスワードか、名前か役割か題名を変える)`;
        if (!seen.has(msg)) { seen.add(msg); fail(msg); }
      }
    }
  },
  // pins: 版が固定の形で、lockfile と同じで、.npmrc が 2 つの設定を持つ。
  // node_modules が、環境に既に入っている e2e の node_modules へのリンクのとき(e2e を入れる step の、既に入っている e2e を使う形)は、package-lock.json を求めず、
  // リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)。
  pins() {
    const p = JSON.parse(read('package.json'));
    const deps = { ...p.dependencies, ...p.devDependencies };
    let linked = false;
    try { linked = fs.lstatSync('node_modules').isSymbolicLink(); } catch { linked = false; }
    const lock = linked && !fs.existsSync('package-lock.json') ? null : JSON.parse(read('package-lock.json'));
    if (!deps.e2e) fail('package.json に e2e がない');
    for (const [n, v] of Object.entries(deps)) {
      // ^ や ~ のない版で、入る部品の版を 1 つに決めるため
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
  },
  // telemetry: 保存した利用データの送信の設定が止めた状態で、e2e の telemetry の出力が Status: disabled を持つ。
  telemetry() {
    const j = JSON.parse(read('.config/e2e/telemetry.json'));
    if (j.enabled !== false) fail('.config/e2e/telemetry.json の enabled が false でない');
    const r = spawnSync(process.execPath, ['lib/run-e2e.mjs', 'telemetry'], { encoding: 'utf8' });
    // 送信が止まっていることを確かめるため
    if (r.status !== 0 || !/Status: disabled/.test(r.stdout ?? '')) fail('e2e の telemetry の出力が「Status: disabled」を持たない');
  },
  // crud <report.json>: 群「[準備] テスト用の DB の操作」が、題名の決まった 5 つのテストを持ち、群のテストがすべて合格している。
  crud() {
    const [report] = args;
    if (!report) usage('crud <report.json>');
    const mine = results([report]).filter((x) => x.kind === 'test' && x.titlePath[0] === CRUD_GROUP);
    // 前の版が書いた題名(「足して読める」)も受け付ける。
    for (const t of CRUD_TESTS) if (!mine.some((x) => x.titlePath[x.titlePath.length - 1].replace('行を足して読める', '行を追加して読める') === t)) fail(`群「${CRUD_GROUP}」に、テスト「${t}」がない`);
    for (const x of mine) if (x.status !== 'passed') fail(`${x.titlePath.join(' > ')}: ${x.status}`);
  },
  // teardown <準備情報.json>: lib/users.mjs が addUser と removeUsers を書き出し、lib/services/ のコードが、終わりの件数(after)を書いたあとで removeUsers を呼ぶ。
  // removeUsers は、secrets/generated.env の利用者(追加した利用者)だけを消す(lib/users.mjs の雛形のとおり)。
  // 2 つの関数は、lib/data.ts の DB の操作と同じ接続を引数で受け、サービスは、その接続を渡して呼ぶ(addUser(<役割>, db)、removeUsers(db))。
  // 環境.shape.shape が「実行のたびに立てて止める」のときは、テスト用の DB を消す。sqlite は、試しを実行したあとに DB のファイル(データ.db.command)が残っていず、
  // 表の写し(データ.counting.dbFile)を持つ。ほかの DB は、lib/services/ のコードが、ボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)を持つ。
  teardown() {
    const [file] = args;
    if (!file) usage('teardown <準備情報.json>');
    const c = infoOf(file).categories ?? {};
    const users = fs.existsSync('lib/users.mjs') ? blankCode(read('lib/users.mjs')) : '';
    for (const n of ['addUser', 'removeUsers']) {
      if (!exports(users, n)) fail(`lib/users.mjs: 追加した利用者を${n === 'addUser' ? '追加する' : '消す'}関数 ${n} を export しない`);
      // 利用者を、lib/data.ts の DB の操作と同じ接続で追加して消すため
      else if (!new RegExp(`\\bfunction\\s+${n}\\s*\\(\\s*[A-Za-z_$]|\\b${n}\\s*=\\s*(?:async\\s*)?\\(\\s*[A-Za-z_$]`).test(users)) fail(`lib/users.mjs: ${n} が、DB の接続を受ける引数を持たない(lib/data.ts の DB の操作と同じ接続を受ける)`);
    }
    const svc = walk([path.join('lib', 'services')]).filter((f) => CODE_EXT.test(f)).map((f) => [f.split(path.sep).join('/'), blankCode(read(f))]);
    // 止まるときに追加した利用者を消すサービスがあるかを見るため
    const calls = svc.filter(([, s]) => /removeUsers\s*\(/.test(s));
    if (calls.length === 0) fail('lib/services/: removeUsers を呼ぶサービスがない(止まるときに、追加した利用者を消す)');
    // 接続を受ける関数を、接続なしで呼ぶサービスを見つけるため
    for (const [f, s] of svc) for (const m of s.matchAll(/\b(addUser|removeUsers)\s*\(\s*\)/g)) fail(`${f}: ${m[1]} を、DB の接続を渡さずに呼んでいる(${m[1] === 'addUser' ? 'addUser(<役割>, db)' : 'removeUsers(db)'} の形で呼ぶ)`);
    for (const [f, s] of calls) if (s.lastIndexOf('removeUsers(') < s.lastIndexOf('after')) fail(`${f}: removeUsers を、終わりの件数(after)を書く前に呼んでいる(件数の確かめの前と後がずれる)`);
    if (c.環境?.shape?.shape?.value !== '実行のたびに立てて止める') return;
    const kind = c.データ?.db?.kind?.value;
    if (kind === 'sqlite') {
      const live = String(c.データ?.db?.command?.value ?? '').trim();
      const copy = String(c.データ?.counting?.dbFile?.value ?? '').trim();
      if (live && fs.existsSync(live)) fail(`${live}: テスト用の DB のファイルが、止めたあとに残っている(サービスは、表の写しを作ってから消す)`);
      if (!copy || copy === 'なし' || copy === live) fail(`${file}: データ.counting.dbFile が、表の写し(例: work/logs/counts-db.sqlite)を指していない`);
      return;
    }
    const all = svc.map(([, s]) => s).join('\n');
    // 止めるときにテスト用の DB をボリュームごと消すかを見るため
    if (!/\bdown\b[\s\S]{0,80}?(['"\s]-v\b|--volumes)|volume['"]?\s*,\s*['"]rm\b|volume rm\b|\bsupabase\b[\s\S]{0,40}?\bstop\b[\s\S]{0,80}?--no-backup\b/.test(all)) fail('lib/services/: 止めるときに、テスト用の DB をボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)がない');
  },
  // info <準備情報.json>: 準備情報が references/準備情報.schema.json の形(16 のカテゴリー、欄、状態の 3 つの値、根拠、題名)に合い、
  // 画面の部品.components の name が PART_KINDS の 5 つを持ち、画面の言語が BCP 47 の語で、configSpec がその locale を持ち、
  // データ.db の checkColumn が「<表>: <文字の列>」の形で、marker が E2E- で始まり、どの文字列の値も「<…>」の雛形の字のままでない。
  async info() {
    const [file] = args;
    if (!file) usage('info <準備情報.json>');
    const data = infoOf(file);
    const { validate } = await loadBuildInfo();
    const { fillEmpty } = await loadReadInfo();
    // 前の版が空の字で書いた値では止まらないように、埋めてから確かめる
    const errs = validate(fillEmpty(data).data);
    errs.forEach((e) => fail(`${file}: ${e}`));
    if (errs.length > 0) return;
    const c = data.categories;
    for (const k of PART_KINDS) if (!c.画面の部品.components.some((r) => r.name.includes(k))) fail(`画面の部品.components に、name が「${k}」を持つ行がない`);
    const lang = c.画面.language.locale.value;
    // e2e.config.ts の locale に渡せる BCP 47 の語にするため
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) fail(`画面.language.locale が「${lang}」で、ja-JP のような BCP 47 の語でない`);
    else if (!c.画面.language.configSpec.value.includes(`locale: '${lang}'`)) fail(`画面.language.configSpec が、locale: '${lang}' を持たない`);
    const use = c.データ.db.checkColumn.value;
    // lib/準備の確かめ.e2e.ts が使う表と列を、欄から 1 つに決めるため
    if (!/^[^:\s][^:]*:\s*\S/u.test(use)) fail(`データ.db.checkColumn が「${use}」で、「<表>: <文字の列>」の形でない`);
    const mark = c.データ.db.marker.value;
    if (!mark.startsWith('E2E-')) fail(`データ.db.marker が「${mark}」で、E2E- で始まらない`);
    (function walkValue(v, p) {
      if (typeof v === 'string') { if (placeholder(v)) fail(`${p}: 中身が「<…>」のまま`); }
      else if (Array.isArray(v)) v.forEach((x, i) => walkValue(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkValue(x, `${p}.${k}`);
    })(data, '$');
  },
  // parts <準備情報.json>: 欄「プロジェクトが持つ部品」の 1 件ごとに、ファイルがあり、頭に雛形の名前と版の行とプロジェクトの行を持ち、版が欄 version と同じで、
  // lastCheck が決まった形であることと、lib/ と screens/ の下の、頭にプロジェクトの行を持つファイルが、すべて一覧にあることを確かめる。
  parts() {
    const [file] = args;
    if (!file) usage('parts <準備情報.json>');
    const list = infoOf(file)['プロジェクトが持つ部品'];
    if (!Array.isArray(list)) { fail(`${file}: 欄「プロジェクトが持つ部品」がない`); return; }
    const PROJECT = '// プロジェクトが持つ。スキルは上書きしない';
    // 頭の行を、プロジェクトの行と雛形の行を置く頭の 5 行の中だけで探すため
    const head = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').slice(0, 5) : null);
    for (const x of list) {
      const h = head(x.file);
      if (!h) { fail(`${x.file}: 一覧にあるのに、ファイルがない`); continue; }
      if (!h.includes(PROJECT)) fail(`${x.file}: 頭に行「${PROJECT}」がない`);
      // 頭の行「// 雛形: <雛形の名前> <版>」から、書いたときの雛形の版を読むため
      const m = h.join('\n').match(/^\/\/ 雛形: (.*) ([0-9]+\.[0-9]+\.[0-9]+)$/m);
      // 雛形から書いていないファイル(automating-e2e-test-execution が追加した部品など)は、一覧の版が「なし」で、頭に雛形の行を持たない
      if (!m && x.version !== 'なし') fail(`${x.file}: 頭に行「// 雛形: <雛形の名前> <版>」がない`);
      else if (!m) { /* 版「なし」は、比べる版がない */ }
      else if (m[2] !== x.version) fail(`${x.file}: 頭の版 ${m[2]} が、一覧の版 ${x.version} と違う`);
      // 最後に確かめた結果を、形のファイル references/準備情報.schema.json の lastCheck と同じ 3 つの形に限るため
      if (!/^(合格|未確認|不合格: .+)$/.test(x.lastCheck ?? '')) fail(`${x.file}: 最後に確かめた結果「${x.lastCheck}」が、合格、未確認、「不合格: <理由>」のどれでもない`);
    }
    const listed = new Set(list.map((x) => x.file));
    for (const root of ['lib', 'screens']) for (const p of walk([root])) if ((head(p) || []).includes(PROJECT) && !listed.has(p.split(path.sep).join('/'))) fail(`${p}: プロジェクトが持つファイルなのに、欄「プロジェクトが持つ部品」にない`);
  },
  };
}

// 2 つの準備のスキルで同じ直し方の文
export const COMMON_FIX = {
  report: 'e2e の実行の結果(report.json)の落ちたテストを、落ちた理由から直し、同じコマンドで実行し直す',
  accounts: '上の行が挙げた e2e.config.ts、lib/users.mjs、secrets/ のファイルを、リファレンス「準備のファイルの書き方」の章「lib/users.mjs の雛形」に合わせて直す',
  verified: '上の行が挙げた利用者かデータの確かめのテストを直して合格させ、info/準備情報.json の状態を直す',
  counts: '上の行が挙げた件数か info/準備情報.json の データ.counting と データ.cleanupRows を、work/logs/counts.json に合わせて直し、サービスを直して実行し直す',
  secrets: '上の行が挙げたファイルから秘密の値を消し、git の除外に、git のルートからのパスで e2e/secrets/ を追加する',
  passwords: '上の行が挙げた場所の題名か準備情報の値を変えるか、使う人にパスワードを変えてもらう',
  pins: 'package.json と package-lock.json と .npmrc の版を、^ と ~ のない同じ版にそろえて入れ直す',
  telemetry: 'lib/run-e2e.mjs と .config/e2e/telemetry.json を、利用データの送信を止める形に直す',
  tryfiles: 'cases/<工程>/ の「試し-」で始まるファイルを work/.e2e/try-files/ に 試し-<工程>-<ID>.e2e.ts の名前で移し、import のパスの頭を ../../../lib/ にする',
  crud: '群「[準備] テスト用の DB の操作」の落ちたテストを、lib/data.ts とサービスから直して実行し直す',
  teardown: 'lib/users.mjs の addUser と removeUsers の引数と、lib/services/ の呼び出しの順を、リファレンス「準備のファイルの書き方」に合わせて直す',
  info: '上の行が挙げた info/準備情報.json の欄を、リファレンス「準備情報の雛形」の形に合わせて直す',
  parts: '上の行が挙げたファイルの頭の行と、info/準備情報.json の欄「プロジェクトが持つ部品」を合わせて直す',
};
