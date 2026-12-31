#!/usr/bin/env node
// 目的: settle-photo-check.mjs が、判定「崩れている」の指摘のファイルを元のファイルに戻し、直した行.json から戻した分を除き、戻したときに終了コード 5 を返すことと、写真の確かめをしていないときは何もしないことと、直す前に開けた画面を直したあとに開けなかったときは書いたすべてのファイルを戻すことを確かめる。元のファイルの写しか一覧を読めないときに、1 つも戻さずに止まることも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の settle-photo-check.mjs、sarif-findings.js と、同じフォルダの sarif-fixture.js と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { createRequire } from 'node:module';
import { decideRevert, settle } from '../../../共通/scripts/settle-photo-check.mjs';

const require = createRequire(import.meta.url);
const { legacyItem, toSarif } = require('./sarif-fixture.js');
const { identitiesOf } = require('../../../共通/scripts/sarif-findings.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/settle-photo-check.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'settle-photo-check-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const w = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const shot = (screen, 幅 = 1280, more = {}) => ({ 画面のパス: screen, 幅, 利用者: 'staff', 前の写真: `/ev/前の写真/${幅}.png`, 後の写真: `/ev/後-1/後の写真/${幅}.png`, 画面の結果: '変わった', 幅の結果: '変わった', 比べられない理由: null, ...more });
const photoList = (画面, more = {}) => ({ 確かめる: true, 理由: null, 画面のパス: [...new Set(画面.map((s) => s.画面のパス))], 反映の方法: null, 証跡のフォルダ: '/ev', 画面, 開けなかった画面: [], 直したあとに開けなかった画面: [], 反映されていない疑い: false, 後を頼んだ回数: 1, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: '/ev/後-1/作業の前後のレポート.html', 戻したあとの記録: null, ...more });
// 2 つのファイル(a.css に指摘 1 と 2、b.css に指摘 3 と 2)を書いた直後の状態を作る
function make({ checked = true, judged = [], afterOpened = true } = {}) {
  const t = fs.mkdtempSync(path.join(base, 'c-'));
  const folder = path.join(t, 'results');
  const a = path.join(t, 'proj', 'a.css');
  const b = path.join(t, 'proj', 'b.css');
  w(a, '直したあとの a\n'); w(b, '直したあとの b\n');
  w(path.join(t, '元のファイル', '1'), '元の a\n'); w(path.join(t, '元のファイル', '2'), '元の b\n');
  w(path.join(t, '元のファイルの一覧.json'), JSON.stringify([{ path: a, backup: path.join(t, '元のファイル', '1') }, { path: b, backup: path.join(t, '元のファイル', '2') }]));
  const file = (p, numbers) => ({ path: p, file: path.basename(p), guessed: false, status: '書く', edits: 'x', fixes: numbers.map((number) => ({ number, line: 1, change: '変えた' })) });
  const draft = { folder, project: path.join(t, 'proj'), files: [file(a, [1, 2]), file(b, [2, 3])], unresolved: [] };
  w(path.join(t, '直しの案.json'), JSON.stringify(draft));
  const closed = { 直したあとに開けなかった画面: [{ 画面のパス: '/a', 理由: '直したあとに開けなかった(500)' }] };
  w(path.join(t, '写真の一覧.json'), JSON.stringify(checked ? photoList([shot('/a', 1280, afterOpened ? {} : { 後の写真: null })], afterOpened ? {} : closed) : photoList([], { 確かめる: false, 理由: '理由' })));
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
const j = (kind, numbers) => ({ 画面のパス: '/a', 幅: 1280, 比べた所: '見出し', 判定: kind, 理由: '写真で見た事実', 指摘の番号: numbers });
const read = (f) => fs.readFileSync(f, 'utf8');

test('崩れている指摘を持つファイルと、その番号を持つほかのファイルを戻す', () => {
  const { t, a, b } = make({ judged: [j('崩れている', [3])] });
  const draft = JSON.parse(read(path.join(t, '直しの案.json')));
  const r = decideRevert(JSON.parse(read(path.join(t, '写真の一覧.json'))), JSON.parse(read(path.join(t, '写真の判定.json'))), draft);
  // 3 は b.css にあり、b.css は 2 も持つので、2 を持つ a.css も戻す
  // 並びの違いを、戻すファイルの違いとしないため
  assert.deepEqual(r.files.map((f) => f.path).sort(), [a, b].sort());
  assert.deepEqual(r.numbers, [1, 2, 3]);
});

test('番号と指紋と規則の形の 直した行.json からも、戻した番号の件を除く。件が一覧の指摘とつながらないときは、何も戻さずに 2 で止まる', { skip: AJV_SKIP }, () => {
  // a.css だけが 1 を持つように、直しの案の番号を分ける
  const split = (t) => { const f = path.join(t, '直しの案.json'); const draft = JSON.parse(read(f)); draft.files[0].fixes = draft.files[0].fixes.filter((x) => x.number === 1); w(f, JSON.stringify(draft)); };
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

test('崩れているときは、ファイルを元に戻し、直した行.json から除く', { skip: AJV_SKIP }, () => {
  const { t, a, b, folder } = make({ judged: [j('崩れている', [1])] });
  // 1 は a.css だけにあり、a.css が持つ 2 から b.css も戻る
  const r = settle(t);
  assert.deepEqual(r.元に戻した番号, [1, 2, 3]);
  assert.equal(read(a), '元の a\n');
  assert.equal(read(b), '元の b\n');
  const rec = JSON.parse(read(path.join(folder, '直した行.json')));
  assert.deepEqual(rec.fixed_numbers, []);
  assert.deepEqual(rec.files, []);
  assert.ok(!fs.existsSync(path.join(folder, '直しの写真')));
  const list = JSON.parse(read(path.join(t, '写真の一覧.json')));
  // 並びの違いを、戻したファイルの違いとしないため
  assert.deepEqual(list.元に戻したファイル.sort(), [a, b].sort());
});

test('直したあとの見た目のとおりと決まらないは、戻さない', { skip: AJV_SKIP }, () => {
  const { t, a, b, folder } = make({ judged: [j('決まらない', [1, 2, 3])] });
  const r = settle(t);
  assert.deepEqual(r.元に戻した番号, []);
  assert.equal(read(a), '直したあとの a\n');
  assert.equal(read(b), '直したあとの b\n');
  assert.deepEqual(JSON.parse(read(path.join(folder, '直した行.json'))).fixed_numbers, [1, 2, 3]);
});

test('直す前に開けて、直したあとに開けなかった画面があるときは、書いたすべてのファイルを戻す', { skip: AJV_SKIP }, () => {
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

test('直す前から開けなかった画面だけでは、戻さない', { skip: AJV_SKIP }, () => {
  const { t, a } = make({ judged: [j('直したあとの見た目のとおり', [1, 2, 3])] });
  const f = path.join(t, '写真の一覧.json');
  w(f, JSON.stringify({ ...JSON.parse(read(f)), 開けなかった画面: [{ 画面のパス: '/z', 理由: '直す前に開けなかった(404)' }] }));
  assert.deepEqual(settle(t).元に戻したファイル, []);
  assert.equal(read(a), '直したあとの a\n');
});

test('コマンドは、戻したファイルがあるときに 5、ないときに 0 を返し、どちらも標準出力に結果の JSON を出す', { skip: AJV_SKIP }, () => {
  const go = (judged) => spawnSync(process.execPath, [script, make({ judged }).t], { encoding: 'utf8' });
  const back = go([j('崩れている', [1])]);
  assert.equal(back.status, 5, back.stderr);
  assert.deepEqual(JSON.parse(back.stdout).元に戻した番号, [1, 2, 3]);
  const keep = go([j('決まらない', [1, 2, 3])]);
  assert.equal(keep.status, 0, keep.stderr);
  assert.deepEqual(JSON.parse(keep.stdout).元に戻した番号, []);
});

test('直しを書いたあとに中身が変わったファイルがあるときは、1 つも戻さずに 2 で止まる', { skip: AJV_SKIP }, () => {
  const { t, a, b } = make({ judged: [j('崩れている', [3])] });
  const listPath = path.join(t, '元のファイルの一覧.json');
  const written = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  w(listPath, JSON.stringify(JSON.parse(read(listPath)).map((x) => ({ ...x, written: written(x.path) }))));
  w(b, '人が直した b\n');
  assert.throws(() => settle(t), (e) => e.code === 2 && e.message.includes('変わっている'));
  assert.equal(read(a), '直したあとの a\n');
  assert.equal(read(b), '人が直した b\n');
});
