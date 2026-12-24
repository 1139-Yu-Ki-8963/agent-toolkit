#!/usr/bin/env node
// 目的: settle-photo-check.mjs が、判定「崩れている」の指摘のファイルを元のファイルに戻し、直した行.json から戻した分を除き、写真を結果のフォルダに写し、写真の確かめをしていないときは何もしないことと、直したあとに開けなかった画面があるときは書いたすべてのファイルを戻すことを確かめる。元のファイルの写しか一覧を読めないときに、1 つも戻さずに止まることも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の settle-photo-check.mjs、photograph-screens.mjs(prepare と photographBeforeAfter)、show-fix-report.mjs と、同じフォルダの sample-app/、環境変数 SCREEN_MEASURE_E2E_NODE_MODULES が指す e2e の node_modules(どちらもブラウザを使うテストのときだけ)と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { decideRevert, settle } from '../settle-photo-check.mjs';
import { photographBeforeAfter, prepare } from '../photograph-screens.mjs';

const require = createRequire(import.meta.url);
const { legacyItem, toSarif } = require('./sarif-fixture.js');
const { identitiesOf } = require('../sarif-findings.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'sample-app');
const MODULES = process.env.SCREEN_MEASURE_E2E_NODE_MODULES;
const SKIP_BROWSER = !fs.existsSync(SAMPLE) ? '同じフォルダに sample-app/ がない' : !MODULES || !fs.existsSync(MODULES) ? '環境変数 SCREEN_MEASURE_E2E_NODE_MODULES がない(e2e の node_modules を指す)' : false;
const report = path.join(HERE, '..', 'show-fix-report.mjs');
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'settle-photo-check.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'settle-photo-check-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const w = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const shot = (path0, after0 = true) => ({ 画面のパス: path0, 利用者: 'staff', 権限のグループ: '店員', 前の写真: '写真/前-001.png', 後の写真: after0 ? '写真/後-001.png' : null });
// 2 つのファイル(a.css に指摘 1 と 2、b.css に指摘 3 と 2)を書いた直後の状態を作る
function make({ checked = true, judged = [], afterOpened = true } = {}) {
  const t = fs.mkdtempSync(path.join(base, 'c-'));
  const folder = path.join(t, 'results');
  const a = path.join(t, 'proj', 'a.css');
  const b = path.join(t, 'proj', 'b.css');
  w(a, '直したあとの a\n'); w(b, '直したあとの b\n');
  w(path.join(t, '元のファイル', '1'), '元の a\n'); w(path.join(t, '元のファイル', '2'), '元の b\n');
  w(path.join(t, '元のファイルの一覧.json'), JSON.stringify([{ path: a, backup: path.join(t, '元のファイル', '1') }, { path: b, backup: path.join(t, '元のファイル', '2') }]));
  w(path.join(t, '写真', '前-001.png'), 'p1'); w(path.join(t, '写真', '後-001.png'), 'p2');
  const file = (p, numbers) => ({ path: p, file: path.basename(p), guessed: false, status: '書く', edits: 'x', fixes: numbers.map((number) => ({ number, line: 1, change: '変えた' })) });
  const plan = { folder, project: path.join(t, 'proj'), files: [file(a, [1, 2]), file(b, [2, 3])], unresolved: [] };
  w(path.join(t, '直しの案.json'), JSON.stringify(plan));
  w(path.join(t, '写真の一覧.json'), JSON.stringify({ 確かめる: checked, 理由: checked ? null : '理由', e2e: 'e2e', 画面のパス: ['/a'], 画面: checked ? [shot('/a', afterOpened)] : [], 開けなかった画面: [], 元に戻した番号: [], 元に戻したファイル: [], 写真の保存先: null }));
  w(path.join(t, '写真の判定.json'), JSON.stringify({ 判定: judged }));
  w(path.join(folder, '直した行.json'), JSON.stringify({ target: path.join(folder, '指摘の一覧.json'), fixed_numbers: [1, 2, 3], files: [{ path: a, file: 'a.css', lines: [[1, 1]] }, { path: b, file: 'b.css', lines: [[1, 1]] }] }));
  return { t, a, b, folder };
}
// 直した行.json を、番号と指紋と規則の形にする。一覧は、番号ごとに引用が違う指摘 3 件にする
const LIST = toSarif([1, 2, 3].map((n) => legacyItem(n, '直す', { quote: `q${n}` })));
const named = (folder, change = (x) => x) => {
  w(path.join(folder, '指摘の一覧.json'), JSON.stringify(LIST));
  const f = path.join(folder, '直した行.json');
  w(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), fixed_numbers: identitiesOf(LIST).map(change) }));
};
const j = (kind, numbers) => ({ 画面のパス: '/a', 比べた所: '見出し', 判定: kind, 理由: '写真で見た事実', 指摘の番号: numbers });
const read = (f) => fs.readFileSync(f, 'utf8');

