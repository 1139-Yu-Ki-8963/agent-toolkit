#!/usr/bin/env node
// 目的: inventory-file.mjs が、引用の文を引用の一覧に 1 回だけ置いて id で指す形と、引用の文を元の場所に持つ形を、中身を変えずに行き来し、古い形、形に合わないファイル、引用の一覧にない番号を、作り直し方の付いた誤りで止め、Shift_JIS のファイルの引用も確かめることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の inventory-file.mjs と content-id.mjs、references/ の 画面の見た目の現状調査結果.schema.json と 画面の見た目の現状調査結果.つながり.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addContentIds } from '../../../共通/scripts/content-id.mjs';
import { expandInventory, INVENTORY_NAME, InventoryError, inventoryLinks, isOldForm, oldFormStop, packInventory, QUOTES_KEY, readInventory, referenceProblems, REMAKE, writeInventory } from '../../../共通/scripts/inventory-file.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'inventory-file-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 引用の文を元の場所に持つ、いちばん小さい画面の見た目の現状調査結果。部品の引用は、空の行をはさむ 3 行にわたる。3 行目は、色の引用では字下げがなく、部品の引用では字下げがある。
const HTML = '<button\n\n  class="btn" style="color: #fff">送信</button>\n<p>あ</p>\n';
const sample = () => addContentIds({
  調べた範囲: { プロジェクトのフォルダ: '/work/my-app', 開始日時: '2026-01-15T09:00', 外したフォルダ: [], 画面のファイルだけ外したフォルダ: [], 画面のファイルの数: 1, 部品の総数: 1, 文書の候補の総数: 0, ファイル: [{ パス: 'a.html', sha256: crypto.createHash('sha256').update(HTML).digest('hex') }] },
  値: { 色: [{ id: 'V001', 値: '#fff', 書き方: '#fff', 回数: 1, 出現: [{ ファイル: 'a.html', 行: 3, プロパティ: 'color', セレクタ: 'button.btn', 引用: 'class="btn" style="color: #fff">送信</button>' }] }], 書体: [], 文字の大きさ: [], 文字の太さ: [], 行の高さ: [], 字間: [], 余白: [], 角の丸み: [], 影: [], 動き: [] },
  CSS変数: [],
  部品: [{ id: 'C001', タグ: 'button', 種類の属性: null, クラス: ['btn'], 回数: 1, 出現: [{ ファイル: 'a.html', 行: 1, 引用: '<button\n\n  class="btn" style="color: #fff">送信</button>' }], 出どころ: 'スクリプトが集めた' }],
  組: [],
  部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 1, 変種: ['C001'] }],
  クラス: { btn: { 回数: 1, ファイルの数: 1, 定義がある: false } },
  外部: { 読み込み: [], 定義のないクラス: ['btn'] },
  文書の候補: [],
  保留: [{ 種類: '読めないファイル', 何が: 'big.css', ファイル: 'big.css', 行: 0, 引用: '', なぜ: '2 MB を超える', 人が渡すもの: 'x', 回数: 1 }, { 種類: '決まらない組', 何が: 'x', ファイル: 'a.html', 行: 4, 引用: '<p>あ</p>', なぜ: 'y', 人が渡すもの: 'x', 回数: 1 }],
  値の使いみちごとの見つかり方: [],
});

// ファイルの形は行の前後の空白を持たないので、元に戻した部品の引用は、字下げのない行になる。
const restored = (inv) => { inv.部品[0].出現[0].引用 = inv.部品[0].出現[0].引用.replace(/^ +/gm, ''); return inv; };

test('同じファイルの同じ行の同じ文は、字下げの有無が違っても、引用の一覧に 1 件だけ置く。複数の行の引用は、空の行を除いて 1 行を 1 件にする', () => {
  const data = packInventory(sample());
  assert.deepEqual(data[QUOTES_KEY].map((q) => [q.id, q.ファイル, q.行, q.引用]), [
    ['Q001', 'a.html', 3, 'class="btn" style="color: #fff">送信</button>'],
    ['Q002', 'a.html', 1, '<button'],
    ['Q003', 'a.html', 4, '<p>あ</p>'],
  ]);
  // 番号は、接頭辞と 16 桁の 16 進数の形だけを受ける形のファイルに合わせる
  assert.match(data[QUOTES_KEY][0].内容の番号, /^q-[0-9a-f]{16}$/);
  assert.deepEqual(data.部品[0].出現, [{ 引用の番号: ['Q002', 'Q001'] }]);
  assert.deepEqual(data.値.色[0].出現, [{ プロパティ: 'color', セレクタ: 'button.btn', 引用の番号: ['Q001'] }]);
  assert.deepEqual([data.保留[0].ファイル, data.保留[0].行, data.保留[0].引用の番号], ['big.css', 0, []]);
});

test('ファイルの形にしてから元に戻すと、字下げを除いて同じ中身になる', () => {
  assert.deepEqual(expandInventory(packInventory(sample())), restored(sample()));
  assert.deepEqual(packInventory(expandInventory(packInventory(sample()))), packInventory(sample()));
});

test('画面の測定を足しても、元の結果の引用の番号は変わらず、画面の測定だけが指す引用は、うしろに加わる', () => {
  const inv = sample();
  inv.画面の測定 = { 測った画面: [{ 画面のパス: '/a', 利用者: { 名前: 'x', 根拠: { ファイル: 'routes.js', 行: 2, 引用: 'login' } } }, { 画面のパス: '/b', 利用者: { 名前: null, 根拠: null } }], 測れなかった画面: [], 画面に出た部品: [] };
  const data = packInventory(inv);
  const base = packInventory(sample())[QUOTES_KEY];
  assert.deepEqual(data[QUOTES_KEY].slice(0, base.length), base);
  assert.deepEqual(data.画面の測定.測った画面.map((s) => s.利用者.根拠), [{ 引用の番号: ['Q004'] }, null]);
  assert.deepEqual(expandInventory(data), restored(inv));
});

