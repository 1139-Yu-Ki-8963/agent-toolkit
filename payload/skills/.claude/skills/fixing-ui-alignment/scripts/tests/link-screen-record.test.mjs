#!/usr/bin/env node
// 目的: 決まり/写真の記録.sql が、写真で確かめられるかを分けて直す前の記録の依頼を作り、指摘の一覧が持つ画面の利用者を候補にし、直した指摘を画面ごとに分けて直したあとの記録の依頼を作り、記録を画面と幅の組ごとの 写真の一覧.json に変え、反映されていない疑いで 1 回だけ頼み直し、元に戻したあとの記録で判定の材料を変えず、記録のスキルの中止を理由として残すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/写真の記録.sql、sarif-findings.js、shared/ と、同じフォルダの sarif-fixture.js と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { settle } from '../../../共通/scripts/settle-photo-check.mjs';

const { legacyItem, toSarif } = createRequire(import.meta.url)('../../../共通/scripts/tests/sarif-fixture.js');
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'link-screen-record-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const w = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
// 前の呼び方(動作 一時 …)を、決まり/写真の記録.sql の引数にする
const args = (mode, tmp, ...rest) => {
  const stopped = rest[0] === '--stopped';
  const more = mode === '前の依頼' ? rest.map((p, i) => `画面${i + 1}:=${p}`) : stopped ? (rest.length > 1 ? [`中止:=${rest[1]}`] : ['--stopped']) : mode === '前の結果' ? rest.map((p) => `証跡:=${p}`) : rest;
  return ['決まり/写真の記録.sql', '--事実', '../../共通/scripts/sarif-findings.js', ...(mode ? [`動作:=${mode}`] : []), ...(tmp ? [`一時:=${tmp}`] : []), ...more];
};
const go = (...a) => spawnSync(process.execPath, [script, ...args(...a)], { encoding: 'utf8' });
const SHA = 'a'.repeat(64);

