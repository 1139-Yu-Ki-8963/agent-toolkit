#!/usr/bin/env node
// build-preparation-info.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
// HTML を作るテストは、試作の e2e のフォルダの node_modules(eta と minisearch)があるときだけ、一時の e2e のフォルダにシンボリックリンクを張って実行する。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATEGORY_NAMES, SUBTITLE, validate } from '../build-preparation-info.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build-preparation-info.mjs');
const MODULES = '/Users/MacPro/Projects/worktrees/oradora-battle-base-e2e-base/e2e-wiki-試作/node_modules';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'build-info-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

// 準備情報.json の最小の形(架空のアプリ「注文の店」)。SCHEMA に合い、info の確かめも通る値を持つ。
const EV = [{ source: { file: 'README.md', line: 1 } }];
const v = (value) => ({ value, evidence: EV });
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];
const minimal = () => ({
  meta: { title: '注文の店 E2E テスト準備情報', subtitle: SUBTITLE, app: '注文の店', sources: ['README.md'] },
  categories: {
    環境: { shape: { shape: v('実行のたびに立てて止める'), runningUrl: v('なし') }, facts: [], processes: [] },
    ログイン: { urls: { loginUrl: v('/login'), homeUrl: v('/orders') }, facts: [], elements: [] },
    アカウント: {
      accounts: [{ id: 'clerk', name: '店員のアカウント', e2eName: 'clerk', kind: 'テスト専用の利用者', use: '使う', role: '店員', team: 'なし', username: 'e2e-clerk', passwordVar: 'E2E_USER_CLERK_PASSWORD', howCreated: 'e2e の seed で足す', howToAdd: '管理の API で足す', status: 'できている', evidence: EV }],
      passwordFile: v('ない'), usages: [], facts: [],
    },
    画面: { language: { locale: v('ja-JP'), configSpec: v("web({ browser: 'chromium', locale: 'ja-JP' })") }, facts: [], screens: [], caseScreens: [] },
    画面の部品: { components: PART_KINDS.map((k, i) => ({ id: `c${i}`, name: k, structure: '画面の中の部品', locator: "getByRole('button')", wait: '出るまで待つ', quirk: 'なし', evidence: EV })) },
    データ: {
      kinds: [],
      db: { kind: v('sqlite'), command: v('sqlite3 .e2e-db/test.db'), checkColumn: v('orders: note'), marker: v('E2E-土台-') },
      counting: { listQuery: v("SELECT name FROM sqlite_master WHERE type = 'table'"), dbFile: v('なし') },
      cleanupRows: [], dbAccess: [], states: [], requiredData: [],
    },
    アプリの前提: { premises: [] },
    テストの実行: { commands: [{ id: 'run-all', name: 'すべてのテストを実行する', command: 'npm run e2e', cwd: 'e2e', status: '確かめていない', evidence: EV }], rules: [], outsideSandbox: [] },
    根拠: { files: [{ id: 'readme', name: 'README.md', what: '起動の手順', ref: 'README.md', evidence: EV }] },
    情報の置き場所: { locations: [] },
    初回の準備: { prerequisites: [], steps: [] },
    依存と外部サービス: { deps: [] },
    既知の初期状態: { facts: [] },
    確認の方法: { checks: [{ id: 'login', name: 'ログインできる', status: 'まだ', result: 'まだ実行していない', evidence: EV }], next: [] },
    つまずきやすい点: { pitfalls: [] },
    用語: { terms: [] },
  },
});
// e2e のフォルダを作り、準備情報.json を書いて、そのパスを返す。
let n = 0;
const e2eDir = (data) => {
  const dir = path.join(tmp, `app-${n++}`, 'e2e');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "private": true }\n');
  fs.writeFileSync(path.join(dir, '準備情報.json'), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  return dir;
};