test('引用の番号の外れ(一覧にない、行の順でない、保留の場所と違う、どこからも指されない)を見つける', () => {
  const change = (fn) => { const d = packInventory(sample()); fn(d); return referenceProblems(d).join('\n'); };
  assert.equal(change(() => {}), '');
  assert.match(change((d) => { d.部品[0].出現[0].引用の番号 = ['Q900']; }), /Q900 が、引用の一覧の id にない/);
  assert.match(change((d) => { d.部品[0].出現[0].引用の番号.reverse(); }), /行の順に並ばない/);
  assert.match(change((d) => { d.保留[1].行 = 1; }), /保留 x のファイルと行と違う/);
  assert.match(change((d) => { d.保留[1].引用の番号 = []; }), /Q003 を、どの項目も指さない/);
});

test('書いたファイルを読むと、同じ中身になる', { skip: AJV_SKIP }, () => {
  const f = path.join(tmp, INVENTORY_NAME);
  writeInventory(f, sample());
  assert.deepEqual(readInventory(f), restored(sample()));
});

// 前の版の 3 つの形。どちらの欄もない形、引用の一覧だけがない形、ファイルの項目の番号だけがない形。
const dropFileNumbers = (d) => { d.調べた範囲.ファイル = d.調べた範囲.ファイル.map(({ id, 内容の番号, ...rest }) => rest); return d; };
const OLD_FORMS = [
  ['引用の一覧もファイルの番号もない形', () => dropFileNumbers(sample()), [/「引用の一覧」/, /「ファイル」の項目の欄「id」/]],
  ['引用の一覧だけがない形', () => sample(), [/欄「引用の一覧」がない/]],
  ['ファイルの番号だけがない形', () => dropFileNumbers(packInventory(sample())), [/「ファイル」の項目の欄「id」か「内容の番号」がない/]],
];
for (const [name, make, reasons] of OLD_FORMS) {
  test(`${name}は、ない欄を挙げる理由と作り直し方で止める`, () => {
    const f = path.join(tmp, 'old.json');
    fs.writeFileSync(f, JSON.stringify(make()));
    assert.throws(() => readInventory(f), (e) => e instanceof InventoryError && e.kind === 'old' && /古い形/.test(e.reason) && e.next === REMAKE);
    for (const re of reasons) assert.match(oldFormStop(f).reason, re);
    // 作り直すスキルと、そのあとにすることが、1 つの案内で分かる。
    assert.match(REMAKE, /reporting-repository-design-inventory で.*流し直す。.*もう一度依頼する。/);
  });
}

test('補った版の見た目の種類に番号がないときも、古い形として止める。今の形と、読めないファイルは、古い形としない', () => {
  const measured = packInventory(sample());
  measured.画面の測定 = { 測った画面: [], 測れなかった画面: [], 画面に出た部品: [{ 見た目の種類: [{ タグ: 'button' }] }] };
  const f = path.join(tmp, 'old-measured.json');
  fs.writeFileSync(f, JSON.stringify(measured));
  assert.match(oldFormStop(f).reason, /「見た目の種類」の項目の欄「id」/);
  assert.equal(isOldForm(packInventory(sample())), false);
  assert.equal(isOldForm([]), false);
  assert.equal(oldFormStop(path.join(tmp, 'ない.json')), null);
});

test('形に合わないファイルと、引用の番号が外れるファイルは、理由と作り直し方で止める', { skip: AJV_SKIP }, () => {
  const f = path.join(tmp, 'bad.json');
  const change = (fn) => { const d = packInventory(sample()); fn(d); fs.writeFileSync(f, JSON.stringify(d)); };
  change((d) => { delete d.保留; });
  assert.throws(() => readInventory(f), (e) => e.kind === 'shape' && /形のファイルに合わない/.test(e.reason) && e.lines.some((l) => l.includes('保留')));
  change((d) => { d.部品[0].出現[0].引用の番号 = ['Q900']; });
  assert.throws(() => readInventory(f), (e) => e.kind === 'shape' && /引用の一覧と合わない/.test(e.reason));
});

test('引用がその行にあることを確かめ、Shift_JIS のファイルも同じく確かめる', { skip: AJV_SKIP }, () => {
  const project = path.join(tmp, 'p');
  fs.mkdirSync(project);
  const f = path.join(tmp, 'links.json');
  writeInventory(f, sample());
  // 「送信」は 91 97 90 4D、「あ」は 82 A0(Shift_JIS)。
  const sjis = Buffer.concat(HTML.split(/(送信|あ)/).map((s) => (s === '送信' ? Buffer.from([0x91, 0x97, 0x90, 0x4d]) : s === 'あ' ? Buffer.from([0x82, 0xa0]) : Buffer.from(s))));
  for (const bytes of [Buffer.from(HTML), sjis]) {
    fs.writeFileSync(path.join(project, 'a.html'), bytes);
    assert.deepEqual(inventoryLinks(f, project), { code: 0, lines: [] });
  }
  fs.writeFileSync(path.join(project, 'a.html'), HTML.replace('送信', '保存'));
  const r = inventoryLinks(f, project);
  assert.equal(r.code, 1);
  // 外れの行の頭が、書き換えた引用の場所(引用の一覧の 1 件目)を指すかを見る
  assert.match(r.lines.join('\n'), /^\/引用の一覧\/0\/引用: /);
});