// 指摘 1 は /a、2 は /z、3 は画面のパスを持たない。/z は、直す前に開けない画面として使う
function setup({ e2e = true, method = null, users = null, status = '書く' } = {}) {
  const t = fs.mkdtempSync(path.join(base, 'c-'));
  const project = path.join(t, 'proj');
  const folder = path.join(t, 'results');
  fs.mkdirSync(project);
  if (e2e) for (const f of ['lib/run-e2e.mjs', 'e2e.config.ts']) w(path.join(project, 'e2e', f), 'x');
  if (method) w(path.join(project, 'e2e', 'info', '作業の前後の設定.json'), { 反映の方法: method, 撮る幅: [1280, 375], 隠す箇所: [] });
  const sarif = toSarif([1, 2, 3].map((n) => legacyItem(n, '直す', { quote: `q${n}` })));
  if (users) sarif.runs[0].properties.画面の利用者 = users;
  w(path.join(folder, '指摘の一覧.json'), sarif);
  const css = path.join(project, 'a.css');
  w(css, '直したあと\n');
  w(path.join(t, '元のファイル', '1'), '元\n');
  w(path.join(t, '元のファイルの一覧.json'), [{ path: css, backup: path.join(t, '元のファイル', '1') }]);
  w(path.join(t, '直しの案.json'), { folder, project, files: [{ path: css, file: 'a.css', guessed: false, status, edits: 'x', fixes: [1, 2, 3].map((number) => ({ number, line: number, change: `直し ${number}` })) }], unresolved: [] });
  const item = (number, more) => ({ number, name: `ずれ ${number}`, kind: 'ずれ', weight: '見て分かる', problem: 'p', how: 'h', element: 'li', container: 'ul', group: '行の始まり', opened: null, expected: '線に乗る', line: null, places: [], url: '/other', ...more });
  w(path.join(t, '選んだ指摘の中身.json'), [item(1, { url: '/a' }), item(2, { url: '/z' }), item(3)]);
  return { t, project, css };
}
const WIDTHS = [1280, 375];
const wide = (part) => WIDTHS.map((幅) => ({ 幅, ...part(幅) }));
// 直す前の記録。/a は開け、/z は開けない
function recordBefore(t, { aOpen = true } = {}) {
  const dir = path.join(t, 'proj', 'e2e', 'reports', '作業の前後', '20261226-100000');
  const screen = (番号, name, open) => ({ 識別: `screen-${name.charCodeAt(0).toString(16).padStart(12, '0')}`, 番号, パス: `/${name}`, 名前: name, 利用者: open ? 'staff' : null, 状態: open ? '撮れた' : '開けない', 理由: open ? null : '404', 利用者の候補: null, 写真: wide((幅) => (open ? { ファイル: `前の写真/${name}-${幅}.png`, sha256: SHA, 安定: true } : { ファイル: null, sha256: null, 安定: false })) });
  w(path.join(dir, '前の記録.json'), { 撮った日時: '2026-12-26 10:00', 幅: WIDTHS, 隠す箇所: [], 環境: { platform: 'darwin', browserVersion: '1', devicePixelRatio: 1, locale: 'ja', timezone: 'Asia/Tokyo' }, 画面: [screen('画面01', 'a', aOpen), screen('画面02', 'z', false)] });
  return dir;
}
// 直したあとの記録を 後-<番号> に書く。kind は /a の結果、state は /a の後の状態
function recordAfter(dir, n, { kind = '変わった', state = '撮れた', doubt = false } = {}) {
  const screen = (番号, name, 結果, 後の状態) => ({ 識別: `screen-${name.charCodeAt(0).toString(16).padStart(12, '0')}`, 番号, パス: `/${name}`, 名前: name, 利用者: name === 'a' ? 'staff' : null, 結果, 後の状態, 修正: null, 幅ごと: wide((幅) => ({ 結果, 理由: 結果 === '比べられない' ? `理由 ${name}` : null, 前の写真: name === 'a' ? `前の写真/a-${幅}.png` : null, 後の写真: 後の状態 === '開けない' ? null : `後-${n}/後の写真/${name}-${幅}.png`, 違う所: null })) });
  w(path.join(dir, `後-${n}`, '結果.json'), { 前の日時: 'x', 後の日時: 'y', 反映されていない疑い: doubt, 画面: [screen('画面01', 'a', kind, state), screen('画面02', 'z', '比べられない', '開けない')] });
}
const list = (t) => json(t, '写真の一覧.json');
// 直す前の記録を読み、直したあとの記録を頼む直前まで進める
function ready(options) {
  const s = setup(options);
  assert.equal(go('前の依頼', s.t, '/a', '/z').status, 0);
  const dir = recordBefore(s.t);
  const r = go('前の結果', s.t, dir);
  assert.equal(r.status, 0, r.stderr);
  return { ...s, dir };
}
const after1 = (s, n, result) => { assert.equal(go('後の依頼', s.t).status, 0); recordAfter(s.dir, n, result); return go('後の結果', s.t); };

test('写真で確かめられないときは、理由を分けて終了コード 5 で返し、書き換えの確認で見せる行を出す', { skip: AJV_SKIP }, () => {
  const reason = (options, ...screens) => { const { t } = setup(options); const r = go('前の依頼', t, ...screens); assert.equal(r.status, 5, r.stderr); assert.equal(list(t).確かめる, false); assert.equal(r.stdout, `写真の確かめ: しない。理由: ${list(t).理由}\n`); return list(t).理由; };
  assert.equal(reason({}), '画面のパスが、依頼の文にない');
  assert.ok(reason({}, 'http://localhost/a').includes('/ で始まらない'));
  assert.ok(reason({ e2e: false }, '/a').includes('e2e/ の仕組みがない'));
  assert.equal(reason({ status: '変更なし' }, '/a'), '書き換えるファイルがない');
});