try {
  // validate
  const ok = validate(minimal());
  check('validate は最小の準備情報で空の配列を返す', Array.isArray(ok) && ok.length === 0, ok.join('\n'));
  check('最小の準備情報は 16 のカテゴリーを持つ', Object.keys(minimal().categories).length === 16 && CATEGORY_NAMES.length === 16);
  const d1 = minimal();
  delete d1.categories.画面.language.configSpec;
  delete d1.meta.app;
  const e1 = validate(d1);
  check('validate は欄が欠けると違反を返す', e1.some((x) => /\$\.categories\.画面\.language: 欄 configSpec がない/.test(x)) && e1.some((x) => /\$\.meta: 欄 app がない/.test(x)), e1.join('\n'));
  const d2 = minimal();
  d2.categories.アカウント.accounts[0].status = '通った';
  d2.categories.確認の方法.checks[0].status = '作らない';
  const e2 = validate(d2);
  check('validate は状態が「できている」「まだ」「確かめていない」のほかだと違反を返す', e2.some((x) => /accounts\[0\]\.status: "通った" は できている、まだ、確かめていない のどれでもない/.test(x)) && e2.some((x) => /checks\[0\]\.status: "作らない"/.test(x)), e2.join('\n'));
  const d3 = minimal();
  d3.meta.title = '注文の店の準備';
  const e3 = validate(d3);
  check('validate は題名が「<app> E2E テスト準備情報」でないと違反を返す', e3.length === 1 && /\$\.meta\.title: 「注文の店の準備」が「注文の店 E2E テスト準備情報」でない/.test(e3[0]), e3.join('\n'));
  const d4 = minimal();
  d4.categories.根拠.files[0].evidence = [{ source: { file: 'README.md', line: 1 }, verified: { command: 'npm ci', exitCode: 0, at: '2026-12-01' } }];
  const e4 = validate(d4);
  check('validate は根拠が source と verified の両方を持つと違反を返す', e4.some((x) => /files\[0\]\.evidence\[0\]: source か verified のどちらか 1 つだけを持つ形に合わない/.test(x)), e4.join('\n'));

  const d5 = minimal();
  d5.categories.確認の方法.checks[0].result = 'まだ(step 5-2 で確かめる)';
  const e5 = validate(d5);
  check('validate は文字の欄に「step <数>-<数>」があると違反を返す', e5.length === 1 && /checks\[0\]\.result: 人が読む欄に手順書の番号「step 5-2」がある/.test(e5[0]), e5.join('\n'));

  // アカウントの行の欄 kind と use、アカウント.passwordFile
  const d6 = minimal();
  delete d6.categories.アカウント.accounts[0].kind;
  delete d6.categories.アカウント.accounts[0].use;
  delete d6.categories.アカウント.passwordFile;
  const e6 = validate(d6);
  check('validate はアカウントの行の欄 kind と use と、アカウント.passwordFile の欠けを違反にする', e6.some((x) => /accounts\[0\]: 欄 kind がない/.test(x)) && e6.some((x) => /accounts\[0\]: 欄 use がない/.test(x)) && e6.some((x) => /\$\.categories\.アカウント: 欄 passwordFile がない/.test(x)), e6.join('\n'));
  const d7 = minimal();
  d7.categories.アカウント.accounts[0].kind = '事前準備の利用者';
  d7.categories.アカウント.accounts[0].use = '使わない: ';
  const e7 = validate(d7);
  check('validate は未知の kind と、理由が空の use を違反にする', e7.some((x) => /accounts\[0\]\.kind: "事前準備の利用者" は テスト専用の利用者、既にある利用者 のどれでもない/.test(x)) && e7.some((x) => /accounts\[0\]\.use: 形 .* に合わない/.test(x)), e7.join('\n'));
  const d8 = minimal();
  d8.categories.アカウント.accounts.push({ ...d8.categories.アカウント.accounts[0], id: 'boss', e2eName: 'boss', kind: '既にある利用者', use: '使わない: パスワードのファイルが渡されていない', username: 'boss', passwordVar: 'E2E_USER_BOSS_PASSWORD', howCreated: '既にある(アプリの標準の文書の利用者)' });
  d8.categories.アカウント.passwordFile = v('/Users/someone/e2e-passwords.txt');
  const e8 = validate(d8);
  check('validate は既にある利用者の行と、パスの passwordFile を受け付ける', e8.length === 0, e8.join('\n'));
  // passwordFile は「ない」か絶対のパス。相対のパスと ~/ のパスは違反(解く元がスクリプトごとに違わないようにする)。
  for (const p of ['secret/pw.txt', '~/pw.txt', '../pw.txt']) {
    const d = minimal();
    d.categories.アカウント.passwordFile = v(p);
    check(`validate は相対のパスの passwordFile「${p}」を違反にする`, validate(d).some((x) => /passwordFile\.value: 形 .* に合わない/.test(x)));
  }
  const dw = minimal();
  dw.categories.アカウント.passwordFile = v('C:\\Users\\someone\\e2e-passwords.txt');
  check('validate は Windows の絶対のパスの passwordFile を受け付ける', validate(dw).length === 0, validate(dw).join('\n'));
  // アカウント.accounts の行は、任意の欄 caseIds(「データ:」か準備か手順でこの利用者を使う ID)を持てる。
  const dc = minimal();
  dc.categories.アカウント.accounts[0].caseIds = ['TC-009'];
  check('validate はアカウントの行の欄 caseIds を受け付ける', validate(dc).length === 0, validate(dc).join('\n'));

  // スクリプトの実行
  check('引数なしで実行すると終了コード 2', run().status === 2);
  const bad = minimal();
  delete bad.categories.用語;
  const r1 = run(e2eDir(bad));
  check('形に合わない準備情報.json のフォルダで終了コード 1', r1.status === 1 && /欄 用語 がない/.test(r1.stdout) && /問題あり: 準備情報\.json が形に合わない欄 1 件/.test(r1.stdout), r1.stdout);
  const r2 = run(e2eDir('{ "meta": '));
  check('JSON でない準備情報.json のフォルダで終了コード 1', r2.status === 1, r2.stdout);

  // HTML の書き出し
  if (fs.existsSync(path.join(MODULES, 'eta')) && fs.existsSync(path.join(MODULES, 'minisearch'))) {
    const abs = path.join(tmp, 'outside-app', 'src', 'main.ts');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'a\nb\nc\n');
    const data = minimal();
    data.categories.根拠.files[0].evidence = [{ source: { file: abs, line: 2 } }];
    data.categories.根拠.files.push({ id: 'main', name: abs, what: 'アプリのコード', ref: abs, evidence: [{ source: { file: abs, line: 1 } }] });
    data.categories.画面の部品.components[0].ref = '/no/such/where.ts';
    const dir = e2eDir(data);
    fs.symlinkSync(MODULES, path.join(dir, 'node_modules'), 'dir');
    const r3 = run(dir);
    const htmlPath = path.join(dir, '準備情報.html');
    check('HTML を書くと終了コード 0', r3.status === 0, r3.stdout + r3.stderr);
    check('書くのは 準備情報.html の 1 ファイルだけ(準備情報/ のフォルダを作らない)', fs.readdirSync(dir).sort().join(',') === 'node_modules,package.json,準備情報.html,準備情報.json', fs.readdirSync(dir).join(' '));
    const html = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
    check('HTML は題名と検索の欄「キーワードで探す」を持つ', html.includes('注文の店 E2E テスト準備情報') && html.includes('キーワードで探す'));
    check('HTML はアカウントの行の欄 kind と use の名前と、パスワードのファイルの場所の節を持つ', ['利用者の種類', '使うか', 'パスワードのファイルの場所', 'id="accounts--passwordFile-passwordFile"'].every((x) => html.includes(x)));
    check('HTML は外のファイルを読まない(script src、link href、@import、url(http を持たない)', !/<script[^>]*\ssrc=/i.test(html) && !/<link[^>]*\shref=/i.test(html) && !/@import|url\(\s*['"]?https?:/i.test(html));
    check('HTML は minisearch と索引と切り替えの JS を中に持つ', html.includes('MiniSearch') && html.includes('window.SEARCH_INDEX') && html.includes('hashchange'));
    const pageIds = [...html.matchAll(/<div class="page" id="page-([a-z-]+)"/g)].map((m) => m[1]);
    check('HTML は「はじめに」と 16 のカテゴリーの画面を持ち、「はじめに」以外は hidden で始まる', pageIds.length === 17 && (html.match(/<div class="page"[^>]*\shidden>/g) || []).length === 16, pageIds.join(' '));
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    check('HTML の id は重ならない', ids.length === new Set(ids).size, ids.filter((x, i) => ids.indexOf(x) !== i).join(' '));
    check('絶対パスの根拠は絶対パスのまま出て、ref のリンクは file:// になる', html.includes(`${abs}:2`) && html.includes(`href="${pathToFileURL(abs).href}"`));
    check('絶対パスのファイルがあるときは警告を出さず、ない ref には警告を出す', !r3.stdout.includes(`根拠のファイルがない: ${abs}`) && r3.stdout.includes('警告: ref の行き先がない: /no/such/where.ts'), r3.stdout);
    // 索引の当たりの URL(#<カテゴリー>--...)が、HTML の中の行の id を指す
    const searchJs = html.match(/<script>\n(window\.SEARCH_TOKENIZE[\s\S]*?)<\/script>/);
    const sandbox = { window: {} };
    vm.runInNewContext(searchJs ? searchJs[1] : '', sandbox);
    const stored = Object.values(sandbox.window.SEARCH_INDEX?.storedFields || {});
    check('索引の当たりの URL は、すべて HTML の中の行の id を指す', stored.length > 0 && stored.every((f) => ids.includes(f.url.slice(1))));
    // 切り替えの JS を最小の DOM の代わりで実行する: アンカーで 1 つの画面だけが出る
    const appJs = [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('hashchange'));
    const mkEl = (attrs, extra = {}) => ({ hidden: false, scrolled: false, attrs, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, classList: { toggle() {} }, scrollIntoView() { this.scrolled = true; }, ...extra });
    const pageEls = pageIds.map((s) => mkEl({ 'data-page': s }, { hidden: s !== 'intro' }));
    const linkEls = pageIds.map((s) => mkEl({ 'data-page': s }));
    const row = mkEl({});
    const listeners = {};
    const win = { location: { hash: '' }, scrollTo() {}, addEventListener: (t, f) => { listeners[t] = f; }, matchMedia: () => ({ matches: false }) };
    const doc = {
      getElementById: (i) => (i === 'toc' ? { open: true } : i === 'accounts--accounts-clerk' ? row : null),
      querySelectorAll: (s) => (s === '.page' ? pageEls : linkEls),
      addEventListener() {},
    };
    vm.runInNewContext(appJs || '', { window: win, document: doc, location: win.location, decodeURIComponent });
    const shown = () => pageEls.filter((p) => !p.hidden).map((p) => p.attrs['data-page']).join(',');
    check('開いた直後は「はじめに」だけが出る', shown() === 'intro', shown());
    win.location.hash = '#accounts'; listeners.hashchange();
    check('#accounts で「アカウント」の画面だけが出る', shown() === 'accounts', shown());
    win.location.hash = '#accounts--accounts-clerk'; listeners.hashchange();
    check('#<カテゴリー>--<行> でそのカテゴリーだけが出て、その行へ移る', shown() === 'accounts' && row.scrolled, shown());
    win.location.hash = '#no-such'; listeners.hashchange();
    check('知らないアンカーは「はじめに」を出す', shown() === 'intro', shown());
    const noMods = e2eDir(minimal());
    check('eta と minisearch を読めないと終了コード 2', run(noMods).status === 2);
  } else {
    console.log(`飛ばした: HTML の書き出しのテスト(${MODULES} がない)`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