test('崩れている指摘を持つファイルと、その番号を持つほかのファイルを戻す', () => {
  const { t, a, b } = make({ judged: [j('崩れている', [3])] });
  const plan = JSON.parse(read(path.join(t, '直しの案.json')));
  const r = decideRevert(JSON.parse(read(path.join(t, '写真の一覧.json'))), JSON.parse(read(path.join(t, '写真の判定.json'))), plan);
  // 3 は b.css にあり、b.css は 2 も持つので、2 を持つ a.css も戻す
  // 並びの違いを、戻すファイルの違いとしないため
  assert.deepEqual(r.files.map((f) => f.path).sort(), [a, b].sort());
  assert.deepEqual(r.numbers, [1, 2, 3]);
});

test('番号と指紋と規則の形の 直した行.json からも、戻した番号の件を除く。件が一覧の指摘とつながらないときは、何も戻さずに 2 で止まる', { skip: AJV_SKIP }, () => {
  // a.css だけが 1 を持つように、直しの案の番号を分ける
  const split = (t) => { const f = path.join(t, '直しの案.json'); const plan = JSON.parse(read(f)); plan.files[0].fixes = plan.files[0].fixes.filter((x) => x.number === 1); w(f, JSON.stringify(plan)); };
  const ok = make({ judged: [j('崩れている', [1])] });
  split(ok.t); named(ok.folder);
  settle(ok.t);
  assert.deepEqual(JSON.parse(read(path.join(ok.folder, '直した行.json'))).fixed_numbers, identitiesOf(LIST).slice(1));
  const ng = make({ judged: [j('崩れている', [1])] });
  split(ng.t); named(ng.folder, (x) => ({ ...x, number: x.number === 1 ? 2 : x.number === 2 ? 1 : 3 }));
  const before = read(ng.a);
  assert.throws(() => settle(ng.t), (e) => e.code === 2 && e.lines.some((l) => l.startsWith('/fixed_numbers/0: 番号 2 の指紋と規則が')));
  assert.equal(read(ng.a), before);
});

test('崩れているときは、ファイルを元に戻し、直した行.json から除き、写真を結果のフォルダに写す', { skip: AJV_SKIP }, () => {
  const { t, a, b, folder } = make({ judged: [j('崩れている', [1])] });
  // 1 は a.css だけにあり、a.css が持つ 2 から b.css も戻る
  const r = settle(t, new Date(2026, 11, 18, 10, 20, 30));
  assert.deepEqual(r.元に戻した番号, [1, 2, 3]);
  assert.equal(read(a), '元の a\n');
  assert.equal(read(b), '元の b\n');
  const rec = JSON.parse(read(path.join(folder, '直した行.json')));
  assert.deepEqual(rec.fixed_numbers, []);
  assert.deepEqual(rec.files, []);
  assert.ok(fs.existsSync(path.join(folder, '直しの写真', '20261218-102030', '前-001.png')));
  const list = JSON.parse(read(path.join(t, '写真の一覧.json')));
  // 並びの違いを、戻したファイルの違いとしないため
  assert.deepEqual(list.元に戻したファイル.sort(), [a, b].sort());
  // 保存先が、渡した日時のフォルダで終わることを見る
  assert.match(list.写真の保存先, /直しの写真\/20261218-102030$/);
});