test('直す前の記録の依頼は、画面を重ねずに持ち、一覧が利用者を持つ画面だけに候補を付ける。見せる行は、反映の方法か未記入を出す', { skip: AJV_SKIP }, () => {
  const { t, project } = setup({ method: 'npm run build を実行する', users: [{ 画面: '/a', 利用者: 'staff' }] });
  const r = go('前の依頼', t, '/a', '/z', '/a');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(json(t, '記録の依頼-前.json'), { 動作: '前', アプリのリポジトリ: project, 画面: [{ パス: '/a', 利用者の候補: ['staff'] }, { パス: '/z' }] });
  assert.ok(r.stdout.includes('\n画面への反映の方法: npm run build を実行する\n'));
  assert.ok(r.stdout.includes(`\n依頼のファイル: ${t}/記録の依頼-前.json\n`));
  for (const method of [null, '未記入']) assert.ok(go('前の依頼', setup({ method }).t, '/a').stdout.includes('\n画面への反映の方法: 未記入('));
});

test('直す前の記録は、開けた画面を画面と幅の組に、開けない画面を理由つきの別の欄に入れる。開けた画面がないときは確かめない', { skip: AJV_SKIP }, () => {
  const { t, dir } = ready();
  const l = list(t);
  assert.deepEqual(l.画面.map((s) => [s.画面のパス, s.幅, s.前の写真]), [['/a', 1280, `${dir}/前の写真/a-1280.png`], ['/a', 375, `${dir}/前の写真/a-375.png`]]);
  assert.deepEqual(l.開けなかった画面, [{ 画面のパス: '/z', 理由: '直す前に開けなかった(404)' }]);
  const none = setup();
  go('前の依頼', none.t, '/a', '/z');
  assert.equal(go('前の結果', none.t, recordBefore(none.t, { aOpen: false })).status, 5);
  assert.ok(list(none.t).理由.startsWith('直す前に開けた画面がない'));
});

test('頼んだ画面の記録がない証跡のフォルダを渡すと、終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const { t } = setup();
  go('前の依頼', t, '/a', '/other');
  const r = go('前の結果', t, recordBefore(t));
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes('頼んだ画面 /other の記録がない'));
});

test('直したあとの記録の依頼は、指摘を画面ごとに分け、画面が決まらない指摘を別の欄に置く。開けなかった画面だけの番号は、写真で確かめない番号にする', { skip: AJV_SKIP }, () => {
  const { t, dir } = ready();
  assert.equal(go('後の依頼', t).status, 0);
  const fix = (n) => ({ 番号: n, 文: `直し ${n}`, ファイル: ['a.css'] });
  const request = json(t, '記録の依頼-後.json');
  assert.deepEqual([request.動作, request.証跡のフォルダ], ['後', dir]);
  assert.equal(request.呼び出し元, path.basename(path.resolve(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '..')));
  assert.deepEqual(request.修正の一覧, [{ パス: '/a', 修正: [fix(1)] }, { パス: '/z', 修正: [fix(2)] }]);
  assert.deepEqual(request.画面が決まらない修正, [fix(3)]);
  assert.deepEqual(list(t).写真で確かめない番号, [2]);
});

test('直したあとの記録を、画面と幅の組に入れる。直す前から開けなかった画面は、直したあとに開けなかった画面に数えない', { skip: AJV_SKIP }, () => {
  const s = ready();
  const r = after1(s, 1);
  assert.equal(r.status, 0, r.stderr);
  const l = list(s.t);
  assert.deepEqual(l.画面.map((x) => [x.後の写真, x.画面の結果, x.幅の結果]), WIDTHS.map((n) => [`${s.dir}/後-1/後の写真/a-${n}.png`, '変わった', '変わった']));
  assert.deepEqual(l.直したあとに開けなかった画面, []);
  assert.equal(l.レポート, `${s.dir}/後-1/作業の前後のレポート.html`);
});

