#!/usr/bin/env node
// build-preparation-info.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
// HTML を作るテストは、試作の e2e のフォルダの node_modules(eta と minisearch)があるときだけ、一時の e2e のフォルダにシンボリックリンクを張って実行する。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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
      accounts: [{ id: 'clerk', name: '店員のアカウント', e2eName: 'clerk', role: '店員', team: 'なし', username: 'e2e-clerk', passwordVar: 'E2E_USER_CLERK_PASSWORD', howCreated: 'seed にある', howToAdd: '管理の API で足す', status: 'できている', evidence: EV }],
      usages: [], facts: [],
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
    const dir = e2eDir(minimal());
    fs.symlinkSync(MODULES, path.join(dir, 'node_modules'), 'dir');
    const r3 = run(dir);
    const out = path.join(dir, '準備情報');
    const pages = fs.existsSync(out) ? fs.readdirSync(out).filter((f) => f.endsWith('.html') && f !== 'index.html') : [];
    check('HTML を書くと終了コード 0', r3.status === 0, r3.stdout + r3.stderr);
    check('index.html と 16 のページと search-index.js ができる', fs.existsSync(path.join(out, 'index.html')) && pages.length === 16 && fs.existsSync(path.join(out, 'search-index.js')), pages.join(' '));
    const index = fs.existsSync(path.join(out, 'index.html')) ? fs.readFileSync(path.join(out, 'index.html'), 'utf8') : '';
    check('index.html は題名と検索の欄「キーワードで探す」を持つ', index.includes('注文の店 E2E テスト準備情報') && index.includes('キーワードで探す'));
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