test('直したあとの見た目のとおりと決まらないは、戻さず、写真だけを写す', { skip: AJV_SKIP }, () => {
  const { t, a, b, folder } = make({ judged: [j('決まらない', [1, 2, 3])] });
  const r = settle(t, new Date(2026, 11, 18, 10, 20, 30));
  assert.deepEqual(r.元に戻した番号, []);
  assert.equal(read(a), '直したあとの a\n');
  assert.equal(read(b), '直したあとの b\n');
  assert.ok(fs.existsSync(path.join(folder, '直しの写真', '20261218-102030', '後-001.png')));
  assert.deepEqual(JSON.parse(read(path.join(folder, '直した行.json'))).fixed_numbers, [1, 2, 3]);
});

test('直したあとに開けなかった画面があるときは、書いたすべてのファイルを戻す', { skip: AJV_SKIP }, () => {
  const { t, a, b } = make({ afterOpened: false });
  fs.rmSync(path.join(t, '写真の判定.json'));
  const r = settle(t);
  // 並びの違いを、戻したファイルの違いとしないため
  assert.deepEqual(r.元に戻したファイル.sort(), [a, b].sort());
  assert.equal(read(a), '元の a\n');
});

test('写真の確かめをしていないときは、何もしない', { skip: AJV_SKIP }, () => {
  const { t, a } = make({ checked: false });
  assert.deepEqual(settle(t), { 元に戻した番号: [], 元に戻したファイル: [] });
  assert.equal(read(a), '直したあとの a\n');
});

test('元のファイルの写しか一覧を読めないときは、1 つも戻さずに、原因を分けて止まる。中身が元と同じファイルは、書かずに出力に出す', { skip: AJV_SKIP }, () => {
  const go = (t) => spawnSync(process.execPath, [script, t], { encoding: 'utf8' });
  const one = make({ judged: [j('崩れている', [1])] });
  fs.rmSync(path.join(one.t, '元のファイル', '2'));
  const r = go(one.t);
  assert.equal(r.status, 2);
  // 理由が、戻す画面のファイルと、読めない写しを持ち、次にすることが手での戻し方を示すことを見る
  assert.match(r.stderr, /^理由: .+b\.css の元のファイルの写し .+ を読めない\(ENOENT\).*\nユーザーが次にすること: .+b\.css を手で元に戻してから/m);
  assert.equal(read(one.a), '直したあとの a\n');
  const two = make({ judged: [j('崩れている', [1])] });
  w(path.join(two.t, '元のファイルの一覧.json'), JSON.stringify([{ path: two.a }]));
  const r2 = go(two.t);
  assert.equal(r2.status, 2);
  // 外れの行が、欠けた欄の場所から始まることを見る
  assert.match(r2.stderr, /^\/0\/backup: 必須の欄がない/m);
  assert.equal(read(two.a), '直したあとの a\n');
  const three = make({ judged: [j('崩れている', [1])] });
  w(three.a, '元の a\n');
  assert.deepEqual(settle(three.t).変更がないファイル, [three.a]);
});

test('コマンドは、引数の誤りで終了コード 2 を返し、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  // 止まるときの 2 行が、理由、次にすることの順に続くことを見る
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  const none = spawnSync(process.execPath, [script, path.join(base, 'なし')], { encoding: 'utf8' });
  assert.equal(none.status, 2);
});