test('安定しない画面は、後の写真と理由を持ったまま、比べられないにする', { skip: AJV_SKIP }, () => {
  const s = ready();
  assert.equal(after1(s, 1, { kind: '比べられない', state: '安定しない' }).status, 0);
  assert.deepEqual(list(s.t).画面.map((x) => [x.幅の結果, x.比べられない理由, x.後の写真 !== null]), [['比べられない', '理由 a', true], ['比べられない', '理由 a', true]]);
});

test('反映の方法があるときの反映されていない疑いは、1 回目だけ終了コード 7 で頼み直す。反映の方法がないときは、頼み直さない', { skip: AJV_SKIP }, () => {
  const s = ready({ method: 'ビルドする' });
  const doubt = { kind: '変わらない', doubt: true };
  assert.equal(after1(s, 1, doubt).status, 7);
  assert.equal(after1(s, 2, doubt).status, 0);
  assert.deepEqual([list(s.t).後を頼んだ回数, list(s.t).反映されていない疑い], [2, true]);
  assert.equal(after1(ready(), 1, doubt).status, 0);
});

test('ふだんの見た目が変わらない直しでは、変わった画面がなくても、反映されていない疑いにしない', { skip: AJV_SKIP }, () => {
  const s = ready({ method: 'ビルドする' });
  const file = path.join(s.t, '直しの案.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), same_look: true }));
  assert.equal(after1(s, 1, { kind: '変わらない', doubt: true }).status, 0);
  assert.equal(list(s.t).反映されていない疑い, false);
});

test('直したあとに開けないときは 6 を返し、すべてのファイルを戻したあとの記録は、判定の材料を変えずに別の欄に入れる', { skip: AJV_SKIP }, () => {
  const s = ready();
  assert.equal(after1(s, 1, { kind: '比べられない', state: '開けない' }).status, 6);
  settle(s.t);
  assert.equal(fs.readFileSync(s.css, 'utf8'), '元\n');
  const before = list(s.t);
  assert.equal(go('後の依頼', s.t).status, 0);
  const request = json(s.t, '記録の依頼-後.json');
  assert.deepEqual([request.修正の一覧, request.画面が決まらない修正], [[], []]);
  recordAfter(s.dir, 2, { kind: '変わらない', doubt: true });
  assert.equal(go('後の結果', s.t).status, 0);
  const l = list(s.t);
  assert.deepEqual([l.画面, l.レポート, l.後を頼んだ回数], [before.画面, before.レポート, 1]);
  assert.deepEqual(l.戻したあとの記録, { レポート: `${s.dir}/後-2/作業の前後のレポート.html`, 理由: null, 開けない画面: [] });
});

test('記録のスキルが中止したときは、理由を残して確かめない。前の回の 後-<番号> を、新しい記録として読まない', { skip: AJV_SKIP }, () => {
  const a = setup();
  go('前の依頼', a.t, '/a');
  assert.equal(go('前の結果', a.t, '--stopped', 'スキルがない').status, 5);
  assert.equal(list(a.t).理由, '直す前の画面を記録できなかった(スキルがない)');
  const b = ready();
  recordAfter(b.dir, 1);
  assert.equal(go('後の依頼', b.t).status, 0);
  assert.equal(go('後の結果', b.t).status, 5);
  assert.ok(list(b.t).理由.includes('新しい記録を書かずに終わった'));
  const c = ready();
  after1(c, 1, { kind: '比べられない', state: '開けない' });
  settle(c.t);
  assert.equal(go('後の結果', c.t, '--stopped', 'ポートを開けない').status, 0);
  assert.deepEqual([list(c.t).確かめる, list(c.t).戻したあとの記録.理由], [true, 'ポートを開けない']);
});

test('引数の誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す', () => {
  for (const args of [[], ['前の依頼'], ['ほか', base], ['前の結果', base], ['後の依頼', base, 'x'], ['後の結果', base, '--stopped'], ['後の結果', base, 'x']]) {
    const r = go(...args);
    assert.equal(r.status, 2, args.join(' '));
    // 止まるときの 2 行が、理由、次にすることの順に続くことを見る
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  }
});