test('e2e/ がないときは、写真の確かめをせず、何も戻さず、直しの報告の 1 行目に「写真で確かめていない」を付けて理由を出す', { skip: AJV_SKIP }, () => {
  const t = fs.mkdtempSync(path.join(base, 'noe2e-'));
  assert.equal(prepare({ project: path.join(t, 'proj'), tmp: t, screens: ['/a'] }).code, 5);
  const a = path.join(t, 'proj', 'a.css');
  w(a, '直したあとの a\n');
  w(path.join(t, '直しの案.json'), JSON.stringify({ folder: path.join(t, 'results'), project: path.join(t, 'proj'), files: [{ path: a, file: 'a.css', guessed: false, status: '書く', edits: 'x', fixes: [{ number: 1, line: 1, change: '色を変えた' }] }], unresolved: [], skip: [], no_recommended: [] }));
  assert.deepEqual(settle(t), { 元に戻した番号: [], 元に戻したファイル: [] });
  assert.equal(read(a), '直したあとの a\n');
  const r = spawnSync(process.execPath, [report, t, '--checks', '[]'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1 を直しました(写真で確かめていない)。');
  assert.ok(lines.some((l) => l.startsWith('直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: ') && l.includes('e2e/ の仕組みがない')));
});

test('実際のブラウザで撮った前と後の写真で、判定「崩れている」のファイルを元に戻し、写真を結果のフォルダに写す', { skip: SKIP_BROWSER || AJV_SKIP, timeout: 900000 }, async () => {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const root = path.join(fs.mkdtempSync(path.join(base, 'app-')), 'app');
  fs.cpSync(SAMPLE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'e2e', 'secrets'), { recursive: true });
  const rnd = () => crypto.randomBytes(8).toString('hex');
  fs.writeFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), ['E2E_USER_STAFF_ID=staff01', 'E2E_USER_STAFF_ROLE=店員', `E2E_USER_STAFF_PASSWORD=${rnd()}`, ''].join('\n'));
  fs.symlinkSync(MODULES, path.join(root, 'e2e', 'node_modules'));
  const t = fs.mkdtempSync(path.join(base, 'real-'));
  assert.equal(prepare({ project: root, tmp: t, screens: ['/orders/plain'] }).code, 0);
  w(path.join(t, '画面の権限.json'), JSON.stringify({ 判定した画面: [{ 画面のパス: '/orders/plain', 権限のグループ: '店員', ファイル: 'docs/認可の設計.md', 行: 5, 引用: '- 店員は、注文の検索(/orders/search)と注文の一覧(/orders/plain)を開ける。' }], 決まらない画面: [] }));
  assert.equal((await photographBeforeAfter({ mode: '前', project: root, tmp: t })).code, 0);
  const css = path.join(root, 'app', 'public', 'app.css');
  const original = read(css);
  w(path.join(t, '元のファイル', '1'), original);
  w(path.join(t, '元のファイルの一覧.json'), JSON.stringify([{ path: css, backup: path.join(t, '元のファイル', '1') }]));
  fs.appendFileSync(css, '\nh1 { text-align: right; font-size: 64px; color: #d00000; }\n');
  const folder = path.join(t, 'results');
  w(path.join(t, '直しの案.json'), JSON.stringify({ folder, project: root, files: [{ path: css, file: 'app/public/app.css', guessed: false, status: '書く', edits: 'x', fixes: [{ number: 1, line: 9, change: '見出しの寄せを変えた' }] }], unresolved: [], skip: [], no_recommended: [] }));
  assert.equal((await photographBeforeAfter({ mode: '後', project: root, tmp: t })).code, 0);
  w(path.join(t, '写真の判定.json'), JSON.stringify({ 判定: [j('崩れている', [1])].map((x) => ({ ...x, 画面のパス: '/orders/plain' })) }));
  const r = settle(t, new Date(2026, 11, 18, 11, 0, 0));
  assert.deepEqual(r.元に戻した番号, [1]);
  assert.equal(read(css), original);
  const saved = path.join(folder, '直しの写真', '20261218-110000');
  // フォルダの読み取りの順は決まっていないので、並べてから比べる
  assert.deepEqual(fs.readdirSync(saved).sort(), ['前-001.png', '後-001.png']);
  assert.ok(fs.statSync(path.join(saved, '後-001.png')).size > 1000);
});
